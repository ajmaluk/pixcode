import type { ProviderProvisioningLaneStatus } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * The "Model Provider" category of the data synchronization page reads/retries the Provisioning lane of the device (docs/remote/data-sync.md).
 * The only data source is the lane of the Main coordinator (memory, not persistent); only registered on the desktop local Host,
 * Do not enter the remote workspace RPC contract, source-settings service collection and mobile whitelist.
 */
export interface IProviderProvisioningStatusService {
  /** The latest result; `waitForIdle` returns after the current execution (including trailing synchronization) ends. */
  getStatus(params: {
    sourceServerId: string;
    waitForIdle?: boolean;
  }): Promise<ProviderProvisioningLaneStatus>;
  /** User retry after the latest failure: reuse the same lane; if there is no lane, it will not be executed and "no lane" will be returned. */
  retry(params: { sourceServerId: string }): Promise<ProviderProvisioningLaneStatus>;
}

export const IProviderProvisioningStatusService =
  createServiceDescriptor<IProviderProvisioningStatusService>(
    ServiceChannels.ProviderProvisioningStatus,
  );
