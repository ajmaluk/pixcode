/**
 * In-process shared cache of Computer Use Helper permission status.
 *
 * Why you need it: There are two consumers of permission status - the "Computer Control" section of the settings page and the input box resident entry button.
 * In the past, they each held a useCuaPermissionStatus instance, polled and maintained sticky probe snapshots respectively.
 * The result is that the same TCC authorization on the same machine may appear in different states in two places, and the number of requests doubles.
 * Here, "last result + in-flight deduplication + sticky probe" are converged into a single truth divided by workspace.
 *
 * Refresh is event-driven rather than scheduled polling (entering the page/application regaining focus/explicit refresh),
 * Triggered by useCuaPermissionStatus. The cache is retained across component unloading: when re-entering the settings page, the last authorization status is rendered first.
 * No longer flashes "Unknown" from null to authorized.
 */
import { isCuaPermissionStatusAvailable } from "@pixcode/services";
import type {
  CuaPermissionStatus,
  CuaPermissionStatusQueryOptions,
  CuaPermissionStatusResult,
  ICuaPermissionService,
} from "@pixcode/services";

import {
  persistCuaPermissionStatus,
  readCachedCuaPermissionStatus,
} from "./cuaPermissionStatusCache.js";

export interface CuaPermissionStatusSnapshot {
  /** The result of the last successful query; null = the workspace has not yet obtained any status. */
  status: CuaPermissionStatusResult | null;
  /**
   * Whether status can be used for decision-making. False when the query is in progress or when the latest query failed——
   * The display can continue to use lastKnown, but actions such as "opening system settings" must wait for the new result.
   */
  fresh: boolean;
  /**
   * Whether there is already confirmed content to display. The cold start cache hit is established, and it will only increase but not decrease after getting the real result.
   *
   * Division of labor with fresh: fresh expresses "whether the current value has just been confirmed", and will return false at the beginning of each query;
   * If you follow it, the authorization button will repeatedly switch between "Open system settings" and "Verifying..."
   * The button width jumps accordingly. settled exclusively for display to avoid this jitter.
   */
  settled: boolean;
}

/**
 * Snapshot returned when slot is missed. useSyncExternalStore requires that the return value of getSnapshot is reference-stable.
 * Each new object will trigger infinite re-rendering, so lazily construct it once and then reuse it.
 *
 * The first value is taken from the cross-process cache: the in-process slot is empty when it is restarted. If the first frame is still null, the two rows of permissions on the settings page will be rendered first.
 * The authorization button disappears as a whole when the first query is returned (the row height collapses). TCC authorization belongs to the Helper bundle and not
 * workspace, so this cache is the current best guess for any workspace; "not yet confirmed" is expressed by fresh=false.
 */
let initialSnapshotCache: CuaPermissionStatusSnapshot | null = null;

function initialSnapshot(): CuaPermissionStatusSnapshot {
  if (!initialSnapshotCache) {
    const cached = readCachedCuaPermissionStatus();
    initialSnapshotCache = { status: cached, fresh: false, settled: cached !== null };
  }
  return initialSnapshotCache;
}

interface Slot {
  snapshot: CuaPermissionStatusSnapshot;
  inFlight: boolean;
  /** New refresh requests came while the query was in progress: they were merged into one supplementary query instead of being initiated concurrently. */
  rerunRequested: boolean;
  /** Active screenshots are explicit user intentions and only perform OR merging; they are reset immediately after consumption and can be executed at most once in the same round. */
  pendingFunctionalProbe: boolean;
  /** The backoff retry timer is temporarily unavailable; it is always undefined in the steady state. */
  retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Number of used retries, index TRANSIENT_RETRY_DELAYS_MS. */
  retryAttempt: number;
  /**
   * Ready Snapshot: Once fully-ready is observed (TCC double granted + both feature probes are ok),
   * In subsequent read-only refreshes, as long as the TCC double item is still granted, the confirmed ok probe result will be used.
   * Read-only queries will not run screenshot probes (upstream shouldRunCuaScreenCaptureProbe requires explicit
   * includeFunctionalProbes), if pushed down to false, the previously measured readiness conclusion will be erased.
   * For real downgrade (TCC is revoked/Helper is unavailable), use the else branch to clear sticky and release it truthfully.
   */
  stickyReady: CuaPermissionStatus | null;
}

const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();

/**
 * Isomorphic to the settings page helperContextKey: permissions belong to (workspace path, workspace identity).
 * Separate with NUL to prevent spaces in the path from causing different workspaces to crash into the same slot.
 */
export function cuaPermissionStatusKey(workspacePath: string, workspaceIdentity?: string): string {
  return [workspacePath, workspaceIdentity?.trim() ?? ""].join("\u0000");
}

export function subscribeCuaPermissionStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCuaPermissionStatusSnapshot(key: string | null): CuaPermissionStatusSnapshot {
  if (!key) return initialSnapshot();
  return slots.get(key)?.snapshot ?? initialSnapshot();
}

/** Test reset: module level cache survives across use cases. */
export function resetCuaPermissionStatusStoreForTest(): void {
  for (const slot of slots.values()) clearTransientRetry(slot);
  slots.clear();
  listeners.clear();
  initialSnapshotCache = null;
}

function ensureSlot(key: string): Slot {
  const existing = slots.get(key);
  if (existing) return existing;
  const created: Slot = {
    snapshot: initialSnapshot(),
    inFlight: false,
    rerunRequested: false,
    pendingFunctionalProbe: false,
    retryTimer: undefined,
    retryAttempt: 0,
    stickyReady: null,
  };
  slots.set(key, created);
  return created;
}

function clearTransientRetry(slot: Slot): void {
  if (slot.retryTimer) clearTimeout(slot.retryTimer);
  slot.retryTimer = undefined;
}

function publish(slot: Slot, snapshot: CuaPermissionStatusSnapshot): void {
  if (
    slot.snapshot.status === snapshot.status &&
    slot.snapshot.fresh === snapshot.fresh &&
    slot.snapshot.settled === snapshot.settled
  )
    return;
  slot.snapshot = snapshot;
  for (const listener of listeners) listener();
}

/**
 * Showcase Ready: TCC Dual Granted. The settings page permission line and the input box entry button share this caliber.
 * Ensure that the same authorization appears consistently in both places.
 *
 * Why does the display state not see the function probe: read-only refresh never runs the screenshot probe according to the upstream agreement
 * (shouldRunCuaScreenCaptureProbe requires explicit includeFunctionalProbes, and active screen capture must be
 * user intention), screenCaptureProbeOk is therefore always false, and using it to determine display is equivalent to always determining the authorized user to be
 * Pending authorization. Really unavailable (TCC recorded authorization but WindowServer did not release pixels, etc.) Ordinary calls called by tools
 * MCP errors are exposed to the model, and the Renderer does not rely on resident queries or error text guessing permissions.
 */
export function isCuaPermissionTccGranted(result: CuaPermissionStatusResult | null): boolean {
  return (
    !!result &&
    "accessibility" in result &&
    result.accessibility === "granted" &&
    result.screenRecording === "granted"
  );
}

/**
 * The runtime is end-to-end ready: TCC double grant **and** the two functional probes passed the actual test.
 * This is only possible if you have just completed an explicit active probe (authorization return/verification after Helper restart).
 * Therefore, it is only used for the recording conditions of the sticky snapshot below and is not used as a display standard.
 */
function isFunctionallyReady(result: CuaPermissionStatusResult | null): boolean {
  return (
    !!result &&
    "accessibility" in result &&
    result.accessibility === "granted" &&
    result.accessibilityProbeOk === true &&
    result.screenRecording === "granted" &&
    result.screenCaptureProbeOk === true
  );
}

/** Apply the sticky probe to return the results that are actually published to the outside world. */
function withStickyProbes(
  slot: Slot,
  result: CuaPermissionStatusResult,
): CuaPermissionStatusResult {
  if (!("accessibility" in result)) {
    slot.stickyReady = null;
    return result;
  }
  if (isFunctionallyReady(result)) {
    slot.stickyReady = result;
    return result;
  }
  if (
    slot.stickyReady &&
    result.accessibility === "granted" &&
    result.screenRecording === "granted"
  ) {
    return {
      ...result,
      accessibilityProbeOk: slot.stickyReady.accessibilityProbeOk,
      screenCaptureProbeOk: slot.stickyReady.screenCaptureProbeOk,
    };
  }
  slot.stickyReady = null;
  return result;
}

/**
 * Backoff retry interval (in milliseconds) for transient unavailability.
 *
 * Why it is needed: main side getStatus faithfully returns unavailable when the Helper host is not running yet
 * (See packages/services/src/node.ts). Helper cold start/recreate just after the plug-in is enabled
 * Fall into this window - the actual measurement time of this machine from installed to ready is about 3 seconds. Event driven refresh only on mount / focus /
 * Sampling during explicit refresh. If this kind of sample is regarded as the final state, the entrance of the input box will have a red dot + "error" and cannot be clicked.
 * Users are stuck within the app without any path to self-healing. The old polling implementation relies on the next round of sampling, here it is replaced with bounded backoff:
 * The total time of about 7 seconds is enough to cover the cold start window. After exhaustion, an error will be reported truthfully, and no timer will be generated in steady state.
 */
const TRANSIENT_RETRY_DELAYS_MS = [1000, 2000, 4000];

/**
 * Arrange a backoff retry; return false when the quota is exhausted, and the caller will publish the result truthfully.
 * Retry without options: Active screenshot probes are explicit user intent and should not be amplified by automatic retries.
 */
function scheduleTransientRetry(slot: Slot, params: FetchCuaPermissionStatusParams): boolean {
  const delay = TRANSIENT_RETRY_DELAYS_MS[slot.retryAttempt];
  if (delay === undefined) {
    // Reset to allow the next real event (focus / refresh / remount) to regain the full retry quota.
    slot.retryAttempt = 0;
    return false;
  }
  slot.retryAttempt += 1;
  clearTransientRetry(slot);
  slot.retryTimer = setTimeout(() => {
    slot.retryTimer = undefined;
    const { service, workspacePath, workspaceIdentity } = params;
    fetchCuaPermissionStatus({ service, workspacePath, workspaceIdentity, mode: "retry" });
  }, delay);
  return true;
}

export interface FetchCuaPermissionStatusParams {
  service: ICuaPermissionService;
  workspacePath: string;
  workspaceIdentity?: string;
  options?: CuaPermissionStatusQueryOptions;
  /**
   * "refresh" (default) = external state may have just changed (focus return, Helper restart, plug-in switch), query in progress
   * Maybe you are reading the old world and need to make up for it;
   * "ensure" = only requires "a fresh result" (component mounting), existing queries can be directly hitched when flying,
   * Otherwise, the settings page and the input box entrance will be mounted successively and queued up separately, and the host RPC will be called one more time in vain;
   * "retry" = store's own backoff retry, **does not reset the retry count** - otherwise the full quota will be returned every time it is retried.
   * Bounded backoff degenerates into infinite polling at fixed intervals.
   */
  mode?: "refresh" | "ensure" | "retry";
}

/**
 * Pull permission status once and write to shared cache. Concurrent calls to the same workspace will be merged: at most one supplementary check will be recorded while in progress.
 * Avoid stacking AX + screenshot probes in a string when switching back and forth between the native authorization prompt/system settings and continuously generating focus.
 */
export function fetchCuaPermissionStatus(params: FetchCuaPermissionStatusParams): void {
  const { service, workspacePath, workspaceIdentity, options, mode = "refresh" } = params;
  const key = cuaPermissionStatusKey(workspacePath, workspaceIdentity);
  const slot = ensureSlot(key);
  slot.pendingFunctionalProbe ||= options?.includeFunctionalProbes === true;
  if (slot.inFlight) {
    if (mode === "refresh") slot.rerunRequested = true;
    return;
  }
  // Real events (mount/focus/explicit refresh) take over sampling: cancel the queued backoff retry and reset the quota to zero.
  // retry itself does not go here - otherwise the full quota will be returned every time it is retried, and the bounded backoff will become an infinite poll.
  if (mode !== "retry") {
    clearTransientRetry(slot);
    slot.retryAttempt = 0;
  }
  slot.inFlight = true;
  const includeFunctionalProbes = slot.pendingFunctionalProbe;
  slot.pendingFunctionalProbe = false;
  // Old results are not available for decision-making during the query: the user may have just changed the authorization in the system settings, or the Helper is being updated.
  publish(slot, { status: slot.snapshot.status, fresh: false, settled: slot.snapshot.settled });

  let completed: CuaPermissionStatusResult | null = null;
  void Promise.resolve()
    .then(() => service.getStatus(workspacePath, workspaceIdentity, { includeFunctionalProbes }))
    .then((result) => {
      completed = result;
    })
    .catch(() => {
      // Keep lastKnown displayed; retry convergence with backoff below.
    })
    .finally(() => {
      slot.inFlight = false;
      if (slot.rerunRequested) {
        // Refresh occurs during the query process: the old results may come from the Helper before restarting, and are not published. Only a new query is added.
        slot.rerunRequested = false;
        fetchCuaPermissionStatus({ service, workspacePath, workspaceIdentity });
        return;
      }
      // Query failure/Helper is not running yet are environmental transient states, not the final authorization state. Keep the previous status when there is still a retry quota
      // (fresh=false means unconfirmed), allowing backoff and retry to converge.
      //
      // After the quota is exhausted, the fate of the two branches is different. Here is a truthful explanation:
      // - The result is unavailable (Helper really cannot get up) → Drop it to the bottom and publish it as it is, and the UI will display an error state;
      // - Query reject (RPC channel failure) → fall to `if (!completed)`, only keep lastKnown + fresh=false,
      //   **Does not produce an error final state**. When cold starting and there is no cache, the entrance will stop at starting and the settings page will stop at "Verifying".
      //   Resampling until the next real event (focus / remount / explicit refresh). This is deliberate: channel failure
      //   Explain "We don't know the permission status" instead of "There is a permission problem". Rendering it as a red error will mislead the user.
      //   Reauthorize. The trade-off is that there is no visible error message for this failure, it only appears when RPC continues to fail.
      const transient = !completed || !isCuaPermissionStatusAvailable(completed);
      if (transient && scheduleTransientRetry(slot, params)) {
        publish(slot, {
          status: slot.snapshot.status,
          fresh: false,
          settled: slot.snapshot.settled,
        });
        return;
      }
      if (!completed) {
        // reject and the retry quota has been exhausted: keep lastKnown + fresh=false and wait for the next real event (see above).
        publish(slot, {
          status: slot.snapshot.status,
          fresh: false,
          settled: slot.snapshot.settled,
        });
        return;
      }
      slot.retryAttempt = 0;
      const published = withStickyProbes(slot, completed);
      publish(slot, { status: published, fresh: true, settled: true });
      // For use on the first screen of the next cold start. unavailable is ignored internally by persist: Helper is in environment state when it is not started.
      // Keeping this in mind will only make your next cold start above the fold longer.
      persistCuaPermissionStatus(published);
    });
}
