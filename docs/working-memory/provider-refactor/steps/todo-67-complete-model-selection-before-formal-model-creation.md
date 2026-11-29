# Todo 67: Selection before the official Model create

> state: Completed
>
> Source: Account Provider connectiontest real-time regression and full execution entry point review

## 1. Background and root causes

The Provider Registry has defined `reasoningLevel` as a necessary fact for selection. ModelFactory only validation and assembly complete Selection, no longer for caller guess missing values.

Although the connectiontest has decided to use the minimum public level `values[0]` of the model Reasoning Spec, the current implementation of the execution sequence error:

```text
Settings page only submitted providerId/modelId
            |
            v
ModelFactory Pre-validation Selection
            |
            X reasoningLevel The lack of

The original plan values[0] The binding happens in Model After creating, it's never going to happen.
```

This is a local failure, not an account plan, request header, credential or server-side network issue.

This round of Review is also incomplete with the same discovery category Selection is also present in Git submit information generation, Subagent explicit modelsave, and Session create split `model` / `thoughtLevel` input. The potential contractual gaps in the obvious Title Generation Model Override are similar.

## 2. Unified Principles

### 2.1 Identity Selection and execute Selection

`ModelSelection` is still available as a model identity in cross-process, history storage and UI selection, so sharing Schema cannot be made Reasoning mandatory.

However, if you enter the execution selection of the official ModelFactory, you must have already included the model support's legitimate `reasoningLevel`:

```text
Identity Selection
      |
      v
I have Registry The selection/Create boundaries
      |
      v
Fully executed Selection
      |
      v
ModelFactory
```

No ModelFactory can be loosened, no Runtime fallback can be restored, no string level can be guessed based on Provider ID, modelId or `off`/`nothink`.

### 2.2 Normal selection and request for assistance

- The last item of the `values` sequence is missing from the levelcontinue when the user selects the normal selection model;
- The supporting request for connectiontest,Git submit information and title generation uses the minimum public level `values[0]`;
- `values[0]` is not equal to the string `disabled`;
- Not new `reasoningLevelPolicy` or another set of default abstractions;
- The output budget continues to be explicitly binding by all support requests.

## 3. Scope of implementation

### 3.1 Provider connectiontest

Connectiontestcontinue is only submitted from the settings page Provider/Model identity. `optionSpecs.reasoningLevel.values[0]`, which has an official Registry of the App/Bootstrap boundary readtarget Model, first forms the complete Selection execution and then calls ModelFactory.

Core maintains its existing support requestbinding:

- `reasoningLevel = values[0]`;
- `maxOutputTokens = min(5000, optionSpecs.maxOutputTokens.max)`.

No account, start, individual, team or specific model branches are added.

### 3.2 Git submit information is generated

The current model provider has returned the full Host Selection. The Git generator must no longer actively delete `options`; the full Selection must be entered into the formal Model create boundary as it is. Core is still binding the minimum level on the actual Git support request, so this will not allow the Git request to use high-level Reasoning along the interaction session.

delete the error of the Reasoning error to delete the old testassert of the complete Selection error.

### 3.3 Subagent is a model of the

The modelselection controls are already missing Reasoning according to Registry display. When save is explicitly a Subagent model, the persistence of the parsed level must be combined with the Provider/Model, and the value cannot be displayed save `undefined`.

The history missing value only allows one-time replenishment at a clear read/migration boundary; ModelFactory is not exhausted.

### 3.4 Session create

The protocol temporarily maintains the compatible field `model` with `thoughtLevel`. The first atomic merger to be built before App/Runtime Config:

- `model.options.reasoningLevel` is used when it exists;
- Otherwise, independent `thoughtLevel` is used;
- When neither exists, normal new selection is done by the official Registry selection boundary, and incomplete selection is not allowed to be forwarded to ModelFactory.

The `setModel` / `setThoughtLevel` is responsible for the session stateevent only and no longer assumes the prerequisite for whether the first Model can be created.

### 3.5 Title Generation Obviously Override

Normal headings generate the current full Session Selection without changing the behavior. If the explicit `titleGeneration.modelSelection` is retained, its production/loading boundary must be guaranteed to be complete and not dependent on the minimum level of re-binding after the create Model. The old entry point without the production call party should be deleted rather than the newcompatible branch.

## 4. Test is ahead

First write the failures test and then change the production code:

1. Using the official Provider Registry and ModelFactory, connectiontestinput only contains the Provider/Model identity, proving that the Adapter eventually receives `values[0]` and a limited output budget;
2. The parameterized API Key, Start Plan, Team Plan, and Provider-specificity are not available.
3. The Git generator retains the full input selection while the official request ends up using `values[0]`;
4. The Reasoning control also saves the legitimate level of the interface display after Subagent switches the model.
5. Session Create split Model/Thought before merging into the App;
6. The official Registry-backed testverify is used to override Title if it is retained.
7. Desktop Provider Settings E 2 E must actually click the connection test button, and not just check the Account page and modelist.

Core's false ModelFactory monotony can be retained for veriy bind behavior, but can no longer be considered Registry vertical proof.

## 5. Finished the standard

- The connectionontest of the Account Provider, API Key Provider, no longer reports a Reasoning failure;
- The connectiontest actually uses `values[0]` and does not identify any specific Provider/model;
- Git, Subagent, Session Create will no longer send incomplete Selection to the ModelFactory;
- The main features of the platform are: regular chat, Compact, Memory, Repo Wiki, Automation, Bot and Off-Peak behavior;
- There is no release of Registry/ModelFactory, and no establishment of a second set of Reasoning default facts;
- Direct single-point measurement, Desktop E 2 E type check, Root `pnpm typecheck` and `pnpm lint` are passed;
- After completion, re-audit all official ModelFactory callpoints and record the actual E 2 E environment limitations that have not yet been verified.

## 6. Implementing the record

The first round of repairs has been completed, with two determinations that will send incomplete Selection to the official ModelFactory entry point:

- Provider connectiontest in the Registry boundary of Bootstrap/Apps adds the `values[0]` of the target model, and then create Model;Core's unified auxiliary request budget remains unchanged;
- Git submit information generates the `options` of the Host Current Selection that is no longer deprived of the `values[0]`. Bootstrap verifies the complete Selection, Core and then unifies the actual support request to.

The regression test uses the real `ProviderRegistry -> ApiProviderModelRuntime -> Core` link to prove that the identity Selection will no longer be in the Factory due to lack of Reasoning failure.

The Subagent settings page has also been modified: When switching to the display model, the controls are written in parallel with the default default level that is displayed in the Registry, and the persistence `high` is no longer displayed. `undefined`

Verification Results: The normal Host calls for Session Create have already merged `model` with `thoughtLevel` before creating; sharing protocolcontinue allows readhistory identity Selection, which cannot be made mandatory for this Bug to make `ModelSelection` completely transformed. Title's apparent Model Override current does not produce a configurationwrite party, so no consumer-free compatible branch has been added. The strict completeness validation of ModelFactory remains unchanged.
