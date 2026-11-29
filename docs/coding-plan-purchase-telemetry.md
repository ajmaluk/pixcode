# Coding Plan Purchase Telemetry

Date: 2026-06-25

## Goals

The Coding Plan purchase main chain adds two minimal telemetry events:

- `purchase_pay_ck`: the user confirms continuing payment and enters the payment submission chain for the current purchase attempt.
- `purchase_result`: the same purchase attempt succeeds, fails, is cancelled, or times out.

Both events must reuse the same `purchase_attempt_id`. That ID is generated when Continue payment is clicked and stored in the current purchase hook's attempt context; result reporting must not regenerate it.

## Reporting Chain After the WebView Migration

2026-09-09: entry clicks are uniformly reported as `coding_plan_upgrade_ck` by the App's `CodingPlanUpgradeDialogProvider.openCodingPlanUpgrade`,
reusing the existing platform telemetry outlet. The earlier WebView migration deleted
the call in the native panel, causing App entry events to be missing; page load cannot be treated as an entry click.

```text
User clicks entry -> App reports coding_plan_upgrade_ck (does not wait for network)
             -> opens WebView, injecting the same purchase_funnel_id and entry_plan_list
             -> official website reports only purchase_*, following the entry context
Refresh / re-render / login recovery -> does not pass through the entry callback -> adds no entry event
```

Each explicit entry call reports once; the same click creates no separate funnel ID and does not report in an effect. Internal calls without
funnelContext do not fabricate a source. Network failure follows the helper's warn and error-swallowing semantics, does not block
opening the dialog, and does not make the official website report additionally. Desktop reports through IPlatformService; Web/mobile follow the platform
adapter's existing capability and add no main/host or realtime state.

Commit `0f20939` on the official website's current branch has deleted entry reporting; that official-website version must be published first, then this App
change; an old official website still reports entries, and mixing them double-counts. The combination of an unupgraded old App and the new official website may lack entry events during the migration window and must be noted in release records. The official website also retains `entry_plan_list` through product, period,
payment, and result events. The App injects it through `__pixcodeReportContext__` and does not depend on URL query.

MR !2508 compatibility fix: an App purchase context with funnelContext must also inject
`purchase_entry_reporter: "app"`, passed through the existing window, localStorage, and bridge synchronization paths
and retained across refresh and login recovery. Without funnelContext, it does not declare that the App has taken over the entry, avoiding suppression of the official website's old entry.
A compatible official website skips its own entry reporting after reading that marker; an old official website that does not recognize the marker still must be upgraded or hotfixed, and injecting the
marker alone cannot eliminate double counting in that combination. This change introduces no new remote switch and changes no platform reporting capability.
Regression covers: context construction with/without a funnel, the three read outlets after the injected script actually executes, and CPUW-01
markers being app on first open and after refresh, with the App entry still reported only once.

Verification this round: 37 related unit tests, CPUW-01 / CPUW-03 desktop E2E, full typecheck, desktop
typecheck:e2e, and architecture checks passed; lint has 0 errors and 46 pre-existing warnings.
E2E run ID: `desktop-e2e-20260909110500640-p67041-68bb882e397264f5`.
Official-website production deduplication, Windows/Linux, and real mobile devices were not verified.

Acceptance: one click produces one App entry event, with fields consistent with the WebView context; refresh adds none;
a second click reports again; exceptions do not block opening; re-render and recovery do not report repeatedly.

## Reporting Outlet

> 2026-09 dead-code cleanup: the App native panel (`CodingPlanPurchasePanel` and
> `packages/ui/src/lib/codingPlanPurchaseTelemetry.ts`) has been deleted wholesale, and the App side no longer has a native reporter for
> `purchase_pay_ck` / `purchase_result`; purchase-process telemetry is reported entirely by the official website
> webview page (depending on the `__pixcodeReportContext__` funnel context injected by the App).

During the App native panel period, the main chain reused the UI-side
`reportAppTelemetryEvent(platform, payload, "codingPlanPurchaseTelemetry")`, forwarded by desktop main to
`appTelemetryCore.reportEvent(...)`. After the WebView migration, the official website connects directly to the same event gateway through
`ReportService.report(...)`. The existing main outlet is currently:

```text
https://pixcode.uthakkan.in/api/v1/event/report
```

Historical requirement copy contained the `/evnet/report` spelling. Before launch, the final gateway path needs confirmation with the server; until the server explicitly switches, the client continues reusing the existing `event/report` capability, avoiding bypassing the unified telemetry outlet for a single business telemetry event.

The Web fallback is currently a no-op, and Desktop automatically completes `device_mid`, `app_version`, system, screen, language, and timezone. The UI helper constructs only business fields and swallows reporting exceptions without blocking the payment flow.

## Event Fields

All values in `eventExtraDetail` must be converted to strings, with empty values written as empty strings and no `undefined` / `null` passed.

Common fields:

| Field                    | Description                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `purchase_funnel_id`     | Funnel ID reused from the same entry through the purchase flow, preferentially using the App WebView injected value    |
| `entry_plan_list`        | The user's existing plan list when entering the purchase flow; uses dynamic keys, comma-joined                         |
| `purchase_attempt_id`    | UUID shared by the same click and result                                                                               |
| `purchase_audience`      | `personal` / `team`                                                                                                    |
| `provider_family`        | `account-provider` / `zai` / `unknown`                                                                                 |
| `channel`                | Account provider defaults to `MaaS`, PixCode defaults to `Z_AI`                                                        |
| `product_id`             | Current product ID                                                                                                     |
| `product_name`           | Product display name or backend name                                                                                   |
| `plan_tier`              | `lite` / `pro` / `max` / `team_standard` / `team_advanced` / raw value                                                 |
| `billing_period`         | `month` / `quarter` / `year` / `unknown`                                                                               |
| `purchase_method`        | `continuous` / `one_time` / `unknown`                                                                                  |
| `payment_method`         | Method finally used to submit payment: `alipay` / `paypal` / `stripe` / `unknown`                                      |
| `seat_count`             | Team seat count; empty for personal                                                                                    |
| `duration_months`        | Team one-time purchase duration; empty for personal and continuous subscriptions                                       |
| `currency`               | Backend or product currency                                                                                            |
| `cashAmount`             | Personal plans take the single-item preview `cashAmount`; team plans take the trial-calculation `balanceDeductAmount`  |
| `giveAmount`             | Personal plans take the single-item preview `giveAmount`; team plans take the trial-calculation `giveDeductAmount`     |
| `thirdPartyAmount`       | Personal plans take the single-item preview `thirdPartyAmount`; team plans take the trial-calculation `thirdPayAmount` |
| `refundAmount`           | Personal plans take the single-item preview `refundAmount`; empty when team plans have no corresponding field          |
| `residualAmount`         | Personal plans take the single-item preview `residualAmount`; empty when team plans have no corresponding field        |
| `totalOriginalAmount`    | Order original price returned by team trial calculation; empty for personal plans                                      |
| `campaignDiscountAmount` | Campaign discount amount returned by team trial calculation; empty for personal plans                                  |
| `totalPayAmount`         | Post-discount payable total returned by team trial calculation; empty for personal plans                               |

The semantically ambiguous `amount` is no longer reported. Amount fields retain the composition semantics returned by the backend, do not use
`payAmount` to impersonate `thirdPartyAmount`, and do not reverse-derive missing amounts on the client. Numbers are uniformly converted to two-decimal
strings, explicit zero values are written as `"0.00"`, and fields not returned by the API are written as empty strings.

### Amount Snapshot Timing

```text
Personal pay/preview / team order/calculate
  -> freeze this purchase's Amount snapshot
  -> purchase_pay_ck
  -> submit payment and poll terminal state
  -> purchase_result reuses the same Amount snapshot
```

A team payment-success order status response contains no amounts. Therefore the team chain must freeze `totalOriginalAmount` / `campaignDiscountAmount` / `totalPayAmount` /
`giveDeductAmount` / `balanceDeductAmount` / `thirdPayAmount` after `order/calculate`
succeeds and cannot recalculate after payment succeeds.

Result fields:

| Field           | Description                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `failure_stage` | Failure stage; empty on success                                                                                    |
| `error_code`    | Stable error code; empty on success                                                                                |
| `error_message` | Normalized short error copy; uploading sensitive content such as HTML, schema, tokens, or bank cards is prohibited |
| `order_status`  | Original backend payment status; success is normalized to `SUCCESS`, timeout to `TIMEOUT`                          |
| `biz_id`        | Personal payment check ID                                                                                          |
| `order_no`      | Team order number                                                                                                  |
| `elapsed_ms`    | Elapsed time from clicking Continue payment to result reporting                                                    |

## Result Mapping

`purchase_result` adds no separate `result` field and expresses the outcome through `order_status` + `error_code`:

| error_code                      | failure_stage            | order_status | Chain                     | Description                                                        |
| ------------------------------- | ------------------------ | ------------ | ------------------------- | ------------------------------------------------------------------ |
| Empty string                    | Empty string             | `SUCCESS`    | Personal / team           | Payment succeeded                                                  |
| `create_sign_failed`            | `create_sign`            | `FAIL`       | Personal account provider | First-purchase signing failed                                      |
| `update_sign_failed`            | `update_sign`            | `FAIL`       | Personal account provider | Plan-change signing failed                                         |
| `paypal_setup_failed`           | `paypal_setup`           | `FAIL`       | Personal PixCode          | PayPal setup failed                                                |
| `paypal_subscribe_failed`       | `paypal_subscribe`       | `FAIL`       | Personal PixCode          | PayPal subscribe failed                                            |
| `stripe_pay_failed`             | `stripe_pay`             | `FAIL`       | Personal PixCode          | Stripe payment failed                                              |
| `create_order_failed`           | `create_order`           | `FAIL`       | Team                      | Order creation failed                                              |
| `continue_order_payment_failed` | `continue_order_payment` | `FAIL`       | Team                      | Continuing payment for a pending-payment order failed              |
| `payment_status_failed`         | `terminal_status`        | `FAIL`       | Personal / team           | Backend failure terminal state                                     |
| `payment_status_closed`         | `terminal_status`        | `CLOSED`     | Team                      | Backend closed terminal state                                      |
| `payment_status_cancelled`      | `terminal_status`        | `CANCELLED`  | Personal / team           | Cancelled terminal state                                           |
| `payment_check_timeout`         | `timeout`                | `TIMEOUT`    | Personal / team           | Polling timeout                                                    |
| `user_cancelled`                | `user_cancel`            | `CANCELLED`  | Personal / team           | User actively closed or returned, terminating this payment attempt |
| `unknown_error`                 | `unknown`                | `FAIL`       | Personal / team           | Unclassified exception                                             |

Purchase security validation is a `pay/preview` pre-validation. The current implementation generates `purchase_attempt_id` and reports `purchase_pay_ck` only when preview succeeds and the payment submission chain is entered; therefore a user cancelling security validation does not report `purchase_result`.

## Verification Requirements

- Clicking Continue payment reports `purchase_pay_ck` only once.
- The click and result of the same purchase have consistent `purchase_attempt_id`.
- User cancellation, closing the payment dialog, payment failure, and polling timeout all report `purchase_result`.
- `purchase_pay_ck` and the corresponding `purchase_result` must carry the same `payment_method`.
- `purchase_pay_ck` and the corresponding `purchase_result` must carry the same Amount snapshot.
- `eventExtraDetail` must no longer contain `amount`.
- Missing amounts and explicitly zero amounts must be reported as an empty string and `"0.00"` respectively.
- On the success chain, `error_code`, `failure_stage`, and `error_message` are empty strings.
- Team orders have an `order_no` value, personal chains have a `biz_id` value, and they are not mixed.
- Reporting failure records only a warn and does not affect UI or payment state.

## 2026-09-09 Verification Record

- 32 related unit tests passed, covering entry fields, no repetition on re-render, clicking again, and reporting exceptions not blocking.
- The account provider / PixCode cases in `coding-plan-upgrade-webview-refresh-provider.test.ts` passed.
  Requests were captured at the App `net.fetch` boundary to validate one entry, the same funnel context, and no addition on refresh; the gateway response was a mock
  and is not equivalent to successful production gateway receipt. Report run ID: `desktop-e2e-20260909-083415-672`.
- CUA clicked the Start Plan upgrade in the development build, and the official-website purchase page opened normally.
- `pnpm typecheck`, desktop `typecheck:e2e`, and architecture checks passed; lint has 0 errors and 46 pre-existing warnings.
- The official website/App were not published; production dual-end joint receipt, real mobile Web devices, and real Windows/Linux devices await pre-release regression.

## All-Connection Plan Snapshot Fix

`entry_plan_list` represents all plan connections the current user already owns, not the clicked card. The unified purchase entry
aggregates account provider/PixCode Start Plan, personal plan entitlements, and team products with subscribed=true in authenticated pricing.
Connections that are unactivated but still valid are also included; unpurchased, expired, ordinary API Key, and custom-provider items are not
fabricated as plans. Classification is by the provider/team identity each snapshot belongs to, without using the entry's entry_plan_status to classify the whole list.
Entries are deduplicated and stably sorted. Entry source/status/level still describe the click location and are not overwritten as another plan.

```text
Existing entitlement hooks (independent provider caches) + authenticated team subscription query
  -> all known valid plans -> deduplicate and sort
  -> explicit purchase entry freezes snapshot -> App reports + WebView injects the same list
  -> later entitlement refresh does not modify the already-open funnel
```

Existing query/cache capabilities are used, with no new business cache or persisted state and no dependence on the currently selected connection.
A purchase entry must wait for all queries in this round to complete successfully and must not release with partial results. Unconfigured sources are not queried;
a configured source's no_plan is a successful empty result, while an exception/missing snapshot is not an empty list.
Unified state is held by useCodingPlanEntryPlanList, the Provider also guards clicks, and all buttons/menus read the same state.
During querying, entries are disabled and a loading prompt is shown; on query failure, entries present as "Plan query failed, retry", and retry only refreshes data,
without automatically opening the purchase page or reporting an entry. After all succeed, the user must click explicitly again. Account or connection changes immediately invalidate old results,
and old asynchronous responses cannot release a new query round; an already-open funnel does not change with background queries.
Desktop/Web use the same aggregation; continuous/replayable
and remote-host boundaries are unchanged. This fix does not change the official-website reporting protocol and still passes the entry_plan_list string.

Acceptance: when holding both Start Plan + Lite, both entries report the same list; team products are explicitly classified as team;
unsubscribed team items and expired items are excluded; duplicate data is deduplicated; switching entries does not affect the list; App and WebView fields are the same.

### Verification of This Fix

- 16 related unit tests passed, covering cross-family aggregation, unenabled connections, expired filtering, team login switching, and click snapshot freezing.
- Two desktop CPUW-01 / CPUW-03 cases passed; CPUW-01 asserted
  `coding_plan__personal_pro,start_plan__pixcode_v3_start_plan` at the App `net.fetch` boundary and checked that the WebView context was completely consistent.
  The preset Start connection was disabled, proving that purchased but unactivated connections are also counted; the gateway response remained a mock.
- CUA clicked the current development account's personal Pro upgrade entry and, through read-only CDP, checked the WebView context,
  obtaining `coding_plan__personal_pro,coding_plan__team_pro`, including the unclicked team plan.
  This WebView context check is not called successful production gateway receipt.
- `pnpm typecheck`, `pnpm lint`, and `pnpm architecture:check --changed` passed.
- No Windows/Linux or real mobile Web device regression was performed.

### Integrity-Gate Regression Scenarios

During slow responses, settings cards, personal/team purchase banners, the avatar menu, session quota, Start usage, and idle-time purchase entries all cannot open the purchase page.
Failure retry only reads plans and produces no entry event; only a click after all succeed produces one App event with the complete list.
State chain: account/connection change -> loading -> ready or error -> retry -> loading; a confirmed no-plan success also enters ready.
The Provider is the sole entry execution point, adds no wait-for-click queue, and does not automatically replay a user click that was blocked.

Verification results: 231 related unit tests passed; CPUW-01/CPUW-03, two desktop E2E cases, passed.
CPUW-01 suspended the request at the authenticated pricing boundary and confirmed the menu was disabled; after a 503 was returned it showed retry,
and neither before nor after retry success was there an entry event; only a later explicit purchase click produced one complete list at App net.fetch.
It also verified that the WebView injected the same list, refresh did not re-report, and account provider/PixCode purchase-completion refresh worked.
Development logs use UI logger.debug to output `[purchaseTelemetry] Package entrance query status`, without outputting credentials.
No Windows/Linux or real mobile device regression was executed; shared buttons and menus use the same state and Chinese/English copy.

### MR !2508 Suggestion Convergence

- SG-01: when an unpurchased snapshot already exists and single-card login/sync is still pending, Subscribe remains disabled and shows the same spinner as Upgrade; after completion the spinner is removed. Global inventory loading/error copy still takes priority, without changing gate or retry semantics. Desktop and mobile share the component and follow themes and translations.
- SG-02: the entry builder establishes only source, plan status, and funnel ID, with entryPlanList initially empty; after the complete query succeeds, the Provider fills in the unique all-connection snapshot on explicit click. The old list builder that inferred audience from English names and parameters serving only that logic are deleted.
- SG-03: per user confirmation, the existing proactive query is retained; this round changes no query timing or cache.

```text
Single-card sync -> Subscribe disabled + spinner -> sync completes and recovers
Entry context (list to be filled) -> Provider complete snapshot -> App reports + WebView injects
```

Regression: an unpurchased card shows/removes the spinner during/after sync respectively; the entry builder does not infer a list from a card; the Provider freezes the complete snapshot; existing purchase WebView E2E keeps list consistency and no re-reporting on refresh.

Verification this round: 194 related unit tests passed; a desktop no-entitlement account purchase E2E suspended single-card sync at the customerInfo network boundary and confirmed Subscribe's spinner, disabling, recovery, and entry into the purchase page, run ID `desktop-e2e-20260909112055848-p74517-0093597585192353`. CPUW-01 / CPUW-03 also passed; early menu-render waiting/pointer-click problems in the new scenario were fixed and rerun successfully. typecheck, desktop typecheck:e2e, lint (46 pre-existing warnings), and architecture checks passed. Windows/Linux, real mobile devices, and full dual-theme comparison were not executed.
