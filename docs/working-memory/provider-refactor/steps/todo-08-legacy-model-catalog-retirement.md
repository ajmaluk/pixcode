# 08 Legacy Model Catalog with derivative compatible logic retired

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../research/model-abstraction-unification-cleanup-audit.md`](../research/model-abstraction-unification-cleanup-audit.md)
>
> The following is a list of the most commonly used names in the United States. [`todo-00-model-abstraction-unification-roadmap.md`](./todo-00-model-abstraction-unification-roadmap.md)

## 1. Tasktarget

Completely deleted the old Model Catalog as the second set of model facts, reasoning configuration and request compatible policies. All still relevant model facts are entered into PixCode Built-in / Personal Model Config Rules; historyyinput is only converted at the clear importer boundary; Provider API request compatible is explicitly driven by Effective Model Config, and cannot continue to infer from the specific modelId.

The following three derivative issues have been confirmed by the book Todo, which has also closed the old Catalog Retirement process:

1. delete the legacy `modelCatalog.overrides` of consumers without an actual importer;
2. delete independent `PixCodeModelReasoningState`, Reasoning UI reuse Registry model selection
3. The `requiresMfjsToolSchema` Model Config field is used to replace the Kimi K 3 modelId Tool Schema specification.

```text
Current remaining

Legacy modelCatalog.overrides --------> Catalog parser / capability merge
Catalog reasoning --------------------> providerOptionsByLevel -> Protocol/UI
modelId == kimi-k3 --------------------> Tool Schema $ref workaround

target

Built-in / Personal Model Config Rules
                 |
                 v
       Effective Model Config
       |- properties
       |- optionSpecs.reasoningLevel
       |- reasoningMapping
       `- requiresMfjsToolSchema
                 |
                 +--> Registry Selection View -> UI -> ModelSelection.options
                 `--> Adapter requested assembly -> Provider API
```

## 2. The core decision

### 2.1: The old Model Catalog can be completely retired

The fact that the Provider/Model is running normally only comes from:

```text
PixCode Built-in Provider Config
        -> Account Provider Config
        -> Personal Provider Config
        -> Effective Provider Config

PixCode Built-in Model Config Rules
        + Personal Model Config Rules
        -> Effective Model Config Rules
```

The old `ModelCatalogConfig`, `ModelCapability`, `ModelCapabilityProvider`, `ModelCatalogService`, `ModelCatalogSource`, bundled models.dev snapshot/source, Catalog capability/default/reasoning policy are no longer the actual source of the running time and are not compatible with the same-shaped DTOs.

The user can determine the fact that the model or access combination is written Built-in Model Config Rules; Personal Rule continue back-up coverage. The behavior of the Adapter request code is driven by a specific Model Config field or formal API implementation. The model capacity and request parameters cannot be deduced from Catalog, Provider kind, Endpoint or specific modelId.

### 2.2 Delete Legacy `modelCatalog.overrides`

The current version of the `modelCatalog.overrides` can be replaced by Personal Model Config Rules:

| Legacy content                                      | current belongs              |
| --------------------------------------------------- | ---------------------------- |
| context window                                      | `properties.contextWindow`   |
| input format                                        | `properties.input_format`    |
| Tool / Structured Output                            | `properties`                 |
| reasoning level and default value                   | `optionSpecs.reasoningLevel` |
| The reasoning provider request parameters           | `reasoningMapping`           |
| Differences between Provider/Model/API combinations | Model Config Rule matcher    |

The official Legacy importer does not consume the parser returned `runtimePatch.modelCatalog`, so it does not add a new migration to the field:

- delete Schema, parser, merge/helper, Catalog projections and dedicated tests;
- Config does not accept the field;
- The user does not have a Personal Model Config importer;
- In the old `provider.*.models.*`, the importer has explicitly supported the regular fieldcontinue according to the existing behavior migration;
- `name`, `family`, etc. showing metadata is not a reason to keep the Catalog.

### 2.3 Reasoning UI Reuse model selection

`PixCodeModelReasoningState` is not a runstate, but a modeloption specification repackaged by the old protocol for the selector. The target chain is fixed to:

```text
Effective Model Config.optionSpecs.reasoningLevel
                         |
                         v
            Registry Model Selection View
                         |
                         +--> Composer
                         +--> Subagent
                         +--> Off-Peak
                         `--> Repo Wiki
                                  |
                                  v
              ModelSelection.options.reasoningLevel
```

The verdict is as follows:

- The model selection option is to provide `optionSpecs.reasoningLevel.values/default` directly;
- Option Spec has been expressed as existing or provides reasoning selection and no longer retains `enabled`;
- delete independent `PixCodeModelReasoningState` types, schemas, builders and mapping helpers;
- The new reasoning is not a separate fetch, Store, Context or sync protocol.
- `ModelSelection` only saves the user's explicit selection of `options.reasoningLevel`, without duplicating the level full set and default values;
- `providerOptionsByLevel` does not enter the Protocol/UI; the Provider parameter is only retained in the `reasoningMapping` of the Effective Model Config and is consumed directly by the ModelFactory/Adapter;
- UI tags and localization are a projection of Selection View, not a re-creation of model facts.

### 2.4 `requiresMfjsToolSchema` replacement modelId specification

Add a bulfield to the root of the Model Config that can be overlayed:

```ts
interface ModelConfigInput {
  properties?: ModelPropertiesConfigInput | null;
  optionSpecs?: ModelOptionSpecsConfigInput | null;
  reasoningMapping?: ReasoningMappingConfig | null;
  requiresMfjsToolSchema?: boolean | null;
}
```

The built-in General Rule provides a complete default value `false`, requiring the exact Provider/Model/API combination rule to cover the current compatible behavior as `true`. In the Registry Model Config, the field must be boolean.

It does not enter `Model.properties`, nor does it need to enter Protocol/UI. Todo 02 has been determined to receive the full Registry Model Config directly when the Adapter create Model, so the execution of the shutdown can read the field directly.

```text
requiresMfjsToolSchema = false
`- Used as a first Tool Contract.inputSchema

requiresMfjsToolSchema = true
`- Copy and project before sending Tool Schema
   |- The unanswered #/$defs local $ref -> Raise to the Roots $defs
   |- Project success -> Send a copy of the project
   `- Can't solve it/Rewrite -> InvalidModelRequestNo network requests can be made
```

This field only enables existing local `$ref` roots `$defs` projections at the current stage, and does not represent PixCode implementation or verify the full MFJS dialect. This round does not handle other MFJS rules such as `oneOf`, `anyOf`, `pattern`, etc. nor does it establish a common Tool Schema dialect system.

The original `ModelToolContract.inputSchema` remained unchanged and continues as the validation and execution authority of the tool parameters. The project is only available in the Adapter Provider request installation boundaries. delete `isKimiK3ModelId()` and all the logic to be converted according to the specific K 3 modelId trigger.

## 3. Delete and change the scope

### 3.1 Catalog and Legacy Config

- The following is a list of the most commonly used names for the name of the company: `ModelCatalogConfig`
- delete bundled models.dev snapshot, loader, verify only the Catalog query/merge test and pack configuration;
- delete the `default-policy`, `reasoning-policy`, Catalog capability helper of the lost caller;
- Delete `modelCatalog.overrides` Config Schema, parser, merge and runtime patch;
- `runtime-thought-level` deletes if only Catalog is left in reverse matching; existing Telemetry can only read clear Model options/mapping, and not re-create Catalog for observational preservation.

### 3.2 Protocol and UI

- The model candidate protocol expresses the reasoning Option Spec directly;
- delete `PixCodeModelReasoningState`, `buildProtocolReasoningState()` and the old Provider reasoning projections;
- delete `providerOptionsByLevel` cross-process field;
- Composer,Subagent,Off-Peak,Repo Wiki unified from current and current time optionread values/default;
- The product entry point does not change its own draft, save and submitstate attributes.

### The 3.3 Adapter Tool Schema is projected

- `toAiSdkTools()` is the complete Model Config from the `requiresMfjsToolSchema` when created;
- Preserving and accurately naming existing localreference enhancement implementations;
- The unparseable targetreference is no longer leaked to the Provider as before, but is typed `InvalidModelRequest` before the request;
- Generate/stream with the same projection as the failurepath;
- error containing the tool name and `$ref` of the failure, and must not contain Secret or unrelated request content;
- delete Kimi K 3 Schema in `default-policy.ts` and its modelId variant list.

## 4. Clearly not covered in Todo

- The full MFJS validator/projector or the general tool schema dialect architecture;
- The Off-Peak `ModelProviderModelConfig` is fully retired;
- The public `ModelRef`, Result/Event identity and history provenance;
- The overall design of Telemetry, Status, Context, Observation;
- Account Request Auth, runtime header refresh;
- Strictly phase-by-phase migration audits of the old Catalog and PixCode Built-in Config;
- The following is a list of the most commonly used methods for modelselection, queue, restore, or desktop/mobile realtime semantics.

## 5. Test is ahead

### 5.1 Config and Registry

1. `requiresMfjsToolSchema` support Rule missing, `true`, `false`, `null` and Personal back up coverage;
2. Built-in General Rule provides `false`, complete validationreject is ultimately missing/null;
3. The target provider/model/API combination in PixCode Built-in Config is resolved to `true`, while the non-target combination is maintained to `false`;
4. Configure JSON round-trip to keep the field;
5. Registry/ModelFactory does not match or cover the field according to modelId.

### 5.2 Legacy Catalog

1. The new Schema does not accept `modelCatalog.overrides`;
2. Legacy importer does not read, migrate or retain the field;
3. The migration regression that the old `provider.*.models.*` has supported remains unchanged;
4. Normal start, model selection and request execution do not build Catalog;
5. The fact that the Official/Personal model is still analyzable after delete models.dev/Catalog.

### 5.3 Reasoning Selection View

1. Option Spec is defaulted for optionrelease values; without Option Spec, no reasoning selection is released;
2. Composer,Subagent,Off-Peak,Repo Wiki read the same candidate fact;
3. Submit only with `ModelSelection.options.reasoningLevel`;
4. The protocol/UI does not contain `enabled` and `providerOptionsByLevel`;
5. The adapter still generates the Provider request parameter according to `reasoningMapping[level]`.

### The 5.4 Tool Schema is projected

1. The field for `false` remains the same as the Schema;
2. The field for `true` is upgraded to the `#/properties/...` reference that can be parsed when `$defs` is rooted;
3. The same reference repeats the same `$defs` item, and `$defs` is not covered;
4. The original Tool Contract is of equal depth and unchanged;
5. The localreference that cannot be analyzed is thrown `InvalidModelRequest` in front of the network;
6. error contains Tool name and referencepath;
7. Generate/stream behavior is consistent;
8. The same modelId is not converted when the field is false, and there is no more model name implicit behavior.

## 6. Implemented in order

### Step A: Configure the contract and test

- Add the Model Config Overlay, the Integrity, the PixCode Built-in Rule and the JSON round-trip failuretest.
- Add the `requiresMfjsToolSchema` Schema/Config/Registry field;
- Declaration values in the Built-in General Rule and Target Precise Rule.

### Step B: Tool Schema: Clearly driven

- Add the success, failure, original object unchanged and model ID unreproducible adapter test to the projection.
- Adapter reads the entire Model Config field;
- The first is the Kimi Model ID specification and the old test hypothesis.

### Step C: Catalog and Reasoning protocol retired

- The following is a list of the most commonly used names for the name of the company: `modelCatalog.overrides`
- delete the remaining Catalog data, Service/Source, policy and caller;
- Selection View Direct release reasoning Option Spec;
- migration UI users and delete independent Reasoning State.

### Step D: Verify and Submit

- Running Provider Config, Registry, Bootstrap, Adapter, Protocol and UI affected by the test;
- The following is the list of the most commonly used methods for the operation of the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
- Representative regression to Tool wire and model selection protocol;
- The Committee is an independent conventional committee.

## 7. Mechanical zeroing and finishing definitions

- The normal production code is `ModelCatalogConfig`, `ModelCatalogService`, `ModelCapabilityProvider`;
- There are no bundled models.dev snapshots/source and corresponding production packages.
- Config Schema/Runtime patch without `modelCatalog.overrides`;
- The protocol/UI does not include `PixCodeModelReasoningState`, `enabled`, `providerOptionsByLevel`;
- Adapter without `isKimiK3ModelId()` or other Tool Schema modelId hardcode;
- `requiresMfjsToolSchema` is only from Effective Model Config;
- Project failure is fail-closed before network request, cannot silently delete Tool or send a reference that is known to be unconverted;
- The new Catalog alias, Runtime capability map, Reasoning State or Tool Schema compatibility Registry are not available.

Once completed, the Provider/Model static facts only exist in the current Config/Registry/Model chain; the Reasoning UI only consume the model selection candidate facts; the K 3 Tool Schema compatible is driven by explicit Model Config and no longer relies on the old Catalog or model name.
