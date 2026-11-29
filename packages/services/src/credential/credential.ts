import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * Credential Management Service
 *
 * Provides reading and writing of credentials in key-value format.
 * The host process is responsible for encrypting storage details.
 * The consumer (renderer) is only called through RPC and does not specify the storage location; the backup receipt can be displayed after the recovery is confirmed.
 */
export interface ICredentialService {
  /** Read-only detection of the entire container; do not treat ordinary IO errors or single field decryption failures as corruption. */
  inspectStore(): Promise<{ status: "healthy" } | { status: "corrupt"; fingerprint: string }>;
  /** The user submits the damaged fingerprint after explicit confirmation; it is backed up, verified and reconstructed in the original lock, and the old fingerprint is only returned as changed. */
  recoverStore(
    fingerprint: string,
  ): Promise<{ status: "changed" } | { status: "recovered"; backupPath: string }>;
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export const ICredentialService = createServiceDescriptor<ICredentialService>(
  ServiceChannels.Credential,
);

export function scopeCredentialServiceForRpc(
  service: ICredentialService,
  localDesktopRecovery: boolean,
): ICredentialService {
  if (localDesktopRecovery) return service;
  const rejectRecovery = async (): Promise<never> => {
    throw Object.assign(
      new Error("Credential store recovery is only available from local Desktop"),
      {
        kind: "feature_disabled" as const,
      },
    );
  };
  // Neither clientMode nor self-collectable host tickets are recovery authorizations. All RPCs are read-write only by default.
  // The only native Desktop MessagePort publishing point is explicitly released to avoid missing restrictions on new network portals.
  return {
    load: service.load.bind(service),
    save: service.save.bind(service),
    delete: service.delete.bind(service),
    inspectStore: rejectRecovery,
    recoverStore: rejectRecovery,
  };
}
