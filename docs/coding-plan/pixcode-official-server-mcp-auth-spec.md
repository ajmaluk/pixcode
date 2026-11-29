# PixCode Official Server MCP Auth and Quota Status Spec

> Status: current implementation facts (2026-08-22)
>
> This document is the current factual entry for official Server MCP client auth, HTTP/stdio delivery, and quota status.
> Historical phase designs remain in the phase-1 / phase-2 documents as Decision Logs only, no longer implementation references.
>
> Official plugin commands (`consumer: "plugin-command"`) reuse the same reverse request; see the rules in
> [pixcode-official-plugin-command-auth-spec.md](pixcode-official-plugin-command-auth-spec.md).

## 1. Identity and responsibilities

- Host/service is the user-credential authority; Renderer, relay, and desktop main hold no credentials.
- The Agent requests this call's identity headers from the Host through `interaction/requestOfficialMcpAuthHeaders`.
- Settings pages use the independent `mcp-status` CLI. Before each `mcp/list` send, the Host registers the actual target workspace,
  including compatibility retries and retries after process rebuilds; management processes' cwd does not represent request workspaces.
- Only legal `mcp-server` identity-header requests on the `mcp-status` lane (omitted consumer means the same) may route by that client's
  registered workspace, without requiring it to become that workspace's chat owner. Registration is established only by Host outbound entries;
  reverse requests must not self-register; chat requests, notifications, and old runtimes' ownership validation stay unchanged.
- Control-plane authorization still validates parameters, exact workspace identity, and trusted Origins before reading credentials. Unregistered identities, invalid parameters,
  and other consumers must not borrow this exception; registrations clean up with clients on process exit, never writing to chat owner tables.
- HTTP MCP validates origins per request through adapter fetch wrappers; `server/discover`, `initialize`, notification,
  `ping`, `tools/list`, GET probe, and `tools/call` all resolve and inject current identity headers from the Host. On resolution failure, anonymous requests still send
  for authoritative server judgment by request method; user entitlement must not decide tool-catalog visibility.
- stdio MCP obtains current identity payloads in `server/discover`, `initialize`, notification, `ping`, `tools/list`, and `tools/call`
  `_meta["com.pixcode/official-mcp-auth"]`; credentials must not enter process env.
- `Authorization` carries PixCode JWTs; `X-Account-Authorization` carries the current family's MaaS JWT.
- `X-Coding-Plan-Api-Key` belongs only to server-side legacy compatibility channels; clients must not send it or allow plugins to inject it statically.

## 2. Product Scope and Wire Scope

Plan ownership and actual request headers are two semantics; inferring product connection types from wire fields is prohibited:

| Connection                          | planScope (quota ownership)     | wireScope (identity headers)    |
| ----------------------------------- | ------------------------------- | ------------------------------- |
| PixCode / account provider Personal | `PERSONAL`                      | `PERSONAL`                      |
| account provider Team               | `TEAM + organization + project` | `TEAM + organization + project` |
| PixCode Team                        | `TEAM + organization + project` | `null`                          |

PixCode Team wire behavior matches Off-Peak: it sends no `Account-Target-Type`,
`Account-Organization`, or `Account-Project`, leaving server fallback identification; but local quota ownership must stay TEAM,
or entitlement Team request scopes would misjudge as Personal and skip `/api/v1/mcp/usage`.

Old or malformed Team keys missing organization/project must not fall back to Personal. Tool calls may continue existing fallback,
but generate no precisely attributable quota scopes.

## 3. Quota and Banner

- HTTP official MCP servers validate PixCode identity and Coding Plan when requests enter routing; clients carry available identity headers uniformly for connection, discovery, and
  call requests. Signed-in without Coding Plan carries only PixCode JWTs, never MaaS JWTs,
  with servers returning protocol-layer error codes; tool-call-layer quota failures still return structured `isError=true` results.
- If HTTP adapters cannot resolve identity headers before any request send, they hand headerless requests to servers for authoritative judgment;
  `official_auth_unavailable` / `official_auth_plan_required` must not elevate to connection failures.
- `/api/v1/mcp/usage` is entitlement's optional data plane; failures only clear `mcpQuota`.
- Server `total_usage` maps to one `MCP_USAGE_LIMIT`; percentages keep the "used share" caliber.
- Quota scopes match precisely by family, Personal/Team, and organization/project.
- HTTP official MCP structured `quota_exceeded` / `coding_plan_required` may project as Composer banners;
  stdio results come from plugin processes and are not trusted UI facts.
- Banner dismissals save by `(sessionId, dismissKey)` in current renderer memory, at most 256 entries;
  never written to localStorage, Host, snapshots, or relay, with re-prompting allowed after app restarts.
- New successful calls for the same `(serverName, toolName)` overwrite old failures; new failure rowIds form new prompt instances.

## 4. Remote and auditing

- Workspace identity uses `workspaceIdentity?.trim() || workspacePath`; workspacePath serves only execution/display.
- The Host records one info entry for each `(pluginId, mcpKey, workspaceKey)`'s first identity-header issuance, with later ones at debug.
- When authorization callbacks reject at workspace-routing stages, the Host records lane, failure stage, protocol error code, and request correlation id,
  never raw requests or credentials; successful issuance logs carry lane, distinguishing chat from settings probes.
- Successful credential resolution must record MaaS JWT remaining validity at info (seconds only, never tokens): MaaS JWTs have no refresh
  chain, and after expiry servers fold upstream 401s into `coding plan is required`, making that value the client's only self-provable
  distinguishing clue; production-build debug does not persist, so info is required. Resolution volume matches official MCP request volume, requiring deduplication keyed by
  `(providerFamily, planTargetType, validity hour bucket | expired | unparsable)` — same keys
  never repeat; token changes, PERSONAL/TEAM switches, and bucket crossings (including midnight crossings) necessarily produce new keys.
- Audit sets must be bounded; same-path different SSH/WSL/Docker identities must not suppress each other.
- Host validation guarantees only that credentials flow to the current PixCode API origin; stdio identity headers entering plugin processes are a known boundary.

## 5. Acceptance invariants

- When signed out or with incomplete sign-in state, HTTP MCP control planes still request under existing anonymous-degradation semantics; signed in without Coding Plan
  must send PixCode JWTs and never MaaS JWTs, letting servers distinguish `1006` from `3101`.
- Every HTTP request and official stdio outbound protocol message re-resolves identity; signing in, upgrading, or signing out after connection takes effect on the
  next request without reconnecting.
- Anonymous or unentitled calls must not reach gateway/upstream, check or deduct quota, or write usage.
- Untrusted Origins still fail before any network request or credential read, outside anonymous-degradation scope.
- PixCode Team quota is visible, while wire headers match Off-Peak unchanged.
- Personal/Team/family/project quotas never cross-contaminate.
- Closed banners stay hidden after switching sessions/panes and returning; new failures re-display.
- Final 401s save server request ids before releasing response bodies.
- Desktop continuous and Web remote replayable delivery semantics stay unchanged.

Core cases:

| ID            | Scenario                            | Assertion                                                                                                         |
| ------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| OMCP-CALL-001 | Valid Coding Plan present           | Connection, discovery, GET probe, and `tools/call` all inject the latest identity and succeed                     |
| OMCP-CALL-002 | Signed out or no auth port          | Requests follow anonymous degradation; server unauthenticated errors record corresponding request ids             |
| OMCP-CALL-003 | Signed in without Coding Plan       | Connection requests carry PixCode JWTs without MaaS JWTs; server errors distinguish sign-in state from plan state |
| OMCP-CALL-004 | Sign in or upgrade after connection | No reconnect; the next call re-resolves identity and succeeds                                                     |
| OMCP-STDIO-01 | Official stdio signed in            | initialize, tools/list, and tools/call `_meta` all carry current identity payloads                                |

Settings-probe regression (OMCP-SETTINGS, candidate E2E, no automatic promotion): with no chat runtime / with existing chat runtimes,
current identity is obtainable; A→B→A and overlapping requests keep target ownership, with late results never overwriting current pages; unregistered workspaces,
same-path different identities, invalid parameters, other consumers, and old chat clients still reject; probe processes re-register after rebuilds;
post-sign-out refreshes never reuse old credentials; mobile `/remote` uses the same Host, with credentials entering neither phones nor relay.
