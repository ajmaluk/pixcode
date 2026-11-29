# The core design of the Provider Refactor

> State: Current design This article describes only the final architecture with an invariant, non-repeated migration process. The history source and contradictory judgment see [`evidence-and-contradictions.md`](./evidence-and-contradictions.md).

## 1. Purpose

The only purpose of the Provider configuration system is to enable users to select and configure a model API and install it in a stable way into an executable model call.

It needs to answer:

- What providers and what models each provider has;
- What API Schema, Endpoint and Access Method is used by the Provider;
- What static capabilities the model has, what options it accepts, and how the logical options are mapped to protocol parameters;
- How the current account and user configuration affect the end provider;
- The provider, model and options that the submit will use will be the one that is final.
- configurationupdate, account refresh and execute the conversion, which of the following is applicable:

It is not a unified credential center, nor is it a final authorization body. API Key Provider can directly save API Key; account type Provider Config only describes static access types, login mode Token, Team Project Key, Start Plan JWT and Ticket, and other dynamic materials obtained from the account and execution period services. The model service end remains the final authentication and authorization judge for each request.

## 2. The core principles of the

### 2.1 Is a configuration fact, two paths to solve

The configuration of the Provider and Model solved different problems, respectively, and finally merged into the same model:

```text
Provider Config path                              Model Config path
====================                              =================

Provider Templates + Account Providers            PixCode Built-in Model Config Rules
                |                                                  |
                v                                                  +
      Account Provider Config                      Personal Model Config Rules
                |                                                  |
                v                                                  v
      Personal Provider Config                     Effective Model Config Rules
                |                                                  |
                v                                                  |
      Effective Provider Config                                 |
                |                                                  |
                +-----------------------+--------------------------+
                                        |
                                        | providerId / modelId /
                                        | api.type / baseUrl
                                        v
                              Effective Model Config
                                        |
                                        v
                         Integrity, enabled state and execution of eligibility judgments
                              |                       |
                              v                       v
                    Provider Settings View      Provider Registry
                                                        |
                                                        v
                                                 ModelFactory
                                                        |
                                                        v
                                                It's not going to change. Active Model
                                                        |
                                                        v
                                                    Adapter
```

Provider path determines which providers are ultimately selected, who is the member model, and how to access the API. The Model Rule path determines what capability, option and protocol mapping a model has. You can't duplicate a modelcapability fact for settings pages, time-to-peak tasks, connectiontests or some kind of adapter.

### 2.2 Overlay is a rare intention, while Effective is the result of the analysis.

The order of the providers' effectiveness is fixed as:

```ts
effectiveProviders = resolveProviderTemplates(
  pixcodeBuiltinProviderTemplates,
  pixcodeBuiltinAccountProviders.overlay(accountProviders),
  personalProviders,
);
```

- PixCode Built-in provides a static baseline of the standard Provider Template and Account Provider;
- Account only projects the dynamic constraints caused by the account connection to the plan;
- Personal is the final entry, expressing the user's explicit configuration;
- `undefined` indicates that the layer is not covered, `null` indicates that the layer is explicitly cleared, and the specific value indicates explicit coverage;
- The overlay itself may not be complete, but the Effective Config entry to the Registry must be complete.

The Model Rules are all in an orderly overlay. Builtin is in the following order:

```text
modelRules
    -> modelApiRules
    -> providerSiteRules
    -> templateModelRules
    -> builtinProviderModelRules
    -> Personal providerModelRules / manualProviderModelRules
```

`providerSiteRules` matches the site behavior according to the specific Base URL, `templateModelRules` matches the template member according to `templateId + modelId` and `enabled` by default, but they are not identical. Personal Config only allows accurate coverage of specific `providerId + modelId`, and no longer provides read or write Personal Global Match Rules. All rulescontinue maintain the order of the array writing, without introducing dynamic priority algorithms.

### The game is based on the game's gameplay. 2026-09-10

- 2026-10-14: `contextWindow` for the General Model baseline is `1000000`; `maxOutputTokens.max` for `128000`; the latter is the capabilitylimit, not the request defaultoutput length. The definite differences of known models continue to be covered, with Personal remaining in effect for the final time.
- Model/Model+API uses simple pre- and post-conversion coupling (e.g. `.*deepseek-flash.*`) in a limited maintenance set, without requiring post-conversion separators or date formats; with the reservation of a literal translation and a semantics class of models. The general family is automatically ordered when the specific variable is in front and the variable is in back, without increasing the run time. The site URL and the template/provider's exact identity rule remain unchanged.
- delete two Model rules for `[1m]` settingswindow and 128000 outputlimit for previewing other settings only. Declaration that is repeated with the new default value and does not need to be covered by a previous layer difference can be omitted; no mechanical deletion shall be allowed to cover the equivalent field of the smaller family baseline.
- Accept the production/testconfiguration synchronous source, unknown model three protocol baseline, name-for-name, inheritance of base/specific variables, Site and Personal coverage, and explicitly maintain the original value of the requeststoutput length. The history model is complete, and the protocol policy and configuration visualization tools are not included in this adjustment.
- The actual differences in the model that has been maintained still preferred to the format unification: Messages in GLM-4.6 are mapped to exclude the visual model `(?!v)`, avoiding simplification when rewriting its existing protocol baseline. History `off/nothink` restore simultaneously identifies the old/new matcher, but with the old matcher limits the restore range; the newly released backend does not therefore qualify as a history rename and does not modify the user file.

- Built-in Match is based on mainstream configuration and official capability, with official priority; not to implement backward or incomplete third-party compatibility, reducing the defaultcapability of a known model.
- The capability of a known model is supported under the corresponding API Schema, writtenemodel/model API rule, matching along the front and back screws. The default closure cannot be achieved by third party proxy access; users can close through the Personal configuration of a specific model when the proxy does not support it.
- Official priority is not the same as support for all models of the same brand: the clear support boundaries of different models, API Schema must be maintained, and one cannot grant all models with a broad-branded model capability.
- The site has proprietary behavior write `providerSiteRules`, button a specific Base URL, maintain a rule string; different domain names or endpoints do not merge with normal alternation. The same URL can have multiple declarations in a rule that have already confirmed the capability; the rules that must be broken down due to different model/API conditions are retained separately.
- The standardised equation form of the same URL (e.g. tail slider) can be dealt with in the same rule, but cannot be loosely extended to all paths or any subdomain of the entire site.
- capabilitycontinue is a unified overlay/resolver that forms the final Model properties; Runtime restore is not a way to guess capability by model name or domain name. The original capability cannot be deleted by mistake, as it can be used to cancel the original capability.

### 2.3 Builtin Provider maintained list

Daily maintenance uniformity is entered from [Built-in Provider Templates and Model Maintenance](../../../builtin-provider-maintenance/README.md); where [currentstate](../../../builtin-provider-maintenance/current-state.md) is activated by default according to the actual configuration record template, full member and default, and [Principles of scope](../../../builtin-provider-maintenance/scope.md) and [Configuration specification](../../../builtin-provider-maintenance/configuration.md) undertake continuous maintenance. The following old stock links retain the survey history and are no longer used as a real-time configuration list.

Builtin's maintenance scope is expressed in the entry point inventory, not duplicating the full Provider Config in the document; actual members see currentstate above, and the original survey basis is retained in [`History maintained list`](./builtin-provider-inventory.md). The list is as follows:

```text
provider | Type of the | templateId / providerId | Base URL | Product maintenance model
```

- The standard API entry point is `templateId`; the account entry point is `providerId`.
- The model in the table is the model actively maintained by the product; the `builtinModelIds` in the template is the corresponding fact in the configuration.
- No additional maintenance of model names, replication fields of the template or the Provider Site Catalog of the model.
- The history model that does not appear in the table in the providerdirectory does not enter the Builtin Template, nor does it perform compatiblemigration.
- The URL special rule exists only in configuration as `providerSiteRules`; it is not another provider list.

### API Schema selection principles

The same provider may offer multiple API Schemes at the same time. The official template unifies priority selection Anthropic Messages; only when the provider or specific model/endpoint does not support Anthropic, does the selection of the entry point actually support and verify the most complete of the other Schema. This judgment is based on the template's actual request evidence, not on the publicity label like OpenAI-compatible Linux. If different models on the same site must use different Schema, either disassemble the template identity, or first submit a clear API configuration design for each model; different protocol models must not be embedded in a fixed `api.type`. Schema defined by the template can still be covered by a more specific configuration in a set overlay order.

### Principles for the model list of aggregated providers

The model list of the pooling service provider can refer to the maintenance list of the upstream provider: the model that has been maintained by the upstream service provider should be included in the pooling entry point as long as the pooling site is actually provided. For example, the model ID for the current OpenRouter may be written as `openai/gpt-5.6-sol`, while the upstream model ID is `gpt-5.6-sol`; this is just a list and naming correlation for the current aggregation of the service provider, which does not mean that all aggregation servers must have a frontal axis, nor does it require that the frontal axis be removed before it is re-polished when running. The aggregation entry point still maintains its own Model/API/Site configuration, as protocols, capabilities and parametric mappings may differ after the same model is aggregated to the site.

### 2.3 Sparse and Complete must be separated

Write boundaries receive rare Config; execute boundaries only receive types that have been proven to be complete. The complete type is the type constriction of the same Config, not another DTO or a second Registry.

The model field is the only source of the complete data schema of `@pixcode/shared/model-config`; the sparse schema from the same field derivative is missing/null covering semantics. The entire type of architecture for input, JSON output and Registry uses schema derivation, and the behaviour class only retains freezing, overlay and sequencing behaviour. Completeness check repeats the schema and no longer handwrites the second field/value domain check table. Pure data schema is not a reference behaviour class, avoiding cyclical dependence between the codec and the class. Provider/API/Access is also provided by `config/provider-data-schema.ts` with a single data contract; CLI's ModelProperties/OptionSpecs type and protocol mediafield projections are also derived from the shared Model schema and are not reversely dependent on Provider behavior. The shared layer relies solely on a pure expression compiler, not including state or IO. Provider integrity only reinforces the already-executed compulsory items, not requiring all display/member fields to be compulsory, and source writing permission derived from the same schema. Personal temporarily retains the boundaries of the unfinished endpoint, and the bad address only blocks the Provider's Registry access. rule is derived from `rule-data-schema.ts` by source; data files do not have memory layer identification `type`, nor do they have any re-guessing rule levels based on the field.

```text
Sparse Config / Rules
        |
        v
      Resolver
        |
        +--> Resolved candidates + issues  -> Settings
        |
        `--> Complete executable configs   -> Registry
```

Incomplete, disable or temporarily unenforceable Provider/Model can be saved and displayed on the settings page; they cannot enter the executable Registry.

### 2.4 Identity, capability, state and display are intersecting

- `providerId + modelId` is a model identity; the same `modelId` can exist on different providers.
- The Provider top layer does not have `enabled`; Personal definition exists i.e. Settings, Account Provider fixed to the corresponding Family.
- Whether the expression of completeness has the facts required to construct the executing object.
- `executable` is determined jointly by Account Access rights (account type), Provider integrity, Model enable and Model integrity.
- `selectable` is influenced by Provider `visibility` on the basis of `executable`.
- `visibility` is a projection of the Provider, not a permission, authentication or complete exemption.
- Model does not have independent `visibility`; whether the model appears in the general selection is jointly determined by its execution qualification and the Provider's visibility.

### 2.5 Model has been created to execute the facts

Registry is a directory of the create model, not a variable state that is continuously read back during an execution process. ModelFactory is the current Registry of the target environment for the complete Provider/Model configuration and create unchanged Model. After that, Config or Registry update only affects the Model that is created later, and silently changes the request, Compact, Memory or Sub-Agent that is already running.

## 3. Configuration agreement

### 3.1 Provider Config

The official field of Provider Config is:

```ts
interface ProviderConfig {
  group?: "standard-personal" | "zai-family" | "account-provider-family" | null;
  logo?: { type: "builtin"; key: string } | null;
  access?: ProviderAccessConfig | null;
  api?: {
    type?: "anthropic-messages" | "openai-chat-completions" | "openai-responses" | null;
    baseUrl?: string | null;
    headers?: Readonly<Record<string, string>> | null;
  } | null;
  builtinModelIds?: readonly string[] | null;
  personalModelIds?: readonly string[] | null;
  modelOrder?: readonly string[] | null;
  visibility?: "visible" | "hidden" | null;
}
```

Field meanings:

| field              | Meaning                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `group`            | Personal or Account Family group; not Access Mode                                                              |
| `logo`             | Display the resource key, unknown key Returns the general icon                                                 |
| `access`           | Static access to access materials required                                                                     |
| `api`              | Finally, the API Schema, Base URL and Static Header                                                            |
| `builtinModelIds`  | Model members who own PixCode or Account levels                                                                |
| `personalModelIds` | Personal level owned model members                                                                             |
| `modelOrder`       | The total order intent expressed by the user for the final member set                                          |
| `visibility`       | Provider access to normal settings/selection projections; does not affect internal accuracy of Registry search |

Members' collection reservation source: Built-in members are in front, Personal members are in the back; repetitions in a single collection are reserved only for the first time; Personal retains Built-in identity when it shares the same name as Built-in and discards Personal repetitions. `modelOrder` only ranks existing members, not creating models.

The real exception layer rule is `{ providerId, templateId?, providerName?, config }`; the template is `{ templateId, templateNameMap, config }`. Identity, inheritance, and name are not Config leaves. Create the template by creating the instance name in the current language → en-US → templateId and then re-create it in the Personal file lock. The connectionfield is then changed without the inheritance name; the external layer `providerName` is changed explicitly, and the language changes do not change the name of the saved domain.

### 3.2 Provider Access

There are only two types of official Access combinations:

```ts
type ProviderAccessConfig =
  | {
      type: "api-key";
      apiKey?: string | null;
      apiKeyManagementUrl?: string | null;
    }
  | {
      type: "account";
      accountType?: "zai" | "account-provider" | null;
      mode?: "start-plan" | "individual-coding-plan" | "team-coding-plan" | "off-peak" | null;
      entitled?: boolean | null;
    };
```

`group`, `accountType` and `mode` are not repeated:

- `group` is a static product line of Provider;
- `accountType` is the access identity for the smart spectrum account system;
- `mode` is the access mode of the account provider.

`entitled` is the only configuration fact that current accounts have the product status of this fixed Account Provider. The Provider top layer does not exist in `enabled`. `account` Config does not save account connection ID, commodity ID, organization/project Scope, token or request security validation protocol. The account running protocols still have fields like `planKind`, `productId`, etc., but they are in the context of the account, plan or request period, not the Provider Config Schema.

### 3.3 Model Config

```ts
interface ModelConfig {
  enabled?: boolean | null;
  properties?: {
    requiresMfjsToolSchema?: boolean | null;
    contextWindow?: number | null;
    inputFormat?: {
      supportsText?: boolean | null;
      supportsImage?: boolean | null;
      supportsVideo?: boolean | null;
      supportsAudio?: boolean | null;
      supportsPdf?: boolean | null;
    } | null;
    outputFormat?: {
      supportsText?: boolean | null;
    } | null;
    supportsToolCall?: boolean | null;
    supportsJsonSchemaOutput?: boolean | null;
    supportsNativeWebSearch?: boolean | null;
    supportsMidConversationSystem?: boolean | null;
  } | null;
  optionSpecs?: {
    reasoningLevel?: EnumOptionSpec | null;
    maxOutputTokens?: LimitOptionSpec | null;
  } | null;
}
```

These fields range from Config, Registry, cross-process protocol to Active Model using the same name and the same nested structure. Runtime does not derive `supportsImages`, capability map or any other media DTO.

Effective Model Config must be aligned with:

- `enabled`; MFJS is `properties.requiresMfjsToolSchema` and is not a repeat save on the top layer of ModelConfig;
- Complete `properties` and all input/output format sheets;
- The `maxOutputTokens` Option Spec and its full `map`;
- `reasoningLevel` Option Spec and its non-empty sequence `values`, complete `map`; models that do not support logic use `values: ["disabled"]` with the empty Patch `map: "{}"`.

The `reasoningLevel` field is `values` / `map`, `maxOutputTokens` is `max` / `map`; the member name has been determined as the option form, with no more persistence repeating `type: "enum"/"limit"`. This does not affect the Unified Type of Discriminator for the Provider API/Access.

The reasoning behavior of a particular model can only be expressed by the Model Config Rules, and runtime is produced without the hard-coding thinking intensity, request patches or repositioning policies of the model ID. The JSON Merge Patch directly generates the final original Request Body with the limited CEL `map(value)` of each Option Spec; the adapter only applies the same mapping before the request security validation after the AI SDK generates the basis Body, and is responsible for the protocol encoding and its actual encoding capability boundaries.

### 3.4 Model Config Rule

The set to which rule belongs expresses the level; the records in the file no longer repeat `type`:

| Collected                         | Matching identity                                          | Content                                      |
| --------------------------------- | ---------------------------------------------------------- | -------------------------------------------- |
| modelRules                        | modelMatch                                                 | The Model Config is rare.                    |
| modelApiRules                     | modelMatch + apiTypeMatch                                  | The Model Config is rare.                    |
| providerSiteRules                 | modelMatch + baseUrlMatch, where apiTypeMatch is available | The Model Config is rare.                    |
| templateModelRules                | templateId + modelId                                       | The Model Config is rare.                    |
| builtinProviderModelRules         | providerId + modelId                                       | The Model Config is rare.                    |
| Personal providerModelRules       | providerId + modelId                                       | The smart configuration is covered in detail |
| Personal manualProviderModelRules | providerId + modelId                                       | Full manual configuration, only enabled      |

The three strict schemes of Match reject the cross-level conditions and `providerMatch`. The normal sequence matches, model names ignore the size of the type, URLs use standardized values; the array sequence of the sets is maintained. The same identity cannot be present in the same smart/manual set. Manual configuration does not inherit other parameters, only retains enabled existing independent activation semantics; save all necessary nested sheets and expression co-validation when saved.

## 4. Parsing, settings Projection and Registry

### 4.1 Resolver is the only point of convergence

Resolver is responsible for:

1. Only allow Account Overlay to work in PixCode Built-in Provider;
2. The effective provider of `Built-in -> Account -> Personal` is calculated.
3. The first is the combination of Effective Model Rules.
4. Analyze the final model members, sources and sequences;
5. Effective Model Config is used for each `providerId/modelId/api.type/api.baseUrl`.
6. The following are the issues, enabled, entitled, executable and selectable;
7. The settings candidate and the Registry can be executed simultaneously.

Renderer, Usage UI, Plancard, ModelFactory and Adapter cannot reimplement this set of overlay or member derivatives.

### 4.2 Settings View and Registry are two projections of the same resolution

```text
                    ProviderConfigResolution
                      /                 \
                     /                   \
       resolvedProviders                 registryProviders
       Full + Incomplete candidate                  Only complete executable items
              |                                  |
              v                                  v
    Provider Settings Facade               Provider Registry
```

Settings View needs to be saved:

- Effective Provider;
- Built-in baseline after account is created;
- Personal Provider Overlay;
- Each model has a detailed Effective, Effective Built-in and Personal coverage.
- Integrity issues and execution states.

Settings pages can therefore be edited or fixed to configurations that have not yet entered the Registry. The Registry only retains the enabled, complete and at least one executable model Provider and the executable model in the Registry.

### 4.3 Account Provider Config

Account Provider Config is the official Provider Overlay, but it only projects the impact of account upstream facts on Built-in account Providers:

```text
accountloginFamily Selection, planselection, rights interface
                    |
                    v
       Account Connection Resolver
       ├─ providerId
       ├─ entitled / not-entitled / unknown
       `─ Set of account models that the service provider clearly returns
                    |
                    v
         Account Provider Config
       └─ access
          ├─ type / accountType / modeThe Legacy Built-in)
          ├─ entitled
          `─ builtinModelIdsIf the service is back
```

The specific rules:

- Account Provider by Built-in Fixed Declaration and into the corresponding Family;
- the currentaccount expressly spells `access.entitled=true` when it owns the product and expressly spells `false` when it is ineligible;
- Individual/Team default along the Built-in model members;
- The model of Start Plan varies by account, and successfully uses the model set returned by the interface to bind `builtinModelIds`;
- Start Plan retains an account overlay when there is no reliable model set; fail-closed when there is no availability for the first time;
- `unknown` for temporary query failure keeps an Account Overlay to avoid stalling; fail-closed for the first time in the history-free reality;
- Dynamic credential does not write account provider config.

The account state option `unavailableReason` is shared with the same snapshot, and the strict protocol of Host and CLI is shared due to the repeated schema. The personal plan service end is clearly unauthorized display not open; logged in but accessed Key failuredisplay to access failure and duplicate manual refreshretry, cannot infer OAuth failure or force re-login by the lack of Key. PixCode and account providers use the same classification. The reason for this is the fact of the operating system, not Provider Config; see [Todo114](../steps/todo-114-account-status-sync-and-key-retry.md) (upstream Todo 105) for specific rulings and veriy.

Account and Built-in revision must be paired. Built-in update and Account is still based on the old revision, Registry continue serves a full snapshot, waiting for the Account Source to recalculate after atomic release, and cannot release the middle mode of the new Built-in + old Account file.

### 4.4 Settings page does not understand Account Overlay

The settings page directly consumes the final Effective Provider/Model in the Provider Settings View; it does not read, reload or infer Account Overlay. Plan, quota, connection error and purchasesestate are independent product projections that control only the state card and the corresponding operations, and cannot determine whether the Effective Provider configuration zone, modellist or modeleditentry point exists.

Individual/Team Coding Plan can hide Endpoints and API Schema in the product UI, but these fields are still fully present in Effective Provider Config and are consumed by Registry,ModelFactory and Runtime. hide is the decision display, not the Account DTO after the deleted field.

This page closure has been completed by Todo 32: Team / Individual details are accurately resolved by `providerId` from Provider Settings View; planstate card no longer controls the Provider configuration area and whether the modelist exists; pageheide Endpoint/API Schema does not remove Effective Provider Config.

### 4.5 Start Independent Provider (Todo 154)

2026-09-16 users complete the step-by-step decision: Start duplicate current App login, free of separate connection, available simultaneously with current individual/team plan; do not activate Todo 101 for full synchronization of individual/multi-team.

- Keep two Start Provider IDs, a single display name, and logo along with each PixCode/account provider. Filter by current brand, display independently in existing ZTE spectroscopy groups, reuse details, and remove only connection/disconnection. There is no virtual Provider, ID merge or display identity mapping.
- Keep current, explained as a context in the current accountsccess matching. Start does not rely on payment selection; individuals/teams still rely on current payment selection. Allows Start to run current=true with a paid plan; rights validation, model integrity, enabled and requestcredential independent validation. Start connection Key does not include paid selection.
- Start Save by parsing Provider ID/modelId/options, leaving the only current paid connection mapping; individual/team continue the original mapping. Start Provider not automatically replaced after failure or cross-brand.
- Start request directly replicates the pixcode JwtToken of the current corresponding brand login, removing the selection.kind must be equal to the Start condition; retain the original authentication, do not copy the token, do not delete the new account status validation or interrupt mechanism.
- No migration model data, no upgrade connections snapshot, no additional migration version or complete database conversion. The old kind:start-plan kept the start execution read without controlling the start; no longer write this value enabled Start. First payment initialization is in the original order, and the old value cannot be mistaken for the new user's default default plan.
- When submit/create, if the current has a quota for the paid plan, the same model is clearly available in Start and is thoughtoption compatible, prompt the user to switch to the plan/no more prompt the user to stop prompting the user. Switch the model selection that modifies the currententry point only, continue the original submit/save, without changing the universal paid connection; unknown quota does not block the original submit.
- Recommended to cover new conversations submitted, scheduled taskcreate/modify modelsave, Wiki manual new generations, and instant saving of custom Subagent save, built-in/plugin Subagent's visible model. The inheritance/default is unchanged. Bot, instant run, backstage trigger/execut, shutdown time, submittedqueue execution, original requestretry and Wiki failure page are not prompted; save and run only once prompted during the save phase.
- No longer suggested is the current App/Host's uniform persistence preference, cross-entry point and restart, comply with the Host phone, no additional cross-device account cloud sync; only close recommendations, no default plan specified, no change to other entry point models, and next time still execute the selection of each entry point save, without blocking actual quota/credentialerror.
- Start retains existing quota banners with unavailable feedback; the Universal Connection Failure Notification only observes individuals/teams, retains payment interval recommendations, and deletes switching actions by writing Start connection.

Normal Session/draft has been rewritten, Automation/Obvious Subagent long-term configuration is not necessarily rewritten. Non-migration is a new behavior selection that has been confirmed, not meaning that the valid result of all old configurations remains unchanged; specific evidence and the total migration deduction of withdrawal see [C25](./evidence-and-contradictions.md#start-independent-provider-with-existing-single-connectionsemantics-25).

This section targets the implementation authorization landing of 2026-09-16. The full button semantics, entry point matrix, state attribution and verification evidence are maintained by [Todo154](../steps/todo-154-start-plan-independent-provider.md). Start is defined as ordinary in the shared node facade; use UsageEntitlement and SettingService are recommended, and field preference is startPlanRecommendationDismissed. Built-in → Account → Personal,target Environment Registry,continuous/replayable with the original submit owner.

## 5. Selection, create and execute

### 5.1 Model Selection is a rare user intent.

Model Selection only saves:

```ts
interface ModelSelection {
  providerId: string;
  modelId: string;
  options?: {
    reasoningLevel?: string;
  };
}
```

It does not copy Endpoint, API Schema, capability, credential, Provider Snapshot or Effective Config. The current Registry validation of the target environment must be submitted; remote workspace cannot send local execution facts past after the local Registry has been pre-determined.

### 5.2 ModelFactory Fixed Full Execution Facts

```text
ModelSelection
      |
      v
target Environment Provider Registry
      |
      v
ModelFactory
├─ Provider API / Endpoint / Access
├─ Model properties / optionSpecs
├─ default with users options
├─ optionSpecs.*.map -> The ultimate original Request Body
`─ This request depends on
      |
      v
It's not going to change. Model
```

- API Key Provider uses the key saved in Config;
- The WISP account provider receives current dynamic credential through the accountaccess service during the request period;
- Off-Peak still uses a fixed Provider ID to express the exact product identity and to express access in `account + mode=off-peak`.
- Clear failure before network requests when dynamic accessmaterials are missing;
- Retry can refresh dynamic materials in the same access mode, but cannot change the Provider, Model or static configuration status.

### 5.3 All executive branches use the same model

The normal request, Compact, Memory, Sub Agent and Off-Peak must use the formal Model/ModelFactory:

- Compact uses the Active Model in this round, not back to the Session default Model;
- Asyncwork such as Memory retains the fact that its Model or structure cannot be changed to execute its Create;
- The default agent inherits the parent ModelFactory; when explicitly selected, create your own Model through the same Registry;
- Off-Peak uses standard ModelSelection and fixed-hide Provider to create Model accurately without modifying normal Session Selection;
- Media gating read `Model.properties.inputFormat` while respecting the true coding capability of the Adapter.

There is no ModelRef, ModelConnectionPort, AI SDK to run Registry, Legacy Model Catalog, Runtime capability map, or a second Registry built specifically for execution.

## 6. State ownership and submit boundaries

Modelselection must distinguish between four states:

```text
Composer Draft Selection
        |
        | Atomic freeze at submit
        v
Submission Selection
        |
        v
Session Current Selection
        |
        | create this time
        v
Active Model
```

- The composer's draft is not submitted;
- Submission Selection is the exact selection of the user's submission.
- Session Current Selection is the default;
- Active Model is an executive fact that has been created and frozen.

The queue, guide, restore and model switches cannot merge these four layers. Off-Peak and other auxiliary execution should not be used to modify Session Current Selection.

The Guide carries selection while still re-parsing and creating Model through existing Factory, ensuring configuration update is used for subsequent requests. The model rebuilds only the current Loop compared to the Provider, model, and reasoning level of the new executing Model; the object re-create or outputlimit changes are not equal to the model rebuild. Session selectionevent is still a comparison of the previous and post-submit Session, and cannot replace the Loop comparison. This round does not change the freezing behavior of the actual output style of the model, nor does it change the Guide admission/attribution and multi-terminal transmission.

## 7. Environment, refresh and persistence

### 7.1 Is implementing Environment with its own facts

Environment, which is a real model of implementation, has its own:

- PixCode Built-in Config Source;
  -Personal Config Repository;
- Account Provider Source;
- The first is the Resolver, Registry and ModelFactory.

Local, SSH, WSL, Docker or Server are read by their host/worker environment configuration. The host does not send a Registry Snapshot to the Worker, nor does the Renderer become the configuration authority. Remote Provisioning, Remote Edit and Loginsync are independent product capabilities that are not part of the Provider core rebuild.

### 7.2 Config update must be atomic and self-healing

- Repository uses version overlay, atomwrite, file lock and revision; these are storage implementations, not Config Document in the Provider domain.
- Source watcher only notifies the user that the data may change; Registry Service re-read the full Config and Account snapshot after a one-time analysis release.
- During refresh, continue to serve a complete Registry; failures do not release half-finished products, and subsequent events must be able to recover themselves.
- Built-in remoterelease uses two layers of structure: version/refresh metadata overlay + pure Provider/Model Config content.
- Built-in active cache is separated by PixCode Endpoint to avoid repeated error configuration across different environments.
- Once settingswrite is complete, the entry point must be observed for the corresponding new Registry of Environment; the connectionontest should be passed through the official Host Registry/ModelFactory createmodel, and cannot be temporarily inserted into the Renderer with another Model.

### 7.3 Config name and physical shell

Domain names are fixed as:

- PixCode Built-in Provider Config;
- Account Provider Config;
  -Personal Provider Config;
- Effective Provider Config;
- PixCode Built-in Model Config Rules;
  -Personal Model Config Rules;
- Effective Model Config Rules;
- Effective Model Config.

`Official Config` is not used as an existing nickname, nor is `Document` built as a domain intermediate. `schemaVersion`, `revision`, remote refresh time and film migration are exclusive to release or Repository exits.

Finally, the Builtin file is `{ schemaVersion: 1, revision, config }`: within the configuration `providerConfigRules` contains `templateRules/providerRules`, `modelConfigRules` contains the five Builtin sets above. Personal file is `{ schemaVersion: 1, config }`: `providerConfigRules.providerRules` in configuration, `modelConfigRules.providerModelRules/manualProviderModelRules` must be both (available) and `providerOrder/defaultModelSelection` is available. The defaultselection adapter uses the same Personal Repository, no longer a separate file, lock or watcher. Normal fieldupdate keeps unmodified members; the full distribution replaces the entire config, and the default selection is omitted. The file will be rolled over by the entire file CAS, and new content that has been rewritten during the user's time cannot be covered.

The program maintenance file in the environmentconfigurationdirectory is unified into:

```text
runtime/provider/
  <platform>/<appVersion>/<endpoint-key>/
    pixcode-builtin.json
    pixcode-builtin-refresh.json
  provisioning.json
  bundled/pixcode-builtin.json
```

The same content is repeated, the atoms change, and the download/refresh remains 3D isolated. Upgrade is a condition for leaving the old process, without keeping a copy of the hash history. Builtin revision includes Active standardized path scope and release sequence, which is consistent with the Worker of the path being read by the Host; the different Endpoint sequence is no longer misrepresented by the Registry. The discrelease sequence must be continuous, and the source sequence must be the same. The schemaVersion for refreshrecord, distribution state and distribution envelope is also known as 1; the bot retains the existing version 3, not included in the reset.

## 8. Settingswrite and boundaries of interaction

- The settings page is accessed through Facade/Hooks read Provider Settings View, not directly from the Repository.
- edit Draft is owned by Renderer; save is executed by the Provider Config Service atoms of Host.
- The built-in Provider's static field can be displayed as read-only; the Personal Overlay can only be written to the user explicitly.
- Provider/Model Rename, create, delete and sort are operations in the manifest domain, and ordinary save does not assume create or resurrect semantics.
- The same provider wrote the operation in serial form; Model Draft was revised to prevent delayed save covering new edits.
- connectiontest first saves current Draft, waits for a Registry update, and then starts real protocol detection via ModelFactory; it uses `reasoningLevel.values[0]` as a low-cost auxiliary request, and explicitly uses `min(5000, optionSpecs.maxOutputTokens.max)`.
- Feedback to save,connectionssuccess or failure belongs to the bottom banner of the current Provider details column; the new state of the same operation replaces the old state and cannot be pushed by the long modelist currentwindow. Specific visual interactions do not change the authority of Config or Registry.

## 9. Compatible with delete boundaries

Compatible only has a clear one-time limit:

- The old Personal Config importer can read the released historyfield and instantly project it into a new Personal Overlay.
- historyyaccount, merchandise and Usage protocol can continue to use their own `planKind/productId`, but not re-enter Provider Config;
- The adapter can use a local protocol helper internally, but cannot re-expose the old capability type as a Model fact source.

Formal Config, Registry, Model and Runtime prohibit reappearances:

- The `Official Config` is a dual-track;
- The following is a list of the most commonly used methods of measuring the number of objects in the field `ProviderConfigDocument` / `ModelSelectionConfigDocument`:
- `request-auth` / `execution-provided` Access;
- The following is the list of the most commonly used methods for calculating the value of a given value. `accessId` `planKind` `challenge` `requestSigning` `executionProtocol`
- `executionOnly` or the pump-receiving and execution pump-escape switch;
- Model `visibility`;
- `adapterCompatibility`, `reasoningReplay` and the specific model Runtime hardcode;
- `modalities`, flat-plate `supportsImages/Pdf/Video` or second set capability DTO;
- `ModelRef`, `ModelConnectionPort`, Legacy Catalog/Preset and the second executable Registry.

## 10. Core invariant

1. The static fact is that PixCode Built-in, Account Overlay and Personal Overlay are only three-tiered sources.
2. The static model is based on PixCode Built-in Rules and Personal Rules; Personal is followed by Personal, and Personal is ultimately precise.
3. Effective Model Config must be analyzed in the context of the API of Effective Provider.
4. Settings and Registry are resolved by the same Resolver; Settings does not reverse the incomplete configuration from the Registry.
5. Registry contains only fully executable items, but hidden Provider can still be executed internally.
6. Account Overlay is limited to Built-in account Provider; the model set of Start Plan can vary by account.
7. Dynamic account credential does not enter Config; API Key Config can hold the API Key; final authorization is determined by the server.
8. ModelFactory only consumes the full configuration of the current Registry; Active Model creates freezes after.
9. The Provider/Model identity is always `providerId/modelId`, and cannot be routed by model ID only.
10. Product UI, plan card, usage and connection error cannot be the source of the Provider/Model configuration facts.
11. The second model is not actually built for Off-Peak, Connectiontest, Compact, Memory, Sub-Agent or remote execution.
12. If the current code is different from the design that has been decided, it should be considered as a drift, not a new implicit design.

## 11. Work not completed but not designed

### The first is the "Todo 128" (Todo)

`ProviderRuntime`, `NodeProviderConfigRuntime`, `NodeProviderRegistryRuntime`, `ProviderRegistryService` and Services are configuring the transition layer to unify `start(): Promise<void>`. It only waits for the first time and retains its existing debug/failureretry/release; it does not return the startup snapshot for business long-term caches. The business manifest read `configService.read()` or `registryService.getSnapshot()`, while the manifest refresh still goes `refresh()`. Current refers to a recently completed state, not implicitly awaiting future account requests. The eligibility for the new state is based on the same Registry-backed credential analysis as the sender, not the newstate owner.

### Other work to be done

- Todo 15: historyreleaseverify range record, has been discontinued and is no longer available as a standalone Todo;
- Todo 19: history Built-in Release Discussion of the ban, which has been abandoned and is no longer considered a standalone Todo;
- Todo 22: new Built-in Provider with cloud platform Access, still in the draft;
- Todo 11 / 11 A: Runtime Combined Cleanup Draft and Release Problems, cannot be changed to this design before a decision is made;
- Verify the final product integration and authentication with the latest `origin/staging`.

These can be supplemented by verification, product projection or cleanup, but a new clear decision and update must be made to change the configuration level, access scheme, registry authority or model lifecycle of this text.
