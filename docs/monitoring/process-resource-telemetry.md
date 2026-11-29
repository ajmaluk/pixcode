# Overall process CPU / Memory Monitoring Site

Status: ** Achieved**v3.12.1).2026-09-14 Design finalized, 2026-09-15 Compact closing. The status of acceptance and inspection is shown in "acceptance and acceptance Case" and "entry validation records". The platform ' s qualification and real remote certification are listed separately and are not equivalent to the full acceptance pass. This is... CPU / Current norms for memory resource telemetry;[Performance monitoring](./performance-monitoring.md), [CLI Resource reporting](./pixcode-cli-resource-telemetry.md)and[MCP Life cycle](./mcp-process-arms-telemetry.md) The old resource content has been replaced by the entry to this document. I'll see you at the stoppage of the old events.[Event dictionary](./performance-telemetry-catalog.md).

### Review of the repair contract (2026-09-15)

R1-R7, N1/N2 (b) Remedial semantics, with the results recorded separately; I'll see you around. [Review of restoration impact and validation](./process-resource-telemetry-fixes.md).

- **R1 / N2**: Server in `/api/server-info` It's... `capabilities.processResourceTelemetry` Optional fields declare support for a side event for this resource set. Host subscribes only to Servers supported by the statement; Continues normal connection when old Server fields are missing, skipping telemetry subscriptions. Both Servers achieve both declarations of capability. Maintaining original subscription paths locally; R3 SSH/WSL/Docker Source Server, which is re-enabled, must also check capabilities and re-check and subscribe after re-connection. No changes to version number judgement, UI hint or protocol master version added.
- **R2**: CLI Generate random facts for each slow Bash completion `completionToken`, is transmitted only within the agreement. Main is the only one that weighs down, using a recent collection of up to 1024 items, so that the same fact is reported only once when it arrives through multiple connections and multiple Windows Hosts. The same indicators for different tokens are still divided; Token, no access. ARMS and no new business logs; The original protocol, which was pre-opened, is diagnostic tap to keep the semantic of the existing frame record. Fields to Compatibility Old CLI, token is missing to keep the behaviour of the old event and do not guess what is in the indicator to command identity.
- **R3**: CLI New readings are judged by role, operating face, operating environment, hardware grouping; Only groups with new readings produce role samples. The total equipment level retains the real time of arrival of the reading according to the process example, and the expired judgement may not be renewed by the time of delivery of the Main or other examples from the same group. External sample budget of 128 (64 CLI 64 examples MCP Source budget), keep the horizon and do not squeeze it out of context MCP. 60 sec rhythm, misphase multigroup delivery and exit window sharing of the same set of rules.
- **R4**: Host reuse `buildRemoteEnvironmentKey(target)`(Server preferred return) serverId) The option to construct an environmental identity and post-Hashi into HostMain `environmentKey`. CLI/MCP Examples are stored, grouped and end-windows, which contain this identity, ensuring that it is not bound up with different specifications and that multiple connections to the environment are still integrated. Use the old empty identity group when local and old host fields are missing. Identities are used only for memory isolation. ARMS The white list of properties remains unchanged.
- **R5**: Heap of more than one tick host takes the maximum value of the read, emptys it after delivery, and avoids subsequent low-value peaking.
- **R6**: CI Scan Overwrite `telemetry`,`process-probe`,`process-resource`,`processResource` (a) Name; All physical source modules must be protected. The resource manager retains a valid keyword exemption for the required sampler.
- **R7 / N1**: Note stripping to recognize regularity, transposition and character class; Inverts in the regular rule do not open a template string, in the regular rule `/*` The block comment cannot be opened. Disables the call in a valid code, and the ban in a true comment must be ignored.

```text
The old server is incapable ──> Host skips resource subscription ──> connection continues to work
The new Server has the ability ───> Host forwarding environment identity and completion identification ──> main grouping/deduplication ──> whitelist reporting
CLI real reading time ──> Group new readings ──> Bounded window; delivery does not refresh reading age
```

These bypasses don't come in. task/session I don't know if I'm going to be able to do this, but I don't know if I'm going to do this. Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` Attachment continues to return to the aerial telemetry event.

### Accomplished links and compatible borders

- My name is Charromium. CLI Both roles and MCP; The equipment-level source is the same tick phase 2 reading the exact sum of the sources. Heap readings, CLI / MCP The latest sample is reconnected with the Bash real-time event along the only downer link below.
- Most with the main renderer to reuse the existing memory log timer; Logs do not affect telemetry. Main accepted only registered main window webContents Heap, resource managers, about, DevTools and Webview readers' readings are discarded. Heap delivery is emptied, and this tick is discarded when there is no complete role sample; The window timer phase varies, so the window heap means the average of the ticks that have reached the maximum reading in the window, and the pek is the maximum single reading in the window.
- CLI The most recent total of survival cases is given every 60 seconds, with only new readings to count the samples; Normal exit pass. `flushPending` Additional facts received but not delivered. `instanceToken` Distinguishing instance only in the main memory, not entering ARMS; Lane marked by process manager by service, CLI Do not carry lane. The rhythm constant is declared by a single point in the shared.
- Old CLI • New app to be compatible (heap, uptime, memory total, instanceToken Optional, hardware missing field by field to desktop value); New CLI state schema of old app will reject new fields and telemetry will be abandoned silently. The old independent server event can be found at the subscription risk and the actual remote acceptance. PRT-030.
- Each remote service collection subscribes only once, with life following the closure of the contract handle; Cell phone attchment gets empty, does not add a bottom subscription. Run the dimension into the window group key, and the remote samples do not count the total equipment.
- MCP Tracker only holds connections, owner and examples; Process restarts, closes or tracker stops and discards the old results. Main heavy by example and sampling time, only one group at a time (sample_count=1), maximum 32 MCP group, more than write debug. The old memory notification is discarded in the new Main.
- (a) Bash establishes an order per person at the actual spawn boundary, reuses a second of the inquisitor, with a maximum of 20 probes starting in 15 seconds; Quits or stops and is late for samples to discard. Windows does not create a resource sample timer, sending only 10 zero-cost properties.
- ps threads probe, 10% role sampling, cross-checking old attribute layout, GPU The display and disk IO fields have been deleted. MCP / Bash Common CLI Universal probe, full chain protected by telemetry key door.

### Entry into force of the agreement (vote 11)

Three new events are contracted as white names of the shared properties; Spec lists properties by item with event dictionary PRT-026 The contract test checked two files for consistency with the white list. Only narrow, uncalled exports do not change the source registration form, window owner, sampling time sequence, failure semantics and desktop continuous / mobile replayable border. Validation follows the following agreed test stitches, UTs and E2E By promissory note The user requests only to run affected case; Separately record the actual passage, skipping or blocking, and do not equate the existence of the test file with the running pass.

All-door locks are closed while repairing an existing contract document. The list of files in the managed module must be included `CONTRACT.md`, but the document does not participate in the source report/line analysis; Report when the document is really missing `missing-module-artifact`. Return to Reuse `checkArchitecture` , do not modify architecture policy or refresh baseline.

## Main Movement Delayed Diagnostic

Reuse the existing 10 seconds resource sample timer without adding a heartbeat, probe, resource reading or ARMS event. Main calculates the adjacent sample backspacing by a single clock less the excess interval of 10 seconds; The number and maximum values of the bounds are included in the number and maximum number of seconds after more than 5 seconds each callback to update the anchor.

Leveraging existing reporting windows (5 minutes production, development/E2E 1 min) Output a local `main_schedule_delay` JSON Summary, including Main PID, the maximum number of anomalies and the maximum excess interval; Normal window does not output. Discontinuation of clean-up status and normal exit of re-use windows to empty without triggering new sampling.

```text
Existing sampling tick → monotonic time excess interval → count/max → existing reporting window → local exception summary
```

The record only proves late recall execution, which may include system hibernation, which is not equivalent to continuous card death and does not locate the blocking function. Main may not be able to write when it's stuck. Logs do not participate in synchronizing, restoring or resource window calculations.

(a) The acceptance is isolated from the line Main when the Electron is running, confirming the sum of the ultra-threshold values, the non-repeated output of the next normal window and the clean-up; No additional product test switches.

## Problem Statement

The product and development team can't answer in one sentence."PixCode What process, what version, what type of machine? CPU With memory, there's no difference."Existing ARMS Resource sites spread over three incidents (in thousands of cases)`perf_resource_window`,`perf_resource_agent`, `perf_mcp_memory` In it, three schema and three links with the following defects:

- Process role details are collected only for 10% of the equipment, and low frequency problems (some plugins eat memory on some type of machine) are almost invisible.
- Linux, go! ARMS It's... CPU It's a single caliber, a resource manager UI is the whole machine caliber, the same two-digit indicator.
- main process every 10 seconds `ps` The number of threads, violation of the rule of the project "main can't afford external processes", is consumed. CPU.
- MCP Only memory of the subprocess. CPU; No role, cron scheduler. `other` Lee; Faraway workspace CLI The document contains a link but the code is not connected.
- When the user feedback "Bash tool is very time-consuming and very hard", there's no data that can distinguish between the weight of the command itself, the absence of memory of the machine, or, CLI I'm busy.
- To bypass. ARMS Single event 20 attribute cap, the same event using two sets of mutually exclusive attribute layouts for "cut character sampling" and "not hit," which are difficult to query directly.

There has also been an accident in history: a process-related site has allowed the Windows user machine to call PowerShell every few seconds, significantly slowing down the computer. It's a performance site that undermines performance, which Ben spec has to put away.

## Solution

A unified set of process resource sites covering all process roles on the desktop, three events, a set of schema:

- `perf_process_window`: Every process player is given a five-minute period. CPU With memory means / p95 / peak, multi-process role with total and maximum single process, with run-time and back- and back-stage ratios. Full equipment, full role, no sampling.
- `perf_system_window`: 1 in 5 minutes per unit, whole machine CPU, surplus memory, total application and telemetry costs.
- `perf_tool_exec_resource`: A Bash command of each more than 15 seconds commands the RAM peak of the process tree and the CPU Time, and then CLI The memory status of the self and the whole machine.

Application is only responsible for accurate, complete and representative reporting; "What's an anomaly" is read on a self-built surveillance platform. RUM The source of the data was determined by the Platform Side Alert Rules. All collection points are in process. API Mainly, external process probes allow only two white list entries and have rigid throttles, main process zero external processes, full chain prohibition PowerShell.

## User Stories

1. As performance manager, I want every process player every five minutes. CPU with memory meaning / p95 / pek to see if a process is not changing within 1 hour of release.
2. And as the performance manager, I want all the devices to report all the characters instead of a 10% sample, so that some plugin eats memory problems on some kind of machine, too.
3. As the performance manager, I want multi-processer roles to be combined with totals and maximum single processes, so that we can distinguish between "a lot of workspace for users" and "a process leak."
4. As the performance manager, I would like to see the event belt process run for a long time so that memory on the platform, by long drums, is found to grow over time, without the need for the client to make a leak judgement.
5. As performance manager, I want the Node process to carry the quantity of JS stacks to distinguish between the volume of the JS stack leak and the growth of the native / ArrayBuffer / subprocess.
6. As the performance officer, I want a full-scale machine. CPU, residual memory and application of total volume events to determine the problem PixCode The pressure is also high on the user machine itself.
7. As the person responsible for performance, I would like to see the onset of old events and the one-time replacement of new events so that the board is not mixed and the transition period is not double reported.
8. As duty engineer, I want a list of direct alert rules, including indicators, grouping, thresholds and meanings, to be configured on a self-build platform without relying on ARMS Police capacity.
9. As a duty engineer, I would like to see the rules of alert defined by group ratios and comparison of versions so as not to be disturbed by normal fluctuations in single-station equipment.
10. As a duty engineer, I would like to have data quality rules so that the first thing to know is that the collection chain is broken or the amount reported is out of control.
11. As head of the plugin, I hope. MCP Press mcp_id to report RAMs and RAMs CPU, to find a resource-eating plugin and facilitate rehabilitation.
12. As head of the plugin, I'd like to see it. MCP From the application backstage CPU, so that you can find the plug-in in the back desk.
13. As Agent Developer, I want more than 15 seconds of the Bash command to have a summary of the resources to answer the user's feedback. CLI I'm busy.
14. As Agent Developer, I want the Bash Summary with the command process tree. CPU time so as to distinguish between the commands being busy and the commands being inputted or networked.
15. As Agent Developer, I want to workspace at a distance CLI It is also reported and marked as runningtime_surface=remote so that the remote scene is no longer blind.
16. As an end-user, I hope that telemetry will not slow down my computer so that performance surveillance does not become a new performance problem.
17. As a Windows user, I hope the backstage never appears for telemetry PowerShell processes or CPU Shakes so that historical accidents do not recur.
18. As an end-user, I hope that my document path, workspace, session, command content, model names do not appear in telemetry so that privacy is not disclosed.
19. As a desktop-end developer, I hope CPU The calibre is consistent with the resource manager UI on all platforms so that the user sees the same number as the backstage.
20. As desktop end developer, I want every process to have only one sample source to feed the local diagnostic log and ARMS so that the data are consistent and the timer does not double.
21. As a desktop-end developer, I hope that the cron Scheduler has its own role so that its resources are not flooded. `other` Lee.
22. As a desktop end developer, I would like to use the normal exit to empty the gap window so that the data for short sessions is not lost.
23. As desktop end developer, I want local `[memory]` The diagnostic logs are maintained so that field counters are still available for single positioning.
24. As UI Developer, I want the renderer's JS stack into ARMS, so that the leak can be seen at the group level, not only in the user log.
25. As a data analyst, I want all players to share a schema for one. SQL Press the process_rule group to figure out.
26. As a data analyst, I want the event belts sample_count and telemetry_self_ms to judge data quality and telemetry of their own expenses.
27. As a data analyst, I want the platform, structure, number, memory aggregates of the role event to describe the "mechanism of the process to actually work" for the remote end. CLI Do not return to the desktop hardware wrongly.
28. As cost-bearer, I hope that the daily rate per device will be predictable and protected by rules so that the cost of the transaction is not out of control.
29. As QA, I hope there is. E2E It is asserted that three event names appear in a development window and that the number of properties does not exceed 20, so that omissions or exceeding limits are immediately detected upon return.
30. As QA, I want Windows to have a door-proved certificate main with CLI It's not going to start PowerShell, so that the red line has a machine to verify, not an oral promise.

## Process models and roles

Process tree (source code verification, local mode) for desktop end run period:

```text
Electron App (single instance)
├─ main (Browser) resident ×1
│ ├─ GPU Chromium Hosting ×0~1
│ ├─ Chromium utility (network, etc.) Chromium hosting, on-demand
│ ├─ renderer main window ×1/main window
│ │ └─ <webview> guest renderer ×N/built-in browser tab
│ ├─ Auxiliary renderer short-lived on demand: update-status / resource manager / about / DevTools, etc.
│ ├─ Host (utilityProcess) ×1/main window
│   │    ├─ pixcode-cli chat lane            ×1/workspaceKey
│ │ │ ├─ MCP stdio child process ×1/connected MCP
│ │ │ └─ Bash tool subprocess ×N, short-lived
│   │    ├─ pixcode-cli plugin / mcp-status lane
│ │ ├─ node-pty shell, git and other short-lived child processes
│ │ ├─ Windows CUA Helper Windows,×1/Host
│ │ └─ wsl.exe / docker exec ×1/remote connection
│ └─ cron scheduler (utilityProcess) resident ×1
└─ macOS CUA Helper.app is launched by launchd and is not a child process on purpose.
```

Remote Mode Desktopend does not add process, remote pixcode-server and CLI / MCP /pty all on the remote end machine. Cell phone remotely controls the desktopend without adding a new process or participating in this spec.

### Definition of the role (10 in the first phase)

| process_role     | Process covered                                                                                                       | CPU and RSS Source                                                                                                                                       | Heap Source                                                                      | Report the particle size.                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------- |
| `main`           | Electron Main Process                                                                                                 | Main `app.getAppMetrics()` Ten seconds.                                                                                                                  | Self-mining, 60 seconds                                                          | Single Process                              |
| `renderer_main`  | Main Window webContents I'm not sure I'm going to do this.                                                            | Ibid.                                                                                                                                                    | Renderer 60 seconds `performance.memory` We're going through the preload bridge. | Aggregation: Total + Maximum single process |
| `renderer_guest` | Internal Browser `<webview>` gest Process                                                                             | Ibid.                                                                                                                                                    | None                                                                             | Aggregation: Total + Maximum single process |
| `gpu`            | GPU Process                                                                                                           | Ibid.                                                                                                                                                    | None                                                                             | Single Process                              |
| `chromium_other` | network work etc. utility, supporting windows renderer, DevTools and the rest of the uncategorized Chromium processes | Ibid.                                                                                                                                                    | None                                                                             | Aggregation                                 |
| `host`           | Window Host                                                                                                           | Ibid.                                                                                                                                                    | Self-mining, 60 seconds, parentPort Send me a message.                           | Aggregation: Total + Maximum single process |
| `scheduler`      | cron scheduler                                                                                                        | Ibid.                                                                                                                                                    | Self-mining, 60 seconds, parentPort Send me a message.                           | Single Process                              |
| `cli_chat`       | Every workspace pixcode-cli                                                                                           | CLI Self-absorption 60 seconds, turn through Host main                                                                                                   | Same sample                                                                      | Aggregation: Total + Maximum single process |
| `cli_aux`        | plugin, mcp-status Two Lanes. pixcode-cli                                                                             | Ibid.                                                                                                                                                    | Same sample                                                                      | Aggregation                                 |
| `mcp`            | Every one MCP Process tree served                                                                                     | CLI (a) Be taken every 5 minutes; macOS `ps` Filter root and offspring after reading the schedule, Linux reading `/proc`, Windows `tasklist` Memory Only | None                                                                             | One per mcp_id                              |

Role attribution rule: Main `collectChromiumProcessRolePids` A co-source pid grouping. Main Window webContents The OS process is `renderer_main`;`getType() === "webview"` It's... webContents Process is `renderer_guest`; Host with Scheduler utilityProcess pid is registered by their respective spawn points; The rest of the Chromium Processes `chromium_other`. cli character was hit by **services on a sample `lane`** Decision(s)CLI Process doesn't know its own lane, lane, no. CLI protocol field: `chat` Return `cli_chat`,`plugin` / `mcp-status` Return `cli_aux`.

### Disappearing process

Bash Short Command (see slow command scheme), Git, node-pty Shell, worker_threads (lined, host process included), did not go CLI Tracker / Bash Executor 's remote-end subprocess, mobile-phone remote control. `cua_helper` The role was moved to issue II for the reasons of "out of Spope".

## Collection architecture

```text
renderer_main ──60s heap, preload bridge IPC─────────────┐
host ──60s self-collection (cpuUsage + memoryUsage), parentPort─┤
scheduler ──60s self-collected, parentPort─────────────────────┤
CLI ──60s self-collection + 5min MCP sample, protocol notification──► Host ──forward──┤ local and remote are on the same path
CLI ──Bash slow command completion event, protocol notification────────► Host ──Forward──┤
                                                            ▼
                           main: 10s getAppMetrics + os whole machine indicators + bounded aggregation window
                                                            │ Every 5 minutes (1 minute for development builds)
                                                            ▼
                                       ARMS sendCustom (only main holds credentials)
```

### Rules on sources

- **Chromium System (main side)**: call every 10 seconds `app.getAppMetrics()`, read every process `percentCPUUsage`,`workingSetSize`,`creationTime`. Linux, go! `percentCPUUsage` It is a single caliber, which divides the number of the core by logic before coming together, using the same integrator as the one function. Same tick-like Read `os.cpus()` The difference gets the whole thing. CPU,`os.freemem()` Get the entire memory.
- **Node Process Self-Accesses (main, host, scheduler, CLI)**:`process.cpuUsage()` Disconnected with a single clock. CPU The number of people who have lost their lives is the same as the percentage of the total number of people who have lost their lives. `process.memoryUsage()` One time. `rss` and `heapUsed`. Each process has only one 60 seconds timer; host, renderer repeats the timer of the existing memory diagnostic log, with a single reading to feed the local log and ARMS Sample, with CLI Existing patterns are consistent.
- **render head**: reuse existing 60 seconds `performance.memory` Samples, in addition to local logs, send a sample one-way to Main via preload bridge. Web, when there's no bridge, no-op. CPU and RSS Still made by main `getAppMetrics()` Provision.
- **MCP(CLI )**: CLI It's... MCP Tracker holds a pid with mcp_id map. All active every 5 minutes MCP Process tree: macOS Once. `ps -eo pid=,ppid=,rss=,cputime=`(The process tree needs a pid to start a future generation. `-p <pid list>` Just go back to the list. Self, no. `npx` Sub-processes of such packaging processes; Linux, read everything first. `/proc/<pid>/stat` Takeppid, pgid and utime/stime, read only inside the tree pid `/proc/<pid>/status` It's... `VmRSS`(b) Not subject to the process; Windows once `tasklist /FO CSV /NH`, only memory, no ppid, process tree degradation to straight-link process. CPU Take the next two. `cputime` The difference is divided by the interval, which is the average of 5 minutes. 1 sample per window, `sample_count=1`. mcp_id mcp-process-arms-telemetry.md Definition and dissensitization rules.
- **Bash Slow Command (Performance)CLI side)**: A sample starts at 15 seconds of running the Bash tool subprocess, every 15 seconds thereafter, at the end of the command, a complete notification is given. macOS Boundary by Process Group `ps -o pid=,rss=,cputime= -g <pgid>`; Linux Read `/proc` and filter by pgid; Windows does not pick process trees, only with zero cost fields. Bash defaults five minutes overtime, with a single order of about 20 samples. The command less than 15 seconds does not give rise to any event.
- **CPU Cal.**: All in a single percentage of the total machine, 100 indicates that all logical cores are full. Organisation `logical_cpu_count`, the side of the platform can be converted to a valid number.
- ** Memory calibre**: main indicator RSS(Windows are working set), KB unit. Node Processes and Renderer_main `heap_used_kb`. No report, Private, Shared, GPU Visible.
- ** Back and forth **: main/ 10 seconds tick records scene once, with visible and focused windows as front desk. Inside windows `background_ratio = Backstage tick number / total tick number`.
- **Run-time**: Chromium Process `creationTime`; CLI and MCP Samples with you `uptimeMinutes`. Multi-process role takes the maximum value.
- ** Hardware dimensions**: role events `platform`,`arch`,`logical_cpu_count`,`total_memory_gb` It's always a description of the machine that the process actually works. Far CLI With Far MCP (a) the sample carries the four and overwhelms the global default; This is the role of the machine to fetch the value of the desktop.

## Incident compacts

All events with global properties `platform`,`app_version`,`arms_env`,`device_mid`. Not more than the global and event properties merged ARMS Single event 20 attribute ceilings; Value as `undefined` , the attribute is not sent, and is not included in the upper limit. `group=resource`.

### `perf_process_window`

Each character / runtime_surface/ Runner group one in each window, MCP Press mcp_id to group. `value` Yes. `cpu_percent_mean`.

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

Properties: Node roles and renderer_main up to 20 (two omitted when heap default); mcp 19 (no head, two with mcp_id); gpu, renderer_guest, chromium_other 18

### `perf_system_window`

One for each device and one for each window. `value` Yes. `app_cpu_percent_mean`.17 properties.

| Category         | Properties                                      | Annotations                                                                                                                      |
| ---------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Dimensions       | `arch`,`logical_cpu_count`,`total_memory_gb`    | Desktop                                                                                                                          |
| Status           | `background_ratio`,`app_uptime_minutes`         | `background_ratio` Same as the role event; Time running process duration for taking a main                                       |
| The whole plane. | `system_cpu_percent_p95`                        | `os.cpus()` Difference                                                                                                           |
| The whole plane. | `system_free_memory_kb_min`                     | Inside windows `os.freemem()` Min                                                                                                |
| Apply            | `app_cpu_percent_p95`                           | All of them. PixCode Total process                                                                                               |
| Apply            | `app_rss_kb_total_mean`,`app_rss_kb_total_peak` | Chromium system is accurately aggregated every 10 seconds, plus CLI and MCP Last known sample.                                   |
| Apply            | `process_count_total_peak`                      | All of them. PixCode Process Peaks                                                                                               |
| Quality          | `sample_count`                                  | First tick none CPU Baseline does not produce samples, 5 minutes window expected 29                                              |
| Quality          | `telemetry_self_ms`                             | The milliseconds of wall clocks are accumulated for sampling and polymer codes on the side of windows. `performance.now()` Count |

Two sources of total application:

- **Chromium system**: every 10 seconds `getAppMetrics()` Accurate sum with the same reading as the character event.
- ** External sources CLI, MCP**: Not present `getAppMetrics()` The sampling period is not 10 seconds, so only the last known sample from each source is retained and is determined to expire according to the source's own sampling cycle - no new samples will be counted if they are over two cycles (in the case of a sample)CLI For 120 seconds, MCP 600 seconds. Samples of remote processes are not included in the total equipment level. It's better to count less than to take the old value as the current fact.

### `perf_tool_exec_resource`

Each Bash command exceeding 15 seconds is one and is immediately reported at the end of the order. `value` Yes. `duration_ms`.12 properties, Windows missing `tree_*` Two.

09 Landing engagement: Execute adaptor to create a sampler per command at the actual spawn border in Bash, and prepare shell/ output file time without counting `duration_ms`. The same sampler will be used in the front desk backstage; Root process exits or has stop settlement closed once, without waiting for probes or output to read. 15 seconds is ready to report and 5 seconds is to end no event; Windows does not create a sampling timer, and ends with a zero-cost context. `sample_count=0`. Not Windows tried up to 20 times, only successful and non-empty probe results were included. `sample_count`; When no successful sample is available, two of the drills are 0. RSS For the process groups RSS (a) The maximum sum; CPU Press PID First cumulative cumulative value and subsequent non-negative increments, retaining observed processes that have disappeared CPU Avoiding the withdrawal of short-lived offspring leads to a reversal of the cumulative value (the process of birth and exit between samples is invisible). (a) Re-use the one second already available in the Bash to share the Query with a single clock at the starting point of the command; The wrong phase command allows a maximum dispatch error, not earlier than 15 seconds, and a sampling interval of not less than 15 seconds; The cycle of events is slow and uncompensated. No interval is added for each command. (b) No overlap with the order and the lateness of the seal is discarded; The probe failed or the callback abnormality was dropped by telemetry and the tool results were not modified. Normal exit (including non-zero code) is completed, time out, cancel / signal exit is killed, spawn error is error; No notice is also given to spahn error, which is shorter than the threshold.

```text
adapter spawn → owner per command → 15s / 30s / … (up to 20 times)
                    └→ root exit / stop → synchronous seal → process/toolExecResource
                         → services strict schema → trusted Host → main sendCustom
```

The announcement was passed by the existing host resource. terminal-client(desktop-continuous / web-remote-replayable) Do not subscribe. Do not add tab status, queue, retry or replay; Hardware platform description CLI The machine. The receiving and inspection boundary continues. PRT-010/011/012, and back-to-back verification of the application adapter real subprocess, timeout, cacel, backstage transfer and original output.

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

### Privacy boundaries

Any event does not carry a pid, file path, workspace identifier, session / task id, command text, model name, hint. `mcp_id` Follow the existing dissensitization rule. Attribute key is assembled in a single white list check.

## Report rhythm, window and exit

| Item                                      | Value                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| Trends window                             | Production of 5 minutes; Develop Build & With E2E One minute to verify. |
| mine side sampling                        | 10 sec                                                                  |
| Node Process Self-Access                  | 60 sec                                                                  |
| MCP Sample                                | 5 minutes, 1 sample per window                                          |
| Bashir, slow command.                     | threshold 15 seconds, interval 15 seconds                               |
| Maximum size of sample for each character | 32 (forlerable timer drift)                                             |
| Maximum per window mcp_id                 | 32. Over and above disposal.                                            |
| Bash Single Command Sample Upper limit    | 20                                                                      |

If you want to leave, you need to leave the window open for all the roles and system events. `sample_count` It is a reflection of the windows and does not last and retest. CLI A sample of the process in transit is dropped directly upon exit. Crashes, killings and power cuts allow for the loss of unreported windows.

E2E It's a pack-up building that runs. `app.isPackaged === true`), so the one minute window is judged as "development build" or "`PIXCODE_ENV=test` And... `PIXCODE_E2E_RUN_ID`"; Production client has been 5 minutes.

Quantification level estimates: approximately 14 articles per 5 minutes (10 if all of the players survive, about 3 mcp_id, 1 system event), 8 hours per day online, approximately 1350 trend events per device, and Bash events are counted separately by slow command bar count. The status quo is about 480 to 576 articles. The fee is expressed in the number of articles, with priority given to effects.

## Platform side alarm rules and panels

Three design principles: group ratio without single station equipment; The three methods of judgement are a regression comparison of the version, absolute water level ratio, and growth over time of operation; Thresholds begin with real p95 calibration. All the rules require at least 100 units of equipment to be grouped in groups, otherwise they will not be evaluated. "baseline" refers to the last stable version of the same character for nearly seven days. Priority P1 processed immediately, P2 processed on the same day, P3 weekly.

### First phase of configuration (20 articles)

**A class: version returns** (from 24 to 48 hours after release, P1)

| Rule                        | Indicators and statistics                             | Group                      | Trigger Condition                                                 | Meaning                                                                        |
| --------------------------- | ----------------------------------------------------- | -------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A1 Memory Return            | `rss_kb_total_mean` Device level p. 95                | process_role × app_version | New version 1.2 times greater than baseline                       | A process is generally larger in a new version                                 |
| A2 Idle CPU Return          | `background_ratio ≥ 0.9` window `cpu_percent_p95` P95 | process_role × app_version | 1.5 times greater than baseline or 5% greater than absolute value | Backstage's still burning. CPU It's usually a timer or a round-the-clock leak. |
| A3 Front desk CPU Return    | `background_ratio ≤ 0.1` window `cpu_percent_p95` P95 | process_role × app_version | 1.3 times greater than baseline                                   | I'm more stuck on the interactive.                                             |
| A4 Process returns          | `process_count_peak` Mean                             | process_role × app_version | 1.5 times greater than baseline                                   | Process recovery lapses                                                        |
| A5 Total application return | `perf_system_window.app_rss_kb_total_mean` P95        | app_version                | 1.2 times greater than baseline                                   | It's intuitively felt by users. PixCode % Memory                               |

**B: Absolute water level** (rolling 1 hour, P2). The statistically "proportion of all active devices that have seen a ultra-threshold window within the last hour" is a single trigger condition of "more than 2 times the baseline and more than 3%".

| Rule | Role              | Indicators                                 | Initial threshold                                |
| ---- | ----------------- | ------------------------------------------ | ------------------------------------------------ |
| B1   | renderer_main     | `rss_kb_max_process_peak`                  | 1.5 GB                                           |
| B2   | main              | `rss_kb_max_process_peak`                  | 800 MB                                           |
| B3   | host              | `rss_kb_max_process_peak`                  | 800 MB                                           |
| B4   | cli_chat          | `rss_kb_max_process_peak`                  | 1.5 GB                                           |
| B5   | mcp, press mcp_id | `rss_kb_max_process_peak`                  | 1 GB                                             |
| B6   | gpu               | `rss_kb_max_process_peak`                  | 1 GB                                             |
| B7   | scheduler         | `rss_kb_max_process_peak`                  | 300 MB                                           |
| B8   | cli_aux           | `rss_kb_max_process_peak`                  | 1 GB                                             |
| B9   | renderer_guest    | `rss_kb_total_peak`                        | 2 GB                                             |
| B10  | System Events     | `app_rss_kb_total_peak / total_memory`     | More than 40%                                    |
| B11  | System Events     | `system_free_memory_kb_min / total_memory` | Less than 5 per cent; Total pressure context, P3 |

**G: Data quality** (rolling 1 hour, P1, protect all other rules)

| Rule                | Indicators                                                           | Trigger Condition               | Meaning                                                                                            |
| ------------------- | -------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------- |
| G1 Sampling Lost    | Main side character event `sample_count < 15`                        | Equipment > 5%                  | The event cycle has been blocked for more than half of the time. It's itself a main carton signal. |
| G2 Role Missing     | There are renderer_main events but no host events in the same window | Equipment > 2%                  | The collection chain is broken or it's not up.                                                     |
| G3 Report abnormal. | Total number of incidents per device per day                         | 1.5 times greater than expected | The logic is out of control. The cost is out of control.                                           |
| G4 numeric anomaly  | `cpu_percent_* > 100` or `rss_kb_* = 0` Events                       | Proportion greater than 0.1%    | The caliber bug, Linux, is exposed here.                                                           |

### Second phase of configuration (13 articles, after accumulation of one version of data)

**C Category: Leak** (rolling 24 hours, P2). Press `uptime_minutes` 4 barrels: 0 to 1 hour, 1 to 4 hours, 4 to 8 hours, and over 8 hours.

| Rule                                 | Indicators and statistics                         | Group                      | Trigger Condition                                 | Meaning                                                    |
| ------------------------------------ | ------------------------------------------------- | -------------------------- | ------------------------------------------------- | ---------------------------------------------------------- |
| C1 Memory is growing at any time     | Every barrel. `rss_kb_total_mean` Medium          | process_role × app_version | 8 or more barrels > 0 to 1 hour barrels 2 times   | Typical leak curve                                         |
| C2 native leak                       | Every barrel. `heap_used_kb_mean` Middle with rss | Idem, only Node role       | rss meets C1 but heap less than 1.3 times         | It's not the JS pile that's going up.                      |
| C3 Processes are growing at any time | Every barrel. `process_count_peak` Medium         | process_role               | Drums over 8 hours greater than 1 hour bp 2 times | Process not recovered, focus cli_chat, renderer_guest, mcp |

**D: CPU Behaviour** (rolling 1 hour, P2)

| Rule                        | Indicators and statistics                                                    | Group         | Trigger Condition | Meaning                                            |
| --------------------------- | ---------------------------------------------------------------------------- | ------------- | ----------------- | -------------------------------------------------- |
| D1 Backstage empty.         | `background_ratio ≥ 0.9` and `cpu_percent_p95 > 10%` Percentage of equipment | process_role  | Greater than 5%   | Users aren't working. Process is busy.             |
| D2 is continuing high. CPU  | `background_ratio ≤ 0.1` and `cpu_percent_p95 > 50%` Percentage of equipment | renderer_main | Greater than 5%   | UI Cardon Risks                                    |
| D3 GPU Process High CPU     | `cpu_percent_p95 > 30%` Percentage of equipment                              | gpu           | Greater than 3%   | Rendering Layer Problem                            |
| D4 MCP Idle consumption CPU | Same D1                                                                      | mcp × mcp_id  | Greater than 5%   | Inquiries in the back of a plugin                  |
| D5 complete. CPU Saturation | `system_cpu_percent_p95 > 90%` And app, over half of the equipment.          | app_version   | Greater than 3%   | PixCode It's the main reason for the whole carton. |

cli_chat no CPU The police. Agent Working hours CPU High is normal.

**E category: process scaling** (rolling 1 hour, P2)

| Rule                     | Indicators                                                         | Initial threshold                           | Meaning                                                                        |
| ------------------------ | ------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------ |
| E1 CLI Process Stack     | cli_chat `process_count_peak`                                      | Equipment greater than 6 in proportion > 3% | Start preheat limit 1, above 6 indicates workspace not recovered after closing |
| E2 Browser Tab Stack     | renderer_guest `process_count_peak`                                | Greater than 20                             | Internal Browser tab leak                                                      |
| E3 MCP Too many examples | Different mcp_id number for the same window                        | Greater than 10                             | Plugin Start Again                                                             |
| E4 cli_aux Permanent     | cli_aux `process_count_peak` 12 consecutive windows greater than 0 | Equipment > 10%                             | mcp-status Lane should be free for recycling in 5 minutes                      |

**F Category: Bash Slow Command** (roll 24 hours, P3)

| Rule                                 | Indicators and statistics                                                       | Trigger Condition                               | Meaning                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| F1 Heavy Command                     | `tree_rss_kb_peak > 2 GB` The share of slow commands                            | Greater than 10%                                | The command itself eats memory                                                                               |
| F2 command is waiting.               | `tree_cpu_time_ms / duration_ms < 0.05` and `duration_ms > 120 s` Percentage of | Greater than 20%                                | The order is waiting for input or network and should be improved by timeout or hint; Windows does not assess |
| F3 slow command under full pressure. | `system_free_memory_kb` Share of slow commands of less than 5% of the total     | Greater than 10%                                | The machine's not RAM, it slows down.                                                                        |
| F4 CLI Self-inflation                | `cli_rss_kb > 1.5 GB` The share of slow commands                                | Greater than 5%                                 | Command period CLI I'm up.                                                                                   |
| F5 slow command frequency back.      | Number of slow command bars per active device per day                           | New version greater than 1.5 times the baseline | Slower tool chain                                                                                            |

### Example of rule landing

```sql
-- B1: Proportion of devices with renderer single-process memory exceeding 1.5GB (nearly 1 hour)
SELECT app_version,
       COUNT(DISTINCT CASE WHEN rss_kb_max_process_peak > 1572864 THEN device_mid END) * 1.0
         / COUNT(DISTINCT device_mid) AS over_ratio
FROM perf_process_window
WHERE process_role = 'renderer_main' AND ts > now() - interval '1 hour'
GROUP BY app_version
HAVING COUNT(DISTINCT device_mid) >= 100
```

### Watch the board.

1. Role memory p50 / p95 by app_version.
2. The memory heat of the uptime drum x role.
3. MCP Press mcp_id memory and background CPU Line up.
4. The single device press the time line that device_mid drills, superseding system events.

## Performance Red Line (hard bounds)

No telemetry change should slow down the user machine. Article 7 below is written to the acceptance and inspection and is accompanied by CI, single test, E2E Three floors off.

1. **main Process Zero External Process**Deletes every 10 seconds `ps` Linear Number Probe. Existing Windows E2E Doors are forbidden. `PERF-RES-01` Reservations.
2. ** PowerShell is banned from the whole chain. WMI, CIM, wmic**. CI Conducts keyword checks on the path of the telemetry module; It's a single test. execFile Never called with powershell.
3. \*\*The list of white processes is only two: CLI In the process macOS `ps` With Windows `tasklist`.(b) Discard the sample every caller with a one-second time delay; The same probe example was discontinued three times after failure until it became visible `reset()`. MCP Reset the next five minutes before sampling, and Bash does not reset the failed budget within a single order. Linux Read All `/proc`♪ Can't afford the process ♪
4. ** One telemetric timer per process**, reuse of an existing timer, Node process `unref()`, does not extend the life of the process and does not add a timer.
5. **Internal boundary**: sample arrays cut at the upper limit of the above table, spilling out and discarding; No queue, no durability, no retracing.
6. ** Failed or lost**: sampling, validation, forwarding, `sendCustom` Any failure would be to throw the current sample, not block the business, not throw it into the main cycle.
7. ** Self-licensed expenses**: main side sampling and polymer code `performance.now()` Accumulated wall clock time-consuming `telemetry_self_ms` It is reported that the telemetry costs can be directly observed when it is online.

### Agreement on naming protected telemetry documents (executive rules for article 2 of the Red Line)

The key door is not allowed to sweep the entire warehouse. `packages/services/src/process/` process recovery links, CLI The clipboard is legally used, so line 2 of the red line falls on a naming protocol: ** telemetry code entered the name belt `telemetry` / `Telemetry` / `process-probe` / `process-resource` / `processResource` the file or directory**, only this file is forbidden to be cleaned.

- ** Scope of protection**: `packages/desktop/src/**`,`packages/services/src/**`,`packages/shared/src/**`, `apps/pixcode-cli/**/src/**` ,** relative path** includes `telemetry`,`Telemetry`,`process-probe`,`process-resource` or `processResource` Source File(s)`.ts` / `.tsx` / `.js` / `.mjs` Wait. Deciding that you should look at the entire path and not just the filenames -- that only the filenames will make `apps/pixcode-cli/packages/telemetry/src/`(`agent-metrics.ts`,`otlp-exporter.ts` and `*/src/telemetry/` This whole catalogue of telemetry codes runs away collectively. Number of protected files from the actual Git tracking set dynamic statistics, which are subject to door-to-door prohibitions; The modules in the source registration form are also entered into the scan set by means of cross-return guarantees.
- ** Keyword disabled**: `powershell`,`Get-CimInstance`,`wmic`,`Get-Process`(Cases insensitive)
- ** Note does not constitute a violation**: strip the line and block notes before scanning, and ensure that the spec notes and the bugfix notes are properly written "why is PowerShell prohibited"? String-face retention, `execFile("powershell.exe", …)` I'm sure they'll get caught. Scanner recognition regular transpositions and character classes, with the inverted inverted comment no longer contaminating; Template plugin values are coded and not divided as normal. The real call and the true note have been returned in a whole silo.
- ** Test files are not checked**: `*.test.*`,`*.spec.*` and `test/` `tests/` `__tests__/` Catalogue exclusion - single test required positive assertion execFile Never called with powershell as a parameter" and must be able to write keywords.
- **`packages/ui` Not in range**: Renderer heap sample reported through preload bridge.
- ** Achieved location**: `scripts/ci/ci-telemetry-keyword-guard.mjs`by `scripts/ci/ci-repo-hygiene.mjs` Call at CI 1st stop (`.gitlab/ci/30-build.yml`) Scripts are singled out `scripts/ci/ci-telemetry-keyword-guard.test.mjs` Accessed `pnpm test:engineering`, with the return of the "current warehouse must pass"Locally direct. `node scripts/ci/ci-telemetry-keyword-guard.mjs`.
- ** All telemetry modules must comply with**: new or split probes, source and aggregate modules must be named after the file or enter the telemetry directory, otherwise they are automatically released from the door.

The list of exemptions (scripts written at the door) `TELEMETRY_GUARD_EXEMPTIONS`, the file to which the entry is directed must be present, otherwise the door is disabled `K2` (c) Failure to prevent the list from rotting). The entry clearly distinguishes between actual access to scanning; Currently, both are valid exemptions, and the unregistered keywords will still fail:

| Documentation                                                          | Status           | Immunity keyword               | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ---------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/services/src/process/processResourceSampler.ts`              | Entry into force | `powershell`,`Get-CimInstance` | (a) Resource manager Host process sheet sampler: only once in the resource manager window is read on request, as ** UI sampling instead of permanent telemetry**; Windows needs it both. RSS and CPU Time. Just go. CIM. Runs on the Host utility process, not in the Main and not in the process `perf_process_window` Report. The document is due processResource The name is entered into the scan collection and only two keywords are exempted for this clear reason. |
| `apps/pixcode-cli/packages/contracts/src/telemetry/agent-execution.ts` | Entry into force | `powershell`                   | Pure type file: `powershell` It's just... `CommandShellKind` The label "What kind of shell is the user's command" in the list does not start any process.                                                                                                                                                                                                                                                                                                                  |

The cost accounting of each of the collection points is set out in the table below as the basis for the red line.

| Collection Point                   | Process  | Modalities                | Frequency                              | External processes   | Compared to status quo                    |
| ---------------------------------- | -------- | ------------------------- | -------------------------------------- | -------------------- | ----------------------------------------- |
| Chromium System CPU and RSS        | main     | getAppMetrics             | 10 sec                                 | Yes                  | No change.                                |
| number of threads                  | main     | ps                        | Delete                                 | Delete               | Net decrease                              |
| Main / host / scheduler self-abuse | Each.    | cpuUsage, memoryUsage     | 60 sec                                 | Yes                  | Reuse Timer                               |
| renderer heap                      | renderer | performance.memory +1 IPC | 60 sec                                 | Yes                  | Reuse Timer                               |
| CLI Self-absorption                | CLI      | Already sampler           | 60 sec                                 | Yes                  | No change.                                |
| MCP                                | CLI      | ps / /proc / tasklist     | 5 min                                  | macOS-Windows. -Yes. | Follow the old chain for five minutes.    |
| Bash Slow Command Process Tree     | CLI      | ps / /proc                | Every 15 seconds for slow command only | macOS Yes.           | Add, relative heavy command is negligible |
| Overall indicators                 | main     | os.cpus, os.freemem       | 10 sec                                 | Yes                  | Add, Neglectable                          |

## Implementation Decisions

- **shared protocol level**: `process/resourceSample` New optional field for notified schema `heapUsedKb`, `uptimeMinutes`,`totalMemoryGb` and `instanceToken`(CLI Randomly generated on process startup, character set defined `[A-Za-z0-9_-]{8,64}`, only for the number of statistical processes and the maximum single process, no entry ARMS, excluding pids; New Notification `process/mcpResourceSamples`(arrays, each including `mcpId`, `processCount`,`rssKbTotal`,`rssKbMaxProcess`,`cpuTimeMsDelta`,`uptimeMinutes`) and `process/toolExecResource`(Bash finishes events). Optional for all new fields, old CLI The samples sent can still be verified. ** Non-involved protocol handshake number**: handshake is a compatible switch rather than a field version, and telemetry fields are changed to optional fields. **`lane` No, I'm not. CLI Protocol schema**: CLI Process does not know which process manager pulls itself up, and lane is marked by app side servicees, so it only appears inside app `agentLaneResourceSampleSchema` (= CLI Protocol schema+option `lane` Still, `strict`); CLI Self-reported Lane will be rejected directly by the protocol layer. Host to Main Add Response Message `HostResourceSample`(Host self-mining, Payload as `nodeSelfResourceSampleSchema`:`cpuPercent` / `rssKb` / `heapUsedKb` Three and `strict`), `McpResourceSamples`,`ToolExecResource` Existing `AgentResourceSample` It's... `sample` Change `agentLaneResourceSampleSchema`; Main entrance follows the host response schema strict verification. Scheduler takes his own private agreement (`scheduler/schedulerProtocol.ts` It's... `scheduler-resource-sample`), Payload repeats the same schema, main ingesting, and illegal samples are dropped. Add `ProcessResourceRole` ♪ Enumerate, `PROCESS_RESOURCE_CLI_LANES` Tables and `resolveCliProcessResourceRole`(lane role, default) `cli_chat`) and three event properties, a key white list constant, shared with single measurements.
- **CLI**: available process resources sampler extension output heap, uptime, total memory with instanceToken(lane by app to mark, CLI Not to participate; Add MCP Resource sampler, every 5 minutes from MCP Tracker takes pid and mcp_id maps and samples by platform; Adds the Bash slow command sampler to the process life cycle of the performance adapter, sampling by process group after the 15-second threshold, with a complete notification. CLI Self-absorption within process API; MCP Share the same platform probe module with Bash `adapters/src/device/process-probe.ts`(`sampleProcessTrees(rootPids)`, `sampleProcessGroup(pgid)`,`reset()`,`treeScope`) achieve timeout, consecutive failure with Windows CPU The strategy. Failure budget is an example of a probe: each sample scenario has a long life-cycle example (see box). MCP One, each Bash command) and no interference between scenes. MCP Five minutes before the sampling. `reset()`; The failed budget of Bashir continued until the end of the order. Process tree calibration by Windows `treeScope` Self-reporting (Perhaps)`direct_process` The caller no longer judge the platform himself. 5 minutes available `perf_mcp_memory` We're not going to be able to use it. MCP Life cycle events (start / crash /) session-startup No change. **Land change risk**: MCP Samping timeout from the original 5 seconds to the Red Line's required 1 second, Windows `tasklist` The high load machine may be more than one second away from the mirror window without a sample; We need to see when we get on the line. `perf_process_window` . Whether the mcp role in Windows window coverage has decreased.
- **services**: Agent Service parsing new announcements and distributing them to dynamic events; The service collection of remote workspace is also connected to telemetry, runtime_surface=remote. Location (05): `wireClient` Add a lane shape, with four call points to be passed separately `chat`(workspace level) Agent Two paths, `plugin`,`mcp-status`;`onDynamicProcessResourceSample` Load type from `PixCodeProcessResourceSample` Turn into `AgentLaneResourceSample`(An additional option) `lane`). Lane can only be filled here: the process manager is the only one who knows "what this clit belongs to lane." Landing position (06): Long-range subscriptions are available `pixcodeAgentConnectionScope` Border, do not add servicees layer code - remote pixcode-server The connection to the desktop Host is: `trusted-host-relay`(`packages/server` stdio with `pixcode-server-cli` It's... `/ws/host`), only the character can subscribe `onDynamicProcessResourceSample` / `onDynamicMcpTelemetry` / `onDynamicMcpResourceSamples`; Renderer and remote control of cell phones. `terminal-client` Got it. `RpcEvent.None`.
- **Host**: Resource Telemetry Registration Module Unified Transmission CLI Samples, MCP Sample, Bash incident; Host duplicates the 60-second timer of the memory diagnostic log for its own sample, adding CPU Discrepancies, with a single reading, with local logs and hairs. parentPort Message. Landing position (03): `desktop/src/host/hostSelfResourceTelemetry.ts` Yes. host/index.ts The only way in, inside. `hostMemoryDiagnosticsLog`(New) `onMemoryUsage` A hook, handing over the same reading to telemetry before writing the door control, which is irrelevant to the door control. Landing position (06): `desktop/src/host/hostServiceResourceTelemetry.ts` It's... `registerHostServiceResourceTelemetry({ services, postMessage, runtimeSurface, onError })` It's the only portal for a service resource telemetry subscription. It's a combination. `hostAgentResourceTelemetry` and `hostMcpTelemetry` Two were transmitted. Call point two places: local host services initialise (`runtime_surface=local`), `createWindowRemoteConnectionHandle` When the inner remote service has been completed (in English, French and Spanish)`runtime_surface=remote`, Subscriptions are held by handle and `dispose()` It's a release. Missing Agent Return when service or single subscription is dropped no-op And release the created one in no way changes the result of the host initialization and remote connection.
- **Scheduler**: add 60 seconds self-taken, by parentPort Sending; Spawn points register with process role registration form pid in main. Landing position (03): `desktop/src/scheduler/schedulerResourceTelemetry.ts`(only unref timer, in `main()` Start, `dispose()` Stop.
- ** Node self-converted**`packages/shared/src/node/nodeSelfResourceTelemetry.ts` It's... `createNodeSelfResourceSampler` is a differential logic (construction is created) shared by host and scheduler CPU Baseline, return nulla if the baseline is not available; It does not hold a timer and is not responsible for sending it, so the timer has only one constraint left in the caller.
- **renderer**: memory diagnostic sampler sends a heap sample to the main of the local log at the same time as the local log; Web Unbridged no-op. UI Layer cannot be called directly `window.pixcode.log` Or pipc. Landing position (04):
  - `packages/ui/src/lib/memoryDiagnostics.ts` It's... `startMemoryDiagnosticsLogger` Add `reportHeapSample` Injection points, to be called before writing door control; The bridge was thrown wrongly, only this telemetry sample, and the local logbook was written as usual.
  - `IPlatformService.reportRendererHeapSample`(`packages/shared/src/platform.ts`) is UI's only exit, by `App.tsx` (a) Injecting into a sampler; ♪ Desktop in `desktopPlatform.ts` Take the preload bridge, Web and cell phones are far from working.
  - `PlatformChannels.ReportRendererHeapSample` + `rendererHeapSampleSchema`(`strict`Just... `heapUsedKb`); Just exposed. `ipcRenderer.send`, do not provide invoke
  - `desktop/src/main/processResourceRendererHeapSource.ts`: the fourth line of the source registration form, which also contains the main side of the channel at the drop point and the trust boundary (the channel allows only one listening device and repeats the registration without superstition). Press `event.sender.id` I'm sorry. `resourceManagerWindow.isMainApplicationWindowWebContents()` Determines attribution (same data source with role pid), only heap and next tick by `addRoleHeapSample` (a) Handing over, and delivery will be emptied; Multiple window to fetch this tick has reached the maximum read value
- **main**: Rewriting of resource telemetry module. 10 seconds tick reading getAppMetrics Normalizes, classifies by role, and records scene; Receiving samples from various sources into the boundary window; Five minutes, flush, one for each character. `perf_process_window` With one. `perf_system_window`; Bash Event Prompt `sendCustom`; I'm not going to leave the window empty. Delete thread-number probes, 10% role sampling, mutually exclusive attribute layout, `perf_resource_window`,`perf_resource_agent`,`perf_mcp_memory`. Role Catalogue Extension `renderer_guest`,`chromium_other`,`scheduler`. Linux CPU The unitization function is upgraded from the resource manager module to two commons. Module partition after landing (01):
  - `packages/shared/src/processResourceTelemetry.ts` Number of roles, event name, attribute key white list, attribute count and privacy check
  - `desktop/src/main/electronCpuNormalization.ts`:`normalizeElectronCpuToMachinePercent`(Resourcer UI shared with telemetry)
  - `desktop/src/main/processResourceRoleClassifier.ts`: Chromium process Role classification and single tick aggregation (pure function)
  - `desktop/src/main/processResourceWindowAggregator.ts`: Curved window and report projection (pure function)
  - `desktop/src/main/processResourceWindowEvent.ts`:`perf_process_window` Properties Projection
  - `desktop/src/main/processResourceSampleSources.ts` + `processResourceSampleSourceRegistry.ts`: intake forms registered by source; **03 to 09, add one new source file and one additional row in the registry array**, with one source throwing its own sample by mistake. The sampling is in two stages: `sample()` The output role sample is precisely summarised with this tick. `sampleDevice()` For the source that needs the "facts of the same tick other sources" (equipment level window for 02)
  - `desktop/src/main/processResourceChromiumSource.ts`: Chromium System Source (Unique) `getAppMetrics()` Read points, and export this tick to an exact sum of systems for device-level events)
  - `desktop/src/main/desktopResourceTelemetry.ts` Timers, scene records, ARMS A new module (02) after landing:
  - `desktop/src/main/processResourceSystemSource.ts`: equipment-grade source (second line of the registration form), `os.cpus()` Discretion and `os.freemem()` The only reading point, this tick doesn't produce a sample when the baseline is missing
  - `desktop/src/main/processResourceSystemWindowAggregator.ts`: Device-level bounded windows and report projection
  - `desktop/src/main/processResourceSystemWindowEvent.ts`:`perf_system_window` 17 Properties Projection
  - `desktop/src/main/processResourceExternalAppSamples.ts`: external sample entry (`recordExternalAppResourceSample`, retain the latest sample by source, expire by respective cycle, entries have boundaries, 05 and 08)
  - `desktop/src/main/processResourceAppTotals.ts` The only achievement of the value of "resources for a group of processes" and the logic is that the exact sum of the Chromium is shared with external samples.
  - The only data source for character pid is `resourceManagerWindow.collectChromiumProcessRolePids()`; Main window by `createWindow` Rotation `registerMainApplicationWindow`, Scheduler by `spawnCronScheduler` Rotation `registerSchedulerProcess`,`<webview>` I'm gonna use it. `webContents.getType() === "webview"` Decision
  - ARMS Export is also written in `desktopArmsCustomEvent` Share E2E The capture ring. E2E . You can read the new module (03) from the event that Main sent out by itself:
  - `desktop/src/main/processResourceSelfHeapSource.ts`: host / scheduler self-sourced head (third row of the registration form), `ingestHostSelfResourceSample` / `ingestSchedulerSelfResourceSample` By `desktopHostProcess` and `desktopCronScheduler` (a) The information distribution point (POP) for the launch; Only take the head and get the next tick through `addRoleHeapSample` Hand it over, we'll clear it.
  - `ProcessResourceSampleContext.addRoleHeapSample(role, heapUsedKb)`: a common hook (renderer heap of 04) that only contributes to the heap reading. Heap merges the full sample of the character in the same tick, the character book tick does not have the full sample and this reading is discarded -- heap is just the additional dimension of the character event, not enough to open the window independently. This is the path of consolidation, no longer in. `takeSample` The new module (05) after the release of the Riedel Judge:
  - `desktop/src/main/processResourceCliSource.ts`: CLI Source of role (fifth line of the registration form). `ingestCliResourceSample(sample, runtimeSurface)` By `desktopHostProcess` It's... `AgentResourceSample` Distribution point call by "Runtime_surface x" instanceToken\* Retains the most recent reading of each process. `sample()` Hand over the sum of the current survival process every 60 seconds and feed the unit together `recordExternalAppResourceSample`.** "Deliver or emptied" **: multiple CLI The 60-second timer phase of the process is different, a tick usually reaches only a fraction of the reading, and empty delivery will allow `process_count_peak` Smaller than totals; The role event is precisely about "survival of several processes at the same time, how much together."Expiry certificates are consistent with external equipment-level samples (2 cycles)
  - `ProcessResourceHardwareOverride` and `processResourceHardwareKey` (`processResourceWindowAggregator.ts`: sample self-reported operator information changed to missing field, exported `{ ...desktopHardware, ...report.hardware }` Field overwhelm - Old CLI The only time you take a platform / aarch / Quantification is when you have a platform or arch. `total_memory_gb` (a) Retrieving the value of the desktop; Host Run Environment Identities and Hardware Fingerprints go to the window at the same time, key, and an event describes only one operating environment
  - `ProcessResourceSampleSource.flushPending`: Fill in window "Received, undelivered" when exiting empty, by 08 MCP The sample returns to the same hook.
  - Delete `desktop/src/main/agentResourceTelemetryWindow.ts` and `perf_resource_agent` Exports
- ** Document**: 3 events added to the Event Dictionary and the old event discontinuation is marked; Performance monitoring document resources sections, CLI Resource reporting documents, MCP For the document memory chapter read this document; The memory diagnostic log document supplements "Sampling sources and resource telemetry".

## Testing Decisions

(a) A good test is only an affirmation of external behaviour: a set of input samples and clock thrusts are given, with an assertion of the name of the event, the value, the attribute collection and the number of attributes; (a) The given platform, with the assertion that no external process has been initiated; Injecting the failure of the determination, asserting that the sample was discarded without error or obstruction. No internal data structure is measured.

Test stitches (priority re-use of existing stitches, self-proclaimed to low):

1. **main polymer suture**: infusion of counterfeit `getAppMetrics`,`os` Indicators, clocks and `armsRum.sendCustom` Spy, push the tick with the flush claim incident. Precedents: `desktopResourceTelemetry.test.ts`,`desktopMcpTelemetry.test.ts`.
2. **CLI Sampler sew**: Injection `readCpuUsage`,`readMemoryUsage`,`readMonotonicTimeNs` Timer and platform probe stakes. Precedents: CLI It's from Bootstream. process-resource-sampler Single measure.
3. **Host Forwards **: Forgery agentService Dynamic event with `postMessage` A spy. Precedents: `hostAgentResourceTelemetry.test.ts`,`hostMemoryDiagnosticsLog.test.ts`. Colletion Level (06) with the same stitches and upper layers: to the truth `ServiceCollection` I only have two registrations. `onDynamic*` It's... Agent Service stakes, claiming subscriptions, forwarding messages `runtimeSurface` Do not forward after with disposose; Cell phones are used for real. `windowHostAttachmentRegistry` + Real `createPixCodeAgentConnectionScope` Build attachment, claiming that no samples can be taken on the side of the attachment, and the number of bottom subscriptions remains unchanged. Precedents: `hostServiceResourceTelemetry.test.ts`.
4. **renderer stitch**: Forger `performance.memory` With preload bridge. Precedent: UI memoryDiagnostics A single measurement with a logger.
5. **E2E Seam**: development state 1 minute window, available `ReadFinalArmsCustomEventsE2E` Channel to read main side end ARMS Customises the event. Precedents: `desktopArmsCustomEventE2E.test.ts` And the one who uses the channel. E2E.
6. **Windows probe absent E2E**: Existing `windows-agent-metric-probe-absence.test.ts` Keep and extend the assertion runtime log does not contain `powershell`.
7. **CI Keyword Ban**: `ci-repo-hygiene` Increases the disablement of keyword checking for telemetry module paths. Precedent: The script already exists node-gyp Production and `.playwright-mcp/` Refusal rules.

Pure functions (role classification, statistics, attribute white lists, regularization, door control) are all measured separately; The protocol schema compatibility is measured separately in share and service.

### Accept

| Case ID | Setup                                                                                                              | Action                                       | Assertions                                                                                                                                                                                                         | Layer        | Validation and correspondence tests (2026-09-15)                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | ---------------------------------------------------------------------------------------------- |
| PRT-001 | Counterfeit getAppMetrics Including Main / Main Window GPU / Most utility / Scheduler independence / other utility | Push 30 ten seconds after tick flash         | Article 7 `perf_process_window` The role is correct, 1 rule `perf_system_window`; The number of properties per item is not greater than 20                                                                         | unit         | [x] Adopts;[desktop][prt-desktop],[system][prt-system]                                         |
| PRT-002 | Photo by Flickr user platform =linux,8 nuclei. percentCPUUsage=80                                                  | tick                                         | Role cpu is 10                                                                                                                                                                                                     | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-003 | Ender_guest 3 processes RSS 100 / 200 / 300                                                                        | flush                                        | `rss_kb_total_peak`=600,`rss_kb_max_process_peak`=300,`process_count_peak`=3                                                                                                                                       | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-004 | 9 backstages out of 30 dicks                                                                                       | flush                                        | `background_ratio`=0.3                                                                                                                                                                                             | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-005 | creationTime 90 minutes to 10 minutes ago.                                                                         | flush                                        | Single process role correct, multi-process role highest                                                                                                                                                            | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-006 | host sample contains heapUsedKb; gpu None                                                                          | flush                                        | host event has two 20 properties of head; gpu event does not have 18 properties of hisap                                                                                                                           | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-007 | CLI Sample 2 Lane=chat, 1 Lane=pugin                                                                               | flush                                        | cli_chat `process_count_peak`= 2, cli_aux = 1, total correct with maximum single process                                                                                                                           | unit         | [x] Adopts;[cli][prt-cli]                                                                      |
| PRT-008 | CLI Sample runtimeSurface=remote, platform=linux, arch=x64                                                         | flush                                        | Event platform=linux, runtime_surface=remote, overwrite the global desktop value                                                                                                                                   | unit         | [x] Adopts;[cli][prt-cli]                                                                      |
| PRT-009 | Two mcp_id MCP Sample                                                                                              | flush                                        | 2 mcp events each mcp_id, no head, 19 properties                                                                                                                                                                   | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-010 | Host Forward Bash Notification Completion                                                                          | Copy that now.                               | Article 1 `perf_tool_exec_resource`, value=during_ms, 12 properties; Windows Sample 10 Properties                                                                                                                  | unit         | [x] Adopts;[desktop][prt-desktop]                                                              |
| PRT-011 | CLI Bash sampler, counterfeit clock and ps stake                                                                   | Command running in 40 seconds.               | Take it once in 15 seconds and once in 30 seconds, beak right, only once after a complete notice; Command, 5 seconds to end without notice.                                                                        | unit         | [x] Adopts;[bash][prt-bash]                                                                    |
| PRT-012 | CLI Bash sampler platform=win32                                                                                    | Command 40 seconds                           | No tree field, no external process called                                                                                                                                                                          | unit         | [x] Adopts;[bash][prt-bash]                                                                    |
| PRT-013 | CLI MCP Sampler                                                                                                    | Five minutes ahead.                          | macOS It's not like I'm going to have to call a ps and start with future generations. Linux Read / proc No spawn; Windows called once; 1 second overtime to drop samples; Disable after three failures until reset | unit         | [x] Adopts;[probe][prt-probe],[mcp][prt-mcp]                                                   |
| PRT-014 | Main module, spy child_process                                                                                     | Full Platform tick + flush + Exit flash      | Child_process never called                                                                                                                                                                                         | unit         | [x] Adopts;[desktop][prt-desktop],[system][prt-system]                                         |
| PRT-015 | CI Health scripts                                                                                                  | Scan the path of the telemetry module        | Without Powershell / Get-CimInstance / wmic / Get-Process                                                                                                                                                          | CI           | [x] Adopts;[guard][prt-guard]                                                                  |
| PRT-016 | 12 ticks already                                                                                                   | Call stop with flash                         | This post is part of our special coverage Global Voices 2011. `sample_count`=12; Stop Do Not Sampling                                                                                                              | unit         | [x] Adopts;[desktop][prt-desktop],[system][prt-system]                                         |
| PRT-017 | Any Window                                                                                                         | flush                                        | `perf_system_window.telemetry_self_ms` Existence and not less than 0                                                                                                                                               | unit         | [x] Adopts;[system][prt-system]                                                                |
| PRT-018 | 40 ticks No flush                                                                                                  | flush                                        | `sample_count` No more than 32                                                                                                                                                                                     | unit         | [x] Adopts;[window][prt-window]                                                                |
| PRT-019 | Any Window                                                                                                         | flush                                        | No, I don't. `perf_resource_window`,`perf_resource_agent`,`perf_mcp_memory`                                                                                                                                        | unit         | [x] Adopts;[desktop][prt-desktop],[legacy][prt-legacy]                                         |
| PRT-020 | post 60 seconds tick                                                                                               | Push the timer.                              | One. `HostResourceSample` Ham cpuPercent / rssKb / heapUsedKb; Local log lines are still being written by door. There's only one timer.                                                                            | unit         | [x] Adopts;[host][prt-host]                                                                    |
| PRT-021 | 60 seconds tick                                                                                                    | Push the timer.                              | Heap samples received by bridge; The local journal is still written. When there is no bridge no-op                                                                                                                 | unit         | [x] Adopts;[renderer][prt-renderer]                                                            |
| PRT-022 | Scheduler 60 seconds tick                                                                                          | Push the timer.                              | parentPort Copy that.                                                                                                                                                                                              | unit         | [x] Adopts;[scheduler][prt-scheduler]                                                          |
| PRT-023 | Develop state 1 minute window                                                                                      | Cold-start into workspace waiting 90 seconds | E2E Channels Read `perf_process_window`(at least main, renderer_main, host) `perf_system_window`; The number of properties is not above 20 and corresponds to the white list; No old event name                    | e2e          | [x] Adopts;[e2e][prt-e2e]                                                                      |
| PRT-024 | Windows, PERF-RES-01 scene                                                                                         | Over a sampling cycle                        | (a) The original assertion of the reservation; Runtime log without powershell                                                                                                                                      | e2e(Windows) | [ ] macOS Skip on condition to Windows;[windows][prt-windows]                                  |
| PRT-025 | Old Format CLI Sample (no new fields)                                                                              | ServiceCes Parsing                           | Through validation and distribution                                                                                                                                                                                | unit         | [x] Adopts;[compat][prt-compat]                                                                |
| PRT-026 | Properties of three events                                                                                         | White List Verify                            | No privacy, key; Spec / Event dictionary attribute table corresponds item by item to the white list                                                                                                                | unit         | [x] Adopts;[contract][prt-contract]                                                            |
| PRT-027 | A remote workspace service collection Agent service is remote pixcode-server It's... RPC (Actor)                   | Host to create remote connections            | We have registered for a resource telemetry subscription. CLI Samples and MCP Events by `runtimeSurface=remote` Send me a message.                                                                                 | unit         | [x] Adopts;[remote][prt-remote]                                                                |
| PRT-028 | Create on the same remote collection `web-remote-replayable` attachment                                            | Attach, remote.                              | A sample of subscriptions to the adachment side gets empty, the number of bottom subscriptions remains the same, and only the one that is forwarded to Main is still Host                                          | unit         | [x] Adopts;[remote][prt-remote]                                                                |
| PRT-029 | Subscriptioned remote connection                                                                                   | Release connection handle                    | Two subscriptions were subsequently released (repeated disposes etc.) and subsequent samples were not forwarded; Missing Agent Service or single subscriptions do not subscribe to, and do not miss                | unit         | [x] Adopts;[remote][prt-remote]                                                                |
| PRT-030 | Real Far Workspace (SSH / WSL / Docker / Server) + Develop-state 1 minute window                                   | 90 seconds after connect                     | E2E Channels Read `runtime_surface=remote` It's... `cli_chat` The event, `platform` / `arch` is the value of a remote machine; There's no repetition of cell phone access.                                         | Manual       | [ ] Real long-range manual work to be completed; Subscriptions to UT only;[remote][prt-remote] |

[prt-desktop]:../../packages/desktop/test/desktopResourceTelemetry.test.ts [prt-system]:../../packages/desktop/test/desktopResourceSystemWindow.test.ts [prt-cli]:../../packages/desktop/test/processResourceCliSource.test.ts [prt-bash]:../../apps/pixcode-cli/packages/adapters/tests/bash-resource-telemetry.test.ts [prt-probe]:../../apps/pixcode-cli/packages/adapters/tests/process-probe.test.ts [prt-mcp]:../../apps/pixcode-cli/packages/adapters/tests/mcp-resource-telemetry.test.ts [prt-legacy]:../../packages/desktop/test/desktopMcpTelemetry.test.ts [prt-host]:../../packages/desktop/test/hostSelfResourceTelemetry.test.ts [prt-renderer]:../../packages/ui/test/memoryDiagnostics.test.ts [prt-scheduler]:../../packages/desktop/test/schedulerResourceTelemetry.test.ts [prt-e2e]:../../packages/desktop/test/e2e/resource-manager/telemetry/process-resource-telemetry-roles.test.ts [prt-windows]:../../packages/desktop/test/e2e/resource-manager/telemetry/windows-agent-metric-probe-absence.test.ts [prt-compat]:../../packages/services/test/pixcodeAgentService.resourceTelemetry.test.ts [prt-contract]:../../packages/shared/test/processResourceTelemetry.test.ts [prt-remote]:../../packages/desktop/test/hostServiceResourceTelemetry.test.ts [prt-guard]:../../scripts/ci/ci-telemetry-keyword-guard.test.mjs [prt-window]:../../packages/desktop/test/processResourceWindowAggregator.test.ts

### Port validation records (2026-09-15)

- UT: app / shared / servicees / Renderer 29 documents, 234 case; CLI Addeters / Bootstream 6 files, 51 case macOS Real Node subprocesses and 16.5 seconds Bash resource smoke detection; Structure door is closed for 12 case. The full amount of UT was not executed as required by the user of the promissory note. Both new returns have been verified as failed and passed: PRT-026 Document missing attribute table, and full-door leaking is forbidden CONTRACT.md.
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e` Adopted;`pnpm lint` For 0 error / 42 stocks warning; The file format change check is passed.
- `pnpm architecture:check` and `pnpm architecture:check --changed` Pass, baseline / new is zero. The doorlock was supposed to exist on the disk. `packages/services/src/storage/CONTRACT.md` Misreported as missing: the list of files received only the source code. It is now included in the compact document and excludes the source analysis of the document; The real missing is still failing, not updated.
- `pnpm knip` (b) The stock problem continues to make the order non-zero; Compares the task starting point, no value is used to export 707 704, no type is exported 915 914 and no unused export is added. Get rid of it. CLI Examples ceilings and systems CPU Internal function / type of export, full warehouse used `dep:refs` Confirm that no external references are available; Retain sampling to be achieved.
- Three old event names in the code, Hardware_profile, roll_detail_sampled, all hit zero; Tests the negative assertion that the old event has been suspended. Telemetry keywords are prohibited (56 protected documents, 2 registered exemptions).
- E2E: Run only affected according to latest user requirements PRT-023 / PRT-024, command exit code 0: PRT-023 **1 passed(59.7s)**, PRT-024 **1 skipped**(macOS Platform conditions, with Windows patches). Use `PIXCODE_E2E_SPEC` Assign `process-resource-telemetry-roles.test.ts` and `windows-agent-metric-probe-absence.test.ts`; Run ID: `desktop-e2e-20260915090553275-p30388-8c6c049d47706164`. Previous full-volume attempts have been discontinued as requested by the user, and failures such as food packages, back-office sessions, etc., remain in the counterpart product, do not serve as the result of the receipt of the promissory notes affected, and do not continue to expand. PRT-030 Real remote workspace required, not yet implemented; A subscription order cannot be used instead of a real remote acceptance.
- code-review Two-axis: Standard 0; Spec Review found 4 old file calibres repaired and no legacy realization problems. Clears the export of narrow-sinktop modules only; Status owner, sequence of sampling events, remote operator isolation and delivery boundary unchanged.

#### PRT-030 Manual authentication method (ticket 06)

1. Use it. `pnpm dev:desktop` Starts the development construction (1 minute, not 5 minutes).
2. Connect to a real remote workspace. SSH / WSL / Docker / Server either) enters the workspace to send a dialogue to confirm the remote end pixcode-cli It's pulling up.
3. Stay 90 seconds or more, so far away CLI At least once (60 seconds) and across a reporting window.
4. Read Event: E2E Environmental `ReadFinalArmsCustomEventsE2E` (a) a custom event that eventually originates from the channel taking the Main; Hand-to-hand direct view of main ARMS Export log. Scan `perf_process_window` and `runtime_surface=remote`.
5. Admitted: at least one `process_role=cli_chat`;`platform` / `arch` / `logical_cpu_count` / `total_memory_gb` is the value of a remote machine and not of a desktop; Same window host role (main / host / renderer_main) `runtime_surface=local` Two machines. RSS No add-up.
6. Turn off the remote workspace and wait for another window: the remote machine does not appear again `cli_chat` event. \*\*Note: Subscriptions were received with registry release entry; It just stops when the network goes off, but it's because it's far away. CLI is no longer available to prove that the subscription has been released - to verify the release, the path to workspace must be closed.
7. Mixed scene: Desktop end connections are missing `capabilities.processResourceTelemetry` The old independent, Server, confirmed that it was still operational. RPC, the old Core does not quit and has no resource event subscription; Reconnect to the declaration capability, Server, confirm four types of telemetry for normal transmission. Real old version Desktop E2E The gap of the fixture is found in the fixation validation document.

** Combination boundary (R1 / N2 fixed)**: previously Host subscribes unconditionally to remote `onDynamicProcessResourceSample`,`onDynamicMcpTelemetry`,`onDynamicMcpResourceSamples` and `onDynamicToolExecResource`. Not only old versions earlier than the first two events are at risk, benchmarking `26dcf8d27c` The last two of this additions are not available. The unknown event will pass the old end. `ProxyChannel`,`ChannelServer` and WebSocket Read Cycle Throws out, causing Core to exit; Desktop Sync try/catch There are no crosses in sight.

Current Host Check Before Sending Subscriptions `/api/server-info` optional capability fields; Skips this side event when you lack capacity and retains a normal connection, not guessing by version. Both Server realizations declare support. Local and Disktop-based deployments SSH/WSL/Docker Keeps the original subscription path. Universal for the old Server RPC The behaviour of the unknown event has not been changed by the client, but this telemetry portal no longer sends an event subscription to Server that does not support it.

## Out of Scope

- **`cua_helper` Roles**. Windows Helper by Host FORk running workspace packages `packages/pixcode-cua` Helper runtime, built with the Helper entrance where the package needs to be modified; macOS Helper.app Pulled from launchd, not in the process tree, Host `ps` Pick. Phase two: Helper runtime self-reported in the existing heart rate CPU and RSS Zero external processes.
- Yes. pixcode-server I'm not going to be alone. MCP / Bash probe. Far CLI Self-generated resource facts are forwarded along established trusted Host play, which is connected by 08/09.
- Windows. MCP CPU With the Bash process tree. The direction is an original extension of a zero external process (GetProcessMemoryInfo / GetProcestimes), independent engineering volume.
- The configuration of the four categories C, D, E and F alarm rules (rules are defined in this paper and are accompanied by data accumulation).
- Resource Manager Window and its Windows CIM Sampling. It is triggered by the user opening the window, not by telemetry, but by a mechanism similar to that of historical accidents, it is suggested that a separate assessment be replaced by a tasklist.
- Stability events (perf_crash, perf_anr, perf_process_exit, etc.), data catalogue volume events, network events, etc.
- Local `[memory]` The line format of the diagnostic log and the field counter remain unchanged.
- Cell phone remote control with Web end not involved.
- ARMS Console has its own alert configuration.

## Further Notes

- The charges are based on the quoted figures. The design principle is the first effect, on which basis it should be deleted without a hard budget.
- The alarm found that all were being completed on the self-built platform, for the reason that no version of the threshold change was required; Valuable warnings are group judgements; The client determination logic itself has bugs and is not visible.
- CPU Statistical retention p95 and pek, memory only pak and mean: CPU The hazard comes from continued high occupancy, single point peaks are normal noise, p95 filter noise and pek retains the diagnostic value of whether "100% has occurred"; The memory hazard comes from a high water level. OOM Risk, peak is the critical mass, p95 in 5 minutes is almost equal to peak.
- The Bash 15-second threshold is a sampling strategy and not an abnormal determination: short orders have no sampling opportunities and no amount of information.
- and [memory-diagnostics-log.md](./memory-diagnostics-log.md) Relationships: Local logs continue, but the source of samples shared with the renderer is shared with this spec. CLI It's already a shared form, Main's head read into the same tick.
- and [pixcode-data-size-arms-telemetry.md](./pixcode-data-size-arms-telemetry.md) Relationship: Data catalogue volume event `resolveResourceUsageScene` Judge backstage, this spec retains the semantic of the function.

## Structure governance decision-making records

```text
owner: main process resource telemetry module (role window, system window, unique aggregation of Bash instant events and ARMS exit);
                  The self-collected transient facts of each process are held by their respective samplers; the MCP pid ↔ mcp_id mapping is only held by the CLI tracker
command path: main 10s tick (getAppMetrics + os) → bounded window → 5min flush → sendCustom
                  renderer / host / scheduler 60s self-ingest → IPC / parentPort → main ingest
                  CLI 60s self-collection, 5min MCP, Bash completion → protocol notification → Host forwarding → main ingest
derived views: perf_process_window / perf_system_window / perf_tool_exec_resource; local [memory] log
                  ARMS samples from the same reading
ordering: The window is divided according to the flush clock of main; the late self-sampling book enters the current window; exiting flush does not trigger new sampling
idempotency: Samples have no side effects and are lost if lost; no outbox, no retries, and no persistence
delivery: desktop-only; do not enter session/event, V4 conversation frame, task realtime bus,
                  snapshot, queue, continuous or replayable restore the link; mobile phone /remote does not participate
performance: main zero external processes; full link disabled PowerShell/WMI/CIM/wmic; whitelist probe only within CLI macOS ps
                  With Windows tasklist, 1s timeout, 3 failures deactivate; one unref timer per process
reuse decision: reuse getAppMetrics, process role pid registry (collectChromiumProcessRolePids), memory diagnostic log timer, CLI sampler,
                  Host forwarding module, FinalArmsCustomEvent E2E controller, PERF-RES-01 access control;
                  The PS sampler on the Host side of the resource manager is not reused (on-demand UI sampling, different responsibilities)
contracts/spec: this article; shared protocol schema and host response schema; performance-telemetry-catalog.md event dictionary
```
