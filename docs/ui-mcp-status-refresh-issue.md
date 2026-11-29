# MCP servers settings page: the refresh button does not refresh MCP connection status

> Type: Bug (connection pool + UI)
> Impact: `packages/ui` settings page → Plugins → MCP servers; `apps/pixcode-cli` MCP connection pool
> Status: Fixed (see the "Fix" section)

## Symptom

1. Settings page → Plugins → **MCP servers** tab, where an MCP server shows "Connected and available"
2. Stop that MCP server process/service
3. Click the **refresh button** in that tab's toolbar
4. **The status still shows "Connected and available"**, and no matter how long you wait or how many times you click afterwards, it never changes

The only reliable manual recovery: toggle that MCP server off and on (off → on), or restart the app.

## Root cause: a process-level lease hits connection-pool reuse, and connect mode never re-probes

The chain (before the change):

1. `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts:115` —— the `mcpPort` used by the settings page is a single **process-level** lease: `acquireLease({ leaseId: "protocol-settings" })`.
2. In `apps/pixcode-cli/packages/adapters/src/mcp/pool.ts`, `connectionKey` =
   `serverName + leaseId (session isolation by default) + stableStringify(config)`.
   The same lease + unchanged config ⇒ **the key is identical**.
3. When `acquire` hits an existing entry it only does "clear closeTimer, add a ref", then
   `return await entry.connecting` —— returning **the already-resolved promise from the first connection**:
   no close, no reconnect, no probe, no log.
4. Although the settings page's `mcp/list` calls `connectConfiguredServers`, it goes through the **pool lease implementation**,
   not the "closeRecord first, then reconnect" implementation in `McpAdapter`. In other words,
   "connect mode really reconnects" holds only for the direct adapter, not for a pooled lease.
5. The snapshot comes from `entry.adapter.status()`, i.e. the adapter's records. Death of a stdio child process has
   the `client.onclose` fallback (`adapters/src/mcp/index.ts`) that flips it to `disconnected`;
   **when an HTTP/SSE service is stopped there is no close event at all**, so the record stays at `connected` forever.

A second defect of the same shape stacked on top: after a stdio service's death is marked `disconnected` by onclose, clicking refresh also only returns
that stale `disconnected`, and **never retries the connection**.

"Session-side known failures do not flow back into the settings page" is also a result of the same key rule: a session lease uses its own leaseId,
so it gets a different entry and a different adapter.

### Measured evidence

Log `~/.pixcode/cli/log/pixcode-<date>.jsonl`, where `sess=-` is the settings page's `protocol-settings` lease:

```text
08:40:04.732  mcp.server.connect.started   sess=-   plugin:official-tools:server
08:40:04.778  mcp.server.connected         sess=-   plugin:official-tools:server   <- 46ms, HTTP signature
(after stopping the service and clicking refresh many times, zero new MCP events)
```

"Zero events" is exactly the signature of the entry-reuse path: the pool reuse branch only logs
`mcp.pool.lease.acquired` when `previousKey !== key`; on a reuse hit it produces not a single log line. And every refresh click clears the closeTimer,
so the entry never even reaches the 30s idle reclamation —— hence the status is permanently frozen.

The "Connected and available" shown in the UI comes from `settings.mcp.plugin.connectedDescription`
(`zh-CN.ts`, "This plugin MCP server is connected and available."), i.e. that stale snapshot from 08:40.

## One item already fixed upstream and no longer a cause

Early analysis held that the refresh button was bound to `refreshAfterPluginChange()` in `PluginsSection.tsx` (which only refreshes the plugin list).
That stopped being true after `f876db289e feat: settings page upgrage` (2026-08-14):
the button at `PluginsSection.tsx:508` belongs to the **plugins tab** (rendered inside `PluginList`),
while the mcps tab renders `McpSettingsSection`, which has its own header actions and calls
`requestMcpServerStatusList()`. Per-tab dispatch had already been done.

## Fix

### ① The connection pool supports liveness validation (P0, root cause)

- `contracts/src/interfaces/mcp.port.ts`: `McpConnectOptions` gains `revalidate?: boolean`;
  `McpPort` gains the optional `pingServer?(name, { timeoutMs })`.
- `adapters/src/mcp/index.ts`: implements `pingServer`, using the MCP base protocol's `client.ping()` (5s cap).
  Transport-level failures (`REQUEST_TIMEOUT` / `CONNECTION_CLOSED` / … SdkErrors with string codes) are judged dead,
  and the record is flipped to `disconnected` with `mcp.server.ping.failed` logged;
  a JSON-RPC error returned by the server (numeric code, e.g. ping not implemented) is judged alive, and a usable connection must not be torn down on that basis.
- `adapters/src/mcp/pool.ts`: when `acquire` hits an existing entry and `revalidate` is true, it first runs `revalidateEntry`:
  - `connected` → ping; if alive, reuse (`mcp.pool.connection.revalidated`);
  - `connected` but the ping judges it dead, or already `disconnected` / `failed` / first connection failed →
    **reconnect in place on the same entry** (`mcp.pool.connection.stale`). Keeping the entry's identity is key:
    other leases sharing that connection will not drop to `MCP server is not leased by this session`;
  - `connecting` (including OAuth awaiting authorization) / `disabled` / `untrusted` → returned as-is, without disturbing an in-progress handshake,
    otherwise the authorization URL and PKCE/state already open in the browser would be invalidated.
  - Concurrent refreshes share a single validation (`entry.revalidating`), with no duplicate pings / duplicate reconnects.
- `bootstrap/src/pixcode-protocol/mcp.ts`: the default/connect mode passes `revalidate: true`;
  `mode: "status"` (the OAuth 1s polling) stays read-only and pays no ping cost.

### ② Manual refresh no longer fails silently (P1)

`packages/ui/src/settings/McpSettingsSection.tsx`:

- `requestMcpServerStatusList` gains `trigger: "auto" | "manual"`, and the guard converges into the testable
  `resolveMcpStatusListRefreshSkipReason`. All workspace-consistency checks are kept (A's config must not be sent to B),
  but an empty `serverStatusListKey` now blocks only automatic refreshes —— when there are only host/plugin built-in MCPs and no user MCP at all,
  this key is an empty string, and a user clicking refresh must really send a request.
- When skipped, it logs `[mcp] manual status refresh skipped` + reason, so during reproduction the log can tell
  "no request was sent" apart from "a request was sent but read stale status".
- `handleManualRefresh`: first `loadMcpFromUserDirectory`; if the config is not ready, it adds one
  `ensureLoadedForWorkspace` (and syncs the refresh input ref as well, otherwise a request in the same tick would still be
  skipped by `config-not-ready`), then triggers the refresh as manual; during this the button enters a loading state.
- A failed request shows the `settings.mcp.refreshFailed` toast.

### Regression tests

- `apps/pixcode-cli/packages/adapters/tests/mcp-connection-pool.test.ts`: ping judged alive → no reconnect /
  judged dead → reconnect in place / already disconnected → reconnect directly without pinging / OAuth handshake undisturbed / no ping capability counts as alive /
  no ping when revalidate is not requested / concurrent refreshes share one validation.
- `apps/pixcode-cli/packages/adapters/tests/mcp.test.ts`: ping success keeps connected;
  transport failure flips to disconnected and warns; JSON-RPC error judged alive; unknown server judged dead.
- `apps/pixcode-cli/packages/bootstrap/tests/mcp-protocol.test.ts`: connect mode carries `revalidate`,
  status mode does not trigger `connectConfiguredServers`.
- `packages/ui/test/mcpSettingsSectionStatusList.test.ts`: manual is not blocked by an empty key,
  and the workspace-consistency guard still applies to manual.

## Not done (can be filed separately)

- **Passive freshness**: `McpSettingsSection` still has no timed refresh aimed at connection status;
  focus / visibilitychange refresh is gated by `!pendingMcpOAuthAuthorizationRefreshKey`,
  which does not work for MCPs without an OAuth flow. Options: while the settings page is visible, run a connect-mode refresh at a low frequency (e.g. 60s),
  or have the agent push a notification when MCP status changes and let the settings page subscribe (more accurate, with no polling cost).
  Note that connect mode also reconnects dead servers along the way (stdio will relaunch the process); that is a product trade-off.
- The automatic refresh's `serverStatusListKey` is still computed only from the servers/plugins **lists**, and is insensitive to connection-status changes.
  Manual refresh already bypasses it; passive refresh will need to be designed together with this.
