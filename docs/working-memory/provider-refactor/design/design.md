# Provider target design

> State: Current Effective Design
>
> Recently updated: 2026-09-01

The Provider system does one thing: it converts the Provider configuration, Model Config Rules and Model Selection in the target environment into a model that can be called a stable packet model API.

```text
Provider Config path                         Model Config path
====================                       =================

PixCode Built-in Provider Config             PixCode Built-in Model Config Rules
              |                                         |
              v                                         +
Account Built-in Provider Config           Personal Model Config Rules
              |                                         |
              v                                         v
Effective Built-in Provider Config         Effective Model Config Rules
              |                                         |
              v                                         |
    Personal Provider Config                           |
              |                                         |
              v                                         |
    Effective Provider Config                           |
    ├─ providerId / group                              |
    ├─ final api.type                                  |
    ├─ final endpoint                                  |
    ├─ final access                                    |
    ├─ final builtinModelIds                           |
    ├─ final modelIds                                  |
    ├─ final modelOrder                                |
    ├─ final enabled                                   |
    └─ final visibility                                |
              |                                         |
              +-------------------+---------------------+
                                  |
                                  | providerId / modelId / api.type / baseURL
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
                                Model
                                  |
                                  v
                      ModelRequest -> Adapter -> API
```

The left path determines which Providers, which models each Provider ultimately has, which API and access modes are used; the right path determines which capabilities each model has, and how options are mapped to the request parameters. The two routes eventually converge on the `providerId + modelId + api.type + baseURL`.

## Configuration language

Provider Config is fixed in the following order:

```ts
effectiveBuiltinProviders = pixcodeBuiltinProviders.overlay(accountBuiltinProviders);
effectiveProviders = effectiveBuiltinProviders.overlay(personalProviders);
```

The priority is `Personal > Account Built-in > PixCode Built-in`. Account Built-in only deals with the PixCode Built-in account Provider that has been declared; the result is Effective Built-in Provider Config. Personal save user custom provider and end coverage.

Normal configuration items continue with the overall substitution or incremental overlay; Provider model members are broken down into `builtinModelIds` and `modelIds` due to different ownership, and are expressed in sequence by `modelOrder`. Model Config's `enabled` expresses modelenable intent; Built-in-wins when dual source with ID, repeated after-item certainty is ignored; Model Config does not save members or visibility. For the full semantics see [`registry/model-membership-and-enablement.md`](./registry/model-membership-and-enablement.md).

Model Config Rules are fixed in the following order:

```ts
effectiveModelRules = ModelConfigRules.composeEffective(
  pixcodeBuiltinModelRules,
  personalModelRules,
);
```

Its internal order is `PixCode Built-in + Personal provider-model`. Personal JSON only saves the exact Rule, and physical layouts do not change the exact Rule and ultimately the semantics covered.

Rules to parse the model in Effective Provider Config, and not to parse the model first by adding an Account or Personal Provider Overlay. `Effective` only indicates that the Overlay/parsing is complete, and does not produce a second set of public DTOs.

The following are the main features of the [`registry/configuration.md`](./registry/configuration.md):

The Provider/Rule ranking of PixCode Built-in Release, the Writing Levels of Match/Exact Rule, the Endpoint specification, the proof boundaries and the defaultenable directory maintenance specifications see [`registry/pixcode-builtin-provider-config.md`](./registry/pixcode-builtin-provider-config.md).

modelhistory relay, request code compatible with the Provider Access product protocol, see [`registry/request-compatibility-and-access-protocols.md`](./registry/request-compatibility-and-access-protocols.md).

Model Option value fields, restricted CEL Map, original Request Body input points and only requestfield authority see [`model/model-option-map.md`](./model/model-option-map.md).

The current Provider/Model configuration system is a complete decision-making narrative for the current Provider/Model configuration system. The overview is used to build a holistic mind; Field's exact contract is still documented in the design tree. [`registry/provider-and-model-configuration-overview.md`](./registry/provider-and-model-configuration-overview.md)

## Provider Config and Credential

Provider Config is a model API-called installation input that can save static accesscredential or stable credentialreference; it is not a unified credential center, is not responsible for all dynamic credential lifecycles, and is not responsible for the final authorization decision of the service end.

```text
api-key
└─ Config Save static apiKey

account
└─ Config save family,mode
   └─ Request period Account Request Auth Service Currently, the current connections are not compatible. scope with dynamic credential
```

When Request Auth is missing, the Model/Adapter returns the typeed authenticationerror before the network request. Dynamic materials such as account tokens, Runtime Keys, one-time security validation header, Off-Peak Ticket etc. are not entered into Provider Config or Registry View. A typical API Key Provider can still be saved by Personal Config save API Key.

The account access category is defined by the PixCode Built-in declaration; Account Overlay only writes `access.entitled` and binds the model members of the respective Provider when returning to the account model collection at the service end. `productId`, `organizationId`, `projectId`, account identity and dynamic credential are owned by Account Connection Service, and are resolved statically by `family + mode` during the request period without access to Provider Config or Active Model.

The Start, Individual Coding Plan, and Team Coding Plan of the same Family are three fixed types of independent Built-in Providers. Account Overlay records separately whether each fixed Provider current has plan eligibility, does not allow the same Coding Plan Provider to deform when running between Individual and Team, nor does it infer Plan from a Built-in Provider ID string. The top layer `enabled` always only expresses whether the Provider definition is involved in configuration analysis, and does not assume account qualification semantics.

Provider's `visibility` only controls whether users can see it in Settings and Model Selection. Hidden Provider still uses regular integrity validation, Registry and ModelFactory; visibility does not express authentication or security permission.

## One common execution

The user can select and submit a composer selection model.

```text
1. Entry Fixed this time ModelSelection
2. Core Atomic reception is complete Submission
3. Registry Searching Effective Provider / Model Config
4. ModelFactory create Model
5. Agent Loop Holding Active Model
6. Each of them ModelRequest The Adapter Calling Provider
7. Usage,Trace And the error is attributed to the actual Model
```

Selection only save `providerId`, `modelId` and General Options. The endpoint, access, model properties, option spec map and provider API protocols are based on Registry, modelfactory and request period. Config update only affects the Model that is created later, not the object being executed.

## Registry, Settings and Selection

All fully enabled Providers in the Registry savecurrent Environment, and the Effective Model Config complete and `enabled=true` models, including visible and hidden Providers:

```text
Provider Registry
├─ complete visible Provider
└─ complete hidden Provider
       |
       +--> Provider Settings FacadeJust a projection. visible
       +--> Model Selection FacadeJust a projection. visible
       `--> Internal accuracy lookup/createCommon use is the same Registry
```

The Settings Facade also provides Effective Built-in, Personal, Expressive Field, Effective Config, Member Source, Enablestate, Order and Integrity issues. Selection Facade only organizes executable models in visible Provider. Built-in/Personal renames return Built-in candidate only, and the latter is standardized when the next Provider saves. Renderer does not read physical configuration, does not repeat overlay, member, order or candidate algorithms, nor does it infer modelcapability from modelId.

The full Registry design is [`registry/registry.md`](./registry/registry.md), the settings page is [`registry/settings.md`](./registry/settings.md), and the running assembly is [`registry/runtime.md`](./registry/runtime.md).

## Model of the boundary

Model is the only model call object used in business code:

```text
Model
├─ providerId / modelId
├─ immutable ProviderConfig / ModelConfig / ModelOptions
├─ bind(options)
├─ generateText(request)
└─ streamText(request)
```

Usually, an Agent Loop holds the same Active Model from start to finish. The Guide/Instant Step is the clear step to change the boundary; the requestcontinue is already issued using the old Model, followed by the Step using the new Model. Automatic Compact uses the Loop current Active Model. Subagent created its own Model through Registry based on the specified Selection.

Inputoutputcapability comes directly from `Model.properties.input_format/output_format`, Config, Model, Runtime, Adapter and protocol without creating a second set of capabilities DTO. The first is the [`model/input-output-format.md`](./model/input-output-format.md).

## Special execution

Special execution does not carry a full ProviderConfig or ModelConfig, nor does it establish a temporary Provider:

```text
Core Submission
├─ prompt / attachments / mode
├─ ModelSelection
└─ optional execution context
   ├─ Request Auth
   ├─ Ticket / attribution
   └─ Subagent Model override
             |
             v
       Registry / ModelFactory
             |
             v
       Loop Active Model
```

The current-account Family uses the user-invisible Built-in `account:pixcode-offpeak-idle-plan` or `account:pixcode-offpeak-idle-plan`; both are ordinary, complete Providers and are not deformed when executed. When the Loop is turned off, restore Session Selection; Permission approve/deny, and then turn continue using idle Model automatically; Foreground Subagent uses idle Selection to create its own Model by override by general override. For the full semantics see [`execution/execution.md`](./execution/execution.md).

## State level

```text
Composer Selection
└─ The current draft will be submitted in full with the following model: Reasoning selection

App Recent
└─ by workspaceKey Newly isolated buildings App Session Recent selection

Session Selection
└─ current Session Selection performed by the next General Manager

Loop Active Model
└─ current Loop True calling is unchangeable Model
```

The states cannot simulate each other. The default task, Subagent and Background do not rewrite App Recent; the default task does not rewrite Session Selection. Reasoning of normal selection is a specific value by the orderly level of the Host Selection boundary; ModelFactory only validates and freezes Active Model, no longer having Option default. The first is the [`interaction/interaction.md`](./interaction/interaction.md).

## Environment boundaries

Provider Config and Registry belong to the target environment of the actual execution of the modelrequest:

```text
Local Environment  -> Local Config / Registry / Execution
SSH Environment    -> Remote Config / Registry / Execution
Cloud Environment  -> Cloud Config / Registry / Execution
```

This is a long-term ownership blueprint, and does not mean that Remote Provisioning, remotesettings or logins are part of the current Provider Refactor. Desktop continuous, Mobile replayable, Queue, snapshot and workspace identity are not Provider semantics; sharing protocol changes are only invariant regression. The first is the [`environment/environment.md`](./environment/environment.md).

## Layered reading

- [`registry/registry.md`](./registry/registry.md): Configuring to become a Registry and Model.
- [`registry/configuration.md`](./registry/configuration.md): field, overlay, visibility, access, rules and storage.
- [`registry/pixcode-builtin-provider-config.md`](./registry/pixcode-builtin-provider-config.md): Built-in Provider/Model Rule release maintenance specification.
- [`registry/model-membership-and-enablement.md`](./registry/model-membership-and-enablement.md): ownership of model members, renaming conflicts, shutdowns and UI.
- [`registry/model-creation.md`](./registry/model-creation.md): ModelFactory, Adapter and request period authentication
- [`model/model.md`](./model/model.md): Model, ModelRequest, Options, lifecycle and attribution
- [`interaction/interaction.md`](./interaction/interaction.md): Submission, Session Selection and Active Model
- [`execution/execution.md`](./execution/execution.md): Compact, Subagent, Goal, Background and time-to-work.
- [`environment/environment.md`](./environment/environment.md): Long term Environment ownership blueprint.

Design only describes the target system. The migration sequence and implementation result enters [`../steps/steps.md`](../steps/steps.md), while the current code actually enters [`../research/research.md`](../research/research.md).
