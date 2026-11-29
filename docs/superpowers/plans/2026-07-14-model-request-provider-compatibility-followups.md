# Model request provider is compatible with subsequent actions

> Status: The difference has been audited and has not been included in the minimum fix for this round of output tokens. This article does not modify Compact, `extra_body`
> Expand priority, empty reply status, or UI.

## Current protocol responsibilities

| Request protocol       | Current implementation                               | Field serialization responsibilities                                       |
| ---------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------- |
| OpenAI Compatible Chat | Connected                                            | AI SDK maps `maxOutputTokens` to `max_tokens`                              |
| OpenAI Responses       | Connected                                            | AI SDK maps `maxOutputTokens` to `max_output_tokens`                       |
| Anthropic Messages     | Connected                                            | AI SDK maps `max_tokens` and adds fixed thinking budget to the final value |
| Gemini                 | Not connected to the corresponding SDK/provider kind | Cannot be considered to be supported by the existing AI SDK path           |
| Bedrock                | Not connected to the corresponding SDK/provider kind | Cannot be considered to be supported by the existing AI SDK path           |

PixCode is responsible for model capability budget, provider condition omission, and provider-specific renaming of the final JSON body;
The AI ​​SDK is only responsible for the serialization of standard fields of the connected protocol and is not responsible for PixCode's provider/model strategy.

## Action 1: Unify providerOptions deep merge boundaries

There are currently four different merge behaviors:

1. Workspace provider options and model options use top-level shallow merging; the model namespace with the same name will completely cover the provider namespace.
2. Model target options and thought-level options use recursive deep merging.
3. Multiple registry targets of the same provider will report configuration conflicts if `providerOptions` are not completely equal.
4. The adapter runner shallowly merges the top level of resolved provider options and request provider options; then only
   OpenAI Compatible's SDK namespace performs local recursive merging.

Affected fields include:

- `anthropic.thinking`, `anthropic.effort`, cache/beta class options;
- `openai.reasoningEffort`, `reasoningSummary`, `store`, cache key;
- `openaiCompatible.extra_body`, `thinking`, `chat_template_kwargs`;
- gateway routing/caching namespace;
- Subsequent Gemini and Bedrock provider namespaces.

Typical differences are `{ anthropic: { custom: true, thinking: {...} } }` in base versus request override
`{ anthropic: { effort: "high" } }` After merging, the current runner will lose `custom` and `thinking`.

Subsequent implementations should first clarify the unique priority, and then use the shared recursive merge function for provider→model→runtime request;
Arrays and scalars are still entirely covered by the latter. `extra_body` only participates in ordinary object merging and does not change its existing expansion and priority of fields with the same name.

## Action 2: Complete the provider/model default request parameter matrix

By default, the current main round only explicitly sets the model output budget and reasoning providerOptions; `temperature`, `topP`,
Although `topK`, penalty, stop, and seed exist in the general request contract, when the main round is not set, they will be given to the SDK/provider default values.

It needs to be evaluated item by item rather than all at once:

- Responses/OpenAI-compatible's `store`, reasoning summary, encrypted reasoning continuation;
- session/prompt cache key;
- OpenRouter/Gateway usage and caching options;
- Gemini, Anthropic-compatible, Alibaba, etc. reasoning/thinking default value;
- Default values ​​of temperature/topP/topK for Qwen, Gemini, MiniMax, Kimi and other models;
- provider-required headers and tool streaming switches.

Each default value must be conditional on provider/model capability and proven using the final request body test; unknown provider
Stay uninjected and avoid sending a provider's extension parameters to all compatible endpoints.

## Action 3: Extend message/tool ​​compatibility matrix

Currently available: media capability projection, empty media replacement, Anthropic cache control, DeepSeek reasoning
Playback, Anthropic thinking metadata, Responses stateless reasoning item cleaning, Anthropic tool eager input
Close and structured tool result projection.

Not yet uniformly covered:

- Illegal Unicode surrogate cleanup;
- Anthropic/Bedrock empty message and empty content part filtering;
- Tool call id character set/length requirements for Claude and Mistral;
- Mistral tool→user message sequence correction;
- OpenAI, Moonshot, Gemini tool JSON Schema downgrade;
- remapping of providerOptions namespace on message/content part;
- provider-specific no-op tool and tool-call repair.

Follow-up should be added one by one according to the real provider failure, and no automatic guessing or failure retry of unknown providers should be established. Each item contains at least
Pure transform tests and a final provider-visible request body test.

## Action 4: Add a first-class provider protocol

Gemini, Bedrock, Azure, Vertex, etc. cannot be declared as fully supported by the current OpenAI Compatible path alone. When accessing, you need to provide:

- provider factory, authentication and endpoint selection;
- providerOptions namespace projection;
- reasoning/default options;
- message/tool ​​schema compatibility;
- Final request body and streaming response testing.

The priority should be determined according to the real user provider needs. It is not automatically considered to be supported by the runtime just because there is a model record in the catalog.
