# M 2: Provider configuration and Registry Human in the Loop

> State: Continuous maintenance
>
> Recently updated: 2026-08-20

The document M 2 is a human-judged architecture, product and public contract issue. It differs from the implementation log: the latter save agent makes a reversible decision to continue the progress and automatically changes the target abstract or implements the boundary, which must be confirmed by the person.

Each record shows the context, human judgment, and impact of target design and implementation when a question is asked. Confirmation sync the conclusion into the corresponding Design node; this article maintains the decision context and the distance between the current implementation and the target.

## 1. Account Access Reuse the Provider Config Overlay

> Confirmed and landed; normal long term provider has withdrawn from old Snapshot source

### The background

The provider's access mode and public API are two separate dimensions: `access.type = "api-key"` uses a static API key, `access.type = "account"` uses a current login,plan or team connection; `api.type` describes Anthropic Messages,OpenAI Responses or OpenAI Chat Completions. Different access modes can use the same API.

The original new Registry still placed the accountstate in a separate `AccountProviderAccessEntry[]`, and was then spelled `providerId` by Resolver as `modelIds` and `accessId`. The first adjustment, while renamed Runtime Overlay, also established `AccountProviderOverlay`, `AccountProviderAccess` and `allowedModelIds`, which are essentially the second set of Provider data structures.

This conflicts with the target of Config Overlay: Official, Personal and accountstate are both complementing the same Provider field, without the need for three sets of forms and a special filtering algorithm.

### The ruling

Accountstate directly produces the third layer of rare `ProviderConfigMap`, using the exact same Provider Config Overlay data structure and algorithm as Official, Personal:

```text
Official ProviderConfigMap
        |
        | overlay
        v
Personal ProviderConfigMap
        |
        | overlay
        v
Account ProviderConfigMap
        |
        v
Finally ProviderConfigMap
```

The three layers of ownership remain different: official by official management, personal by management, account by account and real-time by planstate. Account levels are not persistence, nor are they defined by settingspageedit; these differences are expressed by Source and lifecycle, and are no longer expressed by another domain type.

### Access Config

Account Access is a distinguishing branch of `ProviderConfig.access`:

```ts
class ProviderConfig extends ConfigOverlay {
  access?: ProviderAccessConfig | null;
  api?: ProviderApiConfig | null;
  models?: readonly ModelId[] | null;
}

class ApiKeyAccessConfig extends ConfigOverlay {
  readonly type = "api-key";
  apiKey?: string | null;
}

class ZhipuAccountAccessConfig extends ConfigOverlay {
  readonly type = "account";
  accessId?: AccountAccessId | null;
}
```

`accessId` is a non-sensitive account connection identity used to distinguish between Start Plan, Personal Coding Plan and specific Team Plan. It's not a JWT, API Key or Header.

### Account level provides model members

The Official Account Provider is responsible for managing `api.type`, `api.baseURL`, Static Header, etc. without having to list the current account's final available model in advance. The Account layer provides the current connection at the same time as the account level `accessId` and `models`:

```text
Official
A -> {
  access: { type: account },
  api: { type: anthropic-messages, baseURL: ... }
}

Personal
A -> {
  label: "My Coding Plan"
}

Account
A -> {
  access: { type: account, accessId: account-team-plan:... },
  models: [A, B]
}

Final
A -> {
  label: "My Coding Plan",
  access: { type: account, accessId: account-team-plan:... },
  api: { type: anthropic-messages, baseURL: ... },
  models: [A, B]
}
```

`models` follows the common field overlay rule: The Account layer provides the entire front layer when the field is covered, and directly determines the final members and order. `allowedModelIds` is no longer available, and the convergence of the configuration model with the permissible model is no longer calculated. Model Properties,Option Specs and Reasoning Mapping continue are two problems solved by ModelConfigRules, with the Provider's model member list.

### The boundaries between Registry and Authentication

Registry only deals with Config:

```text
Three levels ProviderConfigMap
        |
        | overlay + validateComplete
        v
Provider Registry
```

Finally, `ProviderConfig` is entered into the Registry when it has a complete `access.type`, `accessId` and `models` account levels. Registry does not verify whether `accessId` is in the real interest of the rights, nor establish additional `accessAllowed` access restrictions based on membership of Account Source.

Even if someone writes a invalid `accessId` manually, it will not get actual credential. The final authority for requestauthentication is the Account Request Auth Service:

```text
Provider.config.access.accessId
        |
        | Model Fixed at create
        v
Model Internal execution identity
        |
        | Every request attempt
        v
Account Request Auth Service
        |
        ├─ Find the current JWT / API Key / Header -> Requested
        └─ Can't solve or without permission             -> requestfailure
```

Registry and Model do not save account Secret. The Token or Runtime Key within the account identity can be refreshed, but the Model that has been created does not follow the global current connection to switch to another Personal or Team Plan.

### The ultimate provider

Finally, the Provider will no longer embed another Account Access object:

```ts
interface Provider {
  readonly providerId: ProviderId;
  readonly config: ProviderConfig;
  readonly models: readonly ProviderModel[];
}
```

When `provider.config.access.type === "account"` is used, TypeScript narrows the Access Config to `ZhipuAccountAccessConfig`, and ModelFactory directly reads `provider.config.access.accessId`. `ProviderRegistryProvider` is a domain name that has been changed to `Provider`.

### Effects on current implementation

- Account Source's output was changed to the rare `ProviderConfigMap`, and no longer output `AccountProviderAccessEntry[]` or `AccountProviderOverlay[]`.
- Provider Config Snapshot Added the Account Provider Config layer; Resolver called the same overlay in the order Official, Personal, Account.
- delete `AccountProviderAccess`, `allowedModelIds`, `accessAllowed` in the Registry and peacefully lay down `accountAccessId`. The request protocol still uses `accountAccessId` to pass the Model's identified identity to the Dynamic Authentication Service.
- `ZhipuAccountAccessConfig` contains `accessId`; final completeness validation requires the account provider to have the required Config field to execute.
- ModelFactory is fixed from the final `ProviderConfig.access` to `accessId`; the existing request period dynamic authentication links remain unchanged.
- The ruling was early in the landing that allowed the old Snapshot to temporarily project the official Account `ProviderConfigMap`. M 2.8 has since deleted this production compatible chain; current Account Source directly generates official Config, which no longer considers Snapshot projection as a viable implementation.

## 2. Source refresh failure to keep Last-known-good View

> State of decision: Confirmed; people review and approve the implementation phase of the policy already adopted autonomously

### The background

Registry combines the Official, Personal and Account three-way Provider Config into one complete View. Registry reads, analyzes and validates all inputs next to each path change, and after successfully releases the new View.

```text
Current complete View v1
        |
Source Changes
        |
        v
read Official / Personal / Account
        |
        v
build and validation View v2
        |
        | All the success.
        v
Atomic releases v2
```

Source refresh may be temporarily unreadable, JSON or Schema, resolution failure, Official Source exception, account and plan service timeout, or failure. The system can only confirm that the user has not been able to obtain the latest facts, and cannot infer that the user has deleted Personal Config, officially downloaded the Provider, or that the account has been withdrawn.

Overlay layers usually save only the field they are responsible for. The release removes part of the result of the failure Source, which explains the readexceptionerror as business delete: Personal failure may cause API Key and user Provider to disappear; Official failure may cause scant Personal Config to fail to form a complete Provider; Account failure may cause the entire Plan model to disappear instantly.

To implement the phase to continue advancing, `ProviderRegistryService` has already automatically adopted Last-known-good:refreshread or resolve failure without replacing the current Snapshot, and rejected the refresherrorevent of the current manifest refreshconcurrency; the next successful refresh can still normally release the new View. The corresponding test has been dealt with after the failure, the old View remains available and subsequent restore. Design was still deciding whether to retain the old View or release part of the result benchmark, so it was necessary to review whether this selection was made official design.

### The ruling

The user agrees to keep the Last-known-good policy for the current implementation and to upgrade it to a formal design: Registry has a Success View, and any Source read, resolve or refresh failure will keep a complete View on it, without releasing any part of the Source result.

```text
refreshsuccess
└─ Nuclear release is a new completeness View

refreshfailure
├─ Keeping a Success View
├─ Report specifically Source with error
└─ Wait for it. watcherActively refresh or restore subsequent state changes
```

The refresh failure of a pump and the failure of a pump to achieve an empty state of the pump must be strictly distinguished. When Source success returns delete, disable, empty Config Map or account default state, these are clear new facts, and the Registry must normally buildconcurrency to new View; Last-known-good cannot prevent a valid state change.

The first time I started, I didn't have a success view to keep. When the first build failure occurs, the Registry starts the failure and exposes the error, and cannot disguise the unknown state as a fixed blank view.

### Relationship with requestauthentication

Last-known-good View may temporarily retain an Account Provider already displayed on the model list, but it will not extend account permission. Account Request Auth Service still receives current credential `accessId` as determined by the Model for each request, and is the final authority for account permission:

```text
Old Registry View There are still Account Provider
        |
        v
Model Requested
        |
        v
Account Request Auth Service
├─ Current identity is still valid -> Return credential
└─ Withdrawn or without permission -> requestfailure
```

Last-known-good of the Registry is responsible for avoiding projection shock caused by instantaneous failure; it does not cache, restore or fake JWT, Runtime Key, one-time security validation Header, and other requestauthentication materials.

### Effects on current implementation

- Registry releases all Source co-builds and validates the full View.
- Refreshfailure retains current revision and View, while also exposing the cause of the failure through errorevent and logging.
- Activate refresh, file watcher and account source updatecontinue to the same refresh link; revision to avoid repeated release of the same change.
- The empty state of success, delete, disable and account failure must be released and cannot be classified as refreshfailure.
- The decision-making statements of the Design Panel that retain the old View or release part of the Results Panel should be changed to this conclusion.

## 3. No longer support any Model Options

> State of decision: Confirmed; Agent autonomous compatible program out of implementation

### The background

The old CLI configuration and the Desktop Provider configuration both adopted the same set of older base formats (`provider` → `models` embed), so both allow for any `options` to be written in the model configuration:

```json
{
  "models": {
    "model-id": {
      "options": {
        "arbitrary_field": "value"
      }
    }
  }
}
```

This common underlying format is easily misjudged: it is neither a CLI-exclusive format nor represents CLI or Desktop having established any Model Options as a formal product capability.

The old CLI would include some of the `model.options` as Provider parameters in the model request. The physical configuration Schema for the desktop also accepts and retains `model.options`, but the official `ModelProviderModelConfig` and settingspage do not provide any arbitrary Options capability; the desktop current explicitly explains the compatible field as mainly `options.max_tokens` and converges it to the official `maxOutputTokens`. The existing internal assessment configuration also uses only Provider-level `apiKey`, `baseURL` and modelcapacityfield, and does not rely on any arbitrary `model.options`.

Therefore, any Model Options are an extension of the legacy of the underlying format, rather than a public contract that needs to be inherited by the new Provider architecture.

### Agent autonomous program

To avoid any loss of `model.options` after the old CLI configuration migration, Agent added:

```ts
ModelConfig.requestParameters?: Record<string, unknown>;
```

The field is then passed through the Config Overlay, Personal Config projection and Model create links, eventually re-forming an arbitrary Provider request parameter path. This program improves the compatibility of the old configuration, but bypasses the already established strong type boundaries of `ModelOptionSpecs`, `ModelOptions` and `reasoningMapping`, and consolidates the history of expansion capability that has not yet formed the product commitment into the new architecture.

### The ruling

The people rejected the above compatible scheme. The new Provider architecture no longer supports any Model Options, nor does it retain the general `requestParameters`.

The new model configuration only includes a formally defined general option:

```text
reasoningLevel
maxOutputTokens
```

They completed the capability declaration, user selection, request level coverage and the Provider protocol conversion via `ModelOptionSpecs`, `ModelOptions` and `reasoningMapping` respectively. In the old configuration, fields with clear formal semantics can migrate to:

```text
options.max_tokens
        |
        v
maxOutputTokens
```

Other arbitrary `model.options`s do not migrate, do not pass through, nor enter the new Model Config. Internal evaluation users can adjust the CLI configuration that has not yet been released for external use without the need to design the migration-free extension for this history.

### Effects on current implementation

- delete `ModelConfig.requestParameters` and its Schema, Overlay, Projection, Test and Run Logic.
- delete the old CLI Personal Config importer for any migration of `model.options`.
- The `options.max_tokens` is maintained to the semantic smigration of the official `maxOutputTokens`.
- The old desktop storage can temporarily retain the unknown `model.options`, but the new Config, Registry and Model execution chains cannot read them.
- `apiKey`, `baseURL` in Provider-level `options` historysave, are not related to this ruling; they should migrate to the official Provider Config field.
- In subsequent new modeloptions, the fixed field, option spec, validationrule and adapter mapping are defined and entered into the new architecture as public capability.

## 4. Static Header is only for Provider Config

> State of decision: Confirmed; Agent autonomous compatible program out of implementation

### The background

The old CLI and Desktop use the same set of Provider configuration formats as the old version, so both Provider-level Header and Model-level Header are allowed:

```text
Provider Levels Header
├─ provider.headers
└─ provider.options.headers

Model Levels Header
└─ provider.models.<modelId>.headers
```

The old CLI merged these Heads by layer and used them in model requests. The physical configuration format of the desktop also accepts model-level Header, but the formal model type and settingspage do not establish it as a product capability. Current Official Config, internal assessment configuration and major product links do not use model-level Header.

Provider-level Header has clear connectionsemantics: Access to a given Provider requires a fixed HTTP Header to be carried with each request. It can express the tenant and project routing of the business agent, the additional organization identity, the client source and the protocol colversion. It is a restricted `Record<string, string>`, as opposed to any Provider Options without public semantics.

The dynamic account authentication header is another type of data. JWT, one-time security validationmaterials and dynamic Runtime Header are accessed by Account Request Auth Service at each request, without access to the permanent Provider Config.

### Agent autonomous program

In order to make the `model.headers` compatible with the old CLI, Agent added:

```ts
class ModelConfig {
  headers?: Record<string, string>;
}
```

Registry create Model, which is a collection of Heads that are attached to the Adapter and cover the Provider Header of the same name. Public `Model` and `ModelRequest` do not expose Header. The scheme did not reveal the request details in the abstract packaging, but brought the Model Config with it the model-level connection differences that had not yet formed the formal product case.

### The ruling

People confirm to keep the Provider-level static Header and delete the Model-level Header:

```text
ProviderConfig.headers
└─ Access to the Provider The static time-fixed carry Header

Account Request Auth Service
└─ Dynamic authentication for each request Header

ModelConfig
└─ Not included Header
```

`provider.headers` and `provider.options.headers` in the old configuration are unified migration to `ProviderConfig.headers`. `provider.models.<modelId>.headers` in the old configuration does not migrate or enter the new Config,Registry or Model execution chain.

If two models do require different fixed connection Heads, the configuration should be two Providers respectively. When real-world model-level routing needs arise that cannot be expressed through the Provider's boundaries, re-design based on the specific case.

When the request is executed, dynamic authenticationmaterials can cover the static field of the same name:

```text
ProviderConfig.headers
        |
        | Dynamic authenticationmaterials covering the same name field
        v
Account Request Auth Service headers
        |
        v
Finally HTTP request Header
```

### Effects on current implementation

- Keeping the `ProviderConfig.headers` and its Schema, Overlay, migration and Adapter projections.
- The old `provider.headers` and `provider.options.headers` are going to migrate to `ProviderConfig.headers`.
- delete `ModelConfig.headers` and its Schema, Overlay, Projection and Test.
- delete the old CLI Personal Config importer for the migration of `model.headers`.
- Deletesettings page migration bridge is the default reservation for model-level Header.
- Keep the dynamic Header mechanism for Account Request Auth Service.
- Provider Static Header is currently only available through a configuration file; settingspage does not require the immediate addition of an advanced Header editor.

## 5. OpenAI Compatible Fixed request flow Usage

> Confirmed and landed; Closed switches in Config have been removed

### The background

The OpenAI Compatible protocol should be carried in the request:

```json
{
  "stream_options": {
    "include_usage": true
  }
}
```

The provider will return the correct Token Usage at the end of the stream. Usage is part of the model execution result, followed by system capabilities such as usage statistics, trace and context budget.

The history code, taking into account that some compatible services may not accept `stream_options.include_usage`, has been added to the Provider configuration:

```ts
includeUsage?: boolean;
```

When configuration is `false`, the Adapter does not send the field. There is no discovery specific Provider, formal product case or user configuration depending on this closecapability in the warehouse.

### Agent autonomous program

During the implementation of the M 2, Agent incorporates the old `includeUsage` into the new `ProviderConfig` as a compatible field and continues the link along the configuration migration,Overlay,Registry and Model create links.

The program retains the expression capability of the old configuration, but at the same time converts the request usage configuration into a user-closed Provider configuration. After closing, the system may not be able to achieve the exact actual usage, and may not be consistent with the basic semantics of Usage in the execution chain.

### The ruling

The user confirms the OpenAI Compatible request and always enables the `includeUsage: true`. Usage is part of the execution result, not a user-closed Provider configuration. The new Provider Config does not include `includeUsage`, and the field in the old configuration does not migrate. Compatible services that do not support `stream_options.include_usage` are not within the official support range and do not provide a degradation path to delete the field after retry.

## 6. Plan Entitlement cache requires account-level non-sensitive identity

> State of decision: Confirmed; `accessId` identifies specific account connection

### The background

Usage / Entitlement has used the account provider's non-sensitive `accessId` to build cache status, and no longer projects API Key or JWT to Renderer. Current Personal and Start Plan's `accessId` only express the type of connection:

```text
start-plan:<providerId>
coding-plan:<providerId>
```

It does not contain a specific account identity. When two accounts are logged in by the same machine, they both get the same cache key. Usage page will display a ten-minute short TTL cache and then silently refresh; if a new account refresh failure, to avoid the network's cracking of the blank page, existing Hook will continue to retain the old cache that has already been displayed. So back-end refresh alone cannot guarantee account isolation.

### The ruling

`accessId` identifies a specific account connection, not just a Start Plan, Personal Coding Plan or Team Plan. When a specific login account changes, the `accessId` must change; the JWT, API Key, Runtime Key or OAuth Token refresh within the same account does not change the `accessId`.

```text
account A The connection
└─ accessId A
   ├─ Account Provider Config
   ├─ Usage Cache
   ├─ Credential Store
   └─ Created Model The identity of the request

account B The connection
└─ accessId B
   ├─ Account Provider Config
   ├─ Usage Cache
   ├─ Credential Store
   └─ New Create Model The identity of the request
```

Account Source generates `accessId` as a non-sensitive stable identity provided by account services. It cannot contain JWT, API Key, Dynamic Header, or use Secret hash as a Renderer identity. Team Plan continue includes specific organization and projectconnection; if the same organization/project should not share connection status under different accounts, it is included in the account scope.

While the login, log in and connection switch can still actively clean up the old Usage cache, cleanup is merely a means of reducing the old data and storage use and does not guarantee identity isolation correctness.

### Implementation of the impact

- Account Source must be non-sensitive when generating Personal, Start and Team `accessId`.
- Usage / Entitlement cachecontinue uses `providerId + accessId`, without adding parallel `accountCacheIdentity`.
- Account Credential Store is isolated from the new `accessId` credential level. Current provider level stability key is implemented in the unreleased M 2 middle, not designed for it migration; Personal Coding Plan Key is retrieved by current account, Team Key is retrieved or cached by account and organization/project.
- Model has been created to fix the old `accessId`. After account switching, it cannot use the new account credential silently; the new Agent Loop creates a new Model from the latest Account Config.
- Account Provider Config, Usage Source, Credential Store and Model Request Auth share the same connection status.
- Request Auth also verifies current credential accounts in addition to finding credentials by `accessId`. The `accessId(account-A)` of the old Model could not be requested with the `credential(account-B)` combination switched.

## 7. Desktop-attached remote with remote provider authority

> The first step is to incorporate M 2.8, continuous sync and remote settings operations respectively as follow-up functions.

### The background

On-line, `desktop-attached-remote` is readlocal to the full Provider Registry Snapshot from the Desktop and sent to the Remote Host/Worker via `workspace/updateProviderRegistry`. Snapshot can carry API Key, JWT, Team Plan Key and Header; remote agent boot access is also read as Model View on Desktop base Host.

M 2 once expressed the remaining problem as a remote worker's way of transitioning the Host request Desktop Account Request Auth string, the candidate being the Renderer transfer or the Local Host to the Remote Host's Auth Broker. Both programs are default remote worker and are part of the desktop provider environment.

### The ruling

Remote Environment is an independent Provider Environment. It has its own Config, Credential, Account Source, Registry and ModelFactory. The desktop only remotely controls the Session, displays Remote View and submits ModelSelection, and does not provide the Provider of the Remote Worker with fact or request credential.

```text
Desktop Entry
└─ remote control
        |
        v
Remote Host
├─ Remote Provider Config
├─ Remote Credential Store
├─ Remote Account Source
├─ Remote Registry
└─ Remote Worker
```

### Stage by stage migration

The first step is to switch to the full Registry, runtime Model, Account Config and Secret Snapshot of the desktop -> remote delete. If Remote Environment has no configuration available, the product should specify that the remote has not yet been configured by the Provider and cannot return to the Desktop.

The second step is to continue using the independent sync function to configure local and write Credential Remote Store. The sync function is responsible for Provisioning only; Remote Source listens to its own Store, releases new revision and rebuilds Remote Registry. Registry objects, Account Overlay, Model and request Header are not transmitted through this sync link.

The third step is to allow the App to directly call Remote Settings / OAuth Service, edit Remote Personal Config, start remotelogin and view Remote Settings / Selection View. Credential exchange and persistence occur in Remote Environment.

### Implementation of the impact

- delete `desktop-attached-remote` disable its own Provider Registry authority Special case.
- The readiness of remote Workspace, model menus and settingsread Remote Facade.
- Remote Worker only creates long term models from the Remote Registry.
- Remote Request Auth only reads the Remote Credential Store.
- delete Renderer Auth with Host-to-Host Auth Broker themes.
- `provider/updateAccountConfig` is only used between the Host and Worker of the same Environment.
- Continuous local to remote sync and App remote settings capability do not prevent the first step of switching authority.

## 8. Usage / Entitlement Withdrawal from the old Provider Config and Provider Service

> Resolution state: Confirmed and landed; Usage has withdrawn from the old Provider Service, internal abstract rearrangement

### Current behavior

The settings page Usage lists the Personal Coding Plan that current accounts can query and all subscription Team Projects that users can view separately; the sidebar and Composer only show the current modelconnection corresponding quota. The product behaviour remains unchanged.

The source list is now mainly generated by the Account Config, Entitlement and Team Products in `ProviderSettingsView`, but the `account providerUsageQuotaProvider` of the Host will still read the old `ModelProviderService.getAllCached()`, then look up the Provider from `ModelProviderConfig[]`, judge the enabled state, read the API Key, infer the request address and refresh the Coding Plan Key. It allows the old Provider object that has been removed from the main UI chain to continue to be the executive fact source of Usage, and blocks the deletion of old Config and old Provider Service.

```text
current UI Selected Usage Source
├─ providerId
├─ accessId
├─ organizationId?
└─ projectId?
        |
        | Identity lost or incomplete in existing links
        v
account providerUsageQuotaProvider
        |
        v
Old ModelProviderService / ModelProviderConfig
└─ Again, guess the source of the query and request credential
```

### The ruling

Usage / Entitlement must be removed from the old `ModelProviderService`, the old `ModelProviderConfig` and the old Config. The migration was the first target to level the fact source: as long as the entire chain is called to use the new Provider Config, Account Config and Credential facts, the old dependence will not be retained until the abstract of the final Usage domain; the internal responsibilities of post-migration discovery can be treated as a separate reconstructed continuum.

When the UI has selected Usage Source, the request should be complete and non-sensitive as a source:

```text
Usage Source
├─ providerId
├─ accessId
├─ organizationId?
└─ projectId?
        |
        v
UsageStatsService
        |
        v
Authentication of the request period
├─ Personal Coding Plan -> Account Credential Store
├─ Team Plan            -> Team Plan Request Key Resolver
└─ Start Plan           -> OAuth / PixCode JWT Store
        |
        v
Usage / Entitlement API
```

Host is no longer a source of re-selection based on the old Provider array. Whether the Provider is used in model selection, whether it is selectable in the Registry, and which model the current Session is using are not filtered conditions for the Usage Source settings page. When the account provider is closed by the user, the user can query the account as long as the account connection is still in place.

If you still need to participate in the monitor/usage query, read the new Effective API Provider Config; the Account Provider's Secret is always obtained from the requested Credential/Account service. Any migration adapter can only project narrow inputs from the new Config, Account and Credential fact, and cannot read back the old Config or old Provider Snapshot.

The Usage path of a known Account Plan can continue in this round using existing provider ID/family and service address logic, but no longer using the model Endpoint to guess the account plan type. The use route is further into the Official Config, leaving the subsequent reconfiguration to the use domain, without blocking the old Provider from actually leaving.

### The round of border implementation

- The following is added to the Coding Plan Usage / Entitlement request `accessId`, maintaining the existing Team organization/project:
- `account providerUsageQuotaProvider` delete `IModelProviderService` dependencies, as well as `getAllCached()`, `refreshCodingPlanApiKey()` and `ModelProviderConfig[]` read.
- Personal,Team,Start Plan replicate the existing Credential Store,Team Key Resolver and OAuth Token Store respectively; do not copy the new Secret cache.
- Keeping settings pages, sidebars, Composer, plan reset and existing cache refresh behaviours.
- This round does not require a perfect, universal Usage Source/Authorization framework. After the leveling, if the `account providerUsageQuotaProvider` is still mixed with multiple responsibilities, it is separated separately.

The standard is that when deleting the old Provider Config with the Provider Service, Usage/Entitlement will no longer constitute a block and will not reintroduce the old fact source via compatible fallback.

## 9. Provider Access, API and Model API Adapter are layered

> Ruling state: Partly replaced; Provider `access/api` sub-layer continues in effect, with `ModelConfig.apiAdapter` withdrawn by the ruling of 11

### The background

Previously, Provider Config used a `kind` to simultaneously express an API Key or accountaccess, and then lay `apiFormat`, `baseURL` flat on the Provider; the model side placed `reasoningMapping` directly on the ModelConfig. This will blend together how to get a call qualification file into which public API the model uses and which fixed adaptive behavior files are in the API.

### The ruling

Provider Config is broken down into two positive configurations:

```text
ProviderConfig
├─ access.type
│  ├─ api-key
│  └─ account
└─ api.type
   ├─ anthropic-messages
   ├─ openai-responses
   └─ openai-chat-completions
```

The field is unified using `type`. `access` expresses the call qualification source, and `api` expresses the public request protocol; the internal adapter type is still an execution implementation, not entering external Config.

The bill then further decided to consolidate the fixed behavior associated with the model and API combination into `ModelConfig.apiAdapter`. Subsequent audits of the AI SDK, GLM real interface and the manufacturers' official Anthropic compatible interface suggested that this layer blends protocol-induced behavior, manufacturers' logic parameters mapping and message playback, and ultimately only leaves `reasoningMapping` with a field that needs configuration. The following structure is reserved for the following sections of the ruling, which are currently designed in accordance with 11:

```ts
interface ModelConfigRule {
  providerMatch?: string;
  modelMatch: string;
  apiMatch?: string;
  config: ModelConfig;
}

class ModelConfig extends ConfigOverlay {
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
  apiAdapter?: ModelApiAdapterConfig | null;
}

class ModelApiAdapterConfig extends ConfigOverlay {
  reasoningMapping?: ReasoningMappingConfig | null;
  preserveThinking?: boolean | null;
  reasoningContentField?: string | null;
}
```

`apiMatch` uses the same pattern matching semantics as `providerMatch`, and the rule is executed in sequence, with the result of the resulting hit item continuing overlay. `preserveThinking` and `reasoningContentField` are fixed API adaptive behaviors, not user-selectable Model Options. `modelMatch`

Provider Config combines the old `kind/apiFormat/baseURL` structure with `access/api` and the `apiFormatMatch/reasoningMapping` with `apiMatch/apiAdapter`. Official, Personal and Account still use the same ProviderConfig Overlay; the Account layer only adds accountconnection and currentmodel members, without persistencerequestcredential. The Schema version used in the development branch intermediate does not constitute a release contract, and the final version is unified by the next ruling.

The Anthropic API for GLM-5.2 and GLM-5.3 is standard adaptive thinking + effort, not budget. GLM-5 - Turbo temporarily retains existing 1024 fixed-budget compatible behavior. The reasoning dialect and reasoning are played back in OpenAI Chat by using the `apiMatch` rulewrite `apiAdapter`; Anthropic Messages and OpenAI Responses follow their respective official protocols.

## 10. Personal Config maintains its original path and is first released with Schema Version 1

> State of decision: Confirmed; replacing the independent philepath and version migration chain in the development phase

### The background

The development phase of the M 2 has written the new Personal Provider Config independent `provider-config.json`, and with the internal Schema adjustment, the next round of structure is also prepared using v 5. This allows verification of adjacent version migrations during development, but these formats have never been officially uploaded and do not need to be a long-term maintenance history version of the product. 1 2 3 4

At the same time, the original model Provider configuration of the official desktop user is now located in:

```text
~/.pixcode/v2/config.json
```

The newly built `provider-config.json` will change the physical path users are familiar with and cause the authorization switching issues for the new and old two files. In the end, the architecture does not need to be bounded by changing the domain name expression.

### The ruling

Personal Provider/Model Config continue to use the original `config.json` file name and path, without introducing the official `provider-config.json`:

```text
Old format ~/.pixcode/v2/config.json
        |
        | Before migration, complete backup
        v
The Path ~/.pixcode/v2/config.json
└─ New ProviderConfigDocument
```

Before the migration starts, the user's original configuration must be fully copied to the same directory backup. Backup success is the default condition for modifying the original file; backup failure is stopmigration, not covering the original configuration. The backup file cannot be silently covered by an existing backup, and the specific backlinks and conflict names can be determined by the Repository in implementation.

When the first release of M 2, preparation is completed, the new Provider Config document uses:

```json
{
  "schemaVersion": 1
}
```

The v 1 v 5, which appeared during the development phase, is an unreleased intermediate format. M 2 delete the long-term compatible branches and public version narratives that remained for these internal versions at the end of the 1, to finally complete the Schema as formal v 1. The format changes after the actual release are from v 2 migration to v.

The ruling does not require that the design be compatible with the unofficially open Standalone CLI history format. Internal evaluation users can adjust the configuration; if Entry executes a file migration, it must also follow the data security sequence of the pre-backup, post-atomic replacement, and post-atomic backup.

## 11. Withdrawn Model API Adapter configuration layer, Reasoning Mapping directly belongs to ModelConfig

> The judgment state: partially supplemented by paragraph 12, 13; withdrawal of the conclusion of `ModelConfig.apiAdapter` continues to be valid, the prerequisites for `reasoningMapping` are defined in semantics by paragraph 12, and the specific level of GLM-5 -Turbo by paragraph 13

### The background

The 9 decision added `apiAdapter` to the `ModelConfig` and planned to carry `reasoningMapping`, `preserveThinking` and `reasoningContentField`. The Commission has also confirmed that the three issues are actually different:

- `reasoningMapping` describes how the Reasoning level of user selection forms the request parameters required by a specific Provider/Model/API;
- The saving and playback of Anthropic Thinking Block, Signature and OpenAI Responses Reasoning Item is inherent in the corresponding protocol.
- `clear_thinking` in GLM OpenAI Chat is a specific request parameter that can be directly the output of `reasoningMapping`.

The AI SDK is already able to convert `reasoning_content` between the OpenAI Compatible message and the standard Reasoning Part, and the Anthropic Adapter is also responsible for the protocol playback of the Thinking Block and Signature. Therefore, the configuration layer does not require a declaration response field name or a repeated expression of the message relay policy.

The verification of the official Anthropic interfaces of the manufacturers also shows that the basic Messages structure is more uniform, but Reasoning controls are not uniform: DeepSeek, Kimi, MiniMax, Qwen and MiMo use different switches, levels or budget semantics respectively. `reasoningMapping` is therefore still valuable, but it is mapped by protocol parameters in Model Config Rule selection, and is not an independent Model API Adapter configuration object.

### The ruling

The `ModelConfig.apiAdapter` and `ModelApiAdapterConfig` have been withdrawn. `ModelConfig` is flattened and the selectable `reasoningMapping` is placed directly in:

```ts
class ModelConfig extends ConfigOverlay {
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
  reasoningMapping?: ReasoningMappingConfig | null;
}
```

The `ModelConfigRule.apiMatch` continue to be retained. It works with `providerMatch`, `modelMatch` to determine which provider, model and public API `reasoningMapping` is applicable to:

```text
providerMatch + modelMatch + apiMatch
                    |
                    v
            ModelConfig Overlay
                    |
                    v
             reasoningMapping
```

Provider Adapter continue to exist when running. This withdrawal is the `apiAdapter` packaging layer in the configuration Schema, without changing the execution boundaries of Anthropic, OpenAI Responses and OpenAI Compatible Adapter.

12 further confirms: The standard OpenAI Responses, Anthropic Messages and OpenAI Compatible Reasoning parameters mapping should also be specified by Official Config. When running, Adapter continue is responsible for executing the protocol and relaying the message, and no longer hides a set of default policies that generate request parameters from `reasoningLevel`.

`preserveThinking` and `reasoningContentField` withdraw from the target Config:

- GLM OpenAI Chat requires the `clear_thinking` directly write the corresponding level of `reasoningMapping`;
- Reasoning The analysis and playback of the content is done by the messagemodel and the Adapter, not by the field name specified by Config;
- History DeepSeek/MiMo empty `reasoning_content` compatible patchcontinue separate audit, not expressed through the above field.

The Anthropic API of GLM-5.2 and GLM-5.3 uses the modern `adaptive thinking + effort`. GLM-5-Turbo uses adaptive thinking as well, but without compromising effort levels; specific basis and mapping see 13. The three of them did not send a fixed budget. GLM-5 - Turbo has verified the real interface through the account provider Coding Plan, covering the second round of single-cycle requests, current AI SDK analysis, Tool Call, Thinking Block, Signature and Tool Result. Therefore, the provisional conclusion that 9 is preserved for GLM-5 - Turbo in `1024 fixed budget` is withdrawn.

## 12. Reasoning Mapping is a must-have AI SDK Provider Options mapping.

> The final decision state: Confirmed; the model declaration `reasoningLevel` must be provided in full `reasoningMapping`

The model of call using the AI SDK is used within PixCode. OpenAI Responses, Anthropic Messages and OpenAI Compatible are executed by the respective AI SDK Provider. `reasoningLevel`, the user selection unified, is responsible for converting this level to the current AI SDK Provider Options: `reasoningMapping`

```text
reasoningLevel
        |
        | reasoningMapping
        v
AI SDK Provider Options
        |
        v
AI SDK Provider
        |
        v
model API
```

When `ModelConfig.optionSpecs.reasoningLevel` declaration has an optional level, the `ModelConfig` that finally becomes effective must simultaneously provide `reasoningMapping` and cover all the optional levels. The default mapping of the standard API also writes Official Config, which is not hidden in the Adapter code.

For example:

```jsonc
// OpenAI Responses
"reasoningMapping": {
  "high": {
    "reasoningEffort": "high"
  }
}
```

```jsonc
// Anthropic Messages
"reasoningMapping": {
  "high": {
    "thinking": {
      "type": "adaptive"
    },
    "effort": "high"
  }
}
```

```jsonc
// GLM OpenAI Compatible
"reasoningMapping": {
  "high": {
    "reasoningEffort": "high",
    "clear_thinking": false
  }
}
```

`reasoningMapping[level]` is the internal object of the Provider Adapter when running current, and is related to the Reasoning AI SDK Provider Options. It does not contain the `openai`, `anthropic`, and other AI SDK namespaces, nor is it the final HTTP Request Body. When running, the Adapter is placed in the correct Provider Options namespace based on the current API type and encoded by the AI SDK Provider into the actual protocolfield.

`reasoningMapping` is directly related to `ModelConfig`:

```ts
class ModelConfig extends ConfigOverlay {
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
  reasoningMapping?: ReasoningMappingConfig | null;
}
```

The map only contains Reasoning-related Provider Options such as `reasoningEffort`, `effort`, `thinking`, `enable_thinking` and `clear_thinking`. API Key, Header, Base URL and other model request parameters are not included in the map.

## 13. GLM-5 - Turbo only provides the Thinking switch.

> Ruling state: Confirmed; replacing the part of the GLM-5-Turbo with the effort string in item 11

The official documentation of the WIS spectrum specifies the declaration GLM-5 - Turbo support `thinking.type = enabled | disabled`, default activation; when activated, model dynamics will judge whether thinking is needed. The official support range for `reasoning_effort` starts with GLM-5.2 and does not include GLM-5-Turbo. The real interface can accept a parameter, not the same as a public contract that the parameter has become a model.

The `reasoningLevel` of the GLM-5-Turbo therefore only includes:

```text
enabled
disabled
```

The OpenAI Compatible API is mapped using `thinking.type`. PixCode is a long-chain coding agent that uses `clear_thinking: false` simultaneously when starting thinking, and is run by the message model and the Adapter in full, original, and sequential relay history `reasoning_content`. The behavior is fixed protocol configuration, not user option exposure.

The Anthropic Messages API is mapped to `adaptive` and `disabled`. `effort` is not sent when it is opened, and the service end adopts a default reasoning policy; at the same time, it does not send a fixed budget. `budgetTokens: 1024`, which was previously used for the compatible old AI SDK, did not enter the new Official Config.

GLM-5.2 and GLM-5.3 continue to provide effort levels within their respective official support scope and are not affected by this ruling.

## 14. The time-to-use task uses the Builtin Provider and the authenticationmaterials that are input by Turn

> Confirmed; regular account authentication and routine task authentication using different source boundaries

### The background

The current time-to-send task is set up by the Host with a `turnRuntimeModel` before each sending. It also contains static configuration of the Provider and Model, and the API Keys, Ticket and Headers used to execute the application. Core Worker temporarily adds it to the Registry Overlay, executes the Model for the current Turn create, and after the Turn restores the previous Runtime Model and cleanup Overlay.

The link already has a running semantics for each turn using a fixed authentications snapshot array, but it assembles and transmits static Provider facts with dynamic authenticationmaterials and relies on temporary `setModel`/restore logic.

### The ruling

The authentication of an ordinary account provider is based on the core worker/cli process of its own account request author service. Host or other Entry only submits `ModelSelection`, not with Submission to input or cover the API Key, Headers, Provider Config or Model Config of ordinary Account Providers. CLI creates a model based on its own Registry and receives a dynamic credential for currentconnection from its authentication service when a real request occurs.

```text
Host / Entry
└─ ModelSelection
        |
        v
CLI Registry
        |
        v
CLI Account Request Auth Service
        |
        v
Model Request
```

Current Desktop Worker retrieves normal Account authenticationmaterials from the Host through the protocol, which are part of the migration period links that need to be withdrawn; it does not constitute a second source of facts in the target architecture.

The Provider for the time-to-task is replaced by the Builtin Provider for Official Config management. Its static facts such as Provider identity, API type, Base URL, model list, Model Properties and Option Specs are entered into the official Registry. The Provider is used to execute the time-to-time task and does not appear in normal model selection and settings interactions.

When the Host sends a message, only the dynamic authentication materials needed to be added to the turn are added:

```text
Builtin Provider (Official Config/Worker Registry)
├─ Provider with Model Static configuration
└─ Not including this execution Secret

Host Send them Turn
├─ ModelSelection
├─ API Key
└─ Headers
   ├─ Coding Plan API Key
   ├─ Off-Peak Ticket ID
   └─ Other requirements for this implementation Header
```

Core Worker uses the Builtin Provider in the Registry, this time `ModelSelection` and the input authenticationmaterials to create the normal `Model`. The Model is explicitly delivered to the current Agent Loop, Model Step in the Loop and automatically Compact continue using the same Model and authenticationmaterials.

```text
Worker Registry In the middle Builtin Provider
        +
ModelSelection
        +
The book Turn of API Key / Headers
        |
        v
      Model
        |
        v
   Agent Loop
```

The authenticationmaterials do not write official config, personal config, registry view or session persistent state. It is only valid for this Turn and cannot be used to continue the execution after the Turn is over. The Model does not change the user's Session Model Selection or App Recent.

### Ticket expiration and resumption

Current `3102` Ticket expired semantics is reserved:

```text
current Turn Received 3102
        |
        v
current Turn End of the day
        |
        v
The same Off-Peak Task Back to the drawing board queued
        |
        v
Host Re-acquired Ticket
        |
        v
In the same Session submit Resume Turn
        |
        v
New Turn The newly introduced API Key / Headers Create new Model
```

This is the same time-locking task and the same session's new Turn/Agent Loop, not the replacement of the Ticket in the running Model. The failure of a normal JWT or API Key authentication is not automatically equivalent to `3102`; whether or not it requires automatic re-running is not covered in this ruling.

### Execute the model change banner

The model switching banner is determined by the actual use of the adjacent execution segment. Each Agent Loop has its own Execution Model; the Guide forms a new execution segment when the Model is switched in the Loop. At the start of the new execution phase, the system compares its `providerId/modelId` to the previous execution phase: the display model switches banners with different identities, and the same identity is not displayed. The reasoning level change is not considered a model identity change alone.

```text
The previous paragraph Execution Model
              |
              | Comparison providerId / modelId
              v
The current execution section Execution Model
              |
              +-- The same: No display banners
              `-- Display model switch banners
```

The time-model enters the execution model sequence according to the same rule, without the need for the time-task banner state:

```text
It's normal. Turn A
    |
    v
The time of the fire Turn Idle       -> A with Idle It's different, the display. A -> Idle
    |
    v
The next normal Turn B      -> Idle with B It's different, the display. Idle -> B
```

If the new execution phase has not started after the shutdown task is over, the system will not restore the display to A ⁇ in advance. No Model is currently being executed; the next round of actually creating A or B, then generating a banner based on the actual Execution Model. This allows the user to change Session Selection from A to B during the time-out task, and the timeline will display `Idle -> B` naturally without actually executing A.

Session Model Selection is solely responsible for the subsequent execution of the create Model, not as a fact source for the banner. Each turn requires persistence to the actual Execution Model identity; real-time projection and cold restore are both from the same execution sequence. `lastExecutionModel` only represents the previous actual execution model, and does not assume the permanent state of Session Selection.

The banner uses a clear public entry point:

```ts
recordExecutionModelChangeMarker({
  modelRef: activeModel.modelRef,
  traceContext,
});
```

This entry point only compares the current Execution Model of this Session with `lastExecutionModel`, which has a persistence `model_change` Marker when `providerId/modelId` changes. The regular host Agent Loop starts, the regular host Agent Loop starts, and the new Guide Model actually calls it when it comes into effect from the next Model Step. If you use the entry point again, Subagent will write its own Child Session. Title, Memory, Wiki, Verifier, etc. are not called by independent model tasks.

The entry point does not create or change the Model, nor does it modify Session Selection, Provider Config or Registry.

The Execution Model is effective when the Model creates success and officially enters the main Agent Loop, or when the Guide officially enters the new Model Step. The first is the `recordExecutionModelChangeMarker()`. If Model createfailure, or Submission is blocked by a border such as Admission, Hook, before entering the Agent Loop, no new execution model baseline is created. The Loop can be used to create a banner even if the first Model Request is cancelled after entering the Loop.

`3102` is the new Turn of the same time-task. If the new Turn continue uses the same Idle Model, the execution model identity does not change, and the middle banner does not add; the next execution phase that really starts after the entire time-to-time task is compared to Idle.

### The boundaries of authentication

The task does not extend the responsibilities of the regular Account Request Auth Service. It first duplicates the Builtin Provider static fact in the CLI Registry; if the current stage is difficult for the CLI itself to obtain the full set of dynamic materials required by the service at the time of the service, the Host can input the execution-scoped Request Auth with this Turn. The input only expresses authenticationmaterials and Ticket executed during the time of the check, and does not carry a static configuration of Provider or Model.

Subsequently, if CLI can naturally obtain JWT, Coding Plan Key, etc. materials, it can continue to reduce Host input; this optimization does not change the already confirmed boundaries, nor does it block current migration. Off-Peak Ticket is obtained from the Host Scheduling Service and continues with this Turn.

The execution period authentication needs to meet:

- Regular Account Providers use the CLI Account Request Auth Service at all times and do not accept external authentication coverage.
- The time-to-task allows the Host to input API keys, header and ticket with this turn;
- Authenticationmaterials between different Turn and Concurrency executions must be isolated;
- Model uses fixed authenticationmaterials within an Agent Loop;
- After the turn ends, failure or cancellation, the authenticationmaterials must exit the available state;
- Provider and Model still execute model request protocols exclusive to the time-task by unifying the ModelFactory and Adapter links.

## 15. After the process Registry enable, the old Workspace Catalog withdrew from the Provider Authority

> State of the ruling: Confirmed and completed

The process Registry is available from the Official, Personal and Account Config build Provider and Model. The old Workspace Catalog continues to participate in member judgement, attribute sync or project merge, which will allow Host Snapshot to be re-purposed as a second source of fact. The problem cannot be delayed overall because the code is in the old protocol compatible layer; any part that affects the normal long-term Provider is within the M 2 current high-performance port range.

The border after confirm is:

```text
The process Registry Enabled
├─ Provider / Model Members       -> Registry View
├─ Model Properties / Options -> Registry Model
├─ Models switching availability             -> App Registry View
├─ Current execution context window  -> current App Runtime / Model
└─ Provider revision          -> No more using the old one Workspace Catalog revision

Workspace Settings
└─ Workspace default / last-used / mode The interaction state
```

The `runtimeModel`, which hosted the old protocol, no longer writes the Workspace Catalog during the Registry process and is no longer used as a supplement to the regular long-term Provider. When the migration period is over, `runtimeModel` is shortened by the subsequent snippet to ModelSelection,Request Auth and Ticket; it is not a reason to keep the normal Workspace Provider Snapshot.

The present Protocol also confirms the following principles for implementation:

- `syncAppWorkspaceModelCatalog()` no longer installs old overlay or covers Runtime in the process Registry mode;
- App initialization is no longer generated by the old Workspace Catalog `bootstrapModelConfig`;
- Session preflight and switch between Providers from Registry-backed `app.listModels()` to judge current members;
- `workspace/readState` is returned to `settings.model` only, the old `modelCatalog` protocolfield,Provider projection and revision have been deleted;
- The app no longer opens `setModelCatalogOverlay` and no longer saves the Workspace-level Provider/Model Overlay; single execution such as in-game is still accessed through a separate Turn Overlay and will not restore the long-term Workspace Catalog;
- `createPixCodeApp` must be injected into the Process Registry; test uses the explicit test Registry with the internal tool and no longer enters the old Runtime Model Config installation by missing the selectable parameters;
- context window for cold restore usage using the current App Runtime model property;
- `workspace/readState` is a purely projection interface that does not receive `runtimeModel`, nor modify Active Session;
- `workspace/setDefaultModel` only writes ModelSelection and does not receive the Provider running snapshot;
- V 4 `createSession` and `switchModelConfig` only submit ModelSelection; the target provider is no longer accepting the return of the Host `runtimeModel` by worker registry validation;
- The Repo Snapshot sidebar uses only the Selection or execution-scoped Model clearly carried by this command; in the absence of this, it allows the model metadata to be empty and no longer reads the `workspace/readState` Guess Provider.
- The default, last-used, mode, etc. selection/interaction state can still be stored in Workspace Settings, and is subsequently enclosed by Interaction design continuue, without confusion with the Provider static fact.

Cleanup that does not directly affect the current Registry Authority can be re-routed, such as delete the old hot update auxiliary function of the caller that no longer exists, reconstruct the time-to-time authentication, and switch semantics within the Submission and Guide/Loop atoms. The criteria for determining whether or not a current binary track can be reduced are not the first phase to be marked.

## 16. M 1 / M 2 Product semantics for independent decision making

> State of the ruling: Confirmed

Five autonomous decisions that emerged during the implementation and review process are now officially recognized by product semantics.

### Model Property is a unified check before a request is sent.

The caller can read the Property selection execution policy in advance; the model will still check the actual Request again before sending the request. When request uses model explicit declaration for unsupported images, PDFs, videos, tool calls or structured outputs, Model returns a specified error.

The ModelConfig of the target Registry must be complete, and ultimately not retain `unknown`. Current image, PDF and video fields allow `undefined`, simply because the default configuration and user-initiated settings capability are not perfected: only the transition period is clear that `false` will block the request, and the missing value will be temporarily released. When the corresponding configuration migration is completed, the field is changed to compliant and deletes the compatiblesemantics.

### The Independent Modeltask has been extended to reasoning

Title,Git Commit Message and Memory Selector have closed reasoning before reconfiguration, so continue using the derivative Model of close reasoning. This reconfiguration does not change the product policies of these tasks, nor does it allow them to bypass the Model to directly modify the Provider parameters.

### Account query by Provider Save last-known-good

The remotequeries for Start Plan, Personal Coding Plan and Team Plan produce `available`, `unavailable` or `unknown` respectively. In some ways, `unknown` retains only the previous success result of the Provider; the other Providers have already obtained the determined resultcontinuerelease. Specify that `unavailable` will delete the corresponding Provider.

### Target Design does not retain Temporary Provider

The time-to-task is from the CLI Registry selection Official Builtin Provider and the required Request Auth and Off-Peak Ticket are received with the Turn. Submission does not carry the full ProviderConfig or ModelConfig. While the 2 is still in existence, the `runtimeModel` is a narrow-ended compatible input that does not constitute a new source of fact.

### Account Provider's user visibility remains current

This reconfiguration maintains current Provider number, Personal/Team connection switching and model visibility, without introducing multiple product formats such as Team and Personal that appear simultaneously in model selectors. The internal enclosure of Config,Registry and Request Auth cannot change this behavior.
