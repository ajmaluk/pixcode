import type { CuaPermissionKind } from "@pixcode/shared";
import type { CuaPermissionStatus } from "@pixcode/services";

function isActionablePermissionState(state: CuaPermissionStatus["accessibility"]): boolean {
  return state === "denied" || state === "stale";
}

/**
 * After Modal or clicking the portal to re-query, only the confirmed gaps in the freshly available TCC snapshot will be handed over to one-click authorization.
 * Function probe failure and unknown will only enter verification/retry, and cannot be reversely deduced to lack of system permissions.
 */
export function requiredCuaPermissionsForFreshStatus(
  status: CuaPermissionStatus | null,
): CuaPermissionKind[] {
  if (!status) return [];
  const required: CuaPermissionKind[] = [];
  if (isActionablePermissionState(status.accessibility)) {
    required.push("accessibility");
  }
  if (isActionablePermissionState(status.screenRecording)) {
    required.push("screen_recording");
  }
  return required;
}
