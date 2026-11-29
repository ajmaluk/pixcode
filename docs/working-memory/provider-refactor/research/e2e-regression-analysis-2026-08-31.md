# Provider reconstructing E 2 E regression analysis (2026-08-31)

## 1. Summary of the conclusion

In the standard warehouse directory of the MacBook Pro, the current branch submitted `21c38683e1`, the case of the 37 in the list of problems has been fully restored:

- No flaky;
- There is no Electron, WebDriver, build or machine environment failure;
- A surface failure of 37 can be classified as a common root cause of the 7 class;
- Current evidence does not prove that any of the 37 product behaviours have regressed. The vast majority of cases are blocked before they actually enter the business they want to prove by the outdated E 2 E toolkit, deleted old persistencefield or error account config injecting;
- These tests cannot be deleted simply. Except for the case where 3 clearly verifies the old-form migration file, the rest of the business target remains valuable and needs to be moved to the current Provider/Account/Registry contract and run again to determine if there is still a bug in the real product.

The current official chain of fact is:

```text
PixCode Built-in Provider Config
              |
              v
Account Overlay
├─ access.entitled
├─ currentaccount Provider availability
└─ Start Plan The dynamic model members are:
              |
              v
Personal Overlay
├─ Users API Key / custom Provider
├─ User model members
└─ Personal Model Config Rules
              |
              v
Effective Provider / Model Config
              |
              v
Process-owned Provider Registry
              |
              v
Model Selection / Active Model
```

The old links that are still used repeatedly in the failuretest are:

```text
legacy family mode / selectedKey
              +
I'm going to take it. Account Provider When Personal API-Key Provider The record
              +
Wait for it. workspace_update_provider_registry.completed
              |
              v
The old test says Provider Available
```

This old link no longer exists, so a lot of spam pages have appeared without Coding Plan spam actually going back to DeepSeek spam Registry revision not applying spam-grade failure.

## 2. Recovered base line and product

### 2.1 Baseline

- Samantha workspace: independent worktree
- The MacBook Pro standard warehouse: `/Users/dev/Desktop/projects/Z.AI/z-code`
- Submitted by: `21c38683e1 test(ui): remove stale built-in model label assertion`
- MacBook Pro uses standard bootstrap/build results; execute the time settings `PIXCODE_E2E_SKIP_BUILD=1`, `PIXCODE_E2E_SKIP_AGENT_BUILD=1`, and do not modify the system configuration.

### 2.2 Four wheel native Desktop E 2 E

| Running | Scope                                                       | result                                                 | Artifact                          |
| ------- | ----------------------------------------------------------- | ------------------------------------------------------ | --------------------------------- |
| A       | 4 Bot target case + 1 with spec control case                | 1 pass / 4 fail                                        | `desktop-e2e-20260831-093430-761` |
| B       | Coding Plan, Quota Reset, Upgrade Webview                   | 1 pass / 19 fail; all items in the list are failing 15 | `desktop-e2e-20260831-093509-202` |
| C       | I20, CW, OTB, I08                                           | 0 pass / 4 fail                                        | `desktop-e2e-20260831-095111-677` |
| D       | Restart, Selected-key migration, Settings transition, Turbo | 1 pass / 15 fail; all items in the list are failing 14 | `desktop-e2e-20260831-095400-329` |

Artifact root directory:

```text
/Users/dev/Desktop/projects/Z.AI/z-code/packages/desktop/.e2e-artifacts/
```

The four-wheel report shows `0 flaky`, `0 infra failure`.

## 3. Common root causes of the seven classes

### R 1. Bot synthesized Harness does not provide preferred selection of target host

The current bot must first submit the model of the target host in the Submission boundary: read `ModelSelectionView.preferredSelection` when not explicitly selected, and cannot solve the rejectioncreatetask. The production line is located in `packages/services/src/bots/botsService.ts`.

But both Bot E 2 E Harness are still back in empty view:

```ts
getView: async () => ({ revision: 0, providers: [] });
```

Location:

- `packages/desktop/test/e2e/bots/helpers/bots-service-harness.ts`
- `packages/desktop/test/e2e/bots/delivery/feishu-streaming-card-lifecycle.test.ts`

So message processing can't sort Submission model from the target host before creating Task, creating subscription. The terminal event, the AskUserQuestion card, the streaming card lifecycle, are all not there.

Judgment: test Harness is outdated, not four separate Bot product regressions.

Correct processing: Harness inserts a minimal but true `ModelSelectionView` (with Provider, Model and preferred selection), continues verifying the original Bot behavior; cannot restore old fallback or bypass formal Model Selection.

### R 2. Coding Plan E 2 E is still authorized in the old family mode / selectedKey

The first episode of the series was written by `coding-plan-team-usage.test.ts`.

```ts
modelProviderFamilyModes;
modelProviderFamilySelectedKeys;
```

The current official field is only:

```ts
providerFamilyConnectionSelections;
```

Its structured union is defined in `packages/shared/src/provider-family-connection-selection.ts`. The old field and its migration were explicitly deleted in submit `8c55290f1f refactor(provider): finish model abstraction cleanup`; this was because they were not yet released and were no longer compatible with the migration.

The strict analysis of App Settings will abandon the old field. The test then continued with the old fieldassert Team Plan identity, and thus emerged:

- The connection method is not a personal / team coding plan;
- Usage page does not have a Coding Plan tab;
- The context usage trigger and quota reminder did not appear;
- OAuth restore and the selected key is covered by the key;
- I 29 /I 30 actually wrote a new structured selection, but the test still asserted the old `mode=oauth`, so it misreported the failure.

Judgment: This is a class failure caused by the same set of old settings screws.

Correct processing: Both the scene input and assert use only `providerFamilyConnectionSelections`; Team Plan directly assert the complete `productId/organizationId/projectId`, without reproducing or checking string selectedKey.

### R 3. E 2 E Account Provider as Personal API-Key Provider

Current Account Provider's responsibilities are:

```text
Built-indeclaration Provider Static identityAPIModel member
Account Overlaydeclaration access.entitledAccount dynamic members/Access Facts
Personal OverlayNot having Account accessIt's not working. enabled Disguised entitlement
```

Resolver is only considered by the Provider to be executable when `access.type!== account` or `access.entitled === true` is used.

The failuretest is still using the old injection method:

- `coding-plan-team-usage.test.ts` is written as Personal `apiKey`, `enabled`, Endpoint and model for `account:pixcode-individual-coding-plan`;
- Restart/Turbo helpers use `seedReplayProvider()` to write Personal Provider to `account:*` without creating an Account Overlay entitlement;
- Upgrade the Webview test through `readModelProvider()` read Personal Config and expect to see `apiKey` and `enabled` appear in the Account Provider.

The results are twofold:

1. Account Provider cannot execute `entitled!== true` and Selection is legally returned to DeepSeek;
2. Testread is Personal Source, and it is not possible to see the dynamic Key or entitlement of the Account/credential chain.

Judgment: This is the error check point after the test has passed the configuration layer and should not be corrected by producing Schema through loosening.

The right treatment:

- Account Case provides the `entitled=true` and corresponding model members within the Account Source/account API mock boundaries;
- OAuth/Business credentialcontinue is provided by Credential fixture;
- Personal Config only retains the truly permissible Personal Model Overlay;
- The test Provider availability read Effective Settings/Selection View or official requestresult, not read Personal file guess Account state.

### I 20 has written a new agents-state structure, but E 2 E is still reading the old field 4

The Subagent Service current can be read as follows:

```text
builtInModelOverrides
builtInThoughtLevelOverrides
```

As a compatible input, but unified when saving:

```text
builtInModelSelectionOverrides[agentName] = {
  providerId,
  modelId,
  options: { reasoningLevel }
}
```

I 20 still rounds the `builtInThoughtLevelOverrides.Explore` of the original JSON after selection `high`, so the code does not have a write string. This does not prove savefailure; it only proves that the savefile no longer maintains the old dual map structure.

The first is the "Act of the Day". The Case has not yet run to the true core assert of the cold-start child request.

Correct processing: E 2 E read and assert `builtInModelSelectionOverrides`; if you want to verify old fileinput compatible, you should set a one-time importer/reader single, not allowing normal E 2 E continue to require rewriting the old format.

### R 5. CW / OTB / I 08 waiting for a deleted workspace Registry push log

The three tests used the following logs as a readiness barrier:

```text
pixcode_protocol.workspace_update_provider_registry.completed
```

Current production code no longer has this event, only the three E 2 E are left in the warehouse searching for it. After the Provider reconfigures the Registry is process-owned runtime, and the event starts as:

```text
pixcode_protocol.provider_registry.ready
```

Personal Config updates are also handled by official Runtime/Registry source, and no longer run a Registry snapshot to each workspace.

All three tests were therefore in the old log routine, with timeout, and no context window, output token budget or new provider initial request yet.

Judgment: The testsyncbarrier is outdated, but that doesn't mean the Registry update isn't really applicable.

Correct processing: Delete the workpace Registry push log resolution helper, and use the current official Registry ready/Selection View/final request capture as the observable completion condition. The workpace Registry protocol was deleted and cannot be restored for E 2 E.

### R 6. I 32 - I 34 Specifically verifies the unreleased migration of deleted decisions

The three Case titles and implementations require a startup fix:

```text
modelProviderFamilyModes + modelProviderFamilySelectedKeys
                         -> New selectedKey
```

However, the current design no longer has a new selected key; the target is structured `providerFamilyConnectionSelections`. The old migration button has been deleted, uncompatiblebleread.

Judgment: The target for this 3 case has failed and the production code should not be modified to allow it to be re-approved.

The first is to remove all three old migration cases. If you still need to start restore coverage, replace the string structured selection with JSON round-trip identity unchanged, do not test the old string repair.

### The Webview mock hypothesis of CPUW-03 is also outdated. 7

`triggerCodingPlanWebviewPurchaseComplete()` pre-read Webview origin, and then use this origin as a local upgrade mock server to call the token purchase to complete the purchase. The current actual Webview URL is the official PixCode Endpoint:

```text
https://pixcode.uthakkan.in/coding-plan...
```

It is not a local mock server, so CPUW-03 has previously failed in the trigger bridge. The Case also reads Personal Provider's `enabled` after purchase, the same as the R 3.

Judgment: Current failure points are Webview E 2 E mock connections and Account stateassert outdated; there is no proof of purchase completed bridge or refresh logic failure.

Correct handling: Mock Control Panel addresses must come from the upgrade mock that WDIO starts, rather than the origin view from Webview and reverse; Webview page/navigation can continue using the PixCode Endpoint fixture. After purchase, see Refreshresult via the official Provider Settings/Account entitlement.

## 4. 37 Article by Article Conclusions

|   # | Case                            | The first real failure point                                               | The root cause | Judging and the Next Step                                                        |
| --: | ------------------------------- | -------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------- |
|   1 | BOT-E2E-CR-01                   | Terminal event is false                                                    | R1             | Harness refills preferred selection                                              |
|   2 | BOT-E2E-AQ-01                   | AskUserQuestion card does not exist                                        | R1             | Task has not yet been created; Harness re-run card pooling                       |
|   3 | BOT-E2E-IL-01                   | completed interaction card not available                                   | R1             | Task not yet created; Harness re-run sealing                                     |
|   4 | Feishu streaming card lifecycle | Callback/stream/typing/terminal Unsuitable card                            | R1             | The same standalone harness is empty; replacement model re-run                   |
|   5 | CTP-02                          | How to connect optionassertfailure                                         | R2 + R3        | Rebuild the fixture with structured selection + Account entitlement              |
|   6 | CTP-04B                         | Can't get into the Coding Plan tab                                         | R2 + R3        | Activity/detail/performance assert not yet touched                               |
|   7 | CTP-05                          | Can't get into the Coding Plan tab                                         | R2 + R3        | Individual/team combinations are not yet available                               |
|   8 | CTP-06                          | Old selected key not preserved                                             | R2             | Change the assert structure to Team identity; not restore selectedKey            |
|   9 | CTP-09                          | Can't get into the Coding Plan tab                                         | R2 + R3        | Activity failure isolation has not yet reached                                   |
|  10 | CTP-10                          | The context usage trigger does not exist                                   | R2 + R3        | Current is not available as a Coding Plan source; rebuilt freshness              |
|  11 | CTP-11                          | Can't get into the Coding Plan tab                                         | R2 + R3        | The quota for fatal/recovery has not yet been reached                            |
|  12 | QR-E2E-01                       | Can't get into the Coding Plan tab                                         | R2 + R3        | Opportunity/status authority relationship not yet touched                        |
|  13 | QR-E2E-02                       | Can't get into the Coding Plan tab                                         | R2 + R3        | The number of exhibitions that have not yet been touched                         |
|  14 | QR-E2E-09                       | Initial reminder is missing                                                | R2 + R3        | source not found; reconstructed and reconstructed                                |
|  15 | QR-E2E-10                       | The urgent reminder does not exist.                                        | R2 + R3        | Source unconfirmed; reconstructed three-minute border review                     |
|  16 | QR-E2E-04                       | The context usage trigger does not exist                                   | R2 + R3        | The HoverCard/Dialog lifecycle has not yet been reached                          |
|  17 | QR-E2E-03                       | Can't get into the Coding Plan tab                                         | R2 + R3        | The `used_at` has not yet reached the conditions for completion                  |
|  18 | CPUW-01                         | Account apiKey missing from Personal reader                                | R3             | Re-run after the official credential/account refresh observation point           |
|  19 | CPUW-03                         | The official Webview origin is local mock                                  | R7 + R3        | Fix the mock Control interface and remove Personal enabled assert                |
|  20 | I20                             | The old `builtInThoughtLevelOverrides` is gone.                            | R4             | Read structured selection; verify child request to start cold                    |
|  21 | CW01-CW04                       | Wait for the deleted workspace registry log                                | R5             | The official readiness/request barrier is changed to the re-run limits/compact   |
|  22 | OTB01-OTB03/06-07               | Wait for the deleted workspace registry log                                | R5             | Request/compact/runtime budget                                                   |
|  23 | I08                             | Wait for the deleted workspace registry log                                | R5             | Change the barrier, run back settingsnew, selection and start                    |
|  24 | I26/MP-R02                      | Account model not executed, back to DeepSeek                               | R3             | Verify is not the first model restore after the Account Source seed entitlement  |
|  25 | I27/MP-R03                      | The old model is not running and returns to target host preferredSelection | R3             | seed current Coding Plan entitlement Verify Host current valid selection         |
|  26 | I28/MP-R04                      | Recent selection not available, go back to target Host preferredSelection  | R3             | seed currentconnection entitlement After verify Host current validselection      |
|  27 | I32/MP-M01                      | The old selected key is no longer migratory                                | R6             | delete; if necessary, change to structured api-key selection round-trip          |
|  28 | I33/MP-M02                      | Old Team selected Key No more migration                                    | R6             | delete; converted to structured Team identity round-trip                         |
|  29 | I34/MP-M03                      | No more removing the old key                                               | R6             | delete; strict Schema for disabled identity behaviour                            |
|  30 | I29/MP-S01                      | The new selection has been written, the old `mode=oauth` assertfailure     | R2             | Change the assert structured selection and continue verifying the DeepSeek draft |
|  31 | I30/MP-S02                      | The new selection has been written, the old `mode=oauth` assertfailure     | R2             | The transition is not a failure in itself.                                       |
|  32 | I31/MP-S03                      | Target Account Plan is not enabled, but still for DeepSeek                 | R3             | The first is the seed entitlement, the second is the reconciliation/highspeed.   |
|  33 | I35/MP-T01                      | Individual Plan/Turbo model is not available in the collection             | R3             | Current only appears in Team Account models; Repair Account fixture              |
|  34 | I36/MP-T02                      | Individual Plan/Turbo model is not available in the collection             | R3             | The first Plan request has not yet been sent                                     |
|  35 | I38/MP-T04                      | The actual selection of Team GLM-5.3, non-fixure Individual Turbo          | R3             | Account identity/entitlement inconsistent; not yet verified late to return       |
|  36 | I39/MP-T05                      | Individual Turbo models are not available in a selectable set              | R3             | Not yet verified atomic switching and last-selected                              |
|  37 | I42/MP-T06                      | Individual GLM-5.2 is not in the target selectable set                     | R3             | Not yet verified thought                                                         |

## 5. Recommended to repair the order

### Phase 1: First, correct the basic facts of the test, without touching the production semantics

1. Bot Harness offers the official `ModelSelectionView`.
2. Create a unified Account E 2 E fixture: from Account Source/account API mock release `access.entitled` and dynamic model; prohibit any further use of Account access write Personal Config.
3. The coding plan scenario is cut to `providerFamilyConnectionSelections`.
4. The name of the company is Subagent E 2 E. `builtInModelSelectionOverrides`
5. delete three old selected key migration cases, or change to structured round-trip.
6. delete the three E 2 E dependencies on the `workspace_update_provider_registry.completed` internally, using the current official observation point.
7. Fixed Upgrade Webview mock controls and state observation points.

### Phase 2: group-by-group re-run to determine the product Bug

```text
The foundation fixture Corrected
       |
       v
Case Have you reached the original business assert?
       |
       +-- No, not at all. --> Continue to repair the test infrastructure
       |
       `-- Yes, I did.
            |
            +-- The --> record for testmigration
            |
            `-- failure --> Fixed to real product regression, then minimum modification of the production code
```

The following are the top 10 priority courses:

1. Bot 4 posts ((minimum modification, fastest feedback);
2. The CW/OTB/I 08 (readiness barrier only replaced first);
3. Restart / Settings Transition / Turbo (shared account fixture);
4. Coding Plan / Quota Reset (shared structured selection + Account fixture);
5. Upgrade Webview;
6. I 20 Full cold start child request.

## 6: This round is not done

- No modification of any production code;
- No test access is available through the workspace Registry snapshot or Personal Account to restore legacy settings;
- The failure case is not marked skip/pending;
- The government has not declared that the underlying business practices have been adopted. Currentreport only ruled that the current initial failure point and its root cause of failure, testmigration, must be fully restarted to the original assert.
