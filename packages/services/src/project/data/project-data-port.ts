// Assembly implementation of ProjectDataPort: session and memory are handed over to CLI (v4/storage/sessionData/*),
// File checkpoints are deleted by the Host itself (it is the writer of the git checkpoint store).
import { lstat, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type {
  V4SessionDataMeasureResult,
  V4SessionDataParams,
  V4SessionDataPurgeResult,
} from "@pixcode/shared/pixcode-protocol-v4";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import type { ProjectDataPort, ProjectDataSession } from "#src/project/data/contract.js";

const log = createServiceLogger("project-data");

export interface ProjectSessionDataAgent {
  measure(params: V4SessionDataParams): Promise<V4SessionDataMeasureResult>;
  /** The workspace determines which Agent process is executed: if the workspace already has a process, it is handed over to it, otherwise it is handed over to the management plane process. */
  purge(
    params: V4SessionDataParams & { workspace: { workspacePath: string } },
  ): Promise<V4SessionDataPurgeResult>;
}

/** Only ordinary files are counted; symbolic links are not followed, and if missing, press 0. */
async function directoryBytes(path: string): Promise<number> {
  let stats;
  try {
    stats = await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
  if (stats.isFile()) return stats.size;
  if (!stats.isDirectory()) return 0;
  const entries = await readdir(path);
  const sizes = await Promise.all(entries.map((entry) => directoryBytes(join(path, entry))));
  return sizes.reduce((sum, bytes) => sum + bytes, 0);
}

export function createProjectDataPort(options: {
  agent: ProjectSessionDataAgent;
  checkpointDirectory(workspacePath: string): string;
}): ProjectDataPort {
  const local = (paths: readonly string[]) => paths.map((workspacePath) => ({ workspacePath }));
  return {
    async measure({ sessions, directories }) {
      const [agent, checkpoints] = await Promise.all([
        options.agent.measure({
          sessionIds: sessions.map((session) => session.sessionId),
          directories: local(directories),
        }),
        Promise.all(directories.map((path) => directoryBytes(options.checkpointDirectory(path)))),
      ]);
      const memory = new Map(agent.memory.map((entry) => [entry.workspacePath, entry.bytes]));
      return {
        sessions: agent.sessions,
        directories: directories.map((path, index) => ({
          path,
          memoryBytes: memory.get(path) ?? 0,
          checkpointBytes: checkpoints[index]!,
        })),
      };
    },

    async purgeSessions(sessions) {
      // Reason for repair: Grouping and selecting processes by session cwd; the cwd of the worktree task is worktree, and there is no corresponding process.
      // Deletion is handed over to the management plane process, which cannot see the running sessions in the project process and may delete running sessions,
      // And the sessions-index of the project process still retains it. Sessions belong to processes belonging to the workspace (docs/git/worktree.md §2.1).
      const byWorkspace = new Map<string, ProjectDataSession[]>();
      for (const session of sessions)
        byWorkspace.set(session.workspacePath, [
          ...(byWorkspace.get(session.workspacePath) ?? []),
          session,
        ]);
      const result: Awaited<ReturnType<ProjectDataPort["purgeSessions"]>> = {
        deleted: [],
        kept: [],
        failed: [],
      };
      // Workspace-by-workspace serialization: Each group is only handed over to the process holding the running state of these sessions to avoid concurrent writing of the same CLI library.
      for (const [workspacePath, group] of byWorkspace) {
        try {
          const purged = await options.agent.purge({
            workspace: { workspacePath },
            sessionIds: group.map((session) => session.sessionId),
            directories: [],
          });
          result.deleted.push(...purged.deleted);
          result.kept.push(...purged.kept);
          result.failed.push(...purged.failed.flatMap((entry) => entry.sessionId ?? []));
        } catch (error) {
          // The entire group has not been executed: the lines and files are still there, counted as a failure, and re-executed when retrying.
          log.warn(undefined, "Session data purge failed", {
            sessions: group.length,
            error: String(error),
          });
          result.failed.push(...group.map((session) => session.sessionId));
        }
      }
      return result;
    },

    async purgeDirectories(directories) {
      let bytes = 0;
      const failed: string[] = [];
      try {
        const purged = await options.agent.purge({
          workspace: { workspacePath: directories[0]! },
          sessionIds: [],
          directories: local(directories),
        });
        bytes += purged.memory.reduce((sum, entry) => sum + entry.bytes, 0);
        failed.push(...purged.failed.flatMap((entry) => entry.workspacePath ?? []));
      } catch (error) {
        log.warn(undefined, "Memory purge failed", {
          directories: directories.length,
          error: String(error),
        });
        failed.push(...directories);
      }
      for (const path of directories) {
        const directory = options.checkpointDirectory(path);
        try {
          const size = await directoryBytes(directory);
          await rm(directory, { recursive: true, force: true });
          bytes += size;
        } catch (error) {
          log.warn(undefined, "Checkpoint purge failed", { error: String(error) });
          if (!failed.includes(path)) failed.push(path);
        }
      }
      return { bytes, failed };
    },
  };
}
