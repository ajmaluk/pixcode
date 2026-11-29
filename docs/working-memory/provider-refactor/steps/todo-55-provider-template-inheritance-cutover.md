# Todo 55: Provider Template Succeeded with the Common Built-in Provider Retired

> State: Finished
>
> The date of the event is 2026-09-01
>
> The replacement scope: Stage design of the `enabled` with the `entitled` at the top of the Provider layer. PixCode/account provider Account Family, Account Access, 49, request period credential and Off-Peak authentication boundaries continue to be valid. 50 51

## 0. Current ruling summary

- Provider Template is not a Provider, but simply create a Built-in configuration baseline for Personal Provider time-reference; the same template can create multiple independent instances.
- All non-Account Built-in Concrete Provider are retired; the PixCode API, account provider API, and other third-party providers are renamed Provider Templates.
- PixCode/account provider Family continue is retained, but only organized Start, Individual, Team, Off-Peak Account Provider; no longer includes the API plug-in connection.
- The account provider definition is provided by Built-in Release and is fixed to the corresponding Family Settings structure; users are not responsible for creating or deleting them. The `access.entitled` of Account Overlay only determines whether the current account has access.
- Provider Top Level `enabled` has finally been ruled to be completely delete; Settings placement, account rights, configuration integrity and Model `enabled` each express a single fact.
- The identity field for Account Access is determined by `access.family` renaming `access.accountType = "zai" | "account-provider"`; the existing Provider Family product structure is retained.
- Each selection of PixCode/account provider API Key and submission in Welcome creates a new Personal Provider instance and writes Key from the corresponding Template; no search, reuse or maintenance of canonical API instances.
- Template example create unified with the general `createPersonalProvider`, Provider, initial Personal Overlay, the only label with `providerOrder` in a Repository update; Welcome does not have a dedicated Provider create interface.
- Account login only processes the Account Provider, not create the default API Personal Provider; `providerSetupCompleted` only controls automatic boot reappearance and does not participate in the Provider create override, Registry or Family Selection.
- Settings does not merge the template's inheritance source with `effectiveBuiltinConfig` as one concept; `templateConfig`, `effectiveBuiltinConfig`, `personalConfig` and `effectiveConfig` each retain their own precise semantics.
- Provider level `enabled` field, Facade DTO and aluminum enabled capsules are deleted; no `executable`, `entitled` or API Key is used if the new Provider enabled is disguised.

### 0.1 Term boundaries

| Name                      | The only meaning                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| Provider Template         | Provider configuration inheritance source of built-in release; cannot be executed directly         |
| Account Concrete Provider | Built-in release account product provider; bound by account overlay                                |
| Personal Provider         | Real Provider instances of usercreate; with the only `providerId`                                  |
| Personal Provider Overlay | The user's rare configuration for real Provider save                                               |
| Effective Provider Config | Resolver combination is all-in-one for the final configuration for the source and Registry.        |
| Account Family            | Settings of PixCode/account provider account product Navigation and connectionselection boundaries |
| `access.entitled`         | whether the current account has access to the corresponding account provider                       |
| executable                | Provider/Model current Configuration complete and meet execution requirements Resolver result      |

Template, Family, Entitlement, Settings placement and executable are not interchangeable.

## 1. Target and invariant

The standard third-party provider no longer has a built-in Concrete Provider release with a concrete that has not been added but already exists. They are converted into a replicable Provider Template; users create one or more Personal Providers with independent `providerId` from the same template.

```text
Provider Template
├─ DeepSeek
├─ Moonshot Kimi
├─ MiniMax
└─ ……
        |
        | create Personal Examples; not copying official configuration facts
        v
Personal Provider
├─ providerId = deepseek-work
├─ templateId = deepseek
└─ Personal Overlay
        |
        v
Effective Provider Config
        |
        v
Provider Registry
```

Template is not a Provider: it is not entered into the Registry, model selection or created Provider list, `providerId` is not running, and cannot be executed directly. Template is just a built-in legacy of Provider Config.

This round retains PixCode/account provider Family, but narrows its responsibilities to only organize Account Providers; the API is broken down by the Family:

```text
PixCode Account Family                      account provider Account Family
├─ Start Plan                            ├─ Start Plan
├─ Individual Coding Plan                ├─ Individual Coding Plan
├─ Team Coding Plan                      ├─ Team Coding Plan
└─ Off-Peak                              └─ Off-Peak

It's normal. Provider Templates
├─ PixCode API
├─ account provider API
├─ DeepSeek
├─ Moonshot Kimi
└─ ……
```

So, here's what we need:

- `zai-api`, `account-provider-api` migrated from a fixed Built-in Concrete Provider to Provider Templates;
- Both of these templates are added to the Provider menu in the same way as other Templates, allowing multiple Personal Provider instances to be created.
- Start, Individual, Team, Off-Peak Account Provider continue by Family;
- Keeping `ProviderFamilyDomain`, Account Family Header/Connection UI, plan, quota, upgrade, account credential and Off-Peak consumption links;
- `ProviderFamilyConnectionSelection` delete `kind: "api-key"` branch and only retain Start,Individual,Team Account selection;
- The new `family: "zhipu" | "others"` is not available on this wheel, and the settings page continues using existing group structure.
- The absence of the Family Mode is interpreted as the absence of the old, deleted `oauth | apiKey` parallel mode helper. The official connection selection is still valid with the constricted Account `ProviderFamilyConnectionSelection`.

## 2. Config and Built-in Release

### 2.1 Reuse the existing Provider Config value structure

Do not add another complete set of `ProviderTemplateConfig` values. The Template Map values are directly duplicated by `ProviderConfigOverlay`; the Built-in Concrete Provider, Provider Template and Personal Provider share the same set of field schemas, overlay, nested API/Access Config and JSON round-trip.

```ts
type ProviderTemplateMap = ReadonlyMap<TemplateId, ProviderConfigOverlay>;
```

The only exception to this is the Map container with `templateId` as key, not the second Provider Config type.

Provider Config is added:

```ts
readonly templateId?: string | null;
```

The new display does not include the `family` field. The following are the current `ProviderGroup`:

- `zai-family`, `account-provider-family` continue only expresses the Family configuration attribution of the Account Provider;
- The Template create normal Personal Provider continue to the existing Personal Provider group;
- After cleaning the normal Built-in Concrete Provider, the `standard-builtin` is deleted along with the old lifecycle; the mechanical scan is used only to prove zero residues and no longer determines whether to retain them;
- No new family/other family/family names are being added or renamed to the existing family.

Repeating the same value structure does not represent Template as a Provider. Template,Built-in,Account and Personal Source use strict Source Schema separately; each Source Schema can be extended or narrowed from the shared field Schema to the Provider Config.

The template Source Schema must narrow down from the shared Overlay Schema, rather than accepting the arbitrary Provider Overlay field directly:

```text
Allow
├─ label / logoUrl
├─ api (type/baseURL/headers)
├─ access The official static structure and the apiKeyManagementUrl
└─ builtinModelIds

reject
├─ templateId(Template Unrecurring inheritance
├─ group
├─ modelIds / modelOrder
├─ enabled / visibility
└─ The truth apiKey,entitledAccount credential or request period materials
```

- The API Key Template is a normal state without a real API Key.
- Template only validates the Source structure, not calling for the complete validation of the Provider that can be executed.
- The official members of the template only use `builtinModelIds`, while the user members are only present in the Personal Provider's `modelIds`;
- The JSON writing order of Template Map is the Settings create menu order, and this round does not add another set of Template order fields.

The template set uses an independent map that is keyed to `templateId`; the Provider set continues to be keyed to `providerId`. Both containers duplicate the internal Provider Config Overlay, but the container API and variable name must clearly distinguish between the Template ID and the Provider ID.

### 2.2 Built-in Release Structure

```ts
interface PixCodeBuiltinConfigContent {
  readonly providers: ProviderConfigMap;
  readonly providerTemplates: ProviderTemplateMap;
  readonly modelConfigRules: PixCodeBuiltinModelConfigRules;
}
```

```text
providers
├─ Start / Individual / Team Account Provider
└─ Off-Peak Account Provider

providerTemplates
├─ PixCode API / account provider API
├─ DeepSeek
├─ Moonshot Kimi
├─ MiniMax
└─ Other common third-party providers
```

- `providerTemplates` is not a Catalog and does not introduce marketplace, discovery, installation or independent versionsemantics;
- `providers`, `providerTemplates` and `modelConfigRules` are the same built-in revision;
- The three parties jointly analyze, jointly release, jointly withdraw Active/LKG and prohibit distributed version applications.
- The fixed Concrete Provider identity and Family slots of `zai-api` / `account-provider-api` are deleted; the corresponding string can continue as a stable Template ID, but cannot continue as a running fixed Provider ID;
- Family does not build a bridge with Template:Family resolves Account Provider, Template creates Personal Provider.

### 2.3 Provider Overlay Order

Resolver is then configured to get Effective `templateId` from Concrete Provider according to normal Overlay semantics:

```text
Provider Template
        |
        v
Built-in Concrete Provider
        |
        v
Account Overlay
        |
        v
Personal Overlay
        |
        v
Effective Provider Config
```

There are three types of actual paths:

```text
Template Created by Personal Provider
└─ Template -> Personal

Selective inheritance Template of Built-in/Account Provider
└─ Template -> Built-in -> Account -> Personal

It's completely custom. Personal Provider
└─ Personal
```

Built-in Provider `templateId` is governed by Built-in Source declaration, Personal-only Provider `templateId` is governed by Personal Source declaration; no new Source ownership access is prohibited. Personal expressions with `null` continue following the normal overlay coverage/clearance semantics.

The Template itself does not return to the Template heir. Resolver only reads Effective `templateId` from Concrete Provider, and does not continue to interpret `templateId` in the Template value, avoiding the introduction of succession diagrams, loop detection and multi-level analyzers.

Template and Concrete Provider may differ in their Access scope. The next layer of Access discriminant is not simultaneous, continuing to use the overall semantics of the existing `overlayProviderAccess()`.

Resolver and Settings must retain the following four categories of facts and cannot be replaced by a vague `inheritedConfig`:

```text
templateConfig?
└─ templateId The official reference Template OverlayNot included Concrete/Account/Personal

effectiveBuiltinConfig?
└─ Just Concrete Built-in Provider Path exists
   └─ If it's a reference TemplateIt's the same. Template -> Built-in -> Account The result; not included Personal

personalConfig?
└─ Current is real providerId The answer Personal Rare Overlay

effectiveConfig
└─ Finally Effective Provider Config
```

Therefore, the template create purely personal provider has `templateConfig`, `personalConfig` and `effectiveConfig`, but no `effectiveBuiltinConfig`; the fully custom personal provider can only be `personalConfig` and `effectiveConfig`. Inheritance is a combination of Resolver and not a new persistence Config Source.

This is a description of the Provider Settings Provider View. The original `effectiveBuiltinConfig` in Model Settings View still states that there is no Personal Rule baseline resolved by Built-in Model Rules; even if the model is purely Personal Provider, the model baseline may exist, and cannot be deleted or falsified by the fact that the Provider layer does not have `effectiveBuiltinConfig`.

`templateId` is only included in Config Resolver, Model Rule and Settings baseline. After Effective Config is created, Registry, Selection, ModelFactory, Adapter and the request protocol are not dependent on the Template ID; formal execution always uses the real `providerId`, Effective API and Effective Access.

### 2.4 Provider Top level `enabled`

Provider top layer `enabled` has been finalized as completely delete, with no compatiblefield or phase duplex preservation. It was originally placed in the role of a Built-in Provider lifecycle and retired:

- The Template itself does not require Provider `enabled`;
- The definition of Personal Provider exists, meaning that the user has created the instance and is visible in Settings;
- Configurations such as API Key, Endpoint, and others may be temporarily incomplete, and instances can still be saved and kept in Settings, but will not become an executable Registry Provider.
- Account Providers are fixed to their respective Family and no longer depend on the expression placement of Provider `enabled`;
- Account `access.entitled` continue only indicates whether the current account has corresponding access rights;
- Model Config's `enabled` maintains and continues to control the model.

The Account Provider is a fixed-time file that describes the source of the account and settings placement: Built-in Release declaration Account Provider identity and its Family, user does not create, does not delete. It does not imply that the Provider is necessarily executable; the Account Overlay still needs to provide the fact that the current account is available, and ultimately `entitled` decides whether to enter the executable Registry together with the configuration integrity.

```text
Settings placement
├─ Account Provider: Family Structural declaration
└─ Personal Provider: Personal Definition of existence

Executable
├─ Effective Provider Configuration complete
├─ Account Provider It's still needed. access.entitled
└─ target Model enabled And complete
```

`enabled` delete must be closed once for Resolver, Config Service, Facade, Settings and test, and cannot retain the second set of placement fallback.

## 3. Model Config Rules

### 3.1 Template The exact rule

The following are added to the existing `match | provider-model` Rule union:

```ts
interface TemplateModelConfigRule {
  readonly type: "template-model";
  readonly templateId: string;
  readonly modelId: string;
  readonly config: ModelConfig;
}
```

```text
match
└─ by provider/model/api/baseURL Let's get this in line with the facts

template-model
└─ by templateId + modelId Matching Template Official default value

provider-model
└─ The truth is providerId + modelId Matching Concrete Provider/Examples
```

Resolution Input Add the option `templateId` and do not pretend to be a Provider ID with the Template ID:

```ts
modelRules.resolve({ providerId, templateId, modelId, apiType, baseURL });
```

### 3.2 Rule by configurationfield layer

Different types of Rule do not rely on a mixed JSON array to express cross-layer priorities at random locations:

```ts
interface PixCodeBuiltinModelConfigRules {
  readonly matchRules: readonly MatchModelConfigRule[];
  readonly templateModelRules: readonly TemplateModelConfigRule[];
  readonly providerModelRules: readonly ProviderModelConfigRule[];
}

interface PersonalModelConfigRules {
  readonly matchRules: readonly MatchModelConfigRule[];
  readonly providerModelRules: readonly ProviderModelConfigRule[];
}
```

Each field is still overlayed in strict writing order. Source Decoder is only used by field-fixed sequence connections to existing `ModelConfigRules` sequences; Resolver continues to run in stages, without adding dynamic ordering, buckets or priority inference according to Rule type.

```text
Built-in match
        |
Built-in template-model
        |
Built-in provider-model
        |
Personal match
        |
Personal provider-model
        v
Effective Model Config
```

- The official template difference is Built-in `template-model`;
- The official difference between the Account Concrete Provider and the Built-in `provider-model` continues;
- The user edit specific instances only write Personal `provider-model`;
- Personal Source does not accept `template-model`, and users avoid modifying the shared template baseline;
- The Rule write API continue only operates `providerModelRules`.

### 3.3 Model members with activation and shutdown

Not adding the Template exclusive `models: [{ modelId, enabled }]` or the second set of Model Config:

```text
Template.builtinModelIds
└─ Built-in Source Model members with initial physical order

Built-in template-model.config.enabled
└─ Template The model in the example is officially deactivated by default

Built-in provider-model.config.enabled
└─ Account Concrete Provider The official default is disabled

Personal provider-model.config.enabled
└─ Users are real Provider The final coverage of the case
```

`builtinModelIds` of the template is still a Built-in-owned member after entering the instance; Personal `modelIds` continue as a user member. Existing member ownership, Built-in-wins renaming and `modelOrder` Overlay continue to be reused.

## 4. Create, update and delete

### 4.1 Create

The old `addBuiltinProvider(providerId)` of the Common Third Party Provider is retired, creating blank settings Template create and Welcome API Key create are unified:

```ts
createPersonalProvider(input?: {
  readonly templateId?: string;
  readonly initialConfig?: ProviderConfigOverlay;
}): PersonalProviderCreation;
```

- The first is that the user can create a custom provider without `templateId`: create a blank custom provider.
- There is `templateId`:confirmcurrent Release exists in the template, generates the only `providerId`, writes only `templateId` with the necessary Personal Initial Overlay;
- Do not copy the Template API, members or Model Rules;
- The template rule is not generated for each instance;
- The same template can create multiple instances;
- `label` is just a seed of create menu text cases and new instance names; create whenwrite the only Personal label, such as `DeepSeek`, `DeepSeek 2`; then label all user instances, and the template rename will not rename existing instances;
- Provider Config, `templateId`, `initialConfig` (including the API Key for Welcome submit), the only label with `providerOrder` must be written in the same Repository update; no empty Provider can be created before the second API adds the Key;
- `templateId` only accepts top-level create parameters; `initialConfig` must not again carry an identity/container field such as `templateId`, `providerId` or `providerOrder`;
- createfailure cannot write `providerSetupCompleted`, semiprefect Provider or isolate order members;
- This round does not change the default model default mode of the Welcome product, which continues to run the existing model selection API and is not integrated into the Provider Config Repository.

PixCode/account provider customizes API with the same create operation as other templates:

- Each time the Welcome/API Key form is submitted, both selection matches the template and assigns the API Key as `initialConfig` to the same `createPersonalProvider` atom create operation;
- Do not search for and reuse old instances by Template, Brand or API Key, nor maintain the Family canonical API instance array;
- `providerSetupCompleted` only writes after instance createsuccess, only restricting whether Welcome appears automatically, and not restricting users from explicitly accessing the API Key process to create instances again;
- Create an example of an account login not trigger template;
- The settings page allows users to continuecreate more instances from the same template;
- create a custom API instance that does not write `ProviderFamilyConnectionSelection`, or change Account Family currentselection;
- Do not add any Template instances that are part of the bindingfield or restore logic of FamilyTemplate.

### 4.2 Update

Savecontinue uses the General Personal Provider Overlay API. The template update is distributed to all reference instances through Built-in revision; the Personal manifest sheets are finally covered.

Registry update only affects the Active Model created after; the Active Model created after remains frozen.

### 4.3 Delete

delete Personal Provider must delete atoms in the same Repository update:

```text
Personal Provider Config
Personal providerOrder Members
All the exact binding must be providerId of Personal provider-model Rules
```

Do not delete the General `match`, Built-in `template-model`, Template itself or other Provider's Rule. The existing `deletePersonalProvider -> deleteExactForProvider` atomic boundary must be maintained.

The PixCode/account provider API Provider of the template create uses the same deletesemantics as other Personal Providers; when delete, the atom cleans up its Provider, sort members with precise Personal Model Rules. Account Family Provider does not enter the normal deleteentry point.

## 5. Settings,Family and Welcome

### 5.1 Settings Template Menu

The `addableProviders` is no longer projected by disabled Built-in Provider, but by independent `providerTemplates` candidate projecting. The DTO only serves the Settings create menu, not the Registry Provider View.

```text
Built-in providerTemplates
        |
        v
Settings Template Menu
        |
        | createPersonalProvider({ templateId })
        v
Personal Provider Instance
        |
        v
Settings Provider List / RegistryFull time
```

The Settings Facade must project the fact that the settings are independent of each other in the same Resolver:

```text
templateConfig?          Template Official source
effectiveBuiltinConfig? Concrete Built-in + Account of no Personal result
personalConfig?          current providerId of the scarcity Personal Overlay
effectiveConfig          The final result
```

There is no `inheritedConfig` field that suppresses these facts. Restoredefault of Settings, modification of the identity and source of the member according to currentpathread:

- The Provider default baseline for the Template Personal example is from `templateConfig`;
- The Provider default baseline for Built-in/Account Provider is from `effectiveBuiltinConfig`;
- The full custom personal provider without the official provider baseline;
- Model default values are always resolved by the same Model Rule Resolver after excluding the instance Personal exact Rule, and cannot be viewed only in the Provider Template or rewritten as UI fallback.

These projections must ensure:

- The restoredefault is back to the correct baseline.
- Template modeldisplay is built-in-owned;
- Personal modification style only reflects Personal Overlay;
- The new model default configuration is compatible with the real Registry;
- Examples of Template missing or incomplete configuration are still visible and display Config issue.

### 5.2 Family maintained

Family is the boundary between the Account product portfolio and the connectionselection:

```text
ProviderFamilyDomain = zai | account-provider
        |
        v
The response Family page
├─ start-plan
├─ individual-coding-plan
└─ team-coding-plan
        |
        v
ProviderFamilyConnectionSelection
```

Continue to save and verify:

- Family Header, Account connection mode menu and currentselection persistence;
- Start, Individual, Team switches and restores;
- `providerFamilyDomain` sync with the loginaccount system;
- plan, quota, upgrade, account credential and Off-Peak consumption of the identity of PixCode/account provider;
- `ProviderFamilyConnectionSelection`'s `api-key` variant, fixed Provider ID and corresponding App Settings data are withdrawn;
- PixCode/account provider API Templates entered the Common Core to add the Provider Core candidate, but did not appear in the Account Family connection mode menu;
- The second `oauth | apiKey` mode state that has been deleted is not restored.

Off-Peak is still part of the account and plan product chain of the account family, but it is a hidden execution provider: it is not a `ProviderFamilyConnectionSelection` candidate, does not appear on the regular Settings Provider list, nor does it provide user editentry points. It continues to be executed by internal screening through the use of a real Provider ID and regular Registry/ModelFactory.

Within Account Access, the original `access.family` is identified as `access.accountType = zai | account-provider`; it describes the accountaccess status. `ProviderFamilyDomain` and Connection Selection describe product UI and user connection selection. The two values are the same but different functions, cannot be replaced, nor can Family state be deleted due to renaming.

### 5.3 Existing grouping remains unchanged

The new `family: "zhipu" | "others"` is not a new `brandGroup`, and the new `settingsSection` is not a replacement field.

```text
The existing settings page
├─ account providers Account Family entry point(existing preset/family path
└─ Personal Provider list
   ├─ Create a void
   └─ Template Create PixCode API / account provider API)
```

Template only changes the create source of the regular third-party provider, not to mention reworking the left-hand navigation information architecture.

### 5.4 Welcome

The independent settings that have been decided to be `providerSetupCompleted` are only expressed as the start-up bootable has been completed or skipped, and do not participate in Registry, Template inheritance, Family Connection Selection or Account rights.

The basic conditions for automatically opening Welcome:

```text
providerSetupCompleted = false
AND Current is not executed Provider
```

Welcome to the PixCode/account provider API Key:

```text
selection account providers
        |
        v
Positioning response Provider Template
        |
        v
createPersonalProvider({
  templateId,
  initialConfig: { access: { type: "api-key", apiKey } }
})
        |
        v
Atomic writing Personal Provider + order
```

It does not copy Built-in Provider, write Account Overlay, or write or modify Account Family Connection Selection. The account login is not on this link. `providerSetupCompleted` only controls automatic boot, not participating in repeat or re-boot instances.

## 6. Built-in sync with persistence

- Built-in Release Schema upgraded after adding `providerTemplates` to the Schema Version;
- Bundled, Remote, Active, LKG, Endpoint-scoped cache and materializers carry the same template;
- Remote Release Atomic substitution of `{ providers, providerTemplates, modelConfigRules }`;
- Template ID is a stable reference key; Personal instances may refer to it in the long run;
- When Publisher delete Template, the reference instance is kept in Settings, generating a `missing-template` issue and not entering the Registry.
- This round does not add Template Retired Metadata, but uses the release discipline of the Template that has already been released;
- Personal `provider_config.json` continuesave providers, modelConfigRules, providerOrder, and add only `templateId`;
- Family Connection Selection continue remains in existing App Settings, not moving to Personal Provider Config;
- This branch is not yet online and does not add alias, compatibleread or migration tools for unreleased transition forms.

## 7. Implementing the cut

### A 0. Pre-synccurrent Design and Feature Graph

Before testing and producing the code, Todo has decided to write semantics back to current fact documentation with Feature Graph, covering at least:

- `design.md`, `configuration.md`, `provider-and-model-configuration-overview.md`;
- `pixcode-builtin-provider-config.md`, `model-membership-and-enablement.md`, `settings.md`;
- The API Provider/Account Type boundary is fixed in `request-compatibility-and-access-protocols.md`;
- In the Feature Graph, the common Built-in placement, Provider enabled, Family-based API and Welcome fixed Provider seed are used.

history Todo is only a decision trace; implementation and test are for current design after updating.

### A. Config and Built-in Release

1. Provider Config/Object/Input/Overlay/JSON add `templateId`;
2. Adding a standalone Template Map with a strict Template Source Schema, replicating Map values with `ProviderConfigOverlay`, and executing a field white list;
3. Built-in Release version enhances and runs the atoms through Bundled/Remote/Active/LKG;
4. `providers` retains only all of the Account/Off-Peak Concrete Provider;
5. PixCode API, account provider API and other common third party providers are all transferred to `providerTemplates`;
6. Not new `family = zhipu | others`, keeping existing Family and settings grouped;
7. delete the Provider top layer `enabled`, and keep the `access.entitled` and Model `enabled`;
8. The `family` of Account Access was renamed `accountType`, but did not delete the Provider Family product structure.

### B. Model Rules and Resolver

1. Added the Built-in-only `template-model` Rule;
2. Built-in/Personal Rule JSON is broken down into array fields named by type;
3. Resolution Input carries the real `providerId` and the optional `templateId`;
4. The following is a list of the most commonly used methods for creating a template:
5. Source is defined by the Connection Rule, Resolver maintains a line-by-line overlay.
6. Maintaining member ownership, order, integrity, entitlement, visibility and freezing Active Model semantics;
7. Template is missing and causes an issue, not a fallback Template guess.

### Config Service and Facade

1. Generally `createPersonalProvider({ templateId?, initialConfig? })` support Template, blank custom and Welcome API Key create, and write Provider, label, order with the initial Overlay in a Repository update;
2. delete common third party `addBuiltinProvider` and disabled Built-in Resuscitation Logic;
3. Settings View replaces the regular third party `addableProviders` with `providerTemplates`;
4. Account Provider continue to run the existing Family/Account Facade; PixCode/account provider API example to run the normal Personal Facade;
5. Delete the template instance along the Provider + order + exact Rules atom;
6. Facade projects `templateConfig`, `effectiveBuiltinConfig`, `personalConfig` and `effectiveConfig` respectively; resets, modeledit and connectiontest repeat the same Resolver, without new unified `inheritedConfig`;
7. The `enabled` and the common Provider array have been enabled in the DTO delete Provider Settings; the Account planstatecontinue is expressed by the state card.

### D. UI and Product Entry Point

1. Keep Account Family Select, Family Header and Account Connection Selection;
2. delete Family-based API-option and `ProviderFamilyConnectionSelection.kind = "api-key"`;
3. Common plugin adds the Provider plugin menu from Templates create instances, contains PixCode API/account provider API and supports multiple instances;
4. Welcome Each time the API Key is submitted, a new Personal Provider is created through the same template createentry point, and the atomic save Key is used as the `initialConfig` with the General Personal Overlay.
5. The Welcome API Key path does not change the fact that Account Family selection is not available. `providerSetupCompleted`
6. Keeping the desktop, web, mobile, and theme in line with the international agenda;
7. The model selection, Automation, Subagent, Repo Wiki, queue or restorestate are not changed.

### E. Cleanup boundaries

delete:

- All non-account built-in concrete providers, including fixed `zai-api` / `account-provider-api` providers;
- `enabled` placement and Built-in Resurrection judgement at the top level of the regular third-party provider;
- The third party `addBuiltinProvider`, `addableProviders` and Overlay recreation;
- The following are the two types of forms of permission judgments:
- The newest version of the software is available in the form of a new version of the software, which is available in the form of a new version of the software.
- Provider `enabled` in the Provider Settings View/DTO, the common Provider capsule and the UI branch that is derived from it;
- delete `standard-builtin` group value; mechanical scans are used to prove zero residues and are no longer used as a determination of whether or not a product is deleted.

It's not clear.

- `zai-family`, `account-provider-family` and current Personal are grouped together;
- `ProviderFamilyDomain`, and its persistence after the constriction of Account `ProviderFamilyConnectionSelection`;
- Account Family Header/Connection UI;
- Account plans, quotas, upgrades, credentials and Off-Peak Family consumption links.

## 8. Test and acceptance

### Config / Release

- `templateId` Overlay, `null` clearance and JSON round-trip;
- Template Source accepts the official baseline without the real key and rejects the illegal structure;
- Template Source field white list rejects `group/modelIds/modelOrder/enabled/visibility/templateId` with true credential;
- Built-in Release Atomic analysis, versionreject, Remote/LKG back and forth
- Template does not directly access the Provider collection or Registry;
- The missing template instance keeps the Settings issue and does not enter the Registry;
- Template does not return to inheritance;
- The Concrete `providers` release only contains Account Provider; the PixCode API / account provider API is available in Templates.

### Provider / Model Resolver

- Two instances of the same template have the same official baseline and Personal coverage is free of contamination.
- Built-in/Account Provider can select the template;
- Personal `templateId` coverage and `null` clearance follow the Overlay;
- `template-model` is only activated by Template ID + Model ID;
- Keep the writing order in the field, and the cross-field order is fixed by Config Schema;
- Account `provider-model` is later than the Template Rule, and the Personal Rule is always last;
- Generic match, API Schema, baseURL and Active Model Freeze without regression

### Lifecycle / Settings

- The same template can create multiple unique Provider IDs and labels;
- Template label only as a seed of the name create; there are instances where Template is not renamed;
- create atomwrite Provider, initialConfig and providerOrder in a Repository transaction; failure to leave half finished products;
- delete instance atoms clear order with exact Personal Rules;
- The empty custom provider can still be configured, saved, tested and executed without the Template;
- instances of incomplete configuration are visible but not executable;
- Template baseline correctly drives default values, restoredefault, modifies the identity and member source;
- The Template Personal instance does not contain a fake `effectiveBuiltinConfig`; the four categories of Settings Config project semantics are accurate;
- The template menu contains the PixCode API/account provider API, and can create multiple instances separately.
- Family page only includes Start, Individual and Team, and no longer contains a custom API;
- Off-Peak does not enter the Family Connection Selection or the ordinary Settings list, but does not execute regression internally.
- Welcome creates a new template instance every time you save Key, and doesn't re-use the old one, and doesn't change Account Connection Selection;
- Account login does not create a custom API template instance; `providerSetupCompleted` does not participate in the instance to load.

### Family / Account regression

- `providerFamilyDomain` switched to loginrestore correctly;
- Start,Individual,Team Connection Selection round-trip correct; the old `api-key` variant is zero remaining;
- The PixCode API / account provider API Template instance is not consumed by Family Navigation or Account Resolver;
- Start model members, Individual/Team entitlement and state nonregression;
- Plan, quota, upgrade, account credential and Off-Peak read correct Account Type;
- There is no second `oauth | apiKey` mode state.
- Provider Settings DTO and UI are no longer enabled or capsules are enabled; Model enabled remains unchanged.

### Runtime / Mechanical Verify

- The connectiontest uses real requests such as real `providerId` and Effective Config.
- Providers do not have different instances of the same model ID;
- Automation, Subagent, Repo Wiki does not recognize Template;
- Desktop continuous,Web/Mobile replayable and remote workspace not new running state;
- Provider, Provider Node, Services, UI-oriented monometry and typecheck;
- Template multiple instances separate from Account Family settings E 2 E;
- `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, format check with `git diff --check`;
- `rg` / `dep:refs` demonstrates the completeness of the normal Built-in lifecycle and the cleanup enabled by the Provider;
- `rg` /test proves that the Account Family was not erased, while the API Provider and Family `api-key` branch cleanup are fixed.

## 9. Review Risks and Restrictions on Implementation

### 9.1 Template validation time

```text
Provider Template              Just do it. Source Structural validation
        +
Concrete/Personal/Account The layer
        |
        v
Effective Provider Config      It's all about integrity./Validation is possible
```

You can't fill in the Template with a fake Key, loosen the final integrity, or add a fallback to the boundary.

### 9.2 Template Map and Provider Map

`providerTemplates` uses `templateId`; `providers` uses `providerId`. The Template Map value is directly duplicated by `ProviderConfigOverlay`, without creating a complete Template Config value type; and Template ID cannot be called Provider ID in the API or variable.

### 9.3 Settings Source fact from the only Resolver

Template inheritance is not the same as `effectiveBuiltinConfig`. The only Resolver that must keep `templateConfig`, `effectiveBuiltinConfig`, `personalConfig` and `effectiveConfig`, respectively, is the Setting to read and project these facts; you cannot new a `inheritedConfig` smoothing source, nor can you let Registry, Settings and Preview write each Template at once, otherwise restoredefault, member source, modified ID and newmodefault will fork.

### 9.4 Account Family is a clear-cut invariant that ensures that the account remains open.

```text
Template Changing the path                         Account Family Keep the path
================                         =====================
It's normal. Provider Template                   account providers Account Family
Included PixCode/account provider API)                          |
        |                                 Account Connection Selection
Personal Provider Instance                       |
        |                                 Account Provider
        +------------------+---------------------+
                           |
                           v
                    Provider Registry
```

This round moved the API from Family to Template, but it cannot be deleted or reconstructed manually.

### 9.5 PixCode/account provider API Template not related to Family binding

The PixCode/account provider API is the normal Personal Provider source after entering the Template. The bridge concept of fixed Provider ID, canonical instance, Family slot or current Family API instance canon cannot be retained. Family only consumes Account Provider; Template instances are executed only through the standard Settings/Registry path.

### 9.6 Provider `enabled` and Family Placement

The presentation of the Account Provider comes from the Family structure, the presentation of the Personal Provider comes from the Personal definition. After delete `enabled`, you cannot use the API Key to determine whether or not `executable` is present or reversed; the configuration is incomplete but visible as a legitimate state.

Facade and UI simultaneously delete Provider level `enabled`: Common Provider does not display the enabled capsule; Account Provider product state is expressed by plan/connectionstate card; configuration issues are expressed by issue and executable result. The three can't be renamed enabled.

### 9.7 Rule Classification is expressed by Config

`composeEffective()` continue as a shared combination entry point. The new template still only constructs an ordered Rule sequence, and does not allow three separate orders or spellings.

### 9.8 Release and Expansion of the Tool Chain Atom

`providerTemplates` will affect the release codec, remote client, endpoint cache, materializer, formal bundle, integrity test, publisher evidence, E 2 E fixture and helper. Development environment success cannot replace formal packages and Remote Workspace proofs.

### 9.9 Template ID is not running

Template ID is the source of configuration inheritance, not the request routing identity. Selection, task persistence, ModelFactory and Adapter are not new Template branches.

### 9.10 Template ID not to be confused with Provider ID

Both Maps allow `templateId = deepseek` to be named with the same name as `providerId = deepseek`. The independent `template-model` / `provider-model` Rule must ensure that identities are not confused by string equality.

## 10. Finished the standard

- The template is strictly separate from the Provider identity, but the configuration value is replicated with the existing Provider Config;
- The template map value is directly duplicated using `ProviderConfigOverlay` and the Source field white list is specified;
- The same template can create multiple non-contaminated Personal Providers;
- Built-in/Account Concrete Provider can select the template heir;
- Built-in Config atoms contain fixed Providers, Provider Templates and layered Model Rules;
- The third party Built-in Concrete Provider, placement enabled and addable lifecycle, is fully withdrawn.
- The PixCode/account provider API enters the normal Personal Provider create chain as a template and fixes the Concrete Provider identity.
- PixCode/account provider Account Family, after the constriction of Account Connection Selection and the complete maintenance of the Account product chain;
- Family `api-key` connection, fixed API Provider ID special case and Welcome fixed overlay chain clean;
- Not new `family = zhipu | others` or another set of settings page groupings fields;
- Settings,Registry,ModelFactory and Runtime The fact that there is no second set of Provider/Model;
- Settings does not confuse Template source, Effective Built-in, Personal Overlay with the final Effective Config;
- Provider-level enabled field, DTO, capsules and implicit alternatives clean, Model enabled retained;
- Account entitlement, plan, request period credential, Off-Peak and Active Model freeze semantics are correct;
- All directions, full quantities and E 2 E evidence are submitted after the Conventional Commit.

## 11. Implementing the record

2026-09-01 has completed the switch to the Provider Template:

- The Built-in Release upgrade is the atomic version of `providers + providerTemplates + modelConfigRules`;
- All of the regular third-party providers are moved to Templates, with only the Account/Off-Peak maintaining the Built-in Concrete Provider.
- Settings and Welcome are integrated through `createPersonalProvider(templateId,...)` to create an independent Personal Provider;
- PixCode/account provider API withdrawal from Family Connection Selection, Template ID no longer serves as Provider ID when running;
- Account Registry Access uses `accountType`, the request period accountaccess factcontinue using `family`;
- The Provider top layer `enabled`, the fixed API Provider specification and the associated UI/test residue have been deleted;
- Personal Rule and Provisioning Envelope use a layered Rule structure;
- The endpoint-exclusive capability of PixCode/account provider is matched to `baseURL + api.type`, and does not depend on a fixed Provider ID.

Verify evidence: Provider/Provider Node-oriented test, affected Services/UI test, root `typecheck`, `lint` with full `test:unit`; Provider-oriented test in CLI Bootstrap with independent `typecheck` is passed. CLI Bootstrap has a total of 106 test files, and all cases related to Todo 55 are passed; the remaining 8 failures belong to the existing v 4 boundary/stale revision, official plugin resources and Marketplace baseline that rely on the real network, respectively, and are not part of the Provider Template. The actual Electron/WDIO evidence is unified by Todo 57.
