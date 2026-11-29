# Subagent Child Tool Projection Post-Commit Repair Plan

## Target

Without changing the existing behavioral boundaries of background subagent, desktop continuous, and web remote replayable, fix the child tool projection problem discovered by `0771f6312` post-commit review:

- running snapshot must not downgrade the live terminal tool back to running;
- The complete metadata of tool identity/input must not be cleared along with the parent turn parser cache;
- When the foreground subscription switches tasks, the projection memory of the previous task must not be reused;
- BG21 must deterministically prove that the child tool completed during session hiding;
- Clean up confirmed missing-update compatible branches without calls.

This plan only makes the above closure, does not extend the restart/resume persistence protocol, and does not change the background runtime life cycle.

## Phase 1: Running Snapshot monotonic merge

- [x] Added "live terminal + stale running snapshot" failure test in `pixcodeChatMessages.test.ts`.
- [x] Confirmation tests fail before implementation.
- [x] Change tool status merging to monotonic status merging, and reuse unified display identity merging.
- [x] Run `pixcodeChatMessages.test.ts` to confirm that new and existing tests pass.

Passing criteria: The terminal child tool will not be resurrected by the running snapshot; the snapshot terminal can still close the live running.

## Phase 2: Projection Metadata life cycle

- [x] Override scheduled -> parent turn completed -> terminal result in UI projection test.
- [x] Overriding scheduled -> started/progress in UI projection test still carries input/description.
- [x] Cover the same cross-parent turn scenario in services replayable projection tests.
- [x] Confirm that newly added tests fail before implementation.
- [x] Separate streaming JSON parser state from task-scoped complete tool metadata.
- [x] UI and services reuse shared metadata helper; all update branches uniformly carry remembered input.
- [x] Run UI/services focused tests.

Passing standards: only the parser state is cleared at the end of the parent turn, and the name/input of the background child tool will not be lost; desktop continuous and replayable recovery are consistent.

## Phase 3: Task-level state isolation

- [x] Added task A -> task B switch test that does not inherit projection memory.
- [x] Confirmation tests fail before implementation.
- [x] Explicitly adopt the hidden projection state of the target task when the foreground subscription is started, or create a completely new state.
- [x] Run related hook/projection focused tests.

Passing criteria: Duplicate tool ids do not inherit name/input across tasks; switching back to a still-running background task can continue to take over its own hidden state.

## Phase 4: Dead code cleanup

- [x] Confirm no caller of `patch-existing-only` with reference checking.
- [x] Remove unused union members and branches.
- [x] Remove the dead fields of streaming parser left after complete input migration.
- [x] Run message merge focused tests.

Passing criteria: Behavior unchanged, missing tool update mode retains only the semantics of actual use.

## Phase 5: BG21 Deterministic E2E

- [x] Changed BG21 child Bash to sentinel/barrier control.
- [x] Cut away the session after the child tool is running; release the sentinel after confirming that it is hidden.
- [x] After switching back, assert that the tool is still under the original Agent, the terminal, identity/input/output are complete and there are no duplicate orphan cards.
- [x] Update case catalog, coverage matrix and fixture manifest descriptions.
- [x] Run fixture check, coverage audit, BG21/BG22.

Passing criteria: The test no longer relies on fixed sleep guessing timing, and can truly cover the two paths of terminal update during the hidden period and switching back to still running.

## Phase 6: Verification before submission

- [x] Run all relevant unit tests.
- [x] Run `pnpm typecheck`.
- [x] Run `pnpm lint`.
- [x] Run desktop E2E typecheck.
- [x] Run BG21/BG22 with background focused E2E.
- [x] Retrace diff, relying party and desktop/replayable boundaries.
- [x] Confirm that workspace changes are not automatically committed.

## Phase 7: Post-Review competition ends

- [x] Add a regression test that forces entry into the running snapshot replace path to prove that the old streaming snapshot will not overwrite the newer live input/raw.
- [x] backfill and running replace share the same set of snapshot tool input/raw selection rules.
- [x] terminal tool result/error synchronizes cleaning of streaming parser, complete input and tool name memory.
- [x] Run 6 projection/runtime focused test files, a total of 319 tests passed.
- [x] Run `pnpm typecheck`, `pnpm lint` and desktop E2E typecheck.
- [x] Run BG21, BG22 with ExitPlanMode session-switch E2E.

Passing standards: input/raw does not regress when snapshot and live streaming are concurrent; finalized snapshot can still complete empty preview; terminal child tool does not leave parser state.

## Phase 8: Projection equivalent reconstruction and E2E conversion to positive ending

- [x] Run focused tests before refactoring to confirm that the ExitPlanMode, running snapshot, and UI/services projection baselines pass.
- [x] Convergence of standard initialization of tool projection memory to shared factory, preserving lazy ensure compatibility bounds of partial state.
- [x] Converg the complete input disk and streaming raw buffer release to the shared lifecycle helper.
- [x] Remove duplicate raw-kind parsing in snapshot input/raw selections, and make plain merge share monotonic status selection helper with running replace.
- [x] Run focused tests to confirm that the behavior is consistent before and after pure refactoring.
- [x] Re-review UI, services, hidden monitor, ExitPlanMode and background control dependency chains.
- [x] Confirm that BG21/BG22 is in the official E2E path, without skip/only, and synchronize catalog, matrix, and fixture contract.
- [x] Run fixture check, coverage audit, BG21/BG22, ExitPlanMode E2E, typecheck, lint and diff check.
- [x] After verification is completed, press Conventional Commits to submit without automatically pushing.

Passing criteria: provider/runtime/UI behavior remains unchanged after three repeated logics converge; ExitPlanMode can still complete parameters from the finalized snapshot; the recovery/final state behavior of the background child tool and the control in the upper right corner remains passed; formal E2E and warehouse access control all pass.
