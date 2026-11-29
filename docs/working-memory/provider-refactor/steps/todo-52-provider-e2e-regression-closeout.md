# The first is the "Code of the Clock" and the second is the "Code of the Clock". 52 2

> currentstate(2026-09-09): Thisverify Todo is closed, the remaining items are taken over by [Todo102](todo-102-verification-debt-closeout.md) alone and are no longer in standalone sequence. The following state and failure are historical records, and close does not indicate that the original failure has been passed.

> State: Finished
>
> The date of the event is 2026-08-31
>
> The report was published in the journal Science and Technology. [`../research/e2e-regression-analysis-2026-08-31.md`](../research/e2e-regression-analysis-2026-08-31.md)

## 1. Target

Provider Rebuilt Destroyed 37 Bar Desktop E 2 E is not a separate product issue for 37. This Todo unifies their testing infrastructure with drift, outdated product behavior and limited discretionary boundaries, and no longer deals with individual case-specific remedies.

The round was based on the Provider assumption that part of the Family behaviour coverage that is still present in the current product will be deleted in advance. The subsequent ruling specified that account providers Family, Structured Connection Selection and Family In-Connection switching continue to be retained, so the final boundary of Todo was amended to:

```text
current Family / Connection Selection The Act
                └── Structured by current selection Restore coverage

Old mode / selectedKey Unrelease Compatible behavior
                └── Continuelete, not restorecompatible

Account, model, request and restore behavior
                └── Independence Provider Repair of identity
```

Restore Family Case is not a newcompatible layer, nor does it translate the old `mode/selectedKey` into another transition structure. All cases are directly using the current `providerFamilyConnectionSelections`, the official account mock and the current Resolver.

## 2. Confirmed common root cause

| The root cause                                                            | The scope of impact                                                                 | Directions of treatment                                                                                            |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Account scene disguised as Personal API-key Provider                      | CTP, QR, CPUW, Restart, Transition, Turbo                                           | Only the Preparationaccount API, Credential and Product Facts, created by Resolver as an official Account Provider |
| The test still writes the old Family mode/selectedKey                     | Migration                                                                           | delete old format compatible, not restore                                                                          |
| Current Family connection selection Missing coverage                      | CTP, Restart, Transition, Off-Peak                                                  | The `providerFamilyConnectionSelections` restore is a structured proof of formal behavior.                         |
| CW/OTB/I 08 waiting for the deleted Workspace Registry push log           | CW, OTB, I08                                                                        | Cold start by real request; Personal Hot Update Unified waiting for 2 seconds                                      |
| Bot harness is back empty Model Selection View                            | The following is the list of the official languages of the Republic of Moldova. 4 2 | Use the least non-empty Selection fixture                                                                          |
| Subagent E 2 E is still reading and writing the old double map            | I 20 and neighbouring Settings E 2 E                                                | deletecompatible reader, unified current structured selection                                                      |
| Upgrade WebView Helper to make the page origin visible when mock controls | CPUW-01/03                                                                          | Use the explicit mock control URL to see the official account refreshresult                                        |

## 3. Official E 2 E input chain

```text
E2E The scene input
├─ Built-in ConfigThe real file
├─ Personal Provider OverlayUser configuration only
├─ Account API / Credential MockThe facts of account and plan
└─ Persisted Model SelectionJust a cold start Case)
                |
                v
        Officially Resolver / Registry
                |
                v
         Model Selection View
                |
                v
       UI Operations / Officially Model request
                |
                v
     request, restore, card and product stateassert
```

E 2 E is prohibited from directly constructing Effective Provider, Registry Snapshot, Account Personal API Keytest or a dedicated executable state.

## 4. Public test infrastructure

### 4.1 Personal Provider fixture

This round of re-use and narrowing of existing `seedPersonalProviderConfig(...)`, `seedReplayProvider(...)` and `createAndConfigurePersonalProvider(...)` is responsible for:

- create Personal Provider;
- Personal Overlay for a common built-in provider;
- save API Key,Endpoint,Schema,Personal model members/order/rules;
- Replicate the existing Personal Config Repository/codec without copying the file format.

The case is now officially fixed and no longer uses them to fake an account provider. History Case that is still in manual-review pending, and has not been upgraded, does not formally cover the cost cycle; they will be upgraded to corresponding product behavior or Family show regular time separately migration, and cannot be used as a reason to restore old compatible.

### 4.2 Account scene fixture

The `seedAccountScenario(...)` is not a generic `coding-plan-mock-env.ts`. The existing Coding Plan mock is already an account upstream scenario organizer, and continues to be provided by `wdio.conf.ts`, and the test Credential Store together, rather than injecting Account Config.

The following is a list of the official languages of the United States:

- Control accounts, plans, quotas, activities, reset opportunities, etc.
- The first is to write a formal test credential store.
- Provide Start Plan allowed models, Individual/Team entitlement and the necessary organization/project information;
- Account Resolver is a multi-user account provider.

It does not write Family Selection, does not write Account Provider to Personal Config, and does not directly control the Registry.

### 4.3 `seedPersistedModelSelection(...)`

The restore case is used for cold start only, restore case, atom save:

```ts
{
  providerId,
  modelId,
  options: { reasoningLevel },
}
```

`seedLastSelectedModel()` / `seedLastSelectedThoughtLevel()` is retired, avoiding test manufacturing and tear selection.

### 4.4 `waitForSelectableModel(...)`

The `providerId/modelId` can be selected through the official Selection View. It does not query or inject Registry Intermediate mode, and does not replace executable facts with Settings cards.

### 4.5 `waitForProviderConfigPolling()`

Personal Config is allowed to exist when consumed by a run-in Agent:

```ts
const PROVIDER_CONFIG_POLLING_SETTLE_MS = 2_000;
```

- Current production rounds are approximately 1 seconds, while E 2 E unified the 2 second adjustment surplus;
- If CI proves that the 2 second is still insufficient, it can only be increased to 3 second in this case;
- It is only used for Personal Config hot-updates.
- Cold start, account refresh and process of the signal that has been officially completed are not required;
- The wait-and-end is not conditional, but is ultimately proven by actual request, model selection or product assert.

### 4.6 Bot Minimum Selection Fixture

Both the bot service harness and the standalone streaming-card harness share a minimum, non-empty, valid Model Selection View. It is only responsible for getting the Bot into the formal model execution, not introducing the full Account environment, nor changing the card/terminal assert.

## 5. Delete Subagent unrelease compatible

The following is the list of the official dates of the 8 month: 25

```text
builtInModelOverrides
builtInThoughtLevelOverrides
```

merge is:

```text
builtInModelSelectionOverrides
```

The `agents-state.json` reader is still in use today. The format is not yet available and this round does not take on compatiblemigration:

1. The `readAgentStateFile()` is read only by `builtInModelSelectionOverrides`;
2. `normalizeBuiltInSelectionOverrides()` delete legacy model/thought parameters, and shrink to current structure parser when necessary;
3. The first is to delete legacy reader.
4. I 20, Settings Subagent E 2 E and `wdio.conf.ts` fixture are all written only, only assertcurrent structures;
5. `rg` proves that the old double map is zero in the formal code, monogram and E 2 E.

I 20 itself retains: it continues to prove that after Settings saveselection, the child request is cold-started using the full Provider/Model/Reasoning Selection.

## 6. Case is a matrix of the order of the case

### 6.1 Continuedelete: 3 article old format compatible Case

These cases only verify unreleased old `mode/selectedKey` storagemigration, and are not part of current Family product behavior. It is not necessary to restore Family, but to restore the old format compatible.

| Original number | Case       | delete the reason                            |
| --------------: | ---------- | -------------------------------------------- |
|              27 | I32/MP-M01 | Old mode/selectedKey migration               |
|              28 | I33/MP-M02 | Team Plan selectedKey identity migration     |
|              29 | I34/MP-M03 | Repair selected key for missing organization |

The following is the list of files that can be accessed:

- `conversation-session-model-provider-selected-key-migration.test.ts`; Family settings switching, currentconnection restoration and backtracking are still formal product behaviors, and must use a current structured selection restore original Case or create equivalent coverage.

### 6.2 Repaired clearly: 24

| Original number | Case group                         | Clearly dealt with                                                                                                                                                                 |
| --------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1-4             | Bot                                | Use the shared minimum Selection fixture to save the original card, terminal, AskUserQuestion assert                                                                               |
| 5-17            | CTP/QR                             | Use the official Account Scenario; restore Family connection menu, switch with OAuth restore, and save activity, quotas, context, reset opportunity and compiler reminders asserts |
| 20              | I20 Subagent                       | delete old pairs of maps compatible, convert to structured selection, keep cold boot child request                                                                                 |
| 21              | CW01-CW04                          | delete old Registry log parser; after initiation verified by limits,Compact and cold restorerequest                                                                                |
| 22              | OTB                                | delete revision log comparison; Personal Hot Update Unified waiting for 2 seconds, keeping budget/requestassert                                                                    |
| 23              | I08                                | delete the old revision barrier; wait for 2 seconds after the model appears and assert the initial Provider ID                                                                     |
| 24              | I26/MP-R02                         | Using the official Account Provider and Atom persisted selection, retain the non-first model restore                                                                               |
| 25-26           | I27/MP-R03, I28/MP-R04             | Using structured Family selection restorecurrentconnection back to backsemantics                                                                                                   |
| 30-32           | I29/MP-S01, I30/MP-S02, I31/MP-S03 | Using structured Family selection restoreconnection switching, draft retention and Plan reconciliation                                                                             |
| 33-37           | Turbo                              | Using the official Account Provider and Atom selection, retain binary reasoning, switch, delay backpack and requestassert                                                          |

Model ID can be used as a real Built-in Config fixture, as it appears in the test; the production code must not be restored to the model ID branch.

### 6.3 Has been restored: Upgrade WebView 2

CPUW-01 /CPUW-03 Retention and purchase of user-visible behavior is closed as follows:

```text
purchase completed
    |
    v
close WebView + refresh Account Data from the
    |
    +--> refreshcurrentaccount Provider
    +--> PixCode The scene is simultaneously refreshing Team Plan products
    `--> No more reading or asserting Account Provider of Personal API Key / enabled The old state
```

The following is a list of the most common types of medical malpractice:

- The mock control plane uses the explicit `PIXCODE_CODING_PLAN_UPGRADE_MOCK_BASE_URL`;
- The user can also access the user's account with the user's account.
- Not asserts the old `enabled`, Family current selection or private credential;
- Using a refreshrequest as the official result of the event completing WebView; model selection changes are not defined by the purchasesedialogtest substitute.

## 7. Implemented in order

1. update E 2 E case catalog, coverage matrix, and formally delete the 11 post-dated behavior;
2. Add a unified Personal Config polling barrier and Bot Minimum Selection fixture;
3. delete Subagent unrelease dual map reader, and migrate adjacent Settings,Runtime with CLI bootstrap test;
4. Repair the Bot 4 article with CTP/QR retention scene;
5. The first is the CW, OTB, I 08, I 26, Turbo Recovery and Turbo Switch.
6. The 2 article upgrade WebView Case;
7. Restore Off-Peak Team Plan pending Case, and convert to Family Selection with current structured use;
8. Remove the remainder of the corresponding unit contract catalog mock/fixture that has been deleted;
9. In macOS, the virtual machine runs the formal Desktop E 2 E group by group, and then runs root typecheck, lint, unit and coverage audit.

## 8. Test and acceptance

### 8.1 Mechanical cleanup

`rg` proves that the following is zeroed in the official code with the corresponding E 2 E:

- `modelProviderFamilyModes`;
- `modelProviderFamilySelectedKeys`;
- The old `modelProviderFamilyModes` / `modelProviderFamilySelectedKeys` compatible dependent; the current `providerFamilyConnectionSelections` is the official product state and must be maintained;
- `builtInModelOverrides`;
- `builtInThoughtLevelOverrides`;
- `seedReplayProvider(account:*)` in the official case of this round of promotion/repair;
- `workspace_update_provider_registry.completed`;
- Account Provider Personal API Key fixture.

### 8.2 Behavior accepted

- Account E 2 E is a preparation upstream account fact, created by the official Resolver as an Account Provider;
- Bot harness can be used to access real model execution, interactive lifecycleassertrestore;
- The Subagent is a persistence only complete structured selection;
- Personal Hot Update only shares one 2 second settle helper;
- Cold start and Account refresh are not dependent on fixed sleep;
- The remaining case must execute the original business assert, not just assert fixture preparationsuccess;
- The case was deleted from the catalog, coverage matrix, Docker preset and fixture manifest and was deleted.

### 8.3 Verifycommand

- The case is a fixed check.
- Native Desktop E 2 E with the necessary case-local replay;
- delete/modify the formal case to run `pnpm audit:conversation-session-coverage`;
- `pnpm --filter @pixcode/desktop typecheck:e2e`;
- `pnpm typecheck`;
- `pnpm lint`;
- This round of file format check with `git diff --check`.

## 9. Finished the result

- Todo 53 has been merged into Todo, and there is no second Registry polling program;
- 11 article lost product object original failure E 2 E has been deleted, and another deleted article 1 of the same class pending Off-Peak Team Plan Case;
- 24 E is valid E 2 E uses the formal input chain and restores the original business assert;
- 2 Upgrade E 2 E has closed the button to close WebView + official refreshaccount data.
- E 2 E helper does not copy Effective Provider/Registry Snapshot, nor does it have new Family Selection compatible;
- Unreleased Subagent dual map reader and testinput to zero;
- The Turbo Case clearly distinguishes the composer's intention to submit the next time from the recent selection persistence after the accepted submission.
- Total quantity of units exposed to deleted fixture/catalog mock single measurement residues have been synchronized removed.

## 10. Verify the evidence

> 2026-09-01: The Provider Case that was retained by Todo on the MacBook Pro has been restored and the Account Draft Selection, Provider Template Fixture and OpenAI `max_completion_tokens` have been removed after the Todo 55/56 was exposed. The latest Case-level artifact and environment blocker are set to Todo 57 section 9; the following 2026-08-31 results are retained as first-time closure traces. 57

The following is the list of the most commonly used operating systems for macOS: 2

| Scope                             | result | Artifact                          |
| --------------------------------- | -----: | --------------------------------- |
| Bot automation / Feishu lifecycle |    5/5 | The group operates through        |
| Coding Plan Team / quota reset    |  15/15 | `desktop-e2e-20260831-171119-096` |
| Built-in Subagent model selection |    1/1 | `desktop-e2e-20260831-173054-696` |
| Provider restart recovery         |    2/2 | `desktop-e2e-20260831-174125-075` |
| Turbo recovery                    |    3/3 | `desktop-e2e-20260831-175604-388` |
| Turbo switch                      |    3/3 | `desktop-e2e-20260831-180819-116` |
| Upgrade WebView refresh           |    2/2 | `desktop-e2e-20260831-180913-613` |
| Custom Provider add/send          |    1/1 | `desktop-e2e-20260831-152917-333` |

The warehouse veriy:

- The first is the "City of the Dead". `pnpm typecheck`
- `pnpm lint`: Passed, only warehouses have warning;
- The first is the "City of the Dead". `pnpm --filter @pixcode/desktop typecheck:e2e`
- Modified `oxfmt` file: By; the full-story `pnpm fmt:check` was blocked by the existing HTML grammar and `gb2312.js` read issues of the Electron document example;
- `pnpm audit:conversation-session-coverage`: This round of generated docs, manifests and fixture are consistent; still blocked by independent `conversation-session-hooks-lifecycle` request ledger sequence/metadata baseline issues;
- `pnpm test:unit`: First run discovery and elimination of the remaining 8 old fixture/catalog mock contract; finally 1492 Test Files, 12745 Tests pass, 1 file and 25 test by depot configuration jumped.
