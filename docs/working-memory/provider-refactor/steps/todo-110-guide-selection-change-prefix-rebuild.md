# Todo 110: Re-parsled with the guide and selection, but not triggered

> state: real Runtime requestverify and review completed; new desktop GS/P 06 unrealized running I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## Target and highest priority decisions

The difference between the two is that** the Model is performed by re-parsing** and** the Model Selection changes**.

- When Guide carries ModelSelection, even if the selection is unchanged, it must re-parse configuration,validation and create Model execution through the current unified entry point; the same Provider,model and level do not represent configuration without update.
- The newly resolved Model is used for subsequent requests; it cannot be used to repeat the old Model, skip the configuration resolution, or continue to use the old execution parameters due to Selection.
- Only Selection itself changed and the Trigger Guide's Cutting System Front was rebuilt. The model cannot be returned to the model as a condition of changing the model object from the previous object.
- This round only corrects the above trigger conditions, does not fix the output style freeze problem, does not reconstruct the Provider, Selection, accountsync or Guide scheduling architecture.

The present civilization does replace the same selection in the discussion of the model with the old Model, without invoking the model factory model; it cannot be implemented according to the original model.

## Current issues and related entry points

- `apps/pixcode-cli/packages/core/src/runtime/methods/turn-model.ts`'s `applySubmissionExecutionState()` will create and return Model after receiving Selection. Selection comparisons control only Session modelselectiononevent, and do not prevent returning Model.
- `apps/pixcode-cli/packages/core/src/runtime/methods/turn-guide-drain.ts` current only judges `if (guideModel)`, immediately replaces the Model execution and calls `rebuildContextPrefix()`; the error is to confuse the Model acquisition with the switching occurring.
- The new Turn/compact path for `apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts` also uses the above public functions, which cannot disrupt these calls by modifying the public behavior for Guide.
- The selection of the session save may differ from the execution model of the current Loop that is already binding: the entry point of the bot can update the session. So, does the guide change the execution selection to match the actual Model of the current Loop, rather than just the variable Session value?

## Link expected

```text
Guide The next time we set model-step The border is consumed
  -> Additional regular Guide The official
  -> Selection of the current before record switching Loop Model)
  -> The original Unified Entry Point is re-arranged / validation / create Model
  -> The following update request is used to execute Model
  -> Comparison Guide Selection and execute selection before switching
       The same -> Trigger not cutting System Rebuilding of the front
       Different -> Using existing shapes System Rebuilding of the front
  -> The input is typically done in a pattern, attribution, etc. Guide Treatment

Model request has been issued -> Continue using original binding, not rewritten in the middle
```

## Implementation of the requirements

1. Selection comparisons include `providerId`, `modelId`, `options.reasoningLevel`, following the existing full Selection agreement; changing Provider, changing model, changing rational level is all the same. Not by display name, object reference or model configuration.
2. The `model` and `selectionChanged` are expressed in the appropriate existing boundaries. It can be done by small return results or Guide local computations; no need to add a state service, cache or repeated persistencefield for a boolean fact.
3. `selectionChanged` controls only the pre-build exclusive to the model, and does not control whether to re-parse the Model. Selection is the same but the actual request must be used with the configuration of the new Model when configurationupdate occurs.
4. The same code is not returned in advance with the same code selection at the start of the public application function; the old model is not bypassed by the `preparedModel`. The usual modelcreate and the already prepared-model uses of the new Turn remain the same.
5. Preserving the existing semantics of Session selections submit, persistence and event; Session change event and current execution are not the same judgment as whether to reconstruct the prefix, and cannot simply be replaced with the same bullet value. Regular Session/Executive/Guide 3rd party selection does not produce a false model switching event when the three parties are consistent.
6. The correct format of Guide, mode update, query / message, attribution, tool limit merge, repeat tool detection reset is still working and cannot be skipped without rebuilding the frontend. The Guide without Selection follows the original behavior.
7. When you actually change a model, continue to use existing factory validation and change borders, without stealthily replacing it with another model, without swallowing up the failure to resolve. The execution level temporary binding, Off-Peak and inheritance protection remains unchanged.
8. In the correction, leaving Chinese notes, explaining the configuration of the array is not the same as selection variable array. The second set of request parameters is not new, following the Unified Model Downstream Consumption Mechanism.
9. In the updateexisting Specs/Function Graph, the SlideGuide always creates and rebuilds a generalized statement of the context of the model, explicitly re-analysing the different conditions for the pre-configuration; not modifying the entire context freeze agreement.

## Not exactly.

- When the actual cutting is not done, the frontend constructor reads the latest output style, while the reminder still uses the second issue of the outline style. This issue is independently reserved and not declared resolved by completing Todo.
- The second issue is not covered by delete reminder, advance update reminder or refresh freeze configuration.
- No changes to Guide admission, FIFO, submit/save time, desktop continuous and cell phone replayable links, no new forward syncbarrier.
- The user can also use the following commands:

## Test and Acceptance

First complete test, then implement; then complete regression and re-evaluation by the entire group of organizations, not repeat full regression or Pro verify for each small item.

- [x] The same complete Selection, configuration: model factory still calls, then re-parse the Model; no rebuild of System, Guide officially enters the request.
- [x] The same complete Selection,configuration has changed: using observable configuration changes (such as legitimate output limit changes), assert the subsequent actual request with a new configuration, while the System forecast does not change the model logic. The model cannot be just assertive factory calls or just model objects.
- [x] The same Selection plus run mode changes: the mode is normal, the front end is not rebuilt by logical modeling; input attribution and other state processes of Guide are not lost.
- [x] Provider, model, reason level changes: maintain the original true switching behavior, follow up requests to use the new Model, and rebuild the preview according to existing rules.
- [x] Continuous Guide A→B,B→B: Both times were correctly resolved, only the first trigger cutting the front of the model was reconstructed.
- [x] Session saveselection is different from Loop execution selection: Rebuilding conditions based on Loop, Session save / event still follow the original submitsemantics, not mixing two variations judging.
- [x] There is no Selection, no resolution failure, no execution-level temporary binding, and no return path for the next round of continuous selection of the same model.
- [x] After the request to capture the real Runtime and offline testmodel: After the run changes the output style, the same selection is sent to the Guide, which appears in real language, the System prefix does not change; the style freeze problem that claims to be true when the test model is not cut has also been fixed.
- [x] Verify existing Guide Interaction E 2 E, add or update the least distinguishing case; retain the desktop/mobile sharing CLI consumption boundary, and not pass a single end by writing it into a full end desktop.
- [x] The entire batch of the tests were conducted in the following ways: `pnpm typecheck`, `pnpm lint`, public calls reviewed, new Model downstream usage, persistence and absence of freeze semantics.
- [x] update, verify and record and submit remaining restrictions; pending and separately approved statements.

## Completion of the standard

The Guide of the same selection can obtain the updated model configuration, and subsequent requests to correctly use the new Model, but without the error trigger, rebuild the Model System; the actual selection changes are still normal switched. The relevant test and review were completed without the issue of output style freezing being mixed into the repair or complete declaration.

## Implementation and review records

- Compare the complete selection of the `turn-model` with the restart control in the Guide only; compare the old Loop Model with the new Model, rather than the variable Session or object reference. Factory and Session submit logics remain unchanged, with no advance return or prepared-model bypass.
- `guide-model-refresh.test.ts` uses real Runtime to capture requests, the former achieves 5 with the same selection/consecutive Guide scenario failure; the repaired 9 scene is passed with the real Provider/model/level changes, the two-way Session/Loop differences. The outputlimit is updated from 8,000 to 16,000, with the new value being applied to the system, while the text/mode/attribution of the guide is normal.
- 5 file 186 article directed regression through the above test, old Guide test, Runtime model lifecycle/selection, full tool loop, and Core type check passed.
- Reviewed by item: execution scope branches unchanged; no selection; resolve failure; new Turn and prepared-model still running the original path; currentrequest unaffected; tool restrictions; repeat tool detection; message/query update still outside the rebuilding judgment. No sync/persistence/projection state has been added, and no second output style freeze has been touched.
- GS/P 06 with the actual first round/consecutive Guide request for assert, catalog/matrix sync. The new E 2 E assert is not yet fully verified on the desktop, and cannot be used with the old formal tag as if it had been adopted.
