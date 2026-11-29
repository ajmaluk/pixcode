# Desktop Local Message TTFT Phased telemetry

Status: ready-for-agent

Issue-Tracker: local-markdown

## Production of local diagnostics (2026-10)

Desktop Local Continious Send Default Record Local TTFT, not depending on the greyscale, OTLP Configure or upload successfully. Re-use the observation facts and associations below this section without altering the accepted input, queue, request for re-testing or content projection. Adding a new log to the machine only; The existing cloud switches control only the original telemetry and send the decision to freeze from its starting point. Local collections cannot be opened to open the cloud for upload or to send additional renderings to the cloud.

```text
Valid submission → Renderer preparation → Host ready/configuration/context → CLI received/accepted
 → Waiting for execution → Context/Hooks/Persistence/Compact/MCP/Request Assembly
 → Model slot waiting → attempt → first valid content → actual frame → Store
 → Text DOM submission → Draw opportunity estimate
```

- The starting point is the start of the effective submission process and the time of this processing before the door is closed is retained; The input method recognizes, breaks lines, does not produce successful samples without the sending door.
- `observationId` Linked to a dispatch, `commandId/queryId` (a) Associated implementation; `sessionId/turnId/productTurnId` Isolation sessions and rotations, `requestId/attempt` Distinguishing physical requests. Retry shall not reset the submission starting point.
- Renderer records sent, first content, first body and stage check points; Host Record command received, runtime ready, envelope preparation, provider sync, browser context and CLI Start/end of round trip. CLI Reuses a local log that already has a preparatory phase to replace model slot waiting, attempt and the first non-empty content.
- `model_first_content` Old telemetry allowed to be empty, block start; Adding a valid local content log must filter empty start without modifying the old telemetry calibration. SDK The first event does not represent the first byte of the network; The model waits for further speculation. DNS/TLS/Delineation time.
- Frontend only for line logs matching the actual online first text DOM Opportunities for submission and mapping; Replay, other session/turn, repeat frames and historical lines do not produce samples. First reflections/tools are recorded separately from the first text. DOM Submission does not equal drawing; Observe after two observations clearly marked `paint_estimate`, and records the background, table and element visibility of the document, without claiming that pixels are already present.
- Each boundary, starting/end of preparatory sub-phase, requesting attempt to record it once, without token records. Renderer's first output is followed by observations of the body and its rendering; CLI Each primary and compressed request retains a fixed number of life-cycle events. Failures, cancellations, rejections, unaccepted reservations have been pending for a long time.
- App Log Use `[ttft]` Mark, CLI JSONL Use `ttft.*` event; Follows the original log directory, date splitting, export and retention periods. The log contains only associated ID, phase, timing, status, version and model identification. Does not contain body, attachment, original path, request Header/Body Or evidence.
- TTFT Writing with a bordering insular queue; Disk error, abandonment, and tail loss due to forced killing cannot prevent delivery. The time taken to record the event cannot be counted using the landing time. Cross-processes follow the existing clock calibration, and the time and quality markers of the process are kept when missing or invalid without force.
- This boundary is still desktop local; Remote workspaces, mobile phones/Web do not create local submissions.
- Four registered according to their original duties TTFT Modules: shared contract, Renderer observation, Desktop assembly, CLI The record of the facts. Move original only TTFT (b) Documentation and maintenance of public package export to avoid the inclusion of the entire old module in the migration; Business owner remains the same.

Certification: Production log control; (a) Cloud closure/unusable landing; Text, thought ahead, failure cancellation, queue/retest attribution; Rendering logs to weight and cross-session isolation; (a) The writing of a staggered log does not affect business; Real Electron Enter after sending check App/CLI Documentation and correspondence DOM. Continue Pending E2E, does not automatically promote.

### Local check entrance

App Log Default in `~/.pixcode/v2/logs/YYYY-MM-DD.log`, CLI Log Default in `~/.pixcode/cli/log/pixcode-YYYY-MM-DD.jsonl`; Custom data directories and test environments follow the existing path configuration. Search for App first. `[ttft]`Press `observationId` Find one send and use it again. `requestId` Query CLI It's... `ttft.model.*`. Keep the same input for retrying observationIdPass. commandId and requestId/attempt Distinguishing orders from physical requests. Press after Linking to Log `at` See the time of the incident.

| Intervals or fields observed                                                         | Check the direction.                                                                                           |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `start` → `dispatch` / `renderer_prepare`                                            | Enter preparation, attachment and pre-dispatch check                                                           |
| `host.runtime/provider_sync/browser_context` The beginning to the end.               | Process Ready, Configure Synchronization, Browser Context                                                      |
| CLI `receivedAt` → `admittedAt` → `executionAt`                                      | Orders received and executed in line                                                                           |
| `ttft.phase` It's... context/hooks/persistence/compaction/mcp/tools/request_assembly | Sub-phase of pre-implementation                                                                                |
| Model `queued` → `admitted`,`queuedMs`                                               | Model & & & & Quarret                                                                                          |
| `fetch_started` → `response_headers` → `first_provider_event` → `first_content`      | Network requests and model flow waiting; It's not a basis to assert that the service is time-consuming.        |
| `output_return`                                                                      | CLI The first fact is that the Renderer frame actually received, using the already available clock calibration |
| `first_text` → `text.projected` → `text.committed` → `text.paint_estimate`           | Store, React and Browser Painting Opportunities                                                                |

`durationMs` The time-consuming character of the event; Text Rendering Events `durationMs` From the time of submission, `sinceReceivedMs` Start with the first text of Renderer. Just... `visible/foreground` Draws an estimate of the true to be suitable for front desk check. Host ACK, sub-phases of preparation and models attempt may overlap, not all of which can be added. Lack of mass, backstage, clock anomaly or `ttft.log.dropped` In case of occurrence, uncertainty is preserved and the missing paragraphs are not considered to be time-consuming.

## Problem Statement

Users need an in-depth analysis of the stages of the chain, the duration of each phase, and the adoption of each stage, from a click to the receipt of the first valid output by the client P50, P95 And a single slow-message waterfall location bottleneck.

Current overall TTFT Dispersed between operational events and ARMS RUM Medium; Send funnel records ACK and user message displays are time-consuming; CLI OpenTelemetry records the first event, first content and first text of the request attempt. The starting point and sampling of these records differs from the scope of application and does not constitute a complete and verifiable click to the primary output chain.

Especially. CLI Waiting before processing, executing queues, books, context preparation, compression, and headline return to the client are not yet uniform for the consecutive phase of the same message. The current model first_content may also accept the start of a content block event, which cannot be directly equated to a non-empty display output. Directly subtracting different indicators P95, can't return to some stage P95.

## Solution

Add a new dedicated to the desktop local workspace TTFT Telemetry. Re-use already. OpenTelemetry/OTLP Export capabilities and ARMS Access, providing two interrelated forms of observation:

- Stage Metric: look at the number of samples at each stage, the time-consuming distribution, P50 and P95, and screen and compare by controlled dimensions.
- Message Trace: Use the stable correlation ID to look at the stage tree, retries, waits, results and waterfall maps sent, explaining the specific slow sample.

Lord TTFT Starting with clicking to send or Enter to send through send-door disabled, and ending with the start-up sender of the Renderer when you receive the first non-empty, visible body, reflection or tool call along the physical content chain. Empty events, heartbeats and state notifications do not constitute the primary output and do not use telemetry bypass notification or react screen time as the end point. See the time-consuming to click on the first text separately.

```mermaid
flowchart TD
    A[Click Send or Enter to send access control] --> B[Renderer Send Preparation]
    B --> C [Command delivery and CLI acceptance]
    C --> D [waiting for execution]
    D --> E[Execution and request preparation]
    E --> F [Model request and necessary retries]
    F --> G[The first valid output is returned to Renderer via CLI and Host]
    G --> H[Main TTFT closing port, asynchronous export]
    H -. Continue light observation.-> I [The first text arrives or the whole round ends with no text]
    E --- E1 [hooks, context loading, persistence]
    E --- E2 [Necessary compression, MCP and tool preparation, request assembly]
    F --- F1 [waiting, failure and retry intervals for each attempt]
```

The figure indicates the main boundary that needs to be observed; The preparation and re-test may intersect and the sub-operations may be parallel. This must be recorded in real time lines and cannot be forced to change actual simultaneous or duplicate operations to a single line in the chart.

## User Stories

1. As a performance analyst, I want to see the total time taken to click on the first valid output, so that I can judge how long the user actually waits.
2. As a performance analyst, I want to see the main stages P50 and P95 And, so that I can identify common bottlenecks and long ones.
3. As a performance analyst, I want to look at the number of samples in the fractions, so that I will not miscalculate the small sample fluctuations as degradation.
4. As a performance analyst, I want to screen by stage, model and provider, so that I can distinguish between local processing and model request-related issues.
5. As a performance analyst, I want to compare with the application version and the operating system, so that I can locate the release return and platform differences.
6. As a performance analyst, I want to separate the view from the queue, so that normal business line does not mask the actual processing speed.
7. As a performance analyst, I want to view the totals with queues TTFT And after the start of implementation, so that I can evaluate the efficiency of the user waiting and implementation separately.
8. As a performance analyst, I want to line up to confirm that the user in the bullet window waits for a separate mark, so that I will not misjudge the user's stay as a system processing time-consuming process.
9. As a performance analyst, I want to separate the immediate lead input from the normal send that can be attributed independently, so that there is already an output running that will not be attributed to the wrong message.
10. As a malfunction screenman, I want to find a waterfall map with a linked ID sent at once, so that I can explain a specific slow message.
11. As a fault screener, I want to check the renderer's dispatch preparation time, so that I can detect local processing delays before sending.
12. As a fault checker, I want to see the transmission, CLI I'll be able to locate communications and admission competition.
13. As a malfunction screenman, I want to check the news for the start of implementation, so that I can separate the queue from the execution readiness.
14. As a malfunction handler, I want to start hooks, context loading and durability, so that I can locate specific requests for bottlenecks.
15. As a malfunction handler, I want to recognize the context before the initial output is compressed, so that compression time is not miscalculated as the primary response of the master model.
16. As a malfunction handler, I want to see MCP I can analyze the impact of initialization of the extension on the first response.
17. As a troubleshooter, I want to look at each model and its retrying waiting, so that I can distinguish between slow requests and multiple failures.
18. Asa a fail-checker, I want to see the first valid output from CLI Return to the Renderer time-consuming, so that I can find backlink bottlenecks.
19. As a malfunction screenman, I want to see parallel, missing and undescribed spaces, so that falls chart does not fill the total time with a fictional phase.
20. As a performance analyst, I want to distinguish the first output from the text, so that the experience of different modes of output can be correctly compared.
21. As a performance analyst, I want to see the time taken to click on the first text separately, so that I can distinguish between starting with feedback and beginning with text answers.
22. As a performance analyst, I want the primary record to be completed as soon as the first output arrives, so that I don't have to wait until the whole round is over.
23. As a performance analyst, I want to look at the number, percentage and length of time that has passed before the initial output, so that the worst experience will not disappear from the statistics.
24. As a fault screener, I want to find a check point at the start of the transmission and at the stage of completion, so that process may still keep a trail after an abnormal exit.
25. As a performance analyst, I want to distinguish between missed, clearly interrupted and clearly failed, so that lack of closure records is not misinterpreted as overtime.
26. As a performance analyst, I want to continue collecting and retaining changes in status, so that slow message will not be lost by switching sessions.
27. As a performance analyst, I want to check the continuous front-office sample by default and identify the hibernation or pause, so that that back-office movement does not contaminate normal front-office experience statistics.
28. As a performance analyst, I want no active sampling of greyscale population TTFT Details, so that slow sample will not be undetectable by an independent Trace sample.
29. As a transporter, I want in ARMS Reuse existing access and get a special query and board configuration, so that there is no need to build another diagnostic set.
30. As a transporter, I want to control ashscale, event volume, label base number and retention period, so that can be verified before the extension.
31. As a user, I want telemetry network failure or line up does not affect dispatch and reception, so that that diagnostic function does not reduce normal use experience.
32. As a user, I want telemetry to contain only time-consuming, state-based and necessary correlation information, so that message body, document content and proof do not enter the chain.
33. As a tester, I want to inject the data delayed at the known stage and check the final output, so that I can prove that the attribution of the phase is consistent with the actual execution.
34. As a tester, I want to verify disorder, repetition, earlier than ACK , so that the records do not stagger or double count.
35. As a maintenance staff, I want the new site to remain the same as the existing business events and RUM The caliber, so that history board and other clients are compatible.

## Implementation Decisions

### Cover and Compatible Borders

- Release 1 is created only for users in the desktop local working area TTFT Records. Desktop teleworking areas, mobile phones and Web remote control are not included in the first edition of the collection; Its current behaviour must be compatible.
- Desktop maintenance desktop-continuous . The actual content link does not include snapshot, gap or reset semantics. Historical hydration, playback and back-office automatic missions should not forge local user click records.
- Preserve the extended location of client type, execution environment and stage source, without achieving inter-machine timing, remote connection or moving end reconnectivity in advance.
- Retain existing operations RUM TTFT (b) Incidents with sending funnels; The new model does not change the old caliber, sampling and counting, does not require that all new phases be sent to the operational interface or RUM.

### Module duties and interfaces

- (a) Composer establishes the context for an observation sent after the real submission of the door ban; Queue double confirmation to repeat the same dispatch without reset the starting point.
- Renderer ' s dedicated observation life cycle is responsible for clicking on the clock, the client ' s front- and back-stage status, actual first-content reception, the primary record entry and supplementary observations in the main text.
- CLI The facts are in the authoritative stages of the border record, in established missions, queues, execution preparation and model calls. Host retains dispatch and transmission functions without introducing a second accessed input Queue or as a second data source for the business life cycle.
- If necessary, CLI (a) Stage Factual and Observation Context Trans-process, through strict type of shared agreement, run-time schema and controlled bridge; Keep old calls compatible. Main is responsible only for controlled telemetry export movements without carrying the task, queue or model business state.
- Reuse existing service interfaces, platform injections and OTLP Export facilities. Renderer does not directly access Repo or CLI Achieved, the export network call is not inserted into the block path of the sending or output.
- workspaceIdentity The blogger says that he is still in isolation. workspacePath (a) Expressing the path of the file execution; Locally, you continue to allow the path fallback without creating a local area identity format. Remotely sensed isolation must cover workspaces, session and process examples and do not export path paths to the original workspace.

### Linkages, head-out and life cycle

- One sent with a stable observational link ID, which can be established at the pre-transmission preparation stage and linked commandId, inputId, queryId, turnId, the logical model calls ID and the physics attempt requestId.
- Medium V4 inputId, queryId With original sending commandId The existing relationship is used for association. Queue Edit or send-now Operating command cannot replace the original input attribution. requestId Change with a retry, not as the primary key for the whole dispatch.
- The observation of context and activation of decision-making is disseminated consistently between processes, and cannot be used by Renderer to communicate with CLI Independent random sampling produces debris. New TTFT Record and Existing Agent Trace can be associated, but does not rely on a sample of 10% Trace to obtain completeness, nor does it change the parent-child affiliation of old Trace.
- The first output only accepts the non-empty that can display the body, think, or tool call following the actual session content path to initiate Renderer. Only text_start, researching_start, tool_input_start, empty block, state, heartbeat, or by-pass notification are not sufficient. Record first_output_kind.
- (a) Not classify as this information the advance progress of previous running rotations, other sessions, other inputs or subtasks; Output attribution must be verified using genuine input and executing causation. Unable to maintain clear tags for input for sole attribution, not forge independence TTFT.
- ACK (a) does not represent the commencement or commencement of the request; The first output may be earlier than ACK. Linkage, weighting and closure must be subject to legal disorder and cannot be synchronized with business status using a fixed waiting period.
- Lord TTFT (b) Continue to observe the first text lightly after closing and produce additional indicators at the end of the day; There are no text marks at the end of the round. After the master record has been successfully closed, subsequent errors shall not reverse the results of the first output.
- Sending starts and finished stages to generate a walk check point and not only depend on the end of the final root Span. The preparatory steps or re-testing phases that have not been completed shall not be completed after the initial output.

### Phase and time contracts

| Main phase                             | Boundary to be explained                                                                       | Permissible observations                                                                                                                                                    |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renderer Send Preparation              | Submit start to command distribution to Host                                                   | (a) Real local preparations; User confirmed twice pending resetting                                                                                                         |
| Command Transfer and CLI Admissibility | Distribution to CLI Authorization                                                              | Host forwarding, CLI (a) Received, admission date awaited, necessary for processing to be sustained; ACK Return recorded as a round-trip observation                        |
| Waiting for execution                  | Start implementation of this input after processing                                            | (a) Free or queue type, queue waiting; No, it's not. ACK Cumulative round-trip overlap                                                                                      |
| Implementation and request preparation | Start implementation to the primary response model request and maintain actual duplicate slots | ♪ Oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh, oh. MCP/Tool preparation and request assembly |
| Model request and retry                | Request to be ready. CLI Generates the first effective output of the input                     | (a) The failure or output, or retry interval of each attempt; Internal compression model request is separated from primary response request                                 |
| Head output returns                    | CLI Generate a valid first output to the Renderer actually received                            | Sending, Host forwarding and Client Receiving Borders by Real Protocol Contents                                                                                             |

- The main phase is divided into consecutive and non-duplicative time slots, to the extent possible, along the true path; Borders must be checked before they are realized and at the physical anchor. Discrepancies, duplications and sub-phases are allowed in parallel, and the unimplemented phases are not filled in to zero time.
- CLI (b) Different boundaries are received after receiving orders and obtaining an admission date; We can't just use it. admittedAt In lieu of the full admissibility stage.
- CLI Enforcement after admissibility ACK Back in parallel. Send to ACK Accumulated observations, such as the presentation of user messages, do not act as a direct symmetrical stage.
- End-to-end TTFT Use the same clock that initiates the Renderer. (a) The use of single-tanger clocks within processes; Cross-process time alignment requires a realistic margin of error and cannot be directly combined with a single or unverified wall clock for different processes.
- The first version of precision is a reliable slow point that distinguishes tens of milliseconds, hundreds of milliseconds and seconds and does not commit to submarisecond measurements. Short-stage special millisecond-grade bins cannot be used for the minimum 250 ms TTFT A barrel.
- Aligning error ultra-margin, negative compartment, hibernation or an abnormal clock display mass state. (b) There is no need to hide errors and not to mix unreliable cross-process samples into precise phase distributions; Observations that are still reliable in the same process can be retained independently.
- Detailed retention phase intelval, profiling, causal correlation and missing information. The sum of the explanatory areas is checked against the total length of time, the overlap does not accumulate and the difference is shown as non-attribution or absence and does not force the model or network.
- Queuing and reasoning within model services, DNS/TLS/Network TTFB Not broken down in the absence of corresponding facts; SDK The first event cannot pretend to be the first byte of the network.

### Statistics, results and queries

- An independent dispatch is the main. TTFT Statistical unit. Model attempt and the preparatory sub-phases have their respective statistical units, and queries must be marked to avoid mixing follow-up tool requests into the user ' s first response statistics.
- (a) Free dispatch and queue delivery groups; It's time to give a click. TTFT, and waits until the first output starts after implementation. Direct input immediately to send only the results or to separate categories, not ordinary TTFT Bits.
- Clear results such as failure, rejection, cancellation before the first output are recorded as waiting periods and phases and are counted separately in terms of quantity and proportion; No headout sample is not allowed to enter successfully with 0 or -1 TTFT Distribution.
- Only the records of the initial or stage check points are shown as unobserved, may be still in operation or interrupted. The absence of a final, more than a time window for searching is not sufficient to determine failure; The corresponding result is given only when there is evidence of explicit withdrawal or interruption.
- The collections continue at the front and back stations. (a) The continuous reception of the front desk is judged by the change in state of necessity at the time of storage for dispatch, receipt and duration; A comparison of the state of departure is not sufficient to preclude the cutting of the backstage. The default experiential panel screens a continuous and time-reliable sample, and the diagnostic panel is available for all.
- Support screening and grouping by stage, model/provider, application, operating system, idle/queuing and front- and back-stage status. Use controlled labels and predefined common combinations without the construction of a full dimension of Cartesian volume; High-base, Trade, Workspace and user-connected information is not available in Metric labels.
- The same stage of fact generation Metric and Trace, with clear schema version, application and CLI Version.(a) The statistically valid phase of the original sample or its Histogram, showing the number of samples and the accuracy of the drums; Does not add P95 It doesn't use totals. P95 Less model P95 Initiating other stages.
- ARMS Delivery includes total TTFT, main and preparatory sub-phases P50/P95, sample number, result ratio, unrecorded access and data quality view, as well as a single-message waterfall chart or associated query opened by association id. The actual platform ' s query, jump and waterfall display capabilities must be validated and cannot be considered to have been delivered as having been generated by local Span alone.

### Export, Greyscale and Storage

- New TTFT Use a special Otel Metric and Trace data model to reuse already available OTLP Exporter, configuration injection, and mass reporting mechanism. ARMS RUM Custom Events and Operations event/report None of the main storage paths for this new phase of data.
- The first stage only allows full-scale collection of the greyscale population. TTFT Details and statistics, do not inherit old Renderer's independent random sampling or old CLI 10% of head Samping. The main link cover extends only to the first output, with the first text being lightly supplemented; Do not expand to full volume collection for all business in the whole round of Span.
- The initial and stage check points should be able to be independently submitted before the main record entry. (b) The combination of the stable record-keeping and stage-based identities, which cannot be counted over time, at the final, subsequent or duplicate transmission; Checkpoint does not require each token or every looped event.
- The first output arrives immediately to complete the master record and hand it over to a walker. The fine line under healthy operation is aimed at detection in seconds to tens of seconds, and the aggregate indicator allows for an update of about 5 minutes.
- Queue, number of stages recorded and memory are bordered, and failure, backlog or full queue cannot be sent back and exported. Retain observable data quality signals in case of discard or cut-off, which cannot be claimed to have been achieved exactly-once Zero loss of network delivery or killing.
- Detailed 7 days, with aggregate indicator at least 30 days as the desired target; Check on-line ARMS Physical access, privileges, capacity, retention configuration and costs. The configuration is used to meet the target, and the non-checking must be marked as awaiting on-line validation.
- Telemetry records only time-consuming, controlled stage names, results, versions and necessary correlation information; Not prompt, reply body, document content, original path, certificate or request Header/Body. Reuses the existing privacy and assurance constraints of the project without assuming that there is a single control of the entire exporter's privacy switch.

## Testing Decisions

### Main test boundary

Send input as 'real desktop manager' to the end OTLP Receives the end decoded Trace and Metric' as the highest test boundary. True through Renderer, Window Host, CLI and session content returns, using controlled models and local testing OTLP The receiver, checking the externally observed time line and the final export contract, does not assert that a private function has been called several times.

Pre-renewal already conversation-session E2E, the way telemetry of final export capture is organized, and the existing Otel HTTP The receiver. gzip/protobuf Decoding and Trace/Metric The assertion. Existing RUM/event-report The catcher can't just be new. OTLP (a) Receiving and inspection of corridors; If additional testing capacity is required, it should be at the end of the day OTLP The export boundary provides a reusable receiver instead of adding a test-specific business interface to each layer.

The bottom is only real. E2E It is difficult to stabilize clocks, disorderly sequences, heavy weights, statistical and agreed border tests. I'm going to use the old telemetry runtime. model-api Recorder, subvisor and coposer send-funnel The injection mode of the test does not create a repeat test layer for the achievement of the details.

### Receiving scene

| scene                                                           | External results to be observed                                                                                                                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Launch Normal Text                                              | One to send, one to the owner. TTFT(a) The correct stage and the first text; No need to wait for the whole wheel                                                                           |
| Thinking or tools first.                                        | Right first_output_kind; Lord TTFT (a) First-hand, with the text being added separately; Emptystart event does not trigger                                                                 |
| Specified phase of injection of known delay                     | The duration of this phase and its duration TTFT The delay is not absorbed at any other stage in the true order of change; The deviation is within the verified error range                |
| CLI admission competition                                       | Waiting for orders to be accepted is visible and cannot be hidden in business queues or models                                                                                             |
| Queue, turn and double check.                                   | (a) the original transmission of the link continues to be maintained; Include a distinction between queues and time-consuming after implementation; User confirm waiting for separate tags |
| Direct immediately.                                             | Not take the output from the previous input, not blend in. TTFT Bits                                                                                                                       |
| Hooks, compression and MCP Ready.                               | The actual stage of preparation is visible; Compressed internal model calls without impersonating the primary response model request                                                       |
| Retry First Output                                              | Multiple attempt and waiting association to be sent at the same time; Lord TTFT Not because of attempt double count                                                                        |
| First output before ACK, stages are disordered or duplicated    | Main connection and closing is correct, and can be merged at the legal stage without repeating Metric or repeat message Trace                                                              |
| Multiconferences, multiple windows or workspaces                | News, examples of operations and observations are not stringed; Old rounds and sub-missions don't take the lead.                                                                           |
| Failed or canceled before headout                               | The results are counted and the waiting period is correct and nothing is more than merit. TTFT Or zero-value pollution.                                                                    |
| Failed after headout, no text ending                            | Lord TTFT Maintaining the success of the first output; The first text is independent and correct                                                                                           |
| Process exit, killing or missing end                            | The points of inspection that have been exported are available; Maintain unaccepted evidence without closure, and do not forge overtime or residual phase                                  |
| Cut backstage before returning, machine pause or clock anomaly. | Continuous front-office judgement accuracy; Unusual mass samples can be sifted without producing negative time consumption or force-zero.                                                  |
| Parallel, duplicate preparation and missing phases              | The waterfall map is real, interval; And we're gonna do the reconciliations, we're not gonna do it again, we're not gonna do it.                                                           |
| Greyscale Closed, Enabled and Associated Sampling               | No new collections at closure; Enable the crowd to connect, the old Trace 10%, not the sample. TTFT Missing Paragraph                                                                      |
| Exporter timeout, rejection, full queue                         | Sending and output continues; Memory/teams are in the range, can be observed, and normal access does not depend on export success                                                          |
| Final data contract                                             | Strict schema, units, versions, low base labels and dissensitisation rules are correct. Trace/Metric Defined reconciliation                                                                |
| Old access and exclusion scenes                                 | Old operations/RUM The count remains unchanged; Remote, mobile, playback and automated tasks do not generate local users TTFT                                                              |

This must be achieved by writing appropriate tests before writing codes; There must be an interactive link. E2E. Completion of type checks, lint, architecture doors and related tests, maintained E2E Use of examples and alignment. Core Authentication Overwrite macOS, Windows, Linux, uncompleted platform validation is as it is, not as a mock successfully impersonated machine.

(a) A separate real desktop operation before publication to obtain evidence that aligns the user ' s submission, actual content receipt, phase record and final export results; It also measures the delay in the collection of information, the burden of the main route, the memory and the amount of events. ARMS The environment needs to verify the fractional search, the recording of connections, the display of waterfalls and the availability of data. The completion status of the Platform side acceptance and local testing is recorded separately.

## Out of Scope

- Desktop Remote Workspace, Cell Phone/Web Remotely Controld TTFT Collecting and synchronizing the clock across machines.
- Create a new independent Host or Agent or change continuous/replayable Business delivery syntax.
- Model service internal queue, reasoning service end-stage tracking, and unsubstantiated DNS/TLS/Network first bytes split.
- React part, browser paper, real screen-up performance indicators for the first output.
- Independent normal to direct input immediately TTFT Attribution; Additional measurements of non-user click access, such as automation, idle tasks, backstage tasks, etc.
- Full tracking of all token, model calls and tool implementation throughout the round; Only first text observations are added after the first output.
- Yes. PixCode Create new diagnostic pages within the product, or migrate to replace existing operations/RUM Bury the spot.
- The time precision of the milliseconds, the telemetry force is zero loss, and the full user is online without a capacity verification.

## Further Notes

- The needs and scope identified by the present discussion; This is a spec, not a place to bury. E2E, ARMS Query or storage configuration has landed.
- The order of delivery is spec and the agreement/stage contract, test, realization, authentic operation verification, ARMS Receiving and inspection, greyscale capacity assessment. (b) Pre-achievement of existing telemetry norms; The addition of a new dedicated contract shall not imply a rewriting of the old ui_action or Agent Trace is the boundary in the norm.
- The evaluation must clearly record the stage hanger, the clock alignment programme and the margin of error, the phase capacity and cut-off strategy, the Metric sub-bunk and the label combination. These are detailed items of work subject to this spec and should not be reversed to re-interview the identified product range.
- Duration, ARMS (a) The authority and capacity remain subject to the conditions for deployment; The presence of an access example in the document cannot be considered as evidence that is configured online.

## Ticket 01 Realization Contract (2026-09-14)

Renderer is the only person who sends an observation; CLI Only the stage facts are recorded, which are not written, and are carried through the actual continuous frame of contents. Main only validates and exports completed facts, and does not save business status. Optional to command `ttft` The context freezes the use of decision-making and linkages; Old call default closed. It won't change. Agent Trace context or sampling.

```text
Composer gate → Renderer prepare → command dispatch → CLI received → admitted
                                                            → execution → request → content
Renderer actual continuous content receipt ← Host passthrough ← content frame + timing facts
  └→ bounded async OTLP export; continue observing first text
```

Test Seam Testing Decisions: Real Composer to the end OTLP; Only protocol, clock and repeat border supplementation. The evaluation base is set to begin. HEAD `5cc3713d3a35a404157b0ac513fba30cce18b08c`.

CLI Use with Renderer `performance.timeOrigin + performance.now()` Express monotonous epoch; Command to query the example of the return process and the sample clock, and give an infset and the maximum error in the Renderer round-trip range of up to 10 ms, 60 seconds. Calibration does not wait for delivery by the user; Transfer handshakes, CLI Checkpoints and physical content frames will be redetected if calibration is expired. Keep totals when no credible calibration is available TTFT , and the same process enters the process, without entering a successful distribution, and the quality is recorded as missing instead of clock_invalid. Every interval check sequence and quality, without clattering.

Greyscale Configuration Independent `localTtftEnabled`, default; Visible settings for in-house validation `PIXCODE_LOCAL_TTFT_ENABLED=1`. Configure by Desktop Injected Renderer, carried to CLI, does not randomly sample independently. Rinderer has up to 128 observations in transit. CLI (b) Maintaining up to 128 active facts and 128 terminal facts, each of a maximum of 6 main stages, with 5 minutes of expiry clearly recorded as expired rather than failed; Maximum 32 per batch, maximum 32 for export, network time exceeding 3 seconds. The Histogram border is 1, 5, 10, 20, 50, 100, 200, 500, 1,000, 2000, 5,000, 10,000, 30,000, 60,000, 300,000.

Ticket 01 only supports continuous local free-time forwarding. Queue/guide, retest, cancel, fail, backstage, restore, link missing separate markers and do not disguise the complete sample. ARMS Platform queries for separate records of receipt and inspection; Local OTLP Completed by not being able to tick the Platform ' s acceptances.

Consistency: Only `commands/query` Request for visible carrying `clock:true` I'm not sure if I'm going to be able to do this. The old query response, the old transformation telemetry fact shape and count remain unchanged. CLI Source Event executionStartedAt Yes. hooks/Capture before permanence, only new TTFT observer consumption. Independence of Metrics signatureal endpoint/header Privately captures and removes them from the tool env like Trace.

Achieved and validated entry:[Query contracts](local-ttft-queries.md),[Evidence of export](local-ttft-evidence.json). ARMS This new sample platform will accept and accept CLI The full number of missing items is found in Ticket 01, which cannot be rated as complete demand based on local success.

Calibration. `clock:true` Request to accept only the full session detection key, not the order book or order date, nor the command query workspace binding of Host; Regular command queries continue to be checked in isolation from the existing work area.

### Ticket 02 Implementation Supplement

The breakdown of contracts, statistical units, windows, clock quality and grayscale resource boundaries is harmonized [Query and diagnostic contracts](local-ttft-queries.md#ticket-02queued for retry and unclosed). Maintaining the association of the original accpted input with CommandInbox owner, Core by optional `observeLocalTurnPreparation` (b) Contract observation of real-life preparation areas; Do not start a timer when no subscription is observed. Add V4 `localTtftFacts` Checkpoint's clear. stdio/service, does not participate in business projection or head-out judgment. `initial` Initial snapshots are ignored; `recovery` Clear exclusions cannot be brought back to the desktop with semantics of the cell phone. Desktop continuous online snapshot from subscription buffer spills or project reconstruction is also not uniquely attributable to output, by independent result `resync` Excluded, not recorded `recovery`.

The root output results will be taken only once and the quality of the recalculation phase will follow; Output Metric does not write back, does not repeat. The whole observation of events uses stability, and the border is exported to reset the entire group of reservations. The actual frame of contents can carry multiple original input facts to cover the same group of old rounds of output and queues. CLI expressly exited by workspace closing, entered, and the record of not receiving exit/terminal remains unclosed. The Peace Bureau has each received and received a copy of the report. [Ticket 02](../issues/ttft-stage-telemetry/02-queued-retry-and-failure-diagnostics.md).
