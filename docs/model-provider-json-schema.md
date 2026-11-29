# Model Provider JSON Schema

> Historical document: the next phase no longer uses the `pixcode.model-providers.v1` catalog schema, nor `reasoning.levels[level][kind]` patches as the main format for new configuration. For the new authoritative design, see `docs/model-provider-opencode-config.md`.

## Goals

This JSON describes a model provider's connection information, interface formats, model capabilities, and thinking-parameter mappings. It should fit current PixCode runtime concepts rather than inventing another set of protocol names.

Core constraints:

- Interface formats uniformly use the existing `kind`: `anthropic`, `openai`, `openai-compatible`.
- JSON writes only `openai-compatible`, never `openaiCompatible`.
- `endpoints` uses one shared `baseURL`, with each `kind` configuring only its own URL `path`.
- `reasoning` holds no UI fields such as `label`, `rank`, or `enabled`.
- `reasoning` describes only "how a given level under a given kind changes request parameters".

## Top-Level Structure

```jsonc
{
  "schemaVersion": "pixcode.model-providers.v1",
  "providers": [
    {
      "id": "example",
      "name": "Example",
      "endpoints": {
        "baseURL": "https://api.example.com",
        "paths": {
          "anthropic": "/anthropic/v1/messages",
          "openai-compatible": "/v1/chat/completions",
          "openai": "/v1/responses",
        },
      },
      "defaultKind": "openai-compatible",
      "models": [],
    },
  ],
}
```

Keys in `endpoints.paths` must be `kind` literals. Configuration then never contains both `openaiCompatible` and `openai-compatible` spellings.

`baseURL + path` denotes the complete request address for that kind. For example:

```text
https://api.example.com + /v1/chat/completions
```

If different kinds from one provider differ even by host, v1 recommends splitting into two providers, without per-kind `baseURL` overrides inside one provider.

## Model Structure

```jsonc
{
  "id": "example-reasoner",
  "name": "Example Reasoner",
  "kinds": ["anthropic", "openai-compatible"],
  "defaultKind": "anthropic",
  "modalities": {
    "input": ["text", "image", "video", "audio"],
    "output": ["text"],
  },
  "contextWindow": 200000,
  "maxOutputTokens": 64000,
  "reasoning": {},
}
```

Field descriptions:

- `id`: model name sent upstream by default.
- `kinds`: interface formats supported by the model; values must exist in `provider.endpoints.paths`.
- `defaultKind`: format the model uses by default; when omitted, use the provider's `defaultKind`.
- `modalities.input` / `modalities.output`: model input and output modalities.
- `contextWindow`: context length, in tokens.
- `maxOutputTokens`: maximum output length, in tokens. It denotes the model's capability ceiling and the model-level output budget for normal requests; only when this value is missing does it fall back to 32K, after which the AI SDK maps it to the corresponding protocol's standard output field. For request-side policy, see [Model Request Output Limit Policy](./model-request-output-tokens.md).
- `options`: canonical AI SDK request parameters passed through to specific providers. When OpenAI-compatible providers need fixed extension fields such as `max_tokens` and `max_completion_tokens`, configure them directly, for example `{ "max_tokens": 64000 }`.

Do not additionally write `supportsImages` / `supportsVideo`. These capabilities derive from `modalities`:

```ts
const supportsImages = model.modalities.input.includes("image");
const supportsVideo = model.modalities.input.includes("video");
```

If the same model must use different upstream model names under different kinds, add the optional field `modelIdByKind`:

```jsonc
{
  "id": "claude-sonnet",
  "modelIdByKind": {
    "anthropic": "claude-sonnet-4-5-20250929",
    "openai-compatible": "anthropic/claude-sonnet-4.5",
  },
}
```

By default this field is unnecessary. When `modelIdByKind[kind]` misses, use `id` directly.

## Reasoning Structure

`reasoning` is a request-parameter patch table grouped by level and kind.

```jsonc
{
  "reasoning": {
    "defaultLevel": "medium",
    "levels": {
      "off": {
        "anthropic": {
          "set": [
            {
              "path": ["thinking"],
              "value": { "type": "disabled" },
            },
          ],
        },
        "openai-compatible": {
          "set": [
            {
              "path": ["thinking", "type"],
              "value": "disabled",
            },
          ],
        },
        "openai": {
          "set": [
            {
              "path": ["reasoningEffort"],
              "value": "none",
            },
          ],
        },
      },
      "medium": {
        "anthropic": {
          "set": [
            {
              "path": ["thinking"],
              "value": {
                "type": "enabled",
                "budgetTokens": 8000,
              },
            },
          ],
        },
        "openai-compatible": {
          "set": [
            {
              "path": ["reasoningEffort"],
              "value": "medium",
            },
          ],
        },
        "openai": {
          "set": [
            {
              "path": ["reasoningEffort"],
              "value": "medium",
            },
          ],
        },
      },
    },
  },
}
```

Here `path` is a "field path", not a URL path. It is a string array denoting the request-parameter location to set or delete. For example:

```jsonc
["thinking"]
["reasoningEffort"]
["thinking", "type"]
```

At runtime, take the corresponding patch by the `kind` actually used by the current model, then generate the provider options needed by the current adapter.

Public JSON does not write `openaiCompatible`. If the current kind is `openai-compatible`, the conversion layer maps it to the AI SDK internal namespace:

```ts
{
  "openai-compatible": {
    set: [{ path: ["reasoningEffort"], value: "medium" }]
  }
}

// After conversion, enters existing adapter providerOptions:
{
  openaiCompatible: {
    reasoningEffort: "medium"
  }
}
```

## Disabling Thinking

Disabling thinking is also just an ordinary level, uniformly using internal level id `off`.

If `levels.off` exists, the model supports disabling thinking; if it does not exist, the model cannot explicitly disable thinking.

Different providers disable differently:

```jsonc
{
  "off": {
    "anthropic": {
      "set": [
        {
          "path": ["thinking"],
          "value": { "type": "disabled" },
        },
      ],
    },
    "openai": {
      "set": [
        {
          "path": ["reasoningEffort"],
          "value": "none",
        },
      ],
    },
    "openai-compatible": {
      "unset": [
        {
          "path": ["reasoningEffort"],
        },
      ],
    },
  },
}
```

Some interfaces disable thinking by "not sending the field"; use `unset` in that case. Some interfaces require sending `disabled` / `none` / `false`; use `set` in that case.

## TypeScript Draft

```ts
type ModelProviderKind = "anthropic" | "openai" | "openai-compatible";
type Modality = "text" | "image" | "video" | "audio";

interface ProviderCatalogFile {
  schemaVersion: "pixcode.model-providers.v1";
  providers: ProviderSpec[];
}

interface ProviderSpec {
  id: string;
  name: string;
  endpoints: ProviderEndpoints;
  defaultKind?: ModelProviderKind;
  models: ModelSpec[];
}

interface ProviderEndpoints {
  baseURL: string;
  paths: Partial<Record<ModelProviderKind, string>>;
}

interface ModelSpec {
  id: string;
  name?: string;
  kinds: ModelProviderKind[];
  defaultKind?: ModelProviderKind;
  modelIdByKind?: Partial<Record<ModelProviderKind, string>>;
  modalities: {
    input: Modality[];
    output: Modality[];
  };
  contextWindow: number;
  maxOutputTokens?: number;
  reasoning?: ReasoningSpec;
}

interface ReasoningSpec {
  defaultLevel?: string;
  levels: Record<string, ReasoningLevelPatchByKind>;
}

type ReasoningLevelPatchByKind = Partial<Record<ModelProviderKind, ProviderOptionsPatch>>;

interface ProviderOptionsPatch {
  set?: FieldSetPatch[];
  unset?: FieldUnsetPatch[];
}

interface FieldSetPatch {
  path: string[];
  value: unknown;
}

interface FieldUnsetPatch {
  path: string[];
}
```

## Complete Example

```jsonc
{
  "schemaVersion": "pixcode.model-providers.v1",
  "providers": [
    {
      "id": "zai",
      "name": "Z.AI",
      "endpoints": {
        "baseURL": "https://api.z.ai",
        "paths": {
          "anthropic": "/api/anthropic/v1/messages",
          "openai-compatible": "/api/coding/v1/chat/completions",
        },
      },
      "defaultKind": "openai-compatible",
      "models": [
        {
          "id": "glm-5.2",
          "name": "GLM-5.2",
          "kinds": ["anthropic", "openai-compatible"],
          "defaultKind": "openai-compatible",
          "modalities": {
            "input": ["text", "image"],
            "output": ["text"],
          },
          "contextWindow": 1000000,
          "maxOutputTokens": 128000,
          "reasoning": {
            "defaultLevel": "max",
            "levels": {
              "off": {
                "anthropic": {
                  "set": [
                    {
                      "path": ["thinking"],
                      "value": { "type": "disabled" },
                    },
                  ],
                },
                "openai-compatible": {
                  "set": [
                    {
                      "path": ["reasoningEffort"],
                      "value": "none",
                    },
                  ],
                },
              },
              "high": {
                "anthropic": {
                  "set": [
                    {
                      "path": ["thinking"],
                      "value": {
                        "type": "enabled",
                        "budgetTokens": 16000,
                      },
                    },
                  ],
                },
                "openai-compatible": {
                  "set": [
                    {
                      "path": ["reasoningEffort"],
                      "value": "high",
                    },
                  ],
                },
              },
              "max": {
                "anthropic": {
                  "set": [
                    {
                      "path": ["thinking"],
                      "value": {
                        "type": "enabled",
                        "budgetTokens": 32000,
                      },
                    },
                  ],
                },
                "openai-compatible": {
                  "set": [
                    {
                      "path": ["reasoningEffort"],
                      "value": "max",
                    },
                  ],
                },
              },
            },
          },
        },
      ],
    },
  ],
}
```

## Mapping to Existing Code

- Keys in `ProviderSpec.endpoints.paths` correspond to current runtime `ModelProviderKind`.
- `ProviderSpec.defaultKind` and `ModelSpec.defaultKind` determine the final value passed into `ModelTargetConfig.kind`.
- `ProviderSpec.endpoints.baseURL` enters `ModelTargetConfig.baseURL`.
- `ModelSpec.contextWindow`, `maxOutputTokens`, and `modalities` project to `ModelCapability`.
- `ReasoningSpec.levels` is used only to project reasoning level values and the default level; the app no longer converts `ReasoningSpec.levels[level][kind]` into `ModelReasoningCapability.providerOptionsByLevel[level]`.
- Mapping from reasoning-strength levels to provider request fields is maintained by pixcode-cli; the app side no longer maintains `anthropic` / `openai` / `openaiCompatible` provider options namespace conversion.

## OpenAI Compatible Streaming Usage

Providers with `kind: "openai-compatible"` request streaming token usage by default. When creating OpenAI Compatible SDK providers, the adapter sets `includeUsage: true`, with the SDK generating the following only in streaming Chat Completions requests:

```jsonc
{
  "stream": true,
  "stream_options": { "include_usage": true },
}
```

The few compatible services that do not accept `stream_options` can explicitly disable it in provider connection configuration:

```jsonc
{
  "provider": {
    "legacy-compatible": {
      "kind": "openai-compatible",
      "options": {
        "baseURL": "https://api.example.test/v1",
        "includeUsage": false,
      },
    },
  },
}
```

Unconfigured and explicit `true` both mean enabled; only explicit `false` disables. This setting belongs to provider SDK connection options, does not enter model-level `providerOptions`, and does not change non-streaming requests, OpenAI Responses, or Anthropic requests.
