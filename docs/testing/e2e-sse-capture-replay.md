# E2E SSE Capture And Replay

Target: Desktop E2E The external model interface must be able to be recorded and then replayed in fluent semantics in a completely segregated environment. Normal JSON The response can continue to press the whole body back; `text/event-stream` Must keep it. SSE The order and relative time of the event.

## Artifact Protocol

Network grab package records continue to be written `E2ENetworkCaptureArtifact.records`. When the response is SSE , a single record contains additional:

```json
{
  "responseEvents": [
    {
      "sequence": 0,
      "offsetMs": 0,
      "byteLength": 356,
      "text": "event: message_start\ndata: {...}\n\n"
    }
  ]
}
```

- `sequence`: In the same response SSE Order of events.
- `offsetMs`: From the first paragraph SSE Responds to the relative time of the event when the data is fully available.
- `byteLength`\_Other Organiser UTF-8 bytes.
- `text`: Complete SSE Could not close temporary folder:%s

Catch the layer. SSE Could not close temporary folder:%s TCP chunk record. The reason for this is that the chunk borders are unstable and the semantics of the product are really concerned with... `message_start`,`content_block_delta`,`message_stop` Wait for the order and rhythm of the events.

## Fixture protocol

Play back the fixture `response` Supporting two forms:

```json
{
  "response": {
    "statusCode": 200,
    "headers": { "content-type": "text/event-stream; charset=utf-8" },
    "closeMode": "end",
    "events": [{ "sequence": 0, "offsetMs": 0, "byteLength": 100, "text": "event: ...\n\n" }],
    "body": "event: ...\n\n"
  }
}
```

- Yes. `events` time, replay server press `offsetMs` Step to Response, Do Not Set `content-length`.
- Nothing. `events` , keep the old behavior, one-time writing `body`.
- `body` Fields can be retained as manual viewing and compatibility with old tools, but automation should be preferred `events`.
- `closeMode` Only `events` Fluid playback makes sense. Default `end` It's normal. EOF;`destroy` Means destroy socket after you have written declared events, and use it to construct SSE An abnormal break in the way. `destroy` The output network description will mark the record `status="error"` and write `replay.closeMode="destroy"`.

The top level supports the optional `maxMatches`:

```json
{
  "id": "upstream-auto-compact-retry-empty-1",
  "maxMatches": 1,
  "match": {
    "bodyIncludes": ["CRITICAL: Respond with TEXT ONLY"]
  }
}
```

`maxMatches` Only the local replay serviceer matching order is affected, which is used to express the "System of the same type of request N returns A and continues to match subsequent fixture returns B". For example, autocompact retry allows the first two summary requests to return empty text and the third successful summary. It is not a product protocol field and will not enter the online request.

Play servicer and write a hit fixture into the grab bag

```json
{
  "replay": {
    "fixtureId": "upstream-sse-disconnect-after-delta",
    "closeMode": "destroy"
  }
}
```

This is used to sort the fixture matching order and the type of failure injection, not the online capture field.

Artificial writing:

- The only data source is records in replay server memory; The artifact file is just a full snapshot of it. Running tests (e. g.) `waitForUpstreamRequest`) Directly rotates the document and does not trigger writing.
- Each record change only marks " To be written ", with a single-string writing cycle producing snapshots from the latest records at the time of writing; Multiple changes are combined into one writing, and old snapshots do not cover new snapshots.
- Run-in writing conflicts with Windows files (incl.)`EBUSY` / `EACCES` / `EPERM`) requests that the writing cycle be kept "to be written" and that it be retried until the document is up to date; Computation does not depend on the next model request or `stop()`.
- Write-in errors in non-occupancy conflicts closed the current request under the original contract. `stop()` Turn off the listener, then wait for the writing of the loop and final writing; Drops the error when writing failed.

## Run Mode

- `replay` Default mode, all DeepSeek requests to call to local replay server, using fixture response. Suits Docker to run in complete isolation.
- `capture`: Visible Settings `E2E_PROVIDER_HTTP_MODE=capture` Enabled after MITM Proxy, real access upstream and output belt `responseEvents` The artifact. The recording product was converted to fixure after the review.

## Docker, play back.

The container entrance is... `pnpm test:e2e:container`by `scripts/test-desktop-e2e-container.sh` Scheduler. Default network mode is `E2E_NETWORK_MODE=replay-isolated`:

```bash
E2E_NETWORK_MODE=replay-isolated \
E2E_SPEC=./test/e2e/conversation-session/context/conversation-session-compact.test.ts \
pnpm test:e2e:container
```

`replay-isolated` It'll add to the test container. `--network none`, and forced `E2E_PROVIDER_HTTP_MODE=replay`. At this point, WDIO, Electron, app, angent, DeepSeek replay servicer are all operating in the same container and external model interfaces are not available online.

DeepSeek capture/replay JSON It will be mounted in this report directory. `network-capture/` The default file is `network-capture/upstream-provider.json`. This one. JSON Records app requests, responses to DeepSeek and SSE `responseEvents` Timeline, which can be used as the basis for the fixture review and subsequent release.

Optional mode:

- `E2E_NETWORK_MODE=replay-isolated`: Default, off-grid replay, only loopback is allowed in the container.
- `E2E_NETWORK_MODE=bridge`: Use the Docker default network, but DeepSeek default is still replay.
- `E2E_NETWORK_MODE=capture`: Controlled off-line recording, scripts will be forced `E2E_PROVIDER_HTTP_MODE=capture` And ask for truth. `E2E_PROVIDER_API_KEY`.

Example of recording command:

```bash
E2E_NETWORK_MODE=capture \
E2E_PROVIDER_API_KEY=sk-... \
E2E_SPEC=./test/e2e/conversation-session/context/conversation-session-compact.test.ts \
pnpm test:e2e:container
```

`capture` The product will be exported. `network-capture/upstream-provider.json`, review and then fixture; CI and day-to-day return should be used `replay-isolated`.
