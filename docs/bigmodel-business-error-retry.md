# account provider business error retry strategy

Recorded: 2026-06-08

## Background

The account provider's compatible APIs wrap some recoverable failures as business error codes, which may even appear in an SSE error frame under HTTP 200. The PixCode adapter already normalizes such responses at the provider fetch boundary into `ProviderBusinessError`, after which the model runner classifies them and they enter the unified retry budget.

This is a conservative change: it does not refactor the retry directory and adds no protocol fields; it only supplements the account provider business codes into the existing classification table, reusing the existing failure events, retry events, and logs. If an SSE error chunk has no structured `code` field and returns only a strong-format account provider prefix such as `[1302][...][request_id]` in the message, the adapter also first extracts the four-digit business code before entering the same classification table.

Reference document: [account provider API error code FAQ](https://docs.anthropic.com/cn/faq/api-code)

## Implementation locations

- `apps/pixcode-cli/packages/adapters/src/model/failure-provider-business-codes.ts`
- `apps/pixcode-cli/packages/adapters/src/model/failure-classifier.ts`
- `apps/pixcode-cli/packages/adapters/src/model/failure-inspection.ts`
- `apps/pixcode-cli/packages/adapters/src/model/provider-finish-business-error.ts`
- `apps/pixcode-cli/packages/adapters/src/model/runner-generate.ts`
- `apps/pixcode-cli/packages/adapters/src/model/runner-retry.ts`
- `apps/pixcode-cli/packages/adapters/src/model/runner-stream.ts`
- `apps/pixcode-cli/packages/adapters/src/model/runner-status.ts`

The implementation continues to reuse the existing retry loop, stream retry boundaries, and log publication paths; business-code classification, error-object inspection, SSE error chunk reconstruction, and delay calculation stay in the files above respectively, avoiding spreading provider special cases into the core runtime.

## account provider business codes that retry

| Business code | Semantics                                                                   | PixCode classification | retry reason          |
| ------------- | --------------------------------------------------------------------------- | ---------------------- | --------------------- |
| `1120`        | Temporary account access anomaly; the documentation suggests retrying later | `model_request_failed` | `server_error`        |
| `1230`        | API call flow anomaly                                                       | `model_request_failed` | `server_error`        |
| `1234`        | Network error                                                               | `model_request_failed` | `network_error`       |
| `1302`        | Concurrency too high                                                        | `model_rate_limited`   | `rate_limited`        |
| `1303`        | Call frequency too high                                                     | `model_rate_limited`   | `rate_limited`        |
| `1305`        | Platform traffic limit or overload                                          | `model_rate_limited`   | `rate_limited`        |
| `1312`        | Model access load too high                                                  | `model_request_failed` | `provider_overloaded` |

These errors auto-retry only when no committed model event has yet been produced upstream. If a streaming request has already produced `text_delta`, `tool_call`, or `finish`, it still does not auto-replay, avoiding duplicate text or duplicate tool calls.

## Retry-After Header

When the provider returns `retry-after-ms` or `retry-after`, the adapter preferentially uses the wait time specified by the provider; a reasonable cap is 5 minutes. If the same response carries `x-should-retry: false` or `x-should-retry: 0`, `retry-after` is not used to drive the wait, and only the local retry judgment is retained.

When using the provider-specified wait time, with jitter enabled (enabled by default) an additional random jitter is added **afterwards**: `[0, min(retry-after × 20%, 5 seconds)]`, and the wait time is never shorter than the value the provider requires. Reason: a batch of requests rate-limited at the same moment receives the same `retry-after`; without jitter they would all wake in the same millisecond and hit the rate limit together again (one cause of the 2026-10 online 1302 storm). With `jitter: false`, it stays exactly equal to `retry-after`, for ease of testing.

Response headers must run through three paths: the `ProviderBusinessError` thrown directly by the fetch layer, the `ProviderBusinessError` reconstructed from an AI SDK error chunk / finish metadata, and business errors wrapped by `APICallError.cause`. Otherwise the adapter would misjudge `retry-after` as missing and fall back to local exponential backoff.

## Streaming attempt cleanup boundary

Every failed attempt preparing to enter the next physical request must first abort this round's request and wait, within a bounded barrier, for the iterator and the AI SDK tee retained branch to clean up. This constraint applies both to the path where `iterator.next()` throws directly and to the path where the AI SDK produces a `type: "error"` chunk and the adapter internally schedules a retry.

Cleanup exceptions or timeouts must not overwrite the original provider error, nor block retry indefinitely; but before cleanup completes or the bounded timeout expires, the next `streamText()` must not start.

## account provider business codes that do not retry

| Business code | Reason                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `1113`        | A terminal business error explicitly returned by the provider; auto retry will not change the result |
| `1304`        | Daily call limit; retrying in the short term will not change the result                              |
| `1308`        | Usage cap; must wait for the reset time                                                              |
| `1309`        | Coding Plan expired                                                                                  |
| `1310`        | Weekly/monthly quota cap; must wait for the reset time                                               |
| `1311`        | The plan has no model permission                                                                     |
| `1313`        | fair usage restriction; continuing to retry easily amplifies anomalous traffic                       |

Such errors stay non-retrying even when carried by HTTP 429. The reason is that they are not transient concurrency or platform load problems; auto retry would waste budget and may aggravate provider-side rate limiting.

A third-party OpenAI-compatible provider can return a message-only 429 with no structured code: for example `insufficient_quota`, `quota has been exhausted`, or `check your plan and billing details`. When there is no `Retry-After`, the adapter classifies that response as terminal `model_rate_limited` instead of the generic retryable 429. A `Retry-After` still wins, so a short rate-limit window remains retryable. Core stream recovery also honors an explicit `retryable: false` before its generic rate-limit retry rules.

## Logs

No new log entry is added; the model runner's structured status events continue to be reused:

- `model_request_failed`: a single attempt failed, recording `requestId`, `traceId`, `attempt`, `maxAttempts`, `reason`, `retryable`, `statusCode`, safe error message, etc.
- `model_retry_scheduled`: preparing to enter the next attempt, recording `nextAttempt`, `delayMs`, `reason`, `statusCode`, etc.

These two events are written to the log at `warn` level through the logger in `runner-status.ts`. They are low-frequency lifecycle events, not per-chunk high-frequency logs.

## Test coverage

- `failure-classifier.test.ts` covers account provider transient codes being classified as retryable.
- `failure-classifier.test.ts` covers quota, plan, and long-term-limit codes staying non-retrying.
- `failure-classifier.test.ts` covers `retry-after` still being retained after error chunk reconstruction and `APICallError.cause` wrapping.
- `runner-provider-business-network.test.ts` covers a `1305` business error in SSE publishing a failure event and a retry-scheduled event when it can be safely replayed, and succeeding on the next request.
- `runner-provider-business-network.test.ts` covers the `retry-after` in an SSE error chunk deciding the wait time for the next physical request.
- `runner-retry.test.ts` covers that, with jitter enabled, the wait time based on `retry-after` falls within `[retry-after, retry-after + min(20%, 5 seconds)]`, never earlier.
- `runner-provider-business-network.test.ts` covers that after an SSE error chunk schedules a retry, the next physical request must wait for the previous round's abort, `iterator.return()`, and the tee retained branch's bounded cleanup.

## Future direction

If the retry logic is to be further centralized later, the provider business code mapping, HTTP status fallback, network inspection, and retry budget configuration can be uniformly converged into `apps/pixcode-cli/packages/adapters/src/model/retry/`. This time no directory-level migration is done, avoiding expanding the change surface.
