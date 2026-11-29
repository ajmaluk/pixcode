import type { AppSettings } from "@pixcode/shared";

/**
 * Host initiates unique access orchestration of silent reconnect batches (Contract §8.2):
 * - `remoteStartupAutoReconnectEnabled === false` skips the entire startup batch (not even candidate enumeration is executed);
 * - `true` or missing fields (old settings) are considered to be on, maintaining the current behavior and not triggering migration;
 * - This switch only acts on this entry. Manual connection and disconnection retrying/offline recovery will not read this setting.
 * Extracted from host/index.ts as a pure orchestration function to test the access control behavior; the runtime behavior is the same as before extraction.
 */
export async function runStartupReconnectBatch<TCandidate, TResult>(deps: {
  getSettings: () => Promise<Pick<AppSettings, "remoteStartupAutoReconnectEnabled">>;
  listCandidates: () => Promise<TCandidate[]>;
  reconnect: (candidates: TCandidate[]) => Promise<TResult[]>;
}): Promise<TResult[]> {
  const settings = await deps.getSettings();
  if (settings.remoteStartupAutoReconnectEnabled === false) return [];
  return await deps.reconnect(await deps.listCandidates());
}
