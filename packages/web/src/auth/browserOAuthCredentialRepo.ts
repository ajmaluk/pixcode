import { createBrowserNonce } from "#src/auth/oauthStateCodec.js";
import type { WebOAuthProviderId } from "#src/auth/contract.js";
export type { WebOAuthProviderId } from "#src/auth/contract.js";
import {
  SUPABASE_PROVIDER_ID,
  type OAuthProviderId,
  type OAuthTokenSet,
  type OAuthCachedSessionRestoreResult,
  type UserInfo,
  resolveJwtExpiration,
} from "@pixcode/shared";
import { toUserInfo } from "./supabaseWebOAuthProvider.js";

const ACTIVE_PROVIDER_KEY = "oauth:active_provider";
const PIXCODE_JWT_TOKEN_KEY = "pixcodejwttoken";
const SUPABASE_ACCESS_TOKEN_KEY = "oauth:supabase:access_token";
const SUPABASE_REFRESH_TOKEN_KEY = "oauth:supabase:refresh_token";
const SUPABASE_USER_INFO_KEY = "oauth:supabase:user_info";
const OAUTH_PENDING_LOGINS_KEY = "oauth_pending_logins";
const BROWSER_SESSION_KEY = "oauth:browser_session";
const LOGIN_ATTEMPT_KEY = "oauth:browser_login_attempt";
const SESSION_EPOCH_KEY = "oauth:browser_session_epoch";
// Multiple tabs in the same browser can initiate login simultaneously; keep only the most recent few so abandoned logins do not accumulate indefinitely.
const MAX_PENDING_LOGINS = 5;

export function isWebOAuthProviderId(value: unknown): value is WebOAuthProviderId {
  return value === SUPABASE_PROVIDER_ID;
}

function providerKeys(_provider: WebOAuthProviderId): {
  accessToken: string;
  refreshToken: string;
  userInfo: string;
} {
  return {
    accessToken: SUPABASE_ACCESS_TOKEN_KEY,
    refreshToken: SUPABASE_REFRESH_TOKEN_KEY,
    userInfo: SUPABASE_USER_INFO_KEY,
  };
}

interface BrowserOAuthSession {
  version: 1;
  provider: WebOAuthProviderId;
  userInfo: UserInfo;
  pixcodeJwtToken: string;
  revision: string;
}

interface BrowserOAuthCredentialRepoStorage {
  localStorage: Storage;
}

/** One outbound login redirect: the callback page uses it to verify state and complete login with the same callback URL. */
export interface PendingOAuthLogin {
  nonce: string;
  provider: WebOAuthProviderId;
  redirectUri: string;
  expectedSession: string;
  appReturnTo?: string;
}

function isPendingOAuthLogin(value: unknown): value is PendingOAuthLogin {
  if (!value || typeof value !== "object") return false;
  const login = value as Partial<Record<keyof PendingOAuthLogin, unknown>>;
  return (
    typeof login.nonce === "string" &&
    hasText(login.nonce) &&
    isWebOAuthProviderId(login.provider) &&
    typeof login.redirectUri === "string" &&
    hasText(login.redirectUri) &&
    typeof login.expectedSession === "string" &&
    hasText(login.expectedSession) &&
    (login.appReturnTo === undefined || typeof login.appReturnTo === "string")
  );
}

interface BrowserOAuthCredentialRepoOptions {
  now?: () => number;
}

function getBrowserStorage(): BrowserOAuthCredentialRepoStorage {
  return { localStorage: window.localStorage };
}

function hasText(value: string | null): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Browser OAuth credential repository: centralizes localStorage reads/writes to avoid scattered auth state checks in business logic. */
export class BrowserOAuthCredentialRepo {
  private readonly localStorage: Storage;
  private readonly now: () => number;

  constructor(
    storage: BrowserOAuthCredentialRepoStorage = getBrowserStorage(),
    options: BrowserOAuthCredentialRepoOptions = {},
  ) {
    this.localStorage = storage.localStorage;
    this.now = options.now ?? Date.now;
  }

  private readPrimarySession(): BrowserOAuthSession | null {
    try {
      const raw = this.localStorage.getItem(BROWSER_SESSION_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw) as BrowserOAuthSession;
      const userInfo = toUserInfo(session.userInfo);
      return session.version === 1 &&
        isWebOAuthProviderId(session.provider) &&
        userInfo &&
        userInfo.id !== "unknown" &&
        hasText(session.pixcodeJwtToken) &&
        hasText(session.revision)
        ? { ...session, userInfo }
        : null;
    } catch {
      return null;
    }
  }

  private sessionSnapshot(): string {
    return JSON.stringify(
      [
        BROWSER_SESSION_KEY,
        SESSION_EPOCH_KEY,
        ACTIVE_PROVIDER_KEY,
        PIXCODE_JWT_TOKEN_KEY,
        SUPABASE_ACCESS_TOKEN_KEY,
        SUPABASE_REFRESH_TOKEN_KEY,
        SUPABASE_USER_INFO_KEY,
      ].map((key) => this.localStorage.getItem(key)),
    );
  }

  private withSessionLock<T>(run: () => T): Promise<T> {
    if (!navigator.locks)
      return Promise.reject(new Error("Browser session locking is unavailable"));
    return navigator.locks.request("pixcode-browser-oauth", run);
  }

  beginLoginAttempt(nonce: string): Promise<string> {
    return this.withSessionLock(() => {
      this.localStorage.setItem(LOGIN_ATTEMPT_KEY, nonce);
      return this.sessionSnapshot();
    });
  }

  ownsLoginAttempt(nonce: string, expected: string): boolean {
    return (
      this.localStorage.getItem(LOGIN_ATTEMPT_KEY) === nonce && this.sessionSnapshot() === expected
    );
  }

  finishLoginAttempt(nonce: string): Promise<void> {
    if (this.localStorage.getItem(LOGIN_ATTEMPT_KEY) !== nonce) return Promise.resolve();
    // Browsers without Web Locks do not create new attempts; cleaning up old attempts must not mask the original login error.
    if (!navigator.locks) return Promise.resolve();
    return this.withSessionLock(() => {
      if (this.localStorage.getItem(LOGIN_ATTEMPT_KEY) === nonce)
        this.localStorage.removeItem(LOGIN_ATTEMPT_KEY);
    });
  }

  commitPrimarySession(
    session: Omit<BrowserOAuthSession, "version">,
    expected: string,
    nonce: string,
    signal?: AbortSignal,
  ): Promise<boolean> {
    return this.withSessionLock(() => {
      // Stale ready/callback results from other tabs must not overwrite a new login or logout; check and single-record commit share one lock.
      if (
        signal?.aborted ||
        this.sessionSnapshot() !== expected ||
        this.localStorage.getItem(LOGIN_ATTEMPT_KEY) !== nonce
      )
        return false;
      this.localStorage.setItem(BROWSER_SESSION_KEY, JSON.stringify({ version: 1, ...session }));
      this.localStorage.removeItem(LOGIN_ATTEMPT_KEY);
      window.dispatchEvent(new Event("pixcode-browser-auth-change"));
      return true;
    });
  }

  subscribeSessionChange(listener: () => void): () => void {
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key.startsWith("oauth:") ||
        event.key === PIXCODE_JWT_TOKEN_KEY
      )
        listener();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pixcode-browser-auth-change", listener);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pixcode-browser-auth-change", listener);
    };
  }

  getSessionRevision(): string | null {
    if (this.localStorage.getItem(BROWSER_SESSION_KEY) !== null)
      return this.readPrimarySession()?.revision ?? null;
    const account = this.loadActiveAccount();
    return account
      ? JSON.stringify([
          account.provider,
          account.userInfo,
          this.localStorage.getItem(SESSION_EPOCH_KEY),
        ])
      : null;
  }

  clearSession(): Promise<void> {
    // Allow logout even without Web Locks; new logins do not support lockless commits, so this cleanup cannot race with a concurrent commit.
    if (!navigator.locks) {
      this.clearAll();
      return Promise.resolve();
    }
    return this.withSessionLock(() => this.clearAll());
  }

  saveTokenSet(tokenSet: OAuthTokenSet, provider: WebOAuthProviderId): void {
    const keys = providerKeys(provider);
    this.localStorage.setItem(keys.accessToken, tokenSet.accessToken);
    if (tokenSet.refreshToken) {
      this.localStorage.setItem(keys.refreshToken, tokenSet.refreshToken);
    } else {
      this.localStorage.removeItem(keys.refreshToken);
    }
    const pixcodeJwtToken = tokenSet.pixcodeJwtToken ?? tokenSet.accessToken;
    if (pixcodeJwtToken) {
      this.localStorage.setItem(PIXCODE_JWT_TOKEN_KEY, pixcodeJwtToken);
    } else {
      this.localStorage.removeItem(PIXCODE_JWT_TOKEN_KEY);
    }
  }

  saveUserInfo(user: unknown, provider: WebOAuthProviderId): void {
    const rawUserInfo = JSON.stringify(user);
    this.localStorage.setItem(providerKeys(provider).userInfo, rawUserInfo);
  }

  setActiveProvider(provider: WebOAuthProviderId | null): void {
    if (!provider) {
      this.localStorage.removeItem(ACTIVE_PROVIDER_KEY);
      return;
    }

    this.localStorage.setItem(ACTIVE_PROVIDER_KEY, provider);
  }

  getActiveProvider(): OAuthProviderId | null {
    if (this.localStorage.getItem(BROWSER_SESSION_KEY) !== null)
      return this.readPrimarySession()?.provider ?? null;
    return this.localStorage.getItem(ACTIVE_PROVIDER_KEY);
  }

  loadCachedSession(): UserInfo | null {
    const result = this.loadCachedSessionState();
    return result.status === "authenticated" ? result.userInfo : null;
  }

  /**
   * Read-only account display profile (device page account row). Not a login gate: does not validate JWT or clear incomplete credentials,
   * otherwise rendering the list once could log out prematurely; login truth is still determined by loadCachedSessionState / JWT.
   */
  loadActiveAccount(): { provider: WebOAuthProviderId; userInfo: UserInfo } | null {
    try {
      if (this.localStorage.getItem(BROWSER_SESSION_KEY) !== null) {
        const session = this.readPrimarySession();
        return session ? { provider: session.provider, userInfo: session.userInfo } : null;
      }
      const provider = this.localStorage.getItem(ACTIVE_PROVIDER_KEY);
      if (!isWebOAuthProviderId(provider)) return null;
      const rawUserInfo = this.localStorage.getItem(providerKeys(provider).userInfo);
      if (!hasText(rawUserInfo)) return null;
      const userInfo = toUserInfo(JSON.parse(rawUserInfo));
      return userInfo ? { provider, userInfo } : null;
    } catch {
      return null;
    }
  }

  loadCachedSessionState(): OAuthCachedSessionRestoreResult {
    if (this.localStorage.getItem(BROWSER_SESSION_KEY) !== null) {
      const session = this.readPrimarySession();
      if (!session) return { status: "signed-out" };
      return resolveJwtExpiration(session.pixcodeJwtToken, this.now()).kind === "expired"
        ? { status: "reauthentication-required", reason: "jwt-expired" }
        : { status: "authenticated", userInfo: session.userInfo };
    }
    const activeProvider = this.localStorage.getItem(ACTIVE_PROVIDER_KEY);
    const pixcodeJwtToken = this.localStorage.getItem(PIXCODE_JWT_TOKEN_KEY);
    const keys = isWebOAuthProviderId(activeProvider) ? providerKeys(activeProvider) : null;
    const accessToken = keys ? this.localStorage.getItem(keys.accessToken) : null;
    const rawUserInfo = keys ? this.localStorage.getItem(keys.userInfo) : null;

    if (!keys || !hasText(pixcodeJwtToken) || !hasText(accessToken) || !hasText(rawUserInfo)) {
      return { status: "signed-out" };
    }

    if (resolveJwtExpiration(pixcodeJwtToken, this.now()).kind === "expired") {
      // Web localStorage previously only checked whether JWT existed, restoring a pseudo-logged-in state even after expiration.
      return { status: "reauthentication-required", reason: "jwt-expired" };
    }

    try {
      const userInfo = toUserInfo(JSON.parse(rawUserInfo));
      if (userInfo) {
        return { status: "authenticated", userInfo };
      }
    } catch {
      // localStorage may contain legacy or manually written malformed JSON.
      // Return logged-out as read-only here to prevent rendering or stale read tasks from clearing a new session.
    }

    return { status: "signed-out" };
  }

  loadPixCodeJwtToken(): string | null {
    // loadCachedSessionState is read-only; optional config reads will not clear expired or incomplete login state.
    const session = this.loadCachedSessionState();
    if (session.status !== "authenticated") return null;
    return (
      this.readPrimarySession()?.pixcodeJwtToken ??
      this.localStorage.getItem(PIXCODE_JWT_TOKEN_KEY)?.trim() ??
      null
    );
  }

  clearAll(): void {
    const keys: string[] = [];
    for (let index = 0; index < this.localStorage.length; index += 1) {
      const key = this.localStorage.key(index);
      if (key && (key.startsWith("oauth:") || key === PIXCODE_JWT_TOKEN_KEY)) keys.push(key);
    }
    for (const key of keys) this.localStorage.removeItem(key);
    this.localStorage.removeItem(OAUTH_PENDING_LOGINS_KEY);
    // Even if already logged out, invalidate in-flight stale callbacks so clearing is not misclassified as unchanged.
    this.localStorage.setItem(SESSION_EPOCH_KEY, createBrowserNonce());
    window.dispatchEvent(new Event("pixcode-browser-auth-change"));
  }

  /**
   * Remember this outbound login redirect, keyed by nonce.
   *
   * Fix: nonce/provider/callbackUrl were previously stored in the initiating page's sessionStorage. Some mobile browsers open the OAuth
   * callback in a different tab or discard and recreate the initiating tab, so the callback page could not read the nonce and failed with
   * "OAuth CSRF check failed" before exchanging tokens, failing on retry too. Storing in same-origin localStorage allows any tab in the
   * same browser to complete the callback; nonce remains random and single-use, preserving CSRF validation strength.
   */
  savePendingLogin(login: PendingOAuthLogin): void {
    const logins = this.readPendingLogins().filter((pending) => pending.nonce !== login.nonce);
    this.writePendingLogins([...logins, login].slice(-MAX_PENDING_LOGINS));
  }

  /** Pop and delete the login record for nonce; leave other tabs' records untouched if not found. */
  takePendingLogin(nonce: string): PendingOAuthLogin | null {
    const logins = this.readPendingLogins();
    const login = logins.find((pending) => pending.nonce === nonce);
    if (!login) return null;
    this.writePendingLogins(logins.filter((pending) => pending !== login));
    return login;
  }

  private readPendingLogins(): PendingOAuthLogin[] {
    const raw = this.localStorage.getItem(OAUTH_PENDING_LOGINS_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isPendingOAuthLogin) : [];
    } catch {
      // Corrupted records cannot be treated as the current login; the next login attempt will overwrite them.
      return [];
    }
  }

  private writePendingLogins(logins: PendingOAuthLogin[]): void {
    if (logins.length > 0) {
      this.localStorage.setItem(OAUTH_PENDING_LOGINS_KEY, JSON.stringify(logins));
    } else {
      this.localStorage.removeItem(OAUTH_PENDING_LOGINS_KEY);
    }
  }
}
