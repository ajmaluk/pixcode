# Bash Background Parity

Background output viewing adds independent on-demand queries and right-side details, without restoring foreground progress pushes; the complete contract and
BGV01-BGV06 acceptance are in [Background Bash Output Details](background-bash-output-details.md).

This document records the current implementation boundaries of `local_bash` background behavior and output transport, including file-open methods,
output limits, and root-process settlement; tool schemas, timeouts, and owner scope policies not listed as changed in this round retain existing contracts.

## Behavior

- Foreground Bash's default wait budget is `120000ms`, with a default maximum of `600000ms`. Bootstrap supports
  `BASH_DEFAULT_TIMEOUT_MS` / `BASH_MAX_TIMEOUT_MS` and injects the same timeout policy into prompts,
  schemas, handlers, and the tool executor cleanup watchdog. Both env values parse with decimal
  `parseInt` semantics; a valid max takes `max(configuredMax, default)`, falling back only for missing or invalid max values to
  `max(600000, default)`.
- When foreground Bash reaches timeout and the command can background, the running child process is not killed but is handed over as a background task.
- Commands whose first raw token is `sleep` do not enter timeout auto-background and still follow the ordinary foreground timeout path; thus `sleep 1` / `sleep 1; echo` are not eligible, while `echo x; sleep 1` / `FOO=1 sleep 1` are eligible. Foreground commands whose first top-level subcommand is `sleep N` (N >= 25) are rejected at `validateInput` and do not start (`apps/pixcode-cli/docs/design/v2/tool/04-bash.md`, "Foreground sleep interception").
- Timeout auto-background is Bash's own execution path; it reuses existing background task events, task notification enqueue, runtime wake, and the runtime command queue, without exposing a general foreground promotion method on `ExecutionPort` or changing general `ExecutionPort.start()`.
- The Bash tool result for timeout auto-background returns:
  - `status: "backgrounded"`
  - `backgroundTaskId`
  - output file path
- Timeout auto-background does not set `assistantAutoBackgrounded`; the model sees ordinary background-task copy, not assistant blocking-budget copy.
- Ordinary Bash asynchronously opens canonical output once before spawn, with stdout/stderr inheriting the same fd;
  after spawn the parent fd closes and the child process writes the file directly. Foreground, explicit background, timeout-to-background, and subagent Bash
  share this path; no Node collector, WriteStream, per-chunk decoder, or output data listener is created.
  General argv/Hook retains dual pipes, split results, and the original collector contract; collectors use only the general inline budget.
  Bash requests do not issue collector-specific `killProcessOnPersistedLimit`; the file watchdog is always effective in foreground and background.
- File flags are selected by host platform: macOS/Linux use
  `O_WRONLY | O_CREAT | O_APPEND | (O_NOFOLLOW ?? 0)`, excluding `O_TRUNC`, without clearing or deleting
  existing regular files in advance; Windows uses `"w"`, including Git Bash and CMD, without append/no-follow.
  New POSIX files continue to be created as `0600`. Foreground/background switching transfers only ownership, without reopening files or migrating output.
- Files exist from startup, and Bash's `persistOutput` denotes post-settlement retention policy. Open failures settle as
  `spawn_error` without publishing a background task; cancellation during preparation closes the fd and deletes only files created this round.
  File-read failures return explicit diagnostics rather than masquerading as normal empty output; cleanup failures do not block settlement.
- After foreground waiting of about 2 seconds, read at most the last 4096 bytes every 1 second, reusing progress events; background submission stops
  foreground polling, and Read/TaskOutput read files on demand. Final stdout defaults to reading the first 30000 bytes,
  following `BASH_MAX_OUTPUT_LENGTH`, at most 150000 bytes; files save raw bytes and decode boundedly on read.
- Root shell `exit` triggers bounded reads and single settlement, without waiting for pipe EOF, file-size stability, or descendant completion,
  and normal settlement does not actively kill descendants. Descendants may continue writing files, but will not reactivate tasks, add completion notifications, or continue
  running size watchdogs. Callers needing completely finished output should have the root shell wait for its own workers.
- Foreground and background both stat canonical output every 5000ms and request process-tree termination when strictly `size > 5368709120`.
  This is a 5 GiB soft threshold without a hard write truncation; it accepts overages within check intervals and commands ending naturally before the first check,
  without terminal re-judgment. Background submission restarts the watchdog and terminal states clean it; check failures do not falsely judge over-limit.
  Over-limit results are cancelled/interrupted, exit 137, `error.type=output_limit`, with the notice
  `Command killed: output file exceeded 5GB`. Cancellation, hard timeouts, and over-limit still reuse platform process-tree termination,
  asynchronous kill-tree wrap-up is tracked by the adapter; after terminal states, no late progress is pushed and no duplicate termination is initiated.
- Close guarantee: Stop results may still settle first; adapter `close()` must keep registered kill-tree operations alive until
  POSIX 1500ms SIGKILL escalation and that round's PPID snapshot/signal sending complete, or Windows taskkill wraps up.
  Waiting only for Promises is insufficient: after direct writing there is no pipe keepalive, and unref timers may exit early with the parent Node.
  Only shutdown references existing cleanup handles, without new resident polling; normal root-exit drain/descendant killing is not restored.
  Regression uses independent Node (no IPC/extra keepalive) to cover close after cancellation, direct close, background Stop, hard timeouts, and over-limit.
- After foreground small output is read back, best-effort delete redundant files; ordinary large output retains the complete canonical output and returns a bounded head
  summary and complete file path, without 64 MiB artifact truncation. Bash ignores `maxArtifactBytes`;
  general argv/Hook original budgets are unchanged. Record the raw size at read time. After foreground over-limit termination, read back a summary and best-effort delete the
  over-limit file; background files are retained.
  Normal empty output with `persistOutput="always"` still retains a zero-byte artifact.
- When terminal stdout is empty, exit is non-zero, and it is not exit 137, continue running `statfs` on the output file's directory;
  when available space is below 10 MiB or inodes are fewer than 1000, return the existing output-loss diagnostic.
- Explicit `run_in_background: true` completes background commit immediately after successful process startup and reuses the same completion / notification pipeline. Even when a call carries a short `timeout`, that value denotes only the pre-commit foreground deadline; commit clears the deadline and unbinds parent turn abort, so the background process is not killed when the original timeout arrives.
- Explicit and timeout-promoted Bash share one adapter lifecycle state machine and a single-task `5GiB`
  canonical output soft threshold; completion, deadline, abort, and output-limit races can produce only one
  foreground result or one background task.
- Main/session-scope background tasks can have their process trees terminated only by `cancelBackgroundTask`, adapter/session
  `close()`, and the timed output-limit watchdog. After the root shell exits, terminal tasks no longer hold descendants.
- `subagent_child` scope follows the above background behavior, with two additional owner lifecycle constraints: background
  Bash runs at most `3600000ms` by default (overridable by internal subagent runtime configuration); when an owner subagent
  is canceled, its still-running background Bash is cleaned up. Normal owner completion does not terminate committed tasks merely by completing.
  Detached here therefore means detached from the foreground deadline and parent turn abort, not from
  adapter/session or owner-subagent process ownership. In a foreground-started owner, the background copy seen by the model still says
  "terminate at final reply, no further notifications afterward": when the owner ends, notifications are sealed and results cannot reach the model (see
  `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`, "Model result mapping rules").
- After background Bash completes, the execution adapter's completion promise settles directly, and the tool executor wakes the main agent through existing background notification enqueue into the runtime command queue.
- Ordinary background tool results contain only the canonical output path, without `Stdout:` / `Stderr:` paths. When a command changes directories (`cd` / `pushd` / `popd` / `chdir`), append a sentence stating that session cwd is unchanged (see `apps/pixcode-cli/docs/design/v2/tool/04-bash.md`, "Model result mapping rules").
- `local_bash` task notifications use provider-visible XML without a system notification prefix,
  `<task-type>`, split paths, result, or error fields, containing only `task-id`, optional `tool-use-id`,
  `output-file`, `status`, and `summary`.

## Not Yet Supported

- Manually converting Bash currently executing in the foreground to background.
- provider-visible `background_tasks` control request.
- A real reachable path for `backgroundedByUser`.
- UI/UX prompting users after 2 seconds that they may manually background.
- A global background-task switch across Bash/Agent/schema.

## Multi-Endpoint Boundaries

2026-09-07 progress-contract completion: each time, extract the latest 5-line short preview and latest 100-line long preview from the same 4 KiB tail window;
when the whole file enters the tail window, count directly; otherwise estimate total lines by total-bytes/read-bytes ratio and keep estimates from regressing.

```text
direct file -> bounded tail -> ExecutionEvent.outputPreview -> ToolCallProgress
  -> V4 ToolCallRow.outputPreview -> Execute renderer
       +-> collapsed: command summary and status only
       +-> expanded: last 100 lines
  -> result/error/background/turn end: clear preview
```

`outputPreview` is optional bounded latest-output state containing `text`, `fullText`, `totalLines`, `totalBytes`, and
`linesEstimated`; it travels along ExecutionPort, session events, the legacy tool.updated schema, and V4 rows.
V4 updates only existing running Bash rows; late progress creates no rows and revives no terminal states. Parent sessions do not materialize mirror subagent tools,
while child conversations update normally. Old snapshots missing the field remain readable.
2026-09-09 user correction to the display contract: when collapsed, the shared Execute renderer shows only the command summary and status;
live previews and final output render only inside expanded details; 2026-09-10 adjusted this to show only the body, without additional truncation notices or complete-file entry points. Preview bodies retain the latest 100 lines, with viewports showing at most 5 lines,
and terminal states clear progress; CLI 5/100-line previews and line/byte-count events remain unchanged. TUI is out of scope this round.
Do not reuse the replayable-only `progress` recovery field; deliver through existing row delta/snapshot, with desktop continuous
adding no recovery queue and mobile replayable not bypassing gap/snapshot.

Acceptance supplement: real output larger than 64 MiB verifies complete retention, head summaries, and tail sentinels; previews cover empty output, no newline,
CRLF, more than 100 lines, partial tail windows, monotonic estimation, and terminal lateness. V4 covers both profiles, terminal cleanup, and subagent isolation;
Desktop BG14 uses segmented output and release barriers to verify no output when collapsed, live preview when expanded, no counts shown, and terminal cleanup.

Execution capability lives in the pixcode-cli runtime/tool/execution adapter; the shared protocol adds optional bounded outputPreview and bash_output result display; Desktop reuses the shared Execute renderer with semantic colors and narrow-screen wrapping, without new endpoint-specific transport logic. Desktop continuous and mobile replayable task command / snapshot boundaries are unchanged; background completion is still consumed through the runtime command queue, without a new concurrent `executeTurn` entry point.

## Foreground Output Viewport and Following (2026-09-10)

- Expanded output takes height from actual content, showing at most 5 lines (including automatic wrapping) and scrolling beyond that; running and terminal states share the same container and line height, without fixing short-output height.
- Foreground/background output scroll areas reuse the shared `ScrollFadeViewport` (extracted from the existing feedback scroll component) with 24px top/bottom fades.
  CSS masks are fixed at scroll-viewport edges, with text gradually becoming transparent as it scrolls through an edge; they do not scroll with the body.
  Only an end still hiding content fades: short output has no mask, at the top only the bottom fades, at the bottom only the top fades, and in the middle both ends fade.
  Masks act only on the body and do not obscure commands or background top status/floating actions, adding no polling or changing existing follow state.
- First previews follow the existing roughly 2-second subscription delay and shared 1-second tick; each new bounded preview updates the UI,
  without frontend timers, output-accumulation caches, or model requests. No content change is promised when there are no new bytes.
- Bottom-sticking is the default; content replacement, tail-window eviction, wrapping-count changes, and programmatic scrolling cannot cancel following. After the user scrolls up away from the bottom,
  freeze the current bounded text and reading position; scrolling back to the bottom applies the latest text and restores bottom-sticking, without showing a "back to latest" button.
- At completion, at most 5 lines still show; following state shows the final summary, paused state retains the text being read, and scrolling back to the bottom shows the final summary.
  Collapse/re-expand follows detail-unmount semantics, with re-expansion starting from the latest content. The foreground adds no "Full output" path, truncation notices, or other additional areas.
- Local UI follow state is owned by a single output component; CLI files, shared polling, V4 row updates, background queries,
  Stop/notifications, and desktop continuous / mobile replayable delivery boundaries are unchanged. Shared UI uses existing theme tokens,
  internationalization, and narrow-screen wrapping, without endpoint-specific pipelines.
- 2026-09-11 restored simple in-component scroll judgment: on output updates, stick to the bottom and record the actual position only while following;
  in `scroll`, moving up away from the bottom pauses and reaching the bottom (8px tolerance) resumes. No input-intent validity periods, layout-protection timers, or shared scroll hooks are introduced.
  Known boundary: browser auto-clamping to the bottom on window-size changes may still mistakenly resume; this rollback does not fix that problem or count related scenarios as covered.

```text
file -> shared 1s poll -> V4 row -> latest text
                                   | following -> display latest -> scroll bottom
user scroll up --------------------+ paused -> frozen text
user scroll to bottom -------------+ following
terminal --------------------------+ same 5-line limit; preserve paused text
viewport scroll/resize ------------> shared fade mask (no change to following state)
```

Acceptance follows BDO07: real segmented file output records write/DOM update times and covers short-output adaptation, multi-line output capped at 5 lines, per-segment bottom-sticking,
freezing after user scrolling, resuming on scrolling back to the bottom without a resume button, no rendering when collapsed, and running/terminal states using the same line cap. Component unit tests cover programmatic scroll from a shortening tail window
not mistakenly pausing, terminal pausing, and isolation between different tool instances; BGV background details regress as an unchanged contract.

Verification (macOS / Node 24.14.0): before the fix, `desktop-e2e-20260910-115819-131` measured a running viewport of
256px and the second segment 1844px from the bottom, while write-to-DOM update took only 910ms. Current BDO07
`desktop-e2e-20260910-124047-804` has 1 line in the first segment (20px) and 5 lines afterward (100px), with bottom spacing 0 for every segment;
first-segment refresh took 3014ms, and the two later segments without active pausing took 1012ms and 408ms; collapsed/paused phases include artificial waits.
In the same run, BDO02/03/07, BG14, and 4 BGV tests passed; child-session BGV04 was blocked by `mode.build.highRisk` approval,
the producer did not start, the cleanup hook consequently failed, and BGV05/06 did not execute. Three tests passed in the independent replay
`desktop-e2e-20260910-124514-441`, totaling 11 related E2E verifications passing, not counted as one all-green run.
19 UI unit tests, root and E2E typecheck, architecture, and fixture checks passed;
lint had 43 existing warnings and 0 errors. This round did not execute Windows/Linux Desktop or real mobile remote-control UI;
with no codegraph available, impact scope was checked through direct call chains and registered source seeds.

Top/bottom fade verification: BDO07 and BGV03 in `desktop-e2e-20260910-142038-231` passed 2/2.
Real-window verification showed CSS masks effective, without overflow, with correct scroll top/bottom/middle directions, and unchanged output updates and pause/resume;
the first segment still had 1 line and later segments at most 5 lines. Shared viewport, foreground/background following, and feedback forms totaled 23 unit tests passing,
with typecheck, E2E typecheck, lint (43 existing warnings, 0 errors), and architecture passing.

## Shared Foreground Progress Polling (2026-09-08)

- In the same Node process, Bash tasks with the same `progressIntervalMs` share one progress interval; product defaults
  are all 1000ms, so foreground Bash in the main session and same-process subagents has only one poller. Different processes manage their own.
  When internal tests/adapters customize different periods, group by period rather than polling all tasks at the shortest period.
- Each Bash retains a roughly 2-second subscription delay; after registration it reads on the shared poll's next tick. The first task still gets its first preview in about 3 seconds;
  later-registered tasks join the existing tick without restarting other tasks' timers.
- Each subscription independently maintains in-read state and line-count estimates, asynchronously reading at most 4 KiB per tick.
  Slow reads do not block other subscriptions or stack reads for the same task; read or callback failures do not terminate shared polling.
- Terminal states, Stop/cancellation, and background transfer remove subscriptions and cancel not-yet-effective delays; repeated stops are idempotent, late read results no longer
  publish progress, and old-subscription cleanup cannot affect re-registered subscriptions. Removing the last subscription cleans the interval and registry.
- The shared poller retains only subscription state and does not cache output bodies; its timer is unref'd. Size watchdogs still check on the original per-task
  5-second period and are not merged with progress scheduling. File flags, raw-byte direct writing, head summaries, retention policy, protocol, and UI are unchanged.

```text
foreground delay -> subscribe -> shared interval (same process/cadence)
                                  +-> file A tail -> preview A
                                  +-> file B tail -> preview B
exit / background / cancel -> unsubscribe
last unsubscribe -> clear interval and registry entry
```

Acceptance: fake timers verify multiple subscriptions use only one interval, later joins do not reset ticks, single-task exit does not affect other tasks,
all exits release timers, repeated cancellation and resubscription, slow-read/failure isolation, late-result discarding, and different internal-period isolation;
real-file tests verify concurrent BashFileOutput registration and reads, background handover, and watchdog independence. Rerun direct execution,
Desktop BG14 (running preview and terminal notices), and type/lint checks; continuous/replayable existing transport boundaries are unchanged.

Shared polling acceptance results: 5 adapter test files had 149 passed / 3 platform-branch skipped; a real-file
late-read case after resubscription was then added, with focused 18 passed. Desktop BG14
`desktop-e2e-20260908-061858-748` passed (8.5 seconds), with progress and terminal notices both normal.
Root typecheck, adapter typecheck, root lint, and explicit lint of this round's adapter files passed; root lint retains 43 existing warnings.
This round changed only in-process progress scheduling, without rerunning Windows/Linux real-machine tests or performance comparisons; prior cross-platform direct-write verification remains
evidence for file flags/output implementation, not a real-machine re-verification of this round's shared scheduler. TUI and Desktop rendering code had no new changes.

## Desktop Bash Summary Body (2026-09-10)

- Reason: terminal V4 rows reuse model summary bodies, while BashOutput's stdoutTruncated/stderrTruncated and
  canonical file paths have no dedicated display projection; model-envelope or protocol head/tail truncation cannot substitute for Bash facts.
- Add a strictly validated `bash_output` branch through existing `ToolResult.display -> ToolOutput.display`:
  `output` is a bounded head body (default 30,000 bytes; merged display at most 150,000 bytes), `truncated` is the real
  truncation flag, and `outputPath` is an optional complete-output file path. Only ordinary terminal Bash with partial output or retained files produces this branch;
  background starts and image results follow existing display; do not parse provider envelopes or guess truncation from text length.
- Expanded foreground shows only the output body, without a "Full output" file entry, truncation notices, or counts. Old rows missing display retain their original body.
  `truncated` and `outputPath` remain in the existing protocol; CLI summary/complete-file policy and background-detail file entries are unchanged.
- Running state retains at most 100 lines of bounded body, with viewports showing at most 5 lines; collapsed state shows no body, and background/terminal states clear running previews.
- Do not change provider-visible content, execution/retention policy, or TUI; optional display travels along existing continuous/replayable
  row delta and snapshot, without new recovery queues or recovery-boundary bypasses.

```text
BashOutput (bounded head + truncation + file path)
  -> ToolResult.display.bash_output -> V4 output.display -> Desktop
       +-> head text
       +-> no additional notice or file link in foreground details
```

Acceptance: unit tests cover no additional UI from metadata with/without files and truncation, plus terminal and historical body compatibility; protocol and dual-profile projections are unchanged.
BG14 uses barriers to verify progress has no counts; after release, output exceeds 30,000 bytes, verifying only the head body displays while the provider still includes the complete file path and the file tail is complete.

2026-09-08 verification: 25 UI tests, 73 shared wire tests, and 40 Core display/V4 progress projection tests passed;
Desktop BG14 final replay `desktop-e2e-20260907-171113-863` passed. The first two acceptances failed respectively from not expanding completed history and
reading an empty body during expansion animation; tests added real expansion actions and waited for notice text/paths to be ready, without changing product lifecycles.
The model still receives the original persisted-output small summary, while Desktop uses an independent default 30,000-byte head;
this round did not rerun Windows/Linux execution tests, and executor, flags, watchdog, and file-retention code had no new changes.

## 2026-09-08 CLI Completion Acceptance

- This round cancels ordinary foreground 64 MiB artifact truncation and completes CLI events/projections for 5/100 lines and estimated total lines;
  Desktop rendering and BG14 verification are retained together, TUI is unchanged, and original TaskOutput read direction and process lifecycles are unchanged.
- Real 65 MiB + 8-byte output verifies complete length, a 30,000-byte head summary, and tail sentinels;
  macOS/Linux Node 24 each had 10 tests passing, and Windows Git Bash/CMD Node 24 and Node 25 each had 20 tests passing.
- After Desktop rendering recovery, UI focused had 3 passed and BG14 real Bash E2E passed; expansion assertions wait for target bodies to be ready, avoiding animation intermediate states.
- Agent 10 files had 461 passed / 3 platform-branch skipped; shared wire/coalescing had 36 passed.
  Typecheck passed; root lint had no errors and 43 existing warnings. Checks explicitly canceling the Agent ignore had only
  two baseline max-lines items in bash.ts/product-projection.ts, both rechecked against HEAD with this round's line counts reduced.
- This round did not repeatedly write a real 5 GiB or retest performance; the 5-second soft threshold and boundaries are locked by regression tests.
  The performance table below is a historical result from before canceling 64 MiB truncation and is not new measurement data for this round.

## Acceptance and Performance for This Round

- Flags tests cover darwin/linux/win32; preset files prove POSIX append and Windows truncation, with POSIX symlinks
  not followed; foreground/background commits open only once. The old Windows append failure is retained as a negative control,
  independently reproducible with `apps/pixcode-cli/packages/adapters/tests/fixtures/bash-windows-flags-probe.cjs`.
- Segmented barriers prove readability before exit; coverage includes no newline, paths with Chinese characters and spaces, stdout/stderr, binary data, and concurrent descendants.
  Lifecycles cover foreground/explicit/timeout promotion/subagent, parent abort/Stop, and single notifications;
  root-exits-first cases clean descendants in tests and can no longer assert terminal file stability.
- Controlled clocks and file sizes verify watchdog periods, equal/over-threshold behavior, terminal races, and read/cleanup failures.
- Real adapters verify Windows Node 24.14.0 + Git Bash/CMD, with Node 25 as a control; macOS/Linux
  use corresponding append flags. Update related product E2E and run affected unit tests, typecheck, and lint.
- Performance benchmarks use old/new adapters on the same machine and Node: 256 MiB per task, concurrency 1/4, at least three runs each,
  recording parent Node peak RSS, heap/external, CPU, and elapsed time, without treating file limits as memory savings.

### 2026-09-07 Measured Results

- Affected unit tests cover adapters, Bash/TaskOutput wire, core conformance, and background output;
  209 passed and 8 platform-skipped; complete commands are preserved in this workspace's `.tmp/bash-direct-file-validation/implementation-report.md`.
- Real adapters: macOS arm64 / Linux arm64 (Docker) Node 24.14.0 each 8/8;
  Windows x64 Node 24.14.0 and 25.9.0 each 16/16, covering Git Bash and CMD respectively.
  Windows default Node was not switched; 24.14.0 used an independent portable path; original append negative controls are in
  `.tmp/bash-direct-file-validation/windows-node24-report.md` and `windows-node25-report.md`.
- Desktop formal replay: three groups passed 9 times across 8 different scenarios, covering automatic/explicit background, real-time disk writing,
  single completion notifications, Stop, background parent-abort release, foreground Bash/subagent loading, hard timeouts, and nested background Bash child cleanup.
  Artifacts: `desktop-e2e-20260907-121229-740`, `desktop-e2e-20260907-121411-528`,
  `desktop-e2e-20260907-123006-030`.
- `pnpm typecheck`, `pnpm lint`, and conversation coverage audit passed. Root lint configuration excludes
  `apps/pixcode-cli`, so the same rules were additionally applied explicitly to this round's Agent changes (removing that ignore).
- Real tests did not fill 5 GiB or fill disks: thresholds and races were verified with controlled file sizes/clocks, and output-loss diagnostics
  with fault injection. Windows arm64, all Git/MSYS versions, and real mobile remote-control reconnection were not covered; this round
  did not change App-Agent schema or desktop continuous and mobile replayable routing.

Performance script: `apps/pixcode-cli/packages/adapters/tests/fixtures/bash-output-benchmark.cjs`.
Each sample starts an independent parent Node, warms up, then GCs; each task outputs 256 MiB at concurrency 1/4, three runs each, with old/new
alternating. Both sides use Node 24.14.0 and Git Bash/system Bash; the old implementation is pre-change `65ed641886`.
The following is a historical performance comparison from before canceling 64 MiB settlement truncation, when both verified raw byte counts, 30,000-byte returned summaries, and 64 MiB artifacts. The table shows medians of three; this round's complete-file retention does not reuse those artifact acceptance conditions,
RSS increments are relative to the warmed parent Node baseline, and CPU counts only parent Node user + system:

| Host / concurrency | Peak RSS increment MiB: old -> new | heapUsed increment MiB: old -> new | external increment MiB: old -> new | Parent CPU ms: old -> new | Elapsed ms: old -> new |
| ------------------ | ---------------------------------: | ---------------------------------: | ---------------------------------: | ------------------------: | ---------------------: |
| Windows / 1        |                       78.08 → 0.55 |                       38.84 → 0.51 |                       66.79 → 0.07 |                 1063 → 31 |             1204 → 393 |
| Windows / 4        |                      110.49 → 0.32 |                       41.39 → 1.31 |                       74.67 → 0.16 |                4703 → 172 |             3787 → 665 |
| macOS / 1          |                      190.50 → 0.39 |                       46.85 → 0.54 |                       80.89 → 0.07 |                  330 → 11 |              323 → 213 |
| macOS / 4          |                      377.03 → 1.03 |                       55.61 → 1.56 |                      110.11 → 0.16 |                 1348 → 68 |              749 → 973 |

Under this workload, parent Node output-processing RSS increments fell by about 99.3%-99.8%, with CPU clearly reduced; this is not a 99% reduction in whole-Agent
memory and excludes child processes and OS file cache. 5ms sampling may miss brief peaks, and peaks for different memory metrics
need not occur simultaneously. macOS four-concurrency median elapsed time instead increased by about 30%, with one new-implementation run taking
3964ms; total execution time therefore cannot be promised to improve. Raw samples are preserved in `.tmp/bash-direct-file-validation/`
as `windows-memory-results.json` and `macos-memory-results.json`, containing absolute RSS peaks,
heap/external, CPU, elapsed time, and each repetition number.
