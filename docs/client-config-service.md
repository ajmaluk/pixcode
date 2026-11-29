# Standalone Client Configuration Service (Phase 1: Plugin Ordering)

## Scope

The user confirmed adding a standalone ClientConfigService, but without migrating old paths yet. Phase 1 only moves this MR's new plugin-ordering read out of CodingPlanSubscriptionService; existing read responsibilities for plans, security checks, forced updates, idle time, help, Built-in, Desktop Main canary, and the standalone CLI remain as-is; optional login request headers follow the unified convention below. The Nacos pluginStoreOrder format is unchanged, with no need to adjust published configuration.

## Responsibilities and Interfaces

- `packages/shared/src/clientConfig.ts`: public configuration response schema and trimmed ClientConfigSnapshot.
- `packages/services/src/client-config/clientConfig.ts`: IClientConfigService contract and service channel.
- `packages/services/src/client-config/clientConfigService.ts`: requests, validation, caching, refresh, and concurrency merging.
- `getSnapshot({ forceRefresh? })` returns validated public fields; currently includes pluginStoreOrder, zsrcUrl, uiPluginRecommendations, and draftModelMigration (for rules, see [Draft Model Migration](chat/draft-model-migration.md)). It does not return the entire remote response and does not expose account or provider data to the Renderer. The refresh interval is for internal service use only and does not enter the snapshot.
- When the service succeeds but pluginStoreOrder is missing/revoked, return null; individually malformed patterns continue degrading under the original ordering contract. Envelope/HTTP/network failures reject this read and retain the service's existing snapshot; the business side decides default display.

```mermaid
flowchart LR
  D[Desktop plugin store] --> P[client-config RPC]
  M[Mobile shared-host attachment] --> P
  R[Remote workspace service view] --> P
  P --> C[Window Local Host ClientConfigService]
  C --> A[Injected ApiClient and window network policy]
  A --> E[/client/configs]
  O[Existing plan and other consumers] --> L[Existing read path, unchanged]
```

## State and Timing

- Each window-scoped Local Host creates one instance; remote workspace collections explicitly inject and register the same instance, without creating a remote ordering-configuration owner. Mobile uses that instance through the existing attachment, without creating another request or Host.
- Ordinary Web/server Hosts obtain their own instances from createLocalServices. The Web home page without a connected Host returns an empty public snapshot and does not directly issue network requests.
- Configuration still allows anonymous reads with credentials=omit; when logged in, it carries Bearer Authorization with the current PixCode JWT. Credentials are injected by the host through a read-only callback, without creating credential storage in the configuration service. The cache key is the actual request URL (canonical endpoint, app_version, platform) plus this optional identity; request context is injected by Host assembly. Different contexts do not share snapshots/in-flight requests, and late results write back only to their own key.
- Valid snapshot TTL is determined by the response `clientConfigRefreshIntervalSeconds`; see "Refresh Interval and Failure Fallback" below; in-flight requests in the same context merge. Forced refresh bypasses valid snapshots without clearing them. While forced refresh is in progress, ordinary reads can still immediately use the valid old snapshot; only successful refresh atomically replaces it.
- Before each configuration read, delete cache entries in other contexts that have expired and have no in-flight requests, releasing old identities' cache keys and snapshots. The current context's old snapshot is retained for failure fallback; in-flight entries are kept until requests complete, avoiding cleanup causing duplicate requests for the same identity.
- HTTP requests and body reads use an AbortSignal with a total request budget of 15 seconds; failures do not cache errors and do not permanently lock in-flight state.
- Return snapshot copies to avoid same-process consumers modifying the cache. The UI adds no further request TTL; existing hook generations continue isolating late results from unmounting/overlapping refreshes/different services.
- Does not touch task/session/owner/queue/stream; desktop-continuous and web-remote-replayable recovery semantics remain as-is. Public ordering configuration is not bucketed by workspacePath or workspaceIdentity.

## Impact Surface

Change layers: option-source / persistence (in-memory cache owner) / delivery (new ordinary service channel). must-inspect: Local Host assembly, IServiceAccessor, RemoteServiceAccess, remote workspace service collections, Web home-only, usePluginStoreOrder. should-inspect: list order after service failure/switching, refresh and mode switching. invariant-only: all old client/configs read paths, plugin lifecycle, Main/relay, and session recovery. The shared component is PluginStoreListView; the UI still reads from the hook, with category ordering and category migration rules unchanged. The existing product capability map lacks a ClientConfig-specific node and temporarily records it as a graph gap under platform public configuration capability; this feature semantic graph adds real code seeds and the sole owner.

## Acceptance

| ID     | Setup / Action / Assertion                                                                                                                                                                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CCF-01 | Parallel reads with the same URL and identity → only one HTTP request; reads after login, account switch, and logout do not reuse other identities' snapshots                                                                     |
| CCF-02 | With snapshot → ordinary reads during forced refresh return the old value; forced-refresh failure keeps the old value readable and ordinary reads do not error; successful revocation returns null                                |
| CCF-03 | Switch endpoint/version/platform with old requests arriving late → snapshots isolated, no cross-overwriting                                                                                                                       |
| CCF-04 | Bad envelope/HTTP/body hang → reject and can retry, timeout cancels the whole request                                                                                                                                             |
| CCF-05 | RPC getSnapshot → strictly typed public fields, unknown fields not passed through, callers cannot modify the cache                                                                                                                |
| CCF-06 | Multiple remote workspaces / server remote service collections → register the same injected instance                                                                                                                              |
| CCF-07 | Real dev / browser → Code, Work, refresh, empty categories, and old guides merging preserved; logs use client-config.getSnapshot                                                                                                  |
| CCF-08 | Check three subscription source files against the MR target branch → this MR's changes to them are zero, old-path tests pass                                                                                                      |
| CCF-09 | Sequential reads with different identities under a controllable clock → next read cleans other identities' expired entries; in-flight entries retained with same-identity deduplication, current identity's old snapshot retained |
| CCF-10 | Response interval 60 seconds → ordinary read after 61 seconds initiates refresh; missing or out-of-range fields use 3600 seconds or bounds                                                                                        |
| CCF-11 | With old snapshot, interface 503 / hang → ordinary read returns old snapshot within 3 seconds; no repeated requests within 60 seconds after failure; returns new value after recovery                                             |
| CCF-12 | Mobile attachment calls getSnapshot → returns Desktop Host public snapshot, no longer times out                                                                                                                                   |

Browser E2E continues using existing manual-review/pending cases, injecting the new service contract; do not promote them to formal cases without authorization.

## Verification Record for This Change

- 97 tests passed across the new service, old subscription path, remote service assembly, RPC proxy, shared schema, and hook regressions.
- Two browser E2E groups passed (1200px English light, 390px Chinese dark), covering original ordering interactions and category boundaries.
- After real dev restart, Host logs confirmed store reads use `client-config.getSnapshot`, with `coding-plan-subscription.getPluginStoreOrder` no longer appearing. Real avatar-menu switching between Code / Work showed categories and top items within categories consistent with test Nacos, with 0 new configuration RPCs from switching.
- typecheck, lint, and architecture checks passed; 43 existing lint warnings retained.
- The three subscription source files are character-identical to the branch's original baseline; this change will not modify subsequent subscription logic already on the target branch.
- Real mobile shared-host/SSH/WSL/Docker have not yet had on-device joint debugging; same-instance reuse at the service assembly layer already has unit tests.

## UI Recommendation Fields

`uiPluginRecommendations` returns validated `{ pluginId, surfaceId }[]`; when missing or malformed, return an empty array without affecting other public fields. Recommendation entries reuse this service, without adding request caching or polling. For configuration and exposure rules, see [Plugin Market Specification](plugins/plugin-market-interactions-scope.md#side-pane-server-driven-recommendations).

## Optional Login Request Headers for client/configs (2026-11-03)

All `/api/v1/client/configs` consumers follow the same request rules: send `Authorization: Bearer <jwt>` when a current PixCode JWT exists, otherwise omit it. Reuse `toBearerAuthorization` character validation; credential read failures, empty values, and illegal characters are all treated as anonymous reads, without logging tokens or raw credential exceptions and without changing login state. This rule does not extend to client/scenes, agent/configs, or other business APIs.

Coverage includes Host ClientConfigService, plan configuration, Built-in configuration, Desktop help, startup forced updates, the shared fetcher for Desktop Context/Renderer Action canary, and Web help; standalone CLI Built-in reads use their own credential storage. Main/Host do not call each other's login flows, and Web uses existing browser OAuth storage.

```mermaid
flowchart LR
  O[Current credentials of the owning host] --> A[Safely generate optional Authorization]
  A --> C[client/configs request]
  N[No credentials or read failure] --> C
  C --> K[Existing in-memory cache isolated by URL and identity]
  C --> U[Built-in CDN URL]
  U --> D[Resource download without Authorization]
```

- Re-resolve identity before each actual read; help, general configuration, and plan configuration caches and in-flight requests are isolated by identity, and old requests can only complete their own cache, without clearing or overwriting new identities' in-flight requests.
- Retain original TTLs, refresh trigger timing, public-field trimming, and desktop/mobile service ownership. Do not add login-triggered polling or modify frozen Host feature switches or Built-in Registry publishing rules.
- Built-in first hop carries the optional JWT only on client/configs; the second-hop CDN does not inherit that header and still rejects redirects.
- Main's native net.request explicitly sets Cache-Control: no-cache, avoiding Chromium directly reusing anonymous responses after login when the server allows public HTTP caching. Web optional authentication reads sessions only, without triggering cleanup of incomplete/expired credentials.
- Acceptance: anonymous, login A, login B, logout, credential exceptions and illegal characters; same-identity deduplication, identity switching and late responses; actual Node/Electron/Chromium request headers and standalone CLI first-hop/second-hop isolation. Do not assert only construction parameters.
- Cache cleanup regression: 6 tests passed with controllable clock and local HTTP requests, covering expired-identity release, valid-cache reuse, first-request in-flight deduplication, expired-snapshot forced-refresh in-flight deduplication, failed-entry release, and cache counts after multiple identity switches. Before the fix, 3 of them reproduced failures; after the fix, all 6 pass. Cleanup executes on the next read, without adding timers.

## Refresh Interval and Failure Fallback (2026-11-13)

Operations uniformly adjusts refresh cadence through `data.configs.clientConfigRefreshIntervalSeconds`. Only two readers follow this field in this change: `ClientConfigService` and [Built-in Provider Config Refresh](builtin-provider-maintenance/delivery.md#effectiveness-and-recovery-boundaries). Other readers such as plans, help, forced updates, and Desktop Main canary keep their original cadence and will migrate later when results and caches are unified for reuse.

- The interval unit is seconds, rounded and clamped to [60, 3600]; when missing, non-numeric, or non-positive, use 3600, i.e. the original one hour. Share the parsing function `resolveClientConfigRefreshIntervalMs` to avoid each path parsing separately.
- Each context cache entry stores the snapshot, expiry time, failure retry time, and in-flight request:

| State                                                 | Ordinary read behavior                                                                                                                                      |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Snapshot unexpired, or in failure-retry wait period   | Return snapshot immediately                                                                                                                                 |
| Snapshot expired                                      | Initiate or reuse in-flight refresh, waiting at most 3 seconds; on timeout or failure return the old snapshot while the request continues in the background |
| No snapshot (cold start, identity or Endpoint change) | Wait for the request; on failure reject, business displays defaults                                                                                         |
| `forceRefresh`                                        | Wait for the request; on failure reject, old snapshot retained                                                                                              |

- Successful refresh sets expiry from this response's interval and clears failure state. When refresh fails with an old snapshot present, do not repeat requests within 60 seconds, avoiding every read waiting on the network during interface faults. Success with missing fields still counts as server revocation; old snapshots cannot override revocation.
- Logs use the `client-config` scope: log warn once when entering failure state, debug for continued failures, and info on recovery.
- Mobile `web-remote-replayable` attachment allows the `ClientConfig` channel. The service returns only public fields, JWTs are still injected by the Desktop Host, and mobile does not read credentials.

```mermaid
sequenceDiagram
  participant R as Renderer (desktop/mobile/remote workspace)
  participant C as Host ClientConfigService
  participant S as client/configs
  R->>C: getSnapshot()
  alt Snapshot valid
    C-->>R: Snapshot
  else Snapshot expired
    C->>S: Refresh (single-flight per key)
    alt Succeeds within 3 seconds
      S-->>C: New snapshot + interval
      C-->>R: New snapshot
    else Timeout or failure
      C-->>R: Old snapshot
      S-->>C: Completes later, writes back to its key
    end
  end
```
