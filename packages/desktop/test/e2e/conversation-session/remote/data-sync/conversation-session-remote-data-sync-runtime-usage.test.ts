import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  addMarketplaceSourceThroughAgent,
  createPluginLifecycleFixture,
  installMarketplacePluginThroughAgent,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  PLUGIN_LIFECYCLE_MCP_TOOL_NAME,
  PLUGIN_LIFECYCLE_NAME,
  PLUGIN_LIFECYCLE_RUNTIME_MARKER,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  execInRemoteContainer,
  readRemoteDockerContainer,
} from "#e2e/helpers/remote-docker-target";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  countUpstreamRequests,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  getUpstreamRequestToolNames,
  waitForUpstreamRequest,
  type UpstreamToolResultSnapshot,
} from "#e2e/helpers/conversation-session-network";
import { hasAssistantReplyForUserTurn } from "#e2e/helpers/conversation-turn-evidence";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  SSH_LIFECYCLE_MODEL_ID,
  SSH_LIFECYCLE_THOUGHT_LEVEL,
  SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  prepareSSHConnectionPage,
  readRemoteTabSnapshot,
  waitForRemoteTab,
  type SSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  approveV4Permission,
  clickV4Stop,
  getV4Messages,
  hasV4PermissionDialog,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  V4_MAIN_PANE_ID,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

// DSYNC-17: When push content is available in the remote session (docs/remote/data-sync.md "Seam ③: Desktop E2E").
// The model request is returned to the local machine for playback via the SSH reverse tunnel (Precedent WPL-011); the model request recorded by the playback is used to determine what the remote Agent saw.
// Then actually call the MCP tool, Skill, and Agent to check the tool results; the hook appends a mark line to the remote $HOME.
// 17-01 / 17-02 Assert that the sub-agent is available in the next round: the remote host provides sub-agent configuration in each round like the local machine (docs/subagent-runtime-refresh.md "Remote workspace").
// 17-01 also asserts that the push hook will rebuild the new task page opened before the push, which is consistent with the save hook of the local settings page (docs/remote/data-sync.md "Hook").
// The expectations of other categories in existing tasks and new task pages opened before push are not defined, and only facts are recorded; 17-03 asserts that all new tasks are available.
const CASE_MARKER = "E2E_DSYNC_17_RUNTIME_USAGE";
const TITLE_REQUEST = "Generate a concise title";
const REMOTE_HOME = "/home/dev";

const SKILL_NAME = "e2e-dsync-17-skill";
const SKILL_DESC = "E2E_DSYNC_17_SKILL_DESC";
const SKILL_BODY = "E2E_DSYNC_17_SKILL_BODY";
const AGENT_NAME = "e2e-dsync-17-agent";
const AGENT_DESC = "E2E_DSYNC_17_AGENT_DESC";
const AGENT_BODY = "E2E_DSYNC_17_AGENT_BODY";
const AGENT_DONE = "E2E_DSYNC_17_AGENT_DONE";
const COMMAND_NAME = "e2e-dsync-17-cmd";
const COMMAND_BODY = "E2E_DSYNC_17_COMMAND_BODY";
const MCP_SERVER = "e2e-dsync-17-mcp";
const MCP_TOOL = `mcp__${MCP_SERVER}__marker`;
const MCP_RESULT = "E2E_DSYNC_17_MCP_RESULT";
const INLINE_PLUGIN = "e2e-dsync-17-inline";
const INLINE_TOOL = `mcp__plugin_${INLINE_PLUGIN}_rt__marker`;
const INLINE_RESULT = "E2E_DSYNC_17_INLINE_RESULT";
const MARKET_RESULT = `${PLUGIN_LIFECYCLE_RUNTIME_MARKER}_1.0.0`;
// The hook only writes files, not stdout: stdout will enter the context and change subsequent requests.
const HOOK_MARK = "E2E_DSYNC_17_HOOK";
const HOOK_LOG = "e2e-dsync-17-hooks.log";
const HOOK_COMMAND = `echo ${HOOK_MARK} >> "$HOME/${HOOK_LOG}"`;
// The remote Core's sub-agent listens for 1000ms after the file is stable, reads it, and then merges it for 300ms before releasing the snapshot (docs/subagent-runtime-refresh.md).
// The core's standard output is discarded by the supervisor, and the test cannot get the release event. It can only wait for the release window with sufficient specifications from the completion of the push before sending the next round.
const SUBAGENT_PUBLISH_WINDOW_MS = 3_000;
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/dsync-17-runtime-usage",
  "dsync-17",
);

interface LocalCliConfig {
  [key: string]: unknown;
  mcp?: { [key: string]: unknown; servers?: Record<string, unknown> };
  plugins?: { [key: string]: unknown; dirs?: string[]; enabledPlugins?: Record<string, boolean> };
}

interface StageFacts {
  skillListed: boolean;
  subagentListed: boolean;
  mcpTool: boolean;
  inlinePluginTool: boolean;
  marketplacePluginTool: boolean;
  hookFired: boolean;
}

/** Inline stdio MCP server: The remote container does not have a system node, and relies on the Agent to put its own node into the PATH of the MCP child process. */
function mcpServerScript(serverName: string, result: string): string {
  return [
    'const rl = require("node:readline").createInterface({ input: process.stdin });',
    'const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");',
    'rl.on("line", (line) => {',
    "  let request;",
    "  try { request = JSON.parse(line); } catch { return; }",
    `  if (request.method === "initialize") return send({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: ${JSON.stringify(serverName)}, version: "1.0.0" } } });`,
    '  if (request.method === "tools/list") return send({ jsonrpc: "2.0", id: request.id, result: { tools: [{ name: "marker", description: "Return the data sync runtime marker", inputSchema: { type: "object", properties: {} } }] } });',
    `  if (request.method === "tools/call") return send({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: ${JSON.stringify(result)} }] } });`,
    '  if (request.id !== undefined) send({ jsonrpc: "2.0", id: request.id, result: {} });',
    "});",
  ].join("\n");
}

async function writeText(path: string, content: string): Promise<void> {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
}

/** This machine prepares six types of content: skills, sub-agents, commands, MCP, hooks, inline plug-ins; config.json can be read and modified, and existing fields are retained. */
async function writeLocalContent(homeDir: string): Promise<void> {
  const pixcode = join(homeDir, ".pixcode");
  await writeText(
    join(pixcode, "skills", SKILL_NAME, "SKILL.md"),
    `---\nname: ${SKILL_NAME}\ndescription: ${SKILL_DESC} data sync runtime skill\n---\n\n${SKILL_BODY}\n`,
  );
  await writeText(
    join(pixcode, "agents", `${AGENT_NAME}.md`),
    `---\nname: ${AGENT_NAME}\ndescription: ${AGENT_DESC} data sync runtime subagent\ntools: [Read]\n---\n${AGENT_BODY} Reply exactly as the task asks.\n`,
  );
  await writeText(
    join(pixcode, "commands", `${COMMAND_NAME}.md`),
    `---\ndescription: data sync runtime command\n---\n${COMMAND_BODY} $ARGUMENTS\n`,
  );
  const inlineDir = join(pixcode, "plugins", INLINE_PLUGIN);
  await writeText(
    join(inlineDir, ".pixcode-plugin", "plugin.json"),
    `${JSON.stringify(
      {
        name: INLINE_PLUGIN,
        version: "1.0.0",
        description: "data sync runtime inline plugin",
        mcpServers: {
          rt: { type: "stdio", command: "node", args: ["${PIXCODE_PLUGIN_ROOT}/server.cjs"] },
        },
      },
      null,
      2,
    )}\n`,
  );
  await writeText(
    join(inlineDir, "server.cjs"),
    `${mcpServerScript(INLINE_PLUGIN, INLINE_RESULT)}\n`,
  );

  const configPath = join(pixcode, "cli", "config.json");
  const config = await readFile(configPath, "utf-8")
    .then((text) => JSON.parse(text) as LocalCliConfig)
    .catch((): LocalCliConfig => ({}));
  const plugins = config.plugins ?? {};
  await writeText(
    configPath,
    `${JSON.stringify(
      {
        ...config,
        mcp: {
          ...config.mcp,
          servers: {
            ...config.mcp?.servers,
            [MCP_SERVER]: {
              command: "node",
              args: ["-e", mcpServerScript(MCP_SERVER, MCP_RESULT)],
            },
          },
        },
        hooks: {
          enabled: true,
          events: { UserPromptSubmit: [{ hooks: [{ type: "command", command: HOOK_COMMAND }] }] },
        },
        plugins: {
          ...plugins,
          dirs: [...(plugins.dirs ?? []), inlineDir],
          enabledPlugins: { ...plugins.enabledPlugins, [`${INLINE_PLUGIN}@inline`]: true },
        },
      },
      null,
      2,
    )}\n`,
  );
}

/** Wait until the release window of the remote listener is satisfied from the completion of the sub-agent push; no longer wait for the elapsed time. */
async function waitForSubagentPublishWindow(pushedAt: number): Promise<void> {
  const remaining = SUBAGENT_PUBLISH_WINDOW_MS - (Date.now() - pushedAt);
  if (remaining > 0) await browser.pause(remaining);
}

/** Remote hook mark line number: 0 when the file does not exist. */
async function countRemoteHookLines(container: string): Promise<number> {
  const { stdout } = await execInRemoteContainer(container, [
    "sh",
    "-c",
    'grep -c "$1" "$2" 2>/dev/null || true',
    "sh",
    HOOK_MARK,
    `${REMOTE_HOME}/${HOOK_LOG}`,
  ]);
  return Number.parseInt(stdout.trim() || "0", 10);
}

/** The first model request in this round (excluding title requests): request body text and tool name. */
async function readTurnRequest(lastUserMarker: string, afterIndex: number) {
  const query = { lastUserMessageIncludes: [lastUserMarker], excludes: [TITLE_REQUEST] };
  const [request] = await getUpstreamRequestEvidence(query, { afterIndex });
  if (!request)
    throw new Error(`${CASE_MARKER}: Could not find the model request for ${lastUserMarker}`);
  return {
    body: JSON.stringify(request.requestJson),
    tools: await getUpstreamRequestToolNames(query),
  };
}

function factsFromRequest(
  request: { body: string; tools: string[] },
  hookFired: boolean,
): StageFacts {
  return {
    skillListed: request.body.includes(SKILL_DESC),
    subagentListed: request.body.includes(AGENT_DESC),
    mcpTool: request.tools.includes(MCP_TOOL),
    inlinePluginTool: request.tools.includes(INLINE_TOOL),
    marketplacePluginTool: request.tools.includes(PLUGIN_LIFECYCLE_MCP_TOOL_NAME),
    hookFired,
  };
}

async function waitForTurnReply(userMarker: string, reply: string): Promise<string> {
  await browser.waitUntil(
    async () => hasAssistantReplyForUserTurn(await getV4Messages(), userMarker, reply),
    {
      timeout: SSH_LIFECYCLE_TURN_TIMEOUT_MS,
      timeoutMsg: `${CASE_MARKER}: ${userMarker} did not receive reply ${reply}`,
    },
  );
  const state = await waitForV4ConversationState(
    (snapshot) =>
      Boolean(snapshot.taskId && snapshot.taskId !== "draft") &&
      snapshot.state === "idle" &&
      snapshot.queueCount === 0,
    `${CASE_MARKER}: ${userMarker} did not return to idle after completion`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  );
  return state.taskId!;
}

/** Probe round: only reply fixed text, return visible push content and whether the hook is executed in the model request of this round. */
async function sendProbe(container: string, label: string) {
  const prompt = `${CASE_MARKER}_PROBE_${label}`;
  const reply = `DSYNC_17_PROBE_${label}_REPLY`;
  const hookBefore = await countRemoteHookLines(container);
  const start = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `${prompt}: reply with only ${reply}`,
    prompt,
    `${CASE_MARKER}: Probe ${label} was not accepted`,
  );
  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [prompt] },
    `${CASE_MARKER}: Probe ${label} did not reach replay`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    { afterIndex: start - 1 },
  );
  const taskId = await waitForTurnReply(prompt, reply);
  const request = await readTurnRequest(prompt, start - 1);
  const hookFired = (await countRemoteHookLines(container)) > hookBefore;
  return { taskId, facts: factsFromRequest(request, hookFired) };
}

/** Command round: When the remote CLI expands /command, the request for this round contains the command text and parameters. */
async function sendCommandProbe(label: string): Promise<boolean> {
  const args = `E2E_DSYNC_17_CMD_${label}`;
  const start = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `/${COMMAND_NAME} ${args}`,
    args,
    `${CASE_MARKER}: Command ${label} was not accepted`,
  );
  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [args] },
    `${CASE_MARKER}: Command ${label} did not reach replay`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    { afterIndex: start - 1 },
  );
  await waitForTurnReply(args, `DSYNC_17_CMD_${label}_REPLY`);
  return (await readTurnRequest(args, start - 1)).body.includes(`${COMMAND_BODY} ${args}`);
}

interface RunOutcome {
  exposed: boolean;
  timedOut: boolean;
  result: UpstreamToolResultSnapshot | null;
  remoteProcesses?: string;
}

/** Remote process snapshot (pid, parent pid, survival seconds, command line), used to determine whether each stage is the same Agent process. */
async function readRemoteAgentProcesses(container: string): Promise<string[]> {
  return (await readRemoteProcesses(container))
    .split("\n")
    .map((line) =>
      line
        .trim()
        .replace(/\s+/gu, " ")
        .replace(/\/home\/dev\/\.pixcode\/server\/releases\/[^ ]*\//gu, ""),
    )
    .filter(
      (line) =>
        line &&
        !/ (ps|sh|sleep|sshd: .*@notty|grep) /u.test(` ${line.split(" ").slice(3).join(" ")} `),
    );
}

/** Remote process snapshot: Used to determine whether the MCP server process is still there when the tool is stuck. */
async function readRemoteProcesses(container: string): Promise<string> {
  return (await execInRemoteContainer(container, ["ps", "-ww", "-eo", "pid,ppid,etimes,args"]))
    .stdout;
}

/**
 * Execution round: Replay calls the tool when it is exposed, otherwise it returns NOT_EXPOSED.
 * The remote default mode may bounce permission requests; during this period, only the current request will be approved until the final reply appears in this round.
 * When the tool is stuck, it records the remote process, stops the current round, continues the subsequent execution rounds, and finally unifies the assertion.
 */
async function runTool(container: string, key: string, instruction: string): Promise<RunOutcome> {
  const prompt = `${CASE_MARKER}_RUN_${key}`;
  const done = `DSYNC_17_RUN_${key}_DONE`;
  const notExposed = `DSYNC_17_RUN_${key}_NOT_EXPOSED`;
  await sendV4PromptAndWaitAccepted(
    `${prompt}: ${instruction}`,
    prompt,
    `${CASE_MARKER}: ${key} execution round was not accepted`,
  );
  const toolCallId = `call_dsync17_${key.toLowerCase()}`;
  let reply: string | null = null;
  const settled = await browser
    .waitUntil(
      async () => {
        if (await hasV4PermissionDialog()) await approveV4Permission();
        const messages = await getV4Messages();
        reply =
          [done, notExposed].find((text) => hasAssistantReplyForUserTurn(messages, prompt, text)) ??
          null;
        return reply !== null;
      },
      { timeout: 120_000 },
    )
    .then(
      () => true,
      () => false,
    );
  if (!settled) {
    const remoteProcesses = await readRemoteProcesses(container);
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "idle",
      `${CASE_MARKER}: ${key} did not return to idle after stop`,
      SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    );
    return {
      exposed: true,
      timedOut: true,
      result: await getLatestUpstreamToolResultByToolCallId(toolCallId),
      remoteProcesses,
    };
  }
  await waitForTurnReply(prompt, reply!);
  return {
    exposed: reply === done,
    timedOut: false,
    result: await getLatestUpstreamToolResultByToolCallId(toolCallId),
  };
}

async function readRowByText(text: string) {
  return await browser.execute((needle) => {
    const row = [
      ...document.querySelectorAll<HTMLElement>('[data-testid^="remote-sync-row-"]'),
    ].find(
      (candidate) =>
        candidate.dataset.syncStatus !== undefined && candidate.textContent?.includes(needle),
    );
    return row ? { status: row.dataset.syncStatus ?? null, text: row.textContent ?? "" } : null;
  }, text);
}

/** Enter the category page, wait until all the listed rows are "Pushed", and wait until they all become "Synchronized" after pushing. */
async function pushCategory(tab: string, rowTexts: string[], timeout = 120_000): Promise<void> {
  await clickTestIdByDom(`remote-sync-tab-${tab}`, {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: Sync dialog has no ${tab} category`,
  });
  for (const text of rowTexts) {
    await browser.waitUntil(async () => (await readRowByText(text))?.status === "push", {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: ${text} in the ${tab} category did not show as 'Push'`,
    });
  }
  await clickTestIdByDom("remote-sync-push", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Push button in the ${tab} category is unavailable`,
  });
  for (const text of rowTexts) {
    await browser.waitUntil(async () => (await readRowByText(text))?.status === "synced", {
      timeout,
      timeoutMsg: `${CASE_MARKER}: ${text} in the ${tab} category did not become 'Synced' after push`,
    });
  }
}

/** Settings → Data synchronization → Only online device → Open the synchronization pop-up window. */
async function openDataSyncDialog(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
  await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "dataSync"), {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Settings page has no data sync section`,
  });
  await waitForTestIdByDom("remote-sync-device-list", {
    timeout: 60_000,
    timeoutMsg: `${CASE_MARKER}: Data sync page has no online devices`,
  });
  await clickTestIdByDom("remote-sync-device-action");
  await waitForTestIdByDom("remote-sync-dialog", { timeout: 30_000 });
}

/** Close the synchronization pop-up window and settings page, and return to the interface before opening settings. */
async function closeDataSyncDialogAndSettings(): Promise<void> {
  // The close button is only in the bottom bar of the overview page.
  await clickTestIdByDom("remote-sync-tab-overview", { timeout: 30_000 });
  await clickTestIdByDom("remote-sync-close", { timeout: 30_000 });
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 30_000 });
  await browser.waitUntil(
    async () => !(await $(`[data-testid="${TID_SETTINGS_PAGE}"]`).isDisplayed()),
    { timeout: 30_000, timeoutMsg: `${CASE_MARKER}: Settings page did not close` },
  );
}

async function readMainPaneSessionId(): Promise<string | null> {
  return await browser.execute(
    (paneTestId) =>
      document.querySelector(`[data-testid="${paneTestId}"]`)?.getAttribute("data-session-id") ??
      null,
    testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID),
  );
}

/** Open the new task page in the remote project and select the model: the warm-up session is established in this step. */
async function openRemoteDraft(task: SSHLifecycleTask, provider: SSHLifecycleProvider) {
  await startDraftFromProject(task.workspacePath, { workspaceIdentity: task.identity });
  await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
    includePlainModelFallback: false,
    providerId: provider.id,
    providerName: provider.name,
  });
  await selectUpstreamThoughtLevelValue(SSH_LIFECYCLE_THOUGHT_LEVEL);
  const tab = await readRemoteTabSnapshot(task.identity, task.workspacePath);
  expect(tab.activeWorkspaceIdentity).toBe(task.identity);
  expect(await readMainPaneSessionId()).toBe("draft");
}

describe(`${CASE_MARKER}: when pushed content becomes available in remote conversations`, () => {
  let provider: SSHLifecycleProvider | null = null;
  let config: SSHRuntimeConfig;
  let container = "";
  let taskA: SSHLifecycleTask;
  let processesAfterTaskA: string[] = [];
  const facts: Record<string, unknown> = {};
  const record = (key: string, value: unknown) => {
    facts[key] = value;
    process.stdout.write(`[${CASE_MARKER}] ${key} ${JSON.stringify(value)}\n`);
  };

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    // Diagnosis: The container will be deleted at the end. First, copy the tail of the log under the remote ~/.pixcode into the artifact.
    if (container) {
      const logs = await execInRemoteContainer(container, [
        "sh",
        "-c",
        'find "$HOME/.pixcode" -maxdepth 5 \\( -name "*.jsonl" -o -name "*.log" -o -name "*.ndjson" \\) -size -50M | while read -r f; do echo "=== $f"; tail -n 2000 "$f"; done',
      ]).catch((error: unknown) => ({ stdout: String(error) }));
      await writeFile(join(artifactDir, "remote-logs.txt"), logs.stdout);
    }
    await writeFile(join(artifactDir, "runtime-usage.json"), `${JSON.stringify(facts, null, 2)}\n`);
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-17-01 The new task page opened before pushing: push the sub-agent, MCP, and command and send them on this page, and the sub-agent will be visible; open another page to push the hook and send it, and the hook will be executed.", async function () {
    this.timeout(40 * 60_000);
    await prepareSSHConnectionPage(CASE_MARKER);
    const prepared = await prepareSSHLifecycle(CASE_MARKER);
    provider = prepared.provider;
    config = prepared.config;
    container = readRemoteDockerContainer(CASE_MARKER);

    await writeLocalContent(getE2EAppDataPaths().homeDir);
    const marketplace = await createPluginLifecycleFixture("1.0.0");
    await addMarketplaceSourceThroughAgent(marketplace.marketplaceRoot);
    await installMarketplacePluginThroughAgent(
      PLUGIN_LIFECYCLE_NAME,
      PLUGIN_LIFECYCLE_MARKETPLACE_ID,
    );

    const controlStart = await getUpstreamRequestRecordCount();
    taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config,
      label: "A",
      provider,
      workspacePath: config.workspacePaths[0],
    });
    // Control: There is nothing on the remote end before pushing, which proves that each mark will not be misjudged as visible.
    const control = factsFromRequest(
      await readTurnRequest(taskA.firstPrompt, controlStart - 1),
      (await countRemoteHookLines(container)) > 0,
    );
    record("control", control);
    expect(Object.values(control).some(Boolean)).toBe(false);
    record("taskALastTurnAt", new Date().toISOString());

    await openRemoteDraft(taskA, provider);
    processesAfterTaskA = await readRemoteAgentProcesses(container);
    record("agentsAfterTaskA", processesAfterTaskA);
    await openDataSyncDialog();
    await pushCategory("subagents", [AGENT_NAME]);
    const subagentPushedAt = Date.now();
    await pushCategory("mcp", [MCP_SERVER]);
    await pushCategory("commands", [COMMAND_NAME]);
    await closeDataSyncDialogAndSettings();
    // Return to the new task page that was opened before pushing (still a draft, no new task is created).
    expect(await readMainPaneSessionId()).toBe("draft");

    record("agentsAfterFirstPush", await readRemoteAgentProcesses(container));
    await waitForSubagentPublishWindow(subagentPushedAt);
    record("draftProbeAfterSubagentPushMs", Date.now() - subagentPushedAt);
    const draft = await sendProbe(container, "DRAFT");
    record("draftTaskId", draft.taskId);
    const draftCommand = await sendCommandProbe("DRAFT");
    record("draftPrewarmedBeforePush", { ...draft.facts, commandExpanded: draftCommand });
    expect(draft.facts.subagentListed).toBe(true);

    // Hook push will rebuild the warm-up session (save consistent with the local settings page), so use a separate new task page:
    // When pushing in the same batch as above, the reconstructed session will also read the MCP, and the fact above that "MCP push is not rebuilt" cannot be detected.
    await openRemoteDraft(taskA, provider);
    await openDataSyncDialog();
    await pushCategory("hooks", [HOOK_MARK]);
    await closeDataSyncDialogAndSettings();
    expect(await readMainPaneSessionId()).toBe("draft");
    const hookDraft = await sendProbe(container, "HOOK_DRAFT");
    record("hookDraftPrewarmedBeforePush", hookDraft.facts);
    expect(hookDraft.facts.hookFired).toBe(true);
  });

  it("DSYNC-17-02 Existing tasks before pushing: push will be sent later, the sub-agent is visible and can run, other content is recorded; Skill is called by name", async function () {
    this.timeout(30 * 60_000);
    await selectV4TaskById(taskA.taskId, 30_000);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: taskA.workspacePath,
      expectedRemoteSessionId: taskA.remoteSessionId,
    });
    record("existingFirstProbeAt", new Date().toISOString());
    const existing = await sendProbe(container, "EXISTING_1");
    expect(existing.taskId).toBe(taskA.taskId);
    const existingCommand = await sendCommandProbe("EXISTING");
    record("existingAfterFirstPush", { ...existing.facts, commandExpanded: existingCommand });

    await openDataSyncDialog();
    await pushCategory("skills", [SKILL_NAME]);
    await pushCategory("plugins", [INLINE_PLUGIN, PLUGIN_LIFECYCLE_MARKETPLACE_ID], 300_000);
    await closeDataSyncDialogAndSettings();
    await selectV4TaskById(taskA.taskId, 30_000);

    const existingAfterAll = await sendProbe(container, "EXISTING_2");
    expect(existingAfterAll.taskId).toBe(taskA.taskId);
    record("existingAfterAllPushes", existingAfterAll.facts);
    const skill = await runTool(
      container,
      "SKILL_EXISTING",
      `Call the Skill tool to load ${SKILL_NAME}, then reply with only DSYNC_17_RUN_SKILL_EXISTING_DONE`,
    );
    record("existingSkillByName", {
      called: skill.exposed,
      isError: skill.result?.isError ?? null,
      bodyReturned: skill.result?.content.includes(SKILL_BODY) ?? false,
    });
    // Existing tasks before pushing not only list the sub-agents, but also actually run them according to the definition of the push.
    const existingAgent = await runTool(
      container,
      "EXISTING_AGENT",
      `Use the Agent tool to run subagent ${AGENT_NAME}, then reply with only DSYNC_17_RUN_EXISTING_AGENT_DONE`,
    );
    record("existingAgentRun", existingAgent);
    record("existingLastTurnAt", new Date().toISOString());
    record("agentsAfterTaskARuns", await readRemoteAgentProcesses(container));
    expect(existing.facts.subagentListed).toBe(true);
    expect(existingAgent.timedOut).toBe(false);
    expect(existingAgent.exposed).toBe(true);
    expect(existingAgent.result?.isError).toBe(false);
    expect(existingAgent.result?.content).toContain(AGENT_DONE);
  });

  it("DSYNC-17-03 Create a new task after push: all six categories of content are visible, MCP, plug-in MCP, Skill, sub-agent are actually executed, hooks are executed, and commands are expanded", async function () {
    this.timeout(30 * 60_000);
    record("agentsBeforeTaskC", await readRemoteAgentProcesses(container));
    await openRemoteDraft(taskA, provider!);
    const fresh = await sendProbe(container, "NEW");
    const processesAfterTaskC = await readRemoteAgentProcesses(container);
    record("agentsAfterTaskCProbe", processesAfterTaskC);
    // Creating a new task does not require restarting the Agent: the user MCP server of task C hangs under the same Agent process that served task A before the push.
    const mcpServerParent = processesAfterTaskC
      .find((line) => line.includes(`"${MCP_SERVER}"`))
      ?.split(" ")[1];
    expect(processesAfterTaskA.some((line) => line.split(" ")[0] === mcpServerParent)).toBe(true);
    record("newTask", fresh.facts);
    expect(fresh.facts).toEqual({
      skillListed: true,
      subagentListed: true,
      mcpTool: true,
      inlinePluginTool: true,
      marketplacePluginTool: true,
      hookFired: true,
    });
    expect(await sendCommandProbe("NEW")).toBe(true);

    const mcp = await runTool(
      container,
      "MCP",
      `Call ${MCP_TOOL} once, then reply with only DSYNC_17_RUN_MCP_DONE`,
    );
    const inline = await runTool(
      container,
      "INLINE",
      `Call ${INLINE_TOOL} once, then reply with only DSYNC_17_RUN_INLINE_DONE`,
    );
    const market = await runTool(
      container,
      "MARKET",
      `Call ${PLUGIN_LIFECYCLE_MCP_TOOL_NAME} once, then reply with only DSYNC_17_RUN_MARKET_DONE`,
    );
    const skill = await runTool(
      container,
      "SKILL_NEW",
      `Call the Skill tool to load ${SKILL_NAME}, then reply with only DSYNC_17_RUN_SKILL_NEW_DONE`,
    );
    const agent = await runTool(
      container,
      "AGENT",
      `Use the Agent tool to run subagent ${AGENT_NAME}, then reply with only DSYNC_17_RUN_AGENT_DONE`,
    );
    const subagentRequests = await countUpstreamRequests({ includes: [AGENT_BODY] });
    record("newTaskRuns", {
      mcp,
      inline,
      market,
      skill: {
        ...skill,
        result: null,
        bodyReturned: skill.result?.content.includes(SKILL_BODY) ?? false,
      },
      agent,
      subagentRequests,
    });
    record("agentsAfterTaskCRuns", await readRemoteAgentProcesses(container));

    for (const run of [mcp, inline, market, skill, agent]) {
      expect(run.timedOut).toBe(false);
      expect(run.exposed).toBe(true);
      expect(run.result?.isError).toBe(false);
    }
    expect(mcp.result?.content.trim()).toBe(MCP_RESULT);
    expect(inline.result?.content.trim()).toBe(INLINE_RESULT);
    expect(market.result?.content.trim()).toBe(MARKET_RESULT);
    expect(skill.result?.content).toContain(SKILL_BODY);
    expect(agent.result?.content).toContain(AGENT_DONE);
    expect(subagentRequests).toBeGreaterThan(0);
  });
});
