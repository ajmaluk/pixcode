import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isLocale, resolvePersistedUiLocale } from "@pixcode/shared";
import type { Locale } from "@pixcode/shared";

/**
 * Keep the same priority as resolveUserHomeDir of settingService: use PIXCODE_DESKTOP_HOME_DIR for independent Dev instances,
 * Otherwise use HOME / USERPROFILE. You cannot use os.homedir() directly, otherwise the isolated instance will read the real user's settings.
 */
function resolveBootstrapHomeDir(): string {
  const envHome =
    process.env.PIXCODE_DESKTOP_HOME_DIR?.trim() ||
    process.env.HOME?.trim() ||
    process.env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : homedir();
}

export function resolveApplicationLocaleBootstrapSettingsFile(
  homePath: string = resolveBootstrapHomeDir(),
): string {
  return join(homePath, ".pixcode", "v2", "setting.json");
}

export function extractBootstrapApplicationLocale(rawValue: unknown): Locale | undefined {
  if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
    return undefined;
  }
  // The uiLocale of setting.json (fall back the old field locale when missing) is the "actual interface language": when localePreference=system
  // The renderer will also write the parsed system language back here, so there is no need to parse the system early in Main.
  // The old field locale is only saved in Chinese and English for compatibility with downgrades. It must use resolvePersistedUiLocale. The new field takes precedence.
  // Otherwise, the X-Client-Language requested by the ja/ru/ko user during cold start will degrade to en-US.
  const locale = resolvePersistedUiLocale(rawValue as Record<string, unknown>);
  return isLocale(locale) ? locale : undefined;
}

/**
 * When the Main module is loaded, the persistent interface language is read synchronously as the initial value of currentApplicationLocale.
 *
 * Reason for the bug: The previous initial value of currentApplicationLocale was DEFAULT_LOCALE(zh-CN), which has to wait until whenReady
 * Asynchronous settingService.get() assigns the value only after completion; while remote control notification/status polling starts when the module is loaded.
 * So users whose UI language is ja/ru/ko cold start the first request with X-Client-Language=zh-CN.
 * setting.json is only a few KB, and the impact of synchronous reading on startup time is negligible (same as dataBaseDir / hardware-accelerated early bootstrap).
 * Returns undefined when the file does not exist (first launch) or fails to read, and is determined by the caller in system language after the app is ready.
 */
export function readBootstrapApplicationLocale(
  settingsFile: string = resolveApplicationLocaleBootstrapSettingsFile(),
): Locale | undefined {
  if (!existsSync(settingsFile)) {
    return undefined;
  }
  try {
    return extractBootstrapApplicationLocale(JSON.parse(readFileSync(settingsFile, "utf-8")));
  } catch {
    return undefined;
  }
}
