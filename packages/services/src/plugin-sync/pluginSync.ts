import type {
  PluginDataSyncPayload,
  PluginSyncMarketplaceMirrorInspection,
  PluginSyncMarketplaceSourceArchiveExportResult,
  PluginSyncMarketplaceSourceImportResult,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";
import type { IDataSyncCategoryService } from "../data-sync/contract.js";

/**
 * The data synchronization pop-up window uses the unified shape of IDataSyncCategoryService (inline plug-in, the key is `name@inline` lowercase).
 * The marketplace plug-in relies on Agent RPC and is arranged in the data synchronization adaptation layer of Renderer; this service only provides the export, import and pre-inspection of source images.
 */
export interface IPluginSyncService extends IDataSyncCategoryService<PluginDataSyncPayload> {
  exportMarketplaceSourceArchive(params: {
    marketplaceId: string;
    pluginNames: string[];
    source: Record<string, unknown>;
  }): Promise<PluginSyncMarketplaceSourceArchiveExportResult>;
  /**
   * Data synchronization list stage: mirror pre-check of the local Personal Source local directory marketplace.
   * Compute dependency closures on a plugin-by-plugin basis, returning plug-ins that cannot be mirrored due to cross-marketplace dependencies (Ticket 08).
   */
  inspectMarketplaceSourceMirror(params: {
    marketplaceId: string;
    pluginNames: string[];
    source: Record<string, unknown>;
  }): Promise<PluginSyncMarketplaceMirrorInspection>;
  importMarketplaceSourceArchive(params: {
    archive: Uint8Array;
    overwrite?: false;
  }): Promise<PluginSyncMarketplaceSourceImportResult>;
}

export const IPluginSyncService = createServiceDescriptor<IPluginSyncService>(
  ServiceChannels.PluginSync,
);
