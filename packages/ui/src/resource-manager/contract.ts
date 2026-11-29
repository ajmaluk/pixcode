import type {
  NetworkCaptureBridge,
  ResourceUsageSnapshot,
  StorageManagementBridge,
} from "@pixcode/shared";

export type ResourceManagerTab = "cpu" | "memory" | "storage" | "network";

/** Metrics provided by Host/Main; UI only holds display snapshot and expanded state. */
export interface ResourceManagerAppProps {
  /** The default indicates that the bridge is unavailable; the query does not start the Agent and does not change the business status. */
  getSnapshot?: () => Promise<ResourceUsageSnapshot>;
  /** CPU/memory page enable, disable and cancel in-flight sampling when leaving or unloading. */
  setSamplingActive?: (active: boolean) => void;
  storage?: StorageManagementBridge;
  network?: NetworkCaptureBridge;
  refreshIntervalMs?: number;
  initialTab?: ResourceManagerTab;
}
