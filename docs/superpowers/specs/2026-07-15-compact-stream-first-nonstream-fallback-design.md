# Compact Stream-first → Non-stream Fallback Design

## Status

- Date: 2026-07-15
- Baseline: PixCode `feat/streamable-compact`
- Change type: effect conversion adjustments for support requests
- Clear non-objectives: cache-sharing fork, independent summarizer, compact product state or prompt semantic adjustment

## Background

I'm not sure what I'm saying. PixCode Yes. `compactActiveConversation()` Centre Direct Call `modelAdapter.generateText(...)`. So even if the ordinary master asks for it, SSE, compactSummary still fixed to walk HTTP non-stream Request.

The target behaviour is a request to try first; Still returning to the unsub border when it failed internally non-streaming.`thinking_delta` / `content_block_delta` Still. in-flight The content, `content_block_stop` It's just the same thing.

This design only adjusts the order of the transfer and the security boundary without changing the other semantics of the compact.

## Objective

A logical effect fix execution:

```text
streamText(compactRequest)
  ├─ success → returns hidden aggregation results
  └─ terminal failure before committed block
       → generateText(the same compactRequest)
```

It also guarantees:

1. No session, UI or realtime team;
2. Fallback does not change effect prompt, tools, what is going on, action, practice or practice;
3. Aadapter Internal SSE/HTTP (a) Retry policy and auto compact three logical attempt remain unchanged;
4. abort, context exported, media too unique continues to be used for existing specialized treatments, not to be swallowed by transfer fallback.

## and cache-sharing Fork relationship

cache-sharing Fork is an internal auxiliary executive branch of the compact: it is used to re-use the main session cache prefix and isolates the main session from the main session. It is not a prefix to the STread Transport or a visible session fork.

This time, it's not going to happen. It's not going to happen. cache-sharing Fork failed independence summarizer system program. Existing P32 direct-summarizer/cache-sharing gap continues postpoint.

## Boundary achieved before change

### Core compact

`apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts` Currently responsible for:

- Create Once `ModelRequest(querySource=compact)`;
- Projected messages, campaign forms, program options, status sink, track and header refresh hook;
- Direct Call `modelAdapter.generateText(...)`;
- Processing abort, media toolarge, context exported, usage fact, summy administration and practice;
- Auto trigger executes up to 3 logical effects, manual trigger executes only one.

### Adapter retry

`runner-stream.ts` and `runner-generate.ts` Separately owned SSE/HTTP retry. Core does not copy these two retry loops. strnam adapter won't continue after sending it upstream. SSE Replay; Compact helper can safely switch to a full set without all deltas still hidden HTTP.

### Event Visibility

The normal master request will be created `ModelStreaming`. Compact may not re-use this visible collator; Otherwise, the summary draft will contaminate the session transcript, desktop continuous and web-remote Replayable status.

## Design

### Add helper

Add:

`apps/pixcode-cli/packages/core/src/runtime/methods/compact-summary-model-request.ts`

Main interface:

```ts
runCompactSummaryModelRequest({
  logger,
  modelAdapter,
  request,
}): Promise<RuntimeModelTextResult>
```

Duties:

1. First. `modelAdapter.streamText(request)`;
2. The actual consumption of the memory by content block aggregate compact text, tool calls, Finnish reason, usage and top level program metada; Only recording whether delta appears and whether blocks are completed, without retaining the body or block metadata;
3. Do Not Call `createModelStreamingEventQueue()`, do not publish any `ModelStreaming`;
4. stream return to and from normal completion `generateText()` Same. `RuntimeModelTextResult`;
5. Record a low frequency warn and call it. `modelAdapter.generateText(request)`;
6. Fallback error, original stread error is left in network status logs and downgraded logs when fallbackback failed.

### Request identity

`compact-active.ts` Only one request object is constructed. stream leg with HTTP Leg repeats the following semantic fields:

- `abortSignal`
- `model`
- `maxOutputTokens` / `maxOutputTokensSource`
- `messages`
- `metadata`
- `providerOptions`
- `statusSink`
- `traceContext`
- `tools`
- `refreshRuntimeHeadersBeforeAttempt`

Header refresh hook can still produce new header in every physics. Tests only compare provider-visible Semantic input, does not require dynamic header or dynamic request id to be identical.

### Hide stream aggregation

CompactSummary continues to carry existing runtime/MCP Tool schema, to keep provider-visible I don't know. But... `formatCompactSummaryOrThrow()` Do not give Tool call to execuator, generate summary by text only, compact not execute tool (see rules) `apps/pixcode-cli/docs/design/v2/compact/README.md`"The selection of summary text" Therefore, compact does not need normal master request 'parameters ' JSON Release the tool call in advance as soon as it is complete. Compact request only one-way opt-in: Settings runtime-only `preserveProviderStreamBoundaries: true`. Keep 3 groups in unison: end of first real program SSE Retry qualification; provider response start, provider content block start/delta/stop The same-index with the type legitimacy, whether or not the end stop reason decides whether or not the stream will produce an acceptable result; Real contact block stop HTTP Replay the committee. AI SDK Locally synthesized before reading provider stream `start` Not counting provider events, but still existing ones. compact opt-in Raw program chunk must be opened and only observed within the daapter to overwrite being AI SDK swallow or synthesized start/delta/stop With stop reason. Every provider `message_delta` Cover current stop reason, follow-up `null` This will clear the previous values; raw `ping` Do not form boundaries, the rest of the Raw event does not come after SSE Sorry, but as long as there's no real block stop, Core can still throw away the hidden partial and go. non-stream fallback. Raw chunk does not project itself Core/UI; Aadapter only sends a semantic border event without text to a company. Core by Raw block index record `content_block_start` , and verify only delta compatibility (do not parse text): `text_delta→text`,`input_json_delta→tool_use/server_tool_use`, `signature_delta→thinking`,`thinking_delta→thinking/redacted_thinking`,`citations_delta` Unknown future delta is released when the block already exists. Only with an index created, delta-type not out of step and response starting, do you think that this is a good idea? `content_block_stop` \_Other Organiser Unset normal master request for the field to continue with existing eager tool-call, retry-safe Prelude with best-effort End behaviour; This does not add a second Boolean or a common transit policy. Raw start/delta/stop It'll be thrown as soon as it's illegal. Fallback Gate only determines whether it can be reset and does not retain the middle state of "continue to empty before miscalculation".

Event Handling:

| `ModelStreamEvent`                                          | Hide Aggregation Actions                                 | SSE Retry Eligibility                                                                    | HTTP fallback commit                               |
| ----------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------- |
| AI SDK synthetic `start`                                    | Do Not Save                                              | Reservations                                                                             | Yes                                                |
| Raw projecter event (exclusion) `ping`)                     | (b) Observe only; Raw Text Unremarked Core/UI Projection | End                                                                                      | Yes                                                |
| provider `response_start` Semantic Borders                  | Record created                                           | End                                                                                      | Yes                                                |
| provider `content_block_start(index,type)` Semantic Borders | Record Raw block index/type                              | End                                                                                      | Yes                                                |
| provider `content_block_delta(index,type)` Semantic Borders | Verify block exists and delta-type compatible            | End                                                                                      | Yes                                                |
| provider `content_block_stop(index)` Semantic Borders       | Also fix real when index is legal                        | End                                                                                      | Yes.                                               |
| provider `message_delta.stop_reason` Semantic Borders       | Overwrite the current stop reason truth status           | End                                                                                      | Yes                                                |
| `text_start` / `reasoning_start` / `tool_input_start`       | Watch only                                               | End                                                                                      | Yes                                                |
| `text_delta`                                                | Append to matching text block                            | End                                                                                      | Yes                                                |
| `reasoning_delta`                                           | Only recorded appearance of a party delta                | End                                                                                      | Yes                                                |
| `tool_input_delta`                                          | Do not project to UI, wait for real input end            | End                                                                                      | Yes                                                |
| `tool_input_end` /Provider Full `tool_call`                 | Tool call                                                | End                                                                                      | Insumption only when Raw block program             |
| `text_end` / `reasoning_end`                                | Close block; text until then                             | End                                                                                      | Insumption only when Raw block program             |
| `tool_call`                                                 | Normalize, press id to weigh and save                    | End                                                                                      | Insumption only when Raw block program             |
| `finish`                                                    | Save usage/finish/provider metadata                      | End                                                                                      | No; Still need to meet the integrity of the stream |
| `error`                                                     | Fallback gate                                            | First only before events stale/watchdog Reservations; SSE protocol/business End of Error | Depends on the condition of the committee          |

`text_delta` / `reasoning_delta` / parsed block stop tool JSON Even if it has arrived, it will not be visible to the public; They'll end the physics. SSE retry qualification, but as long as it is not completed as a whole, Core can still abandon Hidden partial and execute non-stream fallback. That's the difference. first-provider-event BBBBB `content_block_stop` commit boundary. The sentence is not whether the individual part contains text or whether the final text of the summary is empty. For the provision of Raw message-block It's a problem, AI. SDK Synthetic. `text_end` / `reasoning_end` / `tool_input_end` There's no substitute for reality. `content_block_stop`; The existing normalized end extrapolation is retained for the lack of a Raw policy provider. Even if we follow up, Clean. `finish` Not passed `text_end` And you can't go to the hospital, and you can't go to the hospital, and you can't go to the hospital. When text block has been completed and unclosed tail block appears, only block has been retained.

The 'empty 'here is judged by the whole ruler response, not by a single part: an empty completed text/reasoning Block still reaches block committee, so it won't go back. SSE No, no, no, no. HTTP Replay; Whole clean EOF It's still not legal. response/block/stop No, no, no. SSE I'm going in once. non-stream fallback. Empty `text_delta` Empty. JSON No text can trigger single-handedly. If stream is complete JSON After delta, real asput end unconnected, adapter not synthesized `tool_call`; If it's normal `finish` Arrivals, any actual tool call still denied by a certificate, never enters the tool.

Real provider `content_block_stop` Yeah. message-block A tool for provider block committee. AI SDK Could be from `message_start.content` Local Synth `tool_input_end/tool_call`; There are no incidents of this kind that could be prevented from fallingback. \_Other Organiser message-block Provender, complete direct `tool_call` Still a valid commit extrapolation; Even if it's... name/input Validation failed, and adapter must also deliver the committee marker to Core and stop SSE Retry, repeat the error, avoid submitting pieces. HTTP Replay. Any subsequent tool that successfully aggregates a call will still be rejected by a unified deny of compact, and will not be executed. Separate `finish` Save results only, not synthesize unclosed toolbars `tool_input_end/tool_call` I don't pretend. `content_block_stop`.

Unanimous frush for assembler opt-in Adjudication: Normal main best-effort End of unclosed tool block; No matter what happens to you, you can't get involved in this, you can't get involved. `finish` Or is it, terrator? EOF, can't replace the missing real input end synthesis group. There is no longer a flush entry or a copy of the same behavior here. `source/includeUnended` parameter.

compact opt-in Lower Adapter Manual Driver `fullStream.next()`; Just... `next.done=true` It's natural. EOF.retry, terminal error, direct tool-call Verification failed or consumer must be in `finally` First, abort this is a physical typed signature, then... best-effort Call bottom source `return()`. Only `return()` Unable to cancel AI SDK `tee()` \_Other Organiser Consumer must be released one time before the exit. non-retryable Cancelled End, avoid the leftovers from fallback SSE `model_request_started`. The cleanup won't change. retry/fallback Adjudication is not reversed either. Normalmain stread without using this active cancellation/remedial logic and maintaining the existing caller/idle abort time best-effort Turn off the life cycle of anteraator.

Adapter only mark the inside of the triminar error when there is hard evidence `streamFailurePhase` and save hard transfer status as `httpResponseStatus`: tector not constructed, or real non-2xx not yet entered SSE Hey, hey, hey, hey, hey, hey. `request_setup`; Observe viewing processer baseary, bottom actual status 2x, received fullStream `error` chunk, response `content-type` Yes. `text/event-stream`, belonging to `response_body`. Real priority is higher than current header; `ProviderBusinessError.responseStatus` It's a higher priority than what might have been covered by the business code. `statusCode` It's not like I'm a bad guy. `response.status` Also press Transport status; `RetryError` We have to unpack before we compare the in-house evidence. First event, no. status/response Evidence of the socket reset remains unknown and cannot be presumed setup. Hard HTTP 200 bodies even when logic emerges `EPIPE` Nor can you pretend to be a status transfer. The above field only exists in the absence of entry contracts/protocol/UI.

### Fallback gate

\*Stream error (including `finish` The following order shall be used when the later testator tail error, or the testator does not produce a usable finish, or if the condition for the integrity of the stream is not met:

1. `isTurnCancellationError(error, request.abortSignal)`: Throw it directly;
2. `isModelContextExceededError(error)`: Throw it directly to the existing command reselection/truncation;
3. `isModelMediaTooLargeError(error)`: Throw it straight out and hand it over to the current strip-media retry;
4. Received real value with Raw Start index message-block Finished text/reasoning/tool block: Throw it straight, no. HTTP Replay;
5. `streamFailurePhase=request_setup`: This can be done first. adapter/API retry; It's only real when it's run out. `httpResponseStatus=404` Keep going. non-stream fallback, other HTTP 4xx/5xx Synchronization runtime/setup, provider/model/config/request (b) Verifying error directly;
6. `streamFailurePhase=response_body` It's... SSE protocol/business Error does not do it again SSE retry; As long as it hasn't been allowed. non-stream fallback. First program event. `ECONNRESET` / `EPIPE` / `ConnectionClosed` Still use it first with stream idle watchdog SSE retry; Caller remove semantic preference, not publish
7. When there was no previously listed block, raw message-block No, no, no, no. delta/stop Could not find matches between the index start, delta and the block type, or clean Finnish failed block and final truth program stop report: considered stream-no-events;
8. Other eligiblée terminal stream faire: Discard hidden party state, call `generateText(request)`.

-Stream, copy that. `finish` And, alienator clean. EOF After that, only " submitted block" or "final real stop reason for truth" at least one is established, and message-block Provider has observed resonese start to be successful. Empty sumrry, file empty block or file tool call to continue `createCompactContextExceededFinishError()` and `formatCompactSummaryOrThrow()`; AI SDK Default Synthed `finishReason:other` And without a Raw Stop reason, it can't prove success alone.

### Time series and count

```text
CompactStarted(operationId, logicalAttempt)
  └─ ModelRequest (a logical event)
      ├─ SSE physical attempts (adapter-owned)
      └─ HTTP physical attempts (after fallback, adapter-owned)
  └─ ModelComplete or existing compact failure/retry
```

- `ModelRequest`\_: Each logic compact request is created only once;
- `ModelNetworkStatusEvent`: preserve each physics request, transfer `sse` / `http`;
- `ModelComplete`: Create only once for the final successful outcome;
- Auto Compact: still up to three logic attempt, cannot replace this assertion with the physical provider request.

### Log

Fallback is the one that restores downgradation, every logic attests at most one. `warn`:

```text
event=compact.summary.stream_to_non_stream_fallback
module=core.runtime
```

Logs only record track, model, roror summary and whether a party delta has been observed, and do not record prompt, summy or delta-by-student content. Bans new HFinfo logs.

## Do not do it explicitly.

- Do Not Modify `shouldStreamModelText()` Or regular master request.
- Do not modify the number of times, backoff, SSE I'm sorry, I'm sorry, I'm sorry. Only enable opt-in Keep Truth content-block End, make an adapter response see the same company as Core fallback.
- Not achieved cache-sharing Fork, independent summarizer, or fixed compact model.
- Do not change effect programt, tool surface/deny policy, thinking, cache control, media projection.
- Do Not Modify manual/auto/reactive lifecycle, selection, preserved tail, boundary, post-compact reminders.
- Do not add protocol scheme, UI status, desktop/web Remote message or snapshot field.
- Do not add 'model adapter 'to the production code 'deficit `streamText` Just go straight ahead. HTTP"The test compatible branch.
- You don't need to test the fake. `text_end` To stop fallback; The old fake is only responsible for mapping the success results to stream, and failure must be true. pre-commit Error's teleporting.

## Test contracts

### Core helper

`compact-summary-model-request.test.ts` Coverage:

- -Stream access, no callerate;
- first-event No trust. EOF Empty. SSE and `response_start → response_stop` None block/stop reason fallback;
- Eventually, the system stops based on no block clean finish, follow-up `null` This qualification will be removed; Missing response start, default with index block start or delta type when previously not listed; (a) There is a block committee and then there is a break, and the block is kept and replay is prohibited;
- AI SDK From response-start Payload synthesized tool end not fake block stop;
- text/reasoning After delta, block end before fallbackback;
- content, including no delta empty block block/tool Call committee not fallback;
- abort/context/media No fallback;
- Synchronising error(s) for requestsetup HTTP 400/401/403/429/500, even if it's already there. API I'm sorry, I'm not gonna fallback. HTTP 404 Retain as a fallback exception; Real. HTTP Status with SSE (b) Body logical status separated;
- HTTP 200 SSE The body 500/1234 Error does not do it again. SSE I'm sorry, but... pre-commit When fallback;
- Empty result/tool call back to the current validation;
- fallback success/failure and request for reuse;
- Tool call heavy, resoning delta/commit Watch, watch. usage/provider Metadata Aggregation.

### Adapter runner

`runner.test.ts` Coverage:

- Normal eager of plain rest tool-call The order will remain unchanged;
- Full tool for compact JSON Wait until input end, but committee is based on Raw policy block stop;
- Compact in the first real program start/delta Stop After SSE Retry, and it's directly determined by Core HTTP fallback;
- Yeah, that's right. HTTP 200 SSE protocol/business Core fallback; setup Keep Existing API I'm sorry, inner stream, but only before the event. transport/watchdog Reservations SSE Retry, Caleb cancellation first, normal change;
- Real. HTTP Status override `event-stream` header, fullStream The grammatical status of the error chunk does not pretend to be a reference setup; finish `response.status` Continue with RetryError inner layer status; HTTP 404 Entering fallback at the same time as true at 404 and only fallback at 404;
- AI SDK Locally synthesized. `start` Not impersonating a provider event, before an event, existing adapter retry remains unchanged;
- Empty Compact when no Raw program text/reasoning Block End also represents a complete block: End immediately SSE I'm sorry, but it's forbidden. HTTP fallback; Anthropic Messages Raw Path Only `content_block_stop` As part;
- Same empty block in unset page opt-in Keep normal retry behavior;
- Input end former alien throw or EOF Neither Synth tool-call commit;
- direct tool-call It's... name/input Validation failure also fixes a proven number without triggering an adapter response or HTTP Replay;
- Compact Unnatural EOF Will abort this physical attempt, close the bottom of the field and fill the terminal; Normal EOF Cancer, carler signal is not subject to reverse influence; Normal consumer closes to maintain an established life cycle;
- I'm gonna go get a new one, and I'm gonna get a new one. index/type ..of the current block. start/delta/stop, every stop cover projected compact-only Semantic boundaries, Raw don't leak.
- Invalid Raw program immediately failed at the observation point. Fallback when there's no established committee, throw it up when there's an existing committee;

### Runtime compact

`runtime-compact.test.ts` Coverage:

- manual/auto/reactive Common use stream-first helper;
- A logic. `ModelRequest`♪ One last ♪ `ModelComplete`;
- Compact does not produce `ModelStreaming`;
- Old prompt, tools, the Ringing, media/context The claims of Timeline, Retry and Persistence continue to be adopted.

### Scripted provider integration

`openai-responses-compact` Fixed execution:

1. main setup: SSE Access, and directly assert that the marker's counterpart is `stream:true`;
2. compact stream leg:`stream:true`, return non-retryable 404;
3. compact HTTP Leg: Return missing message `id` / output_text `annotations` It's... JSON success;
4. post-compact main: SSE Soccer, just say the marker's counterpart is... `stream:true`, and see the summary marker in provider request.

Two bars must be pressed. post-compact Marker locate separately; Do not use "any program exists" `stream:true`"the loose assertion, because the front leg itself is streading.

The fixure is... F08 It's... provider/transport Additional evidence, no new status of conversion product. F09/C01 Only the term "logical attempt and physical transfer leg" is updated, and the product remains unchanged.

### Desktop formal connection evidence

`conversation-session-compact-stream-fallback.test.ts` Add only one path, without expanding the product state:

```text
desktop /compact
  -> runtime compact summary
     -> stream:true / synthetic non-retryable failure
        -> non-stream / JSON success
           -> manual compact success marker
```

Fixture must have a visible match to the first leg. `stream:true` The second leg must be removed. `stream:true`; Spec also asserts that the request is exactly two times and verify that the last leg is 2x non-stream. Normal access continues from the existing `conversation-session-v4-compact.test.ts` Prove it.abort/context/media/commit bondary branch kept in core desktop/provider Cartesian opens up.

## Acceptance and inspection standards

- Compact First Physical Request SSE; No, no, no, no. HTTP (a) Requests;
- I'm sorry, I'm sorry, but I'm sorry, but I'm sorry. HTTP fallback;
- Partial delta not entering session/UI I'm not sure I'm going to do it.
- abort/context/media/commit/tool The semantic meaning of validation remains unchanged;
- Autumn compact still has a maximum of 3 logics;
- Supported documentation `stream:true → non-stream JSON` Order;
- formal E2E Proof. `/compact → stream failure → non-stream success → success marker` Connecting;
- Disktop Compact access fixure Unified replay server `response.text` SSE Generator, not handwritten protocol frames; Fallback non-stream JSON RW body retained for taking on the Transport contract;
- core/adapters tests, agent/root typecheck, target pack lint and build pass;
- If blocked by existing gaps in the warehouse, baseline errors should be recorded and no new errors added to this diff should be confirmed.
