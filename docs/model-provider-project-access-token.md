# First-Party Token Authentication Migration

Status: Token-only request entries are integrated and Key ID persistence is implemented; related local regressions pass, while full CLI checks still have reproduced historical baseline failures — see verification records below. On 2026-09-23 the user finally confirmed: retain dedicated Key lookup/creation, taking returned apiKey IDs to exchange Tokens; delete Copy Secret and old-Key fallback. [Migration Review](https://internal-docs.example.invalid/redacted) and [Test Handover](https://internal-docs.example.invalid/redacted) update with the final implementation.

## Confirmed Behavior

- Personal/team/Standalone look up dedicated Keys, creating them when absent. Personal name pixcode-api-key; team name pixcode-team-api-key retaining keyType=2; creation explicitly sets usageScene=1. Queries add no usageScene filtering.
- Returned apiKeys are non-Secret Key IDs serving as issuance path parameters. Organizations, projects, and Key IDs encode separately without cross-project Key selection.
- POST /api/biz/v1/organization/{org}/projects/{project}/api_keys/{id}/access_tokens uses Bearer login JWTs, with bodies containing clientType=pixcode and real clientVersion.
- All business APIs formerly using API Keys can use Tokens; retest through per-API test tables without continuing to treat compatibility as an implementation prerequisite blocker.
- New clients use Token only, without old-Key fallback. Explicit enable=false or malformed responses log redacted entries and fail. Without usable PATs, issuance requests follow the one temporary-fault retry rule below and fail on exhaustion; early refresh with existing unexpired PATs tolerates only under the temporary-fault rules below; omitted enable counts as default-on while still strictly validating Tokens and validity.
- Project Access Tokens are platform-issued and still obey official-version request safety-validation admission rules, which Token use cannot skip; user manual Keys' existing safety-validation behavior is retained.
- CLI manual Keys with explicit manual source marks keep independent semantics; old records without source marks and without OAuth cannot be judged as old derived Keys and require re-login or manual-Key reselection without guessing sources into fallback. Third-party Provider Keys keep original contracts; Start Plan, official MCP, and reset's existing JWT identity channels remain.
- OAuth-derived long-lived Secrets are no longer read/stored, login state shared by old clients is not deleted, and manual Keys are not cleaned up. Old versions' ability to use original server APIs is not rewritten by new clients.

## Dedicated Key Management Compatibility Contract

- Personal still reuses pixcode-api-key by name; same-name entries lacking IDs fail without duplicate creation. Teams reuse only entries named pixcode-team-api-key with keyType=2 and non-empty IDs, and creation responses must also satisfy these three conditions, otherwise token exchange is forbidden from continuing. Unrelated bad entries do not affect valid entries.
- customerInfo uses raw login JWTs in both families, consistent with login-identity verification, avoiding Bearer-format rejections being misjudged as login invalidation. Key lists/creation retain old Authorization: personal account providers use raw login JWTs, the account provider uses Bearer; teams use raw login JWTs in both families retaining organization/project headers. access_tokens uniformly uses Bearer.
- Desktop personal selects non-team projects (projectType non-2 after trimming), skipping candidates without organization IDs; Standalone retains default-organization/default-project priority, otherwise first entries, without new project-type filtering. Team-member ownership comparisons keep trimming ID ends.
- Project-selection strategies pass explicitly from callers to the shared token-exchange client and participate in memory and persisted ID scoping, preventing desktop and CLI from overwriting each other's selections when sharing records. Existing Token owner, refresh, and logout-invalidation timing is unchanged.
- Acceptance covers wrong team-creation responses, unrelated bad entries, personal same-name bad IDs, both families' management/issuance request headers, mixed project selection, and cross-strategy ID isolation.

## Old-Credential Dependency Checks and Upgrade Constraints

OAuth account recovery, availability judgments, and request authentication must not read, decrypt, or depend on old account-provider:\*:api-key; with valid login state and missing old Keys or corrupt ciphertext, Token exchange still proceeds under original account identities. Standalone old records without source marks but with OAuth automatically use OAuth; only explicit manual reads manual Keys, and manual mode does not depend on separately stored OAuth decryptability. Historical ambiguous records without login state still require login-method reselection. Remote Provisioning syncs only OAuth allowlists, with remotes issuing through their own Token owners; old account Keys and short-lived Tokens are not exported, and Key ID caches do not copy across environments. schemaVersion=1 old account-provider entries are ignored after format validation only, without reading, overwriting, or deleting existing old/manual Keys. Explicit manual Providers' Keys in Personal Config still sync through original configuration channels. Team Key ID readiness checks and request-time credential non-emptiness validation must remain; the `apiKey` transport field temporarily stays compatible, with OAuth values being Tokens. Remove uncalled UI Key-fingerprint refresh functions and invalid Credential Store injections, avoiding reintroducing "Keys must persist to be usable" conditions. Login Token invalidation, lack of permission, and team ID creation failures keep explicit errors without old-Key fallback. Desktop attached-remote-workspace usage authentication preferentially reuses existing Local Host owners in sourceServices; old attach entries without owners use the same token-exchange factory within original local service boundaries and cannot retain implementations reading only old Keys with permanently empty parse callbacks. Personal/team share one Token client and ID Store, with login changes clearing caches; mobile replayable routes do not change. Acceptance: missing old Keys/corrupt ciphertext with valid OAuth can recover; manual Keys are unaffected by bad OAuth; bad old Keys locally/remotely do not block sync and original records stay untouched; old envelopes can be received without applying Keys; OAuth deletion, rollback, idempotence, and mobile/desktop existing owner/stream boundaries remain.

Judgments retained in this review round: manual-configuration `api-key` non-emptiness validation; team `apiKeyStatus` ID readiness validation; request-time `auth.apiKey` non-emptiness validation (OAuth values are Tokens). None checks old account-provider Secret existence. UI-save Key-change comparisons apply only to manual access, with OAuth returning empty values refreshed by account/entitlement events.

Upgrade compatibility scope: this Host version does not modify old Key records; old Source → new Target schema v1 envelopes have regressions. New Sources output v2, and old Targets' v1 validation rejects before any writes, so sync errors without deleting existing credentials; Targets must upgrade to continue syncing; normal remote resources use client-version-corresponding CDN paths.

## State and Boundaries

```text
Login state / stable account identity → existing account authentication owner → valid Token → single HTTP attempt
                         │                     ↑
                         └─ memory cache / concurrency merging ┘
Logout / account switch → clear cache and invalidate generation → reject late request results
```

Host reuses IAccountRequestAuthService; Standalone reuses request adapters. Key IDs may persist: only organizationId/projectId/apiKeyId, isolated by environment, family, stable account, and personal/team project; short-lived Tokens and login JWTs do not enter these records. Restarts reuse IDs directly for token exchange; explicit issuance-endpoint 404s clear metadata and next attempts re-lookup/create; other authentication errors only error without old-Key fallback. Tokens are not written to Provider Config, Registry, Session, UI snapshots, logs, or credentials.json. Refresh follows issuance-response validity, 120 seconds early plus 0–60 seconds jitter; established SSE is retained and new HTTP attempts recheck validity. Early refresh reuses current still-unexpired, not-model-rejected PATs only on explicit network/timeout or HTTP 429/5xx temporary faults, at most until original expiresAt, allowing refresh again only every 5 seconds and logging the fixed redacted event project_token_refresh_deferred. Caches and pending remain managed by the same owner, with concurrent requests sharing refresh and degradation results. 401/403/404, enable=false, cancellation, unknown exceptions, and malformed responses fail immediately and clear caches; late failures during logout or account switches must not return old PATs. When explicit rejection fingerprints match, old values remove first and refresh failures cannot reuse them. This tolerance reads no long-lived API Keys, extends no validity, and replays no model requests. Issuance and management responses share success-code contracts: numeric or string 0/200; Token types, non-empty values, and validity still validate strictly. Real-backend sample integration is recorded separately; compatibility tests do not equal completed integration.

```text
Same PAT owner: early refresh → success replaces cache
                         → temporary fault + original PAT valid and unrejected → share old value, 5-second backoff
                         → authentication rejection / expiry / logout / invalid response → clear and fail
```

Account identities cannot use short-lived Token hashes. Desktop continuous, mobile replayable, and workspaceIdentity isolation remain.

### Token-Exchange Failure Error Codes

The shared token-exchange client propagates only fixed error codes to callers and observe events, retaining no upstream messages, causes, URLs, response bodies, or Tokens. I/O adapters (Host `readApiJson`, CLI HttpClientPort) classify request failures into structured categories, which the client maps by category:

| Failure category                                                                                                                 | Error code                                                                             | Temporary fault? |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------- |
| Transport failures without HTTP responses (connections, DNS, TLS, etc.)                                                          | `project_token_network_error`                                                          | Yes              |
| Internal request timeouts                                                                                                        | `project_token_timeout`                                                                | Yes              |
| Non-2xx HTTP statuses (except 404)                                                                                               | `project_token_http_<status>`, e.g. `project_token_http_401`, `project_token_http_503` | Only 429/5xx     |
| HTTP 404 (issuance endpoints clear Key ID locations first); 2xx responses with non-JSON bodies, or envelopes/data failing schema | `project_token_invalid_response`                                                       | No               |
| Other unclassified exceptions                                                                                                    | `project_token_request_failed`                                                         | No               |

Whether early refresh may reuse old PATs still depends only on "temporary fault" categories, unrelated to error-code granularity; error-code classification continues serving logs and runtime-headers failure text; retries are not guessed from error copy, and no Key fallback or UI branches are added. The sole exception is `project_token_network_error` and `project_token_timeout`: Host converts them in runtime-headers responses to structured RPC error codes for Agents' model-retry budgets — see "Network and Timeout Issuance Failures Enter Model Retries (2026-11-19)" below.

### PAT Issuance One Temporary-Fault Retry (2026-10-28)

After organizations, projects, and Key IDs resolve, each PAT issuance sends at most two HTTP requests. When first attempts are explicitly classified by I/O adapters as network errors, internal timeouts, HTTP 429, or 5xx, original cache owners first judge whether unexpired, unrejected PATs still exist at failure: if so, follow original early-refresh degradation immediately without adding second-issuance waits; otherwise retry once within the same shared operation. Other errors, HTTP 401/403/404, business rejections, response-parse failures, and unclassified exceptions do not retry. After second failures, original fixed error codes apply without relaxing validity validation.

HTTP 429 does not retry immediately. Host and CLI pass only safe `Retry-After` relative waits (supporting seconds and HTTP dates), with shared owners retrying after jitter within 1-second wait caps; without valid response headers, wait 250–1000 milliseconds. If servers require waits over 1 second, this operation directly retains 429 errors without early retries, new background tasks, or second model-retry budgets. After waits end, login generations recheck; old PATs expiring during first requests cannot return merely because they were valid at request start.

Retries wrap only `POST .../api_keys/{id}/access_tokens`. Organization/project queries, Key lookup and creation, OAuth, and business-JWT token exchange do not enter this retry; after one successful Key creation, issuance retries still use the same ID without duplicate Key creation.

The shared `ProjectAccessTokenClient` remains Host and Standalone's sole owner. Both issuances share original cache pending; concurrent calls share results. After failures, before retries, and before result commits, original login generations are checked; after clear or account switches, old operations no longer retry and cannot write new accounts' caches. Cancellation keeps current boundaries: cancelling single waiters does not cancel shared requests held by other waiters; after all waiters cancel, owners' bounded requests may end without reviving cancelled calls.

```text
Same owner + Key ID + pending
  -> issuance 1 -> success -> original validity validation -> shared result
           -> classified temporary failure -> original owner still has valid PAT -> early-refresh degradation
                            -> no valid PAT -> 429 bounded wait (other temporary failures do not wait)
                                         -> recheck generation -> issuance 2 -> success or final failure
           -> other failure -> fail immediately
clear / account change -> old generations invalidated -> further retries or commits forbidden
```

Each actual retry logs only the fixed event `project_token_request_retry`; Host copy is "Project Token issuance temporarily failed; preparing to retry", distinguished from final failure. URLs, Tokens, response bodies, and exception originals are not logged. Acceptance covers success after first-issuance temporary failures, stopping after two failures, valid-PAT refresh adding no extra wait, 429 waiting/over-limit/logout-during-wait, non-temporary rejections, no Key-creation retries, concurrent single-flight, cancelled waiters, and late failures/successes on account switches. Desktop retains original logins and can auto-recover issuance; mobile replayable, desktop continuous, model selection, and already-output SSE handling do not change.

2026-10-28 targeted verification (earlier than the 429 backoff and valid-PAT direct degradation added 2026-10-29, proving only the then-current scope): CLI 68 items across 4 files pass; real local-HTTP Host/CLI 25 scenarios pass, succeeding after first timeouts in about 15 seconds and stopping after two timeouts in about 30 seconds, with 401/403 once each and Key-creation failure once. Electron in-place recovery and new cold-cache 503 recovery pass, artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20261028-144449-869`. No production credentials were used; real platforms, Windows/Linux, and physical phones were not verified.

### Network and Timeout Issuance Failures Enter Model Retries (2026-11-19)

Background: since 3.17.1, `project_token_network_error` feedback runs 30–40 per day across Windows, macOS, and Linux. Field cases occur at app startup, sleep wake, or transient line breaks with no usable PAT, where both issuance requests fail within milliseconds to about 30 seconds. Host originally answered `interaction/requestProviderRuntimeHeaders` with `{headersApplied:false, errorMessage}`, which Agents treated as non-retryable, ending whole rounds before first model attempts with UI showing `reason=unknown retryable=false`.

Rules:

- Only when non-interactive account authentication (`respondAccountRequestAuthWithoutInteraction`) finally fails with `project_token_network_error` or `project_token_timeout` does Host answer with JSON-RPC error `-32033` (`PIXCODE_PROVIDER_PROJECT_TOKEN_NETWORK_ERROR`), keeping messages as original fixed error codes. Other failure codes (including 429/5xx, 401/403, invalid_response, scope_invalidated, missing credentials), Start Plan interactive-validation paths, and response shapes are unchanged.
- Agents judge retryability only by that structured error code, not copy. Classification is ordinary `network_error`, sharing model-disconnection budgets, backoff, and cancellation rules; runtime headers rerequest before each model attempt and Host re-exchanges tokens. No new timers, queues, or second budgets are added.
- UI reuses generic reconnect states ("Reconnecting… n/m") without request-validation-configuration copy. After budget exhaustion, rounds still end with original error codes.
- 401-recovery reissuance follows the same rule: disconnections and timeouts enter network_error budgets rather than failing immediately; next attempts carry no failure fingerprints or `expectedAccountScope`, consistent with ordinary retries, and 401-recovery budgets do not reset.
- PAT-issuance-layer one immediate retry, valid-PAT early-refresh degradation, and other callers (usage, plan availability) are unchanged.
- Old/new version combinations: old Agents do not recognize `-32033` and still fail immediately; old Hosts still return `headersApplied:false` and new Agents also fail immediately, consistent with pre-change behavior. Standalone CLI (without Host) runtime-headers ports are outside this scope and still fail immediately.

```text
Model attempt n → interaction/requestProviderRuntimeHeaders → Host token exchange (at most 2 HTTP)
  ├ success → model request
  ├ network_error / timeout → RPC error -32033 → Agent network_error backoff → attempt n+1
  └ other failure → {headersApplied:false} → fail immediately (unchanged)
```

Acceptance: CLI targeted tests cover stream/generate requests, post-recovery success, original codes after exhaustion, no retries for other failure codes, no retries for old response shapes, cancellation priority, and 401-recovery reissuance as ordinary requests after token-exchange disconnection, confirming retry reasons are `network_error` rather than configuration reads. Desktop E2E disconnects token exchange under cold caches: generic reconnect states show after sending, original messages complete after recovery, and only one user message appears.

## Long Tasks and Business Login Credential Refresh

Idle models' every physical HTTP attempt must obtain current PATs from Host through existing Provider Runtime Headers private channels. Dispatch freezes only tickets and account-scope constraints, without treating dispatch-time PATs as whole-round valid credentials. `requestAuth.accountScope` is Host-generated irreversible scope-check values (login lifecycle, family, personal/team, organization/project/product), not account identities, containing no short-lived PATs and neither persisted nor logged. Subsequent requests carry `expectedAccountScope`; account/plan changes or scope changes during token exchange fail immediately without applying original tickets to new accounts. Mocks have no real PATs and keep original static injection.

```text
Dispatch → Host account owner generates scope-check values + original tickets
Each model attempt → private runtime headers channel (carrying expected scope)
                 → same Host owner validates scope → PAT TTL check/token exchange → revalidates scope
                 → CLI updates only Coding Plan Tokens, retaining original tickets and this round's JWTs
Logout/account switch/plan switch → scope mismatch → current rounds fail without old-credential fallback
Desktop continuous / mobile replayable → reuse original task owners, workspaceIdentity, and event order
```

Desktop account-provider deep links and polling both call `/api/auth/z/login` at `PixCodeProviderAdapter` login boundaries; `oauth:zai:access_token` is already business JWTs, which personal/team PAT owners use directly without second exchange. Standalone stores raw OAuth Tokens, so token-exchange positions differ. Regressions cover the full polling → business-JWT persistence → personal/team metadata → PAT issuance order.

Standalone PixCode `/api/auth/z/login` successes cache by the earliest of `expires_in` / `expiresIn` and JWT `exp`, refreshing 120 seconds early; without validity metadata they cache at most 5 minutes. Concurrent refreshes merge; clear/login changes reject late results. Business-API HTTP 401 allows only re-exchanging business JWTs and retrying token exchange once; 403/network errors do not trigger this recovery; second 401s clear failed business JWTs while subsequent calls may still retry. This recovery covers only metadata/issuance requests without replaying model inference.

Business-JWT early refresh reuses HTTP adapters' temporary-fault classification (network, timeout, 429, 5xx). Only when known original validity has not ended, JWTs are unrejected, and login generations are unchanged do all concurrent calls share old values with 5-second backoff; validity does not extend, and the fixed `project_token_business_login_refresh_deferred` event logs. Five-minute cache caps without validity metadata do not represent real validity, so temporary-fault degradation is not allowed. Authentication rejections, cancellation, unknown errors, malformed responses, logout, and account switches never degrade.

```text
CLI PixCodeBusinessTokenCache (sole owner)
  → early token exchange → success: replace business JWTs
             → temporary fault + known unexpired + unrejected + same login: share original values, 5-second backoff
             → other failure: clear original values and error
  → clear / login switch: reject in-flight results; invalidate: forbid rejected-JWT degradation
```

Standalone PATs, Key ID location, and account-provider business-JWT single-flight requests are managed by resolver/cache owners and cannot inherit any single model request's AbortSignal (including execution contexts' abortSignal). Shared HTTP retains only trace/logger context, with 15-second timeouts per request; each caller waits independently outside `resolve` / `resolveMaterial`, with cancellation immediately ending its own wait and removing listeners without clearing shared caches or affecting other waiters. Cancelled calls start no token exchange; after all waiters cancel, existing token exchange remains bounded by timeouts and login generations, with late failures consumed. logout/clear still invalidates in-flight results without replaying established model streams.

```text
Session A ─ independent wait (cancellation ends only A) ─┐
                                   ├─ resolver/cache owner → single-flight token-exchange HTTP (15-second timeout)
Session B ─ independent wait ─────────────────┘                       → cached result → B
```

Ordinary model HTTP 401 allows one PAT recovery: effective only for personal/team plan and idle OAuth PAT requests; manual Keys, Start Plan, and acceleration cards do not participate. Model calls hold one recovery budget reusing existing `auth_refresh` retry states and physical request loops; second 401s or reissuance failures fail immediately without Key fallback. Exception: when reissuance final failure codes are `project_token_network_error` / `project_token_timeout`, they merge into network_error budgets per "Network and Timeout Issuance Failures Enter Model Retries" below; recovery budgets are spent, and next attempts exchange tokens as ordinary requests without failure fingerprints. On token-exchange failure Host has deleted cache entries, so rejected PATs are not reused. 401 is the recovery trigger condition, not confirmed Token-expiry causes. `VERIFY_APIKEY_EXPIRED` / `VERIFY_SIGNATURE_INVALID` belong to official-version request safety validation's own error recovery and keep original independent handling.

```text
Model HTTP 401 (no output committed) → private requests carry original account scopes + failed PATs' SHA-256 fingerprints
→ original authentication owners verify scopes → invalidate only fingerprint-matching PATs → merge concurrent issuance
→ new PAT retries once → success / terminal error
```

All OAuth model requests return account-scope constraints; retry token exchange validates before and after, preventing account/project switches from cross-using. Late old 401s cannot clear updated PATs; fingerprints do not persist, pass to model upstreams, or log credential originals. After SSE outputs text, thinking, or tool calls, no replay occurs; compact retains original response-body boundaries. Cancellation triggers no recovery. Desktop continuous and mobile replayable state owners, session routing, and replay rules are unchanged, and SSH still exchanges tokens through original private Runtime Headers channels.

Acceptance: idle same rounds crossing TTLs use new PATs with unchanged tickets; account/project switches and mid-exchange changes fail; without owners, expired snapshots cannot carry over; PixCode business JWTs crossing TTLs and concurrent refresh, single 401 recovery, no 403/network retries, and logout races are covered. Established SSE does not replay.

Model PAT recovery acceptance: after first 401s, new PATs are actually used; ordinary request budgets of 1 still leave one recovery chance; second 401s / token-exchange failures terminate (disconnection/timeout reissue after network_error-budget retries); SSE first error blocks can recover while post-text/tool-output cannot replay; concurrent and late 401s do not duplicate issuance or clear new PATs; cancellation, manual Keys, Start Plan, and safety-validation errors trigger no PAT recovery; SSH private protocols and sub-session routing retain original scopes and failure fingerprints.

## Subscription Queries and Purposes

Enterprise-plan pricing/customerInfo retains organization/project and dedicated-Key metadata warmup without Copy Secret. 1=plan, 2=pay-as-you-go, 3=legacy mapping, -1=cache sentinel; creation types allow only 1/2. All existing automatic creations are plans using 1. No pay-as-you-go automatic-creation entries were found, and none are fabricated.

## API Test Table (2026-09-23)

Results below distinguish local automation from real-backend integration; mock passes do not equal verified online compatibility. `…` denotes confirmed `/api/biz/v1/organization/{org}` management-path prefixes.

| ID  | Method / path                                                | Retest focus                                                                                                              | Post-change authentication                       | Actual result                                                                                         |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| K01 | GET /api/biz/customer/getCustomerInfo                        | First locate personal/team organizations/projects; skip with persisted IDs                                                | Login JWT                                        | Shared/service/CLI unit tests; desktop E2E passes                                                     |
| K02 | GET …/projects/{project}/api_keys                            | Reuse only dedicated-name IDs; add no usageScene filtering                                                                | Login JWT                                        | Both families, personal/team, existing/missing combinations pass                                      |
| K03 | POST …/projects/{project}/api_keys                           | Create when missing; usageScene=1; teams additionally pass keyType=2                                                      | Login JWT                                        | Unit tests + account providers desktop E2E pass                                                       |
| T01 | POST …/api_keys/{apiKeyId}/access_tokens                     | Return short-lived Tokens; default enabled; explicit disable/anomalies fail                                               | Bearer login JWT                                 | Unit tests + both families desktop E2E pass                                                           |
| T02 | Local ID records / Token caches                              | IDs survive restarts; isolated by account/environment/project; Tokens do not persist; 404 clears IDs, 403 creates nothing | ID persistence only                              | Restart reuse/isolation/invalidation specialties pass                                                 |
| T03 | GET …/api_keys/copy/{id}                                     | First-party OAuth paths no longer call                                                                                    | No requests                                      | Static-reference cleanup + unit/E2E Copy=0                                                            |
| M01 | POST <provider-base>/v1/messages                             | Each new attempt obtains Tokens via request-time authentication, reusing SSE/continuation protocols                       | Project Token                                    | Authentication-service/safety-validation transport unit tests pass; real inference not executed       |
| M02 | POST <provider-base>/chat/completions                        | Use same request-time Tokens when configurations support the protocol                                                     | Project Token                                    | Shared credential entry; no independent protocol E2E this round                                       |
| S01 | GET /api/v1/agent/configs; POST /api/paas/c1f3a7e2/v2/client | Project Tokens obey official-version request safety-validation admission; manual Keys retained                            | Project Tokens enter existing safety validation  | 2026-10-09 corrected prior Token-exemption rules; regression results in corresponding topic documents |
| U01 | GET /api/monitor/usage/quota/limit                           | Personal/team use Tokens; teams retain type=2 and org/project headers                                                     | Project Token                                    | usage/quota service regressions pass; real backend not executed                                       |
| U02 | GET /api/monitor/usage/model-usage                           | Time ranges and team type=2 retained                                                                                      | Project Token                                    | Usage-service regressions pass; real backend not executed                                             |
| U03 | GET /api/monitor/usage/tool-usage                            | Time ranges, team isolation, and empty-data behavior retained                                                             | Project Token                                    | Usage-service regressions pass; real backend not executed                                             |
| U04 | GET /api/monitor/credit-usage/activity                       | Personal type=1, team type=3 retained                                                                                     | Project Token                                    | Usage-service regressions pass; real backend not executed                                             |
| U05 | GET /api/monitor/credit-usage/usage-detail                   | usageType=MODEL/MCP, time ranges, team type=3 retained                                                                    | Project Token                                    | Usage-service regressions pass; real backend not executed                                             |
| U06 | GET /api/monitor/usage/model-performance-day                 | Performance statistics and date parameters retained                                                                       | Project Token                                    | Usage-service regressions pass; real backend not executed                                             |
| O01 | GET /api/v1/off-peak/ticket/availability                     | Idle availability uses current plan identities                                                                            | Existing JWT + X-Coding-Plan-Api-Key: <redacted> | Idle client/integration regressions pass                                                              |
| O02 | POST /api/v1/off-peak/ticket                                 | Ticket-claiming account/project ownership retained                                                                        | Existing JWT + Project Token                     | Idle regressions pass; real backend not executed                                                      |
| O03 | POST /api/v1/off-peak/ticket/status                          | Status polling re-resolves current credentials                                                                            | Existing JWT + Project Token                     | Idle regressions pass; cross-TTL real queueing not executed                                           |
| O04 | POST /api/v1/off-peak/ticket/{id}/settle                     | Settlement and idempotence contracts retained                                                                             | Existing JWT + Project Token                     | Idle regressions pass; real backend not executed                                                      |
| O05 | POST /api/v1/off-peak/anthropic/v1/messages                  | Reuse ticket headers and business Tokens                                                                                  | Project Token + existing ticket context          | Shared request entry; real inference not executed                                                     |
| A01 | Acceleration / Start Plan / official MCP / reset             | Retain existing login-JWT channels; plan-credential-consuming parts automatically switch to Tokens                        | Resolve by existing channels                     | Acceleration/reset/authentication-service regressions pass; end-to-end not executed                   |
| C01 | Standalone OAuth login/model requests/logout                 | source=oauth reads no old Keys; stable identities; logout rejects late Tokens; manual independent                         | Login JWT → Project Token                        | CLI adapters 19 + bootstrap 24 pass                                                                   |
| R01 | Desktop/mobile/remote workspace request-time authentication  | Same Host owners and original continuous/replayable boundaries                                                            | Private request-authentication channels          | Desktop creation/token exchange passes; mobile end-to-end not executed this round                     |

Final API test tables must record methods/paths, pre/post-change credential sources, test data, expectations, actual results, evidence, and unverified reasons. Prior-batch evidence: 304 tests across 21 shared/service files pass; CLI adapters 19 and bootstrap 24, 43 total, pass; desktop Token creation/token-exchange E2E 2 pass (first WebDriver startup timed out; rerun with 90s startup-request cap passed). E2E runId: desktop-e2e-20260923035859355-p42258-c98f5ad1034a9175. Root typecheck/lint/architecture and CLI typecheck pass. Full CLI lint still has existing max-lines failures; auth-login.ts baseline already exceeded 400 lines and this round did not eliminate it. test:unit:affected reads only committed diffs and skipped because HEAD was unchanged, so it does not count as this round's unit-test evidence. API semantics and parameters are verified by mock regressions; real online Token issuance/model calls/mobile end-to-end integration are not claimed passing. Required verification follows root and CLI AGENTS.md; CLI lint baseline problems remain, and failing checks are not auto-committed.

### Dedicated Key Compatibility Fix Retest (2026-09-23 12:34)

This round: shared/service 145 across 8 files, CLI auth 20, and bootstrap 24 — 189 total pass; including 11 new dedicated-Key boundary tests and CLI mixed-project-selection regressions. Both families' personal/team existing/creation 8 combinations gain per-stage request-header assertions. Desktop E2E 2 pass: desktop-e2e-20260923043115034-p70752-f786c1770da8630d. Root typecheck, lint, architecture, and CLI typecheck pass. Full CLI lint still has existing max-lines errors. Adapter test scripts additionally ran whole packages: 130 files pass, 4 fail, 2015 items pass, 51 fail, 4 skip, plus one suite import failure; not full passes. Pre-change HEAD source snapshots reproduce these failures (model configuration, old safety-validation expectations, missing catalog modules), and this round did not expand to fix those baseline problems. Evidence logs: /tmp/key-contract-green.log, /tmp/key-contract-cli-auth.log, /tmp/key-contract-cli-bootstrap.log, /tmp/key-contract-e2e.log, /tmp/key-contract-cli-green.log, /tmp/key-contract-baseline-tests.log, /tmp/key-contract-baseline-wire.log.

### Old Key Dependency Full-Check Retest (2026-09-23 15:08)

Covers desktop OAuth recovery, CLI snapshot/request-time authentication, personal and team usage, UI judgments, remote Provisioning, old remote-attach service assembly, Token caches, and safety validation. 506 items across 31 related files pass; remote service assembly independently retested 10 after adding team scenarios (overlapping prior batches, not cumulative). CLI bootstrap 27 across 3 files pass.

| Scenario                                              | Expectation and evidence                                                                                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| OAuth valid, old Keys absent or undecryptable         | CLI snapshot/requests succeed; desktop account-provider cold-start recovers and exchanges tokens without re-login, old records unchanged |
| Explicit manual Keys with corrupt OAuth               | Read only manual Keys with independent authentication                                                                                    |
| Remote sync with corrupt old Keys locally or remotely | Sync OAuth only; old-envelope Keys ignored; original old records neither overwritten nor deleted                                         |
| Remote-attach personal/team usage                     | Reuse original owners when present; real token-exchange flows without owners; quota headers are test Tokens, Copy=0                      |
| UI availability and Token failures                    | Retain entitlement/ID/request-time credential validation; no old-Key existence thresholds, no failure fallback                           |

Final desktop E2E 2 pass: `desktop-e2e-20260923070315610-p85476-12717808333f5136`, covering account providers without old Keys, account-provider bad-old-Key creation/token exchange, and Copy=0. Root typecheck/lint/architecture, CLI typecheck, and E2E typecheck pass. CLI lint and the reproduced baseline failures in full-package tests above remain unresolved, so still no commit/push/MR. Real-backend inference, mobile E2E, and mixed-version remotes were not verified. Logs: `/tmp/key-audit-broad.log`, `/tmp/key-audit-remote-final.log`, `/tmp/key-audit-cli-green.log`, `/tmp/key-audit-e2e-final.log`.

### CLI Logout Recheck (2026-09-23 15:23)

Newly found and fixed logout bulk-decrypting historical Keys: only explicit manual reads and conditionally deletes private Keys; OAuth/sourceless old Keys are neither read nor deleted. Two corrupt-ciphertext logout regressions failed first, then passed. Login files split by contract and persistence, main entry 352 lines, public exports unchanged; this round's CLI changed-file lint has no errors. Final CLI 32 across 4 files pass; root and CLI typecheck and root lint/architecture pass. Unchanged full-CLI files still have historical max-lines failures; auth-login.ts's own over-limit noted above is now resolved.

### Post-Rebase Verification (2026-09-23)

Synced origin/staging to `4f97793bc6`, restoring all 51 changed files; the sole auto-merged file is services/node.ts, retaining both upstream CUA fixes and this Token assembly without conflicts. Post-rebase root typecheck and 22 account/remote-related regressions across 4 files pass. Prior-batch results and unverified items remain distinguished as recorded above; commit records do not mean CLI historical baseline failures are fixed.

## agent/configs Account Identifiers

GET `/api/v1/agent/configs` no longer sends `x-api-key` or login/PAT Authorization. Account plans use real `apiKeyId` returned by the same token exchange, sent via `x-api-key-id`; PATs must not be renamed into ID Headers, nor IDs parsed from PATs/manual Keys. Manual Providers send no Keys or Key IDs and can still read public configuration.

```text
Authentication owners for local Host / SSH Server / standalone CLI
  └─ platform token exchange returns { token, apiKeyId }
       └─ request-time requestAuth (strict protocol validation)
            ├─ token → model authentication
            └─ apiKeyId → agent/configs: x-api-key-id
Manual Provider → agent/configs: no credential Headers
```

IDs pass only with request-time authentication material, not written into model static configuration or added to model-request Headers; retries reuse current owners' identity checks. Route caches remain process-level public maps, successes five minutes and failures thirty-second cooldowns; cache hits do not rerequest configuration. Upstream removed safety-validation-switch requests: manual Providers directly reuse default safety-validation logic, only route configuration reads agent/configs, and manual Keys are not sent. Desktop and SSH share Host/Server authentication services; mobile reuses existing hosts with continuous/replayable message semantics unchanged.

Acceptance: personal/team and account providers return ID/PAT pairs; standalone CLI OAuth returns IDs while manual login has none; protocol round-trips retain IDs; configuration requests contain only real IDs while model requests still contain PATs without ID Headers; manual Providers' route-configuration requests leak no Keys and safety-validation logic no longer requests configuration switches; new requests after token exchange/account switches use corresponding IDs.

This verification: service/Host regressions 76, CLI specialties 201, protocol ID passthrough 1 pass (278 total, including real local-HTTP Header validation). Root typecheck, lint, architecture checks and CLI contracts/adapters/bootstrap independent type checks pass. CLI root entries lack turbo; three packages' full lint has 50 existing max-lines errors, with changed files passing after excluding that legacy rule. Expanded runs additionally had 3 old safety-validation tests and 2 old protocol tests failing, reproduced with HEAD tests/implementations and excluded from this pass count. Real platforms and SSH environments are not yet integrated; paired Host/Server and Agents containing apiKeyId private protocols are required.

## Retry-After Repeatable Acceptance

Host real HTTP responses must first pass `readApiJson`'s diagnostic response-header allow-list, then parse into relative waits via `createAccountProjectTokenClient`, finally reaching shared owners. Header casing is handled by Headers, and `retry-after` must not drop from allow-lists.

MR automatic checks execute this chain via `pnpm --filter @pixcode/desktop test:project-token-retry-after-smoke`. When response-header reading, Host adapters, shared PAT owners, scripts, or related dependencies/CI configuration change, `test:project-token-retry-after` must run automatically; normal mode must pass, and header-removing isolated mutations must fail at the "60 seconds must not retry early" assertion. Parser unit tests alone cannot substitute Host passthrough regressions. This job starts no apps, connects to no production APIs, and packages/deploys nothing; logs and results retain as pipeline artifacts.

Running `node packages/desktop/scripts/project-token-retry-after-smoke.mjs` covers real-HTTP 60-second over-budget (one request retaining 429), 1 second, fractional seconds, HTTP dates, illegal and missing headers. Mutation commands adding `--omit-retry-after-header` change only isolated probe builds and should fail over-budget cases, proving tests cover Host passthrough chains. Separately verify actual Host request counts, intervals, logs, and login retention in isolated signed full packages; synthetic credentials do not count as production-account acceptance. App business unit tests are retired; repeatable runtime acceptance is used here without new shared/services business unit tests.

2026-11-02 new verification: CLI 59 across 2 files pass, including 9 Retry-After parse boundaries; real-HTTP Host passthrough chains pass 6 scenarios, and diagnostic-header-passthrough-removing mutation probes fail as expected. Signed full package 3.17.111 passes 5 scenarios: 1-second waits, HTTP dates, long waits not entering automatic retries, valid old-PAT refresh-failure degradation, and reissuance after original PAT expiry; logins and independent credentials are not rewritten and PATs do not persist. Long waits' single owner calls send only 1 request in HTTP probes; full App startups have multiple independent calls, this observation totaling 5 requests and 0 automatic-retry events, not misstated as 1 request app-wide. This round introduces no global rate-limit cooldown strategy. Isolated synthetic accounts do not represent production rate limits or original-machine network acceptance.
