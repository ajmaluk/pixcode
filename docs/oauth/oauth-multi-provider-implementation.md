# OAuth Multi-Provisional Implementation Note (Desktop)

Update: 2026-04-03

## 1. Scope of the present landing

This time, the structure is reordered on the Disktop OAuth Multi-Provision, with the aim of expanding the provider equivalent, grouping it in line with the provider configuration, and no longer writing a special case logic of provider at the public entrance.

## 2. Core changes

### 2.1 Shared only retains the type of field

`packages/shared/src/oauth.ts` Only OAuth field type and provider id are retained now `account-provider`,`zai`) Do not set the default endpoint configuration.

### 2.2 Provider Configure Sediment

Yes. `packages/services/src/oauth/providers/` Add a new provider configuration module:

- `account-providerProviderConfig.ts`
- `zaiProviderConfig.ts`
- `configUtils.ts`

Each provider maintains its own default configuration and environmental variable map; `runtimeConfig.ts` Only aggregate.

### 2.3 Runtime Configuration Responsibilities Restricted

`packages/services/src/oauth/runtimeConfig.ts` It is now only responsible for:

1. Definitions `OAuthProviderRuntimeConfig` / `OAuthRuntimeConfig`
2. Runtime config

no longer load account provider/PixCode .

### 2.4 Decontamination of global Legacy formulae by documentary storage

`packages/services/src/oauth/repo/oauthCredentialRepo.ts` Only handle namespaced key:

- `oauth:<provider>:access_token`
- `oauth:<provider>:refresh_token`
- `oauth:<provider>:user_info`
- `oauth:active_provider`

No more going through the world. `LEGACY_PROVIDER_ID` Extrapolate or relocate a certain provider.

account provider `oauth:account-provider:user_info` Current Save Normalize File, by `rawProfile.pixcodeProfileSchemaVersion = 2` Tag has been pressed `customerName -> nickName -> "user"` Display name priority generation. Start `restoreCachedSession()` , if it is detected that the old cache is missing the version tag or version is less than 2, the local cache display will be returned immediately, and an access token will be used in the backstage to name a space best-effort usedrinfo refreshed; Cache above 2 is considered to be a future version of data, not requested, not rewrited, not downgraded. Write back schema version 2 after success with the new display name. 401/403, missing token, or hit `unknown/User` Sentry profile continues to keep the old cache display field and writes about schema version 2, avoiding the subsequent start-up of each time to trigger a failed migration. Timeout, Offline or 5xx such temporary failures are written only `rawProfile.pixcodeProfileMigrationRetryAfter` Do not write schema version 2; After the exit window, you can try to move again. Backstage migration writing must be fixed to `oauth:account-provider:user_info`, and confirm before saving that the current active processer and account processer caches remain the old status captured on startup; User logout, cut to PixCode The old migration must expire when you re-enter account program.

### 2.5 account program fallback remove

account program no longer built-in history Unvisible Configuration `PIXCODE_OAUTH_APP_SECRET` Run-time configuration maintained `undefined`. Current program callback only passed pixcode OAuth token road consumption is one-off code.

### 2.6 Outlook callback

Disktop Ooth Unique `pixcode://oauth/callback`:

- PixCode Default `redirectUri` From `zcode://zai-auth/callback` Concentrate as `pixcode://oauth/callback`
- maintain program `pixcode://oauth/callback`
- Disktop Main process is no longer recognized `zcode://zai-auth/callback` / `zcode://account-provider-auth/callback`
- `PixCode_OAUTH_REDIRECT_URI` / `BIGMODEL_OAUTH_REDIRECT_URI` And legacy redirect URI Override removed

Provider Attribution is not dependent on callback host, but is registered at the launch of login `state` The binding relationship is decided.

## 3. Run-time configuration description (Host Access)

anaccount variable environment variable:

- `BIGMODEL_OAUTH_ENABLED`
- `BIGMODEL_OAUTH_AUTHORIZE_URL`
- `BIGMODEL_OAUTH_TOKEN_URL`
- `BIGMODEL_OAUTH_USERINFO_URL`
- `BIGMODEL_OAUTH_APP_ID`
- `PIXCODE_OAUTH_APP_SECRET`

PixCode Environmental variables:

- `PixCode_OAUTH_ENABLED`
- `PixCode_OAUTH_AUTHORIZE_URL`
- `PixCode_OAUTH_TOKEN_URL`
- `PixCode_OAUTH_USERINFO_URL`
- `PixCode_OAUTH_CLIENT_ID`(compatibility) `PixCode_OAUTH_APP_ID`)
- `PixCode_BUSINESS_BASE_URL`: by birth `POST /api/auth/z/login`, for putting PixCode Open access token for business; Test Environment As `https://api.z.ai`
- `PixCode_BUSINESS_LOGIN_URL`: complete business token exchange URL Override, priority above `PixCode_BUSINESS_BASE_URL`

PixCode Default login link switched to backend JWT Token exchange, authorized access and operations token exchange entrance by `PIXCODE_ENV=test|production` Organisation

- Mandated Page: By `PixCode_<ENV>_OAUTH_ORIGIN` Absent. `/api/oauth/authorize`, production default is `https://chat.z.ai/api/oauth/authorize`
- Token Exchange: By `PIXCODE_<ENV>_BASE_URL` Absent. `/api/v1/oauth/token`
- Desktopend requester: `{ code, redirect_uri, state }`
- Locally Saved `oauth:zai:access_token` It's the back end. `data.token`

## 4. PixCode Backend JWT Login links (incremental)

PixCode OAuth login no longer requests three parties directly from the desktop end PixCode Token interface. Desktopend only opens authorized pages, receives them `pixcode://oauth/callback` ♪ Deep link ♪ `code`,`redirect_uri`,`state` To Backend `https://pixcode.uthakkan.in/api/v1/oauth/token`.

Backend Completed z.ai Token exchange, userrinfo pull, user creation and JWT Issued. Client is responding. `data.token` Save as `oauth:zai:access_token` Take it. `data.user` Map to `oauth:zai:user_info`♪ And put `oauth:active_provider` Set As `zai`.

## 5. Validation results

Implemented:

- `pnpm vitest run packages/services/test/oauthService.test.ts`
- `pnpm typecheck`
- `pnpm lint`

Result: Adopted.

## 6. Auto Decryption (Incremental) based on certificate for OAuth

In order to avoid the explicit drop of the disk, the following transparent decryption is added to the certificate service:

- Entry: `packages/services/src/credential/credentialService.ts`
- Decrypt: `packages/services/src/credential/providers/credentialCipherProvider.ts`
- Secret format: `enc:v1:<iv>.<authTag>.<cipherText>`(AES-256-GCM)

Statement of conduct:

1. `credentialService.save` Write automatically after encrypting `~/.pixcode/v2/credentials.json`
2. `credentialService.load` Automatically decrypt and return to specified top level operations
3. Historical specified value (none) `enc:v1:` Prefix) keep readable to avoid failure of login after upgrade

Key description:

- Prioritize the use of environmental variables `PIXCODE_CREDENTIAL_SECRET`
- When not configured, generate fallback key (for minimum available encryption in local/remote mode) using the context of this machine

Test:

- `packages/services/test/credentialService.test.ts`
  - Validation of writing disk not specified
  - Validate read to automatically decrypt
  - Verify history explicitly compatible

## 7. Commencing login-state restoration (incremental)

In order to avoid a local file value only for start-up, the login status is reduced to `oauthService.restoreSession()`:

- Interface: `packages/services/src/oauth/oauth.ts`
- Achieved: `packages/services/src/oauth/oauthService.ts`
- UI Call Entry: `packages/ui/src/Root.tsx`

Behavioural change:

1. Start recovery no longer read directly at UI token/user_info
2. `restoreSession` Access token calls for active programr `fetchUserInfo` Validation of authenticity
3. If returned without authorization (401/403), immediately execute logout process and clean local login status

Account program compatible migration:

- legacy `auth_token` / `refresh_token` Read logic sink to projecter directory(s)`account-providerProviderAdapter.ts`)
- Automatically return to the namespace after compatibility. `oauth:account-provider:access_token` / `oauth:account-provider:refresh_token`

Test:

- `packages/services/test/oauthService.test.ts`
  - Starting validation successfully restores session
  - Account programr lgacy token recoverable and moveable
  - Start verification, 401 triggers exit and cleans up the evidence.

## 8. OAuth pre-supplied model supplier complete (PixCode)

It's all done. PixCode Synchronization of the preset model supplier in the OAuth `z-work` Medium `getPixCodeApiKey` to take the key logic:

1. Use `oauth:zai:access_token` Rotation `POST https://api.z.ai/api/auth/z/login` Switch. PixCode Operations token
2. Use business token transfers `GET /api/biz/customer/getCustomerInfo` Select Default Body/Project
3. Rotation `GET /api_keys` Find `pixcode-api-key`, does not exist `POST /api_keys` Create
4. Rotation `GET /api_keys/copy/{apiKey}` Access `secretKey`
5. Writing preset program `apiKey` Yes. `apiKey.secretKey`

Achieved and tested:

- Achieved: `packages/services/src/model-provider/repo/oauthPresetProviderRepo.ts`
- Test: `packages/services/test/modelProviderService.test.ts`
  - `will OAuth of PixCode Supplier configuration is synchronized into a preset model supplier`
  - `PixCode exchange service token Preset model provider is not written on failure`
  - `PixCode Pull plaintext key Preset model provider is not written on failure`

Compatibility strategy:

- account processer maintains the fallback behaviour `copy` Missing `secretKey` You can go back naked now.
- PixCode Strict requirements `secretKey`, avoid the uncut nudity API key
