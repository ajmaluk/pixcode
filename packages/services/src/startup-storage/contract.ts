import type { MigrationResult } from "@pixcode/shared/sqlite-migrations";

export interface AgentStorageMigrationInput {
  /** Reuse the results of the existing Agent executable resolver; the runtime parameters before the protocol command are retained as they are. */
  command: {
    command: string;
    args?: readonly string[];
    cwd?: string;
    env?: Record<string, string>;
  };
  env?: NodeJS.ProcessEnv;
}
export interface StartupStorageContract {
  /** Wait for the same CLI migration to end and close the connection; non-zero exit/illegal result rejection, do not start the business runtime. */
  migrateAgent(input: AgentStorageMigrationInput): Promise<MigrationResult>;
}
