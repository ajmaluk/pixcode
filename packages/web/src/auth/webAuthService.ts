import { createBrowserNonce } from "#src/auth/oauthStateCodec.js";
import { SUPABASE_PROVIDER_ID, type UserInfo } from "@pixcode/shared";
import {
  BrowserOAuthCredentialRepo,
  type WebOAuthProviderId,
} from "./browserOAuthCredentialRepo.js";
import {
  buildOAuthState,
  buildReturnToCallbackUrl,
  buildWebRemoteOAuthRedirectUri,
  isTrustedDevReturnTo,
  parseOAuthState,
  parseOptionalUrl,
  resolveSafeAppReturnTo,
} from "./oauthStateCodec.js";
import {
  WEB_SUPABASE_OAUTH_CONFIG,
  type WebSupabaseOAuthConfig,
} from "./webSupabaseOAuthConfig.js";
import { SupabaseWebOAuthProvider } from "./supabaseWebOAuthProvider.js";

interface WebAuthServiceRuntime {
  assign(url: string): void;
  createNonce(): string;
  getCurrentHref(): string;
  getCurrentOrigin(): string;
  replace(url: string): void;
}

interface WebAuthServiceDependencies {
  config?: WebSupabaseOAuthConfig;
  provider?: SupabaseWebOAuthProvider;
  repo?: BrowserOAuthCredentialRepo;
  runtime?: WebAuthServiceRuntime;
}

interface WebAuthLoginOptions {
  signal?: AbortSignal;
  devReturnTo?: string;
  appReturnTo?: string;
  redirectUri?: string;
  provider?: WebOAuthProviderId;
}

export interface WebAuthCallbackResult {
  userInfo: UserInfo;
  appReturnTo: string | null;
}

function createDefaultRuntime(): WebAuthServiceRuntime {
  return {
    assign: (url) => {
      window.location.assign(url);
    },
    createNonce: createBrowserNonce,
    getCurrentHref: () => window.location.href,
    getCurrentOrigin: () => window.location.origin,
    replace: (url) => {
      window.location.replace(url);
    },
  };
}

function readCallbackState(url: string): string | null {
  const parsed = new URL(url);
  const fromSearch = parsed.searchParams.get("state")?.trim();
  if (fromSearch) return fromSearch;
  const hash = parsed.hash.startsWith("#") ? parsed.hash.slice(1) : parsed.hash;
  return new URLSearchParams(hash).get("state")?.trim() || null;
}

export class WebAuthService {
  private readonly config: WebSupabaseOAuthConfig;
  private readonly provider: SupabaseWebOAuthProvider;
  private readonly repo: BrowserOAuthCredentialRepo;
  private readonly runtime: WebAuthServiceRuntime;
  private loginController: AbortController | null = null;

  constructor(dependencies: WebAuthServiceDependencies = {}) {
    this.config = dependencies.config ?? WEB_SUPABASE_OAUTH_CONFIG;
    this.provider = dependencies.provider ?? new SupabaseWebOAuthProvider(this.config);
    this.repo = dependencies.repo ?? new BrowserOAuthCredentialRepo();
    this.runtime = dependencies.runtime ?? createDefaultRuntime();
  }

  async startLogin(options: WebAuthLoginOptions = {}): Promise<void> {
    this.loginController?.abort();
    const controller = new AbortController();
    this.loginController = controller;
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) controller.abort();
    const nonce = this.runtime.createNonce();
    let navigated = false;
    try {
      controller.signal.throwIfAborted();
      const expectedSession = await this.repo.beginLoginAttempt(nonce);
      controller.signal.throwIfAborted();
      if (!this.repo.ownsLoginAttempt(nonce, expectedSession))
        throw new Error("OAuth session was superseded");
      const appReturnTo = options.appReturnTo ?? this.runtime.getCurrentHref();
      const returnToOptions = { currentOrigin: this.runtime.getCurrentOrigin() };
      const redirectUri = buildWebRemoteOAuthRedirectUri(
        options.redirectUri ?? this.config.redirectUri,
        appReturnTo,
        returnToOptions,
      );
      const safeReturnTo = resolveSafeAppReturnTo(appReturnTo, returnToOptions);
      this.repo.savePendingLogin({
        nonce,
        provider: SUPABASE_PROVIDER_ID,
        redirectUri,
        expectedSession,
        ...(safeReturnTo ? { appReturnTo: safeReturnTo } : {}),
      });
      const state = buildOAuthState({
        nonce,
        app_return_to: appReturnTo,
        ...(options.devReturnTo
          ? {
              return_to: buildWebRemoteOAuthRedirectUri(
                options.devReturnTo,
                appReturnTo,
                returnToOptions,
              ),
            }
          : {}),
      });
      navigated = true;
      this.runtime.assign(this.provider.buildAuthorizeUrl({ state, redirectUri }));
    } finally {
      options.signal?.removeEventListener("abort", abort);
      if (this.loginController === controller) this.loginController = null;
      if (!navigated) {
        this.repo.takePendingLogin(nonce);
        await this.repo.finishLoginAttempt(nonce);
      }
    }
  }

  /** Called before rendering the callback page: "Sign in again" after failure returns to the initiating page. Read-only, does not consume pending. */
  resolveCallbackReturnTo(url: string): string | null {
    const state = readCallbackState(url);
    if (!state) return null;
    return resolveSafeAppReturnTo(parseOAuthState(state)?.app_return_to, {
      currentOrigin: this.runtime.getCurrentOrigin(),
    });
  }

  async handleCallback(url: string): Promise<WebAuthCallbackResult | null> {
    const callback = this.provider.parseCallbackParams(url);
    const statePayload = parseOAuthState(callback.state);
    if (!statePayload) {
      throw new Error("OAuth state is invalid");
    }

    const returnToUrl = parseOptionalUrl(statePayload.return_to);
    if (returnToUrl && returnToUrl.origin !== this.runtime.getCurrentOrigin()) {
      if (this.config.allowDevReturnToRedirect && isTrustedDevReturnTo(returnToUrl)) {
        const redirectUrl = buildReturnToCallbackUrl(returnToUrl.toString(), {
          ...(callback.accessToken ? { accessToken: callback.accessToken } : {}),
          ...(callback.refreshToken ? { refreshToken: callback.refreshToken } : {}),
          ...(callback.expiresIn ? { expiresIn: callback.expiresIn } : {}),
          ...(callback.tokenType ? { tokenType: callback.tokenType } : {}),
          ...(callback.error ? { error: callback.error } : {}),
          state: callback.state,
        });
        if (redirectUrl) {
          this.runtime.replace(redirectUrl);
          return null;
        }
      }
    }

    if (callback.error) {
      throw new Error(`OAuth login failed: ${callback.error}`);
    }
    if (!callback.accessToken) {
      throw new Error("OAuth callback missing session");
    }

    const pendingLogin = this.repo.takePendingLogin(statePayload.nonce);
    if (!pendingLogin) {
      throw new Error("OAuth CSRF check failed");
    }
    try {
      if (!this.repo.ownsLoginAttempt(pendingLogin.nonce, pendingLogin.expectedSession))
        throw new Error("OAuth session was superseded");
      const exchange = await this.provider.exchangeToken(callback);
      const token = exchange.tokenSet.pixcodeJwtToken ?? exchange.tokenSet.accessToken;
      if (
        !token ||
        !(await this.repo.commitPrimarySession(
          {
            provider: SUPABASE_PROVIDER_ID,
            pixcodeJwtToken: token,
            userInfo: exchange.userInfo,
            revision: this.runtime.createNonce(),
          },
          pendingLogin.expectedSession,
          pendingLogin.nonce,
        ))
      )
        throw new Error("OAuth session was superseded");
      this.repo.saveTokenSet(exchange.tokenSet, SUPABASE_PROVIDER_ID);
      this.repo.saveUserInfo(exchange.userInfo, SUPABASE_PROVIDER_ID);
      this.repo.setActiveProvider(SUPABASE_PROVIDER_ID);

      return {
        userInfo: exchange.userInfo,
        appReturnTo:
          resolveSafeAppReturnTo(statePayload.app_return_to, {
            currentOrigin: this.runtime.getCurrentOrigin(),
          }) ??
          pendingLogin.appReturnTo ??
          null,
      };
    } finally {
      await this.repo.finishLoginAttempt(pendingLogin.nonce);
    }
  }

  async restoreCachedSession(): Promise<UserInfo | null> {
    return this.repo.loadCachedSession();
  }

  restoreCachedSessionState() {
    return this.repo.loadCachedSessionState();
  }

  subscribeSessionChange(listener: () => void): () => void {
    return this.repo.subscribeSessionChange(listener);
  }

  getSessionRevision(): string | null {
    return this.repo.getSessionRevision();
  }

  getPixCodeJwtToken(): string | null {
    return this.repo.loadPixCodeJwtToken();
  }

  /** Display profile for the device page account row; read-only, does not participate in login judgment. */
  getActiveAccount(): {
    displayName: string;
    avatarUrl?: string;
    provider: WebOAuthProviderId;
  } | null {
    const account = this.repo.loadActiveAccount();
    if (!account) return null;
    const { userInfo, provider } = account;
    return {
      displayName: userInfo.displayName.trim() || userInfo.username,
      ...(userInfo.avatarUrl ? { avatarUrl: userInfo.avatarUrl } : {}),
      provider,
    };
  }

  async logout(): Promise<void> {
    this.loginController?.abort();
    await this.repo.clearSession();
  }
}

export function createWebAuthService(): WebAuthService {
  return new WebAuthService();
}
