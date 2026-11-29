/**
 * useOAuth - OAuth login process hook
 *
 * Only responsible for initiating login and UI state management.
 * OAuth callbacks are monitored in the Root/App resident layer and are not in this hook.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { OAuthProviderId, OAuthProviderMeta } from "@pixcode/shared";
import { isBuiltinOAuthProvider, resolveSafeTelemetryHostname } from "@pixcode/shared";
import { reportAppTelemetryEvent } from "@/lib/appTelemetry.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import type { LoginEntryPurpose } from "@/store/index.js";
import { usePixCodeStore } from "@/store/StoreProvider.js";
import { logger } from "@/logger.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useServices } from "@/hooks/useServices.js";

type OAuthStatus = "idle" | "waiting" | "error";

export function useOAuth() {
  const { oauthService } = useServices();
  const platform = usePlatform();
  const { intl } = usePixCodeIntl();
  const [status, setStatus] = useState<OAuthStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<OAuthProviderMeta[]>([]);
  const [activeProvider, setActiveProvider] = useState<OAuthProviderId | null>(null);
  const [loadingProviders, setLoadingProviders] = useState(true);
  // activeProvider True when read fails. null I can't tell the difference between "Confirm not logged in" and "Not read".
  // The callers that need to be distinguished (directed display in the plug-in store) use it to judge, and other callers are not affected.
  const [activeProviderReadFailed, setActiveProviderReadFailed] = useState(false);
  const [pendingProvider, setPendingProvider] = useState<OAuthProviderId | null>(null);
  const [authorizeUrl, setAuthorizeUrl] = useState<string | null>(null);
  const loginAttemptRef = useRef(0);
  const providerRefreshRef = useRef(0);
  const setOAuthPollingActive = usePixCodeStore((state) => state.setOAuthPollingActive);

  const refreshProviders = useCallback(async () => {
    const refresh = ++providerRefreshRef.current;
    const isCurrent = () => providerRefreshRef.current === refresh;
    try {
      setLoadingProviders(true);
      setActiveProviderReadFailed(false);
      const providerList = await oauthService.getProviders();
      if (!isCurrent()) return;
      setProviders(providerList);

      try {
        const active = await oauthService.getActiveProvider();
        if (!isCurrent()) return;
        setActiveProvider(active);
      } catch (err) {
        if (!isCurrent()) return;
        // Failure to read the account does not mean that the channel is unavailable; the obtained metadata is retained and only the local account projection is cleared.
        // Do not clean or rebuild credentials in the UI to avoid treating the entire database damage or IO failure as a single recoverable ciphertext.
        logger.warn("[useOAuth] Failed to load active provider, retaining login channel:", err);
        setActiveProvider(null);
        setActiveProviderReadFailed(true);
      }
    } catch (err) {
      if (!isCurrent()) return;
      logger.error("[useOAuth] Failed to load provider list:", err);
      setProviders([]);
      setActiveProvider(null);
      // When the channel list failed, the activeProvider was not read, and it was also not "confirmed not logged in".
      setActiveProviderReadFailed(true);
    } finally {
      if (isCurrent()) setLoadingProviders(false);
    }
  }, [oauthService]);

  useEffect(() => {
    void refreshProviders();
    // Late success, failure, and finally cannot override the state of a new service instance or an unloaded interface.
    return () => {
      providerRefreshRef.current += 1;
    };
  }, [refreshProviders]);

  const startLogin = useCallback(
    async (provider: OAuthProviderId, options: { purpose?: LoginEntryPurpose } = {}) => {
      const loginAttempt = ++loginAttemptRef.current;
      try {
        setStatus("waiting");
        setError(null);
        setPendingProvider(provider);
        setAuthorizeUrl(null);

        const {
          authorizeUrl,
          state,
          provider: startedProvider,
        } = await oauthService.startOAuthWithPolling(provider);

        if (loginAttemptRef.current !== loginAttempt) {
          return;
        }

        setAuthorizeUrl(authorizeUrl);
        platform.registerOAuthState({ state, provider: startedProvider });
        setOAuthPollingActive(isBuiltinOAuthProvider(startedProvider));
        platform.openExternal(authorizeUrl);
        void reportAppTelemetryEvent(
          platform,
          {
            elementName: "app_login_ck",
            eventRegion: "app",
            eventType: "ck",
            eventExtraDetail: {
              // The authorization URL contains state/credential parameters; only the hostname is taken, and the browser still uses the full address above.
              login_url: resolveSafeTelemetryHostname(authorizeUrl),
            },
          },
          "useOAuth",
        );

        logger.info("[useOAuth] OAuth process has been started, waiting for browser callback", {
          provider: startedProvider,
          purpose: options.purpose ?? "app-login",
        });
      } catch (err) {
        // The failure of the old init may occur later than the successful return of the new login, and the polling of the new flow cannot be reversed or the UI can be overwritten.
        if (loginAttemptRef.current !== loginAttempt) {
          return;
        }
        logger.error("[useOAuth] Failed to start OAuth:", err);
        setOAuthPollingActive(false);
        setStatus("error");
        setAuthorizeUrl(null);
        // Failure to start OAuth is also a login failure, and the original text of the server or platform error is not displayed to the user.
        // The original text is rendered through i18n to avoid specific failure reasons such as provider/token on the login page.
        setError(intl.formatMessage({ id: "login.oauth.loginFailure" }));
        setPendingProvider(null);
      }
    },
    [intl, oauthService, platform, setOAuthPollingActive],
  );

  const cancel = useCallback(
    async (provider?: OAuthProviderId) => {
      loginAttemptRef.current += 1;
      setAuthorizeUrl(null);
      await oauthService.cancelPending(provider);
      setOAuthPollingActive(false);
      setStatus("idle");
      setError(null);
      setPendingProvider(null);
    },
    [oauthService, setOAuthPollingActive],
  );

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
    setPendingProvider(null);
    setAuthorizeUrl(null);
  }, []);

  /** Called by the callback listener of the Root/App layer to update the UI state */
  const setOAuthError = useCallback((message: string) => {
    setStatus("error");
    setError(message);
    setPendingProvider(null);
    setAuthorizeUrl(null);
  }, []);

  const setOAuthSuccess = useCallback(async () => {
    setStatus("idle");
    setError(null);
    setPendingProvider(null);
    setAuthorizeUrl(null);
    await refreshProviders();
  }, [refreshProviders]);

  return {
    startLogin,
    cancel,
    reset,
    status,
    error,
    providers,
    activeProvider,
    activeProviderReadFailed,
    loadingProviders,
    pendingProvider,
    authorizeUrl,
    refreshProviders,
    setOAuthError,
    setOAuthSuccess,
  };
}
