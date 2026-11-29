# Web Remote Page Login Validation Design

> Already [Web Remote Control Relay V2 Spec](../../issues/web-remote-control-relay-v2/01-relay-v2-login-pairing.md) Replaced. The following are historical designs; Current login portal, 2D code and device selection to [Relay V2](../../web-remote-control/relay-v2-pairing.md) Yes.

> This paper only applies to OAuth-gated `/web-remote` Login process. `remoteControlToken` / `relayOrigin` It's old. `/web-remote` Description of conduct, not applicable to new `/remote` QR route; New route Use External Replay `sid/hash/t/mid/name/app_version`♪ And don't put `sid` or `hash` Write to Outlook state.

## Background

Current Web Remote Control Pages (Performance)`packages/web`) Opens without any identity check to access the task and chat window. When a mobile phone ends access to a remote control page, you need to share the same user identity with the desktop to use the product function properly.

Target for this change: introduce desktop-specific in the Web remote control page PixCode Outlook login process, only PixCode - No other login.

## Key constraints

| Binding Item                 | Annotations                                                                                                                                                                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deployment of domain names   | `https://pixcode.uthakkan.in`(Done already) PixCode In the White List)                                                                                                                                                                                                                  |
| OAuth Provider               | PixCode(`chat.z.ai/auth`),** do not take the desktopend deep-link `pixcode://`**                                                                                                                                                                                                        |
| Token Storage                | Web `localStorage`, the core key is aligned to the desktop: `pixcodejwttoken`,`oauth:zai:access_token`,`oauth:zai:user_info`,`oauth:active_provider`                                                                                                                                    |
| Production-state homogeneity | Remote control page deployed in `pixcode.uthakkan.in` Down, call. `pixcode.uthakkan.in/api/v1/oauth/token` Co-source, None CORS Problem                                                                                                                                                 |
| Development State            | I'm going to use the environment variable to inject local origin. PixCode Back to the production domain and forward to the LAN IP; Local token exchange must take Vite process or backend CORS White list. No assumption of local Vite Origin natural possession. `/api/v1/oauth/token` |

## Scope of the period and the United Nations border

Only the following capabilities have been achieved at the front end of the period:

1. Displays the login page when the web remote control page is not posted.
2. Start PixCode Outlook login.
3. Processing PixCode OAuth callback.
4. Returning Backend `pixcodejwttoken` and PixCode OAuth related storage writing `localStorage`.

Back-end colleagues will complete the following capabilities, and this design will only reserve the alignment boundary and will not be achieved in the current period:

1. Yeah. `pixcodejwttoken` Get a list of devices/distant access points that can be connected to the current account number.
2. A real remote-control connection is created after the device is selected.
3. Relay / sserver side pair `pixcodejwttoken` The rights of assurance are bound by the session.

Therefore, at the front end of the period, `localStorage` Access to the gate is restricted to the UI entrance, which is not priced for full service knowledge. Press the drop point after login success URL Diversion:

1. Current URL The tape. `remoteControlToken`: Retain old remote link capability and return to the original when login is successful URL Keep using it. `remoteControlToken` / `relayOrigin` Go to the existing play Bootstream.
2. Current URL No, I don't. `remoteControlToken`: Not directly connected during the period `/ws`, pre-rendering is entered on the space page; After the backend device list interface is completed, replace it with " Call the device list interface User select device Create remote connections".

### Existing `remoteControlToken` / `relayOrigin` Annotations

There is already a link in the current code for "The Desktop Side Generates Remotely Controled Links"

- `remoteControlToken`: relay is a one-time session token generated by a Web remote-controlled session. Web End will use it to ask. `/api/remote-control/bootstrap/:token`Got it. `wsUrl`, workspace information, initial task information, then connect `/ws/remote-control/:token`.
- `relayOrigin`: relay service origin. Web page may be deployed in `pixcode.uthakkan.in`, but relay can be another service; Therefore, the Web end needs to be used `relayOrigin` Spell bottstream, workspace list, workspace switch, platform program replay API Address. Use default when not passed `window.location.origin`.

These two parameters are currently entry parameters for direct and remote control session, not PixCode Login JWT Nor does it represent the identity of the user. They still need to be retained after login: if the user opens the tape `remoteControlToken` The old remote control link, Oouth, must be able to get the originals when it jumps back. `remoteControlToken` / `relayOrigin`, otherwise the old link will lose the play session to connect.

After the completion of the subsequent backend list interface, the new " Login and Select Devices" process can not be relied upon URL Preset `remoteControlToken`, instead press the backend `pixcodejwttoken` Returns the connectable device. This does not, however, affect the compatibility of the old link parameters with the current period.

## Data stream

### Production mode (standard path)

```
User visits https://pixcode.uthakkan.in/web-remote?remoteControlToken=xxx&relayOrigin=https%3A%2F%2Frelay.example
   ↓ Detecting incomplete cache sessions
Full screen login page
   ↓ Click "Log in with PixCode"
Jump to https://chat.z.ai/api/oauth/authorize
  ?redirect_uri=https%3A%2F%2Fpixcode.uthakkan.in%2Fweb-remote%2Fcallback
  &response_type=code
  &client_id=xxx
  &state=<base64url({nonce, app_return_to: "https://pixcode.uthakkan.in/web-remote?remoteControlToken=xxx&relayOrigin=..."})>
   ↓ User agrees on PixCode authorization page
Return to https://pixcode.uthakkan.in/web-remote/callback?code=xxx&state=yyy
   ↓ Detect return_to does not exist or is equal to self.origin, directly replace token
POST https://pixcode.uthakkan.in/api/v1/oauth/token
  {code, redirect_uri, state}
   ↓
Return {code: 0, data: {token: "eyJ...", zai: {access_token: "zai_..."}, user: {...}}}
   ↓ Save localStorage['pixcodejwttoken'] = "eyJ..."
   ↓ Save localStorage['oauth:zai:access_token'] = "zai_..."
   ↓ Store localStorage['oauth:zai:user_info'] = data.user original structure, and map it to UserInfo when restoring the display state
   ↓ Save localStorage['oauth:active_provider'] = "zai"
   ↓ replace to app_return_to, keep remoteControlToken / relayOrigin
Full screen login page → continue existing remoteControlToken relay bootstrap
```

### Development State (D)`return_to` Forward Path)

```
Start locally on the developer's computer: VITE_DEV_ORIGIN=http://192.168.x.x:5173 pnpm dev
Mobile browser access: http://192.168.x.x:5173/web-remote?remoteControlToken=xxx&relayOrigin=...
   ↓ Detecting incomplete cache sessions
Full screen login page
   ↓ Click "Log in with PixCode"
Jump to https://chat.z.ai/api/oauth/authorize
  ?redirect_uri=https%3A%2F%2Fpixcode.uthakkan.in%2Fweb-remote%2Fcallback
  &state=<base64url({
    nonce,
    return_to: "http://192.168.x.x:5173/web-remote/callback",
    app_return_to: "http://192.168.x.x:5173/web-remote?remoteControlToken=xxx&relayOrigin=..."
  })>
   ↓ User agrees on PixCode authorization page
Return to https://pixcode.uthakkan.in/web-remote/callback?code=xxx&state=yyy
   ↓ Solve state, detect return_to exists and ≠ self.origin
   ↓ The production transfer page does not verify the local nonce or change the token, but is only responsible for whitelist verification and forwarding.
302 Location: http://192.168.x.x:5173/web-remote/callback?code=xxx&state=yyy
   ↓ Mobile browser access LAN IP
http://192.168.x.x:5173/web-remote/callback?code=xxx&state=yyy
   ↓ Final local page verification nonce
   ↓ Change token through Vite proxy or backend CORS whitelist POST https://pixcode.uthakkan.in/api/v1/oauth/token
Store in localStorage → replace to app_return_to, retain remoteControlToken / relayOrigin
```

## `state` Structure design

### Encoder Format

`state = base64url(JSON.stringify(payload))`

`base64url` We must use a unified codec, not allow direct. `atob(state)`. The reason is that the Oouth state will appear in URL query, code need to put `+`,`/`,`=` Convert URL (a) The form of security; It is also necessary to replace the padding when returning to mediation.

### Payload Structure

```typescript
interface OAuthStatePayload {
  /** Anti-CSRF random number, compared with sessionStorage['oauth_pending_nonce'] */
  nonce: string;
  /**
   * Optional. The complete URL of the business page returned after successful login.
   * Used to retain query parameters such as remoteControlToken / relayOrigin on the old remote control link.
   */
  app_return_to?: string;
  /**
   * Optional. Only development mode injects local callback URL.
   * There is no injection in the production state; the token is directly replaced on the production callback page.
   */
  return_to?: string;
}
```

### `app_return_to` Verify

`app_return_to` To restore the original business page after login is completed, which must be used URL API Validation, no direct jump:

1. State of production: `app_return_to.origin === "https://pixcode.uthakkan.in"`, and pathname can only be `/web-remote` or `/web-remote/`
2. Development State: `app_return_to.origin` It must be equal to the local origin that initiates the login; If it exists at the same time. `return_to`, and must `return_to` Same as origin
3. Allow only query parameters for business needs, which currently include at least `remoteControlToken`,`relayOrigin`; Other parameters that need to be included prominently in the allowed list if they need to follow up
4. Backup when validation failed `/web-remote`, do not jump to any outside URL

> `remoteControlToken` / `relayOrigin` Dependency on reservations `app_return_to`. If the Outlook launch does not complete the current URL Write state, the old remote link will be lost to connect after login.

### `return_to` White List Verify

Production transit page unsolved `return_to` Thereafter, the transmission shall be carried out only if all of the following conditions are met:

1. `return_to` Existence
2. `return_to` We have to get through first. `new URL(return_to)` Parsing URL Object
3. `returnToUrl.origin !== window.location.origin`(Target origin is not the current callback page origin)
4. `return_to` Matching the private segment rule: `/^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/`
5. `return_to` Pathname must be `/web-remote/callback`
6. The current construction or deployment environment allows for the development of a state of transition. (b) The default closure of the online formal production build; If I have to... `https://pixcode.uthakkan.in` Carrying out local development transit, requiring additional back-end signatures or dedicated testing deployment, and not accepting random unsigned private networks in open production environments `return_to`

Unsatisfactory does not execute cross-orgin forwarding, and continues with the current callback page: if the current page is a locally developed callback because `returnToUrl.origin === window.location.origin`, must enter the nonce checksum branch token exchange, and can no longer return to yourself; If the current page is produced callback and no valid dev `return_to`, the token exchange process is followed by a normal return in the production mode.

Production transit pages only `return_to` White list checksum 302 forward, not read local `sessionStorage`, do not execute token exchange. Eventually, when you return to the local development page, you can read yourself from the local page. `sessionStorage['oauth_pending_nonce']` Do the nonce check.

### CSRF Protection

Before initiating login:

```js
const nonce = crypto.randomUUID();
sessionStorage.setItem("oauth_pending_nonce", nonce);
```

Revert Page Out `state` After:

```js
function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return atob(padded);
}

const payload = JSON.parse(decodeBase64Url(state));
const returnToUrl = parseOptionalUrl(payload.return_to);
if (
  returnToUrl &&
  returnToUrl.origin !== window.location.origin &&
  isTrustedDevReturnTo(returnToUrl)
) {
  // Development production transfer page: only whitelist verification and forwarding are performed, local nonce is not verified.
  // buildReturnToCallbackUrl can only forward to /web-remote/callback via whitelist, and preserve code/error/state.
  location.replace(buildReturnToCallbackUrl(returnToUrl.toString(), { code, error, state }));
  return;
}

// If return_to has the same origin as the current page, it means that the final local callback has been returned;
// Continue to perform nonce verification and token exchange to avoid local callback replace itself.
if (payload.nonce !== sessionStorage.getItem("oauth_pending_nonce")) {
  throw new Error("OAuth CSRF detection failed");
}
sessionStorage.removeItem("oauth_pending_nonce");

// After token exchange and persistence are successful, jump back to the restricted business URL.
location.replace(resolveSafeAppReturnTo(payload.app_return_to) ?? "/web-remote");
```

> Note:`sessionStorage` Do not cross origin share. The development-state launch page is `http://192.168.x.x:5173`♪ The production page is ♪ `https://pixcode.uthakkan.in` We can't share the two. `sessionStorage`; So the nonce verification can only take place after the final return to the local origin.

## New Document

Add auth code by `Providers → Repo → Service → Runtime/App Wiring` Split, avoid writing authentication cross-references directly `main.tsx`.`packages/web` It's the Web Run-time Entry. Allows the browser runtime/repo Suitability; PixCode Details of the protocol are still in the protocol module and the business layout is exposed by service.

### `packages/web/src/auth/oauthStateCodec.ts`

Pure function module, responsible `state` The code is decoded and verified:

- `buildOAuthState(payload: OAuthStatePayload): string`
- `parseOAuthState(state: string): OAuthStatePayload | null`
- `decodeBase64Url(value: string): string`
- `encodeBase64Url(value: string): string`
- `parseOptionalUrl(value?: string): URL | null`
- `isTrustedDevReturnTo(url: URL): boolean`
- `resolveSafeAppReturnTo(value?: string): string | null`
- `buildReturnToCallbackUrl(returnTo: string, params: { code?: string; error?: string; state: string }): string | null`

### `packages/web/src/auth/webPixCodeOAuthConfig.ts`

Web PixCode Outlook configuration:

- authorize URL:`https://chat.z.ai/api/oauth/authorize`
- token URL: Production mode `/api/v1/oauth/token`; Develop-state can be pointed through Vite process `https://pixcode.uthakkan.in/api/v1/oauth/token`
- clint id: reuse PixCode OAuth client id
- redirect URI: Always `https://pixcode.uthakkan.in/web-remote/callback`
- dev revert switch: Default closes; Only develop/test deployment or production transit allowed with back-end signatures

### `packages/web/src/auth/zaiWebOAuthProvider.ts`

Provider Modules, responsible PixCode Details of the agreement:

- `buildAuthorizeUrl(params)` - Construct PixCode authorize URL
- `parseCallbackParams(url)` - Parsing `code` / `state` / `error`
- `exchangeToken(params)` — POST Token interface and validate response structure
- `toUserInfo(user)` - Backend. `data.user` Map to frontend display

### `packages/web/src/auth/browserOAuthCredentialRepo.ts`

Repo module, sealed browser storage, not allowing business layers to read and write `localStorage` / `sessionStorage`:

- `saveTokenSet(tokenSet)` - Save `oauth:zai:access_token` and `pixcodejwttoken`
- `saveUserInfo(user)` - Save `oauth:zai:user_info`
- `setActiveProvider("zai")`
- `loadCachedSession()`
- `clearAll()`

`loadCachedSession()` The conditions for success must be met simultaneously:

1. `oauth:active_provider === "zai"`
2. `pixcodejwttoken` Existing and non-empty after trim
3. `oauth:zai:access_token` Existing and non-empty after trim
4. `oauth:zai:user_info` Can be parsed and map to `UserInfo`

(b) If neither condition is met, it is treated as unlogged in; If missing login is detected, the above should be cleared PixCode Key, to avoid subsequent miscalculation.

### `packages/web/src/auth/webAuthService.ts`

Service module, corresponding to desktopend `OAuthService` Only provider and repo for the value of Web runtime:

- `startLogin(options?: { devReturnTo?: string; appReturnTo?: string }): void` — Generate nonce, give it to repo and put it in sessionStorage, call provider to construct authorize URL, jumping; `appReturnTo` Default to take the current full URL, for retention `remoteControlToken` / `relayOrigin`
- `handleCallback(url: string): Promise<{ userInfo: UserInfo; appReturnTo: string | null } | null>` – Solve state, process transit/nonce verification, call provider for token, call repo protracted
- `restoreCachedSession(): Promise<UserInfo | null>` — Read through repo localStorage (a) Restore login; Only local cache recovery is done here, without calling remote userinfo
- `logout(): Promise<void>` - Clear through repo localStorage

### `packages/web/src/auth/WebLoginPage.tsx`

Fullscreen login UI component, display PixCode logo and 'use PixCode Login button.

UI constraints:

- Before modifying or adding UIs, you must comply with the root directory `DESIGN.md`.
- Use semantic colour token (e. g. `bg-background`,`text-foreground`,`bg-card`,`border-border`), Compatibility PixCode Light Theme / Dark Theme.
- The paperwork must be compatible. `zh-CN` / `en-US`; Because the login page is complete. `PixCodeIntlProvider` Before you need to provide a light locale resource or reuse an existing i18n dictionary.
- Press the existing button system to achieve the main button without writing a temporary color, round corner, or character.
- The layout requires a suitable mobile phone set-up, a desktop wide screen and a longer English text file.

### `packages/web/src/auth/WebCallbackPage.tsx`

The Oouth Re-Processing Component. Based on `state.return_to` and URL Parameter judgement:

- ** Yes. `error`**: login failed to show, allowing users to return to login page to retry
- **`state.return_to` Existence, can be deciphered URL, target origin is not equal to the current origin and points to a trusted private network: callback**: Production as a development transit page, executed `location.replace(return_toCallbackUrl)`
- ** None `return_to`or `new URL(return_to).origin === window.location.origin`**: Description of the current page is the final callback, check nonce change token last jump `app_return_to`, preserve the old remote link parameter

> The transit branch cannot be pressed. `code` Whether judgement is available; PixCode Callback for production. `code`. The real branch condition is... `state.return_to` Whether it exists, can it be deciphered to URLand `returnToUrl.origin` Whether it is different from the current callback page origin.

Callback handles only `WebCallbackPage` I'm sorry.`main.tsx` It's just the basis. URL Render the component, avoid `main.tsx` We'll call each other. `handleCallback()`.

### `packages/web/src/auth/WebLoggedInWaitingPage.tsx`

Logged in but URL No, I don't. `remoteControlToken` . The placeholder page is displayed. The component is the front end of the current period for "backend device list interface not completed ", avoiding misalignment without the target device `/ws`.

UI constraints:

- and `WebLoginPage.tsx` Use the same set pre-bootstrap Light local resourcer and theme.
- The paperwork must be compatible. `zh-CN` / `en-US`, indicates that "The device list capability is about to be accessed" or is synonymous and cannot be written dead Chinese.
- Component only received `user: UserInfo` and `onLogout?: () => void` This display/action parameters, not read and write directly `localStorage`, do not directly call repo.
- Keep a full screen page with the same layout as the login page, with no embedded card, without temporary definition of exit `DESIGN.md` colour, corner, font.

### `packages/web/src/main.tsx` Adaptation

Yes. `bootstrapWebApp()` , insert login verification:

```typescript
async function bootstrapWebApp() {
  const params = new URLSearchParams(window.location.search);
  const isCallback =
    window.location.pathname === "/web-remote/callback" &&
    params.has("state") &&
    (params.has("code") || params.has("error"));

  if (isCallback) {
    renderCallbackPage({
      authService: webAuthService,
      onSuccess: ({ appReturnTo }) => {
        window.location.replace(appReturnTo ?? "/web-remote");
      },
      onRetry: () => {
        window.location.replace("/web-remote");
      },
    });
    return;
  }

  //New: login verification. Local cache recovery must also check the active provider, JWT, PixCode access token and user_info.
  const auth = await webAuthService.restoreCachedSession();
  if (!auth) {
    renderLoginPage(() =>
      webAuthService.startLogin({
        devReturnTo: DEV_RETURN_TO
          ? `${DEV_RETURN_TO.replace(/\/$/, "")}/web-remote/callback`
          : undefined,
        appReturnTo: window.location.href,
      }),
    );
    return;
  }

  const hasRemoteControlToken = params.has("remoteControlToken");
  if (!hasRemoteControlToken) {
    // When the current backend device list interface is not connected, it will not fall back to normal /ws directly.
    // Prevent the "logged in but no target device" page from mistakenly connecting to the wrong Web + Server portal.
    renderLoggedInWaitingPage(<WebLoggedInWaitingPage user={auth} />);
    return;
  }

  //The following is the original bootstrapWebSocket logic...
}
```

## Route Design

Remote Control Page SPA Re-use URL Parameters distinguish between "main application" and "back page":

| URL                                                  | Render content                                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `/web-remote?remoteControlToken=...&relayOrigin=...` | (a) Old remote control link entry; To log in, continue with the current play Bootstream                    |
| `/web-remote` or `/web-remote/`                      | No old remote control entrance for token; To log in, this period shows login pages, follow-up devices list |
| `/web-remote/callback`                               | Retouch processing page, autoprocess token exchange or return_to forward                                   |

Because it is. SPAPass. `window.location.pathname` Adjudication, no additional route library is required.

## Storage Design

| localStorage key         | Value                                                                                            | Purpose                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `pixcodejwttoken`        | Backend JWT String, i.e. `data.token`                                                            | Operations API (b) The right to know; Follow-up list interface also allows for the identification of current users  |
| `oauth:zai:access_token` | PixCode Access token, `data.zai.access_token`                                                    | With Desktopend PixCode OAuth token set structure aligned                                                           |
| `oauth:zai:user_info`    | JSON; Save Backend First `data.user` Original structure. Resume the display to map to `UserInfo` | Show usernames/headers, compatible with existing ones `OAuthCredentialRepo` It's... PixCode user_info restore logic |
| `oauth:active_provider`  | `"zai"`                                                                                          | Identify the current login                                                                                          |
| `oauth:zai:expires_at`   | timestamp                                                                                        | Token Expiry (optional, subsequent iterative)                                                                       |

| sessionStorage key    | Value | Purpose         |
| --------------------- | ----- | --------------- |
| `oauth_pending_nonce` | UUID  | CSRF Protection |

> Store key with `OAuthCredentialRepo` Existing names are consistent. Frontend Show Usage `@pixcode/shared` It's... `UserInfo` Type, not from `@pixcode/ui` Type of reverse import.

## Token Exchange Interface

### Request

```http
POST https://pixcode.uthakkan.in/api/v1/oauth/token
Content-Type: application/json

{
  "code": "<PixCode auth code>",
  "redirect_uri": "https://pixcode.uthakkan.in/web-remote/callback",
  "state": "<state>"
}
```

### Response (with existing desktop-end behaviour)

```json
{
  "code": 0,
  "msg": "",
  "data": {
    "token": "eyJhbGciOiJIUzI1NiJ9...",
    "zai": {
      "access_token": "zai_access_token_xxx"
    },
    "expires_in": 86400,
    "user": {
      "user_id": "u_xxxxx",
      "name": "User Name",
      "email": "user@example.com",
      "avatar": "https://..."
    }
  }
}
```

### Error Handling

- HTTP Non-2xx: `WebRemoteControlFailureReason` Map to the wrong page (e. g.)unexpected-error")
- Operations `code !== 0`: Show login failed, try again, keep login page
- Missing `data.token` or `data.zai.access_token`: Idem and prohibition of writing semi-entry status

## Environmental variables

### Developmental injection

`.env.local` or Vite start parameters:

```bash
# Your computer LAN IP + port
VITE_DEV_ORIGIN=http://192.168.100.12:5173
```

The development state also needs to configure the token exchange path. Recommended to configure proxy in Vite dev server.

Current `packages/web/vite.config.ts` Existing `/api` Matching Agent to Local `http://localhost:3030`# And so # `/api/v1/oauth/token` The special agent has to be placed. `/api` Before; Otherwise the local token exchange could be mistransmitted to the local server, instead of `https://pixcode.uthakkan.in`.

```typescript
// packages/web/vite.config.ts
server: {
  proxy: {
    "/api/v1/oauth/token": {
      target: "https://pixcode.uthakkan.in",
      changeOrigin: true,
      secure: true,
    },
    "/ws": { target: "ws://localhost:3030", ws: true },
    "/api": { target: "http://localhost:3030" },
  },
}
```

If the local follow-up `localhost:3030` Server made it himself. `/api/v1/oauth/token` (a) Forward, or without special use; But the two must be written in two and the browser cannot be moved directly from the Vite origin to a non-existent simultaneous interface.

`main.tsx` Or auth config to read:

```typescript
const DEV_RETURN_TO = import.meta.env.VITE_DEV_ORIGIN;
```

`VITE_DEV_ORIGIN` Only get local pages to launch the Outlook `return_to` Write state. I do. PixCode Callback. `https://pixcode.uthakkan.in/web-remote/callback` (a) The deployment; Whether or not the deployment will allow development `return_to` It's not local. `.env.local` Decision. If the team needs to use an online domain name as a local development transit, it must deploy an additional visible switch, a special test deployment or a back-end signature check at the location of the callback.

### Production construction

`VITE_DEV_ORIGIN` Undefined, `startLogin` Do Not Pass `return_to`,`state` None `return_to` field. The official production build default does not accept unsigned developments `return_to` Turning.

Production state token URL Use Same Source `/api/v1/oauth/token`; Develop state also requests the same path, which is forwarded from Vite process to `https://pixcode.uthakkan.in` Avoid browser CORS Variance.

## Test plan

### Unit Test

- `oauthStateCodec.ts`: Decoded to illegal base64/JSON Bottom of the way. `-` / `_` / Missing base64url border cover, `return_to` The Internet White List, `app_return_to` Same-source/path/qary allowlist over
- `browserOAuthCredentialRepo.ts`: Authentication `pixcodejwttoken`,`oauth:zai:access_token`,`oauth:zai:user_info`,`oauth:active_provider` Writing/cleaning; When missing either key `loadCachedSession()` Return Null and clear the handicap
- `webAuthService.ts`: mock `fetch` Respond, validate token exchange successful/failed paths; Missing `data.token` or `data.zai.access_token` may not be written in semi-logged-in; Return safe when login is successful `appReturnTo`
- `WebCallbackPage.tsx`: Authentication `state.return_to` The transit branch does not verify production of origin sessionStorage, eventually callback to verify nonce; Authenticate Same Origin `return_to` Not replace back to yourself, but token exchange; Authentication `?error=...&state=...` Show login failed and allow retrying

### E2E Test (manual)

| scene                          | Steps                                                                                                    | Projected                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| First login in production mode | Clear localStorage, access remote control pages, click login, permission granted                         | Jump back to main application and enter the front-end process after login                                                               |
| Old remote link login          | Clear localStorage, access tape `remoteControlToken` / `relayOrigin` The remote link, the authorization. | Login and go back to the original. URL, query still holds `remoteControlToken` / `relayOrigin` Go on, play Bootstream                   |
| No remote control token login  | Clear localStorage# Visiting `/web-remote` I'm going to do it.                                           | Login shows login pages, not even ordinary `/ws`                                                                                        |
| Production returns             | Full cache login status refreshed page                                                                   | No more login pages; Continue playing bootstream with old remote control token, show login placen page when no old remote control token |
| Production state token expired | mock backend 401                                                                                         | Show error page or jump login page                                                                                                      |
| Development Login              | Mobile phone access to LAN IP, click login                                                               | Back to Production Pages Forward to LAN IP Login Successfully                                                                           |
| Cancel Authorization           | Yes. PixCode Page Refuses                                                                                | Stay on the login page, no anomalies                                                                                                    |

### Mechanical inspection

- `pnpm typecheck`
- `pnpm lint`

## Follow-up (not in this context)

- JWT Expiry Active Refresher (resh_token not provided backend, temporarily skipped)
- Logout function (cleanup) localStorage, back to login page)
- Other Outlook (e.g. account process)
- Login status synchronizes with desktop end (same browser cross-end)
- After the backend list interface is completed, login successful page access to the "Acquire connectable devices Select devices Create remote connections" process
- Relay / server side complete `pixcodejwttoken` After authentication, the front end connects token or short-term connect instruments down the backend to a process of Bootstrap / WebSocket
