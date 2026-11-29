# 16 Unplanned Model Abstract residual to zero

> State: Finished
>
> The date of the event is 2026-08-25
>
> Source review: Provider Refactor is a collection of old abstract errors after completion
>
> The following is the list of the most commonly used functions: [`01`](./todo-01-core-model-adapter-boundary-cleanup.md) [`08`](./todo-08-legacy-model-catalog-retirement.md) [`13`](./todo-13-target-host-model-selection-authority.md) [`14`](./todo-14-post-refactor-mechanical-zero.md)
>
> The following designations are used: [`../design/model/contract.md`](../design/model/contract.md), [`../design/model/model.md`](../design/model/model.md), [`../design/registry/model-creation.md`](../design/registry/model-creation.md), [`../design/registry/registry.md`](../design/registry/registry.md), [`../design/registry/runtime.md`](../design/registry/runtime.md), [`../design/interaction/interaction.md`](../design/interaction/interaction.md), [`../design/interaction/selection-state.md`](../design/interaction/selection-state.md)

## 0. Task positioning

This article only includes the 2026-08-25 code confirmation in a review and the abstract remains of the old Model/Provider that have not yet been explicitly covered by Todo 11. The target host already planned by Todo 13, the structured `ModelSelection`, the temporary App and string selection old chain, and the MCS, `RuntimeModelFactoryInput`, Legacy Provider Store DTO and known dead files already planned by Todo 14 are not re-scheduled in this article. 15

The book Todo does not create new abstract fields. All changes are either a design failure repair or a public contract zero:

```text
Target Host / Submission
        |
        v
ModelSelection
        |
        v
Required ModelFactory
        |
        v
Active Model.properties/options
        |
        v
Adapter private execution

Legacy serialized config
        |
        v
Importer-private parser/types
        |
        v
Current Personal Provider / Model Config
```

## 1. Questions and Resolutions Confirmed

### 1.1 Delete Core's fake Model Selection and the option ModelFactory

Current `AgentRuntimeDeps.modelFactory` is still available; `AgentRuntime` will manufacture `pixcode-unconfigured/missing-model` when `config.modelSelection` is not available; Contracts are still open to export the equivalent `DEFAULT_MODEL`. This is inconsistent with the production boundaries that Todo 01 has already confirmed: all root-executing models must come from the official ModelFactory, and the Core must not make a fake Model, fake Selection or fallback Model.

The verdict is as follows:

- The `AgentRuntime` construction must be obtained for `RuntimeModelFactory`; type changes are required;
- Production of `AgentRuntimeConfig` must be achieved by a structured `ModelSelection`; the target host initial selection of the Todo 13 is responsible for providing;
- delete `pixcode-unconfigured/missing-model`, `DEFAULT_MODEL` and the analysis, demonstration and testassert built around them;
- delete Runtime memory Unconfigured ModelFactory file and trigger the delayed runtime branch;
- The low-level test explicitly injected a Fake ModelFactory or Unavailable ModelFactory and explicitly provided test Selection;
- The new `stateOnly`, `unconfigured`, `default` or sentinel Model types are not established;
- `Model.bind()` continue is a legal path from the Active Model derivative binding Model, and is not affected by this provision.

This project relies on Todo 13 to pre-delete temporary App/state-only Runtime production; if the discovery production construct still cannot get target Host Selection when implemented, it should return to the source of the Todo 13 modification, and cannot retain the false Selection substrate.

### 1.2 Delete `reasoning.enabled` redundant state

The `PixCodeModelReasoningOptions` of the current protocol has `enabled` and `levels` simultaneously, but Mapper produces the object only when Reasoning Option Spec is present and fixes the write `enabled: true`. Whether there is a Reasoning selectioncapability already expressed by an object/option spec, whether there is a complete expression, and whether the additional bull value has no independent state.

The verdict is as follows:

- Delete the `pixcodeModelReasoningOptionsSchema` from `PixCodeModelReasoningOptions` and `enabled`;
- Bootstrap Mapper, Agent Model State, UI Projection and test are no longer reading or generating the field.
- `reasoning === undefined` indicates that there is no Reasoning option; its `levels/defaultLevel` is used when available;
- No empty levels, disabled enum or another bulfield;
- The legacy importer can retain the read of the previously released old field `reasoning.enabled`, but only as the importer's private input, and immediately project it to the current Personal Model Config Rule;
- The `ModelSelection.options.reasoningLevel`, Option Spec default values and Adapter `reasoningMapping` are not changed.

### 1.3 Delete the old Provider DTO with zero reference in PixCode Protocol

`packages/shared/src/pixcode-protocol/index.ts` is still releasing a set of old Provider input/output schemes that do not produce consumers, including:

- `PixCodeModelProviderKind`;
- `PixCodeModelProviderSource`;
- `PixCodeModelProviderModel`;
- `PixCodeModelProviderConfig`;
- `PixCodeModelProviderInput`;
- The Secret Input/Ref, API Format and Schema used by the above DTOs only;
- The old field is `models-dev`, `apiKeyRequired`, `providerOptions`, `modelsDevProviderId`, and so on.

The verdict is as follows:

- First export zero-reference checks with `pnpm dep:refs`, and then directly delete Schema, types and tests that only serve them;
- The new deprecated alias is not to transfer them to another Shared file;
- The `PixCodeAccountAccess` and its independent Schema that are still in use; not to be deleted by reason of the adjacency of the source file;
- If a discovery DTO is used only by the test fixture, the fixture is changed to the current Provider Config contract;
- If the discovery is a true Legacy importer, the consumer will only transfer the required minimum serialized shape to the importer's private module, not restore the public protocol.

### 1.4 Is going to configure Legacy CLI Model Config revenue importer private borders

The contracts are still open to the public for `ModelProviderKind`, `ModelTargetConfig` and `RuntimeModelConfig`. They describe the `main/lite/available`, `kind/baseURL/apiKey/apiKeyRequired/headers/providerOptions` format of the old CLI, which currently serves only the Legacy CLI Personal Config importer, not the official Runtime or Provider Domain.

The verdict is as follows:

- To move the minimum serialized DTO, Zod parser and normalize helper that the importer does need into the Legacy CLI importer private directory;
- Private types are not allowed to export from Contracts, Adapters, Bootstrap or Services barrel;
- The legacy file is converted to the current Personal Provider Config / Personal Model Config Rules immediately after the file is read.
- Runtime, Registry, ModelFactory, UI and new persistence are not allowed to touch the old DTO;
- Keep the compatiblebleread of the previously released CLI configuration, not the compatible window at the end of this Todo;
- The importer test directly constructs the old JSON fixture, not re-publishing the old type for the test.

### 1.5 Delete Runtime's second model fact channel

Todo 14 has requested that the invalid `contextWindow/properties/providerOptions` and other fields be deleted from `RuntimeModelFactoryInput`, but the current `AgentRuntimeConfig` still saves and spreads the `modelProviderOptions` and the Compact and other execution paths will still be returned from the Active Model to `AgentRuntimeConfig.contextWindow/maxOutputTokens`. If only Cleanup Factory is logged in, the old channel will remain inside Runtime.

The fact that it is already a fact is clear enough:

```text
Implementing static facts       -> Active Model.properties
Execute the bindingoption       -> Active Model.options
The future of selection       -> ModelSelection
The candidate for the seat/default display  -> Target Host ModelSelectionView
```

The verdict is as follows:

- delete `AgentRuntimeConfig.modelProviderOptions`, title/memory/compact/workflow/subagent's eponymous transmitter,getter,update and verify only the test for the channel;
- After receiving this Model, read only `Model.properties.contextWindow` and `Model.options.maxOutputTokens`;
- The above execution paths cannot use the `runtimeConfig?? model` or `model?? runtimeConfig` substrate; if semantics requires the execution of Model, type the Model as required and call the border to create;
- The `model.selected` and other executable events are based on actual model projection models that actually create, not on Runtime Config;
- The empty-form model is displayed with configured default provided by Todo 13's target Host View, without the option of retaining a copy of Runtime;
- After the consumer migration is completed, if `AgentRuntimeConfig.contextWindow/maxOutputTokens` is no longer independent non-executing semantics, directly delete;
- If Discovery is still a true non-executive consumer, it must prove its authoritative source and lifecycle and convert to a transparent, narrow-range DTO; it must not continue to participate in modelrequest,Compact or ModelFactory create.

This does not change the `ModelSelection.options.maxOutputTokens`: it still expresses the user's explicit selection intent; the final value of the ModelFactory matching according to Option Specs is only available in Active Model.options.

### 1.6 Corrections are still considered as an old design document of current facts

Current documents have two types of problems: one still describes Catalog, models.dev, Provider/modelId inference or flat media capability; the other, although it has entered Provider Refactor Design, still writes the old Registry/Model relationship as a current contract.

The first category includes:

- `apps/pixcode-cli/docs/design/v2/model/model-capability-resolution.md`;
- `docs/chat/manual-model-switch-resolution-chain.md`;
- `docs/model-request-output-tokens.md`;
- `docs/compact-media-capability-projection.md`;
- The old Catalog/Modality node in `apps/dev-docs/src/data/productCapabilityMap.ts`.

The second category includes:

- `design/model/model.md` still uses `registry.createModel()` as a direct entry point and allows public exposure of `Model`; `providerConfig/modelConfig`
- `design/interaction/interaction.md`, `design/registry/registry.md` and `design/registry/runtime.md` still use `createModel(selection)` as a method of drawing the Provider Registry index itself;
- The above statement is inconsistent with the current `Model` agreement and the boundaries that have been confirmed by `design/registry/model-creation.md`.

Current is the only accurate relationship:

```text
Provider Registry
├─ lookup
└─ validate
      |
      v
ModelFactory
      |
      v
Adapter private createModel
      |
      v
Active Model
├─ identity
├─ properties
├─ optionSpecs
├─ options
└─ generateText / streamText
```

The complete `RegistryProviderConfig/RegistryModelConfig` is a private createinput provided by ModelFactory to the Adapter, not a queryfield for the public `Model`. `Model.bind()` continue is the legal entry point from the existing Model derivative binding Model.

The verdict is as follows:

- The documentation that still carries the current design entry point is rewritten as Provider Config + Model Config Rules + Registry + ModelFactory + Active Model;
- The pure history documentation is marked historical/retired in the title and beginning and links to current design;
- delete allows the reader to continue to implement the default phrases for Catalog, models.dev fallback, modelId hardcode or capability map;
- Incomplete deletehistory programs, migration records and Git archaeological evidence; historymaterials are not explicitly feasible as a current basis;
- Sync corrects the development document capability chart to avoid re-listing the deleted file as current owner.

### 1.7 Is a weak project of the current Model Option Protocol

In addition to the old Provider DTO, the current `pixcodeModelOptionSchema` retains a set of fields that have not formed an effective product semantics:

- `providerSource`, `providerLogoUrl` has no producer and no Renderer/Services consumer;
- `supportsTools`, `supportsStructuredOutput` were generated from the complete Model Properties palette by Bootstrap, but were not consumed by Renderer; they also formed a second capability projection outside of `Model.properties`;
- The field of the same name in the old `pixcodeModelProviderModelSchema` is still deleted as a whole according to the old Provider DTO of the 1.3, and is not a compatible reason to confuse it with the current `pixcodeModelOptionSchema`.

The verdict is as follows:

- `pixcodeModelOptionSchema/PixCodeModelOption` delete `providerSource`, `providerLogoUrl`, `supportsTools`, `supportsStructuredOutput` from the current;
- delete the `PixCodeModelOption` DTO and intermediate projections that are replicated within Bootstrap; retain the only direct projections required from Registry to current Protocol, and delete the above invalid fields and their exclusive tests;
- Do not move the `supportsTools/supportsStructuredOutput` to another DTO display set; in the future, if there are real UI scenarios, design the minimum projections based on current Model Properties contracts;
- The Protocol to maintain the same structure as the `properties.input_format/output_format`; this item does not reverse the media field;
- `ref`, `label`, `providerLabel`, Reasoning options, context/output show facts and other real consumer fields are unaffected.
- Confirmfield can confirm that no new real consumers have been introduced by the Concurrencywork using the full warehouse references before implementation.

### 1.8 Delete Bootstrap's Built-in Provider showing the name of the hard code

`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/model-mapper.ts` still maintains `BUILTIN_PROVIDER_LABELS`, and is displayed by the Provider ID hard code Z.AI, account provider, ZAPI, etc. This is the second static Provider source of original data outside of PixCode Built-in Provider Config.

The verdict is as follows:

```text
Registry Provider Config.label
              |
              v
Protocol providerLabel

label The lack of -> providerId
```

- delete `BUILTIN_PROVIDER_LABELS` and logically display the name by Provider ID;
- Mapper prioritizes the Provider label provided by the Registry, returning only `providerId` when it is missing;
- The new Built-in Provider label map is not created in Bootstrap, UI or Protocol;
- Coding Plan, product branches such as merchandise, purchase, quantity, account family, continue to work as a provider of their business ID, not covered by this item;
- This box shows only the source of the metadata and does not change the Provider ID, candidate order, visibility, activation, authentication or model execution.

## 2. The border with Todo 13, 14

```text
Todo 13
|- Target Host selection authority
|- structured ModelSelection persistence/protocol
|- temporary App removal
`- string selection business-chain retirement
        |
        v
Todo 16.1
`- Runtime constructor can require real Selection + ModelFactory

Todo 14
|- RuntimeModelFactoryInput mechanical narrowing
|- Full Compact MCS force
|- Legacy Provider Store DTO privatization
`- known dead files
        |
        v
Todo 16
|- Core fake sentinel removal
|- reasoning.enabled removal
|- zero-reference PixCode Protocol Provider DTO removal
|- current Model Option Protocol projection narrowing
|- Legacy CLI Model Config privatization
|- AgentRuntime secondary model-fact channel removal
|- Built-in Provider label hardcode removal
`- current Design/document correction
```

- When the same file has been modified by Todo 13 / 14, this Todo is implemented as a zero-reference replay without restoring the deleted code;
- Todo 16 does not copy the Todo 13/14 test, modify the list or complete the definition;
- Todo 16.1 is dependent on Todo 13; the rest of the project can be independently implemented when file conflicts are controllable;
- The Provider Runtime composition/lifecycle draft of Todo 11 is not included in this Todo;
- The real environment and releaseverify of Todo 15 are not part of the Todo.

## 3. The supplementary shortcomings set Impact Brief

### 3.1 Feature Summary

| field            | The Conclusion                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Developer intent | The Todo 16 is a complete overhaul of the official Design, current Model Option Protocol and Provider label sources. |
| Capability       | Model/Provider Config, Registry/ModelFactory, model candidate Protocol projection                                    |
| Change layer     | `presentation`, `option-source`; the documentation is partly structural contract modification                        |
| Operating mode   | planning                                                                                                             |
| Primary seeds    | `design/model/model.md`, `pixcode-protocol/index.ts`, `pixcode-protocol/model-mapper.ts`                             |
| Out of scope     | Selection default value, submit, execute, configuration persistence, remote/continuous/replayable and Telemetry      |

### 3.2 UI Surface Matrix

| User scenes              | UI entry point          | Sharing the achievement    | Show the owner            | default/validation/submit                                  | The boundary of patterns       | It must be isolated.             |
| ------------------------ | ----------------------- | -------------------------- | ------------------------- | ---------------------------------------------------------- | ------------------------------ | -------------------------------- |
| See the model candidates | Modelselection controls | `pixcodeSessionProjection` | Target Host Protocol View | This entry is for free on the OpenStreetMap page.          | Desktop/Web/Mobile is the same | Draft, Recent, Session Selection |
| edit Provider            | Provider settings       | Provider Settings Facade   | Effective Provider Config | Change in the behavior of no-field, save or testconnection | Local/Remote Not changed       | Personal Config and accountstate |

### 3.3 Shared And Divergent Behavior

| The focus             | Sharing rules                                                                     | Keeping the Difference                                                                  |
| --------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Provider label        | All model candidates are displayed in Registry Provider Config.                   | Commodity/quantity interface can retain its own commercial documentation                |
| Model facts           | The execution of facts is expressed only by the complete Model Properties/Options | Protocol only transmits the minimum projection that the current UI actually needs       |
| Model create          | After the Registry lookup/validate, ModelFactory creates                          | `Model.bind()` is still legal derivative of Model                                       |
| State and persistence | No change                                                                         | The product was separated from the original Draft, commit sink and persistencecontinue. |

### 3.4 Feature Relationships

| Grade          | From                           | Relationships        | To                            | Why?                                                              |
| -------------- | ------------------------------ | -------------------- | ----------------------------- | ----------------------------------------------------------------- |
| must-inspect   | Provider Registry/ModelFactory | creates-through      | Adapter private execution     | The document cannot be merged again with the Registry and Factory |
| must-inspect   | Registry Provider Config       | projects-to          | Protocol `providerLabel`      | delete Bootstrap by the static name path                          |
| must-inspect   | Active Model Properties        | projects-to          | Current Model Option Protocol | delete unused flatbed capability                                  |
| invariant-only | Model selection products       | must-not-mutate      | Draft/Session/product records | This item does not change selection intent or submitsemantics     |
| invariant-only | Local/remote delivery          | must-remain-isolated | continuous/replayable runtime | No requests, queues, snapshots or restore changes                 |

### 3.5 State Owners And Commit Sinks

| The facts                  | Authorized Owner                                                         | Commit/Persistence                | The boundaries of this item                             |
| -------------------------- | ------------------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------- |
| Provider name display      | Registry Provider Config                                                 | Built-in/Personal Provider Config | Protocol is only projected, no longer hardcoded with ID |
| Model execution capability | Active Model properties/options                                          | Model Config Rules                | The Protocol is a non-consumed copy of the Protocol.    |
| User model selection       | The following is a list of products and services available for purchase: | They have sinks.                  | It's not changed.                                       |

### 3.6 Must-Preserve Invariants

- The candidate does not change the candidate collection, ranking, Provider grouping, enabled/visibility or fallback;
- The `ModelSelection` Schema, default resolution or final validation of the ModelFactory is not changed.
- Not exposing the entire Provider/Model Config to the public Model or Protocol;
- It does not change the behavior of desktop, web, mobile, local, remote, continuous or replayable;
- The provision of services to the public is not to be mistaken for static Provider label configuration cleanup.

### 3.7 Codegraph Evidence And Graph Delta

- currentenvironment has no codegraph tool available; static substitution of the depth 2 with feature graph seed, `rg`, `dep:refs` and `knip`;
- The direct path is to Registry Provider/Model -> Bootstrap Model Mapper -> PixCode Protocol -> UI Session Projection;
- `supportsTools/supportsStructuredOutput` only produces endwrite, and no Renderer read;
- `providerSource/providerLogoUrl` does not have producers and consumers in the current Model Option chain;
- The feature graph has been corrected Declaration Model Properties and the authoritative relationship with the Provider Registry, with no new product semanticsnode, the graph delta being `none`; the deletecontinue of the old/stale seed is being mechanically zeroed in by the documentation of Todo 14/16.

### 3.8 Unresolved Questions

No, I'm not. The eight above are all mechanised terminations of existing decision-making, without the need for new product decisions.

## 4. Implemented in order

### Step A: Building a zero test and reliance on evidence

1. Create a failure test for Required ModelFactory/Selection, `reasoning.enabled`, and Active Model-only Compact;
2. List of consumers using `pnpm dep:refs`, `rg` and `knip` fixed Protocol DTO, current Model Option field, Legacy CLI type and sentinel;
3. update the official design involved in the Todo, first fixing the final contract and then modifying the code;
4. record Todo 13 / 14 The overlapping item that has been deleted does not repeat the restore fixture.

### Step B: Squeeze the Core Runtime

1. After the completion of the initial Selection chain of Todo 13, it is necessary to convert ModelFactory and ModelSelection into production constructs;
2. delete sentinel Selection, `DEFAULT_MODEL` and delay failure branches;
3. The test is unified and explicitly injected into Factory/Selection.
4. The `modelProviderOptions` is a complete runtime state.
5. The execution consumer is changed to read-only Active Model, delete Runtime Config fallback.

### Step C: Tighten Protocol with Reasoning Projection

1. Delete the old Provider Protocol DTO with zero reference;
2. The following information is provided by the Commission: `PixCodeAccountAccess`
3. delete the Schema, Mapper, UI and testfield of `reasoning.enabled`;
4. deletecurrent Model Option with zero consumption fields and Bootstrap with flat capability output;
5. delete `BUILTIN_PROVIDER_LABELS`,confirm `providerLabel = config label?? providerId`;
6. Verify Desktop, Web/Remote and Agent protocols are consistent.

### Step D: Private Legacy CLI Config

1. The importator extracts the smallest old serialized shape;
2. migration parser, adapter, importer and special fixture;
3. Delete old types and entry points from Contracts/Adapters public barrel;
4. verify the current Personal Config, which still generates the current Personal Config, which is the same configuration.

### Step E: Documentation and Mechanical Acceptance

1. updatecurrent status document or mark historystate, and unify Registry -> ModelFactory -> Adapter private execution -> Model;
2. The scanning of zero-reference and disable symbols;
3. The following steps are used to perform the direct single measurement: `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
4. Update Todo state and submit an independent Conventional Commit.

## 5. Accepted Cases

| Case ID | The scene                                                                 | expected                                                                                          |
| ------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| RZ-01   | Produced by Create AgentRuntime                                           | ModelFactory and Structured ModelSelection must be provided on the type.                          |
| RZ-02   | Test construct not running Runtime                                        | The Unavailable ModelFactory is used, but there is no sentinel Model.                             |
| RZ-03   | Model without Reasoning Option Spec                                       | `reasoning` is missing from the Protocol/UI, and there is no `enabled=false`                      |
| RZ-04   | The model has Reasoning Option Spec                                       | Only pass levels/defaultLevel and no fixed `enabled=true` is found                                |
| RZ-05   | Shared Protocol export scan                                               | The old PixCode Provider DTO and its field only is zero.                                          |
| RZ-06   | Read has released the old CLI configuration                               | Import private parsing and generating current Personal Config                                     |
| RZ-07   | The following is a list of the most commonly used names for the computer: | The context/output facts are only from this Active Model.                                         |
| RZ-08   | Model Config default max output update                                    | Only affecting later create models, not rewrite old Selection/Runtime snapshots                   |
| RZ-09   | Local and Remote Model Execution                                          | The following is a list of the most commonly used methods for calculating the value of a product. |
| RZ-10   | Read the current model design documentation                               | Catalog, models.dev or capability map are no longer the current authority.                        |
| RZ-11   | readcurrent Model Option Protocol                                         | No tools/structured capabilities with zero consumption fields or flat floors                      |
| RZ-12   | Built-in Provider with label                                              | The candidate shows the Registry Config label                                                     |
| RZ-13   | Provider label missing                                                    | Candidates return only the providerId, not the query Bootstrap Static Name List                   |
| RZ-14   | Read Model create Design                                                  | Registry lookup/validate with ModelFactory/Adapter create clear boundaries                        |

## 6. Finished definition

1. `AgentRuntimeDeps.modelFactory?`, `pixcode-unconfigured/missing-model`, public `DEFAULT_MODEL` is zero;
2. `PixCodeModelReasoningOptions.enabled` is zero in the current Protocol/Projection;
3. The old PixCode Provider Protocol DTO and public Schema/export are zero reference;
4. The legacy CLI `RuntimeModelConfig/ModelTargetConfig` is zero in public contracts/adapters;
5. `AgentRuntimeConfig.modelProviderOptions` and its transmission chain are zero;
6. The execution path for the Active Model has been set to zero for the Runtime `contextWindow/maxOutputTokens` fallback;
7. Legacy CLI compatible exists only within the private boundaries of the importer, and the official Config/Registry/Runtime does not read the old structure.
8. The current status document no longer claims that the old Catalog/Capability inference is a formal structure;
9. The `providerSource/providerLogoUrl/supportsTools/supportsStructuredOutput` of the current Model Option Protocol is zero;
10. Bootstrap `BUILTIN_PROVIDER_LABELS` and the equivalent Provider ID -> label Static table is zero;
11. Official Design no longer allows the public Model to expose the full Provider/Model Config, nor does it describe Model create as a Registry index method;
12. The planned range of Todo 13 / 14 does not generate a second set of implementations in this Todo;
13. The targeted test, type check, Lint and format check are passed.

## 7. Not exactly.

- The model selection, provider config, model config rules, or access are not redesigned.
- The host/agent provider runtime composition of Todo 11 is not changed.
- Compatibleblereadwindow for Legacy CLI/Provider Store not terminated;
- The model is not a new Model identity, capability DTO, Runtime model snapshot or fallback model.
- Do not modify queue, goal, off-peak timing, desktop continuous, mobile replayable or remote recovery semantics;
- Do not delete all history documents and the archaeological evidence of Git.

## 8. Implementing the record (2026-08-25)

- The core production structure required the real `ModelSelection` and `ModelFactory`; the test was deleted with the explicit helper to inject the test fact, producing sentinel, `DEFAULT_MODEL` and delayed absence of the Factory branch.
- The second fact chain `modelProviderOptions/contextWindow/maxOutputTokens` of Runtime and the Compact, Memory, Child, Workflow transmission have been deleted; the execution period is read in this Active Model.
- Shared Protocol has deleted the zero-reference old Provider DTO, `reasoning.enabled` and current Model Option's non-consumer flat-paving field; Bootstrap projects the current protocol directly from Registry View and gets the label from Provider Config.
- The smallest Zod Schema and type of the old CLI Provider/Model JSON have been moved to the bootstrap importer private module; the public type of Contracts, Adapters, parser and barrel export have been deleted. Adapter test no longer uses a one-time importer as the official Config parser.
- The current design is unified into `Registry lookup/validate -> ModelFactory -> Adapter private create -> Active Model`; the old Model Catalog document is clearly marked with retirement, the capability chart and related running documentation are cut to Model Config Rules / Active Model.
- Depending on the scanconfirm, the deleted Shared DTO has no production reference; the directed Protocol, Legacy importer, Adapter Config, Core Runtime test and Contracts/Adapters/Core/Bootstrap package typecheck are passed. The full warehouse mechanics veriyrecord is in the Todo corresponding submission.
