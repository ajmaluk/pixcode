// Orchestration of managed worktrees (docs/git/worktree.md §3.3–§3.6, §3.11, §8).
// This service is the only executor of the worktree life cycle; git operations, task lines, session commands, and terminal queries are all completed through the injection port.
// Created records are only in memory and are the only data source in the creation phase; renderer only subscribes and does not calculate.
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { Emitter } from "@pixcode/rpc";
import {
  MANAGED_WORKTREE_OUTPUT_LIMIT,
  type CreateManagedWorktreeResult,
  type ManagedWorktreeCreation,
  type ManagedWorktreeCreationSettlement,
  type ManagedWorktreeError,
} from "@pixcode/shared";
import {
  isPathInside,
  mapProjectRootsIntoWorktree,
  isSamePath,
} from "@pixcode/shared/managed-worktree";
import {
  COMMAND_QUERY_UNAVAILABLE_REASON,
  type CommandAck,
  type CommandEnvelope,
  type CommandKey,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { ManagedWorktreeServicePorts } from "#src/managed-worktree-tasks/ports.js";
import { createWorktreeRemoval, errorOf } from "#src/managed-worktree-tasks/removal.js";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import type {
  IManagedWorktreeService,
  ManagedWorktreeGroup,
  ManagedWorktreeWorkspace,
  StartManagedWorktreeCreationResult,
} from "./contract.js";

const log = createServiceLogger("managed-worktree");
/** Unable to confirm whether the last session command was executed; the caller cannot do destructive cleanup (§3.5). */
const COMMAND_UNCONFIRMED_ERROR = "worktree.command-unconfirmed";
/** There are still busy sessions in the residual worktree and cannot be deleted. */
const WORKTREE_IN_USE_ERROR = "worktree.worktree-in-use";
/** The request to the CLI to unload the remaining sessions in the worktree failed. */
const SESSION_CLOSE_FAILED_ERROR = "worktree.session-close-failed";
/** These errors indicate that the operation was denied and no session command was sent; the creation record remains in its original failed state. */
const REJECTED_ACTION_ERRORS: ReadonlySet<string> = new Set([
  COMMAND_UNCONFIRMED_ERROR,
  WORKTREE_IN_USE_ERROR,
  SESSION_CLOSE_FAILED_ERROR,
]);
/** Consistent with the format of commandFactory pre-assigned session IDs, the CLI accepts normal session IDs. */
const SESSION_ID_PREFIX = "sess_";

interface CreationState {
  record: ManagedWorktreeCreation;
  /**Original command: The new task is createSession, and the fork is forkAssistant. */
  envelope: CommandEnvelope;
  /** The checkout source directory of worktree: the new task is the project home directory, and the fork is the parent task cwd. */
  sourcePath: string;
  workspaceIdentity?: string;
  /** Save the worktree after it is built and reuse it when retrying session creation. */
  created: Extract<CreateManagedWorktreeResult, { ok: true }> | null;
  /** Pre-assigned session ID (new task) or sub-session ID (fork), unchanged across retries. */
  sessionId: string;
  /**
   * The last session command issued to the CLI and its expected session ID. Session start failure may simply result in unknown (request exception),
   * Press it to query the CLI whether it has been executed before giving up (§3.5).
   */
  sentCommand: { key: CommandKey; sessionId: string } | null;
  /**
   * The command ID used for this transmission: initially the ID of the original command; the CLI confirms that the last command has not been executed and is updated (§3.5).
   * The original command ID is still used for idempotent lookups of startNewTask / forkToWorktree.
   */
  commandId: string;
  /** True after selecting "Don't use worktree": sessionId has been replaced by the ID of the session in the project's home directory, and will be sent in the home directory thereafter. */
  localMode: boolean;
  running: boolean;
}

function isAccepted(ack: CommandAck): boolean {
  return ack.status === "accepted" || ack.status === "duplicate";
}

function startedSessionId(ack: CommandAck, expected: string): string {
  return ack.result?.type === "forkAssistant" || ack.result?.type === "createSession"
    ? ack.result.sessionId
    : expected;
}

function sessionIdOf(envelope: CommandEnvelope): string | undefined {
  const value = (envelope.payload as { sessionId?: unknown } | null)?.sessionId;
  return typeof value === "string" && value ? value : undefined;
}

export function createManagedWorktreeService(
  ports: ManagedWorktreeServicePorts,
): IManagedWorktreeService {
  const now = ports.now ?? Date.now;
  const creations = new Map<string, CreationState>();
  const changeEmitter = new Emitter<ManagedWorktreeCreation[]>();
  const settleEmitter = new Emitter<ManagedWorktreeCreationSettlement>();

  function snapshot(): ManagedWorktreeCreation[] {
    return [...creations.values()].map((state) => ({ ...state.record }));
  }

  function publish(): void {
    changeEmitter.fire(snapshot());
    ports.reportCreatingCount?.(
      [...creations.values()].filter((state) => state.record.phase !== "failed").length,
    );
  }

  function appendOutput(state: CreationState, text: string): void {
    const output = state.record.output + text;
    state.record.output =
      output.length > MANAGED_WORKTREE_OUTPUT_LIMIT
        ? output.slice(output.length - MANAGED_WORKTREE_OUTPUT_LIMIT)
        : output;
    publish();
  }

  function fail(state: CreationState, error: ManagedWorktreeError): void {
    state.record.phase = "failed";
    state.record.error = error;
    log.warn(undefined, "worktree creation failed", {
      creationId: state.record.id,
      kind: state.record.kind,
      code: error.code,
      // detail is a structured reason code or git stderr summary, without user input.
      detail: error.detail,
    });
    publish();
  }

  function settle(state: CreationState, settlement: ManagedWorktreeCreationSettlement): void {
    creations.delete(state.record.id);
    // Send the end event first and then push the list: the renderer switches to the real session first to avoid empty drafts popping up after the created view disappears.
    settleEmitter.fire(settlement);
    publish();
    void ports.afterChange?.();
  }

  function assertLocal(): void {
    if (!ports.isLocalHost) throw new Error("worktree.local-only");
  }

  async function requireProject(projectId: string) {
    assertLocal();
    const project = (await ports.repository())
      .readTree({ includeTasks: false })
      .projects.find((item) => item.id === projectId && !item.deleted);
    if (!project) throw new Error("project.not-found");
    return project;
  }

  /**
   * Additional directories for worktree tasks (I3/I16, §2.1): The root in the source warehouse is mapped to the corresponding path in the worktree,
   * Directories that do not exist in the starting point are not added; the worktree task cannot obtain the write permission of the source warehouse master checkout.
   */
  async function explicitDirectories(
    projectId: string,
    placement: { sourceRoot: string; worktreeRoot: string; cwd: string },
  ): Promise<string[]> {
    const project = await requireProject(projectId);
    const candidates = mapProjectRootsIntoWorktree(
      project.roots.map((root) => root.rootPath),
      placement,
    );
    const exists = await Promise.all(
      candidates.map((path) =>
        stat(path).then(
          (stats) => stats.isDirectory(),
          () => false,
        ),
      ),
    );
    return candidates.filter((_, index) => exists[index]);
  }

  const removal = createWorktreeRemoval({
    ports,
    requireProject,
    // The worktree under creation is handled by "abandonment" of the creation record and is not allowed to be deleted from the management pop-up window (§3.11).
    isCreatingAt: (worktreeRoot) =>
      [...creations.values()].some(
        (state) =>
          state.record.worktreePath !== null && isSamePath(state.record.worktreePath, worktreeRoot),
      ),
  });
  const releaseCliSessionsUnder = removal.releaseCliSessionsUnder;

  function requireState(creationId: string): CreationState {
    const state = creations.get(creationId);
    if (!state) throw new Error("worktree.creation-not-found");
    return state;
  }

  /**
   * Unload the resident session left by the failed session command in the worktree where this record was created (§3.5). worktree is newly created this time.
   * There are only sessions generated by this record. Busy → WORKTREE_IN_USE_ERROR; Request failed → SESSION_CLOSE_FAILED_ERROR.
   */
  async function unloadFailedSessionsIn(state: CreationState, worktreePath: string): Promise<void> {
    let cli: { released: string[]; busy: string[] };
    try {
      cli = await releaseCliSessionsUnder(
        state.record.projectId,
        [{ workspacePath: state.record.workspacePath }],
        worktreePath,
      );
    } catch (error) {
      log.warn(undefined, "Uninstalling sessions in residual worktree failed", {
        creationId: state.record.id,
        error: String(error),
      });
      throw new Error(SESSION_CLOSE_FAILED_ERROR);
    }
    if (cli.busy.length > 0) throw new Error(WORKTREE_IN_USE_ERROR);
  }

  /**
   * The worktree that remains after a failed creation; it has no visible tasks (only reserved rows that don't yet have CLI facts) and can be forcefully deleted.
   * The CLI fact that the reserved row already exists indicates that the session already exists: the worktree is not deleted and false is returned (§3.5).
   */
  async function discardWorktree(state: CreationState): Promise<boolean> {
    // Bug reason: The reserved row carries worktree_root, which was retained after abandonment. The deletion check treats it as an in-use task.
    // Residual worktrees cannot be cleaned in the management pop-up window (§3.5). Revoke the reservation first, and then delete the directory.
    const release = (await ports.repository()).releaseReservedTask({
      task: {
        workspacePath: state.record.workspacePath,
        ...(state.workspaceIdentity ? { workspaceIdentity: state.workspaceIdentity } : {}),
        taskId: state.sessionId,
      },
    });
    // Reason for fix: Return values ​​were ignored and directory deletion was forced; this would delete the cwd and changes of the real task when the session had been created by the CLI.
    // Only kept (the row already has a CLI fact) indicates that the session already exists; absent (never reserved or revoked) can continue to be cleaned up.
    if (release === "kept") return false;
    const path = state.created?.worktree.path ?? state.record.worktreePath;
    if (!path) return true;
    // A failed createSession may have left a draft session in the CLI (the CLI does not clean up the record when the first message fails). Before deleting the directory
    // First ask the CLI to uninstall the resident session in this worktree to prevent the session from residing in the deleted directory (§3.5).
    await unloadFailedSessionsIn(state, path);
    const result = await ports.git.remove({ path, force: true });
    if (!result.ok && result.error.code !== "not-managed")
      log.warn(
        undefined,
        "Failed to clean up the remaining worktree and reserved it for management pop-up processing",
        {
          creationId: state.record.id,
          code: result.error.code,
        },
      );
    state.created = null;
    state.record.worktreePath = null;
    return true;
  }

  /**
   * Query the verdict of the last session command. Reason for repair: When the query request itself throws an error (connection interruption, etc.), it was once in "not using worktree"
   * It is recorded as a session startup failure, but the other two operations are thrown as they are; the three are unified as "unable to confirm" (§3.5).
   */
  async function queryPreviousCommand(
    target: Parameters<ManagedWorktreeServicePorts["agent"]["queryCommandResult"]>[0],
  ) {
    try {
      return await ports.agent.queryCommandResult(target);
    } catch (error) {
      log.warn(undefined, "Failed to query session command results", { error: String(error) });
      throw new Error(COMMAND_UNCONFIRMED_ERROR);
    }
  }

  /**
   * Before giving up, "not using worktree", or retrying, confirm with the CLI that the last session command issued was executed (§3.5).
   * "Session start failed" may just be an unknown result (request exception, connection interruption), and the CLI is the only party that can answer; no timeout inference is required.
   * - Executed: Press "Session started" to end creating records and return true.
   * - Unable to confirm: Throws, creating record persist failed.
   * - Confirmation is unsuccessful: Revoke the old reservation, replace it with a new session ID and command ID, and return false (see the comments below for the reason).
   */
  async function resolvePreviousAttempt(state: CreationState): Promise<boolean> {
    const sent = state.sentCommand;
    if (!sent) return false;
    const result = await queryPreviousCommand({
      workspacePath: state.record.workspacePath,
      ...(state.workspaceIdentity ? { workspaceIdentity: state.workspaceIdentity } : {}),
      key: sent.key,
    });
    if (result !== "unknown" && isAccepted(result)) {
      settleStarted(state, startedSessionId(result, sent.sessionId));
      return true;
    }
    // Reason for repair: When the CLI fails to read the command record, it returns failed + queryUnavailable instead of throwing an error; it was once treated as "not executed"
    // Proceeding to revoke the reservation and force deletion of the directory may delete the cwd of the real session. No destructive cleaning will be done if it cannot be confirmed (§3.5).
    if (result !== "unknown" && result.reasonCode === COMMAND_QUERY_UNAVAILABLE_REASON)
      throw new Error(COMMAND_UNCONFIRMED_ERROR);
    // Confirmation was unsuccessful: change session ID and command ID to new ones. Reason for repair: CLI's createSession first creates a session record and then sends the first one
    // Message, the record is not cleared when the first message fails; resending using the old session ID will report that the session already exists, and the record can never be restored (§3.5).
    // The reservation of the old ID is revoked first; the fact that the row already has CLI indicates that the session already exists, and it is ended by pressing "Session Started".
    const release = (await ports.repository()).releaseReservedTask({
      task: {
        workspacePath: state.record.workspacePath,
        ...(state.workspaceIdentity ? { workspaceIdentity: state.workspaceIdentity } : {}),
        taskId: state.sessionId,
      },
    });
    if (release === "kept") {
      settleStarted(state, state.sessionId);
      return true;
    }
    // After confirming that it is not a real task, the worktree mode fails to uninstall the draft left behind (the same sequence as discardWorktree):
    // Otherwise, it will always reside in the worktree, and subsequent forced deletions will be rejected as "there are tasks in use". I once uninstalled it first and then judged.
    // When the real task is busy, it will be blocked as "worktree is in use". Sessions in the home directory cannot be uninstalled as a whole by directory and will not be processed.
    if (!state.localMode && state.created)
      await unloadFailedSessionsIn(state, state.created.worktree.path);
    state.sessionId = `${SESSION_ID_PREFIX}${randomUUID()}`;
    state.commandId = randomUUID();
    // The last command has reached a conclusion and will not be queried according to it again.
    state.sentCommand = null;
    return false;
  }

  /** Send the first message in the project home directory ("not using worktree" and retries after it). */
  async function sendLocal(state: CreationState): Promise<void> {
    const commandId = state.commandId;
    state.record.phase = "starting-session";
    state.record.error = null;
    publish();
    state.sentCommand = { key: { sessionId: null, commandId }, sessionId: state.sessionId };
    const ack = await ports.agent.sendCommand({
      workspacePath: state.record.workspacePath,
      projectId: state.record.projectId,
      envelope: {
        ...state.envelope,
        commandId,
        payload: {
          ...(state.envelope.payload as Record<string, unknown>),
          sessionId: state.sessionId,
        },
      },
    });
    if (!isAccepted(ack)) {
      fail(state, errorOf("session-failed", ack.reasonCode ?? ack.status));
      return;
    }
    settleStarted(state, startedSessionId(ack, state.sessionId));
  }

  function settleStarted(state: CreationState, sessionId: string): void {
    log.info(undefined, "worktree task started", {
      creationId: state.record.id,
      kind: state.record.kind,
      sessionId,
    });
    settle(state, {
      creationId: state.record.id,
      outcome: "session-started",
      workspacePath: state.record.workspacePath,
      sessionId,
    });
  }

  async function createWorktree(state: CreationState): Promise<boolean> {
    const created = await ports.git.create(
      {
        sourcePath: state.sourcePath,
        ...(state.record.ref ? { startRef: state.record.ref } : {}),
        // The fork's new worktree is a copy of the current state of the parent task's cwd, with uncommitted changes (§3.6).
        ...(state.record.kind === "fork" ? { carryChanges: true } : {}),
      },
      {
        onOutput: (text) => appendOutput(state, text),
        onPathAllocated: (path) => {
          state.record.worktreePath = path;
          publish();
        },
      },
    );
    if (!created.ok) {
      state.record.worktreePath = null;
      fail(state, created.error);
      return false;
    }
    state.created = created;
    state.record.worktreePath = created.worktree.path;
    return true;
  }

  async function startSession(state: CreationState): Promise<void> {
    const created = state.created!;
    state.record.phase = "starting-session";
    state.record.error = null;
    publish();
    const repository = await ports.repository();
    const worktreeCreation = {
      path: created.worktree.path,
      sha: created.worktree.head ?? "",
      ref: state.record.ref,
      output: state.record.output,
    };
    // Write the task line before the CLI: workspace = project, cwd and worktree root are written here only once (§6.6.1).
    repository.reserveCreatedTask({
      task: {
        workspacePath: state.record.workspacePath,
        ...(state.workspaceIdentity ? { workspaceIdentity: state.workspaceIdentity } : {}),
        taskId: state.sessionId,
      },
      projectId: state.record.projectId,
      cwd: created.cwd,
      worktreeRoot: created.worktree.path,
      additionalDirectories: await explicitDirectories(state.record.projectId, {
        sourceRoot: created.worktree.sourceRoot,
        worktreeRoot: created.worktree.path,
        cwd: created.cwd,
      }),
    });
    const payload = state.envelope.payload as Record<string, unknown>;
    const envelope: CommandEnvelope =
      state.record.kind === "new-task"
        ? {
            ...state.envelope,
            commandId: state.commandId,
            payload: { ...payload, sessionId: state.sessionId, cwd: created.cwd, worktreeCreation },
          }
        : {
            ...state.envelope,
            commandId: state.commandId,
            payload: {
              ...payload,
              targetCwd: { cwd: created.cwd, childSessionId: state.sessionId, worktreeCreation },
            },
          };
    state.sentCommand = {
      key: {
        sessionId: state.record.kind === "new-task" ? null : (state.envelope.sessionId ?? null),
        commandId: envelope.commandId,
      },
      sessionId: state.sessionId,
    };
    const ack = await ports.agent.sendCommand({
      workspacePath: state.record.workspacePath,
      ...(state.workspaceIdentity ? { workspaceIdentity: state.workspaceIdentity } : {}),
      ...(state.record.kind === "new-task" ? { projectId: state.record.projectId } : {}),
      envelope,
    });
    if (!isAccepted(ack)) {
      // worktree reserved: retry only redo session creation, confirm the result of this command with CLI before resending (§3.5).
      fail(state, errorOf("session-failed", ack.reasonCode ?? ack.status));
      return;
    }
    settleStarted(state, startedSessionId(ack, state.sessionId));
  }

  async function run(state: CreationState): Promise<void> {
    if (state.running) return;
    state.running = true;
    try {
      if (!state.created) {
        state.record.phase = "creating";
        state.record.error = null;
        publish();
        if (!(await createWorktree(state))) return;
      }
      await startSession(state);
    } catch (error) {
      fail(
        state,
        errorOf("session-failed", error instanceof Error ? error.message : String(error)),
      );
    } finally {
      state.running = false;
    }
  }

  function findByCommand(commandId: string): CreationState | undefined {
    return [...creations.values()].find((state) => state.envelope.commandId === commandId);
  }

  function begin(state: CreationState): StartManagedWorktreeCreationResult {
    creations.set(state.record.id, state);
    publish();
    void run(state);
    return { ok: true, creationId: state.record.id };
  }

  async function supports(target: ManagedWorktreeWorkspace): Promise<boolean> {
    if (!ports.isLocalHost || target.workspaceIdentity?.trim()) return false;
    return await ports.agent.supportsWorktreeCwd(target);
  }

  function assertFailed(state: CreationState): void {
    if (state.record.phase !== "failed" || state.running)
      throw new Error("worktree.creation-not-failed");
  }

  /**
   * The same commandId only starts creation once (§10): synchronously register before the first await, and concurrent replays reuse the same result.
   * Reason for repair: After multiple awaits were executed after an idempotent search, records were registered and created. Concurrent replay would create a second worktree.
   * Just deduplicate within this Host: a machine has only one local Host, and renderer commands are only sent to it (docs/git/worktree.md §8.3).
   */
  const pendingStarts = new Map<string, Promise<StartManagedWorktreeCreationResult>>();
  function startOnce(
    commandId: string,
    start: () => Promise<StartManagedWorktreeCreationResult>,
  ): Promise<StartManagedWorktreeCreationResult> {
    const existing = findByCommand(commandId);
    if (existing) return Promise.resolve({ ok: true, creationId: existing.record.id });
    const pending = pendingStarts.get(commandId);
    if (pending) return pending;
    const started = start().finally(() => pendingStarts.delete(commandId));
    pendingStarts.set(commandId, started);
    return started;
  }

  async function startNewTaskNow(
    params: Parameters<IManagedWorktreeService["startNewTask"]>[0],
  ): Promise<StartManagedWorktreeCreationResult> {
    if (params.workspaceIdentity?.trim()) return { ok: false, error: errorOf("local-only") };
    const { envelope } = params;
    const payload = envelope.payload as { firstInput?: { text?: unknown } } | null;
    if (envelope.type !== "createSession" || !payload?.firstInput)
      throw new Error("worktree.invalid-command");
    const project = await requireProject(params.projectId);
    // worktree is only checked out from the project home directory (§3.2); other directories state that the draft is inconsistent with the project.
    const primary = project.roots.find((root) => root.isPrimary)?.rootPath;
    if (!primary || !isSamePath(primary, params.workspacePath))
      throw new Error("worktree.not-primary-root");
    if (!(await supports(params))) return { ok: false, error: errorOf("unsupported-agent") };
    return begin({
      record: {
        id: randomUUID(),
        kind: "new-task",
        projectId: params.projectId,
        workspacePath: params.workspacePath,
        phase: "creating",
        ref: params.ref,
        worktreePath: null,
        output: "",
        error: null,
        promptText: typeof payload.firstInput.text === "string" ? payload.firstInput.text : "",
        parentSessionId: null,
        createdAt: now(),
      },
      envelope,
      sourcePath: params.workspacePath,
      created: null,
      sessionId: sessionIdOf(envelope) ?? `${SESSION_ID_PREFIX}${randomUUID()}`,
      sentCommand: null,
      commandId: envelope.commandId,
      localMode: false,
      running: false,
    });
  }

  async function forkToWorktreeNow(
    params: Parameters<IManagedWorktreeService["forkToWorktree"]>[0],
  ): Promise<StartManagedWorktreeCreationResult> {
    if (!ports.isLocalHost || params.workspaceIdentity?.trim())
      return { ok: false, error: errorOf("local-only") };
    const { envelope } = params;
    if (envelope.type !== "forkAssistant" || !envelope.sessionId)
      throw new Error("worktree.invalid-command");
    if (!(await supports(params))) return { ok: false, error: errorOf("unsupported-agent") };
    // The cwd of the parent task and the project are taken from tasks-index (the UI is not trusted).
    const parent = (await ports.repository()).resolveSessionDirectories({
      workspacePath: params.workspacePath,
      taskId: envelope.sessionId,
    });
    if (!parent.projectId) throw new Error("worktree.requires-project");
    return begin({
      record: {
        id: randomUUID(),
        kind: "fork",
        projectId: parent.projectId,
        workspacePath: params.workspacePath,
        phase: "creating",
        ref: null,
        worktreePath: null,
        output: "",
        error: null,
        promptText: null,
        parentSessionId: envelope.sessionId,
        createdAt: now(),
      },
      envelope,
      // The worktree is checked out from the parent task cwd (the parent task may itself be in another worktree).
      sourcePath: parent.cwd ?? parent.workspacePath,
      created: null,
      sessionId: `${SESSION_ID_PREFIX}${randomUUID()}`,
      sentCommand: null,
      commandId: envelope.commandId,
      localMode: false,
      running: false,
    });
  }

  return {
    startNewTask: (params) => startOnce(params.envelope.commandId, () => startNewTaskNow(params)),

    forkToWorktree: (params) =>
      startOnce(params.envelope.commandId, () => forkToWorktreeNow(params)),

    async retryCreation({ creationId }) {
      const state = requireState(creationId);
      assertFailed(state);
      // Confirm the last command before resending: if it has been executed, open it directly; if it confirms that it has not been executed, change the command ID (§3.5).
      state.running = true;
      try {
        if (await resolvePreviousAttempt(state)) return;
      } finally {
        state.running = false;
      }
      // In the project home directory mode, the retry is sent to the home directory and no worktree is created.
      if (!state.localMode) {
        await run(state);
        return;
      }
      state.running = true;
      try {
        await sendLocal(state);
      } catch (error) {
        fail(
          state,
          errorOf("session-failed", error instanceof Error ? error.message : String(error)),
        );
      } finally {
        state.running = false;
      }
    },

    async continueWithoutWorktree({ creationId }) {
      const state = requireState(creationId);
      assertFailed(state);
      if (state.record.kind !== "new-task") throw new Error("worktree.invalid-command");
      state.running = true;
      try {
        // The first message cannot be sent again when the session has actually been created (§3.5).
        if (await resolvePreviousAttempt(state)) return;
        if (!(await discardWorktree(state))) {
          settleStarted(state, state.sessionId);
          return;
        }
        // Switch to project home directory mode: change the session ID (the reservation of the old ID points to the worktree cwd) and the command ID.
        // Reason for repair: A new ID was generated every time and state.sessionId was not written back. Subsequent abandonment and retries affected the old ID.
        if (!state.localMode) {
          state.localMode = true;
          state.sessionId = `${SESSION_ID_PREFIX}${randomUUID()}`;
          state.commandId = randomUUID();
        }
        await sendLocal(state);
      } catch (error) {
        // Operation rejected (unable to confirm, worktree in use, uninstall session failed) is not a startup failure: thrown to the caller as is
        // According to the prompts of respective reasons, the original failure status is retained in the record.
        if (error instanceof Error && REJECTED_ACTION_ERRORS.has(error.message)) throw error;
        fail(
          state,
          errorOf("session-failed", error instanceof Error ? error.message : String(error)),
        );
      } finally {
        state.running = false;
      }
    },

    async dismissCreation({ creationId }) {
      const state = requireState(creationId);
      assertFailed(state);
      state.running = true;
      try {
        if (await resolvePreviousAttempt(state)) return;
        if (!(await discardWorktree(state))) {
          settleStarted(state, state.sessionId);
          return;
        }
      } finally {
        state.running = false;
      }
      settle(state, {
        creationId,
        outcome: "dismissed",
        workspacePath: state.record.workspacePath,
        promptText: state.record.promptText,
      });
    },

    async listCreations() {
      return ports.isLocalHost ? snapshot() : [];
    },

    onDidChangeCreations: changeEmitter.event,
    onDidSettleCreation: settleEmitter.event,

    async listWorktrees(params) {
      const project = await requireProject(params.projectId);
      const repository = await ports.repository();
      const groups = new Map<string, ManagedWorktreeGroup>();
      const owned = [...creations.values()]
        .map((state) => state.record.worktreePath)
        .filter((path): path is string => Boolean(path));
      // Projects can have multiple roots belonging to the same warehouse; deduplication is based on the source warehouse, and each warehouse is listed only once.
      for (const root of project.roots) {
        const listed = await ports.git.list({ sourcePath: root.rootPath }).catch(() => null);
        if (!listed?.sourceRoot || groups.has(listed.sourceRoot)) continue;
        groups.set(listed.sourceRoot, {
          sourceRoot: listed.sourceRoot,
          worktrees: listed.worktrees.map((worktree) => ({
            ...worktree,
            creating: owned.some((path) => isSamePath(path, worktree.path)),
            tasks: repository
              .listTasksByWorktree({ worktreeRoot: worktree.path })
              .map(({ taskId, workspacePath, workspaceIdentity, title, archived }) => ({
                taskId,
                workspacePath,
                ...(workspaceIdentity ? { workspaceIdentity } : {}),
                title,
                archived,
              })),
          })),
        });
      }
      return { groups: [...groups.values()] };
    },

    removeWorktree: (params) => removal.removeWorktree(params),

    async pruneWorktrees(params) {
      const project = await requireProject(params.projectId);
      if (!project.roots.some((root) => isPathInside(params.sourceRoot, root.rootPath)))
        throw new Error("worktree.not-managed");
      await ports.git.prune({ sourcePath: params.sourceRoot });
    },

    async listStartRefs(params) {
      const project = await requireProject(params.projectId);
      const primary = project.roots.find((root) => root.isPrimary)?.rootPath;
      return primary ? await ports.git.listStartRefs({ sourcePath: primary }) : null;
    },

    async isWorktreeAvailable(params) {
      if (!ports.isLocalHost) return true;
      return (await ports.git.resolveManagedWorktree(params.worktreeRoot)) !== null;
    },

    async supportsWorktreeCwd(params) {
      return await supports(params);
    },
  };
}
