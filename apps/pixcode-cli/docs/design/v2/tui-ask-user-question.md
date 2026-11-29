#AskUserQuestion TUI Planning

## background

`AskUserQuestion`’s contract, core handler and permission broker-based TUI
The interaction already exists. The current implementation can parse `AskUserQuestion` input, display the question in TUI, support
Single selection, multiple selection, automatic Other text, Esc rejection, preview text display, preview annotation
Backfill, multi-question review tab and composer draft are retained and passed through `modifiedInput.answers`
Let the tool continue execution.

It's still not a complete recoverable user interaction subsystem:

- Interaction status is still bridged by `PermissionBrokerRequest` / approval queue, lack of independent
  User interaction pending state and session event projection.
- pending prompt is mainly in memory state, session recovery, SDK list/reply/reject, plugin API
  There is no unified interface yet.
- PixCode app-server already hosts `AskUserQuestion` via the `pixcode.dev/elicitation/create` extension, but the official
  PixCode app-server elicitation and universal `UserInteractionPort` are still not closed.
- HTML preview has been verified with fragment schema, TUI is only displayed in plain text and does not provide sandbox
  Or rich rendering.
- Multi-question navigation supports `Tab`, `PageUp` / `PageDown`, left and right arrow keys and numeric shortcut keys;
  `Shift+Tab` has not yet been implemented as a standalone reverse navigation.

The goal of this plan is to upgrade the existing MVP into a recoverable, auditable, and agent-friendly user-clarified TUI, rather than continuing to stuff all capabilities into general permission pop-ups.

## Current implementation status (2026-05-08)

Implemented capabilities:

- `packages/contracts/src/tools/ask-user-question.ts` provides runtime schema, JSON
  Schema, answer schema, preview annotation schema, and markdown / HTML fragment
  preview verification.
- `packages/core/src/tool/handlers/ask-user-question.ts` registers the built-in tool and declares
  `requiresUserInteraction`, read-only, low risk, `userInteraction` side effect scope,
  And only accept input with backfilled answers.
- `packages/tui/src/app-question-state.ts` / `packages/tui/src/app-model.ts` use standalone
  `QuestionPromptState` carries TUI internal selection, Other buffer, review and annotation;
  Currently still resolves `modify` through permission broker.
- `packages/tui/src/app-question-panel.tsx` renders question panel, review tab, completion tab, plain text preview
  and multi-select status.
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-entrypoint.ts` for PixCode protocol client using `pixcode.dev/elicitation/create`
  Extension, convert elicitation answer and annotation back to `modifiedInput`.

Tests covered:

- `packages/contracts/tests/ask-user-question.test.ts` covers single-choice schema, duplicate question, duplicate
  label, prohibit model provision, Other, answer must be provided before execution, markdown preview, HTML preview fragment
  Rejected with unsafe HTML.
- `packages/tui/tests/tui.unit.test.ts` covers single issue Other, composer draft reserved, preview
  annotation, multi-question review, multi-select Space, Other input and `Ctrl+U` to clear the Other buffer.
- `packages/bootstrap/tests/pixcode-protocol.test.ts` overrides PixCode app-server `AskUserQuestion` and removes PixCode elicitation
  Expand and backfill answers to multiple questions.

## Design points

Tools and Permissions:

- `AskUserQuestion` is a special tool for `shouldDefer`, `isReadOnly`, `isConcurrencySafe`, `requiresUserInteraction`.
- The tool itself `checkPermissions` returns ask, but the UI semantics are to answer questions, not to approve dangerous operations.
- Disable the tool when the user is not in the TUI in remote channel mode to avoid hanging the session due to no response; the tool is only exposed in the allowed collaboration mode, and returns a clear unavailable message when it is unavailable.
- Strictly separate plan approval and clarification to avoid using AskUserQuestion to ask "whether to execute the plan."

Suspension and events:

- When asking a question, the session sends a request event, and the active turn is suspended waiting for the answer; the pending user input is stored in the turn state, and no additional continuation will be started before the user answers.
- Independent service management `ask/list/reply/reject`, pending requests wait with Deferred; synchronize TUI, HTTP API and plugin API through asked/replied/rejected events.
- API exposes list/reply/reject, suitable for SDK, remote UI, plug-ins and automation takeover.

Interaction and output:

- TUI displays question prompt and permission prompt separately, and disables normal input when permission exists.
- Display one question at a time, Enter to advance, and finally submit; PageUp/PageDown supports multi-question navigation; use tab + confirm review for multiple questions; single-question radio selection can be answered and closed directly.
- Single selection supports option `preview`. When preview is available, switch to the option list + preview panel.
- "Other" is automatically provided by the client, and the model must not add it by itself.
- The output will serialize the answer, selected preview, and user notes to the model.

## Design goals

1. `AskUserQuestion` is a user clarification interaction, not an ordinary permission approval.
2. The pending prompt must be a session/turn status object, carrying `traceId`, `turnId`, `toolCallId`, and `requestId`.
3. TUI, SDK, and remote channel use the same set of reply/reject/cancel semantics.
4. Yolo/automatic permission mode cannot bypass user interaction; non-interactive entries must fail closed or be disabled in the tool registry.
5. TUI should prioritize ensuring low friction: single question and single choice are the fastest answers, and multiple questions/multiple choices provide review.
6. Preview and annotation are reserved as contract capabilities. MVP can render text first and then perform rich rendering later.
7. AskUserQuestion takes over the original composer/input area when it appears; the normal user input box is hidden or disabled, but the user's existing draft must be retained and restored after the question is answered.

## Recommended architecture

Add or complete a `UserInteractionPort`, do not let TUI directly depend on the permission special case:

```ts
interface UserInteractionPrompt {
  requestId: string;
  sessionId: SessionId;
  turnId?: TurnId;
  traceId: TraceId;
  toolCallId: ToolCallId;
  toolName: "AskUserQuestion";
  input: AskUserQuestionInput;
  requestedAt: Date;
}

interface UserInteractionResult {
  decision: "answer" | "reject" | "cancel";
  answers?: Record<string, string>;
  annotations?: Record<string, AskUserQuestionAnnotation>;
  reason?: string;
  resolvedAt?: Date;
}
```

The first stage can continue to be bridged by `PermissionBroker`, ensuring compatibility with existing executors:

1. `PermissionService` recognizes `requiresUserInteraction` and always enters the interaction path.
2. `UserInteractionBroker` publishes `user_interaction_requested` and waits for answer/reject/cancel.
3. The bridge layer converts answer into `PermissionBrokerResult { decision: "modify", modifiedInput }`.
4. After the executor supports native user interaction, the permission bridge will be removed.

Suggested new events:

- `user_interaction_requested`
- `user_interaction_answered`
- `user_interaction_rejected`
- `user_interaction_cancelled`

`pendingUserInteractions` are saved in the projection for session resume, SDK list and TUI redrawing.

## TUI interaction specifications

### Panel layout

- The permission prompt and question prompt are rendered separately, but share the action panel queue.
- question prompt replaces the area where the normal input box at the bottom is located, instead of appending it above the input box; at this time, composer behaviors such as normal prompt submit, slash command, history recall, attachment pasting, etc. are suspended.
- When there are both permission and question, permission takes precedence; question remains pending.
- Single question radio selection: do not display the review tab, and submit directly after selecting.
- Multiple questions or multiple choices: Show header tabs and final Review/Submit tab.
- Display `header` for each tab; answered tabs are marked with completion status, and unanswered tabs remain dim.

### Input focus model

AskUserQuestion has its own internal input box, mainly used for Other or subsequent notes. It shares the same stdin/key event pipe as normal composer, but has different semantics:

- The existing ordinary draft in `screen.input` remains unchanged when entering the question prompt and does not participate in question answering.
- During question prompt activation, all printable characters are given to the question panel by default; they are only written to the internal buffer when entering the Other/notes input state.
- `Enter` in the internal input state accepts the current Other/notes instead of sending a normal prompt.
- `Esc` in the internal input state exits the internal input state first; `Esc` in the main question panel rejects the entire question.
- After the question ends, ordinary composer restores the original draft, cursor, and attachment status, and the user can continue typing or sending.
- If the turn is canceled by `Ctrl-C`, pending questions and internal input buffers are cleared, but normal composer drafts should not be cleared.

### Composer draft reserved

Here are the hard constraints on AskUserQuestion when replacing the input box:

- The replacement only affects the current rendering and input routing, and does not modify the existing `screen.input`, `draftAttachments`, and normal composer states other than selection/slash command draft.
- If the user has already entered content before triggering the AskUserQuestion, such as `please keep this draft`, the normal input box must continue to display the same content after the question panel is closed.
- The internal input buffer of Other/notes cannot reuse `screen.input`, nor can it overwrite `screen.input` when submitting an answer.
- Rejecting questions, answering questions, canceling turns, switching permission queues and redrawing the TUI cannot clear the original draft.
- The original draft is only allowed to be changed if the user actively submits, clears or edits it when ordinary composer is activated.

### Keyboard

- `Up/Down` or `k/j`: Movement options.
- Numbers `1-5`: directly select the corresponding option or Other.
- Radio selection: `Enter` selects the current item; if there is only one question, submit it immediately, otherwise go to the next question.
- Multi-select: `Space` switches to the current item; `Enter` goes to the next question or Review; only one answer can be submitted.
- `Tab` / `Shift+Tab`: Switch between the question tab and Review tab when there are multiple questions.
- `PageUp/PageDown`: Previous question/next question when there are multiple questions.
- `o` or `Enter` after selecting Other: Enter custom input.
- Other input: `Enter` accepts, `Esc` cancels input, `Ctrl+U` clears, `Backspace` deletes.
- Main panel `Esc`: reject this question and generate a user-visible declined result.
- `Ctrl-C`: Cancel the current turn and clear the pending prompt through abort signal.

### Other and annotations

- The UI always automatically provides Other, and the schema continues to prohibit the model from explicitly adding the `Other` option.
- Select Other to submit the only answer to this question.
- Multiple-select Other as an answer item and participate in comma splicing.
- When the option with `preview` is selected, `annotations[question].preview` will be backfilled.
- You can add notes input later and backfill `annotations[question].notes`; it is not mandatory for the first version.

### Preview

MVP:

- markdown/html preview is first displayed as a plain text box.
- When there is a single-choice question and the current option has `preview`, the plain text of the current option is displayed below the option list.
  preview, and backfill `annotations[question].preview` when submitting the option.
- The multiSelect issue does not show preview for the time being, and continues to recommend not to use preview for multiSelect in schema/prompt.

Follow-up:

- markdown uses the existing terminal markdown renderer.
- HTML preview must first go through fragment validation before sandbox/fallback rendering is considered.

## Non-interactive and remote behavior

- `--prompt`, background tasks, no TTY, no broker entries do not expose `AskUserQuestion` by default, or return `interaction_unavailable` when executed.
- Remote channel If the problem cannot be relayed to the user, this tool should be disabled.
- The SDK/HTTP/plugin entry should expose pending list/reply/reject instead of letting the host process parse the permission prompt.
- Subagent does not allow `AskUserQuestion` by default unless parent-mediated interaction is designed in the future.

## Implementation phase

### Phase 0: Lock in status quo

- Supplement a set of snapshot tests of the current MVP to prove that single selection, multi-selection, Other, and Esc rejection can work.
- Make it clear that existing `PermissionBroker` bridges are only temporary paths and mark the migration target in the spec.

### Phase 1: Supplement interaction contract

- Added user interaction request/result schema and event payload to contracts.
- Added `pendingUserInteractions` to session projection.
- core adds user interaction broker, defaults to deny/unavailable, and supports abort signal and timeout.
- permission bridge remains compatible: answer -> `modify`, reject/cancel -> deny/error.

### Phase 2: Complete TUI prompt

- Split `QuestionPromptState` from the approval state into a separate rendering model, or at least create a clear adapter.
- Added tab/review, multi-question jump, digital shortcut keys, `j/k`, `PageUp/PageDown`.
- Maintain the existing single-issue fast path to avoid the most common scenarios becoming more severe.
- The TUI action panel only handles queue leader interactions, and normal input is disabled during the pending period.

### Phase 3: preview and annotation

- Render text preview panel.
- Record preview annotation when option is selected.
- The answer summary is displayed in the tool result and transcript, and the large preview is not flushed; the model content is still serialized according to the budget.

### Phase 4: Recovery and External Entrance

- session event log persistence requested/answered/rejected/cancelled.
- The pending prompt will be rebuilt after resume, and the canceled prompt will not be re-waited.
- SDK/HTTP/plugin exposes `listPendingUserInteractions`, `answerUserInteraction`, `rejectUserInteraction`.

### Phase 5: Clean up permission coupling

- The executor natively supports defer/wait/continue of the `requiresUserInteraction` tool.
- `AskUserQuestion` no longer relies on permission decisions to express answer backfilling.
- permission UI only serves permissions, question UI only serves clarification.

## Test plan

Minimum test set:

- contract: number of questions 1-4, number of options 2-4, repeated question, repeated label, prohibited Other.
- core: execution fails when the `answers` field is missing; explicit `answers: {}`, partial answers and complete answers all execute successfully; reject/cancel does not execute the handler; yolo does not automatically allow.
- broker: answer/reject/cancel/timeout/abort all clear pending and retain trace information.
- TUI: Single-choice quick submission; each question can be skipped and the last question is allowed to be submitted with `answers: {}`; multi-select Space switching; Other input/cancel/clear; multi-question tab/review; Esc reject; Ctrl-C cancel; after the AskUserQuestion ends, restore the existing composer draft before entering.
- preview: backfill the annotation after selecting the option with preview; the overly long preview is truncated and displayed without losing the model budget rules.
- resume: After resuming the session, the pending prompt can still be answered; the answered prompt will not be displayed repeatedly.
- Non-interactive: When there is no TTY or broker, the structured unavailable is returned and is not suspended.

## Priority suggestions

Do Phase 0-2 first to get a usable and testable TUI; then do the preview of Phase 3. Phase 4-5 is the closure of the architecture, which is strongly related to the value of the SDK/remote portal. It can be submitted to independent functional levels after the first version is available.
