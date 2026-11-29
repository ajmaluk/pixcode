import {
  buildRemoteWorkspaceIdentity,
  buildServerRemoteWorkspaceIdentity,
  remoteHostIdFromWorkspaceIdentity,
  type ConnectionProfile,
  type RemoteTarget,
  stripRemoteTargetSecrets,
} from "@pixcode/shared";
import type { IRemoteProjectService } from "#src/remote-projects/contract.js";

function hostIdForTarget(target: RemoteTarget, sourceServerId?: string): string | null {
  return remoteHostIdFromWorkspaceIdentity(
    sourceServerId
      ? buildServerRemoteWorkspaceIdentity({ serverId: sourceServerId, workspacePath: "/" })
      : buildRemoteWorkspaceIdentity("/", target),
  );
}

export function remoteProjectHostIdForTarget(
  target: RemoteTarget,
  sourceServerId?: string,
): string {
  const hostId = hostIdForTarget(target, sourceServerId);
  if (!hostId) throw new Error("remote-project.invalid-host-identity");
  return hostId;
}

export function remoteProjectHostIdForProfile(profile: ConnectionProfile): string {
  return remoteProjectHostIdForTarget(profile.target, profile.sourceServerId);
}

/**
 * Used when enumerating lines to find member lines. Returns null if the address cannot form a membership (e.g. IPv6 host contains `:`):
 * This type of line has been rejected by admission before writing and it does not own any member lines.
 */
export function findRemoteProjectHostIdForProfile(profile: ConnectionProfile): string | null {
  return hostIdForTarget(profile.target, profile.sourceServerId);
}

/** URL transport follows CredentialService; member services only receive connection snapshots without secret. */
export async function prepareRemoteServerConnection(input: {
  service: IRemoteProjectService;
  credentials: {
    load(key: string): Promise<string | null>;
    save(key: string, value: string): Promise<void>;
  };
  target: Extract<RemoteTarget, { kind: "server" }>;
  intent: "add" | "retain";
}) {
  const directory = await input.service.readDirectory();
  const requestedId = remoteProjectHostIdForTarget(input.target);
  const existing =
    directory.hosts.find((host) => host.id === requestedId) ??
    (!input.target.serverId
      ? directory.hosts.find(
          (host) => host.target?.kind === "server" && host.target.url === input.target.url,
        )
      : undefined);
  if (input.intent === "retain" && !existing) throw new Error("remote-project.host-removed");
  const saved = existing?.target?.kind === "server" ? existing.target : undefined;
  const id = existing?.id ?? requestedId;
  const tokenCredentialKey =
    saved?.tokenCredentialKey ?? (input.target.token ? `remote-server:${id}:token` : undefined);
  if (input.intent === "add" && input.target.token && tokenCredentialKey)
    await input.credentials.save(tokenCredentialKey, input.target.token);
  const target =
    input.intent === "retain" && saved
      ? saved
      : {
          ...stripRemoteTargetSecrets(input.target),
          ...(saved?.serverId ? { serverId: saved.serverId } : {}),
          ...(tokenCredentialKey ? { tokenCredentialKey } : {}),
        };
  const host = input.intent === "add" ? await input.service.saveHost({ id, target }) : existing!;
  if (host.target?.kind !== "server") throw new Error("remote-project.invalid-server");
  const { tokenCredentialKey: key, ...connectionTarget } = host.target;
  const token = key ? await input.credentials.load(key) : undefined;
  if (key && !token) throw new Error("remote-project.credential-unavailable");
  return {
    target: { ...connectionTarget, ...(token ? { token } : {}) },
    async commit(sourceServerId: string) {
      const bound = await input.service.bindHost({
        id: host.id,
        membershipId: host.membershipId,
        resolvedId: remoteProjectHostIdForTarget(connectionTarget, sourceServerId),
      });
      if (!bound) throw new Error("remote-project.host-removed");
    },
  };
}

/** Symmetric release of admission: after an unrecognized line is deleted or re-addressed, the native member lines it reserved by address are returned. */
export async function releaseRemoteProjectProfileHost(
  service: IRemoteProjectService,
  profile: ConnectionProfile,
  profiles: readonly ConnectionProfile[],
): Promise<void> {
  // Identified lines belong to device rows and can only be removed via removeSourceServer.
  if (profile.sourceServerId) return;
  // Bug reason: IPv6 and other addresses cannot constitute membership. Here, IDs were calculated line by line and an error was thrown. As long as there is one in the list
  // For such a line, deleting or redirecting any outstanding lines will fail. It is never written to the reservation, need not be freed, and does not participate in comparisons.
  const id = findRemoteProjectHostIdForProfile(profile);
  if (!id) return;
  if (
    profiles.some(
      (item) => item.lifecycleState !== "retired" && findRemoteProjectHostIdForProfile(item) === id,
    )
  )
    return;
  // Older migrated address lines may have item entries visible in the sidebar; they can only be explicitly removed by the user.
  if ((await service.readDirectory()).entries.some((entry) => entry.hostId === id)) return;
  await service.removeHost(id);
}

/** Inject into an existing connection manager; membership is not responsible for network state, retries, or credential resolution. */
export function createRemoteProjectConnectionAdmission(service: IRemoteProjectService) {
  return async (input: {
    profile: ConnectionProfile;
    intent: "add" | "retain";
    confirmIdentityChange: boolean;
  }): Promise<(sourceServerId: string) => Promise<void>> => {
    const id = remoteProjectHostIdForProfile(input.profile);
    const host =
      input.intent === "add"
        ? await service.saveHost({ id, target: input.profile.target })
        : (await service.readDirectory()).hosts.find((item) => item.id === id);
    if (!host) throw new Error("remote-project.host-removed");
    return async (sourceServerId) => {
      const resolvedId = remoteProjectHostIdForProfile({ ...input.profile, sourceServerId });
      const bound = await service.bindHost({
        id: host.id,
        membershipId: host.membershipId,
        resolvedId,
        createDistinctHost: input.confirmIdentityChange,
      });
      if (!bound) throw new Error("remote-project.host-removed");
    };
  };
}
