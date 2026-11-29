# Model create and request authentication

Model create has only one public link:

```text
ModelSelection
      |
      v
current Agent Registry lookup + validation
      |
      v
ProviderConfig + ModelConfig + ModelOptions
      |
      v
ModelFactory
      |
      v
Model
```

This link is used by regular session, settings page connectivity test, Subagent, Compact, Goal, Background, Repo Wiki and the Temporary Task. Visibility only affects the user Facade, not generating a second Registry, ModelFactory or execution-only create API.

## ModelSelection

```ts
interface ModelSelection {
  providerId: string;
  modelId: string;
  options?: {
    reasoningLevel?: string;
  };
}
```

Selection does not include Endpoint, Access Secret, Provider Config, Model Config, Adapter type or model capability. Registry Find the current Effective Config based on `providerId + modelId` and select Option Specs validation options.

The options in Selection are selection facts, not Provider/Model Config snapshots:

- The official Selection must carry the legal `reasoningLevel`; when creating a new missing selection, only the Host Initial Selection Resolver is allowed to fill in the `values.at(-1)` once;
- `maxOutputTokens` is not a Selection; the Agent/Calling Party explicitly decides for each Model Request based on the model's `optionSpecs.maxOutputTokens.max` and currenttask budget;
- `options: {}` is unified into a field missing, and formal Selection does not save `null`; the `null` of the patch only expresses delete coverage;
- ModelFactory only validates and freezes, does not replenish the default from Option Spec, nor rewrite Selection or any arbitrary product record.

The history run needs to record the actual value using Model/execution facts; the Option Spec cannot be used to reinterpret the old Selection with later changes.

Registry lookup is also executing the Model Config `enabled` access ban. `enabled=false`'s model can still be edited and reenabled in Settings, but cannot enter the normal candidate, default/fallback selection, or create Model through internal ID. Visibility only controls the exposure range of the user interface, not bypassing enabled.

Only the Provider has `visibility`, which is missing as `visible`. The user entry point uses the Selection Facade, only selecting the executable Model in the visible Provider; the internal product capability can use the enabled Model of the hidden Provider in the Registry with the exact ID. This difference is the difference between the candidate View, not the authentication or security boundaries.

## ModelFactory input

`ModelFactory` receives `ModelSelection` when running and completes the final validation to the current Agent Registry before actually creating the Model. After validation is passed, the internal installation layer then delivers the full input that has already been viewed to the Adapter; Adapter does not reverse query Registry:

```ts
interface AdapterModelFactoryInput {
  providerId: string;
  modelId: string;
  providerConfig: RegistryProviderConfig;
  modelConfig: RegistryModelConfig;
  options: Pick<ModelOptions, "reasoningLevel">;
  requestDependencies: ModelRequestDependencies;
}
```

`ModelSelectionFacade` users only provide visible candidates, not exposing the validation method. Internal products can use a narrow Registry check of specific Service before saving or sending, but cannot replace the final validation of ModelFactory.

`RegistryProviderConfig` / `RegistryModelConfig` is the same Effective Config statically constricted result after the only integrity boundary; Factory does not accept the sparse Overlay Config, nor does it replenish the field or prove integrity in Bootstrap/Adapter.

`ModelRequestDependencies` contains a process-level network/signature service, and also allows the installation of Request Auth Source in this execution domain. Source is the execution dependence of the Model, not Config,Selection or the new Model type; the Model takes currentmaterials from it on each request attempt. The `ModelRequest` does not add a credential field.

Factory can be used between different entries and the same registry's visible/hidden providers. Registry update only affects subsequent inputs; the Model that has been created holds the old Config,Options and execution resources, and continues to complete the current lifecycle.

## Provider Config to execute installation

ModelFactory provides the same complete Provider/Model Config reference directly to the Adapter in the Registry; Bootstrap does not copy the Provider map, nor compile the same form to execute the DTO:

```text
RegistryProviderConfig + RegistryModelConfig
          |
          | same complete objects
          v
Adapter private execution closure
├─ SDK kind / factory
├─ baseURL / static headers
├─ api static credential
├─ signing / network infrastructure
└─ model factory cache
```

Private execution of the lock does not involve independent Source, Config Overlay, model selection, visibility or model properties analysis. Adapter only has process-level network, signature, routing, retry, and other execution infrastructure; it does not have a Provider list, nor does it have `replaceRegistryConfig()` for business call-side updates.

## Access type

### Api-key

```text
Personal/Built-in Provider Config
└─ access.type = api-key
   └─ apiKey
        |
        v
ModelFactory / Adapter
        |
        v
Provider Request
```

The API Key is a static Config field. Effective Provider is incomplete and not entered into the Registry. Settings can display and fix problems; testconnection uses a formal Model after save.

### Account

```text
PixCode Built-in Provider Config
└─ access.type = account
   └─ family + mode
        |
        v
ModelFactory Fixed static account access category
        |
        v
Each of them request attempt
        |
        v
Account Request Auth Service(current compatible connection)
        |
        v
ModelRequestAuth { apiKey, headers }
```

Access explicitly save calls for the Family and Mode required to install. Account identity, merchandise and Team scope are owned by Account Connection Service; each attempt is based on static category to resolve current compatibleconnection. Prior network failure when switching to incompatible Family/Plan or withdrawing from an account; the same Family/Plan's current connection and refresh credential can be used by the old Active Model.

Start Plan, Individual Coding Plan and Team Plan can share the Account Provider infrastructure, but are independent Built-in Providers of fixed types respectively. Account Built-in Overlay is projected to `access.entitled` for current accounts only. Account Service decides how to obtain requestmaterials; the service provider decides whether or not to ultimately authorise.

The Provider top layer does not exist in `enabled`; accountplan qualification is expressed through `account.entitled`. Start Plan can also be used to return non-empty `builtinModelIds` binding members with the account interface; Individual/Team inherits Built-in members. Any such account overlay must match the PixCode Built-in revision that generated it to allow Registry to create a follow-up Model.

### Off-Peak request period Materials

```text
Provider Config
└─ access.type = account
   └─ mode = off-peak
        |
        v
ModelFactory Create common Model
        |
        v
Each of them Model request attempt
        |
        v
ModelRequestDependencies.requestAuth.resolve()
        |
        +-- Request Auth present -> Adapter request
        `-- missing              -> typed auth error before network
```

Off-Peak does not save Secret. Its dynamic materials are executed in Model create while the normal `account` Mode is analyzed by Account Request Auth Service when called.

Request Auth is dependent on request attempt read within the scope of execution:

- The user does not access ProviderConfig, ModelConfig or Registry View;
- Not entering Session Selection, App Recent or Personal Config;
- Do not enter conversation events, snapshots or logs;
- Retry can only be used or refreshed in context in the current call/executor;
- Failure to resolve network failures when missing, expired or unable to resolve.

## Header for static and dynamic

```text
ProviderConfig.api.headers          -> static headers
Account / Off-Peak request source   -> dynamic auth headers
ModelRequest / Adapter options      -> protocol request fields
```

Adapter merges and protects the authentication field according to fixed priority. Renderer, Core Business Logic and Model Config Rules are not compatible with JWT, Ticket, One-time Security Validation, Organization/Project or Provider Dialogues Header.

## The time to cook

`account:pixcode-offpeak-idle-plan` and `account:pixcode-offpeak-idle-plan` are two complete PixCode Built-in Providers; one of the schedulers is selected by the current account Family, and the Provider itself is not switching Family:

```text
ProviderConfig
├─ visibility = hidden
├─ access.type = account
├─ access.mode = off-peak
├─ api.type
├─ api.baseURL
├─ static headersIf you have
└─ builtinModelIds

Model Config Rules
└─ properties / optionSpecsIncluded per-option raw-body map)
```

Host/Scheduler sends a normal ModelSelection and provides Request Auth, Ticket and necessary attribution for this automatic Turn. It does not carry a static snapshot of the Provider/Model, nor does it establish a temporary Provider Source:

```text
Core Submission
├─ idle ModelSelection
└─ execution context
   ├─ Request Auth
   ├─ Off-Peak Ticket
   └─ optional Subagent override
            |
            v
Registry lookup + ModelFactory
            | Installing the wheel requestAuth source
            |
            v
Idle Active Model
```

Request Auth/Ticket is only valid for current mailings. After the expiration of the ticket, cancellation, failure, success, seizure or restart of the process, the Scheduler ends the current execution in the following context; after the ticket is recalled, the new Submission creates a new Model. Task queue, run and settle are not part of the Provider/Registry.

## Active Model

ModelFactory returns the Model as an unchanged executable object:

```text
Model
├─ fixed providerId / modelId
├─ fixed ProviderConfig / ModelConfig
├─ fixed Selection/Binding Options
├─ fixed account family / modeIf applicable
└─ request-time dependency ports
```

Regular Config update, Composer selection change or account global switch without modifying the old Model. Guide specifies the step boundary to create and switch to the new Active Model; the requestcontinue already issued is completed by the old Model.

The task is to create your own Loop Active Model, but not to write Session Selection. Automatic Compact uses the current Active Model; Subagent creates its own Model according to the final Selection.

## Subagent

```text
Core Server override
        >
Subagent Profile Selection
        >
Parent Active Selection
        |
        v
Registry / ModelFactory
        |
        v
Child-owned Model
```

Each Child has its own Model, without borrowing a parent-level variable. The time-task is fixed by the generic override of the Foreground Child's idle Selection and passes the current Request Auth/Ticket context to the Child request; Background is rejected by Tool Policy before modelrequest.

## Adapter

The Adapter is responsible for the Provider protocol and IO only:

```text
ModelRequest
      |
      v
Adapter
├─ API Schema serialization
├─ reasoning parameters
├─ input media validation/encoding
├─ request auth resolution
├─ retry / stream handling
└─ error normalization
```

Core does not understand `reasoning_effort`, `enable_thinking`, `thinkingBudget` or specific header names; Model Config Rules give public options to the adapter parameters to be mapped. The input-output format reads Model.properties directly, not modelId.

## Usage, Trace and error

The actual Model identity for each Requestrecord is:

```text
providerId
modelId
effective options
request source / task attribution
usage
error
```

Off-Peak taskId, Goal, Compact, Subagent and Repo Wiki are executable source dimensions and do not replace the Provider/Model attribution. Retry cannot attribute a request to another Model; if the product specifically switches Model, it must create a new Model and a new execution boundary.

## The error boundary

| Stage           | Typical error                                            |
| --------------- | -------------------------------------------------------- |
| Config parse    | schema/unknown field                                     |
| completeness    | Access/api/baseURL/models/model config is missing        |
| Selection       | Provider/model/options Not available or illegal          |
| ModelFactory    | Adapter/Executive dependence not installed               |
| request auth    | Account Access invalidated, Request Auth missing/expired |
| Adapter/network | The first step is to create a new data structure.        |

Each layer only reports its own error, without using the old Runtime Snapshot, Catalog or default Provider silent shutter.

## Invariant

- All models are created through the same Registry/ModelFactory chain.
- Visibility only affects the user's Facade.
- Hidden Provider is still using normal integrity and Access validation.
- Disabled Model does not enter the candidate, fallback or ModelFactory create; the internal lookup cannot be bypassed.
- Adapter is private Factory does not reverse the query Registry; when running ModelFactory must be in the border of creating the querycurrent Agent Registry and complete validation Selection.
- Config update has not been updated.
- The API Key can be accessed by Config save;Account and Off-Peak dynamic materials during the request period.
- Account Provider fixed `family + mode`; current accounts, merchandise and Team scope are not entered into Model.
- Request Auth is missing before the network fails.
- Submission does not carry the full ProviderConfig or ModelConfig.
- Adapter does not have an independent fact source.
- Usage, Trace and error are attributed to the actual Model.
