# Agent Shutdown Latency

## Goal and Boundaries

A normal shutdown first lets the stdio CLI receive EOF and complete its protocol, SQLite, and session wrap-up within its 1500ms total exit budget; if it does not respond, the entire managed process group is reclaimed. Protocol failure, root-process exit, and whole-group emptying are three distinct facts and cannot substitute for one another.

Shared CLI and workspace ownership rules are in [shared-task-cli](../shared-task-cli.md). Session data, the App↔CLI protocol, and the desktop-continuous and mobile-replayable input and recovery boundaries do not change here.

## Windows: Ownership Established at Creation

Windows 10 / Server 2016 and later use the native `pixcode-runtime-host.exe`: it creates an independent, uniquely named Job with `KILL_ON_JOB_CLOSE` enabled; through `PROC_THREAD_ATTRIBUTE_JOB_LIST` it groups the CLI at creation time with the main thread kept suspended. After the Host installs protocol and lifecycle listeners it issues start, and the native host resumes the main thread and confirms started. Grouping failure rejects startup, with no fallback to PID/PPID/CIM inference.

```mermaid
sequenceDiagram
  participant H as Host
  participant N as Native host
  participant J as Windows Job
  participant C as CLI
  H->>N: Start, independent control pipe
  N->>J: Unique Job, KILL_ON_JOB_CLOSE
  N->>C: Creation-attribute grouping, main thread suspended
  N-->>H: ready (real CLI PID)
  H->>H: Install protocol and lifecycle listeners
  H->>N: start
  N->>C: Resume main thread
  N-->>H: started
  H->>C: stdin EOF
  H->>N: close (record only the first)
  Note over N,C: Normal wrap-up waits at most 1800ms
  C-->>N: Root process exited (independent handle)
  N->>J: TerminateJobObject when necessary
  N->>J: Query ActiveProcesses
  J-->>N: 0
  N-->>H: empty, host exits
  H->>H: Release old ownership, allow next generation to start
```

- CLI standard input, output, and error pass through verbatim; the control pipe does not mix into the business protocol. Only the three stdio handles are inheritable; Job, control connection, and Host handles are not.
- The CLI PID is used for resource management, network capture, and lifecycle events; the Node `ChildProcess` PID/exit belongs to the native host, and the two are clearly separated.
- Normal wrap-up retains the full 1800ms, without first subtracting query/kill reserve time. Repeated close does not extend the grace. When the root has already exited, residual members can be cleaned up immediately.
- The normal path succeeds only when the Job's active members reach zero and the host has exited. The native host queries its own Job, not the system process table; it calls no PowerShell/CIM/taskkill and does not rediscover descendants along reused PIDs.
- When the Host process handle ends or the control pipe disconnects, the native host immediately terminates the Job; when the host is killed, the last Job handle closes and the kernel terminates members. Creation attributes avoid leaving an unmanaged suspended CLI between create and post-hoc assign.
- Abnormal host exit may never deliver empty. The Host must first wait for the old host to exit, then start the same binary's read-only `--check-empty <jobName>`: cleanup counts as complete only when the original Job does not exist or its active members are zero. The named object is destroyed by the kernel only after the last handle closes and all associated processes exit. On access failure or remaining members, ownership is retained and later active requests re-verify.
- Timeout is not emptying evidence. Cleanup-wait failure does not break the control connection, cache a permanent-failure Promise, or allow a new instance to start over old ownership. Current in-flight cleanup shares one Promise; retries must not reallocate this round's deadline. Passive queries do not start cleanup.

## Windows Exit Diagnostics

Diagnostics only supplement facts and do not change exit classification, control frames, the 1800ms grace, or Job cleanup order.

- The Host records Host/helper/CLI PIDs, exit code, error code, last valid control event, root/empty, and active-shutdown state in the existing helper exit and control-pipe error/close callbacks. Each spawn uses a random run identifier containing no workspace, correlating handshake failures whose PID is not yet determined.
- The native helper fixes the first reason at existing termination decision points, distinguishing control loss, parent-process exit, root exit, suspended-start cancellation, startup timeout, and shutdown-grace exhaustion; it outputs a single exit summary with fixed markers. Failures record only fixed stage names and Win32 error codes, never commands, paths, environment, or arbitrary body text.
- The native summary reuses the existing stderr line-by-line entry, strictly projecting finite enum, numeric, and boolean fields before writing to production logs; other stderr still follows the original path, with no new protocols or listeners.
- Pipe EOF and helper exit belong to different event queues, so log order cannot prove fault causality. When the helper is externally force-killed there may be no native summary, and the Host's actual exit record also cannot identify the terminator.

```text
helper/pipe facts -> existing stderr and exit callbacks -> safe-field logs -> existing diagnostic package
                                          `-> existing exit and Job cleanup (unchanged)
```

Acceptance confirms, in existing native/Host scenarios, the diagnostic fields and cleanup behavior for normal root exit, control disconnect, and helper killed; it does not conclude that historical faults are fixed.

## Exit Budget and Concurrency

Main ordinary exit and update installation share a 7.5s forced Host end and a 9s total wait upper bound; early completion returns immediately. Cron and Host start concurrently, and update installation still retains its own resource scan and installer handoff.

The Host's local service cleanup and remote registry cleanup start in parallel. Local services first close Agent admission and start CLI reclamation, avoiding normal EOF grace being exhausted by cloud content, terminal, or remote-connection cleanup. A single Agent cleanup round and its internal retries share a 3250ms deadline; the service stage waits at most 3500ms. Other services and remote connections remain their original owners' responsibility.

stderr is retained until stream close or a bounded 250ms drain after root exit, and diagnostics are reported under the old runtime identity. An stderr fault cannot by itself close a healthy protocol.

## macOS/Linux

The independent process group and discovered-member snapshot established at Host spawn continue in use. The snapshot is saved before EOF, after which signals are sent and registered identities verified. When a PID is reused, signaling the new process is prohibited. When the process has already exited, return immediately; failures retain the owned process and the next active request retries.

This change revokes the previous incremental patch for Windows CIM/taskkill and does not extend generic process-tree tool behavior. Other independent callers still using those tools are outside this CLI Job hosting boundary.

## Build and Acceptance

- Native source, CMake, and process acceptance live in `scripts/windows-runtime-host/`; the build entry is `scripts/build-windows-runtime-host.mjs`.
- Desktop dev/packaging, Windows Web Server dev, and Windows Source Server stage all prepare this component. Windows supports MSVC x64/ARM64; cross builds need the corresponding MinGW toolchain. Artifacts check PE architecture, and the dev cache verifies source and binary digests. Desktop releases follow existing signing and signature-consistency checks.
- Native acceptance checks normal 1450ms wrap-up, unresponsive trees, root-exit descendants, control disconnect, helper killed, and suspended-start cancellation, holding root and descendant handles separately to confirm exits. Host scenarios additionally check post-failure retries, shared concurrency, moves, and passive queries.
- In-container cross-compilation, Wine, Linux Host, and desktop/phone regressions are recorded separately. Wine does not represent native Windows verification; real Windows devices, real nested Job/MCP/browser, signed installers, and ARM64 runs are filled in later as agreed.
- No database migration. The new mechanism is established on new CLIs after upgrade restart and does not attempt to take over processes left by the old App.

The repeatable native Windows acceptance entry (run at the repository root):

```powershell
cmake -S scripts/windows-runtime-host -B .tmp/runtime-host -A x64
cmake --build .tmp/runtime-host --config Release --target pixcode-runtime-host pixcode-runtime-host-acceptance
pnpm exec esbuild packages/services/src/windows-runtime-host/index.ts --bundle --platform=node --format=cjs --outfile=.tmp/runtime-host/Release/adapter.cjs
.tmp/runtime-host/Release/pixcode-runtime-host-acceptance.exe .tmp/runtime-host/Release/pixcode-runtime-host.exe
node scripts/windows-runtime-host/host-acceptance.cjs .tmp/runtime-host/Release
```

Acceptance timeouts should retain logs; a process still running must not be interpreted as passed. Container execution additionally needs the corresponding cross-compiler and Wine; Node 20 compatibility execution is only for Wine, and the formal App still uses the repository-prescribed runtime.
