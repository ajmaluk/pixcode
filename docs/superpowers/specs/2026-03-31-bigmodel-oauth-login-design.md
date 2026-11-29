# acount program OAuth login design

## Overview

Replaces the existing username login with an account password OAuth login. Login is not mandatory and users can use the application directly without login. Click on the top right login button of the main interface to pop up LoginDialog and automatically return to application after authentication through the OAuth jump browser.

Only the Desktop (Electron) end is realized, and the Web end is not supported.

## Overall process

```
The user clicks the "Login" button in the upper right corner
        │
        ▼
  Pop up LoginDialog
  Click "Log in with account provider"
        │
        ▼
  useOAuth hook:
        │ RPC calls oauthService.startOAuth() → returns { authorizeUrl, state }
        │ IPC reports state to Main (used for deep link routing)
        │ Call platform.openExternal(authorizeUrl)
        │
        ▼
  Main Process (Scheduling Layer)
        │ Record state → webContents.id mapping
        │ shell.openExternal(authorizeUrl)
        │
        ▼
  Open the account provider login page in the browser
  User completes authentication (mobile phone number verification code, etc.)
        │
        ▼
  account provider redirect pixcode://account-provider-auth/callback?code=xxx&state=xxx
        │
        ▼
  Main Process Capture deep link (only extract URL)
        │ Parse state from URL → Check state→windowId mapping → Find the target window
        │ Forward the URL to the renderer of the target window
        │ targetWindow.webContents.send(PlatformChannels.OAuthCallback, url)
        │
        ▼
  Renderer receives OAuthCallback event (Root/App resident listener)
        │ RPC call oauthService.handleCallback(url)
        │ ├ Verify state (delete immediately after matching to prevent replay)
        │ ├ POST tokenUrl replace access_token with code + code_verifier
        │ ├ Save token to credentialService
        │ └ (Optional) GET userinfoUrl Get user information
        │ Return to userInfo
        │
        ▼
  Update Zustand store (sole data source) → Close LoginDialog
```

## Custom Protocol Registration and Deep Link Processing

### Registration of agreements

There is no protocol/ in the current code single-instance Infrastructure, to be built from scratch.

Yes. `packages/desktop/src/main/index.ts` of:

```ts
//Register the protocol before app.whenReady()
app.setAsDefaultProtocolClient("pixcode");

//Single instance lock (new)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}
```

### Deep Link Capture across Platforms

#### macOS

macOS Pass. `open-url` Event transfer is deep link, whether or not the application is running.

** Must be `app.whenReady()` Before registered**, otherwise the deep link event at cold start will be lost:

```ts
//Register before app.whenReady()
app.on("open-url", (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});
```

At Cold Start, Electron was macOS It's automatically triggered. `open-url`, don't have to `process.argv` Extract.

**Note:** macOS We'll need it when we're packed. `Info.plist` Declaration `CFBundleURLTypes`. Pass. `electron-builder.config.js` Configure:

```js
// packages/desktop/electron-builder.config.js
{
  protocols: [
    {
      name: 'pixcode',
      schemes: ['pixcode'],
    },
  ],
}
```

#### Windows / Linux

Lock by single instance + `second-instance` Event (new):

```ts
app.on("second-instance", (event, argv) => {
  // Windows/Linux: protocol URL passed in via command line parameters
  const url = argv.find((arg) => arg.startsWith("pixcode://"));
  if (url) handleDeepLink(url);

  // Focus on existing window
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
```

When cold starts (not running before application), URL Yes. `process.argv` of:

```ts
//In app.whenReady(), check after the window is created
const protocolUrl = process.argv.find((arg) => arg.startsWith("pixcode://"));
if (protocolUrl) handleDeepLink(protocolUrl);
```

**Note: ** Deep link at cold start may be sooner than ender track. Main process URL:

```ts
let pendingDeepLinkUrl: string | null = null;

function handleDeepLink(url: string) {
  if (!url.startsWith("pixcode://account-provider-auth/callback")) return;

  const state = new URL(url).searchParams.get("state");
  if (!state) return;

  const targetWindowId = oauthStateToWindow.get(state);
  const targetWindow = targetWindowId
    ? BrowserWindow.getAllWindows().find((w) => w.webContents.id === targetWindowId)
    : null;

  if (targetWindow) {
    targetWindow.webContents.send(PlatformChannels.OAuthCallback, url);
    oauthStateToWindow.delete(state);
  } else {
    // Renderer is not ready yet (cold start), cache the URL, and wait until renderer is ready before sending it
    pendingDeepLinkUrl = url;
  }
}

// After the Renderer is ready (notified via IPC), send the cached deep link
ipcMain.on(PlatformChannels.RendererReady, (event) => {
  if (pendingDeepLinkUrl) {
    event.sender.send(PlatformChannels.OAuthCallback, pendingDeepLinkUrl);
    pendingDeepLinkUrl = null;
  }
});
```

Note:`pendingDeepLinkUrl` Only for cold start-up scenes (not running before application, call by protocol). Only one window is being created at the time of cold startup, so a single value is sufficient and there is no multi-window competition. Apply the Deep link received while running `state→windowId` Map route, do not go through this cache.

#### handleDeepLink - Main, just dispatch.

```ts
// handleDeepLink in the Main process only does URL extraction and forwarding, not business logic
// Route to the correct window through state → windowId mapping
const oauthStateToWindow = new Map<string, number>();

function handleDeepLink(url: string) {
  // See the "Cold Start Cache" section above for implementation.
}
```

## IOAuthService (New) RPC Services)

OAuth business logic in host process, following AGENTS.md Normative. According to "New Service" Checklist:

### Service interface

```ts
// packages/services/src/oauth/oauth.ts (new)
import { createServiceDescriptor } from "@pixcode/rpc";
import { ServiceChannels } from "@pixcode/shared";

export interface IOAuthService {
  //Initiate OAuth: generate state + PKCE, return complete authorize URL and state
  startOAuth(): Promise<{ authorizeUrl: string; state: string }>;

  // Process callback: verify state, exchange code for token, save credentials, return user information
  handleCallback(url: string): Promise<UserInfo>;

  // Refresh token
  refreshToken(token: string): Promise<void>;

  //Clean up (timeout, etc.)
  cancelPending(): Promise<void>;
}

export const IOAuthService = createServiceDescriptor<IOAuthService>(ServiceChannels.OAuth);
```

### Service realization

```ts
// packages/services/src/oauth/oauthService.ts (new)
export class OAuthService implements IOAuthService {
  //Inject ICredentialService and use it inside the host process
  constructor(private credentialService: ICredentialService) {}

  private pendingStates = new Map<string, { timeout: NodeJS.Timeout; codeVerifier: string }>();

  async startOAuth(): Promise<{ authorizeUrl: string; state: string }> {
    // Generate state (random 32 bytes hex)
    // Generate PKCE code_verifier + code_challenge
    // Store pendingStates and set a 5-minute timeout
    // Build and return { authorizeUrl, state }
  }

  async handleCallback(url: string): Promise<UserInfo> {
    // Parse the URL and extract code and state
    // Verify state (delete immediately after matching)
    // POST tokenUrl: code + code_verifier for token
    //Save token to credentialService
    // (Optional) GET userinfoUrl Get user information
    // Return UserInfo
  }

  async cancelPending(): Promise<void> {
    // Clean up all pending state and timeout timers
  }

  async refreshToken(token: string): Promise<void> {
    // POST tokenUrl (grant_type=refresh_token) refresh token
    // Update auth_token and refresh_token in credentialService
  }
}
```

### Registration steps (by AGENTS.md Checklist)

1. `packages/shared/src/channels.ts` — `ServiceChannels` Add `OAuth`
2. `packages/services/src/oauth/oauth.ts` \_Interface +Description
3. `packages/services/src/oauth/oauthService.ts` — Node.js Achieved
4. `packages/services/src/accessor.ts` — `IServiceAccessor` Add `oauthService`
5. `packages/services/src/index.ts` - Export
6. `packages/services/src/node.ts` — `createLocalServices()` Registration
7. `packages/client/src/remoteServiceAccess.ts` — ProxyChannel
8. `packages/ui/src/hooks/useOAuth.ts` — New Hook (see below)

## IPC Communications

### Channels

```ts
// packages/shared/src/channels.ts

// OAuthService as RPC service, using ServiceChannels
export const ServiceChannels = {
  ...existing,
  OAuth: "oauth",
};

// Deep link related platform channel
export const PlatformChannels = {
  ...existing,
  OpenExternal: "pixcode:open-external", // Renderer → Main: Open external URL
  OAuthRegisterState: "pixcode:oauth-register-state", // Renderer → Main: report state for routing
  OAuthCallback: "pixcode:oauth-callback", // Main → Renderer: forward deep link URL
  RendererReady: "pixcode:renderer-ready", // Renderer → Main: renderer is ready
};
```

Note: Not required `OAuthSuccess` / `OAuthError` channel. OAuth, go through. RPC Call `oauthService.startOAuth()`# Back through # RPC Call `oauthService.handleCallback(url)`, the result is obtained directly on the side of the renderer, without passing through the main.

### Main Process Scheduler

```ts
// Main process only does three things:
// 1. Record state → windowId mapping (reported by Renderer)
// 2. Listen to deep link → route to the correct window based on state
// 3. Cache the cold start deep link and forward it after the renderer is ready.

const oauthStateToWindow = new Map<string, number>();
let pendingDeepLinkUrl: string | null = null;

// After Renderer obtains authorizeUrl and state through RPC, it reports the state for routing
ipcMain.on(PlatformChannels.OAuthRegisterState, (event, state: string) => {
  oauthStateToWindow.set(state, event.sender.id);

  // Automatically clean up after 5 minutes timeout to prevent residual dirty mapping
  setTimeout(() => oauthStateToWindow.delete(state), 5 * 60 * 1000);
});

// Clean up all state mappings for the window when the window is closed
app.on("browser-window-created", (_, win) => {
  win.on("closed", () => {
    for (const [state, id] of oauthStateToWindow) {
      if (id === win.webContents.id) oauthStateToWindow.delete(state);
    }
  });
});

// Open external URL (for OAuth jump browser)
ipcMain.on(PlatformChannels.OpenExternal, (event, url: string) => {
  shell.openExternal(url);
});

// After Renderer is ready, send the cached deep link
ipcMain.on(PlatformChannels.RendererReady, (event) => {
  if (pendingDeepLinkUrl) {
    event.sender.send(PlatformChannels.OAuthCallback, pendingDeepLinkUrl);
    pendingDeepLinkUrl = null;
  }
});

//For the implementation of handleDeepLink, see the "Custom Protocol" chapter
```

### IPlatformService Extension

```ts
// packages/shared/src/platform.ts
export interface IPlatformService {
  // Retained existing methods (selectDirectory, activateOrSetWorkspace, connectRemote, log, etc.)
  // Delete: loginSuccess(), logout()
  // Added:
  openExternal(url: string): void;
  registerOAuthState(state: string): void;
  onOAuthCallback(callback: (url: string) => void): () => void; // Return disposer
  notifyRendererReady(): void;
}
```

Note:`onOAuthCallback` Returns the disposer function, only removes the current callback when calling, without prejudice to other subscribers.

Desktop Achieved `packages/desktop/src/renderer/src/main.tsx`):

```ts
openExternal: (url) => window.pixcode.openExternal(url),
registerOAuthState: (state) => window.pixcode.registerOAuthState(state),
onOAuthCallback: (cb) => window.pixcode.onOAuthCallback(cb),
notifyRendererReady: () => window.pixcode.notifyRendererReady(),
```

Web Achieved `packages/web/src/main.tsx`):

```ts
openExternal: () => { throw new Error('Not supported in web') },
registerOAuthState: () => {},
onOAuthCallback: () => () => {}, // Return empty disposer
notifyRendererReady: () => {},
```

### window.pixcode Update

Preload bridge(`packages/desktop/src/preload/index.ts`):

```ts
openExternal: (url: string) => ipcRenderer.send(PlatformChannels.OpenExternal, url),
registerOAuthState: (state: string) => ipcRenderer.send(PlatformChannels.OAuthRegisterState, state),
onOAuthCallback: (cb: (url: string) => void) => {
  const handler = (_: any, url: string) => cb(url)
  ipcRenderer.on(PlatformChannels.OAuthCallback, handler)
  // Return to disposer, only remove the current callback
  return () => ipcRenderer.removeListener(PlatformChannels.OAuthCallback, handler)
},
notifyRendererReady: () => ipcRenderer.send(PlatformChannels.RendererReady),
```

Type declaration (%1)`packages/client/src/globals.d.ts`) Synchronize updates.

Synchronize Update AGENTS.md Medium `window.pixcode` Allow List, Add `openExternal`,`registerOAuthState`,`onOAuthCallback`,`notifyRendererReady`.

## UI Layer Alteration

### useOAuth hook

```ts
// packages/ui/src/hooks/useOAuth.ts (new)
// Only responsible for initiating the login process and UI state management
export function useOAuth() {
  const { oauthService } = useServices();
  const platform = usePlatform();

  const startLogin = async () => {
    // 1. RPC calls oauthService.startOAuth() → return { authorizeUrl, state }
    // 2. platform.registerOAuthState(state) — reported to main for deep link routing
    // 3. platform.openExternal(authorizeUrl) — Open the browser
  };

  return { startLogin, status, error };
}
```

OAuth, listen back to the wiretap. notifyRendererReady ** Not in useOAuth Centre** (because it only exists when LoginDialog is mounted) instead of Root/App Permanent level:

```ts
// in packages/ui/src/Root.tsx (or App.tsx)
// Resident mount to ensure callback monitoring always exists
useEffect(() => {
  const dispose = platform.onOAuthCallback(async (url) => {
    // RPC calls oauthService.handleCallback(url) to complete token exchange
    // Success → setUser(userInfo) (update Zustand store)
    // Failure → logger records errors
  });

  // Notify the main process that the renderer is ready, triggering the cold start of the cache deep link forwarding
  platform.notifyRendererReady();

  return dispose;
}, []);
```

This way, even if the LoginDialog is not open or is accidentally closed, the OAuth callback can be processed and the login status updated correctly.

### LoginDialog (rehabilitated from WelcomeScreen)

WelcomeScreen was converted from a full screen page to a Dialog component, using a shadowcn Dialog package.

Interface:

```tsx
LoginDialog({
  open: boolean
  onOpenChange: (open: boolean) => void
})
```

Internal use `useOAuth()` Hook drives all Oouth logic.

Status machine:

```
┌──────────────┐ Click the button ┌──────────────┐ Callback successful ┌───────────┐
│   idle      │ ─────────────▶ │  waiting     │ ─────────────▶ │ success  │
│Show login button │ │Wait for browser authentication │ │Close dialog│
└─────────────┘               └──────────────┘               └──────────┘
                                     │
                              Timeout/Failure/Cancellation
                                     │
                                     ▼
                              ┌──────────────┐
                              │   error      │
                              │ Display error message │
                              └──────┬───────┘
                                     │ Try again
                                     ▼
                              Return to idle
```

- Log Usage `packages/ui/src/logger.ts`
- Document used i18n
- Delete username, password-related state, input, validation logic
- Delete `TID_USERNAME_INPUT`,`TID_PASSWORD_INPUT` Wait, test ID.
- Add `TID_OAUTH_LOGIN_BUTTON`,`TID_OAUTH_CANCEL`

### Top Right Login Button

Reuse existing buttons:

- Unlogged (user = = null) Click to pop up LoginDialog
- Login to display user information, click to logout

### Auth status unified to Zustand store

Current issues: Root.tsx Use it. `useState` Management `user` Zustand story has been defined. `user` But never used, was the code of death.

Amendments: Harmonize to Zustand store as the only data source.

- Delete Root.tsx Medium `const [user, setUser] = useState<UserInfo | null>(...)`
- Root.tsx was replaced by `const user = usePixCodeStore(s => s.user)`
- All login/checkout pass. `usePixCodeStore(s => s.setUser)` Update
- Root passes on startup `useAuthToken().getToken()` Read token, call `setUser`

## Activate process adjustments

```ts
// packages/desktop/src/main/index.ts
// Delete the hasAuthToken() function and its branch judgment
// Delete createLoginWindow()
// always createWindow()
// New: setAsDefaultProtocolClient('pixcode')
// New: requestSingleInstanceLock()
// New: open-url / second-instance monitoring
```

When the Root component is started:

```ts
// Read token through useAuthToken() hook
// There is token → Read cached user_info → setUser(userInfo) (Zusand store)
// No token → user = null, normal use, no blocking
```

## Token Management

### Storage

Use existing `credentialService`(`~/.pixcode/v2/credentials.json`):

| Key             | Purpose                                    |
| --------------- | ------------------------------------------ |
| `auth_token`    | Access_token, keep key unchanged           |
| `refresh_token` | Refresh token (if account program returns) |
| `user_info`     | Can not open message JSON                  |

### Token Refresh Policy

Token Refresh Logic ** Not on `useOAuth` In the book** (because LoginDialog is mostly unmounted) instead of on the permanent level:

- Mount a permanent-based in Root or App component `useTokenRefresh` hook
- The hook listen to the global 401 event (through the Zustand store logo or broadcastService Radio)
- Copy that. 401 rang. Call. `oauthService.refreshToken(refreshToken)`
- Refresh successful Update token, retry request
- Refreshing failed Clearing voucher + `setUser(null)`, user needs to re-enter

`useOAuth` Hook is only responsible for login processes (`startOAuth` + Deep Link Reprocessing), not responsible for token refreshing.

`IOAuthService` It's... `refreshToken(token: string): Promise<void>` Method to execute token refreshing requests and documented updates in host process.

### Logout

1. Pass. `credentialService` Delete `auth_token`,`refresh_token`,`user_info`
2. `setUser(null)`(Zustand store)
3. Do not close window, no reload

### loginSuccess / logout method migration

After deleting login window, existing `loginSuccess` and `logout` The synonym of the platform methodology has failed and needs to be adjusted to:

| Methodology                     | Current Semantic                        | New programme                                                                                                               |
| ------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `window.pixcode.loginSuccess`   | Close login window and open main window | ** Deleted.**No more login windows to switch, login successfully updated UI via Zustand store via Root's permanent callback |
| `window.pixcode.logout`         | Close main window and open login window | ** Deleted.**logout is no longer a platform operation, completely UI/Hook Layer processing                                  |
| `IPlatformService.loginSuccess` | Ibid.                                   | ** Delete**                                                                                                                 |
| `IPlatformService.logout`       | Ibid.                                   | ** Deleted.**Logout Business Logic UI/Hook Layer through. credentialService + Zustand Process                               |
| `PlatformChannels.LoginSuccess` | IPC Notificationmain Switch Window      | ** Delete**                                                                                                                 |
| `PlatformChannels.Logout`       | IPC Notificationmain Switch Window      | ** Delete**                                                                                                                 |

Logout achieves on UI level (e. g.) `useLogout` Hook or directly in the component:

```ts
// UI/Hook layer, without going through IPlatformService
async function handleLogout() {
  const { credentialService } = useServices();
  await credentialService.delete("auth_token");
  await credentialService.delete("refresh_token");
  await credentialService.delete("user_info");
  setUser(null); // Zustand store
}
```

Impact documentation (incorporated in list of changes, only described here):

- `packages/shared/src/platform.ts` - Remove `loginSuccess()`,`logout()`
- `packages/shared/src/channels.ts` - Remove `PlatformChannels.LoginSuccess`,`PlatformChannels.Logout`
- `packages/desktop/src/main/index.ts` - Remove `LoginSuccess` / `Logout` It's... IPC Listening and window toggle logic
- `packages/desktop/src/preload/index.ts` - Remove `loginSuccess`,`logout`
- `packages/client/src/globals.d.ts` - Synchronized Update Type
- `AGENTS.md` - From `window.pixcode` Allow list to be removed `loginSuccess`

## Outlook Configuration

```ts
// packages/shared/src/oauth.ts (new)
export const BIGMODEL_OAUTH_CONFIG = {
  authorizeUrl: "https://account-provider.cn/login",
  tokenUrl: "https://account-provider.cn/api/oauth/token", // To be confirmed
  userinfoUrl: "https://account-provider.cn/api/oauth/userinfo", // To be confirmed, optional
  appId: "pixcode-account-provider-app", // To be confirmed
  redirectUri: "pixcode://account-provider-auth/callback",
};
// Desktop is a public client, does not use clientSecret, and ensures security through PKCE
```

## Security measures

- **state**: 32 bytes per request generated random hex, stored Map, deleted immediately after correction
- **PKCE**: Must be achieved. Disktop belongs to public client, cannot be safely saved clientSecret. Use S256 Method Generation `code_verifier`(random 43-128 characters) and `code_challenge`(SHA256 Hash + base64url encoding). If account program is not supported PKCE, be marked in the document as known safety risk and other mitigating measures be considered
- **Timeout**: 5 minutes without callback autocleaning state, notify renderer display timeout
- ** Against duplication**: check when clicking the login button pendingStates, already ignored. The check is inside the OAuthService. per-service Example (i.e., per-window .................................................................................................
- ** Not used clientSecret**: Desktop public client is not suitable for storage

## Scope of change

### New File

| Documentation                                 | Annotations                          |
| --------------------------------------------- | ------------------------------------ |
| `packages/shared/src/oauth.ts`                | OAuth Configuration Constant         |
| `packages/services/src/oauth/oauth.ts`        | IOuthService interface +description  |
| `packages/services/src/oauth/oauthService.ts` | OAuthService Node.js Achieved        |
| `packages/ui/src/hooks/useOAuth.ts`           | Outlook login process                |
| `packages/ui/src/hooks/useTokenRefresh.ts`    | Token Refresh Hook (Permanent Layer) |

### Modify File

| Documentation                                 | Changes                                                                                                                                                                                                                          |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/channels.ts`             | ServiceChannels Add Oouth; PlatformChannels adds OpenExternal, OouthRegisterstate, OouthCallback, RendererReady; Delete LoginSuccess, Logout                                                                                     |
| `packages/shared/src/platform.ts`             | Add IPlatformService openExternal, registerOAuthState, onOAuthCallback, notifyRendererReady; Delete loginSuccess(), logout()                                                                                                     |
| `packages/services/src/accessor.ts`           | IServiceAccessor Add oauthService                                                                                                                                                                                                |
| `packages/services/src/index.ts`              | Export oauth module                                                                                                                                                                                                              |
| `packages/services/src/node.ts`               | createLocalServices() Registration of Outlook                                                                                                                                                                                    |
| `packages/client/src/remoteServiceAccess.ts`  | Proxychannel Add oauth                                                                                                                                                                                                           |
| `packages/client/src/globals.d.ts`            | window.pixcode Add Type openExternal, registerOAuthState, onOAuthCallback, notifyRendererReady; Delete loginSuccess, logout                                                                                                      |
| `packages/desktop/electron-builder.config.js` | Add protocols configuration macOS PVP)                                                                                                                                                                                           |
| `packages/desktop/src/main/index.ts`          | Registered as a curator. requestSingleInstanceLock, open-url/second-instance Listen, statewindow map, cold start cache, delete createLoginWindow, delete hasAuthToken Branch, Delete LoginSuccess/Logout IPC Window Toggle Logic |
| `packages/desktop/src/preload/index.ts`       | Exposure openExternal, registerOAuthState, onOAuthCallback, notifyRendererReady; Delete loginSuccess, logout                                                                                                                     |
| `packages/desktop/src/renderer/src/main.tsx`  | Delete skipAuth, platform achieves the new method                                                                                                                                                                                |
| `packages/ui/src/WelcomeScreen.tsx`           | Convert to LoginDialog                                                                                                                                                                                                           |
| `packages/ui/src/Root.tsx`                    | Remove mock Login Login Login and useState We're going to take Zustand story? Add a new permanent OAuth echo listener + notifyRendererReady                                                                                      |
| `packages/ui/src/store/index.ts`              | Delete MOCK_USER                                                                                                                                                                                                                 |
| `AGENTS.md`                                   | Update window.pixcode Allow list (New Outlook method, delete) loginSuccess), update the description "including login window"                                                                                                     |

### Deleting

| Remove Contents                                | Documentation                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `createLoginWindow()` Functions                | `packages/desktop/src/main/index.ts`                                                                                                                   |
| `login.html` Access.                           | `packages/desktop/`                                                                                                                                    |
| `login.tsx` renderer                           | `packages/desktop/src/renderer/src/login.tsx`                                                                                                          |
| In the multiple entrances `login.html`         | `packages/desktop/vite.config.ts`                                                                                                                      |
| `hasAuthToken()` Function and Start Branch     | `packages/desktop/src/main/index.ts`                                                                                                                   |
| Username Password Form UI                      | `packages/ui/src/WelcomeScreen.tsx`                                                                                                                    |
| `MOCK_USER` Constant                           | `packages/ui/src/Root.tsx`,`packages/ui/src/store/index.ts`                                                                                            |
| `admin/admin` mock Verify Logic                | `packages/desktop/src/renderer/src/login.tsx`,`packages/ui/src/Root.tsx`                                                                               |
| Related test ID()TID_USERNAME_INPUT Wait.      | `packages/shared/src/`                                                                                                                                 |
| `loginSuccess()` Methodology and IPC Listening | `packages/shared/src/platform.ts`,`packages/desktop/src/main/index.ts`,`packages/desktop/src/preload/index.ts`                                         |
| `logout()` Platform approach and IPC Listening | `packages/shared/src/platform.ts`,`packages/desktop/src/main/index.ts`,`packages/desktop/src/preload/index.ts`(logout business logic to UI/Hook Layer) |
| `PlatformChannels.LoginSuccess`                | `packages/shared/src/channels.ts`                                                                                                                      |
| `PlatformChannels.Logout`                      | `packages/shared/src/channels.ts`                                                                                                                      |

### Part without change

- `packages/services/src/credential/credentialService.ts` - Repository is unchanged.
- `packages/web/` - Not this time.
- `packages/rpc/` - Not involved (using existing RPC (Framework)
- `packages/server/` - Not at all.

## Border situation

| scene                                   | Processing                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Close browser after user click login    | 5 Minute Overtime, OutlookService clear state, renderer displays timeout tips                                                                           |
| Users click login buttons several times | Outlook Examination pendingStates, which already exists and is ignored (per-host-process, without prejudice to other windows)                           |
| Apply closed on arrival (cold start)    | macOS: Electron trigger after startup open-url; Windows/Linux: From process.argv Ripping URL. State mismatch (RAM lost) returns error, user login again |
| Apply running when Deep link arrives    | macOS: open-url Direct trigger; Windows/Linux: second-instance event. Pass the stat windowId Map path to the correct window                             |
| Deep link earlier than renderer ready   | Main process cache URL Wait for Renderer Ready. IPC Then forward it.                                                                                    |
| State does not match                    | OAuthService refused, returned error, renderer displayed error                                                                                          |
| Token example failed                    | OwnService returns error, renderer displays error, retryable                                                                                            |
| Stored token expired (on start-up)      | Optimistic loading, follow-up. API At 401 trigger refreshing or re-entry on the Hook Layer                                                              |
| Multiple windows login simultaneously   | Each window has separate host certificate and OAuthService examples, state windowId Map to make sure the circuit is rerouted to the correct window      |

## Review modified record

| #   | Original issues                                                                                                    | Amendments                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| P0  | OAuth, business logic is in themain process, violating the "main only dispatch."                                   | New IOAuthService in host process, Main make deep link capture and forward                                      |
| P0  | Assumptions exist requestSingleInstanceLock Infrastructure                                                         | Explicitly labeled from zero to complement cold start-up treatment process.argv)                                |
| P0  | Overall flowchart and IPC There are two sets of back paths to the chapter (OAuthSuccess vs OAuthCallback)          | Unified as OAuthCallback Scheme: Main URL, renderer through RPC Process, Delete OAuthSuccess/OAuthError channel |
| P1  | Callback Dead Sender mainWindow, multiple window down error                                                        | Change to state windowId Map from URL Parsing state path to correct window                                      |
| P1  | Dependency clientSecret Don't do it. PKCE                                                                          | It must be achieved. PKCE, remove clientSecret Dependency                                                       |
| P1  | macOS Missing list protocol statement after packing                                                                | Yes. electron-builder.config.js Add protocols configuration to                                                  |
| P1  | Deep link at cold start may be earlier than renderer ready                                                         | Main process cache URL Wait for Renderer Ready. IPC Later forward                                               |
| P1  | notifyRendererReady Defined without calling point                                                                  | Yes. Root/App Permanent level useEffect Medium Call platform.notifyRendererReady()                              |
| P2  | removeAllListeners Clear the channel.                                                                              | Change to disposer mode. onOAuthCallback Returns the cleanup function                                           |
| P2  | state→windowId Map missing life cycle cleanup                                                                      | 5 Minute Overtime Automatic Cleanup + Clear the Map of Window When Window Closes                                |
| P3  | macOS open-url The timing of registration is not clear                                                             | The precise indication must be app.whenReady() Prior registration                                               |
| P1  | Token Refresh in useOAuth Hook (LoginDialog life cycle), 401 refresh fractures when not mounted                    | Refresh Logic to Permanent Layer useTokenRefresh hook, useOAuth Only login process                              |
| P2  | Auth Status useState Not in line with Zustand                                                                      | Unified as Zustand store only data source                                                                       |
| P2  | IOAuthService interface is missing refreshToken Methodology                                                        | Supplementary refreshToken(token: string): Promise<void>                                                        |
| P3  | The path is not consistent, missing globals.d.ts                                                                   | Harmonization packages/ Prefix, add globals.d.ts                                                                |
| P1  | loginSuccess/logout Method semantic invalids not processed                                                         | loginSuccess Delete, logout delete from IPlatformService and move business logic to UI/Hook Layer               |
| P1  | onOAuthCallback and notifyRendererReady Put it on. useOAuth(LoginDialog life cycle), dialog missing when unmounted | Back-to-back listening and notifyRendererReady Raise to Root/App Permanent level, useOAuth Keep Only startLogin |
| P2  | logout design inconsistencies (platform layer blending into business logic)                                        | IPlatformService.logout() Delete, logout completely UI/Hook Layer through. credentialService + Zustand Process  |
| P2  | Flowcharting useOAuth Listening back, with text. Root/App There's not a match between resident wiretaps.           | Update flowchart as Root/App Resident listening.                                                                |
| P2  | loginSuccess/logout Methodological migration chapter with old language (modification/assessment/simplification)    | Unanimously "Delete" caliber                                                                                    |

## AGENTS.md Binding compliance

| Constraints                                 | Compliance                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Auth only through Providers                 | UI by IPlatformService+ usePlatform() hook + useOAuth() hook                             |
| Main Processes Only Schedule                | Oouth Operations at Most Process: Deep Link Capture, Statewindow Route, Cold Start Cache |
| Business services in host process           | IOautService Registered by New Service Checklist                                         |
| window.pixcode Allow List                   | Add new method and synchronize it with the update AGENTS.md                              |
| Channel names are concentrated channels.ts  | ✅ ServiceChannels + PlatformChannels                                                    |
| Reliance on infusion solution compatibility | IPlatformService+IServiewor                                                              |
| MultiOS Compatibility                       | ✅ macOS open-url / Windows+Linux second-instance + process.argv                         |
| Comment Chinese                             | ✅                                                                                       |
| Log use logger.ts                           | ✅                                                                                       |
| Internationalization                        | ✅                                                                                       |
| Import Absolute Path                        | ✅                                                                                       |
| Ham JSX File.tsx                            | ✅                                                                                       |
