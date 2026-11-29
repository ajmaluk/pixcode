# Desktop Coding Plan Upgrade Availability E2E

Date: 2026-07-03

## Overwrite Target

Simulate account profile login without a person coding Plan User enters from the upgrade entry of the Settings Page or Sidebar Header menu when the user has an interest `Upgrade Coding Plan` Purchase the page. Personal package data from local E2E fixture server, do not access real process/ PixCode Backend.

The account number kit provides deconstructable personal items and supporting documentation for the project; The subscription list is empty, and the rights interface returns explicitly without a package. Unentitled items cannot be simulated by empty list, otherwise the account status will turn into a query failure rather than a log-in, unopened.

Mixed suit can reuse the mock origin identified before the build, but each workingr must reset the scene and the marketing switch in a visible way. Only `marketing-touch-*` {\cHFFFFFF}{\cH00FF00} worker-enabled marketing fixure; Buys an example of an air drop and cannot inherit the Popup, Banner or hang-up of the previous example. Use the new fixture status when restarting the marketing.

```text
worker spec -> reset(scenario, marketingTouch) -> same mock origin
  Purchasing use case: Empty delivery Marketing use case: New delivery status
```

## Case: All personal packages sold out.

| Fields       | Contents                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------- |
| Spec         | `packages/desktop/test/e2e/coding-plan/upgrade/coding-plan-upgrade-personal-sold-out.test.ts` |
| Data Sources | `account provider Coding Plan E2E mock server`                                                |
| Status       | verified                                                                                      |

### Setup

1. E2E Segregation HOME Writes only the account documentation OAuth to indicate that the account number is login, without any other account family.
2. Writing account program Plan Provider, keep unopened.
3. Will `PIXCODE_TEST_BASE_URL` and `BIGMODEL_TEST_API_BASE_URL` Point to local mockserver.
4. `client/configs` returns an account policyr personal Lite / Pro / Max static package.
5. `pay/batch-preview` Returns the same personal package, each SKU `soldOut=true`.

### Action

1. Opens the default workspace.
2. Opens the set model supplier partition, by sharing Provider ID enters the account program.
3. Waiting for the subscriber entrance to click to confirm that the purchase of webview has not yet been opened and then click for the subscriber entrance.

The brand entrance is no longer available. API Key connection mode, replaces the deleted mode to create sync waiting. Subscription button loading and disableing during sync by `packages/ui/test/modelProviderCodingPlan.test.ts` (b) The corresponding single-check reservation; Here. E2E Could not close temporary folder:%s

### Assert

- Current Subscriptions Open Visible Coding Plan Webview, with product window control.
- Local purchase page fixture displays "Sold out" or "Sold out".
- The real outside buying station. SKU Button Disable and Periodic Selection does not belong to this local HTML The authentication range for fixture.

## Case: Account programmer personal suite system is busy

| Fields       | Contents                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Spec         | `packages/desktop/test/e2e/coding-plan/upgrade/coding-plan-upgrade-personal-system-busy.test.ts` |
| Data Sources | `account provider Coding Plan E2E mock server`                                                   |
| Status       | verified                                                                                         |

### Setup

1. E2E Segregation HOME Writes an account certificate from OAuth that the account number is login.
2. Writing account program Plan Provider, keep unopened.
3. `client/configs` Returns a static personal package to ensure that the page is available to display the card.
4. `pay/batch-preview` Return business failed and is classified as service `coding_plan_system_busy`.

### Action

1. Opens the default workspace.
2. Click the account header menu for sidebar footer.
3. Click `Upgrade Coding Plan` The entrance opens the purchase page.

### Assert

- Pages still display static personal menu cards instead of blank or unlimited leveling.
- Lite / Pro / Max Personal Suite Button Exclusive Text: Chinese Subscription to Busy, English `System busy'.
- These buttons are in disabled state and cannot enter the periodic selection page.

## Non-covered items

- Do not cover real payments, 2D code, Stripe / PayPal or team package orders.
- Do Not Cover Cellular `/remote` Replayable links; This case only validates the desktop local sidebar upgrade entry and purchase page UI.
- Do not verify a real online inventory or real account profiler account entitlement to avoid a fixed return to the effect of an online state.

## Validation Command

The local mark origin of the upgraded page writes the construction product of the Renderer. Regularly constructed to create a new run-run, cannot reset last run-off `PIXCODE_E2E_SKIP_BUILD=1` The product, otherwise Webview will access the closed old port.

- `pnpm --filter @pixcode/desktop typecheck:e2e`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test:e2e -- --spec ./test/e2e/coding-plan/upgrade/coding-plan-upgrade-personal-sold-out.test.ts`
- `pnpm test:e2e -- --spec ./test/e2e/coding-plan/upgrade/coding-plan-upgrade-personal-system-busy.test.ts`
