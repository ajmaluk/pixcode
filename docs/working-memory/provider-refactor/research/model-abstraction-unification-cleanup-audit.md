# Model abstract unified cleanup review

> state:M 4 Pre-cleanup after completion;M 4 item has been demoted to zero, remaining issues are pending a case by case decision
>
> The date of the event is 2026-08-24
>
> The target design: [`../design/design.md`](../design/design.md)
>
> Current parallel phase: [`../steps/04-model-execution-cutover.md`](../steps/04-model-execution-cutover.md)

## 1. Document location

Provider Refactor has established new Provider Config, Model Config Rules, Registry, ModelFactory and `Model` call boundaries, and deleted a large number of old Provider/Model implementations. M 4 has migrated the time-to-time task and the Subagent special execution to the same standard model call chain.

This review will not only determine whether a certain stage is completed as planned, but also whether the entire system still has a second set of model abstractions, a second model installation path or a second model fact source. Review the facts and structural risks of the resulting code; the content of the design decisions that need to be kept open for discussion and subsequent discussions on a case-by-case basis, and then for formal design and implementation plans.

The review and the parallel New Code Review are divided into:

```text
The new code review
`- check M4 Whether the new implementation is correct, complete, introduces behavioral or quality issues

This model is abstract unified cleanup review
`- Check what old code, abstract and compatible paths are physically removed after the new chain is created
```

Therefore, this review does not make a general implementation of the M 4 new code Review. Readnew is implemented as delete proof only when it is judged whether an old piece of code has been completely replaced by a new chain. The core output here is the old code cleanup list, dependencies, delete premises and mechanical zeroing conditions, not another M 4 new code problem list.

The review answers the following questions:

1. Whether the business code can still bypass `ModelFactory` and execute the modelrequest directly using the old Adapter or the old request DTO;
2. `ModelSelection`, `Model`, model identity, request and result are still expressed by the old `ModelRef` mix;
3. Whether there is still a Catalog, Runtime Config, Endpoint or modelId hardcode that provides model facts outside of the Provider/Model Config;
4. Core, Service, Protocol and UI are still consuming the full DTO of the old Provider/Model;
5. What old implementations should be physically deleted, which only need to be limited to the Adapter, Protocol or one-time importer boundaries;
6. M 4 is a mechanical check that will be required to prove the true closure of the system abstraction.

More directly, the review continues to ask:

> What alternative capabilities have been provided by the new design; why the code of the old design is still in existence; whether it can be deleted now; what is the last missing migration premise if it cannot be deleted yet?

## 2. Review the target architecture

The target system has only one model that forms and executes the chain:

```text
persistence / Protocol
    ModelSelection
          |
          v
Effective Provider Config + Effective Model Config Rules
          |
          v
    Provider Registry
          |
          v
      ModelFactory
          |
          v
      Active Model
      |- identity
      |- properties
      |- optionSpecs
      |- options
      `- generateText / streamText
          |
          v
 Adapter Projection execution internally
          |
          v
     Provider API
```

The concept's target responsibilities are:

| Concepts                  | The only responsibility                                                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ModelSelection`          | The user or product intent of the future createmodel can be expressed through persistence and trans-process transmission                                  |
| Effective Provider Config | Provider, API, Access, model members and user visibility                                                                                                  |
| Effective Model Config    | Model Properties, Option Specs and request parameters mapped                                                                                              |
| Provider Registry         | Combine Effective Config and provide analysis and view by Provider/Model identity                                                                         |
| `ModelFactory`            | The selection, registry, fact and request dependence on the assembly as a complete `Model`                                                                |
| `Model`                   | The current execution of the unchanging model fact with the only model call interface                                                                     |
| Adapter                   | Code `ModelRequest` as a specific Provider API request; not abstract model to the business-level output second set                                        |
| Model Identity            | For example, if the event, telemetry, and the data are required to record only the actual model identity, no selection or options semantics are required. |

Core should ultimately only recognize `ModelSelection` and `Model`; if necessary, recognize the smallest read-only Model Identity. Core should not recognize AI SDK Adapter, Provider Connection, baseURL, providerKind, old Catalog capability or any capability derived from a specific modelId.

## 3. Review of the classification principles

The discovery of old symbols or old DTOs cannot be judged by name alone. The following four categories are used:

| Classification                         | Meaning                                                                                                | Principles of handling                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| M 4 has been retired                   | Special execution binary tracks belonging to M 4 and deleted                                           | Restrictions on entry and reintroduction                                     |
| Second abstraction when running        | Still participating in normal model selection, installation, capability judgement or request execution | Must migrate to Unified Chain and delete old entry points                    |
| The legal boundaries are realised      | Adapter internal execution, strict protocol schema or one-time legacy importer                         | It can be stored but cannot be reversed to the Core, Registry, Service or UI |
| The boundaries of the subsequent field | It is known that M 4 does not have responsibilities that require re-assignment at a later stage        | record dependence and ultimate direction, not manual modification in M 4     |

`AiSdkModelAdapter` itself is not a deleted old model abstract. It can continue as a concrete execution implementation. The real question is whether Core is directly dependent on it, and whether it is being re-engineered as a second business model entry point through a public DTO, Connection, or variable Registry.

## 4. Current overall conclusions

Major business model calls have been made mostly through `Model.generateText()`/`Model.streamText()`; the basic convergence of direct calls to OpenAI, Anthropic or other Provider SDKs is implemented in Adapter. This shows that new public calling borders have been formed.

But the system has not yet completed its abstract unification. Current is still a group of old structures that will be involved in normal operation:

```text
The official path
ModelSelection -> Registry -> ModelFactory -> Model

The path
Runtime Config -> modelAdapter -> Compatibility Model
Old Catalog / Connection / modelId hardcode -> I'm going to make a second guess. Properties and Options
ModelRef -> The same time Selection,Identity,Variant,Request and Result The Rapture
New Registry Model View -> Reverse projection is old ModelProviderModelConfig -> Service / UI
```

Thus, the M 4 is a necessary crossover, but completing the M 4 alone cannot prove that the system is left with only one model abstract. M 4 still needs a dedicated model abstract cleanup phase after that.

## 5. The discovery problem has been solved

### 5.1 Core is still dependent on ModelFactory and the old Model Adapter (delete)

The following is the full text of the text: [`../steps/todo-01-core-model-adapter-boundary-cleanup.md`](../steps/todo-01-core-model-adapter-boundary-cleanup.md)

`AgentRuntimeDeps` and `AgentRuntime` current hold simultaneously:

- `modelFactory`;
- `modelAdapter: any`;
- `modelConnectionPort`;
- `resolveRuntimeModelLimits`;
- `resolveModelProviderOptions`;
- `providerRuntimeHeadersPort`.

`createRuntimeModel()` creates a formal Model when `modelFactory` is available; `modelAdapter` creates a Compatibility Model automatically when is not in the Factory. This Compatibility Model is itself a complement to the context window, max output, input format, tools, structured output, WebSearch and mid-conversation system.

The current Compatibility Model's representative default values include:

- context window `200_000`;
- max output `32_000`;
- The following is a list of the most commonly used methods of data processing:
- Audio is not supported;
- Tool Calls, Structured Output for support;
- WebSearch and Mid-conversation System are based on Connection, Endpoint or modelId.

This is not a mere compatible name, but a model fact source that is parallel to Effective Model Config. As long as Core allows for the path to be entered by default in the absence of Factory, production installation omissions cannot be type- or complete checkdiscovery initiated.

In static scandisplay, the current is 17 with a Core output filereference `modelAdapter`, about 15 with a Core output filereference `modelConnectionPort`. Some of the headings, Memory, Compact, Subagent and model-type tool lines are still used by Adapter or Connection to determine whether there is a capabilityavailability.

The design decision has been confirmed:

- Core delete `modelAdapter` Dependencies and Compatibility Model;
- No return to the Adapter or to the fact that the model is embedded by Core in the absence of ModelFactory;
- All production model execution entry points must have a formal ModelFactory;
- The test model calls for a change to use the Fake Model / Fake ModelFactory, not to reserve the production of a compatible entry point for the test.
- The adapter can still be implemented as an executable downstream bootstrap/modelfactory without the need to delete the concept of zxqAAqxz from the entire warehouse. `modelAdapter`
- Whether `modelFactory` is a state-only runtime is also required in the `AgentRuntimeDeps` type, and can be determined by the actual build form, but any without Factory Runtime must be unable to execute the model request.

Implementation of the assessment: The cleanup boundaries are clear, the risk is controllable, but not a trivial delete. The factory type of the workflow child is still available, and about the core/bootstrap testfile of the 29 only provides Adapter and no Factory. Implementation requires first installing and producing the migration test Child Runtime, then deleting the Core fallback, field and function access. It should be a separate, test-preceded cleanup submit and cannot be cross-edited with the unsubmittest editing of the parallel M 4 Review. `modelAdapter` 4 17

### 5.2 M 4's special execution model chain has physically withdrawn

M 4 has deleted the following old concepts:

- `turnRuntimeModel`;
- `TurnExecutionModel`;
- `ExecutionScopedModelSource`;
- `createRuntimeModelFactory`;
- The first step is to create a new user interface.
- Temporarily switching and restoring the session model.

The current version of the task, Compact, Subagent and regular sessions now use the same Selection, Registry, ModelFactory and Active Model, and no longer generates a second full Provider/Model snapshot. The above symbols are zero in the output source code scan; only one `turnRuntimeModel` cube is retained in the protocoltest to prove that the old field cannot enter the new command contract.

### 5.3's dead ModelPort interface is still maintained

The old `ModelPort` is still defined by `ModelTextRequest` as the `generateText` / `streamText` interface with `ModelPortOptions` as input. Current static reference review has not found a discovery that is effective in producing calls.

It is a repeated Core-facing execution interface with the new `Model`, and should be deleted as a clear dead code. You can't delete `modelAdapter: any` by re-typing it to `ModelPort`, otherwise you just restore the old abstract.

### The result/event of the new 5.4 Model is still based on the old ModelRef protocol.

The new `Model` has defined unified Properties, Option Specs, Options and Calling Methods, but `ModelResult` and `ModelEvent` are temporarily the aliases of the old `ModelTextResult` and `ModelStreamEvent`.

`ModelRef` in the old protocol also carries:

- `providerId`;
- `modelId`;
- The `variant` is available.

It is still widely used today in:

- The former `ModelTextRequest`;
- `ModelTextResult`;
- Stream Event;
- Network Status;
- Telemetry;
- message and execution attribution;
- Runtime selection and compatible conversion.

In static scans, the `ModelRef` is still shown in about a 48 production file. It is not possible to delete a direct batch here because some of them do require the record to have executed the model identity; the problem is that the same type mixes selection intent, execution identity, reasoning variant and request parameters.

The following are the topics to be discussed:

1. whether a `ModelIdentity` containing only `providerId + modelId` has been formally established;
2. Whether `ModelSelection` is the only type of sequentially selected option that is allowed to carry Options;
3. The result, event, telemetry, save identity, complete execution of options, or an observation.
4. How to exit `variant`, how to convert historypersistence data only at Restore Borders;
5. Whether the new `ModelResult` / `ModelEvent` should be removed from the old DTO and deleted after the `ModelRef`.

### 5.5 The old Model Catalog is still a parallel fact system.

The following is the full text of the text: [`../steps/todo-08-legacy-model-catalog-retirement.md`](../steps/todo-08-legacy-model-catalog-retirement.md)

Current maintains the following complete structure:

- `ModelCatalogConfig`;
- `ModelCapability` / `ModelCapabilityProvider`;
- `ModelCatalogService` / `ModelCatalogSource`;
- `models-dev` / `models-dev-snapshot`;
- `default-policy` / `reasoning-policy`;
- `runtime-thought-level`.

The bundled `models-dev-snapshot.ts` is about 2.3 MB. Currentdiscovery's normal production builds the basic explicit settings `modelsDev: false`, which means that the bundled database no longer carries the fact of the main production; but the Catalog type, merge logic and policy are still referenced by Bootstrap, Adapter and the old configuration chain.

The target boundary should be:

```text
When it is running normally
Built-in / Personal Config -> Effective Rules -> Registry -> Model

historymigration
Legacy Config -> Private property Importer -> New Config
                              `-> Ending up here
```

Legacy Config's decision has been confirmed:

- delete the Schema, Parsing, Merge and Test of the old `modelCatalog.overrides`; not add a Personal Model Config importer to it;
- The context, input format, tool/structured output, reasoning level, default values and request parameter mapping that the structure has expressed are all fully expressed by Personal Model Config Rules, with no unique operating capability that must be maintained;
- While parsing `modelCatalog.overrides`, the official importer does not consume the result, so delete it does not cancel a current valid migration behavior;
- The importer in the old `provider.*.models.*` has clearly supported the regular Provider/Model configurationcontinuemigration; this existing migration border cannot be extended or reduced by deleting the `modelCatalog.overrides`;
- Old display metadata such as `name`, `family` are not grounds for keeping the Catalog; for future product use, the current display configuration should be entered, and the Catalog authority cannot be restored.

The above-mentioned ruling and the remaining Catalog data/source, capability/default policy, Reasoning Selection View and Tool Schema compatible specifications were implemented by Todo 08 unified; they could not continue to be scattered in the already completed Todo 02.

### 5.5. 1 Reasoning selection machine reuse model selection chain

`PixCodeModelReasoningState` is not a model running state. It is currently sent across `PixCodeModelOption` processes, mainly for model selection interfaces such as the input box, Subagent, time-task, and Repo Wiki, providing reasoning levels and default values. The target is not to create an independent reasoning query or state chain, but to use the model selection time option:

```text
Effective Model Config.optionSpecs.reasoningLevel
                         |
                         v
            Registry Model Selection View
                         |
                         v
                Current selected model weather option
                         |
                         +--> Composer reasoning selector
                         +--> Subagent / Off-Peak / Repo Wiki
                         `--> submit ModelSelection.options.reasoningLevel
```

The verdict was confirmed:

- The level and default values are available for the `optionSpecs.reasoningLevel` of the model selection waiting option, read directly from the front end of the current selection waiting option;
- `ModelSelection` only saves the user's explicit selection of `options.reasoningLevel`, not copying the entire level specification;
- delete independent `PixCodeModelReasoningState` concepts and misleading `State` names; not establish a second reasoning fetch,store or sync channel;
- `enabled` is a redundant field: whether there is a `optionSpecs.reasoningLevel` that has fully expressed whether the model offers this option;
- `providerOptionsByLevel` does not access the Protocol/UI. The Provider request parameter mapping is only retained in the `reasoningMapping` of Effective Model Config, consumed by the ModelFactory/Adapter on the execution side;
- The protocol can strictly sequence the Option Spec required by the selection option, but it is part of the Registry Selection View, not the new model fact source.

### There is still a Capability Path to infer beyond 5.6 Model Properties

The new `ModelProperties` has included capabilities such as input/output format, tools, structured output, native websearch and mid-conversation system. However, there is still a path to inference capability in the Core and Adapter based on the following information:

- providerKind;
- baseURL/Endpoint host;
- The model ID is the prefix for the model.
- The specific Provider ID.

Current hardcodes include `claude-opus-4-8`, DeepSeek Endpoint, DeepSeek V, 4, MIMO, Kimi K, 3, GitHub Copilot and a combination of GPT strings.

The first is that the two questions are:

```text
The model supports some capability
    -> Effective Model Config / Model.properties

Some of them API type How to code Capability wire request
    -> Adapter Implementation or manifestation Adapter compatibility configuration
```

Current part helper is a mix of silicon capability fact-checking and silicon code restriction checking. For example, Config can support Declaration Native WebSearch, and Adapter can also be used to generate two decision sources because Endpoint is not encoding the tool in the allowlist.

The following are the topics to be discussed:

1. What hardcodes are modelcapabilities should be migrated to Built-in Model Config Rules;
2. which are API protocol compatible, should be converted to `api.type` or explicit compatibility flag drives;
3. The adapter is allowed to know the specific model ID; if permitted, what the boundary and focal point are;
4. The model name in a single-sex legacy importer is deduced as the only exception.

### 5.7 Was projected back to the old Provider Model DTO.

The time-task was available from the new Provider Config resolution readmodel, but Service subsequently reconstructed each model to the old `ModelProviderModelConfig`, including the old `modalities` and the old reasoning patch structure. Subscription Provider and UI continue to consume this DTO.

This chain does not change the actual source of the Registry, but allows the old complete Provider Model Schema to continue to be an active Service/UI interface, and may induce subsequent functions to continue to rely on the old field.

The following are the topics to be discussed:

1. What fields do the pages really need?
2. whether to set the minimum `OffPeakModelOption`/View, rather than return the complete Model Config;
3. The reasoning display should be read directly to the new Option Specs, or provided by Selection View Unified;
4. The `ModelProviderModelConfig` is only allowed to appear on legacy importers.

### 5.8 Dynamic authentication is still refreshed by Core Runtime Header compatible chains

API Key Provider can save static accessmaterials directly from Provider Config. The dynamic credential for the account type Provider is not provided by Config management; requests must be executed by the account service to analyze current accessmaterials.

The new direction was installed by ModelFactory in the `ModelRequestDependencies` when creating the Model. However, the existing account provider still refreshes the Header before each physical request via Core's `providerRuntimeHeadersPort` and Model Invocation Context. The title, compact, memory, verifier, and subagent lines therefore need to openly communicate refresh feedback.

This allows Core to know the Provider authentication lifecycle, but the full account provider modification is not part of the M 4. Current classifies it as the boundary of the subsequent domain, rather than requiring M 4 to be deleted simultaneously.

The following are the topics to be discussed:

1. Whether the Account Provider phase integrates the Request Auth Source account into ModelFactory;
2. Core will not be able to keep trace, status, etc. in context and will no longer have credential refreshcapability.
3. Whether the full Provider/Model is not allowed to be re-parsed after the dynamic credential refresh only updates accessmaterials;
4. This cleanup is either a separate Auth closure stage or M 5, M 6.

## 6. Currentconfirm boundaries that can be retained

The following structures are not subject to the direct deletion of the review:

### 6.1 Adapter Provider SDK implemented internally

Specific clients such as AI SDK, OpenAI, Anthropic can continue to exist in Adapter. The business level cannot directly rely on them, nor can the Adapter expose the second set of Model Selection or capability systems to the Core.

### 6.2 Adapter Execution Infrastructure

The adapter can maintain execution infrastructure such as API factory, transport, signature cache, but no longer maintain the Provider list or cookie execution registry. The base URL, API type, static header and Model Config are single-binding when Model create, and cannot be accepted as a model fact source after business-level temporary overlay.

### The 6.3 strict protocol scheme

The cross-process protocol requires independent runtime schema validation. The protocol type does not have to share the same declaration as the type of TypeScript in the process, but its semantics must be aligned with `ModelSelection` and cannot reintroduce the full Runtime Model,Provider snapshot or other Options expression.

### 6.4 Is a single-use Legacy Importer.

Importer can recognize the old field, old modalities and history reasoning configuration that has been released, but the result must be immediately entered into the new Config. The old type must not be leaked from the importer into Registry, Runtime, Service View or UI.

## 7. The order of the proposed discussions

The following discussion suggests that the relationship should be based on dependency rather than putting all the issues into the same implementation branch:

1. **M 4 is zero access**: Continuous confirmation of the old special execution symbols remained zero;
2. **Core Model-only**: Judging whether ModelFactory becomes a mandatory reliance on all executable Runtime;
3. **Selection / Model / Identity**: Specify the three concepts and the identity of Result, Event, Telemetry;
4. ** Old Catalog Retired**: Minimum retention of the confirm legacy importer;
5. **Capability and wire compatibility**: classify existing modelId,Provider and Endpoint hardcode individually;
6. ** Service/UI Old DTO Retired**: Reverse projection is eliminated from the Model View when it is in production;
7. ** Account Request Auth**: Delete the Core Header refresh compatible chain at the account Provider stage;
8. ** Final mechanical lockdown**: consolidating the old abstract rule against reintroduction into test or static check.

The 2 to 6 project co-constitutes the candidate M 4 post model abstract unified cleanup array. The decision on whether to set an independent milestone and how to number it will be made after each decision is made.

## 8. Conditions for the acceptance of the candidate's mechanical

The following are candidate zero conditions proposed by the current review, which do not mean that delete can be performed without discussion:

```text
Core In the middle modelAdapter                         = 0
Core In the middle modelConnectionPort                  = 0
ModelPort / ModelPortOptions                  = 0
TurnExecutionModel                           = 0
ExecutionScopedModelSource                   = 0
turnRuntimeModel                             = 0
ModelRef.variant                             = 0
The normal operating hours ModelCatalogConfig            = 0
Service/UI The normal link ModelProviderModelConfig = 0
Config External specifications modelId Judging model capability          = 0
```

The following actions are required:

- The regular session, the time-to-work task, the Compact, the Memory, the Title, the Goal, the Subagent, the Workflow and the Model-type tools are all from ModelFactory.
- Current Loop only reads its own Active Model, not returning to Session defaultselection or the Variable Registry;
- Registry update only affects the Model created after;
- Model Properties is the only fact that the Core capability judges;
- Adapter code restrictions do not cover the modelcapabilitydeclaration of Config in secret;
- Protocol,Telemetry and persistence can record the actual execution model but will not re-take the role of model selection or configuration;
- Legacy Config can only be imported in a single direction, and cannot continue to be a fallback when running.

## 9. Trust in border and follow-up maintenance

This conclusion is based on static call scan of production code, old exportreference audits, Config/Registry/ModelFactory call chain check, and read-only observations of current M 4 work trees. The complete `knip` result contains a large amount of stored noise, so only the resultwrite that has been renumbered will be concluded; the undiscovery static reference matrix is not the same as proof that there are no strings or dynamic imports.

M 4 items have been scanned and marked with the current production code. The remaining number of symbols and call positions remain a pre-examination snapshot; the remaining production references will need to be rescaned before entering the next cleanup phase, and the conclusions will be synced to the formal design and subsequent implementation documentation after a case-by-case decision. This file does not replace formal design nor does it consolidate unreported proposals as a target contract in advance.
