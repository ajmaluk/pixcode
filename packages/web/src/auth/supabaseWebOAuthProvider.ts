import type { OAuthTokenSet, UserInfo } from "@pixcode/shared";

export interface WebSupabaseOAuthProviderConfig {
  authorizeUrl: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  redirectUri: string;
}

export interface WebSupabaseOAuthCallbackParams {
  state: string;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  tokenType?: string;
  error?: string;
}

export interface WebSupabaseTokenExchangeResult {
  tokenSet: OAuthTokenSet;
  userInfo: UserInfo;
  rawUserInfo: unknown;
}

interface SupabaseUserPayload {
  id?: unknown;
  email?: unknown;
  user_metadata?: {
    full_name?: unknown;
    name?: unknown;
    avatar_url?: unknown;
    picture?: unknown;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function toUserInfo(user: unknown): UserInfo | null {
  if (!isRecord(user)) return null;

  if (
    typeof user.id === "string" &&
    typeof user.username === "string" &&
    typeof user.displayName === "string"
  ) {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      ...(typeof user.avatarUrl === "string" && user.avatarUrl.trim()
        ? { avatarUrl: user.avatarUrl.trim() }
        : {}),
    };
  }

  const payload = user as SupabaseUserPayload;
  const id = readString(payload.id);
  if (!id) return null;
  const email = readString(payload.email);
  const displayName =
    readString(payload.user_metadata?.full_name) ??
    readString(payload.user_metadata?.name) ??
    email ??
    id;
  const avatarUrl =
    readString(payload.user_metadata?.avatar_url) ?? readString(payload.user_metadata?.picture);
  return {
    id,
    username: email ?? displayName,
    displayName,
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

function mergedCallbackParams(url: string): URLSearchParams {
  const parsed = new URL(url);
  const params = new URLSearchParams(parsed.searchParams);
  const hash = parsed.hash.startsWith("#") ? parsed.hash.slice(1) : parsed.hash;
  for (const [key, value] of new URLSearchParams(hash)) {
    if (!params.has(key)) params.set(key, value);
  }
  return params;
}

export class SupabaseWebOAuthProvider {
  constructor(
    private readonly config: WebSupabaseOAuthProviderConfig,
    private readonly now: () => number = Date.now,
  ) {}

  buildAuthorizeUrl(params: { state: string; redirectUri?: string }): string {
    const url = new URL(this.config.authorizeUrl);
    url.searchParams.set("state", params.state);
    url.searchParams.set("redirect_to", params.redirectUri ?? this.config.redirectUri);
    return url.toString();
  }

  parseCallbackParams(url: string): WebSupabaseOAuthCallbackParams {
    const params = mergedCallbackParams(url);
    const state = params.get("state")?.trim();
    if (!state) throw new Error("OAuth callback missing state");
    const expiresInRaw = Number(params.get("expires_in"));
    const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : undefined;
    const error =
      params.get("error_description")?.trim() || params.get("error")?.trim() || undefined;
    return {
      state,
      ...(params.get("access_token")?.trim()
        ? { accessToken: params.get("access_token")!.trim() }
        : {}),
      ...(params.get("refresh_token")?.trim()
        ? { refreshToken: params.get("refresh_token")!.trim() }
        : {}),
      ...(expiresIn ? { expiresIn } : {}),
      ...(params.get("token_type")?.trim() ? { tokenType: params.get("token_type")!.trim() } : {}),
      ...(error ? { error } : {}),
    };
  }

  async exchangeToken(
    params: WebSupabaseOAuthCallbackParams,
  ): Promise<WebSupabaseTokenExchangeResult> {
    if (!params.accessToken) throw new Error("PixCode sign-in callback is missing a session");
    const response = await fetch(`${this.config.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: this.config.supabasePublishableKey,
        Authorization: `Bearer ${params.accessToken}`,
      },
    });
    if (!response.ok) {
      throw new Error(`PixCode sign-in verification failed with HTTP ${response.status}`);
    }
    const rawUserInfo: unknown = await response.json();
    const userInfo = toUserInfo(rawUserInfo);
    if (!userInfo) throw new Error("PixCode sign-in response is missing user info");
    return {
      tokenSet: {
        accessToken: params.accessToken,
        pixcodeJwtToken: params.accessToken,
        ...(params.refreshToken ? { refreshToken: params.refreshToken } : {}),
        ...(params.expiresIn ? { expiresAt: this.now() + params.expiresIn * 1000 } : {}),
      },
      userInfo,
      rawUserInfo,
    };
  }
}
