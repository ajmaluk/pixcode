import {
  buildRemoteHostWorkspaceIdentity,
  buildRemoteWorkspaceIdentity,
  parseRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
  type AppSettings,
  type PersistedWorkspaceSessionEntry,
} from "@pixcode/shared";
import type { VirtualProject } from "#src/project-storage/contract.js";
import type { RemoteProjectDirectory, RemoteProjectHost } from "#src/remote-projects/contract.js";

const key = (entry: PersistedWorkspaceSessionEntry) =>
  entry.kind === "local"
    ? entry.workspacePath
    : entry.workspaceIdentity?.trim() ||
      buildRemoteWorkspaceIdentity(entry.workspacePath, entry.target);

/** One-way compatible projection. The input must be the same SQLite snapshot, old collection reconstruction members are not read. */
export function projectWorkspaceSettings(
  projects: readonly VirtualProject[],
  directory: RemoteProjectDirectory,
  settings: AppSettings,
): Pick<
  AppSettings,
  "lastActiveWorkspace" | "lastWorkspaceSession" | "recentProjects" | "lastActiveTabIndex"
> {
  const localPaths = [
    ...new Set(
      projects
        .filter((project) => !project.deleted)
        .flatMap((project) => project.roots.map((root) => root.rootPath)),
    ),
  ];
  const lastWorkspaceSession: PersistedWorkspaceSessionEntry[] = localPaths.map(
    (workspacePath) => ({ kind: "local", workspacePath, workspacePurpose: "project" }),
  );
  const hosts = new Map(directory.hosts.map((host) => [host.id, host]));
  const identityOrder = [...localPaths];
  const seen = new Set<string>();
  for (const entry of directory.entries) {
    const host = hosts.get(entry.hostId);
    // Consistent with local deleted items, remote deleted entries are not exported to older versions.
    if (!host?.target || entry.deleted) continue;
    const paths = entry.roots.length
      ? entry.roots.map((root) => root.rootPath)
      : entry.legacyWorkspace
        ? [entry.legacyWorkspace.workspacePath]
        : [];
    for (const workspacePath of paths) {
      const stableKey = buildRemoteHostWorkspaceIdentity(host.id, workspacePath);
      if (seen.has(stableKey)) continue;
      seen.add(stableKey);
      identityOrder.push(stableKey);
      const legacy =
        entry.legacyWorkspace?.workspacePath === workspacePath ? entry.legacyWorkspace : null;
      const target = legacy?.target ?? host.target;
      // The old version obtains credentials through the actual credential key in the snapshot; it does not create a valueless image key.
      lastWorkspaceSession.push({
        ...legacy,
        kind: "remote",
        workspacePath,
        workspaceIdentity:
          legacy?.workspaceIdentity &&
          parseRemoteWorkspaceIdentity(legacy.workspaceIdentity)?.kind !== "server"
            ? legacy.workspaceIdentity
            : buildRemoteWorkspaceIdentity(workspacePath, target),
        workspacePurpose: "project",
        target,
        lastOpenedAt: legacy?.lastOpenedAt ?? host.lastOpenedAt ?? 0,
        lastConnectionStatus: legacy?.lastConnectionStatus ?? "connected",
      });
    }
  }

  // Only the first upgrade where the new field is absent takes the old selection; null means it has been cleared and will no longer be filled in by the old index.
  let active =
    settings.lastActiveWorkspace === undefined
      ? (settings.lastWorkspaceSession?.[settings.lastActiveTabIndex ?? 0] ?? null)
      : settings.lastActiveWorkspace;
  if (active?.kind === "remote") {
    const identity = key(active);
    let host: RemoteProjectHost | undefined = hosts.get(
      remoteHostIdFromWorkspaceIdentity(identity) ?? "",
    );
    if (!host && parseRemoteWorkspaceIdentity(identity)?.kind !== "server") {
      const route = remoteHostIdFromWorkspaceIdentity(
        buildRemoteWorkspaceIdentity(active.workspacePath, active.target),
      );
      const matches = directory.hosts.filter(
        (candidate) =>
          candidate.target &&
          remoteHostIdFromWorkspaceIdentity(
            buildRemoteWorkspaceIdentity(active!.workspacePath, candidate.target),
          ) === route,
      );
      if (matches.length === 1) host = matches[0];
    }
    const retained =
      host &&
      directory.entries.some(
        (entry) =>
          entry.hostId === host.id &&
          (entry.roots.some((root) => root.rootPath === active!.workspacePath) ||
            entry.legacyWorkspace?.workspacePath === active!.workspacePath),
      );
    active =
      host?.target && (retained || active.workspacePurpose === "conversation")
        ? {
            ...active,
            target: host.target,
            workspaceIdentity: buildRemoteHostWorkspaceIdentity(host.id, active.workspacePath),
          }
        : null;
  }
  const activeIndex = active ? identityOrder.indexOf(key(active)) : -1;
  return {
    lastActiveWorkspace: active,
    lastWorkspaceSession,
    recentProjects: localPaths.slice(0, 10),
    lastActiveTabIndex: Math.max(0, activeIndex),
  };
}
