import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity, providerProvisioningResultSchema } from "@pixcode/shared";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  createSSHLifecycleProvider,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openSSHRemoteDialog,
  openSSHSourceDirectory,
  readDualSSHRuntimeConfig,
  readHostProcesses,
  readRemoteTabSnapshot,
  readSSHRuntimeConfig,
  runSSHCommand,
  selectSSHRemoteDirectory,
  waitForRemoteTab,
  completeSSHProjectConnection,
  waitForSSHDirectoryStep,
  type SSHConnectionConfig,
} from "#e2e/helpers/ssh-remote-p0";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_ENTRY_ATTRIBUTION";
const REPLY = "R3_ENTRY_ATTRIBUTION_REPLY";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-entry-attribution",
);

async function readProvisioningApplied(config: SSHConnectionConfig): Promise<number> {
  const result = await runSSHCommand(
    config,
    'cat "$HOME/.pixcode/v2/runtime/provider/provisioning.json"',
  );
  // When the old path does not exist, before/after both become 0, which will make the entire synchronization assertion false.
  expect(result.code).toBe(0);
  const state: unknown = JSON.parse(result.stdout);
  if (
    !state ||
    typeof state !== "object" ||
    !("records" in state) ||
    !Array.isArray(state.records)
  ) {
    throw new Error(`${CASE_MARKER}: Remote Provisioning journal is missing records`);
  }
  // Each item in journal is { syncId, result }; status is in result, and the real success record cannot be mistakenly counted as zero.
  return state.records.filter((record) => {
    if (!record || typeof record !== "object" || !("result" in record)) {
      throw new Error(`${CASE_MARKER}: Remote Provisioning record is missing result`);
    }
    const result = providerProvisioningResultSchema.parse(record.result);
    expect(result.syncId).toBe(record.syncId);
    return result.status === "applied";
  }).length;
}

async function readActiveDraftTarget(): Promise<{
  identity: string | null;
  path: string | null;
  sourceId: string | null;
}> {
  const active = await readRemoteTabSnapshot();
  const identity = active.activeWorkspaceIdentity;
  return {
    identity,
    path: active.activeWorkspacePath,
    sourceId: identity ? (parseRemoteWorkspaceIdentity(identity)?.sourceServerId ?? null) : null,
  };
}

async function sendAndResolve(marker: string): Promise<string> {
  const start = await getUpstreamRequestRecordCount();
  await sendV4PromptAndWaitAccepted(
    `${marker} reply with only ${REPLY}`,
    marker,
    `${CASE_MARKER}: ${marker} was not accepted`,
  );
  const running = await waitForV4ConversationState(
    (s) => Boolean(s.taskId && s.taskId !== "draft"),
    `${CASE_MARKER}: ${marker} did not create a task`,
    60_000,
  );
  await waitForUpstreamRequest(
    { lastUserMessageIncludes: [marker] },
    `${CASE_MARKER}: ${marker} did not reach replay`,
    90_000,
    { afterIndex: start - 1 },
  );
  await waitForV4AssistantMessageContaining(REPLY, 90_000);
  await waitForV4ConversationState(
    (s) => s.taskId === running.taskId && s.state === "idle",
    `${CASE_MARKER}: ${marker} did not complete`,
    90_000,
  );
  return running.taskId!;
}

describe(`${CASE_MARKER}: target attribution for global new/project entries under two Sources and a second project in the same Environment`, () => {
  let providerA: SSHLifecycleProvider | null = null;
  let providerB: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "entry-attribution.json"), JSON.stringify(facts, null, 2));
    await providerA?.tunnel.close().catch(() => undefined);
    await providerB?.tunnel.close().catch(() => undefined);
    providerA = null;
    providerB = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-ID-05/PRV-03 Global new local unclassified tasks and new projects maintain cross-Source ownership; the same Environment second project shares the same lane without the second first connection write", async function () {
    this.timeout(35 * 60_000);
    const dual = readDualSSHRuntimeConfig(CASE_MARKER);
    const [targetA, targetB] = dual.targets;
    const paths = readSSHRuntimeConfig(CASE_MARKER).workspacePaths;
    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    expect(initialHosts).toHaveLength(1);

    // Source A: There is project a (including task).
    providerA = await createSSHLifecycleProvider(targetA, `${CASE_MARKER}_A`, {
      tunnelUsername: "tunnel",
    });
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: targetA,
      label: "A",
      provider: providerA,
      workspacePath: paths[0],
    });
    const sourceA = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId ?? "";
    expect(sourceA).toBeTruthy();

    // Source B: independent project with the same path.
    providerB = await createSSHLifecycleProvider(targetB, `${CASE_MARKER}_B`, {
      tunnelUsername: "tunnel",
    });
    await openSSHRemoteDialog(CASE_MARKER);
    await fillSSHPasswordSettings(targetB);
    await clickLastEnabledSSHDialogButton(CASE_MARKER);
    // B is a brand new container: the first connection must be confirmed by "Install and Continue" (inline in the connecting step),
    // And when connect-and-chat is completed, the wizard will be closed as a whole. If this step is missing, install and confirm the suspension, B's
    // The conversation can never be opened (0910 real hammer: install-required appears 300ms after submit, no one clicks).
    await waitForSSHDirectoryStep(CASE_MARKER);
    const convB = await completeSSHProjectConnection(
      { ...targetB, workspacePaths: paths },
      CASE_MARKER,
    );
    const sourceB = parseRemoteWorkspaceIdentity(convB.workspaceIdentity!)?.sourceServerId ?? "";
    expect(sourceB).toBeTruthy();
    expect(sourceB).not.toBe(sourceA);
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: providerB.id,
      providerName: providerB.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const convBTask = await sendAndResolve(`${CASE_MARKER}_B_CONV`);
    facts.sources = {
      sourceA,
      sourceB,
      projectA: taskA.identity,
      conversationB: convB.workspaceIdentity,
    };
    const appliedBBefore = await readProvisioningApplied(targetB);
    expect(appliedBBefore).toBeGreaterThan(0);

    // ID-05 ①: The unclassified entry is a local control; when creating a new project in a remote project, the Source A project must be explicitly selected.
    await selectV4TaskById(taskA.taskId);
    // New in the upper left corner inherits the current project; the plus sign in the task partition clearly creates a local uncategorized draft.
    await $('[data-testid="virtual-project-new-task"]').click();
    await browser.waitUntil(async () => (await readActiveDraftTarget()).identity === null);
    const localDraft = await readActiveDraftTarget();
    facts.globalNewTaskDraft = localDraft;
    expect(localDraft.identity).toBeNull();
    expect(localDraft.sourceId).toBeNull();
    await startDraftFromProject(paths[0], { workspaceIdentity: taskA.identity });
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: providerA.id,
      providerName: providerA.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const globalDraft = await readActiveDraftTarget();
    facts.projectNewTaskDraft = globalDraft;
    expect(globalDraft.identity).toBe(taskA.identity);
    expect(globalDraft.path).toBe(paths[0]);
    const globalTask = await sendAndResolve(`${CASE_MARKER}_GLOBAL`);
    const globalTab = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: paths[0],
    });
    expect(globalTab.remoteSessionId).toBe(taskA.remoteSessionId);
    facts.projectNewTask = { taskId: globalTask, identity: globalTab.workspaceIdentity };

    // ID-05 ②: After activating B, the new project still belongs to B project and cannot fall back to the same path project of A.
    await selectV4TaskById(convBTask);
    await startDraftFromProject(paths[0], { workspaceIdentity: convB.workspaceIdentity! });
    const devBDraft = await readActiveDraftTarget();
    facts.deviceBDraft = devBDraft;
    expect(devBDraft.sourceId).toBe(sourceB);
    expect(devBDraft.identity).toBe(convB.workspaceIdentity);
    expect(devBDraft.identity).not.toBe(taskA.identity);
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: providerB.id,
      providerName: providerB.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const devBTask = await sendAndResolve(`${CASE_MARKER}_DEVB`);
    const devBState = await getV4ConversationState();
    facts.deviceBTask = {
      taskId: devBTask,
      state: devBState.state,
      previousConversationTask: convBTask,
    };
    expect(devBTask).not.toBe(convBTask);
    const devBTab = await readRemoteTabSnapshot(convB.workspaceIdentity!);
    expect(devBTab.activeWorkspaceIdentity).toBe(convB.workspaceIdentity);

    // ID-05 ③: After switching back to A, the new one still belongs to A, and its project attachment is reused.
    await selectV4TaskById(taskA.taskId);
    await startDraftFromProject(paths[0], { workspaceIdentity: taskA.identity });
    const devADraft = await readActiveDraftTarget();
    facts.deviceADraft = devADraft;
    expect(devADraft.sourceId).toBe(sourceA);
    expect(devADraft.identity).toBe(taskA.identity);
    expect(parseRemoteWorkspaceIdentity(devADraft.identity ?? "")?.workspacePath ?? null).toBe(
      paths[0],
    );
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: providerA.id,
      providerName: providerA.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    const devATask = await sendAndResolve(`${CASE_MARKER}_DEVA`);
    const devATab = await readRemoteTabSnapshot(devADraft.identity!);
    facts.deviceATask = {
      taskId: devATask,
      identity: devATab.workspaceIdentity,
      remoteSessionId: devATab.remoteSessionId,
      projectRemoteSessionId: taskA.remoteSessionId,
    };
    expect(devATab.remoteSessionId).toBeTruthy();
    expect(devATab.remoteSessionId).toBe(taskA.remoteSessionId);

    // PRV-03: Source B already has Environment (conversation online), open the second project b → total lane, provisioning does not write the second first connection.
    await openSSHSourceDirectory(targetB, CASE_MARKER);
    await waitForSSHDirectoryStep(CASE_MARKER);
    await selectSSHRemoteDirectory(paths[1], CASE_MARKER);
    const projectB = await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedPath: paths[1],
      timeoutMs: 120_000,
    });
    expect(parseRemoteWorkspaceIdentity(projectB.workspaceIdentity!)?.sourceServerId).toBe(sourceB);
    await browser.pause(5_000);
    const appliedBAfter = await readProvisioningApplied(targetB);
    const coreB = await runSSHCommand(
      targetB,
      'tr -d "\\n " < "$HOME/.pixcode/server/run/status.json" | cut -c1-200; pgrep -fc "app-server --stdio" || true',
    );
    facts.secondProjectOnB = {
      identity: projectB.workspaceIdentity,
      remoteSessionId: projectB.remoteSessionId,
      provisioningApplied: { before: appliedBBefore, after: appliedBAfter },
      remoteStatus: coreB.stdout.trim().split("\n"),
    };
    expect(appliedBAfter).toBe(appliedBBefore);
    expect(await readHostProcesses()).toEqual(initialHosts);
  });
});
