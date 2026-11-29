# MCP OAuth Two-Phase Connection Specification (v4)

> Status: design finalized, implemented across PR1–PR3. Date: 2026-08-14. Revision: 2026-08-24, completing runtime tool-caller budgets, shared-recovery ownership, and exception convergence. Baseline: `exa-oauth-analysis` / `bfc91c54a9`. Production SDK: `@modelcontextprotocol/client@2.0.0` (`apps/pixcode-cli/packages/adapters/package.json:105`). The repository also contains `@modelcontextprotocol/sdk@1.29.0`; this specification and implementation use only `client@2.0.0`. Root-cause analysis: `docs/analysis/exa-oauth-reauth-analysis.md`. Prerequisite specification: `docs/mcp-oauth-client-auth.md` (configuration, credential integrity, settings-page boundaries).

## 1. Problem and Goals

### 1.1 Two Settled Root Causes

| Root cause                             | Mechanism                                                                                                                                                                                                                                                                                                                                                                                              | Field evidence                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| **R1 refresh race**                    | Multiple CLI processes share `~/.pixcode/v2/credentials.json`. `withFileLock` covers only credential reads/writes, not network token exchange. When access tokens expire, processes concurrently refresh with the same refresh token, hitting the authorization server's rotation reuse-detection and revoking the whole token family; the SDK then invalidates tokens and degrades to reauthorization | 8-12 `08:54:49Z` connection succeeded, `09:00:13Z` already in interactive authorization |
| **R2 second-authorization death loop** | DCR-registered clients lock `redirect_uris` to the random callback port at registration time; callback servers change ports on every `listen(0)`. On redirect_uri mismatch, authorization servers must not redirect back per RFC 6749 §4.1.2.1 and render error pages in place; callbacks never arrive and retries never self-heal                                                                     | Client registered port `54735`; subsequent authorizations used `58670`/`58676`/`61820`  |

R2 amplifiers: settings-page leases and session leases each built independent OAuth transactions, producing multiple clients, states, and authorization URLs; the session startup budget of 15 seconds was misimplemented as "authorization transactions may live only 15 seconds".

### 1.2 Design Principles

1. Passive connections: zero listeners, zero discovery, zero DCR.
2. Only interactive authorization builds listeners; cross-process single-flight; DCR clients live in transaction memory.
3. All refreshes (proactive and reactive) converge into one cross-process file lock.
4. Deterministic OAuth errors invalidate by generation CAS; only non-deterministic errors fail soft.
5. Caller waiting budgets separate from authorization-transaction lifetimes: 15 seconds is callers' waiting budget; authorization transactions have a global lifetime of 300 seconds.
6. Runtime (`callTool`) and connection establishment use the same Phase 2 → Phase 1 orchestration; self-healing only on startup paths is not allowed.
7. Shared recovery is owned by adapter/session lifecycles; any tool caller's timeout or cancellation ends only its own waiter and cannot cancel shared authorization. Recovery Promises must be total operations, ultimately converging records to connected or failed.

### 1.3 Current Defect: Passive Connections Also Open Listeners

`resolveAuthorizationCodeOAuthConfig()` returns `{ type: "authorization_code" }` for any HTTP/SSE MCP without an `Authorization` header (`mcp/index.ts:1012-1025`). `createTransport()` then unconditionally creates OAuth sessions, and `createMcpAuthorizationCodeOAuthSession()` calls `listen(0)` before returning (`mcp/oauth.ts:67-80`, `auth/localhost-callback.ts:69-83`).

Result: **every HTTP MCP connection occupies an HTTP listener on a random port, even when credentials are fully valid and no authorization is needed at all.** This is both R2's port source and the resource problem Phase 1 must solve first.

## 2. Overall Architecture

```mermaid
flowchart TD
    A[connectServer] --> B{HTTP/SSE and no<br/>Authorization header configured}
    B -- no --> Z[stdio / static header<br/>no OAuth involved]
    B -- yes --> C["Phase 1: pure AuthProvider<br/>zero listeners / zero discovery / zero DCR"]
    C --> D[client.connect]
    D -- success --> E[connected]
    D -- authentication-class error --> F{classification}
    F -- interactiveRequired<br/>second 401<br/>InsufficientScope --> G["Phase 2: interactive authorization orchestration"]
    F -- temporary refresh failure / other --> H[failConnection<br/>retain credentials]
    G -- leader authorization succeeds --> I[destroy Phase 2<br/>client/transport/listener]
    I --> C
    G -- follower observes<br/>generation change --> C
    G -- caller budget expires --> J[return snapshot<br/>background transaction keeps living]
    J -.->|background reconnect after<br/>generation change| C
    E --> K[callTool]
    K -- 401 / second 401 / 403 --> F
```

The two phases' hard boundaries:

- Phase 1's provider has **only** `token()` and `onUnauthorized()`. It is not an `OAuthClientProvider`, so transports' `_oauthProvider` stays empty (the `isOAuthClientProvider` branch at `client/dist/index.mjs:4977-4980`), and the SDK's `auth()` / discovery / DCR do not participate at all.
- Phase 2 **creates no MCP transport**. It directly calls the SDK-exported `auth(provider, options)` to drive discovery → DCR → authorize → code exchange. Therefore the hazard that "Phase 2's authenticated transport would live into runtime carrying `_oauthProvider`, and on 401 take the SDK's `handleOAuthUnauthorized()` → `auth()` bypassing the refresh lock" (`index.mjs:245-276`) structurally does not exist: no transport can be mistakenly retained. After authorization succeeds, callers reconnect directly with Phase 1's pure AuthProvider.
- Phase 1's probing transports always close before entering Phase 2: on negotiation failure the SDK has already called `transport.close()` (`index.mjs:3283-3287`), and spent transports cannot be reused.

## 3. Phase 1: Runtime Pure AuthProvider

### 3.1 Provider Shape

```ts
{
  async token() {
    const pair = await loadCanonical();
    if (!pair?.tokens) return undefined;                 // → 401 → onUnauthorized
    if (!isNearExpiry(pair)) return pair.tokens.access_token;
    return await refreshUnderLock(pair, { reactive: false });
  },
  async onUnauthorized() {                               // transport then retries once automatically
    const pair = await loadCanonical();
    if (!pair?.tokens?.refresh_token) throw interactiveRequired();
    await refreshUnderLock(pair, { reactive: true });
  },
}
```

SDK contract (`index.d.mts:186-201`): `onUnauthorized()` returns `Promise<void>` and its return value is ignored; its duty is "make the next `token()` return a usable token". Therefore `refreshUnderLock` must publish results to canonical and make providers' next reads bypass caches.

401 seam semantics (`index.mjs:4848-4866`, `5103-5120`, `5340-5358`):

- `onUnauthorized` is called at most once per request (`!isAuthRetry`).
- Errors it throws bubble unchanged through `markAuthSeamEscape()` with identity retained.
- When retries still 401, it throws `SdkHttpError(SdkErrorCode.ClientHttpAuthentication, "Server returned 401 after re-authentication")`.

### 3.2 Canonical Credential Structure

```ts
interface McpOAuthCanonicalCredentials {
  client_information: OAuthClientInformationMixed;
  expires_at?: number; // new: epoch ms, derived from obtained_at + expires_in
  generation?: string; // new: unique 128-bit random id per publication
  issuer?: string; // new: stored field only, not part of keyPrefix keying this time
  obtained_at?: number; // new: epoch ms
  published_by: string; // retained: transaction id, diagnostics only
  tokens: OAuthTokens;
  version: 1 | 2; // not bumped
}
```

**All new fields are optional, and version is not bumped.** Appending optional fields is backward compatible for old readers (ignore unknown fields); bumping version would instead make unupgraded CLI/desktop treat new records as unknown versions and ignore them wholly, falling back to legacy mirrors and losing canonical pair guarantees — while "unknown versions must retain original values" is precisely the existing constraint.

`generation` must be a random id changing on every publication and **cannot reuse `published_by`**: `published_by` is a state-derived transaction id that multiple refreshes in the same transaction do not change (`oauth.ts:223-228`), so it cannot carry CAS and follower-observation duties. Random ids also eliminate ABA. During migration, old records (without `generation`) use stable hashes of canonical raw JSON as baseline generations.

`OAuthTokens` has only `expires_in` without acquisition times, so `obtained_at` must be recorded by us, otherwise cross-process real expiry points cannot be computed. Near-expiry judgment keeps the 30-second skew.

### 3.3 refreshUnderLock

```mermaid
flowchart TD
    A["refreshUnderLock(pair, reactive)"] --> B["withFileLock(refresh lock file)"]
    B --> C[Reread canonical inside lock: cur]
    C --> D{cur.generation<br/>!= pair.generation}
    D -- yes --> E{cur.tokens exists}
    E -- yes --> F["Merge: return cur's access_token<br/>zero second network requests"]
    E -- no --> G["Winner already cleared tokens<br/>throw interactiveRequired"]
    D -- no --> H["resolveAsMetadata()"]
    H --> I{discovery record<br/>exists and unexpired<br/>and issuer matches}
    I -- yes --> K[Use cache]
    I -- no --> J["discoverOAuthServerInfo() once<br/>write back timestamped record"]
    J -- failure --> L{reactive}
    K --> M["refreshAuthorization(asUrl, {metadata,<br/>clientInformation, refreshToken, resource})"]
    J --> M
    M -- success --> N["publishCanonical<br/>new generation / obtained_at / expires_at<br/>client untouched"]
    M -- invalid_grant --> O["CAS clear tokens (expected=cur.generation)<br/>throw interactiveRequired"]
    M -- invalid_client --> P{statically configured clientId}
    P -- yes --> Q["throw configuration error<br/>do not enter Phase 2"]
    P -- no --> R["CAS clear whole client+tokens pair<br/>throw interactiveRequired"]
    M -- network / 5xx --> L
    L -- no proactive --> S["fail-soft: return existing access_token"]
    L -- yes reactive --> T["throw temporaryRefreshFailure<br/>retain credentials, do not enter Phase 2"]
```

Key constraints:

- **Lock files are independent of credentials files.** Inside locks, `publishCanonical()` is called, which itself uses `withFileLock(credentials.json)`. Locks on two different paths cannot self-reenter and deadlock.
- **Lock-file basenames contain only hashes and hyphens.** `keyPrefix` looks like `mcp:oauth:<hash>`, and colons are illegal in Windows filenames, so it must transcribe to `mcp-oauth-<hash>.refresh` in the same directory as credentials.
- **Lock-acquisition budgets must cover network budgets.** `withFileLock` defaults `lockMaxWaitMs` to 8 seconds (`privateFilePersistence.ts:9`), while discovery + refresh's two network requests may exceed 8 seconds, so pass 45 seconds explicitly. After waiter timeouts, **reread canonical first**: use directly if generations changed with tokens present, otherwise report `temporaryRefreshFailure` (lock-wait failure is not grant invalidation).
- **Fail-soft boundaries split by proactive/reactive.** Proactive (`token()` near-expiry path) network failures may return current values: tokens have not yet been rejected by resource servers. Reactive (`onUnauthorized()`) network failures **cannot** return current values; that token was just rejected, returning it necessarily produces a second 401 throwing `ClientHttpAuthentication` and misjudges temporary AS faults as needing interactive authorization. Reactive network failures throw a separate `temporaryRefreshFailure`, and orchestration retains credentials without entering Phase 2.
- **Generation changes with winners lacking tokens** are not successes. They cannot return `undefined` as "no credentials" and must join / enter Phase 2.
- **Without refresh tokens, do not fabricate refreshes.** `token()` returns existing access tokens directly until 401, with `onUnauthorized()` uniformly judging interactive authorization as needed.

### 3.4 resolveAsMetadata

Returns triples, with Phase 1 and Phase 2 sharing the same discovery record:

```ts
interface ResolvedAsMetadata {
  authorizationServerUrl: string;
  metadata?: AuthorizationServerMetadata;
  resource?: URL; // validated via selectResourceURL
}
```

- Discovery records carry `fetched_at` with 24-hour TTLs; expired records or `issuer` mismatches against canonical `issuer` trigger rediscovery. **Timestamps live in a separate key (`discovery_state_fetched_at`) without wrapping `discovery_state` itself**: the latter's value shape must remain bare `OAuthDiscoveryState`, and changing to `{fetched_at, state}` wrappers would make unupgraded readers read objects lacking `authorizationServerUrl` and silently lose discovery caches. Missing timestamps count as expired and self-heal after one rediscovery.
- `resource` must be computed and passed to `refreshAuthorization()` (RFC 8707). The SDK's own refresh passes validated resources (`index.mjs:690-697`); after bypassing `auth()` we must supply it ourselves, otherwise audience binding is lost.
- Phase 2's interactive provider's `discoveryState()` reads the same record, avoiding Phase 1 refreshing metadata while Phase 2 still uses TTL-less old caches (currently `oauth.ts:288-294` returns caches directly without TTL).
- Phase 2 also retains an in-memory copy within transactions: SEP-2352 requires code-exchange legs to read back issuers recorded by authorize legs, otherwise the SDK throws `AuthorizationServerMismatchError` (`index.mjs:682-687`). Shared records may be rewritten by other processes or expire exactly then; in-memory copies keep issuer binding stable within transactions.

### 3.5 Credential Invalidation Must Be Generation-Conditional Transactions

Existing `deleteIfValues()` compares and deletes per key (`shared-credentials.ts:104-121`): when canonical matching fails, legacy mirrors may still be deleted, and vice versa, unable to express "invalidate wholly only if canonical matches".

Therefore add conditional transactions to the shared credential store:

```ts
deleteManyIfValue(
  guardKey: string,
  expectedGuardValue: string,
  keysToDelete: readonly string[],
): Promise<boolean>;
```

Semantics: within one credential-file RMW critical section, delete all `keysToDelete` only if `guardKey`'s current value equals `expectedGuardValue`, otherwise delete none and return `false`. OAuth-side calls use canonical keys as `guardKey` and **canonical raw JSON read by initiators** as expected values (raw values are generation carriers, stricter than comparing generation fields alone), with deletion sets:

- `invalid_grant` → canonical + legacy tokens (retain legacy clients as reauthorization seeds);
- `invalid_client` → canonical + legacy tokens + legacy client (discard the whole pair).

Stale transactions therefore cannot delete winners' canonical records or either half of their mirrors.

### 3.6 Compatibility Rules Must Have One Implementation

Canonical/legacy-mirror interleaving compatibility branches (which changes can be proven to belong to the same authorization) extract into the pure function `deriveCredentialPair({canonicalRaw, legacyClientRaw, legacyTokensRaw})`, with `loadCredentialPair()` as its "read once + derive" wrapper.

The retained old `authorization_code` provider also delegates to the same pure function, deriving from snapshots it already read: writing these branches twice inevitably diverges, while rereading credential files doubles I/O per provider read. That provider is unused at runtime and retained only as a compatibility-rule test surface, removed with the legacy-mirror window.

## 4. Phase 2: Interactive Authorization Orchestration

### 4.1 Sequence

```mermaid
sequenceDiagram
    participant S as Session lease
    participant T as Settings lease
    participant L as authz lease
    participant C as canonical credentials
    participant B as Browser / AS

    S->>C: read baseline generation G0
    S->>L: tryAcquire(attemptId=A)
    L-->>S: acquired → leader
    T->>C: read baseline generation G0
    T->>L: tryAcquire(attemptId=B)
    L-->>T: not acquired → follower

    S->>C: reread inside lock; continue only if generation is still G0
    S->>S: listen(0) builds listener
    S->>B: fresh DCR (redirect_uri = currently live listener)
    B-->>S: new client_id (transaction memory only)
    S->>C: publish pending{attemptId=A, url, state, G0, expiresAt}
    T->>C: read pending(A) → project same authorization URL into own state
    S->>B: open authorization URL (triggered by user action)
    B-->>S: callback code (state validation)
    S->>B: finishAuth → token exchange
    B-->>S: tokens
    S->>C: fenced publish canonical generation=G1
    S->>C: CAS delete pending(A)
    S->>L: release lease
    S->>S: destroy Phase 2 client/transport/listener → Phase 1 reconnect
    T->>C: poll and find generation G1 != G0 with tokens
    T->>T: Phase 1 reconnect
```

### 4.2 leader / follower Contract

```text
G0 = current canonical generation (baseline)
tryAcquire(authz lease, attemptId)
 ├─ not acquired → follower
 │    read pending: attemptId valid and unexpired → show same authorization URL
 │    poll canonical: generation != G0 and tokens exist → return to Phase 1 reconnect
 │    caller budget (session 15s / settings page 300s) expires → report "authorization is in progress elsewhere" and return snapshot
 │                                                  background shared task keeps observing without terminating leader
 └─ acquired → leader
      Reread inside lock: generation != G0 (someone completed while waiting) → release lock and finish, return to Phase 1
      listen(0) random port (abandon port reuse: listeners live long during connections; reuse necessarily collides)
      interactive OAuthClientProvider (fresh state, scope = orchestration-computed unionScope)
        clientInformation()      statically configured clientId → return; otherwise undefined
                                 → SDK necessarily re-DCRs with the currently live listener's URL
                                 → redirect_uri mismatch eliminated at the root
        saveClientInformation()  transaction memory only, not persisted
        tokens()                 undefined (triggers no refresh)
        saveTokens()             locked saveMany atomically publishes canonical + legacy mirrors
        discoveryState()         reads shared discovery record (with TTL)
      publish pending{attemptId, authorizationUrl, state, baselineGeneration, expiresAt}
      Wait for callback until global TTL 300s
      On abandonment, AbortController truly cancels listener / fetch / finishAuth
      finally: wait for all in-flight promises to settle → CAS delete pending → release lock
               → close listener → destroy transport → return to Phase 1 reconnect
```

### 4.3 Why an Independent Authorization Lock Rather Than Markers

`withFileLock`'s `maxWaitMs` limits only acquisition, not holding (`privateFilePersistence.ts:51-75`); live-PID locks are not stale-reclaimed (`atomicFileLock.ts:69-87`); `67666ea256` fixed waiter-timeout mistaken cleanup, unrelated to long-held locks. **The lock itself is fencing**: late leaders lose publication rights after releasing locks.

### 4.4 tryAcquire Must Be a Dedicated Implementation

`withFileLock(..., { lockMaxWaitMs: 0 })` cannot be used directly, for two independent reasons:

1. **Deadlocks cannot be reclaimed.** `acquireFileLock` under contention checks `elapsed >= maxWaitMs` before attempting abandoned-lock reclamation (`atomicFileLock.ts:238-253`). Zero waits time out immediately and never execute owner-dead checks; after lock-holding processes crash, authorization becomes permanently unavailable. Therefore tryAcquire uses a **short but nonzero** budget (250ms, retry interval 25ms), guaranteeing at least one owner-dead reclamation check before failure while limiting follower extra delay to human-imperceptible levels.
2. **`withFileLock`'s in-process FIFO blocks followers.** It queues by filePath (`privateFilePersistence.ts:58-64`), with queueing before lock acquisition, so same-process second callers wait until first callers release (up to 300 seconds) instead of immediately becoming followers. Therefore tryAcquire calls `acquireFileLock` directly, bypassing that queue.

**No extra in-process registry is needed.** Mutual exclusion comes from `mkdir`, filesystem-level semantics unrelated to processes: same-process second callers likewise receive `EEXIST`, then read owner PIDs as their own live process and do not mistakenly reclaim, correctly degrading to followers. Lock-path basenames likewise contain only hashes and hyphens (`mcp-oauth-<hash>.authz`).

### 4.5 pending Keys Must Bind to attempts

pending contains at least `attemptId`, `baselineGeneration`, `authorizationUrl`, `state`, and `expiresAt`. Deletion must be CAS by `attemptId`, otherwise old leaders' `finally` deletes new leaders' just-published pending and followers immediately lose authorization URLs. TTL serves only display-expiry judgment and **cannot** ground lock ownership.

### 4.6 Cancellation Must Wait for In-Flight Settle

Entering `finally` to release locks immediately after `AbortController.abort()` is insufficient: token responses may already have returned while old transactions' code exchange / `saveTokens()` remain in flight. Existing callback promises accept no signal, and closing listeners does not reject them (`localhost-callback.ts:24-30`, `83-90`); existing `withTimeout` only ignores late results without cancelling underlying operations (`mcp/timeout.ts:1-53`) and cannot carry cancellation duties.

**The implementation is structural, not an in-flight tracker: only the "wait for human authorization" segment has timeouts; code exchange always `await`s to settle without racing timeouts.**

```text
auth(provider, {...})                     ← no timeout (build URL + DCR, local/bounded network)
withTimeout(waitForCallback(), 300s)      ← sole timeout point: waiting for humans
auth(provider, {authorizationCode})       ← no timeout, await to settle
finally: close listener → CAS delete pending → release lock
```

Timeouts can occur only when "codes have not yet arrived", when token exchange has not started at all and no in-flight requests can publish after lock release; fencing closes naturally. The cost: callbacks arriving at 299.9s with 5s exchanges hold locks slightly beyond 300s — more correct than discarding valid codes.

### 4.7 PR2 Landing Independently Needs a Transitional Seam

When PR2 lands, Phase 1 remains the existing complete provider, which calls `listen(0)` before transport creation and lets the SDK itself perform DCR / redirect (`oauth.ts:67-103`); the adapter checks `hasPendingAuthorization()` only after failure (`index.ts:570-599`). Without a seam, PR2 deployed alone still opens authorization URLs with "old client + new redirect_uri", leaving R2 unfixed.

Seam contract (two places, both required):

1. `redirectToAuthorization()` **no longer** projects authorization URLs as pending state or opens browsers; instead it throws `interactiveRequired()` for orchestration to enter new Phase 2 transactions.
2. `clientInformation()` likewise throws `interactiveRequired(reason: "no_credentials")` when neither statically configured clientIds nor stored clients exist, **rather than returning `undefined`**. Returning `undefined` would make the SDK immediately perform dynamic registration itself, while DCR ownership has wholly moved to Phase 2; that registration would never be used and would only leave garbage clients on authorization servers. Without clients there are no refresh tokens either, so interactive authorization is the only option anyway, making direct throwing correct.

During PR2, old providers retain only `token()` / refresh semantics, with Phase 2 as interactive authorization's sole exit.

## 5. Error Classification and Runtime Recovery

### 5.1 Authentication Error Classification Table

| Error                                                        | Source                                                   | Orchestration action                                                                                                    |
| ------------------------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `interactiveRequired` (our stable code + `Symbol.for` brand) | Phase 1 provider                                         | Enter Phase 2                                                                                                           |
| `SdkHttpError{code: ClientHttpAuthentication}`               | Still 401 after retry (`index.mjs:4862`, `5117`, `5354`) | Enter Phase 2                                                                                                           |
| `UnauthorizedError`                                          | Defensive path without `onUnauthorized`                  | Enter Phase 2                                                                                                           |
| `InsufficientScopeError{requiredScope}`                      | Streamable HTTP 403 (`index.mjs:5010`)                   | Compute unionScope, then enter Phase 2                                                                                  |
| `temporaryRefreshFailure`                                    | Reactive-refresh network / 5xx                           | Retain credentials, failConnection, **do not** enter Phase 2                                                            |
| `invalid_client` for static clientIds                        | Phase 1 refresh                                          | Report configuration errors, **do not** enter Phase 2 (Phase 2 would reuse the same static client and necessarily loop) |

`interactiveRequired` is recognized by stable code + `Symbol.for` brand without relying on `instanceof`, resisting duplicate bundle loading. The SDK's `markAuthSeamEscape()` is identity-preserving (`index.mjs:2270-2277`) and does not replace error objects. Orchestration must finish classification **before** `failConnection()` (near `index.ts:570`).

### 5.2 403 unionScope Formula

The SDK's own algorithm is a three-term union (`index.mjs:5021-5024`; `computeScopeUnion` is exported):

```text
unionScope = historical requested scope ∪ token.scope ∪ challenge.scope
```

Not the two-term "`token.scope ∪ requiredScope`". Because token responses' `scope` may itself be absent, relying only on token scopes loses scopes declared in configuration that servers did not echo.

After capturing challenges, orchestration: rereads latest canonical → computes `config/effective_requested_scope ∪ token.scope ∪ requiredScope` → passes the final scope **and** `resourceMetadataUrl` into Phase 2 → Phase 2 does not recompute from old snapshots. Both DCR `clientMetadata.scope` and authorize requests use this final scope, otherwise 403 loops infinitely.

### 5.3 SSE 403 Does Not Support Step-Up (Known Limitation)

Typed step-up is implemented only by Streamable HTTP. Old SSE transports throw ordinary HTTP `Error`s for POST 403 (`index.mjs:4867-4869`), produce no `InsufficientScopeError`, and cannot obtain `requiredScope`.

This work does not add step-up for SSE. SSE 403s count as unclassifiable errors: `failConnection` retaining credentials, **without** entering Phase 2. Because authorization retries without computable unionScope necessarily 403 again with the same scope, forming loops.

### 5.4 Runtime Recovery

`callTool()` currently reconnects and retries once only for bare `"Not connected"` (`index.ts:307-328`), with authentication-class errors bubbling unchanged. When tokens expire, are revoked, or lack scope after connections establish, users see bare errors without self-healing.

Runtime recovery still keeps "original tool calls retry at most once", but triggering callers cannot inline-own Phase 2. First authentication errors must atomically create or reuse shared recovery tasks on server records:

```mermaid
flowchart TD
    A["callTool: establish a single deadline"] --> B["wait for existing record.connecting<br/>consume only remaining caller budget"]
    B --> C["first tools/call<br/>consume only remaining budget"]
    C -- Not connected --> D[shared Phase 1 reconnect]
    C -- errors in table 5.1 requiring Phase 2 --> E{shared recovery exists?}
    C -- temporaryRefreshFailure / other --> F[bubble unchanged]
    E -- yes --> G[reuse record.connecting]
    E -- no --> H["generation++ / adapter-owned AbortController<br/>record.status = connecting"]
    H --> I[Phase 2 orchestration]
    I -- authorized / already-authorized --> J[Phase 1 reconnect under same generation]
    I -- pending / failed / throw --> K["failConnection<br/>oauth_authorization_failed"]
    J --> L[record = connected]
    K --> M[record = failed]
    D --> G
    G --> N{"caller deadline / signal race"}
    L --> N
    M --> N
    N -- caller expires --> O["end only current waiter<br/>background recovery continues"]
    N -- connected with budget remaining --> P[original tool call safely retries at most once]
```

Shared tasks wholly own "Phase 2 → Phase 1 reconnect" and store into `record.connecting`. Same-adapter concurrent callers reuse only this Promise; cross-adapter/process single-flight remains via authz leases. Tasks use adapter-owned `AbortController`s, cancellable only by explicit `disconnectServer`, adapter/session `close`, or generation changes. `McpCallToolOptions.signal` must not pass to Phase 2, otherwise core tool executors aborting at deadlines would close callback listeners and invalidate browser authorizations still in progress.

`callTool()` establishes one deadline at entry. Waiting for existing connecting, first requests, waiting for shared recovery, reconnecting, and final retries may consume only remaining budgets; stages cannot each regain full `timeoutMs`. When shared recovery enters waiting-for-user state (authorization links published to `status.authorization`), triggering callers end immediately with original errors instead of waiting for budget exhaustion and reporting timeouts. Adapters do not assemble model text: core rechecks server state after call failures and rewrites to needs-auth text in needs-auth states; user cancellations do not rewrite. After callers end, shared recovery keeps observing canonical generations and proactively reconnects records to connected after authorization completes. Runtime tools are already registered in core, so subsequent calls directly reuse recovered connections.

When shared recovery ends failed (transactions expire after 5 minutes, users do not complete, authorization fails), records are failed + `oauth_authorization_failed` retaining last valid tool catalogs, with tools not revoked from model views. Next tool executions' admission waits (tool-execution admission only; MCP App reads do not trigger) reconnect these records with single-flight sharing: Phase 1 first with latest canonical credentials (other processes may have completed authorization); if authorization is still needed, Phase 2 starts a new transaction round, with these calls likewise returning needs-auth immediately when authorization links publish.

Shared recovery cannot recursively reconnect through existing `connectServer()`: `connectServer()` first calls `closeRecord()`, aborting recovery controllers on current records and self-cancelling. Implementations should enter Phase 1 directly under the same generation/controller, or extract internal state-transition functions that do not execute `closeRecord()`.

### 5.5 Phase 2 Exceptions Must Converge

`runInteractiveOAuthAuthorization()`'s public results already include `{status: "failed", error}`, so production orchestration must uniformly normalize the following exceptions into failed outcomes rather than rejecting Promises:

- canonical/legacy credential read corruption, EACCES, or EPERM;
- authz lease acquisition exceptions;
- credential-read exceptions during step-up scope computation;
- host callback rejections during follower projection of `onAuthorizationRequired`;
- resource metadata URL conversion and discovery/DCR and other interactive-orchestration exceptions.

After obtaining failed outcomes, both connection establishment and runtime shared recovery must call `failConnection({failureKind: "oauth_authorization_failed"})`. On success, connected records replace connecting records; on failure, failed records replace connecting records. Retaining rejected `record.connecting` is forbidden, as is using `Promise.allSettled` to mask unconverged single-server states.

Underlying lease release is currently best-effort, with file-deletion exceptions swallowed inside lock implementations; it is not this defect's trigger. Even if lock implementations change later, cleanup failures must not overwrite determined authorization outcomes.

### 5.6 settings / session Dual-Lease Pending Projection

Settings adapters and session adapters are independent leases (`pixcode-protocol-entrypoint.ts:115-133`), and `connectionKey` uses `leaseId` for non-workspace-isolated servers (`pool.ts:317-328`). Therefore when sessions become leaders, settings followers must read shared pending keys and project authorization URLs into their own states; existing state updates occur only in current adapters' own `onAuthorizationRequired` callbacks (`index.ts:770-785`) and are invisible across leases.

## 6. PR Sequence (Order Cannot Invert)

| PR      | Content                                                                                                                                                                                                                                                                                                 | Fixes                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **PR1** | `localhost-callback`: state mismatches return 400 but do **not** reject own callback promises; matching states with `error=access_denied` settle failure immediately. `oauth.ts`'s `invalidateCredentials` branches and authorization/refresh events gain warn-level logs (without token plaintext)     | Observability + callback robustness |
| **PR2** | Independent authorization locks (dedicated tryAcquire + in-process registry) + fresh DCR transaction memory + locked atomic publication + attempt-bound `pending_authorization` shared keys + caller-budget/transaction-lifetime separation + true abort + **old provider → Phase 2 transitional seam** | **R2**                              |
| **PR3** | Phase 1 switches to pure AuthProvider + `refreshUnderLock` + `generation` and `deleteManyIfValue` CAS + `obtained_at`/`expires_at` migration + discovery TTL/issuer/resource + 403 unionScope passing + Phase2→1 handover + runtime `callTool` recovery                                                 | **R1**                              |

PR3 must follow PR2: after Phase 1 switches to pure AuthProvider, the SDK no longer spontaneously performs interactive authorization; without PR2 in place, users cannot authorize.

## 7. Migration

| Existing state                                 | Behavior                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| v3 canonical (with `generation`/`obtained_at`) | Normal path                                                                                                                                                                                                                                                                                                                                                  |
| v1/v2 canonical with refresh tokens            | Treated as near-expiry, entering locks to attempt refresh **exactly once** (locked rereads prevent multi-process duplicate triggers). Success → publish v3; `invalid_grant` → CAS clear tokens and enter Phase 2 (old families were already dead — exactly the exa field case); temporary failure → retain old pairs under reactive temporary-error handling |
| v1/v2 canonical without refresh tokens         | Do not fabricate refresh; keep using access tokens until 401, then enter Phase 2                                                                                                                                                                                                                                                                             |
| Unknown higher versions                        | Retain original values and fall back; deleting as corrupt data is forbidden (existing constraints continue)                                                                                                                                                                                                                                                  |

Sending all upgrading users directly into Phase 2 would cause unnecessary authorization disturbance and is not adopted.

## 8. Verification Matrix

All 19 existing OAuth e2e assertions are retained. Existing e2e imports directly from `@modelcontextprotocol/sdk@1.29` and must switch to the production package `@modelcontextprotocol/client@2.0.0`. Additions:

### PR1

1. Wrong-state requests arriving first and correct-state requests later → authorization still succeeds (wrong requests must not poison callback promises).
2. Matching states with `error=access_denied` → fail immediately without waiting for timeouts.

### PR2

3. Two real subprocesses contesting leadership → exactly one listener, one DCR, one authorization URL.
4. A times out, B takes over: assert locks release only after A's `finishAuth`/`saveTokens` fully settle, A's late `saveTokens` must fail (fencing), and A never overwrites B.
5. Authorization-lock death reclamation: dead owners reclaimable under zero-wait contention; old attempts' `finally` must not delete new attempts' pending; lock paths are Windows-legal (basenames without colons).
6. **Transitional seam**: while still using old complete providers, first/invalidated authorizations transfer through the seam into fresh Phase 2, and old redirect URLs must not open.
7. On `ServerError`/403 paths with old canonical still present, leaders must not treat old tokens as new generations.
8. settings/session dual leases: sessions become leaders first and settings followers see the same pending URLs; session 15-second budget expiry does not terminate 300-second shared authorization; after leaders complete, both adapters can return to Phase 1.

### PR3

9. First connections without credentials: assert zero discovery, zero DCR, zero listeners.
10. Rotation-strict servers + barrier dual processes: only one refresh request (reference `22ba5d86c4`'s `mcp-oauth-proactive-refresh.test.ts` approach; file layouts have forked and cannot cherry-pick). Add expired-discovery single-flight and reactive-network-failure branches to that test.
11. `invalid_client`: assert whole client + tokens pairs invalidate; static-clientId `invalid_client` reports configuration errors rather than entering Phase 2.
12. Old canonical without time fields → exactly one refresh attempt, not repeated.
13. generation/CAS: concurrent refresh, authorization, and invalidation change generations on every publication; stale `invalid_client` must not delete winners' canonical or legacy mirrors.
14. Runtime recovery: after connection, `callTool()` triggering 401, second 401, and 403 respectively → completes Phase 2, destroys interactive transports, Phase 1 reconnects, and original tool calls safely retry at most once.
15. scope/resource: token responses without `scope` and challenges adding new scopes → assert new requests retain configured/historical scopes and pass challenges' `resourceMetadataUrl`. SSE 403 asserts "step-up explicitly unsupported".
16. While `callTool()` waits for startup connecting, caller timeout/abort immediately ends current waiters while background connections and callback listeners keep living.
17. Tool callers triggering Phase 2 at runtime time out, then users complete browser authorization → records ultimately enter connected automatically without original callers living.
18. Two concurrent tool callers create only one adapter-owned recovery; either caller's cancellation affects neither the other caller nor callback listeners.
19. Phase 2 orchestration exceptions such as credential load, lease EACCES/EPERM, and follower callback rejections → records enter `failed/oauth_authorization_failed`, subsequent same-configuration connections can retry, and rejected Promises are not reused.
20. Single deadline: first calls, recovery waits, and final retries total no more than caller budgets; after authorization succeeds, original tool calls retry at most once.

## 9. Known Limitations (Not Fixed This Time)

- `issuer` remains only as a canonical field without participating in `keyPrefix` keying. When authorization servers switch under the same credential key (`serverName + serverUrl + scope + redirectPath`), credentials still reuse by the existing five-dimensional key.
- In remote SSH / container scenarios, localhost callbacks are unreachable across hosts. This is a pre-existing problem unchanged by the two-phase design.
- SSE transports' 403 does not support step-up (see 5.3).
- Authorization URLs still open only through explicit user clicks in settings pages; system browsers do not auto-launch by default.
- **Late authorization does not inject tools into running sessions.** After caller budgets expire, authorization transactions keep living and write credentials, but `registerMcpTools` is called only once in `startMcpStartup` (`core/src/runtime/methods/mcp.ts:105`). After leaders succeed, already-running sessions do not automatically gain that MCP's tools; settings pages show connected under existing pending/follow-up polling windows, while sessions need next connections or refreshes. Making tool registration replayable mid-session is core-runtime work outside this scope.
- Within the PR2 window, Phase 1 remains old providers, so every connection still builds callback listeners for HTTP/SSE MCP (see 1.3). This resource cost disappears in PR3 after switching to pure AuthProvider.

## 10. Specification Basis

- MCP Authorization: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- RFC 6749 §4.1.2.1 (redirects forbidden on redirect_uri mismatch)
- RFC 8252 (loopback native-client port exceptions; this design does not depend on servers implementing those exceptions)
- RFC 8707 (Resource Indicators)
- RFC 9728 (OAuth Protected Resource Metadata)
