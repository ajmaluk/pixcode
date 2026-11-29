# Exa MCP OAuth Fix Implementation Handoff Brief (v4)

> Handoff from the staging session (2026-08-14). This worktree has completed the first-stage root-cause analysis (see `exa-oauth-reauth-analysis.md` in the same directory). This document is stage two: land the spec per the v4 plan and implement PR1-3.
> You are the implementer. The reviewer has completed three rounds of adversarial review.

## 0. First Step: Absorb the Third-Round Final Review Conclusions

The reviewer's final review (v4 convergence review) conclusions are delivered separately:

- If the conclusion is "implementable": execute directly per this brief. If the final review conclusion has not arrived yet, first do step 2's spec skeleton below, which is unrelated to the review.
- If the conclusion still has blocking items: absorb the blocking items into the design (revise the corresponding spec sections); blocking items affect only the corresponding PR's details and do not overturn the two-phase overall architecture (that architecture's direction has already been confirmed by two review rounds).

## 1. Background and Two Root Causes (settled, do not re-analyze)

The production package is `@modelcontextprotocol/client@2.0.0` (`apps/pixcode-cli/packages/adapters/package.json:105`). Note the repository also contains `@modelcontextprotocol/sdk@1.29.0`; do not read the wrong package.

- **Root cause 1 (refresh race)**: multiple CLI processes share `~/.pixcode/v2/credentials.json`; `withFileLock` covers only credential reads/writes, not network token exchange; when the access token expires, each process concurrently refreshes with the same refresh token, hitting the server's rotation reuse-detection, the token family is revoked → SDK invalidates tokens → re-authorization required.
- **Root cause 2 (second-authorization dead loop)**: the DCR-registered client locks `redirect_uris` to the random callback port at registration time; the callback server changes ports on every `listen(0)`; on redirect_uri mismatch the authorization server (RFC 6749 §4.1.2.1) forbids redirecting back and renders an error page in place (the Exa "Server Components render error" the user saw) → the callback never arrives → timeout, and retries never self-heal.
- Key code: `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts` (595-line single-file provider), `src/auth/localhost-callback.ts`, `src/mcp/index.ts` (connection orchestration; after successful connection oauthSession lives long-term and closes only in closeRecord), `src/auth/shared-credentials.ts`.

## 2. v4 Plan (two-phase connection, reviewed three rounds)

### Design Principles

1. Passive connections: zero listeners / zero discovery / zero DCR.
2. Interactive authorization only creates a listener, cross-process single-flight, DCR client transaction in-memory.
3. All refreshes (proactive + reactive) converge into one cross-process file lock.
4. Deterministic OAuth errors CAS-invalidate; only non-deterministic errors fail-soft.
5. 15s is the caller waiting budget; the authorization transaction's global lifetime is 300s; the two are separate.

### Phase 1 Runtime: Pure Minimal AuthProvider

client@2.0.0 natively supports (`node_modules/@modelcontextprotocol/client/dist/index.d.mts:186`): when passing a pure AuthProvider (only `token()` + `onUnauthorized()`), the transport's `_oauthProvider` is empty (`dist/index.mjs:4978-4980`), a 401 calls only our `onUnauthorized` and automatically retries once; the SDK's auth()/discovery/DCR do not participate at all. **Do not** pass an OAuthClientProvider to the runtime transport (it would be wrapped by adaptOAuthProvider, and 401s would take the SDK auth() path bypassing our lock).

```ts
{
  async token() {
    const pair = await loadCanonical();
    if (!pair?.tokens) return undefined;                  // → 401 → onUnauthorized
    if (!isNearExpiry(pair)) return pair.tokens.access_token;
    return refreshUnderLock(pair);
  },
  async onUnauthorized() {                                // transport automatically retries once afterwards
    const pair = await loadCanonical();
    if (!pair?.tokens?.refresh_token) throw interactiveRequired();
    return refreshUnderLock(pair, { reactive: true });
  },
}
```

refreshUnderLock (`refreshAuthorization` imported from `@modelcontextprotocol/client`, verified to exist):

```
withFileLock(<independent refresh lock file, basename only hash/hyphens, no colons — illegal on Windows>, async () => {
  cur = loadCanonical()
  cur.generation !== pair.generation → return cur.tokens?.access_token    // merge, zero second request
  meta = resolveAsMetadata()
    // discovery_state exists and unexpired (self-defined TTL 24h) → use directly
    // missing/expired → discoverOAuthServerInfo() once (public metadata) → write back → continue
    // discovery failure → fail-soft return current value, never treat as grant invalid
  next = refreshAuthorization(meta.url, { ...meta, clientInformation: cur.client, refreshToken, resource })
    success → publishCanonical({ client unchanged, tokens: next, obtainedAt: now }); return next.access_token
    invalid_grant  → compareInvalidateTokens(cur.generation); throw interactiveRequired
    invalid_client → compareInvalidateBoth(cur.generation);  throw interactiveRequired
    network/5xx → fail-soft return current value
})
```

- `interactiveRequired()` = an error with a stable code + symbol brand (not only instanceof, resistant to duplicate bundle loading). The SDK bubbles non-OAuthErrors unchanged and the transport preserves identity with `Symbol.for("mcp.authSeamEscape")` (`index.mjs:2263,2270-2277`); the adapter must recognize it before `failConnection()` (near `mcp/index.ts:570`) and create a new transport for Phase 2 (a transport closed by negotiation cannot be reused, `index.mjs:3283`).
- The canonical credential structure adds `obtained_at`/`expires_at`/`issuer` (issuer stored as a field only; no per-AS keying this time). **Migration**: old records without time fields → treated as near-expiry, entering the lock to attempt one refresh (re-read inside the lock to prevent multi-process concurrent triggering); if that attempt receives invalid_grant (the old family was already dead, exactly the Exa scene) → compareInvalidate + enter Phase 2; this path is correct.
- 403 insufficient_scope: under a pure AuthProvider the SDK ignores the default 'reauthorize' and directly throws `InsufficientScopeError{requiredScope,...}` (`index.mjs:5010`) → the adapter computes unionScope = token.scope ∪ requiredScope → enters Phase 2 with unionScope (used by both DCR clientMetadata.scope and authorize), otherwise 403 loops forever.

### Phase 2 Interactive Authorization: Independent Authorization Lock + Baseline Generation + Real Abort

```
G0 = current canonical generation (baseline)
tryAcquire(authz-lock:<hash>, maxWaitMs≈0)          // independent lock file, does not lock the main credentials file
 ├─ not acquired → follower: poll canonical; generation ≠ G0 means return to Phase 1 and reconnect
 │            caller budget (session 15s/settings 300s) reached → report "authorization in progress elsewhere", keep waiting in background
 └─ acquired → leader:
      re-read inside lock: generation ≠ G0 (someone else completed while waiting) → release lock and finish
      listen(0) random port (completely abandon port reuse — the listener lives long-term during connection, reuse always collides)
      interactive OAuthClientProvider (fresh state, scope = unionScope):
        clientInformation(): static configured clientId → return it; otherwise undefined
                            → SDK necessarily re-DCRs with the currently live listener URL → redirect_uri mismatch eliminated at the root
        saveClientInformation(): write only transaction memory (the only production reader in the repo is oauth.ts, verified;
                                 client@2.0 backfills issuer onto old clients and calls back saveClientInformation;
                                 interactive semantics = memory, passive has no such method, will not pollute canonical)
        tokens(): undefined (does not trigger refresh)
        saveTokens(): inside lock, saveMany atomically publishes canonical+legacy (client from transaction memory, same authorization as tokens)
      authorization URL + state written to shared pending_authorization key (with TTL) → session TUI / settings page can both read and display it
      wait for callback until global TTL 300s
      on abandonment, AbortController truly cancels listener/fetch/finishAuth
        // existing withTimeout only ignores late results without cancelling (timeout.ts:1); without a real abort, late
        // token exchange still publishes, and fencing (= the lock) leaks
      finally: release lock + delete pending key + close listener + destroy transport → **return to Phase 1 and reconnect**
```

- **The Phase 2→1 handoff is a hard requirement**: after successful authorization, the Phase 2 transport must be discarded and Phase 1 reconnected with the passive provider. Reusing Phase 2's authenticated transport would make runtime 401s take the SDK auth() path, bypassing the refresh lock.
- The concern about using an independent authorization lock rather than a marker/long lock has been overturned by code: `withFileLock`'s maxWaitMs limits acquisition only, not holding (`packages/shared/src/node/privateFilePersistence.ts:51`), and live-PID locks are not stale-reclaimed (`atomicFileLock.ts:69`); `67666ea256` fixed waiter timeout mistakenly cleaning up. The lock itself is the fencing.
- All listen errors such as `EACCES/EMFILE/ENFILE/EADDRNOTAVAIL` are handled as leader failure (release lock and retry/report), with no special handling for EADDRINUSE.
- localhost-callback state validation: mismatch → return 400 but **must not reject its own callback promise** (keep waiting for the correct callback); matching state with `error=access_denied` → settle failure immediately.

### PR Sequence (order must not be reversed)

| PR  | Content                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PR1 | localhost-callback: state mismatch does not poison the promise; matching-state error=access_denied settles immediately. oauth.ts: invalidateCredentials branches, warn-level logs for authorization/refresh events (without token plaintext)                                                                                                                                                                                         |
| PR2 | Phase 2: independent authorization lock + fresh DCR transaction in-memory + in-lock atomic publish + pending_authorization shared key + caller budget separated from transaction lifetime + real abort. **Fixes root cause 2**. Note: when PR2 lands, Phase 1 is still the current provider; the interactive path first attaches to the new Phase 2 orchestration                                                                    |
| PR3 | Phase 1 switches to pure AuthProvider + refreshUnderLock (lock + merge + deterministic-error CAS invalidation) + obtained_at/expires_at migration + discovery TTL + 403 unionScope propagation + Phase2→1 handoff. **Fixes root cause 1**. PR3 must come after PR2: after Phase 1 switches to a pure AuthProvider the SDK no longer spontaneously performs interactive authorization, so without PR2 in place users cannot authorize |

## 3. Execution Contract

1. **Spec first**: first update `docs/mcp-oauth-client-auth.md` (promote its deferred cross-process OAuth leader/lease and refresh single-flight items to the v4 design, add the two-phase sequence diagram; repository conventions in apps/pixcode-cli/.claude/CLAUDE.md). Add `docs/mcp-oauth-two-phase.md` or merge into the former document, at your judgment, keeping the document structure consistent.
2. **Each PR submitted independently** (conventional commits, e.g. `fix(adapters): ...`); run `npm run lint` and related tests before submitting. Work on the current branch `exa-oauth-analysis` (based on staging bfc91c54a9); do not push, do not create an MR; stop and report when done.
3. **Test matrix** (each PR's acceptance threshold, using production package client@2.0.0; existing e2e switches over from sdk@1.29 direct imports):
   - PR1: wrong-state request arrives first, correct request later → still succeeds; access_denied → immediate failure.
   - PR2: two real subprocesses contend for leader → exactly one listener / one DCR / one authorization URL; A times out and B takes over, A's late saveTokens must fail (fencing); on ServerError/403 paths with old canonical still present, the leader must not treat the old token as a new generation.
   - PR3: first connection without credentials asserts zero discovery / zero DCR / zero listeners; strict-rotation server + barrier dual-process performs only one refresh request (reference the test `mcp-oauth-proactive-refresh.test.ts` on branch feat/cli-opt at 22ba5d86c4; note file layout has forked and cannot be cherry-picked directly); invalid_client asserts the client+tokens pair is fully invalidated; old canonical without time fields → exactly one refresh attempt, not repeated.
4. **Reference implementations** (read-only reference, not cherry-pickable; file layout has forked): `git show e2b55fcd46` (fixed-port direction, already rejected; look only at the static client configuration part), `git show 22ba5d86c4` (refresh lock and barrier test approach).
5. Known limitations go into the spec and are not fixed this time: issuer does not participate in keyPrefix keying (stored as a field only); in remote SSH/container scenarios the callback is unreachable across hosts (pre-existing issue).
6. On encountering a design-level dilemma (e.g. the final review conclusion conflicts with this brief irreconcilably), stop and list it in the report; do not decide on architecture changes yourself.

## 4. Runtime Evidence (collected during localization, for verification)

- Logs: `~/.pixcode/cli/log/pixcode-2026-08-1{1,2,3}.jsonl`; on 8-11 11:27 the sole successful authorization, after the 8-12 09:00 refresh failure there were 121 authorization.required and 0 completed.
- Credentials: `~/.pixcode/v2/credentials.json` key prefix `mcp:oauth:c50fd1fa...`; Exa's `client_information` exists (redirect_uris locked to 127.0.0.1:54735), `tokens` already deleted. notion/linear/canva/atlassian likewise lock historical random ports, the same class of latent risk.
- Reproduction: rendering of the authorization page for a mismatched redirect_uri has been measured (auth.exa.ai renders the error page in place).
