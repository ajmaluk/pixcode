import { SUPABASE_PROVIDER_ID, type ApiClient } from "@pixcode/shared";
import type { OAuthRuntimeConfig } from "../runtimeConfig.js";
import type { OAuthProviderAdapter } from "./providerAdapter.js";
import { SupabaseProviderAdapter } from "./supabaseProviderAdapter.js";

/** Create available provider adapter based on runtime configuration */
export function createOAuthProviderAdapters(
  config: OAuthRuntimeConfig,
  options: { apiClient?: ApiClient } = {},
): OAuthProviderAdapter[] {
  const adapters: OAuthProviderAdapter[] = [];
  const apiClient = options.apiClient;
  if (!apiClient) {
    throw new Error(
      "ApiClient injection missing: OAuth provider adapters must receive apiClient through Providers",
    );
  }

  for (const providerConfig of config.providers) {
    switch (providerConfig.id) {
      case SUPABASE_PROVIDER_ID:
        adapters.push(new SupabaseProviderAdapter(providerConfig, apiClient));
        break;
      default:
        // Unknown providers are ignored directly to prevent a single configuration error from bringing down all login capabilities.
        break;
    }
  }

  return adapters;
}

export type { OAuthProviderAdapter, OAuthProviderContext } from "./providerAdapter.js";
