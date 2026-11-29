import {
  SUPABASE_PROVIDER_ID,
  type OAuthCachedSessionRestoreResult,
  type UserInfo,
} from "@pixcode/shared";

export type WebOAuthProviderId = typeof SUPABASE_PROVIDER_ID;

/** Session belongs to the repository; reads do not write, login/logout waits for persistence; subscriptions do not carry credentials. */
export interface WebAuthContract {
  startLogin(options?: {
    provider?: WebOAuthProviderId;
    signal?: AbortSignal;
    devReturnTo?: string;
    appReturnTo?: string;
    redirectUri?: string;
  }): Promise<void>;
  logout(): Promise<void>;
  restoreCachedSession(): Promise<UserInfo | null>;
  restoreCachedSessionState(): OAuthCachedSessionRestoreResult;
  getPixCodeJwtToken(): string | null;
  getSessionRevision(): string | null;
  getActiveAccount(): {
    displayName: string;
    avatarUrl?: string;
    provider: WebOAuthProviderId;
  } | null;
  subscribeSessionChange(listener: () => void): () => void;
}
export type WebAuthService = WebAuthContract;
