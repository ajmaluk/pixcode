import type { WebSupabaseOAuthProviderConfig } from "./supabaseWebOAuthProvider.js";
import { buildPixCodeEndpointUrls, DEFAULT_PIXCODE_ENDPOINT_ORIGIN } from "@pixcode/shared";

interface WebImportMetaEnv {
  VITE_DEV_ORIGIN?: string;
  VITE_PIXCODE_BASE_URL?: string;
  VITE_PIXCODE_ENDPOINT_ORIGIN?: string;
  VITE_PIXCODE_ACCOUNT_URL?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_WEB_REMOTE_ALLOW_DEV_RETURN_TO?: string;
}

export interface WebSupabaseOAuthConfig extends WebSupabaseOAuthProviderConfig {
  devOrigin?: string;
  shareRedirectUri: string;
  allowDevReturnToRedirect: boolean;
}

const DEFAULT_SUPABASE_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable__372Z7W5fFUF2OSBUEHw7Q_7xL1r94S";

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/u, "");
}

export function createWebSupabaseOAuthConfig(env: WebImportMetaEnv = {}): WebSupabaseOAuthConfig {
  const devOrigin = env.VITE_DEV_ORIGIN?.trim().replace(/\/$/, "");
  const pixcodeOrigin = normalizeBaseUrl(
    env.VITE_PIXCODE_BASE_URL?.trim() ||
      env.VITE_PIXCODE_ENDPOINT_ORIGIN?.trim() ||
      DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
  );
  const pixcodeEndpointUrls = buildPixCodeEndpointUrls(pixcodeOrigin);

  return {
    authorizeUrl: env.VITE_PIXCODE_ACCOUNT_URL?.trim() || `${pixcodeOrigin}/account`,
    supabaseUrl: normalizeBaseUrl(env.VITE_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL),
    supabasePublishableKey:
      env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      env.VITE_SUPABASE_ANON_KEY?.trim() ||
      DEFAULT_SUPABASE_PUBLISHABLE_KEY,
    redirectUri: pixcodeEndpointUrls.webRemoteCallbackUrl,
    shareRedirectUri: pixcodeEndpointUrls.webShareCallbackUrl,
    ...(devOrigin ? { devOrigin } : {}),
    allowDevReturnToRedirect: env.VITE_WEB_REMOTE_ALLOW_DEV_RETURN_TO === "true",
  };
}

const env = ((import.meta as ImportMeta & { env?: WebImportMetaEnv }).env ??
  {}) as WebImportMetaEnv;

export const WEB_SUPABASE_OAUTH_CONFIG: WebSupabaseOAuthConfig = createWebSupabaseOAuthConfig(env);

export function resolveWebAuthDevReturnTo(
  config: WebSupabaseOAuthConfig,
  surface: "remote" | "share" = "remote",
): string | undefined {
  return config.devOrigin
    ? `${config.devOrigin}/${surface === "share" ? "share/callback" : "remote/v4"}`
    : undefined;
}
