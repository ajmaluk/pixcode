# Local TTFT Query and acceptance

Status: in-progress

[Father ' s contract](ttft-stage-telemetry.md) [Grafana board template](dashboards/local-ttft.json) [How do you read one, Trace?](local-ttft-trace-reading.md) [Checklist](local-ttft-rollout-checklist.md)

Local OTLP Data validation and ARMS Separate records of Platform acceptances. Beijing ARMS Query of existing projects pixcode-cli-agent / pixcode-desktop-renderer Trace and custom Metric. 2026-09-15 New service completed `pixcode-local-ttft` The platform's acceptance: Trace cross-checked with Metric's library, spectrometer queries, waterfall connections and diagnostic calibration.[Platform acceptance evidence](local-ttft-platform-evidence.json). Not completed: Console interface waterfall visual confirmation, packaged translation into writing path, 7 days Trace / 30 days Metric retention and actual cost.

## Access

Continue `OTEL_EXPORTER_OTLP_ENDPOINT` And each signal endpoint/headers; Do not place the written key on the board. Greyscale by existing clit configs `rendererActionTrace.localTtftEnabled` Boolean control, default false, old Trace enabled/sampleRatio Do Not Decide New TTFT Sampling. Apply local diagnostic settings `PIXCODE_LOCAL_TTFT_ENABLED=1`; Don't change old Renderer/Agent Trace sample.

Metric: `pixcode.local_ttft.duration`,`pixcode.local_ttft.stage.duration`,`pixcode.local_ttft.first_text.duration` It's all milliseconds. OTLP Use DELTA temporality. The main sample labels are provider, model, quarity, app_version, os; -Stage Histogram adds a fixed status. provider/model Maintain a maximum of 16 for each exporter, the rest of which is classified as other; Each infusion ceiling 256. High base figure only goes to Trace. The default experience panel selection Quality=complete. missing/clock_invalid A separate query is available and cannot be mixed into a full phase distribution. Quality semantics: clock_invalid only indicates detection of clock anomalies (negative compartments, hibernation, wall clock drifts over bounds); The lack or expiry of calibration results only in the absence of a process phase, recorded as missing, with the same process phase and total TTFT Still reliable.

ARMS Unlike the storage/polyming calibre of the dedicated Otel Histogram, the self-carried query formula cannot be transposed.[ARMS Indicator document](https://www.alibabacloud.com/help/en/arms/application-monitoring/developer-reference/application-monitoring-metrics)

## PromQL Template

Imports a panel to check the actual Otil Prometheus name on the target Prometheus data source. The Otel Metric map of a Beijing tenant does not add a unit suffix (e. g. unit=s) `pixcode.agent.step.duration` Map to `pixcode_agent_step_duration`), the template is used by default `pixcode_local_ttft_duration`.2026-09-15 has been checked with real new samples: the new indicator is also not suffixed and the default name is established; Passed when you changed the tenant or the Collator. `total_metric`/`stage_metric` Modifys the actual name.

```promql
histogram_quantile(0.50, sum by (le) (
  sum_over_time(pixcode_local_ttft_duration_bucket{quality="complete"}[5m])
))
histogram_quantile(0.95, sum by (le, stage) (
  sum_over_time(pixcode_local_ttft_stage_duration_bucket{quality="complete"}[5m])
))
sum by (stage) (
  sum_over_time(pixcode_local_ttft_stage_duration_count{quality="complete"}[1h])
)
```

This export output DELTA Histogram. Current ARMS The custom time series retains each reported interval value and has observed the same existing count sequence 2 1 1; The board will be used `sum_over_time` (c) A cumulative inter-territory sample. Don't treat these intervalent values as cumulative, Counter. rate/increase. If access to another collator that will be cumulative, it needs to be changed. rate/increase And re-approval.

SLS It's... SQL The entrance can execute the same PromQL:

```sql
* | select promql_query('histogram_quantile(0.95, sum by (le,stage) (sum_over_time(pixcode_local_ttft_stage_duration_bucket{quality="complete"}[5m])))') from metrics limit 20
```

Authenticated SQL+PromQL entrance can query existing `pixcode_agent_step_duration_bucket`; It's not the same as new. TTFT Entered.[SLS Syntax:](https://help.aliyun.com/en/sls/time-metric-data-query-and-analysis-syntax)

Total P95 For 0.50 on the first query read 0.95; Phase P50 Replace article 2 with 0.50. Each speciogram has the same range count. The Histogram fraction is a barrel plug-in value, the error is related to the length of the adjacent barrel, and the exact original sample fraction cannot be considered; Not to add. P95 Histogram P95.[Prometheus histogram_quantile](https://prometheus.io/docs/prometheus/latest/querying/functions/#histogram_quantile)

(ms): 1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10,000, 30,000, 60,000, 300,000, and +Inf. Invalid interval with mass tags, no zeros. `pixcode.local_ttft.records` Observation of start, first_output, first_text, no_text, excluded; `pixcode.local_ttft.dropped` Distinguishing between Renderer capacity, Main Que_Full, invalid, oversized, Trace_export.

## Single message waterfall

Field units, span naming and item reading[How do you read one, Trace?](local-ttft-trace-reading.md).

Trace service.name Yes. `pixcode-local-ttft`. Here. `observation_id` Accurate filtering is sent once; The value after removing the hyphen is the track ID. Root `local_ttft` It's... start/end Use the same Renderer single-tone clock. Six child spans are reserved for original spaces. ACK The delay was not commingled into the main phase. `command_id`/`input_id`/`query_id`, runtime `turn_id`,`product_turn_id`,`logical_call_id` and `request_id` Only for Trace Association; `cli_instance_id` Distinction process. `local_ttft.start`,`local_ttft.first_text` and `local_ttft.no_text` It's the same Trace's independent checkpoint without adding the main. TTFT Sample.

Clock calibration already passed RPC Back CLI Single-tone epoch time, given between the transport and the Renderer offset/error. Maximum permissible error 10 ms, valid 60 seconds; Sends no calibration, and clearly marks when expired or missing. Calibration, except for handshake. CLI (a) The inspection point or actual frame, which is redetected when the calibration has expired, ensures effective calibration before the first output is queued or slow to be sent; The same on-the-way detection is not repeated. Interval reconciliations are performed at the interval effective stage of the process and the missing phase is not disguised for execution. The model requests that only the entire boundary be retained, without speculation about the internal network of the service, the queue, and the reasoning split.

## Local recurrence

TTFT E2E .............................................................................................................. OTLP Receiver, listening loopback random ports, retaining up to 512 batches; Current worker App/Host/CLI The export was inherited from the local diagnostic switch, the receiver was shut down and the environment restored upon exit. Read the same address for example, without relying on pre-run fixed port services. Execute orders:

```sh
PIXCODE_E2E_MANUAL_REVIEW=1 \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-ttft-stages.json \
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/conversation-session/telemetry/conversation-session-ttft-stages.test.ts'
```

The manual diagnosis can still run alone. `node packages/desktop/scripts/ttft-otlp-receiver.mjs`, Default listening localhost:14318, and then the application settings for manual startup `PIXCODE_LOCAL_TTFT_ENABLED=1` and `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:14318`.

The candidate uses the example to authenticate Composer, claiming the last received protobuf Trace/Metric. The second scene is the only open transfer Seam injecting 250 ms with a delay of 7s ACK Delay; Model fixture in 250ms first thought, 8s first text, check root in ACK/terminal Prior arrival and known delay is the correct cause. Fault Seam E2E They are effective and do not produce false facts.

## Current Platform Positioning

- region:`cn-beijing`
- project:`arms-project-placeholder`
- Trace:`logstore-tracing`
- Metric:`metricstore-apm-metrics-custom`
- 2026-09-15 Completion of Platform Acceptance: New service `pixcode-local-ttft` Trace and Metric are already in the database and can be searched without unit suffix (the default name is set up here). DELTA + `sum_over_time` It's a set-up. `observation_id` hyphenation equals traceID, six stages of single dispatch and a consolidation of long reconciliations. I've been looking at it.[Platform acceptance evidence](local-ttft-platform-evidence.json) and deployment and remaining steps[Checklist](local-ttft-rollout-checklist.md). Console interface waterfalls are still untested for visual, retention and cost.
- [Real local exit evidence.](local-ttft-evidence.json) Keep 3 sent, 6 stage, 8 Histogram count/The sub-break estimate differs from the actual error.

## Ticket 02: Queue, prepare, retest and unaccepted

[Implementation and acceptance](../issues/ttft-stage-telemetry/02-queued-retry-and-failure-diagnostics.md). Continue with the same. `observation_id` and OTLP Exports; `command_id/input_id` Pointed to the original accepted input, queued editor/send-now Do not replace it with an operational command. Confirms that the re-testing of the bullet window will be tied to the rejected command, and maintains the first submission of the clock and observation ID. Direct classification immediately. `guided` No record of independence success TTFT.

### Statistical units

| Metric                                                | What does a sample mean?                                                                                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixcode.local_ttft.duration`                         | One successful first output, including queues and user confirmation waiting                                                                 |
| `pixcode.local_ttft.execution.duration`               | Implementation to the actual first output has started; Only if it is reliable to align across processes                                     |
| `pixcode.local_ttft.system.duration`                  | Same message. TTFT Less confirmed waiting, not subtracted from the fraction                                                                 |
| `pixcode.local_ttft.stage.duration`                   | (a) A main stage of successful input; Only one phase after full quality confirmation                                                        |
| `pixcode.local_ttft.preparation.duration`             | (a) The preparation/confirmation/retest waiting area before the first output is successfully entered; Separately count duplicated execution |
| `pixcode.local_ttft.stage.observation.duration`       | (a) A major stage has been completed without having to wait; Include final output-free input                                                |
| `pixcode.local_ttft.preparation.observation.duration` | One waiting area completed for preparation/confirmation/retest without waiting                                                              |
| `pixcode.local_ttft.attempt.duration`                 | The first physical output is the previous physical attempt, to fail, complete or the first output; role Distinction response/preparation    |
| `pixcode.local_ttft.no_output.wait`                   | Clear Before First Output failed/cancelled/rejected/interrupted Waiting Time                                                                |
| `pixcode.local_ttft.records`                          | (a) Life cycle records after a single detour; The total input count looks at kind=start, not all kind can be added as messages              |

`send_mode=idle|queued|guided`;`visibility=foreground|background|background_returned`. Default experience must add `visibility="foreground",quality="complete"`, the backstage, return to the front desk, unreliable clocks and missing stages are viewed separately from the diagnostic view. The label of the **observation series is the status of the observation at that stage** and does not represent the final continuation of the message at the front desk and cannot be used as a substitute for the default experience distribution. Lord TTFT (a) The first output is not duplicated or duplicated at a later stage; The later completed phase can move to the full phase distribution, and the Trade Checkpoint shows the updated quality.

Every speciogram shows the same filter/time window at the same time `_count`. Preparation zones and models Attempt is an inter-district observation unit that cannot be used as a user input or as a parallel segment that is time-consuming with the main stage wall clock. Currently, the number of tenants certified for 01 is still valid. DELTA Time-caliber use `sum_over_time`.

```promql
# Continuous foreground: compare total P95 and number of samples by idle/queued
histogram_quantile(0.95, sum by (le,send_mode) (sum_over_time(pixcode_local_ttft_duration_bucket{quality="complete",visibility="foreground"}[5m])))
sum by (send_mode) (sum_over_time(pixcode_local_ttft_duration_count{quality="complete",visibility="foreground"}[5m]))
# Prepare sub-stage P95 and number of intervals
histogram_quantile(0.95, sum by (le,stage) (sum_over_time(pixcode_local_ttft_preparation_duration_bucket{quality="complete",visibility="foreground"}[5m])))
sum by (stage) (sum_over_time(pixcode_local_ttft_preparation_duration_count{quality="complete",visibility="foreground"}[5m]))
# The results and times of attempt; only response, no mixing compact
sum by (outcome) (sum_over_time(pixcode_local_ttft_attempt_duration_count{role="response"}[1h]))
# Clarify the number of failures/cancellations/rejections/interruptions before the first output, and the proportion of all observed inputs
sum by (outcome) (sum_over_time(pixcode_local_ttft_records{kind="excluded",outcome=~"failed|cancelled|rejected|interrupted"}[1h]))
sum by (outcome) (sum_over_time(pixcode_local_ttft_records{kind="excluded",outcome=~"failed|cancelled|rejected|interrupted"}[1h])) / scalar(sum(sum_over_time(pixcode_local_ttft_records{kind="start"}[1h])))
```

The denominator contains uncollected input, and the breakout of the window causes inconsistencies in the start/end of the collection; The exact result of the same message should be calculated on the basis of the link of Trace to observation_id. You can't. `start - terminal` . The difference in the window is explained as the timeout rate.

### Waterfalls and unplugged

- `local_ttft.start` Issued upon submission; `local_ttft.checkpoint` When facts change, root can also be searched. `local_ttft.<main stage>`,`local_ttft.prepare.<substage>`,`local_ttft.attempt`,`local_ttft.retry_wait`,`local_ttft.user_confirmation` Use stable Span identity, only once for each completed area.
- `.started` It's the beginning of the phase. `detail_outcome=unclosed` Not a zero-hour success phase. Ending missing open spaces; Only. start/Part of the Trace may still be running or may have been lost.
- `unattributed_ms` (a) To export with its head all reliable and known areas within its borders** and compile** reconciliations; The parallel coverage is only once, the missing phase is not filled in and the difference is not attributed to the network or model. `missing_stages`,`truncated`,`clock_source`,`clock_error_ms` Helping to distinguish between missing, cut-off and alignment is unreliable.
- Five minutes of observation and clean-up will only be left when there's no definite result. `unclosed`; Clear runtime unavailable/Exit Record `interrupted`. I'll kill you, I promise you, I'll lose you, I'll never make you. terminal/Phase. Error or exit after headout does not reverse main TTFT.
- Unreceived queries need to link to start with click on observation_id in Trace first_output/(a) Clarifying the results; Root missing cannot be judged by a query window alone failed/timeout. If you have insufficient retention period or if the query window does not cover the first submission, you need to mark the break of the window separately.

### Clocks, resources and compatibility

Reader Click on the total clock and CLI Each stage is a single clock; Alignment remains RTT/2 10ms, calibration is valid for 60 seconds and after expiry is triggered by the inspection point/content frame. The cumulative difference between a single tone and a wall clock is over 100 ms and the sampling was found to be more than five seconds suspended, which would be unreliable; The phase of the same process, which had been reliably completed and exported, remains independently accessible. Reader State by Actual Window focus/blur/visibility Collections, up to 32 changes, still taking place in the back. The platform cannot accurately distinguish sleep from debugging when it is only timed out, and does not guess why.

(a) A maximum of 64 break-downs and 6 main stages per article; Renderer/CLI Up to 128 observations per person in transit, and an additional 128 completed facts retained by CLI for distribution on frame; 128 Renderer buffers, 32 per batch; Main lined 32 batches, 256 KiB batches, and network time exceeded 3 seconds. The export is heavy by observation: up to 1,024 observations, 512 de facto identities each, and is explicitly discarded outside the five-minute window, leaving the main sample to be regenerated after the end of the day. `dropped` Distinguishing queues, window/deweight, transmission timeout, cut-off, etc. (a) Not dependent on the old 10 per cent sample within the greyscale; These resources are still subject to loss of data and cannot be claimed to have been lost.

Each exporter has a maximum of 16 groups under control. provider/model, other; Every one Histogram/Counter The aggregate group ceiling is 256. 10 Histogram, 2 Counter, 15 visible barrels, +Inf, sum/count The theoretical ceiling of the estimates is approximately 46,592 series/same resource group; Check also for backend resource tag map and overflow series. Linked I. D. requestId, workspace, path and user do not enter indicator labels, and the actual sample base figure is shown in operational evidence. It's still gonna have to be here before we expand the greyscale. ARMS Verification of volume, cost and detail 7 days/aggregation 30 days retained.

Only locally desktop-continuous Exposure sub-notifications; remote identity, remoteSessionId and web-remote-replayable No local TTFT. The new field does not change the business command and content without a ttft context. CLI/Renderer (a) Strict telemetry, using the same package version; Old Business Events, RUM and Accepted input FIFO No change.

### Verify

Sets the sec and case-local fixture instead `conversation-session-ttft-diagnostics`; Use the same again `ttft-otlp-receiver.mjs`. Can not open message user-config Hook(300ms), HTTP 503's playback. HTTP400, queue/confirm/guide and real windows minimise/restore. The performance file in the run `ttft-diagnostics-performance.json`, which means only observations during the test, not as grey-closed/opened A/B Conclusions on expenditures. macOS Controlled process testing uses real SIGSTOP/SIGCONT/SIGKILL; Windows skips the signal test and has to supplement the evidence on the platform.

2026-09-15 Platform acceptance: `conversation-session-ttft-stages`(2 times, 3/3 each) `conversation-session-ttft-diagnostics` A total of 12 copies were sent to Beijing (adopted) ARMS And it's all available. `records` Press Kind All, `excluded` Distinction cancelled/failed/guided,`attempt` If you want to try again, you should try again with the first output by role+outcome. `no_output.wait` with 8 `preparation` There's a sample for the substage, and the default experience filters. `quality="complete",visibility="foreground"` returns rule 4, rule 1. Details and aggregations are available at the end of run (upper boundary < 5s). See all returns[Platform acceptance evidence](local-ttft-platform-evidence.json). Console interface waterfall visualization, retention and cost configuration are still not verified.
