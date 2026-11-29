# Activity display controller contract

`createMarketingTouchController` is a synchronization factory. Each controller has its own banner/dialog, generation, resources to be displayed, and action status. Query, preparation, reporting, execution and refresh are injected by the caller; the UI observes the same store and does not save the confirmed activity list.

```text
User action → Close the current display and invalidate the old query → Execute the action → Asynchronous reporting confirm
                                              └─Receive successfully → Refresh qualifications
```

External links, navigation and copying do not change qualifications and are not refreshed immediately to avoid re-querying and opening old activities before asynchronous confirm. It can still be displayed when served again on the server in the future. dispose voids the unfinished query and releases resources. Old receipts cannot reopen the pop-up window.

The current E2E entry is `packages/desktop/test/e2e/ui-shell/marketing/marketing-touch-delivery.test.ts`. The original App single test has been retired, and its controller race assertions are no longer counted for coverage. This registration retains the original entrance and dependent directions.
