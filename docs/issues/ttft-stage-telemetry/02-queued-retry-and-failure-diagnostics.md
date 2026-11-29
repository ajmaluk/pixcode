# 02 — Queued, retried and abnormally sent stage attribution

**What to build:** On the path to the complete chain of observations, which is routinely sent, performance analysts are able to explain the real slow news: initiate the sub-phase of request preparation, distinguish between queues, retests, user confirmations, failure cancellations and back- and back-office effects, check the missing messages and data quality, and ARMS , the distribution of the scenes, the proportion of the results, and the analysis of the waterfalls.

**Blocked by:** [01 — Regular sent TTFT Phase indicators and waterfall maps](01-local-send-stage-observability.md). Its stable connection, time contract, export schema and ultimately OTLP Test the receiver is the real prefix for this ticket; It must start after 01 is completed.

**Status:** in-progress

**Parent:** [Desktop Local Message TTFT Phased telemetry](../../monitoring/ttft-stage-telemetry.md)

## Acceptance and inspection standards

- [x] Continues the watch and export contract for ticket 01, and complex scenes are sent out, CLI Authoritative life cycle, content return and ultimate OTLP Data; Do not create another queue, associated primary key or parallel exporter to circumvent existing borders.
- [x] The first output actually occurs before the start of the output, the books, the context is loaded, lasting, compressed, MCP/Tool preparation and request assembly, with time-consuming distribution of sub-phases and waterfall details. The parallel, repetitive and unexecuted sub-phases are presented in real terms, and the sum of the sub-phases is not used as the main stage wall clock.
- [x] (a) The correct distinction between the call for a preparatory model, such as internal compression, and the call for a model that produces a user ' s first response; Prepares to keep the true order when staggered with the retry, without recording the first contents of the internal model as the user's first output.
- [x] Queue to send correct and follow the original sending association, queue edit and send-now Operation does not replace the original input attribution. Shows the totals in line. TTFT, waiting in queues and starting with the first output, free and queued messages can be counted independently.
- [x] (a) Second confirmation of the continued use of the initial submission starting point and no repetition of sending records; The user waits to be individually marked in the bullet window so that the pure system processing analysis can remove the part. Direct input records immediately to send results or separate categories, without taking over other inputs or outputs, without mixing into normal TTFT Bits.
- [x] When the model fails to try again, physics attempt and retry waiting to be linked to the same dispatch, each time requestId Change does not reset the main starting point. Multiple attempts produce only one master TTFT, the follow-up tool cycle requests that users do not mix the first time to respond to statistics.
- [x] (a) The failure, rejection, cancellation or interruption before the initial output is clearly stated, the results are recorded, the length of time that has been awaited and the stage that has been completed; Quantity and percentage by type. No-out samples are not distributed in 0 or -1 to a successful time-consuming distribution; Failed after headout does not reverse main TTFT.
- [x] The step-by-step submission of the check points at the beginning of the dispatch and at the completion of the phase allows for the export phase to be searched when the root record is not yet available. Do not rely on the entire root for the end of the span to leave the first record, do not send the check point.
- [x] Only the records at the beginning or part of the period are shown as unaccepted, may still be in force or have been interrupted; Failure or timeout cannot be judged when there is no clear evidence beyond the query window. The process is not a lost promise, nor does it repair the missing phase.
- [x] The final and stage disordered, duplicated transmissions, and late legal facts are combined under stable identity and do not duplicate the Metric sample. Tests of multi-session, multi-window, workspace and process examples have proved that the old wheel is not wrongly tied, other inputs or side-tape outputs.
- [x] (a) Continue collecting after reaching the backstage, changing the state of necessity during storage, and accurately distinguishing between the continuous front and the intermediate backstage; The default experience query only uses continuous front-office and time-based reliable samples, and the diagnostic query is available for full view.
- [x] Machine hibernation, pause, clock jump or cross-process alignment over time will mark data quality without creating negative time consumption or force zero. The remaining reliable phase of the same process can be retained independently, and unreliable cross-process samples do not fit into the precise phase distribution.
- [x] The waterfall map presents parallel, missing, cut-off and non-results zones. Reconciliation between real areas and total time cannot be imposed as a model or a network.
- [x] Expands the Query and Viewer for ticket 01 to provide a view of the sub-preparation, idle/queuing, front- and back-stage, re-test results, no-head output, unreceived and quality classification. The fractions show the number of samples at the same time and the statistical units for cumulative, stage and attempt observations are clear.
- [x] (b) The level of detail and statistics of the greyscale active population is maintained in full, and the back, back and out-of-the-table paths are not accidentally discarded by the old sample configuration; Validates the label combinations and numbers of pairs, and messages, Trace, workspaces or user connections do not enter the indicator labels.
- [x] Real Desktop E2E Cover queues and shifts, double confirmations, immediate guidance to quarantine, retest headout, aborted, delay in preparation sub-phases and return from backstage OTLP Data validation attribution; Relay receivers and models with re-use 01 and no separate floor-by-floor test dedicated business interfaces.
- [x] (a) The use of appropriate process integration or bottom controlled tests to cover exit, force killing, missing end-state, repeat disorder, parallel space and alignment error; Distinguishing between real running evidence and simulation results, does not describe mock success as real machine validation.
- [x] Validates that when the time is exceeded, lined up, discarded and cut off, business continues and resources are available; Extensions do not change old business/RUM Counting does not affect business behaviour from remote, mobile or replayable.
- [ ] Complete a real desktop operation to take evidence, align the submission, actual content reception, phase recording and final export, and measure the delay of the message, the main thread load, memory, event volume and label base. Core Authentication Overwrite macOS, Windows, Linux, uncompleted platform validates to explicitly retain to-do.
- [x] Yes. ARMS Verifys full fractional query, message correlation, waterfall display and data availability time delay. 2026-09-15 Completed API Side verification: default experience fraction, preparatory sub-phase P95,`records`/`excluded`/`attempt`/`no_output.wait` All available, detail and aggregation are available at the end of run (upper boundary < 5s). Console interface waterfalls confirmed that they were not done. See the following section.
- [ ] Reconciliation of actual ARMS Permissions, capacity, costs and retention configuration, detailed target 7 days, aggregate at least 30 days; Existing configurations to meet the target are followed. Keep unfinished items when verification is not completed and expand without permission to full user access.
- [ ] Adoption of relevant E2E/Single-scale, type check, Lint and architecture doors are closed to complete the ticket phase and query user instructions. The results of local tests, platform validation and online conditions are specified against the parent spec acceptance matrix.

## Boundary completed

After this ticket is finished, two tickets will jointly overwrite the parent's spec local desktop range. Desktop remote, mobile/Web TTFT, internal stages of model services, time-consuming react screens and new diagnostic pages within the product continue to be out of range; There are no delivery gaps that rely on the third "wire" or "test" ticket for use.

If the Platform ' s mandate, retention strategy or cross-platform validation cannot be completed at this time, the unchecked acceptances and the specific reasons should be left in this document. The "achievement code has been completed" shall not be directly equated with "all acceptance and inspection conditions have been met".

## Implementation contracts (2026-09-14)

Users have allowed the existing realization based on 01 to continue; 01 Platform acceptance and inspection CLI Failures are not considered completed.

- Test boundary following acceptance criteria: Real Composer CLI ♪ The actual content ♪ ♪ The ultimate ♪ OTLP; Controlled Test Overwrite recorder/observer/exporter The public interface. Only the single measurement of the impact is run.
- Renderer is the only person who clicks the clock, confirms the waiting, back and forth history and first content; CLI Recorder Only Subscriptions command/input Implementation facts, no business queues. Queue Edit and send-now Do not replace observation ID.
- V4 on existing stdio/service The link adds a strict schema stage notification, only as a check point, and never triggers the head output. The actual initial output is still determined by the continuous frame of contents. Remote education and replayable local TTFT; Do Not Modify owner/lease/queue Behavior.
- Core releases real space via optional input level pre-observation interfaces of caps; No subscriptions are scheduled. Repeats/parallel to use an independent stage ID, with internal model calls separated from Main attempt, and stops preparation for collection after the first output.
- (b) The use of stable identity for root, main phase, preparation areas, attempt and front and back stage changes; Checkpoints and legal lateness can be filled. Trace/Phase statistics, but not repeat TTFT. Successfully exported before finality; Unknown disappearance/observation timeout is not completed and does not pass timeout.
- The export is kept in line and in motion. Independent generation at completion stage Trace/Metric, the root is open. Phases and collections are used for time reconciliations, missing/overlapping/cut-off/ clock abnormally visible markers.

```mermaid
sequenceDiagram
  participant R as Renderer observer
  participant C as CLI CommandInbox / recorder
  participant P as Core / Model
  participant O as existing OTLP exporter
  R->>O: start checkpoint
  R->>R: Optional confirmation wait (original starting point)
  R->>C: original command/input + observationId
  C->>P: FIFO execution
  P-->>C: preparation interval / attempt / retry / clear final state
  C-->>R: Bounded stage notification (not recognized as output)
  R->>O: Completion phase checkpoint
  P-->>R: the actual continuous content of the original turn
  R->>O: A copy of the main TTFT; the first text can be added later
```

ARMS Writing/authorization/retention/cost, Windows/Linux Both the live machine and the extended greyscale are independently retained for acceptance and cannot be replaced by local receiver.

## Implementation and validation (2026-09-14)

Local realization complete, remaining **in-progress**: for item 19 Windows/Linux The existing CLIs for live machines, 20-21 for platform acceptance and 22 failed to meet the full completion conditions. The selection of the first 18 items represents the completion of the local code and the corresponding automated/data contract and cannot be presented as the ARMS platform for acceptance and inspection.

- [Queries/statistical units/resource contracts](../../monitoring/local-ttft-queries.md),[The board template.](../../monitoring/dashboards/local-ttft.json),[This real desktop exit and performance evidence](../../monitoring/local-ttft-diagnostics-evidence.json).
- TTFT02 Real Desktop E2E **6/6**: Queue to return with backstage, cancel, 503 retries, 400 failed, guiide quarantine, double confirmation and send-now; True 300ms Hook, first submitted until confirmation of end of approximately 409.6m user waiting, root issue Id points to actual success attempt.
- Eventually. OTLP ** 6 successful root/6 total Histogram samples/36 main stage samples**, 8 first-out pre-physical attept observations; 532 Span identities are all unique, with the largest factual error **3.379ms**, 6 successful root mass equals complete. Indicator labels are not news, workspace, user or request-related ID.
- 01 Compatible returns to real desktop **3/3**: text/thinking/tools first, empty start, first output ahead of ACK, late to text and six-stage reconciliations are passed. Two examples continue to be used in manual-review/pending, no official/Docker suit promotion.
- (a) Single measurement of the root level of impact: the first 19 documents, article 393, were adopted; The rest of the run is related only. observer/transport/exporter And add a new border, not full run. The final orientation range includes anomalous isolation of the original export, cross-workspace unaviilable, new attempt identity, first session binding isolation, multiple window/cLI isolation and late to full quality.
- CLI Initial 7 Document affected scope: 122 adopted, 1 failed. The only failure is `v4-gateway.test.ts` 'Core admission' ACK No waiting for TurnStard protection; Old review retry/file Rewind only `stale/proto.staleRevision`Actual `failed/fault.command.executionFailed`. Work started `a77a09bb3e` The results of the gateway, recode and test source code are identical to those of the environmental isolation in which they are loaded and reproduced; The original document was not covered and the provisional document was cleared. The CLI was not declared to have been fully adopted, nor was the existing operational test changed in this ticket.
- Controlled macOS process integration passes: SIGCONT, receipt of clockInvalid, approximately 5.2 seconds after actual SIGSTOP; SIGKIL did not repair the terminal after. (a) The bottom certification boundary is prepared to stop and retain the main output, repeat/discretion sequence, parallel interlocking, clock drift, observation of unclosed only; This is a controlled test, not a real-time hibernation or a complete desktop crash recovery.
- Final OOTLP controlled export test: 5 seconds of unresponsive Trace receiver triggers 3 seconds of timeout; 100 sync enqueues are not waiting for the network and queues are full/timed out for search; Preparation of sites to be visible before the end of the root; Repeating roots and not adding samples at stages; Correct reconciliations between overlapping and open areas.
- Root typecheck, Desktop E2E typecheck, Bootstream tsc, lint, architecure gate and this case fix check. Lint ' s existing warning line is maintained separately and does not act as a new error; No new structural irregularities.

### Run forensics and remaining go-live conditions

Evidence: `desktop-e2e-20260914084007773-p85037-a1acc63987c6fc6e`. Six successful TTFTs of approximately 1.7-14.9 seconds, containing a clear synthetic model and a backstage/column waiting, cannot be delayed on line. During the test, Renderer recorded five long missions totalling 513 ms; Electron Browner sampled CPUs at a maximum of 0.99 per cent, working set at a maximum of 19334 KiB and Tab at a maximum of 4.05 per cent, and 302128 KiB. Chromium quantifies JS head approximately 97.4 MB. Not closed/opened A/B In contrast, these operating values cannot be declared as net telemetry costs or memory-free certificates.

ARMS is again only read for nearly one hour ' s new service 0; You can search for a logstore that does not have write, board configuration, capacity/cost, or retention of strategic management privileges. No production target OTLP write configuration, not complete P50/P95, single message falls, visible time delay, 7 days of detail and 30 days of aggregation. Maintains the existing grey-scale switch to be closed by default and does not expand the user range. Windows/Linux The live machine, mobile phone remote-controlled complete E2E and platform validation explicitly reserved for to-do.

### Platform acceptance (2026-09-15)

The last paragraph, "New service zero", has been replaced. Access values from CI variables `PIXCODE_PACKAGED_AGENT_OTEL_ENDPOINT`/`_HEADERS` , the diagnosis example for this ticket `conversation-session-ttft-diagnostics`,6/6 passed) and 01 stages were sent to Beijing 12 times in a sample of examples ARMS And you can check.

- All diagnostics landed: `records` Click to click the whole (start 16 / first_output 12 / first_text 12 / excepted 4 / checkpoint 442);`excluded` Distinction between cancelled 2 / failed 1 / defined 1; `attempt` Split by rale+outcome response/failed 2 and response/first_output 12, Lord. TTFT (b) Not re-expanded; `no_output.wait` Record cancelled 2/failed 1.
- Preparation and waiting areas are complete: samples are available for consultation, books, records, mcp, tools, request_assembly, user_conformation, retry_wait P95.
- Default experience filter (%2)`quality="complete",visibility="foreground"` returns idle 4 and queued 1; `quality × visibility` The distribution displays 5/background_returned 6/background 1, with no background samples mixed into the default view.
- The label is the controlled low base figure and no association ID leaks into the indicator label; Not observed this time `dropped` Sequence.
- Not completed: Console interface waterfall visual confirmation, packaged translation into writing paths, volume/cost/retention check, Windows/Linux Realizable, increase in greyscale. The greyscale switch keeps the default closing.

I'll see you in detail.[Checklist](../../monitoring/local-ttft-rollout-checklist.md)and[Platform acceptance evidence](../../monitoring/local-ttft-platform-evidence.json).

### Standards

The first evaluation found that CLI documents were over 400 lines and still scanned the performance risks of the publicsher lines without TTFT. Decompressed facts, clock sampling and Span/Phase projection; The session observations are checked before the complete snapshot is read. The review found no solution. Static performance judgements are not written as measured back.

### Spec

The first evaluation found that it was clear that CLI exited without workingspace and that freezing mass at the first export prevented late statistics. Reedgreen and transport have been integrated and rehabilitated after their return. Follow-up to the latest requestId update of revision, first session of the draft sequestering, first reflection, and the suspension of only the body observation; Review adopted. The Root results and starting points are not reversed or duplicated.

### Scanning Tracks

- The old logic miscalculated normal initial snapshots after preparing the check point for early binding of the session; The final OTLP recovery results help locate, distinguishing between intimacy and recovery as agreed.
- Electron's re-trying test has returned to the shape symmetry, but... wdio-electron-service The first shape is removed, resulting in a silent window operation not being executed; Changed to read Electron in the function, eventually backsupping the real focus and minimising/restoring.
- The cessation may have occurred prior to the provider request; Unconsumpted PAUSE fixture once robbed a subsequent consolidatedCONFIRM user content. Corrected by final network case-local Excludes conditions and generates an independent common fixture for the background title, avoiding re-testing pollution performance observations that are not relevant to Missing Fixture. No business changes the logic to accommodate playbacks.

Structure review: change of module to `ui / shared / services / desktop / pixcode-cli` Rinderer is the sole point of viewer/visibility/content. CLI Recorder has the sole responsibility for the execution, and Main has only done so from the point of view. The order of status follows the time chart of this document and no homer or accepted Queue has been added. pre-submission structural check baseline=0, new=0; Add 1269 lines to the production code, delete 299 lines and add 970 lines (excluding tests, panels and evidence).
