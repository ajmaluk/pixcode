# account provider OAuth Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace username/password login with account provider OAuth, making login optional (non-blocking).

**Architecture:** New IOAuthService in host process handles OAuth business logic (state, PKCE, token exchange). Main process only registers custom protocol and routes deep links via state→windowId mapping. UI uses LoginDialog (from WelcomeScreen) with useOAuth hook. Auth state unified to Zustand store.

**Tech Stack:** Electron 41, React 19, Zustand 5, TypeScript, pnpm monorepo, shadcn UI

**Design Spec:** `docs/superpowers/specs/2026-03-31-account-provider-oauth-login-design.md`

---

## File Structure

### New files

| File                                          | Responsibility                                                                            |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `packages/shared/src/oauth.ts`                | OAuth Configuration Constant                                                              |
| `packages/services/src/oauth/oauth.ts`        | IOuthService interface +description                                                       |
| `packages/services/src/oauth/oauthService.ts` | OAuthService Node.js (state,)PKCE, token exchange)                                        |
| `packages/ui/src/hooks/useOAuth.ts`           | Outlook Login Process Hook()startLogin +UI Status)                                        |
| `packages/ui/src/hooks/useTokenRefresh.ts`    | Token Refresh Hook (Permanently) Root/App)                                                |
| `packages/ui/src/WelcomeScreen.tsx`           | Content Replace with LoginDialog Component (retain files, change content and export name) |

### Modified files

| File                                          | Change                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/channels.ts`             | ServiceChannels +OAuth; PlatformChannels +OpenExternal/OAuthRegisterState/OAuthCallback/RendererReady; -LoginSuccess/-Logout |
| `packages/shared/src/platform.ts`             | IPlatformService +openExternal/registerOAuthState/onOAuthCallback/notifyRendererReady; -loginSuccess/-logout                 |
| `packages/shared/src/test-ids.ts`             | Delete old TID, New Oouth TID                                                                                                |
| `packages/services/src/accessor.ts`           | +oauthService                                                                                                                |
| `packages/services/src/index.ts`              | +IOAuthService Export                                                                                                        |
| `packages/services/src/node.ts`               | +createOAuthService Registration                                                                                             |
| `packages/client/src/remoteServiceAccess.ts`  | +oauthService proxy                                                                                                          |
| `packages/desktop/src/host/index.ts`          | Remote ModeServiceCollection+IOAuthService                                                                                   |
| `packages/client/src/globals.d.ts`            | +openExternal/registerOAuthState/onOAuthCallback/notifyRendererReady; -loginSuccess/-logout                                  |
| `packages/desktop/src/preload/index.ts`       | +OAuth method;-loginSuccess/-logout                                                                                          |
| `packages/desktop/src/renderer/src/main.tsx`  | platform transformation;-skipAuth/-loginSuccess/-logout                                                                      |
| `packages/desktop/src/main/index.ts`          | +protocol Register/deep link/state Routes;-createLoginWindow/-hasAuthToken/-LoginSuccess/-Logout IPC                         |
| `packages/desktop/vite.config.ts`             | Delete login.html Access.                                                                                                    |
| `packages/desktop/electron-builder.config.js` | +protocols Configuration                                                                                                     |
| `packages/ui/src/Root.tsx`                    | Remove mock mouth; useState Zustand; +OAuth echo; +useTokenRefresh; -WelcomeScreen/-skipAuth; +LoginDialog status management |
| `packages/ui/src/App.tsx`                     | Top right: no login display button, login display exit button; +onLogin prop                                                 |
| `packages/ui/src/store/index.ts`              | Delete MOCK_USER Relevant; Add oauthError Fields for RootLoginDialog error transfer                                          |
| `packages/web/src/main.tsx`                   | Platform Fit (-)loginSuccess/-logout; + empty achieved)                                                                      |
| `AGENTS.md`                                   | Update window.pixcode Allow List                                                                                             |

### Deleted files

| File                                               |
| -------------------------------------------------- |
| `packages/desktop/src/renderer/src/login.tsx`      |
| `packages/desktop/src/renderer/login.html`         |
| `packages/desktop/test/e2e/pages/login.page.ts`    |
| `packages/desktop/test/e2e/login.test.ts`          |
| `packages/desktop/test/e2e/login-extended.test.ts` |

---

## Task 1: Shared Layer — Channels, OAuth Config, Platform Types, Test IDs

**Files:**

- Modify: `packages/shared/src/channels.ts`
- Create: `packages/shared/src/oauth.ts`
- Modify: `packages/shared/src/platform.ts`
- Modify: `packages/shared/src/test-ids.ts`
- Modify: `packages/shared/src/index.ts` (export oauth)

- [ ] **Step 1: Modify channels.ts — Add Outlook programmes, delete LoginSuccess/Logout**

Yes. `packages/shared/src/channels.ts` of:

ServiceChannels Add Oouth (after FileWatcher):

```ts
  /** File system monitoring service */
  FileWatcher: "file-watcher",
  /** OAuth authentication service */
  OAuth: "oauth",
} as const;
```

PlatformChannels delete LoginSuce and Logout and add Oouth-related:

```ts
export const PlatformChannels = {
  /** Open the system directory selection box */
  SelectDirectory: "pixcode:select-directory",
  /** Check whether the directory has been opened in another window, if so, activate this window */
  ActivateOrSetWorkspace: "pixcode:activate-or-set-workspace",
  /** Establish SSH remote connection */
  ConnectRemote: "pixcode:connect-remote",
  /** Renderer logs are forwarded to the main process for unified storage */
  Log: "pixcode:log",
  /** Renderer → Main: Synchronize the workspace paths of all tabs in the current window */
  SyncWindowTabs: "pixcode:sync-window-tabs",
  /** Main → Renderer: Focus on the tab of the specified workspace path */
  FocusTab: "pixcode:focus-tab",
  /** Main → Renderer: Menu triggers new tab */
  NewTab: "pixcode:new-tab",
  /** Main → Renderer: Menu triggers new task */
  NewTask: "pixcode:new-task",
  /** Renderer → Main: Add the local workspace to the recent system documents */
  AddRecentDocument: "pixcode:add-recent-document",
  /** Get process indicators (process tree form) */
  GetProcessMetrics: "pixcode:get-process-metrics",
  /** Open the process monitoring window (triggered by other windows) */
  OpenProcessMonitor: "pixcode:open-process-monitor",
  /** Renderer → Main: Open external URL (for OAuth jump browser) */
  OpenExternal: "pixcode:open-external",
  /** Renderer → Main: Report OAuth state for deep link routing */
  OAuthRegisterState: "pixcode:oauth-register-state",
  /** Main → Renderer: forward deep link URL */
  OAuthCallback: "pixcode:oauth-callback",
  /** Renderer → Main: renderer is ready to receive cached deep links */
  RendererReady: "pixcode:renderer-ready",
} as const;
```

Sync to delete LoginSuces and Logout entries from PlatformChannelMap (deleted) `channels.ts` Lines 122-129.

- [ ] **Step 2: Create oauth.ts — OAuth Configuration Constant**

Create `packages/shared/src/oauth.ts`:

```ts
/**
 * account provider OAuth configuration
 *
 * Desktop is a public client, does not use clientSecret, and ensures security through PKCE.
 * The actual values ​​of tokenUrl, userinfoUrl, and appId will be filled in after confirmation by the account provider.
 */
export const BIGMODEL_OAUTH_CONFIG = {
  authorizeUrl: "https://account-provider.cn/login",
  /** To be confirmed: token exchange endpoint */
  tokenUrl: "https://account-provider.cn/api/oauth/token",
  /** To be confirmed: user information endpoint (optional) */
  userinfoUrl: "https://account-provider.cn/api/oauth/userinfo",
  /** Pending confirmation: application ID */
  appId: "pixcode-account-provider-app",
  redirectUri: "pixcode://account-provider-auth/callback",
} as const;
```

- [ ] **Step 3: Modify platform.ts - Remove loginSuccess/logout, New Oouth Method**

Replace `packages/shared/src/platform.ts` Is that it?

```ts
import type { SSHConnectOptions } from "./index.js";

/**
 * Platform operation interface - instead of direct access to window.pixcode
 *
 * Define operations that require the participation of the host environment (Electron main/Web server).
 * Desktop and Web each provide different implementations, and the UI layer consumes them uniformly through this interface.
 *
 * Design principle: only place operations that "must cross process boundaries and are not suitable for RPC service".
 * For example, native dialog, window life cycle control, etc.
 * Business services (files, terminals, credentials, etc.) go through the RPC channel of IServiceAccessor.
 */
export interface IPlatformService {
  /** Open the system directory selection box and return the selected path or null */
  selectDirectory(): Promise<string | null>;

  /** Check whether the directory has been opened in another window; if so, activate the window and switch to the corresponding tab */
  activateOrSetWorkspace(path: string): Promise<{ activated: boolean }>;

  /** Establish SSH remote connection (Desktop: fork host process + SSH; Web: HTTP API) */
  connectRemote(options: SSHConnectOptions): Promise<{ success: boolean; error?: string }>;

  /** Open external URL (for OAuth jump browser) */
  openExternal(url: string): void;

  /** Report OAuth state to main process for deep link routing */
  registerOAuthState(state: string): void;

  /**
   * Register OAuth deep link callback listener
   * @returns disposer function, only removes the current callback after calling
   */
  onOAuthCallback(callback: (url: string) => void): () => void;

  /** Notify the main process renderer that it is ready, triggering cached cold start deep link forwarding */
  notifyRendererReady(): void;

  /** Synchronize the workspace paths of all tabs in the current window to the main process (for cross-window deduplication) */
  syncWindowTabs(paths: string[]): void;

  /** Register the callback for the main process to require focusing on a certain workspace tab */
  onFocusTab(handler: (path: string) => void): void;

  /** Register the main process to trigger the callback of creating a new tab */
  onNewTab(handler: () => void): void;

  /** Register the main process to trigger the callback of the new task */
  onNewTask(handler: () => void): void;

  /** Let the host environment add the local workspace to the system's recent document list */
  addRecentDocument(path: string): void;
}
```

- [ ] **Step 4: Modify test-ids.ts - Remove old login TID, New Oouth TID**

Delete `TID_LOGIN_FORM`,`TID_USERNAME_INPUT`,`TID_PASSWORD_INPUT`,`TID_LOGIN_BUTTON`,`TID_LOGIN_ERROR`.

Add:

```ts
/** Login trigger button in the upper right corner */
export const TID_LOGIN_TRIGGER = "login-trigger";
/** The login button in the OAuth pop-up window */
export const TID_OAUTH_LOGIN_BUTTON = "oauth-login-button";
export const TID_OAUTH_CANCEL = "oauth-cancel";
export const TID_OAUTH_ERROR = "oauth-error";
```

- [ ] **Step 5: Modify index.ts — Export oauth module**

Yes. `packages/shared/src/index.ts` in which the export is added:

```ts
export { BIGMODEL_OAUTH_CONFIG } from "./oauth.js";
```

- [ ] **Step 6: Validation**

Run: `cd packages/shared && pnpm typecheck && pnpm lint`

- [ ] **Step 7: Submitted**

```bash
git add packages/shared/src/channels.ts packages/shared/src/oauth.ts packages/shared/src/platform.ts packages/shared/src/test-ids.ts packages/shared/src/index.ts
git commit -m "feat(shared): add OAuth channels, config, and platform types; remove login/logout"
```

---

## Task 2: IOAuthService Interface + Descriptor

**Files:**

- Create: `packages/services/src/oauth/oauth.ts`

- [ ] **Step 1: Create IOAuthService Interface**

Create `packages/services/src/oauth/oauth.ts`:

```ts
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";
import type { UserInfo } from "@pixcode/shared";

/**
 * OAuth authentication service
 *
 * Runs in the host process and is responsible for all business logic of the OAuth process:
 * State generation, PKCE, token exchange, credential storage.
 * Renderer is called via RPC and does not touch OAuth details directly.
 */
export interface IOAuthService {
  /**
   * Initiate OAuth: generate state + PKCE, return complete authorize URL and state
   * The state is reported to the main process by the renderer for deep link routing.
   */
  startOAuth(): Promise<{ authorizeUrl: string; state: string }>;

  /**
   * Process OAuth callback: verify state, use code + code_verifier to exchange token, save credentials
   * @param url - the complete deep link URL (pixcode://account-provider-auth/callback?code=xxx&state=xxx)
   */
  handleCallback(url: string): Promise<UserInfo>;

  /**
   * refresh token
   * @param refreshToken - the current refresh_token
   */
  refreshToken(refreshToken: string): Promise<void>;

  /** Clean up all pending state and timeout timers */
  cancelPending(): Promise<void>;
}

export const IOAuthService = createServiceDescriptor<IOAuthService>(ServiceChannels.OAuth);
```

- [ ] **Step 2: Validation**

Run: `cd packages/services && pnpm typecheck`

- [ ] **Step 3: Submitted**

```bash
git add packages/services/src/oauth/oauth.ts
git commit -m "feat(services): add IOAuthService interface and descriptor"
```

---

## Task 3: OAuthService Implementation

**Files:**

- Create: `packages/services/src/oauth/oauthService.ts`

- [ ] **Step 1: Achieve OAuthService**

Create `packages/services/src/oauth/oauthService.ts`:

```ts
import { randomBytes, createHash } from "node:crypto";
import { BIGMODEL_OAUTH_CONFIG } from "@pixcode/shared";
import type { UserInfo } from "@pixcode/shared";
import type { IOAuthService } from "./oauth.js";
import type { ICredentialService } from "../credential/credential.js";

/** Credential storage key */
const AUTH_TOKEN_KEY = "auth_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const USER_INFO_KEY = "user_info";

/** OAuth timeout (5 minutes) */
const OAUTH_TIMEOUT_MS = 5 * 60 * 1000;

interface PendingState {
  codeVerifier: string;
  timeout: NodeJS.Timeout;
}

/**
 * Generate PKCE code_verifier (random URL-safe string of 43-128 characters)
 */
function generateCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Generate code_challenge based on code_verifier (S256 method)
 */
function generateCodeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/**
 * OAuth authentication service implementation
 *
 * Runs in the host process and manages the complete life cycle of the OAuth process.
 * Inject ICredentialService for credential storage.
 */
export class OAuthService implements IOAuthService {
  private pendingStates = new Map<string, PendingState>();

  constructor(private credentialService: ICredentialService) {}

  async startOAuth(): Promise<{ authorizeUrl: string; state: string }> {
    // Generate random state (anti-CSRF)
    const state = randomBytes(32).toString("hex");

    // Generate PKCE code_verifier and code_challenge
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);

    // Set timeout to automatically clean up
    const timeout = setTimeout(() => {
      this.pendingStates.delete(state);
    }, OAUTH_TIMEOUT_MS);

    this.pendingStates.set(state, { codeVerifier, timeout });

    //Construct authorize URL
    const params = new URLSearchParams({
      redirect: BIGMODEL_OAUTH_CONFIG.redirectUri,
      appId: BIGMODEL_OAUTH_CONFIG.appId,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });

    const authorizeUrl = `${BIGMODEL_OAUTH_CONFIG.authorizeUrl}?${params.toString()}`;

    return { authorizeUrl, state };
  }

  async handleCallback(url: string): Promise<UserInfo> {
    // Parse the callback URL
    const parsed = new URL(url);
    const code = parsed.searchParams.get("code");
    const state = parsed.searchParams.get("state");

    if (!code || !state) {
      throw new Error("OAuth callback is missing code or state parameter");
    }

    // Verify state
    const pending = this.pendingStates.get(state);
    if (!pending) {
      throw new Error("OAuth state does not match or has expired");
    }

    // Delete immediately after matching (anti-replay)
    clearTimeout(pending.timeout);
    this.pendingStates.delete(state);

    //Replace token with code + code_verifier
    const tokenResponse = await fetch(BIGMODEL_OAUTH_CONFIG.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        code_verifier: pending.codeVerifier,
        redirect_uri: BIGMODEL_OAUTH_CONFIG.redirectUri,
        app_id: BIGMODEL_OAUTH_CONFIG.appId,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text().catch(() => "unknown error");
      throw new Error(`Token Exchange failed: ${tokenResponse.status} ${errorText}`);
    }

    const tokenData = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token?: string;
      user_id?: string;
      username?: string;
    };

    // store token
    await this.credentialService.save(AUTH_TOKEN_KEY, tokenData.access_token);
    if (tokenData.refresh_token) {
      await this.credentialService.save(REFRESH_TOKEN_KEY, tokenData.refresh_token);
    }

    //Try to get user information (optional)
    let userInfo: UserInfo = {
      id: tokenData.user_id ?? "unknown",
      username: tokenData.username ?? "user",
      displayName: tokenData.username ?? "User",
    };

    try {
      const userinfoResponse = await fetch(BIGMODEL_OAUTH_CONFIG.userinfoUrl, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (userinfoResponse.ok) {
        const data = (await userinfoResponse.json()) as {
          id?: string;
          username?: string;
          display_name?: string;
        };
        userInfo = {
          id: data.id ?? userInfo.id,
          username: data.username ?? userInfo.username,
          displayName: data.display_name ?? data.username ?? userInfo.displayName,
        };
      }
    } catch {
      // Failure to obtain user information does not block login
    }

    //Cache user information
    await this.credentialService.save(USER_INFO_KEY, JSON.stringify(userInfo));

    return userInfo;
  }

  async refreshToken(refreshToken: string): Promise<void> {
    const response = await fetch(BIGMODEL_OAUTH_CONFIG.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refresh_token: refreshToken,
        app_id: BIGMODEL_OAUTH_CONFIG.appId,
        grant_type: "refresh_token",
      }),
    });

    if (!response.ok) {
      throw new Error(`Token Refresh failed: ${response.status}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
    };

    await this.credentialService.save(AUTH_TOKEN_KEY, data.access_token);
    if (data.refresh_token) {
      await this.credentialService.save(REFRESH_TOKEN_KEY, data.refresh_token);
    }
  }

  async cancelPending(): Promise<void> {
    for (const [state, pending] of this.pendingStates) {
      clearTimeout(pending.timeout);
      this.pendingStates.delete(state);
    }
  }
}

/**
 * Factory function: Create OAuthService instance
 *
 * @param credentialService - credential service, used to store tokens
 */
export function createOAuthService(credentialService: ICredentialService): IOAuthService {
  return new OAuthService(credentialService);
}
```

- [ ] **Step 2: Validation**

Run: `cd packages/services && pnpm typecheck`

- [ ] **Step 3: Submitted**

```bash
git add packages/services/src/oauth/oauthService.ts
git commit -m "feat(services): implement OAuthService with PKCE, state management, token exchange"
```

---

## Task 4: Service Wiring — Accessor, Index, Node, RemoteServiceAccess

**Files:**

- Modify: `packages/services/src/accessor.ts`
- Modify: `packages/services/src/index.ts`
- Modify: `packages/services/src/node.ts`
- Modify: `packages/client/src/remoteServiceAccess.ts`
- Modify: `packages/desktop/src/host/index.ts`

- [ ] **Step 1: Modify accessor.ts - Add oauthService**

Yes. `packages/services/src/accessor.ts` After line 8, add an Import, after line 19, add a field:

```ts
import type { IOAuthService } from "./oauth/oauth.js";
```

```ts
  readonly oauthService: IOAuthService;
```

- [ ] **Step 2: Modify index.ts — Export OAuth module**

Yes. `packages/services/src/index.ts` Add at the end:

```ts
// OAuth service — IOAuthService is both a type (interface) and value (descriptor)
export { IOAuthService } from "./oauth/oauth.js";
```

- [ ] **Step 3: Modify node.ts \_Registration of OutlookService**

Yes. `packages/services/src/node.ts` of:

Add effect:

```ts
import { IOAuthService } from "./oauth/oauth.js";
import { createOAuthService } from "./oauth/oauthService.js";
```

Add Export:

```ts
export { createOAuthService } from "./oauth/oauthService.js";
```

Yes. `createLocalServices` Function 's Service Collaction Chain

```ts
    .register(IFileWatcherService, createFileWatcherService())
    .register(IOAuthService, createOAuthService(createCredentialService()));
```

Note: OAuthService needs injection credentialService. Because... `createLocalServices` The services are created independently (no examples shared) and are created here alone credentialService To use by OutlookServic. They read and write the same file, so they have the same data.

- [ ] **Step 4: Modify remoteServiceAccess.ts — Add oauthService proxy**

Yes. `packages/client/src/remoteServiceAccess.ts` of:

Add effect:

```ts
import {
  ...existing imports,
  IOAuthService,
} from "@pixcode/services";
```

Adds initialization in fields and constructors:

```ts
  readonly oauthService: IOAuthService;
```

```ts
this.oauthService = ProxyChannel.toService<IOAuthService>(
  channelClient.getChannel(IOAuthService.channelName),
);
```

- [ ] **Step 5: Modify host/index.ts — Remote IOAuthService**

Yes. `packages/desktop/src/host/index.ts` of:

Remote ServiceCollection `InitRemote` No, no, no. `createLocalServices()`, manual registration is required for IOautService.

Add effect:

```ts
import { IOAuthService } from "@pixcode/services";
import { createOAuthService, createCredentialService } from "@pixcode/services/node";
```

In remote mode `new ServiceCollection()` Add (OAuth is a local operation, does not go) SSH):

```ts
    .register(IFileWatcherService, connection.services.fileWatcherService)
    .register(IOAuthService, createOAuthService(createCredentialService()));
```

- [ ] **Step 6: Validation**

Run: `pnpm typecheck`

- [ ] **Step 6: Submitted**

```bash
git add packages/services/src/accessor.ts packages/services/src/index.ts packages/services/src/node.ts packages/client/src/remoteServiceAccess.ts packages/desktop/src/host/index.ts
git commit -m "feat(services): wire IOAuthService into accessor, registry, remote proxy, and host process"
```

---

## Task 5: Preload Bridge + globals.d.ts

**Files:**

- Modify: `packages/desktop/src/preload/index.ts`
- Modify: `packages/client/src/globals.d.ts`

- [ ] **Step 1: Modify preload/index.ts - Remove loginSuccess/logout, New Oouth Method**

Replace `packages/desktop/src/preload/index.ts` Is that it?

```ts
import { contextBridge, ipcRenderer } from "electron";
import type { SSHConnectOptions } from "@pixcode/shared";
import { PlatformChannels, InternalChannels } from "@pixcode/shared";

/**
 * Preload bridge - only exposes platform operations that require the participation of the main process
 *
 * Credential management has been moved to the host process's ICredentialService,
 * Accessed through MessagePort RPC, no longer through this bridge.
 *
 * loginSuccess/logout has been deleted: login/logout no longer involves window switching,
 * Completely handled at the UI/Hook layer through credentialService + Zustand.
 */
contextBridge.exposeInMainWorld("pixcode", {
  connectRemote: (options: SSHConnectOptions) =>
    ipcRenderer.invoke(PlatformChannels.ConnectRemote, options),
  /** The renderer log is transferred to the main process for unified storage through IPC */
  log: (level: "info" | "warn" | "error", args: unknown[]) =>
    ipcRenderer.send(PlatformChannels.Log, { level, args }),
  /** Open the system directory selection box and return the selected path or null */
  selectDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke(PlatformChannels.SelectDirectory),
  /** Check if the directory has been opened in another window */
  activateOrSetWorkspace: (path: string): Promise<{ activated: boolean }> =>
    ipcRenderer.invoke(PlatformChannels.ActivateOrSetWorkspace, path),
  /** Synchronize the workspace paths of all tabs in the current window to the main process */
  syncWindowTabs: (paths: string[]) => ipcRenderer.send(PlatformChannels.SyncWindowTabs, paths),
  /** Register the callback for the main process to require focusing on the specified workspace tab */
  onFocusTab: (callback: (path: string) => void) => {
    ipcRenderer.on(PlatformChannels.FocusTab, (_event, path: string) => callback(path));
  },
  /** Register the main process to trigger the callback of creating a new tab */
  onNewTab: (callback: () => void) => {
    ipcRenderer.on(PlatformChannels.NewTab, () => callback());
  },
  /** Register the main process to trigger the callback of the new task */
  onNewTask: (callback: () => void) => {
    ipcRenderer.on(PlatformChannels.NewTask, () => callback());
  },
  /** Let the host environment add the local workspace to the system's recent document list */
  addRecentDocument: (path: string) => ipcRenderer.send(PlatformChannels.AddRecentDocument, path),
  /** Open external URL (for OAuth jump browser) */
  openExternal: (url: string) => ipcRenderer.send(PlatformChannels.OpenExternal, url),
  /** Report OAuth state for deep link routing */
  registerOAuthState: (state: string) =>
    ipcRenderer.send(PlatformChannels.OAuthRegisterState, state),
  /** Register OAuth deep link callback and return disposer */
  onOAuthCallback: (cb: (url: string) => void): (() => void) => {
    const handler = (_: unknown, url: string) => cb(url);
    ipcRenderer.on(PlatformChannels.OAuthCallback, handler);
    return () => ipcRenderer.removeListener(PlatformChannels.OAuthCallback, handler);
  },
  /** Notify main process renderer that it is ready */
  notifyRendererReady: () => ipcRenderer.send(PlatformChannels.RendererReady),
});

/**
 * MessagePort cannot be passed through contextBridge (contextBridge will wrap it into Proxy,
 * Lost native methods such as addEventListener). Use transfer of window.postMessage instead
 * The mechanism passes the MessagePort unchanged into the renderer's window context.
 */
ipcRenderer.on(InternalChannels.ServicePort, (event) => {
  const [port] = event.ports;
  if (port) {
    window.postMessage(InternalChannels.ServicePort, "*", [port]);
  }
});
```

- [ ] **Step 2: Modify globals.d.ts - Synchronized Update window.pixcode Type**

Replace `packages/client/src/globals.d.ts` Is that it?

```ts
import type { SSHConnectOptions } from "@pixcode/shared";

/**
 * window.pixcode type definition - only contains platform operations that require the participation of the main process
 *
 * Credential management has been moved to ICredentialService (via RPC) and no longer goes through this interface.
 * loginSuccess/logout has been removed: login/logout no longer involves window switching.
 */
declare global {
  interface Window {
    pixcode: {
      connectRemote(options: SSHConnectOptions): Promise<{ success: boolean; error?: string }>;
      /** The renderer log is transferred to the main process for unified storage through IPC */
      log(level: "info" | "warn" | "error", args: unknown[]): void;
      /** Open the system directory selection box and return the selected path or null */
      selectDirectory(): Promise<string | null>;
      /** Check if the directory has been opened in another window */
      activateOrSetWorkspace?(path: string): Promise<{ activated: boolean }>;
      /** Synchronize the workspace paths of all tabs in the current window to the main process */
      syncWindowTabs(paths: string[]): void;
      /** Register the callback for the main process to require focusing on the specified workspace tab */
      onFocusTab(handler: (path: string) => void): void;
      /** Register the main process to trigger the callback of creating a new tab */
      onNewTab(handler: () => void): void;
      /** Register the main process to trigger the callback of the new task */
      onNewTask(handler: () => void): void;
      /** Let the host environment add the local workspace to the system's recent document list */
      addRecentDocument(path: string): void;
      /** Open external URL */
      openExternal(url: string): void;
      /** Report OAuth state for deep link routing */
      registerOAuthState(state: string): void;
      /** Register OAuth deep link callback and return disposer */
      onOAuthCallback(cb: (url: string) => void): () => void;
      /** Notify main process renderer that it is ready */
      notifyRendererReady(): void;
    };
  }
}
```

- [ ] **Step 3: Validation**

Run: `pnpm typecheck`

- [ ] **Step 4: Submitted**

```bash
git add packages/desktop/src/preload/index.ts packages/client/src/globals.d.ts
git commit -m "feat(desktop): update preload bridge and globals.d.ts for OAuth; remove loginSuccess/logout"
```

---

## Task 6: Main Process — Protocol Registration, Deep Link, IPC

**Files:**

- Modify: `packages/desktop/src/main/index.ts`

This is the biggest change. Yes. main/index.ts of:

1. Add card program registration and single instance lock
2. Add open-url / second-instance Listening
3. Add state windowId Map + Cold Start Cache
4. Add OpenExternal / OautRegisterstate / RendererReady IPC Listening
5. Delete createLoginWindow Functions
6. Delete hasAuthToken Function and Start Branch
7. Delete LoginSuce / Logout IPC Listening
8. Modify an event

- [ ] **Step 1: on top of file (app.whenReady Before) Add Protocol Registration and Single Caselock**

Yes. `app.whenReady()` Add before calling:

```ts
// ============================================================================
// Custom Protocol registration + single instance lock
// ============================================================================

// Register pixcode:// protocol (must be before ready)
app.setAsDefaultProtocolClient("pixcode");

// macOS: deep link is passed through the open-url event (must be registered before ready)
app.on("open-url", (event, url) => {
  event.preventDefault();
  handleDeepLink(url);
});

//Single instance lock: ensure that only one instance is running
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

// Windows/Linux: When the second instance is started, the deep link is passed in through the command line parameter
app.on("second-instance", (_event, argv) => {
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

- [ ] **Step 2: Add Deep Link Processes and State windowId Map**

Add the following to the document:

```ts
// ============================================================================
// OAuth deep link routing
// ============================================================================

/** state → webContents.id mapping, used to route deep links to the window that initiates OAuth */
const oauthStateToWindow = new Map<string, number>();

/** Deep link URL cached during cold start (only used in cold start scenarios, only one window is being created at this time) */
let pendingDeepLinkUrl: string | null = null;

function handleDeepLink(url: string) {
  if (!url.startsWith("pixcode://account-provider-auth/callback")) return;

  let state: string | null = null;
  try {
    state = new URL(url).searchParams.get("state");
  } catch {
    logger.warn("[deep-link] cannot resolve URL:", url);
    return;
  }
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
```

- [ ] **Step 3: In app.whenReady() Add Oouth IPC Interception**

Yes. `app.whenReady()` Add in the echo:

```ts
// OAuth: registration state → windowId mapping
ipcMain.on(PlatformChannels.OAuthRegisterState, (event, state: string) => {
  oauthStateToWindow.set(state, event.sender.id);

  // Automatically clean up after 5 minutes timeout to prevent residual dirty mapping
  setTimeout(() => oauthStateToWindow.delete(state), 5 * 60 * 1000);
});

// OAuth: Open external URL
ipcMain.on(PlatformChannels.OpenExternal, (_event, url: string) => {
  shell.openExternal(url);
});

// OAuth: Send cached cold start when renderer is ready deep link
ipcMain.on(PlatformChannels.RendererReady, (event) => {
  if (pendingDeepLinkUrl) {
    event.sender.send(PlatformChannels.OAuthCallback, pendingDeepLinkUrl);
    pendingDeepLinkUrl = null;
  }
});

// Clean up all state mappings for the window when the window is closed
app.on("browser-window-created", (_, win) => {
  win.on("closed", () => {
    for (const [state, id] of oauthStateToWindow) {
      if (id === win.webContents.id) oauthStateToWindow.delete(state);
    }
  });
});
```

- [ ] **Step 4: Delete LoginSuccess / Logout IPC Interception**

Delete `main/index.ts` Medium `ipcMain.on(PlatformChannels.LoginSuccess, ...)` and `ipcMain.on(PlatformChannels.Logout, ...)` Two paragraphs (approximately rows 832-847).

- [ ] **Step 5: Delete hasAuthToken Function and supporting file read directly**

Delete `main/index.ts` Lines 175-195 `credentialsDir`,`credentialsFile`,`hasAuthToken()` function.

- [ ] **Step 6: Delete createLoginWindow Functions**

Delete `createLoginWindow` function as a whole (approximately rows 528-566).

- [ ] **Step 7: Modify startup logic - always create main window**

Will `app.whenReady()` in which the start-up branch is replaced:

```ts
// delete:
// if (await hasAuthToken()) {
//   createWindow();
// } else {
//   createLoginWindow();
// }

//Replace with: Login is not mandatory, the main window is always open
logger.info("[startup] Create main window");
createWindow();

// Windows/Linux cold boot: check deep link in process.argv
const protocolUrl = process.argv.find((arg) => arg.startsWith("pixcode://"));
if (protocolUrl) handleDeepLink(protocolUrl);
```

- [ ] **Step 8: Modify Activity Event - Do Not Check Token**

Will `app.on("activate", ...)` Replace:

```ts
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
```

- [ ] **Step 9: Validation**

Run: `pnpm typecheck`

- [ ] **Step 10: Submitted**

```bash
git add packages/desktop/src/main/index.ts
git commit -m "feat(desktop): add protocol registration, deep link routing; remove login window and auth gate"
```

---

## Task 7: Desktop Platform Implementation

**Files:**

- Modify: `packages/desktop/src/renderer/src/main.tsx`
- Modify: `packages/web/src/main.tsx`

- [ ] **Step 1: Modify main.tsx - Remove loginSuccess/logout, add Outlook method, delete skipAuth**

Replace `packages/desktop/src/renderer/src/main.tsx` Medium `desktopPlatform` Object and Root Rendering:

```ts
//Desktop platform operation implementation: calling the main process through preload bridge
const desktopPlatform: IPlatformService = {
  selectDirectory: () => window.pixcode.selectDirectory(),
  activateOrSetWorkspace: (path) =>
    window.pixcode.activateOrSetWorkspace?.(path) ?? Promise.resolve({ activated: false }),
  connectRemote: (options: SSHConnectOptions) => window.pixcode.connectRemote(options),
  openExternal: (url) => window.pixcode.openExternal(url),
  registerOAuthState: (state) => window.pixcode.registerOAuthState(state),
  onOAuthCallback: (cb) => window.pixcode.onOAuthCallback(cb),
  notifyRendererReady: () => window.pixcode.notifyRendererReady(),
  syncWindowTabs: (paths) => window.pixcode.syncWindowTabs(paths),
  onFocusTab: (handler) => window.pixcode.onFocusTab(handler),
  onNewTab: (handler) => window.pixcode.onNewTab(handler),
  onNewTask: (handler) => window.pixcode.onNewTask(handler),
  addRecentDocument: (path) => window.pixcode.addRecentDocument(path),
};
```

Root Rendering Remove `skipAuth` prop:

```tsx
<Root
  services={services}
  platform={desktopPlatform}
  isDesktop
  isMacDesktop={isMacDesktop}
  restoreSession={restoreSession}
  supportsSettings={supportsSettings}
  initialWorkspaceAbsPath={initialWorkspaceAbsPath}
/>
```

- [ ] **Step 2: Modify Web main.tsx - Remove loginSuccess/logout, OAuth empty realization**

Will `packages/web/src/main.tsx` Medium `webPlatform` Replace:

```ts
const webPlatform: IPlatformService = {
  selectDirectory: () => Promise.resolve(null),
  activateOrSetWorkspace: () => Promise.resolve({ activated: false }),
  async connectRemote(options: SSHConnectOptions) {
    const res = await fetch("/api/connect-remote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
    });
    const data = await res.json();
    if (!res.ok) {
      return { success: false, error: data.error || "Connection failed" };
    }
    window.open(`?remote=${data.id}`, "_blank");
    return { success: true };
  },
  // OAuth only supports Desktop this time, and the Web side is empty.
  openExternal: () => {},
  registerOAuthState: () => {},
  onOAuthCallback: () => () => {},
  notifyRendererReady: () => {},
  syncWindowTabs: () => {},
  onFocusTab: () => {},
  onNewTab: () => {},
  onNewTask: () => {},
  addRecentDocument: () => {},
};
```

- [ ] **Step 3: Validation**

Run: `pnpm typecheck`

- [ ] **Step 4: Submitted**

```bash
git add packages/desktop/src/renderer/src/main.tsx packages/web/src/main.tsx
git commit -m "feat(desktop,web): update platform implementations for OAuth; remove loginSuccess/logout"
```

---

## Task 8: UI Hooks — useOAuth + useTokenRefresh

**Files:**

- Create: `packages/ui/src/hooks/useOAuth.ts`
- Create: `packages/ui/src/hooks/useTokenRefresh.ts`

- [ ] **Step 1: Create useOAuth hook**

Create `packages/ui/src/hooks/useOAuth.ts`:

```ts
/**
 * useOAuth - OAuth login process hook
 *
 * Only responsible for initiating login and UI state management.
 * OAuth callbacks are monitored in the Root/App resident layer and are not in this hook.
 */
import { useState, useCallback } from "react";
import { useServices } from "./useServices.js";
import { usePlatform } from "./usePlatform.js";
import { logger } from "../logger.js";

export type OAuthStatus = "idle" | "waiting" | "error";

export function useOAuth() {
  const { oauthService } = useServices();
  const platform = usePlatform();
  const [status, setStatus] = useState<OAuthStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const startLogin = useCallback(async () => {
    try {
      setStatus("waiting");
      setError(null);

      // 1. RPC calls oauthService.startOAuth() to obtain authorize URL and state
      const { authorizeUrl, state } = await oauthService.startOAuth();

      // 2. Report state to main process for deep link routing
      platform.registerOAuthState(state);

      // 3. Open the browser
      platform.openExternal(authorizeUrl);

      logger.info("[useOAuth] OAuth process has been started, waiting for browser callback");
    } catch (err) {
      logger.error("[useOAuth] Failed to start OAuth:", err);
      setStatus("error");
      setError(err instanceof Error ? err.message : "Failed to start login");
    }
  }, [oauthService, platform]);

  const cancel = useCallback(async () => {
    await oauthService.cancelPending();
    setStatus("idle");
    setError(null);
  }, [oauthService]);

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
  }, []);

  /** Called by the callback listener of the Root/App layer to update the UI state */
  const setOAuthError = useCallback((message: string) => {
    setStatus("error");
    setError(message);
  }, []);

  const setOAuthSuccess = useCallback(() => {
    setStatus("idle");
    setError(null);
  }, []);

  return { startLogin, cancel, reset, status, error, setOAuthError, setOAuthSuccess };
}
```

- [ ] **Step 2: Create useTokenRefresh hook**

Create `packages/ui/src/hooks/useTokenRefresh.ts`:

```ts
/**
 * useTokenRefresh——Token refresh hook (resident layer)
 *
 * Mounted in Root or App component to ensure 401 refresh works at all times.
 * Listen to the global 401 event and call oauthService.refreshToken to refresh the token.
 */
import { useCallback } from "react";
import { useServices } from "./useServices.js";
import { logger } from "../logger.js";

const AUTH_TOKEN_KEY = "auth_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const USER_INFO_KEY = "user_info";

export function useTokenRefresh() {
  const { oauthService, credentialService } = useServices();

  /** Try to refresh the token, if failed, clear the credentials */
  const tryRefresh = useCallback(async (): Promise<boolean> => {
    try {
      const refreshToken = await credentialService.load(REFRESH_TOKEN_KEY);
      if (!refreshToken) {
        logger.info("[useTokenRefresh] has no refresh_token, you need to log in again");
        return false;
      }

      await oauthService.refreshToken(refreshToken);
      logger.info("[useTokenRefresh] token refreshed successfully");
      return true;
    } catch (err) {
      logger.error("[useTokenRefresh] token refresh failed:", err);
      return false;
    }
  }, [oauthService, credentialService]);

  /** Clear all credentials */
  const clearCredentials = useCallback(async () => {
    await credentialService.delete(AUTH_TOKEN_KEY);
    await credentialService.delete(REFRESH_TOKEN_KEY);
    await credentialService.delete(USER_INFO_KEY);
  }, [credentialService]);

  return { tryRefresh, clearCredentials };
}
```

- [ ] **Step 3: Validation**

Run: `cd packages/ui && pnpm typecheck`

- [ ] **Step 4: Submitted**

```bash
git add packages/ui/src/hooks/useOAuth.ts packages/ui/src/hooks/useTokenRefresh.ts
git commit -m "feat(ui): add useOAuth and useTokenRefresh hooks"
```

---

## Task 9: LoginDialog — Replace WelcomeScreen

**Files:**

- Modify: `packages/ui/src/WelcomeScreen.tsx` (Content is completely replaced by LoginDialog component)

Will `WelcomeScreen.tsx` to replace the contents with `LoginDialog` Component. File maintains the original path and export name to `LoginDialog`.

- [ ] **Step 1: will WelcomeScreen.tsx Convert to LoginDialog**

Replace `packages/ui/src/WelcomeScreen.tsx` All of it:

```tsx
/**
 * LoginDialog——OAuth login pop-up window
 *
 * Replace the original username and password WelcomeScreen.
 * Drive the OAuth process through useOAuth hook.
 */
import { useEffect } from "react";
import { LogInIcon, TriangleAlertIcon, Loader2Icon } from "lucide-react";
import { TID_OAUTH_LOGIN_BUTTON, TID_OAUTH_CANCEL, TID_OAUTH_ERROR } from "@pixcode/shared";
import { useOAuth } from "./hooks/useOAuth.js";
import { usePixCodeStore } from "./store/StoreProvider.js";
import { Alert, AlertDescription } from "./components/ui/alert.js";
import { Button } from "./components/ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog.js";
import { usePixCodeIntl } from "./i18n/IntlProvider.js";

interface LoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LoginDialog({ open, onOpenChange }: LoginDialogProps) {
  const { intl } = usePixCodeIntl();
  const { startLogin, cancel, reset, status, error } = useOAuth();
  const user = usePixCodeStore((s) => s.user);
  const oauthError = usePixCodeStore((s) => s.oauthError);
  const setOAuthError = usePixCodeStore((s) => s.setOAuthError);

  // Write Zustand oauthError when the Root layer OAuth callback fails → pop-up window displays error
  useEffect(() => {
    if (oauthError && open) {
      reset(); //Reset the waiting state of useOAuth
      // oauthError is already in the store, and the UI below will read and display it.
    }
  }, [oauthError, open, reset]);

  // After the OAuth callback is successful, the Root layer settings user → automatically close the pop-up window
  useEffect(() => {
    if (user && open) {
      reset();
      setOAuthError(null);
      onOpenChange(false);
    }
  }, [user, open, reset, onOpenChange, setOAuthError]);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen && status === "waiting") {
      cancel();
    }
    if (!nextOpen) {
      reset();
      setOAuthError(null); // Clear old errors in the store to prevent them from being displayed next time
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{intl.formatMessage({ id: "login.title" })}</DialogTitle>
          <DialogDescription>{intl.formatMessage({ id: "login.description" })}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {status === "idle" && (
            <Button
              className="w-full"
              size="lg"
              data-testid={TID_OAUTH_LOGIN_BUTTON}
              onClick={startLogin}
            >
              <LogInIcon className="mr-2 size-4" />
              {intl.formatMessage({ id: "login.oauth.button" })}
            </Button>
          )}

          {status === "waiting" && (
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                {intl.formatMessage({ id: "login.oauth.waiting" })}
              </div>
              <Button
                variant="outline"
                className="w-full"
                data-testid={TID_OAUTH_CANCEL}
                onClick={() => handleClose(false)}
              >
                {intl.formatMessage({ id: "login.oauth.cancel" })}
              </Button>
            </div>
          )}

          {(status === "error" || oauthError) && (
            <div className="space-y-3">
              <Alert variant="destructive" data-testid={TID_OAUTH_ERROR}>
                <TriangleAlertIcon className="size-4" />
                <AlertDescription>{oauthError || error}</AlertDescription>
              </Alert>
              <Button
                className="w-full"
                onClick={() => {
                  setOAuthError(null);
                  startLogin();
                }}
              >
                {intl.formatMessage({ id: "login.oauth.retry" })}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Add i18n message**

Yes. zh-CN and en-US . Add the following key to the language file:

```
login.title = login / Login
login.description = Login with account provider for full features / Login with account provider for full features
login.oauth.button = Login with account provider / Login with account provider
login.oauth.waiting = Waiting for browser authentication... / Waiting for browser authentication...
login.oauth.cancel = Cancel / Cancel
login.oauth.retry = Retry Login / Retry Login
```

- [ ] **Step 3: Update Export of UI Package**

Yes. `packages/ui/src/index.ts` of:

- Will `WelcomeScreen` Export Replace with `LoginDialog`
- If there is one... `export { WelcomeScreen }` was replaced by `export { LoginDialog }`

- [ ] **Step 3: Validation**

Run: `cd packages/ui && pnpm typecheck`

- [ ] **Step 4: Submitted**

```bash
git add packages/ui/src/WelcomeScreen.tsx packages/ui/src/index.ts
git commit -m "feat(ui): replace WelcomeScreen with LoginDialog for account provider OAuth"
```

---

## Task 10: Root.tsx Refactor + App.tsx Login Button

**Files:**

- Modify: `packages/ui/src/Root.tsx`
- Modify: `packages/ui/src/App.tsx`

This is the UI layer core change:

1. Delete `MOCK_USER`,`AUTH_TOKEN_KEY`,`skipAuth` Login Login Login Login
2. `user` Status from `useState` Change to Zustand store
3. Add a new permanent OAuth echo listener + `notifyRendererReady`
4. Add New Permanent `useTokenRefresh` hook
5. Login UI From Full Screen WelcomeScreen to LoginDialog
6. Logout Logo goes through the UI layer credentialService + Zustand Process
7. App.tsx In the logout button, replace the logout button with the login display, login display username + exit

- [ ] **Step 1.5: Modify store/index.ts - Add oauthError Fields**

Yes. `packages/ui/src/store/index.ts` It's... `PixCodeState` Add in interface:

```ts
  /** OAuth callback error (Root layer writing, LoginDialog reading) */
  oauthError: string | null;
  setOAuthError: (error: string | null) => void;
```

Yes. `create<PixCodeState>()` , and add the following:

```ts
    oauthError: null,
    setOAuthError: (error: string | null) => set({ oauthError: error }),
```

- [ ] **Step 2: Reconstruct Root.tsx**

Key changes (incomplete display, actually fully rewritten RootInner):

1. Delete `MOCK_USER`,`AUTH_TOKEN_KEY` Constant
2. Delete `skipAuth` Prop and related logic
3. RootProps Delete `skipAuth`
4. Will `const [user, setUser] = useState<UserInfo | null>(skipAuth ? MOCK_USER : null)` was replaced by:
   ```ts
   const user = usePixCodeStore((s) => s.user);
   const setUser = usePixCodeStore((s) => s.setUser);
   ```
5. Delete `const [checked, setChecked] = useState(!!skipAuth)` - Replace by token loading status control
6. The token check at startup should read:
   ```ts
   useEffect(() => {
     services.credentialService.load("auth_token").then((token) => {
       if (token) {
         //Try to restore cached user information
         services.credentialService.load("user_info").then((info) => {
           if (info) {
             try {
               setUser(JSON.parse(info));
             } catch {
               setUser({ id: "unknown", username: "user", displayName: "User" });
             }
           }
           setChecked(true);
         });
       } else {
         setChecked(true);
       }
     });
   }, [services.credentialService, setUser]);
   ```
7. Add a permanent OAuth back-to-back listening (in RootInner) useEffect Medium:

   ```ts
   // Get the setter through hook at the top level of the component
   const setOAuthError = usePixCodeStore((s) => s.setOAuthError);

   useEffect(() => {
     const dispose = platform.onOAuthCallback(async (url) => {
       try {
         const userInfo = await services.oauthService.handleCallback(url);
         setUser(userInfo);
         setOAuthError(null);
         logger.info("[Root] OAuth login successful:", userInfo.username);
       } catch (err) {
         const message = err instanceof Error ? err.message : "Login failed";
         //Write to Zustand store, LoginDialog monitors this field and displays errors
         setOAuthError(message);
         logger.error("[Root] OAuth callback processing failed:", err);
       }
     });
     platform.notifyRendererReady();
     return dispose;
   }, [platform, services.oauthService, setUser, setOAuthError]);
   ```

8. Mount useTokenRefresh Hook (currently stub, exposed) API For follow-up 401 Intercept integration:
   ```ts
   // Note: tryRefresh/clearCredentials is not currently called automatically.
   // Subsequently, you need to access the 401 → tryRefresh link at the API call layer (such as oauthService or HTTP interceptor).
   // Only the hook API is provided this time, and the actual 401 automatic refresh is a subsequent task.
   const { tryRefresh, clearCredentials } = useTokenRefresh();
   ```
9. Delete `handleLogin` Functions
10. Delete `!user` Rendering branch of WelcomeScreen under conditions - normal rendering of the main interface when not login
11. Add LoginDialog status management:
    ```ts
    const [loginDialogOpen, setLoginDialogOpen] = useState(false);
    ```
12. `handleLogout` was replaced by:
    ```ts
    const handleLogout = async () => {
      await services.credentialService.delete("auth_token");
      await services.credentialService.delete("refresh_token");
      await services.credentialService.delete("user_info");
      setUser(null);
    };
    ```
13. Import in App Component `onLogin`,`onLogout` and `user`:
    ```tsx
    <App
      ...
      onLogout={user ? handleLogout : undefined}
      onLogin={!user ? () => setLoginDialogOpen(true) : undefined}
      user={user}
      ...
    />
    ```
14. LoginDialog:
    ```tsx
    <LoginDialog open={loginDialogOpen} onOpenChange={setLoginDialogOpen} />
    ```

- [ ] **Step 2: Modify App.tsx — Add Login button instead of the fixed logout button**

Yes. `packages/ui/src/App.tsx` of:

1. Props Add `onLogin?: () => void` and `user?: UserInfo | null`:

   ```ts
   export function App({
     ...
     onLogout,
     onLogin, // New
     user, // New: used to display user name
     ...
   }: {
     onLogout?: () => void;
     onLogin?: () => void; // New
     user?: UserInfo | null; // New
     ...
   })
   ```

2. Change the logout button area at the top right corner to (not login display button, login display username + exit button):

   ```tsx
   {
     onLogin ? (
       <button
         onClick={onLogin}
         data-testid={TID_LOGIN_TRIGGER}
         className="cursor-pointer rounded-lg bg-btn-alt-bg px-3 py-1 text-xs text-btn-alt-text transition hover:bg-surface-raised"
       >
         {intl.formatMessage({ id: "app.login" })}
       </button>
     ) : null;
   }
   {
     onLogout ? (
       <>
         <span className="text-xs text-on-surface-muted">{user?.displayName}</span>
         <button
           onClick={onLogout}
           data-testid={TID_LOGOUT_BUTTON}
           className="cursor-pointer rounded-lg bg-btn-alt-bg px-3 py-1 text-xs text-btn-alt-text transition hover:bg-surface-raised"
         >
           {intl.formatMessage({ id: "app.logout" })}
         </button>
       </>
     ) : null;
   }
   ```

3. Add to i18n language file `app.login` Key (login / Login)

- [ ] **Step 2: Validation**

Run: `pnpm typecheck && pnpm lint`

- [ ] **Step 3: Submitted**

```bash
git add packages/ui/src/Root.tsx packages/ui/src/App.tsx packages/ui/src/store/index.ts
git commit -m "feat(ui): refactor Root.tsx + App.tsx + store — remove mock auth, add login button, add oauthError, unify to Zustand"
```

---

## Task 11: Cleanup — Delete Login Window, Update Vite Config, Migrate E2E Tests

**Files:**

- Delete: `packages/desktop/src/renderer/src/login.tsx`
- Delete: `packages/desktop/src/renderer/login.html`
- Delete: `packages/desktop/test/e2e/pages/login.page.ts`
- Delete: `packages/desktop/test/e2e/login.test.ts`
- Delete: `packages/desktop/test/e2e/login-extended.test.ts`
- Modify: `packages/desktop/vite.config.ts`

- [ ] **Step 1: Delete login.tsx**

```bash
rm packages/desktop/src/renderer/src/login.tsx
```

- [ ] **Step 2: Delete login.html**

```bash
rm packages/desktop/src/renderer/login.html
```

- [ ] **Step 3: Modify vite.config.ts — Remove login entrance**

Yes. `packages/desktop/vite.config.ts` I'm sorry.rollupOptions.input Delete login line:

```ts
        input: {
          index: resolve(__dirname, "src/renderer/index.html"),
          "process-monitor": resolve(__dirname, "src/renderer/process-monitor.html"),
        },
```

- [ ] **Step 4: Delete old login e2e test file**

```bash
rm packages/desktop/test/e2e/pages/login.page.ts
rm packages/desktop/test/e2e/login.test.ts
rm packages/desktop/test/e2e/login-extended.test.ts
```

These tests rely on deleted login windows, TID_USERNAME_INPUT Like elements, can't continue to use. The e2e login test requires mark account processor endpoints and Deeplink, which is a separate task for follow-up.

Note:`seed-credentials.test.ts` And I quoted it. `login.page.ts`, sync to remove the import and associated assertion on the login page.

- [ ] **Step 5: Modify seed-credentials.test.ts — Remove login.page.ts Dependency**

Inspection `packages/desktop/test/e2e/seed-credentials.test.ts` Medium `login.page.ts` , delete or replace. The core logic of the test is to validate the proof feed, not relying on login UI processes, but simply removing the assertion related to the login page.

- [ ] **Step 5: Validation**

Run: `pnpm typecheck && pnpm lint`

- [ ] **Step 6: Submitted**

```bash
git add -A packages/desktop/src/renderer/src/login.tsx packages/desktop/src/renderer/login.html packages/desktop/vite.config.ts packages/desktop/test/e2e/pages/login.page.ts packages/desktop/test/e2e/login.test.ts packages/desktop/test/e2e/login-extended.test.ts packages/desktop/test/e2e/seed-credentials.test.ts
git commit -m "chore(desktop): remove login window, old login e2e tests, fix seed-credentials test"
```

---

## Task 12: Build Config + AGENTS.md Update

**Files:**

- Modify: `packages/desktop/electron-builder.config.js`
- Modify: `AGENTS.md`

- [ ] **Step 1: Modify electron-builder.config.js — Add Protocols Configuration**

Yes. `packages/desktop/electron-builder.config.js` , insert protocols:

```js
  // OAuth deep link protocol registration (after macOS packaging, CFBundleURLTypes needs to be declared in Info.plist)
  protocols: [
    {
      name: "pixcode",
      schemes: ["pixcode"],
    },
  ],
  mac: {
```

- [ ] **Step 2: Modify AGENTS.md - Update window.pixcode Allow list and description**

Yes. `AGENTS.md` Line 92, update "including login window" to "including remote window" (delegate login window reference).

Line 99 was updated to read:

```
* Only `selectDirectory`, `activateOrSetWorkspace`, `connectRemote`, `log`, `openExternal`, `registerOAuthState`, `onOAuthCallback`, `notifyRendererReady` are left on `window.pixcode`, and credential is not included
```

- [ ] **Step 3: Validation**

Run: `pnpm typecheck && pnpm lint`

- [ ] **Step 4: Submitted**

```bash
git add packages/desktop/electron-builder.config.js AGENTS.md
git commit -m "chore: add protocol config for macOS deep link; update AGENTS.md"
```

---

## Task 13: Final Verification

- [ ] **Step 1: Whole project typecheck**

Run: `pnpm typecheck` Expected: 0 errors

- [ ] **Step 2: whole project Lint**

Run: `pnpm lint` Expected: 0 errors

- [ ] **Step 3: Build Authentication**

Run: `pnpm build` Expected: Build successfully

- [ ] **Step 4: Manual validation list**

- Start application Direct access to main interface (no login window)
- There is a login button on the top right corner (`TID_LOGIN_TRIGGER`) Click to pop up LoginDialog
- LoginDialog click "entry via account process" (`TID_OAUTH_LOGIN_BUTTON`) Browser open account login page
- Upon authentication, apply auto-entry back to login state, LoginDialog automatically closes
- Show users in the top right corner displayName + Exit button
- Show error information when authentication failed, try again
- Click "Quit" to return to unlogged-in and restore the top right corner to the "Register" button
- Application is still functional without login
