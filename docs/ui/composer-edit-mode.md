# Composer Edit State: Reuse bottom input box to edit last message and queue messages

> ** Status**: 2026-10-30 achieved, this is the current reality.

## Objective

Edit Last real-user For message and edit queue messages read reset bottom master input box (`ConversationComposer`). The components, toolbars, sending buttons and shortcuts in the main input box remain as they are, with only two new items added:

1. Enter the **-editing bar at the top of the box** to indicate which message is being edited and to provide "Close".
2. This post is part of our special coverage Global Voices 2011.

Saves the current draft pending editing. (a) To resume the draft once it has been cancelled or submitted successfully; When submitting successfully, the toolbar retains the submitted model, reasoning and mode, see the "Exact Edition Toolbar Configuration".

No longer using history messages rows `ChatPromptEditor` Editor; `ChatPromptEditor` Still serves as the input core of the coposer.

## Access and scope

| Access.                              | Editable condition (sole source of fact)                                            | Submit Command  |
| ------------------------------------ | ----------------------------------------------------------------------------------- | --------------- |
| Last one. real-user Message 'editor' | `row.actions.canEdit === true`(CLI Projection                                       | `editUserQuery` |
| Queue the "editor" of the message    | Que item exists, kind. No. `compact`,`dispatch.state=queued`No, I don't. `editLock` | `editQueueItem` |

`guide`,`compact` The queue and earlier news in history still have no access to editing.

## Interface

```text
┌─ Timeline ───────────────────────────────────────┐
│                     ┌──────────────────────┐     │
│ │ Help me reconstruct xxx │ │ ← The original bubble remains unchanged and the editing entrance is hidden
│                     └──────────────────────┘     │
│ ✎ Editing below │ ← Placeholder reminder
├─ Queuing Panel ───────────────────────────────────────────
│ 1. Run the test [original operation button...] │
│ 2. Supplementary documentation ✎ Editing below │ ← The operation buttons in this row are replaced with placeholder prompts
├─ Input box ───────────────────────────────────────┤
│ ✎ Editing last message [Conversation + File Reset] [Cancel] │ ← Edit status bar
│ ┌──────────────────────────────────────────────┐ │
│ │ (Original input box, behavior remains unchanged) │ │
│ └──────────────────────────────────────────────┘ │
│ [Original Toolbar] [Original Send Button] │
└──────────────────────────────────────────────────┘
```

- ** Status bar** at the top of the input box, with light background `bg-surface` In the case of the sub-topics, the semantic colour of the language is followed; button, text, and editorial behaviour remain unchanged. On the left side of the story, "The last message is being edited" or "The queue is being edited". On the right side is "dialogue + file reset" (only when editing historical messages) and "cancelled".
- "Dialogue + File Reset" moved from a line editor to a status bar, meaning, usability and tooltip unchanged: restore the current round, reset the dialogue and send it (`editUserQuery.workspaceMode=rewind`) See [file-summary-safe-rewind.md](../file-summary-safe-rewind.md).
- **Send buttons, Enter and toolbars remain unchanged**. Edit only change the path to send: send to edit commands, not ordinary `inputRouting`(No entry, no direction, no suspension confirmation).
- When entering the editorial state, the status bar, attachment line and text are displayed within the same frame and the input box height changes only once; You can't start with a status bar, next frame, then load it in the body.
- Can not delete folder:%s: No such folder
- ** Placeholder prompt** Clickable, clicked on focus input box, not scrolled.
- **Full reuse of capabilities**: all capabilities of the editor are available in the editing mode - add/delete attachments (selection, drag, paste), long paste attachments, mention, prompt enhance, and models of toolbars, reasoning, Mode, Plan. When submitting, carry the current attachment and configuration of the coposer as usual. See " Content and Configuration" below.
- Colour, round angle, size, deep and shallow theme and i18n compliance [DESIGN.md](../../DESIGN.md); The case is in Chinese, locale.

## Status and time series

```text
                     Click edit(target)
   normal ─────────────────────────────────▶ editing(target, stash)
     ▲ 1. composer busy (uploading/sending) → reject and prompt │
     │ 2. Queue message: lockQueueItemEdit, continue only after accepted │
     │ 3. Completely save the current draft to stash │
     │ 4. Load the target content into composer and focus │
     │                                                 │
     │ Cancel ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤ Send queued message releaseQueueItemEdit; restore stash
     │                                                 │
     │ Send ──▶ Edit command ACK ─┬─ accepted/duplicate ───┤ Exit editing and restore stash (retain the submitted model/mode)
     │ ├─ blocked (file conflict)───┤ Open the existing conflict dialog box and stay in editing mode
     │ ├─ rejected/failed ──────┤ Keep editing status and current content, prompt to try again
     │ └─ The target is invalid ───────────┤ Enter invalid
     │                                                 │
     │ The projection display target is invalid ─────────────────────────────▶ invalid(target, stash)
     │The status bar is changed to invalid copy
     │ Send = normal new message (normal inputRouting)
     └─────────────── Cancel / Normal sending successfully: restore stash ───┘
```

It's not working. CLI Projection, no timer guess:

| Edit Target   | Expiry condition                                                                                                                | Status Text                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Last message. | It's time to grow. `actions.canEdit` Turned into false, like a Queue Run, creating a new one. real-user Message                 | This message is not the last one. Send it as a new one.               |
| Queue Message | Que item is no longer in line: has been upgraded to execute, deleted by the "Clean Queue & Send" or CLI Restart Back Queue Lost | Original Queue Message is no longer in the queue. Send as new message |
| Queue Message | `editLock` Not part of this editor (disabled by other ends)                                                                     | Edit has been disabled by other devices and sent as new message       |

## Draft suspense (edit scope)

Save the original draft with a stand-alone edit scope, without copying the original draft:

- Creates a new edit scope when entering the edit state `<sessionId>::composer-edit:<nonce>`), presets the target content: text, annexes, code content, web reference, pptx references, session references and toolbar configuration. Composer then cut to this scope. The original draft, attachment and chip are not rewrited, so it is stash.
- Only renderer memory exists for the draft of edit scope `composerDraftStore` Yes, Edit scope. No. localStorage), code decision / web election /pptx does not enter the scope cache.
- Edit status by workingspace + session in `useComposerEditStore`(RAM). Toggle the task and cut back, edit the state.
- Composer busy (annex uploading, sending services unsolved) does not enter editorial status, and hints wait.
- Page refreshing or application restarts with the result that the editing is lost, and the coposer returns to the original task scope, the original draft. The locks of the queues are closed by the "Lock Releases" below.
- Cancels, edits successfully, invalid normally sends successfully, exits the edit, coposer returns to the original scope. Could not close temporary folder:%s
- When returning to the original scope, the toolbar configuration remains the one before the edit, not press Session Photo re-initiation; Otherwise, the original draft will be covered by the initial note. mode/Plan. On this basis, you can switch to the submitted model and mode on this basis. See the "Exact Edition Toolbar Configuration".
- Submission and ACK (a) Settlement of existing dispatch services; The settlement is done by the scope captured at the time of submission, ACK Script before you go ahead and ask not to write in the new scope. Composer settles the edit scope before withdrawing from the editing. Clears attachments by non-senting rules when leaving edit scope.
- Queued in line. `lockQueueItemEdit` ACK Cut before returning. task/workspace: Do not enter editing and immediately `releaseQueueItemEdit`.
- lock ACK and `editLock` Projection does not guarantee priority. ACK On arrival, the initiating end displays the line as its own in local editing, with a projection confirmed and only seen; The middle is not allowed to go back to the normal line.

"Edit" has been asked to add another message to the edit: enter text that corresponds to the loading and switch the target directly (the queue message releases the old lock first); If you don't agree, you play first. `ConfirmDialog`, toggle when you confirm and discard the current editing. The original draft was always the one before the editorial.

## Content and Configuration

Load (to edit):

| Contents                              | Last message.                                                                                                                                          | Queue Message                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Text, prompt cons, session references | Load original canonical input; display as `/goal ...`                                                                                                  | Same Left                                                                                                                    |
| Annex                                 | Order. `AttachmentRef[]` Load as readychip                                                                                                             | Same Left                                                                                                                    |
| Models, reasoning, mode, Plan         | Configure when this message is submitted (in%2)userInput Projection of lines; Keeps the current configuration for the missing field of the old message | (a) The configuration that loads the Queue Item Record; Keeps the current configuration of the missing field of the old item |

The same rule applies to both entry points: edit a message, starting with the configuration that it was originally submitted, and the toolbar shows the configuration that will be implemented and the user can change it again. userInput It's okay. `modelSelection`/`mode`/`planEnabled` Canonical intent, all userInput Line Construct Point ()`TurnStarted`, queue/guide @smartic: #Drain pic.twitter.com/wxxx — Zeinobia (@smcm) November 9, 2014 `TurnStarted` or `TurnSteerDrained`, cold recovery from persistent messages `conversationInputIntent`, data migration is not required. The old messages before 2026-09-15 are not available and are processed as currently configured. Highspeed Single-wheel provider does not contain toolbars (in line with queue items) to the current configuration model.

No local file for sent media attachments. Read back by original serial number after editing (interface with the message line for first reading) and add thumbnails to the Galaxy preview; Video tape row target with the Pulsified Original Number, and the preview after the previous annex is deleted still reads the correct section.

Submitted:

- Edit the position to follow the same attachment line as normal: add a new attachment to the existing upload service (pre-advertise, paste the attachment) `AttachmentRef`, send the button when upload is not complete, as is the case for regular dispatch. Bring the current full attachment array on the file: original ref mixed with new ref, `[]` This means that it is empty.
- original ref taken over by session and not resubmitted upload/adopt; New ref with `sendText` The same way CLI Receive. When editing is cancelled, the newly uploaded but unsubmitted attachments are cleaned according to the existing rules of the ordinary draft discarding the attachments, which were not cleaned.
- Bring current coposer when submitting `modelSelection`,`mode`,`planEnabled`, Rules and `sendText` Same; Evidence of execution (in thousands of United States dollars)`modelExecution` They do not enter the queue, which is the same as normal ones.
- kind at submission must be consistent with the original target (goal keep goal), and if not, the hint does not.
- The toolbar configuration when you exit the edit state is shown in the following section.

### Exit edit toolbar configuration

| Contents                                       | Cancel                                  | Successfully submitted (two editors, regular dispatch under invalid) |
| ---------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------- |
| Text, Annexes, Chip                            | Restore original draft                  | Restore original draft                                               |
| Models (including reporting), Mode (execution) | Restore the value of the original draft | Retain the value for submission                                      |
| Plan                                           | Restore the value of the original draft | Restore the value of the original draft                              |

Reason: The user changes the model or permission to edit the state to be the choice of the next dialogue and to keep the selected configuration in line with the normal post-send; The next message after the submission cannot go back quietly to the old model. Plan It's a one-time working method, open when editing a message. Plan It doesn't mean it's gonna take place after. Plan, therefore Plan Go back to the original draft and follow as usual. Session It's... Plan Switch. Cancel indicates that this editing is abandoned and all is restored.

Achieved: exit from the same rendering of the edit, the original scope state is synthesized from the pre-entry model with the edit scope model, mode, and written in a normal draft disk; Do not change the toolbar after you quit, so that you do not have a frame that shows the old model and then jumps to the new model. Whether to keep only to see whether the submission is settled (`onSubmissionSettled`) without counting.

### Apply other queue messages after submitting

Edit for admission (in%2)ACK accepted/duplicate After that, if there are other queue messages in the queue, and there are models (which include reasing) or mode that are different from this submission, initiate the end bullet `ConfirmDialog` Ask if this should be applied together:

```text
Edit and submit ──▶ ACK accepted/duplicate ──▶ Exit the editing state (the toolbar retains the new model/mode)
                                          │
                     Get the candidate item in the current projection: dispatch.state=queued, no editLock, kind≠compact, not an item edited this time
                                          │
                     Is there a model or mode in the candidate that is different from the submission? ── No ──▶ No prompt
                                          │Yes
                                          ▼
          "You changed the execution permission to xx and the model to yy. Does this also apply to all queued messages?"
                 │                                         │
           Applies to queued messages This article only
                 │                                         │
   applyQueueItemsConfig { queueItemIds, modelSelection?, mode? } No command is issued
                 │
   CLI rewrites in place item by item (same path as editQueueItem, the text remains unchanged);
   Items that have been promoted, deleted, or locked are skipped; none of them have been changed to return to noop
```

- Only edit scene tips, which are usually sent without hints: the intent to change the toolbar before the normal dispatch is even more uncertain and there is no context for "Editing Which ".
- The text is only about the actual changes: the model is only about the model, the model is about the model, and the Mode is about the enforcement authority; Don't write a number.
- Only apply models (including resoning) and mode; No change. Plan Annex, text. The command only contains fields that are different from the fields that are submitted.
- Only initiates the tip, and only the projection changes for the queue items are observed at the other end. (b) The line continues to be in regular consumption during the opening of the bullet window, without suspension or locking; Dots "apply" recheck the candidate with a current projection and leave the queue without sending it.
- Yolo has been confirmed during the editing selection, and is not confirmed again here.
- Application failed (%1)rejected/failed) hints "applied to queue messages failed" and do not try again; The editing of this article is not affected.

Agreed changes:

| Command                 | Change                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editUserQuery`         | Add `mode`,`planEnabled`, with `modelSelection` Together. `sendText` Rules as Rerun Configuration                                                                                                                                                                                                                                                                                                                                                  |
| `editQueueItem`         | Add `attachments`,`conversationQuotes`,`modelSelection`,`mode`,`planEnabled`,`editorId`(See the following section); Core replaces these fields in situ. I'm not leaving. CAS See the next section.                                                                                                                                                                                                                                                 |
| `applyQueueItemsConfig` | New Command `{ queueItemIds, modelSelection?, mode? }`: the model/mode is recast in situ in a single order, with the text unchanged; Skip non-existent, non-existent `queued`,`compact`Yes. `editLock` the item(s); Skip Return Noop()`queue.itemMissing`). The one who threw it away when he changed the model. Highspeed Cards and provisional certificates (same as `editQueueItem`). I'm not leaving. CAS, for the same reason `editQueueItem` |

## Queue Message Freezing (Pilot)CLI (authority)

This article is in the middle of the edit queue. CLI .. (a) Normal consumption of the above-mentioned information; Run to this article and wait for the subsequent information in the same order.

```text
Queue: [A] [B] [C❄ editLock] [D]

The current round ends → promote A → promote B → the head of the team is C and there is editLock → stop automatic promotion (D waits)
                                       │
           ┌───────────────────────────┼───────────────────────────┐
     Cancel (initiator) Send (initiator) Other endpoints "cancel"
  releaseQueueItemEdit editQueueItem(C, content, editorId) releaseQueueItemEdit
           │ Replace and release the lock in place (same command) │
           └───────────────── Team leader C has no lock, automatic promotion continues ──────────┘
```

### Agreements

| Change                                                                                             | Annotations                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `queueItem.editLock?: { editorId, clientId, inputOrigin }`                                         | Enter the projection, all ends visible. `inputOrigin` A trusted injection by Host to display the Desktop / Cellular                                                                                                            |
| `lockQueueItemEdit { queueItemId, editorId }`                                                      | Only `dispatch.state=queued` And the unlocked items are successful. `reserved/promoting` Back `guard.queueItemReserved`, lock returned `guard.queueItemEditLocked`, no return                                                  |
| `releaseQueueItemEdit { queueItemId }`                                                             | (a) Callable at any time; No lock or entry does not exist returns noop                                                                                                                                                         |
| `editQueueItem { queueItemId, newText, attachments, modelSelection, mode, planEnabled, editorId }` | Replace text, attachments and configurations in place and release locks, and keep ID, location, source command and kind. It's not for the lock. `editorId` Back `guard.queueEditLockLost`; Entry does not exist to return noop |

`editQueueItem` No, I'm not. `COMMANDS_REQUIRING_BASE_REVISION` Medium, UI does not send `baseRevision`. Reason: Active review along control/queue The projection continues to grow. CAS The editor's submission will be miscalculated. `proto.staleRevision`, the editorial status cannot be withdrawn. Consistency protection is carried by the editor lock: when submitted `editorId` The lock must remain in place.

`editorId` Identify an instance of an editor: one for each window (Web, each tab) and save it on `sessionStorage`, refresh and change, different windows. `clientId` Existence localStorage, multiple windows of the same device are shared and therefore cannot be attributed to the lock alone.

Browser 'Replicate Tab' will add `sessionStorage` Copy it together. The two online tabs may be the same. `editorId`. For each page, hold the same Web Lock() name during the life cycle `navigator.locks`, name contains `editorId`: on startup by `ifAvailable` Application, application does not indicate that another online page is using the id, which is changed to a new id and returns `sessionStorage`. The lock follows the page unmounting automatically, so the refreshed page can still follow the original id and does not need timeout. Lock orders are not issued until identification is confirmed and the left-handed locks are not automatically released. Unsupported Web Locks Environment Replicating `sessionStorage` id. Desktop window is created independently by the main process and will not be copied `sessionStorage`.

### CLI Rule

- Automatically add one to the list: `head.editLock` absent.`sendQueuedNow` The equation path is not affected, but does not work on a locked item.
- Locked Items Rejected `sendQueuedNow`,`deleteQueueItem`,`reorderQueueItem`, return `guard.queueItemEditLocked`. Other items may be deleted, re-numbered and sent immediately, as usual.
- Suspend the "cleaning up and sending" in the queue confirmation will remove all confirmed entries, including the locks. Launch end into invalid.
- There's a lock on the team leader. `autoDrain=true` and session free, new input `inputRouting` Yes. `enqueue` Line up to the end, do not play for confirmation. `autoDrain=false` The processing is still confirmed on the current pause.
- Queue does not last: CLI Process exits back queues and locks disappear.

### Release of lock (no timeout)

| scene                                          | Release mode                                                                                                                                                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Startend Cancel                                | `releaseQueueItemEdit`                                                                                                                                                                                                                       |
| Launch Sender                                  | `editQueueItem` Replace content and release locks in the same command                                                                                                                                                                        |
| Start peer refreshing or restarting            | After receiving the projection again, we found `editLock.editorId` It's me, but there's no local editing. Now. `releaseQueueItemEdit`; Failed (%1)ACK Not accepted/noop Try again at the next projection update after the order is abnormal) |
| Launch window closed, cell phone disconnected. | (b) Lock retention; Other end rows display "Editing in another window or device" and "Disarming" and are manually deactivated by the user                                                                                                    |
| Other End Disarm                               | Launchend sees the lock disappearing in the projection, entering invalid                                                                                                                                                                     |

"The lock" means "the lock." `editorId` Same** and** locally edited version of the subparagraph. `editorId` The same, but not locally edited, is the legacy lock: when automatically releasing an ongoing or failed lock, the line displays the same lock as the lock held at other ends, "is editing other windows or devices" and "dismantling ", and the user can always disarm manually.

Locked memory status as a lock event: Locked memory first, withdrawn when the event failed; Unlocking (cancellation, undoing, editing submission, emptying queues) is the first time you write the unlocking or discarding event before removing the memory lock. The lock is still in the projection and memory when writing failed and can be retryed or deactivated.

When the other end removes the lock on the free-time team head, the item is automatically reruned and is immediately lifted and removed from the queue. The starter only uses the current projection to cause the failure: `editLockLost`, the combination of unlocking and lifting arrives directly as `queueItemRemoved`. The projection simply indicates that the item is no longer in line and does not distinguish between "upgraded " and "deleted" so that `queueItemRemoved` The text is neutral ("not in line") and cannot be written as "deleted": otherwise the user will repeat the message because it is missing.

## Multi-end

- Edits the state with stash only for starter, do not enter snapshot, relay or Main process.
- Only authoritative projections are seen at other ends: historical news editors are invisible to other ends; All you see in the queue is the news. `editLock`.
- Desktop and mobile phones `/remote` Shared `SessionPane` / `ConversationComposer` (a) The same set of logic, the status strip, the position and the locking behaviour; Desktop constinuous does not change the transfer syntax of the cell phone.

## Renderer Quote Life Cycle

Finish the transition from the history page to the draft, wait for the existing keep-warm It's over. It's old history. `ConversationSnapshot` And closed store must be retrievable. The recovery contract covers both snapshots that still belong to the store and snapshots that have been separated from the store, not only active store numbers, listening numbers or RSS Decision. This constraint only adjusts the renderer reference, without change CLI, agreement or durability.

- The full snapshot projectivation and long-term editing back to use a stand-alone word field. The validation continues to be updated with the projection; Operation Through Existing `snapshotRef` Read current projection, walk away ACK Still checking when it's launched workspace/session Identity. Preset edit scope and configure reader only to capture the required parameters, and do not keep the old commands back by sharing the domain or line case.
- Composer has the actual drag processor. Shell only holds current bindings `active/kind` Shows the state, stabilizes the entrance only to transmit the current processor; Replaces or unmounts only release the owner, and the old cleanup cannot empty the new binding.
- Long-term capacity and subscription callback captures only the necessary data. Angent colour capabilities do not capture the first registered subscriber for SessionPane Render, transfer distribution appCommands. Preheat waiting functions capture only acquired ref, availabled, provision and invalidationVersion, without the associated capture creation command callback.
- The working tree switch and branch in the front of the draft selects to return to capture only store action, workspacePath and workspaceIdentity; Do not capture Shell Ender shared environment to prevent old head in memo JSX Serial Shell echoes the link to the file.
- Not valid by emptied projection, forced remount, modified keep-warm or add a recovery timer to fulfil the contract.
- Toolbar memo extract first Hook/MCP Can not open message backgroundWorks, capture these display fields; Could not close temporary folder:%s It is also important to release the old version after keeping history up to date.
- Lexical undos what belongs to the current editor. Clear old before restoring the draft target when switching to another scope undo/redo; Same scope input, failed retest, Root promotion and untie project remain the original editing cycle. The text of the persistent draft and the text are restored and release is achieved without remounting the editor.
- Remote-controlled hook filters the synonymic state before calling React matter. Continuous events are compared by the last published state, and cannot be compared only with the last render status; Ignores the late results of original subscriptions and original round queries after disables/platform replaces.

```text
snapshot → independent projection verification → invalid/lock confirmation
Edit event → current snapshotRef + initiating identity → original command/ACK
Shell drag entry → current binding → Composer processor
Replace/Uninstall → Check binding owner → Release old processor
```

Re-entry SPR04/SPR05: Circulation with the workspace history and drafts, focus/slash Operating, double GC and stand-alone stack snapshots; There are also multiple, consecutive and different sessions in individual operational connections, with no stacking, no reconnection, no mandatory GC, final unified acceptance. The original failure is reflected in the increase in the number of snapshots returned with the drafts, while the number of crlosed store and Lexical Liechtensteiner remained stable. All checkpoints must be kept and no subsequent growth and idle comparisons should be discarded as a result of previous failures.

## Receiving scene

Case See [conversation-session-case-catalog.md](../conversation-session-case-catalog.md) It's... B09 Series (Class)B09–B09p, queuing messages to freeze editing and apply to other queue messages) and C07, D01, D12–D18, D21–D28(last message edits). Interactive changes are maintained first E2E; and re-introduce; Covers desktops, mobile phones, deep themes and Chinese and English.

## Code Entry

- Edit state module: `packages/ui/src/composer-edit-mode/`(store,`useComposerEditMode`,`ComposerEditBar`)
- Can not open message `packages/ui/src/v4/ConversationComposer.tsx`,`packages/ui/src/v4/SessionPane.tsx`
- Place and entrance: `packages/ui/src/v4/ConversationRowView.tsx`,`packages/ui/src/v4/ConversationQueuePanel.tsx`
- Agreements: `packages/shared/src/pixcode-protocol-v4/command.ts`,`snapshot.ts`
- CLI:`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/queue.ts`(Orders) `apps/pixcode-cli/packages/core/src/runtime/methods/steering.ts`(locks and editing in situ) `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/queue-auto-drain.ts`(Freezing of team leader paused)
