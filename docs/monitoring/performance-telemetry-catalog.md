# Performance Embedded Event Dictionary

> Cross-channel quick check list, answer "What are the sites of performance-related burial and what are they reporting?" I'll see you at the level of the caliber. [performance-monitoring.md](./performance-monitoring.md); This table provides indexing and field quick checking only. CLI Agent Model API Otel Unified observation [CLI Agent Telemetry Development Guide](../trace/cli-agent-telemetry.md); Deployment side configuration ARMS OTLP Effective thereafter. Data divided into four channels: - **ARMS(main process)**`@arms/rum-electron` `sendCustom`, process level stability / resources / networks; PixCode CLI Resources by CLI Transferred from sampling to Main. - **ARMS(renderer/UI)**:`reportArmsCustomEvent` → IPC → main `sendCustom`,`group=ui_perf`. - **ARMS(CLI Agent)**:`@pixcode/telemetry` → OTLP/HTTP Protobuf, model Logical Call/Physical Attempt. - **`/report`(agent_trace)**:`reportAppTelemetryEvent`, the quality and time of the message link,** ARMS**. **V4 connection code**: chatting `/report` and renderer ARMS I'll see you at the restoration. [conversation-telemetry-v4.md](./conversation-telemetry-v4.md). It's all right to get through. live-only fact feed connect, not from initial/recovery The projection supplement.

## `/report` Local log boundaries

- `TelemetryCore` Do not print a request, complete payload, response, responder or original error in a local log.
- All attempt failed to record only one dissensitization warn; Fields are limited to event names, events IDs, number of attempts, status classification and time-consuming. Retry the test in turn to use only the development-state debug. I'll see you on the full delivery contract. [event-report-delivery-reliability.md](./event-report-delivery-reliability.md).
- The failure continues to be handled by the caller following the original Promise rejection path; There's a re-test that doesn't change. `device_mid` Persistence or daily-active Go semantic.
- `message_completion` / `agent_step` The addition of local console or landing logs for each reported high frequency event is prohibited.

## Public dimensions

| Channels              | Automatically carry dimensions                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| ARMS main             | `platform` / `app_version` / `arms_env` / `device_mid`(+ individual group dimensions, see below)                                                  |
| ARMS ui_perf          | Ibid.+ `renderer_id`(by main) IPC Handler Completion)                                                                                             |
| `/report` agent_trace | `model_name` / `model_provider` / `ask_mode` / `agent` / `talk_id` / `message_id` / `workspace_kind` / `remote_kind`(version injected from back)  |
| ARMS CLI Agent        | `service.name=pixcode-cli-agent` + `uid`(hash)/ `device_mid` / `session_id` / `turn_id` / `trace_id` / `rid` / `operation` / `provider` / `model` |

---

## I. ARMS Stability `group=stability`

Speciality: `scene_lifecycle`(cold_start / runtime / app_quit / update_install),`scene_window`(main / process_monitor / other).

| Events                     | value           | Reporting                                                                                                                                                                                                     | Trigger Condition                                                                                                                                      |
| -------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `perf_app_start`           | —               | Cold startup count (Crash-Free The denominator. Tie it. `device_mid`)                                                                                                                                         | Main Window `did-finish-load` Delay**3.2s** (a)`PERF_APP_START_AFTER_VIEW_MS`)                                                                         |
| `perf_crash`               | `1`             | `crash_scope` / `crash_cause` / `crash_source=electron_callback` / `crash_id` / Compatible Fields `crash_kind`                                                                                                | `render-process-gone` / PixCode Host `child-process-gone`; Every Electron returns to report once.                                                      |
| `perf_agent_start`         | `1`             | `runtime_instance_id` / `runtime_generation` / `provider`                                                                                                                                                     | Agent Subprocess Successfully Trigger Node `spawn`                                                                                                     |
| `perf_agent_ready`         | `1`             | `runtime_instance_id` / `runtime_generation` / `provider` / `startup_duration_ms`                                                                                                                             | Agent Runtime First time passed provider/model Doors are forbidden.                                                                                    |
| `perf_agent_crash`         | `1`             | `runtime_instance_id` / `error_name` / `error_code` / `error_message` / `error_stack` / `error_fingerprint` / `exit_code` / `signal` / `uptime_ms` / `crash_phase` / `termination_class` / `diagnostic_class` | Host Management Agent (a) Exit when there is no active intention to withdraw and no controlled termination of the exclusion; Every runtime, just once. |
| `perf_agent_spawn_error`   | `1`             | `runtime_instance_id` / `error_name` / `error_code` / `error_message` / `error_stack` / `error_fingerprint` / `runtime_generation` / `diagnostic_class`                                                       | Agent command/cwd spawn failed                                                                                                                         |
| `perf_mcp_process_start`   | `1`             | `mcp_id` / `mcp_instance_id` / `mcp_source` / `mcp_isolation` / `runtime_surface`                                                                                                                             | Formal stdio MCP Complete Connection and `tools/list`; Version detection program                                                                       |
| `perf_mcp_process_crash`   | `1`             | Start ID + `exit_code` / `signal` / `uptime_ms` / `affected_session_count`                                                                                                                                    | Started stdio MCP Unexpected withdrawal; Active recovery is done                                                                                       |
| `perf_mcp_session_startup` | `process_count` | `session_id` / `configured_count` / `connected_count` / `process_count` / `failed_count`                                                                                                                      | The first time each session MCP startup snapshot                                                                                                       |
| `perf_anr`                 | `duration_ms`   | No response time                                                                                                                                                                                              | `webContents` `unresponsive` Continue ** 5s**`STABILITY_ANR_THRESHOLD_MS`)                                                                             |
| `perf_freeze`              | `duration_ms`   | Length of freeze (not occurring during period)                                                                                                                                                                | `unresponsive` Continue **30s**`STABILITY_FREEZE_THRESHOLD_MS`)                                                                                        |
| `perf_app_exit`            | `exit_code`(=0) | `exit_kind=normal`                                                                                                                                                                                            | `before-quit`                                                                                                                                          |
| `perf_process_exit`        | `exit_code`     | `exit_reason` / `process_role`                                                                                                                                                                                | Sub-process / Rendering Process Abnormally Exit                                                                                                        |

SDK Original Crash, no. `sendCustom(group=stability)`, using a separate event contract:

| `event_type` | `type`  | `source`        | Reporting                                                                                                                                                                              | Trigger Condition                                                                                                                                                                                      |
| ------------ | ------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exception`  | `crash` | `crashReporter` | `crash_scope=app_native_process`(only) `native_dump_process_role=main`(b) or `native_dump_unattributed` / `crash_cause=native_crash` / `crash_source=crash_reporter_dump` / `crash_id` | A dump. `binary_images` (a) The name of the hit product application or the real runtime exe name; Keep as the main process role mark only if you confirm the product binary `native_dump_unattributed` |

Achieved:`packages/desktop/src/main/desktopStabilityTelemetry.ts`, `packages/desktop/src/main/appARMSBootstrap.ts`

---

## II. ARMS Resources `group=resource`

Resource links from v3.12.1 Complete sampling, aggregation, failure semantics and acceptances [Overall process CPU / Memory monitoring sites](./process-resource-telemetry.md). Production of polymer windows for 5 minutes, development of construction and E2E 1 minute; Bash completes the event instantaneously. All equipment, all role acquisition. All three incidents. `platform`,`app_version`,`arms_env`,`device_mid` Four global properties, with a maximum of 20 combined with the following event properties; And undefined doesn't send. CPU is the percentage of the whole machine consolidated, the memory unit KB. `platform` / `arch` / `logical_cpu_count` / `total_memory_gb` Description of the process's actual running machine, remote CLI / MCP Overwrite desktop defaults; `app_version` It is a desktop version for reporting.

Role vocabulary: `main`,`renderer_main`,`renderer_guest`,`gpu`,`chromium_other`,`host`, `scheduler`,`cli_chat`,`cli_aux`,`mcp`. Main `getAppMetrics()` Chromium per 10 seconds CPU / RSS Node takes his own head every 60 seconds with the main renderer; CLI Every 60 seconds you take it. MCP Generic process probes are used every 5 minutes. Main zero external process; Number of threads, GPU Display, disk IO and 10% role samples have been deleted. Local `[memory]` Logs continue to use telemetry re-reads. See[Process memory local diagnostic logs](./memory-diagnostics-log.md).

### `perf_process_window`

Each character / runtime Surface/ Runner group is 1 in 5 minutes; MCP Press mcp_id to group. `value=cpu_percent_mean`. Node with renderer_main maximum 20 properties (heap omitted when no reading), mcp 19 properties, other Chromium role 18 attributes; White list and a collection of 21 items does not represent a single message for 21 items.

| Category   | Properties                | Annotations                                                                                                   |
| ---------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Dimensions | `process_role`            | Table 10 Enumeration Values                                                                                   |
| Dimensions | `runtime_surface`         | `local` / `remote`                                                                                            |
| Dimensions | `arch`                    | Operating machine structure                                                                                   |
| Dimensions | `logical_cpu_count`       | Runner Logical Numeric Number                                                                                 |
| Dimensions | `total_memory_gb`         | Run mechanical physical memory, fetch GB                                                                      |
| Dimensions | `mcp_id`                  | Only `mcp` Role                                                                                               |
| Status     | `background_ratio`        | 0 to 1, two decimals                                                                                          |
| Status     | `uptime_minutes`          | Number of minutes running the oldest process in the role                                                      |
| CPU        | `cpu_percent_p95`         | Roles in Window Total CPU P95                                                                                 |
| CPU        | `cpu_percent_peak`        | Roles in Window Total CPU Maximum value                                                                       |
| Memory     | `rss_kb_total_mean`       | All Processes within Role RSS Average of the sum                                                              |
| Memory     | `rss_kb_total_peak`       | All Processes within Role RSS The maximum value of the sum                                                    |
| Memory     | `rss_kb_max_process_peak` | Single Process in Window RSS Maximum value                                                                    |
| Memory     | `heap_used_kb_mean`       | Node and renderer_main only; Multiprocess to take the maximum single process to average each reading received |
| Memory     | `heap_used_kb_peak`       | Idem, take maximum value                                                                                      |
| Quality    | `process_count_peak`      | Maximum number of processes in which the character survives at the same time                                  |
| Quality    | `sample_count`            | Number of samples in the window; I don't know what to do with it. CLI Role Expected 5, mcp is 1               |

### `perf_system_window`

Every five minutes for each desktop device, `value=app_cpu_percent_mean`, fixes 17 properties. Chromium uses the same tick exact sum. CLI / MCP Using the latest sample (120/600 seconds of expiry); Remotely excluded.

| Category         | Properties                                      | Annotations                                                                                                                     |
| ---------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Dimensions       | `arch`,`logical_cpu_count`,`total_memory_gb`    | Desktop                                                                                                                         |
| Status           | `background_ratio`,`app_uptime_minutes`         | `background_ratio` Same as the role event; Time running process duration for taking a main                                      |
| The whole plane. | `system_cpu_percent_p95`                        | `os.cpus()` Difference                                                                                                          |
| The whole plane. | `system_free_memory_kb_min`                     | Inside windows `os.freemem()` Min                                                                                               |
| Apply            | `app_cpu_percent_p95`                           | All of them. PixCode Total process                                                                                              |
| Apply            | `app_rss_kb_total_mean`,`app_rss_kb_total_peak` | Chromium system is accurately aggregated every 10 seconds, plus CLI and MCP Last known sample.                                  |
| Apply            | `process_count_total_peak`                      | All of them. PixCode Process Peaks                                                                                              |
| Quality          | `sample_count`                                  | First tick none CPU Baseline does not produce samples, 5 minutes window expected 29                                             |
| Quality          | `telemetry_self_ms`                             | The milliseconds of wall clocks are accumulated for sampling and polymer codes on the side of windows.`performance.now()` Count |

### `perf_tool_exec_resource`

Every running Bash for 15 seconds is reported on time when it's done. `value=duration_ms`. Not Windows is 12 properties; Windows does not have two testee properties, 10 properties, sample_count=0.

| Category   | Properties              | Annotations                                                                |
| ---------- | ----------------------- | -------------------------------------------------------------------------- |
| Dimensions | `runtime_surface`       |                                                                            |
| Dimensions | `tool_name`             | First fixed `bash`                                                         |
| Dimensions | `exit_kind`             | `completed` / `timeout` / `killed` / `error`                               |
| Command    | `tree_rss_kb_peak`      | Command Process Tree RSS The peak of the sum                               |
| Command    | `tree_cpu_time_ms`      | Command Process Tree Cumulative CPU Time; and `duration_ms` Freeness ratio |
| Command    | `sample_count`          | Number of samples taken                                                    |
| Context    | `cli_rss_kb`            | At the end of the order. CLI Self RSS                                      |
| Context    | `system_free_memory_kb` | Retention of entire memory at the end of the command                       |

### Discontinuing Resource Event

| Events                 | Discontinuing version and substitution                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `perf_resource_window` | ** Since v3.12.1 (b) Stopping operations**; By Role Level `perf_process_window` With Device Level `perf_system_window` Replace |
| `perf_resource_agent`  | ** Since v3.12.1 (b) Stopping operations**; By `perf_process_window` It's... `cli_chat` / `cli_aux` Role Replace               |
| `perf_mcp_memory`      | ** Since v3.12.1 (b) Stopping operations**; By `perf_process_window` It's... `mcp` Role Replace                                |

### Independent Resource Event

`perf_resource_pixcode_data_size` Keep Local PixCode Data root logical byte calibres, maximum 24 hours per device, see[PixCode Data Directory Occupancy ARMS Report.](./pixcode-data-size-arms-telemetry.md). Even earlier. `perf_resource_cpu` Waiting for historical queries only. MCP See three stable life cycle events.[MCP Process ARMS Observability](./mcp-process-arms-telemetry.md).

---

## III. ARMS Network `group=network`

** 5min polymer** (dev 1min). Every one `{transport, interface}` Send only one `perf_network_window`, combines a global properties with up to 20 properties. HTTP path keeps only static route sections for visible registration, and other paragraphs are templateed; Any local absolute path to `local_file`; RPC=`channel.command`; WS=`web_remote_control.relay`.

| Events                | value            | Annotations                                                              |
| --------------------- | ---------------- | ------------------------------------------------------------------------ |
| `perf_network_window` | duration mean ms | counts + duration peak/p95; HTTP Phases mean; Main error type and number |

Data source: HTTP Parsing ARMS `beforeReport` It's... `api` (a) Events; RPC Through Host `NetworkTelemetryChannelServer` (b) Remittance; WS from remote control play. Achieved:`desktopNetworkTelemetry.ts`,`networkTelemetryAggregator.ts`,`packages/rpc/src/network-telemetry-middleware.ts`,`hostNetworkTelemetry.ts`

---

## IV. ARMS Side UI Performance `group=ui_perf`

Renderer side burial site, all taken (100%).

### 4.1 Commence a phased phase (7, 1 for each cold start), `session_id` Association with Commencement)

| Events                            | Value measurement segment                                                      |
| --------------------------------- | ------------------------------------------------------------------------------ |
| `perf_ui_launch_to_input`         | **General**: process creation (`getCreationTime`) input box available          |
| `perf_ui_launch_electron_init_ms` | Process Create Main JS                                                         |
| `perf_ui_launch_app_ready_ms`     | main JS → `app.whenReady`                                                      |
| `perf_ui_launch_window_ms`        | `whenReady` → `loadURL`                                                        |
| `perf_ui_launch_renderer_load_ms` | `loadURL` bundle execution                                                     |
| `perf_ui_launch_react_commit_ms`  | Book React first                                                               |
| `perf_ui_launch_startup_gate_ms`  | React committee input box is available (Access / program / workspace restored) |

### 4.2 Session First open (up to two per logic)

| Events                        | value      | Critical issues                                                                             |
| ----------------------------- | ---------- | ------------------------------------------------------------------------------------------- |
| `perf_ui_session_open_start`  | `1`        | `session_open_id` / `session_id` / `open_kind` / `open_trigger` / `client_mode`             |
| `perf_ui_session_open_result` | `total_ms` | `status` / `session_open_id` / `session_id` / Host/CLI/Renderer Phase time-consuming fields |

Sentry: a negative (cross-process clock deviation) or total length > ** 300,000 ms**`LAUNCH_TO_INPUT_SANITY_MAX_MS` ** Whole batch of discards**. Unlogged (WelcomeScreen) is not reported. Old `perf_ui_first_screen` Disused, semantics incorporated `perf_ui_launch_react_commit_ms`.

### 4.3 Message links (simulated from `/report` It's... `message_completion`, no new timer)

| Events                     | value                                                                  | properties                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perf_ui_first_token`      | First token delay ms                                                   | `model` / `talk_id` / `message_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `perf_ui_message_complete` | Message to End ms                                                      | `result` / `model` / `talk_id` / `message_id`                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `perf_ui_stream_stall`     | Real standstill ms (flow adjacent text chunk interval > ** 3,000 ms**) | `stall_ms` / `waiting_tool` / `model` / `talk_id` / `message_id`(Chattering end chunk, ♪ Can't get left ♪                                                                                                                                                                                                                                                                                                                                                                                                        |
| `perf_ui_tool_call_detail` | Tool terminal time-consuming ms                                        | `tool_name` / `status` / `talk_id` / `message_id` / `tool_call_id` / `parent_tool_call_id` / `child_tool_call_id` / `child_session_id` / `agent_id` / `agent_type` / `total_ms` / `permission_wait_ms` / `command_run_ms` / `first_output_ms` / `no_output_ms` / `timed_out` / `command_name` / `command_category` / `command_count` / `command_status` / `fs_read_ms` / `fs_write_ms` / `patch_match_ms` / `file_count` / `total_bytes` / `max_file_bytes` / `hunk_count` / `match_attempts` / `workspace_kind` |

`perf_ui_stream_stall` Boundaries: do not count during the time the tool is called (`tool_call`/`tool_call_update` On arrival `clearStreamStallTracking`); threshold `STREAM_STALL_REPORT_THRESHOLD_MS=3000` Just do the reporting gate, Value for real intervals. `model` Take the current programpt active `model_name`(`getActivePromptModelName`, chunk itself without a model), leave no space for active prompt. Render Cardon longTask) by ARMS Browser SDK Automatically collect, not manually buried here.

`agent_step` Only keep the details in `/report` It's... `agent_trace` (b) Chains; ARMS RUM No more step-by-step, avoid scaling up a long message by step IPC and customize the number of events. RUM Side through. `perf_ui_turn_breakdown.agent_step_cnt`, head token, end to end, flow stop and tool terminal events for low frequency attribution. CLI It's a direct report. `pixcode.agent.step` Otel Span [CLI Agent Telemetry Development Guide](../trace/cli-agent-telemetry.md) I don't want to go through this. IPC/RUM It's a chain, and it's not worth it. `/report agent_step`. `perf_ui_tool_call_detail` Just a mirror tape. `raw.result.perf` The tool's final. The subagent imrror child tool will bring the parent-child field and the silo will get the father `Agent` It's... `tool_call_id` After that, ARMS Center `parent_tool_call_id` (b) Lower drilling tools; Non-subagent tools are empty.

`command_name` Only the static executable name of the command registry is allowed to be made public or `empty` / `compound` / `other` Fixed barrel. `command_hash` Discontinuation since 2026-07-27 RUM/ARMS: Even if it is cut off, Hash will create a high base figure and may be rechecked through a common command dictionary; This field is only left in CLI Locally structured diagnostic objects. CLI OTel Agent Trace is the new primary source of the reliability of the tool. RUM The event is compatible with the short-term double-run, followed by the migration of the panel before repeating the field/incident.

`model` and `chat_error_banner.model_id` Share the same white list: only the built-in stabilization model ID in the telemetry visible white list is allowed, customizing the model of provider (`custom:<providerId>:<modelName>` Encoding Values, `<providerId>/<modelId>` The part of the compound value Central African internal provider, and the internal provider unticked whitelist model, to be used as `custom`; Leave empty when missing. Achieved by `@pixcode/shared` It's... `sanitizeTelemetryModelValue` Shut up. `uiPerfArmsTelemetry.emit` Align rewrite before sending `model` attribute, the caller does not need to be handled separately. White List source and built-in double-name space (Run-time) `account:*` Identity with old report `builtin:*` I'll see the rules for the determination. [plan-usage-arms-telemetry](./plan-usage-arms-telemetry.md). Achieved:`packages/ui/src/lib/uiPerfArmsTelemetry.ts`; The V4 entrance is driven by workspace telemetry subvisor.

### 4.4 ARMS SDK longTask Auto Events

| Fields                             | caliber                                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `event_type=longTask`              | Browser SDK Automatically collects the rendering of the main route of the Cardon event.                     |
| `duration` / `fps` / `source`      | SDK Original field, `source` Yes. `LoAF` or `rAF`.                                                          |
| `properties.loaf_script_count`     | SDK `snapshots` The number of bars within, up to five.                                                      |
| `properties.loaf_top_duration_ms`  | Top attribution time-consuming ms, rounded and non-negative.                                                |
| `properties.loaf_top_invoker_type` | `user-callback` / `event-listener` / `script` / `unknown`; rAF Missing `invokerType` Time-at-time `script`. |
| `properties.loaf_top_share_pct`    | Top Attribution longTask Total `duration` (b) Percentage integer; The total length is 0 if it is invalid.   |

Privacy boundaries: no original script name, script URL, file path, self, stack or source segment writing `properties`;`snapshots` Do not fill fields when missing or parsing failed.

---

## V. ARMS Visible UI Error `group=ui_error`

| Events              | `surface`                    | Trigger caliber                                                       | Go to the heavy caliber.                                           |
| ------------------- | ---------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `chat_error_banner` | `chat_input_error_banner`    | Enter the wrong banner above the frame that is real after suppression | Same Composer Mount task/code/trace/message Fingerprints once.     |
| `chat_error_banner` | `session_subscription_error` | Formal Session Can not get folder:%s:%s                               | The same sessionPane track session/code/message Fingerprints once. |

Organisation `chat_error_banner`, avoids a second "user-visible chat" calibration on the dashboard; Pass. `surface` Distinguishing input box error from page-wide subscription error. Events must remain structured `error_code`, `fault.subscribe.sessionNotFound` Wait. reasonCode Not just buried in the message. Backstage pane, pre-heat draft silent retreats and errors that are inhibited by product logic are not exposed.

Windows desktop exit confirmed (Main) `lifecycleScene=app_quit` After that, the Host cleanup may cancel the runtime handshake. If Main receives it later `name=chat_error_banner`,`group=ui_error`, `surface=session_subscription_error` and `error_message` Exact As `Windows runtime start was cancelled` . This is the only custom event that you can skip. ARMS Report. Main must read the current exit status before verifying the event and sending it; No batch time, blurring error or renderer break-up infer normal exit. Still running, exit confirmation cancelled, window closed or `update_install` (b) Any other error, as well as any other error, is reported to the original calibre; Local logs, error displays and reconnections remain the same. Events sent before exit cannot be withdrawn, system terminated and not accessed `app_quit` The scene is not covered by this rule. Start performance event expressed in event field `cold_start` Late startback cannot replace an established exit with a livecycle `runtime`.

Directed acceptance use [`windows-runtime-quit-telemetry.test.ts`](../../packages/desktop/test/e2e/infrastructure/lifecycle/windows-runtime-quit-telemetry.test.ts): Real Electron after normal exit has been completed to test the listener to retain Renderer, by the original IPC Checks with Main Final Event Ring The same cases in operation can be reported, the event will be reported zero times after withdrawal, and the Job control channel error will still be reported after withdrawal. 2026-11-19 Windows x64 Reverse failure before repair, 1/1 after repair `packages/desktop/.e2e-artifacts/desktop-e2e-20261119-024956-546`. This evidence only validates the event in Main and does not state that the real system is off, handshakes are off source or other platform coverage. 2026-11-19 User confirmed positive, reserved infrastructure/lifecycle Scene, independence package. `providerRequestPolicy=none`; Do not add Docker preset or cross platform access. Formal path Windows x64 independent clips playback and default playback 1/1 with pass, 0 skip: `packages/desktop/.e2e-artifacts/desktop-e2e-20261119-030234-095`(Independent packaging) and `packages/desktop/.e2e-artifacts/desktop-e2e-20261119-030343-939`(default playback) Generic transfer and gear check CLI Currently, only the dialogue/plugin fields are covered, and this example follows the manual conversion of non-dialogue examples, and independent independent engineering uses existing access contracts to verify and not expand engineering tools.

Error attribution field is an optional incremental field: `error_source` / `failure_reason` / `provider_scope` / `provider_id` / `model_id` / `provider_kind` / `transport` / `status_code` / `provider_error_code` / `failure_retryable` / `failure_phase` / `failure_exception_kind`.of which `provider_scope` Only `builtin | custom | unknown`; Custom provider `provider_id` Fixed `custom`.`model_id` Allows only the built-in stabilization model ID in the telemetry white list; Model fixed by custom or unticked list `custom`, provider/model Write empty strings when missing. Ban writing custom provider/model Name, base URL/Full URL, header/token(a) The request or response to the text, prompt/tool Content, Stack, complete detail or requestId. The missing field does not affect the sending of the event, nor does it change the behaviour of the wrong display and recovery.

`failure_phase` is fixed Model API This is the first time I've been able to get a picture of my life. `failure_exception_kind` is the low base after the daapter allowlist No original addition name may be uploaded. Dashboard should separate the reston coverage from the diagnostic coverage.

Achieved:`packages/ui/src/lib/chatErrorBannerTelemetry.ts`,`packages/ui/src/v4/ConversationComposer.tsx`, `packages/ui/src/v4/SessionPane.tsx`.

### 5.1 React Wrong Border `group=react_error`

| Events             | value | properties                                                                            |
| ------------------ | ----- | ------------------------------------------------------------------------------------- |
| `perf_react_error` | `1`   | `error_name` / `error_message` / `error_stack` / `component_stack` / `boundary_scope` |

React Wrong Border Intercepting Subtree Rendering Unusual and Preventing Flow `window.onerror`, Browser RUM SDK , and therefore add a separate custom event. `boundary_scope` is the root level `app` or each scoped border name.

Privacy boundaries: `error_message`,`error_stack`,`component_stack` You have to read it before it's filed. `@pixcode/shared` It's... `redactTelemetryText`, with ARMS Automatically capture exception events (%1)[Desensitive Borders](./arms-browser-monitoring.md#automatically capture event desensitization boundaries)) Same set of rules: absolute path to one `{path}` The mailbox should read as one `{email}`, URL Just stay. `protocol//host` It's like a path to reunification, and it's like a document. `{redacted}` / `{secret}`.`error_stack` and `component_stack` There is also a 4000 character limit to ensure that the most recent error is made and the component must go up. De-sensitization only works on the report copy, and local logs and fallback return to the original value.

Achieved:`packages/ui/src/lib/reactErrorArmsTelemetry.ts`,`packages/ui/src/ErrorBoundary.tsx`.

---

## VI. Information links (Cyberline)`/report` anent_trace, non ARMS)

`messageTelemetry.ts` The old format continues to be provided; V4 workspace telemetry majority only consumes live facts, call again `reportAppTelemetryEvent(eventType="agent_trace")`.

| elementName          | Value Nature       | Key Report Fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `message_completion` | End-to-end         | `duration_ms` From sendTime Users to turn terminar visible wall clocks, including front desk Subagent and waiting)/ `time_to_first_token`(not at head token=1)/ `waiting_ms`(all tool status awaiting accumulation)/ `input_tokens` `output_tokens` `reasoning_tokens` `cached_input_tokens` `cache_write_input_tokens` `total_tokens` / `agent_step_cnt`(Current message actual number of step-downs)/ `tool_call_total` `tool_call_failed`(Current message actual exit tool step)/ `generated_code_lines` / `file_change_cnt` / `status` / `error_type`(recognition of failure)`error_msg`[Original: English] `[redacted]` empty string) / `request_time`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `agent_step`         | Step by step       | `step_type`(reasoning / tool_call / generation)/ `loop_index` / `duration_ms`(step wall clocks, including waiting)/ `waiting_ms`(tool status awaiting accumulation, non-tool 0)/ `generation_tail_finalize_ms`(desktops only) `desktop-continuous` General Agent General `task_complete` / `task_error` Write when closing, which means the last one is missing `parentToolUseId` (b) the normal body chunk to the end of the event; Replayable cell phone restores replaying and non-appliable scenes left blank strings)/ `status`(success / fail / timeout)/ `tool_name` / `tool_call_id`(tools step only)/ `agent_id` Father. `Agent` id)/ `is_tool_call` / `model_name` `model_provider` `provider_name`(step associated true request model dimensions)/ `model_request_id` `model_request_count` `token_usage_scope`(The main request is: `model_request`, Front Office Child as `subagent_requests`)/ `input_tokens` `output_tokens` `reasoning_tokens` `cached_tokens` `cache_write_input_tokens` `total_tokens`(complete rest usage belongs to only one step). Just go. `/report`, do not mirror each image ARMS RUM; CLI Otel Step Span; see also Agent Turn Trace Code |
| `context_compaction` | Compression result | `status`(completed / failed / interrupted)/ `trigger` / `reason` / `attempt` / `duration_ms` / `pre_compact_tokens` `post_compact_tokens` `true_post_compact_tokens` / `compact_ratio`(post/pre). Success rate by status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

`message_completion` and `agent_step` You must also carry the same set of dimensions: `workspace_kind`(`local` / `remote`) and `remote_kind`(`ssh` / `wsl` / `docker` / `server`; Locally or empty string when it is not possible to resolve. Both are frozen by workspace attachment and cannot be uploaded `remoteSessionId` High-base number identity, workspace path, host address, etc.

Enter the phase field ()`queuePromptTelemetry` Into `message_completion`):`input_start_time` / `input_first_char_time` / `input_send_time`. `agent_step_cnt`,`tool_call_total`,`tool_call_failed` and article by article `agent_step` Use the same active life cycle; The history of the session assistant message does not participate in the current round count. Skill Tol step always carry `skill_name`(Exactly deciphered by telemetry only; otherwise `unknown`, do not read the requested parameters) and can be carried `skill_qualified_name`,`skill_plugin_id`,`skill_source`; Only `tool_name=Skill` And write when runtime successfully parsing metadata, does not contain Skill Text or description. The front desk, handler, and the backstage, runtime monitor, must receive them first. step/terminal The event is brought into the life cycle and then reported. `message_completion`; Toggle tabs not to allow the same round backstage count to be zero or to miss article by item `agent_step`. All carry `inputId` ............................................................................................... `activeInputId` (a) Consistency; The old input late events are not allowed to take over or contaminate the new prompt step state and count. Old protocol not carried `inputId` , while keeping compatible paths; queued program when sending even if rebound actual inputId, also with runtime `activeInputId` For the ownership Factual Source, cannot get queuing inputId Can not get folder:%s:%s Format achieved: `packages/ui/src/lib/messageTelemetry.ts`; See life cycle and multiple-end boundaries. [conversation-telemetry-v4.md](./conversation-telemetry-v4.md).

---

## VI. ARMS CLI Agent Model API(OTLP Trace)

`service.name=pixcode-cli-agent` No, Electron. RUM `/rum/web/v2`, and do not add a new client database table.

| span.name               | Gravity                                      | Key fields                                                                                                                                                                         |
| ----------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixcode.model.call`    | Once. `generateText/streamText` Logical Call | `operation` / `actor` / `provider_id/kind/origin/route` / `model` / requested/effective thinking / status / duration / TTFT / token/cache / retry recovery / error / `uid/rid/sid` |
| `pixcode.model.attempt` | It's real once. Provider HTTP/SSE Request    | above public dimension + attempt/max / transport / previous request / retry delay / provider request ID                                                                            |

Normal successful call generation of 1 Call + 1 Attempt; Attempt, Company SSE → HTTP Fallback produces two passes `previous_logical_call_id` Linked to Call. All the incidents are Terminal Span, not the Prompt, Header, Provider Options, tool content or by-does SSE Chunk.

Default 5 seconds/ 100 gzip protobuf batch, queue maximum 2,000 or 4MiB; Unconfigured OTLP Time No-op. App RUM SQLite Usage and `/report` The current double-writing is to be followed by a grey-scale reconciliation before long-term replacement ranges are determined.

Achieved:`apps/pixcode-cli/packages/telemetry`,`apps/pixcode-cli/packages/adapters/src/model/runner-status.ts`.

## Coverage and known gaps

- Stability / Resources / Network\*\*: Process complete (CPU / Memory / GPU / crash / ANR /freeze / exit code / network layer time.
- ** Start link**: Process creates splits of "Input" 7 and divides.
- **message link**: enter head token `/report` Step-by-step pause end-to-end context compression; ARMS RUM It's not like you're going to be able to get a lot of work done. CLI OTel Agent Turn Trace is evolving independently.
- ✅ **CLI Model API**: Lord Agent/Subagent/Workflow, Company, Sidecar and the tool callup form Call/Attempt; Flows, success rates, time-consuming, Token/Cache, Retry/Fallback And dissensitization errors. ARMS Aggregation.
- ⚠️ **CLI Model boards to be deployed**: code supports standards OTLP Injecting, but not inside the warehouse. ARMS OTLP (a) Proof; Workspace Watchboards, alarms and... RUM/SQLite The reconciliation still needs to be completed with the deployment of the lateral ash level.
- ** Dust dye uncovered**: `message_completion.duration_ms` / `time_to_first_token` The end is... `task_complete` Reaching Handler, ** does not contain the part of React Rendering Navigator Point**; The delay in rendering the user's perspective is still blind.
- ** Resource does not belong to message**: resource sample 5min aggregate, unable to answer "when sending a message" CPU/Memory peaks."
