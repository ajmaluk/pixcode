# Model Tool Call Streaming Commit Boundary

## Background

A model provider returns tool parameters split across multiple deltas. A parameter prefix that has not yet ended may already be valid JSON — for example, `{}` is received first and fields continue to be appended afterwards. Therefore "it can currently be `JSON.parse`d" only describes syntactic state and cannot serve as the basis for tool-call completion or execution.

The current locked dependencies are `ai@6.0.193`, `@ai-sdk/anthropic@3.0.81`, `@ai-sdk/openai@3.0.65`, and `@ai-sdk/openai-compatible@2.0.60`. In PixCode's currently reachable ordinary agent-tool path, the provider adapter enqueues `tool-input-end` and the final `tool-call` in sequence within the same local transform / flush; the two become adjacent local events in the AI SDK full stream, with no further provider network stream read in between.

Different providers' completion timing is still adapted by the AI SDK:

- Anthropic Messages: `content_block_stop`;
- OpenAI Responses: tool output item / arguments done;
- OpenAI-compatible Chat Completions: response stream `flush()`.

## Behavior Specification

PixCode no longer synthesizes executable calls from deltas. In an ordinary main request, the relationship between streaming display, the retry buffer, and the final execution input is as follows:

```text
Provider SSE
    |
    v
AI SDK
    |- tool-input-start / delta / end
    `- final tool-call(input)
                    |
                    v
PixCode retry-safe buffer
    |- start / delta / end ---------------> display only, wait for the final call
    |
    `- final tool-call
            |
            |- strictly normalize the final input
            `- flush start / delta / end / tool_call once
                                          |
                                          v
                                    Core scheduling and execution
```

- `tool_input_end` or `tool_call` must not be synthesized because the accumulated parameters `JSON.parse` successfully for the first time.
- In an ordinary main request, `tool-input-start`, `tool-input-delta`, and `tool-input-end` belong to the retry-safe prelude before the final call; deltas are used only for display and are not the source of final execution parameters.
- A call that has already produced `tool-input-start` retains the existing end gate: when `tool-input-end` is missing, the final call cannot substitute for the end event and is neither published nor cached.
- Execution parameters are taken only from the AI SDK final `tool-call.input`. This preserves provider initial parameters that appear only in the final input and not in deltas.
- After the final `tool-call` arrives, the Adapter strictly normalizes it once and flushes the previously buffered events as the existing retry boundary.
- When a network failure occurs before the final call, the existing Adapter retry continues to be used: discard the current attempt's display prefix and do not guess parameters from deltas.
- An atomic `tool-call` without start/delta is handled directly as a final call.
- A duplicate final call with the same id is published only once.
- `tool-input-start.providerExecuted` is only existing metadata compatibility: when the final call explicitly provides it, the final value governs; when the final call omits it, the start value is backfilled. This adds no new commit, retry, or execution semantics.
- For strict normalization of malformed/null values and the `{}` recovery rules, see [Model Tool Call Validation](./model-tool-call-validation.md).

The current SDK's end/call are adjacent events produced by the same local transform; PixCode consumes this pair within the same attempt and continues to use the existing Adapter retry, Core recovery, and Compact strategies.

## Multi-Provider Timing

```text
Anthropic content_block_stop --------+
OpenAI Responses item done ----------+-> AI SDK tool-input-end
OpenAI-compatible stream flush ------+             |
                                                 `-> final tool-call
                                                          |
                                                          v
                                              PixCode strictly normalizes and publishes
```

Anthropic and OpenAI Responses retain their own per-call completion timing. The OpenAI-compatible Chat Completions protocol has no standard per-call done; the current adapter ends still-accumulating tool parameters at response stream flush. PixCode uniformly consumes AI SDK events and no longer designs its own provider capability or checks `finish_reason` / `[DONE]`.

Compact continues to be governed by the existing raw provider boundary for SSE/fallback retry boundaries and does not apply the ordinary main request's prelude classification; but it likewise does not synthesize calls from deltas and executes only with the final `tool-call.input`. Core stream recovery, provider-executed ownership, and request cancellation behavior remain unchanged.

## Acceptance Criteria

- No `tool_call` is generated when a parameter prefix first becomes parseable.
- When a retryable network error occurs after `start/delta` and before the final call, the Adapter can start the next attempt.
- When streaming input has begun but `tool-input-end` is missing, no `tool_call` is published.
- When the final call immediately follows `tool-input-end`, it is published only once in `start/delta/end/tool_call` order.
- Even if a delta is already parseable JSON containing only some fields, the published input must still be taken entirely from the final `tool-call.input`, preserving provider initial input that exists only in the final call.
- A final call's malformed/null input does not interrupt the model request; the specific recovery behavior is covered by the validation spec.
- An atomic final call uses the same normalization path.
- Ordinary requests and Compact no longer synthesize calls early based on "first JSON parseable"; Compact's other behavior remains as-is.
