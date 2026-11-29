# Enterprise Coding Plan Integration

## Scope

The account provider Coding Plan purchase panel on the Settings page supports switching between `Personal / Team`. The Personal page continues to use the personal Coding Plan new purchase panel state machine; the Team page reuses the same popup panel, chaining the enterprise plan purchase loop through `planSelect -> billingCycleSelect -> paymentConfirm -> payment -> success`, and no longer opens the old secondary confirmation dialog and QR code dialog.

## Enterprise Page Rules

- Product source:
  - The `planSelect` team list only shows basic plan cards, reading public pricing: `GET /campaign/partner/enterprise/pricing`
  - The `billingCycleSelect` plan configuration enters the purchase flow and re-reads authenticated pricing for the same `tier`: `GET /subscription/enterprise/v2/pricing`
  - Plan configuration has no public API fallback; when authenticated pricing fails, show a loading/error state and do not reuse public data from the list page.
- Product tiers are shown as returned by the API; the frontend does not limit the visible range of `LITE` / `PRO` / `MAX`.
- `subscribePeriod` continues to map to monthly, quarterly, and yearly groups; quarterly may be shown when the API returns it, but the UI does not proactively create a quarterly entry.
- `subscribeMode` is shown as the purchase method:
  - `CONTINUOUS`: continuous monthly / continuous yearly
  - `ONE_TIME`: monthly purchase
- Single-payment yearly purchase products are no longer sold; the frontend must filter out `ONE_TIME + YEARLY`, and even if the API still returns them, do not show them and do not allow selection.
- The purchase method switch on the right side of the enterprise page is deduplicated by `subscribeMode + subscribePeriod`, and button copy uses only the `purchaseMethodName` issued by the API; the display order is fixed as continuous monthly, continuous yearly, monthly purchase. At desktop width the three options are laid out horizontally; on narrow screens they wrap adaptively.
- The plan configuration layout is fixed as: plan seats, service method, balance deduction, continue to payment; when neither bonus funds nor cash balance has available data or neither is selectable, do not show the balance deduction area.
- Plan seats show in combined form the Team Standard / Team Advanced selected in step 1, the API price, and the seat count; the left side shows the plan name and per-seat monthly price, and the right side shows a seat-count stepper input with an input border, with the seat input using a corner radius one size smaller than the plan card. The configuration page no longer provides plan switching; the user must return to step 1 to change plans. Do not show locally hard-coded benefit descriptions.
- The seat count range is `2~10000`, default `2`. The seat input allows manual entry and does not intercept immediately during input; validate after blur: below the minimum returns to `2`, above the maximum returns to `10000`, and empty or non-numeric values fall back to the previous valid value.
- Service methods are shown by `subscribeMode + subscribePeriod` as continuous monthly, continuous yearly, monthly purchase; when yearly payment has a renewal discount, show a discount badge.
- The `ONE_TIME + MONTHLY` purchase duration is always shown on the right of the same row as the "Monthly Purchase" tab, using a small ghost dropdown, and must be shown even when monthly purchase is not currently selected. Only `1 / 3 / 6 / 12` months are allowed, default `1`. The dropdown trigger shows only the current month; when the user changes the month while monthly purchase is not selected, monthly purchase should be selected at the same time, and the selected `duration` should participate in trial calculation and ordering. Do not allow the user to manually enter arbitrary months, and do not show a separate purchase duration control below the service method options. The 12-month 10% discount campaign has not launched yet; do not currently show the 10% discount badge in the menu and title, and enable it after the campaign launches.
- The auto-renewal authorization copy on the right of the service method is shown only when `CONTINUOUS` continuous subscription is selected; it is not shown when `ONE_TIME` monthly purchase is selected.
- The plan configuration page reads `GET /subscription/enterprise/v2/balance` and allows the user to choose whether to use bonus funds and cash balance for deduction. The frontend passes the selected available amount to the trial calculation API, and the actual deduction is based on the `giveDeductAmount` and `balanceDeductAmount` returned by the trial calculation. When both bonus funds and cash balance are unavailable, clear the selected deduction state to avoid carrying the old deduction selection into trial calculation or ordering after the panel is hidden.
- The "Top Up" next to cash balance navigates to the account provider top-up center: `https://account-provider.cn/finance-center/finance/pay`.
- The continue-to-payment area uses a square-cornered sticky-bottom container wrapping the configuration summary and the continue-to-payment button. When sticky and floating, show a divider at the top; when scrolled to the bottom back to its natural position, hide the divider. The container always uses a vertical structure: the configuration summary and price on top, and a full-width continue-to-payment button below, to ensure the amount and button have stable tap targets on both desktop and narrow screens. The left side of the summary is shown as "Plan · Service Method · Seats · One-time Purchase Duration", for example "Team Standard · Monthly Purchase · 2 seats · 1 month", using normal body text color; the amount on the right side of the summary uses the plan card price format, with the amount shown large and the currency and "from" following small, preferring the `thirdPayAmount` returned by the trial calculation. During trial calculation show "Calculating"; when there is no trial calculation result, use the current product unit price by seats and duration to compute a placeholder price.
- The confirm payment page style aligns with the personal confirm payment page, arranged vertically as "amount card, agreement checkbox, continue-to-payment button", with the agreement checkbox area using the same `px-3` inset on left and right as the personal page, and the button not separately stuck to the bottom; Team shows only fixed content. The top of the amount card shows the purchased plan, i.e., the Team Standard / Team Advanced selected in step 1; the amount detail order is fixed as seat count, service method, order original price, discount, divider, actual amount paid; order original price takes `totalOriginalAmount`, discount takes `totalOriginalAmount - totalPayAmount`, actual amount paid takes `thirdPayAmount`, and the amount format of the actual amount paid aligns with the plan list card price format. Before payment, the "Team Plan Purchase Agreement" must be checked; the agreement link is `https://docs.anthropic.com/cn/terms/subscription-agreement-team`.
- The payment success page uses the same summary card style for Personal and Team. Personal shows plan, service method, service period, actual amount paid, and status; Team shows plan, seat count, service method, service period, actual amount paid, and status. For Team one-time purchases, the service period is shown as "quantity + period unit", for example `3 months`; for continuous subscriptions it is shown as "auto-renews each period". The payment amount takes the actual third-party payment amount from the payment confirmation context, with format consistent with the plan card amount.
- When a Team plan list item is clicked for selection, pending orders must be queried first. When there is no pending order, enter plan configuration normally; when there is a pending order, show a dialog prompting "You have an unpaid order. Continue?", offering "Cancel Order" and "Continue Payment". "Cancel Order" calls the cancel API and then enters the plan configuration the user just clicked; "Continue Payment" goes directly to the confirm payment page, where the confirm page shows the product, seats, and amount corresponding to the pending order, and finally calls the continue payment API to obtain the QR code, without re-creating an order.
- After a Team order is created and enters the payment page, if the user returns to the confirm payment page and then clicks back to plan configuration, the pending order prompt must pop up; silent return to the configuration page is not allowed. When the user chooses "Cancel Order", call `POST /subscription/enterprise/v2/order/{orderNo}/cancel`; after successful cancellation, clear this order recovery state and return to plan configuration; when the user chooses "Continue Payment", stay on the confirm payment page, and the next continue payment reuses this already-created order to call the continue payment API, without creating a new order.

## Purchase Loop

The enterprise purchase default seat count is `2`, and the `ONE_TIME` default purchase duration is `1`. The plan configuration page by default does not use balance/bonus deduction; after the user enables deduction, trial calculation and ordering pass the corresponding `giveAmount` and `balanceDeductAmount`.

Purchase flow:

1. When selecting a plan from the team plan list, first call `GET /subscription/enterprise/v2/orders/pending` to query pending orders.
2. When there is no pending order, enter plan configuration and call `GET /subscription/enterprise/v2/balance` to read bonus funds and cash balance.
3. `POST /subscription/enterprise/v2/order/calculate` for trial calculation.
4. After user confirmation, `POST /subscription/enterprise/v2/order` to place the order.
5. Ordering passes back as-is the `totalOriginalAmount`, `totalPayAmount`, and `thirdPayAmount` returned by the trial calculation, and passes the `giveAmount` and `balanceDeductAmount` used this time.
6. When there is a pending order, show the prompt dialog; if the user chooses "Cancel Order", call `POST /subscription/enterprise/v2/order/{orderNo}/cancel` and then enter plan configuration.
7. If the user chooses "Continue Payment", go directly to the confirm payment page based on the pending order's `productId` and `seatCount`; after confirmation, call `POST /subscription/enterprise/v2/order/{orderNo}/pay`, whose response structure is consistent with order creation.
8. After a newly created order enters the payment page, returning to the confirm payment page and then clicking back to plan configuration pops up the prompt; cancelling the order returns to plan configuration, while continuing payment stays on the confirm page and reuses this already-created order.
9. The payment QR code content prefers `payUrl`; `alipayJumpSchema` is only fallback content for direct Alipay jump on mobile, and is not the first choice for PC QR scanning.
10. `GET /subscription/enterprise/v2/order/{orderNo}/status` polls payment status.
11. `SUCCESS` is treated as payment success; `FAIL`, `CLOSED`, `CANCELLED` are treated as failure or closed.
12. After success, refresh enterprise pricing and the personal Coding Plan entitlement snapshot.

## Purchase Tracking Amounts

Team purchase `purchase_pay_ck` and `purchase_result` use the same trial calculation amount snapshot.
The snapshot preserves all Amount semantics returned by `order/calculate`:

- `totalOriginalAmount` takes `totalOriginalAmount`.
- `campaignDiscountAmount` takes `campaignDiscountAmount`.
- `totalPayAmount` takes `totalPayAmount`.
- `giveAmount` takes `giveDeductAmount`.
- `cashAmount` takes `balanceDeductAmount`.
- `thirdPartyAmount` takes `thirdPayAmount`.
- The team API does not provide `refundAmount` / `residualAmount`; both are reported as empty strings.

The order status response for payment success does not return amounts; result tracking must reuse the snapshot frozen before payment,
and must not re-run trial calculation after success. Historical pending orders can only confirm `pendingOrder.amount`; record it as
`thirdPartyAmount`, and keep other unconfirmable amount fields as empty strings.

## Not Included Yet

The first version does not implement cancel renewal, resume renewal, renewal, a full pending order list page, or enterprise member seat management, and does not support manually entering balance or bonus deduction amounts. The team purchase entry only handles interception, cancellation, and continue-payment recovery for a single pending order.
