# Provider configuration and Registry

> State: Current Effective Design
>
> Recently updated: 2026-08-26

Provider Registry answers two questions: what complete Providers/Models exist in the current environment, and what complete configurations of the corresponding bid and validation can be rejected in a given ModelSelection. The create of the Model is the responsibility of ModelFactory.

```text
PixCode Built-in Provider Templates + Account Providers
              |
              v
Account Built-in Provider Config + Personal Provider Config
              |
              v
    Effective Provider Config ------------------+
                                                  |
PixCode Built-in Model Config Rules                |
              +                                  |
Personal Model Config Rules                      |
              |                                  |
              v                                  |
Effective Model Config Rules --------------------+
              |
              v
      Provider Registry
      ├─ ordered Provider / Model View
      ├─ lookup by providerId / modelId
      ├─ visible Settings / Selection projection
      └─ validate selection
              |
              v
         ModelFactory
              |
              v
         Active Model
```

Registry management static, Provider/Model View that can be reconstructed. Token, Ticket, one-time security validation Header, network state, balance, limit flow and end-of-service final authorization are processed during the request period, not entered into the Registry.

## Source of input

### PixCode Built-in Provider Config

PixCode provides Provider Template and account Provider declaration for the product. The domain, code and physical name are unified using `pixcodeBuiltin*` / `pixcode-builtin`; the releasefile is `config/provider/pixcode-builtin.json`. `official` is not a pseudonym for this Provider Config chain and does not retain a compatible entry point. The first is the "Switch" (Switch) and the second is the "Switch" (Switch). [`../../steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md`](../../steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md)

### Account Built-in Provider Config

AccountProviderService only reads the Provider of `access.type = "account"` in PixCode Built-in, projecting the Account Built-in Provider Config based on current account, plan and team connection. It was included in the Overlay after PixCode Built-in, before Personal:

The Provider Config Snapshot must be carried with `pixcodeBuiltinRevision` and `personalRevision` respectively; the Account Snapshot must be carried with `basedOnPixCodeBuiltinRevision`. The Registry can only be parsed and released if the two are equal:

```text
B0 + A0
   |
   | Built-in -> B1
   v
B1 + A0  -- Unreleased, Continued service Registry
   |
   | Account -> A1 basedOn B1
   v
B1 + A1  -- Atomic releases
```

This revision only proves the derivative source of the client account overlay, and does not require the account service end to share the version with the Built-in release interface. The Personal-only update does not change the `pixcodeBuiltinRevision`, so continue to immediately parse the currency tab. The process can generate the same revision, account provider all overlay of `access.entitled=false` based on the current Built-in, before the official Account Snapshot is launched, and complete Registry ready in a fail-closed manner; wildcard revision is prohibited.

```text
PixCode Built-in account Provider
        +
current account connection
        +
entitlement result
        |
        v
Account Built-in Provider Config
├─ access.entitledCurrent structured selection and account rights are allowed
└─ builtinModelIdsWhen the interface is actually available
```

Account does not read, restrict or rewrite Personal-only Provider, does not provide model Properties,Reasoning,context or max output. Account Built-in Config does not save account tokens, runtime keys or header. Account Connection is the source authority for the above connectionfield; Account Built-in Provider Config is the structured snapshot of the Provider's execution side.

### Personal Provider Config

Personal save by Template create or fully custom Personal Provider, and final coverage of Account Provider that allows modification. The standard API Provider can save the API Key here. Personal sharing field level overlay language; normal settingswrite maintains `modelIds`, and does not provide modified `builtinModelIds` interaction. This is a maintenance task, not a Source field permission system.

### Model Config Rules

PixCode Built-in and Personal Model Config Rules are spelled in the order of the array, Personal is followed. Rules only parse members of the Effective Provider source-aware Inventory, and do not add or remove the model from the Provider. Only Built-in identity is retained when renamed across sets; the Personal exclusive Rule of the same `providerId/modelId` is still the normal overlay of the Built-in Model by the user.

## Two rounds of analysis

### First round: Provider

```ts
const effectiveBuiltinProviders = pixcodeBuiltinProviders.overlay(accountBuiltinProviders);
const effectiveProviders = resolveProviderTemplates(
  pixcodeBuiltinProviderTemplates,
  effectiveBuiltinProviders,
  personalProviders,
);
```

Overlay retains the previous layer's location of the key; the back layer is covered with the same key by the field; the back layer adds new keys in its own order. Model members overlay a shared list by ownership combination, not by name:

```text
PixCode Built-in builtinModelIds
      |
      v  Account Built-in Full list coverage when provided
Effective Built-in builtinModelIds
      |
      +------------------+
                         |
Personal modelIds -------+
                         |
                         v
             source-aware Model Inventory
```

The Account Built-in model set is the dynamic member fact that the account Provider current allows to use. Personal can still declare its own `modelIds`, and the server makes final authentication and authorization when it makes a real request.

The two member fields remain in a sparse triad in Config; when Inventory is generated, the final missing or `null` collection is unified into an empty array. The free assembly is legal. The same set is retained repeatedly for the first time; Built-in-wins are used repeatedly across sets, producing only one Built-in identity. Normal Settings Prohibits manufacturing duplicates, and save the relevant Provider normalises duplicates and stale items. Repeat will not create conflict DTOs and will not invalidate the entire Provider.

### The second round: Model

```ts
const effectiveModelRules = new ModelConfigRules([
  ...pixcodeBuiltinModelRules.rules(),
  ...personalModelRules.rules(),
]);

for (const [providerId, provider] of effectiveProviders) {
  for (const entry of resolveModelInventory(provider)) {
    const modelId = entry.modelId;
    effectiveModelRules.resolve(providerId, modelId, provider.api?.type);
  }
}
```

Finally, `api.type` participates in the Rule matching, so Personal's coverage of the Provider API changes the final Option Map and the original Request Body field. Renderer, Shared Factory, Protocol and Adapter do not write business specifications according to modelId; use the Built-in Rule declaration when required to provide default by name agreement.

## Integrity

Registry returns validation Effective Provider Config and each Effective Model Config before release Provider.

Resolver calls the only complete type of createentry point and duplicates its combined result to generate a Resolved/Settings diagnosis or executable Registry Value. The failure candidate can be fixed in Settings but cannot enter the Registry; after success, the downstream cannot again consider the Properties or Option Specs as optional. The complete type is simply a type expression of the validationresult, not a new configuration layer, persistence object or independent authority.

All Providers, regardless of `visibility`, must have:

- `access.type`;
- `api.type`;
- The following information is provided by the following: `api.baseURL`
- Resolver has generated a legitimate and orderly Model Inventory from `builtinModelIds` and `modelIds`;
- Each executable identity has the required fields for the complete `enabled`, `properties`, `optionSpecs` and current types.

Registry release types are `RegistryProviderConfig` and `RegistryModelConfig`. They are statistical types of expressions of the same Effective Config object through integrity validation, without forming a new configuration layer, persistence object or Runtime DTO. The Provider type only narrows down the required field of execution such as Access/API/Endpoint; membership has been projected to `Provider.models`, and execution consumers do not re-read the member array. Complete type sequencing must return to the same static structure and cannot be leaked back to Selection or Protocol via the rarefied base class `toJSON()`.

The Model ID is re-used with Built-in-wins, only releases Built-in identity; the single set is kept for the first time. The latter item is ignored when reading certainty, and the settings save is standardized when the relevant provider does not establish a conflict object or suspend second identity.

Access-specific requirements:

| Access type | Config integrity requirements                                                            | Requirements for the request period                                                 |
| ----------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `api-key`   | The following is the list of the official languages of the Republic of Moldova. `apiKey` | Using a static key in Config                                                        |
| `account`   | The whole `family + mode`                                                                | Account Request Auth from current compatibleconnection to analyze dynamic materials |

The account dynamics materials are missing not from Config incomplete, but from request period authenticationerror; the adapter must fail before sending the network request. Network inaccessibility, tokens, expiration, imbalance, flow limitations and service errors are not included in static Registry filters.

## Visibility

Provider uses a common user field:

```ts
type ProviderVisibility = "visible" | "hidden";
```

The default `visible` is. Visibility only affects user-facing Facade:

```text
Provider Registry
├─ visible Provider
└─ hidden Provider
       |
       +--> Settings Facade filters hidden
       +--> Selection Facade filters hidden
       `--> internal lookup keeps hidden
```

Hidden does not represent receipt, system permission, temporary execution or no authentication. It doesn't bypass `enabled`, Config integrity or ModelFactory. The internal product capability knows the exact selection of Registry normal lookup and creates through the same ModelFactory; without adding a special Model create interface or a second Registry.

Current unreleased `executionOnly` is simultaneously exempt from visibility and integrity, and M 4 is deleted directly and does not enter official compatible history.

## Registry View and Index

The full internal view of the Registry maintains the order and identity:

```ts
interface Provider {
  providerId: ProviderId;
  config: RegistryProviderConfig;
  models: readonly {
    modelId: ModelId;
    config: RegistryModelConfig;
  }[];
}
```

Model Config is no longer visible. `enabled=false` does not enter Registry View with incomplete models with configuration; Settings use configuration parsing results to keep these members separately, for editing and reenable.

The internal index only refers to this view:

```text
Provider[]
└─ providerById
   └─ modelById
      └─ lookup / validate
```

The index does not form a second configuration fact. Registry creates a new View and Index after each Config Source update; the Model that has been created will continue to maintain the old configuration until the end of its lifecycle.

## Settings and Selection Facade

```text
Provider Config Service ─ Personal Config ─┐
                                            ├─ Provider Settings Facade
Provider Registry ─ Effective View ─────────┘

Provider Registry
└─ Model Selection Facade
```

Settings Facade:

- The following is the list of the most commonly used methods of searching for the hidden provider:
- Keep disabled Model, edit and reenable;
- Returns Effective Built-in, Personal field, Effective Config, specifies model members of `builtin`, integrity issues, and enabled/executable/selectable;
- Provider and Model separate save: Provider only writes Personal Provider Config, single model only writes the exact Personal Model Config Rule; new,delete, rename and configure model uses atomic operations in the member domain;
- The same Provider's writing is done in user-operated order, and different Providers can parallel it;
- Save the Registry and wait for the new revision.

Selection Facade:

- Filter the hidden Provider, as well as disabled and incomplete Model;
- Do not generate candidates for `enabled=false` and incomplete models; continue to use Built-in candidate across sets;
- Candidates are selected by Provider organization;
- The following is a list of the most commonly used options: `providerId` `modelId`
- The following is a list of the most commonly used methods for managing the composer:

Selection Facade only projects visible candidates and revision/change events, and does not provide general `validate()`. Renderer can be shown unavailable but cannot be copied by the authoritative option validator. When the actual execution is started, the ModelFactory of the current agent must be updated with the full Registry validation Selection; internal product capability can be narrowly checked with the exact ID before saving or sending. Registry is used directly by internal products according to the exact ID. This difference is the View/Call Scene difference, not the security authorization boundary.

## Account Dynamic connection

Provider Config's `account` Access is only fixed to `family + mode`. Account identity, specific merchandise and Team scope are owned by Account Connection/Subscription Service and do not enter Registry or Active Model. Each request attempt is based on a statically constrained readcurrent compatibleconnection; prior failure in the network without a compatible connection or credential. The end of the service is still the final authorization authority.

## Access is interacting with the API

`access.type` describes how accessmaterials are obtained and `api.type` describes the public request protocol. The two are being switched: API Key, account connection and request period injections can be accessed through Anthropic Messages, OpenAI Responses or OpenAI Chat Completions.

```text
ProviderConfig
├─ access.type -> credential acquisition
└─ api.type    -> Adapter/request shape
```

The internal SDK types of the Adapter do not enter Provider Config. Static Header is provided by Provider Config; dynamic account or call level Header is provided by Request Auth and merges during the request period.

## Change notifications and lifecycle

Registry and subscription Config Source and Account Source:

```text
Built-in / Personal changed ─┐
Account changed ─────────────┼─> invalidate -> rebuild -> new revision
                             └─> notify Facades / Model runtime
```

The first read is ready barrier. When refreshfailure occurs, Source handles it according to its last-known-good rule; Registry does not restore another fact from the old Provider Store, Workspace Catalog or Runtime Snapshot.

For specific Source, process and refresh chains see [`runtime.md`](./runtime.md), Model create and dynamic authentication see [`model-creation.md`](./model-creation.md), settings interaction see [`settings.md`](./settings.md).

## Invariant

- The Provider Overlay is PixCode Built-in -> Account Built-in -> Personal.
- Account Built-in only reads PixCode Built-in account Provider, not Personal.
- Model Rules is built-in + Personal and acts as an Effective Provider.
- Built-in/Account Built-in maintains `builtinModelIds` and Personal maintains `modelIds`; no Source field permission system is established.
- The dual source with the ID is explicitly conflicting; the normal disabled model does not enter Selection, Settings is always visible.
- Built-in/Personal continues to execute when Built-in is with ID; conflicts Personal Precise Rule suspended.
- Provider/Model Visibility only affects the user Facade; the full enabled members of Hidden remain in the Registry.
- All visible/hidden providers use the same integrity validation, Registry and ModelFactory.
- Access access is interacting with the API protocol.
- Static Account Access only saves family, mode; Team Scope is read from current Connection during the request period.
- The UI is open edit does not change Schema Expression capability; Personal manual configuration does not accept source validation.
- Dynamic credential does not enter the Registry; the service end does final authorization.
- Config update does not change the Model already created.
