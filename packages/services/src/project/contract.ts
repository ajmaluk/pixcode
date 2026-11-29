import type {
  ProjectDirectories,
  ProjectTaskRef,
  ProjectTree,
  SaveProjectInput,
  VirtualProject,
} from "#src/project-storage/contract.js";
import { ServiceChannels } from "@pixcode/shared";
import type { FileEntry } from "@pixcode/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type { ProjectDataDeleteResult, ProjectDataMeasure } from "#src/project/data/contract.js";
export type {
  ProjectDataDeleteResult,
  ProjectDataMeasure,
  ProjectDataPort,
  ProjectDataSession,
} from "#src/project/data/contract.js";
export { LEGACY_SINGLE_ROOT_PROJECT_PREFIX } from "#src/project-storage/contract.js";
export type {
  ProjectDirectories,
  ProjectTask,
  ProjectTaskRef,
  ProjectTree,
  SaveProjectInput,
  VirtualProject,
  ProjectRoot,
} from "#src/project-storage/contract.js";

/** The authoritative project service of the current Host; the remote end is called through the service proxy of the existing attachment. */
export interface IProjectService {
  /** The project selection directory only accesses the file service of the host it belongs to; it does not create a workspace or start the Agent. */
  readDirectory(params?: {
    hostId?: string;
    path?: string;
    includeHidden?: boolean;
  }): Promise<{ path: string; entries: FileEntry[] }>;
  /** Configuration directory and project selection; the host derives the home directory status and does not load tasks. */
  readProjects(params?: { includeDeleted?: boolean; hostId?: string }): Promise<VirtualProject[]>;
  /** A read-only projection of the SQLite snapshot and host home directory state; does not start the Agent for queries, nor trigger automatic archiving. */
  readTree(params?: {
    includeDeleted?: boolean;
    includeDeletedTasks?: boolean;
    hostId?: string;
  }): Promise<ProjectTree>;
  /** Verify that the directory exists before submitting; root changes do not touch the existing task cwd. Recovery must explicitly give the ID. */
  saveProject(input: SaveProjectInput): Promise<VirtualProject>;
  /** Idempotent soft deletion of containers, retaining task ownership and roots. */
  deleteProject(id: string, hostId?: string): Promise<void>;
  /** Undo soft deletion: roots, main directory, top directory and order remain unchanged, with duplicate names and serial numbers; directory existence is not verified (the main directory status is still derived from reading). */
  restoreProject(id: string, hostId?: string): Promise<VirtualProject>;
  /** Cross-host rejection; when root is missing, addMissingRoot must be explicitly added before it can be added and moved atomically. */
  moveTask(input: {
    task: ProjectTaskRef;
    projectId: string;
    hostId?: string;
    addMissingRoot?: boolean;
  }): Promise<void>;
  reorderProjects(ids: string[], hostId?: string): Promise<void>;
  /** Solidify the cwd created this time and recheck the home directory; reject it when the configured directory is invalid, and only create a default directory for empty projects or global tasks. */
  prepareSession(params?: {
    projectId?: string;
    hostId?: string;
    draftId?: string;
    reuseDraft?: boolean;
  }): Promise<ProjectDirectories>;
  /** Read-only measurement data that can be deleted by the local project; remote reporting project.data-local-only. Directories shared by the same batch of projects are only counted once. */
  measureProjectData(ids: string[], hostId?: string): Promise<{ projects: ProjectDataMeasure[] }>;
  /** Completely delete the data of a local project that has been soft deleted; if it is not soft deleted, project.data-requires-removed will be reported. */
  deleteProjectData(id: string, hostId?: string): Promise<ProjectDataDeleteResult>;
  /** Missing task = [], missing project/DB errors must be rejected. Soft-deleted projects can still restore historical tasks. */
  resolveSessionDirectories(task: ProjectTaskRef, hostId?: string): Promise<ProjectDirectories>;
}
export const IProjectService = createServiceDescriptor<IProjectService>(ServiceChannels.Project);
