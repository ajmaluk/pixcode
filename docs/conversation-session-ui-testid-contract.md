# Conversation Session UI Test ID Contract

Goal: provide a stable, fully engineered UI locating protocol for conversation-area MVP E2E. WDIO must assert product behavior through `data-testid` and explicit DOM state and must not rely on screenshots, CSS classes, visual positions, or volatile copy to judge passing.

## Existing conventions

The project already has a global single source for test ids:

- `packages/shared/src/test-ids.ts`
- `docs/testing/testid-audit.md`
- `docs/architecture/architecture.md`

The existing rules remain in force:

- All `data-testid` constants are uniformly declared in `packages/shared/src/test-ids.ts`.
- `test-ids.ts` constants are imported only from `@pixcode/shared/test-ids`, and the root entry `@pixcode/shared` does not export them; the workflow family `test-ids-workflow.ts` still imports from the root entry. For the reason, see the affected-unit-tests section of the [pre-push notes](testing/pre-push-hook.md).
- New constants must carry Chinese comments.
- UI components must not hardcode test id strings.
- E2E uses `sel(tid)` from `packages/desktop/test/e2e/helpers/selectors.ts` or an equivalent helper.
- Dynamic list items use `testId(BASE, suffix)`.

## Assertion principles

Screenshots are not pass determinations. Screenshots and recordings serve only as manual-review artifacts after failure.

MVP UI determinations may come only from these deterministic signals:

| Signal                        | Purpose                                   | Example                                                   |
| ----------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| `data-testid`                 | Locate stable elements                    | queue item, message, compact marker                       |
| `data-state`                  | Judge state-machine projection            | `running`, `completed-interrupted`, `compacting`          |
| `data-status`                 | Judge operation results                   | `queued`, `started`, `completed`, `failed`, `interrupted` |
| `data-role`                   | Judge message roles                       | `user`, `assistant`, `tool`, `timeline`                   |
| `data-session-id`             | Judge which session an element belongs to | active session, message list, queue panel                 |
| `data-message-id`             | Judge message identity                    | fork target, edit target                                  |
| `data-queue-item-id`          | Judge queue item identity                 | send-now, edit, remove, reorder                           |
| `aria-disabled` / `disabled`  | Judge whether an operation is allowed     | fork/edit/compact/send buttons                            |
| input value / normalized text | Judge user input and message content      | queue item text, composer value                           |

Copy can serve as a content assertion but not as a locating means. For example, one may assert that a queue item's text contains "keep explaining", but must not use `button=Keep explaining` to find a button.

### V4 canonical materialization supplement

V4 formal E2E reads the product protocol materialization and does not reuse old M3/M4 debug row copy:

- The `timelineMarker` root of `TID_V4_ROW-*` exposes `data-row-kind="timelineMarker"`, `data-marker-type`, and `data-status`; compact additionally exposes `data-origin`. V4 compact terminal vocabulary is `success/failed/noop/cancelled`, and the old UI's `started/completed` serve only as legacy mapping background.
- `TID_CHAT_SUMMARY_PANEL` is the unified shell for goal/background. Both `mini` and `panel` must expose `data-goal-status`, `data-goal-objective`, and `data-running-background-count` on the shell; whether the detail area is mounted does not affect E2E reading the authoritative state.
- The V4 timeline's raw projection window, raw total, and logical turn render units must use different attributes: `data-window-row-count`, `data-total-row-count`, and `data-render-unit-count`. Mounted units are counted with `data-v4-turn-unit`, and the `[TID_V4_ROW-*]` count must not masquerade as the virtual item count.
- Editing the latest user query and queued messages both go through composer edit mode ([Composer edit mode](ui/composer-edit-mode.md)): the entries remain
  `TID_V4_EDIT + rowId` / `TID_V4_QUEUE_ITEM_EDIT + queueItemId`, after which `TID_V4_COMPOSER_INPUT` is used for input and `TID_V4_COMPOSER_SEND`
  for submission. `TID_V4_COMPOSER_EDIT_BAR` exposes `data-edit-target-kind` (`userQuery|queueItem`), `data-edit-target-id`,
  `data-edit-state` (`editing|invalid`), `data-edit-invalid-reason` (`notLatest|queueItemRemoved|editLockLost`);
  cancellation uses `TID_V4_COMPOSER_EDIT_CANCEL`, and the target-switch confirmation dialog is `TID_V4_COMPOSER_EDIT_SWITCH_DIALOG` (reusing ConfirmDialog, with confirm button `TID_CONFIRM_DIALOG_CONFIRM`). The in-place placeholders are
  `TID_V4_EDIT_IN_COMPOSER_HINT + rowId` and `TID_V4_QUEUE_ITEM_EDIT_LOCK + queueItemId` (`data-edit-lock-owner=self|other`),
  the queue `li` exposes `data-edit-locked`, and the remote-lock release button is `TID_V4_QUEUE_ITEM_RELEASE_EDIT + queueItemId`.
  `TID_V4_EDIT_INPUT/SUBMIT/CANCEL/ATTACHMENT_REMOVE` are deleted at implementation time together with the inline editor.

## Dynamic suffix rules

Dynamic test id suffixes must be stable and associable and must not come from mutable display copy.

| Object             | Suffix source                                                           | Prohibited                |
| ------------------ | ----------------------------------------------------------------------- | ------------------------- |
| session/task       | `sessionId` / `taskId`                                                  | session title, list index |
| message            | `messageId`, falling back to a stable `turnIndex` when absent           | message body, DOM index   |
| queue item         | `queueItemId`                                                           | queue text, DOM index     |
| compact marker     | Prefer `inputId`, falling back to the compact `operationId` when absent | time display text         |
| model/thought item | config option value                                                     | translatable label        |
| toast/error        | stable reason code                                                      | translatable copy         |

If product behavior needs "order" verified, do not encode order into test ids; use the same selector to query the list and then read each element's `data-queue-item-id` or `data-message-id` order.

## Required conversation-area Test IDs

The following are UI elements the MVP cases need added or confirmed to exist. Existing constants may be reused; missing constants should be added to `packages/shared/src/test-ids.ts`.

### Login and model prerequisites

Conversation-area E2E cannot assume an empty project is directly usable. The MVP compact case's prerequisite pipeline must complete by the user path:

1. On the welcome page, click `TID_LOGIN_USE_API_KEY_BUTTON` to enter API Key login.
2. Fill in the test API Key with `TID_LOGIN_API_KEY_INPUT` and click `TID_LOGIN_API_KEY_CONTINUE_BUTTON`.
3. After entering the workspace, configure the DeepSeek API Key in model provider settings.
4. After returning to the conversation area, switch to `deepseek-v4-flash`.

This prerequisite pipeline is itself part of the product protocol: tests must not bypass the welcome page by directly writing login state, unless the case's goal is explicitly non-UI-layer service verification.

| Suggested constant                   | Element                           | Required attributes                   |
| ------------------------------------ | --------------------------------- | ------------------------------------- |
| `TID_LOGIN_USE_API_KEY_BUTTON`       | Welcome-page API Key login entry  | `disabled`                            |
| `TID_LOGIN_API_KEY_PROVIDER_TRIGGER` | API Key login provider selector   | Current provider value                |
| `TID_LOGIN_API_KEY_PROVIDER_ITEM`    | API Key login provider option     | Dynamic suffix is the provider choice |
| `TID_LOGIN_API_KEY_INPUT`            | API Key input box                 | value                                 |
| `TID_LOGIN_API_KEY_CONTINUE_BUTTON`  | API Key login continue button     | `disabled`                            |
| `TID_LOGIN_API_KEY_CANCEL_BUTTON`    | API Key login cancel button       | `disabled`                            |
| `TID_LOGIN_API_KEY_SKIP_BUTTON`      | API Key login skip-for-now button | `disabled`                            |
| `TID_LOGIN_API_KEY_ERROR`            | API Key login error prompt        | normalized text                       |

`TID_MODEL_PROVIDER_NAV_ITEM` in model provider settings must expose `aria-selected` and `data-state`. When E2E selects providers such as DeepSeek and GLM it may read only `aria-selected="true"` or `data-state="selected"` and must not judge the selected state through CSS classes such as `border-*` / `bg-*`.

When the chat toolbar model selector is a two-level structure, provider groups must expose `TID_CHAT_MODEL_SELECT_GROUP` with the dynamic suffix being the provider group key (for example `provider:e2e-deepseek`). E2E must first open the provider group, then select `TID_CHAT_MODEL_SELECT_ITEM`; it must not misjudge "no model item in the first-level menu yet" as the model being unavailable.

### Root container and state

| Suggested constant     | Element                            | Required attributes                                                                                                                                                                        |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TID_CHAT_VIEW`        | Conversation detail root container | `data-session-id`, `data-state`, `data-queue-count`, `data-target-id`, `data-target-objective`, `data-target-status`, `data-runtime-status`, `data-active-input-id`, `data-stop-requested` |
| `TID_CHAT_MESSAGES`    | Message list                       | `data-session-id`                                                                                                                                                                          |
| `TID_CHAT_INPUT`       | Composer input box                 | value                                                                                                                                                                                      |
| `TID_CHAT_SEND_BUTTON` | Send button                        | `disabled`                                                                                                                                                                                 |
| `TID_CHAT_STOP_BUTTON` | Stop button                        | `disabled`                                                                                                                                                                                 |
| `TID_CHAT_LOADING`     | Generating indicator               | `data-session-id`                                                                                                                                                                          |

### Messages and turns

| Suggested constant                            | Element                                             | Dynamic suffix              | Required attributes                                                                        |
| --------------------------------------------- | --------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------ |
| `TID_CHAT_TURN`                               | Turn group container                                | `turnIndex`                 | `data-turn-index`, `data-session-id`                                                       |
| `TID_CHAT_MESSAGE`                            | Single message container                            | `messageId`                 | `data-message-id`, `data-role`, `data-turn-index`                                          |
| `TID_CHAT_USER_MESSAGE`                       | User message container                              | `messageId`                 | `data-message-id`                                                                          |
| `TID_CHAT_ASSISTANT_MESSAGE`                  | Assistant message container                         | `messageId`                 | `data-message-id`                                                                          |
| `TID_CHAT_ASSISTANT_HISTORY_TRIGGER`          | Assistant message history fold trigger              | `historyStateKey`           | `data-history-state-key`, `data-history-open`, `data-history-has-content`                  |
| `TID_CHAT_ASSISTANT_HISTORY_CONTENT`          | Assistant message history fold content area         | `historyStateKey`           | `data-history-state-key`, `data-history-open`                                              |
| `TID_CHAT_TOOL_MESSAGE`                       | Tool message container                              | `messageId` or `toolCallId` | `data-tool-call-id`                                                                        |
| `TID_CHAT_TOOL_CALL_BLOCK`                    | Tool call block inside an assistant message         | `toolCallId`                | `data-tool-call-id`, `data-tool-name`, `data-status`                                       |
| `TID_CHAT_TIMELINE_MARKER` / `TID_V4_ROW`     | Timeline marker                                     | marker id / rowId           | `data-row-kind`, `data-marker-type`, `data-status`; compact additionally has `data-origin` |
| `TID_CHAT_COMPACT_MARKER`                     | Compact marker                                      | `inputId` or `operationId`  | `data-trigger`, `data-status`, `data-operation-id`, `data-input-id`                        |
| `TID_CHAT_CHANGE_SUMMARY_TOGGLE_FILES_BUTTON` | Undo/reapply button in the assistant change summary | `messageId`                 | `data-message-id`, button text                                                             |

### Compact marker minimal closed loop

A successful manual `/compact` is the conversation area's first posterior E2E case. Automated determination must satisfy all of:

- The UI layer first shows `TID_CHAT_COMPACT_MARKER` with `data-status="started"` and `data-trigger="manual"`.
- The same marker identity later updates to `data-status="completed"`. If an agent lifecycle event updates `operationId` from a local optimistic id to the real operation id, `data-input-id` must stay unchanged, and tests associate started and completed through `data-input-id`.
- Marker text may change with i18n and does not participate in locating; the current Chinese strings (meaning "Compacting context" and "Context automatically compacted") serve only as manual-review clues.
- The network layer must capture one logical compact attempt: the first physical provider request is `stream:true`; on stream success there is only the streaming leg, and on an eligible stream failure the same logical attempt may append a non-stream fallback leg. Every compact provider request must include the main session content and the `CRITICAL: Respond with TEXT ONLY` compaction instruction.
- The `session/compact` ACK cannot serve as the success basis; the success basis is the subsequent `context_compaction` timeline event / the `status="completed"` in the snapshot.

### Queue

| Suggested constant                  | Element                       | Dynamic suffix | Required attributes                             |
| ----------------------------------- | ----------------------------- | -------------- | ----------------------------------------------- |
| `TID_CHAT_QUEUE_PANEL`              | Queue panel                   | None           | `data-session-id`, `data-auto-drain`            |
| `TID_CHAT_QUEUE_ITEM`               | Queue item                    | `queueItemId`  | `data-queue-item-id`, `data-kind`, `data-index` |
| `TID_CHAT_QUEUE_ITEM_CONTENT`       | Queue item content            | `queueItemId`  | normalized text                                 |
| `TID_CHAT_QUEUE_SEND_NOW_BUTTON`    | Send-now button               | `queueItemId`  | `disabled`                                      |
| `TID_CHAT_QUEUE_EDIT_BUTTON`        | Edit queue item button        | `queueItemId`  | `disabled`                                      |
| `TID_CHAT_QUEUE_EDIT_INPUT`         | Queue item edit input box     | `queueItemId`  | value                                           |
| `TID_CHAT_QUEUE_EDIT_SAVE_BUTTON`   | Save queue item edit button   | `queueItemId`  | `disabled`                                      |
| `TID_CHAT_QUEUE_EDIT_CANCEL_BUTTON` | Cancel queue item edit button | `queueItemId`  | `disabled`                                      |
| `TID_CHAT_QUEUE_REMOVE_BUTTON`      | Delete queue item button      | `queueItemId`  | `disabled`                                      |
| `TID_CHAT_QUEUE_DRAG_HANDLE`        | Reorder drag handle           | `queueItemId`  | `aria-disabled`                                 |

### Message actions

| Suggested constant             | Element                          | Dynamic suffix  | Required attributes                                                             |
| ------------------------------ | -------------------------------- | --------------- | ------------------------------------------------------------------------------- |
| `TID_CHAT_MESSAGE_FORK_BUTTON` | Fork assistant button            | `messageId`     | `disabled` / `aria-disabled`                                                    |
| `TID_CHAT_MESSAGE_EDIT_BUTTON` | Edit user query button           | `messageId`     | `disabled` / `aria-disabled`                                                    |
| `TID_CHAT_MESSAGE_EDIT_INPUT`  | Edit input box                   | `messageId`     | value                                                                           |
| `TID_CHAT_MESSAGE_EDIT_SUBMIT` | Edit submit button               | `messageId`     | `disabled`                                                                      |
| `TID_CHAT_MESSAGE_EDIT_CANCEL` | Edit cancel button               | `messageId`     | `disabled`                                                                      |
| `TID_V4_HOOK_DETAILS_TRIGGER`  | Turn-end Hook details button     | `productTurnId` | `aria-label`, `aria-expanded`                                                   |
| `TID_V4_HOOK_DETAILS_CONTENT`  | This turn's Hook details Popover | `productTurnId` | event/tool, source and status text; must not contain commands or absolute paths |

A tool call is currently not an independent message but a structured block inside an assistant message. When verifying "a tool cannot be edited / forked", `TID_CHAT_TOOL_CALL_BLOCK` must be located and asserted to have no `TID_CHAT_MESSAGE_EDIT_BUTTON` or `TID_CHAT_MESSAGE_FORK_BUTTON` descendants inside that block. The assistant message itself may still show fork by the assistant rules, which is not equivalent to the tool block being forkable.

Current failing probe: `conversation-session-tool-actions.test.ts` has proven a tool part exists at the persistence layer, but the conversation page DOM does not render `TID_CHAT_TOOL_CALL_BLOCK`. This contract is therefore an acceptance target for later fixing the UI projection and cannot count as satisfied.

### Command feedback

By default, positive conversation E2E must assert that `TID_CHAT_ERROR_BANNER` does not exist. If a case's expectation is error recovery, a provider/network fault, a permission failure, or another negative path, the case document must explicitly state that an error banner is allowed to appear and assert the error banner's cause and recovery state. "An error banner appeared but things could still continue" cannot count as a positive case passing.

| Suggested constant      | Element                                                       | Dynamic suffix                                                          | Required attributes                                                   |
| ----------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `TID_CHAT_TOAST`        | Toast container                                               | reason code                                                             | `data-reason`, `data-severity`                                        |
| `TID_CHAT_ERROR_BANNER` | `ChatViewErrorBanner` / `ChatErrorBanner` error bar container | None; to distinguish error causes use `data-reason` / `data-error-code` | `data-reason`, `data-error-code`, `data-trace-id`, `data-dismissible` |
| `TID_CHAT_GOAL_STATE`   | Goal state projection                                         | session id                                                              | `data-goal-status`, `data-target-id`                                  |

### Session switching and configuration

| Suggested constant                      | Element                                | Dynamic suffix         | Required attributes                                       |
| --------------------------------------- | -------------------------------------- | ---------------------- | --------------------------------------------------------- |
| `TID_TASK_ITEM`                         | Session/task list item                 | `sessionId` / `taskId` | `data-session-id`, `data-active`, `data-state`            |
| `TID_CHAT_MODEL_SELECT_TRIGGER`         | Current session model selector         | None                   | `data-session-id`, `data-model-value`                     |
| `TID_CHAT_MODEL_SELECT_GROUP`           | Current session model provider group   | provider group key     | `data-model-provider-key`, `data-model-provider-selected` |
| `TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER` | Current session thought-depth selector | None                   | `data-session-id`, `data-thought-level`                   |

### Project sidebar (after the 2026-09 virtual project refactor)

The old workspace sidebar nodes (`workspace-item` / `workspace-list` / `workspace-close` /
`workspace-file-tree-button` / `conversation-new-task`) have been retired together with the Group view and directory nodes,
and the corresponding constants have been deleted from `test-ids.ts`. E2E locates projects through the project `<section>`'s `data-project-id` /
`data-project-name` (an old workspace first migrates into a same-named single-root project, with the project name = the directory basename);
see the helper in `packages/desktop/test/e2e/helpers/project-sidebar.ts`.

| Constant                                                   | Value                                                   | Purpose                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `TID_PROJECT_SECTION` / `TID_CONVERSATION_SECTION`         | `project-section` / `conversation-section`              | Project-area / task-area section containers (`data-slot="collapsible-trigger"` with aria-expanded)                                |
| `TID_VIRTUAL_PROJECT_ADD`                                  | `virtual-project-add`                                   | Project-area new-project button                                                                                                   |
| `TID_VIRTUAL_PROJECT_NEW_TASK`                             | `virtual-project-new-task`                              | Task-area global new-task button                                                                                                  |
| `TID_VIRTUAL_PROJECT_ROW`                                  | `virtual-project-row`                                   | Project row (the parent section carries `data-project-id` / `data-project-name`)                                                  |
| `TID_VIRTUAL_PROJECT_TOGGLE`                               | `virtual-project-toggle`                                | Project row expand trigger, with `aria-expanded` indicating whether the task list is expanded                                     |
| `TID_VIRTUAL_PROJECT_UNREAD`                               | `virtual-project-unread`                                | Collapsed-state unread indicator                                                                                                  |
| `TID_VIRTUAL_PROJECT_TASKS`                                | `virtual-project-tasks`                                 | Project row task-list container; inner task rows are still `TID_TASK_ITEM`                                                        |
| `TID_VIRTUAL_PROJECT_ACTIONS` / `TID_VIRTUAL_PROJECT_MENU` | `virtual-project-actions` / `virtual-project-menu`      | Hover action area and more-menu trigger (Radix trigger, needs a pointerdown gesture)                                              |
| `TID_VIRTUAL_PROJECT_FILES`                                | `virtual-project-files`                                 | Open the primary directory's file tree (a dropdown trigger with multiple roots)                                                   |
| `TID_VIRTUAL_PROJECT_CREATE_TASK`                          | `virtual-project-create-task`                           | Project row new task (cwd = primary directory)                                                                                    |
| `virtualProjectActionTestId(id, context)`                  | `virtual-project-<id>` / `virtual-project-context-<id>` | More-menu / context-menu action items: `edit`, `pin`, `delete`, `remove-entry`, `device-settings`, `create-task`, `files-<index>` |
| `TID_PROJECT_PINNED_TASKS`                                 | `project-pinned-tasks`                                  | Global pinned-task area                                                                                                           |
| `TID_REMOTE_PROJECT_HOST`                                  | `remote-project-host`                                   | Remote host group, with `data-host-id` as the host id; connect button icon `lucide-plug`                                          |

Note: `packages/ui/src/project-sidebar/*` currently still hardcodes these strings, with constants and implementation having the same values; switching components to the constants is a src-side wrap-up item.

## WDIO Page Object requirements

Conversation-area tests must not assemble CSS directly in specs. Add a conversation/session page object centrally encapsulating locating and assertions.

Example interface:

```ts
chat.sessionRoot(sessionId);
chat.queuePanel(sessionId);
chat.queueItems(sessionId);
chat.queueItem(queueItemId);
chat.queueSendNowButton(queueItemId);
chat.message(messageId);
chat.messageForkButton(messageId);
chat.messageEditButton(messageId);
chat.compactMarker(inputId);
chat.expectQueueOrder([queueItemIdA, queueItemIdB]);
chat.expectNoProtocolFrame({ method: "session/compact", inputId });
```

## Correction to the validation matrix

The validation matrix's UI layer must change to "assert with test ids and DOM attributes". Screenshots and recordings stay only in the Artifact layer and cannot serve as automated pass conditions.

Correct expression:

```text
UI:
  - [data-testid=chat-queue-panel] exists
  - data-auto-drain=false
  - The queue item count is 1
  - stop button disabled=true

Artifact:
  - Save final.png for manual review after failure
```

Incorrect expression:

```text
UI:
  - The screenshot looks like the queue is still there
```
