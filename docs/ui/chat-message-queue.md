# Chat Message Queue (current facts)

The only source of the chat line is every workspace CLI ♪ Runtime company queue, pass ♪ `ConversationSnapshot.queue` Projection to all clients. Renderer does not maintain accypted Queue, nor does it have two sets of product sequences for desktop render Queue and cell phone host Que.

## Status Link

```text
desktop / mobile input
  -> V4 command admission
  -> inputRouting: startNow | enqueue | guide | choice
  -> CLI runtime queue
  -> ProductProjection.queue
  -> snapshot/delta
  -> queue UI
```

Running, Normal `sendText` and `sendGoalCommand` By CLI The admission decides whether or not to join the team. The new input under help queue must take the user 's disposition options for the existing queue, and cannot be UI guessed to empty or retain.

## Operation

| User Actions | V4 command                                                     | Authoritative results                                                                      |
| ------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Delete       | `deleteQueueItem`                                              | program remove value item                                                                  |
| Edit         | `lockQueueItemEdit` → `editQueueItem` / `releaseQueueItemEdit` | Freezes in place during editing; Replace and unlock when submitting, unlock when cancelled |
| Send Now     | `sendQueuedNow`                                                | CLI Press stop barrier/Priority rule consumption                                           |
| Sort         | `reorderQueueItem`                                             | program                                                                                    |
| Autorun      | `setAutoDrain`                                                 | snapshot update auto-drain Status                                                          |

UI can be short for clicks pending/disabled Feedback, but not only local arrays. When refreshing, cutting, pane, desktop and cell phones are online, all should be used as a tool to create a new, more accessible, more accessible, online and online online. snapshot/delta Yes.

The "editor" of the first party desktop, Web and UI is reused at the bottom of the editor, while the queue item remains in place and is being edited by CLI Freeze. Full interaction, draft retention, disablement and lock release [Composer Edit State](composer-edit-mode.md).

```text
Click to edit (queueItem, sessionId, workspaceKey)
  -> composer busy (uploading/sending)? Yes: No command is sent, prompting to try again later
  -> lockQueueItemEdit(queueItemId, editorId), the target row displays pending
       ├─ reserved / locked / noop / failed -> does not enter the editing state, prompts the reason
       └─ accepted (and still the original session + workspaceKey)
            -> Temporarily save the current draft (stash), composer loads the original kind + text + AttachmentRef[] + model/mode/Plan configuration
                 ├─ Cancel -> releaseQueueItemEdit -> restore stash
                 ├─ Send -> editQueueItem(content, attachment, configuration, editorId) replace and unlock in place -> restore stash
                 └─ Item deleted/dismissed by other end -> invalid, sent as a normal new message
```

Freezing reservations `queueItemId`,`sourceCommandId` And position with the kind. Suspended automatically until the freezing item, with the following item remaining in order; Freezing items cannot be deleted, re-numbered or sent immediately, and the others are not affected. Lock only CLI Memory, release without timeout.

`workspaceKey = workspaceIdentity?.trim() || workspacePath`. Edit the session when the state binds the click with workspaceKey; ACK Switch Before Return task/workspace , do not write old payload into new coposer and immediately `releaseQueueItemEdit`.

Normal text and goal can be edited; display as `/goal ...`, kind remains unchanged at the time of submission. `compact` There continues to be no editing entrance. Annexes in original order, complete `AttachmentRef` Show as ready session-owned Chip, do not redo it when submitting upload/adopt; Edit the status to add attachments as usual. Queue item recording models, reasoning, Mode, Plan Load toolbar, after user changes `editQueueItem` Write it back in situ.

Queue only one item, click edit to enter the entire editing process, and the target line remains the same DOM: Showing locked pending, lock accepting, and then changing directly to "under-editing" positions, not returning to normal rows (relighting or displaying the operating buttons), not returning to a position, and not removing the line during editing. lock ACK and `editLock` Projection does not guarantee priority: ACK Show the local editing position of this end first and project later confirm it; Do not use a timer or fixed waiting. Composer only contains the text once after it has been accepted by lock; The height changes after loading occur only once. Short text, multiple rows and annexes follow the same order. Correspond E2E(B09g) Start before single click DOM/Sample by frame and verify that the draft desktop remains unchanged when the phone initiates the editing. No local object in pictures URL , and do not add thumbnail download protocols.

Edit state and stash keep renderer-local, do not write to review snapshot, relay or mine process; Other desktops or mobile phones only see authority `editLock` And can "disarm" manually.

`compact` Queue items only `/compact` command text, do not add maintenance command icons before text. It continues to distinguish between non-editing behaviour and ordinary messages through the "immediate execution" button.

`guide` is the leading semantic for an active turn, which does not provide editing, deletion or immediate dispatch as a normal queue item. Stop is only stopping the current execution; queue held/Continue by CLI The definition clearly indicates that. Goal Pause, Restore and queue dry also by CLI reducer/handler Uniform award.

## Current entrance

- Schema:`packages/shared/src/pixcode-protocol-v4/command.ts`,`snapshot.ts`
- CLI handlers:`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/queue.ts`
- UI:`packages/ui/src/v4/SessionPane.tsx`
