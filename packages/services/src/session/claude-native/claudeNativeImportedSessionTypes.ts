import type { PixCodePersistedMessage, PixCodeTaskPersistStatus } from "@pixcode/shared";

/** Import source identity: external native CLI (Claude Code), has nothing to do with the PixCodeProvider of the agent runtime. */
export type ClaudeNativeImportSourceProvider = "claude";

export interface ClaudeNativeImportedSessionSource {
  provider: ClaudeNativeImportSourceProvider;
  sessionId: string;
  workspacePath: string;
  sourcePath: string;
  createdAt: number;
  updatedAt: number;
  title?: string;
  model?: string;
  status?: PixCodeTaskPersistStatus;
  migrationSource?: "claudeCode";
  messages: PixCodePersistedMessage[];
}
