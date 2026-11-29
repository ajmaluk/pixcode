# Performance monitoring

> This post is part of our special coverage Global Voices 2011. See the process resource compact. [Overall process CPU / Memory monitoring sites](./process-resource-telemetry.md). Quality of operations is indicated [business-monitoring.md](./business-monitoring.md). All performance points (message links) `/report` Event name / value / field [performance-telemetry-catalog.md](./performance-telemetry-catalog.md). **V4 connection tip**: main/renderer It's... ARMS Stability, resources and network indicators remain unchanged; Conversation indicator adopted [conversation-telemetry-v4.md](./conversation-telemetry-v4.md) Defined live-only Workspace subvisor connection, no access snapshot/recovery.

## Scope

- **P0 (current)**: Electron desktop ** stability**, ** resource incumbency** and ** network and communications** indicator, data entry**ARMS `@arms/rum-electron`**(`sendCustom`,`group` Yes. `stability` / `resource` / `network`).
- ** Do not do**: Web/Cell phone remote control. RUM, Host/Agent Process ANR,`/report` Business site (in thousands of United States dollars)`app_launch` Do not use the crash rate denominator. Agent Unexpected exit was actively completed by desktopmain `perf_agent_crash` The phone is re-used, shared host, not repeated.

## Border with operational controls

| Attribution to the present document                 | Attribution [business-monitoring.md](./business-monitoring.md)                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| Crash rate, ANR, Crash-Free Hang up, quit the code. | The site of the product, Agent Observable library, App Usage Reliability Panel |

## P0 Stability indicators

### Public dimensions

All P0 Custom Events (P2)`sendCustom`) Carrying:

| Fields                     | Annotations                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `platform`                 | `macos` / `windows` / `linux`                                                                        |
| `app_version`              | `PIXCODE_VERSION`                                                                                    |
| `arms_env`                 | `prod` / `local`(`mapPixCodeEnvToArmsRumEnv(runtimeEnv)`; Local development status fixed to `local`) |
| `device_mid`               | Desktop End Device Identification (Performance)`userData` Path Hash)                                 |
| `telemetry_schema_version` | (a) A caliber version of the stability event; This post-rehabilitation event is fixed as `2`         |
| `scene_lifecycle`          | See table below.                                                                                     |
| `scene_window`             | See table below.                                                                                     |

** scene - lifecycle**

| Value            | Meaning                                        |
| ---------------- | ---------------------------------------------- |
| `cold_start`     | The process is starting cold. `perf_app_start` |
| `runtime`        | General running (default)                      |
| `app_quit`       | User/system exit                               |
| `update_install` | `quitAndInstall` Update installation exit      |

** scene - Windows (first edition)**

| Value             | Meaning                                                |
| ----------------- | ------------------------------------------------------ |
| `main`            | Main Business Window                                   |
| `process_monitor` | Single window for Resources Manager (resource manager) |
| `other`           | Other `BrowserWindow`                                  |

### 1. Crash rate

- **Renderer Crash Rate**: `count(perf_crash where crash_scope=main_window_renderer) / app_start_count`.
- **Native Crash Rate**: `count(crashReporter where crash_scope=app_native_process and native_dump_process_role=main) / app_start_count`.
- ** Determinator**`perf_app_start`, 1 per process `await armsInitPromise` After, main window first screen `did-finish-load` A further delay of approximately 3.2s.
- ** Ban add**: Renderer Crash and Native Crash must be disaggregated by source. Windows leader dump may also contain product exe, the same accident will produce Electron callback and crashReporter dump; There are no shared stabilization incidents IDs, which add up directly to the count.
- ** Not included in Renderer Crash**: `auxiliary_window_renderer`,`embedded_webview` (Page Crash),`host`, Agent Crash, GPU/Utility Can resume exit.
- ** Count**: each Electron `render-process-gone` / `child-process-gone` I'll call you back. No more presses. `crash_kind` Make five minutes of client to heavy. ARMS Network retrying is handled by the service-end event identifier and cannot swallow another real crash with the thick particle size time window of the process.

```text
The same Windows renderer crash
        │
        ├─ render-process-gone ── perf_crash / electron_callback
        │ └─ Renderer Crash rate
        │
        └─ Crashpad dump ─────── crashReporter / crash_reporter_dump
                                   │
                                   ├─ role=main ── app_native_process ── Native Crash rate
                                   └─ unknown/helper ── native_dump_unattributed
                                                        └─ Diagnosis only, no Crash-Free entry

Two separate source events ─ Take the union according to device_mid ─ Crash-Free
             └─ Direct addition by number of events is prohibited
```

**Crash Classification**

`crash_scope` It means "what product process/page collapses,"`crash_cause` It means "why does it collapse". Both are banned from reuse. `js` / `native` Mixed expression.

| Source                                                    | `crash_scope`               | `crash_cause`                                       | `crash_source`        |
| --------------------------------------------------------- | --------------------------- | --------------------------------------------------- | --------------------- |
| Main Business Window `render-process-gone`                | `main_window_renderer`      | `oom` / `process_crashed` / `abnormal_exit` / …     | `electron_callback`   |
| Support windows such as Resources Manager/ Update / About | `auxiliary_window_renderer` | Ibid.                                               | `electron_callback`   |
| Internal Browser `<webview>` `render-process-gone`        | `embedded_webview`          | Ibid.                                               | `electron_callback`   |
| PixCode Host `child-process-gone`                         | `host`                      | `process_crashed` / `abnormal_exit` / …             | `electron_callback`   |
| ARMS Crash dump, clearly marked as the main process       | `app_native_process`        | `native_crash`                                      | `crash_reporter_dump` |
| ARMS Crash dump, only confirmation from product binary    | `native_dump_unattributed`  | `native_crash`                                      | `crash_reporter_dump` |
| `reason=killed` / `clean-exit`                            | —                           | No, no, no, no, no, no, no, no. `perf_process_exit` | —                     |

Electron's. `reason=memory-eviction` and `reason=oom` Unifiedly classified as `crash_kind=oom`,`crash_cause=oom`; The former indicates the deportation process under the pressure of Chromium.

`crash_kind` Keeps only for historical inquiries: schema v2 `oom` Still `oom`, the rest of the process collapses and unites into `native`; Historical value `js` \_Other Organiser Page Crash Direct Query `perf_crash AND crash_scope=embedded_webview`, no new article 2 `perf_page_crash` And avoid reporting the same accident again.

ARMS `crashReporter` You can scan the shared crash dump directory. Check it before reporting. `binary_images` Existing PixCode (a) Product enforceable documents; `hdc`,`plugin-container`, `chrome-headless-shell` Wait for external program dump to drop directly. This filter will only be used for existing metadata that go through the Crash batch without increasing the costs of sampling, file or subprocesses. A credible pool of names must contain product application names and `basename(process.execPath)`, overwrite the development state `Electron` With Linux Preview `pixcode-preview`.

The hit product binary cannot prove that dump came from the main process: Linux/Windows The Electron subprocess may be shared with the same executeable. The event must pass. `native_dump_process_role`(or compatible) process-role Metadata) clearly marked as `main`\_Other Organiser `crash_scope=app_native_process`; Keep original events when the role is unknown or belongs to a subprocess, but use `crash_scope=native_dump_unattributed`, do not enter App Crash / Crash-Free.

Role metadata links fixed to Crashpad `process_type` / `ptype` → `@arms/rum-electron` Crash Collator from Minidump Crashpadinfo and annotation RVA Extracted `meta.process_type` → `readNativeDumpProcessRole()`; of which `browser` Normalize into `main`. Collator cannot scan the entire dump match to the neighbor key/value bytes, the same name section that is not referenced in annotation structure cannot participate in the role determination. It's off limits. `meta.process`(The field is an application name) guess the role. Dependence on upgrading or SDK The pact must be maintained, or all uncharted dumps will continue to be included. `native_dump_unattributed`.

Windows and Linux may share the same product executable name for the Electron main and part of the sub-processes only `binary_images` There is no reliable breakdown of process roles. Dump not directly used without the master process tag Crash-Free; Native Crash and Renderer Crash have to use their own split ratio, which cannot be combined `app_crash_count`.

### 1.1 Agent Process crashes

- ** Startup event**: Successful receipt of Node `spawn` Report back. `perf_agent_start(value=1)`, every runtime once; Spawn failed without a startup event.
- ** Readiness event**: same runtime first adopted provider/model Report to the police when the door is closed. `perf_agent_ready(value=1)`, and carry `startup_duration_ms`; Read-only runtime does not count in advance.
- ** Events**: `perf_agent_crash`,`value=1` by number of events or `sum(value)` Statistics.
- ** adjudged that:**Agent (a) is a long-term operational process; When no host exits its intention, even if `exit_code=0` It's also an unexpected exit.
- ** Excluded**: workspace/app Active recovery is not reported; Remember recovery as `watchdog_recycle`, not blending in with the crash; `protocol-close` It was the result of a collapse and could not be excluded.
- **Applies exit protection**: desktopmain sent `perf_app_exit` Maintained after `app_quit` / `update_install`; And then we went off and then we got there. Agent Exit doesn't get into crash.
- ** Controlled termination compatibility classification**: local desktop RUM Excludes Windows only when there is a lack of structured exit cause `exit_code=0x40010004` and POSIX `signal=SIGTERM`.`protocol-close` Do not create an active exit intent, but Host will use the first cleanup as the reason `termination_reason` (b) Transmission; Even if the subsequent process tree recovery produces a controlled system exit feature, the crash is reported as an agreed failure.
- **Diagnosis**: stderr end of de-sensitized characters up to 4000 characters, attached `error_name/error_code/error_fingerprint`,`crash_phase`,`termination_class`, `termination_reason`, `diagnostic_class`. Summary priority recognition OOM SQLite, Errno, and exclude `[Object]`, GC title, native stock address, etc. Prohibits uploading workspace paths, command parameters, credential and session content; Naked. `sk-...` API Key must be dissensitized on both levels of servicees and desktop Main.
- ** Caseline link**: `perf_agent_start` / `perf_agent_ready` / `perf_agent_crash` / `perf_agent_spawn_error` Use same random `runtime_instance_id`; The ID does not contain workspace, PID or equipment information.
- ** Start failure**: go alone `perf_agent_spawn_error(value=1)`.
- **Detailed compact**:[Agent Process crashes ARMS Report.](./agent-process-crash-arms.md).

### 2. ANR / No response rate

- ** Formula**`anr_count / app_start_count`(platform x version).
- ** adjudged that:**`webContents` `unresponsive` I don't know. `responsive` or destruction is completed; Continuing **`STABILITY_ANR_THRESHOLD_MS`(500)** Reporting `perf_anr`.
- **Windows**: dependency Electron/Chromium `unresponsive`, consistent with the system 'Procedures Not Responding' and does not answer Win32 API.

### 3. Crash-Free Rate

- ** Formula**`1 - (affected_users / active_users)` Industry baseline ** 99.5 per cent**.
- **User keys**: `device_mid`(ARMS `properties` + `perf_app_start` Tie it down.
- **Affected equipment**: appears in time window `main_window_renderer` or verified by product binary and `native_dump_process_role=main` It's... `app_native_process` It's heavy. `device_mid` And set. `native_dump_unattributed` Auxiliary window/Page/Host/Agent Crash doesn't get into that collection.
- ** Cycle**: Day/week board ARMS Side configuration; Client Guaranteed Event Tape `device_mid`.

### Hanging up/freezing rate

- ** Formula**`freeze_count / app_start_count`(platform x version).
- ** adjudged that:**`unresponsive` Continuing **`STABILITY_FREEZE_THRESHOLD_MS`(30,000)** and that did not happen `perf_freeze`.
- Then if the crash, count the crash, don't count freeze.

### 5. Exit code distribution

| Events              | Annotations                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `perf_app_exit`     | Apply exit (`before-quit`,`exit_kind=normal`,`exit_code=0`)                                           |
| `perf_process_exit` | An abnormal exit of the subprocess/simultaneous process (%1)`exit_code`,`exit_reason`,`process_role`) |

Watchboard: Press `exit_code` × `process_role` Histogram; `exit_kind=normal` Single barrel.

## P0 Resource incumbency Indicator

Overall process CPU / Memory sampling, three resource events, performance red lines and PRT-023 / PRT-024 I'll see you at the same time. [Overall process CPU / Memory monitoring sites](./process-resource-telemetry.md). Independent catalogue volume event still exists. [PixCode Data Directory Occupancy ARMS Report.](./pixcode-data-size-arms-telemetry.md).

---

## P0 Network and Communications Indicators

Main process ** 5min aggregate report** (development 1min). Every one `transport + interface` Only one window sent `group=network/name=perf_network_window`; The success rate, error rate and retest rate are derived from the counts query and no longer remove events or send global error rate mirrors. Each event should not exceed 20 properties after merging the global properties.

### Data Sources

| Transfer Layer | Collection Point                                                                                                                             | Interface dimensions       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| HTTP           | ARMS `beforeReport` Parsing `api` Events `dns_duration` / `connect_duration` / `ssl_duration` / `first_byte_duration` / `download_duration`) | `host+path`                |
| RPC            | Host `NetworkTelemetryChannelServer` Packaging `ChannelServer` Number of approvals `HostResponseTypes.NetworkTelemetryBatch` Call back, main | `channel.command`          |
| WebSocket      | `WebRemoteControlDeviceTransport` Remote relay connection/disconnect/reconnect                                                               | `web_remote_control.relay` |

### Event Summary

| Events                | Indicators                                                                                                                                                                 | Watch the dimensions.              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `perf_network_window` | `value`=duration mean; success/fail/retry counts, duration peak/p95; HTTP (a) Retention only at the stage mean; Error saving only the main window error type and its count | Platform x `transport`×`interface` |

`primary_error_kind` Fixed to: `timeout`,`dns_failure`,`connection_reset`,`proxy_error`, `tls_error`,`server_error`,`client_error`,`other`, and carry `primary_error_count`. The highest number is counted when there are multiple errors in the window, the same number is determined by a fixed number count; Any external value classified `other`.

HTTP path allows the retention of only the low base number static route segments registered in a visible code; Numbers, UUID, Mailbox, user slug, long token and unregistered sector uniform template `:id`.file URL, Windows Disk Path and Any `/` Starting with POSIX Local absolute path is unified to `local_file`, it is prohibited to guess the local path range by listing a common root directory. Each memory of the transfer has a hard cap on the amount of the memory, which exceeds the partial entry `other`; Flush still retains only the 40 most requested interfaces.

Constant:`NETWORK_REPORT_INTERVAL_MS` Production of 300,000 / development 60000; Host batch frush 30s/ maximum 200.

## P0 End UI Performance Indicators

Renderer (UI) side bury, pass `reportArmsCustomEvent` → IPC → `armsRum.sendCustom` Report. Events `group=ui_perf` prefix `perf_ui_`. All (100%). Public dimension by main IPC Handler Autofill `app_version` / `arms_env` / `device_mid` / `platform` / `renderer_id`).

### Event Summary

| Events                            | `value`                                             | Source                                                                            | Critical issues                                                                                                                                                                                |
| --------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perf_ui_launch_to_input`         | Start to total time to input ms                     | Process creation (`getCreationTime`) Start door-ban clearing, input box available | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_electron_init_ms` | Electron Starts ms                                  | Process Create Main JS                                                            | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_app_ready_ms`     | main Initialise ms                                  | main JS → `app.whenReady`                                                         | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_window_ms`        | Window Organization ms                              | `whenReady` → `loadURL`                                                           | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_renderer_load_ms` | renderer load ms                                    | `loadURL` bundle execution                                                        | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_react_commit_ms`  | React Render ms                                     | Book React first                                                                  | `session_id`                                                                                                                                                                                   |
| `perf_ui_launch_startup_gate_ms`  | Start Door Ban ms                                   | React part input box available (Accumulation/provider/workspace (Recovered)       | `session_id`                                                                                                                                                                                   |
| `perf_ui_session_open_start`      | Open start count                                    | The logic behind the Renderer pane acquire opens the starting point               | `session_open_id` / `session_id` / `open_kind` / `open_trigger` / `client_mode`                                                                                                                |
| `perf_ui_session_open_result`     | First screen to interactive total time-consuming ms | First snapshot paper and interactive; Failures/timeout also reported              | `status` / `session_open_id` / `session_id` / Host/CLI/Renderer Phase timed                                                                                                                    |
| `perf_ui_first_token`             | First token delay ms                                | Mirror `message_completion` It's... `time_to_first_token`                         | `model` / `talk_id` / `message_id`                                                                                                                                                             |
| `perf_ui_message_complete`        | Message to End ms                                   | Mirror `message_completion` It's... `duration_ms`                                 | `result` / `talk_id` / `message_id`                                                                                                                                                            |
| `perf_ui_stream_stall`            | Period of real pause ms                             | Fluid adjacent text chunk interval > 3000 ms                                      | `stall_ms` / `waiting_tool` / `talk_id` / `message_id`                                                                                                                                         |
| `perf_ui_tool_call_detail`        | Tool terminal time-consuming ms                     | `tool_call_update` Final. `raw.result.perf`                                       | `tool_name` / `status` / `talk_id` / `message_id` / `tool_call_id` / `parent_tool_call_id` / `child_tool_call_id` / `child_session_id` / `agent_id` / `agent_type` / Tool internal phase field |

### Description and boundary

- **Step-by-step**:7 each process is reported once in a cold start, `value` As paragraphs ms()`Math.max(0,...)` Cutting's not negative. anchor `process.getCreationTime()` It's mine. T0-T3 Main Window loadURL query(`pixcodeLaunchMarks`) Injecting renderer, initiating door-ban clearance ()`isStartupRenderBlocked` When flipping false) is reported on a uniform basis. Unlogged (WelcomeScreen) is not reported; the total time > 300,000 ms sentry has been abandoned. `session_id` Corresponds to the same start-up paragraphs. Old `perf_ui_first_screen` Disused, semantics incorporated `perf_ui_launch_react_commit_ms`.
- **session opened for the first time**`perf_ui_session_open_start` / `perf_ui_session_open_result` Each logic opens up to two pieces, phase through `v4/conversation/subscribe` ACK Carry, not split by stages ARMS (a) Events; Web/mobile Reporter is empty. See full field and boundary [Session First time open ARMS Bury it.](./session-open-telemetry.md).
- ** First token / message time-consuming**: V4 subvisor reuse `messageTelemetry` builder, time anchor remains ender receipt lock; initial/recovery I don't want to make a report.
- ** Final tool breakdown**: `perf_ui_tool_call_detail` Only/failed/rejected and `raw.result.perf` Report when it exists. Bash Belt `command_run_ms` / `first_output_ms` / `no_output_ms` / `timed_out` / `command_category` etc.; Edit/Write The tape. `fs_read_ms` / `fs_write_ms` / `patch_match_ms` / File size, etc. Additional belt for subagent millor subtools `parent_tool_call_id` / `child_tool_call_id` / `child_session_id` / `agent_id` / `agent_type`, for the parent `Agent` Step down to the subtools timed.
- ** Step by step **: `agent_step` Hold `/report` Old caliber; ARMS **RUM Custom Event** still doing only low frequency attributions per wheel and tool, which is prohibited `/report agent_step` Take a line by line. RUM event. CLI Agent Loop `pixcode.agent.step` Otel Span is another powerful type of execution, Trace. [CLI Agent Telemetry Development Guide](../trace/cli-agent-telemetry.md) No, no, no, no, no. IPC I don't want to be old again. `agent_step` Schema.
- **Flow standstill**: `value` For real chunk interval (non-threshold), threshold `STREAM_STALL_REPORT_THRESHOLD_MS=3000` Just go to the gate. ** The tool is not counted during its call**: `tool_call`/`tool_call_update` On arrival `clearStreamStallTracking`, the first body chunk after the tool is considered to be the first one, not compared to the chunk before the tool, avoiding miscalculation of the tool 's normal performance as a standstill. The root cause of the chunk interval > 3s may be upstream (model reasoning/network) and may not necessarily be the client ' s rendering of Carden; however, the user 's perspective is "involved" and visible and therefore reported. Next line distribution of the tighten threshold. `waiting_tool` Fixed for the period `false`.
- ** Rendering Carden longTask** By: ARMS Browser SDK Automatically collect (`browserCollectors.longTask` Not here, manually. Main Process `beforeReport` Yes, I will. SDK `snapshots` Medium top-5 LoAF/rAF Attribution extracts low-base numeric sections and merges into the same article longTask It's... `properties`: `loaf_script_count`,`loaf_top_duration_ms`,`loaf_top_invoker_type`,`loaf_top_share_pct`. No original script name. URL, path or source-code segment; `snapshots` Skipes when missing/ parsing failed, without prejudice to original longTask Report.

Constant (code): `STREAM_STALL_REPORT_THRESHOLD_MS=3000`(`packages/ui/src/lib/uiPerfArmsTelemetry.ts`).

## ARMS The board advice.

- History events like stability can be filtered. `properties.event_name`; Resource events and networks `perf_network_*` To save the attribute budget, it is necessary to filter the client directly `name`.
- Crash Rate: App Crash Molecule of Schema v2 by `crash_scope` Filter, press again `crash_cause` Grouping; denominator is `perf_app_start`.
- Native Crash must also filter the panels. `json_extract_scalar(properties, '$.native_dump_process_role')='main'`; Otherwise, the dump, which has only hit the binary but cannot confirm the role of the process, will still contaminate Native Crash/ Crash-Free.
- Dimensions: `platform`,`app_version`,`scene_lifecycle`,`scene_window`, `crash_scope`,`crash_cause`,`telemetry_schema_version`.
- Environment: development construction `arms_env=local` Production `prod`.

## Achieve Index

| Module                       | Path                                                      |
| ---------------------------- | --------------------------------------------------------- |
| P0 Stability Report          | `packages/desktop/src/main/desktopStabilityTelemetry.ts`  |
| P0 Resource reporting        | `packages/desktop/src/main/desktopResourceTelemetry.ts`   |
| P0 Network Report            | `packages/desktop/src/main/desktopNetworkTelemetry.ts`    |
| P0 End UI Performance Report | `packages/ui/src/lib/uiPerfArmsTelemetry.ts`              |
| Network Aggregation          | `packages/desktop/src/main/networkTelemetryAggregator.ts` |
| RPC Network middle           | `packages/rpc/src/network-telemetry-middleware.ts`        |
| Host Network Batch           | `packages/desktop/src/host/hostNetworkTelemetry.ts`       |
| Aggregation Tool             | `packages/desktop/src/main/resourceMetricsStats.ts`       |
| ARMS Initialize              | `packages/desktop/src/main/appARMSBootstrap.ts`           |
| Collapse Archive             | `packages/desktop/src/main/desktopCrashCapture.ts`        |
| Main Process Connector       | `packages/desktop/src/main/index.ts`                      |
| Resources Manager Window ID  | `packages/desktop/src/main/resourceManagerWindow.ts`      |

## Local checklist

1. Development package launch: main process log `[stability] perf_app_start reported`(or ARMS `beforeReport` Includes Custom events.
2. DevTools triggers normal JS addition: only access should be seen, not disguised as process Crash; Simulation `render-process-gone` You should see it. `perf_crash`, with the right `crash_scope` / `crash_cause`.
3. Simulation card death: main thread synchronous long cycle 5s `perf_anr`;30s and no crash. `perf_freeze`.
4. ARMS Console: Environment Selection `local`Press `app_version` × `platform` Group to check the molecular denominator.
5. Return: `/report` It's... `app_launch` Still reporting independently, it doesn't have to be equal. `perf_app_start`.
6. Resources: Log `[resource] sampling started`; About 1min (dev/ E2E♪ And then it came ♪ `[resource] perf_process_window + perf_system_window flushed`;`beforeReport` It's one for every character. `custom:perf_process_window` With one. `custom:perf_system_window`.
7. Network: Log `[network] reporting started`; Trigger RPC or HTTP About 1min later appears `[network] perf_network flushed` and `custom:perf_network_window`.
8. ARMS The library may have been delayed by minutes in order `beforeReport` Time anchor query.
