# External API request consolidation

## Scope

This change consolidates only external business APIs, with requests uniformly passing through `ApiClient`:

- OAuth provider token / userinfo / business API key paths
- model provider remote configuration and release queries

Explicitly excluded:

- local `/api/*`
- WebSocket
- SSH
- RPC / IPC
- browser local resource reads

## Unified abstraction

The shared layer adds `packages/shared/src/api.ts`, defining three basic contracts:

- `ApiClient`: the project's sole standard HTTP interface, kept `fetch-compatible`
- `ApiRequestInit`: based on `RequestInit`, supplemented with `timeoutMs`
- `ApiError`: uniformly carries `url`, `method`, `status`, and the error message

Repo / adapter code thus depends only on the shared contract and is unaware of Node-specific implementation details.

## Default implementation

The Node/Desktop host default implementation lives in `packages/services/src/providers/api/`:

- `nodeApiClient.ts`: internally calls the Node 24 global `fetch`
- `apiJson.ts`: uniformly handles JSON reading, non-2xx errors, and parse failures
- `apiEndpoints.ts`: centrally manages external API endpoint constants

The current Node 24 global `fetch` is backed by `undici`, so:

- we benefit from `undici` runtime capabilities
- the business layer does not import `undici` directly
- if `undici` advanced capabilities become necessary later, only the provider implementation layer needs adjustment

## Injection approach

Under the layering constraints, `ApiClient` as a cross-cutting capability is injected only through `Providers`:

- `packages/services/src/node.ts` creates the default `NodeApiClient`
- the desktop host reuses the same `NodeApiClient`
- the OAuth service / model provider service consume `ApiClient` through dependency injection
- test scenarios can substitute a mock client

Business repo / adapter code no longer writes raw `fetch` and no longer exposes `fetchImpl?: typeof fetch` to the business layer.

## Migrated paths

- `packages/services/src/oauth/providers/*`
- `packages/services/src/model-provider/repo/*`
- `packages/services/src/model-provider/modelProviderService.ts`
- `packages/services/src/model-provider/modelProviderConnectivityHelpers.ts`

These paths now all access external business APIs through `ApiClient`.

## Current boundaries

v1 unifies only the following capabilities:

- timeout
- headers merging
- request-level `x-request-id`
- JSON / text reading helpers
- non-2xx error normalization

Deliberately not done for now:

- retries
- interceptors
- surfacing advanced connection-pool configuration to the business layer
- non-HTTP protocol unification

## Later constraints

When adding an external business API, follow these rules:

1. Business code depends only on `ApiClient`
2. Endpoint constants are centralized in the provider/config layer; URLs are not scattered as hard-coding in repo / service code
3. Request-level diagnostic IDs uniformly use `x-request-id`, generated at the `ApiClient` exit; when the caller passes one explicitly, the original value is retained

This keeps the desktop / web / remote mode implementation boundaries stable and avoids leaking Node runtime semantics into the business layer.
