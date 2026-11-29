# Todo 86: Provider refresh responsibilities and wait for semantics closure (draft)

> State: pending discussion, not authorized to be implemented. 2026-09-06 side session record. 2026-09-09 Archive: Complete previously untracked history drafts, without the cost of rounds of implementation authorization or new debts. The following is a snapshot of the investigation of 09 - 06; local repairs and investigations have been carried out on Todo 99 / 100; the extension of the investigation direction of the Todo 101, which will be reviewed in the future when the discussion is resumed. This time, it's just the disc, and the confirm program is discussed; the restorework of Todo 85 is not interrupted, and the execution record is not changed.

## Problems and verified facts

The success is currently being called `providerSettingsService.refresh()` by the activity page. The entry point not only refreshes Account Source, but also forces refreshremote Built-in, which then explicitly requests Registry to recalculate. At the same time, the Registry has changed the subscription account Source / Config Source. There are therefore two ways to drive downstream; whether to produce a repeated calculation depends on the schedule, and it cannot be directly identified as having been calculated twice each time.

Current `claimManualPlan()` itself only requested to get the interface and return the result, without notifying Account Source. You can't just delete page calls and miss the accountpdate you received.

Currentdiscovery's production calls for the entry point:

- The first is the success of `ManualClaimPlanBanner.tsx`.
- After login, start accountplanquery when restore: `oauthProviderFamilySelectionRefresh.ts`.
- Root public refresh: `useRootProviderStateRefresh.ts`, used for logging in, restore to start, log out and partial login bootcheck.
- The purchase was completed: `CodingPlanUpgradeDialog.tsx`.
- The following is the list of the settings page manually refresh: `useModelProviders.ts`.

The service chain is located in `packages/provider/src/facades.ts`, `packages/services/src/model-provider/providerRuntime.ts`, `packages/provider/src/account-provider-service.ts`, `packages/provider/src/registry-service.ts`. The most recent search is not replaced by the list of previously re-verified call points and the code that has been modified in parallel.

## The principles of the trend and the specific agenda are to be confirmed

```text
Get it / purchase / Account changes such as login -> Notice Account Source Get the latest facts
configurationsave                  -> Config Source update
                                 |
                                 v
                         Source Release of consistent new snapshot
                                 |
                                 v
                         Unified subscription driven Provider Recalculation
                                 |
                                 v
                         Settings / Selection View update
```

Business notifications should be organized in appropriate service/depend on the injection of border closures. The UI does not directly access Account Source specifically, does not restore the old Provider Store; does not require each page to refresh Source and Registry simultaneously.

Most calls require only a reliable trigger update, not waiting for downstream; a few calls do require the latest View, and must be identified separately.

## Tomorrow's focus

### 1. Settings page manual refresh whether or not it is still needed

The button is not reserved or deleted. The response mode only communicates changes that the client has already discovered, not changes to the discovery service end automatically. Check whether remote acquisition/purchase, time expiration, temporary failurerestore, remote Built-in release, existing events, queries and reconnection are covered.

If automatic updates are reliable enough, manually cancel entry points; if there is still a clear use scenario, indicate which sources users refresh. Even if it is retained, it should not be the second downstream computing chain.

### 2. What calls need to wait and how to wait

The entry point is sorted by trigger, wait for Source, wait for derivative View. Focus on planselection after checklogin, get the resultquery, and read View logic immediately after any `await refresh()`.

```text
Source Finished updates -> Release changes -> Downstream computation completed -> The latest View Read it
       ^                           ^
  The two ends are not the same time.
```

If you really need an updated View, study repeating the existing revision/snapshot mechanism to wait for the response state to be applied, rather than additional recalculation or sleep. You can't take the old view when it's a new result, and you can't just wait for the next event: if the refreshresult doesn't change, it may not happen, and you should confirm immediately that the result has met the requirements. How to end concurrencyupdate, failure, and destruction while waiting for a check, without introducing a new and complex waiting framework.

### 3. To obtain a right-interest query, you need to rely on the Provider for full refresh

The rights query for fixed staging is parallel to the Provider refresh; the currentquery sequence follows the Provider full refresh. The checkaccountaccess identity is actually dependent on, avoiding unrelated Built-in refresh failure blocking the time of performance display. The right boundaries of credential, account identity or the right to benefit cannot be overridden in parallel.

Acquisition/purchasesuccess is a service-side fact, not a subsequent refresh failure.

### 4. Interface and existing closures

Determine whether `Settings.refresh()` is deleted, constricted or converted to a request source refresh and can wait for the result; review whether the saveentry point, startup initialization, remote provisioning recalculation/waiting functions have the same problems, but do not rewrite this draft as a remote sync extension.

## Borders and subsequent verification with existing work

- Todo 83 / 85 is responsible for restoring correct account and receivable behaviour; this draft discusses the responsibility of refresh, not overturning the confirmed product status and architecture.
- Activity preview to prevent outdated response coverage, login changes to retrieve queries, and queries to be kept under the activity UI request management; not to be confused with Account Overlay update.
- There is no persistence structure change or data migration requirement, no new double account state.
- After confirm, the program is distinguished by a test: account changes trigger downstream, unable to obtain Built-in browsing, no changes will not wait permanently, processes that require new View will not read the old results, delayed failure will not be rewritten to obtain success. Interaction with the MacBook Air verify again on schedule; not by calling times or performing a detailed stacking test.
- This time, no code modification, test or submission was performed; the above is the investigation of facts and the direction of decision, not the completion of the declaration.
