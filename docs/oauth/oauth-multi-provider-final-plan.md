# OAuth Multi-Provisional Final Rehabilitation Program (Final)

Document status: updated with 2026-07-16 Outlook callback decision. Current Disktop Outlook only supports a unified echo `pixcode://oauth/callback`, no more support provider-specific callback host.

Associated documents:

- `docs/superpowers/specs/2026-03-31-account-provider-oauth-login-design.md`(Current online account program)

## Scope and boundaries

- This round of the programme covers only **Desktop (Electron)**.
- Web Oouth is not within the scope of this round, and the design and realization are delayed.

## Background

The current branch has already completed account processer OAuth login loop, which is available for " single provider login ". But if you want to access more OAuth providers later (e.g. GitHub, Google, Enterprise) SSO) Existing results remain on the service interface, the deep link route, namespace based on documented storage, and the UI model.

This document gives the final target structure and a phased landing path, with the goal of upgrading the OAuth capability to a " plug-inable, multi-provider, sustainable evolution " without disrupting the existing access experience.

## 2. Status issue (based on current code)

1. OAuth configuration and binding attachment protocol details: `authCode` Parameters, `tokenByAuthCode` Exchanges compacts, user-specific information fields.
2. History program used in the single supply phase provider-specific deep link; It's now unified. `pixcode://oauth/callback`.
3. `IOAuthService` No provider dimension, the caller cannot express "which provider I want to launch the login."
4. The future multi-provider will cover each other token and user information by the fact that the key does not divide provider namespaces.
5. The UI file and interactive model is a " single button program login ", no protocol list/policy extension point.
6. There is currently no clear login policy (no action is defined that is different from quick and continuous clicks on windows).

## 3. Final objectives

### 3.1 Capacity objectives

1. The same OAuth main process can be accessed by multiple providers (Provider Adapter can be inserted.
2. Each provider independently manages the state, token, utrinfo and error management without contamination.
3. The UI layer can display the provider portal from the configuration driver and open/downline as required.
4. Compatibility of existing account processer login data with login entry, smooth migration.

### 3.2 Product strategy (specifically bound)

1. ** Single active projecter**: only one at the same time `active_provider`.
2. Update after successful login of new provider `active_provider` For a new provider (old provider token can be kept or cleaned according to strategy; see Service policy).
3. ** Single window sheet pending**: the same window allows only one pending OAuth process; Automatically cancels old pending when initiating new login.

### 3.3 Structured objectives (following layers)

Maintain one-way dependence in the OAuth domain:

`Types -> Config -> Repo -> Service -> Runtime -> UI`

Cross-focus (authentication) unified through the Providers entrance, not allowed UI/The business layer bypasses the Providers directly collating third-party OAuth protocol details.

## 4. Objective structural design

### 4.1 Types Layer

Yes. `packages/shared` Add OAuth field type:

- `OAuthProviderId`(if `"account-provider" | "github" | ...`)
- `OAuthStartRequest` / `OAuthStartResponse`
- `OAuthCallbackParams`(Consolidated) `code/state/...`)
- `OAuthTokenSet`
- `OAuthUserProfile`
- `OAuthProviderMeta`
- `OAuthLogoutScope`(`"active" | "all"`)

Principle: The type expresses only the syntax of the common domain and does not include a specific manufacturer field name.

### 4.2 Config Layer

- Only the public configuration (authorize address, redirect template, display name, enable, sort, etc.) is maintained.
- `clientSecret` Sensitive fields such as private exchange parameters are not included `packages/shared` or renderer visible path.
- Sensitive configuration is injected by the host process while running.

Desktop is bound for the current round:

1. Development environment: use of local `.env.local`(Done) `gitignore` Injecting into the host process.
2. Packing environment: The operating environment variable is injected through the construction of a pipe and is not written in the source warehouse.
3. Risk label: If a third-party interface requires the client to carry `appSecret`, is a high risk at the protocol level and must be clearly " reversible " in the document.
4. Recommended direction: Exchange token for the medium and long term to sink to the controlled backend, Desktop only holds a short-term authorization code.

### 4.3 Providers Layer (core)

Recommendations of the directory: `packages/services/src/oauth/providers/`.

Defines the provider adapter interface (indicator):

```ts
interface OAuthProviderContext {
  providerId: OAuthProviderId;
  redirectUri: string;
  state: string;
  now: () => number;
}

interface OAuthProviderAdapter {
  providerId: OAuthProviderId;
  parseCallbackParams(url: string): OAuthCallbackParams; // Required: adapt to differences such as authCode/code
  buildAuthorizeUrl(ctx: OAuthProviderContext): string;
  exchangeToken(params: OAuthCallbackParams, ctx: OAuthProviderContext): Promise<OAuthTokenSet>;
  fetchUserInfo?(tokenSet: OAuthTokenSet, ctx: OAuthProviderContext): Promise<OAuthUserProfile>;
  refreshToken?(tokenSet: OAuthTokenSet, ctx: OAuthProviderContext): Promise<OAuthTokenSet>;
  normalizeError(error: unknown): Error;
}
```

Binding: Adapter only handles protocol differences and does not operate directly `credentialService`.......................................

### 4.4 Repo Layer

Recommendations of the directory: `packages/services/src/oauth/repo/`.

Unified key namespace:

- `oauth:<provider>:access_token`
- `oauth:<provider>:refresh_token`
- `oauth:<provider>:user_info`
- `oauth:active_provider`

The old key migration is based on ** lazy migration** (avoid full migration competition during start-up):

1. Read new key first.
2. Fallback when new key is missing `auth_token` / `refresh_token` / `user_info`).
3. Write a new key as soon as the old value is read.
4. Delete old key after writing successfully.

### 4.5 Service Layer

`IOAuthService` Upgrade to provider-aware(indicators):

```ts
interface IOAuthService {
  getProviders(): Promise<OAuthProviderMeta[]>;
  getActiveProvider(): Promise<OAuthProviderId | null>;
  startOAuth(provider: OAuthProviderId): Promise<{ authorizeUrl: string; state: string }>;
  handleCallback(url: string): Promise<UserInfo>;
  refreshToken(provider?: OAuthProviderId): Promise<void>;
  logout(provider?: OAuthProviderId): Promise<void>; // Exit active provider if not passed
  logoutAll(): Promise<void>;
  cancelPending(provider?: OAuthProviderId): Promise<void>;
}
```

Status structure:

- `state -> { provider, createdAt, timeout, sourceWindowId? }`

Concurrent strategy:

1. `startOAuth` If there's a time, sending, first `cancelPending()` Create a new state.
2. Preventing parallel window and login leads to a lack of clarity about back-to-back attribution.

Logout strategy:

1. Default `logout()`: Quit only current `active_provider`.
2. `logout(provider)`: Quit specifying the program (compatible with future "nonactive precleaning" scene).
3. `logoutAll()`: Clean up all provider documents.
4. ♪ When ♪ `active_provider` After logging out, empty or strategically transposed to the nearest valid provider (the clearest behaviour in this round of recommendations).

### 4.6 Runtume / Platform Layer

Desktopmain deep link unites the route into a single entry:

- Current path: `pixcode://oauth/callback?...`
- Removed old path: `zcode://account-provider-auth/callback?...`
- Removed old path: `zcode://zai-auth/callback?...`

Repression strategy:

1. When the new client initiates Outlook, use it regardless of projecter `pixcode://oauth/callback` As `redirect_uri`.
2. Desktop process only recognizes `oauth` Most, drafter attribution is not extrapolated from callback host.
3. Redirect the route still by `state` An authoritative index; Renderer side `OAuthService` Finds the programr for initiating login by sending state.
4. Not provided anymore `PixCode_OAUTH_REDIRECT_URI` / `BIGMODEL_OAUTH_REDIRECT_URI` And legacy redirect URI Environmental variables cover capacity and avoid re-outputing the old callback.

`registerOAuthState` Attached provider (optional), ultimately still `state` The authoritative index.

### 4.7 UI Layer

- `useOAuth` was replaced by `startLogin(provider)`.
- LoginDialog upgrades from a " single button " to a " list driver ".
- i18n script changed to a generic template + profile display, remove the hard-coding program.
- Default to keep an account program top to keep the current user path unchanged.

## 5. Phased implementation plan

### Stage 0: Safety and stop bleeding (must be done first)

1. Remove hard-coding sensitive information from code (particularly) `clientSecret`).
2. Completed key rotation.
3. Add secret scan to CI pre-commit + pipeline).
4. Add the Client secret risk file to alert and pre-publishing check.

** exit criteria**: warehouse is not explicitly secret; New builder login through running-time configuration; The risk statement is clear.

### Stage 1: Service-level abstraction (no change in UI behaviour)

1. Introduction Provider Adapter `parseCallbackParams`).
2. Clear `OAuthProviderContext`.
3. Introduction `repo/` Layer and finish the program namespace key.
4. Yes. `repo/` Layer-Sync Down Old Key ** Lazy Migration** (Fallback Old Key when New Key failed and Delete Old Key when New Key failed).
5. `IOAuthService` Add provider, logout, active provider capability.
6. Keep UI still displays only an account process (in-house done abstract).

** exit criteria**: account program does not go back, add new programr only add an adapter + config.

### Stage 2: Deep link common route + transition compatibility

1. Main process supports old and new path dual route.
2. Finish redirect URI Switching process (customer-to-service).
3. Complete cold start/multi-window route testing.

**The exit criteria**: any provider call can be the correct route; account programr migration is uninterrupted.

### Stage 3: UI and i18n extension

1. Login window provider list.
2. The file was changed from an account program to a common key.
3. Downground "single active provider" interactive text (e.g. login replacement hint).

** Exit criteria**: The same UI can initiate multiple provider login without hard-coded branding.

### Phase 4: Compatibility and closure

1. Finishing old key clean-up (the sloth migration has landed in phase 1).
2. Complete e2e: Multiple providers, cancellations, state expired, callback abnormals, window closings, etc.
3. Full Return: Desktop Multiplatform (Desktop)macOS, Windows, Linux).

** exit criteria**: through typecheck, lint, single and core e2e; Old users can move without feeling guilty.

## 6. Test strategy

1. Provider Adapter Contract Test: Introduction `MockProviderAdapter`, all providers share the same set of contract examples.
2. adapter fixure test: every provider adds fixture only (authorization) URL Parameters, Callback Samples, token/userinfo Respond to a sample).
3. Service Test:
   - Multiple provider isolation
   - Single pending and protection
   - `active_provider` Switch
   - `logout()` / `logout(provider)` / `logoutAll()` Behaviour
   - Lazy Migration Process
4. Desktop integration test: Deep link cold start/thermal start, multi-window router, old and new path compatible.
5. Return test: Only account program is enabled with behaviour consistent with the current version.

## 7. Risks and responses

1. **Risk: ** policyr contract is very different (parameter name, token format, userinfo interface).
   ** Response:** Forced isolation through the Adapter layer, Service only normalized consumption.
2. **Risk:** Client saves or uses `clientSecret` There is a risk of reverse extraction.
   ** Response:** Run-time injection + key rotation + clear risk alert; Move to service-end exchange in the medium to long term.
3. **Risk:** Old evidence covered or lost.
   ** Response: ** policyr name space key + lazy migration + atoms written and older key deleted.
4. **Risk:** Deep link resulted in loss of recall due to different OS behavioral differences.
   ** Response:** Keep single case locks, cold start caches, dedicated platforms e2e and keep old and new path transitions compatible.
5. **Risk: ** Combined login leads to a state of disorder.
   ** Respond:** Single window sheet pending, launch new login first cancel old process.

## 8. Order of recommended landing (implementation of recommendations)

1. Phase 0 (Security)
2. Phase 1 (service abstraction)
3. Stage 2 (deep link universalization)
4. Phase 3 (UI Extension)
5. Phase 4 (compatibility and closure)

This sequence can be kept "publicable" at every stage and reduce the risk of one-time major changes.

---

Update: 2026-04-01
