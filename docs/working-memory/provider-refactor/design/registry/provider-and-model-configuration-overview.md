# Provider and Model configuration systems

> State: Current decision review; not replacing precise field agreements in the design of the topics
>
> Recently updated: 2026-09-01

This article provides a complete narrative of the product and field decisions that PixCode Provider and Model configuration systems have already confirmed. It only answers what a hashing system is, where the facts belong, how the hashing ends up, and does not describe how the old code migrates, nor does it save the implementation steps.

## 1. What the system will ultimately do

Provider and Model configuration serve the same goal: to help users encapsulate a single model API call.

```text
Provider Config path                         Model Config path
====================                       =================

PixCode Built-in Provider Templates          PixCode Built-in Model Config Rules
        + Account Providers                             |
              |                                         +
              v                            Personal Model Config Rules
Account Built-in Provider Config                        |
              |                                         v
              v                            Effective Model Config Rules
    Personal Provider Config                            |
              |                                         |
              v                                         |
    Effective Provider Config                           |
    ├─ identity / template / group                     |
    ├─ API schema / Endpoint                           |
    ├─ Access                                           |
    ├─ visibility                                       |
    ├─ Built-in / Personal model members                |
    └─ model order                                      |
              |                                         |
              +-------------------+---------------------+
                                  |
                                  | providerId / modelId /
                                  | api.type / baseURL
                                  v
                       Effective Model Config
                       ├─ enabled
                       ├─ properties
                       ├─ optionSpecs
                       │  └─ per-option raw-body map
                       └─ Request for coding facts
                                  |
                                  v
                    Provider / Model The validation of the complete
                                  |
                                  v
                         Provider Registry
                                  |
                                  | ModelSelection
                                  v
                            ModelFactory
                                  |
                                  v
                           Model -> Adapter -> API
```

The left path answers the following questions: what providers are present in the current environment, what models each provider has, how access services are created; the right path answers the following questions: what capabilities a model has, what parameters can be selected, how these parameters are mapped to the target API. The two paths only converge when the final model is analyzed, without being mutually exclusive.

The accessmaterials needed to call eventually may come directly from Config or may be obtained during the request period. The Provider Config type of account is unmanaged and credential; the account connection and request authentication services provide materials during the execution period, while the end-user is responsible for final authorization. A typical API Provider can save the API Key directly in Personal Config.

## 2. Five configuration inputs are provided

The system has only five configuration input sources:

| The source                          | Meaning                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| PixCode Built-in Provider Config    | Account Provider for the PixCode release, and a replicable Provider Template     |
| Account Built-in Provider Config    | Currentaccount further restrictions on Built-in account providers                |
| Personal Provider Config            | Provider created by the user, and the end-user coverage of the existing Provider |
| PixCode Built-in Model Config Rules | Model static facts and API mapping of PixCode release                            |
| Personal Model Config Rules         | User back coverage of the model's rare background facts                          |

Each source has its own strict input Schema. The five schemas are responsible for limiting what type of source the server can write, but after field analysis, they still use the common Provider Config, Model Config and Overlay languages; no five runtime types are established.

The Provider Overlay sequence is fixed to:

```text
Provider Template? -> PixCode Built-in Account Provider? -> Account Overlay? -> Personal
                                                                      |
                                                                      v
                                                       Effective Provider Config
```

The first is that the user can always access the personal. The Account's sole responsibility is to further restrict the Provider associated with the PixCode Built-in account, not to read, modify or restrict Personal-only Providers.

The relationship between Model Rules is not a three-layer Provider Overlay, but a spelling of two ordered arrays:

```text
PixCode Built-in Model Config Rules
                  +
Personal Model Config Rules
                  |
                  v
Effective Model Config Rules
```

The following is a list of the most commonly used personal rules. Each Rule only covers the configuration item it explicitly provides; Rule is not responsible for createmodel members.

Overlay is a natural, reusable set of configuration synthesis semantics and mechanisms: it specifies how to inherit, cover and clear the same configuration slots between multi-layer inputs. The Provider/Model domain uses this mechanism to implement its own domain semantics and to self-defines configuration spaces, member constitutions, default states and lifecycle operations. Overlay is not a universal abstraction that can naturally express all business semantics; configuration structures must follow a field model and cannot be shaped in reverse by overlay's existing capability to shape product semantics.

## 3. Built-in has the exact meaning

`Built-in` only states that the Provider or Model member is provided by PixCode built-in, not:

- The following is a list of the most commonly used names in the Philippines:
- The first is the access permission.
- The first is the configuration credential.
- defaultenable;
- It must appear in the model selector.

The Provider Template is not a Provider, nor is there a `providerId`, `group`, or an executive state or Registry identity. It only provides a replicable built-in inheritance base when creating Personal Provider. Template uses domain-specific overlay save itself `nameMap` with internal overlay `config`; Model Config Rules continue to be centrally maintained, not to enter the overlay. The real provider is the account built-in provider and the personal provider. Account Provider uses the explicit `group` to express Family; ordinary Personal Provider uses `standard-personal`.

The result is a small input and a complete result:

```text
Provider Template
└─ I'm going to templateId For the key; not declaration groupIt's not even in. Registry

Account Built-in Provider The root declaration
└─ group = zai-family | account-provider-family

Personal Provider The root declaration
├─ group = standard-personal
└─ templateId? The option Built-in Template Baseline

Account / There are Provider of Personal Overlay
└─ Not provided groupAnd they have no right to change it.

Effective Provider / Registry / Settings DTO
└─ group It must be the full value
```

So the Provider no longer saves the additional `builtin` boolean, and there is no `standard-builtin` Concrete Provider. Settings View directly returns the correct `templateConfig?`, `effectiveBuiltinConfig?`, `personalConfig?` and `effectiveConfig`, without identifying the source or grouping guess. The built-in source of the Model is not written in the Model Rule; the Host generates the derivative source for display and operation based on the member from `builtinModelIds` or `modelIds`. Built-in only forms a Built-in member when it is shared with Personal and ID.

## 4. Provider Config is responsible for what

Provider Config is responsible for the Provider-side installation of the model API:

```text
Provider Config
├─ providerId / templateId? / group / label / logo
├─ visibility
├─ api.type / baseURL / static headers
├─ access
├─ builtinModelIds
├─ modelIds
└─ modelOrder
```

`visibility=hidden` only hid ordinary Settings and Selection; the configuration is complete and enabled by the hidden Provider, which can still be used accurately by internal products through the ordinary Registry and ModelFactory. The system does not save Provider `selectable`.

The top layer of the Provider does not have `enabled`. Once a Personal Provider is created, its definition remains fixed in Settings; it can continue to edit when the configuration is incomplete, but will not enter the executable Registry. Account Provider fixed access to the corresponding Family, account qualification is expressed only by `account access.entitled`. The execution switches of the Model are still expressed by the Model Config `enabled`.

## 5. Model members, enabled and ordered

The three model arrays in the Provider each have one meaning:

```text
builtinModelIds
└─ PixCode Built-in Or Account Built-in Members of the management

modelIds
└─ The user management Personal Members

modelOrder
└─ Full display order after user sorting
```

The members are from `builtinModelIds + modelIds` only. `modelOrder` cannot create or enable members; Model Config Rule cannot create members.

Built-in is preferred when it is identified with a Personal member. The first occurrence of repeated IDs within a single array is retained. When read, the certainty ignores the repeat after item, and does not create a conflict object; the normal settings page prohibits users from writing repeats, and the next time save the relevant Provider array is manually standardized.

Modelenable is a member of Model Config's `enabled`. Built-in General Rules provide a complete default value; specific Built-in Rules can set the default of the old model to `false` that is eliminated or not recommended to continue using; Personal exclusive Rules are listed after Built-in Rules and can only cover the `enabled` leaf of a particular Provider/Model. The default model is still in Settings and retains its own configuration and sequencing, but cannot execute tests, fallbacks or precise create.

The model basic order is unified:

```text
Not found modelOrder In the middle Built-in
                +
modelOrder Members still active
                +
Not found modelOrder In the middle Personal
```

The normal settings page will update `modelIds` in the same atomic save, complete `modelOrder`, and create the Personal Exclusive Rule for the model, specifying the write `enabled=true`. Therefore, the Personal file is not sorted by default, and only deals with user-manual, incomplete or bypassed configurations of normal settings pagewriting; normal newmodel does not fall into the third paragraph. The user also savescurrent full order of all valid members when dragging, and cleanup stale/duplicate ID.

Provider order uses the Personal top layer `providerOrder`, no longer using the Provider Map inserts to express user order. PixCode/account provider Account Family continue as a fixed product area, not participating in the ordinary Provider drag; all Personal Providers uniquely participate in the ordinary ranking. When creating a template instance or a fully custom Provider, the current complete ordinary Provider should be written in the order `providerOrder`; the unordered end sections are unified only by the determination of external handwriting or exceptioninput.

## 6. Enabled, Executable and Selectable

The three words belong to different levels:

```text
Enabled
└─ Effective Model Config.enabled

Executable
└─ currenttarget Host Members are enabled and complete after analysis. Registry result

Selectable
└─ Executable The results were filtered through the visibility of the average user. Selection View
```

The collective relationship is:

```text
Selectable Models
    ⊆
Executable Models
    ⊆
Enabled Models ⊆ Provider Model Members
```

`executable` and `selectable` are not Config fields. Enter Registry as executable; enter Model Selection View as selectable. Settings can return derivative states and specific issues to show problems, but cannot reset them to the facts.

Provider does not need to be independently selectable. Whether a Provider appears in the Model Selection interface depends only on whether it is visible and has at least one selectable Model.

## 7. What are the Model Config Rules

Model Config is only responsible for the fact that the model or model/API combination:

```text
Model Config
├─ enabled
├─ properties
│  ├─ contextWindow
│  ├─ input_format / output_format
│  ├─ supportsToolCall
│  ├─ supportsJsonSchemaOutput
│  ├─ supportsNativeWebSearch
│  └─ supportsMidConversationSystem
├─ optionSpecs
│  ├─ reasoningLevel.values/map
│  └─ maxOutputTokens.max/map
├─ requiresMfjsToolSchema
└─ Confirm the narrow compatible fact that the request code is indeed valid
```

The RFC 7396 Patch of the original JSON Request Body directly generates the target API for each Option; independent `reasoningMapping`, AI SDK Provider Options mapping and max-output field replication authority are not available. The exact match is [`../model/model-option-map.md`](../model/model-option-map.md). `map`

Model Config does not include model `visibility`, Provider Access, credential, membership or ranking. The model does not have a second set of visibility; the general user will see the model by selection view, which is formed by the Provider visibility and Model enabled.

The Personal Rules are divided into two categories:

```ts
type ModelConfigRule =
  | {
      type: "provider-model";
      providerId: string;
      modelId: string;
      config: ModelConfig;
    }
  | {
      type: "match";
      providerMatch?: string;
      modelMatch: string;
      apiMatch?: string;
      baseURLMatch?: string;
      config: ModelConfig;
    };
```

Effective Combination is fixed to `PixCode Built-in Rules + Personal provider-model Rules`. Personal only allows accurate `providerId + modelId` coverage; the settings page cannot generate a universal match rule by rewriting JSON physical layout.

Both the built-in and the Personal Rule Source can be used with `type="provider-model"`: it expresses the fact that it belongs only to a specific Provider/Model combination. Built-in exclusive rule by PixCode Built-in Release management, not affected by settings page lifecycle operation; Personal exclusive rule by settings page management, Personal Model renaming when moving, delete when deleting, and delete when deleting Provider Personal Overlay.

Only Built-in Source can use `type="match"` to express a set of targets. Personal does not save, does not read the universal Match Rule; exclusive Rule uses structured IDs, does not require the conversion of IDs into the normal, nor does it use the easily misunderstood `exclusive=true` tag.

The rule can be used based on the actual facts of `modelMatch`, `providerMatch`, `apiMatch` and `baseURLMatch` as desired. This is not the same as a hard-coding model in business code: matching and configuration values are built-in/personal rules, adapter and runtime only read the final result.

The built-in rules are organized in a stable order, as defined by the publisher of the releasefile, rather than as a dynamic priority when running: after the complete maintenance of the database, the model match, model + API match, model + API + endpoint match, the established provider-scoped match and a small number of provider-model exact rules for all members are placed in succession in the same model family. `modelMatch` matches the full Model ID to ASCII-sized non-sensitive normal matches; other matches match according to their respective contracts. The rule is still applied only in order of physical array, with the after-hit covering the beforehit. The full maintenance specification is [`pixcode-builtin-provider-config.md`](./pixcode-builtin-provider-config.md).

## 8. Modelinputputput format

Config, Registry, Model, Runtime, Adapter and the protocol use the same real structure:

```ts
properties: {
  input_format: {
    support_text: boolean;
    support_image: boolean;
    support_video: boolean;
    support_audio: boolean;
    support_pdf: boolean;
  }
  output_format: {
    support_text: boolean;
  }
}
```

It does not establish a flat-packed capability DTO, nor derive another media fact from the modelId, Provider type or Session default model. PDF continue to participate in real requestcheck and existing coding chains; Audio current exists only as a complete static fact. The settings page only shows locked Text and editable Image/Video/PDF, and the hidden Audio must be preserved as it was when editing other fields.

## 9. Provider Access is request compatible

`access.type` describes how accessmaterials are obtained, and `api.type` describes which open protocol the request uses; both are being transferred. The IP protocol uses a limited access mode:

```text
account/start-plan
└─ The official security validation of the version access

account/individual-coding-plan | team-coding-plan
└─ PixCode V4 transport request proof of access; not spread to the general public api-key Provider

account/off-peak
└─ Off-Peak Line upTicket The point of retryprotocolentry
```

These fields are not Model capabilities. Dynamic security validationmaterials, Runtime Key, JWT, Off-Peak Ticket and remote rollout are not included in Config.

The compatibility decisions that have been confirmed are:

- OpenAI-compatible reasoning uses real canonical history and current SDK native coding, deleting PixCode special playback;
- GitHub Copilot `omitMaxOutputTokens` delete;
- Snowflake Cortex current does not support, delete exclusive outputfield rewriting;
- The official version request security validation and Off-Peak execution protocol are assigned by `account.mode`;
- `requiresMfjsToolSchema` remains in Model Config, open to conversion, and failure report;
- DeepSeek Anthropic synthetic empty thinking has been deleted; only true canonical reasoning is retained;
- PixCode text/tool signature that is not currently in the baseline is not accepted.

The default history recycling principle is: what the service end actually returns, and what the same model repeats completely. The adapter can project real-field without loss, but cannot produce reasoning, thinking or signature that does not exist.

## Product semantics of 10. Settings

The settings page is a personal config only owned by the edittarget environment host. Local workspace uses Local Host; remote workspace uses Remote Host. Renderer does not overlay, sort, judge sources, create fallbacks or pretend to be remote with local configuration.

The settings page provides two entry points:

```text
Added Provider
└─ From Provider Templates Selection of the middle
   └─ The current language Template The name is derived from the fact that the atomic create has the unique providerId/label of Personal Provider and enter edit

createcustomprovider
└─ Create immediately Personal-only Provider and enter edit
```

Create is an instantaneous implementation, no longer based on a temporary Provider Draft that exists only in Renderer, and no longer requiring users to click a second time on a similar page to create a second. Provider ID is never editable; Provider Name is the only independent, editable and non-size label. PixCode/account provider Family maintains the existing account product organization, not disintegrating due to the normal Provider Template lifecycle. Z.AI API and account provider API are just a typical template, unused Family connection method.

Template selection is done through the top entry point in the details area to the right, directly using the Template sequence and multilingual name of the Settings View release, not new Catalog data source. The Provider branding chart is determined only by the `logo` of Effective Provider Config; the UI resource table is responsible for only packing open Built-in key loading material, unknown key returns to the general icon and does not affect execution.

The top layer of the Provider does not have `enabled`. The definition of a Personal Provider exists to indicate that it belongs to Settings; API Key, Endpoint etc. can still be saved and edited when not yet matched, but will not enter the executable Registry. Account Provider Fixed Display on Family, `access.entitled` only expresses account rights. Settings placement consists of the same set of facts as Registry executable, but not the same conclusion.

In the UI, the deleteprovider field semantics of the deleteprovider field is an example of the delete personal provider:

```text
group = standard-personal
└─ delete it Personal Root Definition, model exclusive Rule Members of the Order

group = zai-family | account-provider-family
└─ Account Provider by Built-in release, not delete operation
```

The system never deletes the Provider Template or Account Built-in Config. Built-in Model does not display delete button; Personal Model can delete or modify ID. Both types of models are enabled/deactivated and sorted. Personal Model Config Rule only records the rare coverage after user modification, and is not responsible for granting editpermission; field edit and model member name change/delete are two separate product boundaries.

Model edit pages only maintain the rare Personal Rule. The successor/effectiveness display of text, numeric values and JSON is a placeholder, not a read-only preview, and provides a clear restoredefault array covering the entire Personal Rule of the model; the `enabled` switch in the modelist always saves the specified bullet value and does not display a single array restoredefault array. Other inherited bullet sheets use a unified control: Effective value determines the selection, explicitly Personal sheets are expressed in high-level and marginal, without adding default/modified bullet text. The Model Properties and Option values in the first edition of the product are open and allow for edit; the Option Spec Map is a hidden configuration, while the other fields are kept intact when editing. `requiresMfjsToolSchema` is placed last. The Provider Access product protocol does not enter the normal Model edit page.

When changing Personal Model ID, the corresponding Personal exact Rule must first be moved to a new ID in the preview semantics, then re-parallel the Built-in Rules using the new ID and the final Provider API/Endpoint, and finally superimpose the Personal scarcity value. This will only be done if the default value changes and the value that the user has already filled in is not covered.

## 11. Built-in release with Client Config

PixCode Built-in Provider Config and Model Config Rules are released as an atomic release, without breaking down into two remote fields that may be mismatched. Warehouse/pack configuration is the foundation of pull-out and pull-out failures; current Environment recently successfully accepted Remote Release as Active/LKG; remotesuccessresult as a whole replaces the same Built-in Source, without cross-spelling Bundled.

Each environment uses its own controls, including Endpoint, Active/LKG and Registry. Remote Host Self-selection and Refresh Remote Environment Built-in Release; Desktop Renderer does not push local release to remote execution environment.

LKG only states Last Known Good, and does not guarantee updates than the installed package. Only Schema compatible and revision above Bundled Active/LKG can be preferred; when incompatible, damaged or older, back to Bundled.

## 12. Current facts are still pending

The following issues have not yet become current design facts:

1. DeepSeek Anthropic-compatible is a true request for synthetic empty thinking; it must be answered with a true A/B request.
2. OpenRouter, OpenCode Zen, Azure, Volcano Ark and AWS Bedrock have been demolished to [`Todo 22`](../../steps/todo-22-additional-builtin-providers-and-cloud-access.md) and no longer extend the Todo 21. Google native providers and Vertex AI current are not supported.

These issues change the saving facts or support scope, and should be decided and written into precise Schema and interactive design; the rest of the implementation details cannot be reversed as alternatives to the ruling.
