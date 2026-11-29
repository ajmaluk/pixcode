# Side UI Performance ARMS Reporting design

> Status (2026-07-15): Implemented, this document is maintained as a historical design record. Current Event Catalogue and Field caliber `docs/monitoring/performance-telemetry-catalog.md` Whichever is applicable; The following old stread hook access point no longer represents the V4 main link.

> Date: 2026-06-16 Responsible: Data and Persistence: four performance sites for Electron renderer (UI) ARMS `sendCustom` Report.

## Background

Existing ARMS Performance reporting system (see `docs/monitoring/performance-monitoring.md` The three main categories of system-level indicators have been covered, all collected in **main process**:

- `group=stability`: Start, crash, ANR, freeze, exit code (`desktopStabilityTelemetry.ts`)
- `group=resource`: CPU♪ Memory ♪GPU, disk, handle, thread ()`desktopResourceTelemetry.ts`)
- `group=network`: HTTP/RPC/WebSocket Quality (%)`desktopNetworkTelemetry.ts`)

** Blank area**: business level UI performance on the side of renderer. For the moment, the only thing that's available is... ARMS Browser SDK Automatically collected webvitals/longTask, and a built-in modular-level business site, helper. The user ' s perceived UI performance (first screen, head token, time-consuming, streaming stops) is not specifically reported.

This design is complete. All in. ARMS `group=ui_perf` Prefix to event name `perf_ui_`.

## Objectives and non-objectives

** Objective**

- Add four UI performance events, reuse existing `reportArmsCustomEvent` → IPC → `armsRum.sendCustom` The link.
- First token / message timed to reuse `messageTelemetry.ts` It's a good value. The mirrors are double-shot. ARMS Do not move the existing `/report` The link.
- All (100%), no sample switches.

** Non-target**

- Do not change existing `message_completion`(`/report`) Report, without prejudice to existing panels.
- No manual rendering of Carden. longTask By ARMS Browser SDK Automatically collected, already `appARMSBootstrap.ts` Open `browserCollectors.longTask`).
- Do not touch Main / preload / IPC Definition of channel - existing `PlatformChannels.ReportArmsCustomEvent` The links have met the needs.

## Report links (existing, reused)

```
UI calls reportXxx(...)
  → uiPerfArmsTelemetry singleton reporter.reportArmsCustomEvent({name, group, value, properties})
  → window.pixcode.reportArmsCustomEvent (packages/desktop/src/renderer/src/main.tsx:147)
  → IPC PlatformChannels.ReportArmsCustomEvent
  → packages/desktop/src/main/desktopMainIpcRemote.ts:119 handler
     Automatically fill in public dimensions: event_name/app_version/arms_env/device_mid/platform/renderer_id/metric_value
  → armsRum.sendCustom({ name, type: "custom", group, value, properties })
```

The public dimension is consolidated by the main handler, which is not filled over again on the UI side.

## Structure: One-point envelope + multi-point call

New `packages/ui/src/lib/uiPerfArmsTelemetry.ts`, exactly following the pattern of where the established business is buried.

- ** Single example reporter**: modular level `let armsReporter: ArmsReporter | null`,`ArmsReporter = Pick<IPlatformService, "reportArmsCustomEvent">`.
- `setUiPerfArmsReporter(reporter | null)`\_Other Organiser `Root.tsx` Injecting/cleaning (by existing reporter injection).
- `clearUiPerfArmsReporterForTest()`: For testing.
- Export one for each event `reportXxx(...)` Function, Internal `buildPayload` + `reportArmsCustomEvent`.
- ** Total try/catch Mis swallowing**: burying failed only `logger.warn`, do not block the main process (this agreement already exists for buried sites).
- Constant concentration definition: `UI_PERF_ARMS_GROUP = "ui_perf"`, event name constant, `STREAM_STALL_REPORT_THRESHOLD_MS = 3000`.

** Why individual cases at the modular level instead of `usePlatform` HOOK**: The trigger points for the four burial sites are mostly not in the context of the React component - on the first screen `main.tsx` Modular Layer, First Token / Timed In `messageTelemetry.ts` Modular layer, stop at the stream handler level. `usePlatform()` Only callable in component/book, which cannot be uniformly covered. The only consistent and feasible way to do this is to have a single module-level case (reporter injected once in Root, directly called by the various branches of the service) and fully co-constructed with the existing business site helper.

## Four incidents

All Events `group = "ui_perf"`,`value` Main indicator (time-consuming ms), broken down `properties`.

| name                       | value                    | Trigger / Data Source                                                                              | properties                                                     |
| -------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `perf_ui_first_screen`     | First Screen Timed ms    | `main.tsx` Module Loading Log Start Existing `"pixcode-react-startup-ready"` The event is the end. | `phase`(optional)                                              |
| `perf_ui_first_token`      | `time_to_first_token` ms | Reuse `finalizePromptTelemetry()` It's a good value. It's a double-haired mirror.                  | `model`, `talk_id`, `message_id`                               |
| `perf_ui_message_complete` | `duration_ms` ms         | Reuse Existing `message_completion` Calculating results, double-haired mirrors.                    | `result`(success/fail/user_interrupt), `talk_id`, `message_id` |
| `perf_ui_stream_stall`     | Period of real pause ms  | > Fluid Period Close chunk interval `STREAM_STALL_REPORT_THRESHOLD_MS`(3000)                       | `stall_ms`, `waiting_tool`, `talk_id`                          |

### 1. Perf_ui_first_screen (first screen interactive time)

- **Strength**`packages/desktop/src/renderer/src/main.tsx` Module loads early recording timetamps `performance.now()`, the modular variable).
- ** Endpoint**: existing `StartupReadyNotifier` Sended after React committee `window` Events `"pixcode-react-startup-ready"`(main.tsx:217-224). Yes. `main.tsx` Intervene the event, calculate `endNow - startNow` And call `reportUiFirstScreen(elapsedMs)`.
- **Note (amended root causes)**`StartupReadyNotifier` , click ReactTree post-order ** Earlier than** `RootInner` effect execution for injection of reporter (pre-brother tree first brush), so reporter remains nult at event time of dispatch - if left in silence `perf_ui_first_screen` ** 100 per cent do not report**. The first screen is only once and the process cannot be repeated. `reportUiFirstScreen` \* Payload**, `setUiPerfArmsReporter` After injection** `uiPerfArmsTelemetry.ts` It's... `pendingFirstScreenPayload`).
- `value` = First screen time-consuming ms.

### Perf_ui_first_token (first token delay, mirror double)

- ** No new timing**. `messageTelemetry.ts` It's... `finalizePromptTelemetry()` Calculated `time_to_first_token`(`firstTokenAt - sendTime`).
- Additional call at value output of Finalize process `reportUiFirstToken({ ttftMs, model, talkId, messageId })`.
- `/report` It's... `message_completion` Don't move.

### 3. Perf_ui_message_complete (temporary-to-end message, mirror double)

- Again. `finalizePromptTelemetry()` It's... `duration_ms`(`finishedAt - sendTime`).
- Additional call in Finalize `reportUiMessageComplete({ durationMs, result, talkId, messageId })`.
- `result` Fetching existing completion status: access / fail / user_interrupt (from) `reportPromptCompletionTelemetry` is the state parameter.

### 4. Perf_ui_stream_stall (flow stoppage)

- ** Decision**: during fluent reception of the body chunk, record `lastChunkAt`. Next chunk arrives if `now - lastChunkAt > STREAM_STALL_REPORT_THRESHOLD_MS`(3,000), report once.
- **value = real standstill duration ms** (`now - lastChunkAt`), non-threshold. Thresholds are used only as reporting gates to block normal shaking.
- ** Status position**: in `taskStreamEventHandlers.ts` Maintain in the logic of receiving chunk per-task It's... `lastChunkAt`; The message is over (teminal handler) to clean up the state.
- ** The tool is not counted during its call**:`tool_call` / `tool_call_update` Call on arrival `clearStreamStallTracking(taskId)`, the first body chunk after the tool is implemented is considered to be the first, not compared with the chunk before the tool - avoiding a standstill of the time-consuming performance of the tool.
- `properties.waiting_tool`: Fixed during the period `false`(pure chunk interval). The attribution of the tool is left to follow.
- ** Semantic Boundaries** (Booking in Surveillance Documents): the root causes of the > 3s chunk interval are usually upstream (model reasoning/net) and not necessarily the customer rendering of Carden; However, the user perspective of the "interface for a long time" is a perceived standstill and is therefore of value to the press. `waiting_tool` Help to distinguish.

## Changes to the list of documents

| Documentation                                              | Changes                                                                                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/ui/src/lib/uiPerfArmsTelemetry.ts`               | ** New**: single reporter + `setUiPerfArmsReporter` +4 report function + constant                                                                                         |
| `packages/ui/src/Root.tsx`                                 | Injection / Cleanup Reporter (by) L150 Existing Reporter Injection)                                                                                                       |
| `packages/desktop/src/renderer/src/main.tsx`               | (a) The start of the first screen of the module layer; Listening `pixcode-react-startup-ready` Count the first screen and report it.                                      |
| `packages/ui/src/hooks/usePixCodeChat.ts`                  | `reportPromptCompletionTelemetry` Endoscope header token / completed ARMS(Reuse) `completionTelemetry.eventExtraDetail` Hold on. messageTelemetry It's a pure calculator) |
| `packages/ui/src/hooks/taskStreamEventHandlers.ts`         | Maintenance `lastChunkAt`, the ultra-threshold is suspended.                                                                                                              |
| `packages/ui/src/hooks/taskStreamEventTerminalHandlers.ts` | Message cleared. `lastChunkAt` Status                                                                                                                                     |
| `docs/monitoring/performance-monitoring.md`                | Add "P0end UI Performance / Group=ui_perf" section                                                                                                                        |
| `packages/ui/src/lib/uiPerfArmsTelemetry.test.ts`          | ** New**: single measurements (similar to buried sites, helper tests), overlay reporter injection, misadventure, payload construction                                     |

## Error Handling

- All `reportXxx` Internal try/catch, Lose only `logger.warn`, do not throw out, do not block the main process.
- Reporter returns directly silently when not injected (null).
- In line with established operations: ARMS The main process (transmitting, rendering, starting) shall not be interrupted by the failure of the burial site.

## Test

- ** Monometric**`uiPerfArmsTelemetry.test.ts`):
  - Reporter calls when not injected reportXxx Don't throw it wrong, don't call.
  - The payload field is correct after injection (name / group / value / products).
  - Reporter is swallowed and not disseminated upwards when dropping the error.
- ** Local Validation** (Develop Build) `arms_env=local`):
  - Start main log `beforeReport` Come on. `custom:perf_ui_first_screen`.
  - Send a message. `custom:perf_ui_first_token`,`custom:perf_ui_message_complete`.
  - Construct >3s chunk interval (slow model or breakpoint) to appear `custom:perf_ui_stream_stall` And, Value is the real interval.
  - Return:`/report` It's... `message_completion` It is still reported independently and the number remains the same.

## Constant

| Constant                           | Value       | Location                           |
| ---------------------------------- | ----------- | ---------------------------------- |
| `UI_PERF_ARMS_GROUP`               | `"ui_perf"` | uiPerfArmsTelemetry.ts             |
| `STREAM_STALL_REPORT_THRESHOLD_MS` | `3000`      | uiPerfArmsTelemetry.ts(modifiable) |

## 2026-06-25 Subsidiarily enhanced complementary design

### Background

3.1.5 Full volume RUM Show Agent/UI Top, slow down on Bash, reasing, promotion, Write, Edit. Existing `perf_ui_first_token`,`perf_ui_message_complete`,`perf_ui_stream_stall` The first token, end-to-end, and end-to-end can be located, but the answer cannot be given in a stable manner "slow queue, model request, retest, tool privileges waiting, tool execution, flow stop or end-to-end completion". Keep Details in & Step `/report` It's... `agent_step` Link, no more mirrors. ARMS, avoid long message magnifying the number of incidents.

### Performance constraints

This enhancement must be subject to the following constraints to avoid a backsliding of the observation chain

- Not token, not every regular chunk; `perf_ui_stream_stall` Still only reports when the threshold is exceeded in the gap.
- End-to-end breakdown only once at the end of each round, reuse `finalizePromptTelemetry()` Calculated fields.
- Do not mirror each image. `agent_step` Present. ARMS;`/report` Keep a step-by-step breakdown. ARMS Only breakdown, tool terminal and standstill events per round are kept.
- The model network status mirrors only low frequency events that have already occurred: Stared / Completed / Failed / Retry_scheduled / stream_stalled.
- High-base segments are reported only for stabilization correlation keys or desensitization/integration values; Not directly report the original command, file path, request header, report body.
- All reports continue to go off. fire-and-forget, failed to record only warn without blocking sending, rendering, sstream processing.

### New/enhanced events during the period

| name                     | value                | Trigger                                              | Critical issues                                                                                                                                                                                                                   |
| ------------------------ | -------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perf_ui_turn_breakdown` | `duration_ms`        | End of cycle                                         | `talk_id`, `message_id`, `model`, `result`, `ttft_ms`, `waiting_ms`, `tool_call_total`, `tool_call_failed`, `agent_step_cnt`, `retry_cnt`, `file_change_cnt`, `generated_code_lines`                                              |
| `plan_request`           | `1` or `duration_ms` | `task_network_debug_status` All Model Network Status | `request_status`, `request_id`, `task_id`, `input_id`, `query_id`, `event_key`, `attempt`, `max_attempts`, `status_code`, `duration_ms`, `delay_ms`, `idle_ms`, `timeout_ms`, `retryable`, `reason`, `transport`, `provider_kind` |
| `perf_ui_stream_stall`   | gap ms               | Neighboring body/thinking chunk Gap Superthreshold   | Increase `chunk_type`, Distinction `message` / `thought`; Still don't record regular chunk                                                                                                                                        |

### Fields that do not need runtime support for the current period

The following fields are key to further locating Bash / Write / Edit and must agent/tool Runtime generation, UI is only responsible for transceiving/image, avoiding miscalculating the total time spent observed by UI as internal stages of the tool.

- Bash:`permission_wait_ms`, `command_run_ms`, `first_output_ms`, `no_output_ms`, `exit_code`, `timeout`, `output_bytes`, `command_category`, `command_name`, `command_count`, `command_status`.
- Write/Edit:`permission_wait_ms`, `fs_read_ms`, `fs_write_ms`, `patch_match_ms`, `file_count`, `total_bytes`, `max_file_bytes`, `hunk_count`, `match_attempts`, `workspace_kind`.

### 2026-06-25 runtime tool phase supplement

Phase II to structure the above-mentioned fields into the results of the tool `perf` fields, as already available `tool_call_result` / `tool_call_update.raw.result.perf` Link to UI. The model does not contain these fields in visible text; They're only for UI, debug, RUM And the session structured projection.

Add ARMS Event:

| name                       | value                                      | Trigger                                                                    | Critical issues                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ------------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perf_ui_tool_call_detail` | `total_ms` or `command_run_ms/fs_write_ms` | Tool Call Final `completed/failed/denied` And it exists. `raw.result.perf` | `tool_name`, `status`, `talk_id`, `message_id`, `tool_call_id`, `permission_wait_ms`, `command_run_ms`, `first_output_ms`, `no_output_ms`, `exit_code`, `timeout`, `output_bytes`, `command_name`, `command_category`, `command_count`, `command_status`, `fs_read_ms`, `fs_write_ms`, `patch_match_ms`, `file_count`, `total_bytes`, `max_file_bytes`, `hunk_count`, `match_attempts`, `workspace_kind` |

Event Volume Limit:

- Each tool is called up to once in the final state.
- No original command, original path, file content, diff content or header are reported.
- 2026-07-27 Discontinuation of privacy review RUM/ARMS Report. `command_hash`. Common commands can be rechecked in the dictionary, and the field creates a high base number; Only open registry whitelists are kept at the remote end `command_name` Low base `command_category`,`command_count` and `command_status`.
- `workspace_kind` Use only `local` / `remote` / `unknown` Low base value.

### Attribution caliber

- `perf_ui_message_complete` Retain it as an overall indicator of experience.
- `perf_ui_turn_breakdown` For the same round. TTFT, permissions to wait, total number of tools, number of failed tools, number of existing fields to level to ARMS, helps to further attribute from total time.
- `plan_request` Expands from only started to a network state full low frequency mirror to answer "Was slow from retrying, failure, late end of provider, or stread stick."
- `perf_ui_stream_stall` Continues to represent upstream flow spacing observed by UI and does not represent React rendering of Carden; React/longTask Still dependent on ARMS Browser SDK Automatic indicators.

## 2026-07-01 longTask Summary of low base factor attribution

### Background

ARMS Browser SDK It's... `longTask` The event will put LoAF/ rAF Attribution Writing `snapshots`, where the LoAF source contains top script clips `duration` and `invokerType`.`snapshots` Yes. SDK metadata fields, default instability to fall into SLS Queryable dimensions; The original script name is directly reported. URL Or the path carries the risk of leaking high base figures and pathways. So the main process `beforeReport` Collected without adding a new event top-5 Attribution Refinement to Low Base numeric segment, merged into the same article `longTask` It's... `properties`.

### Field caliber

| projecttes field        | Type   | caliber                                                                                                                                                                    |
| ----------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loaf_script_count`     | number | SDK `snapshots` The number of bars within, up to five.                                                                                                                     |
| `loaf_top_duration_ms`  | number | Max of attribution `duration`, rounded to ms, negative to zero.                                                                                                            |
| `loaf_top_invoker_type` | string | Source type for top attribution: `user-callback` / `event-listener` / `script` / `unknown`. Missing `invokerType` It's... rAF Source to `script` Illegal count. `unknown`. |
| `loaf_top_share_pct`    | number | `loaf_top_duration_ms / longTask.duration` (b) Percentage integer; The total length of time is missing, non-numbered or not greater than 0 hours.                          |

### Boundary

- Increase only `event_type="longTask"` It's... SDK Automatic event, not passed `sendCustom` Add ARMS Custom events do not change `group=ui_perf` Number of events.
- It's not working. `snapshots` Skip silently while missing or not valid attribution, without prejudice to original longTask Report.
- Do not write original script name, script URL, file paths, stacks, selector or source-code clips; SLS Only the above low-base segments are used for queries.
- It's only one time. longTask The largest sample of internal time-consuming samples is not equal to the full React rendering root cause; Need to combine `duration`,`fps`,`source` and `perf_ui_*` Events judge the impact of user experience.

## Future adjustable items (non-current)

- Stop gate 3000 ms on line is actually distributed (p50/p90/p99 Tighten up.
- HF incidents, if significant, are supplemented by client-end sampling switches.
- First screen subdivided phase (main ready / window creation / React committee), by `phase` The dimensions extend.
