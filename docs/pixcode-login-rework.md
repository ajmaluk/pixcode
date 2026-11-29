# PixCode Regional Login and Account Association Technical Plan

Status: in implementation. Shared-session atomic commits, desktop domestic/global routing, China-region association-material saving, and recovery protection are complete. Core plan credentials, old-account association backfill, plan UI, and official MCP public identity headers are connected; purchase/reward embedded pages and remote atomic sync are implemented; Web/official-site regional entries have local implementation and synthetic browser acceptance; real whole-site and remote physical-device acceptance is incomplete; quota resets and team entitlements now use association-session material.

Updated: 2026-11-11.

## Migration Design Review (2026-10-29)

This section is the user-requested API design review, distinguishing proven source risks from unproven server behavior; prior local cases cannot prove real historical-account migration success. The user confirmed no backend-repository access, and this round delivers under existing OAuth APIs. API upgrades below are later suggestions, not current implementation prerequisites. Web new entries reuse existing init/poll, validating this section's boundaries first.

Read-only inspection of accessible old service repositories' default branches: `OAuthService.GrantJWT` finds/creates PixCode users by upstream `UserInfo.UserID`, and `User.CustomerID()` falls back to that UserID under old account providers. Old models once made the two IDs identical, explaining client historical coupling; it cannot prove new CN entries continue the same IDs. That old branch contains no CN callbacks or new profile routes and cannot serve as this test environment's backend truth.

### account provider Cannot Simply Rename to zai_cn

`account-provider` in old code simultaneously carries login channels, plan providers, and customer identities; `zai_cn` is only China-region login methods. String replacement cannot complete account migration. These facts must separate:

| Fact                               | Sole authority                                             | Migration invariant                                                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PixCode asset subjects             | Server-verified PixCode user IDs                           | When old JWTs and new CN logins correspond to the same person, tasks, devices, shares, and payment assets continue under the same subjects; clients do not merge by phone number |
| Login methods                      | This authentication flow                                   | May change from old account provider to CN without changing asset subjects                                                                                                       |
| account provider business accounts | account provider customer ID                               | Only for their plans/organizations/projects, not written into PixCode subject IDs                                                                                                |
| Plan authorization material        | Credentials with specified audiences, accounts, and scopes | Main JWTs, account provider JWTs, and model PATs do not interchange; invalidation boundaries are independent                                                                     |

Reproduced and fixed client problems: `account providerOAuthProviderAdapter.fetchUserInfo` returns `id=customerNumber`; old `refreshLegacyaccount providerCachedProfile` and explicit `restoreSession` once saved whole business profiles. New `refreshAccountProfile` requires `user.user_id === profile.id`. Real Host regressions with differing IDs confirm such overwriting occurred; after fixes both recovery entries merge only display fields retaining main IDs. CN direct logout also fixed AccountSource refresh omissions. Account scenarios pass 7/7; see [Identity Regression](testing/desktop-auth-config-e2e-cases.md#zoned migration's main identity and exit projection auth-subject) for evidence. This does not equal real old-account mappings proven server-side.

### Tighten Existing APIs Rather Than Adding Client Inference

1. **Unify main identities.** `ready` and `profile` return identical canonical PixCode subjects. Servers guarantee old-JWT/new-CN-login mappings, historical asset access, and phone normalization; old ID aliases resolve in server authorization layers without clients migrating databases or guessing by customer IDs. Unprovable mappings fail explicitly without creating seemingly same-named new users.
2. **Association results must be complete and decidable.** Return explicit states `linked / unlinked / temporarily_unavailable` per account domain. `linked` returns account identifiers and credential states, `unlinked` is explicit disassociation evidence, and temporary failures retain latest trusted values. Omitted fields mean only contract unsupported, not simultaneously the latter three meanings.
3. **Business credentials state audiences explicitly.** Split PixCode sessions and business access material into independent fields declaring scopes, validity, and refresh methods. Upstream CN tokens without current uses should not be required for clients to maintain PixCode logins; invalid business tokens only require those business capabilities to refresh without force-logging-out main logins. Retain original business APIs first without generalizing this migration into new credential frameworks.
4. **Distinguish terminals from completion methods.** Extend existing init client/completion contracts so servers explicitly return browser redirect or polling completion methods and legal callbacks; desktop/browser do not separately guess or rewrite authorization URLs. Existing CLI polling can serve as compatible transport, but synthetic browser tests do not equal server-committed support.
5. **Web should evaluate same-origin sessions first.** If backends support browser HttpOnly sessions with session query/logout APIs, Web can avoid saving main JWTs and cross-tab commit locks; desktop and native embedded handover keep main JWTs. That plan needs explicit CSRF, Cookie scopes, and native/browser identity isolation; frontend Cookie changes alone do not complete it. This round uses localStorage single records with Web Locks atomic commits, retaining boundaries for later server-session switching.

The above are suggested new or tightened contracts, not server-implemented facts. Current workspaces lack that OAuth backend's implementation source; frontend fixture updates cannot be called API launches, and no other colleagues will be contacted for this.

#### v2 Response Draft

Existing v1 fields are not renamed; new structures return under explicit versions with old clients continuing v1. The contract draft below awaits backend implementation and integration; example values are not real accounts or credentials:

```json
{
  "schema_version": 2,
  "subject": { "id": "pixcode-subject" },
  "login": { "method": "zai", "region": "cn" },
  "associations_revision": "opaque-revision",
  "associations": {
    "account-provider": {
      "state": "linked",
      "account_id": "business-account",
      "credential": {
        "audience": "account-provider",
        "state": "ready",
        "access_token": "<business-token>",
        "expires_at": null
      }
    }
  }
}
```

- Desktop ready additionally carries `session.access_token`; profile does not return or replace main-session tokens. Web session queries return no tokens. Unknown expiry times use explicit `null`, still under server revocation and not interpreted as permanent validity.
- `unlinked` returns no accounts or credentials; `temporarily_unavailable` returns diagnosable error codes without fabricating empty associations. Association facts separate from `credential.state=refresh_required`; expired credentials do not mean unbinding.
- Main-session invalidation uses `SESSION_REVOKED`; business-credential invalidation uses `UPSTREAM_AUTH_EXPIRED`; temporarily unfindable associations use `ASSOCIATION_UNAVAILABLE`; lack of permission uses `INSUFFICIENT_PERMISSION`. Clients must not log out main sessions from single upstream 401s.
- `associations_revision` describes server association snapshots; local session revisions protect only local concurrency, neither substituting for the other. Backend authorization remains final permission judgment; client caches grant no permissions.

#### Web Completion-Method Draft

Add `client_type=web` and server-allowed return targets to existing init, returning `completion.type=poll` or `redirect`. From 2026-11-16 product interaction switched to same-page redirects (see [Same-Page Authorization](#same-page-authorization-2026-11-16) for reasons), and this draft's redirect completion is compatible. Recommended Web flows bind browser-session versions, with servers comparing versions at completion and atomically establishing sessions; old flows cannot overwrite completed new logins or post-revocation sessions. Polling only tells original pages completion states; original pages reread same-origin sessions without persisting polling bearers or copying JWTs across tabs.

Browsers use HttpOnly, Secure, same-origin-restricted Cookies; creation/logout use POST with same-origin CSRF validation. Desktop and native embedded pages keep explicit bearers. Backends must define explicitly: with explicit bearers present, validate only them; failures cannot fall back to browser Cookies, preventing browser account A from overwriting desktop-injected account B.

Old callback compatibility must also bind initiation-time session versions, not read current versions at callback as expected values. When old clients have not initiated version fields, backend flow/session association judges; "supporting old callbacks" cannot justify ignoring new-session overwrite protection.

```mermaid
flowchart LR
  Old[Old account provider JWT] --> Verify[Server verification and old-identity mapping]
  CN[New CN authorization] --> Verify
  Verify --> Subject[Same canonical PixCode subject]
  Subject --> Assets[Tasks / devices / shares / payments]
  Subject --> Links[Explicit account association states]
  Links --> BM[account provider customer and business credentials]
  BM --> Plans[Personal / team / project plans]
```

### Migration Acceptance Matrix

| Scenario                                                            | Must prove                                                                                     | Current evidence boundary                                                     |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Old BM profile refresh with customer IDs differing from PixCode IDs | Only display fields change without altering main identities or historical asset visibility     | Source has whole-profile overwrite risk needing dedicated regressions         |
| Old BM users actively switch to CN login                            | Servers continue subjects and assets; account association is not new-subject creation          | New CN samples cannot prove old-account mappings                              |
| Install upgrades with old JWTs still valid                          | No logout; new profiles return canonical main identities under old JWTs                        | Backend textual confirmation; real old-credential integration missing         |
| Association queries temporarily fail / explicit unbinding           | Former retains trusted associations; latter cleans that business material                      | Current missing-field contracts can only retain, not prove correct unbinding  |
| Main JWTs valid, BM JWTs expired                                    | Refresh only BM access material; no forced logout, no payment replay                           | Local explicit 401 regressions exist; real expiry/revocation evidence missing |
| BM account or team-project changes                                  | Original account/project caches, PATs, entitlements, and acceleration cards do not cross-use   | Local revision/scope scenarios covered; real business pending verification    |
| Old profile/authorization responses during new-account logins       | Old results cannot write back or restore old subjects                                          | Local Host/CAS and page-race evidence exists                                  |
| Browser, mobile, official site, and embedded pages                  | Each session/credential boundary is explicit; purchases and shares belong to the same subjects | Existing synthetic browser/relay proves only client behavior                  |

### Consumption-Chain Review

Old Global PixCode explicit recovery reproduced similar overwriting with differing-ID fixtures; after fixes it shares display-field-only merge boundaries with account provider; cold-start caches and explicit recovery both retain PixCode main IDs. Exchange stages require server user_id and cannot complete main IDs from upstream sub/id. This result does not prove real historical accounts' server mappings.

| Consumer                                     | This migration risk                                                                          | Close-out method                                                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Cached profiles and explicit recovery        | account provider business userinfo saves customer IDs as main IDs                            | Allow only display-profile merging; both recovery entries verify main IDs unchanged                                                    |
| Provider/plan lists                          | CN direct logout misses AccountSource refresh, leaving old entitlement projections displayed | Post-logout refresh does not depend on old channel branches; request time still reads current credentials                              |
| Personal/team PATs and Key location          | Account IDs, project IDs, or session generations mix, reusing wrong material                 | Bind account domain/account/project/session separately; existing runtime regressions remain                                            |
| Devices, shares, rewards, analytics          | Historical main IDs differing from new canonical IDs make assets seem lost                   | Backends explicitly continue or authorization-resolve old IDs; clients do not guess migration                                          |
| Highspeed historical statistics              | Main-ID changes judge the same person as another owner                                       | Ensure canonical stability first; missing owners trigger no new queries and old TPS retains; hash changes cannot mask identity changes |
| Remote and desktop-embedded CLI              | Old protocols reject fields, partial sync, rollback reuses old revisions                     | Existing capability negotiation and whole-group transactions; only backend-confirmed identities sync                                   |
| Official-site purchases and native embedding | Browser Cookie identities conflict with App explicit JWT identities                          | Explicit entry-identity priority; explicit JWT failures do not fall back to other identities                                           |

Provider projection residue in the table above does not equal still being able to make unauthorized requests; request-time material resolution and backend permission validation are independent boundaries. Main-ID protection fixes also do not equal real historical accounts' canonical mappings proven by real backends.

## 1. Goals and Confirmed Boundaries

PixCode retains one browser-authorization button, selecting `zai_cn`/`zai` through domestic/overseas switching. After login, server-confirmed account associations automatically provide corresponding PixCode and account provider plan capabilities at model providers.

This version **shows no account-service upgrade windows, forces no logout, and requires no existing-user reauthorization before continuing original features**. Association-information backfill failures and login-identity invalidation must be handled separately.

Confirmed boundaries:

1. Login pages keep single buttons and regional switching; retries reuse failed attempts' regions.
2. Login subjects are singular. account provider association credentials do not represent second App logins.
3. PixCode business identities use only server-returned `user.user_id`; they are not derived from phone numbers, emails, PixCode IDs, or account provider customer IDs.
4. Automatic association takes effect at model providers; no upgrade popups or "upgrade notice read" persistence marks are added.
5. Old `account-provider` login-protocol compatibility remains; new login pages do not re-add account provider buttons for it.
6. Associating multiple plans does not equal multiple accounts online or multiple concrete plans executing in parallel. Current execution connections and existing user selections keep current contracts.

Basis: [Product Requirements](https://internal-docs.example.invalid/redacted), [Account Association Technical Conclusions](https://applink.feishu.cn/client/thread/open?open_chat_id=oc_98e0ff89c4dc5713084e01906ddd4675&open_thread_id=omt_198595573ecedba3&thread_position=-1), [No-Popup Product Reply](https://applink.feishu.cn/client/chat/open?openChatId=oc_4a5a0bac5419fe5e083a18b88393ff10&position=2061), [No-Forced-Logout Supplement](https://applink.feishu.cn/client/chat/open?openChatId=oc_4a5a0bac5419fe5e083a18b88393ff10&position=2062).

## 2. This Phase's Scope

| Scope                  | Content                                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main chain             | Regional OAuth, login and profile response parsing, session saving and recovery, associated-account queries, model-provider projection, plan-credential resolution                  |
| Must remain compatible | Old login state, API Keys, Start Plan, personal/team plans, payment continuation, official MCP, desktop-embedded Agents, remote credential sync                                     |
| Integrated in parallel | Web remote control/share login uses new PixCode domestic/overseas entries, removing old account provider login buttons while retaining valid login state                            |
| Compatibility checks   | Desktop-embedded Agents and shared credential consumption; standalone CLI new login entries handled later, with no new external entries this phase                                  |
| Out of this phase      | Client phone-number account merging, server bulk migration, old registration shutdown, task-database migration, multiple plan instances executing in parallel, automatic publishing |

Servers verify upstream identities, associate accounts, and continue business user IDs. Clients consume only trusted results without creating second account-mapping tables.

## 3. Pre-Integration Gaps

| Current implementation                                                                          | Problem under new requirements                                                    |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `WelcomeScreen` regional switching changes only language, with authorization fixed to `zai`     | Domestic selection never enters China-region authorization                        |
| Adapter registration, polling switches, and ready parsing recognize only `zai/account-provider` | Adding one provider constant still misses polling or parse errors                 |
| Login saving clears other providers                                                             | Cannot simultaneously express one subject's associated plan credentials           |
| Plan identities and request tokens read by old OAuth keys                                       | Login channels bind to actual plan accounts                                       |
| Purchase gates and official MCP require login channels to equal plan families                   | Legal associations may still misjudge as logged out or reject requests            |
| New/old responses share one token assumption                                                    | Profile carries no PixCode access token; direct replacement loses credentials     |
| Pre-integration token logs object-spread `data`                                                 | Changed to fixed summaries first; new association fields must not auto-enter logs |

Detailed code locations and per-file tasks are in the [Integration Plan](plans/2026-10-28-zai-cn-login-integration-plan.md). Problems above come from pre-integration source inspection; currently implemented and verified parts are in sections 5.3 and 5.4, with the rest still in implementation.

## 4. Identity and Credential Contract

| Field/concept                   | Responsibility                                                                                             | Forbidden use                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `loginProvider`                 | Authenticated login channels: `zai`, `zai_cn`, or compatible old channel `account-provider`                | Do not directly decide all plan visibility                                                 |
| `user.user_id`                  | PixCode session, device, permission, and asset ownership                                                   | Do not replace with upstream IDs                                                           |
| `zai.user_id`                   | PixCode upstream account identities                                                                        | Do not treat as PixCode business user IDs                                                  |
| `account-provider.customer_id`  | Associated account provider account identifiers                                                            | Do not create second PixCode login subjects from them                                      |
| Login response `token`          | PixCode JWTs accessing PixCode business APIs                                                               | Not MaaS login JWTs or model PATs                                                          |
| `zai.access_token`              | OAuth access tokens returned by selected regions                                                           | Do not treat directly as PixCode JWTs; do not default-apply to overseas business endpoints |
| `account-provider.access_token` | Associated account provider JWTs for their business requests                                               | Do not use directly as model-inference PATs                                                |
| Key ID／PAT                     | Locate and issue short-lived model credentials under explicit plans, organizations, projects, and purposes | Do not replace login identities or reuse across accounts/projects                          |

This sample's `user.user_id` equals `account-provider.customer_id`, which describes only that sample. Clients always read fields by their own contracts without writing that equality as rules.

### 4.1 OAuth Initialization

Keep reusing existing APIs:

```http
POST /api/v1/oauth/cli/init
Authorization: Bearer <poll_token>
Content-Type: application/json
```

```json
{ "provider": "zai_cn" }
```

Global region sends `zai`; old clients may keep sending `account-provider`. Initialization returns `authorize_url`, `flow_id`, `poll_interval_sec`, and `expires_at`; this server also returns `poll_token`. Polling tokens are flow credentials, not post-login account tokens, and do not write to App Credential Stores.

China-region desktop clients retain server `authorize_url` origins, paths, states, and client IDs, changing only `redirect_uri` to current environments' `/app/oauth/login?redirect=pixcode%3A%2F%2Foauth%2Fcallback&app_version=...&provider=zai_cn`. Official-site relay pages forward code/state by `provider=zai_cn` to same-origin `/api/v1/oauth/cli/callback/zai_cn` and wake clients; providers do not enter final deep links. Authorization codes exchange only backend-side; when Host China-region polling flows receive deep links they save only attribution, with login still atomically committed by the same flow's polling. Attribution writes remain constrained by initiation-time credential generations; cancelled, expired, and replaced flows cannot write back new sessions. Old `zai/account-provider` redirect behavior is unchanged. Test and production resolve configurations separately without hardcoding test addresses in business components.

`v3.18.0` lacked prior local China-region relay fixes; this hotfix restores only desktop relay and single-exchange contracts. Web remote control/share keeps existing original-page polling without desktop wakeups. Real upstream acceptance of relay `redirect_uri` and official-site deployment states need separate verification; synthetic E2E does not substitute that evidence.

### 4.2 Login-Completion Responses

Obtain `ready` via `GET /api/v1/oauth/cli/poll/{flow_id}`. The redacted success-sample structure below does not mean all accounts have account provider associations:

```json
{
  "code": 0,
  "data": {
    "status": "ready",
    "token": "<PixCode JWT>",
    "user": {
      "user_id": "<PixCode user ID>",
      "name": "<display name>",
      "email": "<email>",
      "avatar": "<avatar>"
    },
    "zai": {
      "user_id": "<PixCode user ID>",
      "access_token": "<OAuth access token>"
    },
    "account-provider": {
      "customer_id": "<account provider customer ID>",
      "access_token": "<account provider JWT>"
    }
  },
  "msg": "<message>",
  "logid": "<request ID>"
}
```

`user.user_id` and main credentials required for this login must pass runtime schema validation. Association blocks when present must be complete and legal; distinguishing missing associations from upstream query failures still needs server clarification. Missing user IDs must not normalize to `unknown` to complete logins.

### 4.3 profile Responses and Merge Rules

```http
GET /api/v1/oauth/profile
Authorization: Bearer <PixCode JWT>
```

Profile uses the same envelope, with `data` containing `user`, `zai`, and `account-provider` when present. Differences from ready:

| Field                                               | ready                                          | profile            |
| --------------------------------------------------- | ---------------------------------------------- | ------------------ |
| `data.status`                                       | `ready`                                        | Not returned       |
| `data.token`                                        | Returned                                       | Not returned       |
| `data.user`                                         | Returned                                       | Returned           |
| `data.zai.user_id`                                  | Returned                                       | Returned           |
| `data.zai.access_token`                             | Returned                                       | Not returned       |
| `data["account-provider"].customer_id/access_token` | Returned with associations; observed this time | Observed this time |

Merge rules:

- Login ready creates new complete sessions without inheriting another user's leftover association material.
- Profile may update only the same session as at request initiation; mismatched business user IDs reject commits and do not count as automatic account switches.
- Profile lacking `token` or `zai.access_token` does not mean deleting them; saved corresponding main credentials must retain.
- Only successful, explicitly "unassociated" complete results may clear old associations. While missing-field meanings remain unclear, network failures or partial results cannot interpret as disassociation.
- Profile failures end only this association backfill without rewriting as logged out or overwriting original valid sessions.

Secret-bearing raw profiles or token responses do not pass to Renderers. UI receives only user profiles, association existence, refresh states, and availability; request credentials come from Host private services by purpose.

## 5. State Ownership and Persistence

```mermaid
flowchart TD
  UI[Login page region selection] --> O[OAuth Host sole session owner]
  O --> R[Encrypted Credential Store]
  O --> V[Safe user and association-state projection]
  O --> M[Request-time credential resolution]
  V --> S[Model provider plan purchase UI]
  M --> B[Corresponding region and plan business APIs]
  M --> P[Key ID location and PAT issuance]
  P --> A[Target Environment model requests]
```

### 5.1 Internal Session Model

One Host private snapshot should express these facts:

- session revision, login provider, PixCode user, PixCode JWT;
- the region's PixCode user ID, OAuth token, and parseable validity;
- associated account provider customer ID and business JWT;
- association refresh results and latest successful snapshots' ownership.

This is an internal-model suggestion, not new backend DTOs. Physical key names and old-format compatibility finalize during implementation. Retained old `oauth:*` keys may be maintained only by the same owner as compatibility projections; other modules cannot modify them separately.

### 5.2 Atomic Commits

Current Host `save/delete` single operations have file locks, but consecutive operations are not transactions. Login identities and association material must update in the same commit boundaries:

1. Obtain and validate network results outside locks.
2. Read current sessions inside locks, checking expected revisions/subjects still match.
3. Write this session's main credentials and association fields once, retaining unrelated credentials.
4. After successful writes, publish one session/association change event.

Existing Local Credential Service can provide narrow, Host-private conditional batch-update capabilities. Arbitrary batch Secret write APIs do not open to Renderers, and no second account database is added.

Read sides likewise must obtain one complete session snapshot without assembling identities, tokens, and association material from multiple single-key reads across commits. Conditional writes compare in-lock current subjects and revisions; cross-process writers must obey this contract too. Before old CLI per-key write compatibility policies verify, cross-process migration is not claimed safely complete.

Same-account re-login, logout, account switches, and corruption recovery all use these commit boundaries. Reading read-only data must not implicitly write back default configurations as "repairs".

### 5.3 Prior Implementation: Existing-Session Atomic Storage

Before integrating new association fields, converge existing login commits into Host private storage ports: `loadMany(keys)` returns specified keys from one file read; `updateMany(changes, expected, assertCurrent)` reads, compares expected values, applies writes/deletes, and completes one atomic replacement under the same file lock. Comparison failures return uncommitted without rollback-overwriting other writers' new states. Network and ordinary-write encryption preparation occupies no file locks; generation checks re-execute before in-lock commits. System secure storage's first old-value migration completes under the same lock without changing identities or revisions.

Login commits simultaneously include current providers, user profiles, business tokens, refresh tokens, shared PixCode JWTs, and old provider-key deletions. Cancelled and late login results cannot produce half sessions. Existing credential keys stay compatible without second account databases or old user-identity migration this stage.

These batch methods cannot hide by TypeScript interfaces alone: RPC dispatches by runtime object methods. Host retains private objects and registers explicit facades containing only `load/save/delete` for Renderers. CLI keeps existing same-file-lock batch storage paths. System secure storage stages switch to `enc:v2` values; see the [Credential Encryption Specification](plans/2026-10-29-system-credential-storage.md) for old-value migration, system-library failure boundaries, and Linux requirements.

Identity snapshots adopt only current login channels, shared JWTs, and `oauth:session_revision`. First migration may re-encrypt other readable old values without adopting their account identities; idle channels' old corrupt ciphertext is not current-identity invalidation evidence. New logins replace old channel fields as whole groups; current Host/CLI each OAuth commit advances revisions, distinguishing re-logins with identical account and token values. Old binaries do not join this protocol, and old-format readability cannot be described as arbitrary old-binary concurrent-write safety.

Network waits occupy no session queues. Commits, cancellations, and new-flow registrations settle in one queue order: cancellations processed first discard late successes and failures; commits processed first complete those transactions, with later cancellations not rolling back committed logins. Active logout on conditional conflicts errors explicitly; background expiry cleanup on old snapshots silently discards those candidates. Same flows track all in-flight completion candidates as sets. Any failure first waits for other in-flight candidates, avoiding later polling failures prematurely cleaning earlier but possibly successful exchanges; waiting occupies no session queues and does not mutually await error-handling Promises.

Polling-flow deadlines take the earlier of server remaining lifetimes and local five minutes, timed by Host monotonic clocks. Remaining lifetimes are init responses' `expires_at` minus `server_time`, unaffected by local clock skew — see [Local Clock Skew](oauth/desktop-oauth-polling.md#localclockskew). Expiry is terminal: whether Host timers clear flows first or polling sees expiry first, next `pollPendingOAuth` throws expiry errors, login pages stop polling and show retryable failure states with regions unchanged. Timer flow-clearing records initiation generations; after new logins or cancellations advance generations, old expiry facts invalidate and cannot end new flows.

Acceptance first extends AUTH-07: watch isolated credential files' atomic replacements; any observed new login credentials must simultaneously have active providers, user profiles, business tokens, and shared JWTs; original cancellation and duplicate-callback assertions remain.

### 5.4 Regional-Integration Storage Constraints

`zai_cn` is an independent login channel, not a third model-provider family. China region uses server-init-returned authorization sites and parameters; desktop rewrites only official-site relay addresses per section 4.1. Its `zai.access_token` saves in `oauth:zai_cn:access_token` and must not go to global-region business token-exchange APIs. China-region personal business endpoints lack contract evidence; this stage integrates only clarified identity authorization and account provider association material.

Associated account provider uses Host private encrypted key `oauth:linked_account-provider`, containing bound PixCode `userId`, `customerId`, and `accessToken`. New logins write current responses' associations or remove old associations in the same transactions; logout clears them too. `oauth:account-provider:*` must not be reused to forge second logins.

Profile requests explicitly declare `authFailurePolicy: caller-handled`, with current-session validation handling failures itself; global business-request 401 rules do not change. China-region cache recovery judges subject expiry only by PixCode JWTs; short-lived upstream OAuth expiry does not clear main logins. Corrupt association ciphertext clears only association keys without deleting valid subjects.

Regional-entry acceptance: domestic sends `zai_cn`, global sends `zai`; China-region authorization sites, states, and client IDs retain original values, callbacks point to official-site relay pages carrying `provider=zai_cn`, and copied links match browser-opened addresses. Verify deep links first, polling first, and post-cancellation late callbacks separately; authorization codes must not exchange repeatedly or rewrite new sessions. Cancellation during waits keeps original flows. Completion-response associations must be complete and legal; new logins missing `user.user_id` must reject. Tests use account provider customer IDs unequal to PixCode user IDs, verifying fields do not mix.

### 5.5 Plan-Credential Resolution (Core Chain Implemented)

Host generates plan access material from the same atomic snapshots: `loginProvider`, PixCode user IDs, session revisions, target families, plan account IDs, business tokens, and shared JWTs. Global PixCode main logins keep providing original business credentials; old account provider main logins keep providing original credentials; PixCode logins' associated account provider is usable only when bound user IDs match current subjects. China-region upstream OAuth tokens do not project as global PixCode plan credentials.

Personal and team plans must match caller-requested account IDs before Key ID location and short-lived Token issuance. After network returns, recompare the same material including revisions; login switches or same-value re-logins discard old results. Whole Account Source refreshes recheck revisions after final settings reads, and old team-organization completion rechecks complete material, avoiding windows from later file reads. Resolution changes no current execution connections, substitutes no user selections, and forges no second login providers.

**Start Plan material.** Start is PixCode user-level entitlement: quota queries, claims, and model calls use only shared PixCode JWTs without consuming account provider associations or business tokens. Host resolves Start material in this order:

1. When families already have account material (direct login or association), reuse their identities and shared JWTs with existing behavior unchanged.
2. Otherwise only "Start families corresponding to current logins" generate material from PixCode user IDs and shared JWTs; other families still lack Start material.

Login-channel-to-Start-family mapping has one copy (`resolveStartPlanFamilyFromOAuthProvider`): `zai`→`zai`, `account-provider`→`account-provider`, `zai_cn`→`account-provider`. That fallback serves Start only; personal/team plans, official MCP, and quota resets still require direct-login or association material, and China-region upstream OAuth tokens still enter no plan requests.

2026-11-12 correction: the original rule was "Start Plan consumes shared JWTs only when families truly have account material". Domestic-entry new accounts (never registered with account provider, profiles without association blocks) therefore had material in neither family: both Starts judged unconnected showing "Log in to view and use trial plans", queried no balance, and models could not execute; settings pages simultaneously showed two Start entries. v3.17.2's domestic entry was account provider direct login, where login always determined families, so this problem did not occur.

```mermaid
sequenceDiagram
  participant R as Plan Request
  participant O as Host Credential Store
  participant M as Corresponding Plan Service
  R->>O: read target family's session material
  O-->>R: subject, plan identity, token, revision
  R->>M: locate Key and issue Token
  M-->>R: business result
  R->>O: reread and compare same material
  O-->>R: accept if consistent, otherwise discard
```

## 6. New Login and Existing-User Upgrade Flows

### 6.1 New Login

```mermaid
sequenceDiagram
  participant U as User
  participant UI as Login Page
  participant H as OAuth Host
  participant B as PixCode Backend
  participant C as Credential Store
  participant A as Account Source
  U->>UI: select region and authorize
  UI->>H: start(provider, attempt)
  H->>B: cli/init
  B-->>H: flow and authorize_url
  H-->>UI: open authorization page
  U->>B: complete authorization
  H->>B: poll or receive callback
  B-->>H: user main credentials association material
  H->>H: validate state schema and generation
  H->>C: conditional atomic commit
  H-->>UI: login success and safe profile
  H->>A: refresh associations and plan availability
  A-->>UI: update model providers
```

Poll and deep links share completion functions; each flow commits at most once. Region switches, cancellations, or new logins invalidate old attempts; old results cannot overwrite new waiting states or completed logins.

### 6.2 Existing-User Upgrade

```mermaid
flowchart TD
  S[Startup reads existing sessions] --> V{Existing logins valid?}
  V -->|valid or pending validation| K[Keep original logins and selections]
  K --> F[Background profile query backfills associations]
  F -->|success with matching subjects| A[Commit associations, refresh model providers]
  F -->|failure or unconfirmed compatibility| E[Retain original states, record recoverable failures]
  V -->|confirmed original authentication invalid| L[Existing login-expiry flows]
```

No upgrade popups and no proactive logout. Users' currently usable features do not await new association-API success. Truly invalid original logins and active user logout keep existing rules; "no forced logout" cannot interpret as accepting invalid credentials.

**Launch prerequisite: old-version real PixCode JWTs must verify new-profile compatibility.** Observed new-authorization success does not prove old credentials can backfill associations. If servers lack support, prioritize server compatibility rather than substituting forced re-login for confirmed product requirements.

## 7. Model Providers and Plan Requests

### 7.1 Association Visibility and Current Execution Connections

Account Source projects available plans from current subjects' association information; settings pages no longer judge all plan ownership by OAuth provider alone.

Two things must separate:

- **Visible/connectable:** associated plans the same subjects can access per server confirmation.
- **Current execution connections:** user-selected families, personal, or concrete team projects.

Automatic association backfill does not rewrite valid explicit selections, redirect running tasks, or treat viewing another plan as changing execution accounts. Current family-exclusivity specifications need synchronized display-rule adjustments without directly deleting all current gates.

Confirmed this round: retain one current execution connection; new users keep existing default rules; when current associations invalidate, prompt users to reselect without automatically switching to other plans. Original selection intent and association availability retain separately; background refreshes cannot make new execution selections for users.

Implementation constraints:

- `getAccountAvailability()` returns only same-snapshot login providers, business user IDs, revisions, and accessible families without tokens.
- `refreshAccountProfile()` queries profile with current PixCode JWTs; only server-confirmed positive associations with matching subjects merge into current sessions. While missing-block meanings remain undetermined, existing material retains. Network/401/format errors do not log out.
- Startup completes cached-login recovery first, then backfills associations in the background; explicit refreshes can retry, with duplicate requests merging by session. Association backfill cannot preempt in-progress new logins, and old responses discard after logout/account switches.
- Settings pages display current families and associated families. Left-side clicks only browse; connection-method selection commits current execution families. Existing selections retain after re-login/backfill; initialization under existing rules occurs only without first selections.
- Associated-plan Connect uses the same login identities and business material; explicit logout acts on current main logins without creating or exiting fictitious second logins. Purchase embedded-page credential handover accepts separately under T07.
- After logout, when only current families are missing and those families have selections, re-login restores available families via settings CAS without overwriting personal/team selections.
- `providerFamilyDomain` values unusable by current accounts without saved connection selections are not valid selections. Account-available families are `getAccountAvailability().families` plus login channels' Start families (`resolveStartPlanFamilyFromOAuthProvider`). At login completion and startup recovery, existing domains outside that set without `providerFamilyConnectionSelections[domain]` count as pre-login leftover runtime domains and change to `families[0]`, or Start families without those, then restore or initialize connection selections under the two rules above. Saved selections under those domains indicate explicit user intent (e.g. selected associated plans' associations invalidated) and stay unchanged under "prompt users to reselect when current associations invalidate, without automatic switching"; automatic logout (401/JWT invalidation) does not clear domains, so this condition likewise applies at login completion. Judgment uses only local session snapshots without network dependence; writes reuse settings CAS without clearing to null, avoiding login-entry guards. Typical source: logged-out users "Skip" on API Key pages selecting PixCode (writing domains only, no selections), then log in via domestic entries (`zai_cn`). Without correction, accounts' Start and personal/team plans are not current execution connections, upgrade entries open PixCode purchase pages, and official sites keep showing "Waiting for App login information".
- Enterprise pricing, organization queries, and Key queries/creation fixedly use the same session material; revision checks run before/after each network request and before final returns, without splicing results or creating Keys after account switches.

Complete parallel execution of multiple Account Provider instances remains under the [Existing Deferred Draft](working-memory/provider-refactor/steps/todo-101-concurrent-account-providers-draft.md); this phase does not start that rework.

### 7.2 Request Material

| Purpose                                                 | Resolution rule                                                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| PixCode API/Relay identities                            | Current PixCode JWTs and business user IDs                                                                                   |
| account provider plans, quotas, subscriptions, projects | Current-session-confirmed account provider JWTs/customer IDs, provided per API field requirements                            |
| Personal/team model calls                               | Resolve Key IDs under corresponding accounts, organizations, projects, and purposes, then issue PATs                         |
| Start Plan                                              | Shared PixCode JWTs; without family account material, only login-corresponding Start families fall back (5.5)                |
| Official MCP/plugins                                    | PixCode JWTs + same-session-confirmed plan JWTs + current team scopes                                                        |
| Idle tasks/acceleration modes                           | Same main sessions and selected plans; idle keeps PAT channels, acceleration uses snapshot business JWTs                     |
| Quota-reset states/operations                           | Same sessions' PixCode JWTs and corresponding family JWTs; recheck current connections without splicing two independent keys |

Validate same sessions and target-plan scopes before/after requests. Residual credentials, other-family tokens, or personal plans cannot fall back team requests. Multiple-Key selection must be stable; deleted Keys follow existing location-recovery paths without creating new Keys each time.

Official MCP's current "login channels must equal plan families" checks should become trusted-association checks rather than direct removal. Before/after snapshot validation and reserved-header anti-overwrite rules remain.

Idle and acceleration credential resolution obeys the same ownership rules: resolve selected connections → capture associated session material → issue selected-scope PATs → recheck material, connections, and sync Registry revisions → return private snapshots. Acceleration requests take snapshot business JWTs directly without rereading `oauth:<family>:access_token`. With China-region main logins, selected associated account provider personal/team still works under original support matrices; number claiming, card drawing, and inference protocols do not change.

Acceleration cards are maintained by Host HighspeedCardService and privately bind draw-time account scopes (including session revisions, plan families, organizations, and projects). Draw requests use material captured at the same time; ownership rechecks on response return and before card reuse. Account switches, re-logins, or team switches meanwhile discard old cards and cooldown states, falling back to ordinary sending this time. Bindings enter no RPC cards or persisted data.

### 7.3 Regional Isolation

China and global regions maintain authorization and business destinations separately. `zai_cn` cannot directly reuse overseas `/api/auth/z/login` or overseas plan endpoints unless contracts and measurements confirm support. Credential refresh goes only to original trusted regions; test accounts do not serve production requests.

## 8. Exceptions and Concurrency

| Situation                                            | Handling                                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Profile network errors, 5xx, timeouts                | Association backfill fails retaining original valid logins; not treated as unassociated or globally invalid |
| Profile user ID mismatches, illegal structures       | Do not commit, auto-merge, or switch accounts                                                               |
| Confirmed unassociated                               | Handle only those subjects' association material; do not copy other users' credentials                      |
| Associated account provider JWTs rejected            | Targetedly refresh associations/mark unavailable; do not directly clear PixCode identities                  |
| Current PixCode identities confirmed invalid         | Existing expiry handling, cleaning those sessions and derived credentials                                   |
| Old-request 401s later than new logins               | Compare original request credentials with current revisions; cannot clear new sessions                      |
| Profile responses later than manual plan selections  | Update associations only; retain new selection intent                                                       |
| Logout during profile queries                        | Invalidate query generations; late results cannot revive logins                                             |
| Account/team switches during official MCP resolution | Discard whole combined material without splicing two credential generations                                 |
| New profiles incompatible with old logins            | Retain original states and report compatibility problems; no automatic forced re-login                      |

Association-backfill requests need explicit purposes and failure ownership; generic 401 hooks cannot clean whole sessions first without authentication-invalidation evidence. Before concrete API error codes and old-credential behavior confirm, arbitrary empty 401s do not bind as new global logout conditions.

Current `NodeApiClient` 401 handling identifies global authentication invalidation by whether requests carry current PixCode JWTs. Background profile queries therefore cannot directly use default error classification; mark those requests' backfill purposes first, keep ordinary business requests' original invalidation handling, and verify with runtime assertions that profile 401s do not clean valid sessions.

## 9. Multi-Device Boundaries

- **Desktop:** OAuth and association material are managed by local Host. Main handles windows, routing, and coordination without saving second account truths.
- **Remote Environments:** sync formal credentials through existing Provider Provisioning; Source allow-lists, Target schemas, triggers, and conditional commits update together. Targets re-encrypt and use their own Registry and ModelFactory.
- **Old Targets:** without new-snapshot support, explicitly reject before any writes or take confirmed compatibility paths, without partial overwrites or false success.
- **Mobile remote control:** keeps PixCode identities; association-backfill failures do not proactively revoke valid connections. `desktop-continuous` and `web-remote-replayable` delivery rules are unchanged.
- **Web:** `/remote` and share login have independent state/storage. This phase integrates new PixCode domestic/overseas entries, removing old account provider buttons and retaining valid login state; complete desktop Secret snapshots cannot copy to browsers. Website entries in screenshots maintained by other repositories need contract synchronization with corresponding maintainers, without guessing implementations in this repository.
- **CLI:** desktop-embedded Agents' new credential-consumption compatibility must verify. Standalone CLI new login entries are handled later without new external entries this phase; shared-file reads/writes and cleanup must not break new sessions.

## 10. Logs and Runtime Evidence

Log only providers, stages, results, association presence, durations, and request IDs without tokens, authorization codes, complete user profiles, or Cookies. This branch first changed PixCode adapters' spread-style `data` redaction to fixed-field summaries; subsequent association integration must not restore raw-response output. Security regressions and original login-race E2E pass; see [AUTH-07 Supplement](testing/desktop-auth-config-e2e-cases.md#auth-07-Supplementary associated credential log isolation).

On 2026-10-28, test accounts completed this verification:

| Request                                                                   | Result                                                                |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| China-region in-site account APIs                                         | 200, confirming existing in-site logins                               |
| `cli/init(provider=zai_cn)`                                               | 200／code 0                                                           |
| China-region authorization and callbacks                                  | Authorization succeeded                                               |
| `cli/poll`                                                                | 200/code 0/ready                                                      |
| Query profile with new PixCode JWTs                                       | 200/code 0, returning PixCode and account provider associations       |
| Query profile directly with in-site session tokens or OAuth access tokens | Both 401 this time; in-site tokens with `X-token-type: zai` still 401 |

In the same sample, ready and profile's three identity groups agree; profile returns no PixCode tokens or PixCode access tokens. OAuth access-token validity is 3600 seconds, and ready returned no refresh tokens. PixCode JWTs and account provider JWTs showed no `exp` and cannot infer permanent validity.

That verification covers no old credentials, unassociated accounts, real plan requests, refresh, or multi-device. Raw request IDs and fuller redacted structures are in the [Integration Plan Measurement Records](plans/2026-10-28-zai-cn-login-integration-plan.md#15-Test Environment Actual Measurement-2026-Year-October-Month-28-Day).

## 11. Implementation Order and Acceptance

| Stage                           | Deliverable                                                                                             | Required verification                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Contract determination          | Separate ready/profile schemas, old-credential compatibility, missing-association and refresh semantics | Success/unassociated/error samples; old JWTs query profile                                      |
| Login main chain                | China-region configuration, unified completion functions, conditional atomic session commits            | Correct regions; cancellation, duplicate callbacks, account switches, cold starts               |
| Association integration         | Account Source, plan material, purchases, official MCP                                                  | Unassociated does not report login failure; no account/project crossing; no credential printing |
| Existing users and multi-device | Background backfill, provider updates, Remote/Web/CLI applicable items                                  | No popups, no forced logout, original features retained, complete sync, old Target rejection    |

Prefer reusing existing OAuth race, credential recovery, expiry, Provider reactivity, and purchase E2E. New scenarios maintain case/fixtures before code changes. API success cannot substitute UI or cross-device acceptance; App business unit tests are retired and old unit tests do not return.

Implementation delivery must complete applicable typecheck, lint, architecture, format checks, and desktop/mobile/remote E2E; CLI-involving work executes independent tests. Concrete files, commands, and candidate assertions are in the [Integration Plan](plans/2026-10-28-zai-cn-login-integration-plan.md).

## 12. Contract Conclusions and Open Acceptance Loops

Later confirmations and implementation replaced initial API prerequisites. Current delivery follows existing OAuth APIs without awaiting backend repositories or new Web session APIs. API descriptions, client synthetic acceptance, and real-account runtime results record separately.

| Item                                 | Current conclusion                                                                                     | Missing proof                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Old PixCode JWTs query profile       | Backends confirm support; clients keep old logins with background positive association backfill        | Real old JWTs' and new CN logins' main-identity/historical-asset continuity            |
| Profile missing association blocks   | Possibly unassociated or query failures; retain same subjects' existing material                       | Real unassociated/upstream-failure samples                                             |
| Associated JWT refresh and rejection | Existing profile can refresh; explicit 401 triggers targeted background refresh without request replay | Real expired/revoked token verification                                                |
| CN business credentials              | CN upstream tokens have no current business use; use associated account provider existing APIs/Keys    | Real plan requests and model execution                                                 |
| Official MCP                         | Backends confirm associated combinations accepted; client headers/material binding verified            | Real MCP tool calls                                                                    |
| Web and official sites               | Existing init/poll; single records, origin CAS, and revisions; local 22+18 browser scenarios           | Actual CORS/upstream flows after manual legal authorization; self-deployment forbidden |
| Remote and devices                   | v3 atomic sync, local relay, and 390px browser paths verified                                          | Isolated SSH, physical phones, public relays, and target-system physical devices       |

Unobtained real evidence above remains overall-completion gaps; local success or verbal API confirmation cannot substitute. Detailed commits and evidence are in the [Integration Plan Current Completeness Check](plans/2026-10-28-zai-cn-login-integration-plan.md#integrity check according to the latest evidence).

### Official MCP Associated-Session Constraints

Official MCP calls and quota queries share Host credential resolution. Main login channels may be `zai_cn`, with paid material read from the same sessions by current execution connections' families; login channels need not equal plan families. Identity-only requests retain main-login identifiers without fictitious plans. After reading Registry, current Account Access, and credentials, recheck subjects, revisions, material, and selections; synchronously check Host Registry revisions before/after asynchronous reads, rejecting old combinations on account switches or reselections. Externally send only existing PixCode/plan/team identity headers without China-region upstream OAuth tokens or long-lived API Keys.

### Remote OAuth Session Sync Supplement

Remote execution mirrors reuse [Provider Provisioning](remote/provider-provisioning.md)'s sole Source/Target and Main lane. v3 includes domestic fields, association blocks, and revisions in existing session groups; old Targets reject with zero writes. Targets commit and roll back only through whole-group batch CAS, without treating multiple single-key saves as atomic logins. v1/v2 compatibility inputs do not inherit targets' old associations. That document governs concrete boundaries and acceptance.

### Purchase-Page and Reward-Page Credential Handover

Embedded web pages obtain main identities, session revisions, PixCode JWTs, and (only old PixCode/account provider logins) current-channel OAuth tokens through OAuth Host one-time session snapshots, without splicing multiple generic credential.load calls. China-region OAuth tokens and associated account provider private tokens do not return to Renderers. Domestic users' purchase pages receive only PixCode JWTs, with official-site profiles backfilling associations by current main sessions; reward pages use main JWTs directly under original APIs.

Purchase target families separate from login channels: URLs still denote plans to purchase, while injected active providers denote real login channels. Both page types clear old material on session switches, re-logins, closing, and leaving trusted URLs; recheck subjects/revisions before injection and validate page URLs at script execution. Reward bridges recognize zai_cn, while purchase pages still provide only existing zai/account provider plan entries.

### Backend Confirmation Supplement

[21:05 Backend Reply](https://applink.feishu.cn/client/chat/open?openChatId=oc_0ecc69bfb844c018e4f84a8103fa3d41&position=3510) confirms existing PixCode JWTs can access profile, missing blocks may be unassociated or query failures, repeated profile can refresh, and official MCP accepts associated JWTs. Domestic uses associated account provider JWTs and existing business/Key logic without CN upstream tokens exchanging overseas business credentials. New customer ID aggregate queries are later independent optimizations not introduced this round. These are API-contract confirmations, still recorded separately from real-account runtime acceptance.

### Associated Business JWT Rejection Recovery

For requests sent directly to trusted account provider business paths with Authorization exactly equal to current associated JWTs, confirmed HTTP 401 or numeric code=401 triggers one merged background profile refresh. Refreshes must carry initiation-time provider/user/revision expectations; commits remain protected by original session-snapshot CAS. Original business errors return as usual without awaiting profile completion or automatically replaying requests (including payments). Next user operations read new material.

Covers only association material (login channels differing from account provider families); main JWTs and old direct logins keep original invalidation paths. PATs, ordinary 403s, wrong origins, replaced association tokens, and caller-handled requests do not trigger this recovery. Dual-JWT additional headers and channels bypassing NodeApiClient do not infer invalidation sources through this observer.

```mermaid
sequenceDiagram
    participant Request as Business Request
    participant Session as Current Session
    participant Profile as profile
    Request->>Session: capture provider / user / revision before requests
    Request->>Request: receive associated JWT 401, return original error
    Request->>Session: background-recheck original session
    alt still same session
        Session->>Profile: merge concurrent refreshes
        Profile->>Session: original-snapshot CAS commits legal associations
    else re-logged-in or logged out
        Session-->>Request: skip old requests
    end
```

Local acceptance: `account-key-usage-scene.test.ts` ASSOC-401 covers ordinary 403 no-refresh, same-token new-revision old-401 rejection (awaiting background-completion barriers), concurrent-401 merging, original-request no-replay, new requests using new association material, and logout during JSON401 refresh without revival. Combined with original account 4 cases and account provider direct-login 401 cases, 6 pass; artifact `desktop-e2e-20261028135859983-p17763-2b5fdf1570ed49cf`. Synthetic HTTP and real local Host only, not real expired tokens or mobile/SSH physical-device acceptance.

### China-Region Identity Mobile Remote-Control Authentication

Main telemetry/remote-control read-only authentication readers must accept `zai_cn`, using current PixCode main JWTs and main user IDs without upstream OAuth or associated account provider JWTs. Recheck providers and user IDs during reads; telemetry reads must not clean credentials. China-region accounts should register devices and establish relay pairings; association-material refresh alone does not revoke paired connections, while explicit logout still closes connections. This does not change Web login authorization-page plans.

Acceptance extends existing `web-remote-control-session-events.test.ts`: isolated China-region main logins → real Main remote-control startup → local relay WebSocket pairing → actual profile association updates → original devices and connections retained → actual OAuth logout → connections close. It verifies Main/Host/relay boundaries, not physical-phone pages or public relays.

```mermaid
flowchart LR
  C[China-region main identity and PixCode JWT] --> M[Main read-only identity verification]
  M --> R[Relay registration and pairing]
  P[Same-subject association refresh] --> K[Retain main identities and existing connections]
  K --> R
  O[Explicit logout] --> X[Revoke remote control and close connections]
```

2026-10-28 local acceptance: old implementations' China-region remote control stayed `auth-required`; after reader fixes, real Main registration and WebSocket pairing completed. `web-remote-control-session-events.test.ts` passes 3 cases, artifact `desktop-e2e-20261028140521667-p24525-f392f902ed90c4d1`, including original device-save-failure and post-logout settings-failure cases. Association refresh changes only revisions and association material, retaining original device SIDs and paired sockets; sockets close after logout. Local fake relays do not represent mobile browsers or real relays.

### Mobile Web and China-Region Desktop Identity Compatibility Acceptance

Existing browser logins and China-region desktop main logins connect under existing relay pairing contracts whenever PixCode user IDs match, without requiring identical OAuth channel names. Browsers use their own main JWTs without copying desktop upstream/association tokens. Candidate `web-remote-control-regional-login.test.ts` uses 390px touch pages to verify real Web→relay→Main→Host connections; after association refresh, workspaces remain readable, and desktop logout invalidates pairings.

2026-10-28 verification passes: `desktop-e2e-20261028141013492-p26279-ad749d8626346fe2`. Browsers use independent synthetic JWTs; after reload, new sockets receive successful bootstrap including actual Host workspaces; page screenshots show project lists, and post-logout shows desktop offline. Mobile caches contain no CN upstream or association tokens. Scope is desktop local services + 390px Chromium touch simulation + local relays, excluding new regional Web login entries, public networks, and physical phones.

### Web Remote-Control and Share-Page Regional Authorization

Implemented one authorization button with domestic/overseas switching; authorization completes through same-page redirects, with callback pages completing logins (from 2026-11-16, see [Same-Page Authorization](#same-page-authorization-2026-11-16)). Existing valid logins do not force-logout. After the user confirmed no backend-repository access, this round uses existing init/poll without adding or assuming same-origin Web session APIs. Prior HttpOnly-session and v2 API drafts remain later suggestions only.

Main-repository remote-control/share 22 local browser acceptances and official-site 18 browser acceptances pass, including regions, sizes, themes, and corresponding concurrency boundaries. 2026-10-29 supplements real test accounts' CN Web/desktop authorization, restart recovery, logout isolation, and post-logout re-login; subjects and associated accounts stay consistent. Associated JWTs successfully access account provider account APIs, with expired team entitlements matching client prompts. Real local copies also read 4 old tasks including archives and old formats; 2 old public shares display on current pages, 1 old link correctly shows expired, and 1 DOCX attachment size and digest verify consistently. Full records are in [Integration Plan Real-Account Acceptance](plans/2026-10-28-zai-cn-login-integration-plan.md#2026-10-29-real account local acceptance). This still cannot establish server existing ownership, private-share permissions/continued imports, valid-plan inference/MCP, global-region real authorization, production CORS, payments, or all-platform acceptance.

### Same-Page Authorization (2026-11-16)

**Problem.** Web regional login in 3.18.0–3.18.2 opened authorization in new tabs via `window.open` with original pages polling. In-app browsers (WeChat, Feishu, and other WebViews) do not meet that premise: iOS WKWebView without multi-window implementation returns `null` from `window.open` and login fails immediately; Android WebView with multi-window off opens in current pages, destroying original pages and polling; iOS Safari suspends JS when original pages background. The latter two cannot be reliably detected in code. 3.17.2 used same-page redirects without this problem. Gateways distribute `/remote/v4` by `app_version`, so only QR codes generated by 3.18 desktops are affected.

**Decision.** Always same-page redirects, retaining no popup paths and no environment-based fallback. Web Locks rules are unchanged (no new-login commits without them). Remote control and share share one flow.

**Initiation (login pages).**

1. Register attempts and origin snapshots inside locks (as above).
2. Call `cli/init` with random poll credentials; validate attempts still belong to this run.
3. Save in same-origin localStorage pending lists: nonce, provider, callback addresses, origin snapshots, `flowId`, poll credentials, authorization `state`, polling intervals, local deadlines (`Date.now()` + remaining lifetimes computed from `server_time`), and safe return addresses.
4. Change only authorization URLs' `redirect_uri` to Web callback addresses: remote control uses `/remote/v4` carrying `app_version/sid/mid/name`, share uses `shareRedirectUri`. Authorization sites, `client_id`, and `state` keep server-returned values.
5. Redirect via `location.assign`. Cancellation or failure before redirect clears attempts and pending; after redirect, login pages stay in waiting states.

**Completion (callback pages).**

1. Callback `state` is server flow state, not locally encoded state. First retrieve and delete pending by `state`; if not found and `state` parses in local formats, take account provider old exchange; otherwise treat as CSRF failure without backend requests.
2. Callbacks carrying `error`, changed attempts or snapshots, or exceeding local deadlines fail without backend calls.
3. Same-origin `GET /api/v1/oauth/cli/callback/{provider}?code&state`, identical to official-site relay pages; authorization codes exchange backend-side only, never frontend.
4. Serially poll with pending credentials until `ready`, failure, or expiry; `ready` accepts only canonical `user.user_id`.
5. Conditionally commit single-record sessions inside locks, replacing to pending return addresses. Retries also return to those addresses.

**Poll credentials in pending.** Memory does not survive same-page redirects, so poll credentials write into pending. They are valid for one flow only, have deadlines, delete on retrieval, retain at most 5, and clear with pending on logout. They write to no URLs or session records.

**Verification evidence (2026-11-16, production).** Real domestic accounts: after `cli/init(zai_cn)`, changed `redirect_uri` to `https://pixcode.uthakkan.in/remote/v4?app_version=3.18.2`; `zchat.z.ai` authorization returned to that address with `code/state`; `state` matched flows; same-origin `callback/zai_cn` returned authorization success; first poll was `ready` with `user_id`, main JWTs, and association material. Global-region `chat.z.ai` accepting scan-parameter `/remote/v4` callbacks is proven by 3.17.2 online use; desktop `redirect_uri` rewriting with backend code exchange proves backends do not require consistency. Share callbacks verified the same way the same day: `redirect_uri` changed to `https://pixcode.uthakkan.in/cn/share/callback`, authorization returned there with `code/state`, `callback/zai_cn` returned success, and first poll was `ready`.

**Limitation.** Callbacks land on build endpoint origins. Local development pages (e.g. `localhost`) receive no regional-login callbacks; real regional-login integration uses deployed environments, with synthetic E2E locally.

### Browser Session Commits Under Existing OAuth (2026-10-29)

- Web CN/Global logins reuse existing `/api/v1/oauth/cli/init`, `/callback/{provider}`, and `/poll/{flowId}`; current pages redirect to authorization sites and callback pages forward authorization codes with serial polling — see [Same-Page Authorization](#same-page-authorization-2026-11-16). Single records save main JWTs, server `user.user_id`, display information, login channels, and random revisions. Global region also saves this response's global business tokens for same-origin official-site global-plan queries; CN saves no upstream tokens, and associated account provider tokens do not persist in browsers.
- New and old authorization share the `pixcode-browser-oauth` lock and sole attempt. Initiation records current session snapshots; callback/ready commits first check attempts, snapshots, and cancellation states. Old pending without origin snapshots does not complete, and existing valid logins are unaffected.
- Logout invalidates attempts and epochs. New logins/logouts in other same-origin tabs invalidate old in-flight results; identical JWTs with differing revisions are new sessions. Device queries, token requests, and paired connections converge under these boundaries.
- Without Web Locks, historical-login reads and logout remain, without degrading to unsafe new-login commits.

```mermaid
sequenceDiagram
  participant Page as Login Page
  participant Store as Same-Origin Session Store
  participant Auth as Authorization Site
  participant CB as Callback Page (same origin, may be another tab)
  participant API as PixCode Server
  Page->>Store: register attempt + origin snapshot inside lock
  Page->>API: init (random poll credentials)
  Page->>Store: save pending (flow, poll credentials, state, return address, deadline)
  Page->>Auth: current-page redirect, redirect_uri changed to Web callback address
  Auth-->>CB: code + state
  CB->>Store: retrieve and delete pending by state
  CB->>API: GET callback/{provider} (backend exchanges code)
  loop incomplete and unexpired
    CB->>API: poll (pending credentials)
  end
  API-->>CB: ready (main JWT + canonical user_id)
  CB->>Store: check attempt/snapshot inside lock
  alt still current flow
    Store->>Store: single-record commit new revision
    CB->>CB: replace to pending return address
  else logged out/replaced by new login/expired
    Store-->>CB: reject old results, retain current sessions
  end
```
