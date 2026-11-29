import { DEFAULT_PIXCODE_ENDPOINT_ORIGIN } from "./pixcodeEndpoint.js";

export const PIXCODE_SOURCE_HEADERS = {
  "User-Agent": "PixCode/unknown",
  "HTTP-Referer": DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
  "X-Title": "PixCode@electron",
} as const;

export interface BuildPixCodeSourceHeadersFromContextOptions {
  appVersion?: string;
  arch?: string;
  clientLanguage?: string;
  clientTimezone?: string;
  deviceMid?: string;
  endpointOrigin?: string;
  osVersion?: string;
  platform?: string;
  releaseChannel?: string;
  sourceTitle?: string;
}

export function normalizePixCodeSourceHeaderValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !/^[\x20-\x7e]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function buildPixCodeSourceHeadersFromContext(
  options: BuildPixCodeSourceHeadersFromContextOptions = {},
): Record<string, string> {
  const appVersion = normalizePixCodeSourceHeaderValue(options.appVersion);
  const arch = normalizePixCodeSourceHeaderValue(options.arch);
  const clientLanguage = normalizePixCodeSourceHeaderValue(options.clientLanguage) ?? "unknown";
  const clientTimezone = normalizePixCodeSourceHeaderValue(options.clientTimezone) ?? "unknown";
  const deviceMid = normalizePixCodeSourceHeaderValue(options.deviceMid);
  const endpointOrigin =
    normalizePixCodeSourceHeaderValue(options.endpointOrigin) ?? DEFAULT_PIXCODE_ENDPOINT_ORIGIN;
  const osVersion = normalizePixCodeSourceHeaderValue(options.osVersion);
  const platform = normalizePixCodeSourceHeaderValue(options.platform);
  const releaseChannel = normalizePixCodeSourceHeaderValue(options.releaseChannel);
  const sourceTitle = normalizePixCodeSourceHeaderValue(options.sourceTitle) ?? "electron";

  return {
    ...PIXCODE_SOURCE_HEADERS,
    "HTTP-Referer": endpointOrigin,
    "User-Agent": `PixCode/${appVersion ?? "unknown"}`,
    ...(appVersion ? { "X-PixCode-App-Version": appVersion } : {}),
    "X-Title": `PixCode@${sourceTitle}`,
    ...(platform && arch ? { "X-Platform": `${platform}-${arch}` } : {}),
    ...(releaseChannel ? { "X-Release-Channel": releaseChannel } : {}),
    "X-Client-Language": clientLanguage,
    "X-Client-Timezone": clientTimezone,
    ...(platform ? { "X-Os-Category": normalizeOsCategory(platform) } : {}),
    ...(osVersion ? { "X-Os-Version": osVersion } : {}),
    ...(deviceMid ? { "X-Device-Mid": deviceMid } : {}),
  };
}

function normalizeOsCategory(platform: string): string {
  switch (platform) {
    case "darwin":
      return "macos";
    case "win32":
      return "windows";
    default:
      return "linux";
  }
}
