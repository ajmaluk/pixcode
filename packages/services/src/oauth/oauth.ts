import type {
  OAuthCachedSessionRestoreResult,
  OAuthAccountAvailability,
  OAuthWebsiteSession,
  OAuthCallbackResult,
  OAuthProviderId,
  OAuthProviderMeta,
  OAuthSessionState,
  OAuthStartResponse,
  UserInfo,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import type { Event } from "@pixcode/rpc";
import { createServiceDescriptor } from "../descriptors.js";

/**
 * OAuth authentication service
 *
 * Runs in the host process and is responsible for all business logic of the OAuth process:
 * Provider management, state life cycle, token exchange, and credential storage.
 */
export interface IOAuthService {
  /** Published after credential changes are completed, before provider cleanup and caller's UI/setup post-processing. */
  readonly onDidChangeSession: Event<OAuthSessionState>;

  /** Get the list of available providers (only returns enabled=true) */
  getProviders(): Promise<OAuthProviderMeta[]>;

  /** Get the current active provider */
  getActiveProvider(): Promise<OAuthProviderId | null>;

  /** Only the package capabilities of the current subject are returned, without revealing the credentials. */
  getAccountAvailability(): Promise<OAuthAccountAvailability>;

  /** Atomic reading of handover materials embedded in trusted web pages; associated business credentials are not returned. */
  getWebsiteSession(): Promise<OAuthWebsiteSession | null>;

  /** Safely supplement the association of the current subject; failure will not clear existing logins. */
  refreshAccountProfile(
    expected?: Pick<OAuthAccountAvailability, "loginProvider" | "userId" | "sessionRevision">,
  ): Promise<OAuthAccountAvailability>;

  /** Restore the session display state from the local cache at startup: successfully return user information, without remote token verification */
  restoreCachedSession(): Promise<UserInfo | null>;

  /** Restore the local display state and distinguish between those who have never logged in and those who need to re-authenticate after the JWT expires. */
  restoreCachedSessionState(): Promise<OAuthCachedSessionRestoreResult>;

  /** Explicitly verify the current provider session: return user information successfully, return null if failed or expired */
  restoreSession(): Promise<UserInfo | null>;

  /**
   * Initiate OAuth: specify provider, generate state, return authorize URL
   * The state is reported to the main process by the renderer for deep link routing.
   */
  startOAuth(provider: OAuthProviderId): Promise<OAuthStartResponse>;

  /** Use the backend short-term flow to initiate OAuth; unsupported providers maintain the original flow. */
  startOAuthWithPolling(provider: OAuthProviderId): Promise<OAuthStartResponse>;

  /** Query the current backend OAuth flow; return null if the query time has not yet arrived, it is still pending or there is no flow. */
  pollPendingOAuth(): Promise<OAuthCallbackResult | null>;

  /**
   * Process OAuth callbacks: verify state; change tokens and store credentials when code is provided, persist attribution information when only attribution parameters are provided
   * The received callback returns null due to cancellation or invalidation of the new flow, and is silently ignored by the caller.
   * @param url - full deep link URL
   */
  handleCallback(url: string): Promise<OAuthCallbackResult | null>;

  /**
   * refresh token
   * @param provider - optional; use active provider if not passed
   */
  refreshToken(provider?: OAuthProviderId): Promise<void>;

  /**
   * Log out of provider
   * @param provider - optional; log out active provider if not passed
   */
  logout(provider?: OAuthProviderId): Promise<void>;

  /** Log out of all providers */
  logoutAll(): Promise<void>;

  /**
   * Cancel pending OAuth
   * @param provider - optional; cancel the current pending if not passed
   */
  cancelPending(provider?: OAuthProviderId): Promise<void>;
}

export const IOAuthService = createServiceDescriptor<IOAuthService>(ServiceChannels.OAuth);
