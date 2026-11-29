import type {
  ProjectRepositoryContract,
  ProjectTaskRef,
} from "#src/project-storage/repository-contract.js";
export * from "#src/project-storage/repository-contract.js";
import type { DatabaseSync } from "node:sqlite";
import type { AppSettings } from "@pixcode/shared";
import type { MigrationResult } from "@pixcode/shared/sqlite-migrations";

export interface ProjectMigrationContext {
  /** Trusted repository Server identity; not affected by client requests or old canonical routes. */
  hostId?: string;
  backupDirectories: readonly string[];
  settings?: Pick<
    AppSettings,
    "lastWorkspaceSession" | "recentProjects" | "sourceServers" | "connectionProfiles"
  >;
  now?: () => number;
  warn?: (message: string, details?: Record<string, unknown>) => void;
}

/** Versioned migration port for the Host database; does not read or modify CLI db.sqlite. */
export interface ProjectStorageContract {
  /** After the addition upgrade, the old version will be handed over with the transaction to add new rows/delete/title intentions; every time it is started, the processed NULL will not be recalculated. */
  migrate(db: DatabaseSync, context: ProjectMigrationContext): Promise<MigrationResult>;
  repository(db: DatabaseSync, hostId?: string): ProjectRepositoryContract;
  admitTaskIdentity(
    db: DatabaseSync,
    task: ProjectTaskRef & { forkedFromTaskId?: string },
    hostId?: string,
  ): void;
}
