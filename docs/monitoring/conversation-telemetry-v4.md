# V4 Compatibility norms for dialogue sites

This article freezes the dialogue calibration of the main link of V4 conversion. Achieved by `z-code-2` (a) Production behaviour is the compatible benchmark, and base migration maintains the old field type and indicator formula; Scanning's far away. completion/step The incremental coverage is provided in the end section.

## Objectives and non-objectives

Restoration of the following production incidents:

- `/event/report`:`send_btn`,`message_completion`,`agent_step`,`context_compaction`, `assistant_message_feedback`.
- ARMS:`perf_ui_first_token`,`perf_ui_message_complete`,`perf_ui_turn_breakdown`, `perf_ui_stream_stall`,`perf_ui_tool_call_detail`,`plan_request`,`plan_ttft`, `chat_error_banner`.
- Reliance on the real conversation portal. `session_quota_alert` Quota Banner and the existing Upglade panel are docked.

Non-target:

- Web/Cell phone-side physical network reports.
- Initial snapshot, cold hydration, Gap recouping or history transfer.
- Fix old fixed zeros, empty strings, negative clamp and stop-without-terminal It's like a historical caliber.
- Writes the telemetry status to a process of conversion rowsing, snapshot, relay or main.

## Structure and state boundaries

Desktop consinouous links are listed below; Scanning remotely is reused by the executive service using the same subtotal algorithm, which is delivered directly by Post Main. Two links to each other by using a common source, independently of whether the current page is visible.

```text
CLI V4 live SessionEvent
        |
        | normalize metadata-only fact
        v
Host workspace telemetry service
        | validate + forward; no persistence/replay
        v
Renderer workspace telemetry supervisor
        | seed + foreground refs + bounded dedupe
        +----------------------+----------------------+
        |                      |                      |
        v                      v                      v
 /event/report            ARMS ui_perf       quota/feedback

persisted hydration / initial / recovery
        |
        +----> conversation projection only
               MUST NOT emit telemetry facts
```

I'm not going back to old age. `pixcodeTaskRuntimeMonitor` And don't put supervisor on it. `SessionPane`, `SessionDataLayer` Or 30 seconds. keep-warm Control control on. Subvisor belongs to the window workspace/service Attachment, quarantine key:

```text
endpoint + remoteSessionId + (workspaceIdentity?.trim() || workspacePath) + serviceGeneration
```

The same. workspace/service There's only one subvisor. task switch, pane unmount and keep-warm (a) Expiry not to be destroyed; Workspace detach, window close or service replacement.

Foreground is the visible session reference collection, not the single pare owner. The same session still consumes only once when multiple partitions are visible; Multiple different sessions can be foreground at the same time.

## Live fact protocol

`ConversationTelemetryFact` Strictly discriminated union, common field is:

```ts
interface ConversationTelemetryFactBase {
  version: 1;
  eventId: string;
  eventSeq: number;
  occurredAt: number;
  sessionId: string;
  sourceCommandId?: string;
  turnId?: string;
}
```

Factual type covers:

- `turn.started`
- `model.request.status`
- `stream.chunk`, only allowed `thought | text`, length, first chunk and optional `parentToolCallId`, without text; The sub-agent with the parent does not enter the main source step, but the old handler will still record its first token and stall outside the step builder. I've been thinking about it, and I've been thinking about it. reasoning/TTFT/stall
- `tool.lifecycle`, only toolname, state, ID, father and son/Agent Linking and flattening, allowlist perf, not input/output. Runtime `ToolExecutionTelemetry` The one that you have created. `detail` It has to be. CLI Now, you know what, act normalizer. command/filesystem/patch (b) Distinguishing branch-by-field mapping, prohibiting direct over-the-counter or spread; `command.hash` Just stay. CLI Local diagnosis, no V4 fact. Saved in shared schema `commandHash` Not official producer fills the field
- `permission.lifecycle`
- `usage.delta`, only by `querySource=main_turn`(or compatible with historical defaults and non-compliance) `tool_internal` It's from the other side. `ModelComplete` (a) Generation; `session_title`, compact, sub-agents and other sidecar usage cannot accrue to user programt
- `turn.terminal`
- `compaction.terminal`

`model.request.status` Keep only old `plan_request` And the message telemetry needs provider/model/status, request time-consuming, misclassification and program hostname. Postname must be passed URL Parsed and obtained, it is prohibited to retain path, query, header, header count, token, prompt, upstream original message or Finnish news.

`message_completion` and `agent_step` It's... `event_extra_detail` You must also carry the current workspace dimension:

- `workspace_kind`:`local` / `remote`, indicating the type of workspace that the current round actually runs;
- `remote_kind`:`ssh` / `wsl` / `docker` / `server`, an empty string when local or remote type can not be parsed.

These two fields are low base-number dimensions, and the desktop is frozen by the ender workspace attachment, filtering, and workspace is frozen by the executive service when created in the repository, and is also written to the same message file and step. Remote types can only be uniform. `parseRemoteWorkspaceIdentity` (a) Parsing; You can't. `remoteSessionId`,`workspaceIdentity`,`workspacePath`, the host address or other high-base number identity is written directly to the burial site.

Host is based on the credibility of the injection of attachment. `clientMode` Determines the permission to subscribe. You cannot trust the Ender self-report. Just... `desktop-continuous` Renderer installs real reporter; `web-remote-replayable`, Bot and the automated client can't even see authority status to generate online reporting through telemetry service. SSH/WSL/Docker/Server A remote link may exist between multiple layers of chain; Relay itself is still not allowed to install a reporter, but must connect the existing trusted downstream `clientMode` and namespace connectionId Keep going upstream. Only a credible downstream. `desktop-continuous` Contextal Subscriptions can go through relay, direct relay subscriptions or `web-remote-replayable` Downstream, there must be a return to empty incidents. Scanning remote control for new business events that have been returned to stand alone Host-only channel that allows trusted play to be forwarded to Main, without opening up a fact-based subscription or a web reporter to a terminal. Telemetry attachment is bystander capability; Platform or angent service must be maintained when it is not ready no-op It can't be stopped. workspace/remote Renderer, rely on the availability to create service generation by pressing service generation and live subscription.

fact produces only from the current process live ingest:

- I'm not gonna do it, I'm gonna do it, I'm gonna do it.
- A new event that arrived during hydration and has temporarily existed at the Live Buffer: one event.
- CLI/runtime Restart without repairing a combination of an orphan or a historical final.

### Model request indicator ()`model.request.metrics`)

For the process of expansion to calculate the rate of generation (%)[Extension process](../plugins/extension-host.md) §10). Each successfully completed model requests one, by `ModelNetworkStatus` It's... `model_request_completed` ♪ Generate, with ♪ `model.request.status` Same source, same live rule.

```ts
interface ModelRequestMetricsFact {
  version: 1;
  kind: "model.request.metrics";
  eventId: string;
  eventSeq: number;
  occurredAt: number;
  sessionId: string;
  turnId?: string;
  sourceCommandId?: string;
  requestId: string;
  providerId: string;
  modelId: string;
  querySource?: string; // main_turn / session_title / compact / subagent ..., from the request trace attribute
  queryId?: string;
  durationMs: number;
  timeToFirstContentMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  totalTokens?: number;
}
```

- Only id, model identity, time-consuming and token numbers, without text, header, URL Or Finnish reason. The schema is strid.
- I'm going to take an independent notice. `v4/telemetry/model-request-metrics`** Not in ** `ConversationTelemetryFact` No change, union `model.request.status`. Reason: Each branch above is stract, and the old App resolves to the unknown field and loses the whole fact; Add New `kind` The old App is gonna make a Warn note of every request. The old App does not deal with the unknown notification method, and the new notice has no effect on it.
- Differentiate the use. `querySource`: consumer only `main_turn` I'm counting the master wheel rate.
- App side by side `IPixCodeAgentService.onDynamicModelRequestMetrics(target)` Subscriptions; No renderers reporter, no web reports.

## Interface Mode Attribution

`send_btn`,`message_completion`,`agent_step` Increase `ui_mode`, freeze and paste when sending seed/Father and son, chain of attribution, when source is not available. `unknown`. For more details.[Business site interface model contract](./business-monitoring.md).

## ID, clock and weight.

- `talk_id = sessionId`.
- send/completion/step It's... `message_id = sourceCommandId`.
- Feedback `message_id = assistant entityId`; Missing entityId It's not the time. rowId Replace.
- Compaption `message_id = summaryMessageId ?? operationId`.
- Renderer to receive live fact `Date.now()` (a) Calculate the time spent; `occurredAt` For diagnostic purposes only.
- eventId Use around 2000 LRU.
- Teminal press `(sessionId, sourceCommandId, eventName)` exactly-once.
- Compact Press `(sessionId, operationId, "context_compaction")` exactly-once; The same operation uses only the first of its first conflicting terminal status, even if it is abnormally repeated.
- Local prompt seed reserved only in memory; Render reload does not follow.

## Event Trigger Matrix

The table below describes the desktop UI reporter; Two operational events that sweep remote control are generated by the executive service in the live execution, not foreground.

| Events               | foreground                                  | After cutting, background    | initial/recovery                 |
| -------------------- | ------------------------------------------- | ---------------------------- | -------------------------------- |
| `send_btn`           | Local desktop commmand once when UI accepts | Queued protocol not restated | I'm not reporting.               |
| `message_completion` | Report!                                     | Local seed cycle continues.  | I'm not reporting.               |
| `agent_step`         | Report!                                     | Local seed cycle continues.  | I'm not reporting.               |
| `plan_request`       | Report!                                     | Report!                      | I'm not reporting.               |
| `context_compaction` | You can only report when you arrive.        | I'm not reporting.           | I'm not reporting.               |
| Six UIs. ARMS        | Report!                                     | I'm not reporting.           | I'm not reporting.               |
| `chat_error_banner`  | Banner Actual Visibility Report             | I'm not reporting.           | First real visible post-recovery |

`send_btn` . Send time from UI original action. session direct/queued Photo by @Ambassahd, used under a Creative Commons license draft pending release ACK Got it. sessionId It's in the back, but it's the original. input/send Time. Same commandId . The retry, queued program or code inbox non-renewal.

Continue to reuse old UI compatibility values for model fields sending torrents: run-time processer (currently defaulted) `glm`) Write only `agent`; `config.provider !== glm` Time `model_name` Use `custom:<provider>:<model>` Encoding, `model_provider` Still write the real config provider after the split. The real model is requested to arrive. completion/step And then we'll rephrase the old logic to `<provider>/<model>`. We can't have V4 config provider/model Dismantling fields changes the calibre of the old silo string. The initialization config with the visible intent of the draft must be combined even if the prewarm snapshot has not yet arrived; Could not close temporary folder:%s `glm` Nor can it wait for the telemetry to block real delivery.

`message_completion` and `agent_step` Only created by the desktop UI creating the oppt. `turn.started` Put id with session/turn/sourceCommandId (a) Tie; All of them. sourceCommandId The follow-up facts must match the current life cycle. Stop does not keep old behaviors while not synthesizing commingling.

The same. `talk_id + message_id` It's... `message_completion` With All `agent_step` We must use the same. `workspace_kind` / `remote_kind`. Local Desktop and Desktop Remote Workspace belong to `desktop-continuous`# And so # `clientMode` Use only for a trusted subscription doorbar and not as a workspace dimension.

Tools must immediately close the tool step at that time when it arrives and report first `/event/report agent_step`; Same Round `message_completion` Only after turning technical closing. If normal tools are discarded due to the failure of fact schema, turn medium open even though it will shut down the step, but it will `duration_ms` Extends to the end of the round and may overwrite the true tool status, error and failure count with turn status. The fallback saves only the real missing/abnormal link and does not serve as a basis for success or testing of the normal desktop continuous link.

`TurnComplete(cancelled)` Keep the old two stages closed: angent step still press `task_complete` Successfully shut down, then `message_completion.status="user_interrupt"`, and use old fixed error `USER_INTERRUPT / User stopped generation`. Just the truth. `TurnError` Use it. `task_error` Close step.

`plan_request` Direct consumption of real model network state, covering five old versions; Allows back and forth and does not require local prompt seed. - No, I can't. `apiRetry` I'm not sure what I'm talking about, or what I'm talking about. eventKey Use of 2000 FIFO/LRU Go heavy.

Six UI Performance Events and `plan_ttft` Updates/closures only at session foreground. # Stream stick must be strict # `> 3000ms`; Tool Start/update and triminal empty tracker; Tool detail is only available perf non-empty-time. The first time that old statistics accepted, first thought, text (including parented child chunk) or tool could become first token. The old prompt didn't have any before the metral. thought/text/tool , Coppletion `time_to_first_token="-1"` Still mirroring once. `perf_ui_first_token(value=0)`;`plan_ttft < 0` Or provider is empty. Only the head of the backstage token cannot be filled with UI after cutting back to the front desk. TTFT.

Used Production call never entered `fileChanges`# And so # `file_change_cnt`, `generated_code_lines` and ARMS Breakdown attribute fixed to `"0"`/`0`. V4 Even if a summary of the document is obtained from Runtime, the migration cannot be used to amend the two indicators.

Command using the old runtime model value: `glm` Provider `model_name` Yes. `<provider>/<model>`,`model_provider` Keep project id; It's different. `send_btn` It's... `custom:<provider>:<model>` UI encoding. `reason` Read only old timelines actually consumed `reason`; V4 is not allowed. `compactReason` Fills back empty strings.

`chat_error_banner` Report the same key once in the same component track after the error is actually rendered visible; By reducer/UI Curb the wrongs. Normal provider business error maintains an old version of visible restoration action and business code dimensions; The official version of secure internal validation restores an action that does not enter Banner telemetry.

Error From CLI Append to UI when projection `attribution` Structured facts: `source`,`reason`,`providerId`, `modelId`,`providerKind`,`transport`,`statusCode`,`providerErrorCode`,`retryable`, `errorPhase`,`exceptionKind`. These fields are all optional and are used only for the attribution of faults and for the monitoring of aggregations; No changes may be made to the existing banner's behaviour of hiding, writing, buttons, retesting, security verification or feedback. Old events and old durable records continue to work at the original fallback when they are missing anattribution.

`chat_error_banner` The above facts are carried out on a white list, while maintaining the existing field. ] `error_source`,`failure_reason`,`provider_scope`,`provider_id`,`model_id`,`provider_kind`, `transport`,`status_code`,`provider_error_code`,`failure_retryable`,`failure_phase`, `failure_exception_kind`. Inline provider can keep stable ID; Custom provider always be one `provider_scope=custom`,`provider_id=custom`, avoids a user-defined name causing a high base figure or privacy leak. `model_id` Allows only the retention of the built-in stabilization model ID in the telemetry visible white list; Custom provider model and the built-in model for unticked whitelists as `custom`, provider or model write empty strings when they are missing. Both white list matching and output use standardized lowercase ID, and a new built-in model must be downgraded by default to `custom` No, not as it is, but as it is. Ban Upload URL/Full URL, header, token, request or reply to the body, prompt/tool Content, Stack, complete detail, requestId. PixCode I'm not reporting anything. `owner` or `shouldAlert` We'll wait for the outcome of the surveillance strategy.

`exceptionKind` Must be regulated by an allowlist at the daapter border, and it is prohibited to bring a custom Error name in the protocol or ARMS. `failure_reason=unknown` Not equal to missing diagnostic fields; Dashboard separates the statistics between `source + errorPhase + exceptionKind` The diagnostic coverage.

(a) Attribution enters snapshot with authority status, and therefore a live relationship should be attributed to the same error as the one made; It doesn't trigger the telemetry supplement. Desktop is still only passed when banner is actually visible `desktop-continuous` Reporter report, cell phone. `web-remote-replayable` No new network reporting capability is added.

`source` The boundary must be determined on the basis of an error, not just a fiilure guess. Determines priority as: Local provider configuration before user cancels and requests sent, requests verification of options, unknown adapter is abnormally classified `runtime`; TLS, agent, connection, timeout, etc. have failed to classify the transmission as `network`; The rest will only be attributed when upstream evidence such as provider response, provider business error or provider returning content verification failed `provider`. The same. `invalid_request` So it's possible to divide the response according to whether there is a provider. `runtime` or `provider`; Clear network reason even if carried by provider response, keep `network`.

When the structural attribution is carried again through the runner final boundary, the government will be able to make the most of it. `source`,`reason`, `retryable`,`statusCode` And the project business error field is responsible for the first line of access to valid evidence; The subsequent boundary can only be filled with missing values and cannot be covered by a more crude reclassification. `attempt`,`requestId`,`traceId`,`providerId`, `modelId`,`providerKind` and `transport` The fact that this request is still based on the current Runner border. The context of the existing error cannot replace the error object for the retention of the original script, cause and caller references; Compact, etc. calls can continue to add explicitly owned stage fields.

## Business trigger link

### Assistant feedback

V4 Offer `setAssistantFeedback` CAS command:

```ts
{
  target: {
    kind: "assistantEntity";
    entityId: string;
  }
  feedback: "like" | "dislike" | null;
}
```

CLI Update ansistant row and last. UI Optimistic Update, Back-to-back whencommand fails; The old format is still reported on the click:

```ts
{
  eventType: "ck";
  eventRegion: "chat";
  elementName: "assistant_message_feedback";
  eventExtraDetail: {
    reaction: "like" | "dislike" | "none";
    // Starting from 2026-11-18: The current wheel head sourceCommandId (CLI intent.sourceCommandId ?? inputId); the wheel head has no attribution because ""
    source_message_id: string;
  }
}
```

Same number. Click again. `null` And report it. `none`"Same tape. `source_message_id`).`message_id` Still ansistant rows entityId........................................................................ `source_message_id`. Could not initialise Bonobo `message_id` Remove `inputId`, different from the wheel source: only ordinary sending and editing re-deals have been verified for the same value (E2E PV4-21: Normal round check `send_btn`,`message_completion` Two tools with Read / Write `agent_step`; Edit the fixture of the re-dealer. Only text, check. `send_btn`,`message_completion` The rest of the round types are not verified on a case-by-case basis, the consumer must not assume that it is bound to be connected, and the "fields are not empty" and "connected hit" are counted separately. For more details. [Operational quality control](./business-monitoring.md)"Stands to the wheel."

### Session quota entry

V4 quata Banner must restore visibility, Dismiss, submission block, entitlement refresh and Upglade panels. Only when the purchase panel is already in place to confirm the opening is reported from the original purchase module `coding_plan_upgrade_ck` The dialogue portal will be responsible for the transmission of:

- `eventRegion = app.session`
- `upgrade_source = session_quota_alert`

Purchase of internal module product/cycle/pay/result (b) is outside the scope of this reconstruction; This time only verify that the Upglade panel is actually open and that funnel constext is not lost at the dialogue entrance.

## Validation contracts

- Golden tests must be complete, including stringed numbers, empty strings and fixed zero values.
- make clock over first token, 3,000/3001 ball, mission waiting, triminal exactly-once.
- schema/privacy tests the body, the contents of the tool and URL path/query Won't go into fact.
- gateway/service tests live proofed once, initial/hydration/recovery Zero times.
- desktop E2E Use it. `/event/report` setchmock and test the specific built-up domain ARMS ring buffer validates production portals; ring buffer may not be exposed or persistent in production construction.

See case profile for officially using an example number and the cutout conclusion `TEL` Grouping and E2E coverage matrix. New and old run time differentials, atomic regression case and automated layering [`conversation-telemetry-differential-regression-plan.md`](../testing/conversation-telemetry-differential-regression-plan.md).

## Memoory Switching Dimensions (2026-09-17)

`send_btn`,`message_completion`,`agent_step` It's... `eventExtraDetail` Organisation `memory_enabled`:`"1"` Turn it on, turn it on. `"0"` Close, `""` For old CLI/The old facts did not provide the status. It only indicates the App Memoory settings that were used when the session run instance was created, not the CLI I'm sorry, I'm sorry, I'm sorry, I'm sorry. Do Not Add read/write Indicator, do not change the memory switch behavior.

The only data source is CLI `PixCodeProtocolSessionRecord.memoryEnabled`, do not read the current App settings when sending or finishing. An intermediate change in the user setting does not change the inventory run example; New/cold recovery example uses its creation period value.

```text
Session recording memoryEnabled
  ├─ accepted command ACK → prompt seed → send_btn / completion / agent_step
  └─ live turn.started → background task seed → completion / agent_step
                           └─ child step inherits the value of prompt from source
```

ACK Increase optional boolean with live telemetry fact `memoryEnabled`; Missing to keep unknown, not default closed. New / Constituent Side Talk ACK Reads the records of the session of the result, and normally sends the records of the session of the target. Before ACK (b) The ordinary fact that it continues to use the existing pending fact buffer; Child start-up fact follows the parent session field directly without waiting ACK;♪ Heavy ♪FIFO No change in workspace status. Send_btn; Son Agent The switch that inherits the source prompt does not use its own memory tool as a switch. The transmission only adds no textual metadata. CLI snapshot/History recovery does not repair telemetry fact. Desktop maintenance `desktop-continuous` Live reporter, phone. `web-remote-replayable` Do not install a reporter; Scanning's far away. completion/step Overrided by the executive service (see section below), ACK Compatible new fields at both ends.

Acceptance and inspection: three events of equal value for each on/off; Set the example of stock after change does not drift; (a) Succession of the back wheel and detached child; The fact is earlier than ACKRepeat. ACK (b) To remain unchanged; Old CLI Leave blanks; Non-bolean protocol value is rejected. Current Memoory E2E Add the three event assertions of default closure and opening of a new session.

### This validation of the boundary

- 2026-09-17: Root engineering and engineering CLI typecheck, root lint, architecure changed through.
- UI/112 individual checks of agreements; gateway/workflow fact returns 108 passed, 1 failed. Failures are established. `Core admission ACK don't wait TurnStarted projection;old revision retry/file rewind Only stale`, using unmodified running again still has the same failure.
- CLI Lint Unmodified Existing Documents `max-lines` Error blocking.
- Memory WDIO It's... `before all` Full was not selected access/yolo Model, no new burial site assertion; This operation cannot be used as end-to-end evidence for desktop opening/turning. Cell phone remote control did not perform new live machine verification, original reporter desktop-continuous The border remains unchanged.

## Scanning remote control enforcement statistics (2026-10-23)

Scanning or copying links to enter Web Remote Control is recorded by the executive service. `message_completion`,`agent_step`, along the PC existing TelemetryCore /event/report Delivery. This increment is not reported `send_btn` No new cell phone. SDK/(a) Equipment identification/account authentication agreement; Public equipment and accounts remain at the current calibre of the PC. `client_kind=mobile` In this function, the code remote control input channel is not used to distinguish between native App and mobile browsers; `message_source` Keeps the details of the backstages of Chat / scheduled_task / off_peak_task / background_task / command. `workspace_kind` / `remote_kind` denotes the execution location, which is in contact with the client's source.

```text
Trusted remote attachment → Host overrides inputOrigin → original CommandInbox admission / input intent
 → live turn.started(inputOrigin, execution configuration) → Execution service unique telemetry aggregator
 → step / turn final state → Host event → Desktop main → Existing TelemetryCore delivery and retry
Desktop continuous → original UI reporter; mobile phone replayable snapshot / recovery → only projection, no supplementary reporting
```

- Every order is trusted. clientMode Determines the source and cannot read the end-end of the " Current Cell Phone Online " or session. Overwrite createSession Start, start, start. sendText, goal, edit/retry; Queue to raise the original input source, which cannot be covered by the lifter.
- Reuse existing pure-to-total algorithms, not extrapolated from UIrows token/step, does not create a second operation. Cell phones are disconnected, page cut and desktop pane are not mounted/unmounted without destruction of the executive side returner.
- (a) Backstage notification that the total number of ratifications will be counted only for the actual implementation round; Keeps a mobile when the batch contains a cell phone trigger to avoid missing the remote control source in combination. Whole traceContext It is also transmitted to the combined and subsequent goal automatic wheels and does not return to the single source of the first notification.
- One of the centralizers of the same service workspace; Son Agent / Workflow step attributes the parent message; Desktop reporter no longer consumes remote control facts that are being taken over by the executive side. Users continue with the same session while continuing with the same desktop statistics.
- To repeat it. eventId, sessionId/sourceCommandId, step_id; Try again ACK, Queue up, snapshot restoration without recounting.
- This machine and the remote source are all reunified at the actual Live ingest. It's open through a declaration of independence. Host-only Event, old Source does not subscribe to an unknown event and the source must be upgraded before the remote working area can be covered.
- The implementation of the facts is not sustainable: PC/(a) The fact that the implementation process was not yet complete and lost during the process ' s collapse was not fully committed; The incidents that have been handed over to Main continue to use the original delivery and retest mechanisms and do not add a new, lasting backup queue. The disconnection of mobile phones does not in itself affect the still-operating implementation service statistics.
- Main synchronizes the complete delivery of Promise to the TelemetryCore pending collection when remote events are in line; Normal exit follows a 2-second drive budget covering events that are still queued in dispatcher and do not reschedule for each event. The order is "Receiving the registration complete Promise Queue Sending Moving out of pending" and exit is allowed beyond budget.

Receiving and inspection: No UI reporter to start/resumer successful, unsuccessful, cancelled; Tools/models/back and back tables Agent/workflow; (b) The end of the cell phone break-up; PC/mobile (b) Interlocutory with session; Different workspace isolation; Repeat live fact, queue up and restore without repetition; Do not create send_btn; (a) The customer's source of forgery is covered by Host; Host Main final payload both events containing clit_kind=mobile, and Token/The steps, message_source are consistent with the original algorithm.

## Message Headline Attribution (2026-11-10)

Add six string properties to the list: `is_first_message`(1/0/unknown),`send_mode` (direct/queued/unknown),`ttft_output_kind`(reasoning/text/tool/none/unknown), `ttft_request_id`,`ttft_input_tokens`,`ttft_cached_input_tokens`. Request ID/Token (a) an unknown, empty string, without forgery 0; Confirms that the cache in the usage can be read to 0 before writing "0". Old client missing facts to keep unknown/Empty values; The compatibility entrance only records unknown when the first call is made, but no type is available.

`isFirstMessage` In the old one. `turn.started` I'll see the rules for sending and receiving. [PixCode Protocol "Systems of the compatibility round"](../pixcode-protocol.md).

```text
CLI persistence session_input → TurnStarted
 → Original turn.started → Standalone turn.admission (same ordered notification connection)
 → App is merged into internal ConversationTelemetryInput → shared unique owner / original bounded buffer
 → First output freeze requestId + kind → Independent model.request.metrics backfill → completion
```

The first is based on this session to sustain the admission record and includes cancellation/fail early input; Restart, out without reset. Unknown, not from renderer cache, when no history or old history/import session is available to support the first entry. Queue by intent.admittedDelivery (b) A team is to be formed to preserve the facts; -Guide keep unknown. Unknown contains both the lack of knowledge and the absence of the old client, which cannot be interpreted as a pure missing rate; General direct/queued The analysis should be a separate column unknown, not extrapolated from message_id. And workspace with owner monopolistic statistics, desktop continuous and mobile phones are replayable without swapping to restore borders.

♪ The first ring is on the existing ♪ thought/text/tool The decision is recorded once and the subsequent request/sub-agent cannot be covered. Token only matches the primary model that produces the first output. requestId, allows usage earlier than the tool event; Missing cache usage does not use the compatible zero value of the cumulative value. Existing cumulative Token, Models and TTFT The calibre remains unchanged.

Receiving and inspection: First article/follow-up/restart/old history, direct/queuing promotion, reflection/text/tool first, no output, request for retest, usage first/late/lost, master Agent Multiple requests for isolation from child usage; Eventually, the Payload Six Fields are the same. Analyse sifting first TTFT>=0; Cache sub-barrel sifts other than the first page, request input>0 and Cache is not empty, as requested cache/input (a) Calculation; Report unknown to missing ratio.

This is the acceptance (2026-11-10, Asia/Shanghai): CLI Targeted and affected returns 57 passed, actual running evidence and border coverage[Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md#message-ttft-attribution2026-11-10).

### Cross-Regular Compatibility Amendment

`conversationTelemetryFact` \_Other Organiser \_Other Organiser First article/dispatch only for newly independent notifications `v4/telemetry/turn-admission` , the old App ignores the unknown method. Token, reset. `model.request.metrics` optional inputTokens/cacheReadTokens, cacheTokens Retaliation is consistent with the cumulative calibre; usage.delta No new fields, no change in the cumulative amount. New App + Old CLI If you are missing, keep it while adding facts. unknown/Empty value, not guess the amount requested from the cumulative amount.

App Service merges three verified notifications into internal control TelemetryInput, as in previous connection-scoped desktop-continuous Door-ban and execution sideremote owner diversion; No expansion of the Wire union, no new reporter. CLI First. turn.started Send another admission, remote execute owner as the former is registered as belonging. The engine's on the same side. pendingFacts Processing additional information in buffers earlier than ACK/started (b) The situation; To distinguish between heavy keys, notify categories, allow co-source started/admission, completed/metrics Shared eventId. The final report will not be supplemented.

The direction of the request for review SharedVitest overtook requests for retry, usage first/late, no output, sidecar unopposed, no old admission CLI, admission and started the sequence, repeat events and end-of-life late. This explicit test exception covers this module only and does not reopen the full-volume business line detection found in App. CLI Freezing old wire fields White list to verify new normalizer turn.started/usage.delta It's still acceptable to old stract consumers.

## Edit re-issuing and returning (2026-11-17)

Edit Redeal `editUserQuery`...................................................................................................................................... `send_btn`, complement, step, three add `send_type=normal|edit`; Documented conflict ACK No seed, send the funnel down. `blocked`. Add `/event/report` Events `conversation_rewind` Record editing re-issuing / Only revoking the result of the file and the number of times the document was returned. No change. CLI Protocol with fact union. Fields and calibrations[Operational quality control](./business-monitoring.md#operational-quality-control).

## Authorized window results (2026-11-17)

Add `/event/report` Events `permission_prompt_result`, is reported once by the UI after the desktop authorized window response command returns, to record options, tools, whether to write reasons for rejection and the length of the waiting period. No change. `permission.lifecycle` fact and CLI Agreement. See fields.[Operational quality control](./business-monitoring.md#Authorization pop-up window result permission_prompt_result2026-11-17).

## Reasons for tool failure (2026-11-17)

`agent_step` Add `error_code`\_Other Organizer `tool.lifecycle` Final fact existing `errorCode`♪ By the way ♪ `PixCodeToolCallUpdate.errorCode` Take it to the tool step exit, report it locally by white list and not in the original language. No change. CLI Protocol with fact union. See you at the value.[Operational quality control](./business-monitoring.md#operational-quality-control).

## Workflow run results (2026-11-18)

Add `/event/report` Events `workflow_run_result`:`workflow.lifecycle(run-settled)` Each settlement is submitted with a run-end, stop-list value and sub-agent number, not dependent on run-agents; The original sub-agent summary is the same. No change. CLI Protocol with fact union. See fields.[Operational quality control](./business-monitoring.md#operational-quality-control).
