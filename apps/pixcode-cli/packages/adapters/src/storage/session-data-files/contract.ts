// cli-session-data-files External contract: CLI storage root data files located by session and directory.
/** Memory is derived by directory; the caller injects the same function as CLI memory parsing, and the hash rules are not copied here. */
export interface SessionDataDirectory {
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * Sessions and directories are files under the CLI storage root. The size only counts real files (lstat, not following symbolic links),
 * remove returns the number of bytes measured before deletion; if the path does not exist, it is treated as 0, so repeated deletion is idempotent.
 */
export interface SessionDataFile {
  name: string;
  relativePath: string;
  kind: "artifact" | "record";
  bytes: number;
}
export interface SessionDataFilesPort {
  listSessionFiles?(sessionId: string): Promise<SessionDataFile[]>;
  measureSession(sessionId: string): Promise<number>;
  removeSession(sessionId: string, retainedArtifactIds?: readonly string[]): Promise<number>;
  measureMemory(directory: SessionDataDirectory): Promise<number>;
  removeMemory(directory: SessionDataDirectory): Promise<number>;
}
