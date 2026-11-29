# 12 Model Selection validation border closure

> State: Finished
>
> The date of the event is 2026-08-25
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The following is a list of the most commonly used names in the English language: [`../design/registry/registry.md`](../design/registry/registry.md) [`../design/registry/model-creation.md`](../design/registry/model-creation.md)

## 0. Confirmed target

Model Selection authority validation occurs at the boundary of the `ModelFactory` preparationbuild Model when the task actually begins to be executed. Facade users are only responsible for providing user-visible candidates, and no longer serve as an internal validation executor.

```text
User candidates

ModelSelectionFacade
|- getView()
`- onDidChange()
        |
        v
visible Provider / Model


Implementing the Facts

Submittask is carried ModelSelection
        |
        v
current Agent The process Provider Registry
        |
        v
validateSelection()
        |
        v
ModelFactory build Model
```

Off-Peak uses the same Registry semantics before creating, editing and sending. Prior validation: createvalidation occurs before applying for a Ticket, and prior validation prevents configuration from failing during queueing; these checks do not replace the final validation of ModelFactory. Visibility only affects the user candidate, not the permission, nor does it generate new concepts such as `trusted`, `execution-only`.

## 1. Current issue

1. `ModelSelectionFacade.getView()` filters the hidden Provider/Model, but `validate()` directly commissioned the complete Registry, the same Facade that simultaneously expresses user candidates and executes two semantics accurately internally;
2. The normal UI current consumes only `getView()` / `onDidChange()`, and the production calls for the `IModelSelectionService.validate()` are primarily sent by Desktop Off-Peak, which actually becomes an internal shortcut borrowed by the hidden provider.
3. `ApiProviderModelRuntime.modelFactory` current only looks for Provider/Model accurately, without the reasoning level, max output tokens, etc. of the Registry being called in the unified buildentry point.
4. Off-Peak another create/edit chain has already used Registry Exact Validation directly, with two validation entry points present on the same product.

## 2. Principles and points of change

### A. User Facade Retired to execute validation

- delete `ModelSelectionFacade.validate()`;
- delete `IModelSelectionService.validate()` and RPC adapter, Home-only stub, mock and corresponding test;
- Delete from `ProviderRegistryFacadeSource` only the `validateSelection()` exposed to the Facade;
- Keeping the `ProviderRegistryService` / `ProviderRegistry` `validateSelection()` for use by ModelFactory and internal products;
- Facade only retains the user candidate View and Changeevent;
- Renderer is not allowed to copy an authoritative option validation based on View.

### B. ModelFactory becomes the final validation boundary

- `ApiProviderModelRuntime.modelFactory` is fully validated using the current process Registry before the Provider/Model is read and frozen; `ModelSelection`
- Provider/Model does not exist, Reasoning Level does not support, Max Output Tokens are all cross-border fail-closed before creating Model;
- The `ModelSelectionValidation -> ModelProtocolError` map is shared from the existing Registry selection helper.
- `provider-not-found` is mapped to `ProviderNotFound`, `model-not-found` is mapped to `ModelNotFound`, option error is mapped to `InvalidModelRequest`; ModelFactory and existing Selection cannot resolve maintenance of two `switch`s separately;
- The `provider-not-found` will return the fallback helper to `undefined`; the ModelFactory must specify the failure;
- The hidden but fully enabled model is still in the Registry and can be created by the internal Selection standard.
- Each newly created root execution model crosses the same ModelFactory boundary; `Model.bind()` and the Automatic Compact of the reusable current Active Model inherit the fact that they have been validated and frozen, not re-query Registry.

### C. Off-Peak Keep a tight early check

- Desktop Off-Peak does not call users `IModelSelectionService.validate()`;
- Repeat the existing complete Registry parsing dependence of `OffPeakTaskServiceDeps.resolveModelSelection`; for example, Desktop Host requires calling and only providing Host private forwarding validation methods on the specific `OffPeakTaskService`, without including the Renderer RPC interface;
- Not new Registry Service, RPC or state-owned General Validation Service;
- Create phase before validation at `takeTicket()`, edit phase before validation at persistence, send phase before revalidation at Agent turn;
- The validation failurecontinue is a form of `OffPeakModelUnavailableError` and permanent dispatch failure.
- After the initial validation is passed, the model will still perform the final validation once the actual build is complete, preventing the Registry from changing during the waiting period.

### D. Not changing the selectionstate

- Not modifying Composer Draft, App Recent, Configured Default or Session Selection;
- The candidate resolution of Configured Default/fallback is not changed;
- The model selection protocol and persistence structure is not changed.
- The user interface does not change the candidate's ranking, grouping or hidden filtering;
- It does not change desktop continuous, mobile replayable, remote workspace, queue or restoresemantics.

## 3. Impact Brief

| field            | The Conclusion                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | delete user Facade to run validationsemantics internally, and place authorization validation to the Model build boundary              |
| Capability       | Model Selection, Provider Registry, ModelFactory, Off-Peak execution                                                                  |
| Change layer     | `validation`, `commit-effect`                                                                                                         |
| Operating mode   | planning / implementation-handoff                                                                                                     |
| Primary seeds    | `ModelSelectionFacade`, `IModelSelectionService`, `ApiProviderModelRuntime.modelFactory`, `dispatchOffPeakRun`                        |
| Out of scope     | The following are the main features of the user interface, selection state, persistence, access/auth, runtime composition, telemetry. |

### 3.1 UI Surface Matrix

| User scenes                   | Sources of candidates                                             | Submit the drop-off point                | The final validation                                              | The changes in the Todo book are visible. |
| ----------------------------- | ----------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------- |
| Conversation selection model  | `ModelSelectionFacade.getView()`                                  | Submission / Session                     | Agent Registry + ModelFactory                                     | No, not at all.                           |
| Automation/Subagent/Repo Wiki | The same candidate View, each keeping their own independent Draft | Each has a configuration/submit command. | When you really create a model                                    | No, not at all.                           |
| Off-Peak hidden model         | Internal product configuration/precise selection                  | Off-Peak dispatch                        | The first step is to check the registry in advance + ModelFactory | No, not at all.                           |

### 3.2 Relationship with the owner

| Grade          | Relationships                 | Requirements                                                                          |
| -------------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| must-inspect   | Facade -> Services/RPC/mocks  | `validate()` Full Chain Delete, without leaving a blank                               |
| must-inspect   | ModelFactory -> Registry      | Complete Selection validation before build, shared error mapping                      |
| must-inspect   | Off-Peak dispatch -> Registry | Reuse existing resolver and maintain permanent failure                                |
| should-inspect | Client/Remote service proxy   | After the interface was narrowed, the proxy, bot and remote workspace were installed. |
| should-inspect | Configured Default/fallback   | The validation of the data is not replaced by the validation of the data.             |
| invariant-only | All model selection UI        | The candidates, the draft, the commit sink and the persistence remain the same.       |
| invariant-only | Desktop/Mobile/Remote         | Delivery, Queue, Recovery and workspace identity                                      |

Current Environment does not have a codegraph interface that can be used. The impact side uses Feature Graph, `dep:refs`, accurately summoning the scan and target source code as evidence; re-implementing the reference to zero and the affected testdiscovery before implementation.

## 4. Case and pruning accepted

| Case ID | Setup                                                       | Action                         | Assertions                                                                                 |
| ------- | ----------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------ |
| MSV-01  | visible Provider/Model                                      | Normal Submit and Create Model | Registry validation is passed, create a Model                                              |
| MSV-02  | Provider or Model has disappeared from the current Registry | Start building the Model       | Create before returning a stable Provider/Model error                                      |
| MSV-03  | Reasoning or Max Output option invalid                      | Start building the Model       | Create before returning to `InvalidModelRequest` without going to the Adapter              |
| MSV-04  | Hidden Off-Peak Provider Full and enabled                   | Send and build Model           | Early check and final validation are both passed, and user View is still missing           |
| MSV-05  | Registry changes after the Off-Peak pre-check               | Finally build Model            | ModelFactory is currently failing to close Registry                                        |
| MSV-06  | Common model candidate UI                                   | Read and switch candidates     | View, selectionstate and submit behavior remain unchanged, without calling Facade validate |
| MSV-07  | Active Model that has been created and validated            | `bind()` or Automatic Compact  | The legacy of the frozen facts, not re-readcurrent Registry                                |

Pruning: Do not deploy UI surface × Provider API because Todo does not change the candidate or Adapter code; does not new large scale E 2 E. The cross-border monometry of the normal ModelFactory and Off-Peak is sufficient to prove the core behavior, with the representative UI/Off-Peak E 2 E only doing regression.

## 5 Implementation and Acceptance

1. The validation duties of the Facade and ModelFactory in the official Design are updated;
2. Pre-write the ModelFactory option fail-closed, hidden, precise create, binding Model not to recheck Registry and Off-Peak permanent failure test;
3. Extract the shared Validation -> Protocol Error mapping and match the ModelFactory final validation;
4. Let Off-Peak send a replay using `OffPeakTaskServiceDeps.resolveModelSelection` and delete calls to the user Facade;
5. delete Facade/Service `validate()`, `ProviderRegistryFacadeSource.validateSelection()` and all of the occupancy;
6. `rg`, `dep:refs` confirm the following production reference to zero:

```text
ModelSelectionFacade.validate
IModelSelectionService.validate
modelSelectionService.validate
ProviderRegistryFacadeSource.validateSelection
```

7. Provider, Services, Bootstrap, Client, Server, Desktop, Web affected by the test; explicitly coverage of `RemoteServiceAccess`, Bot remote proxy, remote workspace service collection and Web Home-only stub, and:

```text
pnpm typecheck
pnpm lint
pnpm fmt:check
```

8. After completing the Todo state and achieving the result, submit the Conventional Commit.

## 6. Not a target

- The user interface is not modified by the Provider/Model visibility, enabled, member or overlay;
- Do not interpret hidden as permission or receiving identity;
- The model selection persistence or session lifecycle is not changed.
- The Off-Peak Selection is not written as a normal Session Selection.
- The user can use the user interface to create a user interface.
- It does not reconfigure Access, Request Auth, Telemetry, Queue or Recovery.

## 7. Implemented result (2026-08-25)

- `ModelSelectionFacade` and the cross-Host `IModelSelectionService` have deleted the general `validate()`, Web Home-only stub,test and Facade Source sync to zero;
- `ApiProviderModelRuntime.modelFactory` uses the current Agent Registry full validation Selection before creating the Adapter, and the only `ModelSelectionValidation -> ModelProtocolError` mapping in conjunction with the Registry selection resolver;
- Provider/Model failure: Stability mapping is `ProviderNotFound`/`ModelNotFound`, and illegal reasoning and max output are pre-mapped to `InvalidModelRequest` in the Adapter;
- Create a complete and enabled Provider/Model continue with the normal Registry;
- Off-Peak sends a modification using the specific `OffPeakTaskService.validateDispatchModelSelection()` narrowcheck, create/edit still repeats the same resolver, and ultimately the ModelFactory validation remains unchanged;
- The remaining undiscovered `ModelSelectionFacade.validate`, `modelSelectionService.validate` or Facade Source `validateSelection` scans; the exclusive Provider Services, Web and Bootstrap tests and the root `pnpm typecheck` are passed.
