# Model and ModelRequest

Business code is sent through Model to modelrequest. The user only uses the selection model, preparation messages/tools/schema and this time General Options, without reading the Provider credential, Endpoint or protocol parameters.

```ts
const model = modelFactory({
  providerId: "pixcode",
  modelId: "glm-5",
  options: { reasoningLevel: "high" },
});

const result = await model.generateText({
  messages,
  tools,
});
```

The main agent, subagent, automatic compact, title, goal, project memory, git, repo wiki, webfetch, websearch and other modeltasks use this boundary to call.

## What is Model?

Model is the callable object of the Provider, model configuration and General Options that has been identified:

```ts
interface Model {
  readonly providerId: ProviderId;
  readonly modelId: ModelId;
  readonly properties: ModelProperties;
  readonly optionSpecs: ModelOptionSpecs;
  readonly options: ModelOptions;

  bind(options?: ModelOptions): Model;

  generateText(request: ModelRequest): Promise<ModelResult>;
  streamText(request: ModelRequest): AsyncIterable<ModelEvent>;
}
```

`providerId` and `modelId` provide stable status; `properties`, `optionSpecs` and `options` are complete execution facts that ModelFactory has determined at the time of creation. The complete `RegistryProviderConfig/RegistryModelConfig` is only given to the Adapter as a private createinput by ModelFactory, not exposed to public Model. Model does not accept rare Overlay Config, nor does it replenish Properties during execution.

Model create is unchanged and allows for conversion calls. The Provider Config or Registry update will not modify the existing Model; new execution will create a new Model through ModelFactory based on the current Registry.

`bind(options)` derives another unchanging Model from the same Provider and model. It primarily serves Agent Loop, Subagent or independent task-fixed Options. The implementation of the replicable underlying executor and long-term service does not require the re-creation of the HTTP Client or Provider SDK infrastructure.

## A Request for a

ModelRequest only describes this call:

```ts
interface ModelRequest {
  messages: ModelMessage[];
  tools?: ModelTool[];
  responseJsonSchema?: JsonSchema;
  options?: ModelOptions;
  abortSignal?: AbortSignal;
}
```

The valid Options of the request are formed in the following order:

```text
Model Options
        |
        | Request This call is covered
        v
Effective Request Options
```

Request Options only affects this call, not modify the Model. Compact-like tasks should provide `maxOutputTokens` explicitly when constructing Request if they want a smaller outputlimit; the model is responsible for validation, and the clamp is silent for the caller.

Request does not carry providerId, modelId, API Key, Endpoint, Adapter type or any `providerOptions`. These content have been identified by the implementation of Model.

Properties, Option Specs, Options merge and Request validation see [`contract.md`](./contract.md).

## From Model to Provider API

```text
ModelRequest
      |
      | merge options + validate
      v
Provider-neutral effective request
      |
      v
Provider Adapter
├─ Protocolfield conversion
├─ per-option The original Request Body Patch
├─ The dynamics Token / Header
├─ Routing and retry
└─ error to one
      |
      v
Provider API
```

Business calls do not understand the different field shapes of the Providers. A typical API key can be provided by the Service at request from the ProviderConfig; Account Provider dynamic authentication when Model create. The full boundary is [`../registry/model-creation.md`](../registry/model-creation.md).

Temperature, top-p, top-k, penalty and seed are not in the public ModelRequest. The new General Option requires the formation of fixed Schema, Option Spec and trans-adapter semantics, and cannot be opened to the business level via any Record. The limitation CEL of Option Map and the boundary of the final request body see [`model-option-map.md`](./model-option-map.md).

## Model lifecycle

Session persistence Full ModelSelection: model identity fixed; support Reasoning model while saving specific level. When the execution starts, Registry/ModelFactory validation and freeze Selection is specified Option; the single output budget is provided by the specific execution caller:

```text
Session ModelSelection
        |
        | ModelFactory(selection)
        v
Agent Loop Active Model
├─ Step 1
├─ Tool Calls
├─ Step 2
├─ Automatic Compact
└─ Step N
```

The standard Step and Automatic Compact use the Active Model of Loop current. Composer Selection, Session Selection and Registry are not changed by normal changes. The Guide/Step is immediately activated by the current Loop, creating and switching a new Active Model at the Model Step border; the requestcontinue is already issued using the old Model.

The Subagent has its own model. Create a corresponding model when there is an explicit Selection, and get parent-level Selection by the Execution inheritance rule when there is no explicit Selection. Title, Memory, Repo Wiki and other independent tasks also receive Model, without bypassing public call interfaces.

Normal Model objects are retrieved by JavaScript GC. Timer, Socket, Watcher, subprocesses and other resources that need to be released are managed by long-term Service owner management, not dependent on when Model objects are recycled.

## Result, Event and attribution

`ModelResult` Unified Non-Flow Calling Results, `ModelEvent` Unified Class Event The Provider SDK's original type and original error packaging are contained within the Adapter, and do not leak directly to the business code.

The Usage, Trace, Model IO, cost, quota and error of each request is obtained from the actual Model:

```text
The real thing Model
├─ providerId
├─ modelId
└─ effective options
        |
        v
Usage / Trace / Diagnostics
```

The unreadinput box is attributed to currentselection, a later modified Session Selection or Provider response model field. The name of the model returned by the provider can be used as a route diagnosis information.

## See and execute separation

ProviderConfig, ModelConfig, Member Source and State projected by settingspage and model selectionpageread Registry/Facade:

```text
View and Selection
└─ Registry / Facade View
   ├─ ProviderConfig
   ├─ ModelConfig
   └─ builtin / enabled / completeness

Really executed
└─ ModelFactory(selection)
   ├─ Registry lookup / validate
   ├─ Adapter private create
   └─ Model
```

Host can therefore display, group and validation models without the need to build a callable Model. disabled and incomplete are pre-create states, not in the Model request agreement; the repeat member has already reserved the button for the first time in the Inventory stage, the Built-in-wins tab has been confirmed. Model is created only when the Agent Loop or Independent Modeltask really starts.

## Sub-documentation

[`contract.md`](./contract.md) defines ModelProperties, ModelOptionSpecs, ModelOptions, ModelRequest check, resultsemantics and Provider reasoning to map the boundaries.
