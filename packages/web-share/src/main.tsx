import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { LucideProvider } from "lucide-react";
import "../../share-ui/src/styles.css";
import { DEFAULT_LUCIDE_STROKE_WIDTH } from "../../ui/src/components/icons/windowIcons.js";
import { applyTheme, type Theme } from "../../ui/src/useTheme.js";
import {
  ConversationShareLandingLoader,
  ConversationShareLandingStatus,
} from "../../web/src/share/ConversationShareLandingPage.js";
import {
  ConversationSharePreviewClient,
  resolveConversationShareRouteLocale,
} from "../../web/src/share/conversationSharePreviewClient.js";
import {
  conversationShareManagePath,
  isConversationSharePath,
  resolveConversationShareCodeFromPath,
  resolveConversationShareManageLocale,
} from "../../web/src/share/conversationShareRoute.js";
import {
  ConversationShareManageClient,
  ConversationShareManageLoader,
} from "../../web/src/share-manage/index.js";
import { resolveWebRemoteControlInitialTheme } from "../../web/src/web-remote-control/adapters/webRemoteControlThemeSeed.js";
import { createWebAuthService } from "../../web/src/auth/webAuthService.js";
import {
  WEB_SUPABASE_OAUTH_CONFIG,
  resolveWebAuthDevReturnTo,
} from "../../web/src/auth/webSupabaseOAuthConfig.js";
import { ShareCallbackPage } from "./ShareAuthPages.js";
import type { WebOAuthProviderId } from "../../web/src/auth/browserOAuthCredentialRepo.js";

const reactRoot = createRoot(document.getElementById("root")!);
// Problem: Share is an independent entrance and does not go through the root of the app. It turns out there is no LucideProvider.
// Icons in shared components that do not explicitly pass strokeWidth (thoughts, tool summaries, etc.) fall back to lucide's default 2, which is thicker than App's 1.5.
// Fix: Inject the same default line width into the only rendering outlet, and it will take effect on the sharing page, management page, and callback page.
const root = {
  render(node: ReactNode): void {
    reactRoot.render(
      <LucideProvider strokeWidth={DEFAULT_LUCIDE_STROKE_WIDTH}>{node}</LucideProvider>,
    );
  },
};
const webAuthService = createWebAuthService();

function resolveThemePreference(): Theme {
  const saved = localStorage.getItem("pixcode-theme");
  return resolveWebRemoteControlInitialTheme({ storedTheme: saved, defaultTheme: "pixcode-light" });
}

// Share is an independent entrance and will not go through the bootstrap of the complete Web; the root theme class must be synchronized before rendering.
// Otherwise, the page shell uses the default light token, and MessageResponse will select github-dark by pixcode-dark,
// The end result is a mixed style of light pages with dark Markdown code blocks.
const INITIAL_THEME = resolveThemePreference();
applyTheme(INITIAL_THEME);

function isOAuthCallback(): boolean {
  return (
    window.location.pathname === "/cn/share/callback" ||
    window.location.pathname === "/share/callback"
  );
}

function renderCallback(): void {
  // Bug reason: After the regional login is changed to the same page jump, the callback brings the server flow state, without app_return_to; originally it only parsed
  // The state encoded on the local side, after failure, "log in again" will fall to the /share error page without sharing code. The bounce address is only recorded in pending.
  // Uses the same parsing as the full web portal instead, and must read before handleCallback takes out the pending.
  const retryTarget = webAuthService.resolveCallbackReturnTo(window.location.href) ?? "/share";
  root.render(
    <ShareCallbackPage
      authService={webAuthService}
      onSuccess={({ appReturnTo }) => window.location.replace(appReturnTo ?? "/share")}
      onRetry={() => window.location.replace(retryTarget)}
    />,
  );
}

const endpointOrigin =
  import.meta.env.VITE_PIXCODE_BASE_URL?.trim().replace(/\/+$/u, "") || window.location.origin;
const mockMode =
  import.meta.env.DEV && import.meta.env.VITE_CONVERSATION_SHARE_PREVIEW_MOCK === "true";
const getMockToken = () =>
  mockMode && window.sessionStorage.getItem("pixcode:share:mock-auth") === "owner"
    ? "mock-owner-token"
    : null;
const getAccessToken = () => getMockToken() ?? webAuthService.getPixCodeJwtToken();

// Reason for the bug: The login button fails based on the returned promise and is canceled before jumping based on the signal; originally no signal was passed and no promise was returned.
// After cancellation, the page still jumps to the authorization station, and it stays in the waiting state when the initialization fails.
function startLogin(provider: WebOAuthProviderId, signal?: AbortSignal): Promise<void> | void {
  if (mockMode) {
    window.sessionStorage.setItem("pixcode:share:mock-auth", "owner");
    window.location.reload();
    return;
  }
  return webAuthService.startLogin({
    signal,
    provider,
    appReturnTo: window.location.href,
    redirectUri: WEB_SUPABASE_OAUTH_CONFIG.shareRedirectUri,
    devReturnTo: resolveWebAuthDevReturnTo(WEB_SUPABASE_OAUTH_CONFIG, "share"),
  });
}

function logout(): void {
  if (mockMode) window.sessionStorage.removeItem("pixcode:share:mock-auth");
  void webAuthService.logout();
}

async function renderManage(locale: "zh-CN" | "en-US"): Promise<void> {
  document.documentElement.lang = locale;
  document.title = locale === "zh-CN" ? "My sharing · PixCode" : "My shares · PixCode";
  const client = mockMode
    ? new (
        await import("../../web/src/share-manage/mockConversationShareManageClient.js")
      ).MockConversationShareManageClient()
    : new ConversationShareManageClient({ baseUrl: `${endpointOrigin}/api/v1` });
  root.render(
    <ConversationShareManageLoader
      client={client}
      getAccessToken={getAccessToken}
      onLogin={startLogin}
      onLogout={logout}
      locale={locale}
      theme={INITIAL_THEME}
    />,
  );
}

async function renderShare(): Promise<void> {
  const locale = resolveConversationShareRouteLocale(window.location.pathname);
  document.documentElement.lang = locale;
  document.title = locale === "zh-CN" ? "PixCode session sharing" : "PixCode Conversation Share";

  const shareCode = resolveConversationShareCodeFromPath(window.location.pathname);
  if (!shareCode) {
    root.render(
      <ConversationShareLandingStatus
        state={{ kind: "error", error: "invalid_contract" }}
        locale={locale}
      />,
    );
    return;
  }

  const client = mockMode
    ? new (
        await import("../../web/src/share/mockConversationSharePreviewClient.js")
      ).MockConversationSharePreviewClient()
    : new ConversationSharePreviewClient({ baseUrl: `${endpointOrigin}/api/v1` });
  root.render(
    <ConversationShareLandingLoader
      shareCode={shareCode}
      client={client}
      getAccessToken={getAccessToken}
      onLogin={startLogin}
      onLogout={() => {
        logout();
        window.location.reload();
      }}
      locale={locale}
      theme={INITIAL_THEME}
      manageHref={conversationShareManagePath(locale)}
    />,
  );
}

async function main(): Promise<void> {
  if (isOAuthCallback()) {
    renderCallback();
    return;
  }
  // The management page must be parsed and matched before the share code, otherwise /share/manage will be treated as the share code "manage" to request preview.
  const manageLocale = resolveConversationShareManageLocale(window.location.pathname);
  if (manageLocale) {
    await renderManage(manageLocale);
    return;
  }
  if (isConversationSharePath(window.location.pathname)) {
    await renderShare();
    return;
  }
  root.render(
    <ConversationShareLandingStatus state={{ kind: "error", error: "invalid_contract" }} />,
  );
}

void main();
