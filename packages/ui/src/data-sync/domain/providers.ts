import type { ProviderProvisioningLaneStatus, ProviderSettingsView } from "@/data-sync/contract.js";

/** One row for model provider classification (read-only). The API Key is masked during projection, and the plain text does not enter the pop-up state. */
export interface DataSyncProviderRow {
  providerId: string;
  name: string;
  endpoint?: string;
  /** Enabled model ID. */
  models: string[];
  maskedApiKey?: string;
}

const MASK = "••••";

/** Only the last 4 digits are retained; shorter Keys are all masked to avoid leaking most of the content. */
export function maskDataSyncApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  return trimmed.length >= 12 ? `${MASK}${trimmed.slice(-4)}` : `${MASK}${MASK}`;
}

/** Providers in the local Personal Layer: Only those with personalConfig are listed, and the order follows Settings View. */
export function toDataSyncProviderRows(view: ProviderSettingsView): DataSyncProviderRow[] {
  return view.providers
    .filter((provider) => provider.personalConfig !== undefined)
    .map((provider) => {
      const endpoint = provider.effectiveConfig.api?.baseUrl?.trim();
      const access = provider.effectiveConfig.access;
      // The account provider (login state) does not have an apiKey field, and only the Key provider displays the mask.
      const apiKey = access && "apiKey" in access ? access.apiKey?.trim() : undefined;
      return {
        providerId: provider.providerId,
        name: provider.providerName ?? provider.providerId,
        ...(endpoint ? { endpoint } : {}),
        models: provider.models.filter((model) => model.enabled).map((model) => model.modelId),
        ...(apiKey ? { maskedApiKey: maskDataSyncApiKey(apiKey) } : {}),
      };
    });
}

/** The display state of the status line at the top of the category; during `retrying`, it is displayed as executing. */
export type DataSyncProvisioningDisplay =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "none" }
  | { kind: "running" }
  | { kind: "never" }
  | { kind: "success"; at: number }
  | { kind: "failed"; at: number; errorCode?: string };

export function resolveDataSyncProvisioningDisplay(
  view:
    | { phase: "loading" }
    | { phase: "error" }
    | { phase: "ready"; status: ProviderProvisioningLaneStatus },
  retrying: boolean,
): DataSyncProvisioningDisplay {
  if (view.phase !== "ready") return { kind: view.phase };
  const { status } = view;
  if (status.lane === "none") return { kind: "none" };
  if (retrying || status.running) return { kind: "running" };
  if (!status.lastResult) return { kind: "never" };
  return status.lastResult.outcome === "success"
    ? { kind: "success", at: status.lastResult.at }
    : {
        kind: "failed",
        at: status.lastResult.at,
        ...(status.lastResult.errorCode ? { errorCode: status.lastResult.errorCode } : {}),
      };
}
