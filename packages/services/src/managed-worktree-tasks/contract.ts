import type { Event } from "@pixcode/rpc";
import type {
  ManagedWorktreeCreation,
  ManagedWorktreeCreationSettlement,
  ManagedWorktreeEntry,
  ManagedWorktreeError,
  ManagedWorktreeStartRefs,
  RemoveManagedWorktreeResult,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import type { CommandEnvelope } from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceDescriptor } from "#src/descriptors.js";

export interface ManagedWorktreeGroup {
  sourceRoot: string;
  worktrees: ManagedWorktreeEntry[];
}

export interface ManagedWorktreeWorkspace {
  /** The workspace (project home directory) to which the task belongs. */
  workspacePath: string;
  workspaceIdentity?: string;
}

/** The result of starting creation: when successful, the creation is performed in the background, and the progress is pushed through onDidChangeCreations. */
export type StartManagedWorktreeCreationResult =
  | { ok: true; creationId: string }
  | { ok: false; error: ManagedWorktreeError };

/**
 * The sole manager of a managed worktree (docs/git/worktree.md §5.1). Local desktop host only.
 * worktree fact = git worktree list + managed layout; task ownership = tasks-index worktree_root;
 * Creations in progress = creation records in this service's memory.
 */
export interface IManagedWorktreeService {
  /**
   * Create a new task: Create a worktree in the warehouse where the project home directory is located, then create a session under the project workspace and send the first message.
   * envelope must be a createSession with firstInput; checked out from the current HEAD of the home directory when ref is null.
   */
  startNewTask(
    params: ManagedWorktreeWorkspace & {
      projectId: string;
      ref: string | null;
      envelope: CommandEnvelope;
    },
  ): Promise<StartManagedWorktreeCreationResult>;
  /** Fork to new worktree: starting point is HEAD of parent task cwd; envelope must be forkAssistant. */
  forkToWorktree(
    params: ManagedWorktreeWorkspace & { envelope: CommandEnvelope },
  ): Promise<StartManagedWorktreeCreationResult>;
  /** Retry after failure: only redo the session creation when the worktree has been built, otherwise re-create the worktree. */
  retryCreation(params: { creationId: string }): Promise<void>;
  /** After failure, create a session in the project home directory and send the first message (only for new tasks). */
  continueWithoutWorktree(params: { creationId: string }): Promise<void>;
  /** Give up after failure: delete the remaining worktree and records; the first message of the new task is returned to the draft after settlement. */
  dismissCreation(params: { creationId: string }): Promise<void>;
  listCreations(): Promise<ManagedWorktreeCreation[]>;
  /** Push the complete list when the created record collection changes (the created record is the only data source, and the renderer does not calculate it). */
  onDidChangeCreations: Event<ManagedWorktreeCreation[]>;
  /** Once created, the session is started or abandoned. */
  onDidSettleCreation: Event<ManagedWorktreeCreationSettlement>;

  listWorktrees(params: { projectId: string }): Promise<{ groups: ManagedWorktreeGroup[] }>;
  /** Delete after the occupancy check passes; force is only allowed for residual worktrees that are not used by tasks (§3.11). */
  removeWorktree(params: {
    projectId: string;
    path: string;
    force?: boolean;
  }): Promise<RemoveManagedWorktreeResult>;
  /** Clean up directory registrations that have been manually deleted. */
  pruneWorktrees(params: { projectId: string; sourceRoot: string }): Promise<void>;
  /** Candidates for branch capsules in worktree mode (the warehouse where the project home directory is located), do not execute fetch. */
  listStartRefs(params: { projectId: string }): Promise<ManagedWorktreeStartRefs | null>;
  /**
   * Whether the task's worktree is still available (the directory exists and is still a managed worktree). After deleting the task press
   * The "workspace directory invalidation" rule is read-only (§3.12); the judgment is based on the worktree of the task, not the workspace.
   */
  isWorktreeAvailable(params: { worktreeRoot: string }): Promise<boolean>;
  /** Whether the workspace's CLI supports session cwd is different from the workspace; when it is not supported, the UI disables the entry. */
  supportsWorktreeCwd(params: ManagedWorktreeWorkspace): Promise<boolean>;
}

export const IManagedWorktreeService = createServiceDescriptor<IManagedWorktreeService>(
  ServiceChannels.ManagedWorktrees,
);
