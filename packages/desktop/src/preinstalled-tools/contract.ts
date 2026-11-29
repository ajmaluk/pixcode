import type { PreinstalledToolsState } from "@pixcode/shared/preinstalled-tools";

/** Main only holds the process handle; the business snapshot is queried by the child process, and the Host does not wait for its initialization. */
export interface PreinstalledToolsProcessHandle {
  getState(): Promise<PreinstalledToolsState>;
  dispose(): Promise<void>;
}
