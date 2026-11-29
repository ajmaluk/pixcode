import {
  buildPixCodeEndpointUrls,
  clientConfigReadOptionsSchema,
  parseClientConfigResponse,
  resolveOptionalPixCodeAuthorization,
  type ApiClient,
  type ClientConfigResponse,
  type ClientConfigSnapshot,
  type PixCodeJwtTokenResolver,
} from "@pixcode/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import type { IClientConfigService } from "./clientConfig.js";

const REQUEST_TIMEOUT_MS = 15_000;
// When the expired snapshot is still available, the maximum waiting time for refreshing is this long; the interface suspension cannot keep the draft judgment, plug-in store and other entrances stuck.
const STALE_READ_WAIT_MS = 3_000;
// Retry interval for refresh failures when there is a snapshot; each context is requested at most once per minute during interface failure.
const FAILURE_RETRY_MS = 60_000;

const log = createServiceLogger("client-config");

interface RequestContext {
  endpointOrigin: string;
  appVersion: string;
  platform: string;
}

interface CacheEntry {
  snapshot?: ClientConfigSnapshot;
  /** The snapshot is considered the latest before this; the duration is the refresh interval of the response delivery. */
  freshUntil: number;
  /** Refresh fails when there is a snapshot. Before that, the old snapshot will be returned directly and no request will be sent again. */
  retryAfter: number;
  pending?: Promise<ClientConfigSnapshot>;
  /** Warn is only recorded when entering the failure state, and the screen will not be refreshed if the failure continues. */
  failing: boolean;
}

/** Only the trimmed configuration is returned; different request identities do not share snapshots or on-the-fly requests. */
export function createClientConfigService(dependencies: {
  apiClient: ApiClient;
  resolveRequestContext: () => RequestContext | Promise<RequestContext>;
  resolvePixCodeJwtToken?: PixCodeJwtTokenResolver;
}): IClientConfigService {
  const entries = new Map<string, CacheEntry>();

  async function fetchResponse(
    url: URL,
    authorization: string | null,
  ): Promise<ClientConfigResponse> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("Public client config request timed out"));
      }, REQUEST_TIMEOUT_MS);
      timer.unref?.();
    });
    try {
      return await Promise.race([
        (async () => {
          const response = await dependencies.apiClient.request(url, {
            method: "GET",
            ...(authorization ? { headers: { Authorization: authorization } } : {}),
            credentials: "omit",
            redirect: "error",
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`Public client config HTTP ${response.status}`);
          // The endpoint in the setting may change between awaits; the response from the new address cannot be cached to the old address.
          if (response.url && response.url !== url.toString()) {
            throw new Error("Public client config request context changed");
          }
          return parseClientConfigResponse(await response.json());
        })(),
        timedOut,
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  function refresh(
    entry: CacheEntry,
    url: URL,
    authorization: string | null,
  ): Promise<ClientConfigSnapshot> {
    const pending = fetchResponse(url, authorization)
      .then(
        ({ snapshot, refreshIntervalMs }) => {
          entry.snapshot = snapshot;
          entry.freshUntil = Date.now() + refreshIntervalMs;
          entry.retryAfter = 0;
          if (entry.failing) {
            entry.failing = false;
            log.info(undefined, "Public client configuration refresh has resumed", {
              refreshIntervalMs,
            });
          }
          return snapshot;
        },
        (error: unknown) => {
          if (entry.snapshot) entry.retryAfter = Date.now() + FAILURE_RETRY_MS;
          const detail = {
            error: error instanceof Error ? error.message : String(error),
            hasSnapshot: Boolean(entry.snapshot),
          };
          if (entry.failing)
            log.debug(undefined, "Public client configuration refresh still fails", detail);
          else {
            entry.failing = true;
            log.warn(
              undefined,
              "The public client configuration refresh failed, and the old snapshot is used if there is a snapshot.",
              detail,
            );
          }
          throw error;
        },
      )
      .finally(() => {
        if (entry.pending === pending) entry.pending = undefined;
      });
    entry.pending = pending;
    return pending;
  }

  return {
    async getSnapshot(options = {}) {
      const { forceRefresh } = clientConfigReadOptionsSchema.parse(options);
      const context = await dependencies.resolveRequestContext();
      const authorization = await resolveOptionalPixCodeAuthorization(
        dependencies.resolvePixCodeJwtToken,
      );
      const url = new URL(
        "/api/v1/client/configs",
        buildPixCodeEndpointUrls(context.endpointOrigin).origin,
      );
      url.searchParams.set("app_version", context.appVersion);
      url.searchParams.set("platform", context.platform);
      // After logging in, changing numbers, or logging out, the configuration response of the previous identity cannot be reused.
      const key = JSON.stringify([url.toString(), authorization]);
      const now = Date.now();
      // Identity switches increase cache entries; clean up expired entries from other contexts to avoid long-term persistence of old JWTs and snapshots.
      // The old snapshot of the current context is retained as a failover; it is retained in the fly item to avoid repeated requests for concurrent reads with the same identity.
      for (const [cacheKey, cached] of entries) {
        if (cacheKey !== key && !cached.pending && cached.freshUntil <= now)
          entries.delete(cacheKey);
      }
      const entry = entries.get(key) ?? { freshUntil: 0, retryAfter: 0, failing: false };
      entries.set(key, entry);
      const stale = entry.snapshot;
      if (!forceRefresh && stale && (entry.freshUntil > now || entry.retryAfter > now)) {
        return structuredClone(stale);
      }
      const request = entry.pending ?? refresh(entry, url, authorization);
      if (forceRefresh || !stale) return structuredClone(await request);
      // Bug reason: The old implementation deletes the snapshot when it expires. Once the interface is hung up, all reads are rejected, and the business can only return to the default value.
      // Expired snapshots only wait for a moment to be refreshed; upon timeout or failure, the old snapshot is returned, and the request continues in the background and writes back to the context it belongs to.
      const refreshed = await settleWithin(request, STALE_READ_WAIT_MS);
      return structuredClone(refreshed ?? entry.snapshot ?? stale);
    },
  };
}

/** Obtain results within the time limit; return null if timeout or failure occurs, and the original request will not be canceled. */
function settleWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
