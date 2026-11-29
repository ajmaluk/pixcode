import type { FileEntry } from "@pixcode/shared";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { isAbsolute, join, normalize } from "node:path";
import type { ProjectRepositoryContract } from "#src/project-storage/contract.js";
import type { ProjectDataRepositoryContract } from "#src/project-storage/index.js";
import type {
  IProjectService,
  ProjectDataPort,
  ProjectDirectories,
  VirtualProject,
} from "#src/project/contract.js";
import { createProjectDataCommands } from "#src/project/data/project-data.js";
export {
  createProjectDataPort,
  type ProjectSessionDataAgent,
} from "#src/project/data/project-data-port.js";
export { IProjectService } from "#src/project/contract.js";
export { createLegacySingleRootProjectService } from "#src/project/legacy-single-root.js";
export {
  createTaskAutoArchiveScheduler,
  shouldRescanTaskAutoArchive,
} from "#src/project/autoArchiveScheduler.js";
export type {
  ProjectTree,
  ProjectTask,
  ProjectTaskRef,
  VirtualProject,
  ProjectRoot,
  SaveProjectInput,
  ProjectDirectories,
  ProjectDataPort,
  ProjectDataSession,
  ProjectDataMeasure,
  ProjectDataDeleteResult,
} from "#src/project/contract.js";

interface ProjectDirectoryPort {
  home(): Promise<string>;
  read(params: { path: string; includeHidden?: boolean }): Promise<FileEntry[]>;
}

// Bug reason (ZCT-2113660144497782784): The directory's stat may never be returned (for example, macOS waits for folder access authorization,
// The network disk is unresponsive). In the past, every time readTree/prepareSession was re-stated and waited indefinitely: the project tree and new tasks never returned.
// And each retry will occupy another libuv thread. After 4 times, all file operations in the process will be stuck.
// Fix: Reuse the same path when the last stat has not returned; if it has not returned after the deadline since the first launch, press "Unreachable" to return.
// The record is deleted immediately after stat returns, and is rechecked the next time it is read, without caching the result.
const PRIMARY_ROOT_STATUS_TIMEOUT_MS = 30_000;
const inFlightPrimaryRootStats = new Map<string, { startedAt: number; result: Promise<Stats> }>();

function startPrimaryRootStat(path: string) {
  const flight = { startedAt: Date.now(), result: stat(path) };
  const clear = () => {
    if (inFlightPrimaryRootStats.get(path) === flight) inFlightPrimaryRootStats.delete(path);
  };
  flight.result.then(clear, clear);
  inFlightPrimaryRootStats.set(path, flight);
  return flight;
}

async function readPrimaryRootStatus(
  path: string,
): Promise<NonNullable<VirtualProject["primaryRootStatus"]>> {
  const flight = inFlightPrimaryRootStats.get(path) ?? startPrimaryRootStat(path);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(
      () => resolve(null),
      Math.max(0, flight.startedAt + PRIMARY_ROOT_STATUS_TIMEOUT_MS - Date.now()),
    );
  });
  try {
    const stats = await Promise.race([flight.result, deadline]);
    if (!stats) return "unavailable";
    return stats.isDirectory() ? "available" : "missing";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

async function projectPrimaryRootStatuses(projects: VirtualProject[]): Promise<VirtualProject[]> {
  // The existence of the home directory is a file system fact; it is re-derived every time it is read, and the old value after deletion/restoration cannot be solidified into SQLite.
  // Checks of the same home directory are reused by readPrimaryRootStatus and the ongoing stat is no longer deduplicated separately.
  return Promise.all(
    projects.map(async (project) => {
      const primary = project.roots.find((root) => root.isPrimary)?.rootPath;
      if (!primary || project.deleted) return project;
      return { ...project, primaryRootStatus: await readPrimaryRootStatus(primary) };
    }),
  );
}

const saveProjectSchema = z
  .object({
    reuseExistingRoot: z.boolean().optional(),
    id: z.string().min(1).optional(),
    hostId: z.string().min(1).optional(),
    restoreProjectId: z.string().min(1).optional(),
    name: z.string().optional(),
    defaultName: z.string().optional(),
    roots: z.array(z.string().min(1)).optional(),
    primaryRoot: z.string().min(1).optional(),
    pinned: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      !value.reuseExistingRoot ||
      (value.roots?.length === 1 &&
        (!value.hostId || value.hostId === "local") &&
        Object.keys(value).every((key) => ["roots", "hostId", "reuseExistingRoot"].includes(key))),
    "project.invalid-directory-open",
  )
  .refine((value) => !(value.id && value.restoreProjectId), "project.ambiguous-save")
  .refine(
    (value) => !value.restoreProjectId || value.roots !== undefined,
    "project.restore-roots-required",
  );

export function createProjectService(options: {
  repository(): Promise<ProjectRepositoryContract>;
  workspaceDirectory: string;
  ownerHostId?: string;
  directories?: ProjectDirectoryPort;
  /** Only resolve existing connections; missing connections are rejected and no replacement Host is created. */
  resolveHost?: (hostId: string) => Promise<IProjectService>;
  afterChange?: () => Promise<void>;
  /** Completely delete data: Side-effect port and line operation on the same Host; by default, both commands report project.data-unavailable. */
  data?: { port: ProjectDataPort; repository(): Promise<ProjectDataRepositoryContract> };
}): IProjectService {
  const route = async (hostId?: string) => {
    if (!hostId || hostId === (options.ownerHostId ?? "local")) return null;
    if (!options.resolveHost) throw new Error("project.host-offline");
    return options.resolveHost(hostId);
  };
  const creationFlights = new Map<string, Promise<ProjectDirectories>>();
  const changed = async () => {
    await options.afterChange?.();
  };
  const service: IProjectService = {
    ...createProjectDataCommands({ ...options, changed }),
    async readDirectory(params = {}) {
      const input = z
        .object({
          hostId: z.string().min(1).optional(),
          path: z.string().min(1).optional(),
          includeHidden: z.boolean().optional(),
        })
        .strict()
        .parse(params);
      const remote = await route(input.hostId);
      if (remote) return remote.readDirectory(input);
      if (!options.directories) throw new Error("project.directory-service-unavailable");
      const requestedPath = input.path ?? (await options.directories.home());
      if (!isAbsolute(requestedPath)) throw new Error("project.absolute-path-required");
      // Directory matching must be the same as the rules for saving root on this Host. The remote path cannot be processed on the control end according to its operating system.
      const path = normalize(requestedPath);
      return {
        path,
        entries: await options.directories.read({
          path,
          ...(input.includeHidden !== undefined ? { includeHidden: input.includeHidden } : {}),
        }),
      };
    },
    async readProjects(params) {
      const remote = await route(params?.hostId);
      return remote
        ? remote.readProjects({ includeDeleted: params?.includeDeleted })
        : projectPrimaryRootStatuses(
            (await options.repository()).readTree({
              includeDeleted: params?.includeDeleted,
              includeTasks: false,
            }).projects,
          );
    },
    async readTree(params) {
      const remote = await route(params?.hostId);
      if (remote)
        return remote.readTree({
          includeDeleted: params?.includeDeleted,
          includeDeletedTasks: params?.includeDeletedTasks,
        });
      // Read-only: Automatic archiving is executed regularly by autoArchiveScheduler, and archived will not be changed when reading or clicking.
      const tree = (await options.repository()).readTree({
        includeDeleted: params?.includeDeleted,
        includeDeletedTasks: params?.includeDeletedTasks,
      });
      return { ...tree, projects: await projectPrimaryRootStatuses(tree.projects) };
    },
    async saveProject(input) {
      input = saveProjectSchema.parse(input);
      if (input.reuseExistingRoot && options.ownerHostId && options.ownerHostId !== "local")
        throw new Error("project.invalid-directory-open");
      const remote = await route(input.hostId);
      if (remote) return remote.saveProject(input);
      const roots = input.roots
        ? [
            ...new Set(
              input.roots.map((path) => {
                if (!isAbsolute(path)) throw new Error("project.absolute-path-required");
                return normalize(path);
              }),
            ),
          ]
        : undefined;
      await Promise.all(
        (roots ?? []).map(async (path) => {
          if (!(await stat(path)).isDirectory()) throw new Error("project.directory-required");
        }),
      );
      const result = (await options.repository()).saveProject({
        ...input,
        roots,
        ...(input.primaryRoot ? { primaryRoot: normalize(input.primaryRoot) } : {}),
      });
      await changed();
      return result;
    },
    async deleteProject(id, hostId) {
      const remote = await route(hostId);
      if (remote) return remote.deleteProject(id);
      (await options.repository()).deleteProject(id);
      await changed();
    },
    async restoreProject(id, hostId) {
      z.string().min(1).parse(id);
      const remote = await route(hostId);
      if (remote) return remote.restoreProject(id);
      const repository = await options.repository();
      const project = repository
        .readTree({ includeDeleted: true, includeTasks: false })
        .projects.find((item) => item.id === id);
      if (!project) throw new Error("project.not-found");
      if (!project.deleted) return project;
      // Reuse the "recovery" write path when creating a new one: the roots are returned as they are, and the warehouse retains the main directory, top and order and handles duplicate names;
      // Without the directory verification of saveProject, otherwise the "folder does not exist" project cannot be undeleted.
      const result = repository.saveProject({
        restoreProjectId: id,
        roots: project.roots.map((root) => root.rootPath),
      });
      await changed();
      return result;
    },
    async moveTask(input) {
      const remote = await route(input.hostId);
      if (remote)
        return remote.moveTask({
          task: input.task,
          projectId: input.projectId,
          addMissingRoot: input.addMissingRoot,
        });
      // When confirming that a missing root is added, the directory is also verified, and the existence constraints of the newly added directory cannot be bypassed by dragging.
      if (input.addMissingRoot && !(await stat(input.task.workspacePath)).isDirectory())
        throw new Error("project.directory-required");
      (await options.repository()).moveTask(input);
      await changed();
    },
    async reorderProjects(ids, hostId) {
      const remote = await route(hostId);
      if (remote) return remote.reorderProjects(ids);
      (await options.repository()).reorderProjects(ids);
      await changed();
    },
    async resolveSessionDirectories(task, hostId) {
      const remote = await route(hostId);
      if (remote) return remote.resolveSessionDirectories(task);
      return (await options.repository()).resolveSessionDirectories(task);
    },
    async prepareSession(params) {
      const draftId =
        params?.draftId === undefined ? undefined : z.string().uuid().parse(params.draftId);
      if ((draftId && params?.projectId) || (params?.reuseDraft && !draftId))
        throw new Error("project.invalid-draft-target");
      const remote = await route(params?.hostId);
      if (remote) return remote.prepareSession({ projectId: params?.projectId });
      const id = params?.projectId;
      const remoteOwner = Boolean(options.ownerHostId && options.ownerHostId !== "local");
      // Older entries can bypass the project directly in the remote mkdir; must be rejected before directory or session side effects.
      if (remoteOwner && !id) throw new Error("project.remote-project-required");
      if (id && creationFlights.has(id)) return creationFlights.get(id)!;
      const flight = (async (): Promise<ProjectDirectories> => {
        if (!id) {
          // The draft ID is placed on the client first; the same directory is prepared for repeated clicks, packet loss and restart retries.
          // Calls such as Automation/Bots without draftId are still allocated independently and recent directories cannot be globally reused.
          const path = join(
            options.workspaceDirectory,
            draftId ? `draft-${draftId}` : `${Date.now()}-${randomUUID()}`,
          );
          // Delivered directories are only reported missing if they are moved; empty directories cannot be silently rebuilt with mkdir.
          if (params?.reuseDraft) {
            let isDir = false;
            try {
              isDir = (await stat(path)).isDirectory();
            } catch {
              isDir = false;
            }
            if (!isDir) throw new Error("project.directory-required");
          } else await mkdir(path, { recursive: true });
          return { workspacePath: path, additionalDirectories: [], projectId: null };
        }
        const repo = await options.repository();
        // New creation only requires the project directory; reading all historical tasks will block draft navigation, and rechecking also uses the same project to limit reading.
        let project = repo
          .readTree({ includeTasks: false })
          .projects.find((item) => item.id === id);
        if (!project) throw new Error("project.not-found");
        if (remoteOwner && project.roots.length !== 1)
          throw new Error("project.remote-single-root-required");
        if (!project.roots.length) {
          // Multi-window generates the same directory for the same empty project without relying on inter-process time locks.
          const path = join(options.workspaceDirectory, id);
          await mkdir(path, { recursive: true });
          // Null judgment and INSERT must share the write transaction to prevent the roots editing of another Host from being overwritten.
          project = repo.initializeProjectRoot(id, path);
          await changed();
        }
        const workspacePath = project.roots.find((root) => root.isPrimary)?.rootPath;
        if (!workspacePath) throw new Error("project.primary-root-missing");
        // The home directory may still be moved between the project tree and the click; the creation of the entry must be reviewed, and mkdir cannot be used to revive the old path or reselect additional directories.
        const primaryRootStatus = await readPrimaryRootStatus(workspacePath);
        if (primaryRootStatus !== "available") {
          throw new Error(
            primaryRootStatus === "missing"
              ? "project.primaryRootMissing"
              : "project.primaryRootUnavailable",
          );
        }
        // Catalog checking yields execution rights; items deleted during this period must not return to their old ownership for first release.
        if (
          !repo
            .readTree({ includeTasks: false })
            .projects.some((item) => item.id === id && !item.deleted)
        )
          throw new Error("project.not-found");
        return {
          projectId: id,
          workspacePath,
          additionalDirectories: project.roots
            .map((root) => root.rootPath)
            .filter((path) => path !== workspacePath),
        };
      })();
      if (id) creationFlights.set(id, flight);
      try {
        return await flight;
      } finally {
        if (id && creationFlights.get(id) === flight) creationFlights.delete(id);
      }
    },
  };
  return service;
}

/** Use attachment's registered stable identity for external trees; the actual cwd and remote canonical key are not rewritten. */
export function bindRemoteProjectIdentities(
  service: IProjectService,
  resolveIdentity: (workspacePath: string) => Promise<string>,
): IProjectService {
  return {
    readProjects: (params) => service.readProjects(params),
    async readTree(params) {
      const tree = await service.readTree(params);
      // Empty items are also immediately subscribed to the sidebar state. If only task cwd is prepared, the first subscription will be fixed to unmapped
      // emitter, if you open the directory later and establish the mapping, you cannot rebind it; you must prepare all subscription directories before publishing the tree.
      const paths = [
        ...new Set([
          ...tree.projects.flatMap((project) => project.roots.map((root) => root.rootPath)),
          ...tree.tasks.map((task) => task.workspacePath),
        ]),
      ];
      const identities = new Map(
        await Promise.all(paths.map(async (path) => [path, await resolveIdentity(path)] as const)),
      );
      return {
        ...tree,
        tasks: tree.tasks.map((task) => ({
          ...task,
          workspaceIdentity: identities.get(task.workspacePath)!,
        })),
      };
    },
    readDirectory: (params) => service.readDirectory(params),
    saveProject: (input) => service.saveProject(input),
    deleteProject: (id, hostId) => service.deleteProject(id, hostId),
    restoreProject: (id, hostId) => service.restoreProject(id, hostId),
    moveTask: (input) => service.moveTask(input),
    reorderProjects: (ids, hostId) => service.reorderProjects(ids, hostId),
    measureProjectData: (ids, hostId) => service.measureProjectData(ids, hostId),
    deleteProjectData: (id, hostId) => service.deleteProjectData(id, hostId),
    async prepareSession(params) {
      const directories = await service.prepareSession(params);
      return {
        ...directories,
        workspaceIdentity: await resolveIdentity(directories.workspacePath),
      };
    },
    async resolveSessionDirectories(task, hostId) {
      const directories = await service.resolveSessionDirectories(task, hostId);
      // Existing task recovery failed to fill in the remote identity, causing the same cwd to be rejected by the navigation isolation check.
      // The identity is resolved based on the real directory returned by the host, and the request identity is not copied or navigation verification is relaxed.
      return {
        ...directories,
        workspaceIdentity: await resolveIdentity(directories.workspacePath),
      };
    },
  };
}

/**
 * Remote identity registration is deduplicated by physical connection generation for the assembler to wrap the resolver passed to `bindRemoteProjectIdentities`.
 *
 * Bug reason: Starting from 3.16, each remote readTree, resolveSessionDirectories, prepareSession
 * Call the remote resolveWorkspace again. Registration is only written to stable → canonical within the Server Core process
 * Mapping table, repeated registration within the same connection does not change any status, but adds one more serial SSH round trip to the directory resolution before sending.
 * And let the remote end open two SQLite libraries synchronously each time.
 *
 * Fix: The mapping table survives with the Core process and is only added but not deleted; the connection will be disconnected when the Core is restarted, and the Host will get a new physical connection.
 * object. Therefore, the registration results can be cached according to the physical connection object, and no timeout is required. If the registration fails, it will not be cached. Please register again next time.
 */
export function createRemoteIdentityRegistrationCache(): (
  physicalConnection: object,
  workspacePath: string,
  register: () => Promise<string>,
) => Promise<string> {
  const byConnection = new WeakMap<object, Map<string, Promise<string>>>();
  return (physicalConnection, workspacePath, register) => {
    const byPath = byConnection.get(physicalConnection) ?? new Map<string, Promise<string>>();
    byConnection.set(physicalConnection, byPath);
    const registered = byPath.get(workspacePath);
    if (registered) return registered;
    const flight = register();
    byPath.set(workspacePath, flight);
    // The caller receives the failure as usual; here only the cache is deleted and re-registered for the next read.
    flight.catch(() => {
      if (byPath.get(workspacePath) === flight) byPath.delete(workspacePath);
    });
    return flight;
  };
}
