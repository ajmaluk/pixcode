# Exa MCP OAuth Re-authentication Root Cause Analysis

> Analysis date: 2026-08-13
> Analysis baseline: `exa-oauth-analysis` / `bfc91c54a9507beae4820c58f86a25fc3c44104d`
> Scope: analysis only; no production code modified, no OAuth authorization or token requests executed
> MCP server: `plugin:exa:exa`

## 1. Conclusion Summary

### Problem 1: Why Re-authentication Is Required After Some Time

The confirmed direct mechanism is:

1. The current PixCode implementation persists and loads the refresh token; after a successful refresh it also atomically updates the client/token pair. No code bug was found in the current implementation where a normal save loses the refresh token on restart.
2. When MCP returns unauthorized, the MCP SDK preferentially uses the saved refresh token. If Exa returns `invalid_grant`, the SDK deletes the token, keeps the client, then retries and enters browser authorization.
3. The local runtime scene is exactly "only client/discovery remain, with no token/canonical pair", so the current state necessarily enters re-authorization rather than continuing to refresh.
4. The 2026-08-12 logs show Exa was still connectable at `08:54:49Z` and had entered interactive authorization by `09:00:13Z`, matching the timeline of "after the access token became invalid, refresh did not recover and the token was handled as invalidated".

However, the existing logs do not record the Exa token endpoint's response status or OAuth error code, so the current evidence alone cannot uniquely determine whether the upstream cause of the refresh failure was:

- Exa proactively expiring/revoking the refresh token;
- a historical old version or concurrent authorization having produced a client/token mismatch;
- other Exa server-side policies or transient errors.

The current credential implementation already uses the canonical pair, cross-process file locks, and compare-and-delete to handle client/token interleaving overwrites. "Desktop and CLI current code still ordinarily overwriting each other's tokens" is therefore not a confirmable root cause here; unupgraded old processes writing legacy keys remain a compatibility-window risk.

**Classification:**

- Re-authorization after a refresh failure: normal OAuth degradation behavior.
- Not recording the token endpoint error code, making it impossible to distinguish token expiry, revocation, client mismatch, and server errors: **observability design defect**.
- The current scene missing the token: **confirmed fact**; the specific deletion reason is affected by the manual reset operation on 2026-08-11 and cannot be entirely attributed to the program.
- Multiple independent runtimes simultaneously initiating OAuth/DCR for the same MCP: **architecture design defect**, amplifying credential rotation and re-authentication instability.

### Problem 2: Why the Second Authentication Times Out

The direct root cause is confirmed:

- The Session startup path hardcodes the human OAuth wait cap at **15 seconds**.
- That value overrides `oauth.ts`'s default of **5 minutes**.
- After 15 seconds, the connection is marked `MCP server plugin:exa:exa OAuth authorization timed out`, the local callback server is closed, and the current state's PKCE verifier is cleaned up.
- A user logging in in the browser, selecting a team, reading the page, and clicking Authorize usually cannot reliably finish within 15 seconds.

The settings page's own background connection usually does not pass 15 seconds and uses 5 minutes; but the settings page lease and the Session lease establish different connections under session isolation by default, so they have different `mcpConnectionId`s, callback ports, states, and browser URLs. The settings page's 5-minute wait cannot extend or take over the Session's 15-second OAuth.

**Classification:**

- The Session limiting human browser authorization to 15 seconds: **implementation bug / product behavior bug**.
- The settings page and Session establishing multiple independent authorization transactions for the same OAuth identity, lacking cross-lease/process single-flight: **architecture design defect**.
- The callback listener and PKCE state timeout cleanup are themselves basically correct and are not the stale state root cause.

### The Exa `Server Components render` Error

The strongest PixCode-side trigger is:

1. DCR registration writes the current random localhost port into `redirect_uris`.
2. Later OAuth sessions each listen on another random port.
3. PixCode preferentially reuses the persisted old `client_id`.
4. A second authorization after a refresh failure can therefore emit "old `client_id` + new `redirect_uri`".

The redirect URI port registered by the current local client is `54735`; the failed authorizations on 2026-08-13 used new ports such as `58670` and `58676`. If Exa performs exact matching on DCR redirect URIs, this triggers a redirect validation failure; when the Exa Next.js authorization page does not convert it into a normal OAuth error page, it may present as a generic Server Components production error.

This is a **high-confidence inference, not a directly captured Exa server-side stack**. RFC 8252 allows loopback native clients to use any port at authorization time, and a compliant server may ignore port differences; this round has no logged-in network trace, so whether Exa implements that exception cannot be confirmed. In anonymous read-only probes, both redirects first `307` to the login entry point, showing that Exa defers the final validation until after login, so the mismatch could neither be confirmed nor excluded at the anonymous stage.

Additionally, multiple concurrent connections producing multiple clients/states/authorization URLs can make the user click an already-timed-out URL or a non-target connection URL; this is a confirmed amplifying factor. The Exa page itself substituting a generic SSR error for a structured OAuth error is also a robustness problem on their page.

## 2. Fact Boundaries and Evidence Levels

This document uses the following markers:

- **Confirmed**: directly provable by code, logs, or local persisted state.
- **Strongly consistent inference**: the implementation behavior matches the scene's shape, but token endpoint or Exa server-side logs are missing.
- **Candidate trigger**: valid in protocol terms, but the current evidence cannot rank it as the sole root cause.

Key evidence not obtained:

- The HTTP status, `error`, and `error_description` of Exa `/api/oauth/token` for the failed refresh.
- The browser Network trace and Next.js digest of `dashboard.exa.ai` / `auth.exa.ai` in the logged-in state.
- Exa's server-side client registry, redirect validation, and Server Components stack.

This document therefore does not write `invalid_grant`, `invalid_redirect_uri`, or Exa deleting the DCR client as directly observed facts.

## 3. Actual Plugin Configuration and OAuth Discovery

### 3.1 The Actually Loaded Plugin Configuration

The actual official plugin manifest:

`~/.pixcode/cli/plugins/cache/claude-plugins-official/exa/3.4.0/.claude-plugin/plugin.json:10-17`

```json
{
  "exa": {
    "type": "http",
    "url": "https://mcp.exa.ai/mcp?client=claude-code-plugin",
    "headers": {
      "x-exa-source": "claude-code-plugin"
    }
  }
}
```

The plugin root directory also has `mcp.json:3-9`, whose URL parameter is `client=agent-plugin`. But the current loader looks for `.mcp.json` by default (with a leading dot), and that directory has no `.mcp.json`; the actual definition comes from the manifest. If `.mcp.json` existed, the loader would use `{ ...fromFile, ...fromManifest }`, with the manifest overriding same-named items; see:

- `apps/pixcode-cli/packages/adapters/src/plugins/mcp.ts:17-24`
- `apps/pixcode-cli/packages/adapters/src/plugins/mcp.ts:34-42`

The current actual configuration and credential prefix therefore correspond to the `claude-code-plugin` URL, and the root directory's `mcp.json` does not enter this loading path.

The manifest has no explicit OAuth configuration. For HTTP/SSE MCP without an Authorization header, PixCode automatically enables authorization_code discovery:

- `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:1012-1025`

### 3.2 Scene Discovery on 2026-08-13

A credential-free read-only request was made to the MCP endpoint:

```text
HTTP 401
WWW-Authenticate:
  Bearer resource_metadata="https://mcp.exa.ai/.well-known/oauth-protected-resource/mcp"
```

Resource metadata:

```text
resource              https://mcp.exa.ai/mcp
authorization_server  https://auth.exa.ai
scope                 mcp:tools
```

Authorization server metadata:

```text
authorization_endpoint              https://auth.exa.ai/oauth/authorize
token_endpoint                      https://auth.exa.ai/api/oauth/token
registration_endpoint               https://auth.exa.ai/api/oauth/register
grant_types_supported               authorization_code, refresh_token
code_challenge_methods_supported    S256
token_endpoint_auth_methods         none
```

Exa explicitly declares support for refresh tokens and public clients. Its scope has no `offline_access`, but that does not support asserting it does not issue refresh tokens; the MCP SDK automatically appends that scope only when the server declares `offline_access`.

## 4. First Authorization Sequence

The following sequence combines the code and the real logs from 2026-08-11. Three OAuth connections appeared simultaneously that day; two failed after about 15 seconds, and another succeeded after about 74 seconds.

```text
User/browser       Settings lease          Session lease A/B        OAuth Provider       Exa Auth        Credential file
    |                  |                       |                       |                 |              |
    |                  | connect              | connect               |                 |              |
    |                  +---------------------->|                       |                 |              |
    |                  |                       +---------------------->|                 |              |
    |                  |                       |   each connection builds its own callback server          |              |
    |                  |                       |   ports 54723 / 54726 / 54735             |              |
    |                  |                       |<----------------------|                 |              |
    |                  |                       |                       | discovery       |              |
    |                  |                       |                       +---------------->|              |
    |                  |                       |                       | DCR: redirect_uri=current port       |
    |                  |                       |                       +---------------->|              |
    |                  |                       |                       |<-- client_id ----|              |
    |                  |                       |                       | save client_information         |
    |                  |                       |                       +------------------------------->|
    |<-----------------+-----------------------+--- display one or more authorization URLs ----|              |
    |                  |                       |                       |                 |              |
    |                  |                       |-- 15-second timeout ----------X                 |              |
    |                  |                       | close callback + clear current state verifier  |              |
    |                  |                       | failed / tools=0                        |              |
    |                  |                       |                       |                 |              |
    | login/select team/click Authorize (about 74 seconds) |                       |                 |              |
    +---------------------------------------------------------------->|<-- callback code-|              |
    |                  |                       |                       | code exchange    |              |
    |                  |                       |                       +---------------->|              |
    |                  |                       |                       |<-- access/refresh tokens -------|
    |                  |                       |                       | saveMany(canonical, client, tokens)
    |                  |                       |                       +------------------------------->|
    |                  | connected / 2 tools   |                       |                 |              |
```

Real logs (fields minimized, with no URLs, codes, or tokens):

```text
~/.pixcode/cli/log/pixcode-2026-08-11.jsonl

3779  11:25:53.335Z authorization.required connection=9df9... callback=54723
3781  11:25:53.627Z authorization.required connection=06c8... callback=54726 session=yes
3785  11:25:54.502Z authorization.required connection=85a0... callback=54735
3819  11:26:08.351Z failed connection=9df9... OAuth authorization timed out
3824  11:26:08.631Z failed connection=06c8... OAuth authorization timed out
3936  11:27:08.338Z authorization.completed connection=85a0...
3948  11:27:11.248Z connected connection=85a0... tools=2
```

From `11:25:54.502Z` to `11:27:08.338Z` is about 73.8 seconds, directly proving that real human authorization can take far more than 15 seconds while remaining under 5 minutes.

## 5. Problem 1: Refresh Token Saving, Loading, and Invalidation

### 5.1 The Current Implementation Saves and Loads the Refresh Token

The OAuth provider reads the client and tokens from the same credential pair:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:182-199`
- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:213-215`
- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:434-505`

After a token exchange or refresh, `saveTokens` publishes:

- `authorization_credentials`: the canonical client/token pair;
- `client_information`: the legacy client mirror;
- `tokens`: the legacy token mirror;

through one `saveMany`:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:217-250`

`saveMany` updates multiple keys in one read-modify-write:

- `apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts:152-161`

The whole read-modify-write is protected by a cross-process file lock and then written back atomically:

- `apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts:260-270`

The credential file's scene permissions are `0600`.

Conclusion: in the current implementation, the refresh token does not exist only in memory, nor do desktop and CLI each overwrite the whole file without locking.

### 5.2 Client/Token Pairing Protection

The current canonical v2 logic explicitly handles these concurrency cases:

- When the legacy token is deleted, the old token is not resurrected from canonical: `oauth.ts:439-447`
- The canonical pair continues to be used only when the legacy token matches the canonical token: `oauth.ts:448-460`
- When the client is unchanged, a new refresh result written by an old process can be accepted: `oauth.ts:461-467`
- When both client and token changed and the same transaction cannot be proven, the client is kept and the untrusted token discarded: `oauth.ts:468-476`
- Invalidating an old snapshot uses compare-and-delete and does not delete a new pair another transaction just wrote: `oauth.ts:334-373`

Corresponding tests:

- PKCE state isolation of concurrent adapters: `mcp-oauth.e2e.test.ts:248-349`
- DCR client bound to its own transaction: `mcp-oauth.e2e.test.ts:351-375`
- Canonical pair atomic publication: `mcp-oauth.e2e.test.ts:482-512`
- Mixed-version reads/writes: `mcp-oauth.e2e.test.ts:514-601`
- Refusing to splice legacy client/token from different transactions: `mcp-oauth.e2e.test.ts:603-643`
- Compare-and-delete: `mcp-oauth.e2e.test.ts:645-680`
- Refresh using the winning canonical pair: `mcp-oauth.e2e.test.ts:686-773`

Therefore, in the current version, "client and refresh token frequently being concurrently overwritten into wrong combinations" has no static or test evidence supporting it. Historical old versions did have this risk, which is also the reason for the compatibility and canonical logic above; if unupgraded processes run simultaneously on the machine, legacy writes may still make the new reader proactively discard the token and require re-authorization because pairing cannot be proven.

### 5.3 SDK Behavior After the Access Token Expires

The repository pins:

`apps/pixcode-cli/packages/adapters/package.json:105`

```text
@modelcontextprotocol/client 2.0.0
```

A read-only check of the npm published package `@modelcontextprotocol/client@2.0.0/dist/index.mjs`:

- `754-779`: when a refresh token exists, it first calls the token endpoint, and after a successful refresh calls `provider.saveTokens`.
- `780-790`: with no usable refresh, or after a fallback-eligible refresh error, it generates a new authorization URL and PKCE verifier and enters interactive authorization.
- `610-624`:
  - `invalid_grant`: invalidate tokens, then retry;
  - `invalid_client` / `unauthorized_client`: invalidate client and tokens, then retry.

The PixCode provider's invalidate implementation is at:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:296-305`
- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:334-373`

The path after access token invalidation is therefore:

```text
MCP 401
  -> the SDK tries refresh_token
     -> success: saveTokens, the new access token is persisted
     -> invalid_grant: delete the token, keep the client, switch to browser authorization
     -> invalid_client: delete client + token, redo DCR/authorization
     -> some server_error: may fall back directly to browser authorization without first deleting the old client
```

### 5.4 Local Credential Scene

The authoritative credential file is:

```text
~/.pixcode/v2/credentials.json
mode: 0600
Exa credential prefix: mcp:oauth:c50fd1fa63fb88a233be0688
```

Currently only:

```text
discovery_state
client_information
```

Currently absent:

```text
tokens
authorization_credentials
code_verifier
```

The current client information is recorded only as a redacted summary:

```text
client_id SHA-256 first 12 chars: d31ae07a373b
client_name: PixCode plugin:exa:exa
client_secret: none
client_id_issued_at: 2026-08-11T11:25:54Z
grant_types: authorization_code, refresh_token
registered redirect URI:
  http://127.0.0.1:54735/oauth/callback/mcp/plugin%3Aexa%3Aexa
```

`credentials.json:27-28` likewise shows only the two Exa keys above; this document did not read or record any token plaintext.

The Exa keys in the historical manual backup/reset files likewise contain only client/discovery/verifier, with no token, and the client changed multiple times:

```text
credentials.json.exa-backup-20260725-215609   client hash c27de9b37128
credentials.json.exa-backup-20260725-215921   client hash 1ed8dd1faa86
credentials.json.exa-backup-20260725-220036   client hash a040da9c8465
credentials.json.exa-reset-20260811-192515    client hash fa0c35e0d90f
credentials.json                              client hash d31ae07a373b
```

These filenames themselves show the scene includes manual backup/reset. Therefore:

- "Currently no token" is a fact;
- "All tokens were abnormally deleted by the program" is not a provable conclusion;
- Repeatedly producing new DCR clients is a fact, consistent with both concurrent authorization transactions and manual resets.

The user-specified `~/.pixcode/db` does not exist locally; the actual SQLite is at `~/.pixcode/cli/db/db.sqlite`. Its schema has no OAuth credential/MCP credential tables, and the OAuth credential authority remains `~/.pixcode/v2/credentials.json`.

### 5.5 Runtime Timeline

```text
~/.pixcode/cli/log/pixcode-2026-08-12.jsonl

1816  08:54:49.770Z  Exa connected, tools=2
1899  09:00:13.958Z  Exa authorization.required, callback=61820
1909  09:00:28.969Z  OAuth authorization timed out
```

"First connected successfully, then about 5 minutes later a new connection entered authorization" excludes "the first authorization was never saved/never took effect". It is consistent with the token later becoming invalid or unrefreshable.

### 5.6 Problem 1 Root Cause Conclusions

| Layer                               | Conclusion                                                               |          Evidence level | Classification                  |
| ----------------------------------- | ------------------------------------------------------------------------ | ----------------------: | ------------------------------- |
| Direct trigger                      | No usable token currently; the SDK can only re-authorize                 |               Confirmed | State fact                      |
| Refresh flow                        | With a refresh token it loads, attempts refresh, and persists on success |               Confirmed | Implementation correct          |
| After refresh failure               | `invalid_grant` deletes the token; `invalid_client` deletes client+token |               Confirmed | Reasonable degradation          |
| This round's specific refresh error | Not recorded in logs; cannot be uniquely determined                      |           Confirmed gap | Observability design defect     |
| Current multi-process overwrites    | The canonical pair + file lock already protect ordinary writes           |               Confirmed | Not the current main root cause |
| Old process/legacy mixed writes     | The token is proactively discarded when pairing cannot be proven         | Confirmed code behavior | Compatibility risk              |
| Concurrent OAuth/DCR                | Different leases/processes can repeatedly authorize and register clients |               Confirmed | Architecture design defect      |

## 6. Problem 2: The 15-Second Timeout Path and Connection Isolation

### 6.1 Where the 15 Seconds Comes From

Session runtime definition:

- `apps/pixcode-cli/packages/core/src/runtime/methods/mcp.ts:5`

```ts
const MCP_SESSION_OAUTH_AUTHORIZATION_TIMEOUT_MS = 15_000;
```

Passed at Session startup:

- `apps/pixcode-cli/packages/core/src/runtime/methods/mcp.ts:37-46`

```ts
connectConfiguredServers(servers, {
  oauthAuthorizationTimeoutMs: MCP_SESSION_OAUTH_AUTHORIZATION_TIMEOUT_MS,
  // ...
});
```

The adapter passes it to the OAuth session:

- `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:680-719`
- `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:770-787`

```ts
authorizationTimeoutMs: oauthAuthorizationTimeoutMs ?? this.mcpOAuth?.authorizationTimeoutMs;
```

When waiting for the callback, `oauthSession.timeoutMs` is actually used:

- `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:570-600`

```ts
withTimeout(
  oauthSession.waitForAuthorizationCallback(),
  oauthSession.timeoutMs,
  `MCP server ${name} OAuth authorization timed out`,
);
```

The OAuth module's default 5 minutes takes effect only when the caller does not override it:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:20`
- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:96-107`

```ts
timeoutMs: input.options?.authorizationTimeoutMs ?? DEFAULT_MCP_OAUTH_CALLBACK_TIMEOUT_MS;
```

So when the second authentication is triggered by Session startup, it deterministically hits 15 seconds, not 5 minutes.

### 6.2 Why the Settings Page Cannot Rescue the Session

When the settings page's `mcp/list` initiates a background connection, it does not pass `oauthAuthorizationTimeoutMs`:

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/mcp.ts:81-105`

That connection usually uses the default 5 minutes. The logs contain multiple session-less connections that timed out only after about `300xxx ms`, for example:

```text
~/.pixcode/cli/log/pixcode-2026-08-11.jsonl:1920
durationMs=300864
error=MCP server plugin:exa:exa OAuth authorization timed out
```

But the protocol entrypoint issues different leases to the settings page and the Session:

- Settings page: `protocol-settings`
- Session: `appOptions.sessionId`

See:

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts:101-115`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts:126-133`

The connection pool's default isolation is `session`, and the connection key uses `leaseId` for non-workspace-isolated servers:

- `apps/pixcode-cli/packages/adapters/src/mcp/pool.ts:296-308`
- `apps/pixcode-cli/packages/adapters/src/mcp/pool.ts:317-328`

Therefore:

```text
protocol-settings lease
  -> connection A
  -> callback port A
  -> state A
  -> default 5 minutes

session lease
  -> connection B
  -> callback port B
  -> state B
  -> 15 seconds
```

The pending connection reuse at `index.ts:153-168` holds only within the same adapter/record and cannot be shared across pool entries.

### 6.3 Concurrent Runtime Evidence on 2026-08-13

```text
~/.pixcode/cli/log/pixcode-2026-08-13.jsonl

6657  08:25:15.711Z required
      connection=461a95... session=yes callback=58676 state=17f0...
6658  08:25:15.747Z required
      connection=fb8aa7... session=no  callback=58670 state=7c51...

6680  08:25:30.722Z connection=461a95... timed out
6683  08:25:30.754Z connection=fb8aa7... timed out
```

Two connections established different callback ports and states for the same Exa server at the same moment and each failed after about 15 seconds. This directly proves the current runtime does not form a global OAuth single-flight.

### 6.4 Second Authorization Failure Sequence

```text
Session/settings   OAuth Provider        Credential file      MCP SDK          Exa Auth/Page       Browser
     |                    |                   |                 |                    |               |
     | connect            |                   |                 |                    |               |
     +------------------->| load client/tokens|                 |                    |               |
     |                    +------------------>|                 |                    |               |
     |                    |<-- old client; token may or may not exist |                    |               |
     |                    |                   |                 | MCP 401 / refresh |
     |                    +------------------------------------>|------------------->|
     |                    |                   |                 |                    |
     |                    |                   |      refresh failed/unavailable              |
     |                    |<------------------------------------|                    |
     |                    | invalidate token (specific error not recorded)|                    |
     |                    +------------------>| delete token    |                    |
     |                    |                   |                 |                    |
     |                    | new random callback port + new state   |                    |
     |                    | reuse old client_id                   |                    |
     |                    +------------------------------------>| authorize request  |
     |                    |                                     | old client_id       |
     |                    |                                     | new redirect_uri    |
     |                    |                                     +------------------->|
     |                    |                                     |                    | Authorize page
     |                    |                                     |                    | possible SSR error
     |                    |                                     |                    |
     |<-- authorization URL/status -----------------------------+                    |
     |                                                                 15-second timer      |
     |--------------------------- 15 seconds ------------------------------X               |
     |                    | close callback server                                  |
     |                    | clear current state verifier                              |
     |<-- failed/tools=0  |                                                         |
     |                                                                 user clicks later  |
     |                                                                 callback to old port
     |                                                                 -> already closed/failed |
```

For a settings-page independent connection, the final timer point is usually 5 minutes; it can still exist in parallel with the Session's 15-second transaction.

### 6.5 Whether Stale State Remains After Timeout

Callback server:

- Randomly listens on `127.0.0.1:0`: `apps/pixcode-cli/packages/adapters/src/auth/localhost-callback.ts:69-83`
- Strictly checks path, state, and code: `localhost-callback.ts:32-59`
- `close()` closes the HTTP server: `localhost-callback.ts:83-90`

OAuth session:

- `close()` closes the callback server first, then the provider: `oauth.ts:96-100`
- Provider `close()` cleans up the current state's verifier: `oauth.ts:312-331`
- The verifier key contains the complete state: `oauth.ts:538-545`

The current credentials have no Exa `code_verifier`, consistent with successful cleanup. `discovery_state` is retained; it is reusable discovery metadata, not callback stale state.

What genuinely remains is:

- Authorization URLs still open in the browser whose callback ports have already closed;
- DCR clients already registered on Exa's server side but no longer used;
- The user facing multiple URLs without knowing which is still valid.

Therefore:

- Local callback listener not cleaned up: **no, not found**.
- PKCE verifier cross-state mistaken deletion/leftovers: **neither the current implementation nor the scene supports that judgment**.
- Stale browser URL / stale DCR client: **a design path producing them exists**.

## 7. Evidence Chain for the Exa Server Components Error

### 7.1 Old Client and New Redirect URI

Every OAuth session creates a new state and a random port:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:67-80`
- `apps/pixcode-cli/packages/adapters/src/auth/localhost-callback.ts:69-83`

DCR metadata uses the current complete callback URL:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:163-175`

Later sessions preferentially read and reuse the stored client:

- `apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts:182-199`

When constructing the authorization request, the MCP SDK uses:

- `clientInformation`: the old client;
- `provider.redirectUrl`: the current new random port.

See the npm package:

- `@modelcontextprotocol/client@2.0.0/dist/index.mjs:698-730`
- `@modelcontextprotocol/client@2.0.0/dist/index.mjs:780-790`

Local comparison:

```text
Redirect port at registration: 54735
Later log port examples: 61820, 58670, 58676
```

This proves PixCode does construct the combination of "persisted client + new callback port".

### 7.2 Why It Can Only Be Classified as a High-Confidence Inference

A read-only probe without login state and without clicking authorization was performed on the current redacted client:

```text
registered redirect  -> HTTP 307 -> auth.exa.ai /?callbackUrl=...
mismatched redirect  -> HTTP 307 -> auth.exa.ai /?callbackUrl=...
```

Both requests first enter the login page, and the anonymous responses expose neither the final redirect validation result nor a Server Components error. Therefore:

- It cannot be claimed that `invalid_redirect_uri` has been captured;
- It cannot be excluded that Exa correctly allows loopback port changes per RFC 8252;
- The generic SSR error on the user's logged-in page still needs a Network trace or Exa logs to confirm.

The page can still display `Authorize PixCode plugin:exa:exa`, showing it at least obtained the client's display information; this lowers the probability that "the client_id does not exist at all", but cannot exclude incomplete client state, abnormal team binding, or abnormal authorization records.

### 7.3 Other Candidate Triggers

Ranked by current evidence:

1. **Redirect validation/page handling abnormality from an old DCR client + new callback port**
   The PixCode combination is confirmed; whether Exa rejects it is unconfirmed.
2. **Concurrent authorization URLs / already-timed-out URLs**
   Multiple connections, states, and ports are confirmed by logs. The user may log in or click on the wrong transaction.
3. **Server-side data abnormality in the Exa Personal team / account**
   Compatible with the page's Server Components error, but the PixCode side has no evidence to verify it.
4. **Repeated DCR itself conflicting**
   PixCode producing multiple clients is confirmed; but DCR usually allows registering multiple clients, and there is currently no evidence of Exa returning a conflict.

### 7.4 Classification

- PixCode long-term reusing a DCR client bound to one callback URI while using a random callback port each time: **implementation/design boundary defect**. Even if Exa supports the loopback port exception, unverified lenient server behavior should not be relied on.
- PixCode lacking single-flight for the same OAuth identity, generating multiple URLs and multiple DCR clients: **architecture design defect**.
- The Exa page presenting OAuth parameter/account data problems as a generic Server Components production error: **Exa page robustness bug**.

## 8. Test Coverage and Gaps

Existing test coverage:

- Reusing pending OAuth within a single adapter, with a bounded caller timeout not closing the shared connection: `mcp.test.ts:880-932`
- Per-connect OAuth timeout taking effect: `mcp.test.ts:994-1032`
- PKCE isolation across two concurrent adapters: `mcp-oauth.e2e.test.ts:248-349`
- DCR client transaction binding, canonical pair, mixed-version, refresh: see section 5.2.

Key gaps:

1. No test for "after session reconstruction, the DCR client's registered port differs from the new callback port".
2. No strict simulation of the authorization server's exact `redirect_uri` matching or the RFC 8252 loopback port exception.
3. No coverage of `protocol-settings lease + session lease` authorizing the same server in parallel.
4. No test of the complete PixCode state, logs, and second authorization URL after refresh returns `invalid_grant`.
5. No product behavior test for human authorization taking more than 15 seconds.
6. No assertion that token endpoint errors are recorded in redacted form as diagnosable events.

## 9. Fix Recommendations (Recommendations Only, Not Implemented)

### P0: Fix the 15-Second Human Authorization Timeout

Do not equate the Session startup blocking budget with the OAuth transaction lifecycle:

```text
Session startup budget 15 seconds
  -> decides only "whether this Session keeps waiting"
  -> does not close the global/settings-page OAuth transaction

OAuth transaction lifecycle
  -> independent 5 minutes or user cancellation
  -> status continuously displayed on the settings page
  -> after success, later Sessions automatically reuse the credentials
```

If the lifecycles cannot be split for now, at least do not hard-close an OAuth transaction that has entered browser interaction after 15 seconds.

### P0: Add Single-Flight for the Same OAuth Identity

The coordination key should be based on the OAuth credential identity, not the connection lease:

```text
serverName + serverUrl + clientId + scope + redirectPath
```

Allow only one leader:

- Executes discovery/DCR;
- Holds the callback server/state/verifier;
- Exposes the sole authorization URL;
- Publishes the client/token pair.

Other settings/session connections only subscribe to that transaction's result, and their own 15-second startup waiter timeouts cannot cancel the leader.

Across Node processes, a file lock/lease or centralized management in a shared host is needed; `record.connecting` within a single adapter is not enough.

### P0: Stabilize the Relationship Between DCR and the Callback URI

Evaluate in priority order:

1. Use a stable callback broker / deep link, then have PixCode forward to the current transaction;
2. If loopback is retained, register a native redirect without a fixed port and confirm Exa supports arbitrary ports per RFC 8252;
3. If Exa accepts only exact URIs, when the current callback URI is not in the client's registered set, first invalidate the old client and redo DCR instead of reusing the old client;
4. Include redirect compatibility in the discovery/DCR capability cache and tests.

### P1: Add Redacted OAuth Diagnostic Events

Record the following, but never record tokens, codes, or client secrets:

```text
event=mcp.oauth.refresh.failed
mcpServerName
oauthErrorCode=invalid_grant | invalid_client | server_error | transport_error
httpStatus
clientIdHash
credentialPairVersion
credentialSource=canonical | legacy
willInvalidate=client | tokens | none
willStartInteractive=true/false
```

When the authorize page fails, also record:

```text
clientIdHash
registeredRedirectOrigin/path/portHash
currentRedirectOrigin/path/portHash
stateIdHash
connectionId
leaseId/isolation
```

### P1: Improve Stale URL UX

- After an authorization URL times out, the settings page should clearly display "This link has expired; please generate a new link".
- When multiple connections request the same OAuth, display only the leader URL.
- When a callback reaches a closed port, a broker should display a recoverable page rather than a browser connection failure.

### P1: Complete the Regression Tests

Add at least:

- `refresh invalid_grant -> tokens invalidated -> one interactive transaction`
- `stored DCR client + new loopback port`
- `settings lease + N session leases -> one DCR/one URL`
- `session waiter 15s timeout -> leader remains alive -> callback at 60s succeeds`
- `old browser URL after replacement -> explicit stale response`
- `OAuth error log contains code/status but never contains token/code/secret`

## 10. Final Classification Table

| Problem                                          | Root cause/factor                                                                                                 | Classification                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Re-authentication required after some time       | The token no longer exists; after refresh does not recover, interactive authorization begins                      | Direct mechanism confirmed                                       |
| Whether the refresh token is saved/loaded        | The current implementation saves, loads, and updates after refresh                                                | Not a bug                                                        |
| Why this refresh failed                          | The token endpoint error code is missing; cannot be uniquely determined                                           | Observability design defect                                      |
| Client/token cross-process overwrites            | The current canonical pair + file lock already protect; old processes still carry compatibility risk              | Not the current main root cause / historical implementation risk |
| Second authentication timed out                  | The Session hardcodes 15 seconds and closes its own OAuth session                                                 | Implementation bug                                               |
| Why the settings page's 5 minutes is ineffective | Settings/session are different leases and connections                                                             | Architecture design defect                                       |
| Callback/verifier after timeout                  | The listener closes and the current state verifier is cleaned up                                                  | Implementation basically correct                                 |
| Stale state                                      | Old browser URLs, abandoned DCR clients, multiple URLs coexisting                                                 | Design defect                                                    |
| Exa Server Components error                      | Most likely triggered by old client/new redirect or concurrent stale URLs; the server-side error was not captured | PixCode boundary defect + Exa page robustness bug                |

## 11. One-Sentence Root Cause

PixCode wrongly implemented "the Session waits at most 15 seconds for MCP" as "the OAuth human authorization transaction can live only 15 seconds", while the settings page and Session each create OAuth/DCR transactions per lease; after refresh becomes unavailable, the system reuses or rebuilds clients across multiple random callback ports and generates multiple authorization URLs, ultimately causing the inevitable short timeout and, with high probability, triggering Exa's authorization page handling client/redirect/stale transactions unrobustly.
