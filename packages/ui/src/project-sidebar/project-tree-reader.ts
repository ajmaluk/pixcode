import type {
  IProjectService,
  IRemoteProjectService,
  ProjectTree,
} from "@/project-sidebar/contract.js";
import { mergeProjectTrees, resolveEntryProject } from "@/project-sidebar/view.js";

/** The Host entry list is authoritative for the visible collection; network results cannot restore removed member instances. */
export async function readProjectSidebarTree(input: {
  projectService: IProjectService;
  remoteProjectService?: IRemoteProjectService;
}) {
  const before = (await input.remoteProjectService?.readDirectory()) ?? { hosts: [], entries: [] };
  const [local, results] = await Promise.all([
    input.projectService.readTree({ includeDeleted: true, includeDeletedTasks: true }),
    Promise.allSettled(
      before.hosts.map((host) =>
        input.projectService.readTree({
          hostId: host.id,
          includeDeleted: true,
          includeDeletedTasks: true,
        }),
      ),
    ),
  ]);
  const remote = new Map<string, ProjectTree>();
  const errors = new Map<string, string>();
  for (let index = 0; index < results.length; index++) {
    const result = results[index]!;
    const host = before.hosts[index]!;
    if (result.status === "fulfilled") remote.set(host.id, result.value);
    // Bug reason: Host is not online when reading starts, readTree must be rejected by route (host-offline);
    // If the connection is completed during reading, this rejection will be paired with the online status of the directory after reading, and will be displayed as "Connection failed".
    // Only the failures that are online when the reading starts are recorded; whether they are online at the end will be determined by diagnosis.
    else if (host.connectionStatus === "online") errors.set(host.id, String(result.reason));
  }
  for (const entry of before.entries) {
    const tree = remote.get(entry.hostId);
    const project = tree && resolveEntryProject(entry, tree);
    if (project && input.remoteProjectService)
      await input.remoteProjectService.refreshEntry({
        entryId: entry.id,
        expectedLastSyncedAt: entry.lastSyncedAt,
        project: {
          projectId: project.id,
          name: project.name,
          roots: project.roots,
          deleted: project.deleted,
        },
      });
  }
  const directory = (await input.remoteProjectService?.readDirectory()) ?? before;
  for (const [hostId] of remote) {
    const original = before.hosts.find((host) => host.id === hostId);
    if (
      !directory.hosts.some(
        (host) => host.id === hostId && host.membershipId === original?.membershipId,
      )
    )
      remote.delete(hostId);
  }
  return { ...mergeProjectTrees(local, directory, remote), directory, errors };
}
