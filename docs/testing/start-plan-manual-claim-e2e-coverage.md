# Start Plan Manual Retrievation Range

2026-09-08 Todo93 Replace the following history R06/AS07 The automatic transition expected: SPMC-08 Update only hints and read disks remain Star; Click on the specific proposal to save the condition. Unwriteable prompts fail, and then click " Try again " to succeed without refreshing again. Pro run desktop-e2e-20260908-100921-925 Group 4/4; First Round SPMC-02 , the output has not changed. The full evidence and the unexplored boundary are available at Todo93.

> 2026-09-06: Restore static (16d999f6a4) product behaviour by Todo 85, use current Provider Identity and set-up services. History does not confirm the passage of this code by record. The current actual results are recorded in the same way as [Restoration of audit forms](../working-memory/provider-refactor/plan/staging-conflict-restoration-audit.md).

## Official Electron E2E

Documents: `packages/desktop/test/e2e/start-plan-manual-claim-experience.test.ts`. Independent testing of MacBook Pro in accordance with user 's latest requirements HOME Implementation.

| Case                       | Authentication behaviour                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SPMC-01                    | Banner close confirmation can be cancelled; Confirm that the request is closed and not issued                                                                                                                                                                                                                                                                                                  |
| SPMC-09                    | Acquiring failed display "know"; Current activities do not recur; Continuation of the round of follow-up activities                                                                                                                                                                                                                                                                            |
| SPMC-02 / 07 / 11 / BSM-20 | The security verification parameters are submitted with the only claim; (b) To receive the results and share them; (a) The opening of the bullet window is still the subject of questioning; Model Settings only navigation, not switching connections; Manually view the Star, refresh the right to account; Subagent candidate corresponds to the current connection; Start Number Shortcuts |
| SPMC-08                    | The next time it's open, it's back to Banner; Retrieving navigation with model settings; Unknown Provider Navigation is clearly misreported but pages are actionable, subsequent effective navigation is restored, and neither does it change the connection preferences                                                                                                                       |

Test only for security check and clipboard external capability, using local billing/Subscriptions mock; The real Renderer Host service and settings are still active for writing links. Unmodified CSS class or relaxed request matching to cover up the failure; Do not keep the no-product contract-by-class, button size check. Family old mode/selectedKey Confirms that moving to structured content does not re-import Provider Store.

2026-09-07 Todo 88 / R10: Supplement dynamic member management in the accepted access to accounts. Use barance to return lowercases that do not exist in static lists `glm-5.3-flash`, modifys the context window through a real window, and saves to reopen; Will `glm-5-turbo` Drag it to a later stage. Check the disk Personal only to record the model's overlay and sequence and not copy the Account member. Account member ID keeps read-only. This item does not validate a true wind control or billing request.

2026-09-07 Todo 88 / R06_Other Organiser SPMC-08 Finally, add to the current follow-up of the definitive lapse of the Star. First confirm the current permanent connection as Start, then let local billing rock explicitly return unentitled, and update the real account status with a model settings page to trigger a new update; Automatically switch notifications must be seen, disk connection changed to a personal package that is still available, and a page connection should be synchronized to display a personal set. (a) The product link cannot be replaced by a test that directly changes the settings or calls for automatic restoration functions; Unknown/network failure is by mistake covered by a single orientation test.

2026-09-08 / AS07: The same scene leads to isolation HOME The settings directory is not ready for writing, pending a real automatic switch to the failure log, confirming that the permanent connection is still Start, without a successful notification; Click to refresh once you have the permission restored, and the same lapses can be automatically switched. Permissions are restored at finale without changing the real user directory. POSIX Permission failure steps are performed only in nonWindows; Windows maintains a normal failure switch path, and the unrelated failure of the platform to reset the refreshing anomaly is covered by a single test. No new timer retryer may be added.

## Orientation Single Measure

2026-09-08 Todo 89 / W89-01–04: In dynamic model management steps, confirm that there is no physical Provider Recording, then adding and deleting personal models directly through the addition of bullet windows; Pre-recording cannot be sequenced first. The dynamic member edits another model by separating the configuration repository to confirm that View refreshs the input, expired saving errors and drafts. (a) Unopen normal storage; Sort and then add a new model to check that the old order is retained and the successor member does not enter the individual modelIds. Expand the existing scene without adding real model requests.

- Preview/claim/balance All responding. `server_time` (b) Swing milliseconds from seconds; Effective time is still compared with the source of the corresponding interface, not local generatedAt Alternative service end time.
- `effective_at=0` (a) With immediate effect; (a) The future time will be shown to be effective; Keeps the receipt successful when the balance has failed to refresh and uses the known time of the claim.
- Login/reviser/time refresh; Late preview does not cover new requests; Could not close temporary folder:%s
- (b) Two consecutive activities: after closing the first result, the first late benefit renewal shall not cover the time of the second result or be released from the second status earlier; Closing the bullet window does not cancel the completed receipt.
- Copying success/failure only affects the sharing of feedback and does not hide the recipient results and the model settings portal.
- Pending, unknown, without a model and unselected account state; The test must not be based on "immediate experience" to force the Star to search for rights.

## Unequivocally not restored

The "Start using" branch that fixes the status is closed by default. The current initiative to harmonize to "model settings" failed to "know". Do not automatically write the Start connection, do not send the Composer Autoselect module, do not restore the screenshot sharing menu. Real model requests, real security check and system clipboard are not in this group of local mocks E2E The scope of the certificate.

## Todo103 Retention and reconnection scope

Current Contract by Provider Reconstruct and re-establish the final decision of Todo93. The final operating records of the source only support the respective historical versions and do not represent the full mass candidate; For evidence of candidacy, see Todo 103 books. The old auto-activation and guide helper is not the current main recipient path.

### Banner preview polling contract

Manually pick up Banner cannot read the view only once on the Renderer mount. Activity may be reopened on an hourly basis, therefore `ManualClaimPlanBanner` Must be used continuously. `ICodingPlanSubscriptionService.getManualClaimPlanPreviews()`, no second active interface should be added or the Query should sink to desktop Main, relay, Agent runtime.

```text
mount / login state change / visible again
  -> request preview immediately
      |-- plans -> select by priority -> show or update Banner
      |-- [] --------------------------> hide Banner, keep polling
      `-- error -----------------------> keep last successful snapshot

visible Renderer
  -> production: poll every 10 minutes
  -> development / test: poll every 30 seconds

document hidden
  -> stop timer
document visible again
  -> request immediately, then restart the environment-specific interval

claim request active
  -> polling paused; stale in-flight preview must not overwrite claim refresh
claim response settled
  -> preview single-flight immediately refreshes and resumes polling; result pop-ups, balance or provider refreshes must not continue to hold the polling life cycle
```

The round of inquiry must be serialized, timer tick arriving during slow requests skips directly and does not accumulate. The same cycle of failure is recorded only once, and the next one is allowed to be repeated after success. User confirm that Banner is closed and maintains the existing Renderer local disis: the current mounted life cycle stops displaying and quizing; Existing preview without an hourly ID approval, which cannot be relied upon at this stage `planId` I'm guessing that new batches will be made and forced to repeat.

Could not close the window. The user must hide the current Banner after closing the failed bullet window, but continue the query. Could not close temporary folder:%s The non-empty preview does not repeat the display, the first empty result is released and then the activity that re-emerges is allowed.

Page Visibility API Whichever: the desktop window is minimized or the web tab is hidden; Normal application inactivity suspension conditions. This round of inquiry is still in place. desktop/web Share the read-only exposure logic of Renderer, without changing the name of the desktop contact or the user of the cell phone.

Environment determination read Vite build mode and compilation period simultaneously `PIXCODE_ENV`\_Other Organiser `PIXCODE_ENV=production` Use 10 minutes; Vite development or `PIXCODE_ENV=test` Both use 30 seconds. Desktop E2E Use the project book, but must be based on `PIXCODE_ENV=test` Hit 30 seconds.

### E2E Login and secure confirmation of the fixture contract

The official entitlement must be WDIO Starts to save proof torrents `pixcodejwttoken`. Normal E2E The field will be deleted on its own initiative, avoiding making JWT Access to real suite interfaces; But it's a spec's Coding Plan Endpoint fixed pointer shard-owned local mock, and `claimManualPlan` It's coming out. HTTP You'll read that before you ask. JWT. You can't rely on a one-time legacy. `auth_token` Migration: same spec used `reloadSession` The re-establishment of Electron may have resulted in the source being consumed, leading to a direct return of service level 401, which could not prove either that the failure was hit or that the success of the claim header had been submitted.

```text
WDIO startup credential seed
  -> preserve fake pixcodejwttoken for start-plan-manual-claim-experience
  -> Electron reload restores authenticated PixCode session
  -> deterministic verification success
  -> claimManualPlan reads JWT
  -> POST local /api/v1/pixcode-plan/billing/claim
       |-- failure case: mock business code -> failure dialog
       `-- success case: code 0 -> success dialog + one verification header
```

The security clearance double must cover the official version of the current version. SDK Recommend the contract (details are maintained with the official version of the security verification specifications). SPMC-02 The failure should be accompanied by the output of the mock review ledger security check phase, clearly distinguishing between undispatched claim, business failure and successful file drift. Use the account program to start the connection with the spec `providerFamilyConnectionSelections["account-provider"]` Structured selection (e.g., `{ kind: "individual-coding-plan" }`); Do Not Seed Old mode/selectedKey. Compare this selection before and after opening the model settings to avoid miscalculating the historical migration as taking the navigational writing.

### Feature relationships

| Rank           | From                    | Semantic edge          | To                                     | Why inspect it                                                                                  | Evidence                                                       |
| -------------- | ----------------------- | ---------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| must-inspect   | Manual claim Banner     | claims through         | Coding Plan Subscription Service       | Obtaining business facts and error code source                                                  | `ManualClaimPlanBanner.tsx`,`codingPlanSubscriptionService.ts` |
| excluded       | retained Start using    | no production entry    | Setting Service                        | (a) Do not write a connection upon receipt; Keep only historical track and not restore the path | Currently, ManualClaimPlanBanner                               |
| excluded       | one-shot guide          | no claim trigger       | Composer                               | Current recipient does not trigger automatic model selection, does not restore source fallback  | Current recipient DOM Test                                     |
| should-inspect | result sharing          | uses                   | Platform screenshot + Clipboard        | Failure only feedback, no reversal of receipt                                                   | `ManualClaimPlanResultDialog.tsx`                              |
| conditional    | Start Plan selection    | uses provider registry | local/remote workspace runtime         | We're not changing this time. registry/remote Sync Semantics                                    | `manual-model-switch-resolution-chain.md`                      |
| invariant-only | claim UI                | must not change        | desktop continuous / mobile replayable | No taskstream, snapshot or replay changes                                                       | Current diff None realtime/protocol Documentation              |
| evidence-only  | focused component tests | covers                 | pure logic and rendered branches       | It's evidence. It's not a substitute for cross-components. E2E                                  | `packages/ui/test/manualClaimPlan*.test.ts`                    |

### Must-preserve invariants

| Invariant                                                   | Proof needed                                                                                                                                  |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| I'm just saying, preview, exposure, no-activated package.   | In the first ledger, preview can be distinguished from claim; Closing process clim to 0                                                       |
| The claim access is irreversible.                           | entitlement/provider Keep Dialog and operation successful when any refreshing failed                                                          |
| Fetch not triggerside                                       | After Modeling requestId No more, no change in the permanent connection.                                                                      |
| Do not select a user for the first candidate                | The current results are only navigational; Candidates/options provided by Unified View                                                        |
| UI Compatible Subjects, Languages, & Zoom                   | PixCode Light/PixCode Dark, Chinese/English copy, 480px Dialog DOM/Visual evidence                                                            |
| Hero, resource segregation.                                 | Iframe `allow-scripts`; Initialise Message Verifying source/instanceId; Resources ready E2E                                                   |
| Model Settings Guide only for navigation                    | Close the result window and locate it after clicking on the inside entrance. `modelProvider`; Settings Connection Selection remains unchanged |
| Non-proliferation to remote-controlled semantic restoration | None `clientMode`,`deliveryKind`, snapshot, queue, owner/lease Changes                                                                        |

### Codegraph evidence and drift

The current environment does not provide a codegraph query portal, so the exact search is done with symbol caller depth-2 Authentication:

| Seed                                                | Direct caller / key path                      | Depth | Interpretation                                |
| --------------------------------------------------- | --------------------------------------------- | ----- | --------------------------------------------- |
| `ManualClaimPlanBanner`                             | `WorkspaceSidebar`                            | 1     | The only way in.                              |
| `requestManualClaimPlanModelGuide`                  | ManualClaimPlanBanner is currently not called | 1     | Dormant helper, not the current pick-up link. |
| `resolveManualClaimPlanModelSelection`              | Still in Composer                             | 1     | Not triggered by a merger to collect back     |
| `shouldDismissContextQuotaResetOpportunityReminder` | `ChatContextUsage`                            | 1     | Quarter Tooltip External Click Semantic       |

Graph drift: Current functional chart only states `capability.plan-entitlements`,`service.plan-entitlements` And quantity surface, the source used to supplement the manual receipt of the guiide relationship; Todo103 only retains the actual receipt/upload/navigation boundary and does not write the cancelled paragraph line line effect as a current fact.

## Boundary Decisions

| Boundary                 | Decision                | Includes                                                                                              | Excludes / prunes                                     | Source                                                         |
| ------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| Recipient main path      | accepted                | Preview, confirmation, security verification, claim, access, parallel refreshing, modeling navigation | Real inventory and real security verification         | feature spec                                                   |
| Failed to collect        | accepted                | Stable business code representative + generic/Secured tests                                           | Every business code is independent. E2E               | Same value Dialog/mapper No further links.                     |
| Share                    | accepted                | Accessible, directly copying text, feedback on success and failure                                    | Real System Clipboard Permission Matrix               | Clipboard border is covered by foused compont tests            |
| Model selection          | excluded from claim     | Modeling navigation does not change long-term connection, does not trigger guide                      | First retreat/auto-selection model/real model request | Current manual selection with special coverage                 |
| Theme/language           | accepted representative | PixCode Light Chinese + PixCode Dark English                                                          | All themes x language xview                           | Theme and locale are active presentation axis                  |
| remote/mobile            | pruned                  | Share React Pure Functions/Partner Single Measure                                                     | Independent Agent, replayable snapshot                | Fetch not own                                                  |
| Context reminder         | accepted focused        | trigger/reminder/outside Category 3 target                                                            | And claim to be calculus                              | Independent UI State of Neighborhood, no shared business owner |
| Banner preview interview | accepted                | Seoul, 10. m/30s Cycle, Visibility Recovery, Serial Separation with Status result                     | New interface, hour batch extrapolation, cross-window | Readderer read-only, no new business owner                     |

## Accepted Cases

| Case ID | Setup                                                                                                                    | Action                                                                                   | Assertions                                                                                                                                                                                                                                      | Evidence layers                           | Status                                    |
| ------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| SPMC-01 | %1%1%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%2%1%2%1%2%1%1%1%1%2%1%2%1%1%1%1%1%1%1%1%1%1%%1% | Open close confirmation, close anyway                                                    | Cancel keep Banner; Close hide; claim ledger is 0                                                                                                                                                                                               | Desktop DOM + mock ledger                 | formal E2E, is now positive and passed    |
| SPMC-02 | preview, fake JWT, secure verification of access, claim curent                                                           | claim Check results Dialog Model settings                                                | New title; Description without link; Model settings are shared alongside reproduction; Direct copying of the file; Do not modify settings; I'm just gonna have to do it once.                                                                   | Desktop DOM + mock ledger + settings      | formal E2E, is now positive and passed    |
| SPMC-03 | Official version security clearance upgrades over time                                                                   | —                                                                                        | Only the official version is applicable; Claim maintenance with official version of the security verification specifications                                                                                                                    | focused runtime unit                      | Covered.                                  |
| SPMC-04 | claim returned failed                                                                                                    | CLAim, confirm failure Dialog                                                            | None Ticket/Sharing/upholstering; Stabilizing Localization Error                                                                                                                                                                                | component unit                            | covered                                   |
| SPMC-05 | Received successful candidate                                                                                            | Open Model Settings                                                                      | Current only navigation, not automatically writing connection, not requesting guide; Source Autoselect module will not be restored                                                                                                              | component DOM + Settings E2E              | superseded by current navigation contract |
| SPMC-06 | Context reminder visible                                                                                                 | Click Trigger, Reminder, outside                                                         | Keep the first two, outside Dismiss                                                                                                                                                                                                             | focused unit/component                    | covered                                   |
| SPMC-07 | There are also new scheduling entitlements for the first effective barrel and the last point.                            | Open Model Settings Service-end tags new barrel ready Click to refresh interest          | The old package does not show refreshing buttons; The new package shows outline bill; Click to request barance, new buckets appear and the buttons disappear                                                                                    | Desktop DOM + local HTTP mock ledger      | formal E2E, is now positive and passed    |
| SPMC-08 | Current period received, preview returned empty                                                                          | mock Opens the next pick-up period and waits for test environment 30 seconds for inquiry | Increase in the number of preview requests; No, no, no, no, no. Banner Autorecover                                                                                                                                                              | Desktop DOM + local HTTP mock ledger      | formal E2E, is now positive and passed    |
| SPMC-09 | preview, fake JWT, secure verification of access, failed return business                                                 | Close failed Dialog Current period continues to be empty Follow-up round                 | (a) The claim with the safe validation of the header happens to be added once; Current Banner hides; (a) The rotation does not stop; (a) No repetition of the same round; Recover next round after slot with timer single measurement precision | component timer + Desktop DOM mock ledger | formal E2E, is now positive and passed    |
| SPMC-10 | claim returns entry time and service time                                                                                | Client clock offset and collect, while allowing the barance to return conflict schedule  | The window is only used for the same claim. `entitlements[].effective_at` and `server_time` (a) Judgement; Balance does not cover bullet windows, and does not return when fields are missing `starts_at`                                       | service mapper + component unit + E2E     | covered                                   |
| SPMC-11 | claim succeeded and result window kept open                                                                              | Provider refreshing pending, advance a test round                                        | Preview is still required for 30 seconds; As a result, windows and rear-up refreshing are not held for the interview life cycle                                                                                                                 | component timer + Desktop mock ledger     | covered                                   |

## Pruning Decisions

| Decision ID | Pruned combinations                                                        | Guard/invariant                                                               | Representative coverage                      |
| ----------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------- |
| SPMC-P01    | 2 themes × 2 locales × desktop/mobile × success/failure                    | Business owner and presentation axle                                          | SPMC-02 + focused i18n/theme DOM assertions  |
| SPMC-P02    | All claires, error code, each one of them, Desktop.                        | Mapper is the same as failed Dialog, except for the difference id             | mapper table unit + SPMC-04                  |
| SPMC-P03    | Real third-party security verification services silent/interactive Network | Third party unstable and inaccessible, CI                                     | deterministic callback unit SPMC-03          |
| SPMC-P04    | Current Blasting Window and Real Model Request                             | Current UI only navigation model settings, do not restore automatic switching | Receivable DOM + Existing model-switch suite |

## Historical sources

### Branch-diff coverage

Coverage of audit use `ebae2814f5...HEAD` Get all the current branch production source files together and then `ebae2814f5` Add/modify rows to the current working tree as candidates; Statistics only Finnish Forest V8 Report `getLineCoverage()` Considers it an enforceable line. Disktop Reader is different instrumentation/source-map Particle size, cannot be directly merged with status id, so save alone as evidence of a cross-process. Translation data, tests and documents do not enter the denominator.

| Production source                          | Covered executable changed lines |
| ------------------------------------------ | -------------------------------: |
| `modelProviderService.ts`                  |                            6 / 6 |
| `contextQuotaResetOpportunityReminder.tsx` |                            5 / 5 |
| `contextUsage.tsx`                         |                            8 / 8 |
| `ManualClaimPlanBanner.tsx`                |                          10 / 10 |
| `ManualClaimPlanResultActions.tsx`         |                            8 / 8 |
| `ManualClaimPlanResultDialog.tsx`          |                            5 / 7 |
| `manualClaimPlanModelGuideStore.ts`        |                            4 / 4 |
| `manualClaimPlanModelSelection.ts`         |                          16 / 16 |
| Official version security check            |                          29 / 30 |
| `SessionPane.tsx`                          |                          17 / 17 |
| `V4ComposerToolbar.tsx`                    |                          10 / 11 |
| **Total**                                  |            **118 / 122(96.72%)** |

Uncovered 4 rows are only in the error rejection line for sharing failed feedback, secure validation of digitate and a Composer Guide condition; The corresponding user behaviour is verified by the competent user code, security verification and mobile V4 Company action, respectively, without prejudice to the 95 per cent line coverage threshold.

### Executed suites

- Focused unit/component:10 files, 346 tests all adopted; Extra Include Selfed Start Plan This post is part of our special coverage Global Voices 2011.
- Desktop E2E(coverage mode):`desktop-e2e-20260827-130252-862`, SPMC-01/02 In total, 2 cases, with a 100 per cent first and final pass rate, no flaky, no infra justice.
- Final to be submitted mock/spec Rerun:`desktop-e2e-20260827-131853-472`2/2 adopted.
- Formal path reruns: `desktop-e2e-20260827133422383-p95897-2b91245a0ba1a93d` 2, 2/2 adopted; Not set manual-review Switches.
- Rerun of scheduled rights: `desktop-e2e-20260901090249947-p23514-f2968f04d3e97519`, SPMC-01 and SPMC-02/07 A total of 2/2 were adopted; Validate old bucket retention, refresh buttons, refreshed `billing/balance` Request and new barrel display.
- Share access and side operation layout rerun: `desktop-e2e-20260901092627117-p53937-fef63e3aa58c22a3` 2, 2/2 adopted; Validate share access is visible and shares are as high as start buttons.
- Get the documents and double-dimension recovery: `desktop-e2e-20260902-113435-283`4/4 adopted; SPMC-09 and SPMC-02 Add a valid new security checker to the token header/success clim, excluding login 401 or security check error pass.
- E2E Coverage products: `packages/desktop/.e2e-artifacts/desktop-e2e-20260827-130252-862/coverage/`; Case Report: Same as Run Directory `summary.md`.

## E2E Handoff

- Formal spec:`packages/desktop/test/e2e/start-plan-manual-claim-experience.test.ts`
- Lock fixure: Extension Plan shard-owned Local server, add manual-claim Scenario and request ledger; Do not access the real backend.
- Provider fixture: not required; Case does not send model prompt.
- File-system fixture: quarantine E2E HOME I'm not sure if I'm going to be able to do this.
- Timing:`fast-text`; Security check time upgrade only fake-timer unit authentication.
- Coverage: Settings when running a spec `PIXCODE_E2E_COVERAGE=1`, save the Renderer Istanbul report; The strict branch differential line coverage is used to report audits using closed V8 to avoid mixing different status ids.
- Promotion: 2026-08-27 is manually confirmed and transferred to the official path; It's... auth/config/UI Case continuing local Coding without relying on provider play fixture Plan mock.

# 2026-09-10 Migration description

2026-09-12 Update: User-Recognition Marketing E2E Turning to the current formal path `ui-shell/marketing/marketing-touch-delivery.test.ts`,`ui-shell/marketing/marketing-touch-entitlement.test.ts`,`ui-shell/marketing/marketing-touch-anonymous.test.ts`. Below is a description of how the migration history was retained, with the most recent evidence of implementation. `marketing-touch-e2e-implementation.md`.

The following is the old version of this paper: Banner/preview The process has a history of covering the record and no longer serves as the current Sidebar contract. Current syntax and MTC I'll see you at the receiving and inspection matrix. `docs/marketing-touch-client.md`.

Old `start-plan-manual-claim-experience.test.ts` Disassembled as `ui-shell/manual-review/pending/marketing-touch-delivery.test.ts` and `marketing-touch-entitlement.test.ts`: Remove locally closed confirmations, claim result generation sharing buttons, preview 30 seconds re-emergence, etc. of retired behaviour; Keep Truth Banner/to receive/report and neighbouring interests updated, Start/Individual/Subagent Select the connection. The new path is maintained without manual confirmation and is not automatically promoted to the official suite. The old Banner component and the exclusive single measurement have been deleted; Hero's independent test continues.
