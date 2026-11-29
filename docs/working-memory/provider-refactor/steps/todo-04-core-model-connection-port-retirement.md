# 04 Core Model Connection Port retired

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is a list of the most commonly used names in the United States. [`todo-00-model-abstraction-unification-roadmap.md`](./todo-00-model-abstraction-unification-roadmap.md)
>
> The first is the "Forecast" of the "Forecast" series. [`todo-02-ai-sdk-execution-registry-retirement.md`](./todo-02-ai-sdk-execution-registry-retirement.md) [`todo-03-provider-model-ownership-and-property-totality.md`](./todo-03-provider-model-ownership-and-property-totality.md)

## 1. Tasktarget

The following is a list of the most commonly used names in the country of the country of origin: Core's capability to judge the unified readcurrent Active Model `properties`; the fact that physical connections such as API Key, Header, baseURL, Provider SDK kind and providerOptions exist only in the request execution of the Adapter. `ModelConnectionPort` `ModelConnectionInfo`

```text
current

Core Runtime / Tool
  |- Active Model.properties
  `- ModelConnectionPort.resolveConnection(ModelRef)
       |- apiKey / headers
       |- baseURL / providerKind
       `- providerOptions
             |
             `--> Core I'm going to make a second guess. WebSearch / MCS / diagnostics

target

Core Runtime / Tool
  `- Active Model.properties
       |- supportsNativeWebSearch
       `- supportsMidConversationSystem

Adapter private execution
  `- baseURL / SDK kind / credentials / headers / providerOptions
```

## 2. The core principles of the

1. modelcapability is the static fact of Effective Model Config, read only from Active Model.properties;
2. The Model Config Rule that generates a capability fact can match context portfolios in a particle such as model, Provider, API type, but Core does not infer capability again based on Endpoint, Provider type or specific modelId;
3. Connection is the Adapter request implementation of the details, not the Tool/Runtime query service.
4. API Key and Header should not be entered into Core for the sake of a capability judgment;
5. This Todo does not reconstruct Telemetry, does not detach Connection,Observation or Context DTO;
6. If the adapter still needs the connection parameter, use the private type and cannot export from `@pixcode/contracts`.

## 3. Current consumer and target dealing

### 3.1 Mid-conversation System

Current `mid-conversation-system.ts` is inferred from MCS by `providerKind + baseURL + modelId hardcode`, and constructs a detached Connection Context. The target is changed to:

```text
Active Model.properties.supportsMidConversationSystem
        +
execution override.mode = force
        |
        v
useMidConversationSystem
```

- The final formula is fixed to `mode === "force" || model.properties.supportsMidConversationSystem`;
- `auto` direct read property; `force` is covered in this call, does not modify Model properties, nor does it enter Model Config;
- Judging the location of the call that generates the current Provider messages; `midConversationSystemMode` does not enter the ModelFactory;
- The first step is to delete fast model ID, base URL allowlist, provider type and Connection resolve fallback.
- The decision result only retains the boolean/reason needed by the business, and does not carry Connection;
- Model Config Rule assumes the fact declaration of different models and access combinations.

### 3.2 Native WebSearch

Current WebSearch first analyzes Connection and then judges support by the Anthropic/provider endpoint. The target is changed to:

- Tool from current Model read `properties.supportsNativeWebSearch`;
- The error is returned to the existing restoreconfigurationerror;
- The true timecontinue is encoded by the Adapter Provider native tool;
- Adapter is implemented only on the basis of the `api.type` selection code of the complete Provider Config, and not based on baseURL allowlist inference capability.
- Adapter: If the API type cannot be encoded, the type `InvalidModelRequest` must be discarded before the network request, the silently delete Tool cannot be returned after `undefined`, nor can the implementation limitations be circumvented by Config;
- generate with the same code and fail-closed path as the stream;
- The following is a list of the most commonly used methods for the diagnosis of the disease: `resolveWebSearchModelConnection()` `supportsProviderNativeWebSearch(connection)`

### 3.2. 1 Model Config capabilityrule

`supportsNativeWebSearch` and `supportsMidConversationSystem` unified the PixCode Built-in / Personal Model Config Rules, which eventually became Effective Model Config.properties. configuration is attributed to Model Config, not the same as the rule that only matches modelId:

```text
Model Config Rule resolve context
|- providerId
|- modelId
`- provider.api.type
          |
          v
Effective Model Config.properties
|- supportsNativeWebSearch
`- supportsMidConversationSystem
```

- capability for the model is generally established, using only `modelMatch`;
- capability is only established in a specific product provider, combined with `modelMatch + providerMatch`;
- capability depends on the protocol access form, when combined with `modelMatch + apiMatch`;
- If the future needs to be distinguished by Endpoint deployment, the declaration analysis of the Model Rule should be extended to the context, and the URL judgment cannot be reset back to Runtime,Core,Importer or Adapter;
- The built-in General Rule provides a complete, conserved default value, followed by a precise Rule that covers the actual difference.
- The specific capability values are based on actual support data for the model and service, not on the old hostname allowlist;
- Legacy importer only expresses the facts clearly in the old migration configuration; no clear facts are used to guess and consolidate the capability according to the Provider kind, base URL or modelId.

### 3.3 Embedded Search

Current Embedded Search's final switching depends only on global flag and Bash availability, and Connection is only used to construct diagnostic context. The target is the direct delete Connection/ModelRef on the following:

```text
embeddedSearchBranchEnabled + bashAvailable -> decision
```

The database is not available for the remaining diagnostic object.

### 3.4 Tool/Runtime Context

The following public fields are deleted and transmitted:

- `AgentRuntimeDeps.modelConnectionPort`;
- `AgentRuntime` / `AgentRuntimeInternal.modelConnectionPort`;
- `ToolExecutionContext.modelConnectionPort`;
- Copy the tool executor, Child Runtime, Workflow to Port;
- `modelRef + modelConnectionPort` is a combination parameter that exists only for the purpose of a capability judgment.

The call point receiver or accesscurrent `Model` that requires currentmodelcapability. Do not remove another `ModelCapabilities` or Connection-aware context.

Tool is available in two distinct semantics:

```text
Tool Registry
|- Not executed inventory -> Return is registered ToolNo need Model
`- This is the request tool set. -> Must receive current Active ModelThen press properties Filtering
```

- The tool registry is read directly for non-executing purposes such as persistencecompatiblefield, context guidance, plugin inventory, etc.
- When you actually enter the main request, Compact, Memory or Child Agent, you must use your own Active Model to execute it.
- The model of Child Agent may be different, with the parent level only registering the Tool inventory, Child Runtime and filtering it according to its own Active Model;
- It is not allowed to build a default Model, default Model or fake Model from Session Selection or Connection.

### 3.5 Contracts with Adapter

Delete public:

- `model-connection.port.ts`;
- `ModelConnectionProviderKind`;
- `ModelConnectionInfo`;
- `ModelConnectionPort`;
- barrel exports;
- `AiSdkModelAdapter.resolveConnection()`;
- `AiSdkResolvedModelConnection`.

The adapter internal execution function is defined as either local or adapter private type if `baseURL/providerKind/apiKey/headers/providerOptions` is required. It cannot be imported from the Core, Bootstrap business layer or Tool.

## 4. Telemetry boundaries

Current network Status/Telemetry itself has a field of providerId, model, baseURL, providerKind, etc. The Todo does not judge whether the design is reasonable or whether it is reconstructed through Connection Port.

Allows: After deleting Port, the Adapter generates a location in an existing network event.

It is forbidden:

- new `TelemetryContext`;
- new `ModelTelemetryObservation`;
- The full Connection is used as an event payload.
- The company is also a leading provider of telecommunications services.
- The first is the product status and the telemetry.

The long-term design of Telemetry is discussed alternately.

## 5. Test is ahead

### The 5.1 capability facts

1. `supportsMidConversationSystem=true/false` is enabled/close MCS;
2. MCS `force` maintains its existing coverage semantics;
3. Different modelId/baseURLs but the same property is acted upon by the same Core;
4. `supportsNativeWebSearch=true/false` allows/reject WebSearch, respectively;
5. API types that the adapter does not support are still default-closed, generate/stream even if property=true is still consistent before the network request;
6. Embedded Search is determined only by feature flag and Bash availability.

### 5.2 Data boundaries

1. Core/Tool context does not include apiKey, headers, baseURL, providerKind, providerOptions;
2. Active Model.properties is the only input for the capability judgment;
3. Main,Compact,Subagent uses the properties of their current Active Model;
4. The configuration update does not change the capability of the Loop that has started;
5. Not executing Tool inventory does not create Model; executing Tool filtering must hold current Active Model;
6. The existing network Status/Telemetry is still issued by the Adapter, without changing the number and timing of events.

### 5.3 Machinery to zero

- The `rg 'ModelConnectionPort|ModelConnectionInfo' apps/pixcode-cli/packages/core` is zero;
- Public Contracts No Export Connection type;
- `resolveConnection` is no longer a public capability adapter;
- In Core, the base URL/providerKind/modelId determines the helper of MCS/WebSearch as zero;
- In Legacy importer, the logic of MCS/WebSearch is zero, according to the base URL/providerKind/modelId;
- Provider-native Tool code no longer uses `undefined` to indicate that the plugin does not support and silently deletes the plugin;
- The `*Capabilities`, `*ConnectionContext` or `*Observation` are not new to replace DTO.

## 6. Implemented in order

### Step A: Pass Active Model to the capability consumer

- Add property-based failuretests for MCS, WebSearch, Embedded Search;
- The source of the tool context current Model;
- Only transmitting Model, not Connection or derivative capability snapshots.

### Step B: Judging migration capability

- The MCS reads `supportsMidConversationSystem`;
- WebSearch reads as `supportsNativeWebSearch`;
- Embedded Search delete the Connection context that is not working;
- delete the old Endpoint/model hardcode and fallback reason.

### Step C: delete Port

- delete Runtime/Tool/Workflow fields and pass them through;
- delete Contracts file and barrel export;
- The following is a list of the most common types of adapter: `resolveConnection()`
- Keep the Adapter private execution facts.

### Step D: Verify and Submit

- The first is to run Core WebSearch, MCS, Embedded Search, Compact, Subagent, and the second is to run the same test.
- Running Adapter coding and network eventregression;
- The following is the list of the most commonly used methods for the operation of the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
- The Committee is an independent conventional committee.

## 7. Finished definition

Core cannot obtain a physical Provider Connection, nor can it infer modelcapability through Connection. Business capability comes from current Active Model.properties; connection, authentication and Provider SDK details are used only when the Adapter executes a request. Telemetry maintains the existing design, without creating new Context or Observation abstractions to be deleted.
