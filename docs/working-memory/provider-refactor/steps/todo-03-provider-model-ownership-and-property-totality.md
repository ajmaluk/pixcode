# 03 Provider model member, activation, visibility and Registry complete closure

> State: Finished
>
> History: `builtinModelIds/modelIds` and the Complete Properties that were completed at the time of this Todo are still valid; Model `enabled/visibility`, repeated member conflicts and settings interactions have been re-judged by [`Todo 21`](./todo-21-pixcode-builtin-config-ownership-and-model-activation-order.md).
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The target design is [`../design/registry/model-membership-and-enablement.md`](../design/registry/model-membership-and-enablement.md), [`../design/registry/configuration.md`](../design/registry/configuration.md), [`../design/model/input-output-format.md`](../design/model/input-output-format.md)

## 1. Target

The following three sets of homologous issues in the new implementation of Provider Refactor are included in this task:

1. Use `builtinModelIds` to express management model and Personal model members separately with `modelIds` to avoid covering the old list of Personal save with the new Built-in/Account model;
2. Add `enabled` and `visibility` to Model Config to express the visibility of the execution access and user entry points respectively;
3. When Resolver releases Registry, close the config margin to allow Registry, Selection, ModelFactory and Runtime to see only the full model facts.

```text
PixCode Built-in Provider Config
              |
              v
 overlay Account Built-in Provider Config
              |
              v
Effective Built-in Provider Config          PixCode Built-in Model Config Rules
              |                                           +
              v                                  Personal Model Config Rules
 overlay Personal Provider Config                         |
              |                                           v
              v                              Effective Model Config Rules
    Effective Provider Config                            |
    ├─ builtinModelIds                                   |
    └─ modelIds                                          |
              |                                           |
              +---------------------+---------------------+
                                    |
                                    v
                     source-aware Model Inventory
                     ├─ executable candidate
                     ├─ disabled / incomplete / duplicate
                     └─ Built-in candidate + Personal id-conflict diagnostic
                                    |
                                    v
                 RegistryProviderConfig / RegistryModelConfig
                                    |
                  +-----------------+-----------------+
                  |                                   |
                  v                                   v
             Selection Facade                    ModelFactory
                                                      |
                                                      v
                                          Active Model.properties
```

This task does not add compatible DTOs, Runtime capability maps, renderer overlay or new configuration authority.

## 2. The decision has been confirmed

### 2.1 Model member field

Provider Config uses two fields:

```ts
interface ProviderConfig {
  builtinModelIds?: readonly string[] | null;
  modelIds?: readonly string[] | null;
}
```

The normal assembly follows the following mental model:

| Configuration source             | Fields that are usually maintained | semantics                                             |
| -------------------------------- | ---------------------------------- | ----------------------------------------------------- |
| PixCode Built-in Provider Config | `builtinModelIds`                  | Built-in model and order of PixCode declaration       |
| Account Built-in Provider Config | `builtinModelIds`                  | Built-in model set when account interface is provided |
| Personal Provider Config         | `modelIds`                         | Users add, delete, rename and sort Personal models    |

This is the field meaning and code maintenance principle, not the permission system. This task does not establish a Source-specific Provider Config type, a strict Source Schema, a cross-layer field rejection logic, or a Config Service source permissioncheck.

Resolver preserves the two sets and generates the member Inventory in the Built-in order before Personal and after. Personal-only Provider uses the `builtinModelIds` that is naturally empty; the settings page only modifies `modelIds`, and does not provide deleted or rearranged Built-in members interaction.

The field is kept in a tri-mode configuration in Config Overlay and unified in Inventory boundary:

```text
undefined = This layer is not covered
null      = This layer is explicitly empty
array     = This layer provides members and order

The final loss or null -> Inventory In the middle []
```

Therefore, the empty set is legal and does not belong to the Provider configuration; Personal-only Provider does not have to persistence meaningless `builtinModelIds: []`. Model ID is trimmed to the write border, nulls are illegal, and the Registry identity uses a string of precise size-sensitive writing.

Current branch Provider Config Schema has not been released and there is no internal compatibletask for `models[]` v 1 → v 2:

- Directly convert the current field from Schema, `official.json`, Personal write and test fixture to the final field;
- `models[]` in development does not add adjacent schema migration and does not double-read current;
- The current legacy importer direct output final field; it does not constitute the versionhistory of the current Provider Config.

### 2.2 And ID clashes

`builtinModelIds` is formed when the same Provider's `modelIds` contains the same ID as `id-conflict`:

- Delete Personal conflicts, but execute the identity using Built-in-wins;
- Built-in X continue parsing, enter Registry, Selection/fallback and ModelFactory;
- The analysis excludes only the exact Rule that Personal X has in conflict, and other general Personal Rules continue to participate;
- Provider Settings display conflicts that are resolved by users by renaming Personal models or deleting Personal models;
- Save Selection refers to the continuum as Built-in X when X is resolved.

Normal model selection machines do not display special conflict diagnostics, do not add position candidates to Automation,Subagent,Repo Wiki, nor do they extend the Selection Protocol to carry settings bounce information.

The single set contains a duplicate ID to form `duplicate-membership`: silently overload, repeat the ID merge as a Settings diagnostic, before the fix does not resolve, do not select, do not execute; and other modelcontinuework with the Provider. Member repeats and cross-set conflicts are Model-level issues, and cannot access the Provider after General Integrity issues drag the entire Provider to death.

### 2.3 Model `enabled` and `visibility`

Model Config adds a rare overlay field:

```ts
interface ModelConfig {
  enabled?: boolean | null;
  visibility?: "visible" | "hidden" | null;
  // properties / optionSpecs / reasoningMapping
}
```

Built-in General Rule provides `enabled=true`, `visibility="visible"` with full default values, and Personal Rule can be either covered or restored to inheritance. Effective Both fields must be complete.

`enabled=false` says the model has been discontinued by users:

- Settings still display and allow edit, reenable; cannot test during downtime;
- Do not enter the selection candidate, defaultselection or fallback;
- Not entering the Registry can execute index, accurate ModelFactory create and internal tasks cannot be bypassed;
- Active Model that has been created is not terminated due to the Config update, and the Model that has been created follows the new state.

Model `visibility` is synonymous with Provider visibility: Filter user settings/selection facade only, not preventing the full, enabled model from entering the Registry or being created internally. Membership relationships, Provider/Model visibility, Provider/Model enabled, integrity and account authorization are different basic facts and cannot be derived from each other; `executable` / `selectable` is a derivative result of Resolver.

### 2.4 Settings only submit rare Personal Overlay

Settings View returns Effective baseline, Personal explicit configuration, Resolver computed inventory, conflict and integrity issues. Renderer only maintains Personal Draft, does not copy overlay, member port or conflict algorithms, nor does it project Effective Config backwards into Personal Config.

delete `saveEffectiveProvider()` / Effective → Personal Reverse Projection in the normal settings chain; Legacy importer can use one-time difference projection in its read border without entering the official save protocol.

The regular candidate Renderer Draft only copies the rare Personal Config; Effective Config only reads the inheritance baseline. The user only objects the object when he first modifies a configuration item, and restoredefaultdelete Personal field. The conflict candidate does not have a common Effective Draft, but only provides read-only candidate summaries, old Personal precise configuration, and two atomic resolution operations.

## 3. Registry Full type boundary

### 3.1 Smaller only exists in configuration input

```text
Rare Model Config Rule
├─ undefined = The book Rule Not covered
├─ null      = The book Rule Clearly cleared
└─ value     = The book Rule Providing value
             |
             v
       resolve + validateComplete
             |
       +-----+------------------+
       |                        |
       v                        v
Settings candidate       Registry publish
Let's not be complete and bring issues     Only receive full types
```

The following fields must be complete in Registry and download:

- Model `enabled`;
- Model `visibility`;
- `contextWindow`;
- The text/image/video/audio/pdf boolean of `input_format` is:
- `output_format.support_text`;
- `supportsToolCall`, `supportsJsonSchemaOutput`, `supportsNativeWebSearch`, `supportsMidConversationSystem`;
- `optionSpecs.maxOutputTokens`;
- Reasoning Spec is non-empty, default in values, and each level is publicly mapped; the sequence and avoidance of repetition are the responsibility of the configurationreleaseer.

Reasoning Mapping can be used to maintain `disabled`, `off`, `nothink`, `none`, etc. that are not shown in public values.

### 3.2 Registry type

The `ProviderConfig`, which is a rare element, is retained as an overlay type. The new is a Registry release type: `ModelConfig`

```ts
interface RegistryProviderConfig extends ProviderConfig {
  readonly access: CompleteProviderAccessConfig;
  readonly api: CompleteProviderApiConfig;
}

interface RegistryModelConfig extends ModelConfig {
  readonly enabled: boolean;
  readonly visibility: "visible" | "hidden";
  readonly properties: RegistryModelProperties;
  readonly optionSpecs: RegistryModelOptionSpecs;
}
```

They are not new Config Source, persistence Document, overlay layer or Runtime DTO. `requireComplete` successfully returns the same Effective Config object, only tightening the static type, not copying a new configuration fact, nor adding additional deep freeze.

The complete type must simultaneously tighten the sequentially returned value. The inherited rare `toJSON(): ModelConfigObject` cannot leak the optional Properties back to Selection/Protocol; the implementation should cover the full return type or provide the only `toRegistryJSON()`, but not copy the second configuration authority.

Provider Registry release `enabled=true` Full Model, including hidden and renamed Built-in Model with Personal; Settings Resolution retains disabled, incomplete, duplicate and suspended Personal conflict. After the Registry, consumers can no longer view optional Properties or Option Specs.

Provider integrity only narrows down the fact that it is necessary to execute: legitimate Access branches, API types and non-empty Endpoints. `label`, `logoUrl`, `visibility`, Headers etc. are legitimately selectable fieldscontinue retain original semantics; the member set has been projected to Registry `Provider.models`, and executive consumers do not re-read the member field determining membership.

Todo 03 only establishes this unique integrity boundary by the existing Provider Access Schema that was in place when it was launched. Todo 07 reinforces the `account` on the same `CompleteProviderAccessConfig`/`requireComplete` when it introduces structured Account Connection; the task does not establish connection in advance, nor does it declare that Account Access has been terminated.

### 3.3 Settings candidate is a branch contract

```ts
type ProviderModelSettingsItem =
  | {
      kind: "candidate";
      modelId: ModelId;
      source: "builtin" | "personal";
      effectiveConfig: CompleteModelConfigObject;
      personalConfig?: ModelConfigObject;
      effectiveEnabled: boolean;
      effectiveVisibility: "visible" | "hidden";
      providerEnabled: boolean;
      providerVisibility: "visible" | "hidden";
      personalMembershipConflict?: {
        kind: "id-conflict";
        personalExactConfig?: ModelConfigObject;
      };
      issues: readonly ProviderConfigIssue[];
      executable: boolean;
      selectable: boolean;
    }
  | {
      kind: "membership-conflict";
      modelId: ModelId;
      sources: readonly ("builtin" | "personal")[];
      conflict: "duplicate-membership";
      personalExactConfig?: ModelConfigObject;
      issues: readonly ProviderConfigIssue[];
      executable: false;
      selectable: false;
    };
```

The cross-set re-named `personalMembershipConflict` on the Built-in candidate, the Built-in still has a true Effective Config; single-set replication only uses non-executed conflict branches. Provider/Model enabled, visibility, integrity and membership are fundamental facts, `executable` / `selectable` is a derivative result; the UI can derive the main tag, but the domain layer does not compress the only `status`.

### Unknown status of 3.4 downstream delete

The official main chain delete:

```ts
properties?.input_format?.support_image ?? false;
properties?.input_format?.support_text ?? true;
input_format?: ModelInputFormat;
properties?: ModelProperties;
if (allPropertiesPresent) protocol.properties = properties;
```

I'm not sure what I'm saying.

- The `requireCompleteProperties()`, `requireCompleteOptionSpecs()` and Provider must field bootstrap proofs repeatedly;
- Selection/Protocol omits the silence of the entire Properties;
- Settings from missing Effective Property to replace `true/false`;
- Runtime capability map, and fallback of the capability inferred by Catalog, Provider type, Endpoint or modelId.

A single-use legacy importer can parse any old JSON, but only express the fact that the old file is migrating; without declaration the capability does not write Personal Override, continuing with Built-in Rule. Importer cannot use the migration special capability constant or model name, Provider, Endpoint guess value.

## All the other two are in the same room. 4 02 03

Todo 03 is responsible for the fact-finding integrity of the business provider registry:

- The final member field, Inventory, Conflict and Model `enabled` / `visibility`;
- `RegistryProviderConfig` / `RegistryModelConfig`;
- Resolver release is banned;
- Settings, Selection, Protocol and ModelFactory consume full or diagnostic view;
- delete Bootstrap as a proof of the repeated integrity of the business Registry Config;
- Cutting off the new Provider/Model main chain's dependence on capability fallback.

Todo 02 is responsible for the physical retirement of the old execution Registry within the Adapter:

- Variable Provider map and revision subscription;
- `replaceRegistryConfig()`;
- The default Provider, naked Model ID fallback and Connection reverse query in the Adapter Registry;
- Adapter is a private old-fashioned type, resource and lifecycle.

Todo 03 allows the existing Adapter Registry to continue temporarily, but it only receives the complete fact that the Business Registry has been verified. Todo 03 does not move the old Registry field of Todo 02 into the new business abstract.

## 5. Scope of implementation

### Step A: Config and Member Inventory

- The current `models` field is directly replaced by `builtinModelIds` / `modelIds`;
- update Official, Account, Personal and the final output of legacy importer;
- Added Model Config `enabled` / `visibility`, which was defaulted by the Built-in General Rule;
- Resolver integrates missing/null sets into empty arrays at the Inventory boundary, combining members and detecting single set repetitions and cross-set identical ID conflicts; Account projections are not overwritten in advance;
- The collection re-release Built-in identity and exclude conflict Personal Exact Rule; single collection duplication does not enter the Registry.

### Step B: Complete type and Registry

- The complete type of Registry and the only boundary of `requireComplete` defined in the Provider package;
- JSON/Protocol sequencing of complete types returns to complete static types without re-exposing the sparse Config;
- Maintain Settings diagnostics, Registry and accept complete, enabled Built-in/Personal models and hidden models;
- Registry/ModelFactory accurately create,Selection and fallback sharing the same index access restrictions;
- delete Bootstrap repeated proof, non-null fallback and silent omission.

### Step C: Settings, Protocol and UI

- Settings View adds Personal renaming conflicts to the normal Built-in candidate; single sets repeat use of conflict branches; return Provider/Model enabled,visibility,issues and derivative access restrictions respectively;
- delete Effective → Personal Normal saveentry point, save interface directly submit scant Personal Overlay;
- `builtinModelIds` is read-only in the UI, `modelIds` supportnew,delete, rename and sort;
- `renamePersonalModel()` is only judged by the ownership of Personal `modelIds` and moves with the exact Rule atom; new `deletePersonalModel()` delete atom members with their exact Rule;
- Enabled Switchsave Personal Precise Rule, restoredefaultdelete the page;
- Provider page maintains Built-in running state and test, configureedit read-only during conflict, and provides Personal conflict resolution; selection continues to provide normal Built-in, excluding disabled/hidden;
- Connectivity Test uses model `executable` access blocks, and can't just check if there is an ID in the Settings list;
- The input/output properties of the normal Protocol Model Option are required;
- Settings Draft is initialized from the full Effective Properties, and the hidden PDF/Audio is preserved as original.

### Step D: Runtime main chain cleanup

- The properties of the Registry Model to ModelFactory are required.
- Active Model has the full Properties as of the original;
- The normal request, Compact, Memory, Subagent, and Adapter code read only Active Model when running;
- delete Catalog/runtime capabilitymerge and `?? true/false` of the new main chain;
- Video is still subject to Code Capability restrictions on both Model Property and Adapter; Audio does not get unrealized code entry points as a result.
- The physical removal of the old Registry Adapter was completed by Todo 02 implemented by sync.

## 6. Test is ahead

### 6.1 Config and Inventory

1. After the Built-in/Account update `builtinModelIds`, the Personal `modelIds` remains unchanged;
2. Personal-only Provider uses `modelIds`, a free Built-in collection of normal work;
3. The two sets are in their respective order, with the final Inventory for Built-in before, Personal after;
4. The single set duplicates the ID to generate non-executed `duplicate-membership`; the dual set is built-in with the ID release and suspends Personal;
5. Current unreleased `models` field is not officially dubbed by Schema; legacy importer direct output final field;
6. Config JSON round-trip to keep empty sets, nulls and scarcity rules; Inventory to unify the final missing/null set to `[]`;
7. Model ID trim is accurate, size sensitive; Account modellist is silent.

The source write field must be reported as a member attribution is a normal code maintenance principle, not a Source permission system.

### 6.2 Resolver, Registry, enabled and visibility

1. When renaming the dual source, Built-in X continue to parse, select and create, conflicts Personal Precise Rule does not participate;
2. `enabled=false` model is kept in Settings, but not entered in Selection,fallback or precisecreate;
3. Restorefault re-inherits Built-in `enabled` / `visibility`; hidden can be created internally but not entered into the user Facade;
4. Model does not enter the Registry when missing a required Property/Option;
5. Providers do not access the Registry when they lack Access/API/Endpoint;
6. Registry Public type static expresses the full Config; Config update only affects the later created Model;
7. Reasoning Mapping covers all public levels and allows for additional disabled mapping to be retained.

### 6.3 Settings, Protocol and Runtime

1. Settings returns candidate/conflict branches and is deleting the fact that the UI is derived from ready, disabled, incomplete, conflict, and submits only the rare Personal Overlay;
2. Built-in does not display/drive; when renamed Built-in configuration can only be read but tested, and conflict Personal can rename or delete atoms;
3. Personal conflicts are resolved in Settings only, not forming a normal candidate; there is already an X Selection continue pointing to Built-in X;
4. enabled auto save, failure roll back, restoredefault; disabled/incomplete/duplicate disabletest, renamed test Built-in X;
5. Protocol regular candidates always carry full input/output properties;
6. The UI does not default to the lack of capability, and the PDF/Audio hidefield is retained after editing;
7. The regular request, compact, memory, subagent, and the default model read the Active Model Properties round;
8. Image/PDF/Video allows for consistency with the rejects, and the audio trigger does not error in encoding.

Desktop, Web, and mobile devices share the same Settings/Selection Service; this task does not change the remote workspace configurationsync product capability, or the continuous/replayable,queue,restore, or workspace identity.

## 7. Not a target

- Account availability of `unknown` and last-known-good;
- Accountauthentication, Request Auth and Credential lifecycle;
- The structured Account Connection of Todo 07, and the ultimate integrity of the `account`, are enhanced.
- Telemetry,ModelRef,ModelConnectionPort cleanup;
- The product capability of remote workspace configurationsync;
- `modelContextBudget.strategy`, queue and restore;
- The audio content block, attachmententry point or Provider code implementation.

## 8. Completed conditions

The machine is zero:

```text
Officially Provider Config In the middle models[]                                      = 0
Current unreleased Provider Config of schema migration                         = 0
Source Special Provider Config Type of the/Inter-level permissions validation                           = 0
Effective/Registry Model of enabled optional                           = 0
Effective/Registry Model of visibility optional                        = 0
Registry/Selection/Protocol/Runtime The format capability optional                 = 0
The official execution chain support_* of?? true /?? false                              = 0
Settings From the lack Effective Property Adding the default value                             = 0
Registry Repeated requireCompleteProperties                              = 0
Bootstrap Yes, I did. Registry Provider Config Repeat requiredString/fieldvalidation       = 0
Renderer Calculation OverlayMember conflict or Effective -> Personal                  = 0
Members list entered Inventory Silence before Set Go back to the drawing board.                                  = 0
Settings The Commission has also Personal Conflict fakes second Effective Model Config         = 0
Full Registry Config Sequencing returns optional Properties                     = 0
Common model selection candidate for conflict diagnosis                                              = 0
Legacy importer Complementing the compatibility constant or operating hypothesis for lack of capability                        = 0
```

The following is the list of the most common types of sexual harassment:

- Built-in/Account newmodel is not covered by the old Personal member list;
- The user can manage Personal model and use Built-in model by deactivating the Built-in model via Model `enabled`.
- Built-in continue execute when renamed with ID, conflict Personal Precise Rule is suspended and resolved only in Settings;
- The single set repeats only isolating the corresponding ID, not dragging the Provider to death;
- Model visibility is symmetrical to the Provider, affecting only the user Facade and not changing the Registry execution qualification.
- The scarcity is only present in Rule, Personal Overlay and Settings draft/candidate;

## 9. Achieving the result

- Provider members have been changed to `builtinModelIds` / `modelIds`. Account only for Built-in collections, Personal only for user collections;
- Resolver has implemented source-aware Inventory: the cross-set rename maintains the Built-in execution identity and suspends Personal Precision Rule, with single-set repeatedly isolating only the corresponding model;
- Model `enabled` / `visibility`, complete Registry type and only integrity access has been removed; Model, Selection and protocol after the Registry no longer accept the fact that the format is optional;
- Settings has been changed to Direct Edit Slight Personal Overlay. Built-in members cannot be deleted or de-sorted; conflict Personal members can only rename or delete atoms; model enabled can be covered and restored to inheritance;
- Legacy importer only migrates the members of the old file explicit declaration, format, limitations and reasoning mapping, no longer deducting capability by model name, Provider type or Endpoint;
- Config update only affects the later created Model, which has created Model continue holds the complete static fact when creating.
- Registry, Selection, ModelFactory and Runtime only look at the complete model facts;
- The created Model has not been hot-changed by the Config update;
- The Todo 02 has been deleted from the Adapter Registry abstract; the Todo 03 has not copied its field or query side into the Business Registry.

## 10. Verify

At least execute:

```bash
pnpm test:unit:affected
pnpm typecheck
pnpm lint
pnpm fmt:check
pnpm knip
```

UI changes also require the implementation of Provider Settings/Model Selection on the associated Desktop E 2 E, and verify the mobile phone's Web-responsive layout. Check whether `pnpm dep:refs` is zeroed using `rg` and `models[]`, check whether the optional capability, Catalog fallback, old `knip` and Effective → Personal entry point are zeroed. If the entire contains noise in the warehouse, the audit result for the symbols associated with the record-base task is required independently.
