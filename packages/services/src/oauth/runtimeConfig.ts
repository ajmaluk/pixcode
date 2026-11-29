import type { OAuthProviderId } from "@pixcode/shared";
import { createSupabaseProviderRuntimeConfig } from "./providers/supabaseProviderConfig.js";

/** Provider runtime configuration (visible only to host process) */
export interface OAuthProviderRuntimeConfig {
  id: OAuthProviderId;
  displayName: string;
  enabled: boolean;
  order: number;
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string;
  appId: string;
  redirectUri: string;
  businessLoginUrl?: string;
  appSecret?: string;
}

/** OAuth global runtime configuration */
export interface OAuthRuntimeConfig {
  providers: OAuthProviderRuntimeConfig[];
}

/**
 * Generate OAuth configuration from runtime environment variables.
 *
 * Note: This can only be used in the host process to avoid exposing sensitive configuration to the renderer.
 */
export function createOAuthRuntimeConfig(env: NodeJS.ProcessEnv = process.env): OAuthRuntimeConfig {
  return {
    providers: [createSupabaseProviderRuntimeConfig(env)],
  };
}
