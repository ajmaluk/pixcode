# Todo 84: Model Selection Missing Reasoning and the crossover with the Assisted Requestpolicy

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: The modification and phase acceptance have been completed by Todo 88 R 11; 2026-09-08 syncstate. Active Option Model for the highest file has been implemented and is no longer in development; the full-length unrunning model is still in the Todo 88 record, without claiming to have been fully approved.
>
> The date of the event is 2026-09-05
>
> Relation: Discrimination agreement on the absence of reasoning, inefficiency and auxiliary calls in the Todo 58, Todo 60, Todo 63, Todo 70, Todo 81, and the following:

## The background

2026-09-07 user clearly corrected: When the user activates selection of the new model, the highest ranking `values.at(-1)` of the model current order level is used. historyrestore,persistenceselection missing or level invalid, still retains model status and clears the empty level.

The two are different product movements, and mergesemantics cannot be achieved in a unified way. Select the entry point explicitly constructs the complete Selection, which is not the default in Option Spec new, nor does it allow the ModelFactory or request layer to stealthily add value. The support request still uses the minimum level at its call point.

## The final rule

### 1. Distinguish between active selection modules and existing selection restore

```text
User-activated selection New model
    -> The highest level of target models Reasoning level
    -> The new level is formed Selection

Restore or Revalidation already available Selection
    -> Save the valid value, clear the missing part
```

```text
Model Selection
      |
      v
current Registry validation
      |
  +---+----------------------+
  |                          |
Provider/Model Ineffective       Provider/Model Effective
  |                          |
The whole thing Selection Empty       validation reasoning
                             |
                    +--------+--------+
                    |                 |
                 Effective              The lack of/Failed
                    |                 |
                 Keeping             Keeping Provider/Model
                                 reasoning Empty
```

- The user actively switches the model to the target model `values.at(-1)`, without the source model level; no counterfeit level when there is no legitimate candidate level.
- Readpersistence Selection,readhistory Selection,configurationrefresh After reconvalidation after selection, follow the above rule of leaving the empty, not the highest ranking.
- This ruling does not change the initial model, recent or configured default priority of the new Composer alone, nor does it change the same model/level connection rule for account switching.
- Reasoning Selection is not allowed to enter normal model execution; Composer waits for user to re-selectionlevel.
- When the Provider or Model is not present, it is impossible to guess the identity, and the entire Selection is empty.
- Normal Composer displays only empty, non-volatile generalized migration failure notifications for failure Reasoning; the executable task (such as Automation, which may still run Off-Peak) cannot continue running in its original error location prompt along the scenographic prompt range of Todo 81.

### 2. Supported request independence, explicit selection level

The auxiliary request does not fix or replenish the entire Model Selection, but explicitly constructs the temporary request parameter in a call:

```text
Calling for assistance
  |
  +-- Title
  +-- Memory / Recall
  +-- Connectivity Test
  +-- Goal Completion Verification
  +-- Other clearly marked as sidecar The request
  |
  `--> reasoning = optionSpecs.reasoningLevel.values[0]
      maxOutputTokens = The budget of the call party is clearly limited
```

- The assisted call cannot be rewritten as Composer, Session or Persistence Selection.
- The lowest level policy only appears when the auxiliary call constructs parameters, and cannot be sunk to the default value of Model Selection.
- Goal Main Execution and Goal continuation are not included in the low-cost assistance request, continue using the current complete Model Selection; only Goal Completion Verification uses the assistance policy.
- The connectiontestcontinue explicitly uses the minimum level, not relying on the reasoning state of the current Composer.

## The application has been closed by Todo 88, with the acceptance requirement reserved)

1. Restore the user actively selects the template to take the highest Reasoning public constructed entry point and call, and to supplement the difference test left blank with the historyyrestore; the add-on will not be lowered to the execution layer.
2. Ensure that all normal Selection requests valid Reasoning before entering execution; prohibit ModelFactory or other lower silent supplement levels.
3. Keep and unify the Provider/Model invalidity of the whole empty Reasoning invalidity of the restoresemantics of the empty Reasoning template.
4. Check Composer, Session restore, Model Selection View, Automation, Off-Peak, Subagent, Bot, Repo Wiki and other consumers to avoid their own reassessment or adjustment of Reasoning.
5. Clear the call points and test boundaries of the assistance request, especially confirm Goal that the main executive will not go wrong with `auxiliaryModelOptions`, and use the minimum level of Goal Completion Verification.
6. Cleanup and the old high-level default replenish the names, comments, documents and tests associated with the old rule, avoiding maintaining bridge logic.

## Acceptance Standards

- After the user actively selects the new model, the default level is the highest current ranking of the model; persistence/historyrestore and selection validationdiscovery are missing or invalidated.
- The entire Selection is empty when the Provider/Model fails; the model status remains when the Reasoning fails separately.
- Composer can recognize empty Reasoning and request user re-selection, but does not display irreparable generalized migration notifications.
- Automation can continue to perform Off-Peak tasks that will not run when the Selection is empty and will give an understandable error prompt in the original task location.
- Goal Completion Verification uses the current full selection; Goal Completion Verification uses the minimum Reasoning and your own output budget.
- Support requests such as Title, Memory, Connectivity are still explicitly entered at the lowest level, and no persistence selection is modified.
- The directed test covers new builds, persistence restore, registry changes, composer, goal, automation, connectionontest, and passes through full-scale typecheck, lint and existing E 2 E regression.

## The first is the implementation of the 2026-09-05 record.

The following is a historical record of the original implementation, not the current behavior. `a43049c265d` has cancelled the top-level proxy selection; this has been corrected by Todo 88 R 11 in accordance with the new 2026-09-07 decision, based on a close acceptance of the post-conception, rather than the following old testresult.

- Normal Selection: Provider/Model identity reservation, Reasoning missing or invalidated; delete Registry fallback and automatically uppercase. `normalizeModelSelection`
- Composer,Repo Wiki,Session Facade and Registry selectionentry point are no longer animated by the highest Reasoning; model switching can be done as a savemodel, and explicit selection Reasoning must be performed afterwards.
- `resolveRegistryThoughtLevel` no longer returns missing or illegal values to the highest file; `setModel` only allows Reasoning to temporarily store missing values at the UI selection boundary, without loosening the execution validation of the official Runtime/ModelFactory.
- Keep the minimum grade policy of `auxiliaryModelOptions`; Goal main execution and continuation unchanged, Goal Completion Verification continue using the auxiliary policy.
- The following are the routing tests: Provider `pnpm typecheck` tests, Bootstrap 35 tests, UI `pnpm lint` tests, Core 84 tests, and 7 and 36 tests, which are used by Lint to keep the workspace warnings and no errors.

## The following is a list of the most commonly used methods for calculating the value of a data set. 2026-09-08

- [The R Z Z Z Z Q Q Q Q Q Q Z of Todo 88 11](todo-88-provider-audit-regression-repair.md) has built up the Composer, scheduled task, time-to-peak task, Subagent, wiki, and active selection modules for public top-level architecture, and has complemented the two entry points of Bot `/model`. The historyrestore missing level remains empty and is not a ModelFactory value.
- There is also evidence: selectionconfiguration/Facade/Composer 33 article passed; Bot service 93 / 93; Pro `desktop-e2e-20260907-163541-147` 3 / 3, and I 20 actual sub-requestverify. The results of the sync test are not re-running.
- The limitations of the full desktop/mobile number not running along the Todo 88. Subsequent migration to environment dependence, original intent protection and old field special audits were undertaken by Todo 96 / 97, without re-classifying the highest-level functions as unimplemented.

## Non-targeted

- Provider Config sublayer or Personal Provider Instance structure is not redesigned; the contents are the responsibility of Todo 76.
- Products that do not modify Goal semantics, queuesemantics or complete verification processes are excluded from model-level attribution.
- The `default` field of the minimum levelwrite Model Config does not support the call.
