# Todo 64: Provider E 2 E is actually running repairs and proof closures

> currentstate(2026-09-09): Thisverify Todo is closed, the remaining items are taken over by [Todo102](todo-102-verification-debt-closeout.md) alone and are no longer in standalone sequence. The following state and failure are historical records, and close does not indicate that the original failure has been passed.

> State: Finished
>
> The date of the event is 2026-09-02
>
> The following is the list of the countries of the world: `64d48f6eee`
>
> Implementation report: Syncreate `todo-64-provider-e2e-real-run-repair-closeout-implementation-report.md` when executed
>
> Pre-set: ToDo 52 has completed the first round of E 2 E migration; ToDo 59 has deleted the Renderer's Account-first selection rule; ToDo 60 has deleted the fixed reasoning budget; ToDo 63 has closed Selection inefficient semantics and request budget. The Todo is based on the real WDIO on the MacBook Pro, and it is designed to fix test drift, residual implementation and the necessary product bugs.

## 1. Target

This round does not change the failure assert mechanism to green, but instead allows the official Desktop E 2 E to re-assert the current Provider architecture:

```text
The truth Config / Account / Personal input
                    |
                    v
          Effective Provider Registry
                    |
                    v
     Host preferredSelection / Active Model
                    |
                    v
       Desktop UI The real model request
```

The first step is to make sure that you are able to distinguish between:

- The test is still building the deleted old Account API Provider or the old Selection state;
- Share the requestfield that Helper is still asserting has been deleted;
- The test waiting conditions do not wait for the official Registry/Selection state;
- The problem is not directly related to the Provider, but is a separate product or test that is actually running the discovery;
- The product code is in direct violation of current design.

Not for the old Schema, Account-first Renderer branch, fixed `budget_tokens`, old Provider seed or second set Registry via Testestore Family.

## 2. Principles of execution and stop boundaries

The Todo also takes on the responsibility of repair of the aluminum and the positioning of the aluminum, but the two must be strictly distinguished:

```text
The root cause, contract and direction of repair have been clear.
                |
                v
Fixing the failures test or preserving existing failures
                |
                v
The production code is completely repaired / Fixture / Helper
                |
                v
Delete the remaining synchronous and complete the regression

The root cause is not yet clear.
                |
                v
The single Case Isolation + Evidence of operation
                |
                v
The only way to fix the root cause is to fix it naturally and in line with existing causes. Design?
        |                           |
       Yes, I did.                          No, not at all.
        |                           |
        v                           v
Fixed failure proof and direct repair        The resulting semantics and assert
                              Record evidence and request judgment
```

The following strict boundaries are observed when implementing:

1. The resolved issue must be completely fixed, without loosening assert, restoring old fields or adding product specification as a shortcut; Personal Config polling allows 1 to spread time in seconds. 3
2. The unlocated problem must first prove the failure point and cannot be inferred from the final UI timeout to produce the root cause.
3. If the evidence only points to test Fixture, Helper, waiting conditions or case isolation, and the fix does not change the product contract, it can be directly fixed.
4. If the fix changes the semantics of the Provider, Model Selection, Repo Wiki, Compact, Quota or Account product, stop the item immediately and request a ruling.
5. Each correction reviews the concurrent source and test, deletes the failed compatible branches, repeats the Helper and the remaining assert.
6. The case that has been passed must not change semantics to migrate to the failure case; it must be proven that there is no regression using the affected grouping and the final set.
7. Implementation report for full sync maintenance and cannot be completed with memory at the end.

## 3. The baseline is actually running

MacBook Pro uses a clean run directory and submit `64d48f6eee` to run Desktop WDIO as specified. Each spec takes the last run result:

| result             | Number of people |
| ------------------ | ---------------: |
| The                |               43 |
| failure            |               12 |
| Environment jumped |                1 |

The environment skipped is the Remote SSH scene. It cannot be counted as passing, but cannot be misjudged as a product failure in the absence of target credential; the final continuum is marked `blocked-environment`, and retains the replicable command.

The key links to the Provider that have been adopted include:

- The first is the Bot Terminal, the interactive card and the streaming lifecycle.
- Most of the scenes in Coding Plan/Team Plan mainpage, Usage, Quota, OAuth restore;
- Context Window cold restore;
- Model Output Token main budget with two sets of real multi-round smoke;
- Turbo restore and switch;
- The Coding Plan Upgrade WebView was adopted after modifying the running environment;
- Automation createmanagement.

Therefore, it is not possible to re-modify these links to migrate to failures.

## 4. Current 12 Failure judgments state

| category               | Case               | currentfailure                                                                                  | Current ruling                                                                                                                                      |
| ---------------------- | ------------------ | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template/UI            | MP-UI-01           | No restore to new Provider details after create                                                 | Located and fixed: test with the Provider details without the name edit button, change the navigation status asserts by default                     |
| Model JSON UI          | MP-UI-06           | `"{}"` is actually an empty string                                                              | It's clear: update placeholder old assert                                                                                                           |
| Template + is starting | I08                | Personal Rule save waiting is never satisfactory                                                | Located and repaired: Helper misread `maxOutputTokens.default`, official field is `.max`                                                            |
| Repo Wiki              | Repo Wiki settings | `ready-empty` is not available                                                                  | Clear: Delete non-core model E 2 E assert, not new without Provider Fixture                                                                         |
| Repo Wiki              | Repo Wiki produces | The generating button is still disabled                                                         | Defined: model selection lost reasoning, reused unified selection replenished                                                                       |
| Output Token           | OTB08-OTB10        | OTB 09 still asserts the old 41,665 cap                                                         | Located and fixed: Usage anchor has been covered on an assistant round, correct value is 41,671                                                     |
| Reasoning              | I20                | Helper requests `thinking.budget_tokens`                                                        | Clear: Delete non-contract based shared assert                                                                                                      |
| Restart Selection      | I26                | Full Team Plan Recent No restore                                                                | It's clear: complete seed + Registry readiness; still failure to repair the production restore chain                                                |
| Restart Fallback       | I27                | The first model of the account is still expected after the failure of the old Start Plan Recent | Fixed to return Host Configured Default, not restore Renderer Account-first                                                                         |
| Restart Fallback       | I28                | After the deletemodel Recent failed, the account model is still expected                        | Fixed to return Host Configured Default, not restore Renderer Account-first                                                                         |
| Settings Transition    | I31                | Team Plan, the first model in Africa, failed to keep up                                         | Clear: convert to settings page back and keep, delete non-consumer transition state                                                                 |
| Quota Reminder         | QR-E2E-09          | First reset opportunity reminder not displayed                                                  | The Coding Plan spec has been approved separately and as a whole, belonging to the old operating noise isolation, without production modifications. |

CPUW-01 / 03 First run failure from WebView running environment, after the same code is run again, the 2 clause is passed, not included in the code repair range. If there is another failure, first fix the environment or Fixture and do not restore the old Account API behavior.

12 has been shown to have a clear initial failure. Fixes involve only production Bugs, test/Fixture/Helper drift and run isolation under current contracts; no new product semantics are required.

## 5. The only model selectionsemantics

### 5.1 General Priorities

```text
current Draft The obvious selection is valid
              |
              v
Workspace Recent SelectionEffective
              |
              v
Host ModelSelectionView.preferredSelection
```

Host's `preferredSelection` continue has only one general rule:

```text
Effective Configured Default
          |
          +-- The existence --> Use it
          |
          `-- It doesn't exist./Failed
                    |
                    v
          Orderly Registry The first visible Provider
                    |
                    v
          The Provider The first model available
```

Account Provider was ranked ahead of regular Provider, while the recommended model was ranked ahead of other models from the same Provider. Therefore, in the absence of a valid Configured Default, the General Registry fallback can naturally fall to the current Account Provider's recommended model. This is a unified ranking result, not a Renderer account-first specification.

Account Overlay only changes the Provider's account access facts, entitlement and model members; the Renderer does not understand Start,Individual or Team, nor does it read Account Connection selection `models[0]` itself.

### 5.2 New Selection reasoning

`completeNewModelSelection()` is the only full-entry point in the newly created Selection:

```text
input providerId + modelId
          |
          v
Registry Find the target Model
          |
          +-- There are reasoningLevel --> It's been preserved
          |
          `-- The lack of reasoningLevel --> Orderly values.at(-1)
```

`reasoningLevel.values` is ranked from low to high intensity, so the new selection default of ordinary users takes the final grade. Title, Git Commit, and other supporting models use the minimum available file to directly take `values[0]`; the two categories of behavior must not be confused with the universal policy.

Repo Wiki model selection must be duplicated at this entry point, and cannot save `providerId/modelId` only, nor can it be redirected to replicate `values.at(-1)` in the Renderer.

### 5.3 I26

I 26's Recent Selection refers to the non-first model still in effect in the current Team Plan. Target unchanged: Keep the full selection after cold start.

The following steps are taken:

1. Seed write the full `providerId + modelId + reasoningLevel`.
2. Account Scenario clearly provides the Team Provider and model members.
3. The Effective Registry revision has been included in the model, and the asserttool is available.
4. The actual request for asserting after the initial start is still routed to the Provider/Model/Reasoning.

If the full input is still returned to the default model, the restore link is produced by Bug; the expectation cannot be modified first.

### 5.4 I27 / I28

The old expectations of both cases imply a deleted account-first rule. Current formal semantics is defined as:

```text
Recent It has failed
    +
Configured Default = DeepSeek And effective
                    |
                    v
              Host preferredSelection
                    |
                    v
             Configured Default
```

- I 27:Recent is an old Start Plan selection that has been defunct.
- I 28: Recent is a model that has been removed from the Provider membership.

Fixture is replayed in DeepSeek and waits for the Provider/Model identity and assert the actual request; cannot be restored in the Renderer account-first branch. Only when Configured Default is not present or fails, the Registry release sequence will ultimately fallback.

### 5.5 I31

Current I 31 actually does: Select Team Plan/ `GLM-5.3-Flash`, then select the same Team Plan again after the opensettings page, and then wait for the model to stay.

The problem is twofold:

1. Select the selection current value of the string again. The string does not guarantee the trigger `onValueChange`, and test should not consider it as a single connection switch.
2. `modelProviderFamilyConnectionTransitionSeq` is currently only a producer, no real consumer; it cannot form reconciliation, only residual state.

I 31 is not the first model string to be valid in the current Team Plan:

- Seed Full Team Selection;
- Go to the settings page and confirm that the same Team Connection remains;
- Returns to workspace, without relying on the repeat selectioncurrent option;
- Verifytool and Initial Request remain the original model and reasoning.

When the original model is actually switched to another Team identity, there is no guarantee that it is still part of the new Provider and is not included in the I 31. If the product is required in the future, another independent case is built.

After confirm without consumers, delete transition sequence, mark action, unchanged-selection reconciliation helper and corresponding pseudo-test, and then save the default state that may be useful.

## 6. Reasoning request assert closure

The official Model Option Map has not committed to generating a fixed `thinking.budget_tokens`. I 20 captured the fact that the request was:

```text
Parent                thinking.type=enabled, output_config.effort=max
Child                 thinking.type=enabled, output_config.effort=high
Parent continuation   thinking.type=enabled, output_config.effort=max
```

This has been a complete proof that the father's Agent reasoning separation from the father's session continues. The following is a list of the most common types of `assertUpstreamThoughtLevelCapture()`:

- Keep the route, model, text, `thinking.type` and `output_config.effort` assert;
- delete Shared Helper's hard requests for `thinking.budget_tokens > 0`;
- If a specific Model Rule clearly maps the budget in the future, it is asserted only in Fixture for that model.
- Synccheck all references of this Helper formally with pending Case, to avoid the same old assert in the next batch.

The auxiliary model continuum uses the minimum available reasoning level continuum to directly take the order `values[0]`; the default level continuum of the normal new selection is determined by the current Selection rule. The two cannot be combined into a global default policy.

## 7. E 2 E Repair of common infrastructure

### 7.1 Selection Seed

The official `seedPersistedModelSelection()` default only allows the full Selection to be written:

```ts
{
  providerId,
  modelId,
  reasoningLevel,
}
```

- `reasoningLevel` is now mandatory, update all official call points.
- When verifying old data migration, use raw/legacy seed, which is clearly named, to prevent the regular Helper from silently generating illegal data.
- Do not use model name guess reasoning in Helper, or read UI and rewrite Fixture.

### 7.2 Account Scenario Seed

Unified by `seedAccountScenario(...)` to express Account Provider, Team identity, Entitlement and dynamic model members. Current still needs to be preserved Family display and connectionselectioncontinue go to the official Schema; test can no longer directly spell deleted Account API Provider or invalidated old field.

### 7.3 Registry/Selection Waiting

The following semantics are available for unified or closed:

```text
waitForEffectiveProvider(providerId)
waitForSelectableModel(providerId, modelId)
waitForSelectedModel(providerId, modelId, reasoningLevel)
```

These wait to see the user's real Registry/Selection results, do not create E 2 E exclusive Registry, nor read to produce internal Snapshots.

Personal Config save to Worker produces maximum 1 time difference of 3 seconds; limited rounds/waits can be used, but not fixed sleep instead of final stateassert.

### 7.4 Template create

MP-UI-01 and I 08 will then play the Template card together and trigger once or twice:

```text
One click from a user
    |
    +--> One time create mutation
    +--> One of them. Personal Provider Overlay
    `--> Automated entry into new Provider details
```

- If the E 2 E helper pre-spot card is submitted again, delete the repeat action.
- If the production event booms/re-enters and produces two mutations, write the failure E 2 E/component test and then modify the production event boundary.
- Createsuccess is waiting for a returned Provider ID or a new Personal Overlay, and cannot rely on a name blur matching.
- After creating, add the model and wait for the Registry to be selected, and then complete the initial requestassert of I 08.

### 7.5 JSON Placeholder

MP-UI-06 should be distinguished according to current contracts:

- Empty Overlay: The textarea value is empty, and `{}` is only displayed as a placeholder;
- The user explicitly writes `{}`: the value is `"{}"`;
- Effective only read JSON:continuedisplay real parsing values.

updateassert, does not include the placeholder as a saved Personal Config.

## 8. Concrete fixing of the problem has been clarified

### 8.1 Repo Wiki settings

The core responsibility of the Case is to generate settings controls, no longer taking on the product E 2 E without the Provider's input:

- delete the `ready-empty` banner with the generating button must be disable asert;
- The first is the new Provider Fixture.
- Use the standard E 2 E Provider to complete settings default value, selection and input boundary assert;
- Keeping `repoWikiModelState` single-screen coverage of the empty Ready View;
- syncdelete Repo Wiki E 2 E in the documentation without the exclusive Provider entry.

### 8.2 Repo Wiki produces

Current True Bug is a user-only save identity from model menu selection, covering the complete Selection that Host has completed:

```text
Full preferredSelection
        |
Click model menu of the user
        |
parseModelPickerValue() Just back up. providerId/modelId
        |
reasoningLevel Lost
        |
invalid-explicit -> Generate disabled
```

Requirements for repair:

- The model selection is called `completeNewModelSelection(modelSelectionView, identity)`;
- The following is a list of the most commonly used terms for the term "repo wiki" in the English language. `providerId/modelId/options.reasoningLevel`
- The `ready` access ban on Generate is not relaxed;
- Not new Repo Wiki exclusive fallback or reasoning default algorithm;
- Add the test to prove that Selection is complete after re-selection currentmodel, switching model and switching reasoning.

## 9. Evidence plan for the problem has not yet been located

### 9.1 MP-UI-01 / I08

The recording of a real user's click:

- The number of times the template card pointer/click is activated;
- Create mutation to call and return the Provider ID;
- The number of times Personal Overlay writes;
- Navigation selected value;
- E 2 E Helper whether to create a second click.

If the mutation is produced only once, the deletetest repeats the action or corrects the wait; if the production is re-introduced, the component/E 2 E failure is first fixed and the event boundary is repaired. The name blur matching should not be used to cover up repeated instances.

### 9.2 OTB08-OTB10

Keeping the 21 K reserve, preflight cap and reactive compact product target. The second request was collected:

- whether the actual request has been issued;
- The replay lane is not matched.
- The Compact is completed.
- The user interface is not available for the user to access.

Only when there is evidence of a production budget/compact behavior error can the production code be changed; Fixture is corrected or wait for Helper if the request is correct and the response is returned.

### 9.3 QR-E2E-09

It does depend on the account provider, model selection and entitlement, but asserttarget is a `initial` reset opportunity reminder. The QR-E 2 E-10, QR-E 2 E-04 and most of the Coding Plan/Quota main chain have been passed, so it cannot be assumed that the Provider is damaged overall.

Case is isolated and compared to the entire spec:

- whether the reset opportunity request has been issued;
- status/opportunity Fixture returns the effective amount and expiration time;
- The following is a list of the most commonly used methods for calculating the value of a data set. `displayedProviderId`
- Reminder DOM is activated by the pointer event immediately after creation;
- The window-level dismissal store has recorded the same opportunity;
- The first is the question of whether the case contaminated the state.

The single case is resolved by case isolation when it passes through, grouping failures; the single case is still failure when it is positioned in the order in which it is implemented by account source, fixure, initial reminder. You cannot make a reminder appear by changing the account provider's ranking.

## 10. Implementation phase

### Phase A: Establishment of Implementation of Reporting and Repair Common Infrastructure

1. Create report implementation, write baseline SHA, run directory, command, initial artifact and 12 article Case state table.
2. The official selection seed is forced to carry reasoning.
3. The following is a list of the most common types of accounting services available in the United States.
4. Modified JSON placeholder assert.
5. delete reasoning shared helper's fixed budget assert.

After the phase is complete, first review:confirm no new old field, model name hardcode, direct Registry input or unlimited waiting; except for the 1 3 second polling distribution window that has been decided.

### Phase B: Repair of Selection Case

1. Repair the full Selection of Repo Wiki and delete the remaining model E 2 E assert.
2. Recent restore of I 26 complete.
3. Fixtures and assert according to the General Host Preferred + Configured Default I 27 /I 28 Fixture and I.
4. Rewrite I 31 to keep the settings page back and forth and delete the non-consumer transition state.
5. The first is the real request-confirm provider/model/reasoning identity.

After the review:confirm Renderer has no Account-first branch, Configured Default is still preferred to Registry fallback.

### Phase C: Location and processing of unresolved root causes when running

1. Jointly position MP-UI-01 /I 08 to determine whether a replicatecreate occurs in Helper or produces a mutation.
2. Locate the request, replay, compact and completion of OTB 08 - 10 at the earliest point of failure.
3. Run the QR-E 2 E-09 separately and in groups, and locate the account source, fixture, or reminder isolation problem.

Each root is unique and repaired naturally, executed directly after the failure proof is fixed; not modified when the existing design is not allowed or needed to be changed, write the report and request the decision.

### Stage D: Evidence, implementation of reports and document closures

1. update Conversation Case Catalog and the true state of the Coverage Matrix.
2. The Todo 57 keeps the running history record and reference the current baseline of the Todo, and cannot cover the old evidence disguised as having been passed at the time.
3. Save the MacBook Pro artifact path, command, submit SHA and result summary.
4. SSH environment Case continuerecord `blocked-environment` and additional running conditions.
5. Complete the implementation report: write the root cause of each item, modify the file, delete the remainder, test command, artifact, result and residual risk.

## 11: Implementation of the reporting contract

The implementation report must be a separate file, not a post-report of the Todo program state. At least include:

```text
Implementation of the baseline
├─ Starting/End of the day SHA
├─ MacBook Pro Run directory and toolversion
└─ The first 43 pass / 12 fail / 1 blocked Evidence

The following is a list of Case record
├─ The first is the failure. artifact
├─ The first point of failure
├─ The root by the classificationproduction / fixture / helper / isolation / environment
├─ Whether the decision involves existing products
├─ Repair and delete items
├─ The results of the study are:
└─ Unchanged terms and reasons

Final review
├─ Provider/Selection Abstract check
├─ Deleted old field and custom logic searches
├─ typecheck/lint/unit/E2E result
├─ blocked-environment Conditions
└─ Residual risks and pending rulings
```

Any Case that has not been located or approved must be clearly ensured in the report and cannot be generalised with a pump or pump environment fluctuations pump that is not related to the Provider.

## 12. Verify the program

The following is a list of the most common types of insurance policies:

1. The results of the survey were published in the Official Journal of the European Union.
2. `pnpm --filter @pixcode/desktop typecheck:e2e`.
3. Fixture and case-local configuration validation.
4. Run the original 12 failure case separately, keeping each artifact intact.
5. Specifically, the group of affected runners confirmed no case-order contamination.
6. The list of affected run currents, targeted for cases with localenvironment conditions, is all approved; SSH is only credentially available.
7. `pnpm typecheck`.
8. `pnpm lint`.
9. `pnpm test:unit`.
10. `pnpm audit:conversation-session-coverage`.
11. Modify the file format check with `git diff --check`.

If a single Case passes but the group fails, the state leak/Fixture isolation bug is dealt with, the group run cannot be deleted from the gateway lock.

## 13. Finished the standard

- Selection seed will no longer default to creating illegal new data that lacks reasoning.
- I 26 is not the first model to maintain a valid Team Plan.
- I 27 /I 28 is back to the valid Configured Default via Host preferred, and there is no Renderer Account-first specification.
- I 31 does not rely on repeatselection as the Select option, and no consumer transition state is cleanup.
- DeepSeek reasoning Sharing Helper no longer requires the `budget_tokens` to be deleted from the official Option Map.
- Template One Click Creates Only One Provider and the Atoms enter its details; I 08 can be started as an instance.
- JSON blank overlay is consistent with the placeholder assert.
- The Repo Wiki selection model always forms a complete Selection; settings E 2 E no longer carry unnecessary modelless scenarios.
- MP-UI-01 /I 08 ̊OTB 08 - 10 ̊QR-E 2 E- 09 has a clear root cause and response test, which does not change assert by conjecture.
- Current All cases with environmental conditions on the affected list are approved; the environment skips items separately.
- The deletecurrent family display and connectionselection will still need to be retained, and the deleted account API provider will not be restored; there will be no new second set of configuration or Registry authority, without the need for a specific model ID to drive production behavior.
- Independent implementation of the full reporting of the results of each failure, running of the evidence, unresolved items and final review.
- Final submission uses Conventional Commit, and includes a current Agent session trailer; no guesses or submissions can be made without a valid Session ID.
