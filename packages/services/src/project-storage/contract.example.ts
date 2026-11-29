/**
 * project-storage Standard call example:agent If you write code by imitation, what should be imitated here is the one that should be imitated.
 */
import type { DatabaseSync } from "node:sqlite";
import type { ProjectStorageContract } from "#src/project-storage/contract.js";

export async function exampleProjectStorage(
  port: ProjectStorageContract,
  db: DatabaseSync,
  backupDirectory: string,
): Promise<void> {
  await port.migrate(db, { backupDirectories: [backupDirectory] });
}

export function exampleForkOwnership(port: ProjectStorageContract, db: DatabaseSync): void {
  port.repository(db).reserveCreatedTask({
    task: { workspacePath: "/project", taskId: "fork" },
    parentTaskId: "parent",
  });
}
