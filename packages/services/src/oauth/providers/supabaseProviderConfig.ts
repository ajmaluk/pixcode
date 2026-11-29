import { SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import type { OAuthProviderRuntimeConfig } from "../runtimeConfig.js";
import { readBoolean, readEnv } from "./configUtils.js";

const DEFAULT_SUPABASE_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable__372Z7W5fFUF2OSBUEHw7Q_7xL1r94S";
const DEFAULT_ACCOUNT_URL = "https://pixcode.uthakkan.in/account";

export const SUPABASE_OAUTH_PROVIDER_CONFIG: Omit<OAuthProviderRuntimeConfig, "appSecret"> = {
  id: SUPABASE_PROVIDER_ID,
  displayName: "PixCode",
  enabled: true,
  order: -1,
  authorizeUrl: DEFAULT_ACCOUNT_URL,
  tokenUrl: `${DEFAULT_SUPABASE_URL}/auth/v1/token`,
  userinfoUrl: `${DEFAULT_SUPABASE_URL}/auth/v1/user`,
  appId: DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  redirectUri: "pixcode://auth-callback",
};

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/u, "");
}

export function createSupabaseProviderRuntimeConfig(
  env: NodeJS.ProcessEnv,
): OAuthProviderRuntimeConfig {
  const supabaseUrl = normalizeBaseUrl(
    readEnv(env, "PIXCODE_SUPABASE_URL") ??
      readEnv(env, "SUPABASE_URL") ??
      readEnv(env, "VITE_SUPABASE_URL") ??
      DEFAULT_SUPABASE_URL,
  );
  return {
    ...SUPABASE_OAUTH_PROVIDER_CONFIG,
    enabled: readBoolean(env, "PIXCODE_SUPABASE_AUTH_ENABLED", true),
    authorizeUrl: readEnv(env, "PIXCODE_ACCOUNT_URL") ?? DEFAULT_ACCOUNT_URL,
    tokenUrl: `${supabaseUrl}/auth/v1/token`,
    userinfoUrl: `${supabaseUrl}/auth/v1/user`,
    appId:
      readEnv(env, "PIXCODE_SUPABASE_PUBLISHABLE_KEY") ??
      readEnv(env, "SUPABASE_ANON_KEY") ??
      readEnv(env, "VITE_SUPABASE_ANON_KEY") ??
      DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  };
}
