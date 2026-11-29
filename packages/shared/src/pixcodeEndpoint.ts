import type { PixCodeEnv } from "./env.js";

// PixCode has no self-hosted API gateway: default points to this site so unimplemented cloud capabilities return 404 instead of silently hitting upstream.
export const DEFAULT_PIXCODE_ENDPOINT_ORIGIN = "https://pixcode.uthakkan.in";
export const TEST_PIXCODE_ENDPOINT_ORIGIN = "https://pixcode.uthakkan.in";
export const CODING_PLAN_LOCAL_WEBVIEW_ORIGIN = "http://localhost:3000";
export const DEFAULT_WEB_REMOTE_CONTROL_RELAY_WS_URL =
  "wss://pixcode.uthakkan.in/api/v1/remote/ws2";
export const WEB_REMOTE_CONTROL_V4_MIN_APP_VERSION = "3.4.0";

export interface BuildPixCodeEndpointUrlsOptions {
  appVersion?: string;
}

function isWebRemoteControlV4AppVersion(appVersion: string | undefined): boolean {
  if (!appVersion) {
    return false;
  }

  // pixcodeEndpoint is imported directly by Vite config during Node load, so it cannot rely on source-state `.js` runtime imports.
  // Only compare against a fixed stable version floor; prereleases above 3.4.0 still pass, while prereleases of 3.4.0 itself do not.
  const normalizedVersion = appVersion.trim().replace(/^v/i, "");
  const match = normalizedVersion.match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([^+]+))?(?:\+(.+))?$/,
  );
  if (!match) {
    return false;
  }

  const prereleaseIdentifiers = match[4]?.split(".");
  const hasValidPrerelease =
    prereleaseIdentifiers === undefined ||
    prereleaseIdentifiers.every(
      (identifier) =>
        /^[0-9A-Za-z-]+$/.test(identifier) &&
        (!/^\d+$/.test(identifier) || /^(0|[1-9]\d*)$/.test(identifier)),
    );
  const buildIdentifiers = match[5]?.split(".");
  const hasValidBuild =
    buildIdentifiers === undefined ||
    buildIdentifiers.every((identifier) => /^[0-9A-Za-z-]+$/.test(identifier));
  if (!hasValidPrerelease || !hasValidBuild) {
    return false;
  }

  const versionParts = [Number(match[1]), Number(match[2]), Number(match[3])];
  const floorParts = WEB_REMOTE_CONTROL_V4_MIN_APP_VERSION.split(".").map(Number);
  for (let index = 0; index < floorParts.length; index += 1) {
    if (versionParts[index]! !== floorParts[index]!) {
      return versionParts[index]! > floorParts[index]!;
    }
  }

  return prereleaseIdentifiers === undefined;
}

export interface PixCodeEndpointUrls {
  origin: string;
  apiBaseUrl: string;
  remoteUrl: string;
  webRemoteCallbackUrl: string;
  webShareCallbackUrl: string;
  relayWsUrl: string;
  pixcodePlanOpenAiBaseUrl: string;
  pixcodePlanAnthropicBaseUrl: string;
  pixcodePlanBillingCurrentUrl: string;
  pixcodePlanBillingBalanceUrl: string;
}

export interface RuntimePixCodeEndpointEnv {
  [key: string]: string | undefined;
  PIXCODE_ENV?: string;
  PIXCODE_BASE_URL?: string;
  PIXCODE_ENDPOINT_ORIGIN?: string;
  PIXCODE_TEST_BASE_URL?: string;
  PIXCODE_PRODUCTION_BASE_URL?: string;
}

export interface RuntimeProductEndpointEnv extends RuntimePixCodeEndpointEnv {}

export interface RuntimeProductEndpointConfig {
  pixcodeEnv: PixCodeEnv;
  pixcodeEndpointOrigin: string;
  pixcodeEndpointUrls: PixCodeEndpointUrls;
}

function readRuntimeEnvValue(
  env: Record<string, string | undefined>,
  key: string,
): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

export function normalizePixCodeEndpointOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("PixCode endpoint origin is empty");
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("PixCode endpoint origin must use http or https");
  }
  return parsed.origin;
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

export function isTrustedCodingPlanWebviewOrigin(
  value: string | null | undefined,
  options?: {
    e2eStoreBridgeEnabled?: boolean;
  },
): boolean {
  if (!value) return false;
  try {
    const origin = normalizePixCodeEndpointOrigin(value);
    if (
      origin === DEFAULT_PIXCODE_ENDPOINT_ORIGIN ||
      origin === TEST_PIXCODE_ENDPOINT_ORIGIN ||
      origin === CODING_PLAN_LOCAL_WEBVIEW_ORIGIN
    ) {
      return true;
    }
    const parsed = new URL(origin);
    return options?.e2eStoreBridgeEnabled === true && isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolvePixCodeEndpointOrigin(options?: {
  env?: PixCodeEnv;
  envBaseOrigin?: string | null;
  overrideOrigin?: string | null;
}): string {
  const env = options?.env ?? "test";
  const envBaseOrigin = options?.envBaseOrigin?.trim();
  if (env === "production") {
    return envBaseOrigin
      ? normalizePixCodeEndpointOrigin(envBaseOrigin)
      : DEFAULT_PIXCODE_ENDPOINT_ORIGIN;
  }

  const overrideOrigin = options?.overrideOrigin?.trim();
  if (overrideOrigin) {
    return normalizePixCodeEndpointOrigin(overrideOrigin);
  }

  return envBaseOrigin
    ? normalizePixCodeEndpointOrigin(envBaseOrigin)
    : TEST_PIXCODE_ENDPOINT_ORIGIN;
}

export function resolveRuntimePixCodeEnv(env: RuntimePixCodeEndpointEnv = {}): PixCodeEnv {
  // Standalone CLI / service tests without PIXCODE_ENV default to production; desktop test builds explicitly pass PIXCODE_ENV=test.
  return env.PIXCODE_ENV?.trim().toLowerCase() === "test" ? "test" : "production";
}

export function resolveRuntimePixCodeEndpointOrigin(
  env: RuntimePixCodeEndpointEnv = {},
  options?: { overrideOrigin?: string | null },
): string {
  const pixcodeEnv = resolveRuntimePixCodeEnv(env);
  const scopedBaseOrigin =
    pixcodeEnv === "production"
      ? readRuntimeEnvValue(env, "PIXCODE_PRODUCTION_BASE_URL")
      : readRuntimeEnvValue(env, "PIXCODE_TEST_BASE_URL");

  return resolvePixCodeEndpointOrigin({
    env: pixcodeEnv,
    envBaseOrigin:
      readRuntimeEnvValue(env, "PIXCODE_BASE_URL") ??
      readRuntimeEnvValue(env, "PIXCODE_ENDPOINT_ORIGIN") ??
      scopedBaseOrigin,
    overrideOrigin: options?.overrideOrigin,
  });
}

export function buildRuntimePixCodeEndpointUrls(
  env: RuntimePixCodeEndpointEnv = {},
): PixCodeEndpointUrls {
  return buildPixCodeEndpointUrls(resolveRuntimePixCodeEndpointOrigin(env));
}

export function buildRuntimePixCodeApiUrl(
  env: RuntimePixCodeEndpointEnv = {},
  path: string,
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${resolveRuntimePixCodeEndpointOrigin(env)}${normalizedPath}`;
}

export function resolveWebRemoteControlRelayWsUrl(options?: {
  endpointOrigin?: string | null | undefined;
  overrideUrl?: string | null | undefined;
}): string {
  const overrideUrl = options?.overrideUrl?.trim();
  if (overrideUrl) {
    return overrideUrl;
  }

  const origin = new URL(
    normalizePixCodeEndpointOrigin(
      options?.endpointOrigin?.trim() || DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
    ),
  );
  origin.protocol = origin.protocol === "https:" ? "wss:" : "ws:";
  origin.pathname = "/api/v1/remote/ws2";
  return origin.toString();
}

export function resolveRuntimeProductEndpointConfig(
  env: RuntimeProductEndpointEnv = {},
): RuntimeProductEndpointConfig {
  const pixcodeEnv = resolveRuntimePixCodeEnv(env);
  const pixcodeEndpointOrigin = resolveRuntimePixCodeEndpointOrigin(env);

  return {
    pixcodeEnv,
    pixcodeEndpointOrigin,
    pixcodeEndpointUrls: buildPixCodeEndpointUrls(pixcodeEndpointOrigin),
  };
}

export function buildPixCodeEndpointUrls(
  origin: string,
  options: BuildPixCodeEndpointUrlsOptions = {},
): PixCodeEndpointUrls {
  const normalizedOrigin = normalizePixCodeEndpointOrigin(origin);
  const parsed = new URL(normalizedOrigin);
  const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
  const wsOrigin = `${wsProtocol}//${parsed.host}`;
  // Conservatively use v3 when unparseable or below the cutoff version to keep dev builds and old clients off incompatible v4 pages.
  const remoteVersion = isWebRemoteControlV4AppVersion(options.appVersion) ? "v4" : "v3";

  return {
    origin: normalizedOrigin,
    apiBaseUrl: `${normalizedOrigin}/api/v1`,
    remoteUrl: `${normalizedOrigin}/remote/${remoteVersion}`,
    webRemoteCallbackUrl: `${normalizedOrigin}/remote/v4`,
    webShareCallbackUrl: `${normalizedOrigin}/cn/share/callback`,
    relayWsUrl: `${wsOrigin}/api/v1/remote/ws2`,
    pixcodePlanOpenAiBaseUrl: `${normalizedOrigin}/api/v1/pixcode-plan`,
    pixcodePlanAnthropicBaseUrl: `${normalizedOrigin}/api/v1/pixcode-plan/anthropic`,
    pixcodePlanBillingCurrentUrl: `${normalizedOrigin}/api/v1/pixcode-plan/billing/current`,
    pixcodePlanBillingBalanceUrl: `${normalizedOrigin}/api/v1/pixcode-plan/billing/balance`,
  };
}

export function rewritePixCodeEndpointUrl(
  input: string | URL,
  endpointOrigin: string,
): string | URL {
  const originalUrl = typeof input === "string" ? input : input.toString();
  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return input;
  }
  const sourceOrigin = DEFAULT_PIXCODE_ENDPOINT_ORIGIN;
  if (parsed.origin !== sourceOrigin) {
    return input;
  }

  const targetOrigin = normalizePixCodeEndpointOrigin(endpointOrigin);
  if (targetOrigin === sourceOrigin) {
    return input;
  }

  const target = new URL(targetOrigin);
  target.pathname = parsed.pathname;
  target.search = parsed.search;
  target.hash = parsed.hash;
  return target.toString();
}
