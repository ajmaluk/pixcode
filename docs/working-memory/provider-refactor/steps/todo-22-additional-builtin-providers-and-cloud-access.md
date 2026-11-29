# 22 New Built-in Provider and cloud platform Access

> State: Draft
>
> The date of the event is 2026-08-26
>
> Source: PixCode Built-in Config The range of new providers that have been confirmed in the content sorting; removed from Todo 21 to avoid config task reconfiguration blocking each other with new Provider/Access access
>
> The following is the list of the official languages of the Republic of Kazakhstan: [`21`](./todo-21-pixcode-builtin-config-ownership-and-model-activation-order.md)
>
> The following is a list of the most commonly used names in the English language: [`Provider with Model Configuration system summary`](../design/registry/provider-and-model-configuration-overview.md) [`configuration.md`](../design/registry/configuration.md)

## 0. Task positioning

This Todo independent contract has not yet entered the current `config/provider/pixcode-builtin.json` common aggregate gateway and cloud platform Provider. Todo 21 continue to close the Provider/Model configuration responsibilities, enable, sort, Settings and Access attributes; not to expand the implementation of the critical path while waiting for a new Provider Adapter or Access Type.

Built-in only indicates that the template is maintained by PixCode built-in, not using a PixCode account. `enabled` of the Template Model decides whether the default is entered into the selected model set by the new normal Provider; no longer uses the Provider top layer `enabled` to express adding configuration or execution qualification:

```text
Template Model Rule
└─ enabled = falsedefault
```

The user creates a Personal Provider Instance after adding Provider Selection, then activates the corresponding Personal Model Rule savemodel and accessmaterials; the configuration is complete and the user enters the Registry.

## 1. Current candidate range

### 1.1 Priority Verify that existing API Access can be fully expressed

- OpenRouter;
- OpenCode Zen;
- Microsoft Azure AI Foundry/Azure OpenAI;
- Volcano Engine Ark.

These Providers are only included as a common Built-in Provider template when the existing `api.type + api.baseURL + access.type="api"` can accurately express the true Endpoint, Header, request parameters and model ID semantics. The service cannot skip the final request body and response stream veriy because it claims to be OpenAI-compatible.

### 1.2 Clearly needs a new Access design

- AWS Bedrock.

Bedrock's Region, credential source, request signature, endpoint generation and model identity cannot be disguised as a normal API Key + handwritten URL. Before being officially implemented, the Bedrock Access, Adapter, Installation, Settings forms, credentiallifecycle and Local/Remote Environment boundaries must be designed.

### 1.3 Current excluded

- Google Gemini is a native provider of Google Gemini.
- Google Vertex AI.

Google does not support current access and does not have an Adapter or Access Type built into the Todo. The project will be re-designed based on the official interface design of the time.

## 2. Common principles

1. Provider templates enter the same PixCode Built-in Release, without restoring Catalog, Preset or remote the second fact source;
2. Provider ID, API, Endpoint template and Access are part of the Built-in Provider Config;
3. The model Properties, Option Specs, Reasoning Mapping and the necessary request coding are part of the Built-in Model Config Rules;
4. Normal Provider does not write hardcode in Adapter/Runtime by pressing Provider ID or Model ID;
5. Each new provider must have proof of the final HTTP request/response agreement, not just proof that the SDK factory can create;
6. Settings uses Todo 21 to add the provider's entry point, explicit `builtin`, enabled and sequence contracts;
7. Local workspace uses Local Host configuration, remote workspace uses Remote Host configuration and credential, without projecting local facts from the Renderer;
8. Built-in templates that do not seem configurable for unimplemented Access/Adapter releases, which are not actually executable.

## 3. Pre-designed for implementation

### 3.1 OpenRouter with OpenCode Zen ((migration)

> This section has migrated to [Todo 79: OpenRouter / OpenCode Provider Access to the Border with the Existing Bases](./todo-79-openrouter-opencode-provider-integration-boundary.md). Todo 22 retains plans for Azure, Volcano Ark and AWS Bedrock, and should not be marked as complete as a whole.

- The public API Schema used by the confirm
- confirmmodel ID whether it contains `/` and its processing in the structured `ModelSelection`;
- confirm reasoning, tool call, structured output, web search and actual requests/response to usage;
- confirm Endpoint, API Key management addresses and recommend model members;
- confirmcurrent Adapter whether any evidence-based narrow compatible facts are required.

The first is the "Todo 79". The original OpenRouter/OpenCode discussion is kept as a migration index and is not maintained here again.

### 3.2 Azure

- confirm the relationship between Endpoint, Deployment and Model ID;
- The confirm API version should be a static API configuration,Endpoint query, or an Adapter option;
- confirm API Key Header and response protocol;
- If the existing API Access cannot be fully expressed, the first upgrade to Access/API design is to write semi-finished products in Built-in JSON.

### 3.3 Volcano Ark

- confirm Endpoint/Deployment ID, API Key and model identity;
- confirmcurrent OpenAI-compatible Adapter's compatibility with the request for a streamlined response;
- The confirm recommendation model and its full Model Config Facts.

### 3.4 AWS Bedrock

- The new Access Type domain structure;
- Region, static credential, credentialreference and refresh boundaries of the request period;
- The Transport location of the SigV 4 or the current official signature protocol;
- The endpoint automatically generates security boundaries with the custom endpoint;
- The Bedrock Model ID and the Provider's original Model ID are mapped;
- The credential input and execution attribution of the desktop, CLI, Web/Remote Host;
- Connectivity, error integration and logging are not sensitive.

## 4. The Principle of Acceptance

Each Provider at least proves:

```text
Built-in Provider Template
        +
Personal Access/Endpoint Overlay
        +
Built-in Model Config Rules
        |
        v
Full Registry Provider/Model
        |
        v
The truth generate + stream request
```

The following are the main sources of information:

- Template Model default `enabled=false`, created Personal Provider Instance and activated by the corresponding Personal Model Rule savemodel;
- In the absence of accessmaterials, you can editstating Settings without entering the Registry;
- Model Rules can analyze the complete Properties, Options and Reasoning Mapping;
- Tool Calls, Structured Output, Reasoning and Usage at least representative of real request evidence;
- deleteprovider only deletes Personal configuration, Built-in template backed up;
- Provider/Model order is in compliance with Todo 21;
- Local/Remote Environment does not mix with configuration or credential;
- Type check, Lint, Config integrity and related Adapter tests passed.

## 5. Not a target

- The semi-finished product Provider mentioned above is not available in the Todo 21;
- It does not support Google Gemini or Vertex AI;
- The company is not required to model Bedrock as a standard API Key Provider.
- The following is a list of the most commonly used methods for calculating the number of times the number of passengers is increased:
- Do not restore models.dev,Catalog, Runtime inference or Provider family hardcode by model name;
- The company is also a leading supplier of digital media to the global market. `/client/configs`

## 6. Draft state withdrawal conditions

The Todo can only be converted to a pending execution order after the following has been completed:

1. Confirm the expressiveness of the existing Adapter/Access of OpenRouter, OpenCode Zen, Azure, and Volcano Ark respectively;
2. The first is the AWS Bedrock Access theme design.
3. For each Provider confirm the first Built-in model and authoritative source of facts;
4. The confirm snippet and the real requestverify conditions are fulfilled;
5. The final Provider/Access contract will be written by Design Tree.
