# 09 Off-Peak model selection old projection retired

> The unfinished run and failure positioning of the E 2 was unified by the Todo 78 termination, which is no longer separately sorted.

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../research/model-abstraction-unification-cleanup-audit.md`](../research/model-abstraction-unification-cleanup-audit.md)
>
> The following is a list of the most commonly used names in the United States. [`todo-00-model-abstraction-unification-roadmap.md`](./todo-00-model-abstraction-unification-roadmap.md)

## 1. Tasktarget

delete Off-Peak reverses the new Provider Registry / Effective Model Config as a transition chain to the old `ModelProviderModelConfig`. Off-Peak model candidates, Reasoning Option Spec, submitvalidation and sending validation consume the same Registry model fact; actually execute the continuesubmit standard `ModelSelection`, created by the regular Registry / ModelFactory to create Active Model.

This Todo only captures the boundaries of model selection facts and validation, and does not redesign Off-Peak products:

- The remote `client/configs.offPeak.enable_offpeak_task` continue is responsible for entry point exposure only;
- Account / Coding Plan continue is responsible for account support, ticket access and request period authentication;
- The built-in `builtin:offpeak-idle-plan` Provider continue hide is responsible for the model members and the complete Model Config;
- Off-Peak Task continue has its own form drafts, taskcords and scheduling states;
- idle automatic turn continue uses the execution-scoped standard `ModelSelection`, without modifying Session Selection.

```text
current

Built-in Provider / Model Config
              |
              v
Effective Provider Resolution
              |
              v
buildOffPeakBuiltInModels()
              |
              +--> allowedModels: string[]
              `--> allowedModelConfigs: ModelProviderModelConfig[]
                            |
                            +--> UI Hand-built candidates and Reasoning Control
                            `--> Host From allowedModels[0] Take the default model

target

Full Provider Registry
              |
              | Fixed OFF_PEAK_PROVIDER_ID Read it accurately
              v
Scoped ModelSelectionView
|- revision
`- builtin:offpeak-idle-plan
   `- models[]
      |- modelId
      `- Registry Model Config
         |- properties
         `- optionSpecs.reasoningLevel
              |
              +--> Off-Peak UI draft
              +--> create / editvalidation
              +--> Host defaultselection
              `--> Validation before sending -> ModelSelection -> ModelFactory
```

## 2. Confirmed architectural boundaries

### 2.1 Hidden Provider is not available in the normal model selection view

The `ModelSelectionFacade.getView()` continue to filter the Provider of the `visibility: "hidden"`. This is the correct boundary of the normal user selection, and cannot be relaxed for Off-Peak purposes.

Off-Peak product services only allow the accurate readtarget provider from the full Registry to be set to `OFF_PEAK_PROVIDER_ID` and to generate scoped views using the same projection logic as normal Model Selection. The following entry points are prohibited:

- The standard model selector contains a hidden provider;
- The Renderer query is query-headed by the Provider ID.
- The general escape parameters are `includeHidden`, `trusted`, `executionOnly`, and so on.
- Off-Peak is a full-featured Model Config DTO.

The target can return the existing `ModelSelectionView`, which contains at most one `builtin:offpeak-idle-plan` Provider; or the existing `ModelSelectionProviderView` can be returned directly in the service interface. Regardless of which physical shell of selection, the internal structure of the Provider and Model must be duplicated by the formal Selection View type and the same projector, and the field definition cannot be duplicated.

### 2.2 The Four Facts Keeping Separate

| The facts                                          | Source of authority                                                  | The whole thing is done.                                                          |
| -------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Off-Peak entry point exposures                     | `client/configs.offPeak.enable_offpeak_task`                         | Keep, only with the candidate Registry to form the createentry point gate control |
| Model Config and Model Members                     | Built-in / Account / Personal Full Registry after parsing            | Unified candidates, Reasoning, default model and validation sources               |
| Account support, ticket and request authentication | current Account Access,Off-Peak availability/ticket API,Request Auth | The model is not migrating to Model Config, it is not changing.                   |
| The task draft, selection and scheduling state     | Renderer draft, Off-Peak Task Service/Repo, Scheduler                | Continue is owned by the product itself, not written Session Selection            |

The dynamic `allowedModelIds` of the Account Provider is not involved in the time-slotted modellist. The current Off-Peak model member is a product class member of Hide Built-in Provider; the Coding Plan Account only determines account access and requestauthentication.

### 2.3 Delete old reverse projection

The following model fact bridges are deleted:

- `OffPeakBuiltInModels.allowedModels`;
- `OffPeakBuiltInModels.allowedModelConfigs`;
- `OffPeakClientConfig.allowedModels`;
- `OffPeakClientConfig.allowedModelConfigs`;
- The `buildOffPeakBuiltInModels()` and its former DTOs have constructive responsibilities;
- `createOffPeakModelConfig()`;
- `createLegacyReasoningSpec()`;
- Off-Peak reliance on `ModelProviderModelConfig`, `ModelProviderModality` and `ModelProviderReasoningSpec` is also high.

The DTO is not allowed to retain deprecated alias, double-written or double-migration period. The current branch of the Provider Refactor configuration has not yet been released as a standalone compatible protocol, and this Todo does not design the so-called new or old version compatible.

### 2.4 Product View combines facts only, not reinterpreting facts

The existing `OffPeakClientConfig` has a remote switch and the old DTO, and the name and function are no longer accurate. The return value of the target service should be closed to read-only products similar to `OffPeakClientView` View:

```ts
interface OffPeakClientView {
  readonly enabled: boolean;
  readonly modelSelectionView: ModelSelectionView;
  readonly codingPlanActive?: boolean;
}
```

The target of `enabled` is still:

```text
Product switching hit
AND scoped Registry There is at least one model candidate to create
```

`modelSelectionView` is a product scope projection for Registry View, not a new Config or model fact source. The final physical naming can be minimized by the existing Service type organization when implemented, but the modelfield must not be redefined.

## 3. UI, draft and persistence

### 3.1 UI Direct Read Standards Candidate

`OffPeakEditView` generates the flat model candidate directly from the scoped `ModelSelectionView`:

- Model ID from `provider.models[].modelId`;
- Reasoning level and default values are from `model.config.optionSpecs.reasoningLevel`;
- Reasoning controls to replicate the existing Registry Model Thought Option helper;
- The Provider request parameter is still only consumed by the ModelFactory/Adapter; `reasoningMapping`
- Do not copy Context, Input/Output Format, Tool capability or Provider patch into the Off-Peak draft.

Continue to use the `ModelConfigSelect` flat display mode, but not to bring in the Provider management entry point, session state or inheritance semantics of ordinary conversations.

### 3.2 Draft uses standard Selection semantics

The model draft of the create/edit page should be interpreted in a standard selection:

```ts
{
  providerId: OFF_PEAK_PROVIDER_ID,
  modelId,
  options?: { reasoningLevel?: string }
}
```

When switching models, the Reasoning current value must be reset to the Option Spec resolution of the new model; the model without Reasoning Option Spec does not display the control, nor can the level of the previous model be retained as a submission value.

### 3.3 Does not change the format of the Task database

`PixCodeOffPeakTask.model` and `thoughtLevel` are the product persistence/API boundaries of Off-Peak Task, not the model fact set. This Todo does not require any changes to the SQLite column or service end-task interface:

```text
ModelSelection.modelId                 -> task.model
ModelSelection.options.reasoningLevel  -> task.thoughtLevel
```

The projection is only allowed in the Off-Peak Task submit/read boundary. The implementation must be directed to the `ModelSelection` standard, and cannot be inferred from Model Properties,Reasoning Mapping or Provider API by taskfield reverse.

The new form is always submitted with a clear model. Whether to continue allowing the historytaskrecord to be deleted from `model`, to be processed according to the existing Off-Peak product compatible range, but not to make a default or false Model outside the Registry; only the first one is allowed from the current scoped Registry's orderly candidate when deleted.

### 3.4 Behaviour when saveselection has failed

| The scene                                                          | The Act                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| History / Final-task only model has been removed from the Registry | Continue to show the fact that the string of tasksave is not reinstated in the candidate, nor modified in the task |
| Savemodel is disabled when queued / paused edit                    | display unavailable state and block default save; users need selectioncurrent valid model                          |
| Save's Reasoning level is down                                     | display not available state; save preselection valid level or clear for current defaultsemantics                   |
| Registry update during create                                      | submit boundaries by current Registry Revalidation, not trusting page initial snapshot                             |

It is forbidden to substitute silent as the first and cover the user's original selection.

## 4. Validation and fail-closed

### 4.1 Create and editvalidation

Currentcreate only verifies the title, Prompt, Workspace and permission modes, and edit also deploys the `model` / `thoughtLevel` original library. Before the target actually takes a Ticket or writes a Repo, use the current complete Registry validation standard `ModelSelection`:

```text
Renderer Submission
        |
        v
Host / Service Construction Off-Peak ModelSelection
        |
        v
Full Registry Accurate validation
        |
        +--> Invalid: return the stable localvalidationerror, no request TicketNot written Repo
        `--> Effective: continuecreate or edit
```

The renderer is disabled only for timely feedback, and the host/service validation is the submit boundary, and the UI snapshot is not the only one to trust.

### 4.2 Revalidation before sending

The task may wait longer in the queue, so the current Registry must be validated once again before Scheduler/Host sends:

- Provider does not exist;
- Model does not exist or is out of service;
- Reasoning Level is no longer supported;
- Scoped Provider current has no candidate to be created.

These are definitive configurationerror, which must fail-closed before the model network request and are mapped to Off-Peak permanent dispatch failure: task shift `failed`, stopretry and renaming. The network, the agent lifecycle, etc. may be self-correcting errorcontinue and retreat along the transient.

This Todo does not modify the hidden visibility semantics of ordinary users `ModelSelectionFacade.validate()`; Off-Peak internal validation should directly use the exact selection validation of the full Registry, which cannot be retrofitted with ordinary users' View candidate.

## 5. Mock boundaries

### 5.1 Maintains Off-Peak Mock transit

`PIXCODE_OFFPEAK_MOCK=1` and its Ticket/Availability/lifecycle scenario variables continue for local development and Desktop E 2 E:

- Simulating remote entry point switches and plan display modes;
- Simulating Ticket, queued/ready/active, expiration and kernel sale;
- Simulating availability, quota, 429 and Retry-After;
- Simulating the request period credential and off-peak model API Endpoint.

This Todo does not delete `offPeakMockGateway`, nor does it extend the Mock to ordinary Providers, Official MCPs or produce credential analysis.

### The 5.2 deletemodellisvironment variable is the

I'm going to delete `PIXCODE_OFFPEAK_MOCK_ALLOWED_MODELS`. It derives from the old design remote `client/configs.allowed_models` which was the modelist fact source stage; current real E 2 E does not depend on the variable, and continuous preservation would allow Mock to create a model that does not exist in the Registry.

Targetest chain is:

```text
PIXCODE_OFFPEAK_MOCK
|- Simulation switchingTicket and model services
`- Unsimulated model Registry

test PixCode Built-in Config
`- declaration builtin:offpeak-idle-plan of Provider API and model members
```

When the test requires a custom model, the full fact must be entered through the test PixCode Built-in Config / Built-in Model Rules declaration, and no strings of environment variables, Temporary Model Config, False Model or fallback Model are inserted.

Preserving scenarios such as `PIXCODE_OFFPEAK_MOCK_NO_PLAN` and Ready/Active/Availability/Retry; they simulate the product or service state, without competing with the model Registry for actual ownership.

## 6. Impact on state ownership

### 6.1 Feature Summary

| field            | Content                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Delete Off-Peak Reverse projection of the new Registry to the old Model Config                                       |
| Capability       | Off-Peak Model Selection / Off-Peak Model Execution                                                                  |
| Change layer     | option-source, draft-default, validation, commit-effect, persistence boundary                                        |
| Operating mode   | planning                                                                                                             |
| Primary seeds    | `buildOffPeakBuiltInModels`, `getOffPeakClientConfig`, `OffPeakEditView`, `OffPeakTaskService`, `dispatchOffPeakRun` |
| Out of scope     | The following are the main features of the ticket state machine:                                                     |

### 6.2 UI Surface Matrix

| User scenes               | UI entry point                                                             | Show/draft owner          | The source of the candidate/default                          | validation/gating                                                  | submit and landing                                        | The boundary of patterns                               |
| ------------------------- | -------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------ |
| create the time-to-task   | Automations / New Task Template is entered into `OffPeakEditView`          | Renderer local draft      | Scoped Registry View; first candidate as new default         | The current registry is available for use in the current registry. | `OffPeakTaskService.createTask` -> Ticket + Off-Peak Repo | Desktop local; no new mobile phone/ remote entry point |
| edit queued/paused task   | Automations `OffPeakEditView`                                              | Renderer local draft      | Saveselection; current Registry responsible for availability | stateguard + current Registry                                      | `updateTask` -> Off-Peak Repo                             | No changes to Session Selection                        |
| See the endpoint/run task | The following is a list of the most common types of card used in the game: | The facts have been saved | Save the model/thought string                                | Just read.                                                         | No models submitted                                       | Registry changes not rewriting history                 |

### 6.3 State Owners And Commit Sinks

| State/ Facts                                                                                     | Show or cache                         | Authorized Owner                            | Commit sink / persistence                         |
| ------------------------------------------------------------------------------------------------ | ------------------------------------- | ------------------------------------------- | ------------------------------------------------- |
| Entry point exposure                                                                             | Off-Peak Zustand snapshot             | Remote `client/configs`                     | The unity of the people                           |
| The following is a list of the most commonly used methods of calculating the value of a product: | scoped Selection View                 | Provider Registry                           | The unity of the people                           |
| Plan support and Ticket availability                                                             | Renderer - A snapshot of the deafness | Account Access / Off-Peak Server            | existing Service cache                            |
| create/editdraft                                                                                 | `OffPeakEditView` local state         | Renderer draft                              | The user confirms that the user is not persistent |
| Selected model / thought                                                                         | Projected Task UI                     | Off-Peak Task Service/Repo                  | `off_peak_tasks.model/thought_level`              |
| Practical implementation of the Model                                                            | current automatic turn                | Registry / ModelFactory create Active Model | Not writing Session Selection                     |

### 6.4 Classification of the

| Grade          | Relationships                                         | Why?                                                                                         |
| -------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| must-inspect   | Registry -> scoped Off-Peak Selection View            | New single candidate and Reasoning source                                                    |
| must-inspect   | Off-Peak create/update -> Registry validation         | Avoid ineffective selection by getting a ticket or booking                                   |
| must-inspect   | Scheduler/Host -> dispatch validation -> ModelFactory | The line must be permanently fail-closed                                                     |
| should-inspect | `ModelConfigSelect` / Model Thought helper            | Share demonstration implementation, but the draft and submission remain Off-Peak             |
| conditional    | Mock Gateway / E2E PixCode Built-in Config            | Only affecting local development and E 2 E, not into production model fact                   |
| invariant-only | Account Access / Ticket / Request Auth                | continue is responsible for access to dynamic accessmaterials, not determining model members |
| invariant-only | desktop continuous / mobile replayable                | No changes to execution and restoresemantics, no new mobile end Off-Peak                     |
| invariant-only | Session Selection / App Recent / Queue                | Idle selection only works on automatic turn                                                  |

### 6.5 Graph Drift and its successor Graph Delta

The current Feature Graph has been recorded with `off-peak-model-execution -> provider-registry/model-capabilities`, but the candidate for recordcreate/edit UI has not yet been specified from the scoped Selection View of the Fixed Hide Provider, and the double Registry validation of the submit/send.

The following confirmed semantics have been added to the Todo implementation:

```text
surface.off-peak-creation
  --options-from--> scoped offpeak ModelSelectionView

service.off-peak-task
  --validates-with--> complete Provider Registry

service.off-peak-task
  --persists-selection-boundary-to--> off_peak_tasks model/thought_level

capability.off-peak-model-execution
  --revalidates-before-dispatch-with--> complete Provider Registry
```

The function chartcurrent has a conversion of the conversion of the chart, and the program does not change the chartfile when it is discharged, thus avoiding the chart update of the adjacent work.

## 7. Case and pruning

### 7.1 Has accepted the case

| Case ID | Setup                                                       | Action                                                                                 | Assertions                                                                                            | The evidence layer           |
| ------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------- |
| OPM-01  | There are two createmodels in the hidden Off-Peak Provider. | Open the page                                                                          | Normal selection View does not include the Provider; Off-Peak scoped View includes exactly two models | Provider + Service + UI unit |
| OPM-02  | The model has Reasoning Option Spec                         | Changing model and level                                                               | UI only read values/default; submit as standard Selection semantics                                   | Provider + UI unit           |
| OPM-03  | Model without Reasoning Option Spec                         | From the rational model to the model                                                   | Reasoning control hides, old level does not follow submit leak                                        | UI unit                      |
| OPM-04  | Model or level failed when submit                           | createtask                                                                             | local stability error; not calling takeTicket; not writing Repo                                       | Service unit                 |
| OPM-05  | queued/paused saveselection has been deleted                | edit and save                                                                          | Display unavailable and block save; silently change to the main item                                  | UI + Service unit            |
| OPM-06  | History model has been removed from the Registry            | See the history                                                                        | still display the saved string, not adding it to the candidate or rewriting the record                | UI unit                      |
| OPM-07  | Model/level exit from the Registry                          | Scheduler is sent                                                                      | The network prior to rejection; task permanent failed; not entering transient retry                   | Host/Scheduler unit          |
| OPM-08  | Task unmanifested model and scoped View not empty           | Host resolves default                                                                  | Only take the current view order first, without inferring from Connection/Catalog/False Model         | Host unit                    |
| OPM-09  | `PIXCODE_OFFPEAK_MOCK=1`                                    | The following is a list of the most commonly used names for the name of the company: 2 | Product service is Mock-driven; model candidates are only from test PixCode Built-in Config           | Services + Desktop E2E       |
| OPM-10  | Test attempts to use an unknown model                       | How to create a test registry                                                          | No `PIXCODE_OFFPEAK_MOCK_ALLOWED_MODELS` entry point; specified failure in the absence of full Config | Config + Service unit        |

### 7.2 Pruning is clear

| Combined                                                       | Treatment | Why?                                                                                                                          |
| -------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `/remote` create or edit Off-Peak                              | pruned    | Current products clearly do not support, not due to DTO cleanupnewentry point                                                 |
| The remote workspace off-peak                                  | pruned    | Current Off-Peak is only for Desktop local Workspace                                                                          |
| SaveTask is automatically rewritten after the Registry update  | pruned    | Taskrecordsavehistoryselection; only in editing/sending border validation                                                     |
| Account allowedModelIds filter idle models                     | pruned    | Account is responsible for access and authentication, and does not have a membership in the product model during the lockdown |
| Mock injected into any model                                   | pruned    | The model fact must come from the test PixCode Built-in Config / Registry                                                     |
| Change Session Selection, App Recent or the regular busy queue | pruned    | The execution-scoped idle turn is an invariant of the previous                                                                |

Todo is based on the Provider/Services/UI/Host/Scheduler. The existing Off-Peak Desktop E 2 E is a representative mainchain of the Verify Mock + test PixCode Built-in Config, not a new large-scale Conversation E 2 E, nor a change in the conversation case catalog.

## 8. Implemented in order

### Step A: Spec and Failuretest

- The candidate view, dual validation and Mock model fact boundaries in the update Off-Peak spec;
- For scoped hidden Provider View, UI Reasoning, create/update validation, dispatch permanent failure and Mock PixCode Built-in Config, write the failures test in advance.
- confirm Todo 03 has released the full Registry Model Config type; if Todo 08 has deleted the independent Reasoning State, directly repeat its Selection View helper.

### Step B: Unified Registry Projection

- Provider/Model View projector common to the Provider layer, with ordinary Model Selection and scoped Off-Peak;
- The normal Facade continue filter hidden first, and then call the projector;
- Off-Peak services read and call the same projector accurately according to the fixed Provider ID;
- The `includeHidden` is not a new general parameter.

### Step C: Service Contract and UI

- The `OffPeakClientConfig` product view is a product view with a scoped standard Selection View.
- The UI builds a flat selection machine directly using Registry model candidates;
- Reasoning Reusing the official Model Thought Option helper;
- The following is a list of the most commonly used methods of memory management. `allowedModels` `allowedModelConfigs`

### Step D: Submit and send validation

- Create/update in the validationcurrent selection before Ticket/Repo;
- Before sending a validation, the definitive failure map is permanent failure;
- The first order of the default model of the host is scoped view;
- The default code is not made from the Connection, Catalog, Provider type or modelId hardcode.

### Step E: Mock and old code to zero

- delete `PIXCODE_OFFPEAK_MOCK_ALLOWED_MODELS` to produce analysis, tests and documentation;
- Keeping the Mock Gateway and the product/service state scenarios variable;
- E 2 E continue from the official PixCode Built-in Config test Provider, covering only Endpoint and necessary test facts;
- delete the legacy DTO architecture of the lost caller, type import, helper and test fixture.

### Step F: Verify and Submit

- Running Provider, Coding Plan Subscription, Off-Peak Service, UI, Host/Scheduler affected by the single measurement;
- The following is a list of the most commonly used off-peak desktop computers: 2
- The following is the list of the most commonly used methods for the operation of the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
- Update Feature Graph has been confirmed by Semantics;
- The Committee is an independent conventional committee.

## 9. Finished definition

- Off-Peak production code no longer references `ModelProviderModelConfig`;
- `allowedModelConfigs` without `allowedModels` and without model factual uses;
- There is no `createOffPeakModelConfig()`, `createLegacyReasoningSpec()` and old Off-Peak Reasoning helper.
- The `ModelSelectionView` is still filtering the hidden Provider;
- Off-Peak scoped View can only resolve fixed `OFF_PEAK_PROVIDER_ID`, and reuse the official View projector;
- UI,create/editvalidation,defaultmodel and send validationread the same Registry revision/structure;
- There is no `PIXCODE_OFFPEAK_MOCK_ALLOWED_MODELS`; the testmodel is only from the test PixCode Built-in Config / Registry;
- The default model is the default model, default model, default model config, or Registry model capability.
- Failedselection failed to take Ticket when creating/edit, failed to write Repo, permanent fail-closed when sending;
- Task database, Ticket, Account Access, Request Auth, Telemetry, desktop continuous and mobile replayable semantics remained the same.

Once completed, the Off-Peak only has one model abstract chain left from candidate presentation to actual execution:

```text
Built-in / Account / Personal Config
              |
              v
Complete Provider Registry
              |
              v
Scoped ModelSelectionView
              |
              v
ModelSelection
              |
              v
ModelFactory -> Active Model -> Request
```
