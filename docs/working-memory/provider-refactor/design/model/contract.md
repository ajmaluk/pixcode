# Model public contract

This article gives the types of models that business calls can see. How to create a model, see [`../registry/configuration.md`](../registry/configuration.md) and [`../registry/model-creation.md`](../registry/model-creation.md) respectively.

## Type of relationship

```text
Model
├─ identity
│  ├─ providerId
│  └─ modelId
├─ properties
├─ optionSpecs
├─ options
├─ bind()
├─ generateText()
└─ streamText()
       |
       v
ModelRequest
├─ messages
├─ tools
├─ responseJsonSchema
├─ options
└─ abortSignal
```

The four categories of data have different responsibilities:

| Data from the   | Meaning                                                     | Request can be changed                      |
| --------------- | ----------------------------------------------------------- | ------------------------------------------- |
| Properties      | The current model has been determined                       | No, not at all.                             |
| Option Specs    | General Option options, sequence, limit and request mapping | No, not at all.                             |
| Model Options   | Option of current Model binding                             | The new model is derived from the `bind()`. |
| Request Options | One-time Option Coverage                                    | Yes, only this call is affected.            |

## Properties

```ts
interface ModelProperties {
  contextWindow: number;
  input_format: {
    support_text: boolean;
    support_image: boolean;
    support_video: boolean;
    support_audio: boolean;
    support_pdf: boolean;
  };
  output_format: {
    support_text: boolean;
  };
  supportsToolCall: boolean;
  supportsJsonSchemaOutput: boolean;
  supportsNativeWebSearch: boolean;
  supportsMidConversationSystem: boolean;
}
```

Properties for the call party selectionrequest policy, and for the Model to check whether the request is compatible with the model before sending the request.

| Property                        | Use location                                              |
| ------------------------------- | --------------------------------------------------------- |
| `contextWindow`                 | Context Budget and Compact judgments                      |
| `input_format`                  | Text, Image, Video, Audio, PDF input format check         |
| `output_format`                 | current text output format check                          |
| `supportsToolCall`              | Agent Tool requestcheck                                   |
| `supportsJsonSchemaOutput`      | JSON Schema requestcheck                                  |
| `supportsNativeWebSearch`       | Deciding whether to use Provider native search capability |
| `supportsMidConversationSystem` | Provider message policy of history messaging              |

`supportsNativeWebSearch` and `supportsMidConversationSystem` are the final capability facts of Effective Model Config, fixed at the Model create stage. The Model Config Rule that generates them can match context portfolios in a particle based on model, provider, API type, and other parameters, and does not require that the capability be determined only by modelId. Core only reads fixed conclusions and no longer makes provisional inferences based on the Provider type, URL or modelId.

## Option Specs

Public Option Use a fixed field. Each model uses Option Specs to describe the legal range, semantics sequence, hard limit and request mapping; Option Spec does not have an execution default:

```ts
interface EnumOptionSpec {
  type: "enum";
  // The power of semantics from low to highvalues[0] The lowest public level
  values: readonly string[];
  map: string;
}

interface LimitOptionSpec {
  type: "limit";
  max: number;
  map: string;
}

interface ModelOptionSpecs {
  reasoningLevel: EnumOptionSpec;
  maxOutputTokens: LimitOptionSpec;
}

interface ModelOptions {
  reasoningLevel?: string;
  maxOutputTokens?: number;
}
```

`reasoningLevel` is the intensity of reasoning that users expect. It is a soft constraint: the adapter is expressed as much as possible with the effort, level, toggle or compatible budget of the target protocol. `reasoningLevel.values` is ranked from low to high with reasoned intensity; `values[0]` is the lowest level of model public, but does not guarantee close. Standard model selection is indeed missing in the Host Selection boundary selection `values.at(-1)`; explicitly use the low-cost policy to support the request explicit selection `values[0]`. The name `off`, `nothink`, `none` and so on cannot be scanned to guess the closecapability.

`maxOutputTokens` is the total-generation token hard limit that is logically shared with the final answer. Model validation calls are not greater than the corresponding `LimitOptionSpec.max` and are not silently interrupted for the caller.

The option field is a closed set. Providers cannot add any `Record<string, unknown>` parameters through public interfaces. The new General Option requires defining the Provider semantics before entering `ModelOptionSpecs`, `ModelOptions` and the Adapter.

## Option to analyze

```text
Model The specifics of binding Options
        |
        | ModelRequest.options Coverage
        v
Request Effective Options
```

Request is a display value that covers Model binding. `ModelOptions` is a rare overlay in the binding/request stage, but must exist simultaneously with the legal `reasoningLevel` and `maxOutputTokens` before entering the Executor. The default value in network I/O prior to failure, Model, Adapter and Runner does not derive from Option Spec's guessing execution value. Standard initial selection is only matched once by `values.at(-1)` at the Host Selection boundary; auxiliary calls explicitly bind `values[0]`.

```ts
const model = baseModel.bind({
  reasoningLevel: "high",
  maxOutputTokens: 32_000,
});

await model.generateText({
  messages,
  options: {
    maxOutputTokens: 8_000,
  },
});
```

The above request uses `reasoningLevel = high` and `maxOutputTokens = 8_000`, and does not modify `model.options`.

## ModelRequest

```ts
interface ModelRequest {
  messages: ModelMessage[];
  tools?: ModelTool[];
  responseJsonSchema?: JsonSchema;
  options?: ModelOptions;
  abortSignal?: AbortSignal;
}
```

ModelRequest describes a model call. The model identity, API Key, Request Auth, Endpoint, Provider type and Provider attribute parameters have been implemented by the Model and determined by its dependence, and are not included in Request. The dynamic accessmaterials of `account` are analyzed by the Account Request Auth Service on each request attempt, without changing the public ModelRequest Schema.

## Requestcheck

Model performs a unified check before calling the Adapter:

| Content of the request | Check the basis                         |
| ---------------------- | --------------------------------------- |
| The image message      | `properties.input_format.support_image` |
| PDF message            | `properties.input_format.support_pdf`   |
| Video message          | `properties.input_format.support_video` |
| `tools`                | `properties.supportsToolCall`           |
| `responseJsonSchema`   | `properties.supportsJsonSchemaOutput`   |
| `reasoningLevel`       | `optionSpecs.reasoningLevel.values`     |
| `maxOutputTokens`      | `optionSpecs.maxOutputTokens.max`       |

The request returns a clear error when the Option Spec is exceeded. When Request uses a model explicit declaration for unsupported inputs or capabilities, the Model also returns a clear error. This layer of check is a unified double check before sending a request; the caller can still read Property selection's own policy in advance.

ModelConfig for the target Registry release must have a complete Property, so there is no `unknown` in the target design. The full structure of the input output format, rule overlay and migration boundaries see [`input-output-format.md`](./input-output-format.md).

## The Adapter Borders

```text
ModelRequest
      |
      | resolve options + validate
      v
Provider-neutral request
      |
      | AI SDK / Adapter Sequencing
      v
target API The original JSON Request Body
      |
      | per-option map(reasoningLevel Later maxOutputTokens)
      v
Finally Provider request
├─ Option JSON Merge Patch
├─ The dynamics Token / Header
├─ Routing and retry
└─ error to one
```

The public Model layer understands `reasoningLevel` and `maxOutputTokens` respectively, without understanding the thinking budget, nor adding to the combination constraints of the Provider's exclusive. The `map` of each Option Spec is the only configuration authority for the final requestfield; Runtime no longer runs in parallel to the AI SDK reasoning namespace, standard max-output field or fixed-thinking budget conversion. The full agreement is [`model-option-map.md`](./model-option-map.md).

## Result, Event and attribution

`ModelResult` and `ModelEvent` use the established uniform result types M 1: the former expresses the final message, usage and end cause, the latter the flow increment, tool call, usage and end event. The original object of the Provider SDK remains in the Adapter and no longer forms a parallel result type for different calling parties.

Usage,Trace,Model IO,cost,quota and error attribution read the requested Model identity and Effective Options, not read Composer Selection, and subsequent Session Selection, and not dependent on the model field missing in the Provider response.
