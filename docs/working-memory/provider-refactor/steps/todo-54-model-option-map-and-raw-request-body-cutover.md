# Todo 54: Model Option Map and the original Request Body

> State: Finished
>
> The date of the event is 2026-08-31
>
> Pre-set: Todo 42 has fixed the Reasoning level sequence with the auxiliary call for minimum levelsemantics; this Todo does not change the decision, only closes the Option to the original API Schema mapping mode.

## 1. Background

Current Model Config has already expressed two public call parameters with Unified Option:

```ts
interface ModelOptions {
  reasoningLevel?: string;
  maxOutputTokens?: number;
}
```

However, they are still divided into projections of actual Provider requests:

```text
reasoningLevel
├─ optionSpecs.reasoningLevel Defining the value domain and default values
├─ Independence reasoningMapping Save by level Provider The parameters
└─ Adapter And then pack the parameters as AI SDK providerOptions namespace

maxOutputTokens
├─ optionSpecs.maxOutputTokens Definition max/default
├─ Adapter The AI SDK Standards maxOutputTokens Send them
└─ Anthropic fixed thinking Another one.“First down, then down. AI SDK Give it back”Compatible with the
```

This would allow the same Option definition and requesteffect to be distributed across Config, ModelFactory, AI SDK namespace and Adapter helper, and would force advanced configuration authors to understand the protocols in the PixCode/AI SDKs such as `providerOptions.anthropic`, `providerOptions.openai`, `extra_body`, and not directly understand the target Anthropic Messages, OpenAI Chat Completions or OpenAI Responses Schema.

This Todo will map the capability to retrieve each Option Spec: Each Option only knows its own final `value`, and generates a JSON Merge Patch of the original API Schema Request Body with a restricted CEL `map` (RFC 7396). Do not expand it to include Option Mapping, General Request Adapter, or any other request rewriting language.

Before the official migration option config, the only restricted CEL compilation/execution module must be independently implemented and fully verified. Config integrity check and Adapter request perform repeatedly using the same module, and cannot separate the expression or interpret it.

## 2: The first principle of sex

### 2.1 PixCode Unified Option with the original API field

| PixCode Option    | Anthropic Messages                                       | OpenAI Chat Completions                                                   | OpenAI Responses    |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------- |
| `reasoningLevel`  | `thinking.type`, when necessary `thinking.budget_tokens` | Synonyms for `reasoning_effort` or target compatible Schema               | `reasoning.effort`  |
| `maxOutputTokens` | `max_tokens`                                             | `max_completion_tokens`; partially compatible protocol using `max_tokens` | `max_output_tokens` |

PixCode maintains the unified semantics of public Option; the specific field names, object levels and switches are expressed by the Model Config Rule declaration of the target current `providerId/modelId/api.type`. Runtime and Adapter no longer share the same hard-coded mapping based on the specific model ID, Provider ID or API type.

### 2.2 Users face the original API Schema, rather than the AI SDK protocol

Option Map in Model settings is an advanced configuration item. Users can understand that current Provider uses Anthropic Messages, OpenAI Chat Completions or OpenAI Responses, and write directly to these publicly available Schema fields; no understanding is required:

- The name of the AI SDK `providerOptions`;
- The SDK entrance point, such as `extra_body`;
- The PixCode is the `ReasoningParameters`;
- Adapter is a budget-added and field-cleaning helper built for compatible SDKs.

The Map result in Config is the final original Request Body field authority. The AI SDK or Adapter is an internal implementation of how to generate basic requests, and should not be a second configurationemantics.

## 3. Confirmed target structure

### 3.1 Each option comes with a `map`

```ts
interface EnumOptionSpecConfigInput {
  type?: "enum" | null;
  values?: readonly string[] | null;
  default?: string | null;
  map?: string | null;
}

interface EnumOptionSpec {
  type: "enum";
  /** The power of semantics from low to highvalues[0] The lowest public level */
  values: readonly string[];
  default: string;
  /** CELreadcurrent Option of valueBack to the drawing board JSON Merge Patch Object. */
  map: string;
}

interface LimitOptionSpecConfigInput {
  type?: "limit" | null;
  max?: number | null;
  default?: number | null;
  map?: string | null;
}

interface LimitOptionSpec {
  type: "limit";
  max: number;
  default: number;
  /** CELreadcurrent Option of valueBack to the drawing board JSON Merge Patch Object. */
  map: string;
}

interface ModelOptionSpecs {
  reasoningLevel?: EnumOptionSpec;
  maxOutputTokens: LimitOptionSpec;
}
```

Config Rule uses Input for embedded, sparse overlay; Effective Model Config and Active Model use full Option Spec. `map` is located within the specific Option, and the full path has been accurately expressed as attribution:

```text
optionSpecs.reasoningLevel.map
optionSpecs.maxOutputTokens.map
```

The following concepts are no longer new or kept parallel:

- `reasoningMapping`;
- The following is a list of the most commonly used methods of measuring the concentration of a substance: `optionMapping`
- `requestPatch` / `requestBodyPatch`;
- `requestAdapter` / `requestAdapterRule`;
- `requestBodyTransform`;
- `reasoningLevelPolicy`;
- The following is the list of the most common types of runtime capability/option DTO:

### 3.2 CEL input and output

```text
current Option of Effective value
              |
              v
          Option.map
              |
              v
    JSON Merge Patch Object
              |
              v
target API Schema Request Body
```

The first edition of the boundary is fixed as:

- The only input variable in CEL is `value` of current Option;
- The `value` of Enum Option is the current end string level;
- The `value` of Limit Option is the current final value;
- CEL conditional expressions and the necessary arithmetic operations can be used;
- Except for the current `value`, the value in the expression must be a quantity;
- The return value is JSON Object, which is applied to RFC 7396 JSON Merge Patch semantics.
- `null` uses the deletefieldsemantics of RFC 7396; array, string, numeric and bul values are replaced in the corresponding path;
- Map only works with JSON Request Body, not Header,Query,Path,Endpoint,authentication or request security validation.

The report also states that the CEL's reporting of the data is not clear.

```text
Other Option
context
messages / tools
Provider / Model Objects
apiKey / JWT / Request Auth
Environment / Runtime state
AI SDK Examples or providerOptions
```

If a formal Provider that is not truly capable of expressing an independent Option Map in the future is to appear, it must be re-judged with the actual API Schema and request proof; it cannot be established in advance in Todo for the assumed needs across Option, the integration of the Adapter or the expression dependent graph.

### 3.3 Limited CEL Subset

This round does not introduce Beta JavaScript CEL Runtime, nor does it carry full CEL implementation for very small needs. The warehousenew an independent, non-side-effect restricted CEL module implemented with a three-layer tokenizer, parser, AST evaluator; prohibiting `eval`, `Function` or any dynamic code from being executed.

The language of support is strictly limited to:

```text
value
string / number / boolean / null literal
object / array literal
== / != / < / <= / > / >=
+ / - / * / / / %
&& / || / !
condition ? trueValue : falseValue
Brackets
```

The following is the list of the official languages of the Republic of Moldova:

```text
Function calls, method calls, macro callscomprehension
Member reflections, dynamic variables, and other Option,Context
Time, random numberIO,Provider/Model/The credential object
Full CEL Standard library or user extension function
```

The module is explicitly called the CEL expression string: the syntax and control flow use the CEL subset of this text declaration, but the numerical unification uses JavaScript `number`, and the arithmetic, comparison, and modeling methods follow JavaScript numerical semantics, without achieving the `int`/`double` type differentiation or integer deduction of CEL. The analyzer must reject unrealized syntax and cannot approximate interpretation. The values are only accepted for a limited number of JSON numbers that can be safely projected; NaN, Infinity, integers that are beyond the scope of JavaScript security integers and BigInt results must fail.

The modules are available as a pure TypeScript standalone package that can be relied upon as both Provider Config and CLI Adapter, without embedding UI,Services or specific Adapter, avoiding cross-domain reverse dependence. The life cycle is fixed to:

```text
CEL sourcepersistence
        |
        v
Config Read to share compiler verify
        |
        v
Registry/Protocolcontinue transmission is unchanged CEL source
        |
        v
CLI ModelFactory create Active Model Compiled and binding Program
        |
        v
Each request is binding value and execution
```

The same compiler/evaluator serves both Config compile check and Adapter simultaneously; it does not allow Config and Runtime to implement a subset of each.

### 3.4 Config Overlay

`reasoningLevel` and `maxOutputTokens` continue are two separate nested configuration items, with the option to overlay the inside according to the sheet. The model rule can only be declared as a domain/default value, and the API Schema Rule can only be declared as a correspondence to `map`, both of which are combined to form the full Effective Option Spec:

```text
Model Rule
└─ optionSpecs.reasoningLevel
   ├─ type / values / default
   `─ map The lack of funds

API Schema Rule
└─ optionSpecs.reasoningLevel
   `─ map

             The leaves Overlay
                  |
                  v
Effective Option Spec
├─ type / values / default
`─ map
```

Each page in Config Rule allows missing, covering, or deleting with `null`; Personal Rule continue only saves user-definitely modified pages and ranks after Built-in. Effective Option Spec must have a complete type, value domain, default and map, or complete checkfailure. The settings page shows the inheritance value does not produce Personal Rule; the entire restoredefault tab delete the corresponding Personal sheets. `map` cannot be broken down into another Overlay Source or independent persistencefield.

## 4. Reasoning semantics

### 4.1 Level order

```text
reasoningLevel.values
├─ values[0]The lowest public level
└─ Subsequent elements: increasing the intensity of semantics
```

The minimum level does not guarantee closure. For example:

```json
["off", "low", "high"]
```

Or:

```json
["low", "high", "max"]
```

Common requests use explicit selection or `default`; Title, Goal Title, Git Commit Message, Memory Recall etc. to explicitly use a low-cost policy to assist in continuous unified selection `values[0]`. Runtime does not scan the string inference switches such as `off`, `none`, `nothink` etc.

### 4.2 Anthropic Messages example

```json
{
  "type": "enum",
  "values": ["off", "low", "high"],
  "default": "low",
  "map": "value == 'off' ? {'thinking': {'type': 'disabled'}} : {'thinking': {'type': 'enabled', 'budget_tokens': value == 'low' ? 1024 : 8192}}"
}
```

### 4.3 OpenAI Chat Completions example

```json
{
  "type": "enum",
  "values": ["low", "medium", "high"],
  "default": "medium",
  "map": "{'reasoning_effort': value}"
}
```

### 4.4 OpenAI Answers Example

```json
{
  "type": "enum",
  "values": ["low", "medium", "high"],
  "default": "medium",
  "map": "{'reasoning': {'effort': value}}"
}
```

### The 4.5 `budgetTokens` boundary

The only thing that needs to be deleted is the unified `budgetTokens` parameters in the middle layer of the PixCode/AI SDK with compatible conversions, not the Anthropic primitive API field:

```text
PixCode Middlefield budgetTokens
└─ delete, not open to the public Option,Request Or Mapping Parametric structure

Anthropic The original thinking.budget_tokens
└─ permitted as reasoningLevel.map Field of production
```

## 5. Max Output Tokens semantics

`maxOutputTokens` maintains a unified total generating budget semantics:

> Total Token limit generated by single model, including reasoning/thinking Token and user-visible output Token.

`LimitOptionSpec.max` is the values domain limit of modelsupport, and `default` is the default Option Value when the caller does not have explicit coverage; both belong to the Unified Option abstract and cannot be deleted because an SDK can be omitted from sending.

### 5.1 Anthropic Messages

```json
{
  "type": "limit",
  "max": 128000,
  "default": 32000,
  "map": "{'max_tokens': value}"
}
```

### 5.2 OpenAI Chat Completions

```json
{
  "type": "limit",
  "max": 128000,
  "default": 32000,
  "map": "{'max_completion_tokens': value}"
}
```

When using the old-style or third-party compatible Schema, the corresponding Rule can be written as:

```cel
{'max_tokens': value}
```

### 5.3 OpenAI Responses

```json
{
  "type": "limit",
  "max": 128000,
  "default": 32000,
  "map": "{'max_output_tokens': value}"
}
```

The Provider cannot reinterpret PixCode `maxOutputTokens` as a user-only output string. The difference in field names is resolved by Map, and semantics remains the same.

## 6. AI SDK and the boundary of Wire

The target order:

```text
Model Effective Options
        |
        | Each of them Option I'm just doing my own thing. map(value)
        v
Option JSON Merge Patches
        |
        | Fixed Option Run in order and checkwritepath conflict
        v
Order without conflict Patches
        |
        v
AI SDK The basis of sequencing JSON Request Body
        |
        v
Applications Option Patches
        |
        v
Injected Access materials / request security validation
        |
        v
Send them HTTP request
```

The field that has been used by Option Map management:

- The original Body was ultimately the authority of Map;
- No longer write synonyms into the AI SDK `providerOptions` at the same time;
- The following information is provided by the Commission: `createRequestProviderOptions(api.type, reasoningMapping[level])`
- Not retaining the Runtime branch of the same Option semantics modified by Provider Kind;
- The first is to reduce the pixcode, AI SDK, and then re-adjust the pix code without keeping anthropic fixed thinking;
- The original `max_tokens`, `max_output_tokens`, `max_completion_tokens`, and the canonical Option competed in the field cleaning fact.

Generate and Stream must use the same patch executor and the same application order. Patch must be completed before any request security validation that relies on Body content; Request Auth, Attribution Headers, retry and response resolution are not part of the Todo configuration language.

The first version of the fixed application order is `reasoningLevel` after `maxOutputTokens`; the future new public option must include explicit order, and cannot rely on JavaScript object attribute enumeration. Running the RFC 7396 path of each Patch's actual write before application and compare: the same path repeatwrite, parent path is replaced by `null`/array/metrical as a whole, and the other ancestor path, or conflict replacement, immediately causes the request to fail. The path of the object can be merged with the path of the different leaves. This round does not add priority, automated coverage or complex static conflict analysis.

Model IO, debugging and network capture must record the final Request Body after Patch, before security validation; cannot continue to save the AI SDK as Wire before Patch. The existing de-sensitive rulecontinuue works to capture the final result. `result.request.body`

If veriydiscovery enables an AI SDK Provider to force a homologation parameter before the request reaches the final Body Patch stage, the real requesttest fixes the failure first and then deals with it as a specific Schema Adapter compatible problem; therefore, the AI SDK namespace must not be exposed back to Config, or restore the second mapping authority.

## 7. Validation boundaries

The Todo does not have a new complex preview or runtime verification system.

Config/Schema only requires:

```text
Rare Config Input The type of leaves that have been provided are legal
                +
Effective Enum/Limit Option Spec All the necessary leaves are complete
                +
map It's not a blank string and it's limited. CEL Can be compiled
```

It's not clear:

- The following information is provided by the Commission: `reasoningLevel.values`
- Go through the `LimitOptionSpec` value range or try to run default/max;
- The Cartesian sum of the different Options;
- Statically analyze or preview JSON Path conflicts;
- The second set of Anthropic/OpenAI Request Schema validators was created.
- automatically rewrite or repair user CEL;
- Add `language`, `engine`, `version` or Policy discriminator to the map.

When request occurs, perform the restricted CEL; check the patch writepath conflict and apply RFC 7396, which is the normal request installation, not the listing value domain or the decal preview. When the expression is executed, JSON compatible conversion, path conflict or Merge Patch application fails, the request installs the failure and returns a clear error; the map must not be ignored, the `reasoningMapping` must be restored or the AI SDK must guess the field.

The independent Option Map expectedwrite is a non-conflicting original field. Runtime only checks the actual Patch path conflict that has occurred; does not build Config static conflict proof, prioritization or cross-map depending capability. Built-in releases are responsible for avoiding multiple Map competing on the same path; if there is a real, unavoidable need for a pathwrite in the future, then dictatorship is necessary.

## 8. UI and protocol projection

The settings page no longer displays independent logic parameters Mapping JSON arrays, nor does it provide Reasoning or `maxOutputTokens.map` UI editentry points. Map is provided in Built-in according to the General/Specific Model Config Rule of `api.type`; when the settings page changes the Option value field, default, max, etc. the inherited Map cannot be copied into Personal Rule, nor can Map be deleted with `null`. The high-level configuration file still uses the same Option Spec structure, not the new UI-only Mapping type.

The Config, Settings draft, Personal JSON round-trip, Registry Model Config and Active Model Option Specs are all using the same structure. It is not possible to use the new `reasoningMap`, Runtime capability DTO or UI-only Mapping type.

Vision identifiers, input output formats, model selection, session selection, automation, subagent, repo wiki, compact and off-peak continue only consume Effective Model/options; this Todo does not change their model identity, queue, restore or persistence attributes.

## 9. The scope of implementation

### 9.1 Config and Resolver

- The `EnumOptionSpec`, `LimitOptionSpec` and `map` are added;
- Converting Enum/Limit Option Config to a leaf-level nested overlay, updating strictly Schema, freezing, `null`, JSON round-trip and integrity check;
- delete `ReasoningParameters`, `ReasoningMappingConfig`, `ModelConfig.reasoningMapping` and its full loop;
- Project migration to `map` within each Option with Built-in and Personal Config; model Rule and API Schema Rule can provide different sheets, respectively;
- Update Resolver, Registry Model Config, Active Model and cross-process Config projection;
- The new Schema does not read the previous unreleased `reasoningMapping`, does not add dual-read or one-time importer; Built-in, test and current development configuration direct migration.

### 9.2 Adapter

- The only restricted CEL module that has been verified at the replayed pre-set stage is the RFC 7396 Merge Patch with runtime path conflict check;
- Generate/Stream joint execution;
- delete reasoning level to the old map of the AI SDK providerOptions;
- delete Anthropic fixed-thinking output budget plus and minus;
- delete mapped max output parallel AI SDK field authority, old cleaning helper, `visibleMaxOutputTokens` fixed-thinking switching and ambiguous middle mode;
- The existing independent responsibilities of maintaining messages, tools, media, structured output, flow analysis, access and attribution.

This is a complete list of the most commonly used AI SDK namespaces and budget fields. `apiFormat`, `signature` / `redactedData` of the Anthropic reasoning history block, request metadata, tools and message coding required for internal provider metadata/options are not included in this round of delete.

### 9.3 Built-in Config

- The `api.type` is the transfer of all `reasoningMapping` to `optionSpecs.reasoningLevel.map`;
- Add the correct original API field map for all `maxOutputTokens` Spec;
- Map the Anthropic,OpenAI Chat,OpenAI Responses and third party compatible Rule according to their actual Schema;
- The model variation is only present in the Rule content, not according to the specific model ID in the production code branch.
- Keep the `reasoningLevel.values` from low to high and the existing `default` unchanged unless otherwise proven by model facts.

### 9.4 Documents and Settings pages

- Update Model Contract,Configuration,Runtime/Execution,Settings,Built-in Config and the Access/Adapter border document;
- delete the Reasoning Mapping is a standalone Model Config field expression of all current design in the array;
- Settings page delete independent Reasoning Mapping editstate,protocolfield and save helper, not new max-output Map editor;
- In the built-in Config, the Map continue directly writes the original API Schema field, no AI SDK namespace appears; the settings page does not display Map.

## 10. Impact Brief

### 10.1 Feature Summary

| Field            | Value                                                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Each public Model Option carries a limited CEL Map and projects directly to the original API Schema Request Body.     |
| Capability       | Model Option Config, Provider Adapter request and installation                                                        |
| Change layer     | option-source, validation, commit-effect, persistence                                                                 |
| Operating mode   | planning                                                                                                              |
| Primary seeds    | `packages/provider/src/config/model-config.ts`, `packages/provider/src/config/schema.ts`, Adapters runner             |
| Out of scope     | Access, Header, Endpoint, model selection, queue, restore, across the Option Context, and the General Request Adapter |

### 10.2 UI Surface Matrix

| User scenario                  | UI entry                           | Draft owner                                  | Default/inherit source       | Commit/persistence                           | Must remain isolated from                                   |
| ------------------------------ | ---------------------------------- | -------------------------------------------- | ---------------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| edit Built-in/Personal model   | Provider Model Metadata Dialog     | Model Config draft                           | Effective Model Config Rules | Personal Model Config Rule                   | Provider membership, account credentials, Session Selection |
| selection Reasoning/Max Output | Chat/Automation/Subagent and so on | Each entry point has its own Selection Draft | Active Model Option Specs    | Each entry point has a Selection/record.     | Draft and submit other entry points                         |
| Request actually generated     | No direct UI                       | This time, ModelRequest                      | Active Model Effective Value | No newpersistence; submitted to Adapter/HTTP | Desktop continuous / Mobile replayable state                |

### 10.3 Feature Relationships

| Rank           | From                      | Semantic edge       | To                             | Why inspect                                                                               |
| -------------- | ------------------------- | ------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| must-inspect   | Model Config Schema       | defines             | Option Spec `map`              | The only configuration with the leaf overlay contract                                     |
| must-inspect   | Restricted CEL module     | compiles/evaluates  | Option Spec `map`              | Config and Runtime must share the only semantics                                          |
| must-inspect   | ModelFactory/Active Model | freezes             | Effective Option Specs         | Map must be frozen with the default value domain and the outline                          |
| must-inspect   | Adapter runner            | applies             | AI SDK serialized Request Body | delete old reasoning/max-output Second authority                                          |
| must-inspect   | Built-in Rules            | publishes           | Three types of API Schema Map  | Field names and object levels are from configuration                                      |
| should-inspect | Settings editor           | edits/persists      | Personal Option Spec           | delete independent Mapping JSON and keep the sparse Overlay                               |
| invariant-only | Core auxiliary calls      | selects             | `reasoningLevel.values[0]`     | The minimum level semantics is unchanged                                                  |
| invariant-only | Access/Request Auth       | signs/authenticates | Patched request                | Patch must be preceded by Body-dependent signing, without changing credential attribution |
| evidence-only  | Adapter wire/debug tests  | proves              | final raw body                 | It is not possible to assert only AI SDK options/providerOptions or Patch-pre-body        |

### 10.4 State Owners And Commit Sinks

| State/fact                      | Authoritative owner                                    | Commit/persistence                       |
| ------------------------------- | ------------------------------------------------------ | ---------------------------------------- |
| Option value-domain/default/map | Effective Model Config Rule Sheet Overlay              | Built-in JSON / Personal Model Rule      |
| This time Option value          | Immutable Active Model + ModelRequest                  | This time, do not rewrite Config.        |
| The final original Option field | Option Map to execute the result                       | Request Body, this is a web-only request |
| AI SDK/provider metadata        | Adapter is compatible with the internal implementation | Not to be config or Option Map authority |

### 10.5 Must-Preserve Invariants

| Invariant                                                                                                              | Proof needed                                                    |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `reasoningLevel.values[0]` remains the lowest public level of assisted calling                                         | Title/Goal/Git/Recall regression                                |
| `maxOutputTokens` always represents the total generation budget of reasoning + visible output                          | Schema wire and budget test                                     |
| Active Model create freezes after continuing, and the Config update only affects the new Model.                        | ModelFactory/Registry test                                      |
| Personal Rule continue Smaller, settings page modified/restoredefault Not copied or deleted Built-in Map               | Overlay/UI round-trip test                                      |
| Config compiling and request execution using the same limited CEL implementation                                       | CEL single and vertical adapter test                            |
| The Debug/Model IO displayed Body in line with the final body delivery                                                 | Patch capture and de-sensitivity test                           |
| Remote Workspace is still synchronizing with the same Provider Registry, without establishing remote mapping authority | existing Registry sync regression                               |
| Desktop continuous and Mobile replayable are not changed by Request Body Patch                                         | No protocol/restorestate modified; related typecheck/regression |

### 10.6 Graph Drift / Delta

The current Feature Graph covers the Provider Registry, Model Option and Adapter execution seeds, but the Option Spec Map has not yet been projected to the original Request Body graph. The implementation phase is added after the current design document update; this Todo does not register the history `reasoningMapping` continue as stable capability.

## 11. Test plan

Keep the test going.

### 11.1 Limited CEL Module

- The first is the "Tokenizer", "Parser", "AST evaluator", and the second is the "Tokenizer", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator", "Ast evaluator" and "Ast evaluator" are used to determine the extent that the results are correct.
- `value`, literal, embedded objects/arrangements, comparisons, bulls, arithmetic, three-dimensional expressions and brackets;
- The operator prioritizes, shortcuts, string conversions, error locations and stabilizes errormessage;
- Unknown identifiers, functions/methods, macros, member access, comprehension and follow illegal tokens all rejected;
- Prohibit the execution of dynamic code, and execute environment containing only current `value`;
- Unlimited number values, insecure integers, BigInt and result failures that cannot be converted to JSON;
- Compile Programs that can be cached, repeatable and have no cross-request variable status;
- Verify has supported subset with representative CEL standard semantics cross-examples, not claiming full CEL conformance;
- Node development, monometry, CLI build, SEA/release bundle loading and verification.

### 11.2 Config

- Enum/Limit `map`: Strict Schema, freeze and JSON round-trip;
- Option Spec: Each sheet has a three-dimensional overlay, model rule and API Schema rule, Personal back-up coverage.
- `map` missing, empty strings and CEL compilation failure;
- `reasoningLevel.values` is validation only empty and `default` belongs to the value domain; the validation repeat values or semantics intensity sequence are not validation, both of which are the responsibility of the configurationrelease;
- delete the new Schema after independent `reasoningMapping` does not accept the old field;
- Effective Config integrity still covers reasoning default/values and max/default;
- Config validation does not execute enum values, does not go through limit, does not pre-exercise conflict.

### 11.3 CEL with Patch

- Enum string ∞ Limit value as the only `value` input;
- Conditional expressions, arithmetic and nested objects;
- The new, replacement, nested merge, array-wide replacement and delete of `null` in RFC 7396;
- No other Option, Context, Provider, Model or credential variables are provided;
- Fixed Option application order; different object sheets can merge; conflict clear failure with the same path and parent;
- CEL executes failures and non-object results to make the request failure clear and not return to the old mapping.

### 11.4 Wire

- The following are the results of the study: `thinking` `max_tokens`
- The following is a list of the official languages of the Republic of Kazakhstan. `reasoning_effort` `max_completion_tokens`
- The following is the list of the most commonly used methods of data processing: `reasoning.effort` `max_output_tokens`
- Customfieldpath compatible with third parties;
- Generate/Stream ultimately Body consistency;
- The patch is valid before the request for security validation;
- Model IO, Debug and Network Capture observe the same Patch-after Body and maintain sensitive field desensitization;
- Body does not retain the AI SDK namespace, old field or repeated canonical field at the same time.
- Anthropic no longer performs fixed thinking's first-delayed after-calculation.

### 11.5 Runtime/UI regression

- Normal request using `default` or explicit Option;
- Title,Goal,Git,Recall uses `values[0]` and is not synthesized without Reasoning Spec;
- Compact,Memory,Subagent,Off-Peak,Repo Wiki continueread this round of Active Model;
- Settings page does not display Map; edit Option field does not copy, cover, delete Built-in Map;
- Canceledit is not submitted, Hidefield is not lost;
- The local/remote Registry uses the same structure, with no second runtime DTO.

## 12. Execution phase

### 0: Restricted CEL modules with independent veriy

1. Create a pure TypeScript standalone module that provides Provider Config and CLI Adapter with fixed limited language, AST and error contracts;
2. test is used to convert tokenizer, parser, evaluator and JSON compatibleresult, and the module does not depend on the UI, Services or specific Adapter;
3. Proving the compile cache and repeat execution of the unshared variable state;
4. The first step is to complete Node, CLI build, SEA/release bundle verify.
5. Independent Review Safe Borders, restricted expression semantics and fail-closed behavior of unsupported terminology in this declaration.

Phase 0 is not fully passed and does not enter Config or Adapter migration.

### Stage A: Failuretest with Spec sync

1. The current model/configuration/execution/settings design is updated.
2. Write a failuretest for the Config sheet overlay, Model freeze and three Wire;
3. Fixed non-supported boundaries of the Mapping, Context input and old `reasoningMapping`.

### Phase B: Config and Built-in migration

1. Modify the Option Spec Input/Effective type, sheet overlay, schema, resolver, registry and protocol projections;
2. delete independent Reasoning Mapping types and fields;
3. The first is the migration Built-in/Personal projection.
4. Updatesettings page drafts and save structures.

### Stage C: Adapter Wire closure

1. Access phase 0 has a shared benefit of the limited CEL Program, RFC 7396 Patch and runtime path conflict check;
2. Generate/Stream access to the JSON Body at the end;
3. delete providerOptions reasoning mapping, budgetTokens intermediate mode, fixed-thinking addition and subtraction, `visibleMaxOutputTokens` old conversion and outputfield binary authority;
4. To capture the Model IO/Debug request and move it to the only fact location before security validation after Patch;
5. The final request is confirmed by three API Schema wire tests.

### Phase D:cleanup andverify

1. The first is to remove all old symbols, old text, old JSON and test helper.
2. update Feature Graph and current fact documentation;
3. Perform a targeted test, typecheck the associated packages, root `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, format check with `git diff --check`;
4. Review Config authority, AI SDK boundaries, Generate/Stream consistency and local/remotein variants;
5. The first is the Conventional Commit submit.

## 13. Finished the standard

- The independent limited CEL module completes full verification first and becomes the only implementation to perform Config compilation and Runtime;
- Each public Option Spec projected the original API Schema Request Body through its own `map(value)` declaration; model/API/Personal Rule combined through a sheet overlay;
- `reasoningMapping`, `ReasoningParameters`, mapping the AI SDK namespace of reasoning/max-output and completely deleting the old integrity loop;
- `maxOutputTokens` and Reasoning were both formed by Option Map to form the ultimate original Body, with no Adapter second set field mapping;
- The budget for Anthropic fixed-thinking is first reduced and the PixCode middle `budgetTokens` is cleared; the original `thinking.budget_tokens` exists only as an Anthropic Map field;
- The Generate/Stream Wire test of the three API Schema shows that the fieldpath, values and total output budget semantics are correct;
- Multi-Option Patch uses fixed sequence and rejects actual writepath conflicts; Debug/Model IO is consistent with the final Wire Body;
- Settings,Personal Overlay,Registry,Active Model and remotesync use the same Option Spec structure;
- Settings does not expose Map editentry point, Map is covered by Built-in Rule and is not misspelled by fieldedit;
- The newly assembled Option Mapping, Context input, General Request Adapter, and cross-option dependencies or complexverifiers.
- The orientation is consistent with the veriy, design, feature graph, implementation and test.

## 14. Planning Handoff

| Item             | Destination                                                                                                             | Status |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ |
| Spec update      | Model Contract, Configuration, Execution, Settings, Built-in Config                                                     | done   |
| Case catalog     | This is the first episode of the series. 11                                                                             | ready  |
| Coverage matrix  | Restricted CEL / Config / Patch / Wire / Runtime/UI                                                                     | done   |
| Decision backlog | No; future cross-option/context demands must be re-judged by the real provider                                          | closed |
| E2E handoff      | Settings page structure changes have been updated with the Provider Settings fixture; Wire is based on the Adapter test | done   |

## 15. Implemented with veriyrecord

The final result of this round was:

- new pure TypeScript `@pixcode/model-option-map`, with a limited CEL, RFC 7396 Merge Patch, fixed Option sequence and writepath conflict check, providing the only mapping implementation;
- Config Schema, Smaller Overlay, Built-in Rules, Registry, Active Model, CLI Adapter and Settings have unified migration to the per-option `map`;
- Patch is used after the basic request body is completed in the AI SDK, before the request security validation, before the generate/stream, debugging, model IO and real network request observe the same final body;
- delete `reasoningMapping`, `ReasoningParameters`, old max-output/visible-output budget conversion, Anthropic fixed-thinking addition and subtraction, OpenAI compatible `extra_body` projection reasoning and related old helpers;
- Feature Graph has added Model Option Map to the stability semantics edge of the final original Request Body.

The final verify:

- `@pixcode/model-option-map`: 25 / 25 is single measurement, typecheck, build passed;
- `@pixcode/provider`: 152 / 152 single measurement typecheck passed;
- `@pixcode/provider-node`: 48 / 48 single measurement typecheck passed;
- CLI Adapter Direction Test: 190 / 190 passed, typecheck passed;
- CLI Core orientation test: 197 / 197 passed, typecheck passed;
- CLI Bootstrap Direction Test: 52 / 52 passed, typecheck passed;
- UI-oriented test: 90 / 90 passed; Contracts typecheck passed;
- `pnpm --filter @pixcode/cli build`, `pnpm lint`, modified file format check, Feature Graph YAML resolution and `git diff --check` are passed.

Full storage access still reports three existing baseline problems that do not interfere with this Todo: two nullable port types errors in the Desktop E 2 E helper; Electron document samples and binary files that cause full storage `fmt:check` failure; Adapter's Bash process set cleanuptest cannot clear out the generations of processes that ignore TERM in the current environment. The format, type and test of the affected file have been verified separately.
