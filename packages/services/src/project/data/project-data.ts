// Completely delete the project data (Settings → "Also delete PixCode data" for the project).
// Specifications: docs/superpowers/specs/2026-10-24-project-management.md "Completely delete data".
import { z } from "zod";
import type { ProjectRepositoryContract } from "#src/project-storage/contract.js";
import type { ProjectDataRepositoryContract } from "#src/project-storage/index.js";
import type { IProjectService } from "#src/project/contract.js";
import type {
  ProjectDataMeasure,
  ProjectDataPort,
  ProjectDataSession,
} from "#src/project/data/contract.js";

const idsSchema = z.array(z.string().min(1)).min(1);

/**
 * Deletable directories per project = roots ∪ session cwd, minus projects still out of scope as root, or out of scope
 * The directory used by the task as cwd (memory and checkpoint retention of shared directories). Directories shared by multiple projects in the same batch are only assigned to the first one.
 * Must be called before deleting a task line: candidate cwd comes from an existing task line in the project.
 */
function deletableDirectories(
  repository: ProjectRepositoryContract,
  rows: ProjectDataRepositoryContract,
  scope: readonly string[],
  extraInUse: readonly string[] = [],
): Map<string, string[]> {
  const inScope = new Set(scope);
  const projects = repository.readTree({ includeDeleted: true, includeTasks: false }).projects;
  const inUse = new Set([
    ...projects
      // Soft-deleted items count: they can be restored, preferring to retain the shared directory's data (2026-10-25 ruling).
      .filter((project) => !inScope.has(project.id))
      .flatMap((project) => project.roots.map((root) => root.rootPath)),
    ...rows
      .readTaskDirectories()
      .filter((task) => task.projectId === null || !inScope.has(task.projectId))
      .map((task) => task.cwd),
    ...extraInUse,
  ]);
  const assigned = new Set<string>();
  return new Map(
    scope.map((id) => {
      const project = projects.find((entry) => entry.id === id);
      const candidates = [
        ...(project?.roots.map((root) => root.rootPath) ?? []),
        ...rows.readProjectTaskRefs(id).map((task) => task.cwd),
      ];
      const directories = [...new Set(candidates)].filter(
        (path) => !inUse.has(path) && !assigned.has(path),
      );
      for (const path of directories) assigned.add(path);
      return [id, directories];
    }),
  );
}

export function createProjectDataCommands(options: {
  repository(): Promise<ProjectRepositoryContract>;
  ownerHostId?: string;
  data?: { port: ProjectDataPort; repository(): Promise<ProjectDataRepositoryContract> };
  changed(): Promise<void>;
}): Pick<IProjectService, "measureProjectData" | "deleteProjectData"> {
  // Data is only deleted locally: the data of the remote project is on its device, and the Source Server itself does not open this path.
  const requireLocal = (hostId?: string) => {
    const owner = options.ownerHostId ?? "local";
    if (owner !== "local" || (hostId && hostId !== owner))
      throw new Error("project.data-local-only");
    if (!options.data) throw new Error("project.data-unavailable");
    return options.data;
  };
  return {
    async measureProjectData(ids, hostId) {
      idsSchema.parse(ids);
      const data = requireLocal(hostId);
      const repository = await options.repository();
      const rows = await data.repository();
      const directories = deletableDirectories(repository, rows, ids);
      const sessions = new Map<string, ProjectDataSession[]>(
        ids.map((id) => [
          id,
          rows
            .readProjectTaskRefs(id)
            .map((task) => ({ sessionId: task.taskId, workspacePath: task.workspacePath })),
        ]),
      );
      const measured = await data.port.measure({
        sessions: [...sessions.values()].flat(),
        directories: [...directories.values()].flat(),
      });
      const sessionBytes = new Map(
        measured.sessions.map((entry) => [entry.sessionId, entry.bytes]),
      );
      const directoryBytes = new Map(measured.directories.map((entry) => [entry.path, entry]));
      const projects: ProjectDataMeasure[] = ids.map((id) => {
        const own = (directories.get(id) ?? []).map((path) => directoryBytes.get(path));
        return {
          id,
          sessions: sessions.get(id)!.length,
          sessionBytes: sessions
            .get(id)!
            .reduce((sum, session) => sum + (sessionBytes.get(session.sessionId) ?? 0), 0),
          memoryBytes: own.reduce((sum, entry) => sum + (entry?.memoryBytes ?? 0), 0),
          checkpointBytes: own.reduce((sum, entry) => sum + (entry?.checkpointBytes ?? 0), 0),
        };
      });
      return { projects };
    },

    async deleteProjectData(id, hostId) {
      z.string().min(1).parse(id);
      const data = requireLocal(hostId);
      const repository = await options.repository();
      const rows = await data.repository();
      const project = repository
        .readTree({ includeDeleted: true, includeTasks: false })
        .projects.find((entry) => entry.id === id);
      if (!project) throw new Error("project.not-found");
      // Only delete removed items: Ensure that items still in use in the sidebar will not be deleted.
      if (!project.deleted) throw new Error("project.data-requires-removed");
      const tasks = rows.readProjectTaskRefs(id);
      const sessions = await data.port.purgeSessions(
        tasks.map((task) => ({ sessionId: task.taskId, workspacePath: task.workspacePath })),
      );
      const deleted = new Set(sessions.deleted.map((entry) => entry.sessionId));
      const deletedTasks = tasks.filter((task) => deleted.has(task.taskId));
      // The retained session still uses its own cwd: its memory and checkpoints cannot be deleted.
      const survivors = tasks.filter((task) => !deleted.has(task.taskId)).map((task) => task.cwd);
      // Reason for fix: The directory was calculated after the task line was deleted, and the cwd unique to the deleted task (such as the old directory before the roots change)
      // Disappears from the candidates, memory and checkpoints are permanently missing. The task row is still there at this time.
      const directories = deletableDirectories(repository, rows, [id], survivors).get(id) ?? [];
      const folders = directories.length
        ? await data.port.purgeDirectories(directories)
        : { bytes: 0, failed: [] };
      // The Host line is moved only after the CLI line has been deleted; the session line where the CLI failed remains intact and can still be found after retrying.
      if (folders.failed.length) {
        // Reason for repair: After the directory deletion failed, the task row and project row were still deleted. If you try again, you will only get project.not-found, and the remaining ones will never be deleted.
        // Just hide these lines and keep the soft deleted items, retry pressing them to recalculate the failed directory.
        rows.markTasksDeleted(deletedTasks);
      } else {
        rows.purgeTasks(deletedTasks);
        rows.purgeProjectIfUnreferenced(id);
      }
      await options.changed();
      return {
        freedBytes: sessions.deleted.reduce((sum, entry) => sum + entry.bytes, 0) + folders.bytes,
        deletedSessions: sessions.deleted.length,
        runningSessions: sessions.kept.filter((entry) => entry.reason === "running").length,
        referencedSessions: sessions.kept.filter((entry) => entry.reason === "referenced").length,
        failed: sessions.failed.length + folders.failed.length,
      };
    },
  };
}
