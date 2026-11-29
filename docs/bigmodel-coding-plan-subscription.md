# account provider Coding Plan Subscription Purchase Integration

Date: 2026-05-28

## Scope

The account provider / Z.AI Coding Plan settings-page plan list is driven by `codingPlanStaticProducts` returned from the remote `GET https://pixcode.uthakkan.in/api/v1/client/configs`. Remote configuration stores plan identity, name, description, period, benefits, currency, and static price snapshots; real prices, current period, purchasability, sold-out, and disabled states still follow the runtime `POST /pay/batch-preview`.

When `batch-preview` fails, the user is not logged in, or a static `productId` is not returned, the list still shows static plan information and static price snapshots; without a real preview state, clicking Subscribe first goes through the login/connection flow, without inferring real purchasability.

Z.AI Coding Plan reuses the same set of `/api/biz` business interface protocols, with the host switched to `https://api.z.ai`.

## Plan Configuration

Plan configuration is grouped by provider and pulled by the service layer `codingPlanSubscriptionService.getStaticProducts()` from PixCode client config. The frontend only performs one-day in-memory caching, Start free SKU merging, and `batch-preview` real-time state merging, without hardcoding Lite / Pro / Max descriptions locally:

- `productId`: backend product ID, used to align with `batch-preview`, `preview`, and purchase interfaces.
- `productName`: plan name, used for Lite / Pro / Max grouping and card titles.
- `productSmallTitle`: plan subtitle.
- `equity`: plan benefit summary array, each element `{ text, tooltip? }`, displayed as one benefit line with a star icon.
- `description`: plan benefit copy array, each element `{ text, tooltip? }`, corresponding to one line of explanation below the divider; consumers continue to support historical strings.
- `productEquityList`: optional benefit structure compatible with historical product configuration; new configuration no longer requires delivering it.
- `priceUnit`: billing period, `month` / `quarter` / `year`.
- `displayOrder`: static ordering field, kept aligned with `/product/info`.
- `priceCurrency`: currency, `CNY` for account provider, `USD` for Z.AI.
- `originalAmount`: static original amount snapshot, from `batch-preview`.
- `discountAmount`: static discounted amount / discount-related amount snapshot, preserving the interface's original semantics.
- `payAmount`: static payable amount snapshot, for display reference only.
- `monthlyOriginalAmount`: static monthly-average original amount snapshot.
- `monthlyRenewAmount`: static monthly-average renewal amount snapshot.
- `monthlyPayAmount`: static monthly-average payable amount snapshot, used as display reference for quarterly/yearly plan monthly averages.
- `renewAmount`: static renewal amount snapshot.

### Data Adaptation for the Current Plan Selection Cards

`codingPlanStaticProducts` should first adapt to the existing information hierarchy of the current plan selection cards, without adding fields used only by a new layout:

- Keep the two provider groups `builtin:account-provider-coding-plan` and `builtin:pixcode-coding-plan`.
- Keep each Lite / Pro / Max plan providing an independent `productId` by `month` / `quarter` / `year`.
- Plan names continue to use `productName`, periods use `priceUnit`, and currency and static prices continue to use existing price fields.
- Benefits beside the star icon go into `equity: Array<{ text: string; tooltip?: string }>`: personal plans may have one line, team plans may have two lines; ordinary explanations below the divider go into `description` with the same structure. Deliver `tooltip` when explanation is needed, otherwise omit the field. New configuration does not repeatedly deliver `productEquityList`; string arrays, string `description`, and `productEquityList` can still be read compatibly by consumers.
- Copy and static prices follow the same data-source principle: when `equity`, `description`, or Start Plan copy is missing, keep it empty, without falling back to frontend hardcoded copy.
- account provider uses Chinese benefit copy, Z.AI uses English benefit copy; same-tier plans across different periods reuse the same benefit copy.
- Personal plan `description` keeps the complete pre-migration card explanations: Lite three lines, Pro four lines, Max three lines; when migrating remote product identity and prices, do not overwrite this set of card copy with simplified remote descriptions.
- Do not change card layout, information order, or interaction through configuration.

For a publishable complete response example, see [`packages/desktop/test/e2e/fixtures/coding-plan-client-configs.json`](../packages/desktop/test/e2e/fixtures/coding-plan-client-configs.json).

Configuration fields intentionally align with the display fields of `/product/info`, while price fields adopt only same-named `batch-preview` snapshots, not product-detail prices such as `salePrice` / `originalPrice`, avoiding treating non-real-time amounts from the product detail interface as real payable prices.

### Start Plan Configuration

Start Plan is not a payable SKU; it continues to use the independent `configs.startPlanPreview` and is not placed in `codingPlanStaticProducts` or `codingPlanStaticTeamProducts`. The current protocol is provider-neutral, with account provider and Z.AI sharing the same free-quota definition:

- `planId`: Start Plan identity.
- `name`: remote plan name.
- `entitlements`: free quotas described by model, including `grantUnits`, `meter`, `period`, `showName`, and `unitType`.

Card quota summaries and details are computed from `entitlements`: account provider uses Chinese formatting, Z.AI uses English formatting, avoiding duplicate storage in configuration of `equity` and `description` derivable from structured quotas. When `startPlanPreview` is missing, Start Plan is not displayed.

### Team Plan Configuration

Static card data for team plans lives in `configs.codingPlanStaticTeamProducts`, grouped by provider like personal plans:

- `builtin:account-provider-coding-plan`: account provider team plan array.
- `builtin:pixcode-coding-plan`: Z.AI team plan array; there are currently no Z.AI team plans, so an empty array is explicitly delivered.

Each team plan retains the `productId`, `tier`, `subscribeMode`, `subscribePeriod`, purchase method, and static prices returned by enterprise pricing, and adds display fields needed by the current plan selection cards:

- `productName`: Chinese display name, `PRO` is "Standard Edition", `MAX` is "Advanced Edition".
- `equity`: quota benefit object array with star icons; team cards currently have two lines, showing 5-hour and weekly quotas respectively.
- `description`: ordinary benefit object array below the divider.

Team static configuration serves as the data source for configuration-service publishing and client static-card integration; current enterprise product runtime is still driven by pricing interfaces. After clients integrate static fallback, product purchasability, subscription status, and real-time prices still follow `/campaign/partner/enterprise/pricing` or `/subscription/enterprise/v2/pricing`, without inference from static snapshots.

### Test Environment

For local development verification with test data, start the app with `PIXCODE_ENV=test`. The client requests `https://pixcode.uthakkan.in/api/v1/client/configs` and automatically appends `app_version` and `platform` parameters. No standalone client-config mock command or dedicated environment variable is provided locally anymore.

## Interface Path

- The account provider API main domain follows the environment: production is `https://account-provider.cn`, `PIXCODE_ENV=test` is `https://account-provider.cn`.
- `POST /api/biz/pay/batch-preview`: reads plan prices and purchasability visible to the current account.
- `GET /api/biz/product/info?productId=...`: used only to manually pull product display fields when maintaining the static catalog; the runtime plan list no longer depends on it.
- `POST /api/biz/pay/preview`: trial-calculates after clicking a plan and obtains `bizId`.
- `POST /api/biz/pay/create-sign`: first purchase or renew repurchase.
- `POST /api/biz/pay/product/update/sign`: changes plans when a subscription already exists.
- `GET /api/biz/pay/check?bizId=...`: polls results after payment.
- `GET /api/biz/pay/check-pending-orders`: checks incomplete orders before purchase.

Z.AI uses the same paths:

- `POST https://api.z.ai/api/biz/pay/batch-preview`
- `GET https://api.z.ai/api/biz/product/info?productId=...`
- `POST https://api.z.ai/api/biz/pay/preview`
- `POST https://api.z.ai/api/biz/pay/create-sign`
- `POST https://api.z.ai/api/biz/pay/product/update/sign`
- `GET https://api.z.ai/api/biz/pay/check?bizId=...`
- `GET https://api.z.ai/api/biz/pay/check-pending-orders`

## Authentication

Subscription purchase interfaces use the corresponding brand's OAuth login state.

account provider:

```http
Authorization: <oauth accessToken>
Content-Type: application/json
```

Do not add a `Bearer` prefix. `Bearer` is only for model/API Key interfaces and does not apply to account provider `/pay` and `/api/biz` login-state business interfaces.

Z.AI:

```http
Authorization: <zai business accessToken>
Content-Type: application/json
```

After successful Z.AI login, the OAuth access token first calls `POST https://api.z.ai/api/auth/z/login` to exchange for a business token, and that business token is persisted directly to `oauth:zai:access_token`. Subsequent `/api/biz/*` and `/api/pay/*` paths read only this one persisted business token, without using a separate cache key or falling back to the original OAuth token. Z.AI monitor usage interfaces still continue to use the provider API key `authorization` header; do not mix the two paths.

## UI Behavior

- The avatar menu "Upgrade" entry first follows the currently selected Coding Plan or current usage source; when API Key mode has no Coding Plan benefits to derive from, it must fall back by `providerFamilyDomain`: account provider domain shows account provider plans, Z.AI domain shows Z.AI plans, with cross-brand fallback prohibited.
- account provider not connected: show the connection entry.
- Connected and loading: show the static plan list and loading state.
- `batch-preview` loading fails: do not additionally show a "Connect to view plans" prompt card; keep the static plan list and static price snapshots; clicking Subscribe enters the login/connection flow.
- `batch-preview` does not return a static `productId`: that plan may show static price snapshots; clicking Subscribe enters the login/connection flow.
- Static catalog empty: show the empty state.
- When clicking Purchase, first call `preview`; if the backend returns a security verification requirement, the official version's security check completes verification and automatically retries the same `preview`.
- When `preview`, order trial-calculation, or payment-related interfaces return HTML/WAF pages, non-JSON, or unparseable responses, the UI does not show raw response content and uniformly prompts "System busy, please try again later."
- After `create-sign` / `update-sign` returns an Alipay `sign`, the UI converts the complete `sign` into a QR code and polls `pay/check`.
- After successful payment, refresh Coding Plan benefits and model provider configuration.
- Z.AI not logged in or interfaces unavailable: keep the static plan list, may show static price snapshots; clicking Subscribe enters the login flow.
- Z.AI `batch-preview` succeeds: the static plan list merges real prices and button states returned by the interface and uses the interface purchase path.

## Purchase Analytics

Personal Coding Plan payment paths report `purchase_pay_ck` and `purchase_result`. `product_name` uniformly uses the "plan name / billing period" format, for example `GLM Coding Lite / month` in the English interface and the localized month label in the Chinese interface; account provider and Z.AI use the same display rules. Plan names come preferentially from single-item `preview`, falling back when missing to `productName` after static product configuration merging, avoiding analytics degrading to `productId` when `/pay/batch-preview` does not return `productName`. `billing_period` still keeps machine-analyzable enums `month` / `quarter` / `year`. Amount analytics no longer reports a vague `amount`, but freezes `cashAmount` / `giveAmount` / `thirdPartyAmount` / `refundAmount` / `residualAmount` returned by single-item `preview`; missing fields stay empty strings, without reverse-deriving from other amounts.

## Z.AI Overseas Payment Confirmation Page

Z.AI overseas Coding Plan uses a single-page confirmation checkout, no longer attaching PayPal and Stripe payment actions directly to payment method buttons.

- The top shows a `Payment` trial-calculation area, with amounts from the same `preview`: payable amount preferentially uses `thirdPartyAmount`, campaign discounts come from `campaignDiscountDetails`, existing plan residual value preferentially uses `refundAmount` / `residualAmount`, falling back when missing to "original price - campaign discount - payable amount".
- `Payment Method` only selects the payment method: PayPal or Credit Card / Debit Card.
- The Stripe card list is read via `/stripe/query`. The main confirmation page shows only the currently selected card and `Add card` / `Change card` entries.
- `Add card` / `Change card` opens the card management dialog. Inside the dialog, users can select existing cards, delete cards, and add cards with Stripe Elements; adding a card only calls `/stripe/bind` to bind the card, without immediate charging.
- Only after the user checks recurring charge authorization and clicks `Confirm` is payment executed: the PayPal branch executes setup/subscribe, the Stripe branch calls `/stripe/pay` with the selected `paymentMethodId`.
- The Stripe publishable key preferentially reads `VITE_PixCode_STRIPE_PUBLISHABLE_KEY`, falling back when unconfigured to the publishable key publicly used by the official Z.AI payment page, ensuring default builds can display Stripe Elements.
- Stripe.js must initialize on demand following overseas payment state. App startup, resident plan-page rendering, and `overseasPaymentDialog=null` must not load Stripe.js or create `js.stripe.com` / `m.stripe.network` iframes; only after the user enters Z.AI overseas payment and creates `overseasPaymentDialog` may Stripe initialize, avoiding Electron creating extra cross-origin renderer processes when not paying.
- Stripe Elements for card number, expiry, and CVC mount only when the `Add card` / `Change card` card management dialog is open. After closing the payment flow, unmount app-side payment components; whether Stripe.js-created risk-control iframes remain resident is managed by the Stripe SDK, without making active destruction of third-party global state a payment-flow responsibility.
