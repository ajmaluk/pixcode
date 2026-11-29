import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  refreshSeededOpenAIProvidersThroughSettings,
  seedCustomAnthropicMessagesProvider,
} from "#e2e/helpers/custom-openai-provider";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand, waitForRemoteTab } from "#e2e/helpers/ssh-remote-p0";
import {
  clickFirstV4Fork,
  editFirstV4UserQuery,
  getV4ConversationState,
  sendV4Prompt,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Fork,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_MODEL_SWITCH";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-model-switch",
);
const PROVIDER_B_ID = "e2e-r3-model-switch-b";
const PROVIDER_B_NAME = "R3 Model Switch B";
const MODEL_B_ID = "e2e-r3-model-b";

describe(`${CASE_MARKER}: switching models during a slow turn, fork/edit, and remote history`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "model-switch.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-PRV-14/TASK-04 Model A switches to B during the slow round: the request body of A remains A, and the request body of the next round is B; fork/edit maintains the history and identity at the remote end", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, {
      apiType: "anthropic-messages",
      tunnelUsername: "tunnel",
    });
    provider = prepared.provider;
    // The second provider/model (same as the playback tunnel) is written before the first connection is synchronized for one-time delivery.
    await seedCustomAnthropicMessagesProvider({
      baseURL: `${provider.tunnel.baseURL}/anthropic`,
      modelId: MODEL_B_ID,
      providerId: PROVIDER_B_ID,
      providerName: PROVIDER_B_NAME,
    });
    await refreshSeededOpenAIProvidersThroughSettings([PROVIDER_B_NAME]);
    const [workspaceA] = prepared.config.workspacePaths;
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    const remoteConfig = await runSSHCommand(
      prepared.config,
      'cat "$HOME/.pixcode/v2/provider_config.json"',
    );
    expect(remoteConfig.stdout).toContain(PROVIDER_B_NAME);

    // PRV-14: Switch to Model B when Model A is running in a slow round.
    const slowStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_SWITCH_STREAMING", 60_000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId === taskA.taskId,
      "Model A did not enter running",
      45_000,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`] },
      `${CASE_MARKER}: Slow-turn request body is not Model A`,
      30_000,
      { afterIndex: slowStart - 1 },
    );
    await selectUpstreamProviderModelById(MODEL_B_ID, {
      includePlainModelFallback: false,
      providerId: PROVIDER_B_ID,
      providerName: PROVIDER_B_NAME,
    });
    // The custom model's reasoningLevel needs to be explicitly selected, otherwise the composer submission configuration will be invalid and the send key will remain disabled.
    await selectUpstreamThoughtLevelValue("disabled");
    facts.switchedDuringRunning = (await getV4ConversationState()).state;
    expect(facts.switchedDuringRunning).toBe("streaming");
    await releaseControlledReplay("r3-switch-slow");
    // The slow round ends according to the static configuration of A and is not interrupted by switching.
    await waitForV4AssistantMessageContaining("R3_SWITCH_STREAMING", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Slow turn did not complete`,
      120_000,
    );
    const slowRequests = await getUpstreamRequestEvidence(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`],
        excludes: ["CRITICAL: Respond with TEXT ONLY"],
      },
      { afterIndex: slowStart - 1 },
    );
    expect(slowRequests).toHaveLength(1);
    expect(slowRequests[0]!.requestJson).toMatchObject({ model: SSH_LIFECYCLE_MODEL_ID });
    facts.slowRequestModelIsA = true;
    // Same as Session in the next normal round: the request body model must be B.
    const nextStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_NEXT please reply`,
      `${CASE_MARKER}_NEXT`,
      `${CASE_MARKER}: Next round after switching was not accepted`,
    );
    await waitForUpstreamRequest(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_NEXT`],
        includes: [taskA.firstPrompt],
      },
      `${CASE_MARKER}: Next-round request body is not Model B or lost history`,
      60_000,
      { afterIndex: nextStart - 1 },
    );
    const nextRequests = await getUpstreamRequestEvidence(
      {
        lastUserMessageIncludes: [`${CASE_MARKER}_NEXT`],
        excludes: ["CRITICAL: Respond with TEXT ONLY"],
      },
      { afterIndex: nextStart - 1 },
    );
    expect(nextRequests).toHaveLength(1);
    expect(nextRequests[0]!.requestJson).toMatchObject({ model: MODEL_B_ID });
    facts.nextRequestModelIsB = true;
    await waitForV4AssistantMessageContaining("R3_MODEL_B_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Model B round did not complete`,
      60_000,
    );

    // TASK-04: fork completed session → new session is the same as Source, including parent history; edit first user input → request context update.
    await waitForV4Fork(30_000);
    expect(await clickFirstV4Fork()).toBe(true);
    let forkedTaskId = "";
    await browser.waitUntil(
      async () => {
        const state = await getV4ConversationState();
        if (state.taskId && state.taskId !== taskA.taskId && state.taskId !== "draft") {
          forkedTaskId = state.taskId;
          return true;
        }
        return false;
      },
      { timeout: 60_000, timeoutMsg: `${CASE_MARKER}: Fork did not create a new session` },
    );
    const forkTab = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
    });
    expect(forkTab.remoteSessionId).toBe(taskA.remoteSessionId);
    const forkStart = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_FORK please reply`,
      `${CASE_MARKER}_FORK`,
      `${CASE_MARKER}: Fork follow-up was not accepted`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_FORK`], includes: [taskA.firstPrompt] },
      `${CASE_MARKER}: Fork child-session request is missing parent history`,
      60_000,
      { afterIndex: forkStart - 1 },
    );
    await waitForV4ConversationState(
      (s) => s.taskId === forkedTaskId && s.state === "idle",
      `${CASE_MARKER}: Fork round did not complete`,
      90_000,
    );
    facts.fork = { parent: taskA.taskId, child: forkedTaskId };

    const editStart = await getUpstreamRequestRecordCount();
    const editedText = `${CASE_MARKER}_EDITED please reply`;
    await editFirstV4UserQuery(editedText);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_EDITED`], excludes: [`${CASE_MARKER}_FORK`] },
      `${CASE_MARKER}: Request context after edit was not replayed with the edited content`,
      60_000,
      { afterIndex: editStart - 1 },
    );
    await waitForV4ConversationState(
      (s) => s.state === "idle",
      `${CASE_MARKER}: Edit round did not complete`,
      90_000,
    );
    facts.editRequestReplayedFromEditedQuery = true;
    expect((await readRemoteTabSnapshot(taskA.identity)).secretPersistedInTab).toBe(false);
  });
});
