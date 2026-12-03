import { SUPPORTED_LOCALES, type Locale, type LocalePreference } from "./protocol.js";

/** Native names for each language, used in the language selector UI; kept out of i18n copy tables so they always display natively in any UI language. */
export const LOCALE_NATIVE_NAMES: Record<Locale, string> = {
  "zh-CN": "Simplified Chinese",
  "en-US": "English",
  "ja-JP": "Japanese",
  "ru-RU": "Русский",
  "ko-KR": "한국어",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function isLocalePreference(value: unknown): value is LocalePreference {
  return value === "system" || isLocale(value);
}

/**
 * Languages this build can actually render. The English-only distribution ships English copy in
 * every locale table, so offering another language only produces mixed chrome/date output.
 */
export const SUPPORTED_UI_LOCALES = ["en-US"] as const satisfies readonly Locale[];
export type SupportedUiLocale = (typeof SUPPORTED_UI_LOCALES)[number];

export function isSupportedUiLocale(value: unknown): value is SupportedUiLocale {
  return value === "en-US";
}

/** Normalize any legacy/system locale at the rendering boundary. */
export function normalizeUiLocale(_locale: Locale | null | undefined): SupportedUiLocale {
  return "en-US";
}

/** Keep an explicit "system" preference, but never expose a language this build cannot render. */
export function normalizeUiLocalePreference(
  preference: LocalePreference | null | undefined,
): "system" | SupportedUiLocale {
  return preference === "system" ? "system" : "en-US";
}

/**
 * Maps OS/browser language tags (such as `navigator.language`, `app.getLocale()`, `Intl` locale) to supported UI locales.
 * "Follow system" routes through here: `zh*` -> `zh-CN`, `ja*` -> `ja-JP`, `ru*` -> `ru-RU`, `ko*` -> `ko-KR`, everything else and empty -> `en-US`.
 * Previously each call site wrote `startsWith("zh") ? "zh-CN" : "en-US"`, which made adding locales error-prone.
 */
export function resolveLocaleFromLanguageTag(tag: string | null | undefined): Locale {
  const lower = tag?.trim().toLowerCase().replaceAll("_", "-") ?? "";
  const primary = lower.split("-")[0] ?? "";
  switch (primary) {
    case "zh":
      return "zh-CN";
    case "ja":
      return "ja-JP";
    case "ru":
      return "ru-RU";
    case "ko":
      return "ko-KR";
    default:
      return "en-US";
  }
}

/**
 * Used for surfaces with only Chinese and English content (official site/doc links, server contracts returning only zh/en, bot messages, etc.):
 * Chinese uses Chinese; all other locales use English. Note `X-Client-Language` does not use this—that header must carry the true UI locale.
 */
export function toZhOrEnLocale(locale: Locale | null | undefined): "zh-CN" | "en-US" {
  return locale === "zh-CN" ? "zh-CN" : "en-US";
}

/*
 * ---- setting.json UI locale persistence format (downgrade compatibility) ----
 *
 * Reason: v3.17.x and earlier settings schemas used `locale: z.enum(["zh-CN","en-US"])` and
 * `localePreference: z.enum(["system","zh-CN","en-US"])` without `.catch`; reading new values such as `ja-JP`
 * failed `safeParse`, causing `settingService` to return defaults for the entire settings file and overwrite disk on next write.
 * Downgrading or sharing `setting.json` between preview and production would wipe all settings.
 *
 * Therefore, when persisting:
 * - Legacy fields `locale` / `localePreference` store only values understood by old versions (zh/en or system);
 * - New fields `uiLocale` / `uiLocalePreference` store the real choice (old `z.object` strips unknown fields by default).
 * When reading, new fields take precedence; fall back to legacy fields only if missing or inconsistent with legacy fields.
 * In-memory `AppSettings.locale` / `localePreference` is always the true locale, so consumers like `X-Client-Language` need no awareness of this translation.
 * See `docs/i18n/ui-locales.md` "setting.json storage format and downgrade compatibility".
 */

/** Locale values recognized by legacy (v3.17.x and earlier) settings schemas. */
export type LegacyPersistedLocale = "zh-CN" | "en-US";
/** `localePreference` values recognized by legacy settings schemas. */
export type LegacyPersistedLocalePreference = "system" | LegacyPersistedLocale;

/** Persisted UI-locale fields in `setting.json`. */
export interface PersistedSettingsLocaleFields {
  /** Legacy field: stores only zh/en so old versions can parse it. */
  locale: LegacyPersistedLocale;
  /** Legacy field: stores only system/zh/en. */
  localePreference: LegacyPersistedLocalePreference;
  /** New field: true UI locale. */
  uiLocale: Locale;
  /** New field: true UI locale preference. */
  uiLocalePreference: LocalePreference;
}

/**
 * Downgraded `localePreference` written to the legacy field: keep system/zh/en as-is, map other languages to `en-US`.
 * Do not downgrade to `system`: old versions following system on a Chinese OS would write `zh-CN` back into `locale`,
 * moving further from the user's non-Chinese intent; `en-US` matches `locale`'s downgrade value and is the copy fallback for new languages.
 */
export function toLegacyPersistedLocalePreference(
  preference: LocalePreference,
): LegacyPersistedLocalePreference {
  return preference === "system" ? "system" : toZhOrEnLocale(preference);
}

/**
 * In-memory settings -> `setting.json` persisted fields. Sole write entrypoint for `settingService`.
 * Omit preference fields when `localePreference` is missing (optional on `AppSettings`) to preserve "missing means system" semantics.
 */
export function toPersistedSettingsLocaleFields(settings: {
  locale: Locale;
  localePreference?: LocalePreference;
}): Pick<PersistedSettingsLocaleFields, "locale" | "uiLocale"> &
  Partial<Pick<PersistedSettingsLocaleFields, "localePreference" | "uiLocalePreference">> {
  const uiLocale = normalizeUiLocale(settings.locale);
  const uiLocalePreference =
    settings.localePreference === undefined
      ? undefined
      : normalizeUiLocalePreference(settings.localePreference);
  return {
    locale: toZhOrEnLocale(uiLocale),
    uiLocale,
    ...(uiLocalePreference === undefined
      ? {}
      : {
          localePreference: toLegacyPersistedLocalePreference(uiLocalePreference),
          uiLocalePreference,
        }),
  };
}

/**
 * `setting.json` raw fields -> true UI locale (new fields take precedence).
 *
 * Trust the new field only when it downgrades to the legacy field: old versions strip new fields so mismatches do not happen normally;
 * if a user manually edits the legacy field (or a legacy writer updates it), honor the legacy field so the new field does not overwrite it.
 * Use the new field directly when legacy fields are absent. If the legacy field itself holds a new value like `ja-JP` (written during internal testing),
 * keep recognizing it and migrate to the new format on next write via `toPersistedSettingsLocaleFields`.
 */
export function resolvePersistedUiLocale(raw: Record<string, unknown>): unknown {
  const { uiLocale, locale } = raw;
  if (isLocale(uiLocale) && (locale === undefined || toZhOrEnLocale(uiLocale) === locale)) {
    return normalizeUiLocale(uiLocale);
  }
  return isLocale(locale) ? normalizeUiLocale(locale) : locale;
}

/** Same as `resolvePersistedUiLocale`, applied to `localePreference` / `uiLocalePreference`. */
export function resolvePersistedUiLocalePreference(raw: Record<string, unknown>): unknown {
  const { uiLocalePreference, localePreference } = raw;
  const resolved =
    isLocalePreference(uiLocalePreference) &&
    (localePreference === undefined ||
      toLegacyPersistedLocalePreference(uiLocalePreference) === localePreference)
      ? uiLocalePreference
      : localePreference;
  return isLocalePreference(resolved) ? normalizeUiLocalePreference(resolved) : resolved;
}

/** Whether legacy fields store a value unrecognized by older versions (should migrate to disk soon, otherwise downgrade resets all settings). */
export function hasLegacyIncompatiblePersistedLocale(raw: Record<string, unknown>): boolean {
  const { locale, localePreference } = raw;
  return (
    (locale !== undefined && locale !== "zh-CN" && locale !== "en-US") ||
    (localePreference !== undefined &&
      localePreference !== "system" &&
      localePreference !== "zh-CN" &&
      localePreference !== "en-US")
  );
}
