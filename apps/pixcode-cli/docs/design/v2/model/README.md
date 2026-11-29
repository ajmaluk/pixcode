# PixCode CLI Model Design v2

> **Historical Design Note (2026-08-24)**: This article records the model layer design before Provider Refactor.
> mutable AI SDK Registry, Model Catalog, `models.dev`, derivation ability/thinking gear by modelId and
> `providerOptionsByLevel` Runtime projections have been retired and are no longer part of the current implementation contract. See the current authoritative design
> [Model Contract](../../../../../../docs/working-memory/provider-refactor/design/model/contract.md)、
> [Registry Configuration](../../../../../../docs/working-memory/provider-refactor/design/registry/configuration.md)
> With [Model Creation](../../../../../../docs/working-memory/provider-refactor/design/registry/model-creation.md).
> The subsequent content of this article is only retained for historical background and cannot be used as a basis for new implementations.

## Document positioning

This article is the model layer design of PixCode v2. `ModelRef`, provider-neutral request/result,
AI SDK registry/runner, model capability catalog and core runtime connections have been entered
`L2 Implemented Contract`; user-configurable gateway/custom provider, remote catalog synchronization and
Complex provider fallback still maintains `L1 Candidate Contract`.

The previous version was too heavy on the design. Let’s start over here, only around two lines:

- provider-agnostic: model layer or more provider It is a basic abstraction and is not bound to a certain family. API Shape or a handful of compatible backends.
- Vercel AI SDK: Unify the runtime abstraction of different provider APIs in the TypeScript ecosystem.

---

## 1. Core judgment

PixCode should not implement the request format of each model API from scratch.

The main path to the model layer should be:

```text
PixCode core intent
  -> adapters/model Convert messages, tools, and configurations into AI SDK calls
  -> Vercel AI SDK provider / OpenAI-compatible provider
  -> adapters/model Convert stream, tool call, usage, error back to PixCode event
```

AI SDK is a runtime dependency in the adapter and does not enter the core. core only knows PixCode's own messages, tools, permissions, session events and traces.

The default AI SDK provider transport can also be pressed
The remote configuration of [`provider-endpoint-routing.md`](./provider-endpoint-routing.md) overrides the explicit one before the final network exit
provider endpoint. This capability does not modify the provider configuration, nor does it enter the core/session state.

The benefits of doing this:

- Do not rewrite streaming, tool calling, structured output for each provider.
- The first version of the configuration interface only directly supports three provider kinds: `anthropic`, `openai`, and `openai-compatible`.
- The first version of user-declarable custom providers takes priority with `openai-compatible`; AI SDK provider registry, `gateway` and custom factory are only used for trusted internal extensions.
- PixCode only retains the parts that the coding agent must control: tool permissions, session, compact, trace, artifact, and cross-platform I/O.

---

## 2. Design basis

### 2.1 Provider-agnostic boundary

The model layer of the multi-provider coding agent requires these project boundaries:

- The user-visible model is `provider/model`.
- Provider configuration includes kind, API address, environment variables, options, and models.
- provider runtime is responsible for `list`, `getProvider`, `getModel`, `getLanguage`, `defaultModel`.
- The request is ultimately handed to Vercel AI SDK's `streamText`.
- All provider differences focus on `ProviderTransform`, such as message cleaning, tool call id, cache marker, reasoning parameters, unsupported media, providerOptions.
- Message history records the `providerID` and `modelID` that generated the message, and does not reuse the old provider's private metadata after switching models.

How PixCode does it:

- Use `provider/model` as a unified model reference for CLI, configuration and session events.
- Internally parsed into `{ providerId, modelId }` as early as possible.
- Handle provider differences with a centralized transform layer.
- Each assistant/tool ​​history records the model used at that time to avoid polluting requests when switching models.

### 2.2 Vercel AI SDK

Key capabilities of AI SDK:

- `generateText` and `streamText` are unified entrances for text generation and streaming generation.
- Provider registry allows you to put multiple providers in one registry and access the model using simple strings.
- AI SDK provider covers mainstream model services and cloud platform providers.
- `@ai-sdk/openai-compatible` supports OpenAI-compatible API.
- There are unified abstractions for tool calling, structured output, reasoning, providerOptions and middleware.
- Vercel AI Gateway supports specifying provider/model using strings in the form of `<provider>/<model>`, and handles multiple providers through a unified entrance.

How PixCode does it:

- Call `streamText` / `generateText` in the adapter instead of implementing the provider wire protocol yourself.
- provider registry is used to assemble available models; `gateway` and custom factory only belong to the trusted internal configuration of adapter/bootstrap and cannot be declared through user file configuration.
- Provider-specific advanced capabilities enter adapter through controlled `providerOptions`, not core.
- Gateway/proxy should still use `openai-compatible` in the first version of the user configuration interface. The adapter can internally receive the constructed `gateway` provider config for trusted bootstrap injection or testing, but the file configuration schema does not accept the `gateway` kind; if it is to be opened to user configuration later, the authentication, proxy, audit, error and test contracts must be completed first.

AI SDK document entry:

- <https://ai-sdk.dev/docs/ai-sdk-core/provider-management>
- <https://ai-sdk.dev/docs/reference/ai-sdk-core/provider-registry>
- <https://ai-sdk.dev/docs/ai-sdk-core/generating-text>
- <https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling>
- <https://ai-sdk.dev/providers/openai-compatible-providers>
- <https://vercel.com/docs/ai-gateway/models-and-providers>

---

## 3. Module Boundary

The model layer is only split into four pieces, no more excessive splitting.

### 3.1 Model Config

Responsible for reading configuration and generating provider definition. Model running configuration must come from user, project, session or CLI explicit configuration; the system default configuration does not provide a directly callable provider/model.

Minimal user configuration form uses provider-first: `provider` declares connection and model metadata, `model`
Only the `provider/model` reference of the current main model is saved.

```json
{
  "$schema": "https://pixcode.ai/schema/config-v2.json",
  "provider": {
    "deepseek": {
      "kind": "openai-compatible",
      "name": "DeepSeek",
      "options": {
        "baseURL": "https://api.deepseek.com",
        "apiKey": "sk-..."
      },
      "models": {
        "deepseek-v4-pro": {
          "name": "DeepSeek V4 Pro"
        }
      }
    }
  },
  "model": "deepseek/deepseek-v4-pro"
}
```

When it is necessary to explicitly distinguish between the main model and the lightweight model, `model` is expanded into a role map, but the role value can still only be
`provider/model` Quote:

```json
{
  "provider": {
    "deepseek": {
      "kind": "openai-compatible",
      "name": "DeepSeek",
      "options": {
        "baseURL": "https://api.deepseek.com",
        "apiKey": "sk-..."
      },
      "models": {
        "deepseek-v4-pro": {},
        "deepseek-chat": {}
      }
    }
  },
  "model": {
    "main": "deepseek/deepseek-v4-pro",
    "lite": "deepseek/deepseek-chat"
  }
}
```

`model` and `model.main` / `model.lite` must point to an explicitly declared provider/model in `provider`.
Configuration files do not support inline model targets, nor the old `small_model` / `model.small` compatibility keys.

```json
{
  "$schema": "https://pixcode.ai/schema/config-v2.json",
  "provider": {
    "provider-auth-zai": {
      "kind": "openai-compatible",
      "name": "Z.AI",
      "options": {
        "baseURL": "https://api.z.ai/api/coding/v1",
        "apiKey": "sk-..."
      },
      "models": {
        "glm-5": {
          "name": "GLM-5",
          "reasoning": {
            "enabled": true,
            "levels": ["low", "medium", "high"],
            "defaultLevel": "medium"
          },
          "modalities": {
            "input": ["text", "image"],
            "output": ["text"]
          },
          "limit": {
            "context": 200000,
            "output": 8192
          }
        },
        "glm-4.7": {
          "name": "GLM-4.7"
        }
      }
    }
  },
  "model": {
    "main": "provider-auth-zai/glm-5",
    "lite": "provider-auth-zai/glm-4.7"
  }
}
```

`provider.*.kind` is the provider adapter resolution method in user file configuration. The first version only allows `anthropic`, `openai`
and `openai-compatible`; other kinds (including `gateway` / `custom` available inside the adapter) must be rejected by the config schema. Configuration files are not exposed to `npm`
fields to avoid making dynamic package loading into a user contract. If dynamic npm provider is supported in the future, permissions must be added first.
Installation, caching, auditing, and error contracts.

`provider.*.models.*` is model capability metadata, which will be projected into `modelCatalog.overrides` when loading:
The key of the models map defaults to the runtime model id, which will be passed to the corresponding AI SDK provider as it is; `name`
Display name only. If aliases are supported in the future, the mapping of keys to runtime ids must be clarified through separate fields and testing.
`reasoning` indicates whether thinking and optional thinking levels are supported, `modalities.input` / `attachment` indicates whether images are supported,
`limit.context` and `limit.output` represent the context window and maximum output. Capability metadata alone cannot make a model available;
Runnable models must still be explicitly selected by `model` or `model.main` / `model.lite`.
`models.*.options` and `reasoning.providerOptionsByLevel.*` can write the original parameters of the kind;
When loading, the config service is packaged into the `providerOptions` namespace of the AI ​​SDK according to `kind`, for example
`openai-compatible` will be normalized to `openaiCompatible`.
Configure the default reasoning derived when `provider.*.models.*` has no explicit `reasoning` metadata
Provider options must be generated by provider kind: GLM/DeepSeek default values ​​derived by model id cannot be pressed first
OpenAI-compatible application is then handed over to Anthropic-compatible transport, otherwise TUI/PixCode app-server will display thinking
Enabled, but the final Anthropic-compatible request body will not contain `thinking`. `kind: "anthropic"`
GLM / non-V4 DeepSeek default switch must be mapped to `providerOptions.anthropic.thinking.type`;
`deepseek-v4*` must be mapped to `providerOptions.anthropic.thinking.type = "enabled"` and
`providerOptions.anthropic.effort = level`.

### 3.1.1 DeepSeek V4 Pro compatible

The thinking switch of DeepSeek V4 is enabled by default, and users only select reasoning effort. OpenAI-compatible
The interface splits the thinking switch and reasoning effort into two parameters: PixCode configuration/policy layer through
`providerOptions.openaiCompatible.thinking.type` expresses the thinking extension, and the adapter will be canonical
The namespace is projected to the provider-name namespace actually read by the SDK, and finally the top layer of the HTTP body is sent
`thinking.type` and must not contain the literal `extra_body`;
`reasoning_effort` only accepts `high` / `max`. Anthropic-compatible
The final request of the interface also only exposes `high` / `max` two levels, and the intensity is controlled through `output_config.effort`;
The input field passed by PixCode to AI SDK is `providerOptions.anthropic.effort`, which is mapped by SDK to the final
`output_config.effort`.
PixCode maintains the same contract with `deepseek-v4*`:

- The model default policy declares the canonical reasoning levels of DeepSeek V4 as
  `high` / `max`, the default gear is `max`.
- Under OpenAI-compatible transport, each DeepSeek V4 reasoning level must generate PixCode at the same time
  canonical provider options: `providerOptions.openaiCompatible.reasoningEffort` and
  `providerOptions.openaiCompatible.thinking.type = "enabled"`. Both are mapped to the top level by the SDK
  `reasoning_effort` and `thinking.type`; the final request must not contain the literal `extra_body`.
- When Anthropic-compatible is injected into the target, PixCode app-server also only displays `high` / `max` and outputs
  `providerOptions.anthropic.effort = level` with
  `providerOptions.anthropic.thinking.type = "enabled"`.
- The model id of DeepSeek V4 cannot determine the transport. The PixCode app-server injection model still uses Anthropic-compatible by default;
  Only if the client explicitly passes in the provider kind, configures the target, or hits the independent GPT prefix OpenAI native
  When the routing policy is set, other transports are switched.
- When compatible with old thought level, `low` / `medium` is normalized to `high`, `xhigh` is normalized to `max`;
  These aliases are not exposed as canonical levels for new sessions.
- runtime requests must still come from an explicit `model` / `provider` configuration; the catalog only provides display name and capability metadata.
- Model transform identifies `deepseek-v4` series in model id and plays back on historical assistant messages
  `providerOptions.openaiCompatible.reasoning_content`. Ordinary assistant history only exists if non-empty
  This field is only sent when reasoning text (including existing non-empty `reasoning_content`); it is not created when there is no non-empty reasoning
  Empty field. Assistant history with tool calls continues to retain existing compatible behavior: even if there is no reasoning text to replay for the time being,
  You can also send an empty string to meet the backend's requirements for the tool-call continuation message format.
- The `reasoning_content` compatibility logic only applies to OpenAI / OpenAI-compatible transport.
  If DeepSeek or aggregation gateway access via Anthropic-compatible transport, history assistant
  The `reasoning` block in must be retained as Anthropic reasoning/thinking content and must not be rewritten to
  `openaiCompatible` provider options.
- The runtime must use the reasoning/thinking returned by the model as provider-visible assistant content block
  Save to in-memory history and session part; when subsequent tool result requests playback of the same assistant turn,
  You can't just keep the tool call and discard the reasoning block.
- The history replay contract is a general strategy for Anthropic-compatible, not DeepSeek or MiMo
  Special sentence. Any Anthropic-compatible provider returned in thinking mode
  When `thinking` + `tool_use` is used, the next request with `tool_result` must play back the same
  thinking block in assistant message.
- AI SDK Anthropic provider only carries Anthropic reasoning metadata in the reasoning part
  The `thinking` block will be sent only; if the compatible backend does not return signature, PixCode will be in Anthropic
  `anthropic.signature = ""` must be added to the history transform of transport to avoid
  reasoning is silently discarded by the AI ​​SDK with `unsupported reasoning metadata`.
- DeepSeek V4 Anthropic-compatible replays assistant tool-call history if the runtime does not
  After capturing the replayable reasoning block, you must also synthesize the empty `thinking` block and fill it in before `tool_use`.
  `signature = ""`. This is to cover scenarios such as streaming recovery, provider not exposed thinking delta, etc.
  Ensure that the `content[].thinking` field existence requirement of DeepSeek thinking mode will not be implemented in the future
  `tool_result` was missing from the request.
- When runtime aggregates streaming reasoning, it cannot be assumed that the provider must send `reasoning_start` first;
  A reasoning block must also be created and saved when an orphaned `reasoning_delta` is received.
- The final request projection must remove the reasoning block with `text === ""` and no `providerOptions` key,
  Avoid empty streaming shells without provider semantics being sent to the backend. This rule only applies to request-local transform,
  Do not modify in-memory history or session part; whitespace characters are not equal to the empty string, any known or unknown
  Provider metadata is retained as opaque data. DeepSeek V4 Anthropic-compatible tool-call
  Empty thinking placeholders are synthesized according to the previous rule after filtering, so they are not affected.
- During playback of DeepSeek OpenAI-compatible, the adapter aggregates non-empty `reasoning` blocks to message-level
  `providerOptions.openaiCompatible.reasoning_content` and remove the reasoning block from the `content` array.
  The empty reasoning block of the normal assistant must also be removed, and no empty reasoning block can be created as a result.
  `reasoning_content`; assistants with tool calls still follow the empty string compatible behavior above.

### 3.1.2 MiMo reasoning_content playback compatibility

When the MiMo series is turned on in thinking mode and there is tool call history, subsequent rounds of requests must be fully returned.
`reasoning_content` in assistant history. PixCode maintains and DeepSeek V4 for any MiMo model
OpenAI-compatible replays consistent contracts:

- Model transform recognizes provider id as `mimo`, or model id as `mimo` case-insensitively
  Beginning model.
- This compatibility logic only applies to OpenAI / OpenAI-compatible transport; Anthropic-compatible
  transport does not rewrite reasoning blocks.
- During OpenAI-compatible playback, the adapter aggregates the non-empty `reasoning` blocks in the assistant history into
  message-level `providerOptions.openaiCompatible.reasoning_content`, and from `content`
  Array removal reasoning block.
- The normal assistant does not send an empty string when there is no reasoning text to play back; the assistant with tool call
  The existing empty string compatibility behavior is retained to ensure that the message form of subsequent tool result requests is stable.

in principle:

- PixCode's own environment variables continue to use the `PIXCODE_` prefix.
- If the `~/.pixcode/cli/config.json` containing the model configuration, project configuration, session configuration or CLI override is not loaded, the model request must fail with the error code `model_config_missing`.
- Neither `modelCatalog.overrides` nor `PIXCODE_API_KEY` alone make a model available; they only provide capability metadata or key fallback.
- `PIXCODE_MODEL` is the only entry point to declare the currently runnable model from an environment variable. When a non-empty `PIXCODE_MODEL` exists, the env scope generates a complete main model target and overwrites the `model` configuration in user/project `config.json` according to the configuration priority; this is equivalent to ignoring the model selection and provider connection in the file in this process. CLI/session override is still higher than env.
- env ​​model target uses `anthropic` adapter by default. `PIXCODE_MODEL` can be a bare model id, in which case the provider id defaults to `anthropic`; it can also be `provider/model`, in which case the provider id takes a slash prefix, but the adapter kind is still `anthropic`, which is used for Anthropic-compatible gateway. `PIXCODE_BASE_URL` is only used as the base URL of the target when `PIXCODE_MODEL` is in effect; setting `PIXCODE_BASE_URL` alone will not make the model available, nor will it overwrite the file configuration.
- A non-empty but unparseable `PIXCODE_MODEL` is a configuration error and startup must fail with the original parse error cause; cannot fall back silently to a file model configuration.
- env ​​model target does not write `PIXCODE_API_KEY` into runtime config. API keys continue to be resolved at model registry boundaries according to existing fallbacks: standard provider key, provider-derived key, and finally `PIXCODE_API_KEY`.
- API keys are preferentially read from `model.apiKey` / `model.main.apiKey` / `model.lite.apiKey`; when the configuration is not provided, the adapter can fallback from environment variables, such as provider-derived key, standard provider key or `PIXCODE_API_KEY`.
- Do not expose `apiKeyEnv` as a user configuration field. The environment variable name is an internal compatibility policy of the adapter and does not enter the long-term user configuration interface.
- `headers` supports custom string map and passes it to the provider adapter as it is, but logs, errors and session events must go through the sensitive field redaction.
- The CLI entry is responsible for finding the nearest `.env` from the current working directory upwards at runtime and loading it into the environment; existing shell environment variables take precedence and are not overwritten by `.env`.
- The build process must not read `.env` or inline API keys into `dist` products to avoid leakage of stale secrets and secrets.
- core does not read `process.env`.
- The configuration only declares the model target and provider connection parameters, and cannot directly create network requests or SDK instances.
- model capability metadata does not save the API key, nor does it determine which model is currently used; it only provides provider/model capability metadata, and user explicit configuration always takes precedence.

### 3.2 Model Registry

Responsible for assembling provider config into AI SDK provider or provider factory.

Responsibilities:

- Register the built-in provider.
- Register OpenAI-compatible provider.
- The first version of the file configuration rejects provider kinds other than `anthropic`, `openai`, and `openai-compatible`.
- The registry typed API can assemble `gateway` provider config and custom provider factory passed in by trusted callers; these are not long-term user configuration surfaces and cannot bypass config schema, permissions and audit boundaries.
- If you need to open the AI ​​Gateway or custom provider package to user configuration in the future, you must first complete the permissions, installation, caching, auditing and error contracts.
- Parse `provider/model`.
- Return provider model handle to request runner.

Don’t do:

- Do not expose AI SDK `LanguageModel` in core.
- Do not write secret into session event.
- Do not silently swallow provider init errors.

### 3.3 Model Runner

Responsible for a model request.

Responsibilities:

- Receive core's provider-agnostic request intent.
- Call transform to convert PixCode messages/tools into AI SDK `ModelMessage` / `ToolSet`.
- Call `streamText` or `generateText`.
- `allowSystemInMessages: true` must be explicitly set when calling the AI ​​SDK. PixCode system message
  Unifiedly constructed and audited by the core/context builder, it belongs to the formal context contract of this project; do not let the AI ​​SDK
  The general security prompts are directly written to user-visible `stderr`, and do not use global ones in the runner layer.
  `AI_SDK_LOG_WARNINGS` or coarse-grained stderr silently hides other provider diagnostics. PixCode Protocol
  You can install a dedicated warning logger at the stdio entrance to write AI SDK warnings into structured logs to avoid ordinary text.
  Pollute NDJSON protocol frames on stdout.
- Convert AI SDK stream back to PixCode model event.
- Handle tool calls to PixCode ToolRuntime instead of letting tools bypass the permission system.
- Normalized usage and errors.
- Propagate the current `TraceContext.traceId` in the HTTP header of each outbound model request to ensure that provider, gateway, proxy and local logs can be concatenated with the same `traceId`.

in principle:

- Tool execution still follows the PixCode tool lifecycle: schema, permission, trace, adapter I/O, and artifact.
- AI SDK is only responsible for the tool calling protocol and streaming on the model side.
- Side-effecting tools do not rely on the AI ​​SDK's approval as the only security boundary.
- header Injection occurs at adapter per-request call layer instead provider Static configuration layer; the same provider factory will be multiple session/turn Reuse, cannot put dynamic `traceId` solidified in provider config middle.

Outbound model requests are uniformly sent by the adapter per-request layer with the following attribution headers:

- `x-request-id`: required, equal to the `requestId` of the current physical model request.
- `x-pixcode-trace-id`: required, equal to the `traceId` of the current model request.
- `x-session-id`: Sent when a session exists, using the session id with the internal prefix stripped off.
- `x-query-id`: sent when query exists, using the query id after stripping the internal prefix.
- `x-pixcode-session-type`: required, can only be `main`, `subagent`, `side_chat` or `other`.
  `selection_side_chat` (including `/side`, `/btw`) is mapped to `side_chat`. by runtime model handle
  The host session type is uniformly bound. Title, Memory and tool internal requests inherit the host; workspace independent requests are `other`.
  Independent of the usage field described below, the session type is not overridden based on usage. For complete semantics see
  `docs/superpowers/specs/2026-06-09-agent-model-request-session-header-design.md`.
- `x-pixcode-query-source`: sent when there is a valid `metadata.querySource`, retain `compact`,
  `session_title`, `project_memory_extract` and other calling purposes. Only 1–128 are accepted after removing leading and trailing spaces.
  ASCII letters, numbers, underscores, dots, colons or dashes; omitted when missing or illegal values, does not fall back to static with the same name
  header. This rule is shared by generate/stream, retry, and skip transcript requests.
- `x-pixcode-session-features`: capability tags used so far in this session (such as `workflow_cmd`, `workflow_auto`),
  Comma separated, dictionary order, only increasing, not decreasing. Omitted when there is no label or the value is illegal; workspace independent requests are not sent; provider is static
  The header with the same name is removed. For owner, inheritance and cold recovery rules, see [session-features-header.md](session-features-header.md).

The source header of the model request (`buildCliPixCodeSourceHeaders`, and the provider endpoint routing configuration GET
In the reused shared source header), `X-Client-Language` takes the value according to the following priority:

1. Environment variable `PIXCODE_CLIENT_LANGUAGE`: The current interface language is written when Desktop starts the Agent sub-process.
   (BCP-47, such as `zh-CN`, `en-US`, `ja-JP`, `ru-RU`, `ko-KR`).
   - Purpose: The `Intl` of the Agent process only represents the system language; there is no `LANG` when the App is launched from Finder/Dock.
     Node ICU falls back to `en-US`. When Japanese/Russian/Korean is selected for the interface, model requests are still sent to `en-US`.
   - Remove the leading and trailing blanks from the value, and it must be printable ASCII; empty or illegal values ​​are considered not set, and the next item will be dropped, no error will be reported, and the request will not be blocked.
   - Only read when spawning: After the interface language is switched, the next started Agent process will take effect (existing processes will not be restarted).
   - The independent CLI/TUI does not set this variable; it also takes effect when the user manually sets it.
2. Process `Intl.DateTimeFormat().resolvedOptions().locale` (original rule).
3. When neither exists, it is `unknown`.

Injector: The local Desktop Host writes in `resolveSpawnEnv` (`resolveClientLanguage`, which is the real-time interface language pushed by Main);
desktop-attached remote Host (SSH/WSL/Docker Source Server) is a resident daemon shared by multiple Desktops. There is no
The language channel of Desktop→Agent is still reduced according to item 2, and cross-environment synchronization is designed separately. Test: `tests/model-config.test.ts`,
`tests/provider-endpoint-routing-source-headers.test.ts`.

Fine-grained diagnostic information such as `turnId`, `spanId`, `parentSpanId` only enters model status event, session event,
Trace spans and structured logs do not enter the provider-visible HTTP header. The above attribution header is only used for statistics,
Diagnosis and auditing are not used as a basis for authentication, billing, current limiting or business routing.

If the legacy call does not pass in `TraceContext` or metadata trace, the adapter can create a fallback `traceId`, but must ensure that the status event, log and request header use the same value. The runtime home path must still be passed in `TraceContext` explicitly.

### 3.4 Model Transform

This is the most important boundary of the model layer.

Responsibilities:

- PixCode message -> AI SDK message.
- PixCode tool contract -> AI SDK tool.
- PixCode artifact/attachment -> provider supported content.
- providerOptions injection.
- usage/error/event normalization.

The first version only does the necessary transform:

- Discard incompatible provider metadata when switching models.
- Unsupported inputs such as images, PDFs, and audios are converted into clear model-visible prompts or user-visible errors.
- tool result truncates and returns the artifact reference when it exceeds the budget.
- pending/running tool call is supplemented with interrupted result when resuming the request.
- providerOptions are only allowed from the configuration whitelist or the caller's explicit role policy.

Subsequent provider quirks can continue to be added here, but cannot be scattered into the agent loop.

---

## 4. Core data

### 4.1 ModelRef

PixCode session internally saves structured model references:

```text
providerId
modelId
source
role
variant?
```

The user can enter `zai/glm-5`, but the session event does not save the bare string as the only fact.

### 4.2 ModelLevel and ModelRole

The first version of PixCode only defined two model capability levels:

- `main`: the main model, responsible for ordinary dialogue, code modification, tool loop, complex reasoning and default subtasks.
- `lite`: lightweight model, responsible for titles, short summaries, hook judgments, lightweight classification, and low-risk structured small tasks.

`lite` is optional. When `lite` is not configured, the runtime must resolve `lite` to the current `main` instead of forcing the introduction of a second model, a second provider or additional environment variables.

ModelRole describes the purpose of a request and is not equivalent to the model level. The first version only supports a small number of roles:

- `main`
- `lite`
- `compact`
- `review`
- `subagent`

Default policy:

- `main` comes from user configuration or CLI parameters.
- `lite` comes from `model.lite`; inherits from `main` when not configured.
- `compact` inherits `main` by default, and can later point to `lite` or independent models through role policy.
- `review` inherits `main` by default, and can later point to a stronger or more conservative model through role policy.
- `subagent` inherits from parent by default; agent configuration can be explicitly overridden to `main`, `lite` or the full `provider/model`.

Configuration strategy:

- Use `model: "provider/model"` directly for single-model configuration, and use `model.main` / `model.lite` for multi-role configuration.
- The old `small_model`, `model.small`, and inline model target are no longer used as configuration inputs; the configuration schema should reject these forms.
- `model.compact` in the old implementation is not used as a user configuration item; compact is a request role and is resolved to `main` by default.
- The session event must record the final parsed `ModelRef` and role, such as `role: "lite"`, to avoid being affected by configuration drift again during recovery.

See [`lite-model-plan.md`](./lite-model-plan.md) for the implementation plan.

### 4.3 Model Config (compatibility configuration)

Model Config and Agent/Tools are **two independent dimensions**:

| Dimensions | Determinants | Attribution |
| ----------------- | ---------- | -------------- |
| **Agent + Tools** | Role/Ability | Deciding "what can be done" |
| **Model Config** | API Compatibility | Deciding "How" |

Model Config is mainly used to handle API compatibility differences between different models, which is usually solved with a thin layer of `if` in the code.

| Compatibility Scenarios | Examples |
| -------------- | --------------------------------------------------------------- |
| **Capability Support** | Some models do not support tool calling, streaming, or reasoning |
| **Parameter default values** | Different models have different default values ​​of maxTokens and temperature |
| **Request format** | Some models require special header, body fields or prompt formats |
| **Response parsing** | The error format and tool call structure of different models need to be normalized |

**Design principles:**

- Keep Model Config thin and don’t be overly abstract
- Compatibility processing converges at the adapter layer and does not enter the core
- If it can be solved with `if`, no configuration will be done. If it can be solved with configuration, no code branching will be done.

```typescript
interface ModelConfig {
  supportsTools?: boolean; //default true
  supportsStreaming?: boolean; //default true
  supportsReasoning?: boolean; //default false
  maxContextTokens?: number; // used for context window calculation
  defaultMaxTokens?: number;
  defaultTemperature?: number;
  requiresThoughtTag?: boolean; // Some models need to add tags to the prompt
}
```

### 4.4 Model Catalog and Reasoning Level

Model capability metadata no longer comes from bundled `catalog.json` or local `models-catalog.json`. A valid catalog starts from an empty collection and consists of `provider.*.models.*` projections, `modelCatalog.overrides` of `config.json` and a deterministic model default policy. Override the key to use `provider/model`, split the provider and model by the first `/`, and allow the model id itself to contain `/`. The catalog cannot provide a default runnable model; PixCode app-server/TUI can only use explicitly configured models as current session options, and the catalog is only used to supplement the capabilities, display names, and reasoning levels of these models.

Reasoning capabilities maintain two levels at the same time:

- `supportsReasoning`: Coarse-grained switch, used to determine whether the model has reasoning/thinking capabilities.
- `reasoning.levels`: A list of optional levels for PixCode app-server, TUI or other client presentation options.

Example:

```json
{
  "modelCatalog": {
    "overrides": {
      "openai/glm-4.7": {
        "supportsReasoning": true,
        "reasoning": {
          "enabled": true,
          "levels": ["low", "medium", "high"],
          "defaultLevel": "medium",
          "providerOptionsByLevel": {
            "high": {
              "reasoningEffort": "high"
            }
          }
        }
      }
    }
  }
}
```

rule:

- capability metadata only declares capabilities and does not determine which model is used for the current session.
- config override only covers the specified fields and does not require copying the entire model declaration.
- When only `supportsReasoning` is configured, it indicates Boolean capability coverage; if provider/model id can hit
  `Model Default Policy`, catalog service will complete the corresponding reasoning level or thinking toggle.
  Models that are completely unknown and have no default strategy hits will not generate levels out of thin air.
- When configuring `reasoning.levels`, defaults to `supportsReasoning: true` unless explicitly `reasoning.enabled: false`.
- The session only saves the currently selected model and thought level; after the model is switched, the catalog recalculates the available levels.

### 4.4.1 Model Default Policy

PixCode allows maintaining a thin layer of model default policies outside the catalog to handle "model id has been identified,
But the user did not write complete capability metadata in `config.json`" scenario. The strategy only fills in the default value of the capability and does not make the model available;
Runnable models must still be explicitly selected via `model` / `model.main` / `model.lite`, and the provider must be configurable.

The order of merging and digging out:

1. `provider.*.models.*` is first projected into `modelCatalog.overrides`; explicitly `modelCatalog.overrides` then overrides the projected fields with the same key.
2. Catalog service starts from an empty collection; each override will first get the model default policy according to provider/model id, and then use the configuration field to overwrite the default value.
3. When a pure catalog query hits an identifiable model id, a synthetic capability containing only the default policy fields can be returned, but it will not appear in `listCapabilities()`, nor will the model become runnable.
4. Runtime can still use its own cover when capabilities are missing, such as the compact policy’s default window of 200,000 tokens.

Default policy:

- If the model id (allowing compatible gateway prefixes) hits exactly `kimi-k3`, `k3` or `k3-256k`,
  The default `contextWindow` is `1048576`, `1048576` and `262144` respectively.
  `maxOutputTokens` are all `131072`, and support visual input; reasoning includes `low` / `high` / `max`
  Third gear, default `max`. OpenAI-compatible maps to
  `openaiCompatible.reasoningEffort`, Anthropic-compatible maps to `anthropic.effort`
  (AI SDK output `output_config.effort`); Neither link injects K2.x's `thinking` switch.
- If the model id is case-insensitive and ends with `-[1m]`, the default `contextWindow` is `1000000`.
- If the model id is case-insensitively equal to `deepseek-v4-pro` or `deepseek-v4-flash`,
  The default `contextWindow` is `1000000`; when the compatible gateway compiles the provider into the model id,
  For example `deepseek/deepseek-v4-flash` or `deepseek-ai/deepseek-v4-pro`, press the last one
  Matches model names following `/`.
- This strategy will affect context usage display, auto compact threshold, and runtime after model switching.
  context window and other logic that relies on the model context window.
- If the model id contains `claude` in a case-insensitive manner, the default reasoning uses the depth scale
  `low` / `medium` / `high` / `xhigh`, the default gear is `medium` and mapped to Anthropic
  Fixed budget thinking: `anthropic.effort = level`, `anthropic.thinking.type = "enabled"`.
- If provider id is `openai` and model id case-insensitively contains `gpt`, default reasoning
  Use `low` / `medium` / `high` depth levels, the default level is `medium` and mapped to
  OpenAI native `reasoningEffort = level`. OpenAI-compatible GPT model uses the same gear,
  But the provider option namespace is `openaiCompatible.reasoningEffort = level`. NativeOpenAI
  The canonical fields are only merged into the `openai` namespace at Adapter runner boundaries, retaining the same namespace
  The static options are then handed over to Responses SDK.
- If the model id starts with `deepseek-v4` in a case-insensitive manner, the default reasoning is used
  `high` / `max` two canonical gears, the default gear is `max`. Both gears are enabled
  `openaiCompatible.thinking.type = "enabled"` and set respectively
  `openaiCompatible.reasoningEffort = "high"` / `"max"`. Anthropic-compatible
  Injecting the model uses the same set of canonical gears, but the provider options input is mapped to
  `anthropic.effort`, the final request body is output by the AI ​​SDK as `output_config.effort`.
  When compatible with old levels, `low` / `medium` will be mapped to `high`, and `xhigh` will be mapped to `max`.
- If the model id contains `glm` in a case-insensitive manner, or contains `deepseek` but not `deepseek-v4`
  series, the default reasoning is not `low` / `medium` / `high` and other levels, but
  `enabled` / `disabled` two-position switch. The default gear is `enabled`.
- Declared via `provider.*.models.*` in `config.json` but without explicit reasoning metadata
  Other `anthropic` or `openai-compatible` models also use the `enabled` / `disabled` two-position switch by default;
  This way the TUI/CLI/PixCode app-server always has an optional thought level for configuring the model. Pure catalog queries will not be for completely unknown models
  Synthesize universal switches to avoid expanding catalog query semantics.
- OpenAI-compatible switch `enabled` maps to request provider option:
  `openaiCompatible.thinking.type = "enabled"`; `disabled` similarly maps to
  `"disabled"`. Anthropic-compatible non-Claude switch maps to `anthropic.thinking.type`,
  Claude-specific `anthropic.effort` is not output.
- GLM default policy does not set `clear_thinking: false`. Only in PixCode can the complete save and return
  Only after `reasoning_content` in the assistant history can you consider exposing the "reservative thinking" strategy.
- Default reasoning if model id contains `opus-4.7` or `opus-4-7` case-insensitively
  Levels include `low`, `medium`, `high`, `xhigh`, `max`, and the default level is still `medium`.
  The default Anthropic provider options for each level use `anthropic.effort = level` and
  `anthropic.thinking.type = "adaptive"`,therefore TUI,CLI and PixCode app-server All from catalog/config
  Share the same Opus 4.7 thinking depth compatible logic.
  This rule is for compatibility with Claude Opus 4.7 and its
  Dash variant; only adds reasoning metadata and provider options, does not change provider connections or runnable model selection.
- If the request goes to `@ai-sdk/anthropic` and the caller does not explicitly pass `maxOutputTokens`, the model adapter
  Default is `64000`. Explicit request values ​​take precedence; this rule only applies to the request layer and does not change the catalog or model default policy.
- If the user explicitly writes related capability fields in `config.json` or catalog override, the explicit value takes precedence over
  model default policy.

### 4.4.1 Reasoning effort command surface

The TUI local `/effort [list|<level>]` command reads the optional thinking depth from the `reasoning.levels` of the current model, and maps the selected level to the same `reasoning.providerOptionsByLevel[level]` runtime provider options. `/variant` only inputs compatible aliases and does not introduce independent model variant configuration.

The `/effort` entry of the interactive TUI uses the same form of composer candidate popup as `/model`: filtering from the optional level list exposed by app/server when typing `/effort` or `/variant`, and submitting an explicit `/effort <level>` after Tab/Enter selection. Empty `/effort`, `/variant` and `list` arguments are still returned as plain text lists by command center as non-popup clients and debug paths.

A successful `/effort` switch only updates the current session runtime `modelProviderOptions` and global `local_setting(model.reasoningLevel)` preferences, without patching `model` or provider configuration in `config.json`. Subsequent new sessions read this global preference without explicit runtime provider options; if the current model does not support this level, it falls back to the `defaultLevel` or the first level of the model catalog.

### 4.5 ModelMetadata

First version metadata is kept thin:

```text
displayName?
contextWindow?
maxOutputTokens?
supportsTools?
supportsJsonSchemaOutput?
cost?
```

This early metadata sketch is superseded for input/output formats. Current
runtime format facts use the complete Active Model
`properties.input_format` / `properties.output_format` contract documented in
`docs/working-memory/provider-refactor/design/model/input-output-format.md`.

source:

- User configuration.
- provider static declaration.
- Optional remote models list.
- fallback default value.

Do not make large model catalogs. When catalog is needed, you can access the `models.dev` data source, but not P0.

---

## 5. Request process

```text
user turn
  -> core select ModelRef
  -> Model Registry parsing provider/model
  -> Model Transform compile messages/tools/providerOptions
  -> Model Runner calls AI SDK streamText/generateText
  -> AI SDK returns text/tool/reasoning/usage/error stream
  -> Model Runner converts to PixCode session events
  -> ToolRuntime execution tool
  -> Continue with the next round
```

`workspace/generateText` is a controlled short text sidecar: the caller only provides a single user prompt,
Not opening tools. Git commit message generation is fixed using `querySource = "git_commit_message"`;
This type of request has a small output budget, and the runtime must be closed before calling `modelAdapter.generateText`
reasoning/thinking provider options to prevent the high reasoning level of the user's current session from
`max_tokens` is consumed on thinking tokens, resulting in empty text being returned. Close conversion must be consumed simultaneously
`modelRef` corresponds directly to the original provider options: existing `thinking`/`enable_thinking` is used
switch, GLM-5.2, etc. explicitly support `none` for effort-only model writing in canonical
`reasoningEffort=none`; only effort must not be deleted, nor `extra_body` must be resynthesized.

Key events:

- `model.selected`
- `model.request.started`
- `model.stream.delta`
- `model.tool_call.started`
- `model.tool_call.completed`
- `model.usage.recorded`
- `model.network.started`
- `model.network.retry_scheduled`
- `model.network.failed`
- `model.network.completed`
- `model.request.failed`
- `model.request.completed`

All events must have `traceId`, `sessionId`, `turnId` and `ModelRef`.

Model Runner only exposes the provider-neutral `ModelStatusSink` to the UI layer, and does not pass the AI ​​SDK, HTTP library or provider original error object to the UI. The event form is `ModelNetworkStatusEvent`, which contains at least:

```text
type
timestamp
traceId
sessionId?
turnId?
requestId
model
transport          # http | sse | websocket
attempt
maxAttempts
```

`requestId` represents a physical provider request, not a logical request for the entire user turn. adapter retry Each time a new HTTP/SSE provider request is initiated, a new `requestId` must be generated and written to the event and `x-request-id` header; the same round of retry links is associated with stable `traceId`, `sessionId`, `turnId` and an incremental `attempt`. The first attempt can use the `metadata.requestId` passed in by the caller, and subsequent attempts are prohibited from reusing this value.

Current stable events:

- `model_request_started`
- `model_request_completed`
- `model_request_failed`
- `model_retry_scheduled`
- `model_stream_stalled`

`model_request_failed` must carry stable `reason`, `retryable`, safe `message` and optional `statusCode`; `model_retry_scheduled` must carry `reason`, `delayMs`, `nextAttempt` and safe `message`. The UI can only consume these stable fields and cannot rely on provider error text, headers, response body or SDK private fields.

---

## 6. Error handling

The first version only defined these stable errors:

- `provider_not_found`
- `provider_not_configured`
- `invalid_model_ref`
- `invalid_model_request`
- `model_not_found`
- `model_request_failed`
- `model_request_cancelled`
- `model_request_timeout`
- `model_rate_limited`
- `model_context_exceeded`

Error request:

- Retain original cause.
- Give users actionable tips.
- Do not rely on provider error text for process judgment.
- Do not leak API keys, headers, and complete prompts.

The reasons for network request failure are unified into stable enumerations. The first version includes:

- `rate_limited`
- `provider_overloaded`
- `server_error`
- `network_error`
- `timeout`
- `stream_idle_timeout`
- `stale_connection`
- `auth_refresh`
- `auth_failed`
- `cancelled`
- `context_exceeded`
- `invalid_request`
- `provider_not_configured`
- `proxy_error`
- `tls_error`
- `unknown`

The default internal retry of the AI ​​SDK cannot meet the observability requirements because the UI and logs cannot see the reason for each retry. The PixCode adapter should set the SDK internal `maxRetries` to `0`, implement its own retry loop at adapter boundaries, and publish a `ModelNetworkStatusEvent` on each failure, retry queue and final failure. The default retry is only allowed to occur in the request phase that has not yet produced submitted output; streaming requests can be retried after temporarily discarding `reasoning_delta`, `tool_input_delta` and other side-effect-free prelude events, but once `text_delta`, `tool_call` or `finish` has been output to the upstream, it will not be automatically replayed to avoid repeated content or repeated tool calls. If you subsequently enable early tool execution during model SSE, you must retry according to the ledger and recovery anchor semantics of `streaming-tool-execution-and-recovery.md`; you cannot fallback to non-stream fallback, nor can you implicitly restore the tool state by continuing to write from half the assistant text.

Model SSE is a long-lived connection and normal HTTP total request timeouts should not apply. PixCode adapter must use event interval idle timeout: the first request defaults to 600000ms, which can be overridden by `modelStream.idleTimeoutMs` in `~/.pixcode/cli/config.json`; waits for the first stream event from the beginning of the request, and resets the timing after each AI SDK stream chunk / SSE event arrives; as long as events continue to arrive, even if the total time elapsed exceeds the initial idle timeout, it is allowed to continue. SSE idle timeout increases in retry scenarios: every time an adapter retry or core stream recovery retry occurs, 30000ms are added to the adapter base timeout. For example, the default first request is 600s, the first retry is 630s, and the second retry is 660s. When the idle timeout is exceeded, the adapter issues `model_stream_stalled`, terminates the current provider request, normalizes the failure to `stream_idle_timeout`, and automatically retries according to the unified retry budget when the submitted output has not been generated. This configuration is read when the model adapter is constructed. After modifying `config.json`, you need to create a new agent/runtime to ensure it takes effect.

Retry semantics uses the user-understandable "number of retries" as the default configuration caliber, and the default is `maxRetries = 10`. Runtime events inherit the `maxAttempts` field to represent the total number of attempts, so `maxAttempts = 11` in the default event corresponds to 1 first request and 10 retries. The implementation must not mistake `maxAttempts` for the number of retries; the log needs to contain both `maxAttempts` and the derived `maxRetries` to facilitate troubleshooting of the reasons for waiting and final failure. User-side displays such as TUI and PixCode app-server must convert `attempt` / `maxAttempts` into `retry` / `maxRetries` in the projection layer. By default, the first retry displays `1/10` instead of internal attempt calibers such as `2/11`.

The backoff strategy uses exponential backoff plus jitter by default: `baseDelayMs = 2000`, `backoffFactor = 2`, and the upper limit of ordinary backoff `maxDelayMs = 60000`. If the provider returns `retry-after-ms` or `retry-after`, the adapter must preferentially use the waiting time indicated by the provider; `retry-after-ms` is more precise and has a higher priority than `retry-after`. If the provider also returns `x-should-retry: false`, the adapter must ignore the provider `retry-after-ms` / `retry-after` wait prompt and fall back to the local retry fallback. In order to avoid uncontrollable waiting caused by abnormal headers, the provider header is only used when `0 <= delay <= 5min` or delay is less than the current exponential backoff time, otherwise it falls back to local exponential backoff. `retry-after` supports both seconds and HTTP date formats.

The structured business code clearly indicates that when the long-term quota is exhausted, in arrears, or the package expires, the adapter must classify it as a termination failure, retain the original security message of the provider, but set `retryable = false` and end the current request immediately, and must not fall into the general HTTP `429` automatic retry. Category input is only allowed to come from the parsed error data of the AI ​​SDK or the existing `ProviderBusinessError.providerCode`. It is not allowed to add a raw response field for a certain manufacturer to bypass parsing or match natural language error copy. The same AI SDK parsed error details must be used by failure classification, `model_request_failed` diagnostic field and final adapter error context at the same time. Provider code, message or request id must not be lost after classification, nor must they be parsed repeatedly by each consumer. OpenAI-compatible's `insufficient_quota`, OpenAI's `credit_balance_exhausted` / `organization_spend_limit_exceeded` / `project_spend_limit_exceeded` / `organization_usage_limit_exceeded`, Kimi's `exceeded_current_quota_error`, MiniMax's `1008` / `2056`, account provider's long-term quota and package business code, and TokenHub's `20097` are all termination signals; however, only the code actually exposed to the unified error object in the current AI SDK provider schema enters the mapping, and the AI SDK cannot be bypassed to fill in the fields.

The termination semantics of `insufficient_quota` must not depend on the existence or waiting time of `Retry-After`; `Retry-After` only uses the existing parsing and diagnostic purposes and does not participate in the `retryable` judgment of business code. Instantaneous capacity and rate codes such as Kimi's `engine_overloaded_error` / `rate_limit_reached_error` and Anthropic's `overloaded_error` / `rate_limit_error` must continue to be retryable.

Model I/O diagnostic traces persist by session to `~/.pixcode/cli/{debug,rollout}/model-io-<sessionId>.jsonl`. This is not a product timeline, nor does it enter the session recovery chain; it is used only to debug real provider request/response. Development mode is determined by `PIXCODE_RUNTIME_ENV=development`; `NODE_ENV` does not participate in PixCode runtime judgments. By default, a bounded policy is used: production mode restricts session file count and single-file size, while development mode restricts single-file size and applies `full` / `delta` / `tail` compression to repeated request contexts. App Settings "Retain full model I/O" defaults to off; once enabled, file eviction, single-file resets, message compression, and production field pruning are skipped starting with the next model attempt. Credential sanitization for headers and request metadata must be preserved in both modes; recording failures must not impact the main model request path. Full setting contract is in `docs/model-io-full-retention-setting.md`.

When the provider returns HTTP 200 but the business protocol fails, the adapter must treat it as a model request failure, rather than letting the AI ​​SDK continue to propagate empty results or `finishReason: other` upstream. Compatibility judgment is placed at the provider HTTP fetch boundary: if the JSON response body contains `success: false`, or `code` / `error_code` exists and is not `0` / `"0"`, a provider business error will be thrown. For user-visible error messages, `msg` is used first, followed by `message`, and then nested `error.message` is used; when there is no security message, the general provider business error copy is used. The error is normalized to `model_request_failed` by the Model Runner and retains the original cause, security digest of the business `statusCode` / provider code, and response headers for retry attribution. Business errors are not automatically retried by default, but when the business error can be safely mapped to `HTTP 5xx`, it should be regarded as a provider server error and reused in the unified retry budget; when the structured code of the provider business error clearly indicates the upstream network failure, for example, the account provider compatibility layer returns `code=1234` and the user-visible message is usually "network error, error id..., please try again later", or the provider explicitly returns `network_error` / `network_error_retryable` should be normalized to `network_error` and reused in the unified retry budget; `1120` / `1230` / `1302` / `1303` / `1305` / `1312` in the account provider document indicating temporary account access exceptions, calling process exceptions, concurrency/frequency/platform traffic restrictions or model access overload should also be reused in the unified retry budget. 4xx, permissions, packages, long-term quota reset and other business errors not mapped to `5xx`, network failure, throttling or overload remain non-retryable. The diagnostic log can only enter the structured log summary, including `requestId`, `traceId`, finish reason, usage, text length, tool call number, stream chunk count and provider body security summary. It does not record the complete prompt, complete headers or large response body.

Streaming SSE must also perform the same business error recognition. Some OpenAI-compatible providers return `event: error` in HTTP 200 `text/event-stream` responses, placing business errors inside `data` JSON (e.g. `{ "error": { "code": "1311", "message": "Current subscription does not have access to GLM-5V-Turbo" }, "request_id": "..." }`), followed by `[DONE]`. The provider fetch boundary must inspect SSE frame-by-frame without buffering the entire stream or disrupting frame order: when an SSE event is `error` or data JSON matches the `success/code/error_code/error.message` business failure rules above, terminate the response body and throw `ProviderBusinessError`. This error must retain the provider code, request id, response HTTP status, safe body summary, and response headers. Model Runner normalizes the error semantics and reuses the unified retry budget if no committed model events have been emitted and the error maps to `HTTP 5xx` or indicates provider network failure, throttling, or overload; otherwise it publishes a final `model_request_failed` using the provider-supplied safe message. Non-JSON frames, `data: [DONE]`, and normal delta frames are passed through unchanged.

---

## 7. Current implementation point

At this stage, Vercel AI SDK has been introduced and connected to the core runtime through the adapter. Implementation verification time:
2026-05-07.

- `packages/contracts/src/model/index.ts`: `ModelRef`, request, usage, tool contract, stream event and error code of provider-neutral.
- `packages/contracts/src/model/catalog.ts`: `ModelCapability`, `ProviderMeta`, reasoning metadata, catalog override and `ModelCapabilityProvider` query interface.
- `packages/contracts/src/events/session.events.ts`: Model events can carry structured `ModelRef`.
- `packages/adapters/src/model/catalog.ts`, `catalog-source.ts`, `default-policy.ts`: starting from `models.dev` capability catalog, merging `modelCatalog.overrides` and `provider.*.models.*` projections; when the injected provider ID cannot be directly matched, OpenRouter can be used as the fact capability anchor; and for `-[1m]`, DeepSeek, GLM, Claude, OpenAI/GPT, Opus 4.7 and other models add default context window and reasoning provider options. The catalog only provides capability metadata and does not make the model automatically runnable.
- `packages/adapters/src/model/registry.ts`: assembles `anthropic`, `openai`, `openai-compatible`, and supports `gateway` and custom provider factory inside the adapter; the file configuration schema still rejects `gateway` / `custom`.
- `packages/adapters/src/model/transform.ts`: Conversion of PixCode message/tool ​​contract to AI SDK `ModelMessage` / `ToolSet`.
- `packages/adapters/src/model/runner.ts`: adapter package of `generateText` / `streamText`, responsible for disabling invisible SDK retry, publishing model network status, and outputting PixCode's own text result and stream event.
- `packages/adapters/src/config/schema.ts`: File configuration only accepts `anthropic`, `openai`, `openai-compatible` provider kind, rejects `gateway`, `custom`, `npm`, `small_model`, `model.small` and inline target; at the same time, `provider.*.models.*` is projected into model catalog overrides.
- `packages/bootstrap/src/model-config.ts`: Assemble runtime model config into AI SDK registry config, add provider headers, derive API key fallback by provider/name, and retain `model_config_missing` error boundary.
- `packages/core/src/runtime/methods/model.ts`, `turn-model-step.ts`: The core runtime has called the model adapter through `runModelTextRequest`, supporting streaming event, tool call, usage, reasoning block persistence, trace/status sink, provider context usage and context-overflow reactive compact.

Test anchor:

- `packages/contracts/tests/model-ref.test.ts`, `model-usage.test.ts`
- `packages/adapters/tests/model-catalog.test.ts`, `config.test.ts`, `registry.test.ts`, `runner.test.ts`, `model-transform.test.ts`
- `packages/bootstrap/tests/model-config.test.ts`, `model-selection.test.ts`
- `packages/core/tests/runtime-tool-loop.test.ts`, `runtime-trace.test.ts`, `runtime-compact.test.ts`

Remaining gap: Provider Capability is currently the implementation form of the model capability catalog + adapter default strategy, and has not yet been implemented.
network/cache/parallel-tool/retry budget are all upgraded to independent and stable capability schema. If you want to support it in the future
Users can configure gateway/custom provider or remote catalog, and need to complete permissions, installation, caching, auditing, error and test contracts first.

---

## 8. Implementation sequence

1. Add minimum `ModelRef`, model event and model error in protocol.
2. Add `model` adapter in adapters and use Vercel AI SDK internally.
3. Support `provider/model` parser.
4. Support configuration assembly of `anthropic`, `openai`, `openai-compatible`, other kinds refuse to be loaded.
5. Implement `streamText` runner and stream event normalization.
6. Add `main/lite` role resolver; resolve to `main` when `lite` is not configured.
7. Convert the existing tool contract to AI SDK tools, but the execution callback still enters PixCode ToolRuntime.
8. Complete unit tests for provider differences for the centralized transform layer.
9. Consider remote catalog, provider package dynamic loading and complex providerOptions again.

---

## 9. Testing requirements

Must cover:

- `provider/model` parsing is still correct when the model id contains `/`.
- `lite` resolves to `main` when not configured.
- `PIXCODE_MODEL` + `PIXCODE_BASE_URL` generates the env model target of the Anthropic adapter and overwrites the file model configuration.
- Illegal `PIXCODE_MODEL` will generate a configuration error instead of falling back to `config.json`.
- `PIXCODE_MODEL` does not store `PIXCODE_API_KEY` in the runtime config, the registry can still obtain the key through the `PIXCODE_API_KEY` fallback.
- schema rejects `small_model`, `model.small` and inline model targets.
- The provider is not configured, the model does not exist, and the env key is missing.
- OpenAI-compatible provider baseURL configuration.
- The resolution of provider-qualified model id containing `/`, such as `gateway/zai/glm-5`.
- tool call enters PixCode ToolRuntime.
- Do not reuse old provider metadata when switching models.
- unsupported attachment handling.
- stream abort and provider error.
- The session event is still completed when usage is missing.

Verify command:

```text
npm run lint
npm test
```

---

## 10. Design principles

- AI SDK is the provider API abstraction layer, not the PixCode core type system.
- Uniformly adopt the structure of `provider/model` reference and centralized transform layer.
- PixCode itself only implements the status, permissions, trace and tool life cycle that the agent must have.
- P0 does not do large model catalogs, provider markets, or complex automatic fallbacks.
- Any provider special case enters `Model Transform` first and does not pollute the agent loop.

## Selection side first input

App's `createSelectionSideSession.firstInput.modelSelection` is an optional complete model selection. For details, see [Side Screen Contract](../../../../../../docs/ui/conversation-selection-side-chat.md). When it exists, the model configuration of the child is written from the original fork creation path, and the first input inherits this configuration; the parent is not updated, and the die cutting command is not sent separately. The default is to keep the original runtime inheritance; old clients continue to be compatible.

### App session selection and Bot input acceptance

If the App already has a session Provider/Model reselection, submit the complete Selection through `switchModelConfig`.
Cross-model configuration first checks Provider, Model and reasoningLevel as a whole, and then updates Session Selection;
The return of illegal gears failed. Do not change the model first and then try to rewrite the gears. This command does not modify the Active Model or the admitted queue.

When the compatible caller passes in blank `thought`, the default gear is read from the Registry metadata of the target model.
Verify, save and publish the event once after forming a complete Selection, and do not inherit the explicit gear of the old model.
You can't just switch portals using identity: it leaves a sparse selection and subsequent creation of the Model will still fail when publishing an event.
Explicit non-null slots are still verified once with the model identity and saved; in case of failure, the original Session Selection remains unchanged.
Regression must go through the real Provider Registry and facade, checking success events, persistent selections, and failure invariance,
Cannot just mock `setModel`; the executing round and admitted queue still use their respective frozen selections.

Bot's `sendText` / compatible with `session/send` can be attached with `modelSelectionBasis`, indicating that it is read during Host parsing
Original Session Selection. If the identity or reasoningLevel has changed when accepting, use the current Session Selection;
Otherwise the Host's resolved `modelSelection` is retained. The basis is only used for admission and does not become a dynamic reference to the queue.
Ordinary explicit Submission does not take this field and still uses its own frozen selection.

```text
Mode selection command → Session Selection → ACK
Bot asynchronous parsing → CLI check reading basis → Freeze Submission → Execute/queue
Executed and accepted input ─────────────────→ Keep original snapshot
```
