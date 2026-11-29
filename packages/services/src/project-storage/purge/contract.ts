import type { ProjectTaskRef } from "#src/project-storage/contract.js";

/**
 * Row operations on the Host side when completely deleting project data (Specification: docs/superpowers/specs/2026-10-24-project-management.md
 * "Complete deletion of data"). Same instance as ProjectRepositoryContract, same Host scope; only delete rows owned by this Host.
 */
export interface ProjectDataRepositoryContract {
  /** All tasks of the project (including archived and soft-deleted) can read only the lines of this Host; cwd is the session binding directory. */
  readProjectTaskRefs(id: string): Array<ProjectTaskRef & { cwd: string }>;
  /**
   * The project ownership and cwd of all undeleted tasks (`deleted=0`) on this Host (rows containing unclassified and no CLI facts) are used to determine whether the directory is still in use.
   * Tasks for soft-deleted projects are also included: removing a project only changes the project row, and the task row is still `deleted=0`. `deleted=1` just means that the session itself has been deleted
   * (Deleted by user, or cleaned line marked by markTasksDeleted), the session cannot be restored and no longer occupies the directory.
   */
  readTaskDirectories(): Array<{ projectId: string | null; cwd: string }>;
  /** Delete the Host rows of these tasks (tasks, group members, group access) after completely deleting the data; only delete the Host rows. */
  purgeTasks(tasks: readonly ProjectTaskRef[]): void;
  /**
   * Mark the task that has been completely deleted by CLI but the directory has not yet been deleted as CLI deleted (`deleted=1, cli_deleted=1`, clear the deletion handover bit):
   * The list is no longer displayed, the rows are still there, and you can press the rows to retrieve their cwd when you try again. Only change the line of this Host.
   */
  markTasksDeleted(tasks: readonly ProjectTaskRef[]): void;
  /** Delete the project row (roots cascade) when it is soft-deleted and no longer referenced by tasks, automation, and idle tasks; returns whether to delete it. */
  purgeProjectIfUnreferenced(id: string): boolean;
}
