# Background Bash Output Details

## Contract

A background Bash entry can open a right-side `bash-output` tab; the same workspace scope, root session,
actual session, and workId reuse a tab. Tabs exist only in memory and are not restored into a new runtime.
An entry inside a subagent reads that child session's own Bash and does not copy the background task directory to the root session.

```text
Bash -> canonical output file
                 ^
visible selected tab -> scoped service -> V4 readonly query -> runtime -> execution port
                 |
                 +-> current status + bounded tail (8192 raw bytes)
```

Opening/reactivating queries immediately, then queries every second, with at most one request in flight. Hiding, switching workspaces, or closing stops
queries and discards late results; closing does not cancel the task. Scrolling up freezes the current display while continuing to obtain the latest tail window and status,
holding at most two bounded texts, the frozen window and the latest window; manually scrolling back to the bottom (following the 8px tolerance) or clicking the floating down arrow immediately queries, resumes following, and hides the arrow.
A terminal state must read the tail once after the terminal state is confirmed, then stop polling and retain the tab. It does not jump while reading is paused.
An empty file and a read failure are strictly distinguished; failure retains the last successful content, stops polling, and provides retry.

Details use a plain-text output area with a Bash-style background and show a lightweight status prompt only while running.
They do not display a command header, elapsed time, stop button, line count, or byte count; stopping follows the original background entry.
The top status bar displays only running status and a full-file link, aligned at both ends with space-between: status on the left and link on the right (reusing Code Viewer), both using the same muted text color. It does not display a prompt that the tail window omits old content, consistently in Chinese and English; after a task ends or wraps on a narrow screen, the link remains on the right, and the path uses the workspace frozen by the tab. The 8 KiB tail-read and full-file retention contracts are unchanged.
When following is paused, a circular down-arrow button is displayed independently at the bottom center of the output window, following the conversation "Back to bottom" size, outline style, and theme tokens.
The button occupies no status-bar or body layout space and sits outside the mask; it has only an icon, and its accessible name and title use the existing "Back to bottom" translation.
Clicking continues the original resume: it immediately queries the latest window and resumes following, introducing no second scroll/query state.
The body scroll area reuses the shared `ScrollFadeViewport`'s top and bottom 24px fades (extracted from an existing feedback component), fading out only the end that still has hidden content.
The CSS mask is fixed at the viewport edge, text gradually becomes transparent as it scrolls out of the window, and the mask does not scroll with the body.
With no overflow there is no fade; at the top/bottom the first/last line is retained respectively; in a middle position both ends fade. Scrolling or size changes update the mask,
without changing pause-follow, resume, query, or terminal-state contracts; the mask does not cover the top status, file link, or floating button, and is compatible with shared UI themes and mobile layout.
Foreground and background both restore the component-internal simple judgment based on scroll position; erroneous recovery caused by size changes remains a known issue, with boundaries in [Foreground output viewport and following](bash-background-parity.md#foreground-output-viewport-and-following-2026-09-10). Hidden details do not query.

```text
top: running                              full-file link
output viewport -> scroll up -> paused -> floating down arrow
                                          | click / scroll to bottom
                                          v
                            existing resume -> latest output -> follow bottom
```

## Read-Only Boundaries

Add `v4/conversation/backgroundBashOutput`, whose request contains only sessionId/workId; the service layer injects a trusted connection
and routes by workspaceIdentity/remoteSessionId. The execution layer fixedly tail-reads 8192 bytes, reuses Bash decoding,
and accepts no user-provided file path or read limit. The Runtime delegates execution-record validation of Bash type, owning session, and background identity.
A successful response contains only kind, workId, status, output, truncated, and outputPath; it does not repeatedly transmit command, start/end times, exit code, or file size, which details do not display. An execution record stores only a Bash type marker and retains no command text for queries.
Errors distinguish unavailable/unsupported/read_failed. Status is recorded before reading, avoiding a terminal response carrying a pre-exit tail window.
Required app facade methods are called directly; optional execution capabilities and old protocol boundaries still return unsupported.
Desktop Host successful polling RPC logs go through the existing debug logger and are not persisted during ordinary operation; failures still take the original warn path,
and other RPC log levels are unchanged. No log protocol or configuration is added.

Output encoding is parsed once by the execution adapter's `run()` after cancellation checking; a task record stores only that parsed
encoding value for foreground/background switching and terminal detail reuse, without re-executing Windows `chcp` when creating a record or querying.
A record holds no collector or complete output buffer, and direct file writing and bounded reading remain unchanged.

Observation reuses only an existing-only runtime, does not start/recover a session, does not change notification consumption state, and produces no model request.
After a terminal state disappears from the active list, existing execution/runtime records remain queryable; an unavailable record reports an explicit error.
Body text does not enter snapshots, event logs, or persistence. Existing TaskOutput, foreground progress, platform flags,
the 5 GiB/5-second watchdog, active Stop/close tree-killing, and natural-exit contracts are unchanged.

Desktop continuous and mobile replayable are still decided by attachment; queries create no topic/replay events.
The shared Side Pane uses the existing overlay on mobile. TUI is unchanged; generic file services are not extended.

## Acceptance

| ID    | Scenario                                                      | Assertion                                                                                                                                   |
| ----- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| BGV01 | Explicit background, output in two barrier segments           | Both segments are seen before exit; repeated clicks reuse the tab; no new model query; ordinary operation records no successful polling log |
| BGV02 | Timeout moves to background, over 8 KiB, multiline output     | New tail is visible, old head is evicted, full file is not truncated                                                                        |
| BGV03 | Scroll up, hide/activate, task completes                      | Pausing does not jump, returning to latest resumes; hiding makes no query; terminal state is retained and refreshing stops                  |
| BGV04 | Multiple sessions/workspaces, child sessions and remote scope | Requests always hit the frozen scope without mixing output; foreign tasks/paths are rejected                                                |
| BGV05 | File missing, slow response, close, runtime exit              | Explicit error with last content retained, no overlapping/late updates, runtime is not started                                              |
| BGV06 | Observe details after Stop on the original entry              | Details have no Stop; after the original entry cancels, terminal output is retained and the process exits                                   |

Unit tests cover schema, runtime authorization, adapter real-file tail reading and encoding, tab isolation, and hook timing.
Desktop E2E uses case-local provider/file fixtures and barriers; on 2026-09-10, after user confirmation of a live demonstration, it was promoted through the promotion process.
Top/bottom fade reuse verification: in `desktop-e2e-20260910-142038-231`, BGV03 and foreground BDO07 passed 2/2 in total,
covering fixed viewport mask, scroll-edge direction, hide/activate, and pause/resume; 23 related UI unit tests passed in total.
Top status bar and floating button verification: in `desktop-e2e-20260910-144308-382`, BGV01/02/03 passed 3/3 in total,
covering the status bar above the body, the circular icon button floating centered and unaffected by the mask, and original pause/terminal/resume behavior;
screenshot `background-bash-paused.png` was checked. Related unit tests passed 10/10, as did typecheck, E2E typecheck, and architecture checks;
lint has 43 pre-existing warnings and 0 errors. That round was macOS Desktop verification and did not execute a real mobile UI.
Manual scroll-to-bottom recovery verification: `desktop-e2e-20260910-151014-649` reproduced bottomGap=0, following=false before the fix;
after the fix, `desktop-e2e-20260910-151207-002` BGV01/02/03 passed 3/3 in total, covering link same-color behavior, manual bottom hiding the arrow and then continuing refresh, scrolling up again to freeze, and terminal button recovery.
Regress existing Bash foreground/background, TaskOutput, 5 GiB, Stop, and foreground expansion contracts; do not run global E2E.

### Child Session Execution Ownership

A running subagent shares an ancestor execution port; background execution records are always held by that adapter and do not migrate when a child session completes.
After a child-session publisher is released, ordinary session subscription can cold-recover an independent bootstrap record holding a new adapter;
therefore an existing record does not equal the task owner. An output query traverses existing records from the requesting session along persisted parentID,
calling the existing readBackgroundBashOutput(workId, original sessionId) one by one: it continues to ancestors only on unavailable,
while output, read_failed, and unsupported return directly; with no matching task it returns unavailable. The query itself must not cold-resume.
An execution record freezes trace.sessionId at startup, and a query must simultaneously match workId, original sessionId, and background Bash type.
No owner index, task migration, or runtime retention is added; details are completely read-only and do not extend command admission or child-session stop capability.
BGV04 retains the output tab from the runtime entry, closes child-session details, and waits for publisher release; it expands parent-session execution history
and, after cold-recovering the child session through the Agent summary, reactivates the existing output tab. Cold recovery adds no historical background task directory.
That case uses a real 120s grace / 60s cleanup beat; WDIO wraps a timeout before the test body, so only this
spec is configured with a 360s outer budget, without relying solely on this.timeout in the case or modifying product timers.

```text
child query -> live child adapter -> unavailable -> existing ancestor adapter -> output
                       each layer validates task ownership with the original child sessionId
```

### Cold Recovery Query Regression (2026-09-11)

- Before the fix, the owner regression test returned unavailable; after the fix, 27 related adapter/runtime/bootstrap unit tests and 5 gateway lifecycle tests passed.
- A real Node adapter probe confirmed: before and after adding a new child adapter, the original workId returned output/running.
- macOS / Node 24.14.0 Desktop BGV04: `desktop-e2e-20260910-190613-523` passed. Logs sequentially recorded
  child publisher release at `19:11:22.806Z`, cold recovery creation at `19:11:25.112Z`, and cold recovery completion at `19:11:26.059Z`.
  `background-bash-cold-resume.json` in the same directory saves child/parent sessions, the original workId, request counts, and evidence of two new output segments;
  the case also asserts the producer is alive before exit, queries add no model requests, and final output is retained after completion.
- Early runs were blocked respectively by the runner's 120s outer budget, an unexpanded history entry, and the precondition that cold recovery does not rebuild a background directory;
  after correcting test operations, independent replay passed, and those failed attempts are not counted as passes. Six other BGV regressions in the same file in the first round passed.
- Root/CLI bootstrap/E2E typecheck, fixture check, and architecture (0 violations) passed; lint has 41 pre-existing warnings and 0 errors.
  This round did not repeat Windows/Linux or mobile remote-control UI verification; protocol, platform file reads/writes, and continuous/replayable boundaries were unchanged.

## Verification This Round (2026-09-09)

Local reports are saved in `packages/desktop/.e2e-artifacts/`; fixture cases fix provider tool calls, while Bash, files, barriers, processes, and UI run for real.

| Verification                                        | Result / report directory                                                                                                                                                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New read-only details, pure-output UI               | 7/7, `desktop-e2e-20260909-121113-619` (including `background-bash-live.png`)                                                                                                                                    |
| Running prompt moved to bottom                      | BGV01 1/1, `desktop-e2e-20260909-122021-611`; asserts it is below the output area, immediately before the truncation prompt, and disappears after terminal state                                                 |
| Bash direct write / foreground refresh / TaskOutput | 8/8, `desktop-e2e-20260909-120207-834`                                                                                                                                                                           |
| Bash lifecycle filter regression                    | 8/8, `desktop-e2e-20260909-120412-010`                                                                                                                                                                           |
| V4 existing background stop                         | 1/1, `desktop-e2e-20260909-120552-318`                                                                                                                                                                           |
| Real 5 GiB                                          | Foreground and background each actually wrote: still alive after waiting 5.5 seconds at 5 GiB; after appending 1 byte the watchdog terminated it, and process exit, diagnostics, and single notification passed  |
| Cross-platform real queries                         | macOS/Linux Node 24.14.0 each 2/2; Windows Git Bash/CMD × explicit/timeout background, Node 24.14.0 and 25.9.0 each 4/4; tail-window eviction, Chinese/CRLF/no-newline, terminal state, and file deletion passed |
| Unit tests and checks                               | Adapter/runtime/gateway/service/schema/hook/tab targeted unit tests passed; typecheck, CLI build, architecture (0 violations), and lint (0 errors, 46 pre-existing warnings) passed                              |

Windows used an independent Node 24.14.0 inside the test directory without switching the default Node 25; original platform JSON reports are in `.tmp/background-output-{macos,linux,windows24,windows25}.json`. Child-session read-only queries follow existing parentID to find an existing owner and do not modify CommandInbox or the stop flow.

An existing isolated Node shutdown timeout case showed `Worker did not start` (2-second execution timeout) in one parallel test run; production logic and test thresholds were unchanged, and rerunning it independently as-is passed 5/5. That failure is recorded and is not counted as a passing run.

Boundaries: full Desktop remote-workspace/mobile remote-control UI E2E was not executed; scope and continuous/replayable were verified with service unit tests. Windows/Linux verified the actual execution/query chain, not the complete Desktop UI. New E2E was promoted on 2026-09-10 after user confirmation and has not yet undergone Docker admission. There is currently no codegraph, and impact scope was checked by actual call chains and the feature graph.

Encoding reuse fix: 5 new regression cases first reproduced duplicate parsing and pre-cancellation probing; after the fix, related CLI regressions had
155 passed / 3 platform skips; a new start case's asynchronous file barrier exceeded the default 1 second during parallel running,
and after the test was changed to wait at most 5 seconds the whole group passed. Real adapter probes passed 5/5 on macOS Node 24.14.0
and 10/10 each on Windows Node 24.14.0 / 25.9.0 (Git Bash/CMD); no encoding override was set,
and real `chcp` calls were counted: foreground, explicit/timeout background, and start each once, pre-startup cancellation zero times, and multiple detail queries
no longer probe. Original records are in `.tmp/encoding-reuse-{macos,windows24,windows25}.json`.
This fix involves no UI or protocol fields, and Desktop E2E was not rerun.

### Query Convergence Verification (2026-09-10)

- 75 targeted unit tests related to simplified responses, Bash type validation, scope, hooks, log levels, and optional capabilities passed in total; 22 CLI cases reran and passed with Node 24.14.0.
- Desktop BGV01–BGV06 passed 7/7 in total, report `desktop-e2e-20260909163455688-p59507-a912dda0f382e864`. A new BGV01 assertion confirmed that successful polling during actual refresh is not persisted; the whole Desktop log contains 334 other RPC records and 0 successful background-output polling records.
- Root typecheck, Desktop E2E typecheck, CLI adapter/bootstrap typecheck, architecture checks, and format checks passed; root lint has 46 pre-existing warnings and 0 errors. When linting CLI files directly in addition, v4-bridge's existing max-lines problem remains (HEAD 1579/current 1585; this cleanup deleted 1 line); other affected CLI files have no warnings or errors, and repository rules were not relaxed.
- This change modifies no UI interaction, execution lifecycle, or cross-platform file operation; no new Windows/Linux or remote/mobile UI verification was added, and existing verification boundaries are unchanged.

### Formal Case Submission Acceptance (2026-09-10)

- After the user confirmed a long live demonstration, BGV01–BGV06 were promoted through promotion dry run, apply, and coverage audit, for 7 tests in total; they were not added to the Docker preset.
- After promotion, replay using only common + case-local fixtures passed 7/7: `desktop-e2e-20260909-171215-094`; default fixture replay likewise passed 7/7: `desktop-e2e-20260909-171508-564`. Both were macOS Node 24.14.0.
- Final root typecheck, Desktop E2E typecheck, architecture (0 violations), and diff check passed; lint has 46 pre-existing warnings and 0 errors. Fixture check passed, and `E2E_BGV_PARENT_DONE` is a closing output marker rather than a request matcher, so that check prompt is retained.
- Remote-workspace/mobile complete UI, Windows/Linux Desktop UI, and Docker admission remain untested, and the above acceptance does not expand existing verification boundaries.

### Staging Integration Preconditions (2026-09-10)

After the provider refactor, new drafts recover build mode, and BGV/BDO cases must explicitly set
Full access after each new draft creation. Setting it only once in a suite's before leaves the second case stopped at permission approval, from which
output refresh failure cannot be judged. This item fixes only preconditions for existing lifecycle tests and changes no product permission policy.

After integrating `origin/staging` `beb9751d9f`:

- The `createServiceLogger` import still used by Host background polling was restored; the first type check caught its absence, and after the fix root/E2E typecheck passed.
- 207 related unit tests passed in total; among them, one parallel run of direct execution timed out at 5 seconds, and rerunning that file alone as-is passed 16/16 without adjusting the timeout.
- All 7 real Desktop BGV cases, 1 foreground loading/expansion case, and BDO02/03/07, 3 cases in total, passed: `desktop-e2e-20260910-073512-809` (macOS / Node 24.14.0). Pre-fix `desktop-e2e-20260910-073014-129` explicitly recorded new-draft `build` / `mode.build.highRisk` approval blocking and is not counted as a pass.
- Lint has 43 warnings / 0 errors and architecture has 0 violations; this change did not add cross-platform, remote-control, or complete upstream feature-set tests.
- The global conversation coverage audit did not pass; exporting pure staging `beb9751d9f` and running it independently produced exactly the same 9 errors as after the merge across attachment fixture metadata, I03/I04 old references, statistics, and generated documentation, and unrelated audit content was not modified in this merge.
