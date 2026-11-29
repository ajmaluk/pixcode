import type { Locale } from "@pixcode/shared";
import zhCN from "./locales/zh-CN.js";
import enUS from "./locales/en-US.js";
import jaJP from "./locales/ja-JP.js";
import ruRU from "./locales/ru-RU.js";
import koKR from "./locales/ko-KR.js";

/**
 * Locale-to-messages map shared by IntlProvider and ErrorBoundary.
 * Fallback to en-US first when a locale table is missing a key, avoiding raw keys in UI.
 */
export const LOCALE_MESSAGES: Record<Locale, Record<string, string>> = {
  "zh-CN": { ...enUS, ...zhCN },
  "en-US": enUS,
  "ja-JP": { ...enUS, ...jaJP },
  "ru-RU": { ...enUS, ...ruRU },
  "ko-KR": { ...enUS, ...koKR },
};
