import type { RemoteTargetSnapshot, RemoteWorkspaceSessionEntry } from "@pixcode/shared";
import type { ProjectRoot } from "#src/project-storage/contract.js";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "#src/descriptors.js";

export interface RemoteProjectHost {
  id: string;
  membershipId: string;
  kind: RemoteTargetSnapshot["kind"];
  target: RemoteTargetSnapshot | null;
  position: number;
  /** The current read-only projection of the connection manager, not SQLite. */
  connectionStatus?: "online" | "connecting" | "offline";
  lastConnectionStatus?: string;
  /** `needs-upgrade` is the end that needs to be updated. The details entry and the device card on the settings page share it to determine the operation name. */
  upgradeTarget?: "controller" | "server";
  lastConnectionError?: string;
  lastOpenedAt?: number;
}
export interface RemoteProjectCache {
  projectId: string;
  name: string;
  roots: ProjectRoot[];
  /** The remote project has been soft deleted; the default is not deleted. Explicit additions are always considered not to be removed. */
  deleted?: boolean;
}
export interface RemoteProjectEntry {
  id: string;
  hostId: string;
  projectId: string | null;
  name: string;
  roots: ProjectRoot[];
  legacyWorkspace: RemoteWorkspaceSessionEntry | null;
  lastSyncedAt: number | null;
  /** Shuffle positions in first upgrade from 3.15; only used as control side sorting initialization. */
  initialPosition?: number;
  /** Remote deletion status cache, only appears when true; offline rollback is hidden accordingly, and the entry ownership is not changed. */
  deleted?: true;
}
export interface RemoteProjectDirectory {
  hosts: RemoteProjectHost[];
  entries: RemoteProjectEntry[];
}
/** The entry held by this machine is not responsible for writing remote projects or tasks. Calling completion indicates submission and notifies subscribers. */
export interface IRemoteProjectService {
  readDirectory(): Promise<RemoteProjectDirectory>;
  /** Only the remaining members will be reconnected and existing connectors will be reused; the project entry will not be restored. */
  connectHost(id: string): Promise<RemoteProjectHost>;
  /** Explicitly save the connection entry; single transaction writing, no upper limit on the number of saves; no secret is received. */
  saveHost(input: { id: string; target: RemoteTargetSnapshot }): Promise<RemoteProjectHost>;
  /** The handshake only merges instances of the same member that still exist; readding after late arrival or removal returns null. */
  bindHost(input: {
    id: string;
    membershipId: string;
    resolvedId: string;
    createDistinctHost?: boolean;
  }): Promise<RemoteProjectHost | null>;
  /** Idempotent removal of the local host and its associated portal, without calling remote deletion. */
  removeHost(id: string): Promise<void>;
  /** Only explicitly added for use; existing entries retain IDs, and new IDs are created after removal. */
  addEntry(input: {
    hostId: string;
    expectedMembershipId?: string;
    project: RemoteProjectCache;
  }): Promise<RemoteProjectEntry>;
  /** Requests carry the pre-read version; late/deleted returns false, never INSERT. */
  refreshEntry(input: {
    entryId: string;
    expectedLastSyncedAt: number | null;
    project: RemoteProjectCache;
  }): Promise<boolean>;
  /** Idempotent deletion of the entry and cache; does not delete the host and does not write pending synchronization operations. */
  removeEntry(id: string): Promise<void>;
}
export const IRemoteProjectService = createServiceDescriptor<IRemoteProjectService>(
  ServiceChannels.RemoteProjects,
);
