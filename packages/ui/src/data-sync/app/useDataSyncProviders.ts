import { useCallback, useEffect, useRef, useState } from "react";
import type { IServiceAccessor, ProviderProvisioningLaneStatus } from "@/data-sync/contract.js";
import { toDataSyncProviderRows, type DataSyncProviderRow } from "@/data-sync/domain/providers.js";
import { logger } from "@/logger.js";

export type DataSyncProvidersList =
  | { phase: "loading" }
  | { phase: "ready"; rows: DataSyncProviderRow[] }
  | { phase: "error" };

export type DataSyncProvisioningView =
  | { phase: "loading" }
  | { phase: "error" }
  | { phase: "ready"; status: ProviderProvisioningLaneStatus };

export interface DataSyncProvidersState {
  list: DataSyncProvidersList;
  provisioning: DataSyncProvisioningView;
  /** The user clicked "Retry" and the result was not returned. */
  retrying: boolean;
  retry(): void;
}

/**
 * Model provider classification (read-only): List of providers for the native Personal Layer + recent results for this device's Provisioning lane.
 * The only data source of the result is the lane of the Main coordinator, which is read by the providerProvisioningStatusService of the local Host, and the page is not saved.
 *
 * ```text
 * open/sourceServerId·services·online change → generation+1
 *   ├─ providerSettingsService.getView() ──▶ list (line after mask)
 *   └─ getStatus(read) ──▶ status
 *        └─ status.running ──▶ getStatus(waitForIdle) ──▶ status (result of this execution)
 * Retry ──▶ retrying=true ──▶ retry (trailing synchronization of the same lane)──▶ status, retrying=false
 * ```
 *
 * Each status request carries an incrementing sequence number, and only the result of the last requested request is used; all late results after the generation change are discarded.
 */
export function useDataSyncProviders(params: {
  sourceServices: IServiceAccessor | undefined;
  sourceServerId: string;
  online: boolean;
}): DataSyncProvidersState {
  const { sourceServices, sourceServerId, online } = params;
  const [list, setList] = useState<DataSyncProvidersList>({ phase: "loading" });
  const [provisioning, setProvisioning] = useState<DataSyncProvisioningView>({
    phase: "loading",
  });
  const [retrying, setRetrying] = useState(false);
  const generationRef = useRef(0);
  const requestSeqRef = useRef(0);
  const laneService = sourceServices?.providerProvisioningStatusService;
  const providerSettingsService = sourceServices?.providerSettingsService;

  const applyStatus = useCallback(
    (
      generation: number,
      request: () => Promise<ProviderProvisioningLaneStatus>,
    ): Promise<ProviderProvisioningLaneStatus | undefined> => {
      const seq = ++requestSeqRef.current;
      return request().then(
        (status) => {
          if (generation !== generationRef.current || seq !== requestSeqRef.current) {
            return undefined;
          }
          setProvisioning({ phase: "ready", status });
          return status;
        },
        (error: unknown) => {
          if (generation === generationRef.current && seq === requestSeqRef.current) {
            setProvisioning({ phase: "error" });
          }
          logger.warn("[DataSync] Failed to read model provider sync status", {
            error: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        },
      );
    },
    [],
  );

  useEffect(() => {
    const generation = ++generationRef.current;
    setList({ phase: "loading" });
    setProvisioning({ phase: "loading" });
    setRetrying(false);

    if (providerSettingsService) {
      providerSettingsService.getView().then(
        (view) => {
          if (generation === generationRef.current) {
            setList({ phase: "ready", rows: toDataSyncProviderRows(view) });
          }
        },
        (error: unknown) => {
          if (generation === generationRef.current) setList({ phase: "error" });
          logger.warn("[DataSync] Failed to read native model provider", {
            error: error instanceof Error ? error.message : String(error),
          });
        },
      );
    } else {
      setList({ phase: "error" });
    }

    if (!laneService) {
      // Web/Mobile does not have the Provisioning status service of the local Host: Press "No lane" to display, and no retry is provided.
      setProvisioning({ phase: "ready", status: { lane: "none" } });
      return;
    }
    void applyStatus(generation, () => laneService.getStatus({ sourceServerId })).then((status) => {
      if (status?.lane === "present" && status.running) {
        void applyStatus(generation, () =>
          laneService.getStatus({ sourceServerId, waitForIdle: true }),
        );
      }
    });
    // Online changes are also re-read: the lane may have re-registered and completed its first sync after the device came back online.
  }, [applyStatus, laneService, online, providerSettingsService, sourceServerId]);

  const retry = useCallback(() => {
    if (!laneService) return;
    const generation = generationRef.current;
    setRetrying(true);
    void applyStatus(generation, () => laneService.retry({ sourceServerId })).finally(() => {
      if (generation === generationRef.current) setRetrying(false);
    });
  }, [applyStatus, laneService, sourceServerId]);

  return { list, provisioning, retrying, retry };
}
