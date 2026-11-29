// Ports and result types for complete deletion of project data; two data commands of IProjectService use these types.

/**
 * A session that completely deletes data: sessionId is the task ID; workspacePath is the workspace to which the session belongs.
 * Determines which Agent process will execute (docs/git/worktree.md §2.1). The cwd of the worktree task is different.
 */
export interface ProjectDataSession {
  sessionId: string;
  workspacePath: string;
}

/**
 * Side-effect port for project data removal (node.ts assembly: CLI session data + git checkpoint directory).
 * The size only counts files that are actually deleted from disk; deletions of database rows are not counted (library files are not shrunk).
 */
export interface ProjectDataPort {
  measure(input: { sessions: ProjectDataSession[]; directories: string[] }): Promise<{
    sessions: Array<{ sessionId: string; bytes: number }>;
    directories: Array<{ path: string; memoryBytes: number; checkpointBytes: number }>;
  }>;
  /** Sessions that are running or whose attachments are still referenced by other sessions are kept; sessions that failed to delete files are kept and counted as failed. */
  purgeSessions(sessions: ProjectDataSession[]): Promise<{
    deleted: Array<{ sessionId: string; bytes: number }>;
    kept: Array<{ sessionId: string; reason: "running" | "referenced" }>;
    failed: string[];
  }>;
  /** Delete memory and file checkpoints for these directories. */
  purgeDirectories(directories: string[]): Promise<{ bytes: number; failed: string[] }>;
}

export interface ProjectDataMeasure {
  id: string;
  sessions: number;
  sessionBytes: number;
  checkpointBytes: number;
  memoryBytes: number;
}

export interface ProjectDataDeleteResult {
  freedBytes: number;
  deletedSessions: number;
  /** The number of sessions that are still running and retained; when >0, the project remains soft deleted and can be restored and retried. */
  runningSessions: number;
  /** The number of sessions in which the attachment is still referenced by other sessions (such as forks in other projects); it also remains soft-deleted. */
  referencedSessions: number;
  /** Number of sessions and directories that failed to be deleted; if >0, soft deletion will also be maintained. */
  failed: number;
}
