# S4.0 parallel experiment infrastructure and pre-lock-split baseline (2026-10-19)

> Status: executed. Corresponds to S4 plan §6 / §9 S4.0 row (kind=parallel runner + P1-P8 +
> pre-lock-split busy control data). Runner:
> `packages/pixcode-cua/scripts/windows-harness-parallel-experiments.mjs`
> (unit test `test/matrix/parallel-lib.test.ts`, opt-in `PIXCODE_CUA_HARNESS_E2E=1`,
> targeted `PIXCODE_CUA_PARALLEL_FILTER=P1,P3`).

## Baseline conclusions (stable across three runs)

| Case                                                                     | stage | gating | Result                 | Notes                                                                                                                   |
| ------------------------------------------------------------------------ | ----- | ------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| P1 two-window concurrent background right-click                          | S4.1  | No     | pass                   | Both delivered, both path=post_message, zero focus violations                                                           |
| P2 same-window concurrent double-click ×2                                | S4.1  | No     | pass                   | clicks exactly +2, no double-click splitting, no busy rejection                                                         |
| P3 background PostMessage + foreground escalation concurrent             | S4.1  | No     | pass                   | Both delivered; background arm zero focus events                                                                        |
| P4 WM_CHAR typing + other-window click concurrent                        | S4.2  | No     | FAIL (text_not_landed) | Expected red: type(event) currently has only the foreground path; turns green after S4.2's middle level lands (anchor)  |
| P5 two concurrent pastes (in-process)                                    | now   | Yes    | pass                   | Serial completion, both reads confirmed, no pasteboard_changed_during_paste misjudgment                                 |
| P6 same-Helper two-session parallel element clicks                       | now   | Yes    | pass                   | Goal_2 main-path end-to-end witness (both ax delivered, zero busy)                                                      |
| P7 two-window concurrent UIA element clicks (single session, two arms)   | now   | Yes    | pass                   | Parallelism anchor for pattern calls not going through the gate (regression witness for v3 moving out of single-flight) |
| P8 same-window concurrent element (AX) + coordinate (PostMessage) clicks | S4.1  | No     | pass                   | counter/clicks each exactly +1, dual channels interleaved with no lost actions                                          |

**busyTotal = 0 (all cases, all rounds)**.

## Empirical correction to S4.1 lock splitting

Plan §6's expectation "burst-level try_lock → busy rejection is the control group" did not hold: three full rounds
(including same-window double-click collisions) had zero busy. Mechanism:

- `ExecutePostMessageClick` runs on `PostMessageClickWorker` (the Napi AsyncWorker
  thread pool), so both arms naturally enter the critical section in parallel;
- A single burst's total duration is ~300ms (35ms dwell ×2 + 80ms interval + settle); the two arms can collide only if they initiate at almost
  the same instant; measured scheduling jitter is enough to stagger them.

Implications (written into S4.1 design inputs, without changing the lock-split direction):

1. The benefit of lock splitting (g_sendInputMutex + per-root queue) is corrected from "eliminating high-frequency busy rejections"
   to "eliminating the remaining occasional collision surface + semantic correctness (same-window burst interleave protection)" —
   P2's no-double-click-splitting also held under lucky collision staggering, and the per-root queue turns it from "relying on scheduling
   luck" into a "structural guarantee".
2. g_inputSequenceMutex's try_lock semantics (reject on collision) were never observed to trigger in tests at the PostMessage layer —
   empirical reinforcement that removing it is not a behavioral regression risk.

## Evidence infrastructure (this round's delivery)

- The runner reuses the matrix path (startHelper/attachMcpSession/callTool/spawnHarness
  exported from baseline, single source of truth);
- Dual MCP sessions (P6 form = standing infrastructure): concurrent arms each hold an independent client, broker traces are
  isolated by session, and delivery attribution has no crossover;
- Focus watcher reuse: background-arm posture (sentinel foreground) + target pid events within the attempt window count as violations; attemptStart narrows to the concurrent dispatch segment (the arms factory is a preparation segment; it once misjudged the fixture's own display activation as a P1 violation because it included
  factory-period windows, corrected after two false-red rounds);
- Helper stderr structured diagnostics (paste_provided\*) go into evidence sidecars — the sole runtime evidence channel for P5-class timeouts;
- The winforms fixture adds `CUA_E2E_WINDOW_X/Y` position offsets: when two instances fixed at (4,4) fully
  overlap, the z-order top window consumes each other's coordinate clicks (P1 evidence falsified the overlap form), so the second
  instance offsets by 680px; the matrix baseline does not pass this variable and behavior is unchanged.

## Troubleshooting record (two true root causes, both fixed on the runner/fixture side)

1. **P5 order dependency (P3→P5 stable fail)**: P3's event left-click pinned window B's
   ActiveControl on the button; a WinForms background window's `Control.Focus()` does not update
   ActiveControl (driven by foreground focus events), so P5's background PostMessage focus could not override it;
   when the paste gate reactivated window B it restored the old ActiveControl, and ctrl+v landed in the button
   (reads=0 / paste_count=0). Fix: P5's pre-focus changes to a strategy=event real
   foreground left-click — paste itself is foreground-escalation semantics, so a foreground pre-focus action matches the tested
   behavior. This is not a product defect: in the real path, focus before paste is likewise a foreground action.
2. **Screenshot-bearing observations occasionally missing images (image_size=null)**: coordinate_setup's
   include_screenshot observation occasionally carries no frame (a known observation-layer boundary family), so coordinate resolution
   fell straight to null → tool parameter validation exploded. Fix: coordinateForPid aligns with the matrix's two-stage
   retry + bind-frame fallback.
