/**
 * Storage module public contract: the service interface and type used by the resource manager "storage" tab are exported.
 * Only imports are allowed from here; implementation details (Worker, fs, catalog rules) are inside the module.
 */
import type { Event } from "@pixcode/rpc";
import type { StorageManagementApi, StorageUsageSnapshot } from "@pixcode/shared";

// The only source of truth for data types is @pixcode/shared (the renderer bridge is shared with main); it is exported here for easy reference within services.
export type {
  StorageCategoryId,
  StorageCategoryUsage,
  StorageCleanRequest,
  StorageCleanResult,
  StorageCleanability,
  StorageEntryUsage,
  StorageManagementApi,
  StoragePathError,
  StorageRootId,
  StorageRootSpec,
  StorageRootUsage,
  StorageScanStatus,
  StorageUsageSnapshot,
  StorageVolume,
  StorageVolumeGroup,
} from "@pixcode/shared";

/**
 * Storage service instance interface. Currently one instance is held by desktop main (explorer window specific),
 * No longer registered as a host RPC service; therefore no ServiceDescriptor/channel.
 */
export interface IStorageService extends StorageManagementApi {
  onScanProgress: Event<StorageUsageSnapshot>;
  /** Cancels an ongoing scan and releases the event source. */
  dispose(): void;
}
