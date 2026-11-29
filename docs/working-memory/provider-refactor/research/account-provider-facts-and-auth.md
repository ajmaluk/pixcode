# Account Provider configuration, access scope and request authentication

> The following is the list of the official languages of the Republic of Kazakhstan: 2026-08-17
>
> Scope: M 2 Account Access Source and the boundary design of the ModelFactory that followed
>
> The documentation identity: history and current research. The boundaries of the Account Config, request period authentication and remote environment authority have been decided by [`../steps/02-provider-config-and-registry-human-in-the-loop.md`](../steps/02-provider-config-and-registry-human-in-the-loop.md) and entered into current Design with M 2 implementation; the wording retains the context of the investigation at the time.

This article describes the fact that the existing Start Plan, Personal Coding Plan and Team Plan are linked. It records the status quo and migration boundaries without changing the selection behavior of the current Provider Family.

## The Conclusion

The existing implementation puts three different lifecycle data into the same Provider Registry Snapshot:

```text
Provider / Model Static definition
        +
Account and plan permissions
        +
JWT / Runtime API Key / One-time security validation Header
        |
        v
Old PixCodeProviderRegistrySnapshot
```

The new links need to be disconnected according to the actual lifecycle:

```text
Official Config
├─ Account Provider of providerId,label,apiFormat,baseURL
├─ Provider The model of declaration in full set and order
└─ Model Properties,Option Specs with reasoning mapping

Account Access
├─ The current account actually allows for release of the Account Provider
├─ Each of them Provider Current allows release modelId
└─ create Model When a non-sensitive account access identity must be fixed

Request Auth
├─ login Token / JWT
├─ Personal Coding Plan API Key
├─ Team Project Runtime API Key
├─ One-time security validation Header
└─ Refresh and retrypolicy after failure
```

The Registry only combines the first two types of facts. The request period authentication does not enter the Registry, nor is it sequentiated to the Renderer.

## Why Account Access still needs an access identity

The current Personal Coding Plan and Team Plan can share the same `providerId`. If the Model only saves `providerId + modelId`, the following sequence of connections in the current string selection will appear each time the request is re-read:

```text
Loop A create Model
└─ Selection at the time Personal Coding Plan

The user switches to Team Plan
└─ Account Service The current connection changes

Loop A The next request
└─ If you just press providerId I'm going to use the credential and I'm going to use it quietly. Team Plan
```

This violates the Model lifecycle: the same model identity held and configuration maintained for the same period of continuous execution. Therefore, entries released to the Registry by Account Access must contain a verifiable access identity. It only locates the account/planconnection requesting the request credential, excluding Secret.

M 2 uses the following semantics:

```ts
interface AccountProviderAccessEntry {
  providerId: ProviderId;
  modelIds: readonly ModelId[];
  accessId: string;
}
```

ModelFactory create Model when copying `accessId`. Each model request is credentialised with the current validity of the ID by the Request Auth Service. Token refresh can affect the next request, but cannot replace Personal connection to Team connection, nor can it replace Provider or Model.

## Current Family behavior

`filterResolvedProviderFamiliesForRegistry()` current selects a valid Provider from each of the two Family in PixCode and account provider:

```text
API Key mode
└─ API Provider

OAuth mode
├─ Selected Team Plan -> Coding Plan Provider
├─ Personal Coding Plan Available -> Coding Plan Provider
└─ Otherwise -> Start Plan Provider
```

This behavior is a combination of product selection and the old Registry. M 2 current does not change this behavior. Account Access Source should first project the same current-effect Provider + model range and then independently design the following to determine whether the same Family allows multiple simultaneous connections to be released.

## The current state of the static model

The existing static facts come from several places:

- `/client/configs` provides remote providers, models and schemas.
- `presetModelDefaults.ts` provides a set of fallback models for GLM Provider.
- `modelProviderServiceStorage.ts` provides fallback providers, endpoints and models.
- `model-provider-types.ts` save Start Plan Free model and reasoning special case.
- China LLM Catalogue with running time codecontinue adds Properties, Option Specs and Provider Options Patch.

These sources cannot continue to participate independently in the Registry in the target design. The fact of the matter is that the data needs to be transferred to the Official Config; the account interface returns the available model ID as the filter range for Account Access.

Start Plan current is the clearest example: `billing/balance` returns model IDs allowed by plan, and `client/configs.builtinModels` supplements model facts for these IDs. In the new design, the Official Config should maintain the full set of model facts, and Balance should only return the current available subset. Balance is temporarily incompatible with Official, requires the explicit use of last-known-good or reportconfiguration in Account Source, and cannot temporarily create a semi-complete model with only modelId in the Registry.

## Endpoint and Product Environment

Account Provider Endpoint currently has an environment branch, such as production, testing. For example, PixCode Coding Plan uses `resolvePixCodeBusinessBaseUrl(process.env)`, and Start Plan uses the pixcode-plan gateway derived from the current PixCode Endpoint.

Registry and Provider Factory cannot rewrite these fields with `process.env` after Official Config is the only source of fact. Each product environment should have a fully analyzed Official Config:

```text
Production Official Config
└─ production endpoints

Test Official Config
└─ test endpoints

Dev / injected Official Config
└─ local or developer endpoints
```

They use the same Schema, which can be generated by the release service by environment; the Source still reads only one complete document when running. This means that environment selection is a release and injection of Official Config and is not the fourth source of fact for the Registry.

## Request for authentication

The three categories of Plan have different request credentials:

```text
Start Plan
├─ Login is generated pixcode JWT
└─ request attempt The first one-time security validation Header

Personal Coding Plan
├─ OAuth access token For queryaccount and plan
└─ Create or copy model calls through business interfaces API Key

Team Plan
├─ Selected organization / project
└─ Create or copy for the project Runtime API Key
```

The original version of the Key or JWT write/project was provided by Provider `apiKey`. The new Account Access Source should not be used in this form. Request Auth Service requires access to requestmaterials as a fixed access identity and automatically deals with caches, refresh and mandatory refresh after authentication failure; these policies do not change Registry View.

## The decision is still pending before implementation

The implementation of Account Access Source requires the first determination of a product semantics:

```text
Programs AEach of them Provider Family Only one connection is available at releasecurrent
Programs BThe first is to release multiple available connections at the same time and allow the user to access the network. ModelSelection Contains connection identity
```

Schedule A maintains current behavior and also maintains `providerId + modelId + options` enough to express Selection. Plan B expands the selection, session persistence, submission protocol and model identity boundaries. M 2 uses Schedule A; whether or not it is expanded in the future, the Model must be fixed at the time of creating the `accessId`, to avoid drifting with the general selection in operation.
