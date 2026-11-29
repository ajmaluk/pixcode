# Coding Plan Purchase Funnel Telemetry Design

> Current entry attribution follows the 2026-09-09 rules in [Purchase Telemetry](./coding-plan-purchase-telemetry.md):
> App explicit entry clicks report once; the descriptions below of reporting on native panel opening and OAuth recovery are historical semantics.

Date: 2026-06-29
Status: Draft

## 1. Goals

Complete the following three click events:

1. `coding_plan_upgrade_ck`: entering the Coding Plan product selection page.
2. `purchase_product_select_ck`: selecting a personal or team product.
3. `purchase_billing_cycle_select_ck`: confirming the purchase cycle/method and entering the payment confirmation page.

Together with existing events, they form the complete client pipeline:

```text
coding_plan_upgrade_ck
-> purchase_product_select_ck
-> purchase_billing_cycle_select_ck
-> purchase_pay_ck
-> purchase_result
```

Events uniformly use the following structure, with `eventRegion` filled by event location:

```json
{
  "eventType": "ck",
  "eventRegion": "app.purchase",
  "elementName": "event name",
  "eventText": "interface text the user actually clicked",
  "eventExtraDetail": {}
}
```

Constraints:

- `eventText` is a top-level field corresponding to `event_text` in reporting results.
- `eventText` uses the localized text the user actually saw when clicking, such as "Upgrade", "Subscribe", or "Personal Plan".
- `coding_plan_upgrade_ck` occurs at purchase-flow entries, with `eventRegion` using the region where the user clicked the entry:
  `app.profile`, `app.session`, or `app.setting`; specific entries are distinguished by `upgrade_source`.
- Except for `coding_plan_upgrade_ck`, the purchase-panel-internal `purchase_product_select_ck`,
  `purchase_billing_cycle_select_ck`, and existing `purchase_pay_ck` all occur in
  `app.purchase`, and their `eventRegion` must be fixed as `app.purchase`.
- Business dimensions go in `eventExtraDetail` without repeating click copy.
- All `eventExtraDetail` values are strings; empty values write `""`.
- Use the standard spelling `purchase_billing_cycle_select_ck`, not `biling`.

## 2. Correlation IDs

The existing `purchase_attempt_id` is generated only when payment is clicked and cannot correlate the first three events.

Add:

```text
purchase_funnel_id
```

Rules:

- Entry clicks that can directly open the purchase panel create a pending UUID; only after the purchase panel confirms opening does
  that UUID become this round's `purchase_funnel_id`, reporting `coding_plan_upgrade_ck`.
- While disconnected, personal/team entries currently only initiate OAuth and do not automatically open the purchase panel; those clicks create no
  `purchase_funnel_id` and do not report `coding_plan_upgrade_ck`. When the user opens the purchase panel again after logging in,
  a new funnel starts.
- Entries that first open the purchase panel and then trigger OAuth from in-panel plan selection (including off-peak task Upgrade) start funnels when the panel
  opens. During OAuth login, the original `purchase_funnel_id`, `upgrade_source`, and
  entry plan snapshot must be retained; after login success, restore plan selection and continue the original funnel, without regenerating IDs or rewriting the source as the login entry.
- The three new events and existing `purchase_pay_ck` and `purchase_result` use the same ID.
- After the user enters `app.purchase`, this purchase flow generates only one `purchase_funnel_id`. Returning to the previous step inside the flow,
  reselecting, and re-entering later pages continue reusing it; subpage unmounting or remounting must not generate a new ID.
- Closing the purchase panel ends it; reopening generates a new ID.
- `purchase_attempt_id` continues denoting one real payment attempt, with its existing meaning unchanged.

The payment success page is the purchase flow's terminal state, offering only "Close/Done" and no "Back". Users cannot return from the success page to
earlier purchase steps; closing the success page ends this funnel.

## 3. `coding_plan_upgrade_ck`

Report when the user clicks any entry that can enter the Coding Plan product selection page.

```json
{
  "eventType": "ck",
  "eventRegion": "app.session",
  "elementName": "coding_plan_upgrade_ck",
  "eventText": "Upgrade",
  "eventExtraDetail": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "session_token_usage",
    "entry_plan_status": "start_plan",
    "entry_plan_level": "start",
    "purchase_audience": "",
    "provider_family": "zai",
    "channel": "Z_AI"
  }
}
```

Fields:

| Field               | Meaning                                                          | Values                                                                                                     |
| ------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `eventText`         | Actual clicked text                                              | `Upgrade`, `Subscribe`, `Personal Plan`, `Team Plan`; other locales use their corresponding localized text |
| `upgrade_source`    | Click location                                                   | See the table below                                                                                        |
| `entry_plan_status` | Plan status when entering the purchase funnel                    | `no_plan` / `start_plan` / `coding_plan` / `unknown`                                                       |
| `entry_plan_level`  | Plan level when entering the purchase funnel                     | Backend/entitlement snapshot original value; `""` when unavailable                                         |
| `entry_plan_list`   | Plan list the user already has when entering the purchase funnel | `start_plan__{planId}`, `coding_plan__personal_{tier}`, `coding_plan__team_{tier}`, comma-joined           |
| `purchase_audience` | Purchase audience                                                | `personal` / `team`; `""` when not yet selected                                                            |
| `provider_family`   | Provider                                                         | `account-provider` / `zai` / `unknown`                                                                     |
| `channel`           | Channel                                                          | `MaaS` / `Z_AI` / `""`                                                                                     |

Entry enumeration:

| `eventRegion` | `upgrade_source`               | Location                                                                          | Current code                                        |
| ------------- | ------------------------------ | --------------------------------------------------------------------------------- | --------------------------------------------------- |
| `app.profile` | `profile_menu`                 | User avatar menu Upgrade                                                          | `WorkspaceSidebar.tsx`, `SettingsPage.tsx`          |
| `app.session` | `session_quota_alert`          | Upgrade in Session quota reminders                                                | `ChatView.tsx`                                      |
| `app.session` | `session_token_usage`          | Upgrade in the input box Token usage area                                         | `ChatInputToolbar.tsx`                              |
| `app.session` | `session_idle_time`            | Upgrade in New task home and Automations off-peak task eligibility prompts        | `OffPeakNewTaskEntry.tsx`, `AutomationsSection.tsx` |
| `app.setting` | `setting_plan_card`            | Model settings page Coding Plan Upgrade/Subscribe                                 | `StatusCards.tsx`                                   |
| `app.setting` | `setting_start_plan_card`      | Model settings page Upgrade/Subscribe where the current link method is Start Plan | `StatusCards.tsx`                                   |
| `app.setting` | `setting_personal_plan_banner` | Model settings page personal plan entry                                           | `Detail.tsx`                                        |
| `app.setting` | `setting_team_plan_banner`     | Model settings page team plan entry                                               | `Detail.tsx`                                        |

V4 conversation uses the same event contract, with entries carried by the V4 session quota banner. The banner must be genuinely visible
and preserve dismiss, submission blocking, and entitlement refresh; funnels start only after the purchase panel confirms opening. Web/mobile
may display authoritative quota state, but legacy desktop-caliber network reporting may be executed only by the `desktop-continuous` reporter.

Scenarios are expressed by fact-field combinations, without separately reporting inferred scenario fields:

| Scenario                     | Field combination                                            |
| ---------------------------- | ------------------------------------------------------------ |
| Start Plan upgrade           | `entry_plan_status=start_plan`                               |
| First Coding Plan purchase   | `entry_plan_status=no_plan`                                  |
| Existing Coding Plan upgrade | `entry_plan_status=coding_plan`, carrying `entry_plan_level` |

Code values:

- Add the pure function `resolveCodingPlanEntryPlanState(...)`, uniformly outputting
  `entryPlanStatus` and `entryPlanLevel`; all entries reuse it, and components must not each write their own judgment.
- Settings: inputs include existing `displayStatus`, `providerId`, and `planLevel`. Start providers
  may carry paid Coding Plan entitlements and cannot be judged by providerId alone; under `purchased` status, first judge whether
  `planLevel` is a real Start Plan, classifying non-Start entitlements as `coding_plan`.
- Session/Token: entry code already has the Start Plan providerId and entitlement snapshot, writing directly
  `start_plan`.
- User avatar menu: reuse the already-loaded entitlement snapshot; `unavailableReason=no_plan`
  writes `no_plan`, and existing quota/subscription/remaining writes `coding_plan`.
- Off-peak tasks: reuse the fully loaded provider registry. When a Coding Plan provider not judged invalid by the system exists,
  write `coding_plan`; when only Start Plan exists, write `start_plan/start`; when the registry is loaded and
  neither plan class exists, write `no_plan`; while loading or when reliable judgment is impossible, write `unknown/""`. Do not infer from
  selected-connection gate failures that the user has no plan.
- Without a reliable snapshot, write `unknown`/`""` without guessing from button copy.
- Add no interface requests; status is computed at the existing render/state derivation stage and read directly on click.

Trigger rules:

- Report only when the purchase panel actually opens after a user click.
- Personal/team entries that only trigger OAuth while disconnected do not report; continue using existing login events.
- Disabled, automatic opening, and purchase-panel closing do not report.
- Settings personal/team entries fill `purchase_audience` respectively.
- Off-peak task entries open the personal plan page by default, with `coding_plan_upgrade_ck.purchase_audience=personal`;
  when the user later switches to a team plan, downstream product/cycle/payment events write `team` by actual selection.

## 4. `purchase_product_select_ck`

Report when the user clicks an available product card on the product selection page and enters the cycle selection page.

```json
{
  "eventType": "ck",
  "eventRegion": "app.purchase",
  "elementName": "purchase_product_select_ck",
  "eventText": "Select Plan",
  "eventExtraDetail": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "setting_plan_card",
    "entry_plan_status": "no_plan",
    "entry_plan_level": "",
    "purchase_audience": "personal",
    "provider_family": "account-provider",
    "channel": "MaaS",
    "product_group_id": "glm-coding-pro",
    "product_id": "",
    "product_name": "GLM Coding Pro",
    "plan_tier": "pro"
  }
}
```

Fields:

| Field               | Meaning                           | Values                                                                                        |
| ------------------- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| `eventText`         | Product card's actual button text | `Select Plan` / `Subscribe` / `Upgrade`; other locales use their corresponding localized text |
| `purchase_audience` | Product type                      | `personal` / `team`                                                                           |
| `provider_family`   | Provider                          | `account-provider` / `zai` / `unknown`                                                        |
| `channel`           | Channel                           | `MaaS` / `Z_AI` / `""`                                                                        |
| `product_group_id`  | Product group's stable key        | The plan group key in code                                                                    |
| `product_id`        | Specific SKU                      | Cycle not yet selected at this stage; write `""`                                              |
| `product_name`      | Product name                      | For example `GLM Coding Pro`                                                                  |
| `plan_tier`         | Plan tier                         | `lite` / `pro` / `max` / `team_standard` / `team_advanced` / `unknown`                        |

Trigger rules:

- Personal products report after `PlanChoiceCard` clicks.
- Team products report after `TeamPlanChoiceCard` clicks.
- Current plans, free Start Plan, and disabled products do not report.
- Do not fabricate `product_id` from the first SKU in a product group.

## 5. `purchase_billing_cycle_select_ck`

Report when the user confirms the final cycle/purchase method and enters the payment confirmation page from the configuration page.

### Personal Example

```json
{
  "eventType": "ck",
  "eventRegion": "app.purchase",
  "elementName": "purchase_billing_cycle_select_ck",
  "eventText": "Subscribe",
  "eventExtraDetail": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "session_quota_alert",
    "entry_plan_status": "start_plan",
    "entry_plan_level": "start",
    "purchase_audience": "personal",
    "provider_family": "zai",
    "channel": "Z_AI",
    "product_id": "product-af5f6f",
    "product_name": "GLM Coding Lite / month",
    "plan_tier": "lite",
    "billing_period": "month",
    "purchase_method": "continuous",
    "payment_method": "",
    "seat_count": "",
    "duration_months": "",
    "currency": "USD",
    "amount": "16.20"
  }
}
```

### Team Example

```json
{
  "eventType": "ck",
  "eventRegion": "app.purchase",
  "elementName": "purchase_billing_cycle_select_ck",
  "eventText": "Continue to Pay",
  "eventExtraDetail": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "setting_team_plan_banner",
    "entry_plan_status": "no_plan",
    "entry_plan_level": "",
    "purchase_audience": "team",
    "provider_family": "account-provider",
    "channel": "MaaS",
    "product_id": "<team productId from API>",
    "product_name": "GLM Coding Plan Team Standard",
    "plan_tier": "team_standard",
    "billing_period": "month",
    "purchase_method": "one_time",
    "payment_method": "alipay",
    "seat_count": "5",
    "duration_months": "12",
    "currency": "CNY",
    "amount": "12916.80"
  }
}
```

Fields:

| Field             | Meaning                    | Values                                                                                                           |
| ----------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `eventText`       | Actual clicked text        | Personal: `Subscribe` / `Upgrade`; team: `Continue to Pay`; other locales use their corresponding localized text |
| `product_id`      | Final SKU                  | Directly use the currently selected product's `selectedProduct.productId`                                        |
| `product_name`    | Product and cycle name     | Consistent with payment events                                                                                   |
| `plan_tier`       | Plan tier                  | Consistent with the product selection event                                                                      |
| `billing_period`  | Cycle                      | `month` / `quarter` / `year` / `unknown`                                                                         |
| `purchase_method` | Purchase method            | `continuous` / `one_time` / `unknown`                                                                            |
| `payment_method`  | Payment method             | `alipay` / `paypal` / `stripe` / `unknown` / `""`                                                                |
| `seat_count`      | Team seats                 | `""` for personal                                                                                                |
| `duration_months` | One-time purchase duration | `""` for non-one-time purchases                                                                                  |
| `currency`        | Currency                   | `CNY` / `USD` / backend value / `""`                                                                             |
| `amount`          | Currently displayed amount | Pure numeric string                                                                                              |

Trigger rules:

- Personal: report when clicking a month/quarter/year card and entering the payment confirmation page.
- Team: report the final product, cycle, seats, and duration when clicking "Continue to Pay".
- `product_id` must take product-interface return values; do not assemble it from provider, plan, and cycle.
- Team configuration switches without continuing do not report.
- When PixCode has not yet selected PayPal/Stripe at this stage, `payment_method=""`.

## 6. Channel Differences

| Provider         | `provider_family`  | `channel` | Products                | Payment                                                    |
| ---------------- | ------------------ | --------- | ----------------------- | ---------------------------------------------------------- |
| account provider | `account-provider` | `MaaS`    | Personal and team       | Currently Alipay                                           |
| PixCode          | `zai`              | `Z_AI`    | Currently personal only | PayPal/Stripe determined at the payment confirmation stage |

Mapping is based only on `providerId`, without guessing from language, currency, or domain.

## 7. Code Implementation

### 7.1 Support `eventText`

The current client does not pass `eventText`; modify:

- `packages/shared/src/telemetry.ts`: add `eventText?: string` to `TelemetryEventPayload`.
- `packages/shared/src/validation.ts`: add `eventText: z.string().optional()` to the IPC schema.
- `packages/ui/src/lib/appTelemetry.ts`: payload supports `eventText`.
- `packages/desktop/src/preload/index.ts`: bridge types support `eventText`.
- `packages/services/src/telemetry/telemetryCore.ts`:
  `reportEvent` and `sendReport` pass it through and write it into the request body as
  `event_text: payload.eventText ?? ""`.

When existing events do not pass this field, keep `event_text=""` for old-call compatibility.

### 7.2 Add a Funnel Module

Create:

```text
packages/ui/src/lib/codingPlanFunnelTelemetry.ts
```

Uniformly responsible for:

- The three new events' payloads.
- `purchase_funnel_id`.
- The `resolveCodingPlanEntryPlanState(...)` plan-status pure function.
- Provider/channel, plan, cycle, and purchase-method normalization.
- Field stringification.
- Calling `reportAppTelemetryEvent`; failures do not block the UI.

### 7.3 Entry Wiring

| Scenario                                         | Code                                                                                                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bottom-left avatar menu                          | `WorkspaceSidebar.tsx`, `SettingsPage.tsx`                                                                                                                                 |
| Session quota reminder                           | `ChatView.tsx`                                                                                                                                                             |
| Token usage Upgrade                              | `ChatInputToolbar.tsx`                                                                                                                                                     |
| Settings Upgrade/Subscribe/personal/team entries | `StatusCards.tsx`, `CodingPlanStatusActions.tsx`, `Detail.tsx`                                                                                                             |
| Product and cycle selection                      | Official-site webview page (the original `CodingPlanPurchasePanel.tsx` was deleted in 2026-09; the App side no longer has native product and cycle selection interactions) |

Cross-page navigation requires extending `packages/ui/src/lib/settingsNavigation.ts` to carry:

```ts
{
  purchaseFunnelId: string;
  upgradeSource: CodingPlanUpgradeSource;
  entryPlanStatus: "no_plan" | "start_plan" | "coding_plan" | "unknown";
  entryPlanLevel: string;
}
```

That intent serves only cross-page entries that "open the purchase panel directly after clicking". After the purchase panel consumes the intent and confirms
`open=true`, it reports `coding_plan_upgrade_ck`; OAuth-only entries do not write that intent.

### 7.4 Thread Through Existing Payment Events

> From 2026-09 this section is a historical plan: `codingPlanPurchaseTelemetry.ts` was deleted with the native purchase panel,
> and `purchase_pay_ck` / `purchase_result` are instead reported by the official-site webview, with field conventions still applicable.

Modify `codingPlanPurchaseTelemetry.ts`. `purchase_pay_ck` and
`purchase_result` must both add and reuse the same `purchase_funnel_id`:

```json
{
  "purchase_pay_ck": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "session_idle_time",
    "purchase_attempt_id": "payment-attempt-uuid",
    "entry_plan_status": "no_plan",
    "entry_plan_level": ""
  },
  "purchase_result": {
    "purchase_funnel_id": "2a3f0a1e-1234-5678-9012-acde12345678",
    "upgrade_source": "session_idle_time",
    "purchase_attempt_id": "payment-attempt-uuid",
    "entry_plan_status": "no_plan",
    "entry_plan_level": ""
  }
}
```

Hard constraints:

- Both events' `purchase_funnel_id` must come from the current purchase panel's funnel context; result events must not regenerate it.
- Both events' `upgrade_source` must come from the same funnel context and must not be lost or rewritten at payment or result stages.
- Both events continue reusing the same payment's `purchase_attempt_id`.
- Both events reuse `entry_plan_status` and
  `entry_plan_level` recorded when entering the funnel; the payment stage must not re-query or re-judge.
- `purchase_funnel_id` links the complete flow from upgrade entry to payment result;
  `purchase_attempt_id` links only one payment click and its result.
- Existing payment status, product, and error fields are unchanged.

### 7.5 Off-Peak Task Entries and Login Continuity

New task home and Automations off-peak task eligibility prompts uniformly create:

```json
{
  "eventRegion": "app.session",
  "elementName": "coding_plan_upgrade_ck",
  "eventText": "Upgrade",
  "eventExtraDetail": {
    "upgrade_source": "session_idle_time",
    "purchase_audience": "personal"
  }
}
```

English UIs use the `Upgrade` text the user actually saw for `eventText`. Provider, channel, entry plan status, and
`purchase_funnel_id` continue to be filled by `codingPlanFunnelTelemetry`'s unified logic.

```text
Off-peak Upgrade click
  -> create one funnel context
  -> the global CodingPlanUpgradeDialog target holds the context
  -> the purchase panel opens and reports coding_plan_upgrade_ck
  -> a logged-out user selects a plan
  -> OAuth / WelcomeScreen
  -> the callback only refreshes purchase credentials; target/context are unchanged
  -> restore the original plan selection
  -> product -> cycle -> pay -> result continue reusing the same context
  -> the funnel ends after the user closes the purchase panel
```

Login success, user-state refresh, and purchase-token refresh may update only authentication/product state and must not replace the dialog target.
`purchase_product_select_ck`, `purchase_billing_cycle_select_ck`, `purchase_pay_ck`, and
`purchase_result` must continue reading the original `purchase_funnel_id` and
`upgrade_source=session_idle_time`.

## 8. Verification

Automated tests:

- The three events' names, `eventText`, and field enumerations.
- Disconnected OAuth-only clicks generate no funnel and do not report `coding_plan_upgrade_ck`.
- `coding_plan_upgrade_ck` reports once only after the purchase panel actually opens.
- `coding_plan_upgrade_ck` uses the actual entry region; `purchase_product_select_ck`,
  `purchase_billing_cycle_select_ck`, and `purchase_pay_ck` all have `eventRegion`
  `app.purchase`.
- Start providers carrying paid Coding Plan entitlements classify as `coding_plan` without misreporting
  `start_plan`.
- account provider -> `account-provider/MaaS`.
- PixCode -> `zai/Z_AI`.
- Product-group stage `product_id=""`.
- Teams report final configuration only on "Continue to Pay".
- The three new events, `purchase_pay_ck`, and `purchase_result` -- five events -- reuse the same
  `purchase_funnel_id`.
- Both off-peak task Upgrade entries fixedly report
  `eventRegion=app.session` and `upgrade_source=session_idle_time`, using localized
  `eventText`.
- Off-peak task entries' provider-registry plan judgment covers
  `coding_plan` / `start_plan` / `no_plan` / `unknown`, without misreporting selected-connection
  failures as `no_plan`.
- Dialog targets before and after OAuth login retain the same funnel context; when plan selection restores after login success,
  `purchase_funnel_id` and `upgrade_source` are unchanged.
- Returning to the previous step inside `app.purchase` and re-entering later pages continues reusing the original
  `purchase_funnel_id` without generating a new ID.
- `purchase_pay_ck` and the corresponding `purchase_result` simultaneously reuse
  `purchase_funnel_id` and `purchase_attempt_id`, with result events generating no new IDs.
- Payment success pages show no back entry, allowing only close or completion; closing ends this funnel.
- Reporting failures do not affect navigation or payment.

Execute:

```bash
pnpm --filter @pixcode/ui test
pnpm typecheck
pnpm lint
```

At runtime, check one Desktop reporting request and confirm `event_text`, event order, and the two correlation IDs.
