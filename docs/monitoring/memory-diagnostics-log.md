# Process memory local diagnostic logs

Status: ** confirmed, achieved as per this spec**

## CLI Distribution of diagnostics (3.18.1)

In addition to the 60-second base log below, CLI app-server Independent, well-established diagnostic records are activated when ready. The aim is to link memory growth to the distribution of code positions without changing mission movement, recovery or model behaviour.

- CLI Aadapter is the only owner that collects and files. Bootstrap provides only read-only counters and stops collecting with runtime.
- Read a breakdown of memory and read-only count for every 15 seconds and retain the most recent 8 readings; Read-only session size with V4 container, do not call for history events `eventStore.getStats()`. Keeps the full event statistics in the 60-second cycle and does not run through the text and does not re-sequence business objects.
- Use process Session, do not open debug port, do not read script source code, do not generate/load source Map, do not shoot head snapshot, do not initiate GC. Allocation of sampling interval 1 MiB, deep 16; Reset the sample window every 60 seconds.
- (b) A maximum of 4096 profile nodes per 15 seconds of sampling, with only 32 pre-output allocated hot spots and the last 8 layers of each hotspot. No, it's not. retained-size/The holding chain, Buffer backing store, is not necessarily reflected in JS policy and must be combined with external.
- Saves only the number of functions published by the bookle and the row number starting with 0. Other scripts do not save paths, function names or source codes. Save bundle SHA-256, build version, Node/V8 Versions, examples of processes and PID, to facilitate positioning on the internal equivalent.
- A maximum of one pick/write operation per round, leaving the current wheel unlisted while busy. A single sync sampling/show exceeding the limit of 25 ms or nodes, and this process is permanently downgraded to a pure indicator. Sampling anomalies are similarly downgraded; The task must not be thrown in error. Start and exit without waiting for disk collection. In sync to the boundary count, recorporer only aggregates the time of sync with the current round indicator/show; `await` Other operational work prior to recovery is not included in the diagnostic budget. 25 ms is a smelting determination after completion, which cannot be interrupted by an active V8 operation and does not declare a hard real-time cap. The threshold, sampling frequency and permanent downgrading strategies remain unchanged. The downgraded records retain the last valid hotspot and the time it is collected to avoid a pure indicator rotation to cover the evidence available. (a) When the results of the round are projected but actually time-consuming and over-budget, the valid result is preserved and melted; Do not discard evidence that has already been paid, do not collect it any more. If nodes exceed limits or are not effectively projected under stack pressure, only the previous results are retained. sampler optional `degradation` Saves the first downgrade `reason`,`at`,`durationMs`; Reason qualified to `start-budget`,`start-failed`,`profile-budget`,`profile-node-limit`,`heap-pressure`, `write-backpressure`,`profile-error`. These fields cannot be covered by subsequent pure indicators. This field is still exportable without the old record. 80% of maximum stacked and then downgraded, not close OOM Time-based profile. The writing disk releases profiler at the end of the window where it will be sampled in a way. The slow disk does not result in an unlimited accumulation of sampling status.
- All CLI Process Sharing `~/.pixcode/cli/memory-diagnostics`: Up to 2 completed files per instance, up to 16 complete directories, 64 KiB per completed file, not exceeding 1 MiB in total. The catalogue lock line executes phase-out and writing, and competitions only attempt briefly to throw the current round. Phase-out before writing, atom replacement; Locked to clean a temporary file left over from the previous crash, thus adding up to one additional 64 KiB temporary file. The file is over seven days out. JSONL No additional growth can be restarted with the duration of the operation or the process.
- Feedback full/compact And manual logs export records. Feedback places this directory in front of the normal log, only accept specified filenames and structured digital/position fields, and not discard the entire section because it is dissensitized by the generic body; Environment variables, dialogues, tool parameters, configurations, or script content are not available. When the feedback does not choose to attach a log, the directory is not packaged or uploaded.
- Far CLI (a) Recording at the remote end; The feedback does not automatically download remote diagnostics. The mobile phone is still in service, with no additional repeat collectors.
- This restoration does not modify process exits, restarts, signals, protocol closures, stderr dry, process tree recycling and ownership. Do not add exit listening devices, exit sampling, brush disk waiting, force GC or head snapshot. Stop just stop already collecting resources and not wait for the drive; Write failed or busy to throw the current round. Verifys the use of a quarantine directory without touching a real session.

```text
app-server ready → adapter allocated samples + 15s metrics → bounded file (directory lock only write)
                        ↓ 60s reset ↓
                   Exceed the budget and only keep indicators Existing feedback/log export → Structured security projection
runtime stop → stop the watch, disconnect the inspector; the crash depends on the files that have been written before
```

Receiving and Inspection: CLI Return to over-covered sample window reset, over-budget downgrade, stop without writing, slow-written without queues, with retention caps, expired/temporarily file clean-up and data-ban fields; Validate the distribution position of the compressed buddle when running real-time with the growth of the Buffer 's external; The true archive function is verified with a synthetic record full/compact This is the first time that the government has been able to provide information on the situation. Run the same load sample switches. CPU/(b) Time-consuming and single-collection costs; No "low sampling frequency" is used as a substitute for performance evidence.

On-site verification (2026-11, macOS, Node 24.21.0 distributed with the desktopend: Compressed and without source Map synthesized bookle successfully recorded assigned and matched SHA-256, single inspection timed 13.8 ms. In the eight peer-to-peer sampling of the same load tests, the median time-consuming values were 441.9 ms and 446.6 ms (approximately +1.1%), CPU The median has not increased. The short test measures the allocation of sampling costs and 15 seconds of time-check costs are measured separately and cannot be extrapolated to guarantee the performance of all real missions. 8 Process competitions are written 400 times and 14 valid documents are retained, total 10,164 bytes, without any remaining locks or temporary documents. The true feedback archive retains the assigned location and removes the injection of the text and environment variable fields; Windows/Linux Could not close temporary folder:%s

The return of the diagnostic evidence: `node packages/desktop/scripts/cli-diagnostic-evidence-smoke.mjs` Use actual Inspector, file save and ZIP Archiving; Verify that busy schedule does not stop, actually allocate, restricted piles OOM/Uncaptured, big post and crash security projection, normal/unusual exit and diagnosis failed. The script report runs the platform and the original product and cannot reproduce the synthesis failure as a user-like site or extend the results of one platform to other platforms.

## Problem

When the user feedbacks the continued growth of desktop content, the access to the log compression package does not answer three questions: which process is rising, which JS head is rising, which memory table is rising, and which process is rising. Existing ARMS Resource telemetry only. RSS / Working set 5 minute aggregate, no values in local logs; Ender has no memory at all. All-warely static audits (in thousands of United States dollars)`docs/analysis/memory-leak-audit-2026-09-03.md`) The high-risk growth points listed are spread inmain / renderer / host / ant CLI Four types of processes, which require running-time evidence to determine which to fix.

This function addresses only ** the location of the machine**: each process writes a line "heap subdivision + field counter" to its own existing local log according to door control rules. It doesn't report. ARMS No change. PixCode Protocol schema, do not add host-main or render-main type of message, and do not change any business logic.

## Product contracts

1. The four categories of processes each sample their own memory: Main, Enderer (each window), utility_host (each Local Host), angent_node (each workspace) `pixcode-cli`). Base log sampling cycle fixed `60_000ms`; Agent_node. Re-use the existing one. `process/resourceSample` sampler beat. 3.18.1 The distribution diagnostics are supplemented by the 15-second timer described above.
2. Sample separated from the writing disc. After each sample, the disk is written under either of the following conditions, or it is discarded:
   - First sample (%2)`reason=first`);
   - `heapUsedKb` Compared to ** last disk value ** above `5%`or `rssKb` / `externalKb` Change over `10%`, or a field counter is different from the previous disk value (`reason=changed`); Separately participate in the determination because of the presence of a host on a real machine RSS From 240MB to 1.5GB while heap barely moves;
   - Full disk from last time `300_000ms`(`reason=heartbeat`).
3. The worst-case scenario is one line per minute per process and one row per 5 minutes per free time. Based on 8 processes, about 3.4 MB, or about 10% of the existing logs, were estimated to be in full time.
4. Log line contains only numbers and low base number entries, and does not contain pid, path, workspace / session / session id, model name, prompt or file contents.
5. Samples, counter reading, formatting, writing disc failure only throws the current sample, does not retest, does not queue, does not affect business.
6. Door control and formatting logic can only be achieved in one way: `packages/shared/src/memoryDiagnostics.ts`, four types of process are reused.

## Data stream

```text
 renderer (per window) host (per window) pixcode-cli (per workspace)
 60s: performance.memory 60s: process.memoryUsage() 60s sampler (already exists) in onSample
      + ui realm counter + services realm counter process.memoryUsage()
      │ logger.logMemoryDiagnostics │ host logger.info + server realm counter
      │ (Bypass production gating, go to window.pixcode.log) │ (Existing [host-log] forwarding) │ CLI logger.info
      v                                v                                 v
 ~/.pixcode/v2/logs/YYYY-MM-DD.log ←── main 60s: memoryUsage + working set by role + main counter
                                                                ~/.pixcode/cli/log/pixcode-YYYY-MM-DD.jsonl
```

- Main journal of Disktop `[host-log]` Forward, renderer preload `window.pixcode.log` Bridge.
- angent_node writes CLI My own. JSONL Log. Faraway workspace CLI The log remains on the remote machine; This is deliberate, and a sample of resources is added without protocol.
- Log Export `exportLogs.ts`) with user feedback compression package (`prepareCompactLogArchive` The above documents are covered and need not be changed.

## Line Formatting

Line of Disktop side (main / host / Renderer) `key=value`:

```text
[memory] role=main reason=changed rssKb=412300 heapUsedKb=91234 heapTotalKb=120000 externalKb=30211 arrayBuffersKb=2048 app.willDownloadListeners=3 app.windows=2 taskBus.leases=1 taskBus.sessionRoutes=14 taskBus.streamBatches=0 ws.chromium_other=120000 ws.gpu=88000 ws.host=380000 ws.main=412300 ws.renderer_main=910000 ...
```

- Fixed field order: `role`,`reason`,`rssKb`,`heapUsedKb`,`heapTotalKb`,`externalKb`, `arrayBuffersKb`, the missing field is omitted (renderer does not have rss / external).
- The counter presses `<provider>.<key>` Name, dictionary output, value extraction.
- All KB values are rounded.

CLI Sidewritten structured log: `event=pixcode_protocol.process.memory_sample`,`module=bootstrap.pixcode_protocol`, `context` In there. `reason`, five memory fields and `counters` object.

## Field counter

| role         | provider.key                                                                                                                            | Semantic                                                                                                                                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| agent_node   | `sessions`                                                                                                                              | Protocol servicer permanent to session record number                                                                                                                                                                                     |
| agent_node   | `eventRows`                                                                                                                             | sum of all record logs                                                                                                                                                                                                                   |
| agent_node   | `eventEvicted` / `eventTransientRetained`                                                                                               | Number of transient events cumulatively phased out by the turn window policy / Number of transient events currently present (%)`apps/pixcode-cli/docs/design/v2/session-event-store-retention.md`)                                       |
| agent_node   | `v4.publishers` / `v4.detachedLive` / `v4.detachedTerminal` / `v4.rawSeqStates`                                                         | Publicsher, detached session, terminal release session, Raw seq status table size                                                                                                                                                        |
| utility_host | `agent.sessionEmitters` / `agent.seqStates` / `agent.pendingPermissions` / `agent.pendingUserInputs`                                    | `pixcodeAgentService` It's... per-session Mirror watch                                                                                                                                                                                   |
| utility_host | `task.runtimeCommands` / `task.toolMemoryTasks` / `task.taskEmitters` / `task.overlays`                                                 | `pixcodeTaskServiceAdapter` It's... per-task Table                                                                                                                                                                                       |
| utility_host | `terminal.open` / `fileWatcher.open`                                                                                                    | pty and `fs.watch` Number of instances                                                                                                                                                                                                   |
| utility_host | `bots.streamSubs` / `bots.runningTasks` / `bots.typingIntervals` / `bots.liveStatusProgress`                                            | Bots per-task Status                                                                                                                                                                                                                     |
| main         | `app.windows` / `app.willDownloadListeners`                                                                                             | Number of windows, `defaultSession` Top `will-download` Number of listenings                                                                                                                                                             |
| main         | `taskBus.streamBatches` / `taskBus.leases` / `taskBus.sessionRoutes`                                                                    | `TaskRealtimeBus` Three tables.                                                                                                                                                                                                          |
| main         | `guest.tabs` / `guest.closedTabIds`                                                                                                     | `BrowserGuestManager`                                                                                                                                                                                                                    |
| main         | `broadcast.claims` / `broadcast.processes`                                                                                              | `BroadcastHub`                                                                                                                                                                                                                           |
| main         | `ws.<process_role>`(`ws.main` / `ws.renderer_main` / `ws.renderer_guest` / `ws.gpu` / `ws.chromium_other` / `ws.host` / `ws.scheduler`) | `app.getAppMetrics()` Press `process_role` The sum of the sum of the work set. Role Glossary and ARMS `perf_process_window` Co-source `docs/monitoring/process-resource-telemetry.md` Only output book tick has a live process character |
| renderer     | `shiki.tokensCache` / `shiki.highlighters`                                                                                              | Highlight token caches                                                                                                                                                                                                                   |
| renderer     | `taskSnapshotCache.entries` / `taskSnapshotCache.persisted`                                                                             | task snapshot memory caches and persistent cache bars                                                                                                                                                                                    |
| renderer     | `sessionStore.workspaces`                                                                                                               | `pixcodeSessionStore` Number of workspace barrels                                                                                                                                                                                        |
| renderer     | `projection.stores` / `projection.rows`                                                                                                 | V4 protection store count instead `rows.window` Sum of Lines                                                                                                                                                                             |
| renderer     | `xterm.sessions`                                                                                                                        | Number of examples of permanent sidebar terminals                                                                                                                                                                                        |
| renderer     | `taskQueryCache.queryKeys` / `taskQueryCache.taskMetas`                                                                                 | task ListQuery Cachebars                                                                                                                                                                                                                 |
| renderer     | `toolLayout.openState`                                                                                                                  | Toolcard Expand Status Table Size                                                                                                                                                                                                        |

Use it in the corresponding module when adding a counter `registry.register(name, provider)` Self-registered, provider must be read pure (read only) `Map.size` / `Set.size` / The length of the array) cannot be changed, IO cannot be done.

## Forced borders

- No change. `pixcodeProcessResourceSampleSchema`; The protocol is still only distributed. `rssKb` / CPU field.
- Do not access memory samples `session/event`, V4 conversion route, Task realtime bus, snapshot, queue, continuous or replayable links; Cell phone. `/remote` Do not participate.
- Ender, pass. `packages/ui/src/logger.ts` It's... `logMemoryDiagnostics` Writing; It's... `docs/performance/renderer-production-logging.md` With the exception of the official surveillance link, production construction is still on the bridge, and Web is still out of control. no-op. UI modules cannot be called directly `window.pixcode.log`.
- No, main. `ps` / PowerShell Supplementary Processes; Use only `process.memoryUsage()` and `app.getAppMetrics()`.
- CLI (a) A timer for sampling resources from the base log; I've been assigned a diagnostic independent possession of one. `unref()` Timer, and stop with runtime.

## How do you see it?

```bash
# Desktop main log: draw heapUsed curve by role
grep '\[memory\] role=renderer' ~/.pixcode/v2/logs/2026-09-03.log \
  | sed -E 's/^\[([^]]+)\].*heapUsedKb=([0-9]+).*shiki\.tokensCache=([0-9]+).*/\1 \2 \3/'

# CLI log
grep memory_sample ~/.pixcode/cli/log/pixcode-2026-09-03.jsonl | jq -c '[.time, .context.heapUsedKb, .context.counters.eventRows]'
```

Order of interpretation: Which one to look at first `role` It's... `heapUsedKb` (a) Unarranged rise; And look at which counters in the same line are rising simultaneously. `rssKb` ♪ And then up ♪ `heapUsedKb` No increase in the price is a native / Array Buffer side. `externalKb` / `arrayBuffersKb`.

## Achieved

> Sample source and [Overall process CPU / Memory monitoring sites](./process-resource-telemetry.md) Shared: host feed local logs and logs with the 60-second timer reading at a time ARMS Sample, main' heap reads 10 seconds of tick (one in every 6 ticks) integrated with resource telemetry, CLI It's already a common form. This paper has the same door and line format; Main `ws.*` The counter was changed to a new function cataloguer along with the resource telemetry `process_role` Phrase(s)`ws.renderer` → `ws.renderer_main` / `ws.renderer_guest`, `ws.utility_host` → `ws.host`,`ws.other` → `ws.chromium_other`, add `ws.scheduler`), avoid leaving one set of role names in each of the two locations with the same classification logic.

- Shared: `packages/shared/src/memoryDiagnostics.ts`(`createMemorySampleWriteGate`, `formatMemorySampleLine`,`createMemoryDiagnosticsRegistry`,`memoryUsageToSampleFields`)
- CLI:`apps/pixcode-cli/packages/bootstrap/src/process-resource-sampler.ts`, `pixcode-protocol-entrypoint.ts`,`pixcode-protocol/server.ts`,`pixcode-protocol-v4/v4-gateway.ts`, `apps/pixcode-cli/packages/adapters/src/storage/index.ts`
- services:`packages/services/src/memoryDiagnostics.ts` Self-registered with five service
- host:`packages/desktop/src/host/hostMemoryDiagnosticsLog.ts`(Door control and line formats); host/index.ts The entrance is... `hostSelfResourceTelemetry.ts`, it wraps up this module and puts it on the same one. `memoryUsage()` Reads are also given to resource telemetry (see figure). `onMemoryUsage` The hook has nothing to do with writing door control: local lines may jump through the door and telemetry samples are sent every 60 seconds)
- main:`packages/desktop/src/main/mainMemoryDiagnostics.ts`,`desktopResourceTelemetry.ts`
- renderer:`packages/ui/src/lib/memoryDiagnostics.ts`,`packages/ui/src/logger.ts`; The sampler. `reportHeapSample` The injection point will be the same before writing the door. `performance.memory` Read through `IPlatformService.reportRendererHeapSample` (b) Give it to resource telemetry (local lines may jump through door control and telemetry samples are sent every 60 seconds; Web, there's no bridge between the end and the phone. no-op)

## Accept

| Case ID | Setup                           | Action                                  | Assertions                                                                                                                                                                                                                                                         | Layer |
| ------- | ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| MEM-001 | Empty Gate                      | Initial                                 | Back `first`                                                                                                                                                                                                                                                       | unit  |
| MEM-002 | Last time, heap, 100,000.       | Heap 104,000. The counter is unchanged. | Back `null`                                                                                                                                                                                                                                                        | unit  |
| MEM-003 | Last time, heap, 100,000.       | heap 106000                             | Back `changed`                                                                                                                                                                                                                                                     | unit  |
| MEM-004 | A key change in the counter     | evaluate                                | Back `changed`                                                                                                                                                                                                                                                     | unit  |
| MEM-005 | No change.                      | Full 300s                               | Back `heartbeat`, and then reschedule                                                                                                                                                                                                                              | unit  |
| MEM-006 | Wrong throw on registry         | collect                                 | The remaining provider returns normally, the wrong thrower skips                                                                                                                                                                                                   | unit  |
| MEM-007 | CLI sampler                     | Injection readMemoryUsage               | onSample Second parameter is complete memoryUsage The protocol sample remains unchanged                                                                                                                                                                            | unit  |
| MEM-008 | host 60s tick                   | Move in timer                           | logger.info Lines `role=utility_host heapUsedKb=`; Stop and no longer output; The same reading went through it. parentPort Send `HostResourceSample`                                                                                                               | unit  |
| MEM-009 | tens tick                       | Move in timer                           | logger.info Lines `role=main` and `ws.<process_role>=`; Same reading as `perf_process_window` a main heap sample                                                                                                                                                   | unit  |
| MEM-010 | Enderer Production Construction | `logMemoryDiagnostics`                  | The bridge is still being called; No bridge no-op                                                                                                                                                                                                                  | unit  |
| MEM-011 | renderer 60s tick               | Move in timer                           | The same reading sends a sample of the heap from the preload bridge and writes local lines by door; A tick still sends a sample of the ticks that are used by the door control to skip the writing disk; It doesn't affect local lines when the bridge is dropped. | unit  |
