# V4 Cross-Device Authoritative Input Queue

## Conclusion

The old dual-queue semantics of "desktop renderer-local queue + mobile host runtime command queue" have exited V4.
All submitted busy/running inputs from desktop and mobile enter the same CLI/runtime `CommandInbox` directly, with FIFO order following
the CLI's serialized admission order. The host's owner/lease only routes; it no longer owns a second accepted input queue.

```text
Desktop continuous command ─┐
                            ├─> owner route -> CLI serialized admission -> one FIFO
Mobile replayable command ──┘                                      |
                                                                    ├─ queue
                                                                    ├─ guided row
                                                                    ├─ transcript
                                                                    └─ rejected/failed/discarded
```

Final invariant: before the UI clears a submitted payload, the authoritative layer must already have recorded its unique destination; there must be no case of "the UI has cleared it, but the CLI
has no queue/guided row/transcript/explicit terminal result".

## Connection and routing boundaries

- Desktop (including SSH/WSL/Docker windows) is trust-marked by the host as `desktop-continuous`.
- Mobile `/remote` / Web remote is trust-marked as `web-remote-replayable`.
- `clientMode` is injected by the attachment and cannot be forged by a UI command.
- Mobile V4 bypasses the host runtime command queue of `IPixCodeTaskService.enqueueTaskCommand`.
- A remote workspace, bot/proxy, or cross-host fallback still routes the command to the correct CLI through owner/lease/stale-run.
- The remote chain runs through `workspaceIdentity` and `remoteSessionId`; the identity key must not use `workspacePath` alone.
- Each desktop window has only one Window Host and one realtime `hostId`; local/remote commands are routed inside the Host by
  `workspaceKey + taskId`, and `remoteSessionId` only selects the source within the window; it cannot substitute for workspace identity.

## ConversationInputIntent

Every admitted input is self-contained and field-conserved along queue/runtime/transcript:

- The original `sourceCommandId` and a stable `queueItemId`.
- `clientId`, kind, original text, attachments.
- Delivery requested/admitted and fallback reason.
- CLI admission order and queue position.
- Steer and dispatch status.

QueueItem, drain/guided event, user row, and message anchor use the same original `sourceCommandId`. Promotion,
edit, or send-now cannot switch it to the operating command's id.

When persisting, both the message metadata and the session-input ledger write the complete `conversationInputIntent`; the message anchor
also writes the same `sourceCommandId` for the deduplication index. The old `metadata.inputIntent` is compatibility-read only and is not the authoritative format for new writes.

When guide is not applicable, attachments are present, compact/verifier is busy, or the runtime steer rejects, the complete intent falls back to the ordinary
queue. Empty, over-limit, or runtime-reject returns an explicit `rejected/failed`, and the UI retains the text and attachments.

## Queue operations

`editQueueItem` updates in place, preserving the item ID, source command, original position, kind, client, and admission order;
it changes only the text, attachments, and model/mode/Plan configuration explicitly submitted by the user, and releases the edit lock. During editing, the item is frozen by `lockQueueItemEdit` (the `editLock` enters the projection),
visible on both mobile and desktop, and can be manually `releaseQueueItemEdit`; see [Composer edit mode](ui/composer-edit-mode.md). Reorder/delete also modify the same authoritative queue through CLI commands.

`sendQueuedNow` does not delete first and send afterwards:

```text
reserve(item)
  -> stop barrier
  -> start/promote(item)
  -> remove(item) only after start succeeds

timeout/failure -> release reservation -> original item retained in place, with original fields
```

Continuous clicks on the same item or multi-device contention have only one reservation owner.
The reservation lives in the shared CLI runtime; `reserved/promoting` is projected through the event stream to all desktop/mobile
subscribers, and pauses ordinary drain. Promotion reads the complete QueueItem, reusing the original `sourceCommandId` and attachments;
only after start succeeds is it removed under the same reservationId. That remove uses the `promoted` reason, only taking it off the queue without marking
the durable ledger cancelled; after the user message is atomically committed, `SessionInputPromoted` unpins it, and a crash before commit
recovers it as explicit discarded.

## ACK, query, and UI reconciliation

The UI builds a 24-hour pending-command registry: ordinary text/goal saves a resendable payload; sensitive interactions save only
a digest. The appearance of a QueueItem/guided projection proves the authoritative layer has received it, and the corresponding registry record is deleted immediately; that registry
is not a second queue across runtimes.

When an ACK is lost or on reconnect, `commands/query` is called, with at most 64 `{sessionId, commandId}` per call. The CLI query order is fixed as:

```text
memory LRU
  -> transcript/message anchor sourceCommandId
  -> timeline marker sourceCommandId
  -> fork child metadata sourceCommandId
  -> discarded input ledger
  -> unknown
```

Queries and execution for the same key are single-flight; a query must not return `unknown` in the window where execution has started but the result has not yet been written back, inducing duplicate side effects.
sendText/sendGoal/createSession.firstInput first save the complete `conversationInputIntent` and pin it before the handler;
a promotion event first invalidates the old transcript query seed and then unpins, so even if 512 ACK churns subsequently occur, a source lookup can only
see the transcript or explicit discarded, and cannot degrade to unknown.

## Recovery and process boundaries

The queue guarantees reliability only within the current CLI process, covering UI rebuilds, mobile network disconnects, and attachment reconnects, but does not promise
continued execution after a CLI restart. On CLI restart, admitted inputs that have not yet entered the transcript/explicit terminal state are written to the discarded ledger;
`commands/query` returns the failure reason `fault.command.inputDiscardedOnRestart` and the persistent `delivery`.

If the task has not yet resumed, the first `commands/query` also closes out the admitted ledger left by the previous CLI process as
discarded, so there is no race of "first unknown, only discarded after subscribing". Successful side effects without a user message, such as timeline/child, write `v4/command_fact`, and a restart query still returns the original ACK/result.

`queue/guide` belongs to the old runtime, and the client silently clears its accounts; only a `startNow` or `unknown` that has not entered the transcript
shows a "confirm resend" entry, and never auto-replays. Ordinary mobile disconnects are still recovered to the authoritative
queue by the current runtime's replayable snapshot; relay, desktop main, and host must not bypass this product boundary through a private persistent queue.

### 2026-09 virtual project directory navigation

The mobile home reuses ProjectSidebar, reading the Host project row set through the current base attachment; the mobile shell owns only home/chat and browser back state. `workspace-bridge-open.project` is a strict projectId/hostId intent, handed by main to the window Host's ProjectService to prepare the execution directory. It allows creating or reusing a directory logical scope on an already-online physical Source, and does not allow implicitly creating a new physical connection, Host, or Agent. Before and after preparation it checks membership identity, the project entry, and the physical connection object; main retains only the current navigation's RPC promise, retries under the same bridge identity do not reallocate a directory, and cancellation/window close/subsequent navigation invalidates late results.

After the Host returns a trusted workspaceIdentity, remoteSessionId, and cwd, the mobile replayable bridge is established along the original shared-host attachment. Project/provider/initial input are passed only in the Web Root handoff; main stores no drafts or task business state. The single-queue rules for desktop direct continuous, mobile snapshot/gap recovery, owner/lease, and the CLI CommandInbox remain unchanged.
