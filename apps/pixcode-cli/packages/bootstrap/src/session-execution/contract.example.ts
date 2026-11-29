import type { SessionExecutionContract, SessionResidencyFinalizationOwner } from "./contract.js";

/** Use existing records; do not treat leases as busy/idle or command admission criteria. */
export function finalizeSession<T>(
  contract: SessionExecutionContract,
  record: SessionResidencyFinalizationOwner,
  finalize: () => Promise<T>,
) {
  return contract.runWithSessionResidencyFinalization(record, finalize);
}
