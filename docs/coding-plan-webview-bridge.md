# Coding Plan WebView Bridge

The official website's `/coding-plan` page allows access only embedded in the PixCode App WebView; when the App opens it, it must carry `embedded=app`, and the current provider's purchase credentials are injected through the WebView.

Sync chain:

```text
User clicks upgrade/renew
  -> CodingPlanUpgradeDialog receives providerId, audience, and optional teamPlanKey
  -> App resolves the official site address
     - Local development:    http://localhost:3000
     - Test environment:    https://pixcode.uthakkan.in
     - Production environment:    https://pixcode.uthakkan.in
     - Explicit override: VITE_CODING_PLAN_WEBVIEW_ORIGIN
  -> WebView opens /coding-plan?provider={zai|account-provider}&audience={personal|team}&teamPlanKey={optional}&embedded=app&lang={cn|en}&theme={pixcode-light|pixcode-dark}
  -> after dom-ready, read the token from credentialService
  -> executeJavaScript first clears the old provider token, then writes the WebView origin's localStorage, and syncs the App theme class
  -> dispatch pixcode-coding-plan-auth-ready
  -> the official site page refetches batch-preview / preview / purchase
```

Both `lang` and `theme` are first-screen hints: the official site uses them to render the correct language and theme before the App's injected script runs. `theme` in particular avoids a first-open flash between the official site's SSR default dark theme and the App's light theme; the real runtime theme still follows the `pixcode-theme` and class written by the later injected script.

`audience` and `teamPlanKey` express the plan intent at the moment the user clicked upgrade. The PixCode/account provider is determined solely by the Provider ID for the official site's family; personal plans pass `audience=personal`, and team plans pass `audience=team` carrying the current team connection key. They do not participate in authentication, nor do they substitute for the official site's judgment of the actual plan and team permissions.

The WebView shell keeps the App purchase page's original structure: full-screen overlay, the "Upgrade plan" title bar at the top, a close button on the right, and the 150% quota activity prompt below the title bar. The official site page carries only the plan body and the subsequent payment flow.

The WebView integration layer hides the host scroll container and the native scrollbars inside the guest page, but does not disable page scrolling. After each `dom-ready`, the App injects the `pixcode-coding-plan-hide-scrollbar` style, covering the official site page and subsequent third-party payment/return pages, avoiding extra visual noise from the official site content overlapping with the App's global scrollbar styles.

The injected keys match the App purchase API:

| Provider                    | WebView localStorage key              |
| --------------------------- | ------------------------------------- |
| PixCode                     | `oauth:zai:access_token`              |
| PixCode Start Plan fallback | `pixcodejwttoken`                     |
| account provider            | `oauth:account-provider:access_token` |

The token is not put in the URL query, avoiding leakage through browser history, logs, tracking, and Referer. The WebView page can read the injected value only through the current origin's localStorage.

## Load-failure fallback

By user decision, when the WebView is unavailable it **does not fall back to the old React Dialog**; it only reports an error and guides the user to purchase on the official site themselves:

- Listen for the `<webview>`'s `did-fail-load` (main frame) and `render-process-gone` events.
- When triggered, show the error state: `settings.modelProvider.codingPlan.webview.loadFailed` + error details.
- In the error state the webview element is `hidden`, and two actions are provided:
  - **Go to the official site to purchase**: `IPlatformService.openExternal(webviewUrl)` opens the system browser.
  - **Retry**: `webview.reload()`.
- Credential injection failure (`executeJavaScript` throws) goes through a separate `authInjectFailed` retry bar, distinguished from load failure.

## Purchase-complete callback

After a successful purchase on the official site page, the App is notified in real time through the **preload + ipc-message** channel; the App refreshes the plan status and then automatically closes the webview.

### Protocol

```text
[Official site page] purchase succeeds (Alipay polling / Stripe / enterprise order onSuccess)
    │
    │ window.pixcodeBridge?.notifyPurchaseComplete?.({ provider })   ← no-op guard
    ▼
[preload: packages/desktop/src/preload/codingPlanWebview.ts]
    │ ipcRenderer.sendToHost("pixcode:coding-plan-purchase-complete", {
    │   provider: "zai" | "account-provider",
    │   timestamp: number,            <- client timestamp, used only for logging/deduplication
    │ })
    ▼
[host renderer: CodingPlanEmbeddedWebviewDialog]
    │ webview.addEventListener("ipc-message", ...)
    │   if (event.channel !== CodingPlanWebviewChannels.PurchaseComplete) return
    │   validate payload.provider in {"zai","account-provider"}
    │   onPurchaseCompleteRef.current?.()
    ▼
[CodingPlanUpgradeDialog.handlePurchaseComplete]
    │ closeAndRefreshCodingPlanUpgradeFromWebview(...)
    │   1. onClose()   <- close the webview first, avoiding a weak-network refresh blocking the user from returning to the main interface
    │   2. refreshCodingPlanUpgradeCompletion(...)
    │      ├─ refreshCodingPlanApiKey (each provider)
    │      ├─ refreshModelProviders
    │      ├─ refreshCodingPlanEntitlements
    │      └─ codingPlanSubscriptionService.getEnterprisePricing({
    │           authenticated: true,
    │           family: teamPlanFamily,   ← "zai" | "account-provider"
    │         })
```

### Channel and payload

- Channel name: `pixcode:coding-plan-purchase-complete` (defined as `CodingPlanWebviewChannels.PurchaseComplete` in `packages/shared/src/channels.ts`)
- Payload type: `CodingPlanPurchaseCompletePayload`
  - `provider`: `"zai" | "account-provider"`, isomorphic with the auth-ready event's `detail.provider`
  - `timestamp`: `number`, a client timestamp used on the App side only for logging/deduplication, not participating in equality checks

### preload routing

The `will-attach-webview` hook in `desktopWindowChrome.ts` routes by `params.src`:

- `/coding-plan?...&embedded=app` (http/https) → `codingPlanWebviewPreloadPath` (mounts `window.pixcodeBridge`)
- All other webviews (built-in browser, etc.) → `embeddedBrowserJavaScriptDialogPreloadPath` (the original alert/confirm bridge)

Both have consistent webPreferences (contextIsolation=true / sandbox=true / nodeIntegration=false).

### Official site page call sites

3 places in `components/coding-plan/coding-plan-page.tsx` (the helper `notifyPixCodeBridgePurchaseComplete(provider)` has a built-in no-op guard, so the official site running standalone is unaffected):

| Payment scenario                                           | Location                    | provider           |
| ---------------------------------------------------------- | --------------------------- | ------------------ |
| Alipay QR-code polling success (account-provider personal) | alipay-qr useEffect         | `account-provider` |
| Enterprise order polling onSuccess (account-provider team) | `pollEnterpriseOrderStatus` | `account-provider` |
| Stripe payment success (zai personal + overseas team)      | `onStripePay`               | `zai`              |

### Security

- After the host renderer receives an `ipc-message`, it validates the `provider` field, accepting only `zai`/`account-provider` and ignoring illegal payloads.
- The official site page is an external https site; `will-attach-webview` still applies the protocol whitelist via `isAllowedEmbeddedBrowserUrl`.
- The `window.pixcodeBridge` exposed by preload contains only the minimal business surface: `notifyPurchaseComplete`, `getLang`, `onLangChange`, `openExternal`; it does not expose `ipcRenderer` / Node primitives; `openExternal` allows only `http:` / `https:` in both preload and the main process.
- The WebView uses the independent persistent partition `persist:pixcode-coding-plan`. Before injecting credentials and when closing the purchase page, the App clears `oauth:zai:access_token` / `pixcodejwttoken` / `oauth:account-provider:access_token`; logging out or Clear All Data clears the whole partition through a desktop command, avoiding the official site's first screen reading an old token after an account switch.
