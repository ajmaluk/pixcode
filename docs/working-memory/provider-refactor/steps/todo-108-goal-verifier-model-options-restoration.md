# Todo 108: restore Goal Verifier's thinking rank and outputlimit

> State: Implementation, Verifier, actual request test and individual review completed. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## Target and judgement

Goal Verifier uses the Verify model and the Thinking configuration of the Session at the start of Verify, using the outputlimit of the current configuration system; it cannot be forced to lower the Thinking Level or to substitute the 5,000 Token cap for internal calls.

Restore original product semantics, retain current Provider/ModelSelection/ModelFactory abstract, and do not restore old interface or old configuration sources.

## Confirmed facts and causes

- The remote `main` has been verified as `e7921fb5d484d9c9d22d2e638064163fd13143a6`. The `defaultModelRef` and `modelProviderOptions`, which were the beginning of the Verifier readverify, have no independent coverage of the thinking level.
- `resolveNormalRequestMaxOutputTokens` uses the Model-parsed `maxOutputTokens`; the valid value is used, missing or invalid to generate the base 32,000. 32,000 is not a cap, and Verifier has no exclusive 5,000 restrictions.
- Current Verifier still pre-read Session ModelSelection and create Model, but submit `5aaddd0bdf` to change the request parameter to `auxiliaryModelOptions(model)`: compel `reasoningLevel.values[0]`, and settings `min(5000, maxOutputTokens.max)`.
- The root of this is to incorporate Goal Verifier into the low-cost assistance call policy; the implementation of the Unified Call changes business behavior at the same time, not just the interface migration.
- The code is `apps/pixcode-cli/packages/core/src/runtime/methods/target-completion-verification.ts`, `apps/pixcode-cli/packages/core/src/model/auxiliary-model-options.ts`.

## Implementation of the requirements

1. Remove Verifier for the use of the above-mentioned 5,000 cover policy. The request inherits the thinking configuration of the created Model, without the option of selecting the minimum, highest or close file.
2. The outputlimit follows the current unified model configuration and requestrule, not the Verifier new budget, bottom or cover. 32,000 of the main is only used as a history behavior statement; the integrity of current configuration is uniquely guaranteed not to reintroduce old Runtime fallback for restore behavior.
3. Model is determined at the beginning of verification; this time the request, retry and usage are attributed to the same execution Model. Verify midway to modify Session selection, no modification of the Verifier that has already started, and no rewrite of the Verifier parameters in Session.

   ```text
   Verify is starting
     -> read Session ModelSelection
     -> Execute the existing unified entry pointcreate Model
     -> request / retry / The use attribution shared Model

   During the period Session Selected -> The execution of the newcreate only affects the
   ```

4. Not to be completely modified or deleted `auxiliaryModelOptions`; other calls such as title generation are not covered by this round of restore.
5. No changes to the Verifier Prompt, result analysis, failure processing, cancellation, start plan retry, message projection or Provider authentication mechanism; no new account architecture is implemented on the spur of the moment.

## The following is a list of the most commonly used methods of calculating the value of a currency in the United States. 2026-09-10

The new Verifier is based on local deleteerrorpolicy, with no special configuration layers, parameters or auxiliary functions:

1. Preserving the existing execution bindingentry points of `getSessionModelSelection()` and `createRuntimeModel(...)`.
2. Delete Verifier to import and call `auxiliaryModelOptions` directly in the `generateText` request:

   ```ts
   options: {
     maxOutputTokens: input.model.optionSpecs.maxOutputTokens.max,
   },
   ```

3. The `reasoningLevel` coverage is not transmitted, merge the already binding parameters and unify validation by the existing Model request preparation logic. Verifier does not re-judge the level name or selection default file.
4. The `turn-model-step.ts` explicitly uses the outputlimit of the model declaration, the ModelFactory is not responsible for filling the requeststoutput budget; the Verifier follows the same boundary. `options`
5. The `auxiliaryModelOptions` is not a comprehensive modification of the `defaultModelRef`, does not restore the old `modelProviderOptions` / 32,000 readpath, does not add substrate or new budget constants.
6. A short Chinese note on the modification explains that Verifier cannot use a low-cost backup call-down/cover policy. The first is that the value of the data is not directly valued.

## Test and Acceptance

- [x] First, complete the differentiable regression test, then modify the code; asert the actual parameters used after the Model request merge, not just the Selection when assertcreate.
- [x] Session selection is not the minimum file (e.g. high/max), verify the actual request along that level; the close file is also kept, not forced to open.
- [x] When not explicitly specified the thinking level, Verifier does not add a set of default policies following the current Unified Model parsing semantics.
- [x] outputlimit greater than 5,000; lower than 5,000 follows model configuration; covers 64,000, preventing error in restoring to a uniform 32,000 cover.
- [x] In verify, select the Session, retry and usage record to run the Model; Session is not contaminated by the Assisted Parameters.
- [x] Review other auxiliary call parameters, message projection, cancellation and retrypath in Verifier.
- [x] Perform the relevant orientation tests, type checks and lint by batch; review whether the business restore is meeting the current abstract simultaneously, without repeating full regression or Pro verify for small changes per item.
- [x] update implemented with veriyrecord, submit code; untested sections explicitly state that not to write local parameter capture to true providerverify passes.

## Completion of the standard

Verifier no longer requires a downgrade; no longer adds additional coverage to 5,000; maintains a unified Model create and already binding execution boundary, and the corresponding regression is passed and reviewed. The document is not the same as a complete repair.

## Implementation and review records

- delete the Verifier Assisted Calling Policy; only express the outputlimit of the current Model, without adding an Assisted Layer or budget fallback.
- The new `adapters/tests/goal-verifier-model-options.test.ts`: real Runtime + SQLite + ExecutableModel request preparation, capturing after-merge parameters. Repaired three previous high/max/no-obvious level failures, and after repair 5 / 5 passed, including 4,000, 64,000, 128,000 and Session re-selection during Start busy retry.
- Core has verifier/verification oriented 22 through: use binding, cancellation, retry, media projection, target loop and queue boundary maintaining. The policy statement of 5,000 was corrected.
- Reviewed by item: Factory/Selection entry point unchanged; Verify only binding Model once each time; Request, Retry, Usage sharing it; No Session rewriting; Other auxiliary calls and helpers unchanged; Prompt, resolution and failure policy unchanged.
- The root directory `pnpm typecheck` ↓ `pnpm lint` passed through the 41 warning, 0 error; Adapters type check passed through ↓ The final batch regression is alternately closed; the above is for offline local execution evidence, not providers onlineverify.
