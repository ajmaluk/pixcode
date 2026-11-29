# 02 AI SDK executes Registry Retired

> State: Finished
>
> Confirmed boundaries: Adapter create Model directly receives a single, fully validated Registry Provider Config and Registry Model Config; no field, default value, query area, or equivalent Provider classification of the Registry can be migrated to the new business Registry.
>
> The date of the event is 2026-08-24
>
> The following is a list of the most commonly used names in the United States. [`todo-00-model-abstraction-unification-roadmap.md`](./todo-00-model-abstraction-unification-roadmap.md)
>
> The following is a list of the official languages of the United States. [`../design/registry/model-creation.md`](../design/registry/model-creation.md)

## 1. Tasktarget

delete Adapter internal `AiSdkModelRegistry` to the variable Registry semantics of the Provider configuration, making the Business Provider Registry the only source of static Provider/Model facts. ModelFactory once transmits the fact that the solution is already solved to the Adapter when creating the Model, and the Adapter returns the packaged AI SDK to the executed Model, no longer reversing the ModelRef query to another Registry.

```text
current

Business Provider Registry
        |
        +--> ApiProviderModelRuntime.modelFactory
        |
        `--> revision subscription
                 |
                 v
        AiSdkModelAdapter.replaceRegistryConfig
                 |
                 v
        mutable AiSdkModelRegistry
        |- providers map
        |- defaultProviderId
        |- resolve(ModelRef)
        |- bindModel(ModelRef)
        `- resolveConnection(ModelRef)

target

Business Provider Registry
        |
        | ModelFactory create From time to time lookup
        v
RegistryProviderConfig + RegistryModelConfig + ModelOptions
        |
        | Create single; not copy to second set Config
        v
Adapter.createModel(Full Config + Explain the dependency)
        |
        v
Model Closed static AI SDK Implementing the Facts
        |
        `--> request attempt Just analyze the dynamics Request Auth
```

## 2. The core decision

### 2.1 Is a Registry withdrawn, not an AI SDK execution capability

It must be kept:

- The capability to execute the Anthropic Messages, OpenAI Responses and OpenAI Chat Completions SDK of the official `ProviderApiType` currentdeclaration; the old `gateway/custom` execution classification cannot be migrated to the new abstract without a formal Config API type;
- The API base URL, static header and API key projection;
- proxy, CA, no-proxy, Endpoint Routing;
- Client Request Signing and the necessary process-level cache;
- The following is a list of the most common types of data breaches:
- Provider request body compatibility;
- Retry, Stream Recovery, Usage, Status, Telemetry and error are integrated.

delete is to allow the Adapter to take over again which Providers are running the current connection, who is the default Provider, which model to sort by string, and return the business query to which Connection connection.

### 2.2 Does not retain the same structure under a different name

The name change to `AiSdkModelRegistry` is prohibited:

- `ExecutionModelRegistry`;
- `ExecutionModelBindingRegistry`;
- `ConnectionRegistry`;
- `Runtime Provider Registry`.

The implementation can include Adapter private parameter types, shutdowns and factory caches, but cannot provide Provider list, defaultselection, ModelRef resolution, variable configuration replacement or general Connection lookup.

### 2.3 Model create freeze static facts

Fixed when Model create:

- providerId / modelId;
- API kind/type;
- baseURL;
- The headers are static.
- The static API Key or account accessId;
- Provider options mapping;
- Model properties/optionSpecs/options;
- In this case, the infrastructure reference needed to implement this.

This is a freeze on static execution facts and dependence references, not the final `LanguageModel` that has already completed dynamic authentication. Registry does not change the created Model; each request attempt still parses the current dynamic Request Auth and retries the refreshed materials. The request period auth only covers the explicitly allowed dynamic API Key/Header, and cannot change Endpoint, API kind, Provider options or modelcapability.

The `apiKeyEnv`, `apiKeyRequired`, default environment variables, `defaultProviderId`, naked modelId analysis and Connection lookup of the old Registry are deleted and do not enter the business Provider Config, Registry, Model Config or new public execution abstract.

### 2.4 Adapter directly consumes the full Registry Config

The Adapter createentry point directly receives the same `RegistryProviderConfig` and `RegistryModelConfig` objects that the Todo 03 integrity boundary produces. They cannot be copied or broken down into `AiSdkModelProviderConfig`, `ExecutionProviderConfig`, `ExecutionModelConfig`, `ResolvedConnection` or other analogous DTOs.

```text
Sparse Provider / Model Config
             |
             v
Overlay + resolve + validateComplete + requireComplete
             |
             v
RegistryProviderConfig + RegistryModelConfig
             |
             | Direct transmission of the same object
             v
Adapter.createModel
```

Adapters can ignore non-executive fields such as `label`, `visibility`, model members; only a portion of the input consumed by the adapter does not constitute a declaration of a `Pick<>` public type or a reason to copy the executive projection. `@pixcode/adapters` can rely on the full type of `@pixcode/provider` in the pure domain pack; to avoid this dependence, the Provider/Model Config should not be copied to `@pixcode/contracts`.

### 2.5 Config, bindingoption and execution of dependent partitioning

The fact that only transfers outside the full Config cannot be expressed by Config:

- `providerId`, `modelId`: they are Registry index keys and do not require rewrite Config objects;
- `ModelOptions`: current Selection/ `Model.bind()` is a binding execution value, not a Model Config declaration;
- `ModelRequestDependencies`: Dynamic request-auth Source for the current execution domain, not to Config;
- Process-level runtime, network, proxy, CA, routing, signing, retry, logger, status/telemetry sink: inserted by the Adapter constructor or its private infrastructure Service, not repeatedly passed on to each Provider/Model Config.

The static key for `api-key` comes directly from `providerConfig.access`. Account Provider Fixed Config Central Africa Secret's Account Access snapshot, dynamic account credential by attempt; its structured connection selection and specific switching to Access Context is the responsibility of Todo 07. This Todo does not contradict the fact that `accessId` is an account, nor does it establish a second set of authentication Config.

## 3. The target interface form

The public interface in the domain continues only with `ModelFactory` and `Model`. Adapter createentry point accepts the following; the implementation can use object parameters, but the object is only function parameters, not query, persistence, sync, or replicable business configuration types:

```ts
adapter.createModel({
  providerId,
  modelId,
  providerConfig, // RegistryProviderConfig
  modelConfig, // RegistryModelConfig
  options,
  requestDependencies,
});
```

The adapter directly receives `modelConfig` `properties`, `optionSpecs` and `reasoningMapping` from `providerConfig`, and directly receives `api`, `access` and static Header from. Do not remove the field from Bootstrap in advance, or allow the Adapter to perform a complete validation, model member judgement, enabled judgement or config default value replenishment.

The adapter can locate both full Config references and create short lifecycle private call parameters for the AI SDK; but it cannot save another Provider map, nor export new executable Config types from the barrel to the Core/Service/Protocol.

The process-level shared signing state, network transport, endpoint routing service, logger, runtime, status sink, etc. are inserted into the Adapter by Bootstrap. Shared cache only caches expensive execution resources, and does not provide business query capability.

## 4. Delete and migration scope

### 4.1 `AiSdkModelRegistry`

Delete or dismantle:

- The `providers` variable map;
- `replaceConfig()`;
- `defaultProviderId`;
- The following is a list of the most commonly used methods of measuring the number of people who have a disability: `parseModelRef()`
- `resolve()`;
- `bindModel()`;
- `resolveConnection()`;
- `AiSdkResolvedModelConnection`;
- list/default helper for the purpose of Provider/Model query;
- The structure of `ModelProperties` is inserted into the Adapter Registry resolved value.

The following services can be extracted from the Adapter's private pure function or execution:

- Create a single Provider Config to the `LanguageModel` factory;
- The controlled merger of static and dynamic auth;
- Transport combined;
- signing manager lifecycle;
- Provider Business Error fetch packaging;
- The SDK model example cache.

If a cache key requires a field such as the providerId/modelId/baseURL, it is still only executing the resource cache; it cannot answer the business provider/model query with the cache content.

### 4.2 `AiSdkModelAdapter`

delete:

- The `registry` parameter of the constructor;
- `replaceRegistryConfig()`;
- The old `generateText(AiSdkModelTextRequest)` / `streamText(...)` if the Todo 01 has not yet been deleted;
- The `createModel()` within the `registry.bindModel(options.model)`;
- Support for the ModelRef/default Provider string.

The name is changed to:

- `createModel()` receives the providerId/modelId directly, the complete `RegistryProviderConfig`, the complete `RegistryModelConfig`, the binding options and the necessary execution dependencies;
- `properties`, `optionSpecs`, `reasoningMapping`, API type, base URL, static header and Access are read from full Config, and are no longer projected by Bootstrap by field;
- The model closes the request-auth source at each attempt and projects the result to the frozen Provider executing the fact;
- Runner receives the `LanguageModel`/execution parameters that were resolved after each request attempt and the `LanguageModel`/execution parameters that were resolved after the Request Auth at the time, and no longer holds the Registry; does not freeze when Model create is completed after dynamic authentication.

### 4.3 Bootstrap `ApiProviderModelRuntime`

delete:

- Registry revision subscription is used only for the logic of `#syncExecutionRegistry()`;
- The `createApiProviderAiSdkRegistryConfig(view)` is a full-size replica;
- `#modelAdapter.replaceRegistryConfig(...)`;
- The business registry view is converted into the code for the second `providers` map.

Keep or simplify:

- `modelFactory` from the Business Registry lookup Provider/Model;
- Integrity and options validation are located at the boundary of the business Registry/ModelFactory;
- Provide the complete Provider/Model Config, binding options and request dependencies directly to the Adapter;
- Selection/execution scope constraints, such as the visible output budget, form final binding options before the Adapter is called.

If `ApiProviderModelRuntime` is completed and packaged only with `modelFactory`, the ModelFactory create function can be further internalised; do not create a start/subscription lifecycle to preserve the class name.

### 4.4 Is an old Bootstrap model-config

Audit and reduction of `createAiSdkModelRegistryConfig()`, `createRuntimeAiSdkModelRegistryInfrastructure()`:

- Provider list and default provider no longer access the Adapter;
- Network, signature, endpoint routing, runtime and env, etc., can be maintained and renamed accurately;
- The Probe/E 2 E helper was changed to the explicit createtest Model, rather than the entire Registry.

### 4.5 Reasoning Differences are attributed to PixCode Built-in Model Config Rules

The reasoning differences for all formal model and API types are unified by the PixCode Built-in Model Config Rules declaration:

- The following is a list of the official languages of the Republic of Kazakhstan. `optionSpecs.reasoningLevel.values/default`
- `reasoningMapping[level]` declaration Provider request parameters for the corresponding level;
- Additional mappings such as `disabled`, `off`, `nothink`, `none` can be used to make declaration close logic;
- Personal Model Config Rules continue to line up after the Built-in Rules and cover the configuration provided explicitly.

The adapter only executes direct mapping:

```text
Model.options.reasoningLevel
             |
             v
modelConfig.reasoningMapping[level]
             |
             v
providerConfig.api.type Code of the corresponding protocol
```

delete `resolveReasoningDisabledProviderOptions()`, the request installation function of the old Model Catalog, and the logic of reverse guess levels according to modelId, the old Provider kind, the arbitrary providerOptions field or legacy `extra_body`. The fact that the Built-in Config is a model/API difference is what migrates into the Built-in Config, not these old inference algorithms.

`runtime-thought-level` current also serves Telemetry. This Todo does not reconstruct the Telemetry schema, context or reporting path; it only removes its dependence on the old Catalog, modelId hardcode and old Provider categories. The field that can be obtained from the Model options and the observed continuerecord that is clearly mapped, which cannot be reliably obtained, maintains existing unknown/missing semantics, and does not make reverse conjecture for remote-control restore.

## 5. Crossed border with Todo 03

Todo 03 is tightening up the full Registry Provider/Model type. The two common principles are:

```text
Sparse Rule -> resolve + validateComplete -> Complete Registry Model
                                          |
                                          v
                               Adapter.createModel
```

Todo 02 should not self-repair the capability default value, nor should it be re-established. Formal switching of the Adapter interface and delete the old Registry must be based on the complete type that has been integrated into the Todo 03; prior to this, the test can be classified and retainable execution infrastructure can be identified, but no temporary complete type or repeat validation helper is introduced. `requireCompleteProperties()`

## 6. Test is ahead

### 6.1 Lifecycle

1. Model A create post-update business Registry, A continue using old API kind/baseURL/static headers;
2. Create Model B, B using new facts after the update;
3. After delete Provider, created A can complete currentrequest, new createfailure;
4. Adapter no longer subscribes or queries business Registry;
5. There is no default ProviderId/naked modelId fallback.

### 6.2 Authentication

1. The API-key Model uses the key to be fixed when creating;
2. Model account fixed accessId, each attempt can refresh the dynamic credential;
3. request-auth Prior network failure when no Source/nomaterials;
4. Retry is the auth that is available after the update;
5. Dynamic auth cannot cover base URLs, API types, Provider options or properties;
6. Secret does not enter ModelSelection, Session event, log or Registry View.

### 6.3 Provider execution capability

The old Registry tests, rather than one-to-one, are structured according to the duty migration:

- The API types create the correct AI SDK LanguageModel;
- The combination of proxy/CA/no-proxy and Endpoint Routing remains the same.
- Signing gate/key cache isolation and lifecycle unchanged;
- OpenAI Responses JSON compat, Anthropic stream compat and body compatibility are unchanged;
- Provider Business Error, TLS, Retry/Stream Recovery is not converged;
- Generate/stream share the same static execution facts.

### 6.4 Config and Reasoning

1. The Provider/Model Config received by the Adapter is the same reference as the Registry release object, without the homologous DTO execution.
2. Adapter does not match the sparse field, does not re-enable, member or integrity judgments;
3. The reasoning level is only generating the request parameter by `reasoningMapping[level]`;
4. Both built-in and Personal Rule back coverage formative Effective Mapping can be performed;
5. disabled/off/nothink/none using explicit mapping, without calling for a general field cleaning or model hardcode;
6. Failure to access the Adapter, lack of public level mapping in the Registry integrity boundary;
7. Telemetry does not remove Catalogs, but adds Context,Observation DTO or new reverse inference.

### 6.5 Mechanical boundaries

- The product code is `new AiSdkModelRegistry`;
- The product code is not `replaceRegistryConfig` / `replaceConfig`;
- The Adapter Public Entry Point does not accept `ModelRef | string`;
- The production code does not contain `AiSdkModelProviderConfig`, `AiSdkModelRegistryConfig` or the equivalent DTO;
- Adapter request installed without importing the old Model Catalog, `AiSdkProviderKind` or modelId reasoning hardcode;
- Core/Service/Protocol does not import Adapter Private execution projection;
- `dep:refs` and `rg` confirm the old Registry query method has no reference.

## 7. Implemented in order

### Step A: Lock the behavior test

- The old Registry tests are used to sort the business query behavior into a bunch of buttons and to sort the infrastructure behavior into a bunch of bunches.
- The new Failuretest for Model static fact freeze and Request Auth dynamics is added;
- Specify the minimum representative test for each Provider API.

### Step B: Create a single Provider and execute a createpath

- The only way to get the same result is to extract the pure Provider factory/transport/signing combination from the Registry class.
- The Adapter `createModel()` is designed to receive the full Registry Provider/Model Config directly from the Adapter.
- delete Bootstrap secondary projections of API/access/properties/optionSpecs/reasoningMapping by field;
- Runner is a consumer-binding execution shutdown.

### Step C: Switch to ModelFactory

- `ApiProviderModelRuntime.modelFactory` directly projects a single Provider/Model;
- The following is a list of the most commonly used names for the name of the company:
- Verify the old Model and the new Registry revision separated.

### Step D: Physically delete the Registry API

- Delete `AiSdkModelRegistry`, config and resolved connection types;
- delete the request installation and reverse inference of the old Catalog/reasoning-disabled;
- migration Probe/E 2 E/test helper;
- delete only the verify defaultProvider/list/parse case in the old test.

### Step E: Verify and Submit

- Running the Adapter, Bootstrap, Core and the affected module;
- The following is the list of the most commonly used methods for the operation of the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
- The endpoint routing, request auth, stream/retry operation is represented by E 2 E/protocolregression;
- The Conventional Commit formed a Conventional Commit with the Todo 03, which was decided and synchronized.

## 8. Finished definition

When completed, the Warehouse Registry box refers only to the Business Provider Registry. Adapters can have a resource cache and infrastructure service, but can't save another Provider list, solve ModelSelection, provide Connection query or respond to configuration heat replacement. Each Model directly holds the complete Registry Provider/Model Config and binding options of the create moment; dynamic accessmaterials are only parsed in the request attempt. Reasoning request parameters are only derived from Effective Model Config's explicit Mapping, and no longer from the old Catalog,Provider kind or modelId inferences.

## 9. Achieving the result

- The adapter's variable Provider map, default Provider, `resolve` / `bindModel` / `resolveConnection` and hot replacement interface have been deleted; the production code is no longer in `AiSdkModelRegistry`;
- `AiSdkModelAdapter.createModel()` receives the same `RegistryProviderConfig` / `RegistryModelConfig` reference directly, the static fact when Model closed freezes create, not establishing an homomorphic execution Config;
- Bootstrap deleted the business Registry revision to the full sync and subscription of the Adapter Registry, only looking up individual Provider/Model when ModelFactory create;
- request-auth and account dynamic credentialcontinue by request attempt, missing materials before the network request is initiated failures;
- Provider SDK, proxy, CA, Endpoint Routing, signature, Retry, Stream Recovery, Usage, Status and error integration continue to be carried out by the Adapter private execution infrastructure;
- The old reasoning-disabled helper with the reverse-guessing path of the modelId/Provider classification has been deleted, clearly mapping from the Effective Model Config Rules; reasoning close uses only the explicit additional Mapping key, and does not send reasoning parameters when missing;
- Todo 02 is implemented and submitted jointly with Todo 03 as a single chain of fact, and no one is able to break it down into two interdependent subjects.
