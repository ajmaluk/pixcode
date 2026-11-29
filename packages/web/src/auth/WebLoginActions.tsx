import { useEffect, useRef, useState } from "react";
import { SUPABASE_PROVIDER_ID } from "@pixcode/shared";
import { Button } from "@pixcode/ui/button";
import { renderOAuthProviderIcon } from "@pixcode/ui/oauth-provider-icon";
import { getWebAuthCopy } from "#src/auth/webAuthLocale.js";
import type { WebOAuthProviderId } from "#src/auth/contract.js";

export interface WebLoginActionsProps {
  locale?: "zh-CN" | "en-US";
  onLogin: (provider: WebOAuthProviderId, signal: AbortSignal) => Promise<void> | void;
}

export function WebLoginActions({ locale, onLogin }: WebLoginActionsProps) {
  const copy = getWebAuthCopy(locale);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);
  const cancel = () => {
    attempt.current?.abort();
    attempt.current = null;
    setPending(false);
    setFailed(false);
  };
  useEffect(() => {
    // After a same-page redirect and pressing Back, the browser may restore this page from bfcache, so pending state must reset to allow logging in again.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      attempt.current = null;
      setPending(false);
      setFailed(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  const submit = () => {
    if (attempt.current) return;
    const current = new AbortController();
    attempt.current = current;
    setPending(true);
    setFailed(false);
    // Success means the current page has redirected to the auth site; keep pending state until leaving; reset only on failure.
    Promise.resolve(onLogin(SUPABASE_PROVIDER_ID, current.signal)).catch(() => {
      if (attempt.current !== current) return;
      attempt.current = null;
      setPending(false);
      if (!current.signal.aborted) setFailed(true);
    });
  };
  return (
    <div className="space-y-3">
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={pending}
        data-testid="web-login-submit"
        data-share-login-provider={SUPABASE_PROVIDER_ID}
        onClick={submit}
      >
        {renderOAuthProviderIcon(SUPABASE_PROVIDER_ID, "size-4")}
        {pending ? copy.waiting : copy.loginAction[SUPABASE_PROVIDER_ID]}
      </Button>
      {pending ? (
        <>
          <p className="text-ui-xs leading-5 text-foreground-subtle" role="status">
            {copy.authorizationHint}
          </p>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            data-testid="web-login-cancel"
            onClick={cancel}
          >
            {copy.cancelAction}
          </Button>
        </>
      ) : null}
      {failed ? (
        <p className="text-ui-xs leading-5 text-destructive" role="alert">
          {copy.callbackErrorDescription}
        </p>
      ) : null}
    </div>
  );
}
