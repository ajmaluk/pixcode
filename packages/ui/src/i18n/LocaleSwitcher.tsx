import { useCallback } from "react";
import { SUPPORTED_LOCALES, type Locale } from "@pixcode/shared";
import { TID_LOCALE_TOGGLE } from "@pixcode/shared/test-ids";
import { usePixCodeIntl } from "./IntlProvider.js";

/** The short labels on the buttons use the abbreviation of the original name in each language and are not translated with the interface language. */
const LOCALE_LABELS: Record<Locale, string> = {
  "zh-CN": "ZH",
  "en-US": "En",
  "ja-JP": "日",
  "ru-RU": "Ру",
  "ko-KR": "한",
};

/**
 * Language switching button - click to cycle through the languages ​​in the SUPPORTED_LOCALES sequence
 */
export function LocaleSwitcher() {
  const { intl, locale, setLocale } = usePixCodeIntl();

  const cycleLocale = useCallback(() => {
    const idx = SUPPORTED_LOCALES.indexOf(locale);
    const next = SUPPORTED_LOCALES[(idx + 1) % SUPPORTED_LOCALES.length] ?? SUPPORTED_LOCALES[0];
    setLocale(next);
  }, [locale, setLocale]);

  return (
    <button
      onClick={cycleLocale}
      data-testid={TID_LOCALE_TOGGLE}
      lang={locale}
      className="cursor-pointer rounded-lg bg-btn-alt-bg px-3 py-1 text-ui-base text-btn-alt-text transition hover:bg-surface-raised"
      title={intl.formatMessage({ id: "locale.switchLanguage" })}
    >
      {LOCALE_LABELS[locale]}
    </button>
  );
}
