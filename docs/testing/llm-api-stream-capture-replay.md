# LLM API Stream Capture Replay

## Background

Fluid performance problems cannot be repeated only by the final Markdown text. Real link, provider. SSE chunk number, chunk interval, agent/protocol Merge, Enderer IPC UI chunk watch, Markdown rendering and animation will affect CPU. Save only the complete respone body and play back once again will change the rhythm of communication and will not stabilize the renderer layer pressure.

## Objective

- E2e Capture continues through local MITM Could not close temporary folder:%s
- Capture artifact records response chunk time lines while keeping the request/response preview.
- Replay server supports writing back to the chunk time stream, keeping the first chunk delay and subsequent chunk interval.
- DeepSeek program e2e default fixed playbacks remain the same; Performance sampling can be overridden with environment variables, prompt and replay fixure.

## Non-target

- Do Not Record or Playback IPC, PixCode Protocol event, UI store mutation.
- ♪ Not real ♪ API Key or Header writes about artifact.
- Not guaranteed cross-provider syntax interpretation; At this stage, only e2e network levels are secured HTTP/SSE Respond to the rhythm.

## Artifact Extension

`E2ENetworkCaptureRecord` Add optional fields:

- `responseChunkTimeline`\_Other Organiser
- `responseChunkTimelineTruncated`: chunk timeline to the local size limit `true`.

Each chunk contains:

- `offsetMs`: a millisecond offset from the request to enter Capture process to the chunk to proxy.
- `byteLength`: Original chunk bytes.
- `base64`: Recorded to chunk bytes of artifact.

`responseTextPreview` Still used for manual viewing and existing usage resolution; Performance returned priority use `responseChunkTimeline`.

## Replay semantics

I'm not sure I'm gonna be able to do that. `response.chunks` \_Other Organiser

- No, no, no, no. `content-length`, let Node send in chunked response.
- First chunk waiting for it `offsetMs` Write later.
- Follow-up chunk press next to `offsetMs` The margin is waiting to be written.
- `response.body` It remains the full text of the response for the report and the old assertions.

Nothing. `response.chunks` The old fixture continues to return once again `response.body`.

## Use

Collect reality. GLM #Haghspeed in response:

```bash
E2E_PROVIDER_HTTP_MODE=capture \
E2E_PROVIDER_PRESET=glmhighspeed \
GLM_HIGHSPEED_E2E_API_KEY=... \
E2E_PROVIDER_PROMPT='Output a very long Markdown, including PERF_TRACE_DONE at the end' \
E2E_PROVIDER_EXPECT_REPLY_TEXT=PERF_TRACE_DONE \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

`glmhighspeed` Use preset Anthropic-compatible endpoint `https://api.anthropic.com/api/anthropic` and models `glm-5.1-highspeed`. Capture mode defaults to DeepSeek v4 flash when no visible program preset is specified; Only visible settings `E2E_PROVIDER_PRESET=glmhighspeed` / `LLM_E2E_PROVIDER_PRESET=glmhighspeed` It'll only happen when it's done. GLM highspeed. GLM Haghspeed preset defaults not to force the choice of depth of thought; Visible settings if to overwrite `E2E_PROVIDER_THOUGHT_LEVEL`.

Capture artifact by default:

```text
packages/desktop/.e2e-home/.pixcode/e2e-network-capture/upstream-provider.json
```

Next Play CustomFixture or capture-derived fixture:

```bash
E2E_PROVIDER_PRESET=glmhighspeed \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=/absolute/path/to/replay-fixture-or-capture.json \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

## Risks and boundaries

- Response chunk timing is a web-based observation that does not represent the time of internal token generation.
- Capture artifact may contain a large response body, saves only in the local e2e artifact directory, and does not submit.
- If the response exceeds the time limit of the chunk, it marks truncaed; This type of record cannot be used for complete flowback.
