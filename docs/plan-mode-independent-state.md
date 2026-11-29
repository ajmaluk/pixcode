# Plan Independent Execution State (Todo151)

This spec takes precedence over implementation descriptions of mode=plan / prePlanMode in older Plan documents and does not change the existing model prompt text.

## Ownership and Behavior

Composer stores `{mode: build|edit|yolo, planEnabled: boolean}` for the next submission. In the menu, Plan is at the top, followed by a separator and then the three permission options; Plan is selected independently and does not change permissions. The Plan marker is to the right of the permission, and the × only modifies the draft.
The Plan menu item keeps the original description "Make a plan before editing." and its English translation, using the same two-line layout as permission items.
After staging is merged, the effective shortcut table continues to be used to show permission-switch hints; the old mixed Plan/permission cycle is not restored.
Submission, Guide, and turn end do not clear the marker; only processed approval turns it off in a targeted way. Rejection/feedback does not modify the draft.
A tool actively invoking EnterPlanMode turns the marker on in a targeted way, and tool approval to exit turns it off in a targeted way. Simplification decision dated 2026-09-15: when a new tool result arrives, set the marker directly, applying it normally even if the user manually changed the selection in the meantime; the same result is processed only once.
Do not maintain an ignored-tool list or draft modification version, do not add visible history events, and do not restore the hidden EnterPlanMode row.

```text
Approve old plan -> user selects Plan again -> approval result arrives -> clear Plan marker
                                               -> replaying same result does not clear again
```

```text
Draft -> command accepts and fixes two values -> Runtime consumes -> unified state transition -> save and sync
               |                    ^
               +-> Queue round-trips original values --+
Enter/ExitPlanMode -----------------+

desktop continuous: apply live sync directly
mobile replayable: existing snapshot/gap recovery -> same Runtime, no new owner created
```

Plan takes precedence over yolo tool allowance; ExitPlanMode always requires approval. Approval only turns Plan off and continues the current Turn; it does not change permissions or send a new user message. Rejection stops the current Turn, and feedback continues planning through the existing user-message path.
Goal and Plan are mutually exclusive in both directions. A Guide with a fixed execution model keeps the model but still consumes explicit permissions and Plan.
Existing planning/exit reminders only change their trigger basis; they do not change prompt text, MCS, or the output-style freeze mechanism.

## Compatibility and Storage

- A new session_entry type runtime/execution_state stores both mode/planEnabled in data; no table/column is added.
- Write only during normal creation/state updates; do not scan and backfill old records. Do not change old session.permission or historical messages.
- New assistant messages include planEnabled when saved normally, for historical permission-boundary recovery in existing stable forks; fork entry and child are saved atomically together. Old messages are not backfilled and are still interpreted compatibly by the original mode.
- New session records take precedence over environment defaults; when an old session lacks a record, read the compatible format, and old plan without a reliable base permission falls back to build.
- Explicit planEnabled (including false) takes precedence; an old request with only mode=plan turns it on, an old request with only a non-Plan mode turns it off under old semantics; when neither is present, fix the current value at the acceptance boundary. The queue must not guess again at consumption time.
- Old messages, tool results, task indexes, and automated task configs keep old enums readable. Drafts and Recent are independently compatible: an old Plan draft in the original session keeps its intent, while another new task does not inherit Plan.
- New-version cold recovery guarantees state saved in this run. Rollback guarantees readable content and does not claim that the old program accurately restores the new Plan state.
- The Host declares support through the optional independentPlanState capability in the existing hello. When an old Host does not support it, reject only new submissions with Plan=true to prevent the field from being stripped and executed as yolo; ordinary sending, reading history, and the existing wire version remain unchanged.
- The Host must also confirm the actual CLI through runtime/capabilities, with successful results cached by CLI client; when a new Host connects to an old CLI, likewise reject Plan=true and do not treat the Host version as remote capability.
- A persistence failure for permissions and Plan must not report that state synced successfully; missing fields in old data should not block opening historical content.

## Required Tests

Queue real-event projection and promotion round-trip; in-place edit/reorder/Guide fallback; yolo+Plan=false executes correctly, yolo+Plan=true remains restricted and approval-gated; Enter/Exit tool types, Schema, permissions, returns, and feedback; cold recovery, old-field compatibility, branch recovery; new tasks default to off; races between approval and manual ×; desktop and mobile replay isolation.
