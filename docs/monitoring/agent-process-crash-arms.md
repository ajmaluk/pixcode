# Agent Process crashes ARMS Report.

## Objective

Desktopend Host Pulled PixCode Agent Normal Node subprocesses, which do not belong to Electron `child-process-gone` Automatic collection range. Agent Unexpected exit required by existing `RuntimeProcessLifecycleReporter` Actively deliver crash to desktop Main, then call by main ARMS `sendCustom`.

This function also meets:

- `perf_agent_start.value=1`, as Agent The denominator of the crash rate of the runtime level.
- `perf_agent_ready.value=1`, means the same runtime passed provider/model The door is closed and the model can be executed.
- `perf_agent_crash.value=1` for statistical purposes Agent Number of crashes.
- Original event maintains dissensitized, long-limited error messages that support the imposition of error codes and the stabilization of fingerprint aggregation.
- Actively close, workspace restart, application exit does not count as collapse.
- Cell phone continues to re-use desktop shared host, not duplicated at relay or Web end.

## Status and time series

```text
Agent stderr
   │
   ├─ Node spawn successful
   │    └─ host IPC → desktop main → perf_agent_start
   │
   ├─ Agent service through provider/model access control
   │ └─ ProcessManager.markReady (idempotent once per runtime)
   │         └─ host IPC → desktop main → perf_agent_ready
   │
   ├─ Host services: desensitize and retain up to 20 lines (native fatal header + subsequent stack tail)
   │
   └─ Agent exit
        │
        ├─ terminationIntent=expected
        │ └─ Only process registration and cleaning is done, no perf_agent_crash is issued
        │
        ├─ terminationIntent=watchdog_recycle
        │ └─ Request timeout recycling, not mixed with crash
        │
        ├─ desktop lifecycle=app_quit/update_install
        │ └─ main has entered the irreversible exit process and does not issue perf_agent_crash
        │
        └─ No terminationIntent
             └─ host IPC → desktop main
                  ├─ terminationReason=protocol-close
                  │ └─ Even if it ends up being SIGTERM/0x40010004, still sending perf_agent_crash
                  │
                  ├─ No structured root cause and exitCode=0x40010004 / signal=SIGTERM
                  │ └─ Controlled termination noise, no perf_agent_crash
                  │
                  └─ Other unexpected exit
                       └─ ARMS perf_agent_crash(value=1)
```

`protocol-close` Yes. Agent The common result after the crash is not an active exit intention, which prevents exit from being marked as expediated.

Stderr keeps the limit of 20 rows with 1,000 characters per row. `FATAL ERROR:` Afterwards. native/JS (a) Barn and split lines cannot squeeze the wrong head; Keeps the wrong header and the latest 19 rows when exceeding the capacity. Return to normal slide when the normal log is followed, avoiding permanently attaching the history head to unrelated exit. Change only the choice of existing memory evidence and do not add a log to write, stream listener, exit waiting or clean up dependency. Run-time acceptance with the same tail achieved, actually triggers the restricted stack OOM And verify the end. ZIP There's still one. OOM Category and pre-crash distribution.

Desktop Main is the only factual source of application for exit life. `perf_app_exit` It must be sustained after dispatch. `app_quit` / `update_install`, until the process is withdrawn; Host IPC Late. Agent Exit cannot be re-mixed even if there is a lack of nematism intent. In addition, local desktop RUM Borders will Windows `0x40010004` and POSIX `SIGTERM` Considered controlled termination feature when structural causes are lacking: even if Host does not provide a terminologies indent, it is not reported to the crash. `protocol-close` (a) The intention to withdraw cannot be established by itself; Host must use the first cleanup as the reason `terminationReason` Pass it to desktop main. Even if the subsequent process tree recovery produces the above-mentioned system exit feature, desktop RUM Crash continues to be reported as agreed failure. This compatible classification only affects RUM, do not rewrite the host process life cycle event.

Ready status by Agent Service is held because "process has spawn" and "implementable model" are two different stages. ProcessManager is only responsible for making the first ready and the current `runtime_instance_id` Tie and carry in the exit incident `runtimeReady`. No, no, no, no. IPC Inverse phase of arrival sequence: New Host clearly map to `startup` / `runtime` Map to the old Post field when it is missing `unknown`.

## Incident compacts

### `perf_agent_start`

- `group`: `stability`
- `value`: `1`
- Trigger: Node `ChildProcess` Send `spawn`, confirms that runtime has actually started.
- Properties: `process_role=agent`,`runtime_instance_id`,`runtime_generation`,`provider`.

### `perf_agent_ready`

- `group`: `stability`
- `value`: `1`
- Trigger: The same runtime first passed provider/model The door is closed and is still in the process of survival.
- Properties: `process_role=agent`,`runtime_instance_id`,`runtime_generation`,`provider`, `startup_duration_ms`.
- The same. `runtime_instance_id` (a) Report at most once; Read-only start-up but provider/model When not ready, only produce `perf_agent_start`, don't produce ready.

### `perf_agent_crash`

- `group`: `stability`
- `value`: `1`
- Trigger: Created Agent Runtime, however, did not take the initiative to withdraw from the process when it occurred. The lack of structural causes. `0x40010004` / `SIGTERM` (a) Still inhibited by the controlled termination feature; `terminationReason=protocol-close` is not affected by the eventual withdrawal of the signature. Even... `exitCode=0` It's a long run. Agent Self-termination is also an unintended withdrawal.

Properties:

| Fields                | Annotations                                                                      |
| --------------------- | -------------------------------------------------------------------------------- |
| `process_role`        | Fixed to `agent`                                                                 |
| `incident_kind`       | Fixed to `unexpected_exit`                                                       |
| `exit_code`           | Empty string when no exit code                                                   |
| `signal`              | No signal is empty string                                                        |
| `termination_reason`  | Host reservation structured withdrawal root causes, for example `protocol-close` |
| `error_name`          | Extract from end of stderr, unidentifiable `AgentProcessExit`                    |
| `error_code`          | Ripping from Node 's error output, e. g. `EPIPE`                                 |
| `error_message`       | Summary of errors after dissensitisation                                         |
| `error_stack`         | stderr tail of dissensitized and maximum 4000 characters                         |
| `error_fingerprint`   | Normalize misnames, miscodes and initial errors for stabilization of Hashi       |
| `stderr_line_count`   | Agent Number of lines to output to stderr throughout the life cycle              |
| `runtime_instance_id` | random opacity IDs generated by spawn each time, excluding workspace/PID         |
| `runtime_generation`  | Current Workspace Agent Runtime Generation                                       |
| `uptime_ms`           | Agent Lifetime from spawn to exit                                                |
| `crash_phase`         | `startup` / `runtime` / `unknown`                                                |
| `termination_class`   | `exit_zero` / `exit_nonzero` / `signal` / `unknown`                              |
| `diagnostic_class`    | `oom` / `sqlite` / `errno` / `generic` / `none`                                  |

Diagnosis extracts by definitive priority: exit code OOM SQLite errno General anomalies No diagnosis. `[Object]`, object end brackets, GC title, nativeback address, Node internal location, SQLite ExportalWarning, and util.inspect Print object properties rows (e.g., HTTP Response Header `server: 'ESA',`) Only after dissensitisation `error_stack` ♪ I can't be ♪ `error_message` or `error_code` Source. OOM Use `AgentOutOfMemory / ERR_OUT_OF_MEMORY`; errno has to put `EPERM`,`EPIPE` Waiting for writing `error_code`; SQLite, even without SQLite code, pass. `diagnostic_class=sqlite` Aggregation.

- Exit code first: Windows exit code `0xE0000008`(decimal 37580963992) Yes Chromium/PartitionAlloc An anomaly code to terminate the process when the system can submit memory depletion, without stderr. It's a direct attribution. `AgentOutOfMemory / ERR_OUT_OF_MEMORY`,`diagnostic_class=oom`,`error_message` Fixed to `Native memory allocation failed (exit code 0xE0000008)` Fingerprints don't read stderr. Press `exit_code` The ratio of inadequate memory crashes on the statistical line can be distinguished by the JS stack OOM.
- Other platforms do not have equally definite exit signatures: Linux/macOS Up the Chromium distribution failed as SIGTRAP/SIGILL(a) The same as an arbitrary assertion of failure; Core OOM killer with macOS Jetsam SIGKILL, with manual `kill -9` Same. Therefore, not infer insufficient memory by signal, V8 stack OOM Still recognize from stderr head out of memory.
- No visible `code:` I don't think so.`error_code` Accept only Node/libuv Urno Name (includes) `os.constants.errno`), Node dns error code (e. g. `getaddrinfo ENOTFOUND`),`ERR_*` and `SQLITE_*`; I don't want a list. `EOF`,`UNKNOWN`. The regression test is checked individually by the run-time Node 's own error code, and the new Node 's new name leaks directly fail; `ESA`,`END`,`ENV` This type of uppercase is not a wrong code. Long-run Agent The end of Stderr is often a few hours ago. Only when there's noise. `error_message` Back up. `Agent process exited unexpectedly (code=…, signal=…)`, the fingerprints are therefore distinguished by the exit code.
- Achieved:`packages/shared/src/agent-crash-diagnostic/agentCrashDiagnostic.ts`. Re-entry sample (includes 0xE00008 + 429 response head dump) `packages/desktop/test/agent-crash-diagnostic.node.test.ts`, `pnpm --filter @pixcode/desktop test:agent-crash-diagnostic` Run; MR to diagnostic rules, servicers stderr collection, `desktopStabilityTelemetry.ts` or test itself, CI job `test:agent-crash-diagnostic` Auto-execution, failure is failure of the job.

### `perf_agent_spawn_error`

- `group`: `stability`
- `value`: `1`
- Trigger: Agent Command or cwd cannot spawn.
- Properties reuse `error_name`,`error_code`,`error_message`,`error_stack`, `error_fingerprint`,`diagnostic_class`, and carry the one you're trying on `runtime_instance_id`.

## Quit Category

| Reason                                              | Classification                                                  | Report to Crash |
| --------------------------------------------------- | --------------------------------------------------------------- | --------------- |
| `workspace-dispose`                                 | `expected`                                                      | Yes             |
| `manager-dispose` / retry                           | `expected`                                                      | Yes             |
| `request-timeout`                                   | `watchdog_recycle`                                              | Yes             |
| desktop `app_quit` / `update_install`               | Apply exit protection                                           | Yes             |
| Windows without structured root causes `0x40010004` | desktop RUM Controlled termination compatibility classification | Yes             |
| There's no structural cause. POSIX `SIGTERM`        | desktop RUM Controlled termination compatibility classification | Yes             |
| `protocol-close` Whatever after code/signal         | Do not set incent, keep `unexpected`                            | Yes.            |
| No other message requested code/signal exit         | `unexpected`                                                    | Yes.            |

The first set-up terminus is the root of the facts, the successor cleanup and so on, which does not cover it.

## Privacy and capacity

- Ban Uploads `workspacePath`,`workspaceIdentity`, command, args, environment variables, session/task id or model input output.
- There's only one rule to hide: `redactAgentDiagnosticSecrets`(`@pixcode/shared/agent-crash-diagnostic`). Service collection line by line of stderr `pixcodeAgentProcessManager.ts` It's... `redactAgentDiagnostic`) and desktop main before reporting (`sanitizeAgentCrashDetail` All call it, not each maintaining the rule. There was a two-storey, serviceces first to replace it with an endowment. `Authorization: Bearer <token>` It's... `Bearer` After changing it, main can't recognize it. `error_stack` Report. The rules are the same for processed text arrays, etc., with a two-layered cascade and only one running result.
- Cover order: `Bearer` / `Basic` Certificates set-cookie Token, autoration, password, secret, etc. `sk-...` API Key (wrong text should not be missing) `token=` / `Authorization` It's prefixed and bypassed by dissension. Cookie's value is replaced with a closed quote only when it's marked with quotation marks, behind the same line `"code":"ECONNRESET"` Can still get the wrong code? Replaces the line end without quotation marks with more than a few cookies without leaving the latter paragraphs. Replaces the quotation marks with the quotation marks, otherwise they will be treated as values without quotation marks when running again.
- Replace the absolute path of workspace with `<workspace>`, the error details are cut to 4000 characters.
- ♪ You're the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one that's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one who's the one that's the Windows/macOS/Linux Common user home directory; Remove any absolute path, any other path before the fingerprints are created UUID, PID , avoid leaking paths and high base numbers.
- ARMS Reported bystander observations; Any schema, IPC or `sendCustom` Failure is not a matter of control. Agent Start, exit and automatic recovery.

## Agent Process Level Abnormal Border

protocol mode (`app-server` / `agent-server`Here CLI The entry point installs an abnormal process-level boundary covering:

- `uncaughtException`
- `unhandledRejection`
- `uncaughtExceptionMonitor`

The border contains diagnostic information. `stderr` Do not write normal text to stdout to avoid sabotage PixCode Protocol NDJSON Channels. The unknown anomaly that arrived here meant that the business level was not restored: the first exception report was handed over. CLI Life cycle owner has exited and no new business is accepted. Ordinary requests/models/tool errors are still processed at the original operational boundary.

```text
uncaughtException / unhandledRejection
             │
             ▼
CLI process-level boundary
             │
             ├─ stderr: record type, error name, message and stack
             ├─ stdout: do not write any diagnostic text
             └─ CLI owner stops accepting orders, cancels and cleans up, and exits with non-zero
```

Early realization of life-savings through listener, dependent on Host timeout recycling; The assumption is invalid when the parent has disappeared and stderr moves EPIPE It triggers the border again and recycles the bad pipe. Now stderr writes about the synchronous/discretional failure of the flow independently at the border and the discontinuation of the export; You can't ignore the other streams. EPIPE.`uncaughtExceptionMonitor` Only record that the report is still consolidated by rejection reporter. Follow-up anomalies during the clean-up period do not repeat the diagnosis and do not extend the first exit time limit. I'll see you in full time series. CLI Protocol process life cycle

This boundary is installed only in protocol mode and does not change normal headless CLI, TUI The original command failed to quit semantics. `perf_agent_crash` Still indicating actual withdrawal; An exception does not affect an error in JS reporting.

### CLI JS Unusual Report (2026-09-14 introduced)

Root: the abnormal boundary retains the process, but only debug / exit tail, Electron SDK Cannot automatically capture Node subprocesses abnormal. Must be visible when abnormal. `exception`, you can't rely on exit logs `console.error` Automatically collect.

```text
CLI exception boundaries (errorId unique source of truth)
  → stderr single line [pixcode-process-exception] JSON v1
  → ProcessManager verification/desensitization/bind current runtime_instance_id
  → RuntimeProcessLifecycleReporter.onException
  → Host IPC agent-process-exception (runtime schema verification)
  → desktop main sendEvent(exception, type=error)
  → RUM JS error
```

- Share Open Contract as `@pixcode/shared/process-diagnostic` and from PixCode Protocol portal export. CLI / SEA Build a lias must state the subpath precisely and avoid being spelled by universal shared arias index.ts After. Field is `version/errorId/kind/origin/name/message/stack/occurredAt`; kind/origin Accept only uncaughtException / unhandledRejection. Name maximum 128 characters, message 4000, bar 16000, JSON Line maximum 128 Ki characters (overwrite) JSON (a) Conversion expansion; Unknown version, extra field, damaged frame not forwarded.
- Same time Monitor + uncaughtException Only once will it be exported. Node triggers origin =unhandledRejection It's... uncaughtException, and then trigger after processing unhandledRejection; This situation is reported uniformly once by the latter and avoids the same double counting. Original readable stderr reserved for old Host and rash tail; New Host does not add structured lines to tail. CLI Early start-up will allow output, without reliance on stdout protocols; The diagnosis itself does not add a new timer, retest a queue or business state, and the exit time period is due CLI Lifecycle is held in uniform. No sequenced/written failure can be thrown again.
- ProcessManager uses only the runtime identity of the child when it was created, instead of searching for the "current process" by path, to avoid the lateness of the old process being classified as the new runtime. IPC The anomaly is an observation bypass, not participating in the ready / exit / task status.
- Main, yes. RUM SDK ♪ And the only thing that's heavy ♪ runtimeInstanceId + errorId (a) Retain the most recent article 1024 which has been submitted; SDK Synchronising failed. The same cage is different errorId Separate counts must be made. There is no guarantee that the abnormal service of the pipeline, which had not been written before the killing, will not be resumed or collapsed through the abnormal inference process.
- RUM The event retains the original misname, dissensitized message, and the inn, accompanied by procss_rule=agent, procs_error_kind, procsec_error_origin, Error_id, runtime_instance_id, runtime_gendering, lane (if any), app_version, arms_env, device_mid and stable fingerprints. Follows the dissensitization of the main and the upper limit of the 4000 character; No workspace, command or task/session Identification.
- Exit / spawn failed log with a clear diagnostic mark, filtering only console.error Packaging events; Local error logs maintained, other console.error Keep collecting. For perf_agent_crash /perf_agent_spahn_error reported readinfo to avoid reporting success and creating JS error.
- Old and new CLI/Host (a) Retain the original rash when the mixage is reported; New abnormal contract stays unchanged. This time overwrites the desktop Host started directly CLI; Independent Terminal CLI, SSH/WSL/Docker Far Agent The independent collection portal is not in this new range. Cell phone. shared-host Re-use this sidewalk, no. relay/Web Duplicate, task collectable and web available, owner/lease/The semantics of the queue remain unchanged.

Receiving and Inspection: Real CLI throw / rejection, once before exit; There is then a field exit 1 that produces a physical exit event, an unpackaged log JS error. Host generates exit tail after stderr dry, not a child event or hair EOF Turn off the diagnosis. Overwrite IPC Illegal input, non-Error rejection, production debug closing, trans-platform path desensitization, repeat incidents, failure to report isolation. Online verification and simultaneous recording SDK Request/HTTP Respond, and in RUM Checks the index results against the unique tag.

## Authentication

- Naturally. `exit 1` Nature `exit 0`,`SIGKILL` Both produce a crash once.
- Missing `terminationReason` Time, Windows `0x40010004` and POSIX `SIGTERM` Even if it's temporarily marked `unexpected` And it doesn't produce crash.
- Success spawn creates a start, and start/crash It's... `runtime_instance_id` Same.
- Initiatives workspace/app Cleanup doesn't produce crash.
- `perf_app_exit` He arrived after a walk. Agent Exit does not produce a crash, and lifecycle does not recover to runtime.
- `protocol-close → SIGTERM / 0x40010004 / other exit` Both create a crash and carry it `termination_reason=protocol-close`.
- Start / ready / crash of the same runtime `runtime_instance_id` I'll be back in a minute.
- Quit before `crash_phase=startup`, ready exits as `runtime`, Old Host missing field is `unknown`.
- OOM SQLite, Errno. `diagnostic_class`, the structural noise does not enter the summary.
- spawn `ENOENT` One time. `perf_agent_spawn_error`.
- The credential and workspace paths in stderr will not enter the final payload.
- A very long stderr cut to 4000 characters.
- Two runtimes crash in a short time, two events, and by a different way. `runtime_instance_id` Distinction.
- Uncaptured Synchronization anomalies and unprocessed files in protocol mode will be written in stderr, but will not be immediately allowed CLI Process exit; Normal CLI/TUI This is not the case, but it is not the case.
- Process level abnormal boundaries do not write non-agreement text to stdout and do not cover existing ones `process.exitCode`.
