# Todo 76: Builtin Provider Config layer and Provider Site rule

> State: Finished
>
> The date of the event is 2026-09-04

## Target

The rulesemantics of `pixcode-builtin.json` are rearranged without changing the existing order overlay mechanism. Clearly distinguish between model base, API Schema, Provider Site, specific Base URL, Provider Template and Provider examples, to avoid misrepresenting site configuration as a generalized modelrule.

## Fixed overlay order

```text
Model ID
    -> Model ID + API Schema
    -> Provider Site / Base URL
    -> templateId + modelId
    -> Built-in Provider Instance Model overlay
    -> Personal Provider Instance Model overlay
```

The order of the events remains unchanged. The back layer covers only the field of its own explicit declaration; not because a layer is more dependent on it, it automatically owns all the fields.

`Personal Provider Instance` is a product concept that represents a specific Provider instance of user-create; its model modification still uses the same `ModelConfigOverlay`, no longer creating a different set of Personal Rule structures.

## Responsibilities at all levels

### Model ID

The model itself provides the basic facts: the context window, the maximum output limit, the basic input model and the basic reasoning values. `maxOutputTokens.max` is a capabilitylimit, not a request default.

### Model ID + API Schema

It provides a protocol-level baseline: reasoning map, output length field mapping, JSON Schema coding, tool call formats and media sequencing. The configuration here is the default baseline, not assuming all stations are completely consistent.

### Provider Site / Base URL

The site URL matches the actual service behavior. It can cover the front-end protocol baseline, such as a reasoning map, search capability, PDF, JSON Schema, tool call or additional requestfield for a URL. It is not a model member or a template activation configuration.

In the current `pixcode-builtin.json`, the rule for writing PixCode/account provider Anthropic capability with `modelMatch: ".*"` + `apiMatch` + `baseURLMatch` should be reclassified and sorted according to Provider Site semantics.

### TemplateId + modelId

The model member and default activation of the built-in template, such as `enabled`, are shown. Template is not an executable Provider and should not be intended to cover the behavior of the confirmed protocols of the Site. Template Model Rule only uses `enabled` within the current maintenance scope; it does not additionally prohibit other fields in the underlying `ModelConfigOverlay`, but does not provide capability coverage when running to Template without explicit requirements.

### Built-in Provider Instance Model overlay

The PixCode Builtin Config indicates the exact model coverage provided by a certain `providerId + modelId`.

### Personal Provider Instance Model overlay

Indicates that the user has a specific model of coverage in Personal Config that identifies `providerId + modelId` save. The two layers use the same `provider-model` Rule type and `ModelConfigOverlay`; the difference is expressed only by the Builtin/Personal configuration source.

Personal Config only allows for accurate coverage of `providerId + modelId`; it does not support, read or write any Personal Universal `match` rules. Users can modify any Model Config page, but cannot create a new layer of universal rule using Personal Config.

## API Schema selection principles for official templates

The same provider may support multiple API Schemas simultaneously. The official template unifies priority selection Anthropic Messages; only when the provider or specific model/endpoint does not support Anthropic, does the selection of the entry point actually support and verify the most complete of the other Schema. This judgment is based on the template's actual request evidence, not on the OpenAI-compatible label. If different models on the same site must use different Schema, either disassemble the template identity, or first submit a clear API configuration design for each model; different protocol models must not be embedded in a fixed `api.type`.

## The boundaries of conservation and integrity

The maintenance scope is expressed only in a short Builtin Provider entry point inventory expression, and is not replicated in the design documentation as a complete Provider Config. The following is a list of the most common types of air pollution control equipment in the United States. The form is: [`Builtin Provider Maintaining the list`](../../design-v2/builtin-provider-inventory.md)

```text
provider | Type of the | templateId / providerId | Base URL | Product maintenance model
```

- The standard API entry point is `templateId`; the account entry point is `providerId`.
- The model in the table is the model actively maintained by the product; the `builtinModelIds` of the template is a corresponding fact in the configuration, no longer maintaining the replication row of which template template template models belong.
- No additional maintenance model display name, Provider Site Catalog or Legacy/Compatibility model lists.
- The history model that does not appear in the table in the providerdirectory does not enter the Builtin Template, nor does it perform compatiblemigration.
- Small-sized switching stations and self-contained reasoning services are still available using the general Model/API baseline, but require user-owned configuration of models that are not maintained by the product.

The model set in the entry point inventory table is the input for full validation: each model in the table must have a Model baseline, three API Schema baseline, and a declaration `enabled` in the respective Template/Account Provider. It does not require maintaining a complete directory of the provider, nor does it require the full-size matrix of Model × URL × Schema.

This table must be maintained by a design document, and cannot be inferred from a rule that appears accidentally in the code. The Provider URL special rule does not form a single listing bar: only when there is a real difference, write `providerSiteRules` in the configuration; no rule follows the front-layer baseline. Research documents only record evidence.

## Fields to discuss lists

To implement the baseline of the following fields, confirm each item before, whether Site coverage is allowed and the default policy:

| field                            | The first baseline | The site is available | Unconfirmed                             |
| -------------------------------- | ------------------ | --------------------- | --------------------------------------- |
| `contextWindow`                  | Model              | I can.                | Using the known Model value             |
| `maxOutputTokens.max`            | Model              | I can.                | Using a known limit                     |
| `reasoningLevel.values`          | Model              | I can.                | Conservative, not new-level             |
| `reasoningLevel.map`             | Model + API Schema | I can.                | No reliable mapping is available        |
| `maxOutputTokens.map`            | API Schema         | I can.                | No reliable mapping is available        |
| `support_pdf`                    | Model              | I can.                | No declarations support                 |
| `supportsToolCall`               | Model/API          | I can.                | Can't close PixCode required capability |
| `supportsJsonSchemaOutput`       | Model/API          | I can.                | Unconfirmed not declarations support    |
| Search/system message capability | API baseline       | I can.                | Unconfirmed not declarations support    |

The link can cover the link indicates configuration capability, not that each site must write a coverage; continue using the front-line baseline when there is no coverage.

## The principle of match rule

`match` is only used to express the fact that there are multiple equivalence phrases for the same object, and is not used by providers, capabilities or product semantics to infer by complex rules. Front-end matching is only allowed for two layers of Model Rule (`modelRules`) and Model+API Rule (`modelApiRules`); Template Model,Provider Model must use the full `templateId/providerId + modelId` to match accurately, Provider Site must use URL rule matching, not model matching logic.

Model ID belongs to the closed maintenance set of slow-update, so Model Rule default allows the use of front-end matching, such as `.*GLM-5\\.3.*`, to cover the provider's naming space or the backend of a confirmed version. The model rule allows for overlapping between models, using a simple writing sequence: the general model family rule is written first, and the specific model/variant rule is written after; for example, `.*GLM-5.*` precedes `.*GLM-5\\.3.*`, which precedes `.*GLM-5\\.3-Flash.*`. This allows the `GLM-5.3-Flash` to inherit the general configuration and to be covered by more specific rule differences. The most similar string sequence is not introduced at runtime, nor is the unknown Provider writing an infinitely broad rule. The back-end of semantics with different products (such as `-flash`, `-turbo`, `-thinking`, `:free`) should still have a clear specific rule and should not be swallowed up as a common alias.

For example, the size of a model ID or its true equivalent can be handled by standardization or narrow matching; it cannot automatically infer its model, search, or JSON Schema capability because a URL looks like a service.

## Base URL matches boundaries

Base URL uses standard WHATWG URLs and then rules matching. Current standardization behavior is: protocol and host are treated by URL semantics, the default port and end-slope do not cause additional differences; path,Query and Fragment do not make business guesses. Whether a query/fragment participates in a particular rule is decided by the explicit rule, not by the new proxy URL automatically inheriting or URL rewriting logic.

Provider Site rule should be simple, specific, and legible; the agent address will not automatically inherit the official site configuration unless the same explicit rule or other explicit configuration is specified.

## The proposed settlement of Builtin Config

1. Keeping existing order overlay without introducing dynamic priority algorithms.
2. Organize the `baseURLMatch` life rule according to the Provider Site semantics group and formally dismantle the `matchRules` into a separate `providerSiteRules`, avoiding the site rule continuing to disguise itself as a normal Model Rule.
3. `templateModelRules` continue to carry model model members and `enabled`, without extending it to the second fact source of all capabilities.
4. The general map of the API Schema is only used as a baseline; Site rules cover sites where there are differences.
5. `providerModelRules` continue as an accurate Provider instance coverage, with Personal Overlay being the last application.
6. No temporary guesscapability by model name, URL or API Schema in Runtime, Adapter or UI.

## Stage of execution

1. ** Maintenance scope drop-down**: maintain a template provider, type, ID, base URL, product maintenance model entry point inventory in the design documentation, and list three API Schema; do not create a Legacy/Compatibility model list or repeat Site Catalog.
2. ** Type of split**: formally split `modelRules`, `modelApiRules`, `providerSiteRules`, `templateModelRules` and `providerModelRules`; each layer establishes an independent outer Rule type, with internal replication of `ModelConfigOverlay`; Builtin Provider Instance and Personal Provider Instance replicate the same `provider-model` type.
3. **Builtin Config migration**: Put the existing rule into a matching group in fixed order, keeping the order semantics of each overlay.
4. ** Complete validation**: validation maintains Model baseline in the list, Model × Schema baseline, Site differences and Template enabled; Provider models not included in the list do not enter the Builtin Template, nor do they require an unknown Provider to build a matrix.
5. **regressionverify**: new Config Schema, group order and overlay unit test; run existing Provider Config, Resolver, Registry, Settings/Selection related test, showing that this format adjustment does not change existing consumption behavior. No new business E 2 E without changes in UI behavior; reuse the existing Provider E 2 E for final smoke testing.

## Current is not within range

- No re-discussing of the completed Option `default` withdrawal, Reasoning, completion and request budgeting.
- No direct PDF, tool call or JSON Schema is implemented in Todo; the specific modifications to these capabilities are the responsibility of Todo 74, which provides only layered constraints on its configuration.
- The Provider Template is not an existing abstract of the Provider that can be executed.
- The specific capability values for PDF, tool calls or JSON Schema are not determined in Todo; these are executed by Todo 74, but must comply with the layering and completeness constraints of Todo.
- The current configuration has not been officially updated, the Personal General Match Rule will delete directly from the new Schema, without adding migration or compatibleread; and the unmaintained Provider historymodel will not do migration.

## Acceptance Standards

- Each mainstream model maintained in the documentation has a Model baseline.
- Each mainstream model maintained by the document has three API baseline for the API Schema; no configuration is required when a combination is not applicable.
- Documented Provider Site only adds Site override when there is a clear difference; small or unknown sites run along the common baseline.
- Each template model member has an explicit `enabled`.
- Each Builtin Rule can be defined as a Model, API Schema, Provider Site, Template or Provider Instance.
- URL rules express the behavior of specific sites and are no longer disguised as the general capability of all providers.
- The same Effective Model Config uses the same overlay result in Settings, Model Selection, Runtime and Adapter.
- Existing order overlay behaviour is predictable and has unit tests for rule conflicts.
- Providers outside of the list do not need a new Site Rule to maintain the Model/API baseline.

## The first is the implementation of the 2026-09-04 record.

- The built-in Model Config's sequencing output and actual `config/provider/pixcode-builtin.json` have been broken down into `modelRules`, `modelApiRules`, `providerSiteRules`, `templateModelRules` and `providerModelRules`, Resolver is still added in the agreed order, without introducing dynamic priorities.
- Builtin's three-tier matching rule is still internally replicating the same `match` Rule and `ModelConfigOverlay`; Personal no longer enters this general match pipeline.
- `parsePixCodeBuiltinModelConfigRules` read newly grouped and merge in fixed order; the old `matchRules` read branch is reserved for the unsynced developmental test Fixture, and the encoded output will not play back to the old field. The official built-in file no longer uses the old field.
- `toPixCodeBuiltinJSON` is field-based, with no API/URL requirements, and `modelRules` is `modelApiRules`, with `baseURLMatch` is `providerSiteRules`. `apiMatch`
- The new cross-layer sequence test, the actual file grouping integrity test, and the related test via the Provider/Provider Node/Runtime (previous 54 tests, this time migrationregression 30 tests). `pnpm typecheck` was passed, `pnpm lint` was passed by the 0 error.

The wheels do not change the consumption path of Runtime, Adapter or Model Selection; they continue to consume the same `ModelConfigRules.resolve` result. 134 article The existing Builtin rule has been completed by fieldsemantics to be mechanically classified, the rule content and the order within the group remain unchanged. Personal configuration is alternately matched to the `provider-model`, with no longer retaining the universal match; the Capability rule adjustments for 74 / 79 are still matched with their Todo matches.
