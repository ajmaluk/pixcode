# BG26 429 Failure Projection Isolation Design

## Objective

Steady. BG26 It's... case-local synthetic `429` Replay, authenticate original error into fundamental failed failure, over with snapshot result. BG26 Do not add or modify the syntax of the product side master model retry, queue, sstream recovery.

## Run-time evidence and root causes

Early Failure Run `desktop-e2e-20260721-110945-241` Yes, child attempt 1-6, arrived at playserver, attempt 7 `model.request.started` / `model.network.started`; The other run-off points will drift. The following experiments have been authentic. E2E Negative:

1. Adjusting Product Sides cleanup/abort After the sequence, through, but... BG26 Still stuck before the physical request was sent.
2. Reaction to connection after visible closing 429, run `desktop-e2e-20260721-121455-420` Received the first 429, but stuck before the attempt 2 sent.
3. Just put BG26 After retry set to 0, run `desktop-e2e-20260721-122552-864` Recorded Child `attempt=1/maxAttempts=1`, but the first physical request is still pending.

So the failure is not an error conversion, either projection, cover, snapshot or product. BG26 The default retry and process-level glob channel is inherited as a process case; After the father's request is completed, Child requests that the shared test channel may be stopped before the replay server. Reducing retry to a single reduction can only narrow the case semantics and cannot isolate unstable passages alone.

```text
old link
  parent title / launch / ACK
    -> Process-level global fetch channel
  child 429 (will also retry by default)
    -> A certain or first attempt only has network.started
    -X-> replay server
    -> child None terminal failed
    ->The parent notification never arrives

target link
  BG26 worker
    -> retry = 0
    ->PIXCODE_HTTP_PROXY = current replay server
    -> Node http + current request independent ProxyAgent
    -> 1 time real 429
    -> child terminal failed
    -> parent failed notification
    -> live hover
    -> snapshot restore after switching tasks
```

## Programme

Adopt case-local tasker segregation without changing product network code:

1. WDIO `beforeSession` Based on the current worker slides BG26, only worker settings `PIXCODE_MODEL_RETRY_MAX_RETRIES=0`.
2. Only when replay server starts and gets a dynamic port BG26 Worker Settings `PIXCODE_HTTP_PROXY` Base for this server URL, and clear the visible `PIXCODE_NO_PROXY`.`ProxyAgent` It'll be sent. absolute-form HTTP URL, and replay server is supported.
3. Not BG26 Restore working and Capture mode WDIO Pre-start. proxy/no-proxy Configure to avoid a string of other case or developer environments.
4. BG26 Save real once `429 AccountRateLimitExceeded` Original text message and `retry-after: 0`, delete the retry fixure that is not part of this case contract.
5. - The most important thing is that I have ever heard of a person as a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, a person, person, person, person, person, person, person, person, person, person, person, person, person, person. UI/restore The assertion remains unchanged.

This boundary is in the middle of review case datalog BG26 This post is part of our special coverage Global Voices 2011. `429` Just as a real failure, no definition of the main model retry/queue Semantics. The product default retry is still covered by adapters focused tests.

## Impacts on borders

- Only modify the testing infrastructure, BG26 fixture/manifest With orientation tests.
- Do Not Modify `apps/pixcode-cli`,`packages/ui`,`product-projection.ts`, transfer protection or E2E timeout.
- Desktop `continuous` With a cell phone. `web-remote-replayable` The state of operation, snapshot and the restoration of the border remain unchanged.

## Validation Results

- Worker resolution with playserver followed testes: `8 passed`.
- BG26 fixture contract:`5 fixtures`Pass.
- As is. BG26 Two consecutive rounds of passage:
  - `desktop-e2e-20260721-123822-673`
  - `desktop-e2e-20260721-124220-804`
- Two rounds of Capture are all five requests, phild only `429`; Agent Log Record `attempt=1/maxAttempts=1/statusCode=429`And then it came up. `turn.failed`,`subagent.background.failed` and father request, original document message retained.
