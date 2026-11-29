import type { WebOAuthProviderId } from "./contract.js";

type WebAuthLocale = "zh-CN" | "en-US";

interface WebAuthPageCopy {
  authorizeAction: string;
  waiting: string;
  authorizationHint: string;
  cancelAction: string;
  brand: string;
  loginTitle: string;
  loginDescription: string;
  loginAction: Record<WebOAuthProviderId, string>;
  callbackTitle: string;
  callbackDescription: string;
  callbackErrorTitle: string;
  callbackErrorDescription: string;
  retryAction: string;
}

const WEB_AUTH_COPY = {
  "zh-CN": {
    authorizeAction: "Authorize in browser",
    waiting: "Waiting for authorization",
    authorizationHint:
      "Opening the authorization page. You will return here automatically after authorizing.",
    cancelAction: "Cancel",
    brand: "PixCode",
    loginTitle: "Sign In To Continue",
    loginDescription: "Sign in with the same PixCode account as on your computer.",
    loginAction: {
      supabase: "Sign in with PixCode",
    },
    callbackTitle: "Finishing Sign-In",
    callbackDescription: "Verifying your account identity.",
    callbackErrorTitle: "Sign-In Failed",
    callbackErrorDescription: "The authorization flow did not complete. Sign in again.",
    retryAction: "Sign In Again",
  },
  "en-US": {
    authorizeAction: "Authorize in browser",
    waiting: "Waiting for authorization",
    authorizationHint:
      "Opening the authorization page. You will return here automatically after authorizing.",
    cancelAction: "Cancel",
    brand: "PixCode",
    loginTitle: "Sign In To Continue",
    loginDescription: "Sign in with the same PixCode account as on your computer.",
    loginAction: {
      supabase: "Sign in with PixCode",
    },
    callbackTitle: "Finishing Sign-In",
    callbackDescription: "Verifying your account identity.",
    callbackErrorTitle: "Sign-In Failed",
    callbackErrorDescription: "The authorization flow did not complete. Sign in again.",
    retryAction: "Sign In Again",
  },
} satisfies Record<WebAuthLocale, WebAuthPageCopy>;

function resolveWebAuthLocale(language?: string): WebAuthLocale {
  const candidate =
    language ??
    document.documentElement.lang ??
    navigator.language ??
    navigator.languages?.[0] ??
    "";

  return candidate.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

export function getWebAuthCopy(locale: WebAuthLocale = resolveWebAuthLocale()): WebAuthPageCopy {
  return WEB_AUTH_COPY[locale];
}
