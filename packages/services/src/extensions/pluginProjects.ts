import { mkdir } from "node:fs/promises";
import { join, normalize } from "node:path";
import { ExtensionError } from "@pixcode/shared/extension-host";
import type { AppProjectRef } from "@pixcode/session-control/contracts";
import type { IProjectService, VirtualProject } from "#src/project/contract.js";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";

// Plug-in project (docs/plugins/extension-host.md §17.4, implements P3c-2): Put it here when extending createSession without project.
//
//   ensure(pluginId)
//     ├─ The same plug-in is only in transit once at a time, and concurrent calls share it
//     ├─ workspace = <dataPath>/workspace; mkdir -p (do it every time, rebuild the directory if it is deleted)
//     ├─ readProjects() finds projects that have not been deleted on this machine and have workspace in their roots (main directory first)── Yes ─► Use it
//     └─ None ─► saveProject({ name: plug-in name, roots: [workspace], primaryRoot: workspace })
//
// The project library is the only source of truth (find by directory, no mapping is saved): the database is only written by the existing project service, and this module does not touch the database (user decision-making).

/** The only directory of the plug-in project (H7): the workspace under the plug-in data directory, the session cwd is it. */
export const PLUGIN_WORKSPACE_DIRNAME = "workspace";

export interface PluginProjectSource {
  /** Project name: The plug-in name in the static table. */
  name: string;
  /** Data directory for H6 (from the CLI's plugins/list); default when not reported by the old CLI. */
  dataPath?: string;
}

export interface PluginProjectsDeps {
  projects: Pick<IProjectService, "readProjects" | "saveProject">;
  /** The current name and data directory of the plug-in (the same static table and extension declaration); returns null if the plug-in is not in it. */
  plugin(pluginId: string): PluginProjectSource | null;
  /** The source id of the local Host is written into the project reference (consistent with the reference returned by ListProjects). */
  sourceServerId(): string | undefined;
  logger: Pick<ServiceLogger, "info" | "debug" | "warn">;
}

export interface PluginProjects {
  /** Returns a reference to the plug-in project; created via the project service if it does not exist (or has been removed). */
  ensure(pluginId: string): Promise<AppProjectRef>;
  /**
   * The ID of the plug-in project (read-only, not new): a project that has not been deleted on this machine and whose directory contains the plug-in workspace. Answer approval and switch permission mode
   * Open only to sessions in these projects (§17.12). An empty collection if there is no data directory or no items yet.
   */
  projectIds(pluginId: string): Promise<ReadonlySet<string>>;
}

function pluginProjectCandidates(
  projects: readonly VirtualProject[],
  workspace: string,
): VirtualProject[] {
  return projects.filter(
    (project) =>
      !project.deleted && project.roots.some((root) => normalize(root.rootPath) === workspace),
  );
}

function findPluginProject(
  projects: readonly VirtualProject[],
  workspace: string,
): VirtualProject | undefined {
  const candidates = pluginProjectCandidates(projects, workspace);
  return (
    candidates.find((project) =>
      project.roots.some((root) => root.isPrimary && normalize(root.rootPath) === workspace),
    ) ?? candidates[0]
  );
}

export function createPluginProjects(deps: PluginProjectsDeps): PluginProjects {
  const inFlight = new Map<string, Promise<AppProjectRef>>();

  const resolve = async (pluginId: string): Promise<AppProjectRef> => {
    const plugin = deps.plugin(pluginId);
    if (!plugin?.dataPath)
      throw new ExtensionError("unavailable", "the plugin data path is unavailable");
    const workspace = normalize(join(plugin.dataPath, PLUGIN_WORKSPACE_DIRNAME));
    // SaveProject verifies that the directory exists before submitting it; if the directory of an existing project is deleted, it must be rebuilt, otherwise the project service will reject the invalid home directory when creating a session.
    await mkdir(workspace, { recursive: true });
    const sourceServerId = deps.sourceServerId();
    const ref = (projectId: string): AppProjectRef => ({
      kind: "app",
      projectId,
      ...(sourceServerId ? { sourceServerId } : {}),
    });
    const existing = findPluginProject(await deps.projects.readProjects(), workspace);
    if (existing) {
      deps.logger.debug(
        undefined,
        `plugin project reused plugin=${pluginId} project=${existing.id}`,
      );
      return ref(existing.id);
    }
    const created = await deps.projects.saveProject({
      name: plugin.name,
      roots: [workspace],
      primaryRoot: workspace,
    });
    deps.logger.info(undefined, `plugin project created plugin=${pluginId} project=${created.id}`);
    return ref(created.id);
  };

  return {
    async projectIds(pluginId) {
      const plugin = deps.plugin(pluginId);
      if (!plugin?.dataPath) return new Set();
      const workspace = normalize(join(plugin.dataPath, PLUGIN_WORKSPACE_DIRNAME));
      // The same rule as ensure (by directory, the project library is the only source of truth); no directory is created here, nor is a new project created.
      return new Set(
        pluginProjectCandidates(await deps.projects.readProjects(), workspace).map(
          (project) => project.id,
        ),
      );
    },
    ensure(pluginId) {
      const current = inFlight.get(pluginId);
      if (current) return current;
      const next = resolve(pluginId).finally(() => {
        if (inFlight.get(pluginId) === next) inFlight.delete(pluginId);
      });
      inFlight.set(pluginId, next);
      return next;
    },
  };
}
