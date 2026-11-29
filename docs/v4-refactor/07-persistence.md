# V4 Endurance and cold recovery current specification

Update: 2026-07-15

The principles of sustainability of V4 are: the long-term reality of the life cycle of the transformation, Timeline anchor, session metadata and input; projection, topic event log, subscription, CommandInbox LRU And active runtime work can be rebuilt or process-in-process.

## SQLite Fact

CLI Session store located at `~/.pixcode/cli/db/db.sqlite`. The migration entrance is... `apps/pixcode-cli/packages/adapters/src/storage/session-store/migrations.ts` Current migration to `0018`:

| Migration                                       | Current role                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `0014_message_part_sequence`                    | Yes. message/part Create a stable order                                |
| `0015_message_part_sequence_backfill_and_guard` | Fix empty settings and ensure subsequent writing with trigger          |
| `0016_session_input_ledger`                     | Add a new dirable input lifecycle ledger                               |
| `0017_session_input_start_now_delivery`         | Will `startNow` Include input account                                  |
| `0018_session_input_failed_status`              | Distinguishing the terminal of failure to start running after accepted |

message/part Still use index column plus JSON Data' additive evolution. Read side tolerance compatibility when the selected anchor is missing; The structure that requires queries, uniqueness or binding matters to pass append-only Increase.

### Implementation boundaries for SQLite affairs

`SqliteSessionStore` Write one together while running `DatabaseSync` Connect. Matters are connected, not part of a session or Promise. fork, shared context import/transition, input program must be from `BEGIN` Present. `COMMIT` / `ROLLBACK` Consync call in progress, internal SQL Repository `await` Get out of the execution. External `SessionStorePort` Continue to return Promise; No additional queues, locks or retrys.

Failed matters only roll back to this writing. The other session created by the co-production, confirmed messages and updates of already existing sessions must be submitted independently and must not disappear as a result of fork failure; There can be no nesting between two things that start at once. `BEGIN`.

```text
fork BEGIN → write child/history → COMMIT or ROLLBACK
                                                ↓
Other sessions create/update/message → independent submission → process exit
                                                ↓
New process resumed from SQLite → correct session id with full history
```

The regression evidence includes failure fork staggered with independent writing, successful fork, shared access to other services, and opening a session once the independent process and desktop are restarted. This is a long-lasting border shared by a mobile user, desktop continuous.

## Transcript and timeline anchor

`MessageProjectionAnchor` Current saveable:

- `turnId`,`productTurnId`;
- `origin`;
- `sourceCommandId`;
- It's still possible fork's ordered/boundary The message ids are with goal baseary.

Timeline part to save visible marker with `sourceCommandId`. New writings must keep these anchors as far as possible; Declining by the only resolver when historical data fields are missing, prohibiting multiple UI/helper Write a set of inspirations.

%1 must be%2%2%2 child-local Reference. To empty local anchor that does not copy the parent message, save the original reference to program; Can not reread parent 's current status as fork-time when child is restored.

## Enter life cycle book

`session_input` Records:

```text
admitted
  |-- promoted -> associated with transcript user message atom
  |-- canceled -> User delete or cancel
  |-- discarded -> Restart/clear queue and other clear reasons
  `-- failed -> Accepted, but runtime failed to start
```

I'm sorry, Delever. `startNow | guide | queue`. id and `sourceCommandId` Alignment, payload to keep complete `ConversationInputIntent`, including attachments, submissionends and dissattch information.

This table is resolved "ACK The problem of the post-message crash leading to the disappearance of the input without a trace" does not mean CLI Automatically executes old input after restarting. Resume `admitted` Record to `discarded(session_resumed)`;`commands/query` You can return the defaulting fact clearly, and then the user will decide whether to re-submit.

## The truth is...

Do not create a durable Inbox table. settled LRU I don't think so. `commands/query` The results of the reconstruction are derived from the following durable sources:

1. transcript anchor;
2. timeline part;
3. child/session entry command fact;
4. Input ledger terminal.

Query must be pressed `(sessionId, commandId)` Precise hit. global `createSession` From Command id input/child The fact that you have the real session can not be guessed by only Title, workspace path or the recent creation time.

## Cold hydration

V4 Fold subscription compliance:

```text
persisted message/part + timeline + session input + session metadata
  -> transcript-hydration / cold-event-merge
  -> canonical SessionEvent
  -> ProductProjection
  -> snapshot + new logEpoch
```

Resume the text, reasing, tool, subagent, compact, goal, model/config, queue/input The finality of the facts is visible. History `pending/running` Tool or active work CLI Rebooting is disguised as still being implemented; hydration must be closed to history-only finality. The authoritative order of effect marker is still the new timeline part priority, and legacy control baseary is used only for runningtime history and should not repeat visible strips.

Event log used only for the current CLI There are boundaries within the process. logEpoch Change means the old base is invalid and the client must accept the new snapshot; You can't send database message directly to the renderer, bypassing the program, and you can't turn old. seq/revision I'm not sure what I'm talking about, but I'm not sure what I'm doing.

## Draft border with running state

- Pure draft session can be seen sessions-index However, without a transcript, it would not be resumed as a long-term conversation fact;
- Active runtime work, pending network review and subscription;
- Que visible input has digital ledger, but restarting does not automatically resume execution;
- This is a long-standing fact shared by the desktop continuous and mobile replayable, and the restoration frame is still generated by each of the different scenarios.
