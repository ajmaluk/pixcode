import type { ProviderFamilyDomain } from "./model-provider-family.js";

/**
 * OAuth realm type definition
 *
 * Description: Sensitive information (such as appSecret) and provider default endpoint configuration
 * It is only allowed to be placed in the provider module of services and cannot be placed in the shared layer.
 */

export const SUPABASE_PROVIDER_ID = "supabase" as const;

export function isSupabaseOAuthProvider(provider: string | null | undefined): boolean {
  return provider === SUPABASE_PROVIDER_ID;
}

export function isBuiltinOAuthProvider(provider: string): boolean {
  return isSupabaseOAuthProvider(provider);
}

/** Currently supported Host/CLI writers are jointly maintained to identify different submissions for repeated logins with the same account. */
export const OAUTH_SESSION_REVISION_KEY = "oauth:session_revision" as const;

/** Credential decryption failure error prefix */
export const CREDENTIAL_DECRYPT_ERROR_PREFIX = "Credential decryption failed: " as const;

/** Stable error code for credential decryption failure */
export const CREDENTIAL_DECRYPT_ERROR_CODE = "PIXCODE_CREDENTIAL_DECRYPT_FAILED" as const;

/** Determine whether the error comes from local credential decryption failure */
export function isCredentialDecryptError(error: unknown): boolean {
  const code = readCredentialErrorCode(error);
  if (code) {
    return code === CREDENTIAL_DECRYPT_ERROR_CODE;
  }

  // Compatible with old payloads with historical errors and cross-border loss of code; new errors should give priority to carrying stable code.
  if (readCredentialErrorMessage(error).startsWith(CREDENTIAL_DECRYPT_ERROR_PREFIX)) {
    return true;
  }

  return false;
}

function readCredentialErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String((error as { code?: unknown }).code ?? "");
  }

  return "";
}

function readCredentialErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    return String((error as { message?: unknown }).message ?? "");
  }

  return "";
}

/** OAuth provider identification */
export type OAuthProviderId =
  | typeof SUPABASE_PROVIDER_ID
  | (string & { readonly __oauthProviderBrand?: never });

/** Provider displays meta information */
export interface OAuthProviderMeta {
  id: OAuthProviderId;
  displayName: string;
  enabled: boolean;
  order: number;
}

/** Initiate OAuth request */
export interface OAuthStartRequest {
  provider: OAuthProviderId;
}

/** Initiate OAuth return */
export interface OAuthStartResponse {
  provider: OAuthProviderId;
  authorizeUrl: string;
  state: string;
}

/** Apply login callback result */
export interface OAuthSessionCallbackResult {
  kind: "session";
  provider: OAuthProviderId;
  userInfo: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
  };
}

/** OAuth deep link callback result that only carries attribution parameters */
export interface OAuthAttributionCallbackResult {
  kind: "attribution";
  provider: OAuthProviderId;
  attribution: OAuthLoginAttribution;
}

/** A late deep link after the same login has been completed by polling; the caller simply ignores it. */
export interface OAuthDuplicateCallbackResult {
  kind: "duplicate";
  provider: OAuthProviderId;
}

/** OAuth callback normalized results */
export type OAuthCallbackResult =
  | OAuthSessionCallbackResult
  | OAuthAttributionCallbackResult
  | OAuthDuplicateCallbackResult;

/** The state reporting structure used by the Main process when routing deep links */
export interface OAuthStateRegistration {
  state: string;
  provider?: OAuthProviderId;
}

/** Normalized callback parameters */
export interface OAuthCallbackParams {
  state: string;
  code: string;
  attribution?: OAuthLoginAttribution;
  session?: {
    accessToken: string;
    refreshToken?: string;
    expiresIn?: number;
    tokenType?: string;
  };
}

/** OAuth login attribution parameters: from official website transfer page or delivery link */
export interface OAuthLoginAttribution {
  channel_id?: string;
  utm_source?: string;
  utm_campaign?: string;
}

/** Normalized token structure */
export interface OAuthTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  pixcodeJwtToken?: string;
}

export interface UserInfo {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
}

export type OAuthCachedSessionRestoreResult =
  | { status: "authenticated"; userInfo: UserInfo }
  | { status: "signed-out" }
  | { status: "reauthentication-required"; reason: "jwt-expired" };

/** Security projection of account capabilities; no access tokens or original backend responses are allowed here. */
export interface OAuthAccountAvailability {
  loginProvider: OAuthProviderId | null;
  userId: string | null;
  sessionRevision: string | null;
  families: ProviderFamilyDomain[];
}

/** Main session handover for trusted embedded web pages. Business credentials remain on the Host. */
export interface OAuthWebsiteSession {
  loginProvider: OAuthProviderId;
  userId: string;
  sessionRevision: string | null;
  pixcodeJwtToken: string | null;
  legacyOAuthToken: string | null;
}

/** OAuth owner has completed the session credential change; does not carry user information or token. */
export type OAuthSessionState = "signed-in" | "signed-out";

/** After detecting that the PixCode JWT is invalid, the Host notifies the Renderer to display confirmation and restart. */
export const PIXCODE_JWT_INVALID_BROADCAST_CHANNEL = "auth:pixcode-jwt-invalid";

export type JwtExpirationResult =
  | { kind: "valid"; expiresAt: number }
  | { kind: "expired"; expiresAt: number }
  | { kind: "unknown" };

/**
 * It only parses the exp of JWT to determine the local life cycle and does not undertake signature verification.
 * There is no way to prove that expired historical or non-standard tokens remain compatible, and the final validity is still determined by the server.
 */
export function resolveJwtExpiration(
  token: string,
  now = Date.now(),
  clockSkewMs = 30_000,
): JwtExpirationResult {
  try {
    const payloadSegment = token.split(".")[1];
    if (!payloadSegment) {
      return { kind: "unknown" };
    }

    const normalized = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const decoded = globalThis.atob(padded);
    const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: unknown };
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= 0) {
      return { kind: "unknown" };
    }

    const expiresAt = payload.exp * 1_000;
    return now + Math.max(0, clockSkewMs) >= expiresAt
      ? { kind: "expired", expiresAt }
      : { kind: "valid", expiresAt };
  } catch {
    return { kind: "unknown" };
  }
}

/** Normalized user information */
export interface OAuthUserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  rawProfile?: unknown;
}

/** Logout range */
export type OAuthLogoutScope = "active" | "all";
