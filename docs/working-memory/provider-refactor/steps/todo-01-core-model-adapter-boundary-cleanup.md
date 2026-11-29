# 01 Core Model Adapter border cleanup

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../research/model-abstraction-unification-cleanup-audit.md`](../research/model-abstraction-unification-cleanup-audit.md)
>
> The target design is [`../design/model/model.md`](../design/model/model.md), [`../design/registry/model-creation.md`](../design/registry/model-creation.md).

## 1. Tasktarget

delete Core's direct dependence on `AiSdkModelAdapter` and the compatibility model fallback, allowing all Core model requests to be executed only through the standard chain:

```text
Provider Registry
        |
        v
ModelFactory
        |
        v
Core AgentRuntime
        |
        v
Active Model
        |
        v
AiSdkModelAdapter
        |
        v
Provider API
```

This task does not delete `AiSdkModelAdapter`. This Provider API is implemented. It is still responsible for messaging and tool coding, Provider parameters, requestauthentication, AI SDK calls, retry, flow restore, usage/event integration and network state observation. The following is a list of the most commonly used side routes to delete:

```text
Core AgentRuntime
        |
        `-> modelAdapter -> Compatibility Model / Old ModelTextRequest
```

Once completed, Core only recognizes `ModelSelection`, `ModelFactory` and `Model`, without having to check or call the Adapter.

## 2. The principles have been confirmed

### The 2.1 Model is the only abstraction that can be performed by the Core.

Core can only call:

```ts
model.generateText(request);
model.streamText(request);
```

Core cannot directly call the Adapter, nor can it make its own Provider-specific request.

### 2.2 ModelFactory is the only production entry point for the root-executing Model.

All production model execution entry points must have a formal `ModelFactory`. In the absence of Factory, no return to the Adapter, no replacement by Core Properties, Options, Provider Connection or default model capability.

`Model.bind()` is a legitimate derivative entry point: it can only create the same provider ID/modelId, same Properties, same Option Specs and the same Executor binding Model from an existing Model. It does not re-query Registry, nor does it constitute a second root Model create chain.

### The 2.3 Adapter is only available for bootstrap/modelfactory downloads.

The following are allowed:

```text
createPixCodeApp
      |
      v
AiSdkModelAdapter
      |
      v
ApiProviderModelRuntime / ModelFactory
      |
      v
Model
```

It is forbidden:

```text
Core / Workflow Business logic / Service / UI -> AiSdkModelAdapter
```

### 2.4 Test follows the same abstract

The model calls the test using the Fake Model/Fake ModelFactory. You can't build a test-only Adapter fallback to keep the old test, or simply put the old Adapter mock on a compatible Factory layer, so testcontinue protects the old `ModelTextRequest` format.

Bootstrap integrates test to directly provide the standard `ModelRequest -> ModelResult/ModelEvent` Executor if model results are to be controlled, and then test builds create Model; the old `AiSdkModelTextRequest` Adapter mock cannot be packaged as a compatible Factory.

### 2.5 Lack of dependence on obvious failure

The production of `AgentRuntime` should be obtained by the official Factory. If a state-only construct is true, it must be guaranteed that it cannot execute the model request; it cannot be used to impart a switch to another execution path by missing Factory.

State-only Runtime should not expose the Subagent tool that requires to create Model. Bootstrap's state-only adapter must explicitly reject the execution at the only `createModel()` boundary, cannot continue to disguise the deleted `generateText/streamText` public entry point, nor can it rely on a dual-type force to hide the missing `createModel()` until run time.

## 3. Delete the scope

### 3.1 Core Runtime field and dependence

delete:

- `AgentRuntimeDeps.modelAdapter`;
- `AgentRuntime.modelAdapter`;
- `AgentRuntimeInternal.modelAdapter`;
- Parent/Child Runtime copies and transmits `modelAdapter`;
- Core will evaluate the existence of a specific method for `AiSdkModelAdapter` in the run-up to the test.

### 3.2 Compatibility Model

The following is the list of the most commonly used methods for deleting the Core `runtime-model.ts`:

- `createCompatibilityModel`;
- `resolveCompatibilityConnection`;
- `toCompatibilityRequest`;
- `resolveCompatibilityProviderOptions`;
- `COMPATIBILITY_CONTEXT_WINDOW`;
- `COMPATIBILITY_MAX_OUTPUT_TOKENS`;
- Compatibility Model specific output token/thinking budget calculation;
- The conversion of `ModelRef` / `ModelSelection` for the Compatibility Model is specifically designed for the;
- The input/output format for the hard-coded Core for Compatibility Model;
- Core is based on the logic of the endpoint, providerKind or modelId to infer capability for the Compatibility Model.

`createRuntimeModel()` can only be entrusted to the official Factory if it is retained:

```ts
export function createRuntimeModel(
  runtime: AgentRuntimeInternal,
  input: RuntimeModelFactoryInput,
): Model {
  return runtime.modelFactory(input);
}
```

If the helper no longer provides additional semantics after implementation, continue to connect and delete.

### 3.3 Adapter is not available

The following form can be deleted or rewritten:

```ts
if (!this.modelFactory && !this.modelAdapter) return;
if (!runtime.sessionStore || !runtime.modelAdapter) return false;
typeof this.modelAdapter?.streamText === "function";
```

The rule of thumb:

- Title, Memory, Compact, Subagent and others only read their product switches and depend on their business necessities;
- `Model` contracts have provided `streamText()`, whether the current is read-only `modelStreaming`;
- Whether an Agent function is available to express the presence of a plug-in in the normal production runtime without the need for an Adapter or Factory;
- The state-only path cannot be executed by accident as a result of the remove access block, and needs to be verified by actually calling the border.

### 3.4 Workflow and Child Runtime assembly

The following execution form must be used for the official Factory:

- Main Agent Runtime;
- Workflow Child;
- Script Workflow Child;
- Foreground/Background Subagent Child;
- Workspace generateText.

The `modelFactory` workflow and Script workflow current option are converted to a necessary dependence. Child has independent Selection, but does not pass the Adapter of Runtime to Child through the same standard Factory create Child Model.

### 3.5: The old ModelPort

The following is a list of the most commonly used names in the English language:

- `ModelPort`;
- `ModelPortOptions`;
- The export of barrel;
- Only comments and test types are served on the interface.

It is not possible to change the `modelAdapter: any` to `ModelPort` to extend the old abstract lifecycle.

### 3.6 Adapter used to execute direct entry points

After completing Core and testmigration, audit and delete the old public entry point of `AiSdkModelAdapter`:

```ts
generateText(AiSdkModelTextRequest);
streamText(AiSdkModelTextRequest);
```

The standard createentry point is reserved:

```ts
createModel(options): Model;
```

The following Bootstrap/Adapter combination capabilities are temporarily reserved for this task:

- `replaceRegistryConfig`;
- `resolveReasoningDisabledProviderOptions`;
- `addStatusSink`;
- `setModelIoFullRetentionEnabled`.

## 4. We want to make sure that the stay is with non-target

### 4.1 Maintains the Adapter implementation

The `AiSdkModelAdapter` and its internal storage:

- AI SDK Runtime;
- The project is implemented by SDK Factory / Endpoint / Header;
- Provider request coding;
- The request is for a new user to be able to access the website.
  -Retry/Stream Recovery;
- Model I/O with Status/Telemetry;
- Usage / Stream Event is a unified.

### 4.2 This task is not processed

The following questions are entered into the subsequent cleanup, respectively, without mixing with this task:

- Connection/capability inference for `ModelConnectionPort` and Core;
- The following is a list of the most commonly used names for the name of the product: `ModelRef` `variant`
- The data from the old Model Catalog and models.dev;
- The account provider's dynamic credentiallifecycle;
- The hardcode specific model for reasoning disabled;
- The final name and further thinning of the AI SDK Execution Registry within the Adapter.

This task can delete Connection calls exclusive to the Compatibility Model, but not with the full-service `ModelConnectionPort = 0` array as a condition of completion.

## 5. Pre-implementation facts

M 4 is the initial static scandisplay after the merger:

- The 17 Core output file is still referencing `modelAdapter`;
- `createRuntimeModel` has a static reference at 15, covering Turn, Compact, Memory, Title, Goal and workspace generateText;
- The Factory type for Workflow Child and Script Workflow Child is still available;
- The Core/Bootstrap testfile for about 29 is provided by Adapter only, not by Factory;
- `workspace/readState` uses a temporary Adapter to create temporary App that prohibits modelrequest; the Adapter can continue to remain within the boundaries of the Bootstrap combination, but can no longer be injected into the Core;
- The parallel M 4 conformance review is modifying the `runtime-model-lifecycle.test.ts`, which requires a stable work tree that is not overlapping before it can be officially implemented.

The limit of this task is therefore clear, the risk is controllable, but not a trivial delete.

## 6. Test preliminary plan

### 6.1 Testtool

The first step is to create or expand a unified test tool:

```ts
createTestRuntimeModel(...);
createTestModelFactory(...);
createUnavailableTestModelFactory(...);
```

The purpose of the test is to return the executable Fake Model, record Factory createinput, and provide a clear failure for a test that should not be executed.

### 6.2 Adds the failures test first

The following is a list of articles related to:

1. Main Runtime is only available through Factory create Model;
2. The model request cannot be executed with the Adapter in the absence of the available Factory;
3. Workflow Child uses the official Factory;
4. Script Workflow Child uses official Factory;
5. The Subagent Child uses the Factory after it is inherited or override;
6. All Step continue in the current Loop uses the same Active Model;
7. Registry update does not change the Model that has already been created;
8. Request Auth, Usage, Status and Trace continue work on the actual Model;
9. Both Streaming and non-Streaming are through Model Interfaces;
10. State-only workspace read does not generate model requests.

### 6.3 Old testmigration rule

- Core request content: Fake Model collects `ModelRequest`;
- The core flow event: Fake Model to implement `streamText()`;
- Provider coding, Retry or SDK behavior: Stay on Adapter tests;
- Runtime test that does not execute the model: use unavailable Factory;
- Prohibiting the continuousassert Core from generating old `ModelTextRequest`, Provider Options or Connection requests.

## 7. Implemented in order

### Step A: Stabilize the baseline and test assembly

- Wait for the parallel M 4 Review to release the overlapping testfile;
- The static reference audit and record accurate calls;
- The first is the test factory helper.
- Submit failures or confirm failures in the same development sequence.

### Step B: Production Factory assembly

- The workflow/Script Workflow Factory is required.
- verify the factory sources of Main, Workflow, Script Workflow, Subagent and workspace generateText;
- Delete the Adapter for Child Runtime.

### Step C: Core delete

- delete the Core `modelAdapter` field and dependencies;
- delete Compatibility Model and its exclusive helper;
- The first is the "Delete Adapter" feature.
- The company's model development process is based on the factory model.

### Step D: testmigration

- The new model is designed to replace the old Adapter-shaped Core mocks with Fake Model/Factory.
- Transfer the assert code that belongs to the Provider back to the Adapter tests;
- Run the Core, Bootstrap and Adapter orientation tests.

### Step E: The shrinking public access

- delete `ModelPort` / `ModelPortOptions`;
- The `dep:refs` confirm Adapter is used to confirm that the old direct entry point does not have cross-pack calls.
- delete the old public entry point `AiSdkModelAdapter.generateText/streamText`;
- The Commission has also launched a new policy on the implementation of the Cleanup-related imports, barrel exports, comments and compatibility tests.

## 8. Risk and Verify focus

The main model request has been using Factory, the main risk coming from a branch previously controlled by the Adapter existential access ban:

- Session Title/Goal Summary Title;
- Automatic / Reactive / Micro Compact;
- Project Memory Recall/Extraction/Dream;
- Target Completion Verification;
- Workspace generateText;
- Workflow / Script Workflow Child;
- Foreground/Background Subagent;
- Streaming and non-streaming;
- Request Auth;
- Usage, Status, Trace and Model I/O

The normal production of the App current has both the Adapter and the Factory, so delete Core Adapter access restriction does not in principle change the production function. The oldest migration feature of the test is the only installation of the Adapter that is injected into the test.

## 9. Completed conditions

The machine is zero:

```text
Core modelAdapter                                       = 0
Core createCompatibilityModel                           = 0
Core COMPATIBILITY_CONTEXT_WINDOW/MAX_OUTPUT_TOKENS      = 0
Core Direct calls adapter.generateText/streamText            = 0
ModelPort / ModelPortOptions                            = 0
Production AgentRuntime Lack of construction modelFactory                  = 0
Workflow/Script Workflow/Subagent Delivered modelAdapter      = 0
Adapter Old generateText/streamText of non- Adapter Test call = 0
```

The following is the list of the most common types of sexual harassment:

- All Core model requests are from a `Model`;
- All production roots of `Model` are traced to the standard `ModelFactory`; the binding Model is only traced to the existing Model `bind()`;
- Core no longer manufactures Model Properties, Options or Provider Connections;
- The current Loop continue is fixed to the same Active Model;
- Registry update only affects the Model created after;
- The normal request and all Sidecar, Child Runtime retain the existing Request Auth, Usage, Status and Trace behavior.
- The test follows the same abstraction, without retaining the old test-specific execution path.

## 10. Verifycommand

The following shall be implemented at least once the implementation is completed:

```bash
pnpm test:unit:affected
pnpm typecheck
pnpm lint
pnpm fmt:check
pnpm knip
```

In addition, the `pnpm dep:refs` and the Adapter used the old direct execution method `ModelPort` without missing the cross-pack calls. If the entire `knip` continue contains a noise in the warehouse, the independent review result of the symbol associated with the task should be recorded and the cleanup cannot be skipped with the existing noise.

## 11. Finished record

The main implementation of Todo 01 was completed by `a3f1082734`. After submiting the cleanup review, the discovery and fix three types of missing files:

- The state-only adapter in workspace/readState is changed to explicitly reject the only boundary of `createModel()` and no longer disguises the deleted `generateText/streamText`;
- The state-only Runtime of ModelFactory is missing and Subagent tool is no longer registered.
- Bootstrap integrates testdelete the old `AiSdkModelTextRequest` Adapter mock compatible bridge, unified using the standard Model Request Executor; while cleanup mechanical migration leaves the repeating `modelFactory` field.

The root implementation of Model Unification comes from ModelFactory; `Model.bind()` and the transparent call context packing continue as the legitimate derivative path of the existing Model, without the early model factory being affected by the error expression of all the Model's only entry point factory.
