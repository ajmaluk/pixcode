import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import type { ReactNode } from "react";
import type { Locale, LocalePreference } from "@pixcode/shared";
import {
  DEFAULT_LOCALE,
  isLocale,
  isLocalePreference,
  normalizeUiLocale,
  normalizeUiLocalePreference,
  resolveLocaleFromLanguageTag,
} from "@pixcode/shared";
import type { BroadcastMessage, IBroadcastService, ISettingService } from "@pixcode/services";
import {
  readNavigatorLanguage,
  readSafeLocalStorage,
  writeSafeLocalStorage,
} from "@/lib/browserEnvironment.js";
import { LOCALE_MESSAGES as MESSAGES } from "./localeMessages.js";

/** Simple intl tool: find translation based on id, support {key} placeholder replacement */
export interface IntlInstance {
  formatMessage(descriptor: { id: string }, values?: Record<string, string | number>): string;
}

const LOCALE_PREFERENCE_KEY = "pixcode-locale-preference";
const STATE_LOCALE_CHANNEL = "state:locale";

interface LocaleBroadcastPayload {
  preference: LocalePreference;
  resolvedLocale: Locale;
}

function resolveLocaleBroadcastPayload(payload: unknown): LocaleBroadcastPayload | null {
  if (isLocale(payload)) {
    return {
      preference: payload,
      resolvedLocale: payload,
    };
  }

  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as Partial<LocaleBroadcastPayload>;
  if (isLocalePreference(candidate.preference) && isLocale(candidate.resolvedLocale)) {
    return {
      preference: candidate.preference,
      resolvedLocale: candidate.resolvedLocale,
    };
  }

  return null;
}

export function resolveLocalePreferenceFromSettings({
  storedPreference,
  settingsLocale,
  settingsLocalePreference,
  preferSettingServiceLocale,
}: {
  storedPreference: LocalePreference | null;
  settingsLocale: Locale | undefined;
  settingsLocalePreference: LocalePreference | undefined;
  preferSettingServiceLocale: boolean;
}): LocalePreference | null {
  if (preferSettingServiceLocale && settingsLocale) {
    if (settingsLocalePreference === "system") {
      return settingsLocale;
    }
    return settingsLocale;
  }

  return storedPreference ?? settingsLocalePreference ?? settingsLocale ?? null;
}

export function shouldApplyLocaleBroadcastMessage(
  message: Pick<BroadcastMessage, "channel" | "payload" | "sourceWindowId">,
  options: {
    ignoredLocalPayload?: LocaleBroadcastPayload | null;
  } = {},
): message is Pick<BroadcastMessage, "channel"> & { payload: Locale | LocaleBroadcastPayload } {
  const payload = resolveLocaleBroadcastPayload(message.payload);
  if (message.channel !== STATE_LOCALE_CHANNEL || !payload) {
    return false;
  }
  if (
    message.sourceWindowId === undefined &&
    options.ignoredLocalPayload?.preference === payload.preference &&
    options.ignoredLocalPayload.resolvedLocale === payload.resolvedLocale
  ) {
    return false;
  }
  return true;
}

function createIntl(locale: Locale): IntlInstance {
  // noUncheckedIndexedAccess: Use ?? to fall back to default language translation
  const messages = MESSAGES[locale] ?? MESSAGES[DEFAULT_LOCALE]!;
  return {
    formatMessage({ id }, values) {
      let msg = messages[id] ?? id;
      if (values) {
        for (const [key, val] of Object.entries(values)) {
          msg = msg.replaceAll(`{${key}}`, String(val));
        }
      }
      return msg;
    },
  };
}

interface IntlContextValue {
  intl: IntlInstance;
  locale: Locale;
  localePreference: LocalePreference;
  /**
   * Whether the language has been determined: When there is a settingService, it will not be true until the persistent settings are read (or the user/other windows explicitly switch).
   * Previously, locale was just a placeholder initial value and could not be synchronized to Main / used as the language sent to the server.
   */
  localeResolved: boolean;
  setLocale: (locale: Locale) => void;
  setLocalePreference: (localePreference: LocalePreference) => void;
}

const IntlContext = createContext<IntlContextValue | null>(null);

/**
 * Internationalization Provider - manages the current language and intl instances.
 * If settingService is passed in, the initial language will be read from the settings and persisted when switching.
 */
export function PixCodeIntlProvider({
  children,
  settingService,
  broadcastService,
  initialLocale,
  preferSettingServiceLocale = false,
  resolveSystemLocale: resolveHostSystemLocale,
}: {
  children: ReactNode;
  settingService?: ISettingService;
  broadcastService?: Pick<IBroadcastService, "send" | "onMessage">;
  initialLocale?: Locale;
  preferSettingServiceLocale?: boolean;
  resolveSystemLocale?: () => Locale | Promise<Locale>;
}) {
  const applyingBroadcastRef = useRef(false);
  const ignoredLocalLocaleBroadcastPayloadRef = useRef<LocaleBroadcastPayload | null>(null);
  const localePreferenceOperationSeqRef = useRef(0);
  const resolveNavigatorSystemLocale = useCallback((): Locale => {
    const language = readNavigatorLanguage();
    if (!language) {
      return DEFAULT_LOCALE;
    }

    return normalizeUiLocale(resolveLocaleFromLanguageTag(language));
  }, []);
  const resolveSystemLocale = useCallback(async (): Promise<Locale> => {
    const resolvedLocale = await resolveHostSystemLocale?.();
    if (isLocale(resolvedLocale)) {
      return normalizeUiLocale(resolvedLocale);
    }
    return normalizeUiLocale(resolveNavigatorSystemLocale());
  }, [resolveHostSystemLocale, resolveNavigatorSystemLocale]);

  const readStoredPreference = useCallback((): LocalePreference | null => {
    const raw = readSafeLocalStorage(LOCALE_PREFERENCE_KEY);
    if (isLocalePreference(raw)) {
      return raw;
    }
    return null;
  }, []);

  const persistLocalePreference = useCallback((preference: LocalePreference) => {
    writeSafeLocalStorage(LOCALE_PREFERENCE_KEY, preference);
  }, []);

  const [localePreference, setLocalePreferenceState] = useState<LocalePreference>(
    () => initialLocale ?? readStoredPreference() ?? "system",
  );
  const [systemLocale, setSystemLocale] = useState<Locale>(() => resolveNavigatorSystemLocale());
  // Note that it cannot be written as useState(() => !settingService): the desktop side is first rendered using the Provider without settingService.
  // Database startup page, and then render the Provider with settingService at the same location. React will reuse the same instance.
  // state, the initial value true will be brought over, causing the setting to be regarded as "determined" before it is fully read. So derived by settingService.
  const [localeResolvedBySettings, setLocaleResolved] = useState(false);
  const localeResolved = !settingService || localeResolvedBySettings;
  const enqueueLocalePreferenceUpdate = useCallback(
    (operationSeq: number, resolvedLocale: Locale, preference: LocalePreference) => {
      if (localePreferenceOperationSeqRef.current !== operationSeq) {
        return;
      }

      // The Provider layer cannot string persistent RPCs into unbounded wait chains.
      // Once settingService.update is permanently pending, subsequent language selections will still continue to be attempted;
      // The underlying settingService is responsible for the file writing sequence. Here, only the latest operation verification and error closing are performed.
      void settingService
        ?.update({
          locale: resolvedLocale,
          localePreference: preference,
        })
        .catch(() => {
          // Failure of persistence does not block UI state and cross-window broadcast, and the next language operation will try to write again.
        });
    },
    [settingService],
  );

  // Read the persistent locale from settingService
  useEffect(() => {
    if (!settingService) return;
    let disposed = false;
    const initialOperationSeq = localePreferenceOperationSeqRef.current;
    const markResolved = () => {
      if (!disposed) {
        setLocaleResolved(true);
      }
    };
    void settingService.get().then(async (settings) => {
      if (disposed || localePreferenceOperationSeqRef.current !== initialOperationSeq) {
        // During which the user/other window has explicitly switched languages, this is determined by that path marker.
        return;
      }
      const nextPreference = normalizeUiLocalePreference(
        resolveLocalePreferenceFromSettings({
          storedPreference: readStoredPreference(),
          settingsLocale: settings.locale,
          settingsLocalePreference: settings.localePreference,
          preferSettingServiceLocale,
        }),
      );
      if (disposed) {
        return;
      }
      // The mobile phone remote control and the desktop are connected to the same settingService, but the mobile browser may remain.
      // en-US/system preference. The remote control entrance must be based on the desktop setting.json, otherwise the desktop Chinese and mobile phone English will appear.
      setLocalePreferenceState(nextPreference);
      // Whether the source is localStorage or setting.json, write the final preference back to localStorage.
      // Bug reason: In the past, only preferSettingServiceLocale was written back, and the main window was parsed from setting.json
      // After using ja-JP and other languages, localStorage is still empty; the resource manager independent window, error boundary, official version of the request security verification interface, etc. are read-only.
      // The localStorage location then falls back to the system language (Chinese system full window Chinese).
      if (nextPreference !== readStoredPreference()) {
        persistLocalePreference(nextPreference);
      }
      if (nextPreference === "system") {
        const resolvedLocale = normalizeUiLocale(await resolveSystemLocale());
        if (disposed || localePreferenceOperationSeqRef.current !== initialOperationSeq) {
          return;
        }
        setSystemLocale(resolvedLocale);
        markResolved();
        if (settings.locale !== resolvedLocale || settings.localePreference !== "system") {
          // The locale in setting.json is the actual language of the main process menu, remote control and other non-browser contexts.
          // system mode must use the host system language; Electron renderer's navigator.language may be the same as
          // macOS app.getLocale() is inconsistent. Writing it back directly will persist Chinese system errors into English.
          enqueueLocalePreferenceUpdate(initialOperationSeq, resolvedLocale, "system");
        }
        return;
      }
      markResolved();
      if (settings.locale !== "en-US" || settings.localePreference !== nextPreference) {
        // Legacy zh-CN/ja-JP/... preferences parse for downgrade compatibility, but this build renders
        // English copy. Persist the normalized boundary so the next read and every window agree.
        enqueueLocalePreferenceUpdate(initialOperationSeq, "en-US", nextPreference);
      }
    }, markResolved);
    return () => {
      disposed = true;
    };
  }, [
    persistLocalePreference,
    preferSettingServiceLocale,
    readStoredPreference,
    enqueueLocalePreferenceUpdate,
    resolveSystemLocale,
    settingService,
  ]);

  const locale = useMemo<Locale>(() => {
    return normalizeUiLocale(localePreference === "system" ? systemLocale : localePreference);
  }, [localePreference, systemLocale]);

  // Synchronize the interface language to <html lang>: CJK glyph fallback (:lang(ja)/:lang(ko) font stack), screen reading pronunciation,
  // And platform methods that only get document (such as Web openCommunity) all rely on it; index.html is just a placeholder "en".
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocalePreference = useCallback(
    (newPreference: LocalePreference) => {
      const normalizedPreference = normalizeUiLocalePreference(newPreference);
      const operationSeq = localePreferenceOperationSeqRef.current + 1;
      localePreferenceOperationSeqRef.current = operationSeq;
      setLocalePreferenceState(normalizedPreference);
      persistLocalePreference(normalizedPreference);
      void (async () => {
        const resolvedLocale =
          normalizedPreference === "system"
            ? normalizeUiLocale(await resolveSystemLocale())
            : "en-US";
        if (localePreferenceOperationSeqRef.current !== operationSeq) {
          return;
        }
        if (normalizedPreference === "system") {
          setSystemLocale(resolvedLocale);
        }
        setLocaleResolved(true);
        const broadcastPayload: LocaleBroadcastPayload = {
          preference: normalizedPreference,
          resolvedLocale,
        };
        if (!applyingBroadcastRef.current && broadcastService) {
          // Cross-window language synchronization cannot wait for settingService persistence RPCs.
          // Persistence may timeout or reject, but the local UI and other windows should be synchronized first based on the user's last selection.
          ignoredLocalLocaleBroadcastPayloadRef.current = broadcastPayload;
          void broadcastService
            .send({
              channel: STATE_LOCALE_CHANNEL,
              payload: broadcastPayload,
            })
            .finally(() => {
              if (
                ignoredLocalLocaleBroadcastPayloadRef.current?.preference ===
                  broadcastPayload.preference &&
                ignoredLocalLocaleBroadcastPayloadRef.current.resolvedLocale ===
                  broadcastPayload.resolvedLocale
              ) {
                ignoredLocalLocaleBroadcastPayloadRef.current = null;
              }
            });
        }
        enqueueLocalePreferenceUpdate(operationSeq, resolvedLocale, normalizedPreference);
      })();
    },
    [broadcastService, enqueueLocalePreferenceUpdate, persistLocalePreference, resolveSystemLocale],
  );

  useEffect(() => {
    if (!broadcastService) {
      return;
    }

    const subscription = broadcastService.onMessage((message) => {
      if (
        !shouldApplyLocaleBroadcastMessage(message, {
          ignoredLocalPayload: ignoredLocalLocaleBroadcastPayloadRef.current,
        })
      ) {
        return;
      }

      ignoredLocalLocaleBroadcastPayloadRef.current = null;
      const payload = resolveLocaleBroadcastPayload(message.payload);
      if (!payload) {
        return;
      }
      applyingBroadcastRef.current = true;
      try {
        // Language switching actually occurs in IntlProvider and cannot just rely on the locale field in the store.
        // Structured broadcast needs to carry both user preferences and parsing language to prevent the system from being downgraded to a fixed language by other windows.
        localePreferenceOperationSeqRef.current += 1;
        setLocalePreferenceState(normalizeUiLocalePreference(payload.preference));
        persistLocalePreference(normalizeUiLocalePreference(payload.preference));
        setSystemLocale(normalizeUiLocale(payload.resolvedLocale));
        setLocaleResolved(true);
      } finally {
        applyingBroadcastRef.current = false;
      }
    });

    return () => subscription.dispose();
  }, [broadcastService, persistLocalePreference]);

  // The independent window (resource manager) without settingService / broadcastService only recognizes localStorage;
  // When the main window switches the language and writes it to localStorage, it is followed by the storage event and there is no need to reopen the window.
  useEffect(() => {
    if (settingService || broadcastService || typeof window === "undefined") {
      return;
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LOCALE_PREFERENCE_KEY || !isLocalePreference(event.newValue)) {
        return;
      }
      localePreferenceOperationSeqRef.current += 1;
      setLocalePreferenceState(normalizeUiLocalePreference(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [broadcastService, settingService]);

  const setLocale = useCallback(
    (newLocale: Locale) => {
      setLocalePreference(newLocale);
    },
    [setLocalePreference],
  );

  const intl = useMemo(() => createIntl(locale), [locale]);

  const value = useMemo<IntlContextValue>(
    () => ({ intl, locale, localePreference, localeResolved, setLocale, setLocalePreference }),
    [intl, locale, localePreference, localeResolved, setLocale, setLocalePreference],
  );

  return <IntlContext value={value}>{children}</IntlContext>;
}

/** Get intl context */
export function usePixCodeIntl(): IntlContextValue {
  const ctx = useContext(IntlContext);
  if (!ctx) {
    throw new Error("usePixCodeIntl must be used within a PixCodeIntlProvider");
  }
  return ctx;
}
