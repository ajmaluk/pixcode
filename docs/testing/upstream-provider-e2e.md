# Upstream suppliers E2E

`packages/desktop/test/e2e/infrastructure/smoke/upstream-provider.test.ts` Yes. E2E Fixed regression of upstream suppliers. Address of supplier, API Key and model names are controlled by environmental variables and the warehouse does not write down any suppliers.

It's written through the desktop-end settings page. E2E Vendor, add the main model, select the model and send the request when you return to the work area. Default mode does not access real networks, but activates local fixture replay servicer as the real response that has been collected HTTP Replays content, secures a stable recurrence of a fixed case.

## Environmental variables

| Variables                      | Role                                                                                         | When not set                                                            |
| ------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `E2E_PROVIDER_BASE_URL`        | Upstream vendor address                                                                      | Capture mode for reporting errors; No need to play it back.             |
| `E2E_PROVIDER_API_KEY`         | Upstream API key                                                                             | Capture mode for reporting errors; Playback Fixed Use `e2e-fixture-key` |
| `E2E_PROVIDER_MODEL`           | Main Model Name                                                                              | Replay recording model of the clip                                      |
| `E2E_PROVIDER_SECONDARY_MODEL` | Second model name (model switching, backup suppliers, etc. case)                             | Replay recording model of the clip                                      |
| `E2E_PROVIDER_PRESET`          | `env`(Default, four variables above)/ `glmhighspeed` / `account-provider53` / `stagingmodel` | `env`                                                                   |

- Record the model only `packages/desktop/test/e2e/helpers/upstream-recorded-models.ts` Define once. The product built-in model rules match the thinking slot with the request pattern by model ID, and the package is collected by recording model; The replacement of the default model requires a rerecording of the folder.
- `E2E_PROVIDER_RUNTIME_BASE_URL` Yes. WDIO Writes to the actual effective address of each test process (replaying to local replay server) without setting it manually.
- Examples such as setting the page "New Vendor Templates" are internalised templates (including DeepSeek) that are not E2E Vendor configuration.

## Default Fixed Playback

Directly run the specified specs:

```bash
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

Default playback mode behaviour:

- WDIO Start local playserver, and put E2E The supplier's address refers to the server.
- API Key will be forced to use `e2e-fixture-key`, does not read or divulge local truth.
- Fixed response from `packages/desktop/test/e2e/fixtures/upstream/provider-basic.json`.
- WDIO It'll be quarantined. HOME (b) Pre-positioned master model and second model; New session isolation uses this fixture as an example to avoid using the provider setting page " Adding Models " as a pre-condition for the session area testing.
- Requesting bag attachment written `packages/desktop/.e2e-home/.pixcode/e2e-network-capture/upstream-provider.json`, authenticate header and token fields are dissensitized.
- Case check UI, requesting body, thinking depth fields, and whether context consumption is equal to the true response view in fixture.

This case is a return of a "gather once, set back": the fixture content comes from a genuine upstream request, but the default execution no longer relies on account balances, upstream flow limits and real-time availability of models.

## Collecting real data

When you need to refresh the fixure, you go to the Capture mode and give the upstream address, the key and the model with the environment variable. When updating the existing kit, the model needs to be consistent with the recording model:

```bash
E2E_PROVIDER_HTTP_MODE=capture \
E2E_PROVIDER_BASE_URL=https://<provider-host>/anthropic \
E2E_PROVIDER_API_KEY=... \
E2E_PROVIDER_MODEL=<model-id> \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

Capture mode will start transparency on this machine MITM I'll get you the bag.

- This post is part of our special coverage Global Voices 2011. Performance sample default recommended `glmhighspeed` preset.
- The agent only forwards and grabs the package and does not synthesize the model response.
- CA is only generated in `packages/desktop/.e2e-home/.pixcode/e2e-network-capture/ca`, does not write to the System Certificate Library.
- WDIO Yes, I will. `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` / `NODE_EXTRA_CA_CERTS` / `SSL_CERT_FILE` Injecting into e2e process tree.
- Grab a bag and write an article `packages/desktop/.e2e-home/.pixcode/e2e-network-capture/upstream-provider.json`.
- I'll have an extra record. `responseChunkTimeline`, save relative times and bytes; Press real after it is used SSE Playback.

Once the collection is completed, the dissensitized response is organized into a single case fixure. Fixed case does not depend directly on up-to-date online responses; Dynamic network regression requires separate naming and visible operation.

## Collect long-stream performance samples

The default replay still uses the fixture recorded in the repository to ensure that the program returns without access to the real network. If you need to record long Markdown current performance samples, you can specify visible `E2E_PROVIDER_PRESET=glmhighspeed`. Use this preset `https://api.anthropic.com/api/anthropic` and models `glm-5.1-highspeed`. GLM Highspeed default does not choose deep thinking, nor does it assert thinking fields; Record fixture playback and `env` Default selection and affirmation of preset `high`.

```bash
E2E_PROVIDER_HTTP_MODE=capture \
E2E_PROVIDER_PRESET=glmhighspeed \
GLM_HIGHSPEED_E2E_API_KEY=... \
E2E_PROVIDER_PROMPT='Output a very long Markdown, including multi-level headings, lists and code blocks, with PERF_TRACE_DONE written at the end' \
E2E_PROVIDER_EXPECT_REPLY_TEXT=PERF_TRACE_DONE \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

Next drop custom fixure or capture attachment:

```bash
E2E_PROVIDER_PRESET=glmhighspeed \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=/absolute/path/to/upstream-provider.json \
pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/infrastructure/smoke/upstream-provider.test.ts
```

When play fixture `response.chunks`, or direct use includes `responseChunkTimeline` , the local script server returns the response in the original chunk style, instead of returning the body at once.

## Local Configuration

Only Capture mode and real provider smoke require a real address with key, and the repository does not provide default values. WDIO Read sequentially `packages/desktop/.env.e2e.local` Root Directory `.env.e2e.local`; The value of the visible input in the shell is given priority. Root Directory `.env.e2e.local.example` Lists only variable names, values left empty, not read as fallback. Recommended to be written in a local ignored document:

```bash
cp .env.e2e.local.example .env.e2e.local
```

And then... `.env.e2e.local` to fill in the address, the key and the model. GLM Highspeed Record Prioritize Read `GLM_HIGHSPEED_E2E_API_KEY` It's compatible. `BIGMODEL_API_KEY` / `ZHIPUAI_API_KEY`.

`*.local` Means that the machine is privately configured and suitable for long-term individuals API Key, already. `.gitignore` Ignore; Do not write real key in the file. `.env.e2e`.
