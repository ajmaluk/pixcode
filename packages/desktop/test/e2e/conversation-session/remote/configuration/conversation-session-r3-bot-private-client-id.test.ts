import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isBotInputClientId, type BotInboundMessage } from "@pixcode/shared";
import { createFeishuConfig } from "#e2e/bots/helpers/bots-service-harness";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import { waitForV4ConversationState } from "#e2e/helpers/v4-conversation";

// The command envelope clientId entered by Bot private chat is `bot:<botId>:<chatId>:<userId>` (formatBotInputClientId). Used for private chatting
// host-services-*, in the remote workspace, make sure that the Source Server side does not check the clientId consistency of terminal-client.
// (pixcodeAgentConnectionScope fault.command.clientMismatch) reject it: Telegram private chat delivered via real Host Bot service
// For remote tasks, the remote CLI must actually run this round (upstream playback receives the request), and the clientId recorded in the remote session ledger is in the form of a bot.

const CASE_MARKER = "E2E_R3_BOT_PRIVATE";
const SEND_MARKER = `${CASE_MARKER}_TELEGRAM`;
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-bot-private-client-id",
);

describe(`${CASE_MARKER}: Telegram private-chat input sent to a remote workspace is not rejected by the clientId check`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "bot-private.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The Telegram private chat is sent to the remote task through the Host Bot service, and the remote CLI executes the round", async function () {
    this.timeout(25 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: First round did not complete`,
      90_000,
    );

    // Only entered through the real Host Bot service; without credentials, no network requests are made to Telegram.
    const botId = "telegram-r3-e2e";
    const config = createFeishuConfig("feishu", botId);
    const bot = config.bots[0]!;
    delete bot.credentialRef;
    delete (bot as { feishuAppId?: string }).feishuAppId;
    config.bots = [{ ...bot, provider: "telegram", replyMode: "assistant_changes" }];
    const root = join(resolveE2EStorageRoot(), "v2");
    await mkdir(root, { recursive: true });
    await writeFile(join(root, "bot-config.v3.json"), JSON.stringify(config));
    await writeFile(
      join(root, "bot-state.v3.json"),
      JSON.stringify({
        version: 3,
        bots: {
          [botId]: {
            botId,
            workspacePath: taskA.workspacePath,
            workspaceIdentity: taskA.identity,
            workspaceId: taskA.identity,
            mode: "task",
            activeTaskId: taskA.taskId,
            updatedAt: Date.now(),
          },
        },
      }),
    );

    const requestStart = await getUpstreamRequestRecordCount();
    const message: BotInboundMessage = {
      botId,
      text: `${SEND_MARKER}: reply with only R3_BOT_PRIVATE_REPLY`,
      actor: {
        botId,
        provider: "telegram",
        chatType: "private",
        chatId: "tg-chat-e2e",
        providerUserId: bot.providerUserId!,
        providerMessageId: "tg-message-e2e",
      },
    };
    // __testActions uses the currently activated workspace service; Bot is hosted by the local Host (the remote project passes remoteWorkspaceService
    // Take the remote taskService), so switch back to the local tab first and let the input enter the Bot service of the local Host.
    const switched = await browser.execute(() => {
      const store = (
        window as Window & {
          __pixcodeTabStoreE2E?: {
            getState?: () => {
              tabs?: Array<{ id: string; workspaceIdentity?: string }>;
              activateTab?: (tabId: string) => void;
            };
          };
        }
      ).__pixcodeTabStoreE2E;
      const state = store?.getState?.();
      const local = state?.tabs?.find((tab) => !tab.workspaceIdentity);
      if (!local || !state?.activateTab) return false;
      state.activateTab(local.id);
      return true;
    });
    facts.switchedToLocalTab = switched;
    expect(switched).toBe(true);
    await browser.pause(1_500);
    const reply = await browser.execute(async (input) => {
      return (
        window as unknown as {
          __testActions: { sendBotMessage(input: BotInboundMessage): Promise<unknown> };
        }
      ).__testActions.sendBotMessage(input);
    }, message);
    facts.reply = reply;

    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [SEND_MARKER] },
      `${CASE_MARKER}: Telegram private-chat input did not run on the remote (possibly rejected by the clientId check)`,
      120_000,
      { afterIndex: requestStart - 1 },
    );
    facts.remoteTurnReachedUpstream = true;

    // The clientId of this round in the remote CLI input ledger is in the form of bot: it proves that the command enters the remote end with bot: clientId and is accepted.
    const ledger = await runSSHCommand(
      prepared.config,
      `grep -rao '"clientId":"bot:[^"]*"' "$HOME/.pixcode/cli/db" 2>/dev/null | head -n 5`,
    );
    const clientIds = [...ledger.stdout.matchAll(/"clientId":"([^"]+)"/gu)].map((m) => m[1]!);
    facts.remoteClientIds = clientIds;
    expect(clientIds.some((id) => isBotInputClientId(id) && id.includes(botId))).toBe(true);
  });
});
