# Coding Plan Purchase/Upgrade Page Interaction

Date: 2026-06-14

## Background

The family provider details page has converged account providers into a user-visible provider family, while internally runtime targets are still resolved by API Key / Start Plan / Coding Plan provider id. When purchasing or upgrading a Coding Plan, the user needs to complete the operation within the current family provider context and should not lose provider context by jumping to a separate settings page or external page.

The purchase/upgrade entry uniformly comes from the family provider's Plan Card:

```text
┌──────────────────────────────────────────────────────────────┐
│ Pro                                      Coding Plan   [on]  │
│ Renews Jun 30, 2026 · Manage · Upgrade                      │
│                                                              │
│ 5h usage             1w usage             Total tokens        │
│ 12.4k / 50k          83k / 500k           1.28M               │
└──────────────────────────────────────────────────────────────┘
```

Clicking `Buy plan` / `Upgrade` / `Change plan` enters the purchase page. The purchase page is still triggered and closed by the current family provider details page, but visually it is no longer a centered dialog; it carries the complete Pricing / Plan / Payment state machine as a page surface covering the current settings content, without showing a step bar.

## Goals

- The purchase/upgrade flow stays within the current provider family details page context, without jumping to an external page or losing the current provider family.
- The purchase page does not show step copy such as `Step 1/4`; the user sees only the current page title, back, and close.
- The purchase page header is not sticky and scrolls naturally with the page content, with no extra top margin; the back/close icon buttons use `size-8` and `rounded-xl`; there is no fixed footer at the bottom, and page actions live in the content area.
- The flow is split into five states: select Plan, select cycle, confirm payment, pay, and payment success.
- `Personal` and `Team` are laid out directly one above the other on the Plan selection page, no longer using tabs; personal and team still enter their own independent subsequent purchase paths.
- Payment success and entitlement sync success are two states; the success page must be able to express "payment succeeded, but entitlements are still syncing".
- The team plan payment success page must prompt for member assignment: the title is "Team plan requires member assignment" and the body is "First add yourself or other members on the account provider team plan management page; after that you can use the team quota in PixCode." The prompt card provides a "Manage team plan" entry that jumps to the account provider team plan management page.
- Clicking close exits the purchase flow; closing after the success page also triggers an entitlement refresh.

## Non-Goals

- No new provider id is added. Runtime identity still uses the existing `builtin:pixcode-start-plan` / `builtin:pixcode-coding-plan` / `builtin:account-provider-start-plan` / `builtin:account-provider-coding-plan`.
- The team plan is not forcibly integrated into the personal payment path. Teams may later involve seats, organizations, invoices, and enterprise payment, and should be modeled independently.
- No promotional badges are added in family provider navigation, the header, or positions without clear plan semantics.
- The existing backend interface protocols for account provider Alipay and PixCode Stripe / PayPal are unchanged. The PixCode Coding Plan product flow no longer shows a PayPal payment entry; to keep old-version protocol compatibility, the existing PayPal capability is not deleted in this change.

## State Machine

```text
purchasePanel.closed
  -> purchasePanel.planSelect
  -> purchasePanel.billingCycleSelect
  -> purchasePanel.paymentConfirm
  -> purchasePanel.payment
  -> purchasePanel.success
  -> purchasePanel.closed
```

Back and close rules:

- `planSelect`: close only; closing exits the purchase flow.
- `billingCycleSelect`: back goes to `planSelect`; closing exits the purchase flow.
- `paymentConfirm`: back goes to `billingCycleSelect`; closing exits the purchase flow.
- `payment`: back goes to `paymentConfirm` and cancels the current payment state; closing exits the purchase flow.
- `success`: no back is provided, only close; closing exits the flow and refreshes entitlements.

Closing the panel must not modify the currently saved provider family mode. A plan / cycle the user selected in the panel but has not yet paid for is kept only in panel-local state.

## Entry Copy

The Plan Card shows different primary actions by current entitlement state:

- No paid entitlement: `Buy plan`
- Start Plan: `Upgrade`
- Has a paid entitlement and a higher-tier plan exists: `Upgrade`
- Has a paid entitlement but the main action is changing plan or cycle: `Change plan`

The current plan state is shown inside the plan card content and does not rely only on button copy; if the current plan still has a higher cycle available to buy, the card continues to allow entering the cycle page. A subscribed user cannot enter, from the Plan page, a plan of a lower tier or the same tier without a higher cycle.

The plan entry banner in the family provider details page differs by provider: when the account provider is not connected or has no entitlement, it may show Start/personal/team entries to help the user choose the domestic personal or team purchase path; when PixCode is not connected, or connected without entitlement, it shows Start (only when a remote preview exists) and personal plan entries, but no team plan entry. PixCode has no team purchase entry.

## Page Frame

The purchase flow uses a page-level overlay rather than a centered dialog or right-side sheet. The overlay's `open` state is controlled by the current provider details page entry; closing returns to the original details page position. This turns the purchase experience into a page while retaining the authorization, current plan, and entitlement refresh context of the family provider. General page structure:

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Back              Pricing / Page title                 ×   │
├──────────────────────────────────────────────────────────────┤
│ Page content                                                 │
│ Page actions live inside the content area                    │
└──────────────────────────────────────────────────────────────┘
```

The first screen `planSelect` shows no back button and no extra Pricing explanation or More Info external link. The success page shows no back button.

Implementation size constraints:

- Desktop and wide-screen Web use a full-page overlay whose root container uses `bg-background` and `pt-12` and does not scroll itself; inside the root container, an independent scrolling wrapper carries the header and content area, and the content area uses `max-w-5xl` centered.
- Mobile uses the same page overlay, with Plan cards and cycle cards in a single column and the header likewise non-sticky.
- PlanSelect is no longer constrained by a fixed `48rem x 32rem` frame; Plan selection, personal cycle selection, and personal payment confirmation display at natural content height without being forced to fill the page; states needing immersion or sticky actions, such as payment, team configuration, and success, may still occupy the remaining height. The team configuration sticky bottom action area background uses `bg-background`, and its top border changes only color without adding or removing border box model, avoiding page jitter when switching back and forth between continuous subscription and one-time purchase. The team configuration service-method title row must retain placeholder space for the auto-renewal authorization copy; switching to one-time purchase only hides the copy without changing the title row height.

## Page 1: Select Plan

The Plan selection page shows no extra Pricing explanation or More Info external link. Page content is laid out directly in the order: campaign banner, `For Individuals`, Start Plan card, personal plan list, `For Teams`, team plan list, without audience tabs; team plans enter the team/enterprise page and do not reuse the personal cycle and payment pages. Section titles use a larger font size than card titles, forming page-level grouping. The first screen carries only the selection action, with no explanatory title or long description; plan cards display in a fixed information hierarchy: Plan name, current plan state, starting price, usage quota with the 150% campaign banner icon, divider, key entitlement list, and a full-width rounded button at the bottom. The Plan name uses normal body size with medium weight, and the price uses a larger font size as the visual focus; the Chinese price enlarges only the amount itself, for example `¥49.00`, with the amount black in light and white in dark, while `CNY and up` stays at normal size in a lower-tier text color. The plan card itself shows no selected state and does not respond to whole-card clicks; only the bottom button enters the next page. The current plan state is marked by a capsule inside the card, not only in the button; if the current plan still has a higher cycle available to buy, the button continues as the upgrade entry, otherwise it is disabled. Plan selection cards use product marketing copy and do not directly reuse entitlement fields from the payment API; API entitlements and prices remain governed by the cycle page, payment page, and backend preview. Account provider personal plan card content is fixed in Chinese to match the domestic purchase scenario; PixCode personal plan card content is fixed in English to match the overseas purchase scenario. Whether Start Plan is shown is decided by the remote `startPlanPreview`: shown when the preview exists, hidden when the preview is off or missing; the Start Plan title prefers the remote `name`. The summary quota beside the account provider star icon and the entitlement list values all come from remote `entitlements`, with the frontend fixing only the Chinese format: the summary shows as `GLM models: 5M tokens daily`, and the entitlement list shows as `GLM-5.2: 3M tokens daily` and `GLM-5-Turbo: 2M tokens daily`; only when remote fields are missing does it fall back to local provider copy. The PixCode Start Plan card also generates its summary quota and entitlement list from remote `entitlements`, with the frontend fixing only the English format: the summary shows as `5M GLM tokens daily`, and the entitlement list shows as `GLM-5.2 · 3M tokens daily` and `GLM-5-Turbo · 2M tokens daily`; when remote fields are missing, the local provider copy uses the same English fallback. When the current Start entitlement is valid it is marked current; when the user is logged in without a valid Start entitlement, only the state capsule and button mark it expired, no state explanation is shown beside the star icon, and the expired state does not lower the whole card's opacity, avoiding the entitlement list becoming disabled copy. Account provider and PixCode use independent copy sources; the account provider's Alipay/agreement explanations and PixCode's PayPal/Stripe/overseas subscription explanations must not be shared.

The Info dialog for the 150% quota campaign is provided by the current-language node of the remote `codingPlanBillingDiscount` with `infoTitle` and `infoBody`; `infoBody` uses Markdown. The frontend retains no local entitlement rule body text, and if either field is missing the Info entry is not shown, avoiding expired or incomplete campaign rules.

In Plan Select, only the `unavailable` state adjusts display semantics: the button copy uniformly shows "Subscribe now" but stays disabled, and on hover or keyboard focus it shows "Current plan cannot be purchased, view details"; "View details" must be an actionable link, with `4px` spacing between the Tooltip and the button. PixCode opens `https://z.ai/subscribe`, and the account provider opens `https://account-provider.cn/glm-coding`. The disabled button's Tooltip events are handled by a focusable wrapper; the copy and behavior of other disabled states such as current plan, already included, sold out, and subscription service busy remain unchanged. Personal and team plans share this unavailable display rule. On wide screens the Plan card area spreads horizontally within the page content area, with Start Plan as the first card in the personal area; personal-area responsive columns from wide to narrow are `4 -> 2 -> 1`: single column below `xs`, two columns from `xs` (480px), and four columns from `md`. Breakpoints switch column counts early without additionally limiting card width, letting cards keep filling the current content area naturally. Paid plan cards have equal height but are not forced to fill the page's remaining height; Start Plan is a free trial tier showing only entitlements and current/existing state, and does not enter the personal paid cycle and payment path. Available team plans are shown by the number returned remotely, with the team area on wide screens fixed to a 4-column grid; if there are only 2 team plans, only the first two columns of cards are shown and the last two columns stay empty. Team plan cards show no hover or selected visual state, and clicking enters the team configuration page directly. Narrow screens continue scrolling at natural content height. Plan cards use `bg-card` to separate from the page background.

```text
┌──────────────────────────────────────────────────────────────┐
│ Pricing                                                  ×   │
├──────────────────────────────────────────────────────────────┤
│ 150% quota banner                                         │
│ For Individuals                                           │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────┐│
│ │ Start Plan   │ │ Lite         │ │ Pro          │ │ Max    ││
│ │ $0           │ │ $20+         │ │ $100+        │ │ $200+  ││
│ │ Included     │ │ Choose       │ │ Current      │ │ Choose ││
│ └──────────────┘ └──────────────┘ └──────────────┘ └────────┘│
│                                                              │
│ For Teams                                                   │
│ ┌──────────────┐  ┌──────────────┐                         │
│ │ Team Pro     │  │ Team Max     │                         │
│ └──────────────┘  └──────────────┘                         │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

Plan cards compare only capabilities and entitlements; the user does not choose month / quarter / year on this page. The price may show a weak hint; the Chinese visual splits into a large amount + normal-size currency and `and up`, while English uses `{price}+`, for example `CN¥49.00+`, with the whole segment at large size, black in light and white in dark; the real payment amount is governed by the cycle page and payment page.

Plan card copy:

| Plan | Chinese short positioning         | Chinese key entitlements                                                                                                                                                |
| ---- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lite | Base usage quota                  | For lightweight iteration on small repos; latest flagship models and features open progressively; supports multiple programming tools                                   |
| Pro  | 5x Lite quota + Lite entitlements | For daily development on medium repos; early access to the latest flagship models and features; covers multiple selected MCP tools; faster generation speed             |
| Max  | 20x Lite quota + Pro entitlements | For advanced users doing deep development on medium/large repos; first access to the latest flagship models and features; dedicated resources prioritized at peak times |

| Plan | English summary     | English key benefits                                                 |
| ---- | ------------------- | -------------------------------------------------------------------- |
| Lite | Base usage included | Small repo iteration; Latest models over time; 20+ coding tools      |
| Pro  | 5x Lite usage       | Mid-sized repo development; Priority model access; Curated MCP tools |
| Max  | 20x Lite usage      | Mid-to-large repo work; First model access; Peak-time priority       |

### Team section

```text
┌──────────────────────────────────────────────────────────────┐
│ Upgrade Coding Plan                                      ×   │
├──────────────────────────────────────────────────────────────┤
│ For Individuals                                           │
│ Individual plan cards...                                  │
│                                                              │
│ For Teams                                                   │
│                                                              │
│ ┌──────────────┐  ┌──────────────┐                         │
│ │ Team Pro     │  │ Team Max     │                         │
│ │ seat price   │  │ seat price   │                         │
│ │ benefits...  │  │ benefits...  │                         │
│ │ Select       │  │ Select       │                         │
│ └──────────────┘  └──────────────┘                         │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

The Team section's core constraint is to show team plan entries directly; the team area on wide screens is fixed to a 4-column grid, rendering as many cards as there are team plans, with later columns naturally empty when there are fewer than 4. Team plans currently serve only the account provider domestic purchase scenario, and the plan names and descriptions on team cards on the Plan selection page are fixed in Chinese and do not switch to English with the app locale; subsequent team configuration, confirmation, and payment pages keep their own amount formats and flow copy rules. Clicking a team plan still enters the team's independent configuration, confirmation, and payment path and does not reuse the personal cycle and payment model.

## Page 2: Select Cycle

The cycle selection page handles only the billing cycle of the selected personal plan and shows no extra "current plan/new plan" summary row. The personal cycle card list displays at natural content height, with cards at equal height but not forced to fill the page's remaining height; narrow screens continue scrolling at natural content height. Cycle cards use `bg-card`, and cycle titles use normal-size medium. The Chinese amount actually paid keeps two decimals and the currency name, with the currency name tightly joined to the cycle unit, for example `¥538.00 CNY/month`; the amount itself uses a large font size, black in light and white in dark, while `CNY/month` stays at normal size in a lower-tier text color; the English amount actually paid keeps the whole segment at large size in black/white. The original price, price unit, and second-line auxiliary explanation use a lower-tier text color; the monthly second line shows "Flexible monthly subscription", and the quarterly/yearly second line shows the equivalent monthly price. The cycle card itself shows no selected state and does not trigger purchase; the capsule button on the right is the action entry. If the current login state or purchase token has expired, clicking the button enters the connection/login recovery flow instead of the payment page first. A subscribed user cannot buy downward: for products below the current plan tier, or the same tier with a cycle no higher than the current cycle, the button shows existing entitlement/current plan and cannot be clicked.

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Back                         Pro Plan                  ×   │
│ Choose billing cycle                                         │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Monthly                                                  │ │
│ │ $20                                                      │ │
│ │ Flexible monthly billing                                │ │
│ │                                            Subscribe      │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Quarterly                                                │ │
│ │ ¥132.30 CNY  ~~¥147.00 CNY~~ /quarter                  │ │
│ │ Equivalent to ¥44.10 CNY/month                                  │ │
│ │                                             Upgrade       │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Yearly                                                   │ │
│ │ $180 / year                                              │ │
│ │                                            Current        │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

Effective time, remaining-value deduction, renewal amount, and similar items show only what the backend preview can confirm. When the backend returns no explicit semantics, do not write "effective immediately" or "effective next cycle".

## Page 3: Confirm Payment

The payment confirmation page calls `preview({ productId, ... })` to obtain the payment amount breakdown and shows the provider's corresponding renewal/account/agreement confirmation information, but generates no QR code and creates no Stripe/PayPal payment action. The personal payment confirmation page displays at natural content height and is not forced to fill the page. While the preview is loading or the amount breakdown is unavailable, only a loading/unavailable notice is shown, without the renewal policy, account rules, agreement confirmation, or continue-to-pay button. Only after the user checks agreement and clicks confirm does it enter the payment page. The confirmation page no longer shows an extra Plan / Billing cycle summary; the amount breakdown is shown in an independent card containing at least the plan original price, campaign discount, current plan deduction, and amount actually paid; discount or deduction rows not returned by the backend are not shown. Campaign discounts and current plan deductions collapse by default into one row, `Deductions`, with the collapsed state showing the total deduction amount on the right; clicking expands to show multiple campaign offers and the current plan's remaining value item by item. The account provider personal payment confirmation page uses fixed Chinese page title, amount labels, cycle, renewal policy, account rules, and agreement confirmation copy to match the domestic Alipay signing scenario; PixCode continues to use `overseasPayment.*` copy, and terms, charge channels, and account rule explanations must not be shared. The user must go back one page to change the cycle and back twice to change the plan.

The account provider renewal policy dynamically shows the amount cycle by the currently selected cycle, but "amount actually paid this time" and "future renewal amount" must be handled separately. The amount actually paid in the amount breakdown card comes from the preview's settlement result for this purchase and may be affected by first-purchase offers, campaign discounts, current plan deduction, bonus credit, balance, and third-party payment splits; the automatic charge amount in the renewal policy may use only a renewal amount semantics explicitly returned by the backend, such as `renewAmount`. If the backend has no explicit renewal amount, no fixed charge amount is shown; instead it notes that renewal will follow the selected cycle automatically and the actual charge is subject to the renewal invoice.

- With an explicit renewal amount: `Renewal will automatically charge "¥{renewAmount}/{month|quarter|year}".`
- Without an explicit renewal amount: `Renewals will follow the selected plan cycle automatically; the actual charge is subject to the renewal invoice.`
- `Charge priority: bonus credit is deducted first, then balance, then Alipay.`
- `Charges will recur {monthly|quarterly|yearly} until you cancel the service under our Terms of Service.`
- `You may turn off auto-renewal on the "Personal Plan Overview" page at least 3 days before the renewal date.`

The account provider account usage rules are shown as an expandable module, collapsed by default with the general-principles copy exposed; when expanded, restrictions, risk control, and refund explanations are shown under subheadings:

- General principles: `For use by the subscriber only within the scope of officially licensed products. Lending, transferring, or providing the account to third parties in any form is strictly prohibited, as is use for improper purposes or purposes violating laws, regulations, or platform rules. If found, the platform will restrict or ban the account without refund.`
- Exclusive-use restriction: `The plan is for the subscriber's personal use in Coding tools only. If abnormal circumstances such as multi-person use of the account are found, or use for non-programming-development, improper, or law/platform-rule-violating purposes, account entitlements will be restricted.`
- Risk-control handling: `Violations of the User Agreement, Service Agreement, Subscription Service Agreement, and other relevant platform rules and agreements will trigger rate limiting or freezing. Three cumulative violations result in a permanent ban.`
- Refund explanation: `For accounts banned due to violating use, paid plan fees are never refunded.`

Information below the amount differs by provider:

- account provider: shows the Chinese renewal explanation and account usage rules prompt block from the old Alipay payment dialog, plus the bottom agreement confirmation for the Service Agreement and Subscription and Auto-Renewal Agreement; refund explanations appear only in the expanded account usage rules content, and the bottom agreement checkbox area does not repeat refund copy.
- PixCode: shows the fixed-English Renewal Policy, Account Usage Policy, and bank card/subscription authorization terms checkbox confirmation; even when the app locale is Chinese, PixCode payment confirmation and overseas payment terms remain in English.

The PixCode Renewal Policy likewise must not treat this purchase's Amount due as the future recurring charge. A fixed renewal amount is shown only when `renewAmount` explicitly exists; otherwise fallback copy that promises no specific amount is used.

- With an explicit renewal amount: `{renewAmount} will be charged automatically per {month|quarter|year}.`
- Without an explicit renewal amount: `Future renewals will follow your selected subscription cycle. The actual renewal amount is subject to your renewal invoice.`
- `Payments will be deducted first from bonus credits, then from your account balance, and finally via credit card.`
- `Please note that a small minimum applies when charging your credit card. If the remaining amount is less, we will round up the deduction to meet this minimum.`
- `{Monthly|Quarterly|Yearly} charges will continue on a recurring basis until you cancel in accordance with our Terms of Service.`
- `You may disable auto-renewal at least 1 day before the renewal date in your subscription setting.`

PixCode Account Usage Policy copy:

- `The GLM Coding Plan is strictly limited to use by the subscriber within officially supported products. Any sharing, resale, transfer, or third-party access is strictly prohibited. Any improper, unauthorized, or policy-violating use may result in immediate account restriction or suspension with no refunds. Please comply with our Terms and Policy.`

PixCode bank card/subscription authorization checkbox copy:

- `You agree that PixCode will charge your card the above amount now and on a recurring basis according to your subscription plan until you cancel in accordance with our [terms](https://docs.z.ai/legal-agreement/subscription-terms).`

The payment page must inherit this `preview` from the payment confirmation page and does not refetch the amount breakdown, but the payment page does not show the amount breakdown card. The payment page uses only the preview's amount actually paid for payment control copy and continues to call the subsequent payment APIs: the account provider generates QR-code signing content from the same `bizId`; PixCode shows and submits the Stripe bank card payment form from the same `bizId`.

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Back                         Confirm payment           ×   │
├──────────────────────────────────────────────────────────────┤
│ Confirm purchase                                             │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Plan price                   US$54.00                    │ │
│ │ Deductions >                 -US$14.80                   │ │
│ │ Amount due                   US$39.20                    │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│ Renewal policy / Renewal notes                                    │
│ • Uses provider-specific legacy payment policy copy.         │
│ • account provider shows Alipay renewal/account/agreement details.   │
│ • PixCode shows Renewal policy/account policy/card auth terms.  │
│                                                              │
│ ☑ Provider-specific agreement / authorization confirmation.  │
│                                                              │
│                                           Continue to payment│
└──────────────────────────────────────────────────────────────┘
```

## Page 4: Payment

The payment page shows the real payment channel and no longer allows changing the plan or cycle. Both the account provider Alipay QR code and the PixCode overseas payment main checkout must be embedded directly in the current purchase panel content area, without an extra outer card/border wrapper and without opening an additional main payment dialog; only payment-method subflows such as adding/managing a credit card may continue to use a separate dialog.

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Back                         Payment                   ×   │
├──────────────────────────────────────────────────────────────┤
│ Payment method                                               │
│                                                              │
│ ● Credit Card                                                │
│   Visa ending in 4242                         Change         │
│                                                              │
│ ☑ I authorize recurring billing.                             │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

PixCode overseas payment continues to use a confirmation-style checkout, but the payment method entry shows only Credit Card / Debit Card (Stripe), not PayPal. This change takes only the UI entry offline; the existing PayPal service, deep-link callbacks, and protocol definitions remain unchanged. The actual charge happens after the user clicks `Pay` / `Confirm`. The PixCode payment page's `Payment method` title, error notices, and bank card payment content sit directly in the payment page content area, without an extra section/card container wrapper. The primary buttons on the PixCode payment page and the add-credit-card subflow need to match the rest of the purchase panel flow, using `h-10`, `rounded-full`, and `text-ui-base`; saved cards and the add-credit-card form use `rounded-xl`, and the add-credit-card dialog header uses no divider.

When the plan preview on the Plan home page returns system busy, the system-busy notice on the page is retained, but the Plan Card primary button continues to show "Upgrade" / `Upgrade` and remains clickable. Clicking must not enter the cycle page directly using the failed preview; instead it reuses the existing not-logged-in upgrade path to log in again. After login succeeds, only the personal plan Plan home page is reopened, without restoring the specific plan clicked before login; the user reselects based on the refreshed plan state.

### Account Provider Alipay Payment

The account provider Alipay QR code remains one payment state of the payment page. On wide screens it uses a left-right structure without an outer card wrapper: the QR code and the copy on the right are centered as a group in the dialog's remaining space; the QR code on the left is independently wrapped in a `rounded-xl` container of at most about `24rem`, with the QR code filling the container and the container height following the QR code image; the right side occupies the remaining width and shows the subscription plan title, the Alipay scan amount, and the waiting-for-confirmation state; the content needs to fill the payment page's remaining height to avoid a dialog scrollbar. On narrow screens the explanation on the right is shown first, with the QR code after the explanation.

```text
┌──────────────────────────────────────────────────────────────┐
│ ← Back                         Payment                   ×   │
├──────────────────────────────────────────────────────────────┤
│ ┌────────────────────────────┐  GLM Coding Pro continuous monthly plan │
│ │                            │                              │
│ │          QR Code           │  [Alipay] Scan with Alipay to pay│
│ │                            │            ¥1,412.44 CNY  │
│ │                            │                              │
│ └────────────────────────────┘  Waiting for payment confirmation             │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

When the QR code expires, the page stays on the payment page and shows a refresh-QR-code action; it does not return to the cycle page.

## Page 5: Payment Success

Payment success must enter a dedicated success page; a toast alone is not enough. The success page confirms the purchase result and accommodates entitlement refresh delay.

```text
┌──────────────────────────────────────────────────────────────┐
│ Payment successful                                       ×   │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│ Payment successful                                           │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Current                      Pro                         │ │
│ │ Status                       Active                      │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│                                                    Done      │
└──────────────────────────────────────────────────────────────┘
```

After the success page is closed / Done:

1. Close the purchase panel.
2. Trigger a Coding Plan entitlement refresh.
3. Refresh the provider registry / current family provider Plan Card.

### Payment Succeeded but Entitlements Still Syncing

Payment success and entitlement sync success must be separate. When the payment check has confirmed success but the entitlement refresh has not completed or has failed, the payment success page is still shown:

```text
┌──────────────────────────────────────────────────────────────┐
│ Payment successful                                       ×   │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│ Payment successful                                           │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Payment                     Successful                   │ │
│ │ Plan status                  Syncing                     │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│                                      Refresh now     Done    │
└──────────────────────────────────────────────────────────────┘
```

The success page does not wrap the "Payment successful" title in an extra container and shows no explanation copy such as "entitlements refresh after closing the panel". On wide screens the success page content is vertically centered in the dialog content area with larger horizontal padding on both sides, and the "Payment successful" title area is spaced from the status content below. When entitlement refresh fails, the payment state must not be changed to failed. The UI only notes that the plan status has not refreshed yet and lets the user manually `Refresh now` or `Done`; `Done` behaves the same as the top-right close.

## Authentication and Recovery

When OAuth required or a business token expiry is encountered during the purchase flow, the panel should not turn directly into an error page. The current page switches to a connection state:

```text
Connect PixCode to continue
```

When a not-logged-in user clicks a personal or team plan in Plan Select, the purchase panel must first record the login attempt initiated by this click, then close the purchase panel and enter the unified login page. The login page must not overlay a purchase panel still in the open state.

```text
Plan Select (unauthenticated)
  -> record { loginAttemptId, provider, audience }
  -> close Coding Plan purchase panel
  -> open WelcomeScreen / OAuth
  -> OAuth succeeded for the same loginAttemptId
  -> consume pending intent once
  -> reopen Coding Plan purchase panel at Plan Select
```

It reopens automatically only when the login attempt produced by the same plan click succeeds. When login is cancelled, fails, or is replaced by another login attempt, the pending intent must be discarded; an ordinary login success must not open the purchase panel. After reopening it stays on Plan Select and restores the personal/team audience, but does not automatically enter the cycle or payment page, avoiding continuing the purchase after the OAuth return before the user has confirmed the latest price.

Reauthorization after a business token expiry once the cycle or payment page has been entered still retains the current page's local selection; that recovery does not follow Plan Select's "close then reopen" rule.

If the user closes the panel, the recovery state is discarded.

## Responsive Constraints

- Desktop: prefer a wide dialog or right-side sheet, with the content area allowed to scroll and no fixed footer.
- Mobile Web: use a full-screen sheet, with Plan cards in a single column, cycle cards in a single column, and the payment summary and payment methods stacked vertically.
- All buttons and titles must reserve room for internationalized text length and must not depend on short English copy.
- Theme colors use existing semantic tokens and comply with `DESIGN.md`; do not introduce large brand-color backgrounds for the purchase flow.

## Follow-Up Implementation Notes

- Panel states should be named `planSelect` / `billingCycleSelect` / `payment` / `success`; do not name UI states `step1` / `step2`.
- The personal purchase flow may be named independently as `personalPlanPurchaseFlow`, avoiding future team payment being forced to reuse personal assumptions.
- Do not promise the real amount payable, offers, deductions, or effective time before the backend preview returns.
- Entitlement refresh failure on the payment success page needs a UI log, output through `packages/ui/src/logger.ts`.
