# Desktop E2E Reporting

Desktopend E2E Default will write the test report to `packages/desktop/.e2e-artifacts/<run-id>/`. This catalogue is only for testing products. It's in. `.gitignore`.

## Run

Operating:

```bash
PIXCODE_E2E_SPEC=./test/e2e/infrastructure/smoke/e2ecase-regression.test.ts pnpm --filter @pixcode/desktop test:e2e
```

Container running:

```bash
pnpm run test:e2e:container
```

Available environment variables:

- `PIXCODE_E2E_RUN_ID`: maintain the name of the current report directory
- `PIXCODE_E2E_ARTIFACT_DIR`: Specify the report output directory
- `PIXCODE_E2E_REPORT_VIEWER_BASE_URL`: Generate `files.viewerUrl` The Vite viewer address to use, default `http://127.0.0.1:4173/`
- `PIXCODE_E2E_PERF_SAMPLE_INTERVAL_MS`: Electron process sampling interval, default 3000 ms
- `PERF_SAMPLE_INTERVAL_SECONDS`: Containers `docker stats` Sample interval, default 3s
- `PIXCODE_E2E_COVERAGE=1`: enabled renderer /main / host / CLI QuadRun Field Source Coverage

Electron process sample passed WDIO Electron session call `app.getAppMetrics()`, so the sample window starts after session ready; The packaging sample is activated by an outer Docker script that covers the mirror operation and test start-up phase. If you need to use the same sample rhythm in both curves, you can set it at the same time `PIXCODE_E2E_PERF_SAMPLE_INTERVAL_MS=1000` and `PERF_SAMPLE_INTERVAL_SECONDS=1`. A very short case may create only a start/terminator point, which results in a continuous trend over a long period of time.

## Products

- `manifest.json`: operating environment, spec, sampling interval
- `test-results.ndjson`: Headings, status, time-consuming and error-specific summaries. `status` Each line must be written. Take the value. `passed` / `failed` / `skipped`(Mocha `pending` It's also skipping. WDIO Nine. `afterTest` Yeah. `this.skip()` Just give. `skipped=true`,`passed=false` No, I'm not. `status`by `resolveWdioTestStatus` Harmonization of conversions; Downstream (`summary.json` It's... `tests.results`, test pool) `status` You can't just read it. `passed`, otherwise the platform will fail on another platform. Skipped Case `errorCategory`, and do not keep the scene of failure (video, log increment, `case.json`)
- `summary.json`: machine-readable summary of the report
- `summary.md`: manual readable summary of the report
- `workers.ndjson`: complete the worker level environmental register cid/spec; If the quantity is less `before-session`, indicating that the pre-service failed before registration
- `lifecycle-events.ndjson`: prepare/worker/session/hook/complete Time-consuming; Failures must be recorded at the same time `status=failed` Summary with Error
- `perf/process-samples-*.ndjson`\_Other Organiser `app.getAppMetrics()` Collectmain / renderer / GPU / utility process CPU & Memory
- `perf/container-samples.ndjson`: Passed in container mode `docker stats` Collection CPU, memory, network, IO, block IO and PID Number
- `coverage/ui-renderer-istanbul-raw.json`:`PIXCODE_E2E_COVERAGE=1` From Renderer `globalThis.__coverage__` The original Istanbul coverage data collected
- `coverage/ui-renderer-summary.json` / `coverage/ui-renderer-summary.md` Summary of renderer UI source-level coverage
- `coverage/ui-renderer-html/index.html`: Istanbul HTML Coverage report, with access to total coverage, document-by-document coverage and hit-and-run status
- `coverage/lcov.info`: LCOV Coverage report for CI or other coverage tool consumption
- `coverage/coverage-final.json` / `coverage/coverage-summary.json`: Istanbul JSON Coverage data
- `coverage/summary.json`: Four running fields totals, numbers of Raws, number of source files and completeness
- `coverage/{main,host,cli}/`\_Other Organiser Node/Electron Run Field JSON, LCOV and HTML Report
- `coverage/heatmap/index.html`: renderer / main / host / CLI Four Layers Performing Heat Charts
- `coverage/heatmap/data.json`: file-by-file function data used for subsequent trends or case dimensions analysis

## HTML Report

HTML The reporting boundary is "Read." `summary.json` Render View, do not read directly WDIO Runtime or business code. Report, viewer. Yes. `packages/e2e-report` Vite application in, chart used Chart.js; Desktop E2E Runner is responsible only for bringing in the sum of the sum of the sum of the sum.

Start viewer:

```bash
pnpm dev:e2e-report
```

E2E I don't know. `summary.md` and `summary.json` It's... `files.viewerUrl` I'll give you the tape. `summary` A visited address for parameters, e.g.:

```text
http://127.0.0.1:4173/?summary=%2F%40fs%2FUsers%2Fdev%2Fworkspace%2Fz-code%2Fpackages%2Fdesktop%2F.e2e-artifacts%2F...%2Fsummary.json
```

Page contains:

- Run state, time-consuming, test pass rate and key resource indicators
- CPU Trends: packagings CPU ..and..of..of..of..and..of..of..of..of..of..of..of..of...................................................................................................... CPU Dimension superimpose presentation
- Memoory Trends: container memory and Electron product type memoory dimensions supersemble
- Case detail, spec, environment and artifact path
- `PIXCODE_E2E_COVERAGE=1` Shows the overview, file-by-file summary and Istanbul of renderer UI coverage HTML / LCOV / JSON Access.

## Boundary

Currently landed are reporting skeletons, case results, container-level resource sampling, Electron process level CPU / Memory sampling, and optional four-run field coverage sampling. They're all hanging on. E2E The business start-up link of the normal desktop version is not changed in the unique construction of the harness and coverage.

`summary.json` and global processes/HOME Cleaning still by WDIO `onComplete` Authority silence. The last worker ends with a runner holding a reference short term fund until `onComplete` Start; So Node cannot quit silently before promise execution. Normal `onComplete` Will disarm the guard and write to Summary; The timeout is only used as a base for infrastructure failure, but it has to be available first. NDJSON Write failed summary, and then quit non-zero, cannot consider empty run without summary as a success.

Render UI coverage is closed by default, only visible settings `PIXCODE_E2E_COVERAGE=1` Enables:

```bash
PIXCODE_E2E_COVERAGE=1 pnpm --filter @pixcode/desktop test:e2e -- --spec ./test/e2e/conversation-session/execution/conversation-session-running-actions.test.ts
```

We need to put the formal, `manual-review` When a four-area report is produced and completed at a time, the warehouse entrance is used:

```bash
pnpm test:e2e:all:coverage
```

The entrance will be set at the same time. `PIXCODE_E2E_COVERAGE=1` and `PIXCODE_E2E_MANUAL_REVIEW=1`. Each workingr separates itself from the specs projecter: formal case with existing case-local Pinging case for fixture; missing sending case and `upstream-provider.test.ts` Use Capture. The single workingr does not allow the mix of two modes. Independent real-life scenario is only configured simultaneously `E2E_PROVIDER_BASE_URL` And the truth. `E2E_PROVIDER_API_KEY`(Non-replay placeholder) Otherwise, the entrance will accurately exclude the external smoke and print the reasons, avoiding the false return of the missing key 401 as a product. SSH Include environment on a full-time basis SSH case; Excludes only in the event of environmental incoherence SSH Case and continue to be fully implemented in the remaining areas.

{\bord0\shad0\alphaH3D}Renderer coverage in `PIXCODE_E2E_COVERAGE=1` , and then inserts the construction phase by Vite. E2E At the end, reporter through WebdriverIO `browser.getPuppeteer()` Connect real renderer target, from the page `globalThis.__coverage__` Read counter, generate the Istanbul standard report.

Coverage plug must occur at the source level `pre` Transform Phase, Direct to Original `.ts` / `.tsx` AST Generates the Istanbul counter. Don't change it back. post-transform Common Vite Istanbul plugins; That type of plugin depends on Vite/React/esbuild Merges the backsource source position of the sourcemap, which is confirmed to map the generated JS overwrite to `import`,`interface` Waiting for non-runtime code lines, resulting in line-by-line HTML And the total coverage caliber is contaminated.

The current source range for UI coverage is:

- `packages/ui/src`
- `packages/desktop/src/renderer`

E2E Summary and e2e-report The viewer displays only the coverage overview, the file-by-file summary and the access point; A professional view by row/not missed `coverage/ui-renderer-html/index.html` Yes. This layer can be avoided. E2E Run report duplicate complete coverage UI and allow CI to upload directly LCOV Or Istanbul HTML.

## Cross-process source coverage contract

`PIXCODE_E2E_COVERAGE=1` We must collect the same data. E2E 4 of the run-off fields with separate reports:

- `renderer`:`packages/ui/src` and `packages/desktop/src/renderer` The Istanbul source coverage.
- `main`: Electronmain and its one-source coverage packaged in main graph.
- `host`: Electron utility host and its one-source coverage packaged into host graph.
- `cli`: Desktop started pixcode-cli `app-server` And their packing. CLI The one-source coverage of graph.

The coverage data links are as follows:

```text
WDIO worker/session
  |-- renderer globalThis.__coverage__ ----------> raw/renderer/<worker>.json
  |-- Electron main NODE_V8_COVERAGE + flush ----> raw/main/<pid>.json
  |-- utility host NODE_V8_COVERAGE + flush ----> raw/host/<pid>.json
  `-- CLI app-server NODE_V8_COVERAGE ------------> raw/cli/<pid>.json
                                                      |
                                                      v
                                    source map remap + repo-relative normalize
                                                      |
                       renderer/main/host/cli standalone Istanbul standard report
```

Collection and aggregation must meet the following rules:

1. workingr, session and PID Only independent Raw files can be written; Disables overwrites other workker data in the same run.
2. The unit can only be executed after all worker exits. Renderer uses Istanbul cover level map union; Node/Electron Field uses V8 Raw UNion and is then mapd back to source code by c8. Each workingr exits to trim the field of Node Raw in situ and press canonical bookle URL Only one copy is left. When there are more than one lazy chunk in the same running domain, each different budle must still keep a map, and the only image of the chunk can not be deleted on the ground that the domain already has a map.
3. coverage dedicated construction must keep external source Map without compression CLI bundle; These Maps exist only. E2E build/cache/artifact, do not enter the release package.
4. Electron Main. E2E The exit route will end up killing the process, so it must be called before the killing. `node:v8.takeCoverage()`; Most of it is complete in resource release. `process.exit` Formerly Flush. CLI Coverage mode first through stdin EOF Request app-server Regular exit and use of longer waiting windows than release packages; Overtime. SIGTERM / `process.exit` The path must also be active flush and leave a V8 backstage writing window before the visible exit. CLI (a) Coverage preload to write before one of the buddles executes readies marker: there is a marker but there is no raw to collect missing; No early exit process without marker has not yet executed the one-party entry code, press pre-entry Zero counts separately and does not misstate it as incomplete.
5. The report only counts the items of source Map that can be attributed to the warehouse's one-party code, excluding `node_modules`, test, fixure, declaration document and third party/generated product. Main / host map to TypeScript source; CLI Internal workspace package is currently unpublished second-stage source, so these packpages will be used to create the CLI It's available at the bookle Map. `dist/*.js` As the most fine particle size source, CLI The original source code is still mapd by itself and by shared package. Following the completion of the internal package process should be confined directly to TypeScript, without changing the raw collection contract.
6. The four-tier percentage must be shown independently and cannot be added directly to the different fields of operation as a total percentage. Shared source code allows the presence in multiple fields.
7. This coverage status must be `incomplete`, the remaining data should not be used to impersonate the full coverage.

The following standard products are exported from each operational domain:

- `coverage/<domain>/coverage-final.json`
- `coverage/<domain>/coverage-summary.json`
- `coverage/<domain>/lcov.info`
- `coverage/<domain>/index.html`

## Function executes heat mapping contract

The percentage of coverage replies " Whether or not to execute ", the function heat chart answers " Where the execution is concentrated ". Thermal maps only consume the four layers that have been generated. `coverage-final.json`, can't restart the application or change it. E2E Case's run semantics.

```text
renderer coverage-final.json ----\
main coverage-final.json ---------+--> File-by-file function hit aggregation --> Full tiling --> coverage/heatmap/
host coverage-final.json ---------+
cli coverage-final.json ----------/
```

Thermal maps shall meet the following calibres:

1. All source file nodes of the same running field must be spread in one canvas, and a file can only be represented by a file. The directory exists only as part of the file path, inhibiting aggregation to the file file and requiring users to click the directory layer by layer to make the hotspot more hot.
2. All files tile have to be equal in width, and the area is not coded for any indicator; Only the brightness indicates the heat of the function in the file, and the brighter means the more frequent the execution. All files file file file using the same ruler in the running field and cannot be reunified by local directories.
3. Default colour indicator is the total number of hits in a file, first used `log1p` The number of digit scales is then compared to the results of the sub-totalization, avoiding millions less heat points that compress the remaining documents into the same dark colour and avoiding all non-zero documents that look as bright as they appear. The report also allows for switching to an "average hit per function" to reduce the size effect of large documents by natural adding more times.
4. Unhit documents use separate zero-hit colours and cannot be confused with low-frequency but hit codes. Colours must be displayed in addition to the exact number, number and coverage of the function, and cannot be based solely on visual brightness.
5. renderer / main / host / CLI It is necessary to switch to and merge the colours independently, and to prohibit the consolidation of calls across the operational domain. Shared source code can be found in multiple fields.
6. tile's cover, keyboard focus, or click to update the selected details only, without changing the canvas level. Details contain at least the path, the total number of hits of the function, the number of functional overlays, and the most thermal functions and their source line.
7. Thermal means this package. E2E The cumulative operational strength of the unit varies from the functional coverage to the maximum. High heat may come only from individual case cycles; Low heat may also have proven critical state. The number of case and the number of each case that hits this function should be shown together when splitting the split by case after that. P50/P95/Maximum number of calls.
8. The report must contain a static file without relying on a remote end CDN or run a viewer service to open directly from the machine or CI artifact.

level `coverage/summary.json` Records the number of totals, raw files, the number of source files and the completeness of the collection. CLI Also exited from runtime log Agent PID Inverse readiness/raw PID; Any one of them who has entered the entrance to one party CLI Recording of process when process is missing `missingRawProcessCount` Mark the field as incomplete, and record early exit before entrance `preEntryProcessCount`. Coverage is used only as a diagnostic and trend indicator in the first phase, with no pass rate threshold; The function status combination is still validated with case datalog, chargeable matrix and case setup/action/assertion Yes.
