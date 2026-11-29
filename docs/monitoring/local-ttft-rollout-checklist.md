# Local TTFT Online with ARMS Receipt and inspection list

Status: in-progress

[Father ' s contract](ttft-stage-telemetry.md) [Query and diagnostic contracts](local-ttft-queries.md) [The board template.](dashboards/local-ttft.json) [How do you read one, Trace?](local-ttft-trace-reading.md) [Platform acceptance evidence](local-ttft-platform-evidence.json) [Ticket 01](../issues/ttft-stage-telemetry/01-local-send-stage-observability.md) [Ticket 02](../issues/ttft-stage-telemetry/02-queued-retry-and-failure-diagnostics.md)

This paper covers only deployments after the site has been achieved: access to Beijing. ARMS, complete platform acceptance, ashscale, nuclear capacity and cost. The burial site contract itself is shown in the father ' s contract and the search is found in the search contract.

**2026-09-15: Phase 0 completed**, new service `pixcode-local-ttft` Trace with Metric in Beijing ARMS Available, fractional numbers, waterfall connections, tags and diagnostic calibrations are all checked. [local-ttft-platform-evidence.json](local-ttft-platform-evidence.json). Local OTLP See you at the evidence. [local-ttft-evidence.json](local-ttft-evidence.json),[local-ttft-diagnostics-evidence.json](local-ttft-diagnostics-evidence.json). Stage 1-3 is still not complete.

## Status

| The door.           | Status                                                                                                                                                                                                                                                            | Open by who?                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Writing Address     | Access points are validated for writing (the same base receipt tracks and metrics). Metrics reader for desktop plain does not create when there is no endpoint `packages/desktop/src/main/localTtftExporter.ts:46`) Packaged by build-up injection, untested path | Phase 1                                                                                                            |
| Greyscale Switches  | `rendererActionTrace.localTtftEnabled` default `packages/shared/src/rendererActionTrace.ts:21`)                                                                                                                                                                   | Stage 2: Service-end `/api/v1/client/configs` (a) Release; Unable to use environmental variables to keep them open |
| Platform acceptance | Completed: Query, waterfalls, labels, time-delay checks passed; Console interface visualization and retention period/cost not done                                                                                                                                | Phase 3                                                                                                            |

Grey-Switches and Old Renderer/Agent Trace. `enabled`,`sampleRatio` It's independent. It's open. TTFT Do not change the old Trace sample with paternity.

## Stage 0: Direct connection to real ARMS Complete platform acceptance (2026-09-15 completed)

Platform acceptance does not rely on CI and greyscale downtime; This dev direct connection removes the platform item of Ticket 01/02.

- [x] Remove Existing `pixcode-cli-agent` The logarithmic access value used (CI variable) `PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT` / `PIXCODE_PACKAGED_AGENT_OTEL_HEADERS`). Writes the key without viewing board or entering this repository document.
- [x] ** Confirms the endpoint yes OTLP base.** Actual based on `/apm/trace/opentelemetry`;`base + /v1/traces` and `base + /v1/metrics` Return 200, stand alone. `/apm/metric/opentelemetry/v1/metrics` It's 404 instead. The "base" part of the original concern, the trace, caused metrics to hit it to the ground. URL"Not valid, `packages/desktop/src/main/localTtftExporter.ts:31` . The spell is available.
- [x] Confirms that the backend same access point accepts metrics signatureal. ** Conclusion: acceptance**, hence no need to add independent metrics endpoint injections to desktopmain (white list) `packages/desktop/src/main/desktopRuntimeEnv.ts:216` It is good to keep the status quo.
- [x] Make controlled samples with real operations. I'm actually using two real ones. E2E(`conversation-session-ttft-stages` Run 2 times, 3/3 each pass; `conversation-session-ttft-diagnostics` 6/6 Adopted), 12 sent; Export in linear form only base endpoint, not set separately `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`. Transmitting 85 times all 200, no failure.
- [x] Trace Receiving and Inspection: `service.name = pixcode-local-ttft` Available (formerly 0); `observation_id` To hyphenate really equals traceID;(a) Sending 62 spans, root 701.70ms in line with six main stages and collection 701.69ms of reconciliations, `unattributed_ms=0` (a) To be certified; `local_ttft.checkpoint`,`.start`,`.first_text` It's the same as the root. `.started` Point record is 0.
- [x] Check the actual serial name of the indicator: ** No additional unit suffix** `pixcode_local_ttft_*` Default name established.
- [x] Chief Runner. P50/P95 Phase P95 Sub-phase of preparation P95 Complement `_count`, DELTA + `sum_over_time` The caliber is in order. The number of stage samples 18 = 3 sent x 6 is not amplified by attempt.
- [x] Diagnosis caliber (Ticket 02): `records` Click to click the whole (start 16 / first_output 12 / first_text 12 / excepted 4 / checkpoint 442); `excluded` Distinct between cancelled / failed / defined; `attempt` Distinguishing the failure from the initial output by role+outcome; `no_output.wait` Cancelled with failed; `preparation` Overwrite contact /books / policy / mcp / tables / request_assembly / user_conformation / retry_wait.
- [x] The label is the controlled low base number (app_version, os, provider, model, quarity, send_mode, visibility, stage, roll, uncome, kind) and no association ID leaks into the indicator label was found.
- [x] Recording the visible time lag: the second run starts the round of inquiry at the end, and Trade and Metric is hit by the first round of inquiry (upside < 5s). It's the upper bounds of the "end-of-the-art" and not the exacts of the article.
- [x] Write the results back to the Platform Acceptance Item for Ticket 01 and Ticket 02, and local tests are recorded separately from Platform Acceptance.
- [ ] ** Not yet done**: in ARMS/Trace The Explorer console interface provides visual confirmation of waterfall rendering and jump. This is all read-only. API Check data integrity and interface confirm the need for access to the console.

Details of acceptance and return values for all queries are available [local-ttft-platform-evidence.json](local-ttft-platform-evidence.json).

Side effects: This time write a controlled sample to the production telemetry chamber 12 times, by which `provider="e2e-deepseek"`,`model="deepseek-v4-flash"` Identification excludes that the two labels do not appear in real user samples.

## Stage 1: Write configuration on the wrapping table

The CI variable permissions (publication/CI owner) are required.

- [ ] Confirms that the CI variable is available for the target construction. `resolveBuildPackagedAgentTelemetryEnv`(`packages/desktop/tsup.config.ts:84`) Requires an endpoint pair with the headers, production must HTTPS, release branch/tag missing directly makes construction fail. Desktopmain automatically gets metrics exports when the variable is in place,** no new build configuration is required.**
- [ ] Give me one. dev/preview Package, start validation once from the Finder/ Start menu. The installation package started without a shell environment variable, history Agent So it fell silently into Noop, for comment. `packages/desktop/src/main/desktopRuntimeEnv.ts:213`. This is the only writing path that is not covered by phase 0: Stage 0 is run-time env injection.
- [x] ~ If phase 0 finds that metrics needs an independent access point, finish the injection channel changes and pack. ~ Stage 0 has confirmed the same base receipt metrics without change.

## Phase 2: Greyscale

- [ ] Service `GET /api/v1/client/configs` Back `data.configs.rendererActionTrace.localTtftEnabled = true`"I'll figure it out." `packages/desktop/src/main/rendererActionTraceRollout.ts:53`). Request to carry `app_version` and `platform`, by version/platform circle.
- [ ] Start with the small crowd. Within the greyscale is full mass collection, non-active sampling, first by stage 3 observation and then by extension.
- [ ] Internal authentication use `PIXCODE_LOCAL_TTFT_ENABLED=1` Single-powered (`packages/desktop/src/main/rendererActionTraceIpc.ts:123`) do not move the online configuration.
- [ ] Confirming old operations after greyscale RUM TTFT There was no change in the caliber of the count with which the funnel was sent.

## Phase 3: Capacity, costs and retention period

All of this needs to be done before we expand the threshold before the greyscale. ARMS Checks that the estimate in the document is not a substitute.

- [ ] Serial quantity: 10 Histogram + 2 Counter, 15 Visible drums + `+Inf` + sum/count, theoretical upper limit of approximately 46,592 series/same group. Checks also for backend resource label mapping and whether overflow sequences are generated.
- [ ] cardinality uncapped: ceiling per institution 256, provider/model Up to 16 groups (`packages/desktop/src/main/localTtftExporter.ts:71`). At the top of the ceiling, you'll be in. `other` is equal to the loss of the distinction.
- [ ] `pixcode.local_ttft.dropped` On-line 0; Non-0 indicates that the queue or capacity boundary needs to be adjusted, distinguishing between line full, weightless, transmission time-out and cut-off on a given.
- [ ] The retention period has reached the target: 7 days, 30 days, and the actual cost estimates are given. This item was marked in the father ' s contract as the deployment condition to be verified.

## Stage 4: Watch the landing.

- [ ] Import [dashboards/local-ttft.json](dashboards/local-ttft.json), replace the true indicator name with phase 0 verified `total_metric` / `stage_metric` variable.
- [ ] Default experience view belt `quality="complete"` and `visibility="foreground"`;`missing`,`clock_invalid` Only in diagnostic view with the observation series. The label of the observation series is the stage of observation of the state at that time, which does not mean that the message eventually continues at the front desk and is mixed into the default distribution of contamination.
- [ ] Filtered with time window for each fractional chart `_count`. Does not add P95 It doesn't have to be. P95 Less model P95 The extrapolation phase.

## Local Recovering Entry

Not real. ARMS The local exit check is out. [Query local recurrence of contracts](local-ttft-queries.md#local-recurrence)\_Other Organizer `packages/desktop/scripts/ttft-otlp-receiver.mjs`(Audience only) localhost:14318 Run again. `conversation-session-ttft-stages` / `conversation-session-ttft-diagnostics` Two candidates. This path only proves the end. OTLP The export contract does not constitute a platform acceptance.

## Not included in this list

- Desktop Remote Workspace, Cell Phone and Web Remotely Controld TTFT Collection (father contract Out of Spope).
- Ticket 01 Record CLI Full measurement of failed entries (442 files passed/ 76 failed, failure failed without itemization, impacting the gateway stale scene is starting HEAD I'm not sure I'm going to make it. There is no impediment to receiving and inspection of the platform, but a separate statement is required before the overall completion.
- Windows / Linux Remote Control E2E Run the evidence.
