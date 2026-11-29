import {
  PIXCODE_VERSION,
  buildRuntimePixCodeApiUrl,
  buildRuntimePixCodeEndpointUrls,
} from "@pixcode/shared";

const DESKTOP_OAUTH_CALLBACK_URI = "pixcode://oauth/callback";

export function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function readBoolean(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const raw = readEnv(env, key);
  if (raw == null) {
    return fallback;
  }

  return raw !== "0" && raw.toLowerCase() !== "false";
}

export function buildPixCodeApiUrlFromEnv(env: NodeJS.ProcessEnv, path: string): string {
  // OAuth provider is a runtime configuration and must be passed in env.PIXCODE_ENV;
  // The address comes from the general variable of .env, which is online by default; login and token exchange must use the same configuration source.
  return buildRuntimePixCodeApiUrl(env, path);
}

export function buildDesktopOAuthRedirectUriFromEnv(env: NodeJS.ProcessEnv): string {
  const url = new URL("/app/oauth/login", buildRuntimePixCodeEndpointUrls(env).origin);
  url.searchParams.set("redirect", DESKTOP_OAUTH_CALLBACK_URI);
  // The website needs to decide whether to turn off the automatic deep link according to the App version; when the version is missing, it must be compatible with the old client behavior.
  url.searchParams.set("app_version", PIXCODE_VERSION);
  return url.toString();
}
