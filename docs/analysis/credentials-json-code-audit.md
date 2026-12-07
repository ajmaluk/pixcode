> **Todo103 / G09: retained as a historical audit, not a current refactoring contract.** This document comes from staging commit
> `846b31c21b`, and "current" below always refers to `baffd62dcf`. Code links/line numbers likewise correspond only to that baseline;
> to verify an old file use `git show baffd62dcf:<repository-relative path>`; do not treat a same-named file on the current branch
> as the original evidence. The old model-provider / preset / family paths have been replaced by the current Account, Provider
> Runtime, and Model Selection boundaries, and old interfaces are not to be restored based on this document. See the G09 401 fix in
> [the current contract](../oauth/jwt-401-auto-logout.md), including in-queue credential re-checking and accountIdentity cleanup.
> The existing CLI, MCP, encryption, and cross-process transaction issues listed here do not automatically become fix tasks upon merging.
> The single-connection transitional state and the Todo101 deferral decision are unchanged. The original audit content and verification records below are preserved as-is
> and do not count as Todo103 current-code verification passing.

# credentials.json Credential and Lifecycle Code Review

Audit date: 2026-09-08. Code baseline: `baffd62dcf7e5762b24bee9d0003128793101a11` (`origin/staging`).

This document records the code facts at that baseline for later checking and fixing; it does not mean the issues in it have been fixed. Examples and runtime verification all use synthetic credentials and contain no real tokens, user profiles, or decrypted local data. Source links in the document start from `docs/analysis/`, and line numbers correspond to the baseline above.

Reading order: storage and permission boundaries → OAuth fields and consumers → CLI/MCP lifecycle → Bot/remote/relay → [Audit Conclusions and Verification Record](#audit-conclusions-and-verification-record).

## Scope and Aligned Rules

The App's PixCode and account provider logins are mutually exclusive: completing a login must clean up the old platform's login credentials and keep only the current platform's login state and new JWT. `pixcodejwttoken` is the shared field of the current App session, not a credential each platform holds separately.

Accordingly, deleting the old JWT itself is not a problem. The checkpoints are whether the old login is cleaned up completely, whether the new credentials come from the same login, and whether any active provider or login credential remains after logout. The cancellation flow likewise cannot be "fixed" by restoring the old JWT without confirmation.

```text
Current platform session
    |
    +-- New login completes --> clean up old login credentials --> new session on the current platform
    |
    +-- Logout -----------------------------------------------> no App active provider / login credentials

Other credential domains: MCP authorization / Bot / remote connection / relay device authentication
    `-- Each has its own update, invalidation, and deletion flow; current App logout does not clear the whole file
```

The single-platform rule applies to the App login identity. MCP, Bot, SSH, and relay credentials are also stored in the same file, but the current code does not include them in the full deletion scope of an App login switch. Whether to add account-bound cleanup policies is a separate design decision.

## Storage Implementation and Access Boundaries

### File Locations

| Entry point               | Path rule                                                                                                                                                                        | Code basis                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Desktop / Node service    | `{dataBaseDir}/.pixcode/v2/credentials.json`                                                                                                                                     | [credentialService.ts](../../packages/services/src/credential/credentialService.ts#L27)               |
| The service's dataBaseDir | `setDataBaseDir()` override > `PIXCODE_DATA_BASE_DIR` read at module initialization > `HOME` > `os.homedir()`; the first three are trimmed of leading/trailing whitespace        | [paths.ts](../../packages/services/src/paths.ts#L57)                                                  |
| CLI / MCP shared store    | An explicit `filePath` takes precedence; otherwise `{baseDir ?? env.PIXCODE_DATA_BASE_DIR ?? os.homedir()}/.pixcode/v2/credentials.json`; supports `~`, `~/`, and absolutization | [shared-credentials.ts](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L257) |

The premise of a "shared file" is therefore that both sides resolve the same data directory. The CLI does not call the App's `setDataBaseDir()`, and blank-path handling is not entirely the same either; it cannot be inferred from the filename alone that all processes use the same file.

### Accessors and the Real Persistence Locations

```text
Desktop renderer
    `-- hook / RPC --> ICredentialService (Host) --------+
Desktop main's relay / telemetry service --------------+--> local credential file
CLI login / MCP --> SharedPixCodeCredentialStore -----------+
                         (shared when resolved to the same path)

SSH / WSL / Docker workspace
    `-- local OAuth / credential service --------------------> local credential file

Server remote
    `-- connectionServices.credentialService RPC -----------> the Server's credential file

Browser's own OAuth
    `-- BrowserOAuthCredentialRepo --------------------------> localStorage
        pending login (nonce/provider/callback address)-------------> localStorage
```

- `ICredentialService` exposes `load/save/delete`; the UI uses hooks such as `useCredentials()`. The generic storage layer does not understand OAuth providers, accounts, or workspaces and accepts only key/value. [interface](../../packages/services/src/credential/credential.ts#L11), [hook](../../packages/ui/src/hooks/useCredentials.ts#L8).
- The local service creates and registers the credential service in `createLocalServices`; Desktop main also creates file services of the same kind for relay and telemetry, so it cannot be described as only one Host instance accessing the file. [services/node.ts](../../packages/services/src/node.ts#L1213), [main/index.ts](../../packages/desktop/src/main/index.ts#L675).
- The SSH/WSL/Docker workspace service collection explicitly creates local credential/OAuth services; Server remote instead forwards to the connection target's service. These are two different ownership boundaries. [remoteWorkspaceServiceCollection.ts](../../packages/desktop/src/host/remoteWorkspaceServiceCollection.ts#L83), [Server branch](../../packages/desktop/src/host/remoteWorkspaceServiceCollection.ts#L315).
- Although browser OAuth reuses the names `oauth:active_provider`, `pixcodejwttoken`, and `oauth:zai:*`, its local storage is not `credentials.json`. The browser's own login state and the connected Host's service should be tracked separately. [browserOAuthCredentialRepo.ts](../../packages/web/src/auth/browserOAuthCredentialRepo.ts#L11).
- This document does not change the desktop continuous or mobile replayable message-recovery boundaries; credential ownership cannot be used to infer building a separate mobile Agent/runtime.

### File Format, Encryption, and Compatibility

The top level is `Record<string, string>`. Complex values are first serialized to a JSON string, then the whole value is encrypted; key names are still stored in plaintext. The file has no top-level version, global account id, or token type tag; semantics are decided by each key's callers.

```text
Business value / JSON string
    --> AES-256-GCM
    --> "enc:v1:<base64url(iv)>.<base64url(authTag)>.<base64url(cipherText)>"
    --> credentials.json[key]
```

| Item                   | Current behavior                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Algorithm              | AES-256-GCM; 12-byte random IV, 16-byte auth tag                                                                                                              |
| Key                    | `SHA-256(secret)`; prefers `PIXCODE_CREDENTIAL_SECRET`, otherwise uses `pixcode-credential-fallback:<platform>:<homedir>:<username>`                          |
| Desktop/CLI difference | Desktop uses a non-empty environment variable as-is; the CLI first `trim()`s and falls back to the default when it contains only whitespace                   |
| Legacy plaintext       | Values not starting with `enc:v1:` are returned directly and are not automatically re-encrypted by a single read                                              |
| Ordinary read          | A missing key returns `null`; a missing file is treated as an empty object                                                                                    |
| Corrupt file           | On illegal JSON/schema, a `.corrupt-<hash>.bak` named by content hash is kept, then an error is thrown; overwriting as an empty object is forbidden           |
| Decryption failure     | Desktop throws a structured credential decrypt error; the CLI cipher throws a plain `Error`. The business layer decides whether to clean up the OAuth session |

Code basis: [Desktop cipher](../../packages/services/src/credential/providers/credentialCipherProvider.ts#L6), [CLI cipher](../../apps/pixcode-cli/packages/adapters/src/auth/credential-cipher.ts#L4), [schema](../../packages/shared/src/validation.ts#L365), [backup](../../packages/shared/src/node/privateFilePersistence.ts#L109).

The current default key is derived from system information; it is not a random key held by the operating system keychain, and the AES-GCM format does not mean Electron `safeStorage` is used. Changing the key source requires separately designing old-ciphertext migration; the key derivation function cannot simply be replaced.

The two sides' differing whitespace handling of `PIXCODE_CREDENTIAL_SECRET` was verified with the real cipher implementations and synthetic values: ordinary strings decrypt across both sides; the same string with leading/trailing whitespace, and the same all-whitespace string, both make Desktop/CLI fail to decrypt each other's values. A fix should also consider historical ciphertext written under the original rules, avoiding invalidating old credentials in order to unify new writes.

### Atomic Writes Are Not a Complete Login Transaction

The two stores reuse the same cross-process file lock and atomic file replacement utilities:

```text
Same-process write requests queue
    --> <credentials path>.lock directory lock
    --> read the latest file --> modify the needed keys
    --> same-directory 0600 temp file --> rename replacement --> release the lock
```

The lock has an owner, process liveness checks, owner-loss reclamation, and a default 8-second wait cap; rename retries on common Windows occupation errors. Corrupt backups are also created with `0600`. Same-platform permission semantics still depend on the filesystem, and POSIX mode cannot be equated with Windows ACLs. [privateFilePersistence.ts](../../packages/shared/src/node/privateFilePersistence.ts#L46), [atomicFileLock.ts](../../packages/shared/src/node/atomicFileLock.ts#L177).

| Layer                        | Existing guarantee                                                                                             | Outside the guarantee's scope                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop `save/delete`        | One key change covers a complete read-modify-write and does not lose other processes' independent key updates  | Multiple `save/delete` calls within one login are not a cross-process transaction                                                             |
| CLI `saveMany` / login save  | Multiple key changes within the same callback are published once                                               | Network calls before and config updates after are not in the file transaction                                                                 |
| CLI conditional delete       | `deleteIfValue` and `deleteManyIfValue` compare old values inside the lock before deleting                     | Per-key `deleteIfValues` is not a whole-credential-group conditional delete                                                                   |
| Desktop OAuth mutation queue | Serializes login completion, logout, and other operations of the same OAuthService instance                    | Not a login-level queue shared by multiple windows, multiple Hosts, and the CLI                                                               |
| Reads                        | Atomic replacement usually lets readers see some complete file; CLI `loadMany` reads multiple keys in one pass | Multiple independent `load` calls can still straddle another process's write and cannot automatically be treated as the same session snapshot |

Code basis: [Desktop store](../../packages/services/src/credential/credentialService.ts#L90), [CLI store](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L88), [OAuth queue](../../packages/services/src/oauth/oauthService.ts#L366). This is a concurrency-boundary fact; it alone does not assert that account mix-ups have occurred in production.

The CLI also exports `loadSharedPixCodeCredentialSync`: any error during the synchronous read returns `undefined` and does not preserve corruption evidence the way the async read path does. This search found no production callers, so it cannot be described as the behavior of all current CLI reads. [synchronous compatibility entry](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L234).

### Whole-File Deletion and Data Directory Migration

- **Clear All Data is a whole-file deletion entry point.** After the Desktop user confirms clearing all data, `clearAllDataAndRelaunch` recursively deletes the passed `credentialsDir`; that directory comes from the current `getAppConfigDir()`, defaulting to `~/.pixcode/v2` and also able to follow a custom data directory. The operation removes the App OAuth, MCP, Bot, remote connection, relay, and other credentials and configuration in that directory together, rather than clearing only OAuth fields; it then clears browser storage and relaunches. The command also calls purchase WebView partition cleanup. This differs from ordinary App logout's targeted deletion and is not deleting a remote Server's data. [clear implementation](../../packages/desktop/src/main/desktopCommandHandlers.ts#L162), [directory source](../../packages/desktop/src/main/desktopRuntimeEnv.ts#L81), [command dispatch](../../packages/desktop/src/main/desktopCommandHandlers.ts#L763).
- **Changing the data directory copies the credential file.** The Setting service calls `copyDataDirectory` to copy the old `.pixcode/v2` to the new location. The filter excludes `setting.json` and its temp sibling files and symlinks, does not specially exclude credentials.json, and does not decrypt and re-encrypt its values; the helper copies and does not delete the original directory. Successful resolution of the new path therefore does not mean the old file copy has been destroyed, and copying across users/systems may also fail to decrypt due to differing key material. [caller](../../packages/services/src/setting/settingService.ts#L452), [copy implementation](../../packages/services/src/paths.ts#L587).

### Logging and Archive Boundaries

- The RPC middleware's routine success logs record only the channel, command, and duration, not credential request parameters or return values; failure logs attach the error object. [logging-middleware.ts](../../packages/rpc/src/logging-middleware.ts#L40).
- Desktop log export excludes `credentials.json` and `.credentials.json` by filename; the feedback fallback archive uses path matching that includes `credentials.json`. Other business logs still need per-caller checking; these two places do not support inferring that no token ever enters logs. [Desktop export](../../packages/desktop/src/main/exportLogs.ts#L716), [feedback archive](../../packages/services/src/feedback/compactLogArchive.ts#L15).

## OAuth / PixCode Platform Login Credentials: Code Facts

"Platform" in this chapter means the upstream provider / account provider identity domain, not macOS / Windows / Linux.

### Confirmed Single-Platform Constraint and the Existing Implementation

This review uses the user-confirmed rule: **login cleans up all old-platform JWTs, and after login completes only one platform identity may be in effect.** Old-platform JWTs are not kept as coexisting accounts. The user has not yet specified whether cleanup should happen when login is clicked or at commit time after the ready/token exchange completes; handling of the old session on cancellation or failure must also be defined with that commit boundary, and "login clears the old" cannot be unilaterally interpreted as "clicking login immediately logs out". The OAuth cleanup scope is defined separately from the lifecycles of independent credentials such as SSH, bot, and remote-control pairing.

The existing source already comments `oauth:active_provider` as "the single source of truth for the mutually exclusive provider domain", and before a successful persist it also cleans up the opposite platform; cleanup happens in `persistOAuthSession` after the token exchange completes, starting a login itself only replaces the pending flow, and when persistence is cancelled there is a rollback that restores the old session. These are current sequencing facts; retaining the old session during the pending phase cannot directly be judged a violation of the user rule. The normal success path cleans up the opposite platform's namespaced fields but does not clean up the legacy `auth_token/refresh_token`, so it cannot be claimed that "all old-platform credentials have been cleared".

Basis: [oauthCredentialRepo.ts:172](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L172); [oauthService.ts:374](../../packages/services/src/oauth/oauthService.ts#L374), `:554`, `:791`.

```text
Target identity relations
  Not logged in
    -> start a login for platform P
    -> at the defined login commit boundary, clean up all old-platform login JWTs
       (at click time or at ready commit time: not yet decided)
    -> P login completes: save only P's platform business token + the current PixCode JWT
    -> oauth:active_provider = P

  At any moment: upstream-provider identity XOR account provider identity
  Forbidden: P's active provider + another platform's business JWT + a previous-generation PixCode JWT

The current code's success path
  startOAuth / startOAuthWithPolling
    -> only creates or replaces the pending flow; the old persisted session may still exist
    -> deep link or polling obtains the new token
    -> persistOAuthSession
       -> stash the old two domains' tokens / profiles / active provider (for rollback)
       -> clearProvider(opposite platform): business token, refresh token, user_info, shared JWT
       -> saveTokenSet(current platform): business token, optional refresh token, new shared JWT
       -> saveUserProfile(current platform)
       -> saveActiveProvider(current platform)
```

### Fields in credentials.json

Field values are saved as strings through `ICredentialService`; user profiles and attribution are JSON-serialized first. The credential file's encryption, keys, permissions, locks, and paths are covered in the storage chapter. The OAuth provider type allows extension strings, but the current built-in domains are `zai` and `account-provider`; the known corruption-cleanup set always contains both and may add other registered adapter IDs.

Basis: [oauth.ts:56](../../packages/shared/src/oauth.ts#L56), `:132`; [oauthCredentialRepo.ts:13](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L13), `:36`.

| key                                    | Actual semantics / data source                                                                                                                          | Normal writes                                                                                                     | Normal reads / cleanup                                                                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `oauth:active_provider`                | The current App platform identity, built-in values `zai` / `account-provider`; not a token                                                              | Written as the last login step; managed by `saveActiveProvider`                                                   | Decides which platform cache restore, models/official MCP/idle plans use; deleted by active logout, all logout, and corruption recovery                                                                                                                                         |
| `pixcodejwttoken`                      | The PixCode backend's `data.token`; the shared JWT of the current platform login identity, with the key not split by platform                           | Saved with `OAuthTokenSet.pixcodeJwtToken` after the PixCode / account provider adapter exchange                  | PixCode business, Start Plan, official MCP, feedback, etc.; `clearProvider` for either built-in platform deletes it                                                                                                                                                             |
| `oauth:zai:access_token`               | **Upstream-provider business token / MaaS login JWT**: the result of converting the original upstream OAuth access token through the business login API | The Desktop PixCode adapter converts before saving on both the deep link and polling paths                        | `/api/biz/*`, `/api/pay/*`, plan project and business API key acquisition, official MCP plan identity, reset; deleted on logout or switch                                                                                                                                       |
| `oauth:account-provider:access_token`  | **Account provider business token / MaaS login JWT**: the account provider business access token from the backend response                              | Saved after normalization by the Desktop account provider adapter / polling                                       | Account provider customer, plans, project API key acquisition, official MCP plan identity, reset; deleted on logout or switch                                                                                                                                                   |
| `oauth:account-provider:refresh_token` | The account provider's optional refresh token, from `data["account-provider"].refresh_token` / `refreshToken`                                           | Saved when deep link / polling provides a value; the old value is deleted when there is none                      | The generic refresh API reads it, but the built-in account provider adapter currently has no refresh implementation; deleted with platform cleanup                                                                                                                              |
| `oauth:zai:refresh_token`              | The same-named field supported by the generic Repo; **the current PixCode adapter does not produce a refresh token**                                    | The generic `saveTokenSet` can accept it; a normal PixCode login deletes the old value for lack of a refreshToken | No built-in renewal use at present; deleted with platform cleanup                                                                                                                                                                                                               |
| `oauth:zai:user_info`                  | User profile JSON; when rawProfile exists, saved as-is from the backend's `data.user`                                                                   | Written at login; on read, `user_id/name/email/avatar` are converted to display profile                           | Cached login, account ID / display; not a token; deleted with platform cleanup                                                                                                                                                                                                  |
| `oauth:account-provider:user_info`     | Normalized user profile JSON containing display fields; a current profile schema marker is added when saved at login                                    | Login / legacy profile background migration                                                                       | Cached login display; not a token; deleted with platform cleanup                                                                                                                                                                                                                |
| `oauth:login_attribution`              | JSON: `channel_id`, `utm_source`, `utm_campaign`; not a token                                                                                           | Written by attribution callbacks / attributed authorization callbacks; only non-empty strings are saved           | On read only these three fields are accepted, compatible with the old `{params, expiresAt}`; currently no TTL, and logout does not clean it up; deleted when unparseable or when the valid fields are empty                                                                     |
| `auth_token`                           | The old account provider access token key                                                                                                               | Current OAuth normal login does not write it; kept only for historical compatibility reads                        | Read by `account providerProviderAdapter.loadLegacyTokenSet` and `useAuthToken.getToken`; `restoreSession` backfills the namespaced key; current OAuth logout / corrupt cleanup does not delete it, and `useAuthToken.clearToken` specially deletes it for the account provider |
| `refresh_token`                        | The old account provider refresh token key                                                                                                              | Current normal OAuth login does not write it                                                                      | Read compatibly by the account provider legacy loader; neither normal OAuth cleanup nor useAuthToken.clearToken deletes it; it is not an alias write of the current namespaced field                                                                                            |

Basis: [oauthCredentialRepo.ts:151](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L151), `:226`, `:284`, `:292`, `:321`, `:398`, `:415`; [account-providerProviderAdapter.ts:196](../../packages/services/src/oauth/providers/account-providerProviderAdapter.ts#L196), `:274`; [zaiProviderAdapter.ts:364](../../packages/services/src/oauth/providers/zaiProviderAdapter.ts#L364); [oauthService.ts:476](../../packages/services/src/oauth/oauthService.ts#L476), `:753`; [useCredentials.ts:28](../../packages/ui/src/hooks/useCredentials.ts#L28). For the login-save profile schema handling entry point, see [oauthService.ts:420](../../packages/services/src/oauth/oauthService.ts#L420).

The `OAuthTokenSet` type has `expiresAt`, and the PixCode adapter also computes it from the backend's `expires_in`; **OAuthCredentialRepo does not save expiresAt and does not restore it in loadTokenSet**. Do not add `oauth:*:expires_at` to the field list based on the type. Code basis: [oauth.ts:132](../../packages/shared/src/oauth.ts#L132); [zaiProviderAdapter.ts:389](../../packages/services/src/oauth/providers/zaiProviderAdapter.ts#L389); [oauthCredentialRepo.ts:292](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L292), `:321`.

The following values in a normal Desktop login are not stored in credentials.json (the CLI's deviation of persisting the raw PixCode OAuth token is covered in the CLI chapter): the one-time authorization `code/authCode`, `state`, polling's `flowId/pollToken/expiresAt`, and the pre-conversion raw PixCode OAuth access token. Pending data lives only in `OAuthService.pendingState`; the business token resolver's cache lives only in adapter instance memory. Basis: [oauthService.ts:43](../../packages/services/src/oauth/oauthService.ts#L43), `:568`, `:638`; [zaiBusinessTokenResolver.ts:17](../../packages/services/src/providers/zaiBusinessTokenResolver.ts#L17), `:35`.

### The Three Credential Types Must Not Be Mixed

1. **PixCode JWT**: `pixcodejwttoken`, identifying the current PixCode login identity.
2. **Platform business token / MaaS JWT**: `oauth:<platform>:access_token`, identifying the corresponding platform's business login identity, used for business APIs and plan identity checks.
3. **Model / Coding Plan / Team Plan API key**: used for model and monitor requests; it can be obtained by calling business APIs with the business token, but it is not the business token itself.

The PixCode business token may itself be a JWT, and the code explicitly allows its string to equal the PixCode JWT's; judgments should be based on source, field, and consumer, not only on token shape or equality. The account provider has a dedicated defense against historical miswrites: if `oauth:account-provider:access_token === pixcodejwttoken`, the plan entry point refuses to use that old polluted state.

Basis: [modelProviderService.ts:968](../../packages/services/src/model-provider/modelProviderService.ts#L968); [account-providerCodingPlanSubscriptionProvider.ts:813](../../packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts#L813); [official-mcp-auth.ts:15](../../packages/shared/src/official-mcp-auth.ts#L15).

App model configuration reads/serializes `provider[id].options.apiKey` in `config.json`; only an explicit Coding Plan key refresh obtains the real API key through business APIs, and ordinary preset sync does not treat the PixCode JWT as a Coding Plan API key. `model-provider:<id>:api-key` is currently written to the in-memory secrets Map of the CLI workspace model catalog, not a credentials.json persistence key; see the CLI chapter for details.

Basis: [modelProviderServiceStorage.ts:93](../../packages/services/src/model-provider/modelProviderServiceStorage.ts#L93), `:942`, `:1137`; [oauthPresetProviderRepo.ts:535](../../packages/services/src/model-provider/repo/oauthPresetProviderRepo.ts#L535).

### Token Sources and Conversion Paths

```text
Desktop PixCode deep link
  Browser authorization code + state
    -> POST PixCode /api/v1/oauth/token
       body = { provider: "zai", code, redirect_uri, state }
       data.token ---------------------------> pixcodejwttoken
       data.zai.access_token (raw OAuth token)
          -> POST PixCode /api/auth/z/login
             body = { token: raw OAuth token }
             data.access_token / accessToken -> oauth:zai:access_token (business token)
       data.user ----------------------------> oauth:zai:user_info

Desktop account provider deep link
  Browser authCode/code + state
    -> POST PixCode /api/v1/oauth/token
       body = { provider: "account-provider", code, redirect_uri, state }
       data.token ---------------------------> pixcodejwttoken
       data["account-provider"].access_token/accessToken -> oauth:account-provider:access_token
       data["account-provider"].refresh_token/refreshToken -> optional refresh_token
    -> account provider getCustomerInfo ----------------> user_info

Desktop polling (both platforms share the completion persistence logic)
  Client random pollToken
    -> POST /api/v1/oauth/cli/init, Authorization: Bearer pollToken
    -> GET /api/v1/oauth/cli/poll/<flowId>, same pollToken
    -> ready.token + ready.<platform>.access_token + ready.user
       PixCode: still goes through business token conversion first
       account provider: reads the optional refresh_token and uses the business access token directly
    -> runPendingSessionCompletion -> persistOAuthSession
```

The deep link's account provider access token parsing retains historical response-shape compatibility: it reads, in order, `data["account-provider"].access_token`, `data["account-provider"].accessToken`, `data.access_token`, and `data.accessToken`; the polling branch accepts only the two keys inside `ready["account-provider"]`. The account provider's one-time code is handed only to the PixCode token route; it is not first consumed at `tokenByAuthCode`, nor is the access token exchanged again for a JWT during the Start Plan balance check stage.

Basis: [zaiProviderAdapter.ts:318](../../packages/services/src/oauth/providers/zaiProviderAdapter.ts#L318), `:364`; [zaiBusinessTokenResolver.ts:70](../../packages/services/src/providers/zaiBusinessTokenResolver.ts#L70); [account-providerProviderAdapter.ts:130](../../packages/services/src/oauth/providers/account-providerProviderAdapter.ts#L130), `:301`; [oauthService.ts:554](../../packages/services/src/oauth/oauthService.ts#L554), `:683`, `:729`; [account-providerStartPlanZcodeJwt.ts:31](../../packages/services/src/model-provider/account-providerStartPlanZcodeJwt.ts#L31).

Endpoints are constructed by runtime config per environment; production examples are `pixcode.uthakkan.in`, `chat.z.ai`, `api.z.ai`, and `account-provider.cn`, and test environments and explicit env overrides change the domains. Do not treat the example domains as the only allowed deployment environments. Basis: [zaiProviderConfig.ts:30](../../packages/services/src/oauth/providers/zaiProviderConfig.ts#L30); [account-providerProviderConfig.ts:25](../../packages/services/src/oauth/providers/account-providerProviderConfig.ts#L25).

### Main Consumers and Real Authentication Headers

| Consumption scenario                                              | Credential used                                                                                                                   | Real header / boundary                                                                                                                                                                                       | Code basis                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PixCode business plan, project, payment, and other APIs           | The `oauth:zai:access_token` business token                                                                                       | `Authorization: <token>`, no Bearer added                                                                                                                                                                    | [account-providerCodingPlanSubscriptionProvider.ts:963](../../packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts#L963), `:1206`                                                                                                                                           |
| Account provider customer, plan, project, and other business APIs | `oauth:account-provider:access_token`                                                                                             | `Authorization: <token>`; detects old PixCode JWT miswrites                                                                                                                                                  | [account-providerProviderAdapter.ts:245](../../packages/services/src/oauth/providers/account-providerProviderAdapter.ts#L245); [account-providerCodingPlanSubscriptionProvider.ts:813](../../packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts#L813), `:1197`            |
| The PixCode adapter's userinfo compensation request               | `OAuthTokenSet.accessToken`, which on Desktop is already the converted business token                                             | `Authorization: Bearer <token>`, not the bare header of the business APIs above; when a backend user already exists, the profile is reused preferentially                                                    | [zaiProviderAdapter.ts:398](../../packages/services/src/oauth/providers/zaiProviderAdapter.ts#L398)                                                                                                                                                                                                                     |
| PixCode billing preview / claim / Start Plan balance              | `pixcodejwttoken`                                                                                                                 | `Authorization: Bearer <JWT>`                                                                                                                                                                                | [account-providerCodingPlanSubscriptionProvider.ts:258](../../packages/services/src/coding-plan-subscription/account-providerCodingPlanSubscriptionProvider.ts#L258), `:322`; [account-providerUsageQuotaProvider.ts:491](../../packages/services/src/usage-stats/providers/account-providerUsageQuotaProvider.ts#L491) |
| Start Plan model runtime configuration                            | The current runtime projection of the PixCode JWT                                                                                 | The current credentialService JWT overrides old provider/runtime headers; `Authorization: Bearer <JWT>`                                                                                                      | [modelProviderService.ts:707](../../packages/services/src/model-provider/modelProviderService.ts#L707), `:1163`, `:1215`                                                                                                                                                                                                |
| Coding Plan reset / reset history                                 | PixCode JWT + **the selected family's business JWT**                                                                              | `Authorization: Bearer <PixCode JWT>`; `X-Account-Authorization: <business JWT>` (bare token), may carry organization/project/target type                                                                    | [account-providerUsageQuotaProvider.ts:673](../../packages/services/src/usage-stats/providers/account-providerUsageQuotaProvider.ts#L673), `:1045`                                                                                                                                                                      |
| Official Server MCP and its quota credential resolution           | PixCode JWT + the selected Coding Plan family's business JWT                                                                      | `Authorization: Bearer <PixCode JWT>`; `X-Account-Authorization: Bearer <business JWT>`; Bearer is actually added here, unlike reset                                                                         | [officialMcpCredentials.ts:216](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L216), `:330`, `:382`; [official-mcp-auth.ts:22](../../packages/shared/src/official-mcp-auth.ts#L22)                                                                                                                 |
| Coding Plan monitor usage / Team Plan usage                       | The real Coding Plan / project API key                                                                                            | Uses the selected provider or team project API key; must not fall back to OAuth, ordinary API keys, other platforms, or environment variables                                                                | [account-providerUsageQuotaProvider.ts:708](../../packages/services/src/usage-stats/providers/account-providerUsageQuotaProvider.ts#L708), `:834`, `:853`                                                                                                                                                               |
| Team Plan project API key acquisition                             | The corresponding family's business token                                                                                         | First uses the business login identity to obtain the specific organization/project API key; the latter is then used for team models/monitor                                                                  | [account-providerUsageQuotaProvider.ts:869](../../packages/services/src/usage-stats/providers/account-providerUsageQuotaProvider.ts#L869)                                                                                                                                                                               |
| Idle plan runtime                                                 | PixCode JWT + Coding Plan API key                                                                                                 | `Authorization: Bearer <JWT>`; `X-Coding-Plan-Api-Key: <model business key>`; also carries ticket and plan identity headers. This is still the API key channel; the official MCP MaaS JWT rules do not apply | [offPeakRuntimeModel.ts:251](../../packages/services/src/session/offPeakRuntimeModel.ts#L251), `:403`                                                                                                                                                                                                                   |
| Feedback API                                                      | `pixcodejwttoken`, added only when present                                                                                        | `Authorization: Bearer <JWT>`; also `X-Device-Mid`                                                                                                                                                           | [feedbackService.ts:76](../../packages/services/src/feedback/feedbackService.ts#L76)                                                                                                                                                                                                                                    |
| Repo snapshot upload                                              | The current active tokenSet; prefers the PixCode JWT, and in the current code falls back to the platform accessToken when missing | Final `Authorization: Bearer <token>`; this is an existing fallback, and whether it is allowed must be judged against the backend contract, not directly deemed a bug from the token type difference alone   | [node.ts:1288](../../packages/services/src/node.ts#L1288); [repoSnapshotUploadClient.ts:117](../../packages/services/src/repo-snapshot/repoSnapshotUploadClient.ts#L117)                                                                                                                                                |

Official MCP validates `settings.providerFamilyDomain === oauth:active_provider` during resolution and re-checks the identity snapshot and business JWT after the async resolution ends; the idle plan likewise checks the selected family against the active provider. Both avoid splicing credentials from different generations or platforms. Some historical consumption entry points still allow the cached provider.apiKey as a Start Plan JWT fallback, or read the shared JWT when there is no active provider, so it cannot be inferred that "any JWT in the current file is valid".

Basis: [officialMcpCredentials.ts:222](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L222), `:341`; [offPeakRuntimeModel.ts:251](../../packages/services/src/session/offPeakRuntimeModel.ts#L251); [account-providerStartPlanZcodeJwt.ts:18](../../packages/services/src/model-provider/account-providerStartPlanZcodeJwt.ts#L18); [oauthPresetProviderRepo.ts:587](../../packages/services/src/model-provider/repo/oauthPresetProviderRepo.ts#L587); [account-providerUsageQuotaProvider.ts:491](../../packages/services/src/usage-stats/providers/account-providerUsageQuotaProvider.ts#L491).

### Renderer Read Entry Points, Purchase Authentication, and WebView Copies

**`useAuthToken` is an access token hook, not a PixCode JWT hook.** `getToken()` first checks the active provider, then reads `oauth:<active>:access_token`; only when the active provider is the account provider and the namespaced token is missing does it fall back to the legacy `auth_token`. `setToken()` writes only the active platform's access token; `clearToken()` deletes only that access token, additionally deleting `auth_token` for the account provider, and does not delete `pixcodejwttoken`, the refresh token, user_info, or the active provider. `clearToken` is therefore not an OAuth logout and cannot serve as an implementation of "clear all old-platform JWTs". It is a publicly exported hook, and the current repository search found no call sites; this fact describes the existing read/write API and does not assert that the current UI calls it.

Basis: [useCredentials.ts:28](../../packages/ui/src/hooks/useCredentials.ts#L28); [index.ts:43](../../packages/ui/src/hooks/index.ts#L43); [index.ts:70](../../packages/ui/src/index.ts#L70).

**The purchase page's authenticated is a local availability judgment.** `readCodingPlanPurchaseTokenState` reads the active provider and both business access tokens in parallel and marks authenticated only when "the active provider exactly matches the family and that business token is non-empty", mapping it to that family's Coding Plan and Start Plan entry points. It does not read the PixCode JWT, does not check `exp`, and performs no remote validation. `ModelProviderSection.refreshCodingPlanPurchaseTokenState` contains the same local judgment. This boolean cannot be interpreted as having verified that the platform token, JWT, and plan entitlements are all valid.

Basis: [codingPlanPurchaseAuth.ts:25](../../packages/ui/src/settings/model-provider-section/codingPlanPurchaseAuth.ts#L25); [ModelProviderSection.tsx:648](../../packages/ui/src/settings/ModelProviderSection.tsx#L648).

**The purchase WebView copies Host credentials into an independent persistent partition's localStorage.** `getCodingPlanCredentialKeys` returns `oauth:zai:access_token` and `pixcodejwttoken` for PixCode, and only `oauth:account-provider:access_token` for the account provider. The account provider purchase page therefore does not obtain the shared PixCode JWT from this injection entry point. The Dialog reads these values from credentialService and generates a script to inject into the current trusted purchase page; it selects fields by the purchase target provider, and the injection function itself does not read `oauth:active_provider`, so identity correctness depends on the outer selection and old-credential cleanup.

```text
Host credentials.json / CredentialService
  -> Renderer CodingPlanEmbeddedWebviewDialog.injectAuth
     -> verify the webview's current URL is a trusted coding-plan page
     -> read the target provider's credentials
     -> first clear the three credential keys in the webview localStorage
     -> write the current provider's values and dispatch pixcode-coding-plan-auth-ready
        PixCode:      upstream access token + PixCode JWT; delete the account provider token
        account provider: account provider access token; delete the upstream token + PixCode JWT
     -> the official site completes the purchase with the current partition's credentials

Persistent partition: persist:pixcode-coding-plan (independent of the App renderer / Web browser storage)
```

The trusted check targets the **current navigation URL**, not only the initial src; leaving a trusted page only performs cleanup for that origin and does not inject App credentials. PayPal's trusted `/coding-plan/payment/callback` return continues to allow injection through the same-origin returnTo rule. Pre-injection cleanup and injection execute sequentially in the same `executeJavaScript`. On close, cleanup of the three token keys and the report context is attempted, but failure is allowed when the WebView has already been destroyed; Root-initiated logout and settings-page provider unlink separately send `ClearCodingPlanWebviewStorage`, and Main clears the whole persistent partition; Clear All Data also explicitly clears that partition.

Basis: [CodingPlanEmbeddedWebviewDialog.tsx:149](../../packages/ui/src/settings/CodingPlanEmbeddedWebviewDialog.tsx#L149), `:386`, `:540`; [codingPlanEmbeddedWebview.ts:60](../../packages/ui/src/settings/model-provider-section/codingPlanEmbeddedWebview.ts#L60), `:124`, `:175`, `:257`, `:310`; [useRootWorkspaceActions.ts:298](../../packages/ui/src/root/useRootWorkspaceActions.ts#L298), `:315`; [ModelProviderSection.tsx:1087](../../packages/ui/src/settings/ModelProviderSection.tsx#L1087); [desktopCommandHandlers.ts:213](../../packages/desktop/src/main/desktopCommandHandlers.ts#L213), `:763`.

The purchase-completion message is used to close the purchase page and refresh the current provider key/entitlements/team projects; it does not write the purchase website's new token back to credentials.json. Basis: [CodingPlanEmbeddedWebviewDialog.tsx:340](../../packages/ui/src/settings/CodingPlanEmbeddedWebviewDialog.tsx#L340); [CodingPlanUpgradeDialog.tsx:52](../../packages/ui/src/settings/CodingPlanUpgradeDialog.tsx#L52), `:66`, `:108`.

**The legacy cleanup boundary must be listed separately.** Current normal login switching, `clearProvider`, OAuth logout, and corrupt recovery do not delete the on-disk legacy `auth_token/refresh_token`; only `useAuthToken.clearToken`'s special account provider logic deletes `auth_token`, and it still does not delete the old `refresh_token`. The WebView's three-key cleanup is not on-disk legacy cleanup either. When the user requires "clear all old JWTs", the cleanup policy for these historical compatibility fields should be determined; correct namespace switching alone cannot support claiming legacy is fully cleared.

Basis: [oauthCredentialRepo.ts:415](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L415), `:432`; [account-providerProviderAdapter.ts:274](../../packages/services/src/oauth/providers/account-providerProviderAdapter.ts#L274); [useCredentials.ts:63](../../packages/ui/src/hooks/useCredentials.ts#L63); [codingPlanEmbeddedWebview.ts:257](../../packages/ui/src/settings/model-provider-section/codingPlanEmbeddedWebview.ts#L257).

### Expiry, Refresh, 401, and Corruption Recovery

**Expiry.** The shared `resolveJwtExpiration` only decodes the JWT's `exp` without verifying the signature; by default it treats the token as expired 30 seconds early. A missing `exp` or malformed format returns `unknown` and leaves the judgment to the server. Desktop cached restore reads the active provider, user_info, and the shared JWT; on definite expiry it re-compares generation/provider/profile/JWT inside the mutation queue, clears the current login and derived providers, and returns `reauthentication-required: jwt-expired`. PixCode with a missing JWT returns signed-out; the account provider currently has no equivalent missing-JWT threshold and can still restore authenticated from user_info.

Basis: [oauth.ts:164](../../packages/shared/src/oauth.ts#L164); [oauthService.ts:177](../../packages/services/src/oauth/oauthService.ts#L177), `:253`, `:266`.

**Refresh.** `OAuthService.refreshToken` is only a generic adapter extension entry point: it requires the adapter to have refreshToken, the target to be the current active provider, and an existing refresh token, then exchanges and saves. Neither the current PixCode nor the account provider adapter implements this method, so saving an account provider refresh token does not equal implementing automatic renewal, nor does it guarantee the platform business JWT or PixCode JWT will be renewed. `PixCodeBusinessTokenResolver`'s 5-minute offset only controls the in-process cache for converting the same raw OAuth token to a business token; it is not persisted and is not a background login renewer.

Basis: [oauthService.ts:913](../../packages/services/src/oauth/oauthService.ts#L913); [providerAdapter.ts:31](../../packages/services/src/oauth/providers/providerAdapter.ts#L31); [zaiBusinessTokenResolver.ts:4](../../packages/services/src/providers/zaiBusinessTokenResolver.ts#L4), `:44`, `:99`.

**401.** The audit baseline's Node API client identifies invalidation by whether the outbound `Authorization` exactly equals the **then-current local** `Bearer pixcodejwttoken`. The 2026-09-08 minimal fix additionally adds the current active platform's userinfo/customerInfo business `access_token` (bare token or Bearer) and limits it to the current environment's origin/path; payment, API key management, and other business paths are not included in the new judgment. After a match, the Host still deduplicates execution of `oauthService.logout()`, clears derived providers, and broadcasts `auth:pixcode-jwt-invalid`. This mechanism does not refresh tokens, does not handle business errors inside HTTP 200, and does not automatically cover WebView or Agent transport. For the detailed scope see the [401 automatic logout spec](../oauth/jwt-401-auto-logout.md); for the implementation see [oauthUnauthorizedRequest.ts](../../packages/services/src/oauth/oauthUnauthorizedRequest.ts).

`restoreSession` is another active online validation path: it calls the provider userinfo; when the error text matches 401/403/unauthorized/forbidden, or reports an invalid/consumed refresh token (including Supabase's HTTP 400 `Invalid Refresh Token: Already Used`), it logs out, and other errors continue to throw. A consumed refresh token is terminal, so keeping the cached user would leave the sidebar signed in while remote control and authenticated requests cannot refresh.

Basis: [nodeApiClient.ts:134](../../packages/services/src/providers/api/nodeApiClient.ts#L134); [node.ts:1226](../../packages/services/src/node.ts#L1226), `:1872`; [oauthService.ts:518](../../packages/services/src/oauth/oauthService.ts#L518), `:1061`.

**Decryption corruption.** OAuthCredentialRepo catches the stable `CredentialDecryptError` when reading the active provider, tokenSet, and user_info: it clears both built-in platforms' and other registered platforms' access/refresh/user_info, the shared JWT, and the active provider, then notifies cleanup of derived model keys; derived-cleanup exceptions only log a warn. This path does not delete non-OAuth keys such as SSH and bot, nor the old `auth_token/refresh_token` or the attribution key. The model-provider OAuth-aware wrapped read also reuses this Repo behavior.

An attribution key decryption failure only returns null and does not trigger a whole-account logout. The current cached restore reads `pixcodejwttoken` directly, bypassing the Repo's unified recovery, so a standalone JWT decryption corruption still throws; see the deviation table.

Basis: [oauthCredentialRepo.ts:159](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L159), `:241`, `:292`, `:346`, `:432`; [modelProviderService.ts:136](../../packages/services/src/model-provider/modelProviderService.ts#L136); [oauthService.ts:206](../../packages/services/src/oauth/oauthService.ts#L206).

### Logout, Cancellation, and Concurrency Boundaries

| Operation                                     | Current code behavior                                                                                                                                                                       | Implication for the single-platform constraint                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Starting an ordinary login                    | Inside the mutation queue, clears pending and generates a new state; does not clear the persisted login                                                                                     | Cleanup currently happens at completion commit; the user has not yet decided whether to move it earlier to start time                                                                   |
| Starting a polling login                      | Increments the flow generation and replaces pending; validates the generation when init returns asynchronously                                                                              | An old init does not overwrite a new flow; it is not responsible for clearing the old persisted login                                                                                   |
| Deep link / polling completing simultaneously | The same pending shares a completionPromise; enters the mutation queue serially; validates whether pending is still valid before and after the exchange and before each persistence segment | Avoids duplicate completion and late-login write-back; the multi-key IO itself is not one OAuth transaction                                                                             |
| Successful login                              | Clears the opposite platform's namespace and the shared JWT, then saves the current tokenSet/profile/active provider                                                                        | Has single-platform intent on normal completion; the current process still has intermediate states across multiple independent IO operations                                            |
| `logout()`                                    | Looks up the current active provider, clears the current platform's access/refresh/user_info/JWT, then deletes active; afterwards cancels that platform's pending and clears derived keys   | Not a full cleanup scanning all leftover platform fields; when active is missing it does not delete orphan JWTs                                                                         |
| `logout(provider)`                            | Only when the argument equals the active provider does it clear the login and notify derived cleanup; additionally cancels matching pending                                                 | Unlinking a non-current platform should not mistakenly delete the current shared JWT; nor does it proactively sweep non-current leftover fields                                         |
| `logoutAll()`                                 | Clears the platforms corresponding to all registered adapters, deletes active, cancels pending, and clears derived keys                                                                     | The scope is decided by the registered adapters; unlike Repo corrupt cleanup, which always includes both built-in domains                                                               |
| `cancelPending()` / timeout                   | Invalidates pending or the flow generation; ordinary cancellation does not directly clear the persisted old session                                                                         | Cannot be understood as logout; cancellation during persistence enters the current rollback, and cancellation semantics should be defined together with the final login commit boundary |

Basis: [oauthService.ts:367](../../packages/services/src/oauth/oauthService.ts#L367), `:374`, `:431`, `:554`, `:630`, `:791`, `:948`, `:980`, `:990`; [oauthCredentialRepo.ts:284](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L284), `:424`.

The standard `onProviderLogout` handler clears both the corresponding family's Coding Plan and Start Plan API keys, avoiding runtime configuration still holding derived credentials after only the OAuth fields are deleted. It does not automatically equate manually configured ordinary model API keys with OAuth session keys. Basis: [oauthProviderLogout.ts:14](../../packages/services/src/oauth/oauthProviderLogout.ts#L14).

### The Independent Boundary of Same-Named Web Browser Fields

The Web `BrowserOAuthCredentialRepo` places the same-named PixCode fields in **localStorage**, not the on-disk credentials.json; in-progress login records `oauth_pending_logins` are also in localStorage, distinguished by nonce. The current browser implementation supports only the PixCode active provider. The browser token exchange saves the backend's `data.zai.access_token` directly, without going through Desktop `PixCodeBusinessTokenResolver`'s business conversion, so the source semantics of the same-named `oauth:zai:access_token` in the two stores cannot be directly conflated.

Browser cached restore requires active to be zai and JWT/access/user_info all present; any incomplete state or invalid user JSON triggers clearAll; a definitely expired JWT returns reauthentication-required. Browser logout clears only its own localStorage; it is not the Desktop credentialService's OAuth logout. Remote-control attachment / Host authority and credential forwarding limits are covered in the remote-control chapter.

Basis: [browserOAuthCredentialRepo.ts:11](../../packages/web/src/auth/browserOAuthCredentialRepo.ts#L11), `:58`, `:94`, `:137`; [zaiWebOAuthProvider.ts:102](../../packages/web/src/auth/zaiWebOAuthProvider.ts#L102), `:180`; [webAuthService.ts:128](../../packages/web/src/auth/webAuthService.ts#L128), `:160`.

### Current Deviations and Follow-Up Check Items

The following includes confirmed implementation problems, current compatibility leftovers, and boundaries needing definition; it does not list the undecided cleanup timing as an established bug. This chapter did not modify the implementation.

| Item                                                                                      | Evidence / current result                                                                                                                                                                     | Classification and boundary                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The commit point and cancellation semantics of login clearing the old need definition     | `oauthService.ts:554` and `:791` only swap the flow; `:390` rollback writes back the old two-domain session                                                                                   | **Boundary to be defined.** What the user confirmed is the clear-the-old result and single-platform identity, not immediate cleanup at click time; another platform's JWT must not be designed as a normal coexisting login, and cancellation behavior cannot be changed without confirmation                                                                   |
| The rollback session fields after cancelling a same-platform re-login are inconsistent    | `oauthService.ts:391` restores the JWT, `:397` then clears the opposite platform; Repo `:420` deletes the shared JWT                                                                          | **Runtime evidence obtained with in-memory fake credentials**: both PixCode and the account provider restore the old access/user/active yet lose the JWT. This shows the existing rollback produces an incomplete session; the specific fix should align with the final login commit/cancellation semantics and must not lead to two platforms' JWTs coexisting |
| A standalone PixCode JWT decryption corruption bypasses unified recovery                  | `oauthService.ts:206` and `:275` call credentialService directly; the Repo's unified cleanup is at `oauthCredentialRepo.ts:432`                                                               | **Runtime evidence obtained with a controlled decryption error**: cached restore throws `PIXCODE_CREDENTIAL_DECRYPT_FAILED` directly and active is not cleared; the standalone-JWT corruption scenario should be included                                                                                                                                       |
| The account provider can still restore authenticated with a missing JWT                   | The missing-JWT check in cached restore `oauthService.ts:253` is limited to PixCode, and `:262` returns success uniformly                                                                     | **The two platforms' restore conditions are currently inconsistent.** The new single-platform complete-session rule needs to explicitly eliminate incomplete states                                                                                                                                                                                             |
| Old account provider `auth_token/refresh_token` can remain after a normal platform switch | `oauthCredentialRepo.ts:415` does not delete legacy; `account-providerProviderAdapter.ts:274` still reads it; `useCredentials.ts:63` only specially deletes `auth_token`                      | **Statically confirmed compatibility leftover; cleanup boundary to be determined.** A synthetic normal-switch success proves only namespace key cleanup, not full legacy cleanup; when the user requires clearing all old JWTs, these two items must be checked separately, without expanding to deleting all of credentials.json                               |
| Orphan OAuth fields and adapter cleanup sets are inconsistent                             | Logout clears only active; all-cleanup takes the adapters list; corrupt cleanup always includes both built-in platforms                                                                       | **The cleanup set needs definition.** Leftover fields when active is missing or an adapter is disabled/unregistered should be covered independently                                                                                                                                                                                                             |
| The generic refresh lacks generation / mutation queue protection                          | `oauthService.ts:936` exchanges asynchronously, then `:945` saves by the latest active                                                                                                        | **Extension-interface hazard.** The built-in adapters currently have no refresh, so this cannot be described as built-in automatic-refresh cross-writes already happening                                                                                                                                                                                       |
| Some consumers have cross-type / copy fallbacks                                           | Repo snapshot `node.ts:1294` falls back to the business accessToken; the Start Plan JWT helper allows a provider.apiKey copy                                                                  | **Statically confirmed audit item.** Under the new clear-the-old semantics, check whether these copies can keep letting old-account requests through; it cannot be directly asserted that the fallbacks are using wrong credentials                                                                                                                             |
| `expiresAt` is not persisted, and the business JWT has no automatic refresh path          | The Repo saves only access/refresh/JWT; the official MCP comments also state the business JWT has no refresh path                                                                             | **Capability boundary.** Currently relies on re-login or server rejection; whether to add refresh is a later design choice                                                                                                                                                                                                                                      |
| Historical documentation misstates the PixCode token semantics                            | [oauth-multi-provider-implementation.md:99](../../docs/oauth/oauth-multi-provider-implementation.md#L99) and `:105` write it as `data.token`; `:173` describes converting at consumption time | **Documentation fact drift.** Current Desktop converts at login time and saves the business token, with the PixCode JWT saved separately                                                                                                                                                                                                                        |

The preceding runtime evidence in this round used only in-memory fixtures and functions loaded from the current source, without reading real tokens; this chapter does not re-run it. A formal fix still needs tests/spec added first per repository requirements, covering login clearing the old, cancellation/failure, two-platform switching, standalone JWT corruption, derived key cleanup, and the desktop / web remote-control boundaries.

## CLI and MCP Use of credentials.json

This section reviews the current source as of 2026-09-08 and states only code facts and this round's completed synthetic runtime verification. All examples are structural illustrations and contain no real tokens. The product rule uses this round's user-explicit "only one platform may be logged in, and login must delete all old JWTs"; this rule targets the PixCode App's account-plan login session and cannot automatically extend to deleting unrelated third-party MCP OAuth, SSH, Bot, or independent model API Keys.

Storage paths, encryption, and file locks are covered earlier; the following focuses on CLI and MCP business behavior.

### Complete List of CLI App Login Fields

Field constants and CLI write entry points are at [shared-credentials.ts:11](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L11) and [shared-credentials.ts:215](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L215). The table below describes **decrypted values**.

| Full key                  | Value structure/semantics                                                                                                                                   | Current CLI behavior                                                | Status                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `oauth:active_provider`   | Provider string; CLI PixCode login writes `zai`. An identity selection marker, not a token                                                                  | Login overwrites it; logout deletes it only when the value is `zai` | Current main path                                                                            |
| `oauth:zai:access_token`  | Desktop requires the MaaS business JWT returned by `/api/auth/z/login`; the CLI currently actually stores the raw OAuth token `ready.data.zai.access_token` | PixCode login overwrites it; logout deletes it                      | Current main path, with a semantic split                                                     |
| `pixcodejwttoken`         | The backend ready response's `data.token`, the PixCode app identity JWT; account-plan shares the same-named key                                             | PixCode login overwrites it; logout deletes it unconditionally      | Current main path                                                                            |
| `oauth:zai:user_info`     | `JSON.stringify(user)`; the CLI user is `{user_id: string, avatar?: string, email?: string, name?: string}`                                                 | PixCode login overwrites it; logout deletes it                      | Current main path, not a token                                                               |
| `oauth:zai:refresh_token` | A refresh token string that history/other writers may have left                                                                                             | CLI login neither produces nor clears it; logout deletes it         | The CLI only cleans this compatibility field; it is not an output of a current CLI new login |

The CLI OAuth ready response's source type contains only `status`, `token`, `user`, and `zai.access_token`, with no refresh token and no persisted expiry field: [cli-oauth.ts:32](../../apps/pixcode-cli/packages/adapters/src/auth/cli-oauth.ts#L32). The CLI login storage method also has no `expiresAt` parameter, so automatic app JWT refresh management cannot be inferred from that method.

The following three account provider keys are defined by the desktop OAuth repo; current CLI PixCode login and logout handle none of them. They are old session state that must be considered together when checking "single-platform login", not persisted outputs of the current CLI account provider Coding Plan setup:

| Full key                               | Decrypted value                            | Code basis                                                                                     |
| -------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `oauth:account-provider:access_token`  | Account provider business access token/JWT | [oauthCredentialRepo.ts:24](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L24) |
| `oauth:account-provider:refresh_token` | Optional refresh token string              | [oauthCredentialRepo.ts:28](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L28) |
| `oauth:account-provider:user_info`     | User profile JSON string                   | [oauthCredentialRepo.ts:32](../../packages/services/src/oauth/repo/oauthCredentialRepo.ts#L32) |

### Lifecycle of CLI Login, Logout, and Model Keys

#### PixCode CLI Login

The actual sequence of [loginPixCodeCli](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L130):

```text
Generate a temporary poll_token
  |
  +--> POST /oauth/cli/init (Bearer poll_token)
  +--> display/open authorize_url
  +--> GET /oauth/cli/poll/:flow_id (Bearer the same poll_token)
          |
          +--> pending: keep waiting
          +--> failed/timeout/cancel: end; this method has not yet written shared credentials
          +--> ready
                |
                +--> save active=zai + raw PixCode OAuth access + PixCode JWT + user
                |      the old account provider namespace and old PixCode refresh are currently not cleared
                |
                +--> POST api.z.ai/api/auth/z/login (exchange the raw OAuth access for a MaaS JWT)
                +--> use the MaaS JWT to query organizations/projects, find or create pixcode-api-key, copy the secret
                +--> write the final model API Key to ~/.pixcode/cli/config.json
```

- The init/poll `poll_token` serves only as the current device authorization flow's request credential and is not written to `credentials.json`: [cli-oauth.ts:88](../../apps/pixcode-cli/packages/adapters/src/auth/cli-oauth.ts#L88), [cli-oauth.ts:106](../../apps/pixcode-cli/packages/adapters/src/auth/cli-oauth.ts#L106).
- Shared credentials are persisted before the business token exchange and config update: [auth-login.ts:165](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L165).
- The MaaS business token is used inside the resolver, which currently returns only the final model API Key and does not return it to the shared store: [coding-plan-api-key.ts:96](../../apps/pixcode-cli/packages/adapters/src/auth/coding-plan-api-key.ts#L96), [coding-plan-api-key.ts:111](../../apps/pixcode-cli/packages/adapters/src/auth/coding-plan-api-key.ts#L111).
- The model API Key is written to config by the config adapter, not the credential store: [file-config.adapter.ts:331](../../apps/pixcode-cli/packages/adapters/src/config/file-config.adapter.ts#L331).

#### CLI account provider Coding Plan setup / manual API Key setup

`loginBigmodelCodingPlan()` is a flow to "obtain a model API Key and configure the CLI": a localhost callback receives the auth code, exchanges the account provider access token, obtains the API Key, writes config, and closes the callback server. This method **has no shared credential store and writes neither `oauth:account-provider:*` nor `pixcodejwttoken`**, so it cannot be treated as another entry point to the desktop account provider app login. [auth-login.ts:212](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L212), [auth-login.ts:254](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L254).

Manual API Key setup likewise only validates non-emptiness and then writes the provider config, without writing app OAuth state: [auth-login.ts:279](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L279).

#### CLI logout

`logoutPixCodeCli()` only calls `clearPixCodeLoginCredentials()`. The latter deletes the PixCode access/refresh/user and the shared `pixcodejwttoken` in a single file-lock transaction, but deletes the active marker only when it equals `zai`; the account provider namespace is fully retained. [auth-login.ts:298](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L298), [shared-credentials.ts:70](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L70).

This CLI logout path does not delete the model API Key in `~/.pixcode/cli/config.json` and does not traverse or delete `mcp:oauth:*`. App account logout, CLI model-call credentials, and third-party MCP authorization are three different lifecycles in the current code.

### MCP OAuth Namespace and Isolation Scope

Only MCP authorization-code OAuth uses this shared store. The current runtime entry point `createOAuthClientProvider()` returns `createMcpOAuthTokenProvider()` for HTTP/SSE authorization-code; stdio and official authentication do not go through this provider; client-credentials mode directly creates the SDK `ClientCredentialsProvider` without injecting this store into it. [mcp/index.ts:1527](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L1527).

The namespace function is at [oauth.ts:558](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts#L558):

```text
serverName
serverUrl (the complete original string)
config.clientId or ""
config.scope or ""
config.redirectPath or ""
        |
        +-- join with "\n"
        +-- SHA-256, first 24 hex characters
        +-- P = "mcp:oauth:" + hash
```

The actual isolation scope:

- Within the same credential file, all CLIs/Hosts/sessions with the same `serverName + serverUrl + clientId + scope + redirectPath` share the OAuth pair, refresh lock, and authorization lease.
- `workspacePath`, `workspaceIdentity`, the current PixCode provider/account, the OAuth issuer, `clientSecret`, and `clientName` do not participate in this hash.
- Changing the server name/URL/scope/client ID/redirect path switches the namespace, and the old namespace is not automatically deleted because the key changed.
- `issuer` is stored separately in canonical and participates in discovery cache consistency checks; it **does not participate in the credential namespace**.
- The current isolation is therefore "shared file + MCP configuration authorization semantics", not "workspace + app login account" isolation. Whether to add the latter is a product/architecture decision and cannot be deemed a bug solely from the missing workspace.

### All Persisted MCP OAuth Fields

`P` below refers to the previous section's `mcp:oauth:<hash>`. All JSON is first `JSON.stringify`-ed, then written to the outer dictionary as one encrypted string.

| Full key template              | Decrypted structure and use                                                                                                                      | Current status/write source                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `P:authorization_credentials`  | The canonical whole credential pair; see the next structure table                                                                                | Current main record; published on interactive authorization/refresh success          |
| `P:client_information`         | SDK `OAuthClientInformationMixed` JSON; at least `client_id`, possibly `client_secret` and registration return fields                            | A legacy reader mirror still maintained; not garbage that can be directly deleted    |
| `P:tokens`                     | SDK `OAuthTokens` JSON; contains `access_token` and `token_type`, and may have `refresh_token`, `expires_in`, scope, and other SDK/server fields | A legacy reader mirror still maintained                                              |
| `P:discovery_state`            | Bare SDK `OAuthDiscoveryState` JSON; the current code reads `authorizationServerUrl`, `authorizationServerMetadata`, `resourceMetadata`, etc.    | Current metadata cache, not a business token                                         |
| `P:discovery_state_fetched_at` | `String(Date.now())`, the decimal string of millisecond epoch                                                                                    | Current discovery cache timestamp                                                    |
| `P:pending_authorization`      | `{attempt_id, authorization_url, baseline_generation?, expires_at, state}` JSON                                                                  | Current authorization transaction shared state, not a long-term refresh/access token |
| `P:code_verifier:<state>`      | The raw PKCE verifier string                                                                                                                     | The old provider's persistence form; current Phase 2 keeps it only in memory         |

The constants, types, and atomic publication of the first three keys are at [oauth-credentials.ts:6](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L6) and [oauth-credentials.ts:143](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L143). The latter four categories are at [oauth-shared.ts:5](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-shared.ts#L5), [oauth-lease.ts:82](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-lease.ts#L82), and [oauth.ts:535](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts#L535).

The complete local wrapper structure of `authorization_credentials`:

| Field                | Meaning                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`            | The reader supports 1 and 2; the current writer is 2                                                                                                          |
| `client_information` | The client information object from the same authorization as the token                                                                                        |
| `tokens`             | The token object from the same authorization as the client                                                                                                    |
| `published_by`       | The authorization publisher/transaction identifier; refresh writes `refresh:<P>`                                                                              |
| `generation?`        | 16 random bytes hex newly generated per publication; not a token. When an old record lacks it, the generation can be derived from the canonical raw text hash |
| `obtained_at?`       | The millisecond epoch when the token was obtained                                                                                                             |
| `expires_at?`        | `obtained_at + expires_in * 1000`; absent when the server returns no usable `expires_in`                                                                      |
| `issuer?`            | The authorization server issuer/URL, used for discovery metadata consistency; does not change the key                                                         |

Types and read rules are at [oauth-credentials.ts:19](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L19) and [oauth-credentials.ts:62](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L62). Complete storage of SDK objects does not mean a separate local schema is defined for every SDK extension field; the current canonical shape checker mainly checks the version, `published_by`, client ID, access token, and token type.

### MCP OAuth Authorization, Refresh, Invalidation, and Historical Compatibility

#### The Current Main Path Is Two-Phase

```text
Phase 1: pure AuthProvider (runtime requests)
  token()
    +-- read canonical + mirrors and derive one pair
    +-- not near expiry: deliver the access token
    +-- near expiry with a refresh token: enter the independent refresh lock
    +-- no token: send the request without a token; classify on 401
  onUnauthorized()
    +-- has refresh: refresh inside the lock
    +-- no refresh: require interactive authorization

Phase 2: interactive authorization transaction
  Acquire the P-isolated authz lease
    +-- follower: observe the shared pending/generation
    +-- leader: fresh localhost listener -> discovery -> fresh DCR/static client
                     -> pending URL/state -> wait for callback -> code exchange
                     -> atomically write canonical + the two mirrors
                     -> close the listener, delete pending by attempt, release the lease
```

Phase 1 is at [oauth-provider.ts:47](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-provider.ts#L47). The near-expiry margin is 30 seconds; a missing `expires_at` also counts as near expiry, but without a refresh token the existing access token is used while waiting for the resource server to ultimately return 401: [oauth-credentials.ts:179](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L179).

Phase 2 waits 5 minutes by default for the authorization transaction, with leader/follower using the authz lease; the pending TTL decides only display/readability and does not carry lock ownership. The DCR-registered client and PKCE verifier are retained in the current transaction's memory, and the whole client/token pair is published only once a token is obtained; the callback wait can time out or be cancelled, and the code exchange stage waits for settle before releasing the lease, avoiding the token being written back while the old transaction releases the lock early. [oauth-interactive.ts:37](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L37), [oauth-interactive.ts:77](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L77), [oauth-interactive.ts:168](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L168), [oauth-interactive.ts:246](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L246).

#### Refresh and Token Deletion

Refresh uses a lock path independent of the credentials file, with a 45-second wait budget. It first observes the generation and re-reads after acquiring the lock: if another process has already rotated, the result is reused, avoiding multiple processes consuming the same rotation refresh token simultaneously. On success it regenerates the generation and atomically updates canonical and the two mirrors in one `saveMany`. [oauth-refresh.ts:70](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-refresh.ts#L70), [oauth-refresh.ts:127](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-refresh.ts#L127).

| Trigger condition                                                                              | Current handling                                                                                                                                      |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invalid_grant` with a canonical raw-text snapshot                                             | Uses the canonical raw text as the CAS guard, deletes canonical and the tokens mirror, keeps the client mirror; switches to interactive authorization |
| A dynamic client's `invalid_client` / `unauthorized_client` with a canonical raw-text snapshot | Under the same canonical CAS guard, deletes canonical, the tokens mirror, and the client mirror; switches to interactive authorization                |
| A static client's `invalid_client` / `unauthorized_client`                                     | Reported as a configuration error, avoiding repeated re-authorization with the same invalid client                                                    |
| Network/5xx/discovery transient errors                                                         | Not treated as a definite grant invalidation; proactive may keep using the current token, reactive throws a transient refresh error                   |
| Legacy-only pair without canonical `raw`                                                       | The canonical deletion helpers above do not run; still enters interactive authorization/configuration error by error classification                   |

Code: [oauth-refresh.ts:173](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-refresh.ts#L173), [oauth-refresh.ts:190](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-refresh.ts#L190), [oauth-credentials.ts:207](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L207). Deleting `tokens` on invalidation here deletes the storage record; it does not send a revoke request to the OAuth server.

#### metadata, pending, and Lock Files

- The discovery metadata TTL is 24 hours; when there is no valid cache, it is expired, or the issuer mismatches, undefined is returned and rediscovery is triggered; an expired read does not itself delete the key, and the next save overwrites state + timestamp. [oauth-shared.ts:43](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-shared.ts#L43).
- Pending is written when the leader provides the authorization URL; at the end it is compare-and-deleted only by its owning attempt. An expired read is treated only as nonexistent, not physical cleanup; a process crash can leave expired pending, which later authorization overwrites/cleans. [oauth-lease.ts:108](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-lease.ts#L108), [oauth-lease.ts:148](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-lease.ts#L148).
- The authz/refresh locks sit in the same directory as credentials, deriving `<sanitized-P>.authz` / `<sanitized-P>.refresh` lock resource paths from a prefix with colons and other characters removed; the underlying lock directory appends `.lock`. These locks are process mutual-exclusion metadata, not `credentials.json` fields or business tokens. [oauth-lease.ts:33](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-lease.ts#L33), [oauth-refresh.ts:285](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-refresh.ts#L285).
- This round found no business entry point in the current CLI/MCP adapter, bootstrap, and service MCP/plugin code that traverses and deletes a whole `mcp:oauth:<hash>` namespace. It cannot be claimed that disconnecting, disabling, or removing an MCP necessarily clears all authorization material; what is clearly visible at present is successful overwrite, definite-invalidation CAS, and pending/verifier cleanup.

#### mirrors Are Not Deprecated Credentials; the Old Provider Is Not the Current Main Path

`loadCredentialPair()` reads canonical and the two mirrors in one pass and compatibly handles old readers/writers by version and content. A v1 without mirrors is normal; a v2 with the tokens mirror deleted means the old writer has been invalidated, and canonical cannot be used to resurrect the token; when the client is unchanged but legacy tokens changed, an old process's refresh can be accepted; when both client and token changed and the same transaction cannot be proven, it does not guess-splice. [oauth-credentials.ts:239](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L239), [oauth-credentials.ts:289](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-credentials.ts#L289).

`oauth.ts` still contains the complete old `PixCodeMcpAuthorizationCodeProvider` and `createMcpAuthorizationCodeOAuthSession()`, but in the current repository call search only `mcp-oauth.e2e.test.ts` uses this session factory, and the production creation point has switched to the pure token provider. That old provider still writes the PKCE verifier to `P:code_verifier:<state>` and attempts cleanup on close, and per-key CAS compatibility code still exists. Do not describe current production Phase 2 as persisting the verifier based on this, and do not treat the old provider's per-key CAS risk as a proven production main-path bug. [oauth.ts:67](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts#L67), [oauth.ts:289](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts#L289), [oauth.ts:361](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth.ts#L361), [mcp/index.ts:1537](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L1537).

### Tokens Read by Official MCP and Actual Request Carriage

Official MCP adds no separate `official-mcp:*` credential key and does not use third-party MCP's canonical OAuth pair. The source is the Host service resolving shared credentials by the current app login and model plan selection:

```text
The Host setting's provider family / selected connection
  + oauth:active_provider
  + pixcodejwttoken
  + oauth:<current family>:access_token (MaaS JWT)
        |
        +-- read identity snapshots before and after; check the selection, active provider, and both tokens are consistent
        +-- construct the identity headers
        +-- official auth port, replying to the CLI over the existing protocol
              +-- HTTP official MCP: request headers
              +-- stdio official MCP: params._meta["com.pixcode/official-mcp-auth"]
```

The Host requires `oauth:active_provider` to match the current setting family and a PixCode JWT to exist, and cannot fall back across families to find another MaaS token; the complete plan path also compares the MaaS JWT before and after. When there is no plan, an identity-only branch exists that can carry only the PixCode JWT and let the server decide entitlements; when a plan provider exists but the MaaS JWT is missing, it returns unavailable. [officialMcpCredentials.ts:216](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L216), [officialMcpCredentials.ts:283](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L283), [officialMcpCredentials.ts:330](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L330).

| Header                    | Source                                             | When sent                                                                                            |
| ------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `Authorization`           | `Bearer <pixcodejwttoken>`                         | Sent after the app identity resolves successfully                                                    |
| `X-Account-Authorization` | `Bearer <oauth:<family>:access_token>`, a MaaS JWT | When the complete Coding Plan identity is available; PixCode uses the same historically named header |
| `Account-Target-Type`     | `PERSONAL` / `TEAM`                                | When a wire scope exists                                                                             |
| `Account-Organization`    | The selected Team connection's organization ID     | When the scope is TEAM and organization/project can be determined as a pair                          |
| `Account-Project`         | The selected Team connection's project ID          | Same as above                                                                                        |

Constants and construction: [official-mcp-auth.ts:22](../../packages/shared/src/official-mcp-auth.ts#L22), [officialMcpCredentials.ts:382](../../packages/services/src/official-mcp/officialMcpCredentials.ts#L382). `X-Coding-Plan-Api-Key` is a legacy server compatibility channel that the current client no longer sends, and plugins remain forbidden from injecting it via static headers: [official-mcp-auth.ts:41](../../packages/shared/src/official-mcp-auth.ts#L41).

The HTTP adapter goes through the auth port again on every request; when the endpoint/origin is untrusted it does not resolve credentials and sends no network request. **Identity resolution failure and untrusted origin are different branches**: the current HTTP implementation sends an anonymous request for the former and lets the server adjudicate authoritatively, without using an old token; an already-identified request hitting 401 re-obtains identity and retries at most once, which is not an OAuth refresh token exchange and does not delete credentials. 403/redirects are classified as failures separately. [official-auth.ts:115](../../apps/pixcode-cli/packages/adapters/src/mcp/official-auth.ts#L115), [official-auth.ts:155](../../apps/pixcode-cli/packages/adapters/src/mcp/official-auth.ts#L155), [official-auth.ts:296](../../apps/pixcode-cli/packages/adapters/src/mcp/official-auth.ts#L296).

stdio official MCP injects the same-named namespace into every outbound protocol message through `requestMetaProvider`; ordinary third-party stdio MCP does not inject it. When the auth port is missing it explicitly provides `{ok:false, reason:"official_auth_unavailable"}` and does not look for a fallback identity through env or the credentials file. [mcp/index.ts:568](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L568), [mcp/index.ts:599](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L599), [mcp/index.ts:1428](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L1428).

The standalone CLI does not automatically construct official MCP identity headers just because a local credentials file exists; the protocol auth port needs Host context and a workspace to request the service resolver. [official-mcp-auth-port.ts:48](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/official-mcp-auth-port.ts#L48).

### Which Related Secrets Are Not Written to credentials.json by This Path

| Secret/field                                                                                           | Current storage or carriage location                                                                                          | Basis and boundary                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI final model API Key                                                                                | The provider configuration in `~/.pixcode/cli/config.json`                                                                    | [file-config.adapter.ts:331](../../apps/pixcode-cli/packages/adapters/src/config/file-config.adapter.ts#L331); desktop provider storage is covered in the main document, and the CLI rule is not generalized to desktop                                                                                                         |
| Model environment variable API Key                                                                     | At runtime reads the provider `apiKeyEnv` or the default env name                                                             | [registry.ts:493](../../apps/pixcode-cli/packages/adapters/src/model/registry.ts#L493); prefers an explicit provider `apiKey`, with no shared credential fallback                                                                                                                                                               |
| app-server model `session-secret`                                                                      | An in-memory `catalog.secrets` Map isolated by `workspace.workspaceKey`, with keys like `model-provider:<providerId>:api-key` | [workspace-model-catalog.ts:1275](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts#L1275), [workspace-model-catalog.ts:1446](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts#L1446); this credential-key-like name is not a key of this file |
| app-server model `env` secret reference                                                                | Keeps the env reference and reads from the passed env at resolution time                                                      | [workspace-model-catalog.ts:1523](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts#L1523)                                                                                                                                                                                              |
| PixCode CLI `poll_token`, flow/state                                                                   | The current login method's memory and init/poll requests                                                                      | [cli-oauth.ts:88](../../apps/pixcode-cli/packages/adapters/src/auth/cli-oauth.ts#L88); not a long-term access/refresh token                                                                                                                                                                                                     |
| CLI account provider setup intermediate access token                                                   | An in-memory variable after the callback exchange, used to obtain the final model API Key                                     | [auth-login.ts:254](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L254)                                                                                                                                                                                                                                           |
| Current MCP Phase 2's PKCE verifier and the DCR client that has not yet successfully exchanged a token | The current interactive authorization provider's memory                                                                       | [oauth-interactive.ts:246](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L246), [oauth-interactive.ts:409](../../apps/pixcode-cli/packages/adapters/src/mcp/oauth-interactive.ts#L409); on success the client enters canonical/mirror                                                                   |
| MCP client-credentials configuration `clientId/clientSecret`                                           | The MCP configuration object passed to the SDK `ClientCredentialsProvider`                                                    | [mcp/index.ts:1547](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L1547); this branch does not inject the shared store, so writing `P:tokens` cannot be claimed                                                                                                                                                     |
| MCP static headers / stdio env                                                                         | Carried directly by the MCP configuration/process startup environment                                                         | [mcp/index.ts:1423](../../apps/pixcode-cli/packages/adapters/src/mcp/index.ts#L1423); not credentials automatically expanded from the shared store                                                                                                                                                                              |
| `PIXCODE_CREDENTIAL_SECRET`                                                                            | Local encryption key material in the environment                                                                              | [credential-cipher.ts:87](../../apps/pixcode-cli/packages/adapters/src/auth/credential-cipher.ts#L87); not a business JWT                                                                                                                                                                                                       |

Model registry replacement clears old `model-provider:*` in-memory secrets, and removing a provider deletes the corresponding secret: [workspace-model-catalog.ts:245](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts#L245), [workspace-model-catalog.ts:370](../../apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts#L370). This does not equal modifying the credentials file.

### The Three CLI Issues Verified in This Round

#### CLI-1: Token Type Split on the Same PixCode Access Key

The CLI writes the ready raw OAuth access token to `oauth:zai:access_token`; Desktop has made clear that this key must store the MaaS JWT returned by `/api/auth/z/login` and normalizes it in its own polling adapter. The CLI does later obtain the MaaS JWT but uses it only inside the API Key resolver. The impact is that CLI login may overwrite the MaaS token that Desktop/official MCP/business usage consumers depend on. [auth-login.ts:166](../../apps/pixcode-cli/packages/bootstrap/src/auth-login.ts#L166), [zaiProviderAdapter.ts:307](../../packages/services/src/oauth/providers/zaiProviderAdapter.ts#L307).

This round's synthetic harness executed the real CLI login, OAuth adapter, API Key resolver, encrypted storage, and lock, injected synthetic HTTP responses, and used a parameter-recording stub as the final config writer; results: business requests used the MaaS JWT = true, the shared store stored the raw OAuth token = true, the shared store stored the MaaS JWT = false, and the final model API Key configuration succeeded = true. No real network login was performed.

The existing [auth-login.test.ts:95](../../apps/pixcode-cli/packages/bootstrap/tests/auth-login.test.ts#L95) already provides distinct OAuth token and business JWT responses, but [auth-login.test.ts:176](../../apps/pixcode-cli/packages/bootstrap/tests/auth-login.test.ts#L176) wrongly asserts the raw OAuth token lands in the shared key. A later fix should first update that regression test and the cross-Desktop consumer contract coverage.

#### CLI-2: Successful Login Does Not Wholly Replace the Old Platform Session

`savePixCodeLoginCredentials()` overwrites only four keys and clears neither the account provider access/refresh/user nor the old PixCode refresh. Under the user's "only one platform may be logged in; clear old JWTs" contract, this is a direct inconsistency after successful publication, and switching the active marker to zai alone cannot count as completed cleanup. [shared-credentials.ts:215](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L215).

#### CLI-3: CLI Logout from an Account Provider Current Session Clears Only Half

`clearPixCodeLoginCredentials()` unconditionally deletes the shared PixCode JWT while retaining active=account-provider and the entire account provider namespace. The problem is that **the global single session does not fully log out**; under the user's latest rule, the fix suggestion cannot be written as "keep the other platform's login". [shared-credentials.ts:70](../../apps/pixcode-cli/packages/adapters/src/auth/shared-credentials.ts#L70).

CLI-2/3 were executed with two independent temp files and the real shared storage source with real encryption/locking. Only the active provider and key existence were output:

| key / marker                           | After account provider -> CLI PixCode login publication | After account provider -> CLI logout |
| -------------------------------------- | ------------------------------------------------------- | ------------------------------------ |
| `oauth:active_provider`                | `zai`                                                   | `account-provider` remains           |
| `pixcodejwttoken`                      | Exists (the new value overwrote the same-named record)  | Does not exist                       |
| `oauth:account-provider:access_token`  | Exists, old session remains                             | Exists, old session remains          |
| `oauth:account-provider:refresh_token` | Exists, old session remains                             | Exists, old session remains          |
| `oauth:account-provider:user_info`     | Exists, old session remains                             | Exists, old session remains          |
| `oauth:zai:access_token`               | Exists                                                  | Does not exist                       |
| `oauth:zai:refresh_token`              | Exists, old value remains                               | Does not exist                       |
| `oauth:zai:user_info`                  | Exists                                                  | Does not exist                       |

**Confirmed problems and undecided timing are separate:** that successful publication must guarantee a consistent single-platform credential set and that logout must completely clear the current app session can already be confirmed by the rule and the run results. "Log out the old session as soon as login starts", "whether cancellation still keeps the logout", and "whether an API Key/config update failure rolls back the app login" are cleanup-timing and transaction-boundary questions that cannot be derived from the single-platform rule alone. This round does not unilaterally decide these behaviors, nor does it include third-party MCP OAuth and independent model Keys in the app login JWT cleanup set.

## Bot, Remote Connection, and Relay Credentials

Values in the tables all refer to decrypted business values. ICredentialService is a generic dictionary, and this section lists the key families defined by current producers, not a whitelist restricting historical file content.

### Bot Credentials: Same Key, Content Interpreted by Provider

| Key rule                                                 | Decrypted content                               | Source                                                                                                                    | Main consumers                                                                                  |
| -------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `bot:<botId>:credential`, provider=`telegram`            | Telegram Bot token                              | The token the user submits in the Bot credential input; usually from BotFather                                            | Telegram `getMe`, menu sync, message sending, long polling                                      |
| `bot:<botId>:credential`, provider=`feishu` / `lark`     | The Feishu/Lark app secret, not an access token | Manually entered, or the scan-registration result's `client_secret`                                                       | Exchanging the app secret for `tenant_access_token`, Feishu WebSocket and app APIs              |
| `bot:<botId>:credential`, provider=`weixin`              | Weixin iLink Bot token                          | The scan-login response's `bot_token`, compatible field `token`; the generic service also accepts manually entered values | iLink requests' `Authorization: Bearer ...` and polling                                         |
| `bot:<botId>:webhook-secret`, provider=`webhook`         | Custom webhook shared secret                    | Provided by the caller of `saveBot({ webhookSecretValue })`                                                               | Inbound callback comparison; outbound uses a custom header name, default `x-pixcode-bot-secret` |
| `bot:<botId>:webhook-secret`, provider=`feishu` / `lark` | Event callback verification token               | Provided by the caller of `saveBot({ webhookSecretValue })`                                                               | Compared with the payload's top-level `token` or `header.token`                                 |

Keys are generated by [config.ts:70](../../packages/services/src/bots/config.ts#L70) and `:74`. `botId` is trimmed in `saveBot`, and the keys have no workspace or user OAuth provider dimension; each Bot is isolated by its ID. `BotConfig` stores `credentialRef` / `webhookSecretRef`, with the real values stored separately in the credential repository. The current service accepts any existing ref, and reads and deletions follow the ref itself, so a nonstandard key name alone cannot judge a record useless ([bots.ts:96](../../packages/shared/src/bots.ts#L96), [botsService.ts:6127](../../packages/services/src/bots/botsService.ts#L6127), `:6221`).

Source evidence for origins and uses:

- Generic UI save: [BotsDialog.tsx:347](../../packages/ui/src/BotsDialog.tsx#L347); manual submission: `:816`. After scan completion the same save entry point is shared, with Feishu `appSecret` at `:438` / `:445` and Weixin `botToken` at `:564` / `:572`.
- Feishu registration returns `pollResponse.client_secret` as `appSecret`: [feishuAppRegistration.ts:164](../../packages/services/src/bots/providers/feishuAppRegistration.ts#L164). Weixin reads `bot_token` / `token` from the response: [weixinRegistration.ts:167](../../packages/services/src/bots/providers/weixinRegistration.ts#L167).
- Telegram reads the ref and puts it into `https://api.telegram.org/bot${token}/getMe`: [telegramProvider.ts:323](../../packages/services/src/bots/providers/telegramProvider.ts#L323), `:327`.
- The Feishu app secret is exchanged for a tenant access token: [feishuProvider.ts:1093](../../packages/services/src/bots/providers/feishuProvider.ts#L1093). The obtained token is placed in the module-level `accessTokenCache`, not a new `credentials.json` key (`:1105`, `:1130`).
- Weixin reads and the Authorization header: [weixinProvider.ts:97](../../packages/services/src/bots/providers/weixinProvider.ts#L97), `:105`.
- Webhook/Feishu callback validation: [botsService.ts:3273](../../packages/services/src/bots/botsService.ts#L3273), `:3284`. The Webhook outbound header: [webhookProvider.ts:211](../../packages/services/src/bots/providers/webhookProvider.ts#L211).
- The current `BotsDialog` `saveBot` wrapper passes only `credentialValue` ([BotsDialog.tsx:347](../../packages/ui/src/BotsDialog.tsx#L347)); `webhookSecretValue` is a service API support item and should not be written as if all current Bot UIs offer editing this field.

```text
User manual entry / scan registration returns a secret
            |
            v
BotsDialog -> IBotsService.saveBot
            |
            +-> non-empty credentialValue / webhookSecretValue -> trim
            |      -> credentialService.save(fixed bot key, secret)
            |      -> BotConfig stores only the ref
            |
            +-> resolveName -> normalize -> validate -> repo.writeConfig
                   -> refresh the provider runtime

provider runtime / provider adapter
    -> call credentialService.load by BotConfig.ref
    -> the decrypted value is used for third-party authentication
```

Updates and reclamation:

1. `saveBot` overwrites the same bot key with a non-empty new value; with no non-empty new value it writes nothing, retaining the BotConfig/ref passed by the caller. The order of writing the secret, resolving the name, validating, and writing config is at [botsService.ts:6127](../../packages/services/src/bots/botsService.ts#L6127), `:6140`, `:6171`, and `:6174`.
2. After saving, the Telegram, Weixin, and Feishu runtimes are refreshed; the runtime fingerprint includes the actual credential corresponding to the ref, so changing the value under the same ref is also detectable ([botsService.ts:6175](../../packages/services/src/bots/botsService.ts#L6175); `telegramChannelRuntime.ts:64`, `weixinChannelRuntime.ts:46`, and `feishuChannelRuntime.ts:51`, all in the same directory).
3. `removeBotSecret` stops the related runtimes, removes the two refs and bound identity, clears state, then deletes the credentials the refs point to; the Bot itself is retained for rebinding ([botsService.ts:6183](../../packages/services/src/bots/botsService.ts#L6183), `:6199`, `:6221`).
4. `deleteBot` deletes the configuration and state and deletes the credentials the two refs point to ([botsService.ts:6229](../../packages/services/src/bots/botsService.ts#L6229)). Ordinary disabling does not go through these two deletion entry points and therefore does not equal revoking/deleting credentials.
5. `saveConfig` directly replaces the normalized Bot configuration and refreshes the runtime, without scanning removed Bots' credentials for differential reclamation ([botsService.ts:6099](../../packages/services/src/bots/botsService.ts#L6099)). No generic orphan-credential GC traversing `bot:*` has been seen so far. Cleanup depends on callers using the dedicated deletion entry points and retaining refs.
6. The Bot main credential itself has no expiresAt/refresh token structure; after invalidation the value is provided again or the scan is redone. The Feishu short-lived tenant token's caching/re-exchange belongs to the provider memory layer and should not be counted in the persisted key list.

### Remote Connection Credentials: Isolated by Workspace Identity

| Key rule                                                 | Value                                                                  | Associated configuration field             |
| -------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------ |
| `remote-workspace:<workspaceKey>:password`               | SSH password, original value retained, no trim                         | `target.passwordCredentialKey`             |
| `remote-workspace:<workspaceKey>:private-key-passphrase` | SSH private key passphrase, original value retained                    | `target.privateKeyPassphraseCredentialKey` |
| `remote-workspace:<workspaceKey>:server-token`           | Token for connecting to a full PixCode Server, original value retained | `target.tokenCredentialKey`                |

The constructors are at [remoteWorkspaceHistory.ts:30](../../packages/ui/src/lib/remoteWorkspaceHistory.ts#L30), `:34`, and `:38`. `workspaceKey = resolvedWorkspaceIdentity?.trim() || workspacePath` (`:402`); the connection identity is derived by the unified `buildRemoteWorkspaceIdentity` (`:202`), with SSH including host, port, username, and workspace path, WSL including distro/optional user, Docker including container, and Server reusing `buildServerRemoteWorkspaceIdentity`. WSL/Docker currently have none of the password/token keys above.

The sources are the `RemoteTarget.password`, `privateKeyPassphrase`, and `token` submitted on connection/reconnection. `createRemoteTargetSnapshot` converts these plaintext values to refs and puts only non-sensitive connection parameters and refs into the persisted history ([remoteWorkspaceHistory.ts:237](../../packages/ui/src/lib/remoteWorkspaceHistory.ts#L237)). Refs from an existing snapshot of the same kind are reused, so early or custom refs may also remain valid; it cannot be forced that all refs in history can be recomputed by the current formula.

```text
Connection input RemoteTarget (password / passphrase / server token)
   -> buildRemoteWorkspaceSessionMutation
      +-> snapshot (host/path/identity + credential refs)
      +-> credentialsToSave
      +-> credentialKeysToDelete
   -> commitRemoteWorkspaceSessionMutation
      -> try deleting old keys -> write new keys -> update lastWorkspaceSession

Restore/reconnect
   -> the refs in lastWorkspaceSession.target
   -> credentialService.load
   -> createRemoteTargetFromSnapshot
   -> connectRemoteWorkspaceTarget
```

Reads and reclamation:

- The UI restores the SSH password, private key passphrase, and Server token: [reconnectRemoteWorkspaceHistoryEntry.ts:121](../../packages/ui/src/root/reconnectRemoteWorkspaceHistoryEntry.ts#L121), `:132`; after rebuilding the target it calls the connection entry point (`:136`). Bot restoration of remote SSH workspaces also reads by the refs in the settings history; see [botRemoteWorkspaceBridge.ts:115](../../packages/services/src/bots/botRemoteWorkspaceBridge.ts#L115), `:141`; that helper's explicit credential rebuild branch currently covers only SSH.
- On change, refs no longer used in the old snapshot join the deletion list; refs of entries evicted beyond the 20-entry history cap also join the deletion list ([remoteWorkspaceHistory.ts:13](../../packages/ui/src/lib/remoteWorkspaceHistory.ts#L13), `:344`, `:429`, `:440`). Saved values are at `:451`.
- The concrete persistence entry point first tries deletion, then writes new values, and finally saves settings; a deletion failure logs a warn and continues, while a write failure throws ([useRemoteWorkspaceHistory.ts:746](../../packages/ui/src/root/useRemoteWorkspaceHistory.ts#L746)). This is multiple single-key operations plus one settings write, not a cross-file transaction.
- When a remote workspace/tab is explicitly removed, the post-removal history is saved first and the referenced credentials are then deleted, with failures logged as warns ([useRemoteWorkspaceHistory.ts:1358](../../packages/ui/src/root/useRemoteWorkspaceHistory.ts#L1358), `:1382`, `:1397`). Ordinary disconnection/temporary bridge separation does not equal history removal and does not automatically delete credentials on that basis.
- There is no independent remote credential expiry/refresh protocol; updates happen when new connection inputs are saved; there is no generic GC scanning all `remote-workspace:*`.

### External Relay Pairing Credentials

The sole fixed key: `web-remote-control:external-relay:pass_hash` ([webRemoteControlRelayAuthStorageProvider.ts:4](../../packages/desktop/src/main/webRemoteControlRelayAuthStorageProvider.ts#L4)). The value is a `passHash` string; although named a hash, it is used to generate authentication proofs and is authentication material. `deviceSid` is the paired non-sensitive identity, stored in settings' `webRemoteControlExternalRelayDevice.deviceSid`, not another credential key.

Source: first registration generates a 24-byte random password, SHA-256-hashes it, and base64-encodes it as passHash; the authentication proof is `HMAC-SHA256(passHash, nonce|role|deviceSid)` with base64url output ([webRemoteControlRelayAuthProvider.ts:15](../../packages/desktop/src/main/webRemoteControlRelayAuthProvider.ts#L15)). The raw random password is not separately stored in credentials.json.

```text
Main manager.start
   -> authStorage.load
       +-> complete {deviceSid, passHash} exists: persisted auth
       +-> missing: random password -> passHash -> relay registration
   -> transport ready + registeredAuth
   -> settings writes deviceSid
   -> credentialService writes passHash

relay challenge -> generate proof with passHash
invalid persisted auth / resetPairing
   -> clear settings deviceSid + delete pass_hash
   -> re-register on next start
```

Call chain and lifecycle:

- Main injects the credential/settings services: [index.ts:931](../../packages/desktop/src/main/index.ts#L931). Startup reads and selects persisted/register: [webRemoteControlManager.ts:1327](../../packages/desktop/src/main/webRemoteControlManager.ts#L1327); saved after a new registration succeeds and is ready: `:1446`.
- `load` reads settings/deviceSid and credential/passHash together; when both are missing it returns undefined, and when only one side exists it clears first, then returns undefined ([webRemoteControlRelayAuthStorageProvider.ts:54](../../packages/desktop/src/main/webRemoteControlRelayAuthStorageProvider.ts#L54)).
- `save` patches settings first, then writes passHash (same file `:80`); `clear` clears settings first, then deletes passHash (`:44`); the public `rotate` is clear then save (`:96`). This is likewise not a two-file transaction, but load repairs single-side-missing states.
- When the manager receives invalid persisted auth it calls clear ([webRemoteControlManager.ts:1398](../../packages/desktop/src/main/webRemoteControlManager.ts#L1398)); a user resetPairing stops the old runtime, clears, then starts (`:1537`). An ordinary start reuses complete pairing material, so closing the runtime once should not be described as deleting pairing credentials.
- This key has no workspace isolation suffix and belongs to the desktop app's external relay pairing state. It is unrelated to model service OAuth tokens, Bot tokens, and Server workspace tokens.

### Ownership Boundaries Across Desktop, Mobile Web, and Remote Hosts

```text
Desktop local workspace  -------------------------> local credentialService
Desktop SSH/WSL/Docker workspace -----------------> local credentialService
Mobile /remote -> shared-host attachment ---------> the attached scope's service
                                                    |
                                     local/SSH/WSL/Docker: local credentials
                                     Server remote: the Server's own credentials
Desktop Main external relay auth ------------------> local credentialService

The server-token needed to connect to a Server:
  stored in the connecting side's remote history credentials; after the connection is established, the Server's business credentials are provided separately by the Server.
```

- The desktop base service creates the credential service at [node.ts:1213](../../packages/services/src/node.ts#L1213) and injects it into Bots (`:1919`).
- The SSH/WSL/Docker host scope explicitly retains the local settings/credential service while proxying remote files/tasks; [remoteWorkspaceServiceCollection.ts:83](../../packages/desktop/src/host/remoteWorkspaceServiceCollection.ts#L83), `:239`, `:247`, `:255`. The corresponding renderer merge covers only workspace services and retains the base credential/Bot services: [remoteWorkspaceSessionServices.ts:3](../../packages/desktop/src/renderer/src/remoteWorkspaceSessionServices.ts#L3). Bot/connection authentication must not be written to the remote machine just because the current workspace path is remote.
- Server remote is the exception: the full Server is the business-state authority, and credential/Bot services forward directly to the Server ([remoteWorkspaceServiceCollection.ts:316](../../packages/desktop/src/host/remoteWorkspaceServiceCollection.ts#L316), `:334`, `:339`; the renderer Server merge entry point in the same file is at [remoteWorkspaceSessionServices.ts:53](../../packages/desktop/src/renderer/src/remoteWorkspaceSessionServices.ts#L53)).
- Mobile Web obtains services over the protocol after establishing the bridge; see [main.tsx:1838](../../packages/web/src/main.tsx#L1838); `RemoteServiceAccess` turns the credential/Bot services into RPC proxies; see [remoteServiceAccess.ts:113](../../packages/client/src/remoteServiceAccess.ts#L113), `:134`. In the unconnected home-only state, credential load returns null ([main.tsx:1109](../../packages/web/src/main.tsx#L1109)) and no browser-side credentials.json is created.
- Mobile `/remote` attaches to the window's existing shared-host scope; the credential file's ownership matches the attachment, and no separate credential store/Agent is started for the mobile replayable stream. Desktop `desktop-continuous` and mobile `web-remote-replayable` are message-delivery boundaries, not this file's key naming rules. Current sources of truth: [task-realtime-sync.md:9](../../docs/web-remote-control/task-realtime-sync.md#L9), `:22`; [web-remote-control-task-command-queue.md:20](../../docs/web-remote-control-task-command-queue.md#L20).

### Verified Behavior and Issues Awaiting Verification

| Item                                                                    | Evidence level                                  | Observation and impact                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Webhook provider.test still reports success for a missing stored value  | Synthetic runtime reproduction executed         | Directly importing the real `createWebhookBotProvider` with Node v24, with a ref present, no webhookUrl, and load always returning null, returns `{ok:true,message:"Webhook bot is enabled for inbound callbacks."}` with 0 credential reads. Source [webhookProvider.ts:172](../../packages/services/src/bots/providers/webhookProvider.ts#L172). Only the test-connection branch was verified; the complete inbound service was not. |
| Bot callback may skip validation when the secret is missing             | Static high-confidence candidate, not fully run | [botsService.ts:3273](../../packages/services/src/bots/botsService.ts#L3273) and `:3284` reject only when expectedSecret/expectedToken is truthy and unequal; a present ref with load returning null/empty string skips that check. The previous row's provider.test reproduction cannot be treated as this row having been reproduced.                                                                                                |
| A rejected Bot save may still update credentials or leave orphans       | Static candidate, not run                       | `credentialService.save` (`botsService.ts:6127`) comes before `validateBotConfig` (`:6171`). For example, a duplicate providerUserId validation failure may come after the secret write; a complete service fixture is needed to verify and determine the fix transaction boundary.                                                                                                                                                    |
| A failed remote reconnection may overwrite existing correct credentials | Static candidate, not run                       | `remoteWorkspaceHistory.ts:404` retains the old snapshot on failed/currentEntry, but `:451` still builds credentialsToSave from the submitted target. A real connection-failure/persistence call-chain test is needed; reproduction is not claimed on this basis.                                                                                                                                                                      |

## Audit Conclusions and Verification Record

### Synthetic Runtime Evidence Obtained

| Scenario                                                                          | Result                                                                                                                               | Conclusion scope                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop PixCode → account provider, account provider → PixCode successful commits | Both directions delete the opposite platform's namespace keys; the JWT operation order is delete → save; the new JWT is retained     | Synthetic verification of the current Repo and persistOAuthSession source methods. Full legacy key cleanup was not verified, and this does not equal a real UI E2E pass                                                                 |
| CLI PixCode login                                                                 | Business requests use the exchanged MaaS JWT, but the shared access key still holds the raw OAuth token                              | CLI-1 confirmed: the shared field's write semantics are split                                                                                                                                                                           |
| CLI PixCode login from an old account provider session                            | Active becomes zai and the new JWT overwrites; the old account provider access/refresh/user and the old PixCode refresh are retained | CLI-2 confirmed: old credential cleanup is incomplete; the leftover fields cannot be directly stated as two active providers being in effect simultaneously                                                                             |
| CLI logout executed in an account provider session                                | The JWT disappears, and active=account-provider and the account provider namespace are retained                                      | CLI-3 confirmed: the session is only half cleared; the correct problem is not that an old JWT that should be kept was deleted                                                                                                           |
| Desktop cached restore encountering a standalone JWT decryption error             | Throws, and the active marker is not cleaned through the Repo's unified recovery logic                                               | The real restore method with error injection; corresponding corruption-recovery cases need to be added                                                                                                                                  |
| Desktop same-platform re-login cancelled during persistence                       | Rollback writes back the old access/profile, and the once-restored old JWT is then deleted again by the other domain's clearProvider | What is confirmed is the current rollback state inconsistency. Whether the old session should ultimately be kept or logout maintained depends on the commit/cancellation contract, and restoring the old JWT cannot directly be the fix |
| Desktop/CLI encryption environment variables containing whitespace                | Ordinary values decrypt bidirectionally; both leading/trailing-whitespace and all-whitespace cases fail bidirectionally              | Synthetic interoperability verification of the real ciphers, with no real tokens or keys                                                                                                                                                |
| Inbound-only Webhook test                                                         | Returns success with a ref present without calling loadCredential                                                                    | Only the test branch was verified; it is not presented as a secret-validation reproduction of the complete callback service                                                                                                             |

The table above used Node 24 to execute the current source or actual methods extracted from it; HTTP, config writes, or peripheral dependencies were injected as fixtures per scenario. They can prove the results of the corresponding function paths but cannot substitute for desktop, mobile, real-server, and cross-operating-system end-to-end verification.

### Boundaries Needing Further Verification or Definition

- **Login transaction timing:** click start, ready/exchange completion, credential publication, and model API key/config update are not the same moment; the final state when the user cancels or any step fails should be determined together with the commit boundary.
- **Old-session cleanup set:** legacy `auth_token/refresh_token`, orphan JWTs when active is missing, unregistered provider leftovers, the built-in Coding Plan / Start Plan credentials corresponding to the old OAuth session, and WebView copies should all be included in cleanup scenario checks ([derived cleanup implementation](../../packages/services/src/oauth/oauthProviderLogout.ts#L14)). Ordinary manually entered model API keys are not thereby included in the App login cleanup scope. The clear-old-JWT requirement cannot be implemented as emptying the whole credential file.
- **Cross-process consistency:** the file write lock already exists, but multiple independent key operations, multiple reads, and multiple OAuthService instances do not form a global login transaction. Whether batch publication/snapshot reads are needed should be decided with interleaving reproductions.
- **Bot and remote candidates:** skipping validation when a callback secret is missing, writing the secret before Bot validation fails, and still queueing new credential saves on a failed reconnection are currently static candidates; the complete call chains have not been executed.
- **MCP and App account relationship:** the MCP namespace currently has no App account/workspace dimension, and App logout does not automatically revoke MCP authorization. Whether cleanup should follow the App account is an independent design choice.
- **Local encryption migration:** the default key source and the two sides' whitespace difference must accommodate old files; the new key derivation cannot simply be changed. Plaintext compatibility and unknown encryption prefixes should also be defined with the version migration strategy.
- **Archive variants:** Desktop currently excludes credentials.json by exact filename, and the feedback fallback excludes by path substring; the actual handling of corrupt backups and temp files in the two archive paths needs separate cases, and this document does not claim all credential copies are excluded.

### Existing Test and Documentation Check Entry Points

| Coverage direction                                                         | Currently checkable test files                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generic storage encryption, concurrent writes, corrupt JSON retention      | [credentialService.test.ts](../../packages/services/test/credentialService.test.ts), [CLI auth.test.ts](../../apps/pixcode-cli/packages/adapters/tests/auth.test.ts)                                                             |
| Desktop login platform switching, expiry/corruption recovery, cancellation | [oauthService.test.ts](../../packages/services/test/oauthService.test.ts)                                                                                                                                                        |
| CLI login exchange and field persistence                                   | [auth-login.test.ts](../../apps/pixcode-cli/packages/bootstrap/tests/auth-login.test.ts); the assertion that the raw OAuth token lands in the shared key needs correction with the contract                                      |
| MCP OAuth, cross-process authorization/refresh                             | [mcp-oauth-refresh.test.ts](../../apps/pixcode-cli/packages/adapters/tests/mcp-oauth-refresh.test.ts), [mcp-oauth-cross-process.e2e.test.ts](../../apps/pixcode-cli/packages/adapters/tests/mcp-oauth-cross-process.e2e.test.ts) |
| Official MCP identity selection                                            | [officialMcpCredentials.test.ts](../../packages/services/test/officialMcpCredentials.test.ts)                                                                                                                                    |
| Browser independent login storage                                          | [browserOAuthCredentialRepo.test.ts](../../packages/web/test/browserOAuthCredentialRepo.test.ts)                                                                                                                                 |
| Desktop interaction regression entry point                                 | [desktop-auth-config-e2e-cases.md](../testing/desktop-auth-config-e2e-cases.md); when login interaction actually changes, corresponding E2E must be added, not only private-method coverage                                      |

Existing documentation cannot replace current code facts: for example, the [OAuth implementation notes](../oauth/oauth-multi-provider-implementation.md) still contain old descriptions of the PixCode token source and conversion timing, and [CLI auth-login](../../apps/pixcode-cli/docs/design/v2/auth-login.md) records the current CLI raw OAuth token persistence, inconsistent with Desktop's same-file consumption contract. Later changes should unify these specs and tests, avoiding keeping contradictory conventions after fixing code alone.

This change only adds the review document and implements no fix. The baseline freshness check passed; `pnpm typecheck` and `pnpm lint` were executed, but the current worktree has no node_modules, so they could not run due to missing tsc / oxlint respectively. No claim is made that Vitest, Desktop E2E, mobile remote-control E2E, or Windows/Linux regression passed.
