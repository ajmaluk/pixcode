# Reasoning: From model configuration to final request

> State: Status survey completed, target boundaries formed; specific migration schemes not yet implemented date: 2026-08-10 Design for the corresponding phase: [`../steps/01-model-and-request.md`](../steps/01-model-and-request.md)
>
> Terms: `ModelBinding` is used in this study to represent the continuously executed model objects; the current design has been tailored to be a callable derivative of `Model` and is expressed in `model.bind(options)`. The old term in this article is used only to restore the code links of the time.

## The Conclusion

Reasoning in the product layer can keep a very simple model: which levels the model declaration itself supports, which level the user selection is one of, a sequence of execution of fixed selection, and the adapter then writes it as the requestfield accepted by the target interface.

```text
modeldeclaration levels
      |
      v
User selection reasoningLevel
      |
      v
Model.bind() Fixed reasoningLevel
      |
      v
Specifically Adapter Sequencing
      |
      v
Provider HTTP request
```

The current implementation has not yet formed this clean border. The system first converts the logical level to an arbitrary structure `providerOptions`, and then transmits the object from Catalog, Bootstrap, Runtime to the Adapter. The conversion logic is distributed simultaneously in App configuration projection, CLI Catalog default policy, dynamic Provider overlay, history compatible and assisted model task.

This study was originally just a parameter problem in the design of the M 1 ModelBinding. The code is unfolded and can be confirmed to have formed a separate migration theme: the warehouse Catalog saved explicit parameter mapping, the app side stripped the mapping and kept only the level, and the CLI then rebuilt the parameter, Title, Git, Compact and Memory by using the dynamic `first-match-wins` rule and Standalone CLI `last-match-wins` defaultpolicy, respectively.

So this round of research is here to find a stop. M 1 only retains the general `reasoningLevel` in the open boundary: Selection save user selection, `Model.bind(options)` fixed continuous execution use level, Request can be covered within the scope of Option Specs validation. The existing `providerOptionsByLevel` resolution is focused on the compatible installation and adapter path, no longer exposed to business calls. Unified Catalog, delete name derivation, unified priority and re-create Adapter dialects are part of the subsequent independent migration. This article continues as a current behavior baseline for the topic.

The most commonly confused names are:

- `thoughtLevel`, `reasoningLevel` and `ModelRef.variant` express the logical level of user selection, such as `high`.
- `providerOptionsByLevel` is a query table that is a level to provider parameter array, and it does not send to the model interface as it was originally intended.
- `providerOptions` is the intermediate object in an AI SDK to be assigned to a preparation for a run, which includes reasoning, transport, output budget and other Provider parameters.
- `reasoning_effort`, `enable_thinking`, `thinking`, `output_config.effort` are the only fields in the final HTTP request.

The end-fields are not uniform under the same OpenAI-compatible protocol. Current code is based on explicit mapping, `provider.kind`, `providerId`, `modelId` and levelistselection dialects; Base URL is not involved in reasoning dialect judgement. Thus, two providers of the same kind, model ID, and URLs with different URLs will get the same parameters without explicit mapping. This is a clear limitation of current implementation.

### `apiFormat`, `defaultKind` and `kind`

The settings page exposes the user to `apiFormat`:

```text
anthropic-messages
openai-chat-completions
openai-responses
```

When save Provider Config, the page is written simultaneously by the `defaultKind` from which it is derived. When the host generates the Registry of Operating Conditions, it first analyzes the final `apiFormat` and then derives the `kind` used by the CLI:

```text
apiFormat                    defaultKind / kind
anthropic-messages        <-> anthropic
openai-responses          <-> openai
openai-chat-completions   <-> openai-compatible
```

The built-in Provider usually fills in `ModelProviderConfig` and `defaultKind` simultaneously when entering `apiFormat`. The hard-coded Start Plan directly writes the pair; the remote builtin schema usually gives `primaryKind` first, and then `apiFormat` when loaded.

In the current three protocols, these fields do not express independent information. The operating protocol allows for simultaneous `kind` and `apiFormat`, but does not exclude inconsistencies from the type. The proposed evolutionary direction is to make `apiFormat` a single fact in the configuration and protocol; the adapter factory can continue to use its own implementation list, but the list will no longer be entered into the Provider Config or the cross-process protocol. This direction also requires the `provider.kind` migration of the Standalone CLI prior to verification, and how to explicitly define the selectioncurrent protocol when multiple endpoints exist in a Provider.

## A complete link

The following diagram shows the main objects in the current situation in the same line:

```text
App config / CLI config / builtin Catalog
                |
                | declaration levelsSome sources also map the declaration parameters
                v
ModelCapability.reasoning
├─ enabled
├─ levels
├─ defaultLevel
└─ providerOptionsByLevel
                |
                | The user is App / TUI / Automation / Subagent Selection of the middle
                v
thoughtLevel / ModelRef.variant
                |
                | resolveThoughtProviderOptionsForLevel()
                v
Runtime.modelProviderOptions
                |
                | Model Step Construction ModelTextRequest
                v
ModelTextRequest.providerOptions
                |
                | runner-options by Provider kind The unification namespace
                v
AI SDK providerOptions
                |
                | Each of them SDK Sequencing
                v
HTTP request body
```

`ModelCapability.reasoning` current describes both the capability of user selection and the saveprovider parameters:

```ts
interface ModelReasoningCapability {
  enabled: boolean;
  levels: string[];
  defaultLevel?: string;
  providerOptionsByLevel?: Record<string, Record<string, unknown>>;
}
```

For example:

```ts
{
  enabled: true,
  levels: ["low", "high"],
  defaultLevel: "high",
  providerOptionsByLevel: {
    low:  { openaiCompatible: { reasoningEffort: "low" } },
    high: { openaiCompatible: { reasoningEffort: "high" } }
  }
}
```

After user selection `high`, Runtime is obtained by:

```ts
{
  openaiCompatible: {
    reasoningEffort: "high";
  }
}
```

The OpenAI-compatible Adapter finally released it as:

```json
{
  "reasoning_effort": "high"
}
```

## Where did the configuration come from?

### Permanent configuration of the app

The app's authority file is `~/.pixcode/v2/config.json`. Currently, persistence reasoning only describes the level, not saveproviderrequest parameters:

```jsonc
{
  "provider": {
    "deepseek": {
      "kind": "openai-compatible",
      "options": {
        "apiKey": "sk-...",
        "baseURL": "https://api.deepseek.com/v1",
      },
      "models": {
        "deepseek-v4-pro": {
          "reasoning": {
            "enabled": true,
            "variants": ["high", "max"],
            "defaultVariant": "max",
          },
        },
      },
    },
  },
}
```

This configuration is read into the App and then converted to the internal `ModelProviderReasoningSpec`. Each level is temporarily named, with no patch:

```ts
{
  defaultLevel: "max",
  levels: {
    high: {},
    max: {}
  }
}
```

The app saveconfiguration will clear up the old `model.variants`, `reasoningSpec` and `pixcode.reasoning` parameters. In other words, the user can't directly specify that `high` will ultimately be used by `reasoning_effort` or `enable_thinking` through the configuration of the App settings page save; pixcode-cli will replenish the mapping when running.

The `openCodeReasoningToModelReasoning()` and `modelReasoningToOpenCodeReasoning()` are located in `modelProviderServiceStorage.ts`.

### Configuration of the Standalone CLI

The standalone CLI read `~/.pixcode/cli/config.json`. It accepts a structure closer to Runtime and can explicitly save `providerOptionsByLevel`:

```jsonc
{
  "provider": {
    "custom-qwen": {
      "kind": "openai-compatible",
      "baseURL": "https://example.com/v1",
      "models": {
        "qwen3.5-plus": {
          "reasoning": {
            "enabled": true,
            "levels": ["enabled", "disabled"],
            "defaultLevel": "enabled",
            "providerOptionsByLevel": {
              "enabled": { "enable_thinking": true },
              "disabled": { "enable_thinking": false },
            },
          },
        },
      },
    },
  },
}
```

Because the Provider kind is `openai-compatible`, the CLI schema will pack parameters that do not have namespace:

```ts
{
  enabled: {
    openaiCompatible: { enable_thinking: true }
  },
  disabled: {
    openaiCompatible: { enable_thinking: false }
  }
}
```

If the configuration already has a `anthropic`, `openai` or `openaiCompatible` namespace, it remains the same.

This means that the App configuration and the Standalone CLI configurationcurrent are not symmetrical: App only savelevel; CLI can save both levels and send parameters simultaneously.

### Model Catalog and Built-in Provider

History Model Catalog and Remote Builtin configuration use patches to describe the parameters of each transport:

```ts
interface ModelProviderReasoningSpec {
  defaultLevel?: string;
  levels: Record<
    string,
    Partial<Record<"anthropic" | "openai" | "openai-compatible", ProviderOptionsPatch>>
  >;
}
```

The real catalog configuration of Kimi K 3 is:

```jsonc
{
  "defaultLevel": "max",
  "levels": {
    "high": {
      "anthropic": {
        "set": [{ "path": ["output_config", "effort"], "value": "high" }],
      },
      "openai-compatible": {
        "set": [{ "path": ["reasoningEffort"], "value": "high" }],
      },
    },
  },
}
```

The app projected current transport to pixcode-cli by only using the corresponding kind patch. If the current type is `openai-compatible`, it will be:

```ts
{
  high: {
    openaiCompatible: {
      reasoningEffort: "high";
    }
  }
}
```

Normal App Permanent configurations remove these patches, but the built-in Coding Plan, Start Plan and remote client configuration can carry the entire `ModelProviderReasoningSpec` in memory and then enter pixcode-cli through the same protocol projection function.

The Login mode, rights judgement, running API Key and one-time security validation Header of Plan are not involved in reasoning dialect selection. They first form a current callable Provider; reasoning is still determined by the Provider's `kind` and model definition. The current PixCode Inbuilt Plan is projected primarily on an Anthropic runtime, so models like GLM will follow the `anthropic.effort` / `anthropic.thinking` path. The refresh Token or Header only changes authenticationmaterials, not the reasoning level of the selection.

There are only five categories of reasoning patch paths that actually appear in the currentlocal catalog:

```text
anthropic
├─ output_config.effort
└─ thinking

openai-compatible
├─ reasoningEffort
├─ enable_thinking
└─ thinking.type
```

The patch structure of the catalog is expressed in the configuration layer; whether it can be accepted directly by the SDK is ultimately integrated with the model specifications of pixcode-cli and the Adapter. For example, Kimi K 3 will re-create `anthropic.effort` in the CLI overlay without directly passing the `anthropic.output_config.effort` of the Catalog to the SDK.

## How to form a `providerOptionsByLevel`

### Dynamic App Provider

After the app launches the Provider via the protocol, `workspace-model-catalog.ts` has the capability to run each modelcreate. The following is the order:

```text
Kimi K3 Model specifics
        |
        | Direct use in life K3 rule
        v
The entrance station reasoning levels
        |
        +-- by kind / providerId / modelId The map of missing generated
        |
        +-- merge into the station providerOptionsByLevel
        |   Obvious field priority
        v
Filtering to the Inbound Statement levels
        |
        v
ModelCapability.reasoning
```

CLI attempts to add default values to the model name and Provider kind again without logging in to the station reasoning. The main judgement of Field is:

```text
provider.kind
provider.providerId
model.modelId
model.reasoning.levels
model.reasoning.providerOptionsByLevel
```

The base URL is not in this group.

Current has several types of hard-coding recognition:

- `gpt` model is selected by `provider.kind` OpenAI, OpenAI-compatible or Anthropic parameters.
- `qwen` is judged by the providerId prefix or modelId, using `enable_thinking`.
- `glm` is judged by model name and level as to whether it is switched or deep level.
- `deepseek-v4` is used simultaneously with `thinking.type` and `reasoningEffort`.
- Kimi, MiMo and others use the `thinking.type` switch as the provider ID/modelId family.
- Kimi K 3 forced the use of `low/high/max`, and the use of effort by transport.

When a model with the same name enters two different URLs, the same mapping is produced as long as the same kind, providerId/modelId rule is the same. To express different dialects, current can only allow upstream users to explicitly carry different reasoning patches, or add new code specifications.

### Standalone CLI defaultpolicy

Standalone CLI's static Catalog uses another set of defaulttrules, the core of which is located at `default-policy.ts` and `reasoning-policy.ts`:

```text
Kimi K3                 -> low / high / max
DeepSeek V4             -> high / max
GLM 5.2                 -> max / high / nothink
Other GLM / DeepSeek     -> enabled / disabled
Claude                   -> low / medium / high / xhigh
Claude Opus 4.7          -> low / medium / high / xhigh / max
GPT                      -> low / medium / high / xhigh
```

Here, the same is mapped according to `providerId` and `modelId` selection default. For a custom `openai-compatible` model without explicit reasoning, current configuration resolution also supplements a common `thinking.type = enabled/disabled` switch. This rule has a wider coverage and cannot be guaranteed to be applicable to all OpenAI-compatible services.

### How to unify the name level

Normal selection is precise matching, then size-sensitive matching. Use `defaultLevel` when there is no explicit selection; use `levels[0]` when there is no legitimate default value.

Current has two different model names:

```text
DeepSeek V4
├─ low / medium -> high
└─ xhigh         -> max

thinking toggle
├─ enabled       -> enabled
└─ disabled/off  -> disabled
```

The App UI translates the values of `off`, `disabled`, `none`, `nothink`, etc. into a text file that is suitable for display, but displaying the name itself does not automatically change the Provider parameters. The real execution of integration is still done by the Catalog/Bootstrap rule.

### How to merge static options with level options

The model target can be first accompanied by a static `providerOptions`, such as an API format, a structured-output option or a customfield for user configuration. Bootstrap then inserts the level options in depth, covering the static values of the same path:

```text
target.providerOptions
        +
providerOptionsByLevel[selectedLevel]
        |
        | recursive merge,selected level Priority
        v
Runtime.modelProviderOptions
```

If static options use the old `extra_body` reasoning path, Bootstrap will first remove the old reasoning field that has been identified and then merge it into canonical level options; other customfieldcontinue will be retained.

The static options on the Adapter runner, Provider Registry, will merge with the `ModelTextRequest.providerOptions` again. This layer is the top layer of the merge, request object namespace of the same name. The normal main chain has already been synthesized by Bootstrap before entering the namespace, but the outer path to call ModelPort directly may still depend on this behavior.

## Current all major parameters

There is no limited list of reasoning state machines. Currentlocal Catalog has only five patch paths; after converting the CLI default policy to the SDK namespace, the following table forms seven major field forms, allowing for a combination of effort and thinking.

| Running the interface       | Intermediate canonical field         | The typical final requestfield |
| --------------------------- | ------------------------------------ | ------------------------------ |
| OpenAI Responses            | `openai.reasoningEffort`             | `reasoning.effort`             |
| OpenAI-compatible effort    | `openaiCompatible.reasoningEffort`   | `reasoning_effort`             |
| Qwen compatible             | `openaiCompatible.enable_thinking`   | `enable_thinking`              |
| Kimi/MiMo compatible toggle | `openaiCompatible.thinking.type`     | `thinking.type`                |
| Anthropic effort            | `anthropic.effort`                   | `output_config.effort`         |
| Anthropic fixed thinking    | `anthropic.thinking.budgetTokens`    | `thinking.budget_tokens`       |
| Anthropic adaptive thinking | `anthropic.thinking.type = adaptive` | `thinking.type = adaptive`     |

The following is a list of the most common types of interfaces. Each section gives a logical level, a middle `providerOptions` and a final request body.

### OpenAI Responses: `reasoning.effort`

OpenAI Provider currently uses the AI SDK Responses model. Logical levels are usually:

```text
low / medium / high / xhigh
```

The middle value of a dynamic App Provider:

```ts
{
  openai: {
    reasoningEffort: "high";
  }
}
```

Standalone defaultpolicy sometimes still generates top-level canonical fields:

```ts
{
  reasoningEffort: "high";
}
```

`runner-options.ts` will pack top layer fields into the `openai` namespace. The final OpenAI responses request is:

```json
{
  "reasoning": {
    "effort": "high"
  }
}
```

In close reasoning, the model for support `none` is:

```ts
{
  openai: {
    reasoningEffort: "none";
  }
}
```

The final request:

```json
{
  "reasoning": {
    "effort": "none"
  }
}
```

The AI SDK only generates `reasoning` objects for the reasoning model it identifies. Whether a level is accepted by a specific model is still determined by the OpenAI API; for example, not all GPT models support `none` and `xhigh`.

### OpenAI-compatible effort: `reasoning_effort`

Kimi K 3, GLM 5.2, GPT calls via compatible interfaces, and some DeepSeek use this path.

The mean value:

```ts
{
  openaiCompatible: {
    reasoningEffort: "max";
  }
}
```

The Adapter will copy the `openaiCompatible` content to the dynamic Provider namespace that the AI SDK actually uses. The AI SDK then converts camelCase to snake_case:

```json
{
  "reasoning_effort": "max"
}
```

The `nothink` of the GLM 5.2 is mapped as:

```ts
{
  openaiCompatible: {
    reasoningEffort: "none";
  }
}
```

And finally:

```json
{
  "reasoning_effort": "none"
}
```

The complete level below the Kimi K 3 compatible interface is:

```text
low  -> reasoning_effort: "low"
high -> reasoning_effort: "high"
max  -> reasoning_effort: "max"
```

### The first is the Qwen switch: `enable_thinking`.

Qwen's OpenAI-compatible interface uses the Bulfield:

```ts
// enabled
{
  openaiCompatible: {
    enable_thinking: true;
  }
}

// disabled / off
{
  openaiCompatible: {
    enable_thinking: false;
  }
}
```

The AI SDK will transmit unrecognized compatible fields directly, so the final request is:

```json
{ "enable_thinking": true }
```

```json
{ "enable_thinking": false }
```

Current Qwen identifies the dependent providerId starting with `qwen-alibaba-model-studio`, or modelId starting with `qwen`.

### Kimi K 2, MiMo and the general compatible switch: `thinking.type`

Another set of OpenAI-compatible services uses object switches:

```ts
// enabled
{
  openaiCompatible: {
    thinking: {
      type: "enabled";
    }
  }
}

// disabled / off
{
  openaiCompatible: {
    thinking: {
      type: "disabled";
    }
  }
}
```

The final request remains the same:

```json
{ "thinking": { "type": "enabled" } }
```

```json
{ "thinking": { "type": "disabled" } }
```

Currentdefaultrule also includes parts of GLM, DeepSeek and unknown OpenAI-compatible models that are not explicitly mapped.

### DeepSeek V 4: Effort and thinking are at the same time

DeepSeek V 4's `high/max` also carries depth and open state:

```ts
// high
{
  openaiCompatible: {
    reasoningEffort: "high",
    thinking: { type: "enabled" }
  }
}
```

The final request:

```json
{
  "reasoning_effort": "high",
  "thinking": { "type": "enabled" }
}
```

The currentlocal Catalog also declares `off`:

```ts
{
  openaiCompatible: {
    thinking: {
      type: "disabled";
    }
  }
}
```

Catalog patch will unset `reasoningEffort` at the same time. Dynamic overlay also generates disabled thinking when receiving revenue stations `off`. The static default policy itself lists only `high/max`, so the range of coverage for the DeepSeek V 4 selectable levels is not entirely consistent with the different sources.

### Anthropic effort: `output_config.effort`

When using the Anthropic Messages call Kimi K 3, GPT, etc. only the deep level model is required, the middle value is:

```ts
{
  anthropic: {
    effort: "xhigh";
  }
}
```

The Anthropic SDK finally generated:

```json
{
  "output_config": {
    "effort": "xhigh"
  }
}
```

The `low/high/max` of Kimi K 3 also follows this pattern, not carrying the `thinking`.

### Anthropic fixed thinking: effort + budget

The standard Claude default policycurrent converts levels to fixed budgets:

```text
low    -> 4,000 tokens
medium -> 8,000 tokens
high   -> 16,000 tokens
xhigh  -> 32,000 tokens
```

For example, `high`:

```ts
{
  anthropic: {
    effort: "high",
    thinking: {
      type: "enabled",
      budgetTokens: 16000
    }
  }
}
```

The final request:

```json
{
  "thinking": {
    "type": "enabled",
    "budget_tokens": 16000
  },
  "output_config": {
    "effort": "high"
  }
}
```

Fixed thinking budget also affects output budget. The adapter will first place the reasoning budget within the `maxOutputTokens` and then transfer it to the Anthropic SDK; the `max_tokens` on the final line maintains the total output budget of the request, rather than adding unlimited additional thinking tokens to it.

### Anthropic adaptive thinking

Opus 4.7 current uses adaptive thinking and supports `max`:

```ts
{
  anthropic: {
    effort: "max",
    thinking: {
      type: "adaptive"
    }
  }
}
```

The final request:

```json
{
  "thinking": {
    "type": "adaptive"
  },
  "output_config": {
    "effort": "max"
  }
}
```

### The Anthropic Switch

When a model that provides switches only for calls via Anthropic Messages, enabledstate typically uses a 1,024 -token compatible budget:

```ts
{
  anthropic: {
    thinking: {
      type: "enabled",
      budgetTokens: 1024
    }
  }
}
```

The final request:

```json
{
  "thinking": {
    "type": "enabled",
    "budget_tokens": 1024
  }
}
```

The middle value of closestate is:

```ts
{
  anthropic: {
    thinking: {
      type: "disabled";
    }
  }
}
```

The current AI SDK omits `thinking` in the final request, while not generating `output_config`. It will not send `{ "thinking": { "type": "disabled" } }`. The wire test in the warehouse has clearly locked this behavior.

### GLM / DeepSeek through Anthropic Messages

The `high/max` of the GLM 5.2 is both effort and fixed budget:

```ts
// max
{
  anthropic: {
    effort: "max",
    thinking: {
      type: "enabled",
      budgetTokens: 32000
    }
  }
}
```

The final request is similar to Claude fixed thinking:

```json
{
  "thinking": {
    "type": "enabled",
    "budget_tokens": 32000
  },
  "output_config": {
    "effort": "max"
  }
}
```

`nothink` produces the middle value of `thinking: disabled`, which ultimately omits `thinking` and `output_config`.

DeepSeek V 4 uses the corresponding effort to fix the `thinking.budgetTokens = 1024` through Anthropic Messages. `high/max`

## `extra_body` is compatible with history

Early configuration used multiple layers of packaging to insert non-standard fields into OpenAI-compatible requests:

```ts
{
  openaiCompatible: {
    extra_body: {
      chat_template_kwargs: {
        reasoning_effort: "high",
        enable_thinking: true
      }
    }
  }
}
```

Current Bootstrap identifies the following old paths:

```text
openaiCompatible.extra_body.chat_template_kwargs.reasoning_effort
openaiCompatible.extra_body.chat_template_kwargs.enable_thinking
openaiCompatible.extra_body.thinking
openaiCompatible.extra_body.enable_thinking
openaiCompatible.thinking
```

If the current Catalog can match these fields to a level, Bootstrap will remove the old reasoning subpath and merge it into the canonical mapping. For example:

```text
extra_body.chat_template_kwargs.reasoning_effort = "high"
        |
        v
openaiCompatible.reasoningEffort = "high"
```

If the model is not recognized, the original `extra_body` will be retained to avoid damaging the user's custom parameters.

The `openaiCompatible.extra_body`, which still exists, will be unveiled once at the Adapter border:

```ts
{
  openaiCompatible: {
    extra_body: {
      thinking: { type: "enabled" }
    },
    reasoningEffort: "max"
  }
}
```

The final request:

```json
{
  "thinking": { "type": "enabled" },
  "reasoning_effort": "max"
}
```

The new local catalog no longer saves the `extra_body` reasoning patch; the current source catalog of OpenAI-compatible patches all use direct canonical field.

## How to access user selection in Runtime

### App and protocol

The ID for this option in the UI is `thought_level`. Model capability provides a choice of values, and Composer, Draft, Workspace default, Task meta and Session snapshot save a string in their respective scope.

When switching levels, the current protocol calls `session/setThoughtLevel`. The CLI's `setThoughtLevel()` will:

```text
readcurrent modelRef
        |
        v
From Catalog validation level
        |
        v
Check it out. providerOptionsByLevel[level]
        |
        v
Changes at the same time Runtime
├─ modelRef.variant = level
└─ modelProviderOptions = The response options
        |
        v
persistence Session model selection
```

The last entry saved for Session is:

```ts
{
  providerId: string,
  modelId: string,
  thoughtLevel?: string
}
```

Runtime currentsave is a logical selection + runtime that has two parameters running. There are a lot of reverse-derivation in system restore and remote sensing, and the root is here.

### TUI and Standalone CLI

TUI's `/effort` and `/variant` commands read the `listThoughtLevels()` of the current model and call the same `app.setThoughtLevel()`. It does not automatically spell out the provider parameters.

Standalone CLI also saves a global recent reasoning level, located in the local setting of Session SQLite:

```text
namespace = "model"
key       = "reasoningLevel"
scope     = "user"
scopeID   = "default"
value     = { level: "high" }
```

This global value is the preferred level for the new Runtime or Temporary Turn model. The session itself is still persistence of its own `thoughtLevel`.

Current one-time Prompt CLI does not have independent `--reasoning` / `--thought-level` parameters. When the caller does not provide `modelProviderOptions` explicitly through the Runtime configuration, the installation starts by reading the universal value above; the restore link in the existing Session also uses the `thoughtLevel` restorecurrentselection that the Session itself saves.

### Automation, Bot and the time-to-work

Automation, Bot, OffPeak Task can carry a `thoughtLevel` string. The normal Automation/Bot is ultimately used through the parameter application level of the create or restore Session, followed by the `setThoughtLevel()`.

The `turnRuntimeModel` is also included in the:

```ts
{
  model: { providerId, modelId },
  thoughtLevel,
  provider: {
    kind,
    baseURL,
    apiKey,
    models: [...]
  }
}
```

Host inserts the temporary Provider as a turn overlay, and CLI generates `TurnExecutionModel`, which already contains `modelRef` and `modelProviderOptions`. This object is the structure of the current closest to the future ModelBinding input.

There is a difference that deserves to be corrected when migrating: `PixCodeModelRuntimeConfig.thoughtLevel` can input tasks at any time, but the current `resolveTurnExecutionModel()` parsing parameter is read by the CLI Universal Reasoning Preference, and does not directly input `runtimeModel.thoughtLevel` as the preferred level. Only when both coincide or model default values coincide does the actual level of this round match the Host specified value.

## How to use the Model Step parameters

The main Agent Loop selection at the start of each Model Step:

```text
The existence turnExecutionModel
├─ modelRef            <- turnExecutionModel.modelRef
├─ context / output    <- turnExecutionModel
└─ providerOptions     <- turnExecutionModel.modelProviderOptions

It doesn't exist. turnExecutionModel
├─ modelRef            <- Runtime defaultModelRef
├─ context / output    <- Runtime config
└─ providerOptions     <- Runtime config.modelProviderOptions
```

The `ModelTextRequest` was followed by the, which carried:

```ts
{
  model: ModelRef,
  messages: [...],
  tools: [...],
  providerOptions: Record<string, unknown>
}
```

Adapter Registry is used again with the `model` query Provider factory, endpoint, credential and SDK model. `runner-options.ts` merges Provider static options with request options and performs final namespace conversion.

In this link, model identity and reasoning parameters are from Runtime/Turn snapshot, Provider client from Adapter Registry, capability from Catalog. The task of target `Model` is to bring the three people together in the same callable object.

## Special Model Calls on How to Deal with Reasoning

### Automatic Compact

Automatic Compact current default is the successor to the main Loop's `modelRef` and `providerOptions`. `ENABLE_COMPACT_SUMMARY_THINKING` is currently true, so the abstract requestcontinue uses the main Loop reasoning.

The code still retains a branch of close compact reasoning. The branch will delete the effort and change Anthropic/OpenAI-compatible thinking to disabled. It is part of the history default policy, and the current default path will not trigger.

### Session Title and Goal Summary Title

The title of the task is Fixed Close Reasoning. Current implemented the `providerOptions` of Runtime's successor, and then modified the object according to model and dialect:

```text
Anthropic              -> thinking disableddelete effort
OpenAI GPT support none   -> reasoningEffort = "none"
OpenAI-compatible      -> enable_thinking=false / thinking disabled / effort none
MiniMax M3             -> Then press apiFormat Added to special closefield
```

This logic is in `title-provider-options.ts`, and it must understand the model name, the Provider namespace and the three API formats simultaneously. If the target design retains the non-thinking title, the `reasoningLevel = disabled` should be expressed through the General Model Options; whether `bind()` is covered as a single Request at the start of the task is determined by the lifecycle of the task. Core will no longer directly modify the provider parameters object.

### Git Commit Message

`workspace/generateText`'s common call inherits current Provider options; Git Commit Message is a no-thinking projection of the title task, thus having the same dialect branch.

### Repo Wiki

Repo Wiki does not currently run `ModelPort`, `workspace/generateText` or any of the above `providerOptions` links. It reads provider, model, endpoint, API key, headers and `apiFormat` from the corresponding Provider Registry of the workspace, and then directly builds three HTTP requests in `packages/services`:

```text
openai-chat-completions
└─ model / max_tokens / messages / temperature

openai-responses
└─ model / input / max_output_tokens

anthropic-messages
└─ model / max_tokens / messages / temperature
```

These requests were not accompanied by reasoning levels, nor were they sent with `reasoning_effort`, `enable_thinking`, `thinking` or `output_config`. Therefore, Repo Wiki current does not inherit the Session level nor does it have its own reasoning policy. It is an independent model call chain that the Provider must reconfigure: the future should first create its own Selection/Binding and then make a request through Binding; whether to use defaultlevel or explicit close reasoning, needs to be decided by Repo Wiki's product semantics.

### Bot

The bot doesn't have another model request adapter. The `/thoughtLevel` configuration, draftstate and task parameters of the bot save logical level, create or restore PixCode Task and still enter the standard Session/Agent execution chain. The Bot needs to unify Selection, Submission and Session restoresemantics, without the need for new reasoning wire dialect.

### Project Memory

The Project Memory Recall selector uses the Lite model or main model to generate only 256 -token structured output. Current code only clears the `anthropic` namespace to avoid fixed thinking.

```ts
{
  ...providerOptions,
  anthropic: {}
}
```

It does not treat OpenAI and OpenAI-compatible equally, nor does it form a clear logical reasoning choice. This is a local correction link.

Project Memory Extraction and Dream will capture model and provider options and run their own small Agent Loop.

### Goal Completion Verification

Goal verifier uses the current Runtime model and `modelProviderOptions`, without independent reasoning policy. Model ref will be captured during retry, but Provider options will still be read from Runtime config.

### Subagent

The Subagent profile can be used simultaneously with the declaration model and the `thoughtLevel`. Only when the profile specifies a specific model does the current code call `resolveModelProviderOptions(modelRef, profile.thoughtLevel)` for Child Runtime parsing parameters.

```text
profile Specify specific models and thoughtLevel
└─ by child model + profile thoughtLevel The analysis providerOptions

profile Use of inherit / main
└─ Succession to the Father Runtime of modelProviderOptions

The time of the fire turnExecutionModel The existence
└─ Forced Child Use the whole TurnExecutionModel snapshot
```

This has been demonstrated by the correct product semantics: Child selection should form its own Binding when changing model or reasoning; inheritance should be repeated with parent selection when changing. Current implementation is still transmitted through `modelRef + providerOptions`.

## Reverse-directional and remote sensing

Current Runtime is often `providerOptions`, so the system needs to answer backwards to the question of which level is it. `runtime-thought-level.ts` will match current options with `providerOptionsByLevel` in depth by depth:

```text
Runtime providerOptions
        |
        | And every level of options Comparison
        v
Push back effective thought level
```

It also identifies the following control types:

```text
fixed_level   reasoningEffort / reasoning_effort / effort
fixed_budget  budgetTokens / budget_tokens
adaptive      thinking.type = adaptive
toggle        enable_thinking / reasoning_enabled / thinking.type
```

Remote only checkcurrent adapter real consumption namespace to avoid misjudgements when an object has `anthropic` and `openaiCompatible` simultaneously. The actual namespace for OpenAI-compatible is also determined by `providerOptionsName`.

This set of reverse-drive services is attributed to Session restore, UI current level, Trace and telemetry. In the future, Binding will be able to directly record logical selection after holding `ModelSelection.reasoningLevel`; the adapter will still be able to record valid parameters on the final line to screen out the provider's behavior, but without relying on any arbitrary object to guess user selection.

## Where the current problem is concentrated

### Capability declaration and sequencing rules

`ModelCapability.reasoning` also tells the UI to have a high level of memory and tells the Adapter to have a high level of memory to transmit to the object. The Renderer only needs the first half, and the Core should not understand the second half.

### The same rule has multiple generating positions

At least the following generated or corrected points are currently available:

```text
App Catalog patch Projections
Standalone CLI default-policy
Standalone CLI config normalization
The dynamics workspace-model-catalog
Bootstrap legacy migration
Title / Git / Compact / Memory Request for correction
Adapter runner namespace normalization
```

A new model dialect often requires adding examples in multiple areas.

### OpenAI-compatible language recognition by name

Current uses kind, providerId, modelId and levels to infer; URLs are not involved. The name can cover an officially known model, but cannot be reliably expressed by private gateways, proxy services or the same model ID.

### App is different from CLI configuration

App save only variants; Standalone CLI can save the entire `providerOptionsByLevel`. Builtin memory configuration can also carry transport patch. Three sources need to be repaired and converted multiple times before they enter the same Runtime.

### Runtime Saveselection and Run Results

`modelRef.variant` is the logical selection, `modelProviderOptions` is the result. Both may be updated at different entry points, so the code needs a lot of sync, restore and reverse matching.

### Help task directly modify any parameters

Title,Git,Compact and Memory Delete or Rewrite Provider fields depending on the respective requirements. Each call point must understand the difference in the provider, and the responsibility of the adapter is leaked to the Core.

## Restrictions on the design of Model and ModelRequest

The semantics of public options have been further clarified: `reasoningLevel` is the user's expected reasoning intensity, belonging to soft constraints; `maxOutputTokens` is the reasoning and ultimately responding to shared total generation Token limit, belonging to hard constraints. Model validation is not understood by the thinking budget, nor does it take on the specific combination validation of the Provider.

Stage 1 maintains the existing Adapter behavior. Even though some of the official recommendations for the new Anthropic model have shifted to adaptive thinking, this round does not change model recognition, level mapping and wire request as long as the current fixed-budget request is still working. The existing fixed thinking continue to use `min(levelBudget, maxOutputTokens - 1)` to ensure the overall budget. The future Adapter theme reassesses native effort/adaptive migration and adjusted the still-fixed budget dialect to `min(levelDefaultBudget, floor(maxOutputTokens * 3 / 4))` to keep the stability space for the final answer.

The research support is the following:

```text
Model
├─ Option Specs In the middle reasoning levels / default
├─ current Model Options
└─ Adapter The internal reasoning Dialogues are implemented
                |
                | bind({ reasoningLevel })
                |
                v
The derivatives Model
├─ options.reasoningLevel
├─ properties / optionSpecs
├─ generateText()
└─ streamText()
                |
                v
Adapter Private sequencing
```

The target boundaries must be met:

- The user interface, Session, Submission, Automation and Subagent save the logical level, not the parameter of the provider.
- Derived Model Fixed provider, model and reasoning level; no re-read variable Runtime option in continuous execution.
- Adapter path has reasoning dialect. The differences in OpenAI-compatible cannot continue to leak to Core.
- `providerOptionsByLevel` is read by a compatible border during migration and then packaged into the Model/Adapter and is no longer exposed to ModelRequest.
- Title,Git, etc. are the most commonly used reasoning-changing tasks using `bind()` or Request Options to express general level, and no longer modify the provider parameters object.
- Compact only changes the message and budget using the current Model.
- Usage,Trace and message history from the actual start of the request to Model record provider/model/reasoning.
- The Header, Token refresh, routing, retry and field sequencing continue on the end line remain inside the Adapter.

The more detailed Adapter type or the more sophisticated Adapter type is a decision to be made in the subsequent Adapter design. Whatever the field is called, it must be an obvious fact in the Provider/Adapter path, distinguishing the same model ID from the connections on different compatible services.

## Lock tests required before implementation

The migration cannot verify only the middle `providerOptions`. At least three layers of testing should be kept:

```text
configuration/Definition test
└─ levelsdefault and the language declaration correct

Model test
└─ Options Validated and fixedCore I don't see any arbitrary providerOptions

Wire test
└─ Capturing the Real SDK request bodyverify the final field
```

The existing wire tests have covered OpenAI Responses `none`, Anthropic effort, Anthropic thinking budget, OpenAI-compatible `reasoning_effort`, `enable_thinking`, `thinking.type` and legacy `extra_body`. They should be the baseline of migration behavior.

## Key code evidence

- The ability type: `apps/pixcode-cli/packages/contracts/src/model/catalog.ts`
- App provider/config type: `packages/shared/src/model-provider-types.ts`
- The app config read and write: `packages/services/src/model-provider/modelProviderServiceStorage.ts`
- The reasoning patch for the app to the protocol `packages/shared/src/pixcode-protocol/index.ts`
- The following is a list of the most popular apps for mobile apps. `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
- The CLI static default is `apps/pixcode-cli/packages/adapters/src/model/default-policy.ts`
- The following is a list of the most common types of maps: `apps/pixcode-cli/packages/adapters/src/model/reasoning-policy.ts`
- Standalone CLI configuration is unified by `apps/pixcode-cli/packages/adapters/src/config/schema.ts`
- Level Resolution and Remote Results: `apps/pixcode-cli/packages/adapters/src/model/runtime-thought-level.ts`
- Runtime options merge with old configuration migration: `apps/pixcode-cli/packages/bootstrap/src/runtime-model-metadata.ts`
- The first is the "Sessions Level Switching: `apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`".
- Model Step used by `apps/pixcode-cli/packages/core/src/runtime/methods/turn-model-step.ts`
- The Adapter is finally unified: `apps/pixcode-cli/packages/adapters/src/model/runner-options.ts`
- OpenAI-compatible wire tests: `apps/pixcode-cli/packages/adapters/tests/openai-compatible-extra-body-wire.test.ts`
- Anthropic wire tests: `apps/pixcode-cli/packages/adapters/tests/anthropic-effort-wire.test.ts`
- disabled wire tests: `apps/pixcode-cli/packages/adapters/tests/reasoning-disabled-wire.test.ts`
- Special call policy: `apps/pixcode-cli/packages/core/src/runtime/methods/title-provider-options.ts`, `compact-active.ts`, `workspace-generate-text.ts` and `project-memory-recall.ts`
- Repo Wiki Directory request: `packages/services/src/repo-wiki/repoWikiModelClient.ts` and `repoWikiProviderRegistryModelConfig.ts`
- Bot level selection and task sending: `packages/services/src/bots/botsService.ts`
