# Desktop E2E Container Demo

This demo runs the desktop end in Linux container WebdriverIO Electron E2E. Default case only validates the container headless base link: Electron can start the main window in the virtual display and create the default workspace.

## Run

```bash
pnpm run test:e2e:container
```

Defaultly run light container smoke collection:

- `packages/desktop/test/e2e/infrastructure/smoke/container-boot.test.ts`
- `packages/desktop/test/e2e/infrastructure/smoke/smoke.test.ts`
- `packages/desktop/test/e2e/infrastructure/smoke/e2ecase-regression.test.ts`
- `packages/desktop/test/e2e/infrastructure/smoke/upstream-provider.test.ts`
- `packages/desktop/test/e2e/ui-shell/navigation/task-list-archive-confirmation.test.ts`

DeepSeek project case defaults to use fixture replay without access to real upstream; Only visible settings `E2E_PROVIDER_HTTP_MODE=capture` It's only when you ask for real Key. This way the container link will no longer be a boot demo, but will cover the current core of the desktop end e2e. Once the operation is complete, `packages/desktop/.e2e-artifacts/<run-id>/` Generate test reports and performance sampling files:

- `summary.md` Manual readable summary containing case results, extracts from Electron process sampling and summary of container resources
- `summary.json` Machine-readable summary
- `test-results.ndjson`: Case-by-case result
- `perf/process-samples-*.ndjson`: Electron main / renderer / GPU / utility process CPU Memory sampling
- `perf/container-samples.ndjson`: Docker CPU Memory, network, IO, block IO sampling

Needs View HTML On the report, start the Vite viewer:

```bash
pnpm dev:e2e-report
```

And then open it. `summary.md` or `summary.json` Lee. `files.viewerUrl`.

The default sampling interval is 3 seconds, by `PERF_SAMPLE_INTERVAL_SECONDS=5` Adjusts the spacing of container sampling. Electron process sampling interval by `PIXCODE_E2E_PERF_SAMPLE_INTERVAL_MS` Control; If you want the container and the Electron curve to be sampled at the same rhythm, you can run:

```bash
PIXCODE_E2E_PERF_SAMPLE_INTERVAL_MS=1000 \
PERF_SAMPLE_INTERVAL_SECONDS=1 \
pnpm run test:e2e:container
```

Electron indicator only WDIO Electron session ready to be collected after short Boot demo may only start/end point; Runs a continuous process case for longer CPU / memoory trend.

## Overwrite spec

```bash
E2E_SPEC=./test/e2e/infrastructure/smoke/smoke.test.ts pnpm run test:e2e:container
```

## Conversation session suite

Access session uses a stand-alone Docker protected preset. Current 38 V4 formal case not yet obtained Docker in current round `replay-isolated` (a) Evidence, so that the verified collection is empty; The following commands will be sent as an explicit reminder by exit 2 before accessing Docker daemon:

```bash
pnpm run test:e2e:container:conversation
```

You can also specify directly:

```bash
E2E_SPEC_PRESET=conversation-session-verified pnpm run test:e2e:container
```

verified preset only allowed references `packages/desktop/test/e2e/conversation-session/` The current code and fixture have passed the Docker mission's spec, not quoted `manual-review/pending`, does not inherit the historical results of the Legacy suit. I'll see the rules of access. [conversation-session-docker-automation-plan.md](./conversation-session-docker-automation-plan.md). Add a new official spec to the list of spec Docker replay:

```bash
E2E_SPEC=./test/e2e/conversation-session/<case>.test.ts \
  pnpm run test:e2e:container
```

After adoption, register with the access tool:

```bash
pnpm --filter @pixcode/desktop e2e:docker:admit -- \
  --spec ./test/e2e/conversation-session/<case>.test.ts \
  --verified \
  --artifact packages/desktop/.e2e-artifacts/<run-id> \
  --apply
```

`smoke.test.ts` The main interface of the interactive workspace will be further validated for renderer; If it fails, the normal desktop should be used. E2E Keep checking the questions and don't write the workground into the default business path.

The first run will download the Electron-specific Chromedriver and cache to Docker volume. Default Platform is `linux/amd64` Default cache name is `pixcode-desktop-e2e-driver-cache-linux-amd64`; The cache will be reused for subsequent operations. Where adjustments are needed, the following may be used:

```bash
DOCKER_PLATFORM=linux/amd64 \
DRIVER_CACHE_VOLUME=my-pixcode-e2e-driver-cache \
DRIVER_PREFETCH_TIMEOUT=600 \
pnpm run test:e2e:container
```

Default scripts are executed every time `docker build`, the e2e case that is added or modified will be copied into the mirror; Docker will be reused already by player Cache. If you confirm that the mirror contents are the same and you want to run the same case over and over again, skip the bild:

```bash
SKIP_IMAGE_BUILD=1 \
pnpm run test:e2e:container
```

Do not skip the bild if a new case is added, a test is changed, a business source code is changed or a dependent configuration is changed; Otherwise, the old mirror contents are running in the container.

If you need a fixed reporting directory, you can use:

```bash
PIXCODE_E2E_RUN_ID=my-regression-run \
E2E_ARTIFACT_DIR=/tmp/pixcode-e2e-report \
pnpm run test:e2e:container
```

DeepSeek program fixes the default for fixture replay without the need for real key:

```bash
E2E_SPEC=./test/e2e/infrastructure/smoke/upstream-provider.test.ts \
pnpm run test:e2e:container
```

We need to collect the truth. GLM Highspeed flow data is then visible to Capture mode and uploaded to key:

```bash
E2E_PROVIDER_HTTP_MODE=capture \
E2E_PROVIDER_PRESET=glmhighspeed \
GLM_HIGHSPEED_E2E_API_KEY=... \
E2E_SPEC=./test/e2e/infrastructure/smoke/upstream-provider.test.ts \
pnpm run test:e2e:container
```

## Technical boundary

- Mirror based on `node:24.14.0-bookworm` Preload. Electron/Chromium Needs under Linux GTK, X11, fonts, DBus and `xvfb` Dependence.
- Start script default use `linux/amd64` Let Electron, Chrome-for-Testing (a) The Chromedriver and the system dynamic link keep the same structure; On Apple Silicon, Docker Desktop is responsible for the entire container simulation.
- `packages/desktop/wdio.conf.ts` Only `PIXCODE_E2E_CONTAINER=1` , including: WDIO Xvfb retrys and Chromium test parameters.
- Container mode fixed WDIO Chromedriver Cache. `/workspace/.cache/wdio-browser-drivers`, start scripts to re-apply caches through Docker volume, avoiding relying on instant network downloads for each round of tests.
- This demo doesn't authenticate the phone. `/remote` It's... `web-remote-replayable` (b) Restoration of semantics; Long-range control links should continue to operate independently. web/mobile Come back.
