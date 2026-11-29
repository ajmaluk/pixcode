# MCP OAuth Client Authentication

> Follow-up design: for cross-process OAuth single-flight and refresh race fixes, see `docs/mcp-oauth-two-phase.md` (v4 two-phase connection).
> This document describes the configuration shape, credential integrity, and settings-page boundaries; for the two-phase connection provider shape, lock contracts, and error classification, that document governs.

## Background

The MCP 2025-11-25 Authorization specification defines authorization on HTTP-based transports:

- HTTP/SSE MCP clients need to support `WWW-Authenticate` challenges, OAuth Protected Resource Metadata (RFC 9728), Authorization Server Metadata/OIDC discovery, Resource Indicators (RFC 8707), and Bearer token request headers.
- stdio MCP does not use that specification and still reads credentials from process environment variables.
- Access tokens must not enter URL query strings and must be sent through `Authorization: Bearer <access-token>`.

PixCode's current MCP adapter already supports `stdio`, `http`, and `sse` transports, but HTTP/SSE originally supported only static headers. When a protected MCP server returns 401, the client must be able to discover OAuth metadata, complete user authorization or machine-credential authorization, save tokens, and retry the request; otherwise OAuth servers such as Figma remote MCP cannot work out of the box.

## Goals

Fully integrate OAuth into the existing MCP client capabilities:

1. The configuration layer allows HTTP/SSE MCP servers to declare `oauth`.
2. The Agent runtime passes `oauth` unchanged from the UI/desktop protocol, CLI config, and plugin MCP config into the MCP adapter.
3. The MCP adapter injects the SDK `OAuthClientProvider` for HTTP/SSE transports, reusing the SDK's 401 challenge, metadata discovery, token acquisition, refresh, resource parameter, and bearer header logic.
4. Interactive `authorization_code` OAuth uses PKCE, dynamic client registration, a localhost callback, browser authorization, token persistence, and reconnect retry, covering user-authorized servers such as Figma remote MCP.
5. `client_credentials` continues to support machine-credential OAuth without requiring a browser.
6. stdio MCP does not consume `oauth` and keeps the environment-variable credential path.
7. End-to-end tests use a local protected MCP HTTP server and a local OAuth authorization server to verify that, after an initialize request without a token receives 401, the client discovers metadata, opens the authorization URL, receives the callback code, exchanges it for a token, retries with the bearer token, and finally succeeds at listTools.
8. When the authorization server requires user interaction, the MCP settings page shows a manual "Open authorization" entry; by default it does not automatically open the system browser, avoiding interruption of the user's current operation by status refreshes, background connections, or startup checks.
9. When a Session starts MCP, the **caller wait budget** for `authorization_code` OAuth is fixed at 15 seconds; after that, the MCP server is marked failed for this session round and processing continues, avoiding stalling a model request for minutes when no human authorization occurs. The 15 seconds is only this caller's wait limit, not the authorization transaction lifetime: the authorization transaction continues to live in the background under a 300-second global TTL, and after completion tools are registered by background reconnect. See `docs/mcp-oauth-two-phase.md`.

## Configuration

Supported configuration shape:

```json
{
  "mcp": {
    "servers": {
      "protected": {
        "type": "http",
        "url": "https://mcp.example.com/mcp",
        "oauth": {
          "type": "authorization_code",
          "clientName": "PixCode",
          "scope": "mcp:connect"
        }
      }
    }
  }
}
```

Fields:

- `oauth.type`: Supports `"authorization_code"` and `"client_credentials"`.
- `clientId`: OAuth client id; interactive OAuth may omit it, and when omitted it is obtained through dynamic registration with the authorization server.
- `clientSecret`: OAuth client secret; needed only for machine credentials or a pre-registered confidential client.
- `scope`: Optional; if the MCP server requires a fixed scope, explicit configuration is recommended. When not configured, the client does not proactively specify a scope, and whether it passes depends on the authorization service's default policy.
- `clientName`: Optional, derived by default from the MCP server name.
- `redirectPath`: Optional, used only by `authorization_code`; the default is `/oauth/callback/mcp/<serverName>`, and the actual redirect URI uses a random local localhost port.

## Manual Authorization Entry

`authorization_code` OAuth is still held by the agent MCP adapter, including the PKCE verifier, localhost callback server, and token persistence. The UI does not hold tokens and does not sink OAuth state into desktop main, relay, or web remote business state.

Credential persistence keys are isolated across five dimensions: `serverName`, `serverUrl`, `clientId`, `scope`, and `redirectPath`; a change to any authorization-semantics field triggers reauthorization and does not reuse an old token or dynamically registered client information.

When the MCP adapter discovers that user authorization is needed, it places the authorization URL for this pending authorization into the MCP status snapshot, but by default does not automatically open the system browser. After detecting pending OAuth, `mcp/list` should quickly return the current status rather than waiting for the full 5-minute authorization timeout. After the settings page receives that status, it shows a manual open button on the corresponding MCP server row; clicking it opens the same authorization URL through the platform `openExternal`.

The Agent runtime still retains the ability to explicitly inject `openAuthorizationUrl` for end-to-end tests or specific automation flows to proactively drive the authorization redirect; when not injected, the authorization redirect must be triggered by a user action in the UI.

An authorization URL is valid only during the current pending authorization; after the user completes browser authorization, the localhost callback returns to the agent, and the adapter completes `finishAuth`, saves the token, and reconnects. Access tokens and refresh tokens do not enter URLs and are not passed to the UI.

## Session Startup Timeout

Session runtime and settings-page status refresh use different OAuth authorization wait strategies:

- Session runtime passes a 15-second OAuth authorization wait limit at `connectConfiguredServers`. When the user does not immediately complete browser authorization, only the corresponding MCP server fails; it does not block this round's model request and does not terminate the background authorization transaction (see the separation of caller budget and transaction lifetime in `docs/mcp-oauth-two-phase.md`).
- `mcp/list` settings-page status refresh does not pass the session limit; the adapter still uses the default authorization window, quickly returns the URL after discovering a pending authorization, and continues waiting in the background for authorization to complete.
- When the settings page and a Session hit the same pending OAuth connection, they share only the authorization URL, PKCE/state, callback, and underlying connection lifecycle; each caller still uses its own `oauthAuthorizationTimeoutMs` and `AbortSignal` wait boundary. After a single caller times out or cancels, it returns the runtime snapshot at that time and must not close an OAuth session still being waited on by other callers.
- The MCP transport's ordinary `timeoutMs` constrains only protocol requests such as connect/listTools/callTool and must not lengthen the session's 15-second OAuth callback wait again.

## Concurrent Authorization Transaction Boundaries

OAuth state is divided into transaction state and configuration-level snapshots; independent fields must not be spliced across lifecycles:

- Dynamically registered client information and the PKCE `code_verifier` both belong to a single transaction while authorization is in progress. The provider must fix this transaction's client within the same OAuth `state` lifecycle; when the SDK registration stage and authorization code exchange stage repeatedly call `clientInformation()`, it must not re-read a client published by another transaction. A dynamic registration result is also immediately written to the legacy client key as a recovery seed for a rebuilt provider to start a new authorization; the current transaction still uses only the client fixed in memory and cannot switch bindings because of concurrent registration.
- After a token is successfully exchanged, dynamic client information and `access_token` / `refresh_token` form one configuration-level canonical credential pair. The pair must be written in the same credential key and published atomically through one read-modify-write with a cross-process lock; continuing to separately overwrite the shared `client_information` and `tokens` keys is prohibited, otherwise the last-written client and token may come from different transactions.
- Provider reads of the canonical pair must also be snapshot-based. The same provider's `clientInformation()` and `tokens()` read the same pair, avoiding a generation change by another process between two independent file reads. The cache may be marked loaded only after shared credential I/O, parsing, and snapshot derivation all succeed; a lock timeout or temporary I/O failure must keep it unloaded so the same provider's next call can retry.
- Discovery metadata remains a configuration-level shared cache; the PKCE verifier continues to be isolated by OAuth `state` under the credential prefix. Different adapters, different callback ports, or concurrent reconnects must not read or write the same verifier key.

Each `authorization_code` authorization keeps an independent random `state`, PKCE verifier, localhost callback server, and dynamic port. When one caller times out, cancels, or closes, it may close only its own callback server and clean up this transaction's verifier/client; it must not clean up other pending authorizations under the same MCP configuration, nor unconditionally delete the configuration-level canonical pair.

After an invalid client/grant, the SDK calls `invalidateCredentials()` and retries. The provider may delete only the canonical original snapshot it actually read or published: deletion must compare the current value with the expected value inside the credential file lock and delete only on a match. If another process has already published a new pair, compare-and-delete must fail and retain the new value; the current provider then clears its local snapshot and re-reads. Comparing only `publishedBy` with the current state is not enough to cover refresh, because a refresh session legitimately consumes a pair published by a previous state.

Upgrade compatibility uses a bidirectional compatibility window: `saveTokens()` atomically publishes the v2 canonical pair and matching legacy `client_information` / `tokens` mirrors in the same credential-file critical section. A v2 reader adopts a new token separately written by an old process only when the legacy client and canonical client are the same, in which case it can confirm a refresh by the same client; a missing legacy token still means the old process has invalidated. If the legacy client and token both change relative to canonical, the generation-less old format cannot prove they came from the same transaction, so the v2 reader must retain the legacy client, discard the untrusted token, and reauthorize; speculative splicing is prohibited. A v1 canonical has no mirror promise and preferentially adopts an update only when legacy tokens are rewritten by an old process and identity can be confirmed. Only after all supported versions sharing credentials can read canonical should a separate migration version remove the legacy keys. The CLI and desktop may upgrade independently yet share the credential file, so when a client encounters an unknown canonical version it must retain the original value and fall back, and must not delete a new-version snapshot as corrupt data.

After a token is successfully exchanged or an authorization session closes, this transaction's verifier should be cleaned up. The callback server continues to use `listen(0)` to allocate a random port and introduces no fixed port or cross-process port mutual exclusion.

A localhost callback's random port, listening socket, and OAuth `state` belong to the current process; after the process exits, the original browser callback cannot continue to be delivered; rebuilding a provider only recovers the registered client and starts a new authorization attempt and does not promise recovery of an already-invalid callback URL. Verifier cleanup after authorization completes is best-effort; cleanup failure must record a safe log but cannot reverse an already-successful token exchange or connection retry into failure.

## Shared Credential File Integrity

The CLI adapter and desktop host process jointly read and write the same `credentials.json`. All read-modify-write changes must obey the following constraints:

- The entire read-modify-write critical section uses the same cross-process file lock; locking only a single `writeFile` cannot prevent an old snapshot from overwriting a key just written by another process.
- A write must create a temporary file in the target directory, set private file permissions, and then atomically replace through rename; transient rename-occupancy errors on macOS/Windows need bounded retries.
- Only `ENOENT` means an empty credential file. JSON corruption, an illegal schema, or other read errors must first idempotently retain, by content hash, one `.corrupt-<content-hash>.bak` evidence file with `0600` permissions, then throw the error; the same corrupt content, no matter how many processes repeatedly read it, may generate only one backup. Downgrading corrupt content to `{}` and continuing to save is prohibited, otherwise all credentials would be cleared.
- The lock covers only local credential I/O, not waiting for browser authorization, network token exchange, or the 15-second Session authorization window.

Concurrent diagnostic logs record only safe identifiers: process PID, adapter instance id, credential key prefix, a short hash of the OAuth state, and the callback port. They must not record a verifier, authorization code, access token, refresh token, or client secret.

## Impact and Use-Case Boundaries

The impact surface of this integrity fix is limited to `persistence + validation/recovery` and does not change settings-page interaction, MCP protocol DTOs, desktop continuous, or web-remote replayable delivery semantics.

| Trigger                                                                                 | Owning boundary               | Result that must be preserved                                                                                                                   |
| --------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Two adapters simultaneously start authorization for the same MCP configuration          | OAuth transaction state       | The two states each read their own verifier/client and both pass strict PKCE and code/client binding validation                                 |
| Two authorization transactions succeed in sequence and publish tokens                   | OAuth configuration snapshot  | The canonical client and tokens always come from the same transaction, and later refresh has no identity mismatch                               |
| An old process registering a new client interleaves with another old process refreshing | Version compatibility window  | Without a generation, a token whose ownership cannot be proven is discarded and reauthorization occurs instead of splicing different identities |
| A failed transaction and a successful transaction close concurrently                    | OAuth credential invalidation | The failing side may compare-and-delete only the old snapshot it read and must not delete the pair newly published by the successful side       |
| CLI and desktop host simultaneously write different credential keys                     | Shared credential persistence | Both changes are retained and no whole-file lost update occurs                                                                                  |
| The credential file is invalid JSON or schema                                           | Credential recovery           | The save fails, the original file is not overwritten, and a diagnosable backup is produced                                                      |
| A single authorization wait times out or closes                                         | OAuth transaction lifecycle   | Only this state's callback/verifier is cleaned up, without affecting other pending states                                                       |

Merging the settings-page and Session adapter instances is not part of this fix for now.

Cross-process OAuth leader/lease and refresh-token single-flight have, after real process/PID runtime evidence was added, become the v4 two-phase connection design; see `docs/mcp-oauth-two-phase.md`. That design replaces this section's previous "not adding for now" statement:

- Passive connections switch to a pure `AuthProvider`, with zero listener, zero discovery, and zero DCR;
- All refreshes (proactive and reactive) converge into one cross-process refresh lock independent of the credentials file;
- Interactive authorization uses an independent authorization lock for two-level single-flight across processes and within a process, and the DCR client is stored only in memory within the authorization transaction;
- The canonical pair adds a `generation` unique to each publication, and invalidation switches to a generation-conditional transaction.

## Settings-Page Status-Only Refresh Boundaries

- OAuth pending, follow-up after an authorization callback, and refreshes on returning to the app from the browser uniformly use `mcp/list mode=status`, reading only runtime status and performing no connection-set convergence.
- Ordinary full `connect` still handles additions, deletions, configuration changes, and stale-server convergence; if a same-named server's configuration is unchanged and an authorization-code OAuth is already waiting for a callback, repeated convergence must reuse that pending connection and cannot close the callback/session or generate a new authorization URL.
- Pending/follow-up caches, configuration-loading readiness, queued requests, and response merging must be bound to `workspaceKey = workspaceIdentity?.trim() || workspacePath`. When switching workspaces, the old configuration and OAuth cache are cleared immediately; an old workspace runner that has not yet sent is discarded directly, and results from already-sent requests must not be merged into the new workspace, let alone send the old workspace's env, headers, or OAuth `clientSecret` to a new local or remote Agent.
- Follow-up is a bounded retry window triggered by the pending-disappearance edge; after creation, a status snapshot merge for the same workspace cannot clear it. The window ends only when retries are exhausted, the workspace switches, pending is re-entered, or polling is explicitly stopped.
- Pending-status polling uses a 5-minute wall-clock deadline computed from window creation; the deadline is checked before each scheduling and after each request completes, and request count cannot approximate duration, avoiding slow requests amplifying the polling window to hours.
- Status-only and full connect use independent request epochs; when status-only starts it advances only its own epoch, does not clear authorization/tool counts, does not project other changed/unknown rows as connecting, and cannot invalidate a simultaneous connect result.
- When a status-only request fails, the settings page retains the existing status snapshot, authorization URL, and other MCP connection states; it cannot clear the snapshot or batch-mark errors as for a full connect failure.
- If an old Agent rejects `mode=status`, the service must not silently retry the default `connect` after omitting `mode`, and should return a stable "status-only not supported" error code. After recognizing it, the settings page retains the existing UI snapshot, stops pending/follow-up timed polling and focus refresh, and prompts the user once to upgrade or restart and then reopen MCP settings to perform a full refresh; probing is allowed again only after switching workspaces or successfully performing an explicit full refresh, avoiding continuous warnings or a compatibility path changing the runtime connection set.

## Specification Basis

- MCP Authorization specification: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- TypeScript SDK OAuth providers: https://www.npmjs.com/package/@modelcontextprotocol/sdk

## Non-Goals

- Do not sink OAuth tokens into desktop main, relay, or web remote business state; OAuth behavior exists only in the agent MCP adapter's HTTP/SSE transport.
- Do not create an independent Agent runtime or independent MCP runtime for mobile `/remote`.
- Do not implement an in-renderer embedded OAuth WebView or popup-style login; interaction still uses the system browser + localhost callback, and the settings-page button only explicitly opens the same authorization URL.
- Do not add an OAuth flow for stdio MCP.

## Verification

Automated verification needs to cover:

- The configuration schema accepts HTTP/SSE `oauth.authorization_code` and `oauth.client_credentials` and rejects configurations missing required fields.
- PixCode Protocol DTOs retain the `oauth` configuration across the session create/resume/mcp list chain.
- The MCP adapter passes `authProvider` for HTTP/SSE transports, and static headers are still retained.
- The MCP status snapshot returns an authorization URL during pending authorization_code OAuth, and the settings page shows a manual open button.
- End-to-end tests confirm that a protected Streamable HTTP MCP server connects successfully and lists tools after 401 -> authorize redirect -> callback code -> token -> retry.
- A strict fake authorization server returns a different client for each dynamic registration and validates the binding of authorization code, client, redirect URI, and S256 challenge/verifier; two concurrent adapters must each complete authorization.
- After concurrent transactions complete, the persisted canonical client/tokens must come from the same transaction; a new provider refreshing with that pair must not fall back to repeated authorization.
- When one transaction fails and triggers credential invalidation, it must not delete the canonical pair just published by another transaction.
- Same-process concurrency and independent Node process concurrency writing the shared credential file lose no keys.
- Both the CLI adapter and desktop credential service refuse to overwrite a corrupt credential file and retain `.corrupt-*.bak` evidence.
- When the same corrupt credential is repeatedly read by the same process or multiple processes, the backup is idempotent by content with `0600` permissions; new diagnostic evidence is created only after the content changes.
- After a new provider publishes, an old provider can still read the legacy pair; after an old provider refreshes or invalidates, a new provider must not continue reading a stale canonical.
