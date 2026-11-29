import type {
  CreateManagedWorktreeRequest,
  CreateManagedWorktreeResult,
  ListManagedWorktreesRequest,
  ListManagedWorktreesResult,
  ManagedWorktreeStartRefs,
  PruneWorktreesRequest,
  RemoveManagedWorktreeRequest,
  RemoveManagedWorktreeResult,
} from "@pixcode/shared";

export interface GitWorktreeCreateOptions {
  /** git output and progress lines, callbacks in order of arrival (writing creation records, §6.2). */
  onOutput?: (text: string) => void;
  /** The worktree root directory will be called back immediately after the bucket is reserved for record creation and cleanup after interruption. */
  onPathAllocated?: (worktreeRoot: string) => void;
}

/**
 * Git port for the managed worktree. The only source of truth is `git worktree list` + managed directory layout;
 * The implementation does not cache any copies. Task occupancy (running, terminal) check is not here, it is the responsibility of Host orchestration.
 */
export interface GitWorktreeRepo {
  list(request: ListManagedWorktreesRequest): Promise<ListManagedWorktreesResult>;
  create(
    request: CreateManagedWorktreeRequest,
    options?: GitWorktreeCreateOptions,
  ): Promise<CreateManagedWorktreeResult>;
  remove(request: RemoveManagedWorktreeRequest): Promise<RemoveManagedWorktreeResult>;
  prune(request: PruneWorktreesRequest): Promise<void>;
  /** Starting point candidates: current HEAD, local branch, remote branch (not fetch). Returns null for non-warehouses. */
  listStartRefs(request: { sourcePath: string }): Promise<ManagedWorktreeStartRefs | null>;
  /**
   * Whether the worktree has changes or untracked files (the same determination as the remove pre-check); returns null if the read fails.
   * The orchestration layer is called before unloading the session, and rejected deletions have no side effects (docs/git/worktree.md §8.3).
   */
  isDirty(worktreeRoot: string): Promise<boolean | null>;
  /** Whether the path is within a managed worktree; returns the worktree root and source repository, otherwise null. */
  resolveManagedWorktree(
    path: string,
  ): Promise<{ worktreeRoot: string; sourceRoot: string } | null>;
}
