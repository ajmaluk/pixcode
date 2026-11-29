/**
 * Local cache of CUA permission status.
 *
 * Why is it needed: The status of `useCuaPermissionStatus` is null during cold start, while the two-line permissions on the setting page are
 * The detail button is only hidden when `=== "granted"`, so during the null period both lines will render "Turn on accessibility /
 * "Turn on screen recording" button. After the first query (the real result is authorized) is returned, the button disappears completely and the row height collapses——
 * Users have to see a jitter every time they enter the settings page. The same goes for the permanent entrance of the input box. When starting a cold start, first go to starting and then jump to ready.
 *
 * The cache saves the last real result until the next startup as an optimistic initial value for the first screen, so that common paths (authorization status has not changed)
 * The first screen is the final state and will not jump again.
 *
 * Boundary (Important): The values ​​cached here are only used for rendering and never participate in any authorization decisions.
 * - Display and `settled` (established when there is displayable content), so the "Open System Settings" button on the settings page when the cache is hit
 *   **Can be clicked immediately** and will not wait for the real result to be returned - this is an intentional trade-off, otherwise the button copy will be between "Verification in progress..." and
 *   jitter between final states. Security does not rely on the button being disabled, but on clicking the edge:
 *   `openPermissionSettings` will re-call `getStatus` and use `requiredCuaPermissionsForFreshStatus`
 *   Accurate verification, stale value points will not cause errors in the system panel, only toast prompts and triggers refresh.
 * - `fresh` is still set to true only after the real result arrives, for use in decision-making judgments.
 * - Real function access is in Helper/producer; failure reaches model as normal MCP tool error,
 *   It has nothing to do with this cache and will not automatically trigger permission side effects by the Renderer.
 * Therefore, the worst consequence of caching is that the first screen is displayed in a state of unknown correctness for a moment, and is then overwritten by the next event-driven query.
 */
import {
  isCuaPermissionStatusAvailable,
  type CuaPermissionState,
  type CuaPermissionStatus,
  type CuaPermissionStatusResult,
} from "@pixcode/services";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**TCC authorization is at the App (Helper bundle) level rather than the workspace level, so it is a global single key and is not divided by workspace. */
export const CUA_PERMISSION_STATUS_CACHE_KEY = "pixcode-cua-permission-status";

/**
 * Cache validity period. The authorization status may be changed by the user in the system settings when PixCode is not running. The older the cache, the less trustworthy it is;
 * After expiration, it is better to return to the cold start state (null) than to use a grant that may have been revoked to render the first screen.
 */
export const CUA_PERMISSION_STATUS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const PERMISSION_STATES: readonly CuaPermissionState[] = ["granted", "stale", "denied", "unknown"];

interface CachedEnvelope {
  savedAt: number;
  status: CuaPermissionStatus;
}

function getBrowserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isPermissionState(value: unknown): value is CuaPermissionState {
  return PERMISSION_STATES.includes(value as CuaPermissionState);
}

/**
 * Full field verification. The cache survives across versions. Once the field drifts (changes name/type), undefined may be fed into it.
 * The rendering branch causes problems that are more difficult to detect than jitter; here it is better to determine the failure and return to null.
 */
function parseCachedStatus(value: unknown): CuaPermissionStatus | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.grantOwner !== "string" ||
    !isPermissionState(candidate.accessibility) ||
    !isPermissionState(candidate.screenRecording) ||
    typeof candidate.accessibilityProbeOk !== "boolean" ||
    typeof candidate.screenCaptureProbeOk !== "boolean"
  ) {
    return null;
  }
  if (
    candidate.grantOwnerDisplayName !== undefined &&
    typeof candidate.grantOwnerDisplayName !== "string"
  ) {
    return null;
  }

  const parsed: CuaPermissionStatus = {
    grantOwner: candidate.grantOwner,
    accessibility: candidate.accessibility,
    accessibilityProbeOk: candidate.accessibilityProbeOk,
    screenRecording: candidate.screenRecording,
    screenCaptureProbeOk: candidate.screenCaptureProbeOk,
  };
  if (typeof candidate.grantOwnerDisplayName === "string") {
    parsed.grantOwnerDisplayName = candidate.grantOwnerDisplayName;
  }
  return parsed;
}

export function readCachedCuaPermissionStatus(
  storage: StorageLike | null = getBrowserStorage(),
  now: number = Date.now(),
): CuaPermissionStatus | null {
  let raw: string | null;
  try {
    raw = storage?.getItem(CUA_PERMISSION_STATUS_CACHE_KEY) ?? null;
  } catch {
    // Privacy mode/storage disabled: equivalent to no caching.
    return null;
  }
  if (!raw) return null;

  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return null;

  const { savedAt, status } = envelope as Partial<CachedEnvelope>;
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
  // savedAt in the future = the clock is set back or tampered with, the freshness cannot be judged and will not be accepted.
  const age = now - savedAt;
  if (age < 0 || age > CUA_PERMISSION_STATUS_CACHE_TTL_MS) return null;

  return parseCachedStatus(status);
}

export function persistCuaPermissionStatus(
  status: CuaPermissionStatusResult,
  storage: StorageLike | null = getBrowserStorage(),
  now: number = Date.now(),
): void {
  // unavailable means that the Helper is not up / non-macOS / non-product mode, which is the environment state rather than the authorization state.
  // Remember that it will only cause a wrong first screen to appear on the next cold boot, so no writing will be done (nor will existing valid caches be cleared).
  if (!isCuaPermissionStatusAvailable(status)) return;

  const envelope: CachedEnvelope = { savedAt: now, status };
  try {
    storage?.setItem(CUA_PERMISSION_STATUS_CACHE_KEY, JSON.stringify(envelope));
  } catch {
    // Quota is full/Privacy mode: The cache is only for first-screen optimization. Failure to write will not affect the function.
  }
}
