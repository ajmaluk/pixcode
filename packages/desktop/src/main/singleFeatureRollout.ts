/**
 * Common mechanism layer of single-function grayscale rollout: TTL cache, in-flight deduplication, 3s request timeout,
 * awaitFirstDecision bounded decision. The resolution layer (respective resolveConfig for each feature) is injected by the caller.
 *
 * Extraction reason: desktopContextPromptRollout and rendererActionTraceRollout share the same set
 * /api/v1/client/configs bypass request mechanism, only the parsing of `data.configs.<key>` is different; make two copies
 * 170 lines of mechanism code would quietly fork timeout/TTL semantics.
 *
 * Semantic convention (consistent with desktopContextPromptRollout, CUA grayscale fail-close also reuses the same semantics):
 * - Request failure/timeout/parsing failure: use the last snapshot (failed for the first time → initial snapshot, determined by defaultValue);
 * - The server succeeds but does not deliver the key: it is regarded as "not enabled" and the old cache is overwritten (the old startup snapshot cannot be used anymore).
 */
export interface SingleFeatureRolloutConfig {
  enabled: boolean;
  configVersion?: string;
}

export interface SingleFeatureRollout<T extends SingleFeatureRolloutConfig> {
  refresh(): Promise<T>;
  getSnapshot(): T;
  /**
   * Bounded waiting for a grayscale decision: race with the server request, and roll back to the current snapshot when timeout occurs.
   *
   * Design reason: The presentation surface of Host/Agent is frozen when the process starts (top level of services/node.ts
   * const + CLI --surface), while grayscale requests are bypassed and do not block the Host. If the first Host fork is earlier than the request
   * resolve, the successful result is that there is no effective path to reach the frozen Host/Agent. This method gives "success result"
   * A bounded effective path: the caller awaits it before the first Host fork, and then lets the spawn process after getting the true value
   * Read the snapshot synchronously. Inherently stateless - the first-only latch is held by the caller (desktop main).
   */
  awaitFirstDecision(timeoutMs: number): Promise<T>;
}

export interface SingleFeatureRolloutLogger {
  info?: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
}

export const SINGLE_FEATURE_REQUEST_TIMEOUT_MS = 3_000;
export const SINGLE_FEATURE_CACHE_TTL_MS = 60 * 60 * 1_000;

export interface CreateSingleFeatureRolloutOptions<T extends SingleFeatureRolloutConfig> {
  /** Parse the /api/v1/client/configs response body; null means the response is invalid (processed as failure and the old snapshot will be used). */
  resolveConfig: (payload: unknown) => T | null;
  /** Initial snapshot (fail-open feature passes {enabled:true}, fail-close passes {enabled:false}). */
  defaultValue: T;
  /** Log prefix, such as "desktop-context-prompt" / "renderer-action-trace". */
  logTag: string;
  fetchConfig: (signal: AbortSignal) => Promise<unknown>;
  logger: SingleFeatureRolloutLogger;
  timeoutMs?: number;
  cacheTtlMs?: number;
}

export function createSingleFeatureRollout<T extends SingleFeatureRolloutConfig>(
  options: CreateSingleFeatureRolloutOptions<T>,
): SingleFeatureRollout<T> {
  let snapshot: T = options.defaultValue;
  let snapshotExpiresAt = 0;
  let inFlight: Promise<T> | undefined;
  const timeoutMs = Math.max(options.timeoutMs ?? SINGLE_FEATURE_REQUEST_TIMEOUT_MS, 1);
  const cacheTtlMs = Math.max(options.cacheTtlMs ?? SINGLE_FEATURE_CACHE_TTL_MS, 1);

  const refresh = (): Promise<T> => {
    if (Date.now() < snapshotExpiresAt) {
      return Promise.resolve(snapshot);
    }
    if (inFlight) {
      return inFlight;
    }
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const request = (async () => {
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(new Error(`${options.logTag} config timed out after ${timeoutMs}ms`));
          }, timeoutMs);
          timeout.unref?.();
        });
        const payload = await Promise.race([
          options.fetchConfig(controller.signal),
          timeoutPromise,
        ]);
        const next = options.resolveConfig(payload);
        if (!next) {
          throw new Error(`${options.logTag} config is invalid`);
        }
        snapshot = next;
        snapshotExpiresAt = Date.now() + cacheTtlMs;
        options.logger.info?.(`[${options.logTag}] config refreshed`, {
          enabled: next.enabled,
          configVersion: next.configVersion,
        });
        return snapshot;
      } catch (error) {
        // The grayscale configuration is a bypass capability: server exceptions or timeouts cannot block the client; it is used when there is a successful result, and falls back to the default after the first failure.
        options.logger.warn(`[${options.logTag}] config unavailable, using cached decision`, {
          error,
          enabled: snapshot.enabled,
        });
        return snapshot;
      } finally {
        if (timeout !== undefined) {
          clearTimeout(timeout);
        }
        controller.abort();
      }
    })();
    inFlight = request;
    void request.then(
      () => {
        if (inFlight === request) {
          inFlight = undefined;
        }
      },
      () => {
        if (inFlight === request) {
          inFlight = undefined;
        }
      },
    );
    return request;
  };

  return {
    refresh,
    getSnapshot: () => snapshot,
    awaitFirstDecision: (timeoutMs: number) => {
      // Race with refresh(): refresh already has TTL/inFlight deduplication + 3s request timeout, and will never reject
      // (Return to the last snapshot in case of exception); when the outer timeout reaches the point, the current snapshot will be rolled back. Both of them resolve,
      // It is guaranteed that the caller (the first Host fork path) will never be blocked by reject.
      const boundedTimeout = Math.max(timeoutMs, 1);
      const fallback = new Promise<T>((resolve) => {
        const timer = setTimeout(() => resolve(snapshot), boundedTimeout);
        // The bypass timer does not prevent the process from exiting (test/shutdown scenario).
        timer.unref?.();
      });
      return Promise.race([refresh(), fallback]);
    },
  };
}
