import { PIXCODE_VERSION, type PixCodeEnv } from "@pixcode/shared";

declare const __PIXCODE_REMOTE_CDN_RELEASE_ROOTS__: readonly string[] | undefined;

const REMOTE_CDN_RELEASE_ROOTS = {
  pixcode: "https://pixcode.uthakkan.in/releases",
  domestic: "https://pixcode.uthakkan.in/releases",
  // When developing and building without injecting CDN_DOMAIN, the current published domain name must also be used to avoid still requesting the old domain name.
  overseas: "https://pixcode.uthakkan.in/releases",
} as const;
const TEST_REMOTE_CDN_RELEASE_ROOT = "http://intranet.example.invalid:12345/ssh-remote-assets";

export interface ResolveRemoteCdnOptions {
  env?: PixCodeEnv;
  locale?: string;
  timeZone?: string;
  overrideBaseUrl?: string;
  version?: string;
  now?: Date;
}

function isChineseLocale(locale?: string | null): boolean {
  return locale?.trim().toLowerCase().startsWith("zh") ?? false;
}

function resolveLocalTimeZone(): string | undefined {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function isUtcPlusEightTimeZone(timeZone?: string | null, now: Date = new Date()): boolean {
  const normalizedTimeZone = timeZone?.trim();
  if (!normalizedTimeZone) {
    return false;
  }

  const offsetMinutes = resolveTimeZoneOffsetMinutes(normalizedTimeZone, now);
  return offsetMinutes === 8 * 60;
}

export function shouldPreferDomesticRemoteCdn(
  options: Pick<ResolveRemoteCdnOptions, "locale" | "timeZone" | "now">,
): boolean {
  const timeZone = options.timeZone ?? resolveLocalTimeZone();
  return isChineseLocale(options.locale) && isUtcPlusEightTimeZone(timeZone, options.now);
}

export function resolveRemoteCdnBaseUrls(options: ResolveRemoteCdnOptions = {}): string[] {
  const overrideBaseUrl = options.overrideBaseUrl?.trim();
  if (overrideBaseUrl) {
    return [normalizeBaseUrl(overrideBaseUrl)];
  }

  const orderedReleaseRoots = shouldPreferDomesticRemoteCdn(options)
    ? [
        REMOTE_CDN_RELEASE_ROOTS.pixcode,
        REMOTE_CDN_RELEASE_ROOTS.domestic,
        REMOTE_CDN_RELEASE_ROOTS.overseas,
      ]
    : [
        REMOTE_CDN_RELEASE_ROOTS.pixcode,
        REMOTE_CDN_RELEASE_ROOTS.overseas,
        REMOTE_CDN_RELEASE_ROOTS.domestic,
      ];
  const version = options.version ?? PIXCODE_VERSION;

  if (options.env === "test") {
    return [`${TEST_REMOTE_CDN_RELEASE_ROOT}/${version}`];
  }

  const configuredReleaseRoots =
    typeof __PIXCODE_REMOTE_CDN_RELEASE_ROOTS__ === "undefined"
      ? []
      : __PIXCODE_REMOTE_CDN_RELEASE_ROOTS__;
  if (configuredReleaseRoots.length > 0) {
    // Bugfix: The manifest/components download root of the remote runtime cannot continue to overwrite the old CDN.
    // During the build period, the ordered list is injected according to CI's CDN_DOMAIN/OSS_PATH_PREFIX, and only the CI variables are changed when switching.
    return configuredReleaseRoots.map(
      (releaseRoot) => `${normalizeBaseUrl(releaseRoot)}/${version}`,
    );
  }

  return orderedReleaseRoots.map((releaseRoot) => `${releaseRoot}/${version}`);
}

export function resolvePrimaryRemoteCdnBaseUrl(
  options: ResolveRemoteCdnOptions = {},
): string | undefined {
  return resolveRemoteCdnBaseUrls(options)[0];
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function resolveTimeZoneOffsetMinutes(timeZone: string, now: Date): number | null {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(now);
    const values = Object.fromEntries(
      parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
    );
    const year = Number(values.year);
    const month = Number(values.month);
    const day = Number(values.day);
    const hour = Number(values.hour);
    const minute = Number(values.minute);
    const second = Number(values.second);
    if ([year, month, day, hour, minute, second].some((value) => Number.isNaN(value))) {
      return null;
    }

    // Here, the "formatted human time" of the target time zone is back-calculated into UTC, and the true offset of the time zone relative to UTC is obtained.
    // You cannot judge based on the whitelist of common Asian cities, otherwise UTC+8 but not a time zone named by China will be misjudged.
    const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    const currentUtcMs = now.getTime();
    return Math.round((targetUtcMs - currentUtcMs) / 60_000);
  } catch {
    return null;
  }
}
