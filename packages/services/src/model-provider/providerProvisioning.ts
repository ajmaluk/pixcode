import type { ProviderProvisioningEnvelope, ProviderProvisioningResult } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/** The remote Environment target is only called by Window Host and does not include IServiceAccessor. */
export interface IProviderProvisioningTargetService {
  apply(envelope: ProviderProvisioningEnvelope): Promise<ProviderProvisioningResult>;
}

export const IProviderProvisioningTargetService =
  createServiceDescriptor<IProviderProvisioningTargetService>(
    ServiceChannels.ProviderProvisioningTarget,
  );
