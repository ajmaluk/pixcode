/* eslint-disable max-lines -- SSH lifecycle cases share setup/teardown, identity and fault assistance logic, and are maintained centrally to maintain the same security boundary. */
import {
  clickRemoteHostConnect,
  projectSectionSelector,
  waitForProjectRowGone,
  waitForTaskRowInProject,
} from "./project-sidebar.js";
import { removeRemoteProjectEntryForRow } from "./remote-project-handoff-probe.js";
import { TID_TASK_SETTINGS_BUTTON } from "@pixcode/shared/test-ids";
import {
  waitForWorkspaceApp,
  switchToWorkspaceRendererWindow,
  waitForTestIdByDom,
} from "./desktop-app.js";
import {
  seedCustomOpenAIChatCompletionsProvider,
  refreshSeededOpenAIProvidersThroughSettings,
  seedCustomAnthropicMessagesProvider,
} from "./custom-openai-provider.js";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "./upstream-provider.js";
import {
  getUpstreamRequestEvidence,
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "./conversation-session-network.js";
import {
  prepareV4ConversationE2E,
  getV4Messages,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "./v4-conversation.js";
import { hasAssistantReplyForUserTurn } from "./conversation-turn-evidence.js";
import {
  clickLastEnabledSSHDialogButton,
  createSSHReplayTunnel,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  ensureSSHProjectDirectoryStep,
  waitForRemoteTab,
  type ReplayTunnel,
  type SSHConnectionConfig,
  type SSHRuntimeConfig,
  SSH_WORKSPACE_READY_TIMEOUT_MS,
} from "./ssh-remote-p0.js";

export const SSH_LIFECYCLE_MODEL_ID = "e2e-ssh-remote-lifecycle-model";
/** The lifecycle custom model exposes the thinking gear selector, and the playback fixture is pressed without thinking about recording. */
export const SSH_LIFECYCLE_THOUGHT_LEVEL = "disabled";
export const SSH_LIFECYCLE_TURN_TIMEOUT_MS = 2 * 60_000;
let followTurnSequence = 0;

export interface SSHLifecycleTask {
  firstPrompt: string;
  firstReply: string;
  followPrompt: string;
  followReply: string;
  identity: string;
  label: "A" | "B";
  remoteSessionId: string;
  taskId: string;
  workspacePath: string;
}

export interface SSHLifecycleProvider {
  id: string;
  name: string;
  tunnel: ReplayTunnel;
}

export interface SSHLifecycleProviderOptions {
  apiType?: "openai-chat-completions" | "anthropic-messages";
  tunnelUsername?: string;
  // When the remote port is the same as the replay port of the local machine, the same provider baseURL can also be directly connected to the local machine; it is used in cases where both the local and the remote end need to send messages.
  mirrorLocalPort?: boolean;
}

export async function createSSHLifecycleProvider(
  config: SSHConnectionConfig,
  caseMarker: string,
  options: SSHLifecycleProviderOptions = {},
): Promise<SSHLifecycleProvider> {
  const tunnel = await createSSHReplayTunnel(config, caseMarker, {
    ...(options.tunnelUsername ? { username: options.tunnelUsername } : {}),
    ...(options.mirrorLocalPort ? { mirrorLocalPort: true } : {}),
  });

  try {
    const provider =
      options.apiType === "anthropic-messages"
        ? await seedCustomAnthropicMessagesProvider({
            baseURL: `${tunnel.baseURL}/anthropic`,
            modelId: SSH_LIFECYCLE_MODEL_ID,
            providerId: `e2e-ssh-remote-lifecycle-${Date.now()}`,
            providerName: `SSH remote lifecycle ${Date.now()}`,
          })
        : await seedCustomOpenAIChatCompletionsProvider({
            baseURL: tunnel.baseURL,
            modelId: SSH_LIFECYCLE_MODEL_ID,
            providerId: `e2e-ssh-remote-lifecycle-${Date.now()}`,
            providerName: `SSH remote lifecycle ${Date.now()}`,
          });
    // Only the local model is prepared here; the use case continues to verify the remote provisioning through a real connection.
    // Explicitly refresh the Registry to avoid relying on file polling delays or repeated testing of new forms in the settings page.
    const beforeRefresh = await readRemoteTabSnapshot();
    await refreshSeededOpenAIProvidersThroughSettings([provider.name], {
      workspacePath: beforeRefresh.activeWorkspacePath,
    });
    return { ...provider, tunnel };
  } catch (error) {
    await tunnel.close();
    throw error;
  }
}

export async function connectSSHWorkspaceAndSendFirstTurn(options: {
  caseMarker: string;
  config: SSHConnectionConfig;
  provider: SSHLifecycleProvider;
  label: "A" | "B";
  workspacePath: string;
}): Promise<SSHLifecycleTask> {
  // The global connection portal does not rely on empty drafts; avoiding the need to create additional local directories and trigger workspace switches in preparation for SSH.
  await openSSHRemoteDialog(options.caseMarker);
  await fillSSHPasswordSettings(options.config);
  await clickLastEnabledSSHDialogButton(options.caseMarker);
  await ensureSSHProjectDirectoryStep(options.config, options.caseMarker);
  await selectSSHRemoteDirectory(options.workspacePath, options.caseMarker);
  await waitForWorkspaceApp(options.workspacePath, SSH_WORKSPACE_READY_TIMEOUT_MS);

  const tab = await waitForRemoteTab({
    caseMarker: options.caseMarker,
    expectedPath: options.workspacePath,
  });
  expect(tab.remoteKind).toBe("ssh");
  expect(tab.remoteHost).toBe(options.config.host);
  expect(tab.secretPersistedInTab).toBe(false);
  if (!tab.remoteSessionId) {
    throw new Error(`${options.caseMarker}: workspace ${options.label} is missing remoteSessionId`);
  }
  if (!tab.workspaceIdentity) {
    throw new Error(
      `${options.caseMarker}: workspace ${options.label} is missing a stable workspaceIdentity`,
    );
  }

  await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
    includePlainModelFallback: false,
    providerId: options.provider.id,
    providerName: options.provider.name,
  });
  // Bug reason: The product requires the user to explicitly select the thinking gear after switching to a new model, and the send key remains disabled when not selected;
  // 09-09 This step was lost when restoring the helper. The first issue was waiting for the send key to time out at sendV4Prompt.
  await selectUpstreamThoughtLevelValue(SSH_LIFECYCLE_THOUGHT_LEVEL);
  // Root cause: The remote draft has been opened during project creation, and then clicking the global "New Task" will switch to the local uncategorized directory and reset the model.
  // Even let replays perform attribution by masking errors. Reuse project drafts and check authoritative workspace identity before sending.
  const draft = await readRemoteTabSnapshot(tab.workspaceIdentity, options.workspacePath);
  expect(draft.activeWorkspaceIdentity).toBe(tab.workspaceIdentity);
  expect(draft.activeWorkspacePath).toBe(options.workspacePath);

  // The fixture contract uses stable case/label marking; the run identity is isolated by the E2E profile.
  const marker = options.caseMarker.startsWith("E2E_")
    ? `${options.caseMarker}_${options.label}`
    : `E2E_${options.caseMarker}_${options.label}`;
  const replyMarker = options.caseMarker.startsWith("E2E_")
    ? options.caseMarker.slice("E2E_".length)
    : options.caseMarker;
  const task = {
    firstPrompt: `${marker}_FIRST_PROMPT`,
    firstReply: `${replyMarker}_REPLY`,
    followPrompt: `${marker}_FOLLOW_PROMPT`,
    followReply: `${replyMarker}_REPLY`,
  };
  const requestStart = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `${task.firstPrompt}: reply only with ${task.firstReply}`,
    task.firstPrompt,
    `${options.caseMarker}: workspace ${options.label} first input was not accepted`,
  );
  // The first leg was just preparation for history. Fast replay can complete before the DOM accepts the barrier; business running window
  // Verified individually by the controlled-stream of each case, the probe cannot be required to hit a transient that has passed.
  const running = await waitForV4ConversationState(
    (snapshot) => Boolean(snapshot.taskId && snapshot.taskId !== "draft"),
    `${options.caseMarker}: workspace ${options.label} first input did not create a session`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  );
  if (!running.taskId) {
    throw new Error(`${options.caseMarker}: workspace ${options.label} first input had no taskId`);
  }

  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [task.firstPrompt] },
    `${options.caseMarker}: workspace ${options.label} first input did not reach the provider`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    { afterIndex: requestStart - 1 },
  );
  await waitForV4AssistantMessageContaining(task.firstReply, SSH_LIFECYCLE_TURN_TIMEOUT_MS);
  await waitForV4ConversationState(
    (snapshot) =>
      snapshot.taskId === running.taskId && snapshot.state === "idle" && snapshot.queueCount === 0,
    `${options.caseMarker}: workspace ${options.label} first input did not return to idle`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  );

  return {
    ...task,
    identity: tab.workspaceIdentity,
    label: options.label,
    remoteSessionId: tab.remoteSessionId,
    taskId: running.taskId,
    workspacePath: options.workspacePath,
  };
}

export async function sendSSHFollowTurn(
  task: SSHLifecycleTask,
  caseMarker: string,
  foreignPrompt?: string,
): Promise<void> {
  await selectV4TaskById(task.taskId, 30_000);
  await waitForRemoteTab({
    caseMarker,
    expectedIdentity: task.identity,
    expectedPath: task.workspacePath,
    expectedRemoteSessionId: task.remoteSessionId,
  });
  const requestStart = await getUpstreamRequestRecordCount();
  // Stable fixture prefixes are retained; each renewal is marked independently within the same worker to avoid waiting for historical replies to be satisfied.
  const followMarker = `${task.followPrompt}:turn-${++followTurnSequence}:`;
  const requestQuery = {
    excludes: ["CRITICAL: Respond with TEXT ONLY", ...(foreignPrompt ? [foreignPrompt] : [])],
    includes: [task.firstPrompt],
    lastUserMessageIncludes: [followMarker],
  };
  await sendV4PromptAndWaitAccepted(
    `${followMarker} reply only with ${task.followReply}`,
    followMarker,
    `${caseMarker}: workspace ${task.label} follow-up input was not accepted`,
  );
  await waitForUpstreamRequest(
    requestQuery,
    `${caseMarker}: workspace ${task.label} follow-up history or target workspace is wrong`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
    { afterIndex: requestStart - 1 },
  );
  await browser.waitUntil(
    async () => hasAssistantReplyForUserTurn(await getV4Messages(), followMarker, task.followReply),
    {
      timeout: SSH_LIFECYCLE_TURN_TIMEOUT_MS,
      timeoutMsg: `${caseMarker}: workspace ${task.label} this follow-up produced no new assistant reply`,
    },
  );
  await waitForV4ConversationState(
    (snapshot) =>
      snapshot.taskId === task.taskId && snapshot.state === "idle" && snapshot.queueCount === 0,
    `${caseMarker}: workspace ${task.label} follow-up did not return to idle`,
    SSH_LIFECYCLE_TURN_TIMEOUT_MS,
  );
  await browser.waitUntil(
    async () => {
      const requests = await getUpstreamRequestEvidence(requestQuery, {
        afterIndex: requestStart - 1,
      });
      return (
        requests.length === 1 &&
        requests[0]!.status === "complete" &&
        requests[0]!.statusCode === 200
      );
    },
    {
      timeout: 15_000,
      timeoutMsg: `${caseMarker}: workspace ${task.label} follow-up was not a complete successful model request`,
    },
  );
}

/**
 * Remove the remote project entry from the local sidebar. Corresponds to the old "Remove SSH workspace":
 * Under the virtual project, the remote organization state remains on the remote end. Only the entry and cache are removed locally, and remote deletion is not triggered.
 * This action is no longer provided in the online project menu, and the local portal service is directly called here.
 */
export async function removeRemoteProjectEntry(
  workspacePath: string,
  caseMarker: string,
): Promise<void> {
  await removeRemoteProjectEntryForRow(projectSectionSelector(workspacePath));
  await waitForProjectRowGone(workspacePath, {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Remote project ${workspacePath} is still in the sidebar after removal`,
  });
}

export type RemoteWorkspaceFaultOutcome = "retained-disconnected" | "self-healed";

export async function waitForRemoteWorkspaceFaultSettled(
  identity: string,
  caseMarker: string,
  staleSessionId: string | null,
  probeContext?: () => Promise<unknown>,
): Promise<RemoteWorkspaceFaultOutcome> {
  // After the remote server hangs up, there are two legal paths: stopping in the disconnected reserved state and waiting for the user to click to reconnect;
  // Or the product itself pulls up a new server and replaces it with a new remoteSessionId. The actual test on the server is the latter.
  // (On-site sessionsBeforeFault.A=9effdcc2…, read 9dcde31a… when timed out, remote status.json
  // Already new pid + state: "ready"). Only recognizing the former will misjudge self-healing as "not entering the disconnected state".
  // What this judgment really needs to be observed is that the session before the failure must not continue to be used after the failure.
  let outcome: RemoteWorkspaceFaultOutcome | null = null;
  let lastProbe: unknown = "not-probed";
  await browser
    .waitUntil(
      async () => {
        try {
          const snapshot = await readRemoteTabSnapshot(identity);
          lastProbe = {
            workspaceIdentity: snapshot.workspaceIdentity,
            remoteSessionId: snapshot.remoteSessionId,
          };
          if (snapshot.workspaceIdentity !== identity) return false;
          if (snapshot.remoteSessionId === null) {
            outcome = "retained-disconnected";
            return true;
          }
          if (staleSessionId !== null && snapshot.remoteSessionId !== staleSessionId) {
            outcome = "self-healed";
            return true;
          }
          return false;
        } catch (error) {
          lastProbe = { error: error instanceof Error ? error.message : String(error) };
          return false;
        }
      },
      { timeout: SSH_WORKSPACE_READY_TIMEOUT_MS },
    )
    .catch(async (error: unknown) => {
      const context = probeContext
        ? await probeContext().catch((probeError: unknown) => ({
            probeError: probeError instanceof Error ? probeError.message : String(probeError),
          }))
        : null;
      throw new Error(
        `${caseMarker}: After the remote server failure, the workspace neither entered the disconnected preserved state nor switched to a new session (stale=${staleSessionId ?? "unknown"}); state: ${JSON.stringify(lastProbe)}; context: ${JSON.stringify(context)}`,
        { cause: error },
      );
    });
  if (outcome === null) {
    throw new Error(`${caseMarker}: Failure handling outcome was not determined`);
  }
  return outcome;
}

export async function waitForRemoteWorkspaceDisconnected(
  identity: string,
  caseMarker: string,
  // Supplementary facts about fetching again after timeout (whether there is still a server process on the remote end at this moment and what the sessionId was before the failure).
  // Only by comparing the sessionId can we distinguish between "the product has not detected a broken link" and "the product has self-healed and reconnected (changed to a new session)".
  probeContext?: () => Promise<unknown>,
): Promise<void> {
  // Facts on site: This judgment swallows up the exception of readRemoteTabSnapshot completely, making it indistinguishable after timeout.
  // "The tab is still there but the remoteSessionId has not been cleared" (the product did not detect a broken link) and "tab disappeared directly"
  // (The reserved state itself is not implemented). Record the last detection result before throwing it.
  let lastProbe: unknown = "not-probed";
  await browser
    .waitUntil(
      async () => {
        try {
          const snapshot = await readRemoteTabSnapshot(identity);
          lastProbe = {
            workspaceIdentity: snapshot.workspaceIdentity,
            remoteSessionId: snapshot.remoteSessionId,
          };
          return snapshot.workspaceIdentity === identity && snapshot.remoteSessionId === null;
        } catch (error) {
          lastProbe = { error: error instanceof Error ? error.message : String(error) };
          return false;
        }
      },
      { timeout: SSH_WORKSPACE_READY_TIMEOUT_MS },
    )
    .catch(async (error: unknown) => {
      const context = probeContext
        ? await probeContext().catch((probeError: unknown) => ({
            probeError: probeError instanceof Error ? probeError.message : String(probeError),
          }))
        : null;
      throw new Error(
        `${caseMarker}: remote workspace did not enter the disconnected preserved state (expected identity=${identity}); state: ${JSON.stringify(lastProbe)}; context: ${JSON.stringify(context)}`,
        { cause: error },
      );
    });
}

/** Click the connect button of the host group to which the remote project belongs; corresponding to the old "Reconnect SSH workspace". */
export async function reconnectRemoteProjectHost(
  workspacePath: string,
  caseMarker: string,
): Promise<void> {
  await clickRemoteHostConnect(workspacePath, {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: Remote project ${workspacePath} did not show a usable reconnect button`,
  });
}

export async function listRemotePixCodeServerPids(config: SSHConnectionConfig): Promise<number[]> {
  const result = await runSSHCommand(config, "ps -eo pid=,args=");
  if (result.code !== 0) {
    throw new Error(`Could not read the remote pixcode-server PID: ${result.stderr}`);
  }
  // Reason for the defect: This originally matched `pixcode-server.cjs`, but the release layout of 3.12 has already replaced daemon with
  // <release>/runtime/server-cli.js serve --supervisor (the worker process is server-core.js). old name
  // It does not exist at the remote end. The matching result is always an empty array. SSH-P0-LIFE-02 will only report before=/current= all empty.
  // It cannot be seen that it is a detection failure rather than a failure of the product to start the server (full server test on 2026-09-15).
  // Only one role of daemon is recognized: core is pulled up by daemon. If included together, "exactly one new connection will be added at one time"
  // The contract is no longer established.
  return result.stdout
    .split("\n")
    .flatMap((line) => {
      const match = line.match(/^\s*(\d+)\s+.*server-cli\.js\s+serve\b/u);
      return match ? [Number.parseInt(match[1]!, 10)] : [];
    })
    .filter((pid) => Number.isSafeInteger(pid) && pid > 0);
}

// The worker process (server-core.js) started by daemon. Fault injection must be stopped together with it, otherwise the daemon will die.
// The core is still serving the established session, and the UI will not enter the disconnected state at all.
async function listRemoteServerCorePids(
  config: SSHConnectionConfig,
  parentPid?: number,
): Promise<number[]> {
  const result = await runSSHCommand(config, "ps -eo pid=,ppid=,args=");
  if (result.code !== 0) {
    throw new Error(`Could not read the remote pixcode server core PID: ${result.stderr}`);
  }
  return result.stdout
    .split("\n")
    .flatMap((line) => {
      const match = line.match(/^\s*(\d+)\s+(\d+)\s+.*server-core\.js\b/u);
      if (!match) return [];
      const pid = Number.parseInt(match[1]!, 10);
      const ppid = Number.parseInt(match[2]!, 10);
      if (parentPid !== undefined && ppid !== parentPid) return [];
      return [pid];
    })
    .filter((pid) => Number.isSafeInteger(pid) && pid > 0);
}

export async function stopOwnedSSHServer(
  config: SSHConnectionConfig,
  beforePids: readonly number[],
  caseMarker: string,
): Promise<number> {
  const currentPids = await listRemotePixCodeServerPids(config);
  const owned = currentPids.filter((pid) => !beforePids.includes(pid));
  if (owned.length !== 1) {
    throw new Error(
      `${caseMarker}: Only one pixcode-server created by this case may be terminated; before=${beforePids.join(",")}, current=${currentPids.join(",")}`,
    );
  }
  const pid = owned[0]!;
  // Reason for the defect: The daemon is server-cli.js serve --supervisor, which actually serves the session.
  // server-core.js. When only TERM daemon is used, the core continues to serve the established session, and the UI will not enter the disconnected reserved state.
  // (In actual testing, remoteSessionId is always a valid id). The order must be to stop the daemon first - its job is to stop
  // Pull the collapsed core back - then stop the core, and finally wait for both to exit.
  const corePids = await listRemoteServerCorePids(config, pid);
  const result = await runSSHCommand(config, `kill -TERM -- ${pid}`);
  if (result.code !== 0) {
    throw new Error(
      `${caseMarker}: Failed to terminate remote pixcode-server ${pid}: ${result.stderr}`,
    );
  }
  if (corePids.length > 0) {
    await runSSHCommand(config, `kill -TERM -- ${corePids.join(" ")}`).catch(() => undefined);
  }
  await browser.waitUntil(
    async () => {
      const [daemons, cores] = await Promise.all([
        listRemotePixCodeServerPids(config),
        listRemoteServerCorePids(config),
      ]);
      return !daemons.includes(pid) && corePids.every((corePid) => !cores.includes(corePid));
    },
    {
      timeout: SSH_WORKSPACE_READY_TIMEOUT_MS,
      timeoutMsg: `${caseMarker}: Remote pixcode-server ${pid} (core=${corePids.join(",") || "none"}) did not exit`,
    },
  );
  return pid;
}

export async function waitForRendererAfterColdRestart(caseMarker: string): Promise<void> {
  // Cold restart must reuse the handle/target intersection check; the bare CDP targetId may still be bound to the transition page.
  // Here we only wait for the main interface to be operable, and do not force the switch to the local project to retain the acceptance status of remote recovery.
  await switchToWorkspaceRendererWindow("", 60_000);
  await waitForTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 60_000,
    timeoutMsg: `${caseMarker}: The main UI is not ready after the cold restart`,
  });
}

/** The task line must be restored to its corresponding project section in the workspace without an error mark. */
export async function readTaskRowInProject(
  task: SSHLifecycleTask,
  caseMarker: string,
): Promise<void> {
  await waitForTaskRowInProject(task.taskId, task.workspacePath, {
    timeout: 30_000,
    timeoutMsg: `${caseMarker}: task ${task.label} did not restore into the correct project`,
  });
}

export async function prepareSSHLifecycle(
  caseMarker: string,
  options: SSHLifecycleProviderOptions = {},
): Promise<{
  config: SSHRuntimeConfig;
  initialHosts: Array<{ name: string; pid: number }>;
  provider: SSHLifecycleProvider;
}> {
  const config = readSSHRuntimeConfig(caseMarker);
  await prepareV4ConversationE2E({ skipProvider: true });
  const initialHosts = await readHostProcesses();
  expect(initialHosts).toHaveLength(1);
  const provider = await createSSHLifecycleProvider(config, caseMarker, options);
  return { config, initialHosts, provider };
}

export interface RemoteProcessIdentity {
  pid: number;
  ppid?: number;
  startTicks: number;
  cwd?: string;
}

export async function readRemoteCoreIdentity(
  config: SSHConnectionConfig,
  caseMarker: string,
): Promise<{
  pid: number;
  supervisorPid: number;
  startTicks: number;
  state: string;
  generation: number;
}> {
  const statusResult = await runSSHCommand(config, 'cat "$HOME/.pixcode/server/run/status.json"');
  if (statusResult.code !== 0) {
    throw new Error(`${caseMarker}: Could not read the remote Core status: ${statusResult.stderr}`);
  }
  const status = JSON.parse(statusResult.stdout) as {
    pid?: number;
    state?: string;
    generation?: number;
  };
  const corePid = status.pid;
  if (typeof corePid !== "number" || !Number.isSafeInteger(corePid) || corePid <= 0) {
    throw new Error(`${caseMarker}: Core status has no valid pid`);
  }
  const proc = await runSSHCommand(
    config,
    `pid=${corePid}; test -r /proc/$pid/stat && awk '{print $4" "$22}' /proc/$pid/stat`,
  );
  const [supervisorText, startTicksText] = proc.stdout.trim().split(/\s+/u);
  const supervisorPid = Number.parseInt(supervisorText ?? "", 10);
  const startTicks = Number.parseInt(startTicksText ?? "", 10);
  if (!Number.isSafeInteger(supervisorPid) || !Number.isSafeInteger(startTicks)) {
    throw new Error(`${caseMarker}: Core /proc identity is incomplete: ${proc.stdout.trim()}`);
  }
  return {
    pid: corePid,
    supervisorPid,
    startTicks,
    state: status.state ?? "unknown",
    generation: status.generation ?? 0,
  };
}

export async function listRemoteAgentProcesses(
  config: SSHConnectionConfig,
): Promise<Array<RemoteProcessIdentity & { cwd: string }>> {
  // CLI will rename argv to pixcode-cli; the old full-text regular expression will miss the real Agent and will also hit the query shell.
  // Filter by direct child processes of Core first, then read the /proc identity to exclude SSH commands and Agent-derived plugins.
  const corePids = new Set(await listRemoteServerCorePids(config));
  const processes = await runSSHCommand(config, "ps -eo pid=,ppid=,args=");
  if (processes.code !== 0) throw new Error(`Could not read remote processes: ${processes.stderr}`);
  const pids = processes.stdout.split("\n").flatMap((line) => {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/u);
    if (!match || !corePids.has(Number(match[2]))) return [];
    const command = match[3]!;
    return /^pixcode-cli(?:\s|$)/u.test(command) || /\bapp-server\s+--stdio\b/u.test(command)
      ? [Number(match[1])]
      : [];
  });
  if (pids.length === 0) return [];
  const result = await runSSHCommand(
    config,
    `for pid in ${pids.join(" ")}; do ` +
      "ppid=$(ps -o ppid= -p \"$pid\" | tr -d ' '); " +
      "ticks=$(awk '{print $22}' /proc/$pid/stat 2>/dev/null); " +
      'cwd=$(readlink /proc/$pid/cwd 2>/dev/null); printf \'%s\\t%s\\t%s\\t%s\\n\' "$pid" "$ppid" "$ticks" "$cwd"; done',
  );
  if (result.code !== 0) throw new Error(`Could not read remote Agent processes: ${result.stderr}`);
  return result.stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      const [pidText, ppidText, ticksText, ...cwdParts] = line.split("\t");
      const pid = Number.parseInt(pidText ?? "", 10);
      const startTicks = Number.parseInt(ticksText ?? "", 10);
      if (!Number.isSafeInteger(pid) || !Number.isSafeInteger(startTicks)) return [];
      const ppid = Number.parseInt(ppidText ?? "", 10);
      return [
        {
          pid,
          ...(Number.isSafeInteger(ppid) ? { ppid } : {}),
          startTicks,
          cwd: cwdParts.join("\t"),
        },
      ];
    });
}

export async function terminateRemoteProcess(
  config: SSHConnectionConfig,
  process: RemoteProcessIdentity,
  caseMarker: string,
): Promise<void> {
  const current = await runSSHCommand(
    config,
    `test -r /proc/${process.pid}/stat && awk '{print $22}' /proc/${process.pid}/stat || true`,
  );
  if (Number.parseInt(current.stdout.trim(), 10) !== process.startTicks) return;
  const killed = await runSSHCommand(config, `kill -TERM -- ${process.pid}`);
  if (killed.code !== 0)
    throw new Error(
      `${caseMarker}: Failed to terminate remote process ${process.pid}: ${killed.stderr}`,
    );
  await browser.waitUntil(
    async () =>
      (
        await runSSHCommand(
          config,
          `test -r /proc/${process.pid}/stat && awk '{print $22}' /proc/${process.pid}/stat || true`,
        )
      ).stdout.trim() !== String(process.startTicks),
    {
      timeout: SSH_WORKSPACE_READY_TIMEOUT_MS,
      interval: 500,
      timeoutMsg: `${caseMarker}: Remote process ${process.pid} did not exit`,
    },
  );
}
