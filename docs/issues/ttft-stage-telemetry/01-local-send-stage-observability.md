# 01 — Regular sent TTFT Phase indicators and waterfall maps

**What to build:** The performance analyst is able to view the complete main stage from the click to the first valid output when the desktop local working area continues to be forward, idle and without having to retry. P50/P95 And the single-message falls. The text, reflection, and the tools are available on a first-come, first-served basis, and the first text is recorded separately. This ticket runs through real dispatch, cross-process association, phase collection, and eventually OTLP Export, Query and E2E, upon completion, independently demonstrated and accepted.

**Blocked by:** None — can start immediately.

**Status:** in-progress

**Parent:** [Desktop Local Message TTFT Phased telemetry](../../monitoring/ttft-stage-telemetry.md)

## Acceptance and inspection standards

- [x] Clears the support sample for this ticket: desktop local, continuous front desk, free dispatch, no retries. Clear classification and clearance of routes such as queues, immediate guidance, failure to cancel, which are not yet supported, without using output or missing data as a common successful sample; The complete diagnosis was completed by ticket 02.
- [x] Create a stable observation link after real click sending or enter submission through a closed door, running through Renderer, window Local Host, CLI I'm not sure if I'm going to be able to do this. (b) Sharing protocols are strictly typed and time-tested to maintain compatibility with old calls; Host does not add a second line of business, Main does not carry the task state.
- [x] The same sent observational connection can be located. command/input/query, turn and model requests; Output earlier than ACK Still correctly attributable, and legitimate disorder and repetition do not result in duplication TTFT Or repeat Metric. There is no line between independent sessions, workspaces and examples of processes.
- [x] Full record of six main stages: Renderer send preparation, command transmission and CLI Receive, wait for execution, execute and request preparation, model request, first output return. CLI The waiting for orders to be received cannot be missed; ACK The round-trip and implementation may be parallel and not cumulative.
- [x] Request to be prepared to be recorded as a complete main stage, internal HOOKS, Durable, Compressed and MCP The subdivisions of the subdivisions are carried out by ticket 02. This ticket 's main phase should not be time-consuming because the sub-phase has not been developed, nor should the internal compression model request be misconstrued as the primary output of the primary response.
- [x] The first output comes from the launch of the Renderer's actual content reception, which accepts non-empty text, thought or tool calls, recording first_output_kind; Empty block/start, the heartbeat, the status notification and the sideway telemetry notification do not trigger the head output. Old wheel and sub-task side effects do not capture the first response entered in this article.
- [x] First output arrives and the master is finished TTFT and enters the walk-out and does not wait for the whole wheel of the terminal; Continue to observe the first text lightly, late to the body and then to the other, without the text ending in independence, and follow-up errors do not reverse the results of the first output that has been established.
- [x] End-to-end with the same clock that initiates the Renderer, and single-tanger clocks inside the processes. (a) Cross-process error with measured results and implementable thresholds, with a short phase that distinguishes tens of milliseconds; Ineffective or unreliable spaces may not be disguised as valid values by force-zero.
- [x] Trace preserves the real phase of interval and causation, with the main phase being reconciled according to the actual time line; The overlaps are not duplicated, the gaps and non-attributions are visible, and the non-implementation phase is not zero. Model services internal networks, queues and reasoning do not divide without factual support.
- [x] The same phase of fact generation dedicated to Otil Metric and Trace, reused already OTLP Export facilities. Lord TTFT (a) One dispatch as a statistical unit; Model attempt or duplicate recording of the phase cannot magnify the message sample.
- [x] Configure a special millisecond Histogram sub-bin for a short period. Query shows the sample number and the accuracy of the sub-barrel and provides the total TTFT With main phases P50/P95. No fractions or totals may be added P95 Less model P95 The extrapolation phase.
- [x] Providing the basis ARMS Query and view panel configurations can be screened by stage, model/provider, application version and operating system using a controlled combination, and single-message waterfall maps can be viewed by linking ID. High-base message, Trade or Workspace identification does not enter Metric labels.
- [x] (a) The greyscale enabler of full chain of decision-making; Enable crowd boundaries TTFT It's not active. It's not old. CLI 10% Trace or Renderer independent sample. Do not start new collections when closing; Don't change old Agent Trace's paternity or sample range.
- [x] (a) Stage records, memory and export teams are included in the boundary; Export timeout, rejection or queue to unblock the user ' s dispatch and output, discarding and intercepting can be observed. Not reported on a single token network without the text, file content, original path, supporting or requesting Header/Body.
- [x] Desktop still goes desktop-continuous Remote working areas, mobile phones/Web, history hydration, replayable recovery and automatic tasks do not generate local users TTFT; Old business events, RUM TTFT The calibre and count of the funnels sent remained the same.
- [x] Write "real desktop coposer send boom final" OTLP The receiver decoded. E2E And then we'll get the link. Replay existing dialogue playbacks OTLP HTTP The receiver's organized. Check the end. Trace/Metric, and not just authenticate the internal function call.
- [x] E2E Cover text, reflection and tools first, empty start events, first text late, first output earlier ACK and the causes of the known delay injected into the main phase; The bottom test supplements only the hard-to-stabilise clock, de-regulating and agreed boundaries.
- [x] Validate with controlled samples ARMS (a) A demonstration of the basic fractional and single message correlations, and the preservation of real running or testing to export evidence; Platform acceptance and acceptance are recorded separately from local tests. 2026-09-15 Completed: new service entered, total P50/Phase P95 I don't know. `observation_id` hyphenation equals traceID, single 62 span six-stage and aligned to the root long reconciliation. See you at the evidence. [platform-evidence](../../monitoring/local-ttft-platform-evidence.json). Console interface waterfalls are still not confirmed.
- [ ] Complete Relevant E2E/Single measurements, type checks, Lints, architecture doors are closed, leaving a description of the stage contract, clock error, barrel and data volume ceiling. If small-scale pre-reconstruction is required, the existing act is completed and maintained before the connection, without a broader re-engineering task.

## Range handover

The main link agreement, connection, timing quality, export and final export testing capability forms a reusable boundary within this ticket.[Ticket 02](02-queued-retry-and-failure-diagnostics.md) The sub-preparation phase was carried out on the same contract, the re-teaming and abnormality scenes were supported and the complete diagnostic panels and greyscales were completed on-line.

Both of them together achieve the father. The narrow scene support for this ticket does not imply that the entire requirement has been completed, nor does it extend to desktop remote or cell phone remote control.

## Implementation and validation (2026-09-14)

Local realization and query configuration completed; Platform final acceptance, full volume CLI Validation is still incomplete and therefore maintained in-progress.

- [Phase contracts and queries](../../monitoring/local-ttft-queries.md),[Board Configuration](../../monitoring/dashboards/local-ttft.json),[Eventually. OTLP Evidence](../../monitoring/local-ttft-evidence.json).
- Real Desktop E2E 3/3 Adopt: text, reflection, tools first; (a) Start empty; Late to text; Content earlier than ACK; The command and model are known to attribute the delay. Lord TTFT 3 samples each with phase six Histogram, zoom in.
- Final run-time clock error upper bounds 3125 ms, less than the threshold of 10 ms. The three categories of normal text, reflection and tools are equal Quality = Complete; Do not mix loss of focus into successful samples.
- The root level full measure 1707 was adopted, Article 14991 was adopted, and 14 skipped; Root typecheck, typecheck E2E typecheck, lint and anarchitecure gate passed.
- CLI FullVitest: 442 files passed, 76 files failed; Article 5872 was adopted and article 187 failed. The default turbo entry is missing in this environment. I can't say. CLI Full adoption; Failures are not attributable individually. This is an impact-affected phase of the status scene. HEAD Again failed, having been reproduced through the isolation source code; Oversize single-run (2.91 seconds) has been affected by a 5-second test budget in full.
- Extra Disktop, full project tsc found existing rootDir/global (a) errors such as decalation; Add a new reporter to stand typecheck through.
- Current ARMS The Beijing project can be read-only. PixCode Trace/Metric, SLS SQL+PromQL query verified. The new service sample is still 0, no target configured on-board OTLP Writing endpoint/headers; No new sample inventory, actual waterfall jump and platform retention policy has been validated.
- The test is still valid. manual-review/pending Candidatures, not self-corrected or added to Docker suit; Not this time. Windows/Linux Live and mobile remote control. E2E Run the evidence.

## Platform acceptance (2026-09-15)

The last recorded "New service sample is 0" has been replaced: the access value is taken from the CI variable twice `conversation-session-ttft-stages` Samples (adopted by 3/3 each) written in Beijing ARMS And it's all available.

- Access point form: base `/apm/trace/opentelemetry` Consisting receiving `/v1/traces` and `/v1/metrics`(Equal 200), independent metric base is 404. Desktopmain does not require new metrics endpoint injection channels.
- No unit suffix for indicator names and a default name for the query contract is established; DELTA + `sum_over_time` The caliber is in order. Total P50 1500 ms, six stages P95 Complete, phase 18 = 3 sent x 6 (no attempt zooming).
- Single message waterfall: `observation_id` hyphenation equals traceID;62 spans, root 701.70ms in line with phase six and collection 701.69m, `unattributed_ms=0`,`clock_error_ms=5.02` They are within the scope of the contract.
- Details and aggregates are available at the end of run (first round of questions, upper boundary < 5s) and are not item-by-article.
- Not completed: Console interface waterfall visual confirmation, packaged translation into writing path, retention period and cost. CLI Quantification of pass-through items Windows/Linux The evidence on the ground remains as above.

I'll see you in detail.[Checklist](../../monitoring/local-ttft-rollout-checklist.md)and[Platform acceptance evidence](../../monitoring/local-ttft-platform-evidence.json).

## Standards

The remote sensing abnormal isolation, invalid metrics. URL The risk of failure to initiate has been repaired; Diagnosis recalls are also isolated. Metrics Independence Header/endpoint Access to established private capture and cleaning lists, without passing on documents.

## Spec

The late execution preparation of the boundary, missing identification of the complete tool, the rejection of the unknown turn ID completion, premature cleaning of the triminal, restoration of the misclassification of the sample and failure to mark the error were repaired. Execute single-telephone access times Raw Turner only for new TTFT Consumption, no extension of old state telemetry fact. Platforms and Full CLI Those that have not been completed are retained above.

- Additional coverage andit not passed: existing D19/I74/I75 (b) Obsolete decision-making documents for automated citation, statistics and generation; This is the current setting fixure metada for zero subject, special fixure check passed. Do not rewrite a statistical or decision-making document that is not relevant in this task.

(a) The correction of the work area isolation return has been repaired: clock-only Requests do not occupy the Host business query workspace binding and reject the session command query on the protocol level.
