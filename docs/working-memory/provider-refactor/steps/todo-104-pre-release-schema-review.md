# Todo 104: Pre-online persistence Schema for the refinement and refinement of the

> 2026-09-11: [Todo130](todo-130-manual-model-config-editable-field-boundary.md) has replaced the rule in this article that recommends unprepared disable switches/manual full configuration consolidation and full validation: disable in save only, manually only require editfield, system fieldcontinue analysis. **Todo 130 pending implementation**; the context of the old implementation and acceptance is stored as history, not meaning that new semantics have landed.

> 2026-09-10 Subsequent database special: [Todo109](./todo-109-database-migration-consolidation-and-rollback-readability.md) takes over the entire library migration, encryption and rollback readability. The default field/value is retained by using the decided conversion semantics; the default migration is to reconstruct the target field in the new, incompatible unuploaded middle mode, according to the specified old source. The migration is completed, no overruns, and the lack of new configuration should not hinder the read. The minimum necessary duplicate is written as little as possible, and the content cannot be read. This article already contains evidence-based reservations, and conflicts of migration/compatible clauses are subject to subsequent exclusions within the database; it does not affect non-database rulings.

> state: Functional implementation and full batch review have closed and final product acceptance remains limited; 2026-09-10. 6.18 Three roll-back snapshots, core Schema/rule outer layer/name/template, Personal and field fault selection and distribution, run path and source identification are all enabled. 155 file 1296 test, 156 test and Pro settings/sessionrestoreverify are passed; the CLI migrationontest is passed after the actual old data is re-seeded. Both Server/SEA's packaging issues and Windows' physical bookkeeping restrictions do not claim that all products are available online. The 6.19 supporting content for 13 is reviewed on a case-by-case basis; the Todo is unchanged with the Subagent Markdown alongside the Todo 97. currentauthorization(2026-09-10 update): The user has explicitly authorized the correct execution of the part of the decision that is already available; the part that really needs to be retained is the part that is new to the decision. The following links are discussed/not yet authorized/not implemented links are reserved for source history, not representing this round of authorization or completed status. Source: m 2 Original Todo 99, fixed submit 02dfc1b45819626dc6d1614a8e528c72eaed31af; to avoid repairing Todo 99 with Worker, the investigation of Todo 100 has been completed, the weight of the Todo [Implementation of the accounts](../research/todo104-schema-implementation-ledger.md) is changed to Todo 104 when it is entered. Implementation of the state in accordance with the evidence see [Design V2](../design-v2/design.md). Current design entry point:. This article preserves the context, decision and target structure of this round, and does not transcribe the unimplemented name changes into existing code facts.

### The following is the list of the most commonly used methods for calculating the value of a given quantity. 2026-09-10

Do not perform massive regression and Pro verify every time you change a field or a small point. Submit and evidence retention has been completed, and subsequent implementation is carried out in full chain function batches, with the small changes in the B 2 no longer being dismantled into their respective complete acceptance sets.

- In development: First write a differential test, run a directed test that covers current changes; do local type checks when necessary. Small steps like field propagation, fixture update, and more do not repeat trigger full-storage test, full-storage type check, share build or Pro rebuild.
- Batch breakdown: the remaining Provider/Model rule final structure, name/template attribution and corresponding readwrite port as the complete rule batch advancement; and the defaultselection with Personal New Envelope compliant with the filesave/distribution support, after connection and re-acceptance. Run path and source revision as another complete link batch. Allows the merge batch to be disassembled for actual merging, not for small submissions.
- Batch closures: type check, lint, architectural check and related cross-domain regression required for uniform operation, review of all terms and ups and downs; no duplication of evidence that has been passed and not affected by subsequent changes.
- Pro/E 2 E: Following the complete settings/executing link stability, share build, batchverify; not rebuild the same set of cases for each structural field separately. First, complete static and oriented verification, then start expensiveveriy, to avoid the edge-checking type edge-run Pro that leads to repeated reconstruction.
- The first category is failure. Only the critical boundaries of new changes, repairs or unproven checks are re-run; there is a problem record, and each failure will not be extended to a separate fix. True interaction defects can be predetermined to return, but not to restart the entire set of regressions.
- Goal all scope, first spec/test, final complete review and critical acceptance requirements remain unchanged; only adjust the execution and veriy grain, without omitting the necessary coverage, and not without writing the test as passed.

## 1. Background and discussion methods

This round starts with staging, which is a new branch of the possible persistence schema. Users want to have the field name and structure design clear before going online, avoiding discovery issues after official release, forced migration of user data. Model Selection, Provider Config, Model Config are the primary focus of the core structure; the scope of review beyond these three names is to follow up with other new structures along the actual storage location.

Users allow the full weight of the schema to be named, rearranged and designed for the long term for the branch that has not yet been officially released; staging the upgraded compatible data for the released data is kept separately. This does not mean that all compatible, rollback or naming policies have been decided, nor does it mean that authorization is immediately modified to implement.

The first round of the collaboration agreed:

- The first is the discussion of the issues, starting from the core structure. The user clearly corrects the filter not to make you change directly, but to discuss how to change the filter.
- The disc is only updated with the decision document. The first two best-respected errors were previously corrected as implementing authorization, with all code, test and temporary document modifications being withdrawn; no product submissions were made. The re-deployment of the decision is to be reviewed, not completed.
- Focus on the schema. Fields, types, options, nulls, nestings, etc. are a discussion angle, not a mechanical checklist.
- The specific code-based issues of discovery can be raised, but cannot be written as a discovery flaw or user judgment.
- When users ask for field calls, they answer the actual call first; do not automatically extend to the architecture modification task.
- Users then explicitly requested that the game be too radical: no clear benefits of pure naming and package streamlining; no continuous expansion; refresh/distribution record implementation under the 6.13 contraction scheme; no restore has withdrawn the recommendations.
- Risk judgments are based on verifiability: users who clearly verify easily are not considered high risk. The workload is large, the impact is not limited to the reasons for the design being withdrawn; it is necessary to explain whether the scenario can stabilize the construction, whether the result can be determined, and the difference between existing tests and verification. The first is the "Cross-Around" of the 6.17.
- The discussion and drop-down discs are unified using interfaces to show the schema by layer: first top layer, then the member structure respectively; each layer is given a code to the layer with a sentence describing the modification point. The interface field is directly unfolded without the Omit or intermediate Identity type covering the layer structure; while implementation is still repeated, the schema and derivative types are used, and the display interface is not copied into another set of implementing definitions. The common field of the same layer does not explain itself in detail, and is often embedded in a complete nested structure.
- Each round of summaries covers only the current discussion structures, not repeating other structures that have been confirmed before the ribbon; the entire history ruling is retained when the disc is dropped.
- File / Data table, schemaVersion, revision, and discussion by topic; scope limited to staging new or changing persistence structures, without unfolding unrelated existing mechanisms.
- The structural adjustments that have been identified are as follows: 3, 5, 6; record judgments are not equivalent to authorization implementation, and other structures cannot be automatically implemented because they are included in this Todo.
- The latest shrinkage: users decide only what needs to be changed in Todo, and other Todo and this branch have already been removed from the review task. The emphasis is on allowing omissions, and not on destroying existing behavior; and not on pursuing a full-scale extension.

### 1.1 Schema with the only source of fact of the type (new principles in this round)

For the persistence/prototype data structure involved in Todo, schema is the only source of fact for fields, nestings and constraints. A schema is prohibited, but a semantics interface/type field list is independently written; the type is derived from the schema, or duplicated through the derivative type.

- Normal data types use `z.infer` / `z.output`; schemas are transformed and require expression of pre-input analysis, using `z.input`, and cannot confuse input data with the class after conversion into the same type.
- The variable replication base schema, such as complete, scarcity coverage, fixed pattern, and similar groups merge to clearly handle the nested must-fill constraints without separately copying the field. Only the top layer required does not make all the members of the nest complete.
- savevalidation and declassificationvalidation Repeat the corresponding schema and content sharing constraints, no longer maintaining a parallel field integrity list. The current code uses the useRecommendedConfig and the intermediate program useSmartConfig, which does not enter the final persistence structure.
- The class with the behavior of `overlay`, `toJSON`, etc. can be preserved; the existence of a class does not equate to repeating a data schema. The type of derivative that is used to construct inputs, sequentially form and the necessary type of compression is still required.
- Current schema modules depend on class; when implemented, the basic data schema and the behaviour class should remain unilaterally dependent, cannot generate circular reference for the derivative type, nor can it rely on any/type assert to pretend that the derivative is completed.
- The interface code block is used to communicate the target structure layer by layer, and does not represent the second type definition that is required to be handwritten when implemented.

This principle has been incorporated into Todo, which is a user-required feature; current only performs directed verification and recording, and is not implemented.

### 1.2 Read and implement based on

The final target structure of this Todo is prioritized by the history description of the history of the previous program; the history name is only used to position the modified entry point, not as a second set of acceptable formats. Once implemented, this resolution replaces the conflict parts of the old design and the current description of syncupdate Design V 2. The uninvolved behavior is in line with the status quo; the absence of alternative rulings is not the same as a new mechanism that can be self-sustaining.

This interface only shows the shape of the field, and the constraints that are not expressed in TypeScript for existing operations remain, such as non-empty ID, positive integer limits, non-empty options arrays, legitimate rules and compilable maps. You can't release validation because the interface is written as a string/number, or you can't change the scant coverage schema completely into a complete configuration schema.

## 2. Model Selection: Confirmed

The user is given the following general structure:

### 2.1 Top of the floor

Maintain Provider identity, model and options.

```ts
interface ModelSelection {
  providerId: string;
  modelId: string;
  options?: ModelSelectionOptions;
}
```

### 2.2 Options

Only the reasoning level is reserved; the name interface is for layered display only, and no new type of modification of the ruling.

```ts
interface ModelSelectionOptions {
  reasoningLevel?: string;
}
```

### 2.3 Background of the ruling

The decision was made:

1. The expression of the default default default is in the user's top-level schema, and does not give a general ModelSelection new differentiation field.
2. `maxOutputTokens` is not part of the model selection and is not intentionally included in the `options`. The ModelConfig option for subsequent confirmation is defined in section 5, with the selection value being kept separate.
3. The completeness of the execution is a function of validation, and therefore does not extend the discussion of ModelSelection schemes.
4. This round does not require a change in the name or option for `reasoningLevel` new enum, nor does it authorize the addition of other options fields.

Subsequent user unification adopted the design of the ModelSelection kit to be accessed on existing structures, no longer discussing consumption locations individually; see 6.14 for specific scope. The adoption of structural swaps, old data migration and consumer adaptation still needs to be verified when implemented.

## 3. ProviderConfig: Confirmed changes and reservations

| project                                    | The final decision                                                            | The background                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modelIds`                                 | The name of the company is `personalModelIds`.                                | The original field only represents the user-added model, and is easily misinterpreted as a complete model set when it is in parallel with `builtinModelIds`.                                                                                                                       |
| `api.baseURL`                              | The name of the company is `api.baseUrl`.                                     | The name is in line with the abbreviation name style of `apiKeyManagementUrl`. The ruling is limited to the current discussion of the schema, not the mechanical renaming of all SDK parameters.                                                                                   |
| `label`                                    | From ProviderConfig delete, the outer layer rule is changed to `providerName` | Templates only retain the templateNameMap; generate, replace and save in the current language when creating the default Provider name, see 6.5.                                                                                                                                    |
| `api` / `ProviderApiConfig`                | Keeping the nesting and independent structure                                 | Initially, the question of whether this layer is needed was raised, and then the top-level `apiType`, `baseUrl`, `headers` were discussed. The user remembers the previously existing OAuth considerations, specifically requiring restore `api`. The proposal has been withdrawn. |
| `access`                                   | Preserving the existing joint structure                                       | This round does not decide on new OAuth types or specific OAuth fields; the future of OAuth may be the reason for the grouping to be kept, not the current implementation of OAuth.                                                                                                |
| `entitled`                                 | Keeping names, locations and existing semantics                               | Provider Config can contain dynamic facts, and not final authorization parties; see the following section.                                                                                                                                                                         |
| `group`, `logo`, `visibility`              | Preserving existing designs                                                   | The meaning and call has been explained, and this round does not confirm renaming, type change or extension field.                                                                                                                                                                 |
| Type names such as `ProviderConfigOverlay` | The new name is not yet known.                                                | The user clearly ends the discussion on the name.                                                                                                                                                                                                                                  |
| field optionality with `null`              | The wheel remains as it is                                                    | No new rulings have been made to change the field selectivity or remove semantics.                                                                                                                                                                                                 |

Originally, the providerId was retained for the external map key, the templateId was located in ProviderConfig; this phase was replaced by the final external structure in 6.4: both the providerId and the templateId entered the instance rule, and the ProviderConfig only carried configuration content. `builtinModelIds` and `modelOrder` remain under their current names.

### 3.1 Target structure (discussed result, not yet landed)

The following interfaces express only the schema shapes discussed in this round, and do not require current class, ID type or readonly to be rewritten for these interfaces.

** Top layer**: `modelIds` is changed to `personalModelIds`; templateId is moved to the outer layer rule, label is removed and changed to the outer layer providerName, the rest of the field and grouping remain.

```ts
interface ProviderConfig {
  group?: ProviderGroup | null;
  logo?: ProviderLogoRef | null;

  api?: ProviderApiConfig | null;
  access?: ProviderAccessConfig | null;

  builtinModelIds?: string[] | null;
  personalModelIds?: string[] | null;
  modelOrder?: string[] | null;

  visibility?: "visible" | "hidden" | null;
}
```

**group**: Keeping the existing three values.

```ts
type ProviderGroup = "standard-personal" | "zai-family" | "account-provider-family";
```

**logo**: Keep the built-in resource reference structure.

```ts
interface ProviderLogoRef {
  type: "builtin";
  key: string;
}
```

**api**: Keep the nested, and `baseURL` is changed to `baseUrl`.

```ts
interface ProviderApiConfig {
  type?: ProviderApiType | null;
  baseUrl?: string | null;
  headers?: Record<string, string> | null;
}
```

**API type**: Keeping the existing three values.

```ts
type ProviderApiType = "anthropic-messages" | "openai-chat-completions" | "openai-responses";
```

**access**: two access structures are retained, no new OAuth branches.

```ts
type ProviderAccessConfig = ApiKeyAccessConfig | ZhipuAccountAccessConfig;
```

The key access to the API is to keep the field.

```ts
interface ApiKeyAccessConfig {
  type: "api-key";
  apiKey?: string | null;
  apiKeyManagementUrl?: string | null;
}
```

**accountaccess**: field maintained, including entitled.

```ts
interface ZhipuAccountAccessConfig {
  type: "account";
  accountType?: "zai" | "account-provider" | null;
  mode?: "start-plan" | "individual-coding-plan" | "team-coding-plan" | "off-peak" | null;
  entitled?: boolean | null;
}
```

** External rule set**: Unified in section 6.4, no longer carries a Provider identity that is sequentially recorded with the Record key; internal queries can still be set to Map index.

### 3.2 Has been explained as a field context

- `group` is a product category: `standard-personal` corresponding to the ordinary individual Provider (including API Key Provider from templatecreate), `zai-family` / `account-provider-family` corresponding to the accountplan Provider. Current is used for group sorting, settings navigation, delete limit and save group validation; this round does not decide to reconstruct these calls.
- `logo` already has a schema: `{ type: "builtin", key: string }`, validation key is not empty when running, and is not limited to fixed key enum. The UI maps the key to embedded icons, with unknown keys with a bottom; no URL, customupload or other logo types are added in this round.
- `visibility` controls whether the common settings and model selection entry points are displayed, not close execution. The hidden Off-Peak Provider is still available for entry point execution purposes.

## 4. Entitled Judgment and Calling Background

Final user explanation: This Config decides what PixCode thinks cannot be used with this model when requested; whether it is eligible for final use is still jointly decided by the account and remote. Therefore, `entitled` is commonly used in Provider Config.

```text
Internally / account / Personal configuration
          |
          v
Effective Provider ConfigCan contain dynamic facts
          |
          v
PixCode Localavailability judgement and request assembly
          |
          v
Accessmaterials for the request period -> Final authentication of the model service / authorization
```

The report also highlights the importance of the EU's efforts to achieve a sustainable and sustainable future.

- It can't be because the name Config, asserts that it only allows static facts, which must be the same as user drop-disk configuration.
- The `entitled` is not only dynamic, it is not positioned in the right position and needs to be moved elsewhere.
- The previously unidentified user design issues from App/CLI attribution differences, state projections and burrow point exporting methods are not listed as defects to be repaired.
- This wheel has no authorization to change `entitled`, `accountState`, protocolaccess objects or related consumers.

The following is just save this static call formula, to understand the field later, not to edit the list:

| path                         | Current role                                                                                                                                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account results analyzed     | `available` is true, `pending` / `unavailable` is false; unknown can be used to follow the same identical old result, and no old result is false. The first account is false when the facts do not arrive.                          |
| App Off-Peak                 | The current value of the individual/team plan for the same account system is available.                                                                                                                                             |
| Independent CLI              | The configuration check determines whether an entitled account provider exists.                                                                                                                                                     |
| Provider Resolver / Registry | The account provider's execution requirements entitled to true, while checking current, configuration integrity, etc.; selectivity is also affected by visibility.                                                                  |
| Settings page                | Participate in navigation projects accountstat, plan card, Start Plan visibility, connection/re-authorization to complete judgement and first sync.                                                                                 |
| Quota and planquery          | The sidebar, settings page, input box and plan identity snapshot, access to account access objects and refresh fingerprints through the public helper.                                                                              |
| plan only read queries       | Special inspection helper allows for a portion of the entitled statequery rights; return to entitled judgment without accountState. It is used for settings details, rights hooks, manual banner acquisition and OAuth postrefresh. |
| purchase entry point         | Using entitled Provider to infer the planstate when entering the purchase entry point, for Automations, Off-Peak and newly built entry points.                                                                                      |
| Types and projections        | The field appears in the Provider Access Config, AccountProviderState projection and protocolaccountaccess objects; this round does not change these structures.                                                                    |

The main code evidence (record timefield is still the original name):

- [ProviderConfig and Access types](../../../../packages/provider/src/config/provider-config.ts)
- [Schema when running](../../../../packages/provider/src/config/schema.ts)
- [Account results analysis and state projections](../../../../packages/provider/src/account-provider-resolution.ts)
- [Execution of the Qualification Judgment](../../../../packages/provider/src/resolver.ts)
- [App account connection analysis](../../../../packages/services/src/model-provider/accountProviderConnectionResolver.ts)
- [CLI account configuration](../../../../apps/pixcode-cli/packages/bootstrap/src/app/standalone-account-provider-runtime.ts)
- [UI Account Access helpers](../../../../packages/ui/src/lib/accountProviderAccess.ts)
- [Provider settings page](../../../../packages/ui/src/settings/ModelProviderSection.tsx)
- [Planstate computation](../../../../packages/ui/src/settings/model-provider-section/providerFamilyConnectionVisibility.ts)
- [The plan is a snapshot of identity](../../../../packages/ui/src/hooks/usePlanIdentitySnapshot.ts)
- [purchase entry point](../../../../packages/ui/src/lib/codingPlanFunnelTelemetry.ts)
- [The protocol accounts are accessed](../../../../packages/shared/src/pixcode-protocol/index.ts)

## 5. ModelConfig: Confirmed changes to the layered target structure

The user has confirmed the following three things that have not been modified:

- `properties.input_format` / `output_format` is renamed `inputFormat` / `outputFormat`, and internally `support_text`, `support_image`, `support_video`, `support_audio`, `support_pdf`, and is renamed `supportsText`, `supportsImage`, `supportsVideo`, `supportsAudio`, `supportsPdf`, respectively.
- `requiresMfjsToolSchema` moves from the top of ModelConfig to `properties`, along with other model capabilities and constraints.
- The first is the `optionSpecs.reasoningLevel.type` and `optionSpecs.maxOutputTokens.type`. The user first requests to see the actual schema, confirms the member name has been separately bounding enum / limit structure, and explicitly agrees to delete.

The basis for delete `type` is that the current schema has already assigned `reasoningLevel` binding to `enumOptionSpecSchema`, assigned `maxOutputTokens` binding to `limitOptionSpecSchema`; not assigned between different member forms by `type`. The variable name for `map` is also binding to both options respectively. In this stage, confirm delete two option types first; then 6.6 and confirm delete the rule type separately by the set. Provider Access still needs member form differentiation type preservation, not full warehouse mechanical delete.

The remaining fields, option and null remain as they are; `enabled` is still a model-enabled configuration. The following interfaces are used to express the target shape, without requiring a current class/readonly substitution for implementation. Commonfield does not add to the general design checklist.

### 5.1 Top of the floor

`requiresMfjsToolSchema` moved the top layer and put it in properties.

```ts
interface ModelConfig {
  enabled?: boolean | null;
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
}
```

### 5.2 Properties

Input output format field is renamed to Hump. `requiresMfjsToolSchema`

```ts
interface ModelPropertiesConfig {
  requiresMfjsToolSchema?: boolean | null;
  contextWindow?: number | null;
  inputFormat?: ModelInputFormatConfig | null;
  outputFormat?: ModelOutputFormatConfig | null;
  supportsToolCall?: boolean | null;
  supportsJsonSchemaOutput?: boolean | null;
  supportsNativeWebSearch?: boolean | null;
  supportsMidConversationSystem?: boolean | null;
}
```

### 5.3 Input and output format

The internal field is unified as `supportsXxx`.

```ts
interface ModelInputFormatConfig {
  supportsText?: boolean | null;
  supportsImage?: boolean | null;
  supportsVideo?: boolean | null;
  supportsAudio?: boolean | null;
  supportsPdf?: boolean | null;
}

interface ModelOutputFormatConfig {
  supportsText?: boolean | null;
}
```

### 5.4 OptionSpecs

This layer is unchanged.

```ts
interface ModelOptionSpecsConfig {
  reasoningLevel?: EnumOptionSpecConfig | null;
  maxOutputTokens?: LimitOptionSpecConfig | null;
}
```

### 5.5 Option defined

delete two `type` fields in the enum / limit structure.

> Implementation progress: 2026-09-10: This item has been accessed by B 2 c schema, behaviour class, Built-in, CLI contract, settingssave and test; the 5 media reset renaming/MFJS move has also been completed by B 2 d. The Pro SC 90 /F 98 was passed. The subsequent rule grouping/manual configuration independent set is not complete and the 5 node field can not be considered as a complete Todo. The full evidence is available in the implementation book.

```ts
interface EnumOptionSpecConfig {
  values?: string[] | null;
  map?: string | null;
}

interface LimitOptionSpecConfig {
  max?: number | null;
  map?: string | null;
}
```

`values` maintains ordered levelsemantics, `max` maintains supportlimitsemantics, and `map` maintains an expression string for converting request parameters. The new variant has not been decided on, nor is it newoption. `EnumOptionSpecConfig` `LimitOptionSpecConfig`

Smaller coverage semantics holds: field absences represent the front layer, null represent explicit deletion; configuration objects are replaced by the general values of the existing rule, such as coverage, arrays and headers. When renaming and moving fields, null cannot be converted to default, nor can array additions or headers be merged by hand. The complete parametric constraints of ManualModelConfig are a separate exception, see 6.2.

The code is based on [ModelConfig type and option definition](../../../../packages/provider/src/config/model-config.ts), [schema when fieldbinding is running](../../../../packages/provider/src/config/schema.ts). The record will be maintained with the old name, top layer `requiresMfjsToolSchema` and two `type` fields.

## 6. This round of rules structure discussion with state

### 6.1 Match field renamed: Confirmed

`baseURLMatch` is renamed `baseUrlMatch` and `apiMatch` is renamed `apiTypeMatch`. The following further confirm the delete provider Match field and corresponding matching logic; the following shows only public fields that can be replicated, not the fourth Match rule that allows direct writefile. The set must use the strict schema of 6.3, and the wider structure cannot accept the multi-layered conditions.

```ts
interface MatchModelConfigRule {
  modelMatch: string;
  apiTypeMatch?: string;
  baseUrlMatch?: string;
  config: ModelConfig;
}
```

### 6.2 Smart configuration and manual configuration: two rules, two sets, confirmed

The user presents the completeness of config by the smart configuration mode, avoiding the fact that incomplete parameters can still be saved when the smart configuration is closed, and requests that the derivative replicate instead of copy the structure when implemented. The discussion started with the change of the name from useRecommendedConfig to useSmartConfig, and then the change of the name to two specific rules for ProviderModelConfigRule / ManualProviderModelConfigRule, which are placed into two sets respectively. Finally, the confirm persistencerule no longer saves repeated type, the pattern is expressed by the set to which it belongs, and use SmartConfig no longer persistence. The UI concept is still called the Intelligent Configuration Concept.

The complete configuration after the close is called ManualModelConfig, which corresponds to manualModelConfigSchema, replacing the FixedModelConfig / fixedModelConfigSchema in the previous program. The smart configuration is still allowed local coverage when it is enabled, and the manual configuration bar allows the full configuration mode after the smart configuration is closed.

Current code schema Only declaration useRecommendedConfig Select boolean + rare ModelConfig; new / editentry point calls `assertFixedModelConfigComplete` through `validateComplete` and excludes enabled missing items, and fixed mode resolution will not be missing from the recommended configuration, and finally Registry recheck integrity.

Individual set layers: two rules are divided into two members, not mixed into a union array.

```ts
interface PersonalModelConfigRules {
  providerModelRules: ProviderModelConfigRule[];
  manualProviderModelRules: ManualProviderModelConfigRule[];
}
```

Normal precise rule layers: participate in a pre-layer configuration superimposition, representing intelligent configuration in individual sets; built-in precise rule repeats this type.

```ts
interface ProviderModelConfigRule {
  providerId: string;
  modelId: string;
  config: ModelConfig;
}
```

Manual precision rule layer: model parameters complete, without missing any configuration recommendations.

```ts
interface ManualProviderModelConfigRule {
  providerId: string;
  modelId: string;
  config: ManualModelConfig;
}
```

The same provider ID + model ID can only belong to one of these groups in a personal configuration, and does not allow simultaneous declaration intelligent and manual configuration. The switch mode changes the set to which the entry belongs, without maintaining the second mode bul value; savealidation repeats the rule schema of the set to which it belongs.

Manual configuration layer: All enabled, model parameters and embedded members are complete except for independent management. Full type names are used to demonstrate tasks and implement a repeated basic schema.

```ts
interface ManualModelConfig {
  enabled?: boolean | null;
  properties: CompleteModelProperties;
  optionSpecs: CompleteModelOptionSpecs;
}
```

Relation to complete configuration: complete configuration is used to describe ready-made model configuration, enabled and mandatory; manual configuration is only loosely enabled, and the rest of the members are duplicated. The following is a target data shape, a current implementation without a directly replicable independent completeModelConfigSchema, which needs to be derived from a shared field schema, rather than assuming it already exists.

```ts
interface CompleteModelConfig {
  enabled: boolean;
  properties: CompleteModelProperties;
  optionSpecs: CompleteModelOptionSpecs;
}
```

Manual rules participate in the analysis while retaining the first layer enabled, and then applying the manual rule's own enabled coverage; while properties/optionSpecs uses the full manual value, without missing from the smart configuration. The model cannot be removed from the original model power-on state due to the closed intelligent configuration. This continues the current fixed mode behavior, not new third mode or additional statefield.

Full property layer: Leaffield must be null and not null.

```ts
interface CompleteModelProperties {
  requiresMfjsToolSchema: boolean;
  contextWindow: number;
  inputFormat: CompleteModelInputFormat;
  outputFormat: CompleteModelOutputFormat;
  supportsToolCall: boolean;
  supportsJsonSchemaOutput: boolean;
  supportsNativeWebSearch: boolean;
  supportsMidConversationSystem: boolean;
}
```

Full Inputoutput Format Layer: Each capability is explicitly declared.

```ts
interface CompleteModelInputFormat {
  supportsText: boolean;
  supportsImage: boolean;
  supportsVideo: boolean;
  supportsAudio: boolean;
  supportsPdf: boolean;
}

interface CompleteModelOutputFormat {
  supportsText: boolean;
}
```

Complete option layer: The required fields of the two options are all complete.

```ts
interface CompleteModelOptionSpecs {
  reasoningLevel: EnumOptionSpec;
  maxOutputTokens: LimitOptionSpec;
}
```

option member layer: Replicate the full version of the corresponding option schema without restore the deleted option type.

```ts
interface EnumOptionSpec {
  values: string[];
  map: string;
}

interface LimitOptionSpec {
  max: number;
  map: string;
}
```

Implement layer replication convention: from the derivative manual version of the already precise rule base schema, only the manual ModelConfigSchema is replaced with the manualConfigSchema, and then the infer type respectively; manualModelConfigSchema is enabled from the derivative of the complete configuration schema, only the release is enabled. The new ProviderModelRuleIdentity is not available, nor does it retain the previous PersonalProviderModelConfigRule condition type as a second set of persistence structures.

When saved, the entire rule can be solved directly using the corresponding rule schema, and the fixed mode integrity check can be maintained separately; constraints such as the numerical range, array content, and Map must also be used simultaneously. Normal smart rules can still be sparse, and manual rules must be complete, not simultaneously loose or tight. fileread currently allows incomplete configuration; in future manual rule-validation failures, the error processing of the individual file along the boundary of the file is not authorized, and the routine does not allow newdelete of the entire file, automatically repairing parameters or stealthily changing the smart mode. If the existing error handling cannot be adapted at the time of implementation, specific conflicts should be reported.

The evidence is: [new/edit and fixed mode validation](../../../../packages/provider/src/config-service.ts), [rule schema](../../../../packages/provider/src/config/schema.ts), [Fixed mode analysis](../../../../packages/provider/src/config/model-config.ts).

### Model Rule for each layer of 6.3: boundary and built-in member names confirmed

The current code includes modelRules, modelApiRules, providerSiteRules, and the widely used matchModelConfigRuleSchema, which is sorted by the API/URL field for whether there is a reclassification. This round confirms that each layer has established an independent strict schema, using the public definition of extend; all three levels of Match prohibit providerMatch, and that instance identity is only expressed by the precise rule providerId + modelId.

Set layer: Built-in member providerModelRules is renamed builtinProviderModelRules, with builtin prefix only; the providerInstanceModelRules / ProviderInstanceModelConfigRule is renamed without the previously mistakenly mentioned providerInstanceModelRules being adopted. The individual set of providerModelRules is maintained by the rule type ProviderModelConfigRule, without adding the builtin prefix.

```ts
interface BuiltinModelConfigRules {
  modelRules: ModelMatchConfigRule[];
  modelApiRules: ModelApiMatchConfigRule[];
  providerSiteRules: ProviderSiteMatchConfigRule[];
  templateModelRules: TemplateModelConfigRule[];
  builtinProviderModelRules: ProviderModelConfigRule[];
}
```

Model Level: ModelMatch must be completed and does not accept the Provider, API, URL conditions.

```ts
interface ModelMatchConfigRule {
  modelMatch: string;
  config: ModelConfig;
}
```

Model + API layer: Repeat the Model layer, adding the required apiTypeMatch, and do not accept the Provider ∙ URL conditions.

```ts
interface ModelApiMatchConfigRule {
  modelMatch: string;
  apiTypeMatch: string;
  config: ModelConfig;
}
```

Site Layer: Repeat the Model Layer, add the required baseUrlMatch and the optional apiTypeMatch, not accepting the Provider's terms.

```ts
interface ProviderSiteMatchConfigRule {
  modelMatch: string;
  baseUrlMatch: string;
  apiTypeMatch?: string;
  config: ModelConfig;
}
```

All three levels of modelMatch are required; when the entire site is generic, the `".*"` is clearly written. The user has confirmed that this is the use of the middle system rule, which is already available on the site of the account providers Anthropic. The above interface is used for layered display, and the actual type must still be derived from the corresponding schema; the schema cannot be accepted by the unknown providerMatch when running, but can only be deleted from the TypeScript field.

Matching fields are still normal expression strings, andapiTypeMatch does not convert to a single API enumeration value. Keep current whole-series matches, modelMatch, ignore size typing and URL standardization semantics; do not change the name sequence to equivalent judgments or sub-series matches. Characters such as points in the site path need to be correctly translated in normal semantics.

The model configuration is still layer by layer; the grouping and delete type do not change priorities and do not allow sequencing again based on field guess. The normal and manual individual rules are mutually exclusive according to 6.2, and do not depend on the two groups who line up behind to resolve the conflict.

```text
modelRules -> modelApiRules -> providerSiteRules
    -> templateModelRules -> builtinProviderModelRules
    -> The common rule Or Personal manual rule
```

Template Modelrule Layer: The templateModelRules set defines the category and no longer saves the repeated type.

```ts
interface TemplateModelConfigRule {
  templateId: string;
  modelId: string;
  config: ModelConfig;
}
```

The Provider ModelRule is precise, see 6.2; the built-in set accepts only the normal ProviderModelConfigRule, not the default rule.

### 6.3. 1 Existing four layer rule: all are included in the Site layer, confirmed

This round is verified by actual configuration and submitrecord discovery: the Model layer has one account Provider and a routing rule, and the Model + API layer has three Provider conditions rules. The user explicitly refused to use the providerMatch, which was recommended by the proposed provider to be kept by the current user; the scheme should be limited by the layered responsibilities and should not be looser for the layered rule.

| Original location and conditions                                              | Coverage                                                | After confirmation                                                                                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model: account Individual / Team / Start Plan Provider, modelMatch for `".*"` | Image and video input is true                           | Changed to Endpoint Conditions and moved to providerSiteRules; retained modelMatch `".*"`                                                          |
| Model + API: anthropic,Claude model,Anthropic Messages                        | The first is the search, the middle is the true system. | Move to providerSiteRules, match to Anthropic Endpoint, and keep model and API conditions                                                          |
| Model + API: moonshot-kimi, K 3 series, and Anthropic Messages                | MFJS tool Schema is true                                | Move to providerSiteRules, match to Moonshot Endpoint, and keep the K 3 model and API conditions, without upgrading the general rule for all sites |
| The following is a list of the most commonly used methods for analyzing data: | The first is the search, the middle is the true system. | Move to providerSiteRules, matched to DeepSeek Endpoint, and retain modelMatch `".*"` and API conditions                                           |

Endpoint is a current configuration/template record that generates matching conditions on the corresponding path when implemented, rather than being enlarged to the entire domain name by conversion to the Site rule:

- The three endpoints used by the current individual, team, and Start Plan are: `https://api.z.ai/api/anthropic`, `https://api.anthropic.com/api/anthropic`, `https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic`.
- Anthropic: `https://api.anthropic.com/v1`.
- Moonshot: `https://api.moonshot.cn/anthropic`.
- DeepSeek: `https://api.deepseek.com/anthropic`.

The user explicitly agrees to the image/video according to the Endpoint declaration: the normal API Key instance of the Endpoint has the same site capability as the account instance. Previously, the account capability had to be kept in the builtinProviderModelRules, so that the recommendations for defaulting on ordinary API Key instances were replaced by this ruling and could not continue as a binding implementation. The original accountrule did not include Off-Peak, and this time it did not add its independent Endpoint.

The following two common Anthropic Endpoint site rules have been retained by the account providers: modelMatch for `".*"`; API for Anthropic Messages; declaration supports Native WebSearch and supports MidConversationSystem for true. This time, do not extend this search rule to Start Plan Endpoint without the need for a search rule; do not confuse the URL conditions of different rules because the image/video rule contains Start Plan.

Finally, delete the provider Match field and corresponding analysis, matching, and sequencing logic; the four original rules are changed to site rules, and the new format is not compatible to keep the second set of Provider's normal matching entry points. The exact instance rule for providerId + modelId is retained.

The evidence is: [current Built-in configuration](../../../../config/provider/pixcode-builtin.json), [Rule analysis and sequencing](../../../../packages/provider/src/config/model-config.ts). The account media sharing rule is included in the template re-submit `9d3289240d4`; these are static realities and the design decisions of this round, without claiming to have completed the actual service end capabilityverify.

### 6.4 Provider Template, instance and rule set: Confirmed

The user thinks that the templateId is inverted in ProviderConfig; initially the ProviderDefinition outer scheme is pointed out as having more than one layer, identity still distributed, and name asymmetrical arrays. The provider ID is then placed in the outer layer, named as a ModelConfigRule symmetry, and the template is integrated into the rule system. The user further points out that the Provider uses the Rule[],Model using Rules asymmetrically, ultimately unified into the object of the rule set, and categorically arrayed internally.

In-built configuration content layer: both sides use rule set objects.

```ts
interface BuiltinProviderConfig {
  providerConfigRules: BuiltinProviderConfigRules;
  modelConfigRules: BuiltinModelConfigRules;
}
```

Provider rule set layer: Templates are grouped by instance, replacing the packaging of previously independent provider templates and providers.

```ts
interface BuiltinProviderConfigRules {
  templateRules: ProviderTemplateConfigRule[];
  providerRules: ProviderConfigRule[];
}
```

Template rule layer: Contains template identity, name and configuration content.

```ts
interface ProviderTemplateConfigRule {
  templateId: string;
  templateNameMap: ProviderTemplateNameMap;
  config: ProviderConfig;
}
```

Example rule layer: Contains the identity of the specific Provider and the template relationships that can be selected.

```ts
interface ProviderConfigRule {
  providerId: string;
  templateId?: string | null;
  providerName?: string | null;
  config: ProviderConfig;
}
```

The type name restore is explicitly ProviderConfigRule, without the previously misapplied ProviderInstanceConfigRule. The user-required builtin prefix is only for members of the builtinProviderModelRules set of Model rules, and does not change the names of these rule types.

In the ProviderConfig, you can remove templateId and label. Both rules use configuration content repeatedly, but the schema is still limited to allowing fields, such as the template does not allow for save API Key. Personal configuration only allows for instance rules, thus not adding to the user's custom template functionality; personal file packaging has been confirmed, see 6.7. For further details on the source-specific configuration, see 6.8. The name of the final decision is 6.5.

Structural transformation of borders:

- The original Record key was moved to rule providerId, the original config.templateId was moved to rule templateId, the instance original label was moved to the external providerName, the rest of the configurationfield was kept in the config; the template original config.label was no longer used as the second default name source.
- The providerId, modelId of the new Provider identity system is maintained, and the saved ModelSelection identity is not changed by this removal. The old identity of staging is still transferred to the new system according to the existing importer/identity conversion rule; the removal of the staging cannot be misinterpreted as cancelling the old identity migration without changing the ID.
- The unique identity of the original Provider/Template mapping is retained by the Record Transfer array: the same source providerRules do not duplicate the providerId, the templateRules do not duplicate the templateId; different sources cover the same Provider and are still valid. You can't move Map first and then use the last item to swallow the repeating entry. This restriction does not extend to prohibiting multiple Match rule models from running on the same model.
- ProviderOrder continue is an independent expression display sequence, not automatically converted to an array sequence.
- The template index is created when analyzing, and no template and instance are required to be ranked by reference.
- The upgradeentry point of the old staging data should be the final output structure; the unreleased middle format of this branch does not require transition migration, version boundaries see 6.11, there are already migrationentry points and verification positions see 6.16.

```text
providerConfigRules
    +-- templateRules -> Template index
    +-- providerRules -> by templateId Check the template -> Synthetic instance configuration
```

Previously, the ProviderDefinition,ProviderConfigRules = ProviderConfigRule[] and the template providerTemplates were replaced by the above structures, not as parallel implementations.

### 6.5 Template name and Provider name: Confirmed

The template retains only multilingual names: nameMap is changed to templateNameMap, without taking the displayNames as a prerequisite. The template no longer reserves name or config.label as the default instance name.

```ts
interface ProviderTemplateNameMap {
  "zh-CN"?: string;
  "en-US"?: string;
}
```

The provider name in the external ProviderConfigRule is called providerName, with the option and null remaining the form; replacing the name in the intermediate program. The user name is used when the user manually specifies the name; the default name generated by this round is as follows:

1. Create takes the non-empty name of the current language from the templateNameMap, returns to en-US when missing, and then returns to templateId.
2. Remove the end-space, ignore the size of the font, when compared with the existing Provider name.
3. When used, try `Name 2`, `Name 3`, etc. to get the first unused name. For example, there is an Anthropic, an Anthropic 2, and then create an Anthropic 3.
4. The result actually save to the external providerName; change language or template name update does not automatically change the name of the created instance. The default name is not read from the template temporarily when displayed.
5. Read is already named, generates a usable name and saves it in the same configuration update to avoid a recurring name for the concurrencycreate.

```text
create ProviderCurrent language
    -> Template current language name / en-US / templateId
    -> Check the name in the same configuration update, select the available name
    -> save providerName
    -> Read Save name
```

This round confirms that the default template name is overlapped with the create; no further promotion of the Unified Standard for Export Full Warehouse Names. Save history decision background: first the label is changed and removed, then the user specifies the template only with the name map; the default instance name is also generated from the map, and finally the instance field is called providerName more explicitly, and then backsaves when confirmcreate.

The current status of the [Create with the name](../../../../packages/provider/src/config-service.ts), [Template name language back](../../../../packages/provider/src/config/provider-config.ts). Current codecreate still takes template.config.label; changing the default name to the current language templateNameMap is a change to be implemented by Todo.

### 6.6 Rule set defines the category, deletepersistencerule type: has been confirmed

Each rule is unique to an array, so templates, Provider, Model Match, Model + API Match, Site Match, Template Precise Model, Provider Precise Model and manual modelrule are no longer saved to repeat type. The previous layer of the target interface has been syncdeleted, not recorded in text alone.

| The collection                                                                                      | Types of members              |
| --------------------------------------------------------------------------------------------------- | ----------------------------- |
| providerConfigRules.templateRules                                                                   | ProviderTemplateConfigRule    |
| providerConfigRules.providerRules                                                                   | ProviderConfigRule            |
| modelConfigRules.modelRules                                                                         | ModelMatchConfigRule          |
| modelConfigRules.modelApiRules                                                                      | ModelApiMatchConfigRule       |
| modelConfigRules.providerSiteRules                                                                  | ProviderSiteMatchConfigRule   |
| modelConfigRules.templateModelRules                                                                 | TemplateModelConfigRule       |
| The first is the built-in model ConfigRules.builtinProviderModelRules                               | ProviderModelConfigRule       |
| The following is a list of the most common types of personal model ConfigRules.providerModelRules   | ProviderModelConfigRule       |
| The following is a list of the most commonly used methods of measuring the performance of a device: | ManualProviderModelConfigRule |

Internally executed, if merge processing is required, the internal category tag can be added from the collection to which it belongs; no file can be required to save a category again, nor can the source boundary of the collection be lost by using the Map/API/URL field guess rule. The UI Smart Configuration switches correspond to the normal/manual set of personal rules, not the useSmartConfig.

This ruling only determines the type of the deleterule object as determined by the set. Provider API protocol type, Access api-key / account type, Logo resource type, keep; do not delete type field mechanically. The history is broken by type, clever/manual rule, then split into two groups, and then repeated type; the final version is set to this section and 6.2.

### 6.7 Built-in / Personal configuration file packaging: Confirmed

The built-in file layer: retains the version, release revision and config content layer. The user has already confirmed the new, unreleased built-in format from the current schemaVersion: 3. 1 6.12

```ts
interface PixCodeBuiltinRelease {
  schemaVersion: 1;
  revision: number;
  config: BuiltinProviderConfig;
}
```

The full definition of the built-in content layer with the dual rule set is 6.3 / 6.4.

Personal file layer: Add a config layer to keep the version and content separate from the built-in file.

```ts
interface PersonalProviderConfigFile {
  schemaVersion: 1;
  config: PersonalProviderConfig;
}
```

Personal content layer: save separate display sequences, two types of rule sets and default model selection. The original providers were changed to providerConfigRules, the original Record was changed to rule array; the defaultselection merge decision is 6.9.

```ts
interface PersonalProviderConfig {
  providerOrder?: string[];
  providerConfigRules: PersonalProviderConfigRules;
  modelConfigRules: PersonalModelConfigRules;
  defaultModelSelection?: ModelSelection;
}
```

Personal Provider collection layer: Declaration specific Provider only, excluding template collection.

```ts
interface PersonalProviderConfigRules {
  providerRules: ProviderConfigRule[];
}
```

Personal Model set layer: Full definition see 6.2, save providerModelRules and manualProviderModelRules respectively, which prohibit the same model identity from appearing in both groups simultaneously.

The unmarked array in the interface must be in the final file, and write empty arrays when there are no entries; for example, personal configuration retains three arrays of providerRules, providerModelRules, manualProviderModelRules while maintaining the same arrays. ProviderOrder and defaultModelSelection are still missing, not to write null to Zanzifield. This is the read-write agreement of the above interface, not another empty configuration format.

```text
Internal file
|-- schemaVersion
|-- revision
`-- config
    |-- providerConfigRules
    |   |-- templateRules[]
    |   `-- providerRules[]
    `-- modelConfigRules
        |-- modelRules[]
        |-- modelApiRules[]
        |-- providerSiteRules[]
        |-- templateModelRules[]
        `-- builtinProviderModelRules[]

Personal file
|-- schemaVersion
`-- config
    |-- providerOrder[]
    |-- providerConfigRules
    |   `-- providerRules[]
    |-- modelConfigRules
    |   |-- providerModelRules[]
    |   `-- manualProviderModelRules[]
    `-- defaultModelSelection?
```

ProviderOrder continue is an independent expression display sequence, not a rule array sequence. The individual file has been replaced with the program that directly places the providerOrder / providerConfigRules / modelConfigRules in the root layer; whether the individual file is config is no longer a matter of confirmation. The fileversion is 6.11, the migration implementation is veriy and the 6.15 is veriy.

### 6.8 Source exclusive configuration schema: retaining existing boundaries, reviewing and passing

Just labeling all rules' config as public ProviderConfig will cover up the source differences. They represent the same public configuration in different fields allowed by different writepoints, not newconfigurationfile or another set of Provider domain structures. The user initially agreed to open the discussion, and then requested only to check the obvious problems, no major problems being left; the structural problems that need to be re-detected for a directed verification of undiscovery were approved.

The current code has the following boundaries, which must be continued after the name/identity removal of the current code:

| The source | Confirmed permissions/restrictions                                                                                                                                                                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template   | Currently, there are no logo, api, buildtinModelIds and API Key Access elements that do not contain apiKey; no declaration of personal model. Old label Delete by this round, template names only in the outer layer templateNameMap.                                                                                         |
| Built-in   | group must be and limited to zai-family / account-provider-family; logos,api,access,builtinModelIds,visibility, and no declaration personalModelIds / modelOrder are allowed. The identity and name are transferred to the outer layer according to 6.4 / 6.5.                                                                |
| Personal   | BuiltinModelIds are not allowed; group only allows standard-personal coverage; access to a fixed Account Provider is not covered by the personal layer. Personal Endpoints currently allow the retention of strings that have not been edited, and the final completeness validation determines whether they can be executed. |
| Account    | Currently only builtinModelIds, and entitled coverage of account Access are available; no write-out of any ProviderConfig field is available. Access type is still retained.                                                                                                                                                  |

These already existing field restrictions are retained when implemented, derived from the basic schema, along with confirmed renaming and identity/naming removal; no additional source rearrangement or special type naming projects are added. 6.4 / 6.7 is used to show common shapes with the public ProviderConfig / ProviderConfigRule, not indicating that all fields can be written without differences from each source. The validation of the provider ID depends on the personal access of the fixed Account Provider, such as blocking the authorization of the validation of the provider ID, and the validation of the validation of the provider ID must be kept in the external rulevalidation after the ID is removed.

verify based on: provider-config-kinds, config-overlay, config-service, todo 21 - source-contracts The four existing testfiles are each passed by 66. Verify is current constraints and merge behavior, not that the target structure has been implemented; product code has not been modified.

The evidence is: [current source schema](../../../../packages/provider/src/config/schema.ts), [Personal file codec](../../../../packages/provider-node/src/provider-config-file-codec.ts), [Internal release case](../../../../packages/provider-node/src/pixcode-builtin-release.ts). The round did not implement any of these structural transformations or data migrations.

### 6.9 Defaultmodelselection merge into the personal configurationfile: Confirmed

Background: Current code also create model-selection.json, save schemaVersion and configuredDefault. Users consider it unnecessary to open a new file separately, accept merge to personal configuration, and further confirm the location and name of the field. The logical structure independently does not require physical file independence; this ruling replaces the previous documentation that required model-selection.json to maintain independent programs and has not modified current implementation.

The latest ruling: users in risk discussions have temporarily canceled merge; then confirmconcurrency, notifications, distributions and rollovers can create a clear veri scenario, specifically requiring a return to the currency. Therefore, the filemerge in this section, config.defaultModelSelection, distributed envelopes, and the merge and unified rolling scheme are all restored; the five schemaVersion boundaries are maintained. Temporary cancellation is not included in the product code and is not retained as a final solution.

File Layer: PersonalProviderConfigFile with 6.7, schemaVersion management full file format, config save user configuration content; defaultselection does not include file metadata layer, nor does it retain its own version outline.

```ts
interface PersonalProviderConfigFile {
  schemaVersion: 1;
  config: PersonalProviderConfig;
}
```

Content layer: defaultselection is the same as Provider/Model rule and the order layer, field name defaultModelSelection. configured Default is a running term used in configuration content, configured repeated, default does not specify an object, and therefore does not use the name.

```ts
interface PersonalProviderConfig {
  providerOrder?: string[];
  providerConfigRules: PersonalProviderConfigRules;
  modelConfigRules: PersonalModelConfigRules;
  defaultModelSelection?: ModelSelection;
}
```

Selection member layer: ModelSelection, which has been confirmed by the 2 section, contains providerId, modelId and optional options, is no longer packaged in a new layer or is stuck in default semantics for general ModelSelection. defaultModelSelection A default indicates that the user has not specified the environment defaultmodelselection; this is an environment-level preference, not a session selection history collection.

The current independent file reader is sent to config.defaultModelSelection in the personal file when implemented. The file name unification style has not been decided, and the recommendation to change provider_config.json to provider-config.json is not written in the order of confirmation. See 6.11; the range of save conflict identification after the merger and the release data migration arrangements are still to be implemented. This section only confirms physical filmerge, field location and naming, without further determining the delete behavior of the old file; unreleased middle formats do not require compatible boundaries see 6.10.

After merge, the read-write must be complete with the following field:save Provider,Model or maintain current defaultselection when sorting; settings / maintain other personal configuration when deleting defaultselection. Deleting defaultselection removes only the selected member and cannot delete the entire provider_config.json. Currentdefaultselection Repository deletes rm file when an independent file decodes failure, which is deleted with the Provider and API Key configuration after the merger, which cannot be processed in a merged personal file.

Updates of the same physical file repeat personal configuration with lock reading, rewriting and conflict check, persistence revision cover the defaultselection in the file, and change notification must also reach the defaultselection consumer. No additional revision field or new lock protocol is specified, and whether or not each view is running releasecontinue is determined by its actual content.

```text
Provider / Model / Changes in order --+
defaultselectionsettings / Cleaning ---------+-> File update entry point of the same person
                                -> Keep the latest content locked read
                                -> Modify the target member and keep the other members
                                -> Atom write and inform consumers
```

The default ModelSelection is not specified when the final personal file is missing; the default member cannot be missing, and the selection is deleted from the old configurationrestore user each time it is booted. The old data import needs to be matched with the final file's existence.

The evidence is: [currentdefaultselectionfile codec](../../../../packages/provider-node/src/model-selection-config-file-codec.ts), [currentdefaultselection Repository](../../../../packages/provider-node/src/model-selection-config-repository.ts), [current independent file assembly](../../../../packages/services/src/node.ts).

### 6.10 Newfile exchange with the program maintenance directory: Confirmed

Background: Users only request to view files and data tables compared to staging new and confirm the need to do so separately, without confusing the explanation of file, schemaVersion and revision. This round of Provider / ModelSelection modifies the new database file or table, but in the existing tasks-index.sqlite automations,automation_runs,off_peak_tasks the three tables are new model_selection TEXT rows, so that the table without a new table cannot be understood as a table without a new column or migration row. These columns and other existing structures for ModelSelection access have been unified in design, see 6.14. The following is a record of the only confirmation file in this round, and does not start directory reconstruction for the entire archive.

User configuration layer: retain provider_config.json, and focus save personal provider/model configuration, sequencing and defaultmodelselection for 6.9. The old integrated config.json still carries other configurations, with the old Provider content being only an upgradeinput. The full file name style has not been confirmed, and the provider_config.json is not redrawn.

The program maintenance layer: Unified runtime/provider/ in the environment directory. Runtime represents the data maintained by the program, not the temporary files that can be automatically cleared. The two top-level directory schemes discussed above were replaced by the cache/state/ schemes.

```text
~/.pixcode/v2/
|-- provider_config.json
|-- bot-config.v3.json
|-- bot-state.v3.json
`-- runtime/
    `-- provider/
        |-- <Platform>/<Application version>/<Address identification of the service end>/
        |   |-- pixcode-builtin.json
        |   `-- pixcode-builtin-refresh.json
        |-- provisioning.json
        `-- bundled/
            `-- pixcode-builtin.json
```

The user directory in the diagram is a default environment template, the actual pathcontinue is determined by the path resolution of the environment and the host input, and cannot be hardcoded to the user's main directory. Downloadconfiguration and refreshrecordcontinue retain the isolation dimension of the existing platform/application version/service terminal addresses.

The file decisions:

| Current implementation or resource                                                      | Confirmed target                                                              | Why?                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| provider_config.json                                                                    | Keeping                                                                       | Personal Provider/Model configuration centralized save, not use old integrated config.json                                                                                                                      |
| model-selection.json                                                                    | merge into config.defaultModelSelection                                       | Logic members do not independently request to open a physical file again, see 6.9                                                                                                                               |
| active.json                                                                             | The following is a list of the most commonly used names in the United States. | The name directly describes the configuration content; built-in configuration used as a download current, rebuilt with packet configuration when missing                                                        |
| refresh-control.json                                                                    | pixcode-builtin-refresh.json with the same directory as the downloadfile      | record multiple process refreshusage, refresh time and failure retry information; not user configuration                                                                                                        |
| provider-provisioning-state.json                                                        | runtime/provider/provisioning.json                                            | save has successfully executed the distributed request ID and result to avoid repeated requests covering the target configuration; not a complete configuration copy, and cannot be directly rebuilt after loss |
| bot-config.v3.json                                                                      | Keeping current new file schemes                                              | From the staging of bot-config.json import, the old file remains; no continuous duplication, no change back to the original file coverage                                                                       |
| bot-state.v3.json                                                                       | Keeping current new file schemes                                              | Inputport from the staging bot-state.v 2.json and other existing inputs, the old file remains; no change to the original file coverage                                                                          |
| The following is a list of the most common types of cookies that can be accessed by us: | Keeping Resources at bay                                                      | Built-in baselines for first boot and offline; the same release schema used with remote download content                                                                                                        |
| Pixcode-builtin-<content hash>.json released by embedded resource                       | Fixed to runtime/provider/bundled/pixcode-builtin.json                        | A form duplicate fileread link such as single file CLI/Server; is a copy of the resource, not a new user configuration schema                                                                                   |

Coverage semantics of resource copies: users then explicitly request coverage, not keeping a hash-named history copy. Therefore, the new program is set to runtime/provider/bundled/pixcode-builtin.json, which compares the configuration of the package when the new program is started, with different contents for temporary file replacement of the atoms; the same contents can be reused. The ruling replaces the previous hash-based scheme to save history copies, with download configuration and packet resources still separate. The discussion is based on the premise that the old process and the subprocess are upgraded after normal exit, and no longer require the new and old processes to keep the old baseline respectively; if the old process is still running, the new content will be seen after re-reading the fixed path. The replacement is done by the program initiated without the need for additional processing by the installer.

Compatible boundaries: staging Released data needs to be upgraded to the final format; unreleased intermediate formats generated during this branch development do not require compatibility or migration. File files that do not support a file format should not be confused with file supportread; processing of illegal files, future version files, is not expanded into new implementation requirements in this section.

Bot error correction: Previously this article had written the file along the original filemigration string as a user judgment and proposed changing the migration trigger conditions accordingly, which is recorderror. The user clearly states that the file should be changed and that the error message should be removed; not that the user should withdraw the program that was originally approved. Finally, the current bot-config.v 3.json / bot-state.v 3.json and its version: 3, when the new file is not present, will be retained from the old fileimport, and no longer implement the original path coverage or the corresponding trigger condition reconfiguration. The graph shows only the currentwritefile, with the old filecontinue retained as the importinput; the five new schemaVersion resets of 6.11 are not included in the existing Bot version.

The evidence is that the evidence is not available to the public. The only rounds of the project are recordtarget, file move, renaming, etc. Bot continue uses the existing v 3 file scheme. [Both independent personal file rulings](./todo-33-personal-provider-config-file-cutover.md) [currentdownloadpath](../../../../packages/provider-node/src/pixcode-builtin-cache-paths.ts) [Share the staterecord](../../../../packages/services/src/model-provider/providerProvisioningTarget.ts) [Bot file and migration entry point](../../../../packages/services/src/bots/repo.ts) [Release of built-in resources](../../../../packages/provider-node/src/pixcode-builtin-provider-config-materializer.ts) [CLI Embedded Resources released](../../../../apps/pixcode-cli/packages/cli/src/provider-runtime-env.ts)

### 6.11 SchemaVersion scope and use: Confirmed

File Layer: merge independent Model Selection file, the new version boundary of this round is reduced from six to five, including four file formats, one transmission format. Each is a shortcut from version 1; version numbers are used to identify formats, selection migrations or reject unsupported inputs, without changing the normal configuration value.

| The boundaries of version       | targetversion    | Management scope                                                                                                                 |
| ------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| PersonalProviderConfigFile      | schemaVersion: 1 | The entire configuration of the personal file, including defaultModelSelection                                                   |
| PixCodeBuiltinRelease           | schemaVersion: 1 | Built-in release format shared with packaging, releasing copies, downloading content; the 3 enclosure currently implemented is 1 |
| The internal refreshrecord      | schemaVersion: 1 | Record of refresher, time, failure counting and so on                                                                            |
| Provider to share the statefile | schemaVersion: 1 | Save format of request and result completed                                                                                      |
| Provider to send an envelope    | schemaVersion: 1 | The target environment is configured, configured, and credentially configured.                                                   |

Members: ProviderConfig, ModelConfig, ModelSelection No alternative version, by the file or envelope management. The independent Model Selection file and its version can be canceled; the version field staging of the bot is available, regardless of the newversion boundaries.

Versionfield does not execute migration itself. User configuration is usually done by migrating data, rebuilding refreshrecord, rebuilding download content or relaying envelopes, and rejecting unsupported formats. The user-approved usage and the above version boundaries; therefore, no migration is added to the unreleased middle format, nor is every existing error handling policy considered to be reviewed.

The middle format may be written in the same way as schemaVersion: 1, and cannot be determined to be the final format by the same number; it must still be decoded according to the final schema. The first is that the data is not required to migrate to the middle file. The old configuration file and the original Bot file for staging are released upgrade inputs, and cannot skip their import since the new Provider file starts with 1.

### 6.12 Built-in release revision with oriented review: Resolutions and corrections for implementation

Release layer: Users are primarily concerned with release revision of built-in configuration. Online content that is compared by the same client within the same configuration source, using a unified release order rule, excluding packing and online release with separate numbers:

- The configuration content changes and release revision must be increased.
- The same revision must correspond to the same content; the original code number can be repackaged without changing the content.
- Returning to the old content is also a larger revision, re-release, or the client will ignore the old release.
- schemaVersion is a format, separate from release revision; the schemaVersion closure for 1 does not mean the resetrelease initials.

revision Keep current non-negative security integer constraints (not larger than Number.MAX_SAFE_INTEGER); do not release any number when converted to schema-derived type.

Running time: Content identifiers generated by code, combination identifiers, and view counts do not require manual maintenance by users. Staging has a full content hash of the Provider Registry, and this round adds layered identifiers and new view counting implementations; the same identical passing field cannot be considered as a standalone version system.

Review Conclusions: Built-in new and old sequence comparisons, sequence content conflict checks, personal configuration in file lock validationsave based on the main path pending discovery issues. Another behavior problem has been replicated with the real file Source / ConfigService / RegistryService combination, both field streamlining / naming problems have been verified. The user asks if the three correction directions themselves have a clear problem and requires a discard without any obvious design obstacles; the following record is for the implementation, not indicating that the current implementation has been fixed.

1. The built-in tag contains the source range when running. Current snapshotFromRelease only produces pixcode-builtin: <release number>, with different endpoints having separate caches and the same release sequence. The configuration sequence for both addresses is the same, and when the content is different, the Source has read the new content after switching, while the Registry skips the release due to the combination identifier being unchanged. Running time tags should be incorporated into standardized Endpoint sources and run through built-in, combined configuration and Account based tags; the release revision and comparison rule values in the file are maintained. The source transfer of the direct file Source/Worker must also be verified together and cannot be refreshed in only one interface.

```text
Address A: revision 20,model-a
               |
               | Switch to an already cached address B
               v
Address B: revision 20,model-b
               |
Current recoverySource = model-b,Registry = model-a
Repair target: Change of logo when running after source changeRegistry release model-b
```

2. delete Provider distributed the sourceRevision of the envelope. The currentfield is transmitted only after the currentfield calculation, and no consumer uses it to make judgments; the target end re-uses syncId. syncdelete corresponds to schema/derivative type members and special computational logic, retains the syncId to be used, and the content hash required for personal configurationread consistency validation.

3. The registryRevision of the Provider distributed the result was renamed configRevision. The current real value is snapshot.sourceRevisions.config, semantics is the configuration source combination identifier, not the Registry integer. sync to share the result schema, resultwrite, and the result members in the statefile and related consumers/cases; no additional revision field is added.

Verify basis: 8 has been approved by the individual cases of the existing testfile 95; additional temporary test confirms the issue of Registry not updating after switching the serial number across the Endpoint. The temporary recovery file has been removed from workspaceremove, and the product code has not been modified. When implementing a repair, the scenario should be completed as a formal regression test and verified to pass the source of the actual Host/Workers. The above three schemes have no obvious design barriers, and there is still a need for verification after implementation, which is not possible to understand this section as fully achieving the adequacy of existing.

The evidence is that the evidence is not available to the public. [When the built-in is running](../../../../packages/provider-node/src/pixcode-builtin-provider-config-source.ts) [Endpoint switching](../../../../packages/provider-node/src/endpoint-scoped-pixcode-builtin-source.ts) [Registry by identification](../../../../packages/provider/src/registry-service.ts) [Distribution of the logo](../../../../packages/services/src/model-provider/providerProvisioningSource.ts) [Share the resultwrite](../../../../packages/services/src/model-provider/providerProvisioningTarget.ts) [Sharing distribution schemes](../../../../packages/shared/src/provider-provisioning.ts)

### 6.13 Refresh/distribution record: adjust closures as needed

Background: Users initially accepted the recommendation of the fourth group refresh/distribute records, then asked for the scale of the change and asked for the over-radical version. After verifying the actual read-write range, the shrinkage was reduced to two clear minor adjustments, and the distribution adaptation required by the defaultselectionfilemerge; no longer a separate format for naming or less than one layer of packaging. This section replaces the endpoint origin and results set of solutions proposed by the final solution.

#### 6.13. 1 Refreshfile

Keep the original field and shape; the file directory/name is still adjusted to 6.10. The endpointKey current is the default configuration service source, although the name may be more accurate, and this round is not changed to endpointOrigin.

```ts
interface RefreshControl {
  schemaVersion: 1;
  endpointKey: string;
  leaseId?: string;
  leaseUntil: number;
  nextEligibleAt: number;
  failureCount: number;
}
```

leaseId identifies refreshusage, leaseUntil and nextEligibleAt for milliseconds; retains existing locks, usage and retry mechanisms without schematically rewriting refresh processes.

#### 6.13. 2 Distribution of the envelopes

delete non-consumer sourceRevision (similar to 6.12); personalConfig with a default filemerge that includes defaultModelSelection, with the final PersonalProviderConfig content, eliminates the external layer configuredDefault. Save a default selection for the transmission.

```ts
interface ProviderProvisioningEnvelope {
  schemaVersion: 1;
  syncId: string;
  personalConfig: PersonalProviderConfig;
  accountSettings: ProviderProvisioningAccountSettings;
  credentials: ProviderProvisioningCredentialEntry[];
}
```

The specific level of personalConfig is 6.7; the code is re-readable data schema while maintaining a one-way dependence of the package, rather than requiring shared reverse-dependence of the provider to be implemented by showing the interface.

#### 6.13. 3 Distribution of members

Account settings and credential items remain; accountconnectionselection is not renamed or reorganized in this round.

```ts
interface ProviderProvisioningAccountSettings {
  providerFamilyDomain: "zai" | "account-provider" | null;
  providerFamilyConnectionSelections: ProviderFamilyConnectionSelectionSettings;
}
```

```ts
interface ProviderProvisioningCredentialEntry {
  scope: "oauth-session" | "account-provider";
  key: string;
  value: string;
}
```

continue to maintain current credential scope validation and array number constraints; do not extend the types of distributable credentials.

#### 6.13. 4 Distribution of the statefile

Keep records, packages and record-level syncId; not converted into results: ProviderProvisioningResult[]. Although the existing structure has a duplicate ID, there is no discovery that the behavior of the format must be changed.

```ts
interface ProvisioningStateFile {
  schemaVersion: 1;
  records: ProvisioningStateRecord[];
}
```

```ts
interface ProvisioningStateRecord {
  syncId: string;
  result: ProviderProvisioningResult;
}
```

#### 6.13. 5 Divided by the result

Just change the registryRevision to configRevision, to express the value correctly; state, count and roll field remain. currentstatefilesavesuccessresult, the failureresult can be returned to the caller, thus not increasing the failureehistorypersistence.

```ts
interface ProviderProvisioningResult {
  syncId: string;
  status: "applied" | "already-applied" | "unsupported" | "failed" | "rollback_failed";
  personalProviderCount: number;
  credentialCount: number;
  configRevision?: string;
  errorMessage?: string;
  rolledBack: boolean;
}
```

defaultselectionmerge is not simply a renaming, it requires individual filemerge adjustments to write, validation and failure to avoid being treated as two separate files; retaining the target end syncId to duplicate and checking that the new value has been covered by the prevention of rolling. The first is the rebuilding of the distributed state machine.

Here personalConfig represents the entire personal configurations snapshot of the source end, not the local patch; the source end does not retain the defaultselection after the target application when the defaultModelSelection is not available. The corresponding rollback of the merged personal file as the same pre-write/post-write snapshot does not cover the existing protection of the file when modified by other operations during the retention of the file; the rule and defaultselection cannot be rollbacked twice, respectively, causing the entire file to overlap. This is different from ordinary fieldedit, which retains unmodified member semantics.

```text
Source end personal configuration defaultModelSelection)
            |
            v
The same envelope -> Targeted end syncId Check the weight
                       |
                       +-- Successful: Returning to the already-existing result
                       |
                       `-- Unexecuted: Application configuration / settings / Credential and validation
                                      |-- success: save records
                                      `-- Failure: roll back to the actual write range
```

The evidence is: [Refresh control](../../../../packages/provider-node/src/pixcode-builtin-remote-synchronizer.ts), [Sharing distribution schemes](../../../../packages/shared/src/provider-provisioning.ts), [Send them](../../../../packages/services/src/model-provider/providerProvisioningSource.ts), [The following is the list of the official languages of the United States.](../../../../packages/services/src/model-provider/providerProvisioningTarget.ts).

### 6.14 Other structures that are clearly or unadjusted

#### 6.14. 1 Has both structured access ModelSelection: Unified Pass

The user makes a clear decision: all new model selection on the original basis should be passed. Therefore, there is no need to re-examine the selection field of the consumption of session/message, recent selection, subagent state, wiki, bot, automation, off-peak, etc. They replicate the general selection in 2; the original non-selection at each entry point/following default semantics is upper-level, not expanding ModelSelection itself.

The user then clarifies that the pass is a validation pass: these changes cannot be overridden, unconfirmed or requested for re-approval. The following clarifies that the old field cannot be deleted, and that both Off-Peak/Wiki retain the old value as 6.18 record, without overturning the ModelSelection structure that has been adopted.

The list of changes to this round of the database is as follows; all three rows are located in both tasks-index.sqlite and no new database or table:

| Both tables     | new column           | The ruling                                         |
| --------------- | -------------------- | -------------------------------------------------- |
| automations     | model_selection TEXT | The model selection is used to create a new model. |
| automation_runs | model_selection TEXT | The model selection is used to create a new model. |
| off_peak_tasks  | model_selection TEXT | The model selection is used to create a new model. |

The new localStorage key in the recent selection (pixcode-model-selection-recent-v 1 with workspace identity) belongs to client storage, not to the new JSON file or data table. Subagent Markdown still has original model/thought level text expression, and does not require a complete change to JSON for this approval. Bot retains v 3 new file after the 6.10 correction decision; the Bot path is not required to be adjusted further by the selection structure.

The schema design is not exempt from staging data migrationverify; for example, SQL NULL, JSON null and clear selection are already distinguished, and their upper semantics must be maintained when implemented.

The evidence is: [Automation and Running Record](../../../../packages/services/src/session/automationRepo.ts), [Off-Peak](../../../../packages/services/src/session/offPeakTaskRepo.ts), [Recent selection](../../../../packages/ui/src/lib/composerRecent.ts), [Subagent Markdown](../../../../packages/shared/src/subagent-markdown-selection.ts).

#### 6.14. 2 Account connection selection: Clearly not adjusted

In json, the provider FamilyConnectionSelections:zai / account-provider separately saveconnectionselection;kind for start-plan, individual-coding-plan or team-coding-plan, team item band productId, organizationId, projectId. Users have previously ignored the fact that the user does not adjust the type, does not perform kind/mode naming unification, nor does the rearrangement field; no longer listed as a name issue for discussion.

The problem of repeating the schema type is still handwritten according to the unified treatment of 1.1; this is the sorting of the type source implemented without changing the persistence format. The evidence is that the [Accountconnection selection schema and repeat type](../../../../packages/shared/src/provider-family-connection-selection.ts) is not a true human being.

#### 6.14. 3 Account credential key: Keep it up to date

Keep existing credentials.json account-provider:...: key composition and encoding ofapi-key: includes Provider, account identity and product/organization/project ID required by the team. The user does not do this explicitly; nor does the coding-plan / team be converted into individual-coding-plan / team-coding-plan, nor does it be used for credential storage.

The evidence is that the [The credential key is generated](../../../../packages/services/src/model-provider/accountProviderCredentialKey.ts) is not a true human being.

The field range of the source dedicated schema has also been clearly defined as unadjusted, along 6.8; the original schema derivation type principle and the public field renaming of previously confirmed remain, and therefore no new source limitations.

### 6.15 Whether the wheel target has reached the boundary with implementation

The next round of the project will be the transformation of the staging versus staging Provider/ModelSelection into a range of scales, which will address the core schema, rules and sources, physical files and new tables, schemaVersion, revision and directly related distribution records. Subsequent rollback discusses the new 6.18's old field retaining constraints; Session has determined to change to new modelSelection field. The user then requested that the Todo review only the content to be modified, and the 6.19 was subsequently narrowed down to 13 and approved; the rest of the Todo content was not reopened. Design review does not mean implementation or online verification.

| Reviews of the items                                                           | Current conclusions                                         |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| ModelSelection, ProviderConfig, ModelConfig                                    | 2, 3, 5 section has been determined                         |
| Smart / Manual, layers of rules, Provider / Template External layers and names | 6.1 6.7 is set to be released                               |
| Source exclusive field restrictions                                            | Section 6.8 maintains its status and is subject to a review |
| defaultselection, file path, bot file, resource coverage and new columns       | 6.9 6.10, 6.14 section has been determined                  |
| Five issues with the format version, release revision, and running time labels | 6.11 6.12 section fixed, fixed and not implemented          |
| Refresh / Distribute record                                                    | Section 6.13 is treated in a contraction scheme             |
| Other ModelSelection access, accountselection and credential keys              | Section 6.14 is either adopted or not explicitly amended    |
| Schema from a single source                                                    | Section 1.1, 7 as a Principle of Implementation             |

The current implementation is still old, field/file conversion, and revision issues have not been implemented. The official start-up requires proof of actual results: new installation writes the final format, staging the released data directly into the same final format; does not support the unreleased intermediate format. This is the implementation of veriy, which has already been decided, not the continuum design of another schema.

```text
Fully newly installed --------------------> The final format
staging Data released --upgrade----> The same final format
This branch has not released the intermediate format --------> Not required compatible
```

The implementation of acceptance is focused on three specific tasks: landing schema/read/consumer according to this text; verify staging upgrade and restart not to lose or resurrect old configuration; veriydefaultselection merge distribution/roll and sequence over endpoint switching repair. Re-reporting actual conflicts without preset new field and migration versions.

This conclusion is that the design review of the closure does not promise never to require further migration, nor does it make a full stock audit of the persistence of unrelated functions throughout the branch. Unlawful acts of file modification, future version compatible, etc., which have not been resolved by new rulings, remain within the scope of this round, and are not automatically authorized to be extended by this article.

### 6.16 Implementation of Location and Document Reviewing Supplements

The following only corresponds to the actual entry point of the decision, avoiding just changing the schema definition but missing the rewriting, migration or independent CLI; not adding new conversion targets. The staging reference for this verification is 790884b1ce, and the subsequent implementation of the baseline changes should review the relevant differences, not taking the snapshot as the fact that it will never change.

| The verdict has been reached.                                     | The entry point must be verified together                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change the name of the field, group the rules and remove the type | Provider/config/schema.ts: toJSON, toPersonalJSON, toPixCodeBuiltinJSON; you can't just change the display type and write back the old field.                                                                                                                                                                                                  |
| Personal config Packaging and Defaultselection Merge              | provider-node provider-config-file-codec.ts,personal-provider-config-repository.ts,model-selection-config-repository.ts, and host installation and defaultselections subscription; no model-selection can be retained for the second continuous write.json                                                                                     |
| Staging Personal configurationimport                              | The legacyPersonalProviderConfigImporter.ts of the app and the legacy-cli-personal-provider-config-importer.ts of the independent CLI both output the final format; retaining existing user intent to extract and convert the old identity, without consolidating the system defaultcapability of the old Effective Config into user coverage. |
| Bot save v 3 New file                                             | bots/repo.ts and storageMigration.ts along the current new fileimport link;verify old configuration / draftselection to v 3 file, the old file is not covered, and no previously misremembered original pathmigration is performed                                                                                                             |
| Internal release and running source identification                | The config/provider/pixcode-builtin.json,release codec,download Source,fixed resource release path and CLI/Server embedded resource links are verified together, using the same final release schema as the download.                                                                                                                          |
| Distribution of adaptations                                       | shared/provider-provisioning.ts changes with Source / Target / stateresult code decoding; send, receive and fail re-read the same personalConfig                                                                                                                                                                                               |

The migration entry point is already proven: [Import of personal configuration](../../../../packages/services/src/model-provider/legacyPersonalProviderConfigImporter.ts), [The following is a list of the most commonly used methods of calculating the value of a currency.](../../../../apps/pixcode-cli/packages/bootstrap/src/app/legacy-cli-personal-provider-config-importer.ts), [Bot storagemigration](../../../../packages/services/src/bots/storageMigration.ts). Other code entry points see the relevant decision section, no longer copy a set of implemented designs.

Document review is complete: the difference between the public Match example and the formal schema; the complete/manual configuration relationship; enabled and null-covered semantics; rule sequence and identity uniqueness; the complete read-write and roll-back after defaultselection merge; the difference between the final version 1 and old data import. The above are used to specify existing acts that have already been decided and must be retained; if discovery is required to change these acts, and to state specific reasons, the documentation of the enhancement of the discovery cannot be used as an authorization to extend product modification.

### 6.17 Verifiable Full Review: Reservation of the Scheme, Difference Between Verification Difficulty and Workload

The user can easily verify the quality of high-risk screws in this round. Previously, the default selection merge, external rearrangement, and other factors were directly classified as high risk, and workload judgments were mixed; this section replaced the classification without equating complexity with difficulty in verification. restore 6.9's defaultselection merge; the bot retains the existing v 3 new file after correcting the error by 6.10. There is no newfield ruling or authorization to start product implementation.

Review Conclusions: Currently, all of the inputs are constructable with a determinable result, and no discovery changes must be withdrawn due to verification difficulties. defaultselectionmerge,revision Transmission and resource coverage require more complete integration/packingverify, but the verification method is clear. The verification of the current test does not mean that the final scheme has been proven to be correct; the following table is the verification basis for the actual risk when implemented.

| Change group                                                              | The results of the judgement are clear.                                                                                                                                                                      | How to verify the current boundary                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model Selection and existing structured access                            | The same providerId / modelId / reasoningLevel is kept after reading and writing; the upper-level null semantics are kept                                                                                    | Replication already has consumer and migration tests, which pass through the structure at user's discretion, not re-designed in stages; the new trilogy still validates upgrade read-write                                                                       |
| Provider / Model field renaming, attribute assignment, option type delete | The final file contains only the targetfield, read-write and return values are not lost; the final valid configurationsemantics remain.                                                                      | schema is correct, countercursor, sequentially assert, valid value control before and after conversion, easy to determine result; do not use the same error codec to successfully reverse the independent expected value instead                                 |
| Provider / Template External reorganization and naming                    | ID, template relationships, cover values and sequence are maintained; create names are devaluable and weighted by language, unchanged after rebooting                                                        | existingcreate / concurrency overlay / Overlay test is available; add the target array with the explicit assert and settings operation E 2 E. The workload is large, but the results are directly comparable.                                                    |
| Smart/manual grouping, source dedicated schema                            | Illegal source field and incomplete manual rule are rejected and no half-repeated changes are left; enabled Independent retention, manual parameters are not updated with the previous layer                 | existing fixed configuration / source limitations / Atomedittest has a corresponding scenario, complementary set repellent and new schema case, easy to verify                                                                                                   |
| Match layering, delete provider, four rule moving Site                    | Each layer rejects a cross-border field; specifies the endpoint/API/model hit, and the adjacent but not compatible input hit; the rule sequence remains                                                      | Verify with the explicitly expected hit/no hit matrix, containing the common API Key and the boundaries of Endpoint, Start Plan and Off-Peak. The scope of verifylocaldeclaration does not claim to prove the true capability of the remotemodel                 |
| defaultselection merge and distribute adaptations                         | Modify one member without losing another member; do not restore old selection after deletion; all conversion changes are retained; distribute failurerestore default values and new changes during uncovered | Fileupdate, import, default input can be built in stably; write/notice and real distribution integration of the two real processes can be added. Verifiable, more integrated work                                                                                |
| staging import and bot file                                               | Both new installation and old data import generate the final format, restarting without repeating import; the bot still writes v 3 file, the old file remains the same                                       | App/CLI has importer and Bot test replicable to verify old file fixture and independent expectedresult; bot original path modification of uncertainly mislabeled                                                                                                 |
| SchemaVersion with built-in release revision                              | The five format boundaries accept the final version 1, rejecting inconsistent input; release compares to accepting higher sequence numbers, rejecting homologous content.                                    | The codec/release test verifies the comparison mechanism; the actual packaging/online release must also verify the actual revision with the content within the same release range, and the single test cannot replace the release sequence management            |
| When the built-in is running revision                                     | When two endpoints have different sequences, the Source, Account, Registry, Worker are switched and the new configuration is used.                                                                           | There is a temporary reset of the real Source/Config/Registry; it is a complete regression and covers the real Host/Worker. It's observable, reproducible, and it can't be used to prove a whole link with a memory mock.                                        |
| Runtime/provider path and fixed resource coverage                         | Each host reads and writes the correct isolation directory; replaces when fixed resources change, reuses when they do not change, does not new hash-growth copies, reads less than half of the file          | Temporary directoryfiletest,concurrency read/fail scenario, plus Desktop/CLI/Server actual build product startcheck; atom replacement verify on the supported system. The new rules will be implemented in the future.                                           |
| Schema single source and split minor adjustments                          | Type is derived from schema, and the parse before/after class sequencing boundaries are not confused; sourceRevision has no residual consumers, and the result value is still a configuration identifier     | Type check, negative-to-type case as required, codec behavior test, dependence check and send/receive protocolcase. Validation is not loosened when running only by proving that the type is not used; there is no requirement for rewriting the behaviour class |

Verify the boundaries of verification-only discovery: provider-node-runtime.test.ts The first read-out of the case, called multi-process concurrency, is actually creating two repositories in the same process, which can verify multiple instances of calls, and cannot independently prove a cross-process lock and notification. providerProvisioningTarget.test.ts has failed rollback, concurrencycredential protection and empty snapshotsync scenarios, but mainly uses mocks; it can be verified as a base for adaptation, not as true file rollback after merging. The resource materialization test currently verifies the hash to keep the old version, and the fixed path program must be replaced when implementing the old expected.

For the two links that most need to be integrated verify, the controllable execution barrier, fault injection and actual persistence results are used to determine the probability of a hit without multiple runs or arbitrary sleep:

```text
The process A Changes Provider ----+
The process B Changes to defaultselection -----+-> The same file update -> Both are reserved -> Another process reads the new value
                                  |
                           Injecting Failure after distributing
                                  `-> Check the default value / New values not covered during

Endpoint A(rev 20) -> Changed to B(rev 20The content is different)
                                  `-> Source -> Account / Registry -> Worker Use of B
```

Keep all confirmed target changes; verifiable implementation steps based on data structure, filemerge, source identification and path installation respectively. Code that must be linked in the same step as the shared dependence, without introducing temporary binary writing, intermediate migration or new compatible formats for disassembling submissions. The implementation ends with veriyresultconfirm, not just this verifiability assessment to claim the online completion.

The evidence is: [configuration and fixed mode test](../../../../packages/provider/test/config-service.test.ts), [ruletest](../../../../packages/provider/test/model-config-rules.test.ts), [Node storage / object testing](../../../../packages/provider-node/test/provider-node-runtime.test.ts), [Distribution of targettest](../../../../packages/services/test/providerProvisioningTarget.test.ts). The product test for future targets was not conducted and the product code was not changed.

### 6.18 Practical rollback: Old Field Reserved with Three Resolutions to be Repaired

Users prefer newfield/newfile, which is easy to use and makes it clear that a newfield cannot be deleted. The old values are reserved for use in the old version, and the new version only updates its own field, without requiring the new version to be continuously reversed and synced to the old format. The restriction is for staging modified by Todo to be released in storage; the new Provider format not released by this branch is still renamed, grouped and merged by previous decision, and the two categories of old field filters cannot be confused. Subagent Markdown has explicitly adopted the original field identity migration in Todo 97, requiring users to respect its readability preferences, and this Todo does not override the scheme, see 6.19. 2

#### 6.18. 1 Off-Peak: Repaired, the old model line is no longer empty

The existing table has new model_selection, but the updateEditableFields save will also set the model / thought_level to NULL. The user requested the correction to be: only update new selection and current business editfield, the old model column retains the existing value, is not blank, and is not rewritten in reverse according to new selection. When a new record is not created with an old value, no old version selection is needed.

Implementation scope: Remove two attributes of model = NULL / thought_level = NULL from current UPDATE; use fieldupdate,validation and saveentry points along with no newsave mechanism.

Acceptance of the SQLite original column: Only after changing the title or modifying the new selection, the two old model columns remain the same as before the modification, and the new version actually reads the model Selection correctly. The project has not been implemented before.

#### 6.18. 2 Wiki / Draft: Standing by, keeping the old field while saving

Currentread will convert generationModel / generationOptions.thoughtLevel to a new version of modelSelection, but the output to the run layer will no longer contain the old modelfield; it will directly write the run object back to the deletedisk value. The user requested that the old field be restored to normal save, and the content is only a rollback snapshot, not a new version selection analysis.

The changes should be focused on the save adaptation of RepoWikiStorage to Wiki/Draft: save while retaining the above several old values on disk, replicating existing file locks and atomicWriteText atomicwritecapability. The old field after read is no longer in the running object, so it cannot be claimed that only two lines can be deleted; but no need to re-save the service, enter cache or back-end sync, or rewrite the general IO tool. Newfile does not falsify old parameters when there is no old value. If the implementation must go beyond this local scope, the specific reason for not extending the reservation field to save architecture reconstruction should be stated.

The same verified to staging generationOptions.maxOutputTokens is a releasefield: the old field retention principle applies to this storage value as well. The new version still uses the Model Limit, does not restore the manual output budget, nor generates the old budget for the new file; this is a supplement to the storage behavior of the Todo 94 normal saveremove the old budget, without overturning its execution and UI decisions.

After accepting the new selection, the old model/reasoning/budget default values remain, and the current and current generateDiagrams are normal save; the old parameters do not enter the currentrequest. After maintaining the old value, verify that the new selection is explicitly removed or invalid, and that the old field will not be resurrected after restarting. The specific save markup and read-write implementation is not self-typed in this round, and cannot be used to decide the modelSelection: null from the previously withdrawn implementation as a new user schema.

```text
old diskfield -- Keeping the original value ----------------> Read the old version after the roll
New edition selection   -- update newfield / New file -----> currentversionread
               |
               `-- The new state is still valid after removal, and the old value is not reimported
```

#### 6.18. 3 Session:new modelSelection field, keeping the old field

2026-09-10 Implemented Update: B 1 c Implemented disk packaging with old snapshot preservation, local integration regression passed, and full deliveryveriy is still followed by B 5. The following is an example of a pre-reform investigation after current migration. Logic SessionStorePort uses ModelSelection payload, adapter unified packaging/unpackaging; no core/bootstrap is required to perceive the rolling field. The evidence and boundaries of the [Implementation of the accounts](../research/todo104-schema-implementation-ledger.md).

The database session_entry already has a type for runtime/model_selection currentmodelselection string record. Currentmigration uses the old record to write its data JSON along its id; new entry is selected from the old message. The old message line keeps the original bytes. The following examples of the old PixCode Coding Plan can be found:

```text
The same article session_entry.dataBefore the migration
  providerId: "builtin:pixcode-coding-plan"
  modelId: "GLM-5.2"
  thoughtLevel: "high"
                 |
                 v
The same article session_entry.dataAfter current migration
  providerId: "account:pixcode-individual-coding-plan"
  modelId: "GLM-5.2"
  options: { reasoningLevel: "high" }
```

There are two original loss points: thought level is replaced; providerId is the same field name, but the value is also changed. Just keeping thought level is not the same as keeping the original model status of the old version. Again, check origin/staging@790884b1ce, the old version does indeed have the same type and stable id selectionrecord, not the newly created recordcategory of this branch.

The user has confirmed this is missing and has specifically requested to change it to new fieldmigration. The final solution: retain the same id/type of the entry, new modelSelection in the data; the old providerId/modelId/thoughtLevel retains the original value, and the subsequent new selectionwrite only updates new members, and does not continue to reverse-sync the old field. No new table, no new entry type; the ruling replaced the previously unannounced recommendations for discussing the state and the new record set.

Record external layer: the data already in session_entry is with runtime/model_selection category, without adjusting the structure.

Data Layer: The old field only carries already-rolling snapshots, and the new member carries currentselection. The old field is optional because the newly created record does not need to falsify the old value; it only shows the relevant members and other fields in the unauthorization delete data.

```ts
interface SessionModelSelectionEntryData {
  providerId?: string;
  modelId?: string;
  thoughtLevel?: string;
  modelSelection?: ModelSelection;
}
```

Model Selection layer: Repeat the general structure of 2, without creating a set of Provider/Model identity definitions.

```text
First upgrades: old providerId / modelId / thoughtLevel
             |-- Reservation of the original value ----------------> Read the old version
             `-- After the conversion write modelSelection -> New edition read
Updates only modelSelectionKeeping the old field value
```

New members are added when there is an old entry; no entry; only old messages can create selection entry, but if the new selection is placed in modelSelection, the old message remains unchanged. The new version of the read, save, restore and fork must be adapted to the packaging and not just to the migration function. The new state cannot be reset from the old field or historyymessage after the existing state; the old value cannot be reset after the elimination/invalid selection, and the specific null markup continues along the upper boundary without using the interface to display the null format of the additional resolution.

Accept the original JSON of the readaddatabase: the old field is the same before and after migration, the new member ID and level conversion are correct; modify the new version selection to keep the old snapshot; repeat migration idempotency; the old message remains the same. The target reader check is also available for both original identity and level. This item has not modified the code or run a target program test.

The old version of the behavior check is only for current static evidence: the staging desktop/web restore link above can read the unfamiliar ID, but the corresponding model is deemed unusable; there is a backpath when the model is available, and history can be opened when the model is not available; the sending is blocked. The old version does not read options.reasoningLevel. Therefore, the decision resolves the loss of the original selections snapshot, not claiming that the old version will not be able to open the entire session; nor does it claim that the old App has been rolled back.

The evidence is: [Off-Peak edit](../../../../packages/services/src/session/offPeakTaskRepo.ts), [Wiki storage](../../../../packages/services/src/repo-wiki/repoWikiStorage.ts), [Session selectionmigration](../../../../apps/pixcode-cli/packages/adapters/src/storage/session-store/repositories/model-selection-migration.ts), [Changing your identity](../../../../packages/shared/src/legacy-model-provider-identity.ts), [The first is the use of the term "reverse-engineering".](./todo-69-provider-refactor-practical-rollback-compatibility.md).

#### 6.18. 4 The specific boundaries that need to be considered

- Session New fieldmigration has been decided, to be implemented; ModelSelection maintains the general structure and other passes. 6.19 only lists projects that need to be changed in Todo, and users have approved the scope of the extension.
- The new version of the Selection that has retained the old value cannot restore the old value to the verification requirements of the three remaining values, and it is not necessary to extend the General ModelSelection.
- The Todo 69 rollback proof is aimed at staging readers that are frozen in its documentation, and does not declare the full old App Labs rollback; implementation of the acceptance should clearly define the actual rollback target, not passing the new version of the read-write test as the old version readable proof.

The round will be devoted to the above-mentioned decisions and to the points of discussion. Both previously mis-initiated implementations and tests have been withdrawn without product modifications; future implementation will have to be made clear by the user after the start of implementation and verified again according to test precedent.

### 6.19 List of modifications outside the Todo core schema: scope narrowed, approved

The user clearly says that I only decide what we have to change, the rest of us don't look at the screen to make sure it doesn't get bad, and it's okay. This section replaces the A/B/C list of actions already performed by the current branch; it only retains the changes that Todo 99 will implement, omitting the Provider/Model Config and rule internal fields already mentioned in the preceding paragraph. The user has acknowledged other items and confirmed again after learning about the local save scheme of Off-Peak / Wiki and the background of Todo 97; no product authorization is yet in place.

#### 6.19. 1 This Todo has to be modified 13

| Number of the number | project                               | Confirmed changes to the border                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                    | Session selectionmigration            | The original entry.data new modelSelection, which retains the original providerId/modelId/thoughtLevel;read,save,restore and fork, is compatible with the replicated entry point. For the new table or entry type, see 6.18. 3                                                              |
| 2                    | Off-Peak save                         | current UPDATE will no longer be NULL with the old model/thought_level; see 6.18 along the existing save link. 1                                                                                                                                                                            |
| 3                    | Wiki / Draft save                     | The storage layer save retains the original values of the old model, level and maxOutputTokens, reuses the already-locked and atomic write; does not restore the old budget function, does not reconstruct the save mechanism, see 6.18. 2                                                  |
| 4                    | defaultselectionfilemerge             | model-selection.json merge to the config.defaultModelSelection of provider_config.json; adjust the read-write, keep the lock updated, conflict check and notifications. Delete selection does not delete the entire file, and does not authorise along with deleting the old file, see 6.9. |
| 5                    | downloadconfigurationpath             | active.json is changed to runtime/provider/<platform>/<app version>/<server address identifier>/pixcode-builtin.json, keeping the three segregated dimensions.                                                                                                                              |
| 6                    | refreshrecordpath                     | refresh-control.json is replaced by pixcode-builtin-refresh.json for the same directory as above; internal field,usage and retry mechanisms remain.                                                                                                                                         |
| 7                    | Share recordpath                      | provider-provisioning-state.json is changed to runtime/provider/provisioning.json; save records/syncId and go back to semantics.                                                                                                                                                            |
| 8                    | Copy of the embedded resource         | Fixed runtime/provider/bundled/pixcode-builtin.json, the content of the startup is different from the atomic coverage, and no longer generates multiple resource copies by hash. The path above is 6.10.                                                                                    |
| 9                    | The format version closes             | The final five schemaVersion were unified as 1; the default selection independent version was removed with mergecancel, and the bot retained the version: 3, see 6.11.                                                                                                                      |
| 10                   | Source switching refresh              | When running, the built-in tag is incorporated into the Endpoint source and passes through the existing consumer; repair different addresses and revision; refresh different content, and newpersistence revision field, see 6.12.                                                          |
| 11                   | Delivery of the envelopes and rolling | delete unsolicited sourceRevision; defaultselection with personalConfig passes, remove external layer configuredDefault; roll back the entire personal file unified application, validation and failure, retaining the protection of conversion modifications, see 6.13.                    |
| 12                   | Share the result                      | RegistryRevision is changed to configRevision, the actual values and other resultfields are unchanged, not streamlined records. 6.13                                                                                                                                                        |
| 13                   | Repeat the type of cleanup            | This Todo range derives data types from schema; outside the core includes the accountconnectionselection repeat type, without changing its persistencefield, see 1.1 / 7.                                                                                                                   |

The analysis, sequencing, App/independent CLI staging import and consumer adaptation required in the core schema determination case are still fully implemented according to 6.16; the list above does not cancel them. The internal release revision's unified rulebook remains in 6.12, but does not change the release schedule to a new storage conversion.

This Todo does not require re-creation of the message/part format, usage table, universal reasoning, preferences, recent selection, Automation, Bot, account connection or credential mechanism; the conclusion that has been passed/clearly unadjusted in 6.14 is maintained. The call adaptation required for the change of the core interface is still to be completed, and cannot be reconstructed or modified accordingly.

#### 6.19. 2 Subagent Markdown: Correct the misjudgements and respect the compensation of Todo 97

The original Provider identity of A 10 was previously changed to new discovery, and the decision to make this round was an error record, which has now been revoked. The original basis was [Todo 97 §1–3](./todo-97-subagent-markdown-in-place-migration-and-legacy-read-audit.md): Markdown for user read, manual edit, formal formatting ensures model/thought level remains; only the old Provider identity in the user data directory is in the original field migration, the project/pluginfile is not automatically rewritten. migration retains model ID, level, font, commentary and other unrelated content. The original field is in formal format and cannot be defined mechanically with other JSON storage.

This is a read-only substitute for the decision, not just temporarily suspended due to the other Todo. This Todo does not convert Markdown into a model selection, newfield, shadow file or old identity compatible path, nor does it require users to re-approve Todo 97. Both the execution and test evidence are maintained by Todo 97, without being converted into the Todo 99 new task.

#### 6.19. 3 Verify specific meaning of the request

The following are examples of validation of confirmed behaviour, not new four mechanisms; priority is given to replicating existing read-write and currency protection, rather than to rebuild the structure as a check requirement.

```text
Old value retained
Old Fields A -> New edition selection B -> The old field is still ANewfield is B

The Removal of the Unresurrected
New edition removed B -> Reboot -> Still not selected, not re-imported from old fieldimport A

merge is not covered
Modify the default model -> In the same file API Key,Provider Configuration is still maintained

The failure is not covered.
Share the writing B -> Save the user again C -> Failure distribution
                               `-> The user is not C Covered ingredients before release A
```

The elimination example only applies to the entry points that the original business allows for the elimination; Off-Peak current does not allow save blank selection, and does not add the elimination function to the commoncase. This requires both null semantics and save correctness, not good at new null formats or universally compatible frameworks. Other issues that are missing can be noted and cannot be justified as an extension of the Todo infinity.

## 7. Schema / Manual type oriented verification

The scope is for the core structure discussed in this round and the complete configuration/prototype type directly related, not claiming to have completed a full-story persistence structure audit.

| Structure                                                      | Fact-checking                                                                                                                                                                                 | Further alignment                                                                                                                                                                                    |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ModelSelection                                                 | shared/model-selection.ts has been re-exported with z.infer;provider/registry.ts and derived from options without re-writing                                                                  | Keep it up                                                                                                                                                                                           |
| ProviderConfig, API, Access, Logo, Template                    | config/schema.ts has a runtime definition, and the provider-config.ts still writes the corresponding fields like Input / Object / Interface manually.                                         | From the basic data schema, distinguish class input from the sequencing objects of the band method                                                                                                   |
| ModelConfig, Properties, input and output formats, OptionSpecs | config/schema.ts has runtime definitions, model-config.ts has other handwritten Input/Object fields, etc.                                                                                     | Sharing schema, deriving data types; not using class deletion as a prerequisite                                                                                                                      |
| ModelConfigRule Three members                                  | schema Factory defines rule structure, model-config.ts and handwritten rule interface                                                                                                         | From the specific rule schemas; the factory parameters currently use ZodTypeAny, and the specific type of config needs to be kept when implemented, so that the derivation cannot be degraded to any |
| Registry full configuration                                    | resolver.ts also handwrites full members such as RegistryModelConfig / RegistryModelConfigObject; the current integrity depends on validateComplete, rather than on a standalone full schema. | The full /rare / fixed configuration sharing field definition, no error claiming that there is a complete schema here is just no infer                                                               |
| protocol PixCodeProviderAccountAccess                          | shared/pixcode-protocol/index.ts has been removed from schema infer;Resolver still has a handwritten homologous Registry accountaccess structure                                              | Preserves the type of protocol that has been derived; adheres to the packet-dependent direction when sharing data formats                                                                            |
| Account connection selection and settings                      | shared/provider-family-connection-selection.ts has two schemas defined, but also a combined type and a mapping type of settings                                                               | Modified to derive from schema; no change in kind, team ID or persistence shape, user has skipped structural adjustment                                                                              |

The evidence is that the evidence is not available, but that the evidence is available. [ModelSelection](../../../../packages/shared/src/model-selection.ts) [Registry Selection Reuse](../../../../packages/provider/src/registry.ts) [configuration schema](../../../../packages/provider/src/config/schema.ts) [Provider type](../../../../packages/provider/src/config/provider-config.ts) [Model / Rule type](../../../../packages/provider/src/config/model-config.ts) [Registry Full Type](../../../../packages/provider/src/resolver.ts) [Type of protocol](../../../../packages/shared/src/pixcode-protocol/index.ts)

## 8. Following Todo and current boundaries

- [x] The record reviews the context, the principles for allowing the reorganization of unreleased schemas, and discusses the agreement for reimplementation.
- [x] The model selection format and the boundary of the default state, max output, above the record have been confirmed.
- [x] record ProviderConfig changes both names, retains the OAuth background of the API nesting, and retains the entitled.
- [x] The sub-layer resolution of the record ModelConfig: inputputputfield naming, MFJS field assignment and two option type delete.
- [x] The two record Match field names, condition config/substrate Match/Provider discussion state, and schema derivation type principles and orientation verification.
- [x] record Smart / Manual configuration evolved with ManualModelConfig naming, Provider rule set and identity removal decisions; use SmartConfig intermediate program has been replaced by collection grouping.
- [x] The new ProviderModelRuleIdentity is confirmed by the new ProviderModelRuleIdentity, which directly replicates the existing rule schema.
- [x] record builtinProviderModelRules Names, strict boundaries of three layers Match, modelMatch must be filled, and providerMatch field / Match logic delete.
- [x] record four old Provider Conditions rule all move to the Site layer, replacing the old recommendations for the instance layer of account media; retain the confirmed site general rule.
- [x] record templateNameMap, external providerName, ProviderConfigRule type name correction, and the default template name to be rewritten and saved when creating the decision.
- [x] record ordinary / manual modelrule is divided into two groups, the same model identity is mutually exclusive within the individual collection, no new Identity, no persistence useSmartConfig.
- [x] The deletetarget structure is a repeat rule type defined by the set, retaining the valid type of the API/Access/Logo.
- [x] record Personal File adds config content layer, as well as a complete built-in/personal file sublayer structure.
- [x] record model-selection.json merge into the personal file, using config.defaultModelSelection, and duplicate the general ModelSelection; the independent file scheme is replaced by this ruling.
- [x] Recordnewfile replaces the ̇ runtime/provider directory with the download/refreshfile name, replacing the cache + state scheme; Bot retains v 3 newfile, original pathmigration belongs to the deleted error; built-in resources are converted to fixed file atoms coverage, without retaining a copy of hash history.
- [x] The recordnew built-in release format schemaVersion is set to 1, and does not require the boundaries of the compatible unreleased middle format.
- [x] The specific schema of the record source is a requirement derived from the basic schema; the existing boundaries are verified by default without additional structural adjustments.
- [x] The five-point record is the boundary of the schemaVersion, the unified built-in release sequence rule, and the fact of revision review and the three pending implementations.
- [x] Recordrefresh/distribute record shortening decision: Keep the endpointKey and records packs, only two specific field adjustments and the defaultselection merge required.
- [x] record other existing structures access ModelSelection unified; complement three existing tables with new columns, distinguishing between no new tables and no new columns.
- [x] Recordaccountconnectionselection, credential key and source field limitations are not clearly adjusted; accountselection rewrite type is still organized according to the principle of unique source.
- [x] Verify the core structure review coverage and record implementation / Upstreamverify boundaries; Session rollover omission according to 6.18 New fieldmigration decision processing.
- [x] The document review is complete with Match/manual configuration boundaries, coverage and order, identity migration, mergefile read/write/roll and Bot both have importantry points, see 1.2, 6.2, 6.4, 6.9, 6.13, 6.16.
- [x] Restore defaultselectionfilemerge, correct the bot's original pathmigration errors, and re-evaluate all changes as verifiable, see 6.17.
- [x] Record pass is validation, undelete old field that has been released, updated at both Off-Peak/Wiki and the authorization limit for discussion/disc-only documents, see 6.18.
- [x] Determine Session in the existing entry.data new modelSelection, retaining the old field values, not new tables or entry types; see 6.18. 3.
- [x] Session New field migration and read / save / copy entry point adaptations, verify old field retention, migrationidempotency and deletion not resurrected; see proof of B 1 c and B 5.
- [x] 6.19 narrowed down the supporting content of the 13 to be modified into Todo and approved; revoked the misjudgement of Subagent A 10, removed the decision to link Todo 97 and no longer listed as a pending or pending implementation item.
- [x] Off-Peak / Wiki Old field retained, veriy old value retained and will not resurrect the deleted selection in the new version.
- [x] 6.12 Source ID Repair, SourceRevision delete, RegistryRevision renamed; the actual file Source/Registry and the actual build Worker were delivered with the exact model request.
- [x] 7 is organized according to the 1.1 section principle to repeat data types, repeat schemas and maintain dependence on one-way; with account connection types, the running timefield remains unchanged.
- [x] Implementing 3, 5, 6 node fields, patterns and structures, supporting schemas, sequencing, consumer and batch verification; maintaining the api layer and not implementing withdrawn or skipped recommendations.
- [ ] Complete implementation acceptance of 6.15: All new installations and staging upgrades are matched to final format, verify restart, distribute rollback and source switching; no supplement migration for unreleased middle formats.

After the actual landing and verification, the current description of Design V 2 and the current state of Todo are synchronized. This time it was a record-only decision, not directly creating the migration version, OAuth field, the global naming specification or a new architecture modification; default Model Selection has been confirmed by 6.9, but still needs to be dropped to the product code after user authorization is implemented.

This delivery is for documentation and entry point index only; the design review for this limited range has been closed, field renaming, logical adjustment and on-line verification have not been completed.

First time the disk verified: the baseline freshness, the local reference of 13 at the time, the text format, `git diff --check`, the roots `pnpm typecheck` and `pnpm lint` were both sent via the lint with a 39 bar storage warning, 0 error). Document record does not involve product code modification, new or running product behavior test.

2026-09-09: Only update this text and two entry point indexes; baseline freshness; three document formats; 150 localreference; git diff --check;pnpm typecheck;pnpm lint; all through the 39 storage alert; 0 error). The 66 has previously passed an existing test to verify the source limit; this time there is no new product code or repeat test of the product.

2026-09-09 documentation comprehensive review: Complete the resolution/sequencing, read-write, migration and roll-back boundaries that have been resolved; modify this text only, and no product changes. The baseline freshness, the current text format, the 60 localreference, the git diff --check, the ppm typecheck, the ppm lint, all passed through the 39 bar storage warning, the 0 error, the unnew or repeated product test.

2026-09-09 verifiable feedback: restoredefaultselection merge, correct the bot file error, update this article and two indexes. The baseline is fresh, the three document formats, the 157 localreference, the git diff --check, the ppm typecheck, the ppm lint, all through the 39 bar storage warning, the 0 error. Verify the existing test coverage only, verify the product of the future target, and change the product code.
