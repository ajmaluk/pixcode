import {
  DEFAULT_PIXCODE_ENDPOINT_ORIGIN,
  isTrustedCodingPlanWebviewOrigin,
  normalizePixCodeEndpointOrigin,
  type PixCodeEnv,
  type OAuthProviderId,
  PIXCODE_ENV,
} from "@pixcode/shared";
import type { CodingPlanWebviewLocale } from "@pixcode/shared";
import type { CodingPlanFunnelContext } from "@/lib/codingPlanFunnelTelemetry.js";
import type { CodingPlanProviderId } from "@/settings/model-provider-section/constants.js";

export type CodingPlanWebsiteProvider = string;
export type CodingPlanPurchaseAudience = "personal" | "team";

export interface CodingPlanEmbeddedCredentials {
  accessToken?: string | null;
  pixcodeJwtToken?: string | null;
}

export interface CodingPlanEmbeddedReportContext {
  purchase_funnel_id?: string;
  purchase_entry_reporter?: "app";
  upgrade_source?: string;
  event_region?: string;
  event_text?: string;
  entry_plan_status?: string;
  entry_plan_level?: string;
  entry_plan_list?: string;
  purchase_audience?: string;
  provider_family?: string;
  channel?: string;
  device_mid?: string;
  user_id?: string;
  app_version?: string;
}

export type CodingPlanEmbeddedTheme = "pixcode-light" | "pixcode-dark";

/**
 * App locale (zh-CN/en-US) → official website URL lang segment (cn/en).
 * ?lang= hint for webview URL, so that the first screen of the official website has the correct language to avoid English flickering before injection.
 */
export function codingPlanLocaleToWebsiteLang(
  locale: CodingPlanWebviewLocale | null | undefined,
): "cn" | "en" {
  return locale === "zh-CN" ? "cn" : "en";
}

export interface ResolveCodingPlanEmbeddedOriginOptions {
  dev: boolean;
  endpointOrigin: string;
  e2eStoreBridgeEnabled?: boolean;
  overrideOrigin?: string | null;
  pixcodeEnv?: PixCodeEnv;
}

export const CODING_PLAN_WEBVIEW_OVERRIDE_ENV_KEY = "VITE_CODING_PLAN_WEBVIEW_ORIGIN";
const CODING_PLAN_WEBVIEW_CREDENTIAL_LOCAL_STORAGE_KEYS = [
  "pixcodejwttoken",
  "oauth:supabase:access_token",
  "oauth:active_provider",
] as const;
const CODING_PLAN_REPORT_CONTEXT_STORAGE_KEY = "pixcode:coding-plan:report-context";

export function resolveCodingPlanWebsiteProvider(
  providerId: CodingPlanProviderId,
): CodingPlanWebsiteProvider {
  return providerId;
}

export function resolveCodingPlanEmbeddedOrigin({
  dev,
  endpointOrigin,
  e2eStoreBridgeEnabled,
  overrideOrigin,
  pixcodeEnv = PIXCODE_ENV,
}: ResolveCodingPlanEmbeddedOriginOptions): string {
  const normalizedOverride = overrideOrigin?.trim();
  if (
    normalizedOverride &&
    isTrustedCodingPlanWebviewOrigin(normalizedOverride, { e2eStoreBridgeEnabled })
  ) {
    return normalizePixCodeEndpointOrigin(normalizedOverride);
  }
  // Reason for the bug: Local development injects PIXCODE_ENV=production by default, and you cannot open the unstarted local page of the official website with Vite DEV alone.
  if (dev && pixcodeEnv === "test") {
    return "http://localhost:3000";
  }
  const normalizedEndpointOrigin = normalizePixCodeEndpointOrigin(endpointOrigin);
  return isTrustedCodingPlanWebviewOrigin(normalizedEndpointOrigin, { e2eStoreBridgeEnabled })
    ? normalizedEndpointOrigin
    : DEFAULT_PIXCODE_ENDPOINT_ORIGIN;
}

export function buildCodingPlanEmbeddedWebviewUrl({
  origin,
  provider,
  locale,
  theme,
  audience,
  teamPlanKey,
}: {
  origin: string;
  provider: CodingPlanWebsiteProvider;
  // Pass in the current locale of the App as the first screen language hint (?lang=cn|en) of the official website to avoid English flickering before injection.
  locale?: CodingPlanWebviewLocale | null;
  // The official website SSR defaults to dark; when the WebView is opened for the first time, localStorage does not have a theme yet.
  // The current theme of the App must be put into the URL synchronously, so that the official website head script can read it before the first frame of paint.
  theme?: CodingPlanEmbeddedTheme | null;
  audience?: CodingPlanPurchaseAudience;
  teamPlanKey?: string | null;
}): string {
  const url = new URL("/coding-plan", normalizePixCodeEndpointOrigin(origin));
  url.searchParams.set("provider", provider);
  url.searchParams.set("embedded", "app");
  url.searchParams.set("lang", codingPlanLocaleToWebsiteLang(locale));
  if (audience) {
    url.searchParams.set("audience", audience);
  }
  if (teamPlanKey?.trim()) {
    url.searchParams.set("teamPlanKey", teamPlanKey.trim());
  }
  if (theme) {
    url.searchParams.set("theme", theme);
  }
  return url.toString();
}

export function isTrustedCodingPlanEmbeddedWebviewUrl(
  value: string | null | undefined,
  options?: {
    e2eStoreBridgeEnabled?: boolean;
  },
): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (
      !isTrustedCodingPlanWebviewOrigin(url.origin, {
        e2eStoreBridgeEnabled: options?.e2eStoreBridgeEnabled,
      })
    ) {
      return false;
    }
    if (!url.pathname.includes("coding-plan")) return false;
    if (url.searchParams.get("embedded") === "app") return true;
    // After PayPal is successful, return to /coding-plan/payment/callback, embedded=app
    // in returnTo. This page still requires the App to inject the OAuth token to complete the subscribe, and cannot be used as an external site to clear credentials.
    if (!url.pathname.endsWith("/coding-plan/payment/callback")) return false;
    const returnTo = url.searchParams.get("returnTo");
    if (!returnTo) return false;
    const target = new URL(returnTo, url.origin);
    return (
      target.origin === url.origin &&
      target.pathname.includes("coding-plan") &&
      target.searchParams.get("embedded") === "app" &&
      !target.pathname.endsWith("/coding-plan/payment/callback")
    );
  } catch {
    return false;
  }
}

export function createCodingPlanAuthInjectionScript({
  provider,
  credentials,
  theme,
  locale,
  reportContext,
  loginProvider,
  expectedUrl,
}: {
  loginProvider?: OAuthProviderId | null;
  expectedUrl?: string;
  provider: CodingPlanWebsiteProvider;
  credentials: CodingPlanEmbeddedCredentials;
  theme: CodingPlanEmbeddedTheme;
  // The current locale of the App is written to window.__pixcodeLang__ for reading by pixcodeBridge.getLang().
  // And it is included in the auth-ready event detail to allow the official website to synchronize the initial language at one time.
  locale: CodingPlanWebviewLocale | null;
  reportContext?: CodingPlanEmbeddedReportContext | null;
}): string {
  const values: Record<string, string | null> = {
    "oauth:supabase:access_token": credentials.accessToken?.trim() || null,
    pixcodejwttoken: credentials.pixcodeJwtToken?.trim() || null,
  };
  values["oauth:active_provider"] = loginProvider ?? null;
  const storageUpdates = Object.entries(values)
    .map(([key, value]) =>
      value
        ? `localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)});`
        : `localStorage.removeItem(${JSON.stringify(key)});`,
    )
    .join("\n  ");
  const resolvedLocale: CodingPlanWebviewLocale = locale === "zh-CN" ? "zh-CN" : "en-US";
  const normalizedReportContext = normalizeCodingPlanEmbeddedReportContext(reportContext);

  return `(() => {
  ${expectedUrl ? `if (window.location.href !== ${JSON.stringify(expectedUrl)}) return;` : ""}
  ${storageUpdates}
  const pixcodeTheme = ${JSON.stringify(theme)};
  document.documentElement.classList.toggle("dark", pixcodeTheme === "pixcode-dark");
  document.documentElement.classList.toggle("theme-pixcode-light", pixcodeTheme === "pixcode-light");
  document.documentElement.classList.toggle("theme-pixcode-dark", pixcodeTheme === "pixcode-dark");
  localStorage.setItem("pixcode-theme", pixcodeTheme);
  localStorage.setItem("pixcode:coding-plan:embedded", "app");
  // Write to the current App locale for reading by pixcodeBridge.getLang() on the official website.
  // Note: This is the original JS injected into the webview and cannot be used in TS syntax (such as as any).
  window.__pixcodeLang__ = ${JSON.stringify(resolvedLocale)};
  const pixcodeReportContext = ${JSON.stringify(normalizedReportContext)};
  window.__pixcodeReportContext__ = pixcodeReportContext;
  localStorage.setItem(${JSON.stringify(CODING_PLAN_REPORT_CONTEXT_STORAGE_KEY)}, JSON.stringify(pixcodeReportContext));
  window.dispatchEvent(new CustomEvent("pixcode-coding-plan-auth-ready", {
    detail: { ...${JSON.stringify({ provider, locale: resolvedLocale })}, reportContext: pixcodeReportContext },
  }));
})()`;
}

export function buildCodingPlanEmbeddedReportContext({
  funnelContext,
  deviceMid,
  userId,
  appVersion,
}: {
  funnelContext?: CodingPlanFunnelContext | null;
  deviceMid?: string | null;
  userId?: string | null;
  appVersion?: string | null;
}): CodingPlanEmbeddedReportContext {
  return normalizeCodingPlanEmbeddedReportContext({
    purchase_funnel_id: funnelContext?.purchaseFunnelId,
    // The lack of attribution tag will cause the compatible official website to report the entrance repeatedly; when there is no funnel, it cannot be declared that the App has been taken over.
    purchase_entry_reporter: funnelContext ? "app" : undefined,
    upgrade_source: funnelContext?.upgradeSource,
    event_region: funnelContext?.eventRegion,
    event_text: funnelContext?.eventText,
    entry_plan_status: funnelContext?.entryPlanStatus,
    entry_plan_level: funnelContext?.entryPlanLevel,
    entry_plan_list: funnelContext?.entryPlanList,
    purchase_audience: funnelContext?.purchaseAudience,
    provider_family: funnelContext?.providerFamily,
    channel: funnelContext?.channel,
    device_mid: deviceMid ?? undefined,
    user_id: userId ?? undefined,
    app_version: appVersion ?? undefined,
  });
}

function normalizeCodingPlanEmbeddedReportContext(
  context: CodingPlanEmbeddedReportContext | null | undefined,
): CodingPlanEmbeddedReportContext {
  if (!context) return {};
  return Object.fromEntries(
    Object.entries(context).flatMap(([key, value]) => {
      if (typeof value !== "string") return [];
      const normalized = value.trim();
      return normalized ? [[key, normalized]] : [];
    }),
  ) as CodingPlanEmbeddedReportContext;
}

export function createCodingPlanCredentialClearScript(): string {
  const keys = [...CODING_PLAN_WEBVIEW_CREDENTIAL_LOCAL_STORAGE_KEYS];
  return `(() => {
  for (const key of ${JSON.stringify(keys)}) {
    localStorage.removeItem(key);
  }
  localStorage.removeItem(${JSON.stringify(CODING_PLAN_REPORT_CONTEXT_STORAGE_KEY)});
  delete window.__pixcodeReportContext__;
})()`;
}

export function createCodingPlanScrollbarHideScript(): string {
  return `(() => {
  const styleId = "pixcode-coding-plan-hide-scrollbar";
  if (document.getElementById(styleId)) return;
  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = \`
html,
body,
* {
  scrollbar-width: none !important;
}

html::-webkit-scrollbar,
body::-webkit-scrollbar,
*::-webkit-scrollbar {
  display: none !important;
  width: 0 !important;
  height: 0 !important;
}
\`;
  document.head.appendChild(style);
})()`;
}

/**
 * Generate an injection script that "updates the current locale of the webview".
 * When the App locale runtime changes, executeJavaScript this script on the webview:
 * Override window.__pixcodeLang__ and dispatch the pixcode-coding-plan-lang-change event,
 * The official website side (pixcodeBridge.onLangChange or window monitoring) switches languages ​​without any sense based on this.
 */
export function createCodingPlanLangInjectionScript(locale: CodingPlanWebviewLocale): string {
  const resolvedLocale: CodingPlanWebviewLocale = locale === "zh-CN" ? "zh-CN" : "en-US";
  return `(() => {
  // Note: The original JS injected into webview execution cannot use TS syntax (such as as any).
  window.__pixcodeLang__ = ${JSON.stringify(resolvedLocale)};
  window.dispatchEvent(new CustomEvent("pixcode-coding-plan-lang-change", {
    detail: ${JSON.stringify({ locale: resolvedLocale })},
  }));
})()`;
}

export function getCodingPlanCredentialKeys(_provider: CodingPlanWebsiteProvider): string[] {
  return ["oauth:supabase:access_token", "pixcodejwttoken"];
}
