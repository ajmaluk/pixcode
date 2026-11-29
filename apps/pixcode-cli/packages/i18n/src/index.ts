import type { UiLocale, SupportedLocale } from "@pixcode/contracts";
import { enUS } from "./locales/en-US.js";
import { zhCN } from "./locales/zh-CN.js";
import {
  DEFAULT_LOCALE,
  detectLocale,
  isSupportedLocale,
  isUiLocale,
  resolveLocale,
  SUPPORTED_LOCALES,
} from "./locale.js";
import type { PixCodeCopy } from "./types.js";

export {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  detectLocale,
  isSupportedLocale,
  isUiLocale,
  resolveLocale,
};
export type { LocaleDetectionInput } from "./locale.js";
export type { CliCopy, TuiCopy, UiLocale, SupportedLocale, PixCodeCopy } from "./types.js";

const CATALOGS: Record<SupportedLocale, PixCodeCopy> = {
  "en-US": enUS,
  "zh-CN": zhCN,
};

export function getPixCodeCopy(locale?: UiLocale | string, detected?: string | null): PixCodeCopy {
  return CATALOGS[resolveLocale(locale, detected)];
}
