# Stream Error Retry

## background

The app-server mode enables model streaming output by default. Vercel AI SDK's `streamText().fullStream` may output provider 429, 5xx or network failure as an `error` chunk instead of throwing exceptions directly from the async iterator.

The historical implementation immediately converts the `error` chunk into `ModelStreamEvent.error` and hands it to the core. The core will terminate the turn after receiving it, causing the adapter's custom retry loop to have no chance to publish `model_retry_scheduled`, and the PixCode app-server side will not be able to notify z-code-2 through `_meta.pixcode.apiRetry`.

## Contract

- For ordinary main requests (`preserveProviderStreamBoundaries` is not enabled), if a model attempt
  Ends normally but satisfies at the same time: `finishReason` is not `stop`/`tool-calls`, text is 0, reasoning
  is 0, tool call is 0, and usage is 0, the adapter recognizes it as generic empty
  completion and automatically retries **up to 1 time**. This retry reuses unified backoff and status events, but does not occupy
  core stream recovery budget; if the adapter's `maxAttempts` has prohibited the next physical request,
  will not be retried.
- New exceptions only cover context overrun, rejection and content filtering: `finishReason` or `rawFinishReason` hits
  `context_exceeded`, `context_length_exceeded`, `context_window_exceeded`,
  `model_context_exceeded`, `model_context_window_exceeded`, `prompt_too_long`,
  or `refusal`, `content-filter`, `content_filter`,
  Generic empty completion retry must not be stacked even if text/reasoning/tool/usage is all zero.
  The criterion only performs trim and case normalization, and does not rely on fuzzy matching of any error text to extend the range.
  Non-streaming request reads the top-level `rawFinishReason` of the SDK and is compatible with the existing `providerMetadata.rawFinishReason`;
  Streaming finish also supports these two sources; it is used for empty response determination, transparent transmission and business error identification without modifying the original metadata.
  The original empty response handling of `stop`, `tool-calls` and `tool_calls` remains unchanged.
  Common `length`, `max_tokens`, `max_output_tokens` and `other`/`unknown`
  Keep the previous judgment. EOF detection and recovery without finish is unchanged.
- When an explicit context is out of bounds and there is no body, valid reasoning (including opaque metadata), or full tool invocation,
  Adapter is converted to existing `ModelContextExceeded` before successfully finish/completed and published once
  `model_request_failed`, determined by Core's original catch Reactive Compact and retry, no Continue is added.
  The decision has nothing to do with whether usage is zero. The remaining responses remain as is, including any context-restricted responses with valid outputs;
  Adapter does not determine Continue, and does not migrate or delete Core's original successful response compatible branch.
  Error retention provider has reported usage, accounted for by existing failure events; does not forge `ModelComplete`.
  compact itself reuses existing error/fallback boundaries without changing recovery times and cancellation semantics.

```text
provider completion -> adapter checks the termination reason
                       | Clear context exceeded + no valid output -> failed -> core existing catch / Reactive Compact
                       | Other responses -> Original empty response retry determination and caller processing
```

- The first attempt of generic empty completion must not release `start`,
  `finish` or other event that belongs only to this attempt; maintain existing behavior when still empty the second time, by core
  Generates an `empty_model_response` visible error. Non-streaming `generateText` is used the same as streaming SSE
  Rep caps and boundaries.
- generic empty completion must not override provider business error: if finish/provider
  Metadata can parse out security verification, authentication, quota, content filtering or other business errors. First, classify them by business errors.
  Continue to maintain its existing retryable/non-retryable policy. User cancellation must not trigger the empty completion retry.
- Compact's `preserveProviderStreamBoundaries=true` request is not included in this rule; compact
  Continued by its provider boundary, stream-to-non-stream fallback and commit boundary
  The rule determines whether to retry.

- If a streaming request receives a retryable `error` chunk or the iterator throws a retryable network error before the first submitted model event, it should be handled according to the adapter's unified retry policy.
- `model_request_failed` and `model_retry_scheduled` must be published before retrying so that the core/PixCode app-server can continue to forward the retry status.
- runtime status event continues to use `attempt` / `maxAttempts` to count the total number of attempts; TUI and PixCode app-server private UI metadata must be converted into the number of retries visible to the user in the projection layer, and the first retry displays `1/N`.
- `ModelStreamEvent.error` should not be output to the core during retry, because this event means that this turn is irrecoverable.
- The adapter can stage and discard side-effect-free streaming prelude events, currently including `start`, `text_start`, `text_end`, `reasoning_start`, `reasoning_end`, `tool_input_start`, `tool_input_delta` and `tool_input_end`. These events will not be written to the assistant content of the session store immediately, nor will the tool be executed; if this attempt subsequently fails, it should be discarded and start again from the next attempt.
- In ordinary main requests, `reasoning_delta` / `text_delta` with a text length of zero is also a retry-safe prelude. Anthropic's `signature_delta` will be converted by the AI ​​SDK into an empty `reasoning_delta` carrying signature metadata; it must be temporarily stored with the prelude and cannot trigger the output boundary. Upon success, the complete events and signatures are released in the original order; the prelude of the current attempt is discarded when the retry fails. Here, it is judged by `text.length === 0`, no trimming, no signature discarding, and no special penalty for specific provider error codes.
- Non-empty `reasoning_delta` is the real-time thinking output visible to the user and must be released to the core and UI immediately, so it will cross the adapter retry boundary like non-empty `text_delta`, `tool_call`, `finish`, `error`. Retryable failures after out-of-bounds are handed over to core recovery; the adapter must not cache visible reasoning until the text or tool appears before releasing it.
- The temporary storage and release of empty delta continues to be uniquely held by the `pendingRetrySafeEvents` of the adapter's current attempt, reusing the existing error classification, request cleanup, backoff and budget; cancellation, non-retryable errors, budget exhaustion and compact's `preserveProviderStreamBoundaries` boundaries maintain the original semantics. Core does not add zero-byte recovery and does not expand the second set of budgets.
- This boundary is within the CLI and retry status continues to be projected through the existing model status event. Desktop `desktop-continuous` maintains direct continuous links, and mobile `web-remote-replayable` maintains snapshot/gap recovery; no new protocols, persistence fields or migrations are added, and host attachment, workspace identity and tool execution timing are not changed.
- A retryable failure after crossing the adapter retry boundary does not mean that this turn must terminate. The adapter should still throw failures to the core, but the core runtime can initiate a new SSE streaming request from the nearest provider-safe recovery anchor according to `streaming-tool-execution-and-recovery.md`. The runtime recovery must explicitly discard the assistant tail of the failed attempt and cannot merge the partial text into the next request context.
- If a failure hits the declarative fallback of execution Selection, model switching must still comply with the same recovery anchor contract: first
  Complete tool calls are closed in pairs with real or synthetic results, and then switch models; discarded assistants use unified
  `StreamRecoveryDiscarded` persistence flag. It is "waiting for subsequent recovery" rather than request success: cold recovery when the last entry is still the attempt
  If it is interrupted, it will return to success only when there is a subsequent normal assistant. If all fallback targets are unresolvable, they must still be
  Accepted tool submissions are real, canceled or synthetic interrupted results, closing the durable ToolPart with live/cold history;
  Then the original provider is retained and terminated with an error, without initiating a fallback request or returning to the failed execution provider for recovery.
  Settlement If the tool results are submitted, the output-token continuation budget must be reset; pure text/reasoning tail discard does not reset.
  This boundary uses the same runtime events/persistence facts for desktop continuous and mobile replayable.
- SSE stream does not use normal HTTP total request timeout; adapter uses event interval idle timeout. Each time waiting for the next AI SDK stream chunk / SSE event is timed separately and reset after the event arrives; the total time taken can exceed the initial idle timeout. The default initial idle timeout is 600000ms, which can be overridden by `modelStream.idleTimeoutMs` in `~/.pixcode/cli/config.json`. SSE idle timeout increases by the number of times in the retry scenario: the first request uses the configured base timeout, the first retry adds 30000ms to the base, the second retry adds 60000ms, and continues to increase by 30s each time thereafter. The adapter's internal pre-output retry is incremented using `attempt - 1`; core stream recovery after crossing the adapter boundary must pass `streamRecovery.retryNumber` as the request-level retry number to the adapter, because the recovery request still appears to the adapter as the new `attempt=1`.
- SSE idle timeout must publish `model_stream_stalled` when triggered, abort the current provider request, and normalize to `stream_idle_timeout`. If the retry boundary has not been crossed, the adapter is reused to unify the retry budget; if non-empty `reasoning_delta`, non-empty `text_delta`, `tool_call` or `finish` has been generated, the adapter shall not automatically replay, and this stream failure will be handed over to core runtime recovery to determine whether to re-initiate a new SSE streaming request.
- v1 does not add a `stream_reset` event; the adapter does not release the invisible retry-safe prelude to the upstream before reaching the retry boundary or the stream ends successfully. The non-empty `reasoning_delta` is already a real-time visible boundary. The core uses the existing `stream_recovery_tail_discarded` to let the projection close the failed line as interrupted, and then the new assistant message id takes over the recovery stream.
- When a non-retryable error or the retry budget is exhausted, it should be packaged as a stable adapter error, retaining the original cause, statusCode, attempt, requestId, traceId and model information.
- The retry budget stall `modelRetryBudget` is bound to the model handle by runtime, and the adapter can only read and not change: `default` uses the `maxAttempts` parsed by the adapter; `unbounded` is given to the workflow actor, and there is no upper limit for transient failures; `single-attempt` converges the `maxAttempts` of this request to 1, and does not retry transient failures, and throws it to the core on the first failure. `single-attempt` is only used for execution scope Selection with `selectionFallback` declaration (such as Highspeed accelerator card). The core returns to the session model after failure to continue the current round; it does not change the backoff curve, failure classification, additional attempts of authentication refresh/signature repair and compact boundaries, and the `maxAttempts` of the status event is reported as 1 as it is.
- The internal retry of the adapter is a new physical provider request. Each new `model_request_started` must bring a new `requestId` and `x-request-id`, concatenated by the same `traceId` and an incrementing `attempt`; `model_retry_scheduled` still belongs to the old request that just failed.
- Each physical stream attempt that ends due to a provider, network or stream read error must abort its own request signal before entering the next retry or throwing a final error, and wait within the same bounded barrier for the asynchronous shutdown of the iterator and the completion of consumption cleanup of the AI ​​SDK `fullStream` tee reserved branch; this cleanup does not rely on `preserveProviderStreamBoundaries`. Close exceptions or timeouts only log low-frequency warns and must not overwrite the original provider error or infinitely block retries. Naturally, EOF does not require additional abort; ordinary consumers proactively terminate early and caller stop continues asynchronous best-effort shutdown and cannot be slowed down by internal cleanup timeouts.
- Provider business errors in HTTP 200 SSE must be identified first at provider fetch boundaries, such as `error.code/error.message` of `event: error` + `data` JSON. If the business error can be mapped to `HTTP 5xx`, or its structured provider code explicitly indicates an upstream network failure, such as `1234`, `network_error`, or `network_error_retryable`, and the request has not yet produced any committed model events to the core, the adapter's unified retry budget should be reused; otherwise the stream body should fail and the final `model_request_failed` is issued by the Model Runner.
- After the fetch boundary checks the JSON business error through `Response.clone()`, if it is decided to throw `ProviderBusinessError`, the original response body must be consumed in a bounded manner; it is prohibited to only consume the clone and leave the unreachable original tee branch to occupy the connection slot, and it is also prohibited to keep the underlying stream permanently pending and block the throwing of the parsed business error. Here, priority is given to complete consumption rather than just calling `cancel()`, because the completion of `cancel()` is not equivalent to the Undici connection being reusable.

## Recovery semantics after SSE Event has been received

SSE stream does not perform connection-level resume after interruption, and does not rely on `Last-Event-ID` splicing model output. The model generation stream is not an ordinary subscription stream. When the connection is disconnected, the provider may have continued to generate, execute provider-native tools, or discard internal states; the client cannot prove that the "next event" can be seamlessly connected to the locally received token. Therefore, what PixCode restores is the model semantic state, not the SSE connection itself.

Recovery process:

1. After the adapter detects idle timeout, EOF-before-finish, `response.failed` or iterator error, it must first abort the current provider request.
2. The core runtime freezes the stream ledger received in this attempt and distinguishes between stable anchor points and incomplete tails.
3. The runtime discards the incomplete tail and only re-initiates a new model request from the nearest provider-safe anchor.
4. The `model_request_started` of the new request must carry the `streamRecovery` meta-information, including at least `recoveredFromRequestId`, `retryNumber` and `maxRetries`, so that the log can directly connect "old request failure -> new request recovery". The core must also pass the same `retryNumber` as the request-level SSE idle timeout retry number to the adapter, so that the first recovery request idle timeout is incremented by 30000ms on the configured base timeout instead of continuing to use the first request window.

Event submission boundaries:

| Event | Recovery Processing |
| --- | --- |
| `start` / `text_start` / `reasoning_start` | Only recorded as the prelude to attempt, not as a recovery anchor point. |
| Empty `text_delta` / Empty `reasoning_delta` (including pure signature) | Ordinary requests are temporarily stored before the first valid output; when failed and retried, they are discarded with the prelude, and when successful, they are released in the original order and retain the metadata. |
| Non-empty `text_delta` | Can be displayed and recorded in real time, but it is an incomplete assistant tail before `finish`; it must be discarded during recovery and cannot be sent back to the model context as a completed assistant message. |
| Non-empty `reasoning_delta` | Can be displayed and recorded in real time, but does not serve as a model context anchor; discarded with the failure tail during recovery. |
| `tool_input_delta` and `tool_call` has not been formed | Do not execute the tool and discard it on recovery. |
| `tool_call` accepted but tool not executed | Do not consider the tool completed; revert to next model request or log synthetic not-executed result. |
| The tool has been executed and the result has been submitted | The tool result is a provider-safe anchor; the recovery request must retain the assistant tool_call and tool result to avoid repeated execution. |
| The tool execution status is unknown or has side effects | It must not be executed repeatedly; it must write interrupted synthetic tool result or block recovery. |
| `finish` / provider `response.completed` | This time the stream is completed successfully and the recovery status is cleared. |
| `error` / provider `response.failed` / EOF-before-finish / idle timeout | Enter adapter retry or core recovery, depending on whether the adapter retry boundary has been crossed. |

Observability requirements for core recovery:

- `stream_recovery_started` must log the failure reason, `failedRequestId`, `retryNumber` and `maxRetries`.
- `stream_recovery_tail_discarded` must log discarded assistant messages, number of body/thought bytes and tool call ID.
- `stream_recovery_retry_started` must log the selected `anchorId` and `failedRequestId`.
- The following `model_request_started` must carry `streamRecovery.recoveredFromRequestId`, so that the user does not need to rely on the timestamp to guess whether the request has actually been reissued.
- The PixCode app/server/UI projection layer must convert `model_request_started.streamRecovery.retryNumber/maxRetries` into the existing `apiRetry` running state, so that the retry prompt at the bottom of the current running turn displays core recovery's `1/10`, `2/10`, rather than emptying the state by mistake due to adapter `attempt=1`.
- The `model_request_started attempt>1` of the ordinary adapter retry only means "start the next request", but does not mean that the recovery is successful, and the `apiRetry` cannot be cleared immediately; otherwise, when the network jitters, the prompt at the bottom of the currently running turn will flash between "retrying" and the empty state.
- The recovery success boundary of `apiRetry` is the first time the retry attempt generates valid model progress (`text_delta` / `reasoning_delta` / tool input / tool call) or the request is successfully completed; the final failure, cancellation and turn final states must also clear the running state.
- The request-level SSE idle timeout retry number of core recovery must be consistent with `streamRecovery.retryNumber`; the default base timeout is 600000ms, so the first recovery uses 630000ms, the second time uses 660000ms, and each subsequent recovery increases by 30000ms.

## SSE Idle Timeout configuration

`~/.pixcode/cli/config.json` supports configuring the initial idle timeout of model streaming output:

```json
{
  "modelStream": {
    "idleTimeoutMs": 600000
  }
}
```

- The unit of `modelStream.idleTimeoutMs` is milliseconds, indicating the maximum silent time to wait for the next SSE/AI SDK stream event.
- This value only controls the base timeout of the first request; adapter retry and core stream recovery still increase by 30000ms for each retry.
- This value is not the normal HTTP total request timeout. As long as stream events continue to arrive, the total time taken for a single model request can exceed this value.
- This value is read when the model adapter is constructed; after modifying `config.json`, a new agent/runtime needs to be created to ensure it takes effect, and hot updates to the constructed adapter are not promised.
- This value should not be put into `provider.options.timeout` / `chunkTimeout`. The provider configuration describes the provider connection parameters, and `modelStream.idleTimeoutMs` describes PixCode's own recovery boundaries for SSE event silence.

## Environment variable override

The default retry strategy of the model adapter can be overridden through the `PIXCODE_` environment variable. The entry only exists in the bootstrap/adapter layer, and the core does not read `process.env`.

| Environment variables | Default values ​​| Semantics |
| --- | --- | --- |
| `PIXCODE_MODEL_RETRY_MAX_RETRIES` | `10` | The maximum number of retries that can be retried on failure, excluding the first request; `maxAttempts` in runtime events is equal to this value plus one. |
| `PIXCODE_MODEL_RETRY_BASE_DELAY_MS` | `2000` | Initial delay in milliseconds for exponential backoff, allowed to be `0`. |
| `PIXCODE_MODEL_RETRY_BACKOFF_FACTOR` | `2` | The exponential backoff multiplier for each retry delay, must be greater than `0`. |
| `PIXCODE_MODEL_RETRY_MAX_DELAY_MS` | `60000` | Normal exponential backoff delay upper limit in milliseconds, allowed to be `0`; provider `retry-after` hint still takes precedence when `x-should-retry` is not explicitly `false` and does not exceed 5 minutes or is shorter than the current exponential backoff. |

Priority: Explicitly passed in the adapter's `retry` option > `PIXCODE_MODEL_RETRY_*` environment variable > built-in default value. Illegal environment variable values ​​will not cause startup to fail; the adapter ignores the variable and falls back to the next-level default value, preventing a wrong debug variable from rendering the CLI completely unusable. Logs and status events must not export the full set of environment variables, only the normalized retry budget.

What is calculated above is the local backoff. The request came true `retryCooldownMs` access port (currently only the main agent’s observer), normal retry (excluding off-peak queue) the final wait is `max(local backoff, Remaining cooling reported by the port)`, the cooling part is capped 5 minutes; no read cooldown on first request. Cooling lengthens the wait, and `jitter` When it is on, add later Retry-After Jitter at the same level (up to 20%, no more than 5 seconds, the total wait still does not exceed 5 minute). null completion The same retry will follow this rule, and the sleep The admission ticket is returned before; its status event does not vote the ticket and the manager still presses `ended` Settlement.`model_retry_scheduled.delayMs` What is reported is the final wait;`model.retry.delay.resolved` The log will be recorded separately when the cooldown is superimposed. `admissionCooldownMs` and `backoffMs`. Where does cooling come from? `docs/dynamic-workflow/concurrency.md`"Where the port is bound”.

## Test coverage

- After pure signature or empty body delta, only unfinished `tool_input_start` / `tool_input_delta` appears. When SSE 503 error chunk, connection reset or idle timeout occurs subsequently, adapter retry should be used, and the signature of the failed attempt, empty delta and tool input should not be leaked to the core. When the AI ​​SDK normalizes early EOF to an empty completion, it continues to verify that there is an empty completion retry; this time it does not expand the EOF detection or its budget.
- The signature of a successful attempt must be kept intact and released in the original order before the complete tool call; non-empty body/thoughts, complete `tool_call`, and compact provider boundary still stop adapter replay. Cancellations, non-retryable errors, and budget exhaustion do not increase requests.
- When the stream `error` chunk is 429, `model_retry_scheduled` should be retried and published before the first committed output.
- Normal streaming SSE ending with `finishReason=other`, zero text/reasoning/tool/usage should only
  Publish `model_retry_scheduled` once and do not leak the events of the first attempt to the core; the second time
  On success, you end up seeing only the second valid output, and `empty_model_response` is still generated when the second time is still empty.
- Non-streaming `generateText` should only be retried once when returning the same zero-output empty completion;
  A valid result is returned successfully the second time, or it is still empty the second time and an existing empty response error is passed to core.
- Zero output for streaming and non-streaming `rawFinishReason=model_context_window_exceeded` does not produce
  adapter retry, converted to a time-out failure, retain the reported usage; normalized finish is `length`
  or `other`. The context overrun synonymous mark is handled similarly; when there is valid output, it is returned unchanged regardless of whether finish can be continued.
  Denials, content filtering, normal output restrictions, and unknown flags retain their original behavior.
- Desktop I73 creates a playback frontend through the Personal Provider UI from an unaccounted state without seeding irrelevant fake OAuth credentials.
  Prevent the login expiration pop-up window from blocking the tested interaction. Provider is only initialized once. Each scene creates a new task through the UI and selects the model.
  Do not require thinking stalls unrelated to retry semantics. Also verify empty SSE with explicit context constraints: prepare compressible history first,
  Then strictly implement the over-window failure → compact → restore three requests without adding Continue; finally reply normally and return to idle.
  The usage of failed requests, compact and recovery requests are recorded independently and summarized without duplication or leakage.
- The empty completion of compact `preserveProviderStreamBoundaries=true` must not be used for normal main requests
  Rules add additional retries.
- When the second stream succeeds after the retry, only the success event will be output to the core.
- The `model_retry_scheduled` event should retain `reason=rate_limited`, `statusCode=429`, `nextAttempt` and `delayMs` for conversion by PixCode app-server to `_meta.pixcode.apiRetry`.
- `model_request_started attempt>1` of ordinary adapter retry should not clear `apiRetry`; it should be cleared only the next time the model progresses or is successfully completed to avoid retry status flashing.
- When provider SSE `event: error` carries non-zero business code, it should be normalized to `ProviderBusinessError`, and the end user will see the provider message instead of empty output or `finishReason: other`.
- Provider business error can be mapped to `HTTP 5xx` or clearly indicates that when the provider network fails, a unified retry budget should be used before the first submitted output; the final failure will be released after reaching the upper limit.
- When an `ECONNRESET` or idle timeout occurs after the iterator receives only `reasoning_delta`, the adapter should retain real-time visible reasoning and throw the failure; the core must discard the unfinished reasoning tail of the attempt and initiate a new SSE request from the previous provider-safe anchor. Recovery requests must not carry failed reasoning, nor append new output to old assistant message ids.
- If a retryable failure occurs when there is no provider event, or there is only a retry-safe prelude that has not yet been released, the adapter will still try again within the same logical request, without consuming additional core recovery budget.
- `ECONNRESET` occurs when the iterator has only received `tool_input_delta`, but not yet received `tool_call`, and should discard the temporary tool input event for that attempt and try again.
- A failed attempt of a normal stream, even if `preserveProviderStreamBoundaries` is not enabled, must abort the request signal before the next retry is started, and wait for the iterator asynchronous shutdown to complete or reach the internal cleanup timeout; the test needs to prove that the next attempt will not be started before the asynchronous shutdown is completed, and that the never-completed shutdown will not block indefinitely. The existing behavior of ordinary consumers voluntarily terminating early must not be changed accordingly.
- Resource isolation for continuous HTTP business errors must use a real AI SDK provider and a local HTTP server to cover the complete default retry budget; the test must prove from the server that all 11 physical requests actually arrive, and the last provider original error is received after the budget is exhausted. Mock iterator callbacks, `Response.bodyUsed` or `model_request_started` can only prove that the caller has entered the cleanup/retry code, and cannot replace the evidence that the connection slot and reader have been released.
- When SSE event interval exceeds `modelStream.idleTimeoutMs`, `model_stream_stalled` should be issued, abort provider request, and enter failure/retry event with `stream_idle_timeout`.
- The idle timeout for SSE retry should be incremented by the number of retries; tests must cover the adapter publishing incremented `model_stream_stalled.timeoutMs` based on the request-level retry number.
- When the total SSE time exceeds `modelStream.idleTimeoutMs` but each event interval is less than idle timeout, it should continue to complete normally and the normal HTTP total timeout should not be triggered.
- The `modelStream.idleTimeoutMs` configuration should be entered into the runtime config from `~/.pixcode/cli/config.json` and passed in `AiSdkModelAdapter`.
- an iterator should not automatically retry on a retryable network error after it has produced `text_delta` or `tool_call`.
- `model_request_started` of core recovery Even if the adapter `attempt=1`, as long as it carries `streamRecovery.retryNumber/maxRetries`, PixCode UI, service runtime snapshot and protocol `_meta.pixcode.apiRetry` should display the corresponding number of retries.
- `PIXCODE_MODEL_RETRY_MAX_RETRIES` overrides the default retry budget, and `maxAttempts` is still reported according to "first request + number of retries".
- When `modelRetryBudget = single-attempt`, transient failures such as 429 must not issue `model_retry_scheduled`. The first failure will throw an adapter error and the status event `maxAttempts` is 1; the same applies to streaming and non-streaming.
- `PIXCODE_MODEL_RETRY_BASE_DELAY_MS`, `PIXCODE_MODEL_RETRY_BACKOFF_FACTOR`, `PIXCODE_MODEL_RETRY_MAX_DELAY_MS` override exponential backoff defaults.
- Explicit adapter `retry` options take precedence over environment variables; illegal environment variable values ​​fall back to default values.
