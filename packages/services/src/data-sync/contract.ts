import type {
  DataSyncContentHashesResult,
  DataSyncImportItem,
  DataSyncImportResult,
  DataSyncListResult,
  DataSyncWorkspaceMapping,
  DeviceSyncResult,
  DeviceSyncState,
  RemoteSyncWriteAccessResult,
  UserConfigSyncCategory,
  UserConfigSyncPayloadMap,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "#src/descriptors.js";

/**
 * Unified shape of data synchronization classification service (docs/remote/data-sync.md "Unified synchronization service shape").
 * Both ends register the same implementation: the local machine serves as the source, and the remote end serves as the target; the direction is determined by the caller, and the service is not hard-coded.
 */
export interface IDataSyncCategoryService<TPayload> {
  listSyncItems(): Promise<DataSyncListResult>;
  /**
   * `targetHomeDir`: passed to the target home by the caller when calculating as the source. Classification that requires path rewriting (MCP)
   * First rewrite the source configuration into the destination path and then calculate it so that the two ends can be directly compared; other categories are ignored.
   * `workspace`: When the entry with project context is passed in, MCP will rewrite the workspace first; other categories will be ignored.
   */
  getSyncContentHashes(params: {
    keys: string[];
    targetHomeDir?: string;
    workspace?: DataSyncWorkspaceMapping;
  }): Promise<DataSyncContentHashesResult>;
  checkSyncWriteAccess(): Promise<RemoteSyncWriteAccessResult>;
  /** `workspace`: Same as getSyncContentHashes; MCP brings it into the payload and is rewritten by the target. */
  exportSyncItems(params: {
    keys: string[];
    workspace?: DataSyncWorkspaceMapping;
  }): Promise<TPayload>;
  importSyncItems(params: {
    payload: TPayload;
    items: DataSyncImportItem[];
  }): Promise<DataSyncImportResult>;
}

/**
 * User configuration synchronization channel (`user-config-sync`): sub-agents, commands, and hooks share a channel, and the method is the same as
 * IDataSyncCategoryService is the same, with only one more category parameter. Both ends register the same implementation; unknown category directly reports an error.
 */
export interface IUserConfigSyncService {
  listSyncItems(params: { category: UserConfigSyncCategory }): Promise<DataSyncListResult>;
  getSyncContentHashes(params: {
    category: UserConfigSyncCategory;
    keys: string[];
  }): Promise<DataSyncContentHashesResult>;
  checkSyncWriteAccess(params: {
    category: UserConfigSyncCategory;
  }): Promise<RemoteSyncWriteAccessResult>;
  exportSyncItems<C extends UserConfigSyncCategory>(params: {
    category: C;
    keys: string[];
  }): Promise<UserConfigSyncPayloadMap[C]>;
  importSyncItems<C extends UserConfigSyncCategory>(params: {
    category: C;
    payload: UserConfigSyncPayloadMap[C];
    items: DataSyncImportItem[];
  }): Promise<DataSyncImportResult>;
}

export const IUserConfigSyncService = createServiceDescriptor<IUserConfigSyncService>(
  ServiceChannels.UserConfigSync,
);

/** The device synchronization status of the local Host; the device list only reads the last synchronization result from here. */
export interface IDeviceSyncStateService {
  getDeviceSyncStates(): Promise<Record<string, DeviceSyncState>>;
  recordDeviceSyncResult(params: {
    sourceServerId: string;
    result: DeviceSyncResult;
  }): Promise<DeviceSyncState>;
}

export const IDeviceSyncStateService = createServiceDescriptor<IDeviceSyncStateService>(
  ServiceChannels.DeviceSyncState,
);
