# Conversation Session Network And SSE Decision Worksheet

Goal: Split `N01-N09` model/API request failures and `S01-S07` SSE streaming failures into confirmable, write-back, and automatable product contracts. This article only defines the problem and verification surface, and does not determine the final behavior of the product.

Related documents:

- Environment fault catalog: [conversation-session-environment-fault-catalog.md](./conversation-session-environment-fault-catalog.md)
- Decision backlog: [conversation-session-decision-backlog.md](./conversation-session-decision-backlog.md)
- SSE recording and playback protocol: [e2e-sse-capture-replay.md](./e2e-sse-capture-replay.md)
- replay server: `packages/desktop/test/e2e/helpers/upstream-replay-server.ts`
- Network assertion helper: `packages/desktop/test/e2e/helpers/conversation-session-network.ts`

## Current infrastructure boundaries

The existing DeepSeek replay server can already express most network and SSE faults:

| Capabilities                        | Coverable cases                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `statusCode` + JSON body            | `401/403`, `429`, `500`, `502/503`, provider JSON error                          |
| `delayMs`                           | Slow request, waiting window before non-streaming timeout, user stop window      |
| `events` + `offsetMs`               | SSE normal stream, slow stream, stream stall sequence of events before and after |
| `closeMode=destroy`                 | SSE disconnects abnormally after response header/part of the event               |
| `maxMatches`                        | retry sequence, such as the first N failures and the last success                |
| capture artifact `replay.fixtureId` | Prove which fixture the test hit to avoid misjudgment                            |

What has not yet been defined is the product caliber: UI final state, queue retention, button recovery, error copy, whether to automatically retry, and whether to allow the user to continue inputting.

## Current statistics

| Indicators                     | Quantity |
| ------------------------------ | -------: |
| Network/SSE cases              |       15 |
| Network/SSE protocol questions |       15 |
| answered                       |        0 |
| unanswered                     |       15 |

## General decision dimensions

Each N/S case must confirm at least the following dimensions. Only after confirmation can `decision-needed` be changed to `accepted`.

| Dimensions                | Must confirm                                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Final task/session status | `failed/error`, `completed(interrupted)`, continue `running/retrying`, or just display the prompt                                               |
| user message              | Keep it as user turn in history, fall back to draft, or keep it but marked interrupted                                                          |
| Assistant placeholder     | Whether to generate error assistant, partial assistant, interrupted assistant, or not to generate assistant                                     |
| queue                     | Whether the current queue is retained; whether continued enqueueing is allowed during retry; whether it is automatically consumed after failure |
| Operation buttons         | Whether retry, edit, fork, compact, stop, and continue sending are available respectively                                                       |
| Error display             | How to use toast, inline banner, message block, toolbar retry status, and settings page guidance respectively                                   |
| Network behavior          | Whether to automatically retry; number of retry times; whether to distinguish by status code/error type                                         |
| Persistence/recovery      | How to recover errors, partial text, queue, and retry status after reload/relaunch                                                              |

## P0 protocol question index

This table is the case-level protocol surface read by the audit script. `Status=unanswered` means the fault case still cannot be written back as `accepted`, nor can a stable E2E assertion be written; in that state `Product Conclusion` must remain `To be confirmed`. After product confirmation, first write down the explicit product conclusion, then change the corresponding row to `answered`, and finally write back to the fault catalog / coverage matrix.

| Question | Case | Status     | Product Conclusion | Confirmation Required                                                                                                            | Verification Keywords                              | Write-back Goal               |
| -------- | ---- | ---------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------- |
| N01.1    | N01  | unanswered | To be confirmed    | The final status after `401/403`, setting boot, user message and queue are retained                                              | auth error, settings entry, queue snapshot         | fault N01, fault coverage N01 |
| N02.1    | N02  | unanswered | To be confirmed    | Is the missing provider/API Key blocked before sending or failed after sending? Whether the draft is retained                    | no network request, composer draft, settings entry | fault N02, fault coverage N02 |
| N03.1    | N03  | unanswered | To be confirmed    | `429` retry strategy, enqueue during retry, status after final failure and queue                                                 | retry count, toolbar retry, queue                  | fault N03, fault coverage N03 |
| N04.1    | N04  | unanswered | To be confirmed    | `502/503` Whether to distinguish, retry strategy, whether retry/edit/fork/compact is available after failure                     | status code, retry, action buttons                 | fault N04, fault coverage N04 |
| N06.1    | N06  | unanswered | To be confirmed    | User message, disconnection status, queue rules after DNS/connection/proxy/TLS failure                                           | network error, message retention, queue            | fault N06, fault coverage N06 |
| N07.1    | N07  | unanswered | To be confirmed    | Request timeout threshold, stop semantics, automatic failure after timeout or retry                                              | delay fixture, stop, timeout                       | fault N07, fault coverage N07 |
| N08.1    | N08  | unanswered | To be confirmed    | 200 malformed response belongs to protocol/provider/ignorable error, and whether to retry                                        | malformed body, normalized error, log              | fault N08, fault coverage N08 |
| N09.1    | N09  | unanswered | To be confirmed    | title/sidecar failed fallback copy, whether visible to users, whether it affects the main turn                                   | title fallback, warn, main turn completed          | fault N09, fault coverage N09 |
| S01.1    | S01  | unanswered | To be confirmed    | Empty SSE disconnect whether retry/error, assistant placeholder, user message, queue how to handle                               | empty SSE, retry boundary, queue                   | fault S01, fault coverage S01 |
| S02.1    | S02  | unanswered | To be confirmed    | Whether disconnection after `message_start` generates interrupted/error/no assistant, and whether the queue automatically drains | prelude close, assistant placeholder, queue        | fault S02, fault coverage S02 |
| S03.1    | S03  | unanswered | To be confirmed    | Is partial retention after text delta interruption, final state, fork/edit/compact available                                     | partial text, failed/interrupted, buttons          | fault S03, fault coverage S03 |
| S04.1    | S04  | unanswered | To be confirmed    | malformed SSE event is terminated, ignored or recovered, and log classification                                                  | bad event, protocol log, event ordering            | fault S04, fault coverage S04 |
| S05.1    | S05  | unanswered | To be confirmed    | SSE provider error event whether to display the original text, whether to retry, whether to generate error assistant             | provider error frame, retry, assistant error       | fault S05, fault coverage S05 |
| S06.1    | S06  | unanswered | To be confirmed    | stream stall UI, timeout threshold, user stop and automatic retry/failure policy                                                 | stalled event, toolbar state, timeout              | fault S06, fault coverage S06 |
| S07.1    | S07  | unanswered | To be confirmed    | After stop, whether to ignore late SSE event, whether to warn, how to prove inputId isolation                                    | late event, activeInputId, new turn isolation      | fault S07, fault coverage S07 |

### Confirmed but not closed sub-decisions of top-level issues

| Decision | Parent cases | Product conclusion                                                                                                                                                                                                                           | Validation keywords                                                       | Write-back target                                    |
| -------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| S02-R1   | S02 / S06    | reasoning-only retryable interruption or idle timeout discarding unfinished reasoning tail by core and automatically recovering from the previous safe anchor with new assistant message id; no change to queue, stop or delivery boundaries | reasoning-only recovery, safe anchor, new request id, no tool side effect | fault catalog / focused runtime and projection tests |

This sub-decision only fixes the "within budget and successful recovery" safe retries and does not answer the final failure status, queue, button and exhaustion semantics of S02/S06, so the 15 top-level questions above remain unanswered.

### Pending diagnostic

[conversation-session-sse-stall-e2e-diagnostic.md](./conversation-session-sse-stall-e2e-diagnostic.md) Use real Desktop E2E to create event-free stalls in prelude, thinking, text, unclosed tool input, complete tool block but the message is not terminal, and continuation after the tool has successfully executed. This probe only hard asserts that the recovery is safe, does not pollute new requests, and does not repeatedly execute the tool; the partial/final state UI is collected as decision-making evidence and does not change the unanswered status of `S02/S03/S06`.

2026-08-27 Actual test supplement: The current implementation will discard reasoning/text partial and resume from the safe anchor point; unclosed tool input will not be executed; and `content_block_stop` is the tool submission boundary. Even if there is no assistant `message_delta/message_stop` in the future, the read-only tool will still execute once and use the successful `tool_result` as the recovery anchor point. These are status quo evidence and do not replace product verdicts for top-level UI, exhaustion, and partial retention policies.

## N. Model/API request failure

| ID       | Failure                                         | Current code observations                                                                                               | Product conclusions that must be confirmed                                                                                                        | Suggested E2E fixtures / assertions                                                                 |
| -------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| N01      | Main model request `401/403`                    | Normalized to `ProviderNotConfigured/auth_failed`, cannot be retried; runtime `turn.failed`, UI task runtime `failed`   | Whether to force the boot setting; whether the user message is retained; whether the queue is retained; where to start retry after fixing the key | JSON `401/403` fixture; assertion is not automatic retry, UI error, setting entry, queue snapshot   |
| N02      | Provider is not configured / API Key is missing | Registry resolve phase fails, usually there is no real model request                                                    | Disable before send, pop up settings after clicking, or generate an error wheel; whether the input draft is retained                              | No key setup; assert that there is no DeepSeek request; composer, setup entry, draft                |
| N03      | Main model request `429`                        | `ModelRateLimited/rate_limited`, retryable by default; there will be retry scheduled; up to 10 retry times by default   | Whether to accept the default retry; whether to join the queue during the retry; status after final failure/queue                                 | `429` + `maxMatches` retry fixture; assert retry times, toolbar retry, queue behavior               |
| N04      | Main model request `502/503`                    | `5xx` is normalized to `server_error`, retryable by default; `503` has no independent semantics                         | Whether to distinguish 502/503; whether to allow retry/edit/fork/compact after final failure                                                      | `503` fixture; assert retry, final error, action buttons                                            |
| N05-code | `500` JSON error                                | provider parser can retain provider message/code, otherwise press `server_error`                                        | Show the original provider text or unified copy; which provider codes need special processing                                                     | JSON error body fixture; assertion error copy, traceId, log, queue                                  |
| N06      | DNS/connection refused/proxy/TLS                | network/proxy can be retried by default, TLS cannot be retried                                                          | whether user message is retained; whether to display the disconnection status; whether it can continue to be sent after failure                   | replay server unavailable or proxy failure fixture; assert network error, message/queue/snapshot    |
| N07      | Request timeout                                 | Non-streaming timeout is normalized to `ModelRequestTimeout`; SSE stall is calculated separately `model_stream_stalled` | timeout threshold; whether stop becomes interrupted during the period; whether to automatically retry after timeout                               | `delayMs` exceeds the threshold or controllable timer; assert stop, timeout, retry                  |
| N08      | 200 but the response is illegal                 | Usually thrown by adapter/AI SDK as model failure or provider business failure                                          | Is malformed a protocol error, provider error, or ignoring bad fragments? Is it possible to retry                                                 | `statusCode=200` malformed body/SSE; Assert normalized error and log                                |
| N09      | title/sidecar failed                            | fire-and-forget, failed warn, does not affect the main turn; goal summary title has fallback                            | list title fallback copy; whether user visible prompts are required; whether it does not affect the main turn at all                              | main request successful + title fixture failed; assert main message completed, title fallback, warn |

### N group answer template

```text
N01 = status/user message/queue/UI boot/retry:
N02 = Failed before or after sending / draft / setting entry:
N03 = retry strategy / enqueue during retry / final failure:
N04 = Whether to distinguish 502/503 / retry / button after failure:
N05 = provider original text or unified copywriting / special code:
N06 = user message / disconnection status / queue:
N07 = timeout threshold / stop / automatic failure or retry:
N08 = protocol/provider/ignore/retry:
N09 = Title fallback / Whether the user is visible:
```

## S. SSE streaming failure

The core boundary of the SSE group is the retry boundary: when there is no user-visible delta, it is theoretically possible to retry; once `text_delta`, `reasoning_delta` or tool call occurs, retry may cause repeated output or tool misordering.

| ID  | Failure                                                                                | Current code observations                                                                                                                            | Product conclusions that must be confirmed                                                                                      | Suggested E2E fixtures / assertions                                                            |
| --- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| S01 | The response header has been returned, but there is no SSE event and then disconnected | Still in the retry-safe area; retry if retryable, otherwise `task_error`                                                                             | Whether the equivalent model is wrong; whether to generate an assistant placeholder; whether the user message/queue is retained | `events=[]` + `closeMode=destroy`; assert retry/error, user message, queue                     |
| S02 | Disconnect after `message_start`                                                       | `message_start/start` is a retry-safe prelude, not counting the visible text                                                                         | Whether there is an interrupted/error assistant when the final failure occurs; whether the queue automatically drains           | Only send `message_start` and then destroy; assert the assistant placeholder and queue         |
| S03 | Disconnect after several text delta                                                    | Visible boundary has been crossed, no more retry; received text will remain in the message flow                                                      | Whether partial text is retained; whether the final status is failed or interrupted; whether fork/edit is allowed               | destroy after text delta; assertion partial text, status, action buttons                       |
| S04 | SSE event JSON malformed                                                               | There is no specialized malformed-event product classification, and the model usually fails                                                          | Whether the bad event is terminated, ignored, or attempted to recover; whether to record protocol errors                        | malformed event fixture; whether to assert the error type, log, and follow-up events to ignore |
| S05 | provider error event in SSE                                                            | registry transform into `ProviderBusinessError` and then enter the failure category                                                                  | whether to display the original provider text; whether to retry; whether to generate error assistant                            | `event:error` or business error frame; assert normalized UI error                              |
| S06 | stream stall                                                                           | Publish `model_stream_stalled` first; if the visible boundary is not crossed and can be retried, the idle timeout will be increased and then retried | UI displays "slow/reconnect/stop"; how long it takes to fail; whether the user is allowed to stop                               | large offsetMs slow flow; assert toolbar status, stop, retry                                   |
| S07 | stop after late SSE event                                                              | UI terminal handler press `activeInputId` to ignore the old terminal; late event should not pollute the new round                                    | whether warn is needed; whether the new round must prove inputId isolation; whether partial is frozen                           | stop after destroy/late fixture; assert that old input is not appended to new messages         |

### S group answer template

```text
S01 = retry or error / assistant placeholder / user message / queue:
S02 = interrupted/error/no assistant/queue:
S03 = partial retention policy / final state / fork-edit-compact:
S04 = terminate/ignore/recover / Log:
S05 = provider original text/retry/error assistant：
S06 = stall UI/timeout/stop:
S07 = late event handling / warn / inputId assertion:
```

## Verification layering

After confirming the product caliber, the E2E of each case must cover at least the key items in these signals:

| Layers        | Assertions                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| UI            | `TID_CHAT_VIEW` runtime status, error bar/toast, toolbar retry/stop, button disabled, partial/error assistant |
| Network       | statusCode, fixtureId, retry times, SSE events sequence, `closeMode`, whether to repeat the main request      |
| Runtime/Store | `activeInputId` cleanup, `apiRetry`, queue count, stopRequested, task error                                   |
| Log           | Does UI/service/agent have failure/retry/stall records with the same traceId/inputId                          |
| Files         | Whether user/assistant/error/partial/timeline in session snapshot is persisted according to product caliber   |

## Recommended landing order

1. `N02`: no key / no provider configured, at least depends on replay.
2. `N01`: 401/403 authentication failed, decide to set boot and error status.
3. `N03/N04/N05`: status code retry and error text.
4. `S01/S02/S03`: SSE retry boundary three-piece set.
5. `S06/S07`: Late events after stall and stop are most likely to expose inputId pollution.
6. `N06/N07/N08/S04/S05/N09`: Complete network unreachability, timeout, malformed, provider error, and sidecar.

Write back the rules after confirmation:

1. Update `docs/testing/conversation-session-environment-fault-catalog.md` to the product expectations and Review corresponding to the case.
2. Update `docs/testing/conversation-session-decision-backlog.md`, remove the confirmed lines or mark them as accepted.
3. Add the fault spec abbreviation in `docs/testing/conversation-session-e2e-coverage-matrix.md`, and move the corresponding fault case from decision-needed to `missing/covered` tracking.
4. Write replay fixture and WDIO spec.
5. Run `pnpm audit:conversation-session-coverage`, target spec, `pnpm typecheck`, `pnpm lint`.
