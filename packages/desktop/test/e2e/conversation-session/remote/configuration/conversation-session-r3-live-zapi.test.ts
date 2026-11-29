import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { ApiKeyAccessConfig, ProviderApiConfig, ProviderConfig } from "@pixcode/provider";
import { NodePersonalProviderConfigRepository } from "@pixcode/provider-node";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import { refreshSeededOpenAIProvidersThroughSettings } from "#e2e/helpers/custom-openai-provider";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import { getUpstreamRequestRecordCount } from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspace,
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4Messages,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_LIVE_ZAPI";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-live-zapi");
const LIVE_PROVIDER_ID = "e2e-r3-live-zapi";
const LIVE_PROVIDER_NAME = "R3 Live ZAPI";
const LIVE_MODEL_ID = "GLM-5.3";
const USER_ZAPI_PROVIDER_ID = "84916fff-3839-4e1c-a59d-64923669a665";
const run = promisify(execFile);

/** User input with identical tags; must wait in the assistant body and allow the model to insert whitespace. */
async function waitForLiveReply(marker: string): Promise<string> {
  let text = "";
  await browser.waitUntil(
    async () => {
      text = (await getV4Messages("assistant")).map((message) => message.text ?? "").join("\n");
      return text.replace(/\s+/gu, "").includes(marker);
    },
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Assistant did not return ${marker}` },
  );
  return text;
}

/** Only read the baseURL and key (memory) of ZAPI from the official Personal configuration of the local machine, and import the isolation profile through the product Personal write port; the key does not write any records. */
async function seedLiveZapiProvider(): Promise<{ baseURL: string; keyLength: number }> {
  // The HOME of the WDIO worker has been overwritten by the E2E isolation directory, and the real Personal configuration path is explicitly passed in by the startup method.
  const sourcePath = process.env.R3_LIVE_PERSONAL_CONFIG?.trim();
  if (!sourcePath)
    throw new Error(
      `${CASE_MARKER}: Set R3_LIVE_PERSONAL_CONFIG to point at the local provider_config.json`,
    );
  // 0911 Fix: native configuration migrated to new schema (schemaVersion:1, config.providerConfigRules),
  // Old hand reading raw.providers[<id>] gets undefined → TypeError. Change to formal repository.read()
  // Taking a unified snapshot (the old and new schemas are internally normalized), if the material cannot be found, a readable error will be reported instead of crashing on the type.
  const sourceRepository = new NodePersonalProviderConfigRepository({
    filePath: sourcePath,
    pollingIntervalMs: false,
  });
  let sourceApiKey: string | undefined;
  let sourceBaseURL: string | undefined;
  let sourceApiType: string | undefined;
  let sourceModelIds: readonly string[] | undefined;
  try {
    const snapshot = await sourceRepository.read();
    const rule = snapshot.providers.getRule(USER_ZAPI_PROVIDER_ID);
    // access is api-key / account combined type, only api-key form has apiKey;
    // The snapshot field may be null (cleared explicitly), and it will be normalized to undefined and the missing value will be determined below.
    const access = rule?.config.access;
    sourceApiKey = access?.type === "api-key" ? (access.apiKey ?? undefined) : undefined;
    sourceBaseURL = rule?.config.api?.baseUrl ?? undefined;
    sourceApiType = rule?.config.api?.type ?? undefined;
    sourceModelIds = rule?.config.personalModelIds ?? undefined;
  } finally {
    sourceRepository.dispose();
  }
  if (
    !sourceApiKey ||
    sourceApiType !== "anthropic-messages" ||
    !sourceBaseURL ||
    !sourceModelIds?.includes(LIVE_MODEL_ID)
  ) {
    throw new Error(
      `${CASE_MARKER}: Local ZAPI provider (${USER_ZAPI_PROVIDER_ID}, anthropic-messages, ${LIVE_MODEL_ID}) config is unavailable: live material is missing; import the ZAPI provider into the local Personal config`,
    );
  }
  const repository = new NodePersonalProviderConfigRepository({
    filePath: getE2EAppDataPaths().configFile,
    pollingIntervalMs: false,
  });
  try {
    await repository.update((current) => ({
      ...current,
      providers: current.providers.setRule({
        providerId: LIVE_PROVIDER_ID,
        providerName: LIVE_PROVIDER_NAME,
        config: new ProviderConfig({
          group: "standard-personal",
          access: new ApiKeyAccessConfig({ apiKey: sourceApiKey }),
          api: new ProviderApiConfig({ type: "anthropic-messages", baseUrl: sourceBaseURL }),
          // All model rules inherit Built-in glm-5.3 rules and do not write personal overrides.
          personalModelIds: [LIVE_MODEL_ID],
        }),
      }),
      models: current.models,
    }));
  } finally {
    repository.dispose();
  }
  return { baseURL: sourceBaseURL, keyLength: sourceApiKey.length };
}

async function severDesktopSshSessions(container: string): Promise<string> {
  const script = [
    "target_uid=$(id -u dev); killed=''",
    'for d in /proc/[0-9]*; do p=${d#/proc/}; [ "$p" = 1 ] && continue',
    "c=$(tr '\\0' ' ' < \"$d/cmdline\" 2>/dev/null) || continue; case \"$c\" in *sshd*) ;; *) continue;; esac",
    'uid=$(awk \'/^Uid:/ {print $2}\' "$d/status"); [ "$uid" = "$target_uid" ] || continue',
    'parent=$(awk \'{print $4}\' "$d/stat"); kill -9 "$p" 2>/dev/null && killed="$killed $p"',
    '[ "$parent" != 1 ] && kill -9 "$parent" 2>/dev/null && killed="$killed $parent"; done',
    "echo $killed",
  ].join("; ");
  const result = await run("docker", ["exec", container, "sh", "-c", script]);
  return result.stdout.trim();
}

/** The real model request record of this session in the remote CLI log (endpoint/model/usage), excluding the authentication value. */
interface RemoteModelRequestRecord {
  at?: string;
  event?: string;
  status?: string;
  raw?: string;
  [key: string]: unknown;
}

async function readRemoteModelRequests(
  config: SSHConnectionConfig,
  sinceIso: string,
): Promise<RemoteModelRequestRecord[]> {
  const result = await runSSHCommand(
    config,
    `F=$(ls -t "$HOME/.pixcode/cli/log/"*.jsonl | head -n1); awk -v since="${sinceIso}" -F'"timestamp":"' 'substr($2,1,24) >= since' "$F" | grep -E '"event":"model\\.(request|network)\\.(completed|failed)"|"event":"model\\.response\\.diagnostics"'`,
  );
  return result.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        const entry = JSON.parse(line) as {
          timestamp: string;
          event: string;
          status?: string;
          context?: Record<string, unknown>;
        };
        const context = entry.context ?? {};
        const picked: Record<string, unknown> = {};
        for (const key of [
          "modelId",
          "providerId",
          "providerKind",
          "baseURL",
          "statusCode",
          "usage",
          "inputTokens",
          "outputTokens",
          "attempt",
          "finishReason",
          "error",
          "errorCode",
          "querySource",
        ]) {
          if (key in context) picked[key] = context[key];
        }
        return {
          at: entry.timestamp,
          event: entry.event,
          status: entry.status,
          durationMs: (entry as { durationMs?: number }).durationMs,
          ...picked,
        };
      } catch {
        return { raw: line.slice(0, 200) };
      }
    });
}

describe(`${CASE_MARKER}: API Key provider (ZAPI / GLM-5.3) reaches the SSH target through Provisioning and makes a real request`, () => {
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "live-zapi.json"), JSON.stringify(facts, null, 2));
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-LIVE-01/03 Local import → Real SSH synchronization → Remote initial/continuation → New requests still hit GLM-5.3 after disconnection recovery", async function () {
    this.timeout(30 * 60_000);
    const container = process.env.PIXCODE_E2E_SSH_CONTAINER?.trim();
    if (!container) throw new Error(`${CASE_MARKER}: Missing PIXCODE_E2E_SSH_CONTAINER`);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const workspaceA = config.workspacePaths[0];
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    const seeded = await seedLiveZapiProvider();
    facts.provider = {
      id: LIVE_PROVIDER_ID,
      model: LIVE_MODEL_ID,
      baseURL: seeded.baseURL,
      keyLength: seeded.keyLength,
      apiType: "anthropic-messages",
    };
    await refreshSeededOpenAIProvidersThroughSettings([LIVE_PROVIDER_NAME]);

    const startedAt = new Date().toISOString();
    const tab = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: workspaceA,
    });
    // The synchronized remote Personal configuration must contain the provider and baseURL; the secret does not fall into this record.
    const remoteConfig = await runSSHCommand(
      config,
      'cat "$HOME/.pixcode/v2/provider_config.json"',
    );
    expect(remoteConfig.stdout).toContain(LIVE_PROVIDER_NAME);
    expect(remoteConfig.stdout).toContain(seeded.baseURL);
    facts.remoteConfigHasProvider = true;

    await selectUpstreamProviderModelById(LIVE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: LIVE_PROVIDER_ID,
      providerName: LIVE_PROVIDER_NAME,
    });
    await selectUpstreamThoughtLevelValue("low");
    // Project creation has opened the draft of the source it belongs to; global new will be changed to local uncategorized tasks.
    const replayBefore = await getUpstreamRequestRecordCount();
    const firstPrompt = `${CASE_MARKER}_FIRST reply with only the four uppercase letters LIVE and the digit 1, i.e. LIVE1, and nothing else`;
    await sendV4PromptAndWaitAccepted(
      firstPrompt,
      `${CASE_MARKER}_FIRST`,
      `${CASE_MARKER}: First send was not accepted`,
    );
    const running = await waitForV4ConversationState(
      (s) => Boolean(s.taskId && s.taskId !== "draft"),
      `${CASE_MARKER}: First send did not create a task`,
      60_000,
    );
    const taskId = running.taskId!;
    await waitForV4ConversationState(
      (s) => s.taskId === taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Real first send did not complete`,
      180_000,
    );
    const firstText = await waitForLiveReply("LIVE1");
    expect(firstText).toMatch(/LIVE\s*1/u);
    // Real requests are not replayed: the replay request count remains unchanged.
    expect(await getUpstreamRequestRecordCount()).toBe(replayBefore);
    facts.firstTurn = {
      taskId,
      replyContainsMarker: /LIVE\s*1/u.test(firstText),
      replayRecordsUnchanged: true,
    };

    // Renewal: the second real request of the same session.
    await selectV4TaskById(taskId, 30_000);
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_FOLLOW reply with only LIVE2`,
      `${CASE_MARKER}_FOLLOW`,
      `${CASE_MARKER}: Follow-up was not accepted`,
    );
    await waitForV4ConversationState(
      (s) => s.taskId === taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Real follow-up did not complete`,
      180_000,
    );
    expect(await waitForLiveReply("LIVE2")).toMatch(/LIVE\s*2/u);

    // LIVE-03: Cut off Desktop transport → auto-recovery → new requests still hit the same provider/model.
    facts.severed = await severDesktopSshSessions(container);
    await browser.waitUntil(
      async () => {
        const snapshot = await readRemoteTabSnapshot(tab.workspaceIdentity!).catch(() => null);
        return Boolean(
          snapshot?.remoteSessionId && snapshot.remoteSessionId !== tab.remoteSessionId,
        );
      },
      {
        timeout: 120_000,
        interval: 1000,
        timeoutMsg: `${CASE_MARKER}: Did not automatically recover with a new generation after disconnect`,
      },
    );
    await selectV4TaskById(taskId, 30_000);
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_AFTER_RECONNECT reply with only LIVE3`,
      `${CASE_MARKER}_AFTER_RECONNECT`,
      `${CASE_MARKER}: Send after recovery was not accepted`,
    );
    await waitForV4ConversationState(
      (s) => s.taskId === taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Real request after recovery did not complete`,
      180_000,
    );
    expect(await waitForLiveReply("LIVE3")).toMatch(/LIVE\s*3/u);
    expect(await readHostProcesses()).toEqual(initialHosts);

    const requests = await readRemoteModelRequests(config, startedAt);
    facts.remoteModelRequests = requests;
    facts.liveNetworkRequestCount = requests.filter(
      (entry) => entry.event === "model.network.completed",
    ).length;
    const completed = requests.filter((entry) => entry.event === "model.request.completed");
    expect(completed.length).toBeGreaterThanOrEqual(3);
    for (const entry of completed) {
      expect(entry.providerId).toBe(LIVE_PROVIDER_ID);
      expect(entry.modelId).toBe(LIVE_MODEL_ID);
      // The outer span does not take a baseURL; network recording with a baseURL must hit the real endpoint and not the playback.
      if (entry.baseURL !== undefined) expect(String(entry.baseURL)).toBe(seeded.baseURL);
    }
  });
});
