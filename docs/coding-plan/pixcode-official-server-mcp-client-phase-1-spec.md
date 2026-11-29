# PixCode Official Server MCP Client Integration (Phase 1, Historical Decision Log)

> Current implementation facts are unified in `pixcode-official-server-mcp-auth-spec.md`. This document retains phased design and decision evolution,
> no longer serving as a direct implementation reference for current auth headers, scopes, quota, or UI behavior.

> Date: 2026-08-14 (implementation completed 2026-08-15)  
> Status: implemented (client side; backend pending development, see §12)  
> Scope: PixCode client/Agent runtime; no UI changes, no official MCP backend changes, no fake capabilities submitted to formal release catalogs

## 1. Goals

Phase 1 lets PixCode load remote Streamable HTTP MCP from official Plugins and, before each actual HTTP request,
inject the current user's Coding Plan identity headers for trusted official Origins.

This phase delivers:

1. A Plugin's individual HTTP MCP may declare `pixcode_official`;
2. The `jwt_token` provider uses the current PixCode user JWT as the Bearer Token; only when the Registry has a valid
   Coding Plan Provider and a MaaS JWT is available does it attach `X-Account-Authorization`, plus `Account-Target-Type` and Team organization/project per the corresponding
   `wireScope` (full header set and identity-only exceptions in
   §6.1);
3. Only when the target Origin equals the current PixCode API origin may MCP transports obtain and inject identity headers
   (this originally required "official Plugin identity + in-Plugin MCP key + exact Origin" to simultaneously hit a host trusted mapping,
   converging in 2026-08 to Origin-only validation; reasons and residual risks in §5.1);
4. Add a test-only fake official Plugin and fake HTTP MCP server covering plugin parsing, trust judgment, and
   real request headers for MCP `initialize` / `tools/list` / `tools/call`;
5. Add or modify no UI pages, components, stores, copy, i18n, or settings.

Neither `serverId` nor `capabilityId` is in this plan. Plugin `mcpServers` keys are that Plugin's
MCP identities; runtime still uses the existing namespace `plugin:<pluginName>:<mcpKey>` to prevent cross-Plugin name collisions.

## 2. Current code facts

| Current fact                                                                                                                                                                                                                              | Code location                                                                                                                                                                                        | Phase conclusion                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP runtime config already supports `stdio`, `http`, `sse`; HTTP currently has only `headers` / `oauth`                                                                                                                                   | `apps/pixcode-cli/packages/contracts/src/interfaces/mcp.port.ts`                                                                                                                                     | Extend only HTTP config's official auth declaration; add no new MCP transports                                                                                                                                |
| Plugin loader projects `.mcp.json` MCP keys as `plugin:<pluginName>:<mcpKey>` but currently discards unknown `auth` fields                                                                                                                | `apps/pixcode-cli/packages/adapters/src/plugins/mcp.ts`                                                                                                                                              | Strictly parse `pixcode_official` at the Plugin parsing boundary while retaining host-generated provenance                                                                                                    |
| Streamable HTTP transport sends requests through `createMcpTransportFetch(...)`, with static headers entering `requestInit`                                                                                                               | `apps/pixcode-cli/packages/adapters/src/mcp/index.ts`, `network.ts`                                                                                                                                  | Sensitive identity headers must be injected by dynamic fetch wrappers, never written back to config or left long-term in `requestInit`                                                                        |
| **`http`/`sse` MCP without `oauth` fields and without static `headers` `authorization` default to `{type:"authorization_code"}`**, creating OAuth sessions, starting localhost callback servers, and handing `authProvider` to transports | `resolveAuthorizationCodeOAuthConfig` / `hasAuthorizationHeader` in `adapters/src/mcp/index.ts`; transport construction in the same file's HTTP branch                                               | `pixcode_official` must explicitly exit that default path (§6.3). This plan prohibits static `authorization` without `oauth`; without explicit disabling, official MCP necessarily falls into implicit OAuth  |
| With `authProvider` present, the SDK turns 401/403 into OAuth reauthorization flows and writes authorizationUrl into MCP record status through `onAuthorizationRequired`                                                                  | `@modelcontextprotocol/sdk` client `streamableHttp` 401/403 branches; `redirectToAuthorization` in `adapters/src/mcp/oauth.ts`; `createAuthorizationCodeOAuthOptions` in `adapters/src/mcp/index.ts` | Conflicts with the "no-UI automatic auth" goal. `pixcode_official` needs its own 401/403 semantics (§6.3), never triggering authorization URLs or browsers                                                    |
| When the SDK assembles request headers, `requestInit.headers` outranks `authProvider`-written `Authorization` and can override `mcp-session-id` / `mcp-protocol-version`                                                                  | SDK client `streamableHttp`'s `_commonHeaders()`                                                                                                                                                     | Reserved-header blacklists must cover protocol headers, and identity-header injection must happen in the final fetch wrapper (§6.3)                                                                           |
| Currently selected Coding Plan JWT, API Key, and Team organization/project already resolve into one credential snapshot                                                                                                                   | `packages/services/src/session/offPeakRuntimeModel.ts`                                                                                                                                               | **Logical reference only; neither reuse nor modify** (§6.1.1). Official MCP writes an equivalent implementation separately, avoiding Off-Peak coupling                                                        |
| Official Plugins' built-in identities, versions, and packaging roots are managed by the Bootstrap manifest                                                                                                                                | `apps/pixcode-cli/packages/bootstrap/src/app/official-plugin-definitions.ts`                                                                                                                         | That manifest **does not participate** in official MCP authorization (§5.1 removed the mapping table); Plugin-declared URLs remain untrusted, but validation basis is the runtime-resolved PixCode API origin |

This scan used current workspace static code and `rg` evidence; the current environment provides no codegraph index, so unverified
indirect reachability was not treated as product fact.

## 3. Scope and non-goals

### 3.1 In scope

- `http` / Streamable HTTP MCP;
- Per-MCP auth type declarations in official Plugins;
- Client host/service resolution of current Coding Plan identity;
- UI-free automatic auth requests/responses in the Agent protocol;
- Dynamic header injection and Origin validation in MCP HTTP transports;
- Adapter/bootstrap/service targeted tests with fake Plugins + fake HTTP MCP.

### 3.2 Out of scope

- `pixcode_official` for `stdio` and `sse` MCP;
- **Start Plan users' tool-call entitlement**. Official Server MCP tool calls remain Coding Plan-exclusive entitlement;
  Start Plan has only PixCode JWTs without usable Coding Plan Providers. API Key mode or Registries lacking valid
  Coding Plan Providers follow the same identity-only semantics: connection/discovery requests carry only PixCode JWTs, never MaaS
  JWTs, with servers distinguishing sign-in-state from plan-state errors (`1006` / `3101`).
- Official MCP backend tool implementations, billing, rate limiting, and business API design;
- `/api/v1/client/configs` rollout logic; Phase 1 only keeps existing rollout capabilities unchanged;
- UI changes to MCP settings pages, Plugin settings pages, status display, or sign-in guidance;
- New usage record or capabilities APIs (endpoints themselves are backend-implemented, see §12.3);
- Short-lived Token issuance. Phase 1 `jwt_token` uses existing user JWTs without generating new Tokens client-side;
- Shipping fake MCP with formal installers.

## 4. Plugin configuration contract

### 4.1 `.mcp.json` example

The test Plugin's configuration shape:

```json
{
  "mcpServers": {
    "fake-official-search": {
      "type": "http",
      "url": "${PIXCODE_FAKE_OFFICIAL_MCP_URL}",
      "auth": {
        "type": "pixcode_official",
        "provider": "jwt_token"
      },
      "timeoutMs": 30000
    }
  }
}
```

Field semantics:

| Field                             | Semantics                                                                                                                                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcpServers.fake-official-search` | In-Plugin MCP key; only a credential-resolution and log attribution identifier (not participating in authorization, §5.1), without redeclaring `serverId`                                                |
| `type: "http"`                    | Uses the existing Streamable HTTP MCP client                                                                                                                                                             |
| `url`                             | MCP endpoint; may keep existing Plugin template resolution, but resolved results must pass Origin validation again                                                                                       |
| `auth.type`                       | Exact value `pixcode_official` (case-sensitive); aliases or case variants like `pixcode-official_auth`, `pixcode-official`, `pixcode_official_auth` are rejected, avoiding configuration-semantics forks |
| `auth.provider`                   | Phase 1 allows only `jwt_token`; future short-lived Tokens should add providers rather than changing this value's existing semantics                                                                     |
| `timeoutMs`                       | Reuses existing MCP protocol request timeouts                                                                                                                                                            |

`auth` sits on concrete MCP definitions, not `plugin.json` top levels. One Plugin may contain multiple MCPs, each
using different URLs or auth methods; Plugin-level declarations would wrongly expand credential-injection scope.

### 4.2 Types

```ts
export interface PixCodeOfficialMcpAuthConfig {
  type: "pixcode_official";
  provider: "jwt_token";
}

export interface McpHttpServerConfig extends McpServerConfigBase {
  type: "http";
  url: string;
  headers?: Record<string, string>;
  oauth?: McpOAuthConfig;
  auth?: PixCodeOfficialMcpAuthConfig;
}
```

Constraints:

- `auth` is allowed only on `type: "http"`; on stdio/sse the Plugin loader reports
  `plugin_mcp_server_disabled` and disables that MCP;
  **Revised by Phase 2**: stdio may now also declare `pixcode_official`, with identity headers delivered through `tools/call` `_meta`,
  see `pixcode-official-server-mcp-stdio-meta-phase-2-spec.md`. `sse` is still rejected;
- Phase 1 prohibits one MCP configuring both `oauth` and `pixcode_official`; when both appear, the Plugin loader reports
  `plugin_mcp_server_disabled` and disables that MCP without priority arbitration;
- On `pixcode_official` hits, that MCP's implicit OAuth fallback must be **explicitly disabled**: pass `authProvider` as `undefined`,
  creating no OAuth sessions or localhost callback servers. Merely "not writing `oauth` fields" is insufficient,
  per §2's existing default behavior and §6.3;
- Official identity is not proven by `auth` strings alone. Plugin loaders still generate runtime provenance uncontrollable by `.mcp.json`:
  `pluginId`, original `mcpKey`, `source`; they serve log attribution and credential resolution, **but since 2026-08
  no longer participate in trust judgment** (see §5.1);
- Therefore third-party Plugins copying the same `auth` fields and pointing URLs at the PixCode API origin **can indeed obtain identity headers**.
  This is the intentionally accepted result of removing marketplace checks: credentials flow only to the real PixCode backend, with abuse rather than exfiltration as the risk,
  backstopped by server entitlement/quota validation. See §5.1 residual risk item 1.

## 5. Trust model and Origin mapping

### 5.1 Authoritative mapping

Trust judgment is implemented in `packages/shared/src/official-mcp-auth.ts`
(`isOfficialMcpOriginTrusted` / `createOfficialMcpTrustedOriginRegistry`).

**Rule (decision changed twice; current is latest)**:

```text
Target origin === current PixCode API origin (https)
```

**Why pluginId marketplace origin is no longer required (2026-08 decision change)**: that check once existed as a second
control (requiring pluginId to end with `@pixcode-plugins-official`). Two removal reasons:

1. **It made official plugins untestable before release.** Locally installed plugin ids are `official-tools@inline`
   (`plugins.dirs`) or `official-tools@<local marketplace>`, never obtaining official suffixes. And dev
   loopback switches only open http loopback, unable to save self-tests against real https endpoints. The result was "testing real backends
   requires publishing to the official marketplace first" — a deadlock;
2. **The scenarios it defended are covered by other capabilities.** Third-party plugins claiming credentials can equally carry hooks /
   commands, which are arbitrary code executing as the user, able to read the same credentials under `~/.pixcode` directly. That check was therefore never a real barrier to
   "third parties cannot obtain credentials".

**Why no per-mcpKey allowlist is maintained**: official plugins do not fully ship with app releases and can update through out-of-band channels.
Maintaining mcpKey manifests would make "MCPs added in plugin updates" wait for the next client release, creating real release
friction; and such manifests have almost no protective value against local tampering (names sit in constants, copyable verbatim). Therefore
`OfficialPluginDefinition` no longer declares `trustedMcpOrigins`, and no canonical domain table exists.

**Why domains resolve at runtime rather than hardcoding**: PixCode API origins vary by environment (production/test,
self-hosted environments); hardcoding prod domains would fail-close all non-production environments. Resolution caliber matches idle tasks
(host side via `resolveCurrentPixCodeEndpointOrigin`, including settings overrides; CLI side via
`resolveRuntimePixCodeEndpointOrigin(env)`).

**Why including that origin in trust does not expand the trust surface**: the same origin **already** receives the same credentials — idle tasks send
`authorization` + `x-coding-plan-api-key` (`offPeakServerClient`), Coding Plan reset / usage APIs send
`authorization` + `x-account-authorization`, and official MCP since 2026-08 uses exactly the latter (§6.1).
This is therefore an equivalence argument, not "official domains are trustworthy".

**Why shared rather than CLI bootstrap**: judgment has two consumers in mutually invisible packages — the MCP adapter
(before request send) and host/services (secondary validation at the identity authority boundary, depending only on `@pixcode/shared`). A single source is a hard
requirement; forked dual judgments would let one side pass and the other reject. CLI-side files only forward.

**The sole control and residual risks**:

| Control                                       | Defends against                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| Origin equality (https, no username/password) | Credentials directed to attacker servers — **the sole load-bearing item** |

With only one control left, that check must stay strict: https, reject credentialed URLs, character-equal to runtime resolution results.

Five residual risks, all known and accepted:

1. **Any plugin can declare official auth** (new risk after removing marketplace checks). Third-party plugins need only
   `auth.type = pixcode_official` with URLs pointing at the PixCode API origin for clients to inject identity headers for them.
   Credentials flow only to the real PixCode backend, **not constituting exfiltration**, but constituting abuse: consuming quota as the user and triggering side-effecting
   official APIs. Mitigation depends on servers — official MCP endpoints use `requireAuth` + `WithCodingPlan`, with servers still validating
   entitlement and quota per call;
2. Local attackers able to write official plugin cache directories can add MCPs to official plugins and obtain credential injection. Likewise
   abuse rather than exfiltration, against which per-mcpKey allowlists were already ineffective;
3. Validation constrains only "which requests we approve", not "what agents do after receiving bytes". After hosts return identity headers to
   agents, compromised agents (especially desktop-attached remotes) can repurpose them. Full resolution requires hosts sending requests on behalf, with credentials never leaving hosts — a larger design change outside this phase.
   The current design therefore positions as
   **defense in depth** (against agent-side bugs and new code bypassing wrappers), not against already-compromised agents.
   Incidentally correcting a once-wrong inference (SG-03): targetOrigin validation **cannot stop "requesters who know that origin"**
   — agents know it through `PIXCODE_BASE_URL`, and plugins can write it in configurations. Its role is only pinning credential
   **flow direction** to the PixCode origin;
4. **No user-visible authorization confirmation**. Plugins declare official auth and hosts issue identity headers with users entirely unaware. One-time confirmation
   is a tightening direction (see the end of `isOfficialMcpOriginTrusted`), a product decision not yet made;
5. **Audit granularity reaches only "first issuance"**. Hosts now record one info-level
   `official MCP Identity header parsed` (`firstIssuance: true`) per (pluginId, mcpKey, workspaceKey) at first in-process issuance, with later same-triple issuances at debug.
   This answers
   "which plugins took credentials" but not "how many times". Full info logging is message-volume log inflation,
   not done this phase.

**If tightening again later**: do not restore marketplace suffix checks (recreating the deadlock above). The correct directions are explicit dev-scenario
bypasses, or making "plugins declaring official auth" require user-visible one-time authorization confirmation.

### 5.2 Security rules

```text
Plugin MCP configuration
      |
      v
Is auth exactly pixcode_official/jwt_token? -- no --> ordinary MCP path
      | yes
      v
Is URL.origin === runtime PixCode API origin and HTTPS? -- no --> fail closed
      |                                                        (official_mcp_origin_untrusted)
      | yes
      v
Request current identity headers from host --> dynamically inject into this HTTP request
```

Judgment no longer includes "whether official marketplace plugins" or "whether (pluginId, mcpKey) hit trusted mappings";
pluginId / mcpKey still travel with requests, only for log attribution and credential-resolution attribution.

stdio forms have different judgment inputs (no URLs to validate; targetOrigin resolves client-side), see
`pixcode-official-server-mcp-stdio-meta-phase-2-spec.md` §5.

- Formal judgment allows only `https:` and rejects URL username/password;
- Unit/integration tests add `http://127.0.0.1:<ephemeral-port>` through dependency injection, and local self-tests explicitly register loopback origins through
  `PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS`; neither may open non-loopback;
- Authenticated fetch uses `redirect: "manual"`. Phase 1 fails directly on 3xx, avoiding Bearer Tokens
  carried across Origin redirects; formal endpoints should configure canonical URLs;
- Plugin static `headers` must not contain (case-insensitively) any reserved header: `authorization`,
  `x-coding-plan-api-key`, `x-account-authorization`, `account-target-type`,
  `account-organization`, `account-project`, plus protocol headers `mcp-session-id` and
  `mcp-protocol-version`; parsing disables that MCP directly without silent overriding. Protocol headers must be blacklisted per
  §2: during SDK assembly `requestInit.headers` outranks protocol headers, so static configuration can override session ids;
- Reserved-header blacklists and §6.1's actually injected header sets must share one source: constants live in `packages/shared`, jointly referenced by Plugin parsers and
  MCP adapters, changing one place when identity headers are added; §6.3.2's fetch wrapper merge point enforces again,
  not only parse-time interception;
- Logs record only `pluginId`, `mcpKey`, Origin, failure classification, HTTP status, and request/trace ids; recording
  JWTs, Coding Plan keys, full request headers, or credential fingerprints is prohibited;
- **Server request id reconciliation caliber**: clients send no `X-Request-Id` / `X-Trace-Id` (servers'
  `logx.RequestID()` generates its own, never adopting inbound values), reading back only `x-request-id` from **response headers** as the sole correlation key between client logs
  and server logs. Therefore:
  - Successful responses record at `debug` (high-frequency, and reconciliation is unnecessary on success);
  - **Any non-2xx response must record at `warn`**, with fields including `httpStatus` and `serverRequestId`. Production
    builds' logger minimum level is `Info` (`getDefaultMinLevel`), so debug-only recording means losing that id exactly on errors;
  - §6.3.3's classification errors (401 / 403 / 3xx) carry that id in messages, making it visible with MCP records' failure reasons
    rather than only in logs;
  - **In-band failures (HTTP 200 + `isError: true`, e.g. quota exhaustion) must also carry that id**. Such failures are successes to
    HTTP layers, uncovered by the non-2xx warn above; and response headers are visible only to fetch wrappers (above them
    sits the MCP SDK, yielding only JSON-RPC results). Wrappers therefore report ids to adapters through callbacks, and adapters
    correlate back to this `tools/call` by **span**: writing one `mcp.tool.call` warn and attaching
    `pixcode/officialMcpServerRequestId` to result `_meta` (never on success paths, avoiding troubleshooting fields on every call).
  - Correlation keys must be spans, not traceIds: traceIds cover whole top-level sessions, shared by multiple calls in one session,
    and correlating by them would cross-wire. Without spans (`initialize` / `tools/list` have no `_meta`, or callers
    pass no trace), that field stays **unfilled**, never backfilled with "the most recent response" — attaching the previous call's id to this
    failure is worse than none.

## 6. Auth headers and credential ownership

### 6.1 `jwt_token` request headers

For each HTTP request to trusted MCP, dynamically generate:

```http
Authorization: Bearer <current-pixcode-jwt> # Verified by server requireAuth, always sent
X-Account-Authorization: Bearer <current-family-maas-jwt> # Only valid Coding Plan Provider + MaaS JWT sent when available
Account-Target-Type: PERSONAL | TEAM # Only sent when the corresponding wire scope exists
Account-Organization: <organization-id> # Only TEAM, and exists at the same time as project
Account-Project: <project-id> # Only TEAM, and exists at the same time as organization
```

Server contract basis (verified against `pixcode-server` current code): the `WithCodingPlan` middleware reads
`X-Coding-Plan-Api-Key`, `X-Account-Authorization`, `Account-Organization`, `Account-Project`, and
`Account-Target-Type`, with JWT `Authorization` read separately by `requireAuth`. Key points:

- **`Account-Target-Type` sends only when corresponding `wireScope`s exist**, valued `PERSONAL` / `TEAM`.
  For account provider Personal/Team, wire scopes are PERSONAL/TEAM respectively; PixCode Team's wire scope is
  `null`, so that header is not sent and server fallback branches apply. Identity-only requests (Start Plan, API Key
  mode, or Registries lacking valid Coding Plan Providers) likewise omit that header; those requests carry only PixCode JWTs.
  When that header sends as TEAM, organization/project must pair; if either is missing, neither sends.
- Server `CodingPlanContext.Valid()` requires organization and project both non-empty when `TargetType=TEAM`.
  Clients therefore also obey pair atomicity: if either is missing, neither sends; sending half identity headers is judged bad request directly;
- **Credential channel (2026-08 change; this item supersedes the Phase 1 decision)**: `X-Account-Authorization` and
  `X-Coding-Plan-Api-Key` are **either-or** channels server-side (`credential := cmp.Or(Authorization, APIKey)`,
  Authorization preferred). Phase 1's decision was "keep `X-Coding-Plan-Api-Key`, send no MaaS JWT", recording the switch
  as technical debt; after backend confirmation (`middleware/coding_plan.go` now comments the API Key channel as "legacy client compatibility only;
  new integrations must use MaaS JWT headers"), official MCP with available plan credentials sends **only
  `X-Account-Authorization`**. Identity-only requests still send only PixCode JWTs. Three key points:
  - **It changes credentials, not just header names.** New headers must carry **MaaS sign-in JWTs**
    (`oauth:<family>:access_token`, the same ones as Coding Plan reset / usage APIs), with servers
    `ParseWithoutVerification`-extracting their `customer_id` and requiring consistency with the current user. Filling Coding Plan business keys
    into new headers fails parsing directly;
  - **Both headers must not send together.** JWTs win PixCode binding and quota queries, but API key ownership validation
    (`validateIdentityFromApiKey`) still runs once, and an expired or non-owned key makes whole requests 403/3101.
    This is therefore replacement, not stacking;
  - **Values carry the `Bearer ` prefix.** Servers `strings.CutPrefix(..., "Bearer ")` and accept bare tokens too;
    send in the form specified by `pixcode-server/docs/api_server_mcp.md`.
    Off-Peak and model relay still use `X-Coding-Plan-Api-Key` (different API families, different server contracts), intentionally untouched here;
- Header names are case-insensitive (servers normalize through Gin `GetHeader` `textproto`); send as written in the http block above,
  without separate case adaptation.

#### 6.1.1 Independent implementation, no Off-Peak code reuse (this phase's decision)

Official MCP credential resolution and identity-header construction are **written separately**, logically equivalent to Off-Peak but code-independent:

- **Do not reuse** `resolveOffPeakCredentials(...)`, `buildOffPeakPlanIdentityHeaders(...)`,
  `resolveSelectedOffPeakCodingPlan(...)`, or other Off-Peak functions, nor refactor them into shared helpers;
- **Do not modify** any existing exports or behavior in `packages/services/src/session/offPeakRuntimeModel.ts`,
  keeping Off-Peak paths at zero change and zero regression risk;
- New implementations should land independently (e.g. `officialMcpCredentials.ts` / `officialMcpAuthHeaders.ts` under
  `packages/services/src/official-mcp/`), with names free of Off-Peak business names.

Rationale: the two judgment rule sets are **currently consistent but expected to fork** — official MCP plan thresholds, Team support scope,
and credential channels (§6.1's `X-Account-Authorization` technical debt) may all evolve independently. Shared helpers would make either side's
adjustments require dual-impact assessment; two independent implementations' duplication cost is far below coupling cost.

The cost is two implementations of one rule set, requiring tests to guard consistency: §8.2's OMCP-021 covers the full credential-kind-to-request-header
mapping, and OMCP-025 guards Off-Peak zero regression. When the two implementations' behavior diverges, this spec's §6.1 governs,
not Off-Peak's current state.

Four Off-Peak implementation traits the new implementation must **copy semantically but encode itself**:

1. **`Account-Target-Type` currently has no producer at all**, a new capability (mapped by credential kind);
2. **`zai-team` matches Off-Peak (this phase's decision)**: Off-Peak's
   `buildOffPeakPlanIdentityHeaders` returns empty objects early on `kind !== "account-provider-team"`, so `zai-team`
   sends no organization/project — even though `resolveSelectedOffPeakCodingPlan` actually resolved both values.
   The new implementation keeps that behavior. **Consequential constraint**: server `CodingPlanContext.Valid()` requires organization/project
   both non-empty when `TargetType=TEAM`, so `zai-team` also **must not** send `Account-Target-Type: TEAM`
   (judged bad request). `zai-team` therefore sends no `Account-Target-Type`, falling into server fallback branches
   and inheriting Off-Peak's same known risk (that branch queries PERSONAL/TEAM concurrently, failing wholly if either path fails).
   §6.1's `Account-Target-Type` is therefore not unconditional: PixCode Team and all identity-only snapshots omit
   that header. Future precise PixCode Team wire-scope support can open on the official MCP side alone, without synchronized
   Off-Peak changes;
3. **Anti-race credential consistency checks must remain and cover all identity-only paths**: each round first reads the identity snapshot composed of
   `providerFamilyDomain`, selected connection fingerprints, `oauth:active_provider`, and `pixcodejwttoken`;
   before returning identity-only or full Coding Plan credentials, read again. Any field differing across reads restarts the round; two
   unstable rounds return `official_auth_unavailable`. Full-credential paths must also include the current family's MaaS JWT in the
   same round's consistency check. This blocks both cross-family mixing and same-family token rotation; JWT originals compare only in
   memory, never entering logs or error messages;
4. **Mock credentials must not default on**: Off-Peak's `resolveOffPeakCredentials` returns placeholder JWT/Keys when `PIXCODE_OFFPEAK_MOCK=1`
   without explicit `allowMockCredentials: false`. The new implementation **should not introduce that mock branch**;
   official MCP has no corresponding mock gateway, and tests replace credential sources through dependency injection. If switches are truly needed,
   they must default off with independent environment variables, never reusing `PIXCODE_OFFPEAK_MOCK`.

Start Plan plan restrictions are **explicitly encoded in the new implementation** (not inherited from Off-Peak): Start Plan selected connections
return `official_auth_plan_required` while still allowing connection/discovery requests to send identity-only PixCode JWTs. Do not reuse
Off-Peak reason strings like `start_plan_not_supported`; tool-call admission is decided by server plan validation.

Identity authentication and plan credentials are independent dimensions. When Coding Plan is selected but unentitled Providers are already Registry-filtered,
that state must be recognized **before** requiring MaaS JWTs, returning identity-only snapshots containing only PixCode JWTs; signed-in requests must not
degrade to anonymous over missing MaaS JWTs. Identity-only snapshots have `planScope` / `wireScope` both
`null` and contain no `codingPlanAuthorization`.

### 6.2 State owners

- JWT authority: the current PixCode sign-in identity in host `credentialService`;
- Coding Plan selection state, MaaS JWT, and Team context authority: current host settings, credentialService, and the same
  provider registry snapshot; business keys are not official MCP outbound credentials;
- Plugin configurations declare only "which auth is needed", never saving, generating, or refreshing credentials;
- Agent/MCP adapters consume only headers needed for one request, never writing headers to `McpServerConfig`, Session
  snapshots, Plugin caches, or logs.

Identity-header resolution must not defer until models actually issue `tools/call`: MCP must complete
`initialize` and `tools/list` before models call tools, and both requests need auth too. Resolution therefore happens **before each MCP HTTP request send**,
covering `initialize`, `tools/list`, `tools/call`, and later protocol requests.

#### 6.2.1 In-flight deduplication allowed, time-dimension caching prohibited

Per-request resolution is not cheap: one resolution includes cross-process round trips, two settings reads (before/after fingerprint comparison against connection switches
during reads), one provider registry snapshot, and re-resolution on fingerprint mismatch. MCP call frequency is
once per protocol request — one agent loop calling N tools consecutively means N resolutions, all on user-waiting critical paths.

Phase 1 therefore allows and only allows **in-flight deduplication**:

- When one resolution is already in progress, later requests reuse the same pending Promise without re-initiating;
- That Promise is **discarded immediately** after settling, with the next request fully re-resolving;
- No time-dimension caching of any kind (no N-second caching, no per-Plugin/connection residency, no persistence-layer writes).

Safety is unchanged: only truly concurrent requests share results, and concurrent requests should see one credential snapshot anyway; no request ever
reads replaced old credentials. This differs from "cache for some seconds", which has expiry windows and is explicitly not adopted this phase.

The deduplication criterion is singular: whether a resolution is currently in progress. Scope is **host-global**, never bucketed by `pluginId` /
`mcpKey` / `targetOrigin` / workspace — credentials are host-level global state (§7.1), and same-moment requests from different Plugins,
MCPs, and workspaces should receive one credential set. Dimensional bucketing only weakens deduplication without improving isolation.

### 6.3 OAuth isolation and `pixcode_official`'s own auth-failure semantics

`pixcode_official` and MCP OAuth are mutually exclusive auth paths. Official auth failures are **user identity/plan problems**
resolvable only through PixCode's own sign-in and Coding Plan selection, never through target MCP OAuth authorization; handing 401s
to OAuth would wrongly present "sign in to PixCode again" as "authorize this MCP".

#### 6.3.1 Implicit OAuth fallback must be disabled

Per §2, `http`/`sse` MCP missing `oauth` fields **defaults** to `{type:"authorization_code"}`,
whose sole escape is static `headers` containing `authorization` — which §5.2 prohibits. This plan therefore
adds a front short-circuit at OAuth configuration resolution:

```text
resolveAuthorizationCodeOAuthConfig(config):
  if auth?.type === "pixcode_official" -> return undefined   # new, before all existing branches
  ...existing branches unchanged
```

Resulting hard requirements:

- `authProvider` must be `undefined`; create no OAuth sessions or localhost callback servers;
- Write no `authorization` fields to MCP record status, call no `onAuthorizationRequired`,
  and call no `openAuthorizationUrl`;
- Ordinary MCP and explicit `oauth` MCP existing default behavior stays fully unchanged — this short-circuit applies only to `pixcode_official`.

#### 6.3.2 Identity-header injection must be the final leg with overwrite semantics

Identity headers inject only inside the `fetch` handed to transports (the wrapper around `createMcpTransportFetch(...)`),
the sole exit after SDK assembly of `_commonHeaders()` and `requestInit`.

- Use **overwrite** semantics (`set`) for each §6.1 identity header, prohibiting `append` and "fill only if missing". `append` produces
  comma-joined multi-value `Authorization`, and "fill only if missing" lets unexpected existing values survive;
- Wrappers must not modify `mcp-session-id` or `mcp-protocol-version`, nor delete SDK-set
  `accept` / `content-type`.

#### 6.3.3 Failure classification and response handling

`pixcode_official` MCP requests follow the table below; missing credentials must not fall back to OAuth or guess credentials from environment variables:

> This table applies to `type:"http"`. stdio failure semantics are **intentionally different** (delivering `{ok:false, reason}` rather than
> marking failed, because plugins without headers never call official endpoints, so no anonymous requests exist), see
> `pixcode-official-server-mcp-stdio-meta-phase-2-spec.md` §6.3.

| Situation                                                                                                                | Classification                   | Behavior                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Host auth port unavailable (e.g. standalone CLI)                                                                         | `official_auth_unavailable`      | Connection marked failed, no requests sent                                                                                                |
| Not signed in, or no currently selected provider family / connection                                                     | `official_auth_unavailable`      | Connection marked failed, no requests sent                                                                                                |
| Signed in but holding Start Plan, API Key mode, or the currently selected Coding Plan Provider removed from the Registry | `official_auth_plan_required`    | Connection/discovery requests send only PixCode JWTs, never MaaS JWTs or scope headers; tool-call plan entitlement is still server-judged |
| Origin/provenance validation failure (adapter-local validation)                                                          | `official_mcp_origin_untrusted`  | Connection marked failed, network request count 0                                                                                         |
| Host-side secondary Origin validation mismatch                                                                           | `official_mcp_origin_untrusted`  | Host rejects before reading credentials, `resolveHeaders` zero calls; agent side marked failed                                            |
| Backend 401                                                                                                              | `official_auth_rejected`         | Retry once per rules below; still 401 marks failed                                                                                        |
| Backend 403                                                                                                              | `official_auth_forbidden`        | No retry, marked failed. 403 means valid identity without permission/plan sufficiency; re-fetching the same credentials changes nothing   |
| Backend 3xx                                                                                                              | `official_auth_redirect_blocked` | No following, marked failed (§5.2 `redirect: "manual"`)                                                                                   |

`official_auth_plan_required` must be an independent classification, never reusing Off-Peak
`start_plan_not_supported`-style reasons or merging into `official_auth_unavailable` — the latter means "environment/sign-in
state missing", the former "plan tier unmet", with different follow-up actions (sign in again vs upgrade plans) requiring distinguishable
record status and logs. In Phase 1 both present to users only as that MCP being failed, without guidance prompts.

401 retry rules (the sole permitted retry path):

- Re-resolve identity headers and retry, **at most once**, unconditionally (without comparing credential changes);
- Still 401 after retry → marked failed, classification `official_auth_rejected`; the retry hard cap is 1, with no spin possible;
- That retry targets only `pixcode_official`, without changing ordinary MCP and OAuth MCP existing 401 behavior.

Why unconditional retries without "retry only if credentials changed" judgment: identity headers resolve per request (§6.2), so at 401 time credentials were obtained milliseconds
earlier, and the only self-healing retry case is the narrow race "credentials refreshed right after request send". Introducing cross-process credential-change
detection for that is not worthwhile; persistently-401 connections mark failed at `initialize` anyway, so unconditional retries cost only one extra request per
connection attempt.

Those classifications enter only MCP record status and logs (log fields constrained by §5.2). Phase 1 pops **no**
sign-in guidance, authorization prompts, or other UI for them; `packages/ui` stays at zero changes. User-visible presentation is that MCP being failed,
consistent with existing failure-state rendering.

#### 6.3.4 Phase 1 does not enable GET SSE streams

`pixcode_official` MCP does **not enable** the SDK's GET `text/event-stream` server push streams.

Reason: that stream's request headers compute once at stream open, after which connections hang long-term with no "next request" for re-injection.
If enabled, §11's "no old-header reuse after switching sign-in identity or Coding Plan connection" cannot hold for that stream,
leaving a long connection holding expired credentials.

Implementation and backend agreement (verified against actual SDK behavior):

- That GET stream does **not** open at `start()`. The SDK trigger is: after clients send
  `notifications/initialized`, **if servers return 202 Accepted for that notification**, the SDK opens GET streams;
  the other two triggers (`send` with `resumptionToken`, public `resumeStream(...)`) are never called by this plan;
- "Not enabling" therefore lands as: servers return **any non-2xx** for that endpoint's GET, which the SDK treats as "server does not support
  push streams", returning normally without retries or errors. Clients issue exactly one GET probe (carrying normal identity headers), an acceptable
  fixed cost;
- Measured current state: go-sdk `StreamableHTTPOptions{Stateless: true}` documentation declares GET/DELETE return 405, but
  gin registers only POST for that path (`router.go`), so GET never reaches handlers and actually returns **404**. Equivalent for SDK behavior,
  requiring no backend changes;
- Optional hardening: fetch wrappers may locally short-circuit GET requests to that Origin and synthesize 405 responses, sending not even probes.
  Phase 1 does not require it, but adoption must guarantee handling paths identical to real 405s;
- Phase 1 official MCP therefore has only client→server request/response semantics, without server→client proactive push.

Enabling push streams later requires three things together, not merely servers supporting GET: server GET SSE with `id:` events
(otherwise `Last-Event-ID` recovery is nominal and stream breaks lose events), client credential-change detection and stream-switching mechanisms,
and `reconnectionOptions` tuning (SDK default `maxRetries: 2` is low for long connections). Server event `id:` values
are best done in backends' first versions — retrofitting is a protocol-layer change costlier than client-side work.

## 7. Client implementation boundaries

### 7.1 New port

MCP adapters do not depend directly on `packages/services`, consuming identity headers through dependency injection:

```ts
type OfficialMcpAuthFailureReason = "official_auth_unavailable" | "official_auth_plan_required";

type OfficialMcpAuthHeadersResult =
  | { ok: true; headers: Record<string, string> }
  | { ok: false; reason: OfficialMcpAuthFailureReason };

interface OfficialMcpAuthHeadersPort {
  resolveHeaders(input: {
    pluginId: string;
    mcpKey: string;
    targetOrigin: string;
    workspaceIdentity?: string;
    workspacePath?: string;
    signal?: AbortSignal;
  }): Promise<OfficialMcpAuthHeadersResult>;
}
```

Contract key points:

- **Failures return values rather than throwing**, returning §6.3.3 classifications; adapters must not parse failure reasons from error text.
  Network-layer errors (401/403/3xx) are outside that port's responsibilities, classified by adapters after responses arrive;
- `workspaceIdentity` / `workspacePath` serve **only request context and auditing, never credential selection**. Credential authority is
  host-global sign-in identity and app settings, without per-workspace isolation — do not implement per-workspace identity from them.
  They also **do not route**: responses return through `client.respond(request.id, ...)` to the initiating stdio connection,
  with routing decided by connections themselves. But ports must still obey the repository convention
  `workspaceKey = workspaceIdentity?.trim() || workspacePath` and pass identity through completely (CR review CR-01),
  or same-path different-identity remote workspaces become indistinguishable in audit contexts.
  **Remaining gap**: CLI agent processes currently have no workspaceIdentity source
  (`RunPixCodeProtocolAgentOptions` has only cwd/env/…, with no corresponding environment variables), so that field effectively degrades to
  workspacePath. Ports guarantee "identity passes through correctly when obtained", not
  "identity always exists";
  real remote identity for auditing requires passing identity to agents at spawn or protocol layers, outside this phase;
- `pluginId` / `mcpKey` / `targetOrigin` serve **host-side secondary validation** and logs, never credential selection.
  That validation is implemented host-side (CR review CR-01): `pixcodeAgentService` handlers validate triples with the same shared registry **before** calling credential resolution,
  returning `official_mcp_origin_untrusted` on misses without calling `resolveHeaders`, so no credentials enter memory.
  Missing validators reject uniformly (fail closed), never degrading to "schema validation only, then issue credentials".

  **Why adapters alone are insufficient**: adapter fetch wrappers run inside agent processes, while hosts are
  identity authorities. In desktop-attached remote scenarios, agents run remotely while hosts hold local user identity; with only
  adapter validation, remote runtimes could obtain local JWTs and Coding Plan keys merely by issuing that RPC; broken or bypassed agent-side
  wrappers would have no backstop either — letting the reviewed party act as reviewer.

  Note the dev switch `PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS` must take effect **simultaneously** on hosts
  (`node.ts` assembly passes `env`), or local self-tests get unilaterally rejected by hosts.

Responsibility separation:

1. Plugin loader: strictly parse `auth`, attaching host-generated official provenance;
2. Bootstrap: construct trusted Origin registries from `OFFICIAL_PLUGIN_DEFINITIONS` and inject them into MCP adapters;
3. MCP adapter: validate provenance/Origin first in dynamic fetch, then call `OfficialMcpAuthHeadersPort`;
4. MCP adapter: on `pixcode_official` hits, short-circuit OAuth configuration resolution with `authProvider` as `undefined`, classifying 401/403/3xx itself per
   §6.3.3;
5. Host/service: resolve current identity and Coding Plan credentials, returning conditional headers (independent implementation, no mock branches, see
   §6.1.1);
6. MCP adapter: merge non-reserved static headers with dynamic identity headers under overwrite semantics, then send requests (§6.3.2).

### 7.2 Agent protocol

Desktop-launched Agent processes cannot become user identity authorities themselves. Add one strict-schema internal request:

```text
interaction/requestOfficialMcpAuthHeaders
```

Naming and categorization have ready precedent: `interaction/requestProviderRuntimeHeaders` is likewise Agent-initiated, host-auto-
responded, UI-free header requesting. The `interaction/` prefix therefore does not equal "needs user interaction", and this request follows
that convention without new namespaces.

Requests carry only non-sensitive context:

```json
{
  "requestId": "mcp-auth-...",
  "workspace": {
    "workspacePath": "/repo",
    "workspaceIdentity": "optional-remote-identity"
  },
  "pluginId": "pixcode-tools@pixcode-plugins-official",
  "mcpKey": "image-search",
  "targetOrigin": "https://mcp.pixcode.example"
}
```

Responses travel only on existing private stdio/remote host attachment paths. Success:

```json
{
  "ok": true,
  "headers": {
    "Authorization": "Bearer <jwt>",
    "X-Account-Authorization": "Bearer <maas-jwt>",
    "Account-Target-Type": "TEAM",
    "Account-Organization": "<org-id>",
    "Account-Project": "<project-id>"
  }
}
```

Failure:

```json
{ "ok": false, "reason": "official_auth_plan_required" }
```

Schemas use `.strict()` (consistent with existing protocols), with `reason` as §6.3.3 enums rather than free text. Responses contain **no**
`errorMessage`: failure reasons must be enumerable, avoiding caller text-based branching.

Protocol schemas live in `packages/shared/src/pixcode-protocol/index.ts`. On host receipt, services auto-resolve and
respond without renderer events or React controllers.

Standalone CLI without usable host auth ports must fail in Phase 1 with `official_auth_unavailable`, never
falling back to unauthenticated requests or scanning environment variables to guess credentials. Standalone CLI local Coding Plan identity resolvers
are later independent scope.

### 7.3 Request timing

```text
User            PixCode host/service        Agent + Plugin loader       HTTP MCP backend
 |                      |                           |                         |
 | start/resume task    |                           |                         |
 |--------------------->| create/reuse Agent        |                         |
 |                      |-------------------------->| load official Plugin    |
 |                      |                           | parse per-MCP auth       |
 |                      |                           | verify official provenance
 |                      |                           | verify exact Origin      |
 |                      |                           |                         |
 |                      |<--------------------------| request auth headers    |
 |                      | resolve one credential snapshot                     |
 |                      | PixCode JWT + conditional plan headers (MaaS JWT / wire scope)     |
 |                      |-------------------------->| private response         |
 |                      |                           | inject headers           |
 |                      |                           |------------------------>|
 |                      |                           | initialize / tools/list  |
 |                      |                           |<------------------------|
 | model selects tool   |                           |                         |
 |------------------------------------------------->| resolve headers again   |
 |                      |<--------------------------|                         |
 |                      |-------------------------->|                         |
 |                      |                           | tools/call + headers     |
 |                      |                           |------------------------>|
 |                      |                           |<------------------------|
 |<--------------------------------------------------------------------------|
```

### 7.4 Local / remote / web boundaries

- Desktop local: requests complete through the current window-scoped Local Host and its Agent stdio path;
- Desktop-attached SSH/WSL/Docker: keep reusing existing Remote Hosts and
  `workspaceIdentity` / `remoteSessionId` routing without new Agent runtimes for MCP; identity headers respond only to the initiating
  paired Agent client;
- Mobile `/remote`: reuses only desktop shared-host attachments' existing Agent/MCP runtimes; relay and
  desktop main save no JWTs, Coding Plan keys, or MCP session state;
- Desktop `continuous` and mobile `replayable` conversation delivery semantics stay unchanged. Official MCP auth is network
  transport capability, adding no conversation snapshot/queue state.

Remote Agents briefly hold this request's headers in-process, necessary for remote HTTP MCP execution; headers must not
enter runtime config, persistence, or logs. Implementation must add desktop-attached remote targeted protocol tests; when real remote environments cannot be established,
validation records must explicitly list them as pending, never claiming local tests as remote verification.

## 8. Fake Plugin and test design

### 8.1 Directory and identity

Fake Plugins use test fixtures, excluded from `OFFICIAL_PLUGIN_DEFINITIONS`, SEA assets, Desktop bundles, and
remote prebuild manifests. Suggested directory:

```text
apps/pixcode-cli/packages/bootstrap/tests/fixtures/pixcode-official-http-mcp/
  .pixcode-plugin/plugin.json
  .mcp.json
```

Tests inject that root through `officialPluginRoots` and inject test-only loopback
Origins through adapter options. Fake HTTP MCP servers listen on `127.0.0.1` random ports, avoiding fixed-port conflicts.

### 8.2 Case Planning

| Case ID  | Setup                                                                                                     | Action                            | Assertions                                                                                                                                                                                 | Evidence layer           |
| -------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| OMCP-001 | Official fixture + legal auth                                                                             | Parse Plugin                      | Runtime name is `plugin:<name>:fake-official-search`; auth/provenance retained                                                                                                             | Adapter unit             |
| OMCP-002 | Inline/third-party Plugin copies the same auth                                                            | Parse/connect                     | No identity-header requests, MCP fails closed                                                                                                                                              | Adapter unit             |
| OMCP-003 | Official identity, but URL Origin mismatches mappings                                                     | Connect                           | `official_mcp_origin_untrusted`; network request count 0                                                                                                                                   | Adapter unit             |
| OMCP-004 | Official identity + exact loopback Origin                                                                 | initialize/list/call              | Fake server receives the current PixCode JWT on all three request kinds; with valid plan credentials, also MaaS JWTs and corresponding wire scopes                                         | Adapter HTTP integration |
| OMCP-005 | Complete account provider Team snapshot                                                                   | Send MCP requests                 | organization/project appear as a pair                                                                                                                                                      | Services + integration   |
| OMCP-006 | Team snapshot missing either field                                                                        | Send MCP requests                 | Neither Team header exists                                                                                                                                                                 | Services unit            |
| OMCP-007 | Plugin static headers override any reserved header                                                        | Parse                             | MCP disabled with clear diagnostics                                                                                                                                                        | Plugin unit              |
| OMCP-008 | Backend returns 3xx                                                                                       | Request                           | No redirect following; target Origins receive no credentials                                                                                                                               | Adapter HTTP integration |
| OMCP-009 | JWT/plan credentials/host auth port missing                                                               | Connect                           | Identity-only scenarios send only PixCode JWTs; unavailable host auth ports yield failed status; logs contain no secrets                                                                   | Adapter/Bootstrap unit   |
| OMCP-010 | Same Plugin, two MCPs, different key/origin                                                               | Connect separately                | Each authorizes by mapping, without shared or cross-used identity                                                                                                                          | Bootstrap integration    |
| OMCP-011 | Desktop-attached remote workspace identity (same `workspacePath` as local, different `workspaceIdentity`) | Request auth                      | Responses return only to the initiating Agent client and its request id; same-path local clients have zero calls; interleaved requests do not cross                                        | Services protocol unit   |
| OMCP-012 | MCP connection pools reused by multiple sessions                                                          | Concurrent requests               | Each HTTP request uses credential snapshots resolved at that moment, without solidifying the first session's secret into config                                                            | Adapter pool unit        |
| OMCP-013 | Official fixture + `pixcode_official`, no `oauth` fields, no static `authorization`                       | Establish connections             | `authProvider` is `undefined`; no OAuth sessions created; no localhost callback ports listened on                                                                                          | Adapter unit             |
| OMCP-014 | Same, fake server returns 401 for all requests                                                            | initialize                        | Classification `official_auth_rejected` with failed status; `onAuthorizationRequired` / `openAuthorizationUrl` zero calls; record status has no `authorization` fields; no browsers opened | Adapter HTTP integration |
| OMCP-015 | Same, fake server returns 403                                                                             | initialize                        | Classification `official_auth_forbidden`; request count exactly 1 (no retry)                                                                                                               | Adapter HTTP integration |
| OMCP-016 | First 401, re-resolved second 200                                                                         | initialize                        | Exactly 1 retry, eventual success; second requests carry re-resolved credentials                                                                                                           | Adapter HTTP integration |
| OMCP-017 | Persistent 401                                                                                            | initialize                        | Exactly 1 retry then failed; request count exactly 2, no further continuation                                                                                                              | Adapter HTTP integration |
| OMCP-018 | `pixcode_official` and `oauth` configured together                                                        | Parse Plugin                      | `plugin_mcp_server_disabled` and disabled, without priority arbitration                                                                                                                    | Plugin unit              |
| OMCP-019 | Ordinary HTTP MCP (no `auth`, no `oauth`, no static `authorization`)                                      | Establish connections             | Existing authorization_code fallback behavior remains, regression unaffected by official short-circuits                                                                                    | Adapter unit             |
| OMCP-020 | Static `headers` override `account-target-type` or `mcp-session-id`                                       | Parse                             | MCP disabled with clear diagnostics                                                                                                                                                        | Plugin unit              |
| OMCP-021 | Personal / account provider Team / PixCode Team credential kinds                                          | Send MCP requests                 | Wire scopes are `PERSONAL` / `TEAM` / `null` respectively; organization/project pair only on `TEAM`                                                                                        | Services unit            |
| OMCP-022 | `Authorization` already exists before identity-header injection                                           | Send MCP requests                 | Final requests have exactly one `Authorization`, valued as the current JWT (overwrite, not append)                                                                                         | Adapter unit             |
| OMCP-023 | Signed in, but selected connection is Start Plan                                                          | Establish connections             | Only PixCode JWTs send, never MaaS JWTs; server-returned sign-in/plan error classifications recorded                                                                                       | Services + Adapter unit  |
| OMCP-024 | `PIXCODE_OFFPEAK_MOCK=1`                                                                                  | Send MCP requests                 | Official MCP unaffected by that variable (new implementation has no such branch), sending no placeholder credentials                                                                       | Services unit            |
| OMCP-025 | Before/after full official MCP case execution                                                             | Run existing Off-Peak test suites | Off-Peak behavior zero-change, tests all green (validating §6.1.1 isolation)                                                                                                               | Services regression      |
| OMCP-026 | N MCP requests initiated concurrently                                                                     | Concurrent                        | Underlying credential resolution executes exactly once (in-flight deduplication effective); N requests receive one header set                                                              | Services unit            |
| OMCP-027 | Send requests after one resolution settles                                                                | Two sequential                    | Second fully re-resolves (no time-dimension caching); after Coding Plan connection switches, second receives new headers                                                                   | Services unit            |

This phase has no UI behavior, adding no WebdriverIO/UI E2E and modifying no conversation session case catalogs or coverage
matrices. Core evidence belongs in contracts schema, Plugin parser, MCP adapter, Bootstrap, and services protocol
unit/integration tests.

## 9. Impact Brief

### 9.1 must-inspect

| Relationship           | Change surface                                                                                                                              | Reason                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configuration contract | `contracts/interfaces/mcp.port.ts`, Plugin MCP parser                                                                                       | `auth` must enter runtime from file configuration, HTTP only                                                                                                       |
| Request exit           | `adapters/src/mcp/index.ts`, `network.ts`                                                                                                   | All Streamable HTTP MCP requests must dynamically inject and validate redirects at the sole exit                                                                   |
| OAuth isolation        | `resolveAuthorizationCodeOAuthConfig` and `createAuthorizationCodeOAuthOptions` in `adapters/src/mcp/index.ts`, `adapters/src/mcp/oauth.ts` | `pixcode_official` must short-circuit implicit authorization_code fallback and handle 401/403 itself; ordinary MCP existing fallback behavior must stay unaffected |
| Official identity      | `bootstrap/official-plugin-definitions.ts`, Plugin discovery                                                                                | Origin mappings and bundled official provenance are authorization prerequisites                                                                                    |
| Identity authority     | New official MCP credential resolver (e.g. `services/official-mcp/`), services assembly                                                     | JWT, Plan key, and Team context must come from one current snapshot; independent of Off-Peak implementation (§6.1.1)                                               |
| Off-Peak isolation     | `services/session/offPeakRuntimeModel.ts` and its callers                                                                                   | This phase is **read-only reference**; exports, signatures, and behavior must not change; existing Off-Peak tests must stay all green                              |
| Cross-process protocol | Shared pixcode protocol, bootstrap protocol server, pixcodeAgentService                                                                     | Agents hold no identity authority, and implementation must not depend on UI responses                                                                              |
| Pool isolation         | MCP connection pools                                                                                                                        | Shared connections must not solidify or cross first session/workspace credentials to later requests                                                                |

### 9.2 should-inspect

- `mcp/list` control planes and session runtimes share adapters; missing official auth should yield consistent failed states in both,
  never anonymous settings probes with authenticated session runtimes;
- Plugin caches/official roots are locally file-modifiable, so only Bootstrap hardcoded Origin mappings can serve as endpoint
  trust facts;
- HTTP proxies, custom CAs, and No Proxy keep working through `createMcpTransportFetch`; official auth wrappers may only wrap
  it, never bypass existing network policies.

### 9.3 invariant-only

- Do not modify `packages/ui`;
- Do not modify any existing Off-Peak code paths (`offPeakRuntimeModel.ts`, etc.); official MCP is an independent implementation (§6.1.1);
- Do not change ordinary HTTP/SSE MCP headers/OAuth behavior;
- Do not change stdio MCP, `node_repl`, MCP version negotiation, or tool `_meta`;
- Do not sink auth state into relay, desktop main, conversation snapshots, or session persistence;
- Add no `serverId` / `capabilityId`, and infer no official identity from URL paths, tool names, or model output.

### 9.4 Suggested feature graph delta

When implementation begins later, `capability.pixcode-official-server-mcp-auth` may be added, relating:

```text
official Plugin definition
  -> plugin MCP parser
  -> trusted Origin registry
  -> MCP HTTP transport
  -> host Coding Plan credential resolver
  -> private Agent protocol bridge
```

This pass writes only the spec, without directly modifying the feature graph.

## 10. Implementation order

Tests first is mandatory:

1. Add contracts/parser failure and success tests first;
2. Then trusted Origin, reserved header, and redirect adapter tests;
3. Then OAuth short-circuit and 401/403/3xx classification adapter tests (OMCP-013 ~ OMCP-019, OMCP-022);
4. Then host Coding Plan header resolver and Agent protocol tests (including `Account-Target-Type` and
   mock isolation, OMCP-021 / OMCP-024 / OMCP-025);
5. Then add fake Plugin + fake HTTP MCP integration tests;
6. Finally implement contracts, parser, Bootstrap registry, protocol bridge, service resolver, and dynamic fetch;
7. After targeted tests, run `pnpm typecheck` and `pnpm lint`.

## 11. Acceptance criteria

- Official Plugins' HTTP MCP can enable `pixcode_official/jwt_token` through per-MCP `auth` declarations in
  `.mcp.json`;
- Correct official identity with wrong Origins, correct Origins with third-party Plugins, copied auth fields, and cross-Origin redirects
  — none of the four sends any sensitive headers;
- MCP `initialize`, `tools/list`, and `tools/call` all carry current PixCode JWTs (`Authorization`); only when
  Registries hold valid Coding Plan Providers and current families' MaaS JWTs are available do they carry
  `X-Account-Authorization`, and only with corresponding `wireScope`s do they carry `Account-Target-Type`.
  On `TEAM` wire scopes, organization/project must pair;
- `pixcode_official` MCP creates no OAuth sessions, occupies no localhost callback ports, and has `authProvider` as
  `undefined`; backend 401/403 classify as failed per §6.3.3, with `onAuthorizationRequired` /
  `openAuthorizationUrl` at zero calls and record status free of `authorization` fields;
- 401 retries at most once; persistent 401 request counts are exactly 2 with no continuation;
- Start Plan, API Key mode, and Registry-lacking-valid-Coding-Plan-Provider official MCP classify as
  `official_auth_plan_required`, with `initialize` / `tools/list` / `tools/call` connection and discovery requests sending only
  PixCode JWTs (never MaaS JWTs or target/scope headers), distinguishable from `official_auth_unavailable`;
- After sign-in identity or Coding Plan connection switches, later requests never reuse old headers;
- Fake Plugins exist only in test fixtures, never entering formal bundled assets;
- Ordinary MCP, OAuth MCP, stdio MCP, and existing proxy/CA behavior regressions pass, with implicit authorization_code fallback unchanged for
  non-`pixcode_official` MCP;
- No `packages/ui` changes whatsoever;
- `pnpm typecheck` and `pnpm lint` pass.

## 12. Backend interface agreement

Backend implementation is outside this phase (developed separately later). This section fixes **what clients will definitely send** and **how responses are interpreted**,
letting backends implement accordingly without client rework. Client-side implementation per this section can proceed unblocked.

### 12.1 Requests clients send (settled)

For each HTTP request to each trusted official MCP:

| Header                    | Value                                      | Condition                                                                                                                           |
| ------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `Authorization`           | `Bearer <pixcode-jwt>`                     | Always                                                                                                                              |
| `X-Account-Authorization` | `Bearer <current family MaaS sign-in JWT>` | Only when Registries hold valid Coding Plan Providers and MaaS JWTs are available (replacing `X-Coding-Plan-Api-Key` since 2026-08) |
| `Account-Target-Type`     | `PERSONAL` \| `TEAM`                       | Only when corresponding wire scopes exist; omitted without scopes                                                                   |
| `Account-Organization`    | organizationId                             | `TEAM` only, paired with project                                                                                                    |
| `Account-Project`         | projectId                                  | `TEAM` only, paired with organization                                                                                               |

Existing unified source headers (`User-Agent`, `X-Platform`, etc.) also travel, with semantics matching other PixCode business APIs and no new
fields. **Chain-id exception**: `X-Request-Id` / `X-Trace-Id` are not sent, only read back from response headers; reasons and caliber in §5.2's
final item. Transport is Streamable HTTP MCP protocol, with bodies generated by the MCP SDK.

Credential channels switched in 2026-08: when the table conditions hold, clients send only `X-Account-Authorization` (MaaS sign-in
JWTs), **no longer sending** `X-Coding-Plan-Api-Key`; identity-only requests send only `Authorization`. Reasons and
"why both headers must not send" are in §6.1.
Phase 1's open item "pending backend confirmation on whether MaaS JWT channels are mandatory" closes here.

### 12.2 How clients interpret responses (settled)

Backends need only keep semantics within the table below; clients depend on no concrete business-code copy:

| Response                                       | Client behavior                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 2xx                                            | Process MCP protocol responses normally                                                                                              |
| 401                                            | Invalid/expired credentials. Re-resolve and retry at most once per §6.3.3, then failed. **Never** triggers OAuth authorization flows |
| 403                                            | Valid identity without permission/plan sufficiency. No retry, direct failed                                                          |
| 3xx                                            | No following (`redirect: "manual"`), direct failed. Formal endpoints must configure canonical URLs, avoiding reliance on             |
| trailing-slash or case-normalization redirects |
| 405 (GET streams)                              | Treated as "server push streams unsupported", a normal case without errors                                                           |

Backends therefore **should not** rely on `WWW-Authenticate` to trigger client OAuth discovery — official MCP paths explicitly disable that
capability (§6.3.1). Express auth failures with 401/403.

Client-side request constraints, for backend traffic-character awareness: official MCP is Coding Plan-exclusive entitlement (§3.2). Start Plan
users and users without Coding Plan connections may still reach backends at connection/discovery stages, carrying only non-empty PixCode JWTs without
`X-Account-Authorization`; selections still pointing at Coding Plan with unentitled Providers removed from Registries follow the
same rule. Backends should distinguish signed-in from signed-out accordingly and execute their own plan validation. Client judgment rests on "selected connection
form + whether current Registries still hold usable Providers", not MaaS JWT or business-key existence; only when Registries
hold valid Coding Plan Providers does missing MaaS JWT mean incomplete sign-in state (since 2026-08, business keys are no longer
credentials or thresholds).

### 12.3 Values backends/release sides must provide

Confirmed (`pixcode-server`, measured 2026-08):

1. **Endpoints and routes**: `POST /api/v1/mcp/server/:mcp_group` (`internal/interfaces/web/router.go`).
   Two hard constraints: `:mcp_group` is **required** (bare `/api/v1/mcp/server/` returns 404), and **trailing slashes are prohibited**
   (`…/image_search/` returns 307, which client `redirect: "manual"` judges as
   `official_auth_redirect_blocked`, with error reasons unrelated to true causes);
2. **Auth middleware**: **reuses** `requireAuth` + `WithCodingPlan`, consistent with off-peak, with §6.1's 5-header
   contract holding;
3. **Group manifest**: currently only `image_search` (`MCPGroupTools` in `internal/domain/servermcp/service.go`),
   exposing tool `search_image`. Each group is an independent endpoint, corresponding client-side to independent MCP entries;
4. **No sessions**: handlers use `StreamableHTTPOptions{Stateless: true}`, **issuing no**
   `Mcp-Session-Id`. Empty session ids under real endpoints are therefore expected; only fake servers issue them.

Still pending backend confirmation:

1. ~~§12.1's closing `X-Account-Authorization` tradeoff~~ — **closed (2026-08)**: backends confirmed API Key
   channels as legacy compatibility only, with official MCP sending only `X-Account-Authorization` + MaaS sign-in JWTs when plan credentials are available
   (§6.1); identity-only requests send only `Authorization`;
2. Notification mechanisms for new group launches — one endpoint per group means new groups still require `.mcp.json` changes,
   in tension with the "zero-change new official MCP" goal (see deployment constraints below).

Canonical HTTPS Origins are **no longer pending lock items**: official MCP must share the PixCode API origin, resolved client-side at runtime
(§5.1). If backends deploy official MCP to independent domains, explicit manifests and release friction return —
a deployment constraint requiring advance alignment.

While those remain unsettled, clients can complete fake fixtures and all dependency-injection tests (local self-tests via loopback dev switches).

## 13. Implementation placement

The client side is implemented per this spec. File-to-responsibility mapping:

| Responsibility                                                                                 | File                                                                                                                       |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Header sets / reserved-header blacklists (dual-side single source, §5.2)                       | `packages/shared/src/official-mcp-auth.ts`                                                                                 |
| Agent protocol schema (§7.2)                                                                   | `packages/shared/src/pixcode-protocol/index.ts`                                                                            |
| Credential resolution + identity-header construction + in-flight deduplication (§6.1 / §6.2.1) | `packages/services/src/official-mcp/officialMcpCredentials.ts`                                                             |
| Host-side reverse-request handling (§7.2)                                                      | `packages/services/src/pixcode-agent/pixcodeAgentService.ts`                                                               |
| Assembly (host as sole identity authority)                                                     | `packages/services/src/node.ts`                                                                                            |
| Configuration contracts and port types (§4.2 / §7.1)                                           | `apps/pixcode-cli/packages/contracts/src/interfaces/mcp.port.ts`                                                           |
| Plugin strict parsing + provenance (§4.2)                                                      | `apps/pixcode-cli/packages/adapters/src/plugins/mcp.ts`                                                                    |
| Dynamic injection + Origin validation + failure classification (§6.3.2 / §6.3.3)               | `apps/pixcode-cli/packages/adapters/src/mcp/official-auth.ts`                                                              |
| OAuth short-circuit (§6.3.1)                                                                   | `resolveAuthorizationCodeOAuthConfig` / `createOfficialAuthFetch` in `apps/pixcode-cli/packages/adapters/src/mcp/index.ts` |
| Trusted Origin registry (§5.1)                                                                 | `packages/shared/src/official-mcp-auth.ts`                                                                                 |
| Agent-side auth port (§7.1)                                                                    | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/official-mcp-auth-port.ts`                                       |
| Runtime assembly                                                                               | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts`                                                   |

Case placement: `plugin-official-mcp-auth.test.ts` (parsing), `packages/shared/test/officialMcpTrust.test.ts` (trust),
`mcp-official-auth.test.ts` (injection and classification), `mcp-official-auth-integration.test.ts` (fake end-to-end),
`officialMcpCredentials.test.ts` (credentials), `officialMcpAuthProtocol.test.ts` (protocol schema),
`officialMcpAuthRemoteRouting.test.ts` (desktop-attached remote routing),
`official-mcp-auth-port.test.ts` (port→protocol parameter construction, including same-path different-identity distinguishability).
87 cases total, with corresponding assertions for OMCP-001 ~ OMCP-027 (OMCP-025 is an Off-Peak regression action, its command recorded in
`officialMcpCredentials.test.ts`'s header comment).

### 13.1 Three facts clarified during implementation

1. **§6.3.4's GET probe is measured and solidified**: after `notifications/initialized` receives 202, the SDK issues
   **exactly one** GET, abandoning safely after server 405s while connections stay connected. That count is locked by
   `mcp-official-auth-integration.test.ts` assertions, avoiding later misconceptions that "clients never send GET";
2. **Reserved-header blacklists apply only on official auth paths**: ordinary/third-party HTTP MCP statically carrying `authorization`
   is existing legal usage (`resolveAuthorizationCodeOAuthConfig` depends on it to exit OAuth fallback),
   and global interception would regress. OMCP-019 locks that boundary;
3. **Failure classifications cannot be read from error objects**: SDK version negotiation rewraps `OfficialMcpAuthError`
   into ordinary `Error` (message prefix `Version negotiation probe failed: `, object identity lost),
   making `instanceof` unreliable at `failConnection`; reverse-parsing error text violates "no flow judgment by error text".
   Classifications finally report at **throw points** through `onAuthFailure`, with adapters consuming per-server staging slots at
   `failConnection` and clearing immediately, emptied at each connect start against cross-talk.
   §6.3.3 classifications are thus searchable in production logs by the `officialAuthKind` field.

### 13.2 Real-device validation record (2026-08-16)

Validated on local desktop (`pnpm dev:desktop`) + local fake official MCP (`scripts/dev-official-mcp-server.mjs`)

- real sign-in identity and personal Coding Plan: agent logs show `mcp.server.connected`
  (`plugin:dev-official-mcp:dev-search`), zero `mcp.server.failed`, zero `official MCP` auth failures,
  with the fake server receiving `initialize` / `tools/list` carrying complete identity headers and GET push probes safely abandoned on 405.

Two local facilities needed for self-testing:

- `scripts/dev-official-mcp-server.mjs` — loopback fake MCP printing each request's auth headers
  (JWTs and Coding Plan keys redacted, `Account-Target-Type` / organization / project shown verbatim);
- `PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS` — local dev switch accepting **only** http loopback
  (`normalizeTrustedOrigin`'s `"loopback"` mode rejects https and non-loopback hosts,
  avoiding one environment variable directing real JWTs remotely). Unset behavior matches pre-implementation exactly.

Self-test pitfalls recorded (saving future reproduction time):

- Local plugins load through `~/.pixcode/cli/config.json`'s `plugins.dirs`, **not**
  `~/.pixcode/v2/config.json` (the latter is desktop/services configuration) nor settings pages' "Add marketplace"
  (that entry needs marketplace directories);
- Plugins loaded through `dirs` have fixed `inline` marketplaces, so pluginIds look like
  `dev-official-mcp@inline`. That suffix **does not affect authorization** (§5.1 removed marketplace checks);
  local self-test passage depends only on Origin: https endpoints must equal the current PixCode API origin,
  and http loopback must list in `PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS`;
- MCP connections initiate once at session establishment, staying failed without auto-reconnect; **start fake servers
  before desktop**. Desktop MCP status display has refresh lag (matching agent actual state only after restarts),
  existing behavior outside this phase (§9.3: no `packages/ui` changes).

### 13.2.1 Settings-page status refresh timing (existing behavior, not introduced here)

Self-testing found "agents connected while settings pages still show old status, normal only after restarts". Investigation shows existing refresh mechanisms compounded with official MCP
traits, **not fixed this phase** (§9.3 invariant-only: no `packages/ui` changes), recorded here for later project initiation.

`McpSettingsSection.tsx` has only three refresh trigger sources:

| Trigger source                  | Condition                                                                                                                                                                                                                                               | For official MCP                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Key-change auto-refresh         | Refreshes only when `autoStatusListRefreshKey` changes (`previousKey !== nextKey` in `transitionMcpAutoStatusListRefreshKey`). That key = workspaceIdentity + workspacePath + `serverStatusListKey`, the latter computed from **servers/plugins lists** | ❌ Connection-state changes do not alter lists, keys unchanged |
| 1-second polling                | Requires pending-authorization OAuth servers (`pendingMcpOAuthAuthorizationRefreshKey` non-empty), capped at 5 minutes                                                                                                                                  | ❌ Official auth has no `authorizationUrl` per §6.3.1          |
| Window focus / visibilitychange | Likewise gated by `pendingMcpOAuthAuthorizationRefreshKey`                                                                                                                                                                                              | ❌ Same                                                        |

That is: **no subscriptions face "connection-state changes", and no timed refresh exists for non-OAuth servers**. All three paths fail for official MCP.

**Measured conclusions (2026-08-16, correcting early inferences)**: after closing fake servers, switching settings tabs, switching workspaces, and
**toggling plugins** — none turns status to failed. Plugin toggling does engage settings-page paths
(showing `sess=-` `protocol-settings` lease acquisition/release), but **produces no dev-search probe events**,
so displays remain old snapshots. Log evidence — after 13:55
all MCP events carry `sessionId` with `mcpIsolation: session`, none from settings pages'
`protocol-settings` leases:

```text
13:50:27  mcp.server.connected  sess_fb0c0db  session   (service up)
13:55:36  mcp.server.failed     sess_8517a98  session   (service closed)
13:55:36  mcp.server.failed     sess_95448b8  session
13:55:37  mcp.server.failed     sess_72bae46  session
13:55:37 ~ 13:59 switch workspace / settings tab → zero new events
```

The reason is `serverStatusListKey` computes only from servers/plugins **lists**, with connection-state changes never altering that key;
settings-page tab switches keep components mounted without resetting `lastAutoStatusListRefreshKeyRef`, so
`transitionMcpAutoStatusListRefreshKey` returns `shouldRefresh: false`.
**Restarting the app is currently the only reliable way to rebuild that store.**

Two paths to distinguish: settings pages use entrypoint `protocol-settings` leases, sessions use their own
session leases; both share connection pools without status backflow. "Session-side known failures" therefore never reflect on settings pages.

Also confirmed: `mcp/list` default (connect) mode **does truly reconnect** (`bootstrap/src/pixcode-protocol/mcp.ts`
calls `connectConfiguredServers`), not merely reading caches. The problem is not "reading old caches" but "nobody reads".

Plugin lists behave likewise: `pluginManagementStore.initialize` calls per workspace in `useEffect`,
with `refresh()` triggered proactively only after enable/disable/install/uninstall changes, without timers. After manually editing
`~/.pixcode/cli/config.json`'s `plugins.dirs`, the UI never self-discovers.

Impact on ordinary MCP is limited (OAuth ones poll; non-OAuth ones usually connect fast enough to complete around first mount),
but official MCP connections initiate on demand at session level, often later than settings-page mounts, inevitably showing old status.
Later fix directions: add connection-state-change subscriptions beyond `serverStatusListKey`, or low-frequency polling for non-OAuth servers.
Both are UI-layer changes for separate projects.

### 13.2.2 Local fault injection for abnormal paths

`scripts/dev-official-mcp-server.mjs` supports fault injection for validating §6.3.3 classifications. Two parameters:
`--mode ok|401|403|redirect|tool-quota`, `--fail-on all|initialize|tools/call`.

| Scenario                          | Command                           | Expected                                                                                                       |
| --------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No quota at connection            | `--mode 403 --fail-on initialize` | `officialAuthKind=official_auth_forbidden`, MCP failed, injection logs **exactly once** (403 never retries)    |
| 403 hit on calls after connecting | `--mode 403 --fail-on tools/call` | MCP stays connected with tools mounted; only that tool call fails                                              |
| Tool-call quota exhaustion        | `--mode tool-quota`               | HTTP 200 + `isError: true` business errors; MCP stays connected                                                |
| Credentials rejected              | `--mode 401`                      | `official_auth_rejected`; injection logs **exactly twice** (1 original + 1 retry), more indicates spin defects |
| Redirect hijacking                | `--mode redirect`                 | `official_auth_redirect_blocked`; target Origins receive no requests                                           |

**Key distinction**: `--fail-on tools/call` and `tool-quota` produce **no** `officialAuthKind` — the former occurs on single calls after connections
establish, the latter is not an auth problem at all. MCP business errors use in-band `isError`, not HTTP status codes,
so "quota exhaustion" must not disconnect connections. That is design expectation, not under-reporting.

One **server-free** fail-closed scenario (validating "no credential leakage on rejection", more important than server faults):

- `official_mcp_origin_untrusted`: start without `PIXCODE_OFFICIAL_MCP_DEV_TRUSTED_ORIGINS`, likewise zero requests.

Unified reading: `grep '"officialAuthKind"' ~/.pixcode/cli/log/pixcode-<date>.jsonl`.
Note connection-time faults need desktop restarts to reconnect (§13.2.1's refresh blind spot); tool-call-time faults do not.

### 13.3 Known unconnected items

- ~~Formal `OFFICIAL_PLUGIN_DEFINITIONS` registers no `trustedMcpOrigins` yet~~: that mechanism was deleted with §5.1's
  decision change. Registries hold no mapping tables, with judgment now "target origin equals runtime-resolved PixCode API
  origin", so no "fill in Origins" step exists; unresolved origins still fail closed
  (`pixcode_origin_unresolved`);
- Desktop-attached remote **targeted protocol tests are added** (`officialMcpAuthRemoteRouting.test.ts`,
  OMCP-011): covering "same `workspacePath`, different `workspaceIdentity`" dual-path response routing,
  interleaved requests without cross-talk, plan-required pass-through, `official_auth_unavailable` without resolvers,
  and malformed parameters taking `respondError` without triggering credential resolution.
  **Remaining risk**: those tests validate routing and response channels at the service layer with fake Agent clients, without running full paths in real
  SSH/WSL/Docker environments. Real remotes' process startup, transport, and network egress remain unverified,
  explicitly retained per §7.4 without claiming "real remotes verified".
