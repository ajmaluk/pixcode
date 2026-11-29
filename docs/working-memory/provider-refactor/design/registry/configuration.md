# Provider and Model configuration

> Current valid design; Provider Template switching has been incorporated into this text.

The Provider configuration consists of PixCode Built-in, Account Built-in and Personal. Three-tiered field-level overlay languages. Regularly installed by field mean maintenance members: Account Built-in update Built-in collection, Personal update Personal collection. The five input sources each pass through the strict boundary Schema verifyfield ownership and enter the common domain Overlay type; Runtime does not copy the five configuration types. PixCode Built-in and Personal provide Model Config Rules, while Account Built-in does not provide model static capability.

The design layer does not establish the concept of the Configuration Document Concept Concept. Config Map, Rules and Effective Config are field objects; JSON extras, `schemaVersion`, file names, caches and sequencing formats are all part of the Source/Repository implementation.

## Configuration source

| The source                          | Owners                        | persistence     | Main content                                                          |
| ----------------------------------- | ----------------------------- | --------------- | --------------------------------------------------------------------- |
| PixCode Built-in Provider Config    | PixCode product release       | Yes, I did.     | Account Provider Definition and Provider Template                     |
| Account Built-in Provider Config    | currentaccountconnectionstate | No, not at all. | Account Access and Dynamic Model members of Built-in account Provider |
| Personal Provider Config            | Users                         | Yes, I did.     | Custom Provider, API Key, final coverage of existing Providers        |
| PixCode Built-in Model Config Rules | PixCode product release       | Yes, I did.     | The model is static, missing Options, per-option raw-body map         |
| Personal Model Config Rules         | Users                         | Yes, I did.     | The scarcity of coverage for specific Providers/Models                |

Catalog, Preset, Provider Family, remote `builtinProviders/builtinModels` and business hardcode cannot be added as Registry Source. The valid system facts are migrated to PixCode Built-in Config/Rules; the user explicit configuration is migrated to Personal; the account connection facts are migrated to Account Built-in Config.

### Content organization in PixCode Built-in

PixCode Built-in continues physically to use a complete JSON of atoms, does not break down into multiple source files allocated at the Provider, model or rule level, nor introduces additional generating/assembling flowlines. The declaration sequence of the Provider Map and the array sequence of the Model Config Rules are part of the release content; see the specific Rule types, physical writing sequences, endpoint specification, evidence and defaultenable directory specifications for [`pixcode-builtin-provider-config.md`](./pixcode-builtin-provider-config.md). These rules are not new Rule priority or dynamic rearrangement.

Built-in Release is organized according to the following product sources:

```text
providers
├─ account providers Individual, Team, Start Plan Account Provider
└─ Off-Peak hide Account Provider

providerTemplates
├─ Z.AI API / account provider API
├─ Moonshot / MiniMax / DeepSeek
├─ Alibaba Model Studio CN / International / Xiaomi MiMo
└─ OpenAI / Anthropic / xAI
```

Off-Peak continue to keep the normal settings page and model selection apparatus invisible through `visibility=hidden`. Normal API services only release as Provider Templates; the template is not Provider, does not enter the Registry, nor does it have `providerId` or execute state. After the user created Template to create Personal Provider, the Template is only used as its official successor. The top layer of the Provider does not have `enabled`; the dynamic plan qualification of the Account Provider is written by the Account Overlay `access.entitled`, which ultimately executes the access by the qualification, configuration integrity and Model `enabled` jointly determined.

This sequence serves first to configure the configuration readability and stable default display sequence; whether the settings page will add explicitly to the grouping is a separate interaction design and cannot be reversed to change the Provider identity, Registry member or Model Rule resolution.

### PixCode Built-in Release and Activity Cache

Bundled, Remote and Environment Active Cache use the same two-tier release contract:

```ts
interface PixCodeBuiltinRelease {
  schemaVersion: 3;
  revision: number;
  config: {
    providers: Record<string, ProviderConfigObject>;
    providerTemplates: Record<
      string,
      {
        nameMap: Partial<Record<"zh-CN" | "en-US", string>>;
        config: ProviderConfigOverlayObject;
      }
    >;
    modelConfigRules: StructuredModelConfigRuleGroups;
  };
}
```

Provider Template is a domain-specific template: `nameMap` is the multilingual selection metadata of the Template itself, and `config` continue to use the official Provider Config Overlay. Template does not absorb Model Config Rules; the latter is still focused on save to keep the application order of Match, Template, Provider and Personal Rule intuitive. Template names are returned in the order of current Locale, `en-US`, `templateId`.

`config` atoms contain Account Provider Map, Provider Template Map and Model Rules; `schemaVersion` and the unisoned increment `revision` are part of the Source release shell, and do not enter the Provider Overlay. Remote is a complete replacement and cannot be cross-pinned with Bundled Provider and Rules. The same version that has been released must match the unique content, and the content rolls back and releases higher revision.

Environment in `<config-root>/provider/pixcode-builtin/<platform>/<appVersion>/<endpointKey>/active.json` savecurrent activity Release; the file is simultaneously assuming LKG. `endpointKey` is generated by the standardized PixCode controlled-side Origin determination, and Active and `refresh-control.json` must be located in the same Endpoint directory. When running, strictly parse Bundled with current Endpoint's Active, selection revision and materialise to Active. Active is a disposable cache/LKG, not a boot prerequisite: Active is missing, damaged, older, conflicts with the same revision content as Bundled, or Active directory locks, listen, read, delete, writefailure, all of which are done directly using credible Bundled ready; and rebuild Active with Bundled when it is possible to write. Bundled itself cannot allow failure to start only through the Release Schema and existing Provider/Rule Parser. The client does not add a release business integrity rule; in the future, new tasks based on the final release process will be created if release access is required.

Bundled is unchanged during the process lifecycle (upgrade to exit the old process). When the Bundled file is deleted during the process running (ENOENT), continue using the same Bundled path content as the last successful parsing of the process as the baseline and rebuild Active using the selected candidate as usual; no need to restart the process, and no need to rewrite the Bundled path (Desktop's Bundled is in read-only installation resources). Bundled is still in default if it is not valid. When the process has never succeeded in bundled and both files are unavailable, the error must be specifically caused (including missing file path), and cannot produce an empty AggregateError: the lock-in read retains both bundled and active reasons; the backread bypassing the Active boundary at least retains bundled reasons.

Active/LKG and revision are not comparable or backwards. When switching to an Endpoint without Active, Bundled is used to complete ready, and the backend refreshes the Endpoint; cutting back the old Endpoint can be replicated using its own LKG. The old undivided cache has not yet been formally released compatible and does not offer dual-read.

Personal Provider Config is a user configuration rather than a cache. When the Schema is not supported or has a single migration failure, the running time must be maintained with a readable authenticity restorebackup and then booted with a blank Personal Overlay; when a backup or rewriting failure is only possible to downgrade to a blank Overlay in memory in this round, and Personal files cannot be dragged Bundled with the Account Provider. Personal save is still running normal atoms and returns persistenceerror to the operation, so it cannot fake savesuccess. The process is viewed by async content revision routines; the process save is still instant release, and the other processes are tracked at the latest within a routines cycle, not dependent on the platform-related fileevent.

Environment's Model Selection Configured Default is just a rebuild preference. Only delete the extent to which the file lock is still in place when the JSON, Schema or version is corrupted; only temporary failure of the lock, read or Legacy importer ignores this round preference, not deletefile. Selection is then restored by the current Registry's normal fallback; Configured Default cannot block Registry,Model Selection View or Agent from starting.

## Provider Overlay

```text
PixCode Built-in Provider Config
              |
              v
overlay Account Built-in Provider Config
              |
              v
Effective Built-in Provider Config
              |
              v
 overlay Personal Provider Config
              |
              v
      Effective Provider Config
```

```ts
effectiveBuiltinProviders = pixcodeBuiltinProviders.overlay(accountBuiltinProviders);
effectiveProviders = effectiveBuiltinProviders.overlay(personalProviders);
```

The priority is `Personal > Account Built-in > PixCode Built-in`.

### The map is organized

ProviderConfigMap is an orderly map:

- The back-layer coverage retains its original location when the provider id is already available;
- Add in the back-order when the new provider id is added;
- Personal-only Providers are therefore ranked after Built-in Providers;
- Account Built-in does not change the basic order of PixCode Built-in Provider.

Account Built-in for each account Provider explicitly write `access.entitled`: entitled to `true`, un entitled to `false`; unknown state retains one at the time of the previous successful overlay, never with `entitled=false` fail-closed. The restored non-empty model set of the Start Plan account interface covers the entire `builtinModelIds`; Individual/Team does not write the field and inherits the Built-in. Start Plan is confirmed to be available but can only retain one success overlay when the model is not parsed, and the first time is disable, and cannot return to the widely used Built-in member.

Example:

```text
Built-in: [A, B, C]
Account Built-in: [A-account]
Personal: [Y, C-personal, X, A-personal]

Effective: [A-personal, B, C-personal, Y, X]
```

### Configuration object overlay principles

Config Overlay uses three modes:

```text
undefined -> This layer is not covered
Specific value    -> Cover the front layer
null      -> Clearly clear the front layers
```

The basic unit of overlay is not an arbitrary leaf of a JavaScript object, but a configuration item that the product explicitly exposes to the user:

- If a field is presented to the user as a complete configuration object, the user can see the complete inheritance value and the total modification, then Personal replaces the entire sublayer value once the field is explicitly provided; arrays, maps and objects do not merge in a veiled manner;
- If a nested object exposes multiple sheets as separate configuration items, the overlay is done according to the individual sheets. For example, `input_format.support_image` and `support_video` are two independent switches;
- `undefined` represents continuous inheritance, with specific values representing explicit substitution, allowing the cleared field to be explicitly cleared using `null`;
- The settings page shows the full inheritance value is not the same as generating Personal coverage. The complete replacement value is only materialised when the user actually modifies the configuration item; restoredefault deletes Personal field, and re-inherits the latest Built-in/Account Built-in value;
- The UI actively opens a configuration item, which only determines the interaction of the product, not the expression capability of the Config Schema. settings page hide, a field that only reads or does not provide editentry points, does not become a disabled field for Personal Schema; user manual configuration changes are still handled by general overlay, structural validation and integrity validation;
- If a member of a set is owned by multiple layers and upstream new, delete, and rearrange exists in sync with user intent, it cannot be modeled as a complete overlay field. The data structure must be broken down by ownership and defined separately by combinations, conflicts, upstream changes and deletesemantics.

Thus, `api.headers`, `reasoningLevel.values`, etc. are continuous integers when used as a complete configuration item; `type/values/max/map` in Option Spec is the exposed sheets, respectively, by sheet overlay. The Provider model membership is split into two fields because Built-in and Personal members have different members.

Personal Config is always scarce, and Effective View should not be reversed and Personal is contaminated.

### The following is the list of the countries of the European Union: `builtinModelIds` `modelIds`

Provider Model members are divided by ownership:

```text
PixCode Built-in builtinModelIds
└─ PixCode Members of the online configuration declaration

Account Built-in builtinModelIdsWhen there is
└─ The current account interface returns dynamic members, overall replacement PixCode Built-in

Personal modelIds
└─ Members added, deleted and sorted by users themselves
```

Effective Provider also retains `builtinModelIds` and `modelIds`. The former maintains Account Built-in in regular packages, the latter maintains Personal Settings; the two no longer compete for a `models[]`. This is not a Source field permission system. Resolver generates the source model inventory, in normal order, built-in before, personal after.

The two fieldcontinue follow the Config Overlay triode: `undefined` uncovered, `null` explicitly clear-root source set, array providing members and order. When Resolver generates Inventory, the final missing or `null` set is unified into `[]`; the empty set is a legitimate member fact and not a Provider integrity error. Single-set repeat ID and dual-set identification are both isolated as Model member problems, which cannot invalidate the entire Provider; Account/Resolver cannot be silently overridden. Model ID removes the end-space and uses a string of sensitive strings to write the size as an identity.

The same ID is used to create a Built-in-wins when two fields appear simultaneously, only forming a Built-in member; the single set keeps the first appearance repeatedly. The latter is read-to-read, defaulted to default when normal settings prohibit writing and saved to the next relevant provider. The system does not create conflict DTOs, suspended identities or a second model of the same name. When enabled, integrity and Provider visibility are satisfied, the Built-in model enters Selection.

The account returned `builtinModelIds` is not a client-in-abuse authorization white list. Personal can still add other IDs through `modelIds`, which is the final authorization of the actual request. Full members, conflicts and activation semantics see [`model-membership-and-enablement.md`](./model-membership-and-enablement.md).

## Account Built-in Provider Config

The input to the AccountProviderService must be a PixCode Built-in Provider Config, rather than a set of Personal that has been superimposed. It only deals with the Built-in declaration account provider:

- `access.entitled` of Start, Individual or Team Built-in Provider only, which matches current structured connectionsettings;
- The rights-of-interest interface can cover the `builtinModelIds` when it does return to the model set;
- No context, max output, input output, reasoning or other model static capability;
- Not read, restrict or rewrite Personal-only Provider;
- It does not cover `access`, nor does it save product, organization, project, account identity, token, runtime key, JWT or one-time security validation header.

Account Built-in Provider Config is an atomic snapshot of the same account and connection resolution. Resolve the entire release when successful; retain the entire Snapshot when any external failure depends, do not mix multiple resolving alternations, or achieve the local last-known-good according to Family or Provider. The accountstatemodel and plan topology continue to evolve and cannot change this limit of atomic release.

## ProviderConfig

targetfield:

```ts
interface ProviderConfigInput {
  templateId?: string | null;
  group?: "standard-personal" | "zai-family" | "account-provider-family" | null;
  label?: string | null;
  logo?: { type: "builtin"; key: string } | null;
  visibility?: "visible" | "hidden" | null;
  access?: ProviderAccessConfig | null;
  api?: ProviderApiConfig | null;
  builtinModelIds?: readonly string[] | null;
  modelIds?: readonly string[] | null;
}
```

`logo` is the display configuration of the final Provider. Template provides default Logo in `config` internally, Account Provider provides Logo in its own Built-in Config, Personal Overlay can be covered or removed with `null`. `builtin` key is an open string: the key is returned to the generic icon only when the client does not recognize the remote new release, without affecting configuration resolution, completeness or execution; unknown `type` is still rejected by current Schema. The packing resource can provide a light/dark file with the same key as the theme, but the theme branch does not enter the Provider Config.

`group` is the product organization fact of Concrete Provider, not the temporary whitelist deduction by Host, Renderer or Provider ID. Account Provider Root Declaration uses `zai-family` or `account-provider-family`; Template create with a fully custom Personal Provider using `standard-personal`. `templateId` only refers to the official template baseline, not the template as a Provider. In the full Effective Provider, Registry Config and Settings DTO that Resolver gets, `group` must be complete. Provider does not reserve `builtin` boolean or top layer `enabled`.

This is a complete set of common fields. PixCode Built-in maintains the normal code for `builtinModelIds` and Account Built-in, Personal maintains the normal code for `modelIds`, and Effective Provider maintains both. Source boundaries use their strict Schema reject overriding fields; they are still used to re-use common Provider Config/Overlay after entering the domain, without creating five Runtime types.

`visibility` is missing as `visible`, which controls the user Settings/Selection Facade only. Whether the Provider enters the executable Registry is determined by the integrity of the configuration and Access fact: the hidden Provider can still be executed accurately by internal capability, and the visible Provider may also display problems only in Settings due to lack of accessmaterials.

### API

```ts
interface ProviderApiConfig {
  type?: "anthropic-messages" | "openai-chat-completions" | "openai-responses" | null;
  baseURL?: string | null;
  headers?: Readonly<Record<string, string>> | null;
}
```

`api.type` describes the public protocol; `baseURL` is the Provider's static requestentry point in the current Environment; `headers` is the static Header. Endpoint cannot be inferred by Model ID, nor can it be placed in a normal Turn Runtime Provider snapshot.

### Access

```ts
type ProviderAccessConfig =
  | {
      type: "api-key";
      apiKey?: string | null;
      apiKeyManagementUrl?: string | null;
    }
  | {
      type: "account";
      accountType: "pixcode" | "account-provider";
      mode: "start-plan" | "individual-coding-plan" | "team-coding-plan" | "off-peak";
    };
```

`access.type` describes a class source of accessmaterials, and `api.type` is interchanging. `account.mode` is a limited selection of smart spectrum account products: Access to official versionrequest security validation and Off-Peak protocol are both assigned by Mode. Examples of Z.AI API and account provider API Template create use common `api-key` Access, do not enter V 4, nor create all of the Access fildable pseudo-general fields. Dynamic security validationmaterials, Off-Peak Ticket and remote rollout nonpersistence into Config. For the full implementation of the boundary see [`request-compatibility-and-access-protocols.md`](./request-compatibility-and-access-protocols.md).

#### Api-key

Config Direct Management calls for static accessmaterials required by the model API; the current formal field is the API Key. Effective Config Is incomplete when `apiKey` is missing; Settings can be displayed and fixed, but the Provider does not enter the Registry. It is interacting with `api.type`: `access.type` describes the source of accessmaterials, `api.type` describes the line protocol.

#### Account

PixCode Built-in Provider Fixed declaration `accountType + mode`; Start, Individual, and Team are independent providers. Account Connection Resolver uses these fields, structured Settings selection, current account and rights to project only the `access.entitled` and the model members that the Start interface actually returns. The built-in declaration `family + mode` is fixed when Model create.

Each request attempt is performed by the Account Request Auth Service on a static `family + mode` check current compatible connection, then from the current connection to Team scope, and to parse the JWT, Runtime Key, API Key or one-time security validation Header materials. Account identity, product organisation, project and dynamic credential are not entered into the Provider Config or Active Model.

Personal uses semantics as a general alternative to ordinary `api-key` Access; the Personal Source of the fixed `account:*` Provider does not allow writing `access`. The current account is the final authorization of the service provider to determine whether a compatible connection exists by Request Auth during the request period.

### The Principle of Credential

The exact boundary is:

> Provider Config is a model API-calling installation input that can be accessed by static accesscredential or stable credentialreference according to Access Type save; it is not a unified credential center, is not responsible for the lifecycle of all dynamic credentials, and does not assume the ultimate authorization decision of the service end.

## Visibility

```text
visible
├─ Provider Settings See you.
└─ Model Selection See you at the same time enabled/Integrity

hidden
├─ Provider Settings Not to be seen
└─ Model Selection Not to be seen
```

Visibility is a presentation/option-source configuration, not a security access. Registry keeps the full hidden Provider inside, and internal product capability can be created with an accurate ID. Hidden does not exempt Access, Endpoint, model members or Model Config from integrity.

The `executionOnly`, which has not yet been released, is also subject to visibility, Registry exclusion and integrity exemption, and M 4 is directly deleted without preserving legacy compatibleread.

## Model Config Rules

Effective Rules in the boundary definitions of the domain: Built-in to maintain release order, Personal `provider-model` to maintain internal order and unified re-set:

```ts
effectiveModelRules = ModelConfigRules.composeEffective(
  pixcodeBuiltinModelRules,
  personalModelRules,
);
```

Built-in with a common Rule structure with Personal:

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

Matching is a declaration configuration capability, not the specific model specification in business code. Rules are applied in the order; the front of the after-hit field is covered. PixCode Built-in General rule complements all model requirements, with the rules covering the differences, Personal and the precise rules covering the end.

The GLM-5.3 series currently includes `glm-5.3` and `glm-5.3-flash`. Flash must be accessed by all PixCode/account provider Provider: API Provider following existing small-scale wire ID, account plan and Off-Peak Provider following existing `GLM-*` display/line ID. It inherits the context, outputlimit, reasoning, tooling, and other complete model facts of GLM-5.3, covering only input formats for support Image and Video. The relationship must be expressed by continuous Built-in Model Rules, and runtime, adapter and UI cannot be re-established by model ID.

Model Config is the only configuration attributed to modelcapability, Options and request parameters mapping, but these facts cannot be misrepresented as only matching models with model id. A capability can be a public fact of the model itself, or it can only be established under a specific Provider, API or Endpoint access combination; the rule should be the smallest full combination of `modelMatch`, `providerMatch`, and `baseURLMatch` in the real support range selection. `apiMatch`

`baseURLMatch` is the optional matching dimension of formal Schema support, but the Built-in Rule does not require the use of a field. The stable Built-in Provider identity is able to accurately express the difference by prioritizing `providerMatch`; only when the actual difference determined by the Endpoint deployment exists under the same Provider identity and API type is used `baseURLMatch`. Whether a fact-enable URL matches a given fact must be decided by a clause, and cannot be based on the general logic of guessing the URL manufacturer, guessing model or guessing Reasoning.

`providerMatch` / `modelMatch` / `baseURLMatch` is the normal expression text used by local Rule Resolver and is a complete match for the complete Provider ID, Model ID and Effective Provider `api.baseURL` respectively. `modelMatch` fixed ASCII size write-insensitive matches; it only affects configuration resolution, not rewrite the actual Model ID sent to the Provider. If a rule does need to include matches, it must be explicitly written as `.*`; Resolver does not automatically extend each exact modelrule to contains, as short IDs such as `k3`, `glm-5` overlap with more specific models and cover capability facts in order of array error.

`providerMatch` and `apiMatch` are sizing sensitive. `baseURLMatch` also maintains a size-sensitive write, but matching targets is not the original string of user input: Resolver uses the default URL parser, standardized scheme, hostname, default port and tail slider, and matches the standardized result; path and query size are retained. The rule authors should therefore write patterns for the standardized URLs, and not cover up the size difference in the host by using the full URL to ignore the size matching.

`provider-model` can be found in Built-in or Personal Source, and is a precise declaration of a Provider/Model combination. Built-in exclusive rule by PixCode Built-in Release management; Personal exclusive rule by Settings management. `match` is responsible for making a declaration-like Rule cover a set of models, not a remote configuration matcher, nor will it trigger a specific model's exclusive branch in business code. Settings pagewrite only create structured `type="provider-model"` when a single Provider/model, not code ID as normal.

Only Personal Exclusive Rule follows Personal lifecycle: Personal Model when renamed; delete when moved; delete when deleted Provider's Personal Overlay deletes all Personal Exclusive Rule of that Provider. Built-in exclusive rules and Built-in Match Rules are not automatically rewritten or deleted by these operations. restore a field default value only deletes the corresponding sheets in the Personal exclusive Rule; deletes the entire Rule after the Rule is empty.

The solution must be read Effective Provider:

```ts
effectiveModelRules.resolve({
  providerId: effectiveProviderId,
  modelId,
  apiType: effectiveProvider.api.type,
  baseURL: effectiveProvider.api.baseURL,
});
```

Renderer, Shared, Protocol and Adapter do not use string helpers to guess what capability or Reasoning strength a model supports.

### Writing and arranging of built-in Model Rules

PixCode Built-in Rules continues to save in the same array but no longer button all model facts/all API specification/all Provider specification to be broken down into distant global segments. In addition to the complete bottom line and the truly cross-model service rule, the rules of the same model family are arranged in a sequence, allowing the maintainer to see the model's complete declaration in one place. The array after-hit rule covers the previous hit rule, so the order of the array is both readability specification and run semantics:

```text
Complete Fallback
        |
        v
GLM family
├─ family common
├─ model A
│  ├─ model common facts
│  ├─ model + API schema
│  ├─ provider + model
│  ├─ provider + model + API schema
│  └─ provider + model + API schema + EndpointWhen it is needed
└─ model B ...
        |
        v
GPT -> Claude -> Grok -> Kimi -> MiniMax -> DeepSeek -> Qwen -> MiMo
        |
        v
Cross-model Provider / Service RulesThe only way to get into a single model family is to get into a single model family.
```

The model family's stable read order follows the previous Provider product order: first GLM, then GPT, Claude, Grock, Kimi, MiniMax, DeepSeek, Qwen and MiMo; the new model family is added to the respective product locations. The GLM family shares the same common facts as the publicly available GLM model, but the difference between the account, endpoint or API Schema is expressed by narrower rules.

The following coverage levels are written in succession within each family:

| Order of the day | Typical matching                                                              | Primary Responsibilities                                                                |
| ---------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1                | Family size `modelMatch`                                                      | The same facts are shared by multiple family models and confirmed                       |
| 2                | The `modelMatch` is specifically                                              | The model's own properties, input output format, context, and option specs              |
| 3                | `modelMatch + apiMatch`                                                       | The model varies between Option Map, Replay and requestfield under the Open API Schema. |
| 4                | `providerMatch + modelMatch`                                                  | The difference in the actual deployment of a service model                              |
| 5                | `providerMatch + modelMatch + apiMatch`, to be added as needed `baseURLMatch` | The final difference between API Schema or Endpoint on the same service                 |

The API is characterized by a continuous sequence of public facts of the model, using a stable sequence: `anthropic-messages`, `openai-chat-completions`, `openai-responses`. The combination that doesn't exist doesn't write an empty rule. Provider/Service rules restricted to a family remain in the family; only rules that actually cover multiple unrelated model families are placed in the Cross-model region at the end of the array.

The following must be observed:

- The complete bottom of the box is in the first place, filling in all the required fields and providing only the default value; the family width rule is in the specific modelrule before the exact rule can be added again after it covers its width rule;
- The same matching condition retains only one Rule. When judging repetition, `modelMatch` is handled by its size-sensitive writing semantics; repetition content merges into the same configuration object, and cannot rely on the random sequence of two equivalent matches;
- General model facts and API-independent Properties are written in a specific modelrule; request dialect differences are written in adjacent API specifications; Provider,Service or Endpoint specifications cover only the difference sheets, not the entire model configuration;
- OpenAI-compatible only indicates that the basic request shape is similar, not that the extended field of `enable_thinking`, `thinking`, `reasoningEffort` and other manufacturers is the same; such parameters must be limited to the minimum set of facts supported by official services;
- The JSON array sequence has expressed the grouping and coverage relationships, without adding `group`, `section`, `name`, etc. to the sequence, and without dismantling the Built-in into multi-files or adding generating flow streams.
- Personal Rules is always added as a whole after all Built-in Rules, and continue to have end user coverage priority.

When rearranging existing Built-in Rules, it must be considered as a behavior change: a combination of `providerId/modelId/api.type/baseURL`s that actually exist in the Built-in, compared to the Effective Model Config that precedes the rearrangement. Pure rearrangements should maintain the parsing result equivalent; merge repeat rules can eliminate random overlays, but any configuration value changes must be treated as independent, clear fact corrections. This is an equivalent check for current configuration rearrangements, not a commit-by-leaf historyymigration audit.

### The source of the facts and the old realization of the closure

The first step in the process of building a built-in is to verify the following priorities:

```text
PixCode Products/Account service agreement
        >
Manufacturers Models API The real-time success response
        >
Manufacturer current official API With the Model Documentation
        >
current AI SDK Official contract + The actual request body
        >
Requests for recoverable services
        >
The old configurationCatalog,Preset and hardcode
```

The old implementation was only used for the fact that discovery might be missing, and was not automatically the correct answer to the new configuration. There is no requirement for a commit-by-leaf heavy migration audit sheet; however, any non-obvious Reasoning, compatible switches or Provider specification must be interpreted by official contracts, product service facts or replicable requests. After confirm is accepted by Built-in Config, the old business hardcode must be deleted and cannot be continued as the second fact source underlying.

The scope of the Models API is determined by the actual field: the ID set can prove the members of the current accessmaterials; only the capability, context or output limit that the interface explicitly returns can prove the corresponding model fact. Document example responses are not real-time directories, services accept requests but ignore content is not proof of capability. Models API is used for release validation and difference reporting, not directly involved in Runtime Overlay; formal static facts are still only entered into Resolver from the existing Built-in, Account and Personal layers.

### OpenAI Responses Reasoning

The general option for OpenAI Responses is still `Model.options.reasoningLevel`, the specific ranking is mapped by the corresponding Model Rule's `optionSpecs.reasoningLevel.map` as the original request object `reasoning.effort`. Built-in cannot directly copy the volume of OpenAI Chat, third-party OpenAI-compatible services to Answers: For example, if the product is mapped to `max` of the general level `xhigh` of OpenAI, it must be according to the effort set declaration of the specific modelcurrentsupport.

OpenAI/Anthropic Provider must simultaneously complement its model with API-independent Facts, API-specific Option Map and request body contract test when joining Built-in. The test should look at the final HTTP request body, and not just assert the internal SDK parameters. For a reasoning model that is not recognized by the Custom Base URL or SDK, the protocol variation must enter a narrower Model Config Rule, rather than a Runtime universal guessing rule.

## ModelConfig

```ts
interface ModelConfig {
  enabled?: boolean | null;
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
}
```

`modelId` comes from the Provider's source-aware Model Inventory and is not replicated in ModelConfig. `enabled` is an executive access blocker that is not part of the API Properties and does not express service-end authorization or membership relationships. The model no longer has independent visibility; user visibility is uniquely expressed by the Provider visibility and Selection View of whether the model is executable. The rest of the ModelConfig field describes model properties in public contracts, user-selectable options, and a mapping of each option to the original request body of the target API.

The Built-in General Rule must match the full `enabled=true` default value, specifically the Built-in Rule can be used to eliminate or not recommend continuing to use the model declaration `enabled=false`. The Personal Exclusive Rule can be left behind to cover the leaf; write `enabled=true` when normal new Personal Model is used.

Model Config does not include a General Compatibility Container. History reasoning unifies canonical facts and assigns them to the Adapter standard code; no real reasoning can be done on a specific model, nor can synthetic empty-thinking be substituted for tool-call. OpenAI-compatible reasoning no longer uses the independent `openai-reasoning-content` model; the old GitHub Copilot `omitMaxOutputTokens` and Snowflake `maxOutputTokensRequestField` are deleted. The official version request security validation and Off-Peak execution protocol are distributed by `account.mode` with limited listings, no longer appearing in Model Config, nor as a pseudo-general Access field. The exact boundary is [`request-compatibility-and-access-protocols.md`](./request-compatibility-and-access-protocols.md).

### Properties

```ts
interface ModelPropertiesConfig {
  contextWindow?: number | null;
  input_format?: {
    support_text?: boolean | null;
    support_image?: boolean | null;
    support_video?: boolean | null;
    support_audio?: boolean | null;
    support_pdf?: boolean | null;
  } | null;
  output_format?: {
    support_text?: boolean | null;
  } | null;
  supportsToolCall?: boolean | null;
  supportsJsonSchemaOutput?: boolean | null;
  supportsNativeWebSearch?: boolean | null;
  supportsMidConversationSystem?: boolean | null;
}
```

Rule can be omitted or overwritten in a few steps. Effective Model Config must be fully `input_format` and `output_format`; Runtime, Adapter, Compact, Memory, Subagent and UI must read the same field without creating a derived capability map. The following is a list of the most commonly used names in the United States. [`../model/input-output-format.md`](../model/input-output-format.md)

### Option Specs

Option Specs declaration can be configuration objects' candidate sequences, hard limits, and request maps, such as:

```ts
interface ModelOptionSpecsConfig {
  reasoningLevel?: {
    type?: "enum" | null;
    // The first is the minimum open level, and the second is the minimum open level.
    values?: readonly string[] | null;
    map?: string | null;
  } | null;
  maxOutputTokens?: {
    type?: "limit" | null;
    max?: number | null;
    map?: string | null;
  } | null;
}
```

Core only understands the general `reasoningLevel` and `maxOutputTokens`, not the Provider language field. `reasoningLevel.values` is the order list from lowest to highest. The default default selection is to take the last item at the Host Selection boundary; explicitly use the minimum file to call the explicit selection first item. The level name cannot be used to infer whether the Provider supports Close Reasoning.

`map` for each Option uses the limited CEL read with the final variable of the same name for the respective Option: Reasoning Map read `reasoningLevel`, Max Output Map read `maxOutputTokens`, and return RFC 7396 JSON Merge Patch Object. ModelFactory create Active Model when compiling Map; Adapter applies Patch to the final JSON Body that has been sequentially programmed in the AI SDK, and then enters dynamic authentication and signature. Specific wire fields such as `reasoning_effort`, `thinking.type`, `max_tokens` exist only in Map results, do not enter the Core, nor are they passed through independent `reasoningMapping` or AI SDK Provider Options. The full agreement is [`../model/model-option-map.md`](../model/model-option-map.md).

All old code with Reasoning intensity identified by model should be removed. The difference in effect is in PixCode Built-in Model Config Rules.

## The validation of the complete

The Schema validationfield format and unknown field;Registry complete type createentry point returns the final result after check overlay and expresses the result as `{ ok: true, config } | { ok: false, issues }`. Resolver repeatedly generates a Settings diagnosis or Registry Value; failure candidate does not enter the Registry, and the successresult no longer contains a rare Rule optional mandatory field in static type. The `issues.length === 0` can't be filtered and continue to assert the same rare Config type.

The rare `ProviderConfig`, `ModelConfig` continue as the Overlay input; the Registry uses `RegistryProviderConfig`, `RegistryModelConfig` to express verified facts. The full createentry point only compresses the static type of Effective Config, without adding persistence Config Source, Runtime DTO or second configuration authority.

```ts
interface RegistryProviderConfig extends ProviderConfig {
  readonly access: CompleteProviderAccessConfig;
  readonly api: CompleteProviderApiConfig;
}

interface RegistryModelConfig extends ModelConfig {
  readonly enabled: boolean;
  readonly properties: RegistryModelProperties;
  readonly optionSpecs: RegistryModelOptionSpecs;
}
```

The complete type must also provide a sequencing contract to return the complete object type. Not only can `extends ModelConfig` be used to tighten the properties, but continue to inherit back the rare `ModelConfigObject`'s `toJSON()`, otherwise the Selection/Protocol will see the optional Properties again. Implementation can either allow the complete type to cover the sequencing back to the type, or provide the only `toRegistryJSON()`; another DTO cannot be replicated and maintained.

The following is a list of the most common types of data breaches:

- `access.type` and the corresponding static field;
- `api.type`;
- `api.baseURL`;
- Resolver generates a legitimate, orderly Model Inventory; replications are unified according to the Built-in-wins/Reserving first rule.

Model of the minimum integrity:

- The following is a list of the most commonly used methods of measuring the number of people who have a disability: `enabled`
- The following is a list of the properties:
- The full input/output format;
- Full max output Option Spec (including max positive integers and a map of the compilable and returnable Object Patch);
- Level Option Spec; values are non-empty, no-empty, no-repeat and can be compiled from low to high ranking, map; client does not guess semantics by name;
- All positive integers and enumeration values are legal.

Runtime, Adapter and Telemetry must not scan the names `disabled`, `off`, `nothink`, `none` to guess switching semantics. Map only reads the final value of the current Option; it does not accept any other Option, context, Provider, Model or credential. Settings Resolution allows you to keep disabled, incomplete and member issues. Registry release enabled, complete model; cross-set renamed release Built-in identity, single-set retention repeatedly for the first time. Model has no hidden state. After the Registry, consumers cannot re-check or refine the Properties, Option Specs and Provider execution fields.

In the final design, the enabled `account` must have a complete `family + mode`; Team scope is not statically complete. When account dynamics materials are missing, the adapter must be in front of the network failure.

Personal Config does not require its own completeness, and can be inherited from Built-in; Settings Preview and Registry are both checked after Overlay. Hidden Provider uses the same integrity rule.

## Settings and rare save

Settings read at the same time:

```text
Personal explicit value
Effective inherited value
validation issues
```

The input box's real value is only expressed in the Personal display field; the Effective Built-in value can be used as a placeholder. When a complete set or object is exposed as a configuration item, the UI can display its full inheritance value, but only after the user has actually modified the modified full value of the write Personal. The user input is exactly the same as the Built-in default value, but still save to the explicit Personal; the restoredefault is done by delete Personal field.

The model format edit directly maintains the `input_format/output_format` embed. Text locked, Image/Video editable, PDF/Audio hide but kept as it was; save generates a thinly veiled Personal Rule.

Settings interact and rearrange see [`settings.md`](./settings.md).

## Source and physical storage

In the Service domain, the user consumes only ordinary Config Snapshots, without perceiving files, databases or remote services:

```text
PixCode Built-in Config Source ─┐
Personal Config Repository ───┼─> ProviderConfigService
                              └─> ProviderRegistry

Account Built-in Config Source ───> ProviderRegistry
```

The built-in releasefile is uniquely named `config/provider/pixcode-builtin.json`. Desktop, CLI/TUI, test and SEA are respectively explicitly injected with accessible Source paths or ordinary objects, and `@pixcode/provider` does not readfile. The Provider Config chain does not retain `official.json`, old environment variables or old protocolfield compatible; for atomic switching plans see [`../../steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md`](../../steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md).

Personal Config uses the `.pixcode/v2/provider_config.json` of the current environment to physically isolate the configuration file from other integrated configuration files. Repository provides read, change notification and atoms `update()`; file locks, atomic writing, retry and content-revision queries are part of the Repository implementation.

## The old configuration migration

The old `config.json` was released only when the new targetfile was missing, and was executed by the Host/Standalone combination Root in Repository Lock:

```text
legacy config + current Built-in baseline
                  |
                  v
     project explicitly represented facts
                  |
                  v
       sparse Personal Config + Built-in Rules
                  |
                  v
             validate -> atomic create
```

Custom Providers without built-in baselines enter Personal as a whole; Providers with baselines only save differences. Dynamic account credential, Runtime Snapshot, Catalog enrichment and old hardcode are not involved in migration. The old Independent Provider Store and its Coding Plan Key are no longer read. The old file does not have a clear Model Property, does not write Personal Override, and is provided by default by the Built-in General Rule; Importer does not add `COMPATIBILITY_*`, nor does it match Catalog, modelId, Provider type or Endpoint guesses. Complete validation failure after solving the failure or overlay does not modify the original file.

Standalone CLI uses `~/.pixcode/cli/config.json` for compatible evaluation, while retaining the outputlimit of the custommodel when first imported: select the finite positive integer `maxOutputTokens` at the top of the model layer by `limit.output` → `options.max_tokens` → [Todo161](../../steps/todo-161-cli-legacy-output-token-migration.md), and write the `optionSpecs.maxOutputTokens.max` of the Personal Model Rule accurately. Only output, no context, and createrule; no default value is written when missing, and the map is still inherited from the formal configuration rule. The original parser was unchanged for rejecting the illegal manifest field. This exception applies only to first CLI import, without changing the context-only migration of the Desktop; there is no formal Personal file relocation, and modifying the old file will not cover the new configuration. The following is a list of the most commonly used methods of measuring the performance of a computer. `extra_body`

The Legacy Importor is a transition release facility. The mandatory upgrade window is over and the minimum support version/upgrade chain has ensured that users have been deleted after imported versions or after the product has been explicitly reconfigured by users of earlier versions, delete importer, old parser, catalog dependencies, migration special constants and tests. The `schemaVersion` migration, which is the official config neighbor, is still retained and is not part of this retired chain.

Current branch has not released the Provider Config Schema, which is directly modified to the final structure, without creating an internal version history of `models[]`, without adding adjacent schema migration, or an intermediate format in dual-reading development. Only after the official release of the format changes have added adjacent migration.

## Provider and model alignment

The settings page only allows to drag Personal-only Provider. Built-in/Account Built-in Provider keeps Built-in order; Personal does not change the location of their coverage. The model drag only rearranges `modelIds`; `builtinModelIds` maintains the management order of the PixCode/Account Built-in. The model does not drag the priority order of the Model Config Rules.

## Invariant

- The domain layer has no intermediate concept of the Config Document layer.
- The Provider Overlay is PixCode Built-in -> Account Built-in -> Personal.
- Account Built-in only works with PixCode Built-in account Provider.
- Model Rules is built-in + Personal and acts as an Effective Provider.
- Sparse Rule only exists before Overlay; Registry only releases `requireComplete` success after statically complete Config.
- Complete exposed individual configuration items are integral substitutes; collections with multiple layers of members must disassemble data structures and define combinatorial semantics.
- Personal Schema does not add a write-off rule according to UI visibility or field source, and manual configuration only accepts general structure/completeness validation and request period failure.
- In the regular installation, Built-in/Account Built-in maintains `builtinModelIds`, Personal maintains `modelIds`; this is not a Source field permission system, and the renaming is still a clear conflict.
- Visibility controls only user view.
- Access is interacting with API type.
- API Key can be saved in Personal Config; account and call-level dynamic credential cannot be entered in Config.
- Account Connection generates current accounts, goods and Team scope; `account` Access only fixes the required `family + mode`, and verifies the current connection's compatibility during the request period.
- Hidden Provider does not receive a complete or authentication exemption.
- Modelcapability and Reasoning are based on Model Config Rules, not on the specific model hardcode.
- Legacy importer only migrates the old facts, does not guess the capability, and deletes the entire after the end of the upgrade compliant window; normal version migration is retained.
