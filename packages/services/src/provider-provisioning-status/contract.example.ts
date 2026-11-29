/**
 * provider-provisioning-status Standard call example: read the most recent result, only if there is lane And try again when the latest failure occurs.
 */
import type { ProviderProvisioningLaneStatus } from "@pixcode/shared";
import type { IProviderProvisioningStatusService } from "./contract.js";

export async function exampleRetryIfFailed(
  service: IProviderProvisioningStatusService,
  sourceServerId: string,
): Promise<ProviderProvisioningLaneStatus> {
  const status = await service.getStatus({ sourceServerId, waitForIdle: true });
  if (status.lane === "present" && status.lastResult?.outcome === "failed") {
    return service.retry({ sourceServerId });
  }
  return status;
}
