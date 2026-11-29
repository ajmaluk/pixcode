/* oxlint-disable eslint(max-lines) */
/**
 * WelcomeScreen — optional PixCode account login entry.
 *
 * Login is only needed for PixCode Models and account features. Users can skip
 * it and use PixCode with their own model provider.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, TriangleAlertIcon } from "lucide-react";
import { type OAuthProviderMeta, SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import {
  TID_OAUTH_CANCEL,
  TID_OAUTH_COPY_LOGIN_LINK,
  TID_OAUTH_ERROR,
  TID_OAUTH_LOGIN_BUTTON,
} from "@pixcode/shared/test-ids";
import { Alert, AlertDescription } from "./components/ui/alert.js";
import { Button } from "./components/ui/button.js";
import { PixCodeAboutLogo } from "@/components/ui/PixCodeAboutLogo.js";
import { useOAuth } from "./hooks/useOAuth.js";
import { usePlatform } from "./hooks/usePlatform.js";
import { usePixCodeIntl } from "./i18n/IntlProvider.js";
import { ThemeHeroVisual } from "./openWorkspacePageThemeHero.js";
import { usePixCodeStore } from "./store/StoreProvider.js";
import { DesktopOverlayWindowControls } from "@/DesktopOverlayWindowControls.js";
import { toast } from "@/components/ui/toast.js";
import type { useCredentialStoreRecovery } from "@/hooks/useCredentials.js";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog.js";

export function CredentialStoreRecovery({
  recovery,
}: {
  recovery: ReturnType<typeof useCredentialStoreRecovery>;
}) {
  const { intl } = usePixCodeIntl();
  const [confirming, setConfirming] = useState(false);
  const text = (id: Parameters<typeof intl.formatMessage>[0]["id"]) => intl.formatMessage({ id });
  return (
    <main
      data-testid="credential-store-recovery"
      className="relative flex min-h-dvh items-center justify-center bg-background p-4 text-foreground"
    >
      <DesktopOverlayWindowControls />
      <section className="w-full max-w-md space-y-4 rounded-2xl border border-popover-border bg-background p-6 text-ui-base shadow-md">
        <h1 className="text-ui-lg font-semibold">{text("login.credentialStore.title")}</h1>
        <p className="text-foreground-subtle">
          {text(
            recovery.state?.status === "recovered"
              ? "login.credentialStore.done"
              : recovery.state?.status === "changed"
                ? "login.credentialStore.changed"
                : "login.credentialStore.description",
          )}
        </p>
        {recovery.state?.status === "recovered" && (
          <p className="break-all text-ui-sm text-foreground-subtle">{recovery.state.backupPath}</p>
        )}
        {recovery.failed && (
          <Alert variant="destructive" data-testid="credential-store-recovery-error">
            <AlertDescription>{text("login.credentialStore.failed")}</AlertDescription>
          </Alert>
        )}
        {recovery.state?.status === "corrupt" ? (
          <Button
            data-testid="credential-store-recovery-open"
            disabled={recovery.busy}
            onClick={() => setConfirming(true)}
          >
            {text("login.credentialStore.restore")}
          </Button>
        ) : (
          <Button
            data-testid="credential-store-recovery-reload"
            onClick={() => window.location.reload()}
          >
            {text("login.credentialStore.reload")}
          </Button>
        )}
      </section>
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!recovery.busy) setConfirming(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{text("login.credentialStore.restore")}</AlertDialogTitle>
            <AlertDialogDescription>{text("login.credentialStore.confirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="credential-store-recovery-cancel"
              disabled={recovery.busy}
            >
              {text("common.cancel")}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              data-testid="credential-store-recovery-confirm"
              disabled={recovery.busy}
              onClick={async () => {
                await recovery.recover();
                setConfirming(false);
              }}
            >
              {text("login.credentialStore.restore")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

const LOGIN_TERMS_URL = "https://pixcode.uthakkan.in/terms";
const LOGIN_PRIVACY_URL = "https://pixcode.uthakkan.in/privacy";

interface WelcomeScreenProps {
  onComplete: (reason: LoginCompleteReason) => void | Promise<void>;
}

export type LoginCompleteReason = "oauth" | "apiKey" | "skip";

/** Legacy region value kept for callers; PixCode has one global account. */
type SingleLoginRegion = "domestic" | "global";

/** Legacy locale-to-region mapping kept for callers; login itself is global. */
export function resolveLoginRegionForLocale(locale: string): SingleLoginRegion {
  return locale === "en-US" ? "global" : "domestic";
}

export function WelcomeScreen({ onComplete }: WelcomeScreenProps) {
  const { intl } = usePixCodeIntl();
  const platform = usePlatform();
  return (
    <main className="relative h-full min-h-dvh overflow-hidden bg-background text-foreground">
      <ThemeHeroVisual className="absolute inset-0" />
      {/* Native drag hits are not constrained by pointer-events/z-index; the drag layer must avoid the window control and be declared before the no-drag area. */}
      <div className="pointer-events-none absolute left-0 top-0 right-0 z-10 flex h-12 items-center [app-region:drag] platform-windows-desktop:right-[134px] platform-linux-desktop:right-[134px]" />
      <DesktopOverlayWindowControls />
      {/* When the short window expands the form, the absolutely positioned protocol will cover the operation area; the same scroll layout ensures that both are reachable, and the window control is still on the outer layer. */}
      <div className="relative z-10 flex h-dvh flex-col items-center overflow-y-auto px-4 pb-6 pt-14 sm:px-6">
        <div className="flex w-full flex-1 shrink-0 items-center justify-center py-6">
          <section className="flex w-full max-w-sm shrink-0 flex-col gap-7 rounded-2xl bg-background p-8 text-ui-base/relaxed shadow-md sm:p-10">
            <LoginPanel active onComplete={onComplete} />
          </section>
        </div>
        <footer className="pointer-events-none flex shrink-0 flex-col items-center gap-2 text-center text-ui-xs text-foreground-subtle">
          <p className="flex flex-wrap items-center justify-center gap-x-1">
            <span>{intl.formatMessage({ id: "login.agreement.prefix" })}</span>
            <button
              type="button"
              className="pointer-events-auto rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                void platform.openExternal(LOGIN_TERMS_URL);
              }}
            >
              {intl.formatMessage({ id: "login.agreement.terms" })}
            </button>
            <span>{intl.formatMessage({ id: "login.agreement.conjunction" })}</span>
            <button
              type="button"
              className="pointer-events-auto rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                void platform.openExternal(LOGIN_PRIVACY_URL);
              }}
            >
              {intl.formatMessage({ id: "login.agreement.privacy" })}
            </button>
          </p>
          <p>{intl.formatMessage({ id: "login.copyright" })}</p>
        </footer>
      </div>
    </main>
  );
}

interface LoginPanelProps {
  active: boolean;
  onComplete: (reason: LoginCompleteReason) => void | Promise<void>;
}

interface ActiveLoginEntryAttempt {
  id: number;
  providerId: OAuthProviderMeta["id"];
}

export function shouldCompleteProviderLoginAttempt(params: {
  attempt: ActiveLoginEntryAttempt | null;
  successProvider: OAuthProviderMeta["id"] | null;
}): boolean {
  return !params.attempt || params.successProvider === params.attempt.providerId;
}

export function shouldCompleteLoginFromExistingUser(params: {
  hasUser: boolean;
  attempt: ActiveLoginEntryAttempt | null;
}): boolean {
  return params.hasUser && !params.attempt;
}

export function LoginPanel({ active, onComplete }: LoginPanelProps) {
  const { intl, locale, setLocalePreference } = usePixCodeIntl();
  const {
    startLogin,
    cancel,
    reset,
    status,
    error,
    providers,
    loadingProviders,
    pendingProvider,
    authorizeUrl,
    refreshProviders,
  } = useOAuth();
  const user = usePixCodeStore((s) => s.user);
  const oauthError = usePixCodeStore((s) => s.oauthError);
  const setOAuthError = usePixCodeStore((s) => s.setOAuthError);
  const oauthSuccessSeq = usePixCodeStore((s) => s.oauthSuccessSeq);
  const lastOAuthSuccessProvider = usePixCodeStore((s) => s.lastOAuthSuccessProvider);
  const loginEntryRequest = usePixCodeStore((s) => s.loginEntryRequest);
  const clearLoginEntryRequest = usePixCodeStore((s) => s.clearLoginEntryRequest);
  const markLoginEntryAttemptStatus = usePixCodeStore((s) => s.markLoginEntryAttemptStatus);
  const [loginRegion, setLoginRegion] = useState<SingleLoginRegion>(() =>
    resolveLoginRegionForLocale(locale),
  );
  const loginRegionUserSelectedRef = useRef(false);
  const wasActiveRef = useRef(active);
  const consumedLoginRequestRef = useRef<number | null>(null);
  const observedOAuthSuccessSeqRef = useRef(oauthSuccessSeq);
  const lastAttemptProviderRef = useRef<OAuthProviderMeta["id"] | null>(null);
  const activeLoginEntryAttemptRef = useRef<ActiveLoginEntryAttempt | null>(null);
  const shownLoginErrorRef = useRef<string | null>(null);

  const finishActiveLoginEntryAttempt = useCallback(
    (status: "succeeded" | "cancelled" | "failed") => {
      const attempt = activeLoginEntryAttemptRef.current;
      if (!attempt) {
        return;
      }
      activeLoginEntryAttemptRef.current = null;
      markLoginEntryAttemptStatus(attempt.id, status);
    },
    [markLoginEntryAttemptStatus],
  );

  const startTrackedLogin = useCallback(
    (
      provider: OAuthProviderMeta["id"],
      options?: Parameters<typeof startLogin>[1],
      loginEntryAttemptId?: number,
    ) => {
      const activeAttempt = activeLoginEntryAttemptRef.current;
      if (activeAttempt && activeAttempt.id !== loginEntryAttemptId) {
        // When the user starts another login process on the unified login page, the old purchase intention cannot continue to wait.
        finishActiveLoginEntryAttempt("cancelled");
      }
      // If the store oauthError left over from the previous failure is not cleared, the new process will enter the waiting state.
      // The failure prompt will be on the same screen as the waiting prompt (for example, the login portal will be closed after failure, and then the login will be automatically continued from the settings page).
      shownLoginErrorRef.current = null;
      setOAuthError(null);
      if (loginEntryAttemptId !== undefined) {
        activeLoginEntryAttemptRef.current = {
          id: loginEntryAttemptId,
          providerId: provider,
        };
        markLoginEntryAttemptStatus(loginEntryAttemptId, "waiting");
      }
      lastAttemptProviderRef.current = provider;
      return startLogin(provider, options);
    },
    [finishActiveLoginEntryAttempt, markLoginEntryAttemptStatus, setOAuthError, startLogin],
  );

  const visibleProviders = useMemo(() => resolveVisibleLoginProviders(providers), [providers]);
  const loginProvider = useMemo(
    () => resolveSingleLoginProvider(visibleProviders, loginRegion),
    [visibleProviders, loginRegion],
  );

  // The language may be parsed after mounting (such as system preferences); let the region follow the language before the user manually switches regions.
  useEffect(() => {
    if (loginRegionUserSelectedRef.current) {
      return;
    }
    setLoginRegion(resolveLoginRegionForLocale(locale));
  }, [locale]);

  useEffect(() => {
    if (active) {
      void refreshProviders();
    }
  }, [active, refreshProviders]);

  useEffect(() => {
    if (
      !active ||
      !loginEntryRequest?.providerId ||
      consumedLoginRequestRef.current === loginEntryRequest.id
    ) {
      return;
    }

    consumedLoginRequestRef.current = loginEntryRequest.id;
    clearLoginEntryRequest(loginEntryRequest.id);
    // The login/connection portal of the Model Provider used to bypass the unified login portal and directly initiate OAuth.
    // As a result, users cannot see unified wait, cancellation and error status. Here, the specified provider is automatically started after WelcomeScreen is opened.
    // Reuse the loading process of the login portal, and use request id to prevent repeated initiation in React strict mode.
    void startTrackedLogin(
      loginEntryRequest.providerId,
      {
        purpose: loginEntryRequest.purpose,
      },
      loginEntryRequest.id,
    );
  }, [active, clearLoginEntryRequest, loginEntryRequest, startTrackedLogin]);

  // When the Root layer OAuth callback fails, Zustand oauthError is written, and the unified login portal is responsible for displaying errors.
  useEffect(() => {
    if (oauthError && active) {
      finishActiveLoginEntryAttempt("failed");
      reset(); // Reset the waiting state of useOAuth
      // oauthError is already in the store, and the UI below will read and display it.
    }
  }, [active, finishActiveLoginEntryAttempt, oauthError, reset]);

  useEffect(() => {
    if (active && status === "error") {
      finishActiveLoginEntryAttempt("failed");
    }
  }, [active, finishActiveLoginEntryAttempt, status]);

  // If login fails, use global toast: the prompt does not occupy the login card layout, and only retry/cancel operations are retained in the card.
  // The same message will only be displayed once; clear the deduplication mark when logging in again, allowing the same error to be prompted again.
  useEffect(() => {
    if (!active) {
      return;
    }
    const message = oauthError || (status === "error" ? error : null);
    if (!message || shownLoginErrorRef.current === message) {
      return;
    }
    shownLoginErrorRef.current = message;
    toast(message);
  }, [active, error, oauthError, status]);

  // After the OAuth callback is successful, the root layer sets the user, and the unified login portal is automatically closed.
  useEffect(() => {
    if (
      active &&
      shouldCompleteLoginFromExistingUser({
        hasUser: Boolean(user),
        attempt: activeLoginEntryAttemptRef.current,
      })
    ) {
      // The global user may come from another Provider and cannot log in the newly initiated purchase.
      // Misjudged as success; Provider-specific attempt is only completed by matching OAuth success.
      reset();
      setOAuthError(null);
      void onComplete("oauth");
    }
  }, [active, finishActiveLoginEntryAttempt, onComplete, reset, setOAuthError, user]);

  useEffect(() => {
    if (!active) {
      observedOAuthSuccessSeqRef.current = oauthSuccessSeq;
      return;
    }

    if (oauthSuccessSeq > observedOAuthSuccessSeqRef.current) {
      observedOAuthSuccessSeqRef.current = oauthSuccessSeq;
    } else {
      return;
    }

    if (
      status === "waiting" &&
      shouldCompleteProviderLoginAttempt({
        attempt: activeLoginEntryAttemptRef.current,
        successProvider: lastOAuthSuccessProvider,
      })
    ) {
      // provider connection reuses the same login portal visual process,
      // However, App user will not be written after success; here, Root's success signal is used to close the login portal and keep user interaction unchanged.
      finishActiveLoginEntryAttempt("succeeded");
      reset();
      setOAuthError(null);
      void onComplete("oauth");
    }
  }, [
    active,
    finishActiveLoginEntryAttempt,
    lastOAuthSuccessProvider,
    oauthSuccessSeq,
    onComplete,
    reset,
    setOAuthError,
    status,
  ]);

  const handleCopyLoginLink = useCallback(async () => {
    if (!authorizeUrl || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast(intl.formatMessage({ id: "login.oauth.copyLinkFailed" }));
      return;
    }

    try {
      await navigator.clipboard.writeText(authorizeUrl);
      toast(intl.formatMessage({ id: "login.oauth.copyLinkSuccess" }));
    } catch {
      toast(intl.formatMessage({ id: "login.oauth.copyLinkFailed" }));
    }
  }, [authorizeUrl, intl]);

  const handleSkipLogin = useCallback(() => {
    finishActiveLoginEntryAttempt("cancelled");
    reset();
    setOAuthError(null);
    void onComplete("skip");
  }, [finishActiveLoginEntryAttempt, onComplete, reset, setOAuthError]);

  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      return;
    }

    if (!wasActiveRef.current) {
      return;
    }
    wasActiveRef.current = false;

    if (status === "waiting") {
      void cancel(pendingProvider ?? undefined);
    }
    finishActiveLoginEntryAttempt("cancelled");
    reset();
    setOAuthError(null);
    clearLoginEntryRequest();
  }, [
    active,
    cancel,
    clearLoginEntryRequest,
    finishActiveLoginEntryAttempt,
    pendingProvider,
    reset,
    setOAuthError,
    status,
  ]);

  return (
    <>
      <LoginPanelHeader
        title={intl.formatMessage({ id: "login.title" })}
        description={intl.formatMessage({ id: "login.description" })}
      >
        {null}
      </LoginPanelHeader>

      {/* idle → waiting will replace the operation area as a whole, and the waiting state is shorter than the button list; when the page is vertically centered
          The card will first shrink, the authorization link will appear, and then become taller, which will appear as jittering when clicking to log in.
          Fixed the minimum height of the status area to keep the card frame stable during switching. */}
      <div className="min-h-36 space-y-6">
        {/* Bugfix: After the Root layer writes oauthError (polling/callback failure), the effect will reset useOAuth back to idle.
            If only status==="idle" is judged, the failure block and the channel button list will be on the same screen and the status will be entangled.
            During the failure period, the failure block below will take over (re-login/cancel), and the channel list will come back after the error is cleared. */}
        {status === "idle" && !oauthError && (
          <div className="space-y-4">
            {loadingProviders ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-6 text-ui-base text-foreground-subtle">
                <LoaderCircle className="size-4 animate-spin" />
                {intl.formatMessage({ id: "login.oauth.loadingProviders" })}
              </div>
            ) : null}

            {!loadingProviders && !loginProvider ? (
              <Alert
                variant="warning"
                className="flex items-center justify-center gap-2 text-center"
                data-testid={TID_OAUTH_ERROR}
              >
                <TriangleAlertIcon className="size-4" />
                <AlertDescription className="text-center">
                  {intl.formatMessage({ id: "login.oauth.noProviders" })}
                </AlertDescription>
              </Alert>
            ) : null}

            {!loadingProviders ? (
              <div className="flex flex-col items-center">
                <Button
                  variant="default"
                  className="h-11 w-full rounded-lg text-ui-base font-medium"
                  size="lg"
                  data-testid={TID_OAUTH_LOGIN_BUTTON}
                  disabled={!loginProvider}
                  onClick={() => {
                    if (loginProvider) void startTrackedLogin(loginProvider);
                  }}
                >
                  <span className="min-w-0 truncate">
                    {intl.formatMessage({ id: "login.singleLogin.browserButton" })}
                  </span>
                </Button>
                <p className="mt-4 text-center text-ui-sm text-foreground-subtle">
                  {intl.formatMessage({ id: "login.optionalHint" })}
                </p>
                <button
                  type="button"
                  className="mt-2 rounded-sm text-ui-base font-medium text-foreground-subtle underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  data-testid="login-skip"
                  onClick={handleSkipLogin}
                >
                  {intl.formatMessage({ id: "login.skip" })}
                </button>
              </div>
            ) : null}
          </div>
        )}

        {status === "waiting" && (
          <div className="flex flex-col">
            <div className="flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-2 text-ui-base text-foreground-subtle">
              <LoaderCircle className="size-4 animate-spin" />
              {intl.formatMessage({ id: "login.singleLogin.waiting" })}
            </div>
            <Button
              variant="outline"
              className="mt-2.5 h-10 w-full text-ui-base"
              size="lg"
              data-testid={TID_OAUTH_CANCEL}
              onClick={() => {
                // "Cancel" in the OAuth waiting state should only cancel the browser authorization wait.
                // The entire login portal cannot be closed, otherwise the user needs to reopen it from the portal to change the login method.
                finishActiveLoginEntryAttempt("cancelled");
                void cancel(pendingProvider ?? undefined);
              }}
            >
              {intl.formatMessage({ id: "login.oauth.cancel" })}
            </Button>
            {/* The third line has a fixed placeholder. When the authorization link arrives late, only the content will be replaced, and the card height and button position will not be changed. */}
            <div className="mt-4 flex h-7 items-center justify-center gap-1 text-center text-ui-sm text-foreground-subtle">
              {authorizeUrl ? (
                <>
                  <span>{intl.formatMessage({ id: "login.oauth.browserNotOpened" })}</span>
                  <button
                    type="button"
                    className="font-medium text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid={TID_OAUTH_COPY_LOGIN_LINK}
                    onClick={() => void handleCopyLoginLink()}
                  >
                    {intl.formatMessage({ id: "login.oauth.copyLoginLink" })}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        )}

        {(status === "error" || oauthError) && (
          // The error text has been changed to a global toast; only failed operations are retained here, and the test id continues to mark the failed state.
          <div className="space-y-4" data-testid={TID_OAUTH_ERROR}>
            <Button
              className="h-10 w-full text-ui-base"
              size="lg"
              onClick={() => {
                const retryProvider = resolveLoginRetryProvider({
                  pendingProvider,
                  lastAttemptProvider: lastAttemptProviderRef.current,
                  providers: visibleProviders,
                });
                if (!retryProvider) {
                  return;
                }
                // Failure of the OAuth callback triggers reset(), which clears the pendingProvider.
                // Re-login must follow the failed channel; if there is no record, return to the currently selected area.
                // Store residual errors are cleared uniformly before startTrackedLogin is initiated.
                void startTrackedLogin(retryProvider);
              }}
            >
              {intl.formatMessage({ id: "login.oauth.retry" })}
            </Button>
            <Button
              variant="outline"
              className="h-10 w-full text-ui-base"
              size="lg"
              data-testid={TID_OAUTH_CANCEL}
              onClick={() => {
                // In the failed state, you cannot just "log in again" and try again along the original channel: if you want to change the channel, you can only close it.
                // When the login portal is reopened, it is easy to fail repeatedly on the same failed link. Here the alignment wait state is canceled
                // Semantics: End this failed process and return to the channel list, and the login portal will not be closed.
                finishActiveLoginEntryAttempt("cancelled");
                setOAuthError(null);
                void cancel(pendingProvider ?? undefined);
              }}
            >
              {intl.formatMessage({ id: "login.oauth.cancel" })}
            </Button>
            <button
              type="button"
              className="w-full rounded-sm text-center text-ui-base font-medium text-foreground-subtle underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="login-skip"
              onClick={handleSkipLogin}
            >
              {intl.formatMessage({ id: "login.skip" })}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function LoginPanelHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <header className="flex flex-col items-center gap-4 text-center">
      <LoginPanelLogo />
      <div className="flex flex-col items-center gap-1 text-center">
        <h1 className="text-ui-xl font-semibold tracking-tight">{title}</h1>
        <p className="text-ui-base/relaxed text-foreground-subtle">{description}</p>
      </div>
      {children}
    </header>
  );
}

function LoginPanelLogo() {
  return (
    // The login logo shell has a fixed dark background, and the border cannot follow the light theme token, otherwise the border under the light theme will be too heavy.
    <div
      className="relative flex size-16 items-center justify-center rounded-2xl bg-[linear-gradient(180deg,#000000_0%,#151718_100%)] text-[#ffffff] shadow-lg/20 before:pointer-events-none before:absolute before:inset-0 before:rounded-2xl before:border before:border-[rgba(255,255,255,0.1)]"
      aria-label="PixCode"
      role="img"
    >
      <PixCodeAboutLogo className="h-auto w-10" />
    </div>
  );
}

function getProviderPriority(provider: OAuthProviderMeta): number {
  // PixCode account login is the only built-in login entry.
  return provider.id === SUPABASE_PROVIDER_ID ? 0 : 10 + provider.order;
}

export function resolveVisibleLoginProviders(providers: OAuthProviderMeta[]): OAuthProviderMeta[] {
  return [...providers].sort((left, right) => {
    return getProviderPriority(left) - getProviderPriority(right);
  });
}

export function resolveSingleLoginProvider(
  providers: OAuthProviderMeta[],
  _region: SingleLoginRegion,
): OAuthProviderMeta["id"] | null {
  return (
    providers.find((provider) => provider.id === SUPABASE_PROVIDER_ID && provider.enabled)?.id ??
    null
  );
}

export function resolveLoginRetryProvider({
  pendingProvider,
  lastAttemptProvider,
  providers,
}: {
  pendingProvider: OAuthProviderMeta["id"] | null;
  lastAttemptProvider: OAuthProviderMeta["id"] | null;
  providers: OAuthProviderMeta[];
}): OAuthProviderMeta["id"] | null {
  return pendingProvider ?? lastAttemptProvider ?? providers[0]?.id ?? null;
}
