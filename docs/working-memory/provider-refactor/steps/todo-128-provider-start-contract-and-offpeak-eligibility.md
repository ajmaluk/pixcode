# Todo 128: Provider to start a contract with the right to refresh at the time of purchase

> State:**local implementation and review Passed, laboratory acceptance is expected to be completed\*\*** 2026-09-11 has a unified boot/read contract and a refresh when you click; not to equate browser controlled serviceverify with actual airplan acceptance.
>
> Scope: Provider lifecycle interface, return value consumption point, and refresh and currency control of the task qualification check when running.
>
> The following is a list of the most commonly used names for the name of the country: Delete, rename, or reorganize the owner of the unresolved outer edges of Todo Inaenable Todo 11; do not implement the Online Download and Account/Built-in alignment scheme for Todo 127. [The first edition of Todo 11 Runtime combines the boundary drafts with the latest edition of the project.](./todo-11-provider-runtime-composition-boundary-cleanup.md) [The first is the video game, titled Todo 127.](./todo-127-builtin-online-release.md)

## 1. Background and evidence of review

The user feedback Air already has a Team Plan, but automation page create is still disable when the task page is deactivated, prompting the user to use only the coding plan.

2026-09-11 only read the settings, logs and installation packages of the Air check, and confirm:

- Currentselection is an account provider Team Plan; it is not a document saveaccount, organization, project ID or credential.
- `~/.pixcode/v2/logs/2026-09-11.log` in 23: 01: 21 (log original time) record account provider Team Plan for `availability: available / entitled: true / current: true`, account provider for the time of the shutdown Provider has also `entitled: true`.
- The Host code of the Air package matches the warehouse: In the meantime, `resolveAccountProvider()` is scanning the Coding Plan Provider from the return value of the `await providerRuntime.start()`, while the Runtime cache is first running Promise and first snapshot.
- Not restarted Air, modified its account configuration, created real-time memory in the runtime of the task or read the full runtime; logs and packages prove the existence of accountpdate and defect implementation, and cannot write this round of investigation as end-to-end validation after the repair.

The first written wording of the problem appeared in Submit `90b2cf83ceb9f25af7fd32315a390729d83f22a8`, titled `refactor(provider): unify provider config and registry`; author time 2026-08-20 18:43:17 + 08: 00, Commit time 2026-08-21 11:17:22 + 08: 00. The `start()` in the same submission has been cached back for the first time. 2026-08-31's `bec05c983c1159126c10fbfcf578da73f85248a2` only refers to the parsing closure as sharing of external supply-time services and Host dispatches, and cannot be considered a first introduction based on current line blame.

During the review, local isolation verified the data in the temporary directory without any real network requests using the actual class and Store:

```text
ProviderRuntime First time startedaccount-old
Account Update and wait Registry.refresh Completedaccount-new
I'm going to go again. runtime.start()It's still account-oldAnd the first time they returned ===
registryService.getSnapshot() / registryService.start():account-new

NodeProviderConfigRuntime: Personal After the update is completestart() The first object is still back.
configService.read() The newly returned Personal revision.

The time of the fire StoreOld request A Not yet finished → New request B Back to the drawing board Team Plan supported=true
          → A Back to the Future supported=false → Store Covered back false
```

These are evidence of fault isolation, not regression cases that have been added to the warehouse. The official test must be completed before implementation.

## 2. The ruling has been confirmed and the scope

1. The four Providers `start()` are unified as `Promise<void>`, only responsible for launching and waiting for the first time.
2. Business data is read from Config/Registry and cannot be retained for long by starting Promise.
3. The eligibility for the page refresh is checked again after the Registry completes the relevant update, and the page refresh includes a full eligibility check.
4. Page initialization, connection changes and manual refresh common check coordination logic; both expired result and expired error cannot cover currentstate.
5. Keeping existing plans, credential, quota, model executable rules without loosening the eligibility to solve the problem.
6. I'm not going to change the composer. In the previous round of discussions about the scheduled task session and the Composer draft, users have made it clear that they cannot change the schedule and not be involved in the implementation.
7. No change to the persistence schema, no new configuration file or data table, no change to the account connection selection structure, request authentication protocol or already existing model selection.

## 3. Modified interface with read border (one layer)

### 3.1 Lifecycle interface

| Objects                               | Current again calls the result               | The result after confirmation |
| ------------------------------------- | -------------------------------------------- | ----------------------------- |
| `ProviderRuntime.start()`             | The first Registry snapshot of the cache     | `Promise<void>`               |
| `NodeProviderConfigRuntime.start()`   | First Config snapshot of cache               | `Promise<void>`               |
| `ProviderRegistryService.start()`     | Current A complete Registry snapshot         | `Promise<void>`               |
| `NodeProviderRegistryRuntime.start()` | Transfer the bottom of the Registry snapshot | `Promise<void>`               |

`ProviderConfigRuntime.start()` for Services is a transfer pack for Node Config Runtime, which also needs to be synchronized to `Promise<void>`.

Keep boot up, have a failure retry, first loading order, change subscription and complete resource release. You don't have to reboot, register for a listening or trigger network refresh to get new data back every time `start()` returns. The ready-recoil type of the Facade should express the "waiting for the ready-recoil" and no longer rely on the `Promise<unknown>` relaxation constraint.

### 3.2 Read and refresh data

```text
await start()                    Just waiting for the first time
      |
      +--> configService.read()          readcurrentconfiguration
      `--> registryService.getSnapshot() Readcurrent is a derivative snapshot of the completed

Account / Config Changes
      |
Registry New snapshot of the conversion of the currency
      |
Notice of changes existing → Readcurrentstate by consumers
```

The current snapshot of the registry update has been completed, and does not promise to wait for an ongoing account network request. `start()` completion does not represent the completion of a subsequent Account refresh; the process of applying refresh requires waiting for the refresh to continue using a clear refresh completion/notification boundary.

The current Config/Registry is the only source of fact, without adding the second-generation Provider state cache. The explicit refresh responsibilities of `refresh()` are not included in `start()`.

### 3.3 All return value consumption points

| Calling location                                                                   | Current use                                                                  | Implementation of the requirements                                                                                                |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `packages/services/src/node.ts` is the clock speed of `resolveAccountProvider()`   | Continuous screening of `start()` Returns plan provider in the snapshot      | Wait for the readcurrent Registry to start; retain the only current connection, entitlement, model and authentication constraints |
| Logging in with file                                                               | record running configuration version with Provider                           | Read Registry after completion                                                                                                    |
| `packages/provider-node/src/provider-registry-runtime.ts`                          | When Account Source is not initialized, create a default snapshot in Config. | Wait for Config to start, and configure from `configService.read()` read                                                          |
| `packages/services/src/model-provider/providerRuntime.ts`                          | Cache and back to Registry                                                   | Cache ready Promise, no more business snapshots                                                                                   |
| `apps/pixcode-cli/packages/bootstrap/src/app/process-provider-registry-runtime.ts` | Start Node Registry Runtime with Resultsave as the outer layer `snapshot`    | Open read starts the snapshot for a required one-time log use, without using this attribute as a continuous stateread             |
| `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts`           | Write the boot log using the `snapshot` mentioned above                      | Adapted to the previous one; Registry service still in use for the duration of the run                                            |
| Test and packaging layers                                                          | Return, assert to start the snapshot                                         | Asserts to the type of sync return by reading interface after waiting to start                                                    |

Verified Provider settings, model selection, official MCP, Bot, Wiki, Git submit information generation, Agent start preparation and configuration distribution entry points, use independent services or just wait; do not mistake them for old snapshot failures. The CLI Prompt/TUI execute using the Registry service, and the production consumption of the `snapshot` is currently logged in as Protocol. The first step is to avoid missing new calls.

## 4. Qualifying refresh links when clicking

### 4.1 Trigger time

current `AutomationsSection` is initialized when the openpage is opened and re-checked when the family/connectionselection changes to Settings; it is not based on the Account update that has been applied to the Registry for re-checking. Manual refresh currently only refreshtasklist and name quotas, missing plan eligibility.

The target link:

```text
Switching account connection
      |
Previously, the qualification was invalid, and the createentry point was waiting for confirmation.
      |
Account Refresh is complete → Registry Update completed and notified
      |
Re-check currentplan and request credential
      |
Qualified → Query and Quota → submit the same generation of valid results to the page
Qualification not passed/failure → Keeping existing banned createrule
```

- Pageopen is still a full check.
- Repeat the existing Provider change notification, confirm the Registry update has been completed and trigger the status check; cannot change Settings is equivalent to account parsing.
- The manual refresh order is for qualification check, and when necessary, quota check; taskistrefresh can be performed independently.
- Other time-to-entry points for the shared Store (including `OffPeakNewTaskEntry`) verify the same coordinate boundary to prevent duplicate uploading of a second set of checks.
- No new timeline queries or arbitrary delays are used to wait for Account state. Checkcreate new Agent/Host for not being eligible, and not allow page to become an account owner.

### 4.2 Concurrency and expiration result

The current `initialize()` single currency can't be replicated by covering `refreshCodingPlanSupport()` with a quota request. The implementation of the agreement is coordinated:

1. New changes are received by the connection/provider during the check, marking the expiration of the old check and recording the need to recheck; avoid repeated requests by the concurrency to the same qualification and quota interface.
2. The last checkstate is processed after the check is completed; the last check cannot be lost by the merge.
3. The old success, old failure and old cleanup logic cannot change the Store state of the update generation.
4. The plan qualification and the quota must be valid checks at the same time; different connections or different checks cannot be spelled out.
5. Preserving current selection and returning supports snapshot is an existing protection; not restore by using empty user connection selection, returning personal plan, etc.

## 5. Implementing the order and verify

1. The current spec is updated and supplemented with the official single test/E 2 E; this Todo is a confirmed implementation basis, and the fact of the design V 2 is described with the code implementing the update.
2. The four lifecycle interfaces and transfer packages are integrated back to `void`, with read points, logs and tests.
3. The current Registry is read and analyzed while the update is complete and refreshed manually.
4. Unified Qualification/Quotacheck coordination, complementing expired success and failureeresult protection.
5. Run the Verify direction with the architecture, type, Lint access blocks, then go to Air verify the actual Team Plan scene, recordresult and submit.

| The scene                                 | The result must be proven                                                                                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start the interface                       | Four interfaces and transfer packages return to `Promise<void>`; first time access does not repeat create resources, failure and dispose behavior does not degrade                     |
| After the update, account / personal      | Revert to state after update; cannot restore process by restart                                                                                                                        |
| No plan → account provider Team Plan      | Registry update automatically restores entry point after completion, without having to leave the page and return to the page                                                           |
| The team plan is already in cold running. | The first time the account is slower, it can also be updated to the correct level.                                                                                                     |
| Team Plan is cut off / Out                | Old qualifications are invalid and cannot be re-opened by old success results                                                                                                          |
| Quickly switch connections                | Reverse Request is done in order, and old successes and old failures cannot cover new states.                                                                                          |
| Hand-refresh                              | Resolve plan and credential; only eligible for a time query quota                                                                                                                      |
| Multi-click entry point simultaneously    | Check back and the subsequent changes will still trigger the necessary recheck without causing the quota interface to interfere with each other due to repeated requests.              |
| Implementation with other consumers       | When you are logged in, you can log in, send, continue to share currentconnectionauthentication; model selection, Provider settings, configuration distribution and Agent start normal |

APP interaction repair must have the corresponding E 2 E. At least cover the account provider Team Plan and cover the PixCode/personal planexistingrule through a layered case; verify when running a real account in Air, and process the actual create/execute actions and evidence as per implementation of user authorization and E 2 E rule, without writing pure mock results as real service success.

Host/Worker: Registry separated, remote workspace separated from account allocation; mobile phones replicate shared-host, do not change desktop continuous/mobile replayable message flow, and do not extend the original remote support range of remote tasks.

The implementation of the baseline freshness check and alignment with the actual development baseline before implementation; this review of local staging backward origin/staging 5 individual submissions, the implementation of which is the same as the remote reference, is not a substitute for the subsequent start-up check. The architecture, typecheck, lint and related single-testing/E 2 E, unverified portion, are required to be executed as required by the warehouse.

## 6. Current delivery and remaining work

- Completed: four start and transition layers unified void, consumer side explicitly read Config/Registry; Facade ready type tightening; CLI boot log adaptation.
- Completed: Store unified serial credentials/quotacheck and concurrent submit, old success/error discarded; two entry point shared Hook, revision, connection changes, manual operation driven, repeat key and repeat by ProviderSettings. There are no new queries, caches, fact sources or changes to the Composer.
- The specification/impact matrix: [todo-128-impact-and-cases.md](./todo-128-impact-and-cases.md). Design V 2 is spec sync with the.
- Before red and after green: Start returning value case, 4 Store mode case all in the old failure; after repair, 7 file 70 item is passed; Bootstrap 10 item is passed. Retry/deploy/dispose, Personal/Account update, explicit read, old eligibility/quota and error delays, double entry points, manual refresh after starting a failure.
- Browser pending: real Snapshot + Hook + Store + create access blocked, Host RPC controlled, 1 item passed, veriy cold start unready→Team notification restore, withdrawal disable; silent re-check after end restore, currentrordisable and notification restore; two entry points only one pair of qualification/quota calls at a time. The first is the installation package/real back end acceptance.
- The first is the "root typecheck", "Bootstrap typecheck", "root lint", "0 errors", "architecture", "0 violations", "4 violations", "0 violations", " violations", " violations", and " violations", " violations", " violations", " violations", " violations", " violations", " violations", " violations", " violations", " violations", " violations", "Q" and "" are not allowed to enter the site. CLI targetfile lint has no error. The map integrity was originally a pending, this time the new; modified seeds exist, the Codegraph tool is not available, dep:refs/ precise reference review is used.
- Review: No changes to account selection, validity rule, ticket authentication/binding or data format. By the way, this round of fixes the two outdated test prefixes that Todo 124 / 130 involved before this round (unauthorizationtest Provider, manual mode hidefield source) to not allow the test to be validated through product loosening.
- Air current SSH is available, but has not yet installed/run this code and checked the actual Team button. Keep this item untested; not by modifying the actual account, creating the Ticket or making the old package a new implementation.
