# MCP Dual-Era Client Version Negotiation Specification

> Status: implemented.
> Date: 2026-08-04.
> Protocol basis: MCP `2026-07-28` Versioning and Compatibility, stdio/Streamable HTTP Backward Compatibility.

## 1. Goals

The PixCode MCP client supports two server classes simultaneously:

- modern: MCP `2026-07-28` and later, using per-request `_meta` and `server/discover`, without sending `initialize` / `initialized`;
- legacy: MCP `2025-11-25` and earlier, using `initialize` / `initialized` handshakes.

Ordinary MCP servers default to client automatic era identification; built-in `node_repl` is fixed to modern `2026-07-28`, preserving per-call execution statelessness and workspace-scoped process sharing.

## 2. Configuration Semantics

```ts
protocolVersion?: "legacy" | "auto" | "2026-07-28";
```

| Configuration                                                 | Client behavior                                                                                | Purpose                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Unconfigured, `stdio` / `http`                                | Equivalent to `auto`                                                                           | Ordinary third-party MCP, automatic dual-era compatibility |
| `auto`                                                        | Probe modern first; fall back to `initialize` only when determined legacy                      | Explicit dual-era declaration                              |
| `legacy`                                                      | Send no modern probe, directly follow old handshakes                                           | Known old servers, avoiding stdio siblings                 |
| `2026-07-28`                                                  | Pin modern; fail when servers do not support it, without fallback                              | Built-in stateless `node_repl`                             |
| Unconfigured or any non-modern configuration, `sse` transport | Directly follow legacy; old HTTP+SSE transport does not carry MCP `2026-07-28` per-request era | Already explicitly selected deprecated SSE endpoints       |

Built-in server fixed configuration:

- `node_repl`: `protocolVersion="2026-07-28"`, `isolation="workspace"`; each `js` uses a one-shot worker/kernel;
- No longer register a standalone built-in `browser_use` server.

Version negotiation determines only wire era, without changing process sharing. Ordinary third-party MCP continues using default session isolation even when negotiating modern; only built-in `node_repl` explicitly selects workspace isolation.

Configuration file entries must accept and preserve the three `protocolVersion` enum values verbatim, covering stdio/http/sse; omission injects no defaults. Illegal enum values or unknown fields still record diagnostics per server and skip, without affecting other servers or plugin configuration.

## 3. Connection Timing

```text
Ordinary stdio/http server (protocolVersion unconfigured or auto)
        |
        v
server/discover + preferred modern version
        |
        +-- DiscoverResult ----------------------> modern
        |                                           |
        |                                           `-- each request carries modern _meta
        |
        +-- recognized modern error -------------> modern
        |    e.g. UnsupportedProtocolVersion         |
        |                                           `-- correct by supported version; no initialize
        |
        `-- legacy evidence ----------------------> legacy
             stdio: non-modern error / reasonable timeout         |
             HTTP: 4xx with non-modern-error body         `-- initialize -> initialized

Built-in node_repl
        |
        v
pin 2026-07-28 -> server/discover
        |
        +-- supports 2026-07-28 -> modern / stateless
        `-- unsupported or unconfirmable ----> connection failure; legacy fallback prohibited
```

stdio `auto` / pin probes execute in disposable sibling processes through the MCP TypeScript SDK. PixCode must set bounded probe budgets: at most 5 seconds and at most half the server's total connection budget; remaining budget serves legacy servers' real session child startup and `initialize`. Total connection timeouts remain controlled by existing `timeoutMs`.

HTTP probe timeouts denote network faults and cannot judge servers as legacy; the SDK should return connection failures. Fallback is allowed only upon receiving specification-compliant legacy HTTP responses.

## 4. State and Cache Boundaries

- Current connection negotiation results expose through `McpServerStatus.protocolEra` as `modern` / `legacy`, only for diagnostics and control-plane display, without substituting for tool catalog readiness facts.
- Each successful connection's production log event `mcp.server.connected` must simultaneously record:
  - `mcpClientName` / `mcpClientVersion`: MCP client identity sent to servers;
  - `mcpVersionNegotiationMode`: the `auto` / `legacy` / `2026-07-28` strategy actually adopted by configuration;
  - `mcpProtocolEra` / `mcpProtocolVersion`: actual negotiation results after SDK handshakes complete.
  - `mcpConnectionId` / `mcpIsolation` / `workspaceKey`: stable connection identifiers, isolation scopes, and workspace identities in connection pools; session isolation connections must also record `sessionId`.
  - `mcpTransportPid`: direct child process PID of final stdio session transports; HTTP/SSE do not record this field.
- Configuration strategies are not negotiation results; troubleshooting must follow `mcpProtocolVersion`.
- Connection ownership and session leases must record separately. `mcp.pool.lease.acquired` / `mcp.pool.lease.released` use the same `mcpConnectionId` and record `sessionId`, `workspaceKey`, `mcpIsolation`, and `refCount`. Workspace isolation shared connections must not forge unique `sessionId` values on `mcp.server.connected`; express multi-session sharing through lease events.
- `mcp.pool.connection.created` and `mcp.server.closed` must carry the same `mcpConnectionId`, letting logs trace creation, reuse, and reclamation along `sessionId -> lease -> connection -> stdio PID`.
- One client connection's era cannot switch after connect completes; reconnections renegotiate.
- Probe negotiation failures (`SdkError(EraNegotiationFailed)` / `UnsupportedProtocolVersionError`) map on `McpServerStatus.failureKind` to `protocol_negotiation_failed` (adapters identify by structured error types without matching error text); settings UI accordingly shows failure guidance to "switch protocol version to 'Compatible with older versions'", rather than misleading "network unreachable". Protocol versions can be set manually in MCP server edit forms (`protocolVersion` dropdown, hidden for sse forms) or JSON configuration.
- PixCode adds no cross-session era persistence. SDK/transport internals may cache current connection results, without reusing one server's results for different server configs, workspace identities, or remote runtimes.
- Desktop `desktop-continuous` and mobile `web-remote-replayable` carry only existing session/tool events; version negotiation does not enter relay, snapshot, queue, or owner state.

## 5. Failure and Safety Rules

1. Do not treat all JSON-RPC errors as legacy. Recognized modern errors such as `UnsupportedProtocolVersionError` prove servers are modern; clients can only correct versions or fail.
2. stdio legacy determination must not bind to single error codes; old servers may return `-32601`, `-32602`, close probe children, or not respond within reasonable time limits.
3. `protocolVersion="2026-07-28"` is a strict pin and must not silently downgrade for "usability"; this guarantees shared `node_repl` does not revert to legacy persistent session/kernel semantics.
4. `protocolVersion="legacy"` must preserve byte-compatible old handshakes, without new modern headers or `_meta`.
5. Browser Use broker tokens, session registries, and workspace identity validation are unaffected by negotiation results; modern `_meta` provides only host routing context and cannot independently become authorization facts apart from private child/broker and `requireSession`.

## 6. Acceptance Cases

| ID    | Configuration/Server                           | Expectations                                                                                                                                                        |
| ----- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MVN01 | Ordinary stdio, unconfigured version, modern   | Default `auto`, negotiates `modern`, sends no legacy initialize                                                                                                     |
| MVN02 | Ordinary stdio, unconfigured version, legacy   | Sibling probe determines legacy, real child completes initialize, tools usable                                                                                      |
| MVN03 | Ordinary Streamable HTTP, unconfigured version | Default `auto`; recognized modern errors do not downgrade, legacy responses downgrade                                                                               |
| MVN04 | Any transport, explicit `legacy`               | No probe, preserves old initialize behavior                                                                                                                         |
| MVN05 | Built-in `node_repl`                           | Pins `2026-07-28`, `protocolEra=modern`, connection fails when servers do not support it; workspaces can share connections                                          |
| MVN06 | Explicit legacy / `sse`                        | Fixed legacy, produces no disposable modern probe                                                                                                                   |
| MVN07 | Auto stdio server does not respond to probe    | Probe ends within bounded budget; after fallback/total connection timeout, no residual sibling processes or derived processes                                       |
| MVN08 | Any server connects successfully               | `mcp.server.connected` simultaneously includes client identity, negotiation strategy, actual era, and exact protocol version                                        |
| MVN09 | Session/workspace isolation connections        | Connection, lease, and close logs associate via `mcpConnectionId`; stdio connections record PIDs, shared connections associate sessions through multiple lease logs |

Focused adapter/process tests prove negotiation and cleanup; Browser Use bundle smoke tests continue proving real modern stdio servers. This change does not alter conversation UI/product state and adds no conversation E2E state combinations.

Additionally add Desktop real-process E2E `packages/desktop/test/e2e/settings/mcp/mcp-dual-era-version-negotiation.test.ts`, starting modern/legacy stdio fixtures with real CLI configuration in isolated HOME and reading `mcp.server.connected` JSONL from worker-specific `PIXCODE_LOG_DIR`. This E2E must simultaneously lock down:

- Modern fixtures actually negotiate `2026-07-28` without legacy `initialize`;
- Legacy fixtures complete `initialize` through real session children after disposable probes;
- Independent fixtures with configuration files explicitly specifying `legacy` are preserved, log strategy is `legacy`, wire has only old handshakes without `server/discover`;
- Configuration strategies, eras, and exact protocol versions in logs match fixture wire records;
- After probe children exit, each active consumer retains only its own real session process; when Desktop simultaneously has settings and draft/session consumers, E2E identifies residual probes through live PIDs lacking `tools/list` on the wire, without erroneously limiting global fixture live-process counts to 1.

This case sends no provider requests; authenticity comes from the complete Electron -> Local Host -> PixCode Agent -> MCP client -> stdio server product process chain.
