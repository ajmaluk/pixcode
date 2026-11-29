# Goal State Reminder Implementation Plan

> **For agentic workers:** Use `executing-plans` to execute by phase; each phase completes single testing and review before entering the next phase. This plan does not rely on subagent execution.

**Goal:** Remove the projection-time filter of `target_continuation`, and make the model stably aware of `/goal pause|clear|resume` state changes through persistence and MCS-capable goal state reminder. Ordinary `/goal set|replace` is expressed by a real user objective, and the state reminder is not written repeatedly; if replace also causes `paused -> active`, a reminder resume will still be added.

**Architecture:** Treat both goal continuation and goal state change as append-only provider-visible history facts. `target_continuation` is no longer hidden by filtering; subsequent goal pause/clear/resume overwrites the old continuation semantics through the new persisted system reminder source. `/goal set|replace` relies on the real user objective to express the new goal; an active-again reminder is appended only when the paused state becomes active again. Providers that support MCS cast mid-conversation `system`, otherwise the fallback is `<system-reminder>` user message. If the pause occurs during an active regular turn, the target DB and `target_changed` are still completed within the command mutation that initiated the operation, and are earlier than the abort; only the reminder is delayed until all canceled tool results are persisted and entered into the live history, and before the turn terminal event materializes. idle state changes are still materialized immediately.

**Tech Stack:** TypeScript, Vitest, pixcode-cli runtime message history, session store hydration, provider request projection.

## Global Constraints

- Do not over-design or introduce new global state machines.
- Correct history without projection filter; target append-only provider-visible history.
- Fixed writing timing of active-turn goal reminder without rearrangement by provider projection.
- The new reminder must be persisted, and the provider history can still be entered after cold recovery.
- The new reminder must support MCS; there will be a natural fallback if MCS is not supported.
- `target_continuation` continues to represent goal continuation and is no longer filtered by ordinary requests.
- UI-facing snapshot should still not render model-only synthetic notices into normal user bubbles.
- In each phase, first make up for the failed single test, then implement it, and then run related tests.

---

## Phase 1: Added Goal State Change Reminder Source

**Goal:** Add a persisted + MCS-capable system reminder source that specifically expresses goal status changes.

**Files:**

- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/system-reminder/source.ts`
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/agent/session-history-hydrator.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/tests/session-history-hydrator.test.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/tests/runtime-provider-request-messages.test.ts` or existing provider projection test file

**Checklist:**

- [x] Added source: `goal_state_change`
- [x] Add `SYSTEM_REMINDER_PERSISTED_SOURCES`
- [x] descriptor uses meta/provider-visible, it is recommended to use `descriptor("mid_turn_event", "mid_turn_event", true, "sr.goal_state_change")`
- [x] Do not add `NON_MID_CONVERSATION_SYSTEM_SOURCES`
- [x] When hydrated, synthetic notice can be restored to `messageHistory.addAttachment("goal_state_change", body)`
- [x] provider projection output when MCS capable mid-conversation system
- [x] provider projection fallback is `<system-reminder>` when not MCS

**Suggested Tests:**

- [x] `hydrates persisted goal_state_change synthetic notice as runtime attachment`
- [x] `projects goal_state_change as mid-conversation system when MCS is supported`
- [x] `falls back goal_state_change to system-reminder user message when MCS is unsupported`

**Pass Criteria:**

- [x] Single test proves that `goal_state_change` can be recovered persistently
- [x] Single test proves that the two provider-visible paths of MCS/fallback are correct
- [x] Does not affect existing `resume_goal_state`, `todo_reminder`, `queued_system_notification`

---

## Phase 2: Persistent Goal status changes Reminder

**Goal:** Append model-only synthetic notice when `/goal pause|clear|resume` occurs to express the latest goal status. The target text of `set|replace` is already a real user message, so reminders will no longer be written repeatedly.

**Files:**

- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/bootstrap/src/app/session-facade.ts`
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` If necessary, add protocol boundary behavior
- Add: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/methods/goal-state-reminder.ts`
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/methods/turn.ts`
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/internal-methods.ts` Add runtime helper if needed
- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts` Declare helper if necessary
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/bootstrap/tests/session-persistence.test.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

**Reminder copywriting suggestions:**

- pause:
  `The active session goal is paused. Do not continue pursuing it unless the user resumes or replaces the goal.`
- resume:
  `The session goal is active again and will be pursued.`
- clear:
  `The session goal has been cleared. Do not continue pursuing any previous goal unless the user sets a new goal.`

**Checklist:**

- [x] Added new small helpers, such as `persistGoalStateChangeReminder(...)`
- [x] helper internal call `persistSyntheticUserNoticeForSession({ source: "goal_state_change", visibility: "model-only" })`
- [x] Idle state changes are written synchronously to `messageHistory.addAttachment("goal_state_change", body)` to ensure that the current runtime is immediately visible
- [x] Only one turn-local reminder is temporarily stored in active regular turn. After the canceled tool results are closed and before the terminal event, the history and session store are written.
- [x] `/goal pause` writes pause reminder when successful
- [x] `/goal clear` writes clear reminder when successful or explicit clear
- [x] `/goal resume` writes resume reminder when successful
- [x] `/goal set` only writes the real user objective when successful, but does not write state reminder
- [x] `/goal replace` writes the real user objective; only write reminder resume when the old goal is paused, replace causes `paused -> active`
- [x] Do not write misleading reminder in no-op scenario, such as “No goal to pause/resume”

**Pass Criteria:**

- [x] Exit and resume after pause, provider history contains pause reminder
- [x] Exit recovery after clear, provider history contains clear reminder
- [x] After replace, provider history retains the old continuation and appends the new real user objective; after paused replace, append resume reminder
- [x] Normal user bubbles do not appear in the UI

---

## Phase 3: Remove target_continuation Projection Filter

**Goal:** Remove the special logic of ordinary request filtering `target_continuation` and make goal continuation a stable history fact.

**Files:**

- Modify: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-provider-request-messages.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

**Checklist:**

- [x] Remove `includeTargetContinuationReminders` branch filtering
- [x] Remove `withoutTargetContinuationReminderEntries`
- [x] Clean up `includeTargetContinuationReminders` parameter if no other use
- [x] Update old test `filters stopped target continuation reminders from following user turns`
- [x] The new test is changed to: follow-up request retains the old continuation, but is followed by pause/clear reminder override semantics; replace relies on the new real user objective override semantics
- [x] Confirm that goal continuation current turn still contains continuation prompt

**Pass Criteria:**

- [x] Remove `target_continuation` without projection-time
- [x] provider-visible history append-only
- [x] Normal user prompt after pause/clear/replace will not be misled by old continuation because subsequent state reminder is later and authoritative

---

## Phase 4: Goal Update and Race Return

**Target:** Make sure pause/replace/clear does not cross targets with a running verifier/continuation.

**Files:**

- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

**Checklist:**

- [x] verifier returns the user during the replace goal: the old targetID does not continue, the new targetID continues
- [x] continuation user pauses during queuing: paused is read during queue execution and does not continue.
- [x] background notification after goal verifier before user clear: no longer verifier old goal
- [x] `/goal pause` After abort active turn, canceled tool results enter history and session store before pause reminder
- [x] After `/goal resume`, history has resume reminder and triggers continuation loop

**Pass Criteria:**

- [x] All race cases are subject to the authoritative status of the session target
- [x] No stale objective is treated as active goal and continues execution
- [x] command queue order is not bypassed

### 2026-07-12 Stop / Tool Result Ordering Bugfix

- [x] Do not write `messageHistory` or synthetic notice immediately when recording pause in regular model/tool ​​loop
- [x] turn-local pending reminder does not introduce cursor, history scanning, target DB readback, CAS or compact/rewind coupling
- [x] The part persistence of canceled tool result and `messageHistory.addToolResult(...)` are materialized after both the persistence and `messageHistory.addToolResult(...)` are completed.
- [x] reminder materialization occurs before success/cancel/error terminal event to avoid terminal race losing normal ending state changes
- [x] idle pause/resume/clear maintains immediate materialization; repeated status changes do not write repeated reminders
- [x] Stop -> turn finalization -> Resume retains the two append-only reminders of pause and resume, but does not perform request-boundary coalescing
- [x] Transition reminders that are not flushed before hard crash are allowed to be missing; authoritative target DB and cold-resume current-state reminder continue to ensure paused state recovery
- [x] pending reminder records a warning when materialization fails and continues to the terminal; the authoritative target and `target_changed` have been dropped from the library, and retry/cursor will not be added.

#### Review regression locks

- [x] Stop occurs when assistant `tool_use` has entered history and tool handler has not yet been started. The canceled `tool_result` is still synthesized and persisted first, and then materialized as pause reminder.
- [x] When Stop occurs during file-mutation checkpoint, checkpoint cancellation does not truncate the subsequent sibling `tool_result`'s DB and live-history closure
- [x] reminder deferral only overrides `runRegularTurnLoop` and is materialized after the loop is closed synchronously by the only `finally` in the outer layer of the pending
- [x] When Stop occurs after the last reminder drain and before `TurnComplete` is actually persisted, the pause reminder is not lost and is still earlier than the terminal event is materialized.
- [x] All three race timing sequences use deterministic synchronization points to write regression tests and do not rely on sleep or probabilistic races.

#### Integration impact audit

- [x] The producer sequence is maintained as target store -> pending/immediate reminder -> `target_changed`; `/goal pause` and `session/stop` are abort after the command mutation is completed.
- [x] deferral only belongs to regular model/tool ​​loop; idle, manual compact, rewind and late pause after loop closure remain materialized immediately
- [x] The tool handler that has not been started before Stop will not be executed, but each `tool_use` that has entered the history will get a canceled result.
- [x] checkpoint cancellation is delayed until sibling results are written to DB and live history; non-cancellation checkpoint behavior remains unchanged
- [x] synthetic persistence, cold hydration, compact selection, MCS/fallback projection and UI model-only filtering all reuse existing paths
- [x] The protocol active controller is released after `sendInput` completes finalization. The next desktop/remote host prompt cannot exceed tool result or reminder.
- [x] There are no production code changes for compact/rewind, renderer queue, `clientMode`, `deliveryKind`, workspace identity and remote control owner/lease.

---

## Phase 5: Visible Content / UI / Compact Return

**Goal:** Confirm that the new synthetic reminder has no side effects on UI, visible content, compact, and session context.

**Files:**

- Modify if needed: `/Users/dev/Desktop/Z/z-code/packages/shared/src/pixcode-session-visible-content.ts`
- Modify if needed: `/Users/dev/Desktop/Z/z-code/packages/ui/src/lib/pixcodeChatMessages.ts`
- Test: `/Users/dev/Desktop/Z/z-code/packages/shared/test/pixcodeSessionVisibleContent.test.ts`
- Test: `/Users/dev/Desktop/Z/z-code/packages/ui/test/pixcodeSessionProjection.test.ts`
- Test: `/Users/dev/Desktop/Z/z-code/apps/pixcode-cli/packages/core/tests/session-history-hydrator.test.ts`

**Checklist:**

- [x] `goal_state_change` model-only synthetic notice is not displayed as a normal user bubble
- [x] raw notice can still be traced in transcript/debug/history
- [x] provider-visible goal state change is not lost after compact
- [x] session context/read-session-context does not treat model-only reminder as real user input summary
- [x] Assistant adjacencies are no longer changed due to filtering `target_continuation` in non-incremental diff

**Pass Criteria:**

- [x] No new visible noise in UI snapshots
- [x] After compact/resume, the model can still see recent goal status changes
- [x] trajectory transformation no longer produces corresponding non-incremental diff due to `target_continuation` filter

---

## Phase 6: Final Verification

**Commands:**

- [x] `pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/runtime-tool-loop.test.ts --run`
  - 2026-07-12 A total of 129 passes, including three deterministic Stop race states before scheduling, during checkpoint and terminal persistence window.
- [x] `pnpm --dir apps/pixcode-cli exec vitest packages/core/tests/session-history-hydrator.test.ts packages/core/tests/provider-request-messages.test.ts --run`
  - 2026-07-12 A total of 51 passed, covering cold hydration, MCS system and legacy fallback.
- [x] `pnpm --dir apps/pixcode-cli exec vitest packages/bootstrap/tests/session-persistence.test.ts --run -t 'persists model-only goal state change reminders for goal lifecycle changes|persists replacement goal objective as real user prompt without state reminders'`
  - 2026-07-12 focused 2 passed.
- [ ] `pnpm --dir apps/pixcode-cli exec vitest packages/bootstrap/tests/session-persistence.test.ts --run`
  - 2026-07-12 There are still 12 existing system-prompt/shell/tool ​​fixtures that are expected to fail; the goal lifecycle focused use case related to this change has passed.
- [x] `pnpm --dir apps/pixcode-cli exec vitest packages/bootstrap/tests/pixcode-protocol.test.ts --run`
- [x] `pnpm --dir apps/pixcode-cli exec vitest packages/bootstrap/tests/pixcode-protocol.test.ts --run -t 'allows session goal pause to stop a running prompt|pauses an active goal when session stop cancels goal continuation'`
  - 2026-07-12 focused 2 passes, covering the two upstream entries of `/goal pause` and Generic Stop.
- [x] `pnpm exec vitest packages/shared/test/pixcodeSessionVisibleContent.test.ts --run`
- [x] `pnpm exec vitest packages/ui/test/pixcodeSessionProjection.test.ts --run`
  - 2026-07-12 The two files totaled 108 passes, and the model-only reminder did not become visible user bubble.
- [x] `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/execution/conversation-session-stop-empty.test.ts'`
  - 2026-07-12 B12 and other 2 messages passed; after the tool call is running and Stop and queue=0, the next ordinary message is initiated and completed immediately.
- [x] `pnpm --filter @pixcode/desktop typecheck:e2e`
- [x] `pnpm typecheck`
- [x] `pnpm --dir apps/pixcode-cli typecheck`
- [x] `pnpm lint`
  - The root repository lint passed (75 existing warnings, 0 errors); the targeted oxlint of all changed TypeScript files this time passed. `apps/pixcode-cli` full lint is still blocked by the existing max-lines/unused baseline.

**Manual / Evidence Checks:**

- [ ] Create goal and run a continuation
- [ ] pause goal, exit recovery, check provider-visible request containing pause reminder
- [ ] replace goal, check that there is a new real user objective after the old continuation
- [ ] clear goal, check subsequent prompts and do not continue the old goal
- [ ] Check that role is `system` under MCS-capable provider
- [ ] Check fallback for `<system-reminder>` under non-MCS provider

**Done Definition:**

- [x] `target_continuation` is no longer deleted by projection filter
- [x] goal state change is persistent, MCS-capable, model-only synthetic notice
- [x] pause/clear/resume all have provider-visible state transitions; set/replace enters provider-visible history through real user objective, and replace of paused -> active additionally writes active-again reminder
- [x] After cold recovery, the model can still perceive the latest goal state
- [x] UI does not add normal user bubbles
- [x] This range test passed and there is no unrelated refactor
