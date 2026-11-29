import { getPixCodeCopy, type SupportedLocale, type UiLocale } from "@pixcode/i18n";

export function formatCliHelp(
  version: string,
  locale?: UiLocale,
  detectedLocale?: SupportedLocale,
): string {
  return getPixCodeCopy(locale, detectedLocale).cli.help(version);
}
