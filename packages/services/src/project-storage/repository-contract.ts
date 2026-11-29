export interface ProjectRoot {
  rootPath: string;
  position: number;
  isPrimary: boolean;
}
export interface VirtualProject {
  /** The read-only projection of the asynchronous detection of the host it belongs to does not write to the project database or remote entry cache; the old server can be omitted. */
  primaryRootStatus?: "available" | "missing" | "unavailable";
  /** Read-only single root projection of the old Server, not a native persistence project. */
  legacySingleRoot?: true;
  /** The directory matching value derived from the old single root according to the rules of the host it belongs to; it will not be dropped into the library, and the original root, project ID or task cwd will not be changed. */
  directoryMatchPath?: string;
  id: string;
  hostId: string;
  name: string;
  nameOverridden: boolean;
  roots: ProjectRoot[];
  position: number;
  pinned: boolean;
  deleted: boolean;
  createdAt: number;
  updatedAt: number;
}
export interface ProjectTaskRef {
  workspacePath: string;
  workspaceIdentity?: string;
  taskId: string;
}
export type ProjectTask = import("@pixcode/shared").PixCodeTaskMeta & {
  projectId: string | null;
  hostId: string;
  pinned: boolean;
  archived: boolean;
};
export interface ProjectTree {
  legacySingleRoot?: true;
  projects: VirtualProject[];
  tasks: ProjectTask[];
  /** Deletion facts are returned only when explicitly requested; offline absence does not replace these references. */
  deletedTasks?: Array<ProjectTaskRef & { hostId: string }>;
}

export const LEGACY_SINGLE_ROOT_PROJECT_PREFIX = "legacy-single-root:";
export interface SaveProjectInput {
  /** Explicit local single directory open: the same transaction reuses undeleted items or creations, and does not modify matching items. */
  reuseExistingRoot?: boolean;
  id?: string;
  hostId?: string;
  name?: string;
  defaultName?: string;
  roots?: string[];
  primaryRoot?: string;
  pinned?: boolean;
  restoreProjectId?: string;
}
export interface ProjectDirectories {
  /** The workspace to which the task belongs; the worktree task is the project home directory, not cwd. */
  workspacePath: string;
  /** Task cwd; only appears if different from workspacePath (managed worktree tasks, docs/git/worktree.md §6.6.1). */
  cwd?: string;
  /** Attachment identity after remote assembly layer registration; execution still uses workspacePath. */
  workspaceIdentity?: string;
  additionalDirectories: string[];
  projectId: string | null;
}
export interface AutoArchiveInput {
  cutoff: number;
  activeTasks: readonly ProjectTaskRef[];
}

/** Project organization state warehousing contract; migration and assembly contracts are retained in contract.ts, and the public import path remains unchanged. */
export interface ProjectRepositoryContract {
  /** The CLI reads the directory association when it is first allocated; soft-deleted projects and historical tasks with root removed still retain project ownership. */
  hasProjectWorkspace(workspace: { workspacePath: string; workspaceIdentity?: string }): boolean;

  /** Single transactions are filtered by the last activity time of the CLI, except for top and activeTasks; archive and pause bound scheduled tasks, covering unclassified cwd. */
  archiveInactive(input: AutoArchiveInput): ProjectTaskRef[];
  /** Can only fetch the directory and participate in the caller's existing SQLite read snapshot. */
  readTree(options?: {
    includeDeleted?: boolean;
    includeDeletedTasks?: boolean;
    includeTasks?: boolean;
  }): ProjectTree;
  saveProject(input: SaveProjectInput): VirtualProject;
  deleteProject(id: string): void;
  /** Only initialize root for empty projects within a write transaction; concurrent editing of added directories takes precedence. */
  initializeProjectRoot(id: string, path: string): VirtualProject;
  moveTask(input: { task: ProjectTaskRef; projectId: string; addMissingRoot?: boolean }): void;
  reorderProjects(ids: string[]): void;
  resolveSessionDirectories(task: ProjectTaskRef): ProjectDirectories;
  /**
   * Read-only check the receipt by pressing the create command without workspace: the project home directory may have changed when retrying, and the receipt and its task line are the only source of truth for the retry.
   * Returns the directory of the task corresponding to each receipt (the cwd does not change after creation); returns an empty array if there is no receipt; an error is reported when the task pointed to by the receipt no longer exists.
   */
  findCreationReceipts(input: {
    creationCommand: { clientId: string; commandId: string };
  }): Array<{ sessionId: string; directories: ProjectDirectories }>;
  /** Ordinary creation is reserved before CLI launch; fork is inherited by parentTaskId before ACK returns. Rows without facts are not entered into the list, and retries do not cover organizational operations. */
  reserveCreatedTask(
    input:
      | {
          task: Omit<ProjectTaskRef, "taskId"> & { taskId?: string };
          projectId: string | null;
          /** Creates identity acknowledgment; not responsible for CLI command execution or ACK adjudication. */
          creationCommand?: { clientId: string; commandId: string };
          /** Host's solidified execution directory; reserved for persistence for the first time and will not change after retry. undefined is a normal new one. */
          additionalDirectories?: string[];
          /**
           * The cwd of the worktree task and the worktree root directory (docs/git/worktree.md §6.6.1) must appear at the same time;
           * task.workspacePath is still the project workspace. It is only written when the first reservation is made and remains unchanged thereafter.
           */
          cwd?: string;
          worktreeRoot?: string;
          /**
           * The parent task ID of the fork in the same directory (reserved for App Control forks). When the parent task is in the managed worktree, the child task row is in the same
           * The cwd, worktree root, and additional directories of the parent row are inherited in a transaction (docs/git/worktree.md §3.6).
           */
          forkedFromTaskId?: string;
        }
      | { task: ProjectTaskRef; parentTaskId: string },
  ): ProjectDirectories & { taskId: string };
  /** The cwd (`root_path`) of the task line record; if there is no such line, it returns null and does not fall back to the workspace path. */
  readTaskCwd(task: ProjectTaskRef): string | null;
  /**
   * Revoke a creation reservation that does not yet have a CLI fact and its creation receipt ("abandon" or "not use worktree" after worktree creation failure,
   * docs/git/worktree.md §3.5). released = released; absent = the row does not exist; kept = the row already has a CLI fact
   * (The session already exists) and will not be deleted.
   */
  releaseReservedTask(input: { task: ProjectTaskRef }): "released" | "absent" | "kept";
  /**
   * Read-only: Undeleted tasks running in the specified managed worktree on this Host (exact match by worktree_root),
   * "Use it's task" and pre-deletion occupancy check for managing pop-ups (docs/git/worktree.md §6.6.1).
   */
  listTasksByWorktree(input: {
    worktreeRoot: string;
  }): Array<ProjectTaskRef & { projectId: string | null; title: string; archived: boolean }>;
}
