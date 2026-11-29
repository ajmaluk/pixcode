// Computer Use Helper's macOS permission status. The status comes from the Helper's current runtime preflight,
// Historical TCC lines do not participate in the determination; for the display caliber, see isCuaPermissionTccGranted of cuaPermissionStatusStore.
//
// The refresh strategy **no longer polls regularly**, but becomes event-driven, and only pulls once at each of these three opportunities——
// - Mounting (first rendering of the settings page/input box entrance);
// - The window regains focus (the user has just switched back from macOS system settings and authorization);
// - Explicit refresh by the caller (plug-in switch, Helper restart, authorization return recovery chain).
//
// The reason for removing polling: Authorization status is a low-frequency event. In addition to suppressing host RPC, second-level polling will also cause the UI to continue to jitter——
// Set fresh back to false at the beginning of each round of query. The authorization buttons on the settings page are between "Open system settings" and "Verification in progress..."
// Repeatedly jump between. The status itself is stored in the in-process shared cache of lib/cuaPermissionStatusStore.
// The settings page and the input box entrance are read from the same copy. When re-entering the page, the last authorization status is rendered first, and it no longer flashes from "Unknown".
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { CuaPermissionStatusQueryOptions, CuaPermissionStatusResult } from "@pixcode/services";
import {
  cuaPermissionStatusKey,
  fetchCuaPermissionStatus,
  getCuaPermissionStatusSnapshot,
  subscribeCuaPermissionStatus,
} from "@/lib/cuaPermissionStatusStore.js";
import { useOptionalServices } from "./useServices.js";

export function useCuaPermissionStatus(
  workspacePath: string | null,
  workspaceIdentity?: string,
): {
  status: CuaPermissionStatusResult | null;
  fresh: boolean;
  /** Stable flag for display: true if there is displayable content, and will not fall back with each query. See comments in store. */
  settled: boolean;
  refresh: (options?: CuaPermissionStatusQueryOptions) => void;
} {
  const services = useOptionalServices();
  // cuaPermissionService is an optional field in main (the remote host has no CUA). If missing, no query will be performed.
  // The snapshot is always empty - the caller displays "unknown" accordingly.
  const cuaPermissionService = services?.cuaPermissionService;
  const key =
    workspacePath && cuaPermissionService
      ? cuaPermissionStatusKey(workspacePath, workspaceIdentity)
      : null;

  const snapshot = useSyncExternalStore(
    subscribeCuaPermissionStatus,
    useCallback(() => getCuaPermissionStatusSnapshot(key), [key]),
  );

  const query = useCallback(
    (mode: "refresh" | "ensure", options?: CuaPermissionStatusQueryOptions): void => {
      if (!workspacePath || !cuaPermissionService) return;
      fetchCuaPermissionStatus({
        service: cuaPermissionService,
        workspacePath,
        mode,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        ...(options ? { options } : {}),
      });
    },
    [cuaPermissionService, workspaceIdentity, workspacePath],
  );

  const refresh = useCallback(
    (options?: CuaPermissionStatusQueryOptions): void => query("refresh", options),
    [query],
  );

  useEffect(() => {
    if (!workspacePath || !cuaPermissionService) return;
    // Enter the page and pull it once. The settings page and input box entrance may be mounted one after another, and ensure is used to allow the latter to catch up with the former's on-the-fly query.
    query("ensure");
    // The user has just switched back from macOS system settings authorization: the status may have changed and must be forced to recheck.
    const onFocus = (): void => query("refresh");
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [cuaPermissionService, query, workspacePath]);

  return {
    status: snapshot.status,
    fresh: snapshot.fresh,
    settled: snapshot.settled,
    refresh,
  };
}
