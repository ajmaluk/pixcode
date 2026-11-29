import type { Locale } from "./protocol.js";

export type GitHeadRefType = "branch" | "detached";

export type GitChangeKind = "modified" | "added" | "deleted" | "renamed";

export type GitChangeSourceId = "unstaged" | "staged" | "branch" | "last-turn";

export type GitRepositoryChangeSourceId = Extract<
  GitChangeSourceId,
  "unstaged" | "staged" | "branch"
>;

export type GitChangeSectionId =
  | "staged"
  | "unstaged"
  | "untracked"
  | "conflicted"
  | "branch"
  | "last-turn";

export type GitDiffAvailability = "patch" | "binary" | "truncated" | "unavailable";

export type GitBranchMutationAction = "switch" | "create-and-switch";

export type GitBranchMutationIssueCode =
  | "invalid-branch-name"
  | "branch-already-exists"
  | "target-branch-not-found"
  | "tracked-changes-would-be-overwritten"
  | "untracked-changes-would-be-overwritten"
  | "conflicts-present"
  | "operation-in-progress"
  | "branch-in-other-worktree"
  | "unknown";

export interface GitRepositorySummary {
  workspacePath: string;
  repoRoot: string;
  workspaceInRepoPath: string;
  /** Git metadata watcher boundary; workspace content watcher is decided by UI per workspace Host platform. */
  autoRefreshWatchPaths: GitRepositoryAutoRefreshWatchPath[];
  branchName: string | null;
  trackingBranchName: string | null;
  headRefType: GitHeadRefType;
  ahead: number;
  behind: number;
  isDirty: boolean;
  isGitAvailable: boolean;
  isRepository: boolean;
}

export interface GitRepositoryAutoRefreshWatchPath {
  path: string;
  recursive: boolean;
}

export interface GitFileChange {
  path: string;
  repoRelativePath: string;
  workspaceRelativePath: string;
  x?: string;
  y?: string;
  kind: GitChangeKind;
  section: GitChangeSectionId;
  added: number;
  removed: number;
  isStaged: boolean;
  isUntracked: boolean;
  isConflicted: boolean;
}

export interface GitDiffRequest {
  path: string;
  staged?: boolean;
  sourceId?: GitChangeSourceId;
}

export interface GitDiffResult {
  path: string;
  availability: GitDiffAvailability;
  patch: string | null;
  beforeContent: string | null;
  afterContent: string | null;
  summary?: string | null;
}

export interface GitIdentity {
  userName: string | null;
  userEmail: string | null;
  nameSource: string | null;
  emailSource: string | null;
  scopeLabel?: string | null;
}

export interface GitRepositoryRequest {
  workspacePath: string;
}

export type GitCommitGraphRefKind = "branch" | "remote" | "tag" | "head";

export interface GitCommitGraphRef {
  name: string;
  kind: GitCommitGraphRefKind;
}

export interface GitCommitGraphCommit {
  hash: string;
  parents: string[];
  refs: GitCommitGraphRef[];
  subject: string;
  authorName: string | null;
  authoredAtMs: number | null;
}

export interface GitCommitGraphRequest extends GitRepositoryRequest {
  maxCount?: number;
  skip?: number;
}

export interface GitCommitGraphResult {
  commits: GitCommitGraphCommit[];
  hasMore: boolean;
}

export interface GitRefreshRequest extends GitRepositoryRequest {
  includeIdentity?: boolean;
  includeBranchComparison?: boolean;
}

export type GitWorkspaceRepositoryKind = "not-repository" | "main-tree" | "linked-worktree";

export interface GitWorkspaceRepositoryInfo {
  workspacePath: string;
  kind: GitWorkspaceRepositoryKind;
  isGitAvailable: boolean;
}

// -- Managed worktrees (docs/git/worktree.md) --
// Single source of truth is `git worktree list` + managed directory layout; this only describes read results without storing a copy.

export type ManagedWorktreeState = "ok" | "missing";

export interface ManagedWorktreeInfo {
  /** Worktree root directory. */
  path: string;
  /** 4-hex-char bucket under the managed root directory. */
  bucket: string;
  /** Source repository toplevel. */
  sourceRoot: string;
  /** HEAD SHA; `null` when directory is missing. */
  head: string | null;
  /** `null` when detached. */
  branchName: string | null;
  /** `missing` = still registered in git but directory no longer exists (prunable). */
  state: ManagedWorktreeState;
  /** Has uncommitted changes or untracked files; `null` when directory is missing. */
  dirty: boolean | null;
}

/** One worktree row in the management dialog: git facts + tasks using it (docs/git/worktree.md §3.10). */
export interface ManagedWorktreeEntry extends ManagedWorktreeInfo {
  /** Occupied by an in-progress creation record; hide the delete button while true. */
  creating: boolean;
  tasks: ManagedWorktreeTaskRef[];
}

export interface ManagedWorktreeTaskRef {
  taskId: string;
  /** Project root directory (workspace) that owns the task; used when opening the task. */
  workspacePath: string;
  workspaceIdentity?: string;
  title: string;
  archived: boolean;
}

export type ManagedWorktreeErrorCode =
  | "not-repository"
  | "invalid-start-ref"
  | "start-ref-missing-subdir"
  | "bucket-exhausted"
  | "worktree-dirty"
  | "worktree-in-use"
  | "not-managed"
  | "local-only"
  | "git-failed"
  | "copy-failed"
  | "unsupported-agent"
  | "session-failed"
  | "carry-failed"
  | "session-close-failed";

export interface ManagedWorktreeError {
  code: ManagedWorktreeErrorCode;
  /** Diagnostic info such as git stderr summary; display-only, never used for control flow. */
  detail?: string;
}

export interface ListManagedWorktreesRequest {
  /** Any directory inside the source repository; service resolves to toplevel. */
  sourcePath: string;
}

export interface ListManagedWorktreesResult {
  sourceRoot: string | null;
  worktrees: ManagedWorktreeInfo[];
}

export interface CreateManagedWorktreeRequest {
  /** Project root directory; may be a repo subdirectory (monorepo). */
  sourcePath: string;
  /** Starting ref; defaults to current HEAD of `sourcePath`. */
  startRef?: string;
  /**
   * Carry over uncommitted changes from `sourcePath`'s checkout (staged, unstaged, and unignored untracked files);
   * used only for fork (docs/git/worktree.md §3.6); mutually exclusive with `startRef`, always starts from current HEAD.
   */
  carryChanges?: boolean;
}

export type CreateManagedWorktreeResult =
  | {
      ok: true;
      worktree: ManagedWorktreeInfo;
      /** Task `cwd` = worktree root + `sourcePath` relative to toplevel. */
      cwd: string;
    }
  | { ok: false; error: ManagedWorktreeError };

export interface RemoveManagedWorktreeRequest {
  path: string;
  /** Discard uncommitted changes (`git worktree remove --force`); used only for leftover worktrees with no tasks (§3.11). */
  force?: boolean;
}

export type RemoveManagedWorktreeResult = { ok: true } | { ok: false; error: ManagedWorktreeError };

export interface PruneWorktreesRequest {
  sourcePath: string;
}

export type ManagedWorktreeCreationKind = "new-task" | "fork";
export type ManagedWorktreeCreationPhase = "creating" | "starting-session" | "failed";

/**
 * An in-progress worktree creation (docs/git/worktree.md §6.2). Lives only in Host memory and serves as the
 * single source of truth during creation; deleted once session starts, is dismissed, or "continue without worktree" finishes.
 */
export interface ManagedWorktreeCreation {
  id: string;
  kind: ManagedWorktreeCreationKind;
  projectId: string;
  /** Owning workspace (project root); task is created under this workspace. */
  workspacePath: string;
  phase: ManagedWorktreeCreationPhase;
  /** Starting point; `null` = source directory's current HEAD. For fork, parent task cwd's HEAD. */
  ref: string | null;
  /** Worktree root directory written after bucket reservation. */
  worktreePath: string | null;
  /** Git and copy output, retaining only the tail (`MANAGED_WORKTREE_OUTPUT_LIMIT`). */
  output: string;
  error: ManagedWorktreeError | null;
  /** New task: first message body, used for user bubble and draft recovery on dismiss. `null` for fork. */
  promptText: string | null;
  /** Parent task for fork; `null` for new task. */
  parentSessionId: string | null;
  createdAt: number;
}

/** Published once when creation finishes; renderer switches to the real session or restores draft accordingly. */
export type ManagedWorktreeCreationSettlement =
  | { creationId: string; outcome: "session-started"; workspacePath: string; sessionId: string }
  | { creationId: string; outcome: "dismissed"; workspacePath: string; promptText: string | null };

export const MANAGED_WORKTREE_OUTPUT_LIMIT = 32 * 1024;

/** Start-ref candidates for a new worktree (docs/git/worktree.md §3.2); does not fetch—remote branches come from local remote-tracking refs. */
export interface ManagedWorktreeStartRefs {
  /** Current HEAD; `branchName` is `null` when detached; `null` if repo has no commits. */
  head: { sha: string; branchName: string | null } | null;
  localBranches: string[];
  /** Format `origin/main`; excludes `<remote>/HEAD` symbolic refs. */
  remoteBranches: string[];
}

export interface GitSwitchBranchRequest extends GitRepositoryRequest {
  targetBranchName: string;
}

export interface GitCreateBranchRequest extends GitRepositoryRequest {
  branchName: string;
  startPoint?: string;
}

export interface GitChangesRequest extends GitRepositoryRequest {
  sourceId: Extract<GitRepositoryChangeSourceId, "unstaged" | "staged">;
}

export interface GitIgnoredPathsRequest extends GitRepositoryRequest {
  paths: string[];
}

export interface GitDiffQuery extends GitRepositoryRequest, GitDiffRequest {}

export interface GitBranchComparison {
  baseRef: string | null;
  headRef: string | null;
  comparisonLabel: string | null;
  changes: GitFileChange[];
}

export interface GitLocalBranch {
  name: string;
  isCurrent: boolean;
  upstreamName: string | null;
  commitHash: string | null;
  commitTimestampMs: number | null;
}

export interface GitLocalBranchListResult {
  headRefType: GitHeadRefType;
  currentBranchName: string | null;
  branches: GitLocalBranch[];
}

export interface GitBranchMutationIssue {
  code: GitBranchMutationIssueCode;
  message: string;
  paths?: string[];
  detail?: string | null;
}

export interface GitBranchMutationResult {
  ok: boolean;
  action: GitBranchMutationAction;
  branchName: string | null;
  didChange: boolean;
  created: boolean;
  summary: GitRepositorySummary;
  issues: GitBranchMutationIssue[];
}

export interface GitPathMutationRequest extends GitRepositoryRequest {
  paths: string[];
}

export interface GitDiscardPathsRequest extends GitPathMutationRequest {
  staged?: boolean;
}

export interface GitCommitRequest extends GitRepositoryRequest {
  message: string;
  paths?: string[];
  stagedOnly?: boolean;
}

export interface GitCommitResult {
  commitHash: string;
  summary: GitRepositorySummary;
}

export interface GitGenerateCommitMessageRequest extends GitRepositoryRequest {
  workspaceIdentity?: string;
  locale?: Locale;
  includeUnstaged?: boolean;
  currentSessionFilePaths?: string[];
  conversationContext?: GitCommitMessageConversationContext;
}

export interface GitCommitMessageConversationContext {
  sessionId?: string;
  omittedMessageCount?: number;
  messages: GitCommitMessageConversationMessage[];
}

export interface GitCommitMessageConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export interface GitGenerateCommitMessageResult {
  message: string;
  providerId: string;
  model: string;
}

export interface GitPushRequest extends GitRepositoryRequest {}

export interface GitPushResult {
  branchName: string | null;
  trackingBranchName: string | null;
  remoteName: string | null;
  setUpstream: boolean;
  summary: GitRepositorySummary;
}

export interface GitRefreshResult {
  summary: GitRepositorySummary;
  identity: GitIdentity | null;
  unstagedChanges: GitFileChange[];
  stagedChanges: GitFileChange[];
  branchComparison: GitBranchComparison | null;
}

export type GitCheckpointScope = "workspace";

export type GitCheckpointConflictReason =
  | "content-mismatch"
  | "missing-in-worktree"
  | "unexpected-file-in-worktree"
  | "type-mismatch";

export interface GitCheckpointMeta {
  checkpointId: string;
  workspacePath: string;
  repoRoot: string;
  workspaceInRepoPath: string;
  createdAt: number;
  refName: string;
  commitOid: string;
  scope: GitCheckpointScope;
}

export interface GitCheckpointRequest extends GitRepositoryRequest {
  checkpointId: string;
}

export interface GitCheckpointDiffQuery extends GitRepositoryRequest {
  fromCheckpointId: string;
  toCheckpointId: string;
}

export interface GitCheckpointFileDiff {
  path: string;
  repoRelativePath: string;
  workspaceRelativePath: string;
  originalPath?: string | null;
  kind: GitChangeKind;
  added: number;
  removed: number;
}

export interface GitCheckpointDiff {
  fromCheckpointId: string;
  toCheckpointId: string;
  files: GitCheckpointFileDiff[];
}

export interface GitCheckpointRestoreQuery extends GitCheckpointDiffQuery {
  force?: boolean;
}

export interface GitCheckpointConflict {
  path: string;
  repoRelativePath: string;
  workspaceRelativePath: string;
  reason: GitCheckpointConflictReason;
}

export interface GitCheckpointRestoreResult {
  success: boolean;
  conflicts?: GitCheckpointConflict[];
  restoredPaths?: string[];
}
