import type {
  ApiClient,
  OAuthCallbackParams,
  OAuthProviderId,
  OAuthProviderMeta,
  OAuthTokenSet,
  OAuthUserProfile,
} from "@pixcode/shared";
import { readApiJson } from "../../providers/api/apiJson.js";
import { parseOAuthLoginAttribution } from "../callbackAttribution.js";
import type { OAuthProviderRuntimeConfig } from "../runtimeConfig.js";
import type { OAuthProviderAdapter, OAuthProviderContext } from "./providerAdapter.js";

interface SupabaseTokenPayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  msg?: string;
  error_description?: string;
  message?: string;
}

interface SupabaseUserPayload {
  id?: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
    avatar_url?: string;
    picture?: string;
  };
}

const SUPABASE_TIMEOUT_MS = 30_000;

function mergedParams(url: URL): URLSearchParams {
  const params = new URLSearchParams(url.searchParams);
  const hash = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  for (const [key, value] of new URLSearchParams(hash)) {
    if (!params.has(key)) params.set(key, value);
  }
  return params;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function toTokenSet(payload: SupabaseTokenPayload, now: () => number): OAuthTokenSet {
  const accessToken = readString(payload.access_token);
  if (!accessToken) {
    throw new Error(
      payload.msg || payload.error_description || payload.message || "Supabase session missing",
    );
  }
  const refreshToken = readString(payload.refresh_token);
  const expiresIn = typeof payload.expires_in === "number" ? payload.expires_in : undefined;
  return {
    accessToken,
    pixcodeJwtToken: accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    ...(expiresIn && Number.isFinite(expiresIn) ? { expiresAt: now() + expiresIn * 1000 } : {}),
  };
}

export class SupabaseProviderAdapter implements OAuthProviderAdapter {
  readonly providerId: OAuthProviderId;
  readonly meta: OAuthProviderMeta;
  readonly redirectUri: string;
  readonly apiClient: ApiClient;

  constructor(
    private config: OAuthProviderRuntimeConfig,
    apiClient: ApiClient,
  ) {
    this.providerId = config.id;
    this.meta = {
      id: config.id,
      displayName: config.displayName,
      enabled: config.enabled,
      order: config.order,
    };
    this.redirectUri = config.redirectUri;
    this.apiClient = apiClient;
  }

  parseCallbackParams(url: string): OAuthCallbackParams {
    const params = mergedParams(new URL(url));
    const state = params.get("state")?.trim();
    const accessToken = params.get("access_token")?.trim();
    if (!state || !accessToken) {
      throw new Error("PixCode sign-in callback is missing state or access_token");
    }
    const refreshToken = params.get("refresh_token")?.trim() || undefined;
    const expiresInRaw = Number(params.get("expires_in"));
    const expiresIn = Number.isFinite(expiresInRaw) && expiresInRaw > 0 ? expiresInRaw : undefined;
    const tokenType = params.get("token_type")?.trim() || undefined;
    const attribution = parseOAuthLoginAttribution(params);
    return {
      state,
      code: accessToken,
      session: {
        accessToken,
        ...(refreshToken ? { refreshToken } : {}),
        ...(expiresIn ? { expiresIn } : {}),
        ...(tokenType ? { tokenType } : {}),
      },
      ...(attribution ? { attribution } : {}),
    };
  }

  buildAuthorizeUrl(context: OAuthProviderContext): string {
    const url = new URL(this.config.authorizeUrl);
    url.searchParams.set("state", context.state);
    return url.toString();
  }

  async exchangeToken(
    params: OAuthCallbackParams,
    context: OAuthProviderContext,
  ): Promise<OAuthTokenSet> {
    if (!params.session?.accessToken) {
      throw new Error("PixCode sign-in callback did not include a Supabase session");
    }
    return toTokenSet(
      {
        access_token: params.session.accessToken,
        refresh_token: params.session.refreshToken,
        expires_in: params.session.expiresIn,
        token_type: params.session.tokenType,
      },
      context.now,
    );
  }

  async fetchUserInfo(tokenSet: OAuthTokenSet): Promise<OAuthUserProfile> {
    const user = await readApiJson<SupabaseUserPayload>(this.apiClient, this.config.userinfoUrl, {
      method: "GET",
      timeoutMs: SUPABASE_TIMEOUT_MS,
      headers: {
        apikey: this.config.appId,
        Authorization: `Bearer ${tokenSet.accessToken}`,
      },
      authFailurePolicy: "caller-handled",
    });
    const id = readString(user.id);
    if (!id) throw new Error("Supabase user response is missing id");
    const email = readString(user.email);
    const displayName =
      readString(user.user_metadata?.full_name) ??
      readString(user.user_metadata?.name) ??
      email ??
      id;
    const avatarUrl =
      readString(user.user_metadata?.avatar_url) ?? readString(user.user_metadata?.picture);
    return {
      id,
      username: email ?? displayName,
      displayName,
      ...(avatarUrl ? { avatarUrl } : {}),
      rawProfile: user,
    };
  }

  async refreshToken(
    tokenSet: OAuthTokenSet,
    context: OAuthProviderContext,
  ): Promise<OAuthTokenSet> {
    if (!tokenSet.refreshToken) throw new Error("PixCode session is missing refresh_token");
    const payload = await readApiJson<SupabaseTokenPayload>(
      this.apiClient,
      `${this.config.tokenUrl}?grant_type=refresh_token`,
      {
        method: "POST",
        timeoutMs: SUPABASE_TIMEOUT_MS,
        headers: { apikey: this.config.appId, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: tokenSet.refreshToken }),
        authFailurePolicy: "caller-handled",
      },
    );
    return toTokenSet(payload, context.now);
  }

  normalizeError(error: unknown): Error {
    return error instanceof Error ? error : new Error(`PixCode sign-in failed: ${String(error)}`);
  }
}
