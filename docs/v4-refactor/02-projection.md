# Conversion Project Production

Updated date: 2026-10-29

Activity Long History Restoration: a permanent query is located on the parent session index run, actor read along the run index; This session only affects the scale of the results. The same child resumes the outcome non-final point update without triggering the complete table backup when the already key is deleted; The non-finalization does not count as success, and the real final replacement of the value follows. Only removes/reverts the key from the real identity, and the full seed can still recreate the index. Returns to independent check the actual Map iterative copying and the number of successful copies, including candidate rejections/ post-abnormal full state consistency, re-settlements and two reconnections.

Activity Incremental release of regression constraints: Full success count is compared to the available preview and published on the same subject. The valid status update of 101 ending Child is published even if it does not change the latest 100 previews `completedActivityCount`; The index is rolled back with the count when the candidacy is rejected or dropped. continuous/replayable The increment and the reconnection snapshot verify 100:101. Regular Bash backstage initiates, ends unaltered child identity collections, and does not recreate sub-agent projection; Real child block/disable is still updated. The 10,000-degree historical return is not related to the Bash event running through or writing full outcome index.

`ConversationProductProjection` Yes. CLI Face App/Web session reading model. Product syntax with [conversation-product-protocol.md](../conversation-product-protocol.md) Yes, wre schema by `packages/shared/src/pixcode-protocol-v4/` Whichever is applicable; This paper shows how the current code is generated from the runtime fact and restores the projection.

## Complete Child Identity Backwards

Regulation rewind by Core after submission of branch cut `removedMessageIds`, the content is merely a physical suffix of the branch of activity prior to the cut-off. Cold-recovered child validates the torrent while retaining all source messages of the child on the active branch; Source from the same candidate solver, including old `part.state.metadata` With live relation. Source only in CLI Result index does not add the Appwire field.

The full count cannot be deleted on the basis of " no visible rows". (a) Only the child whose origin has been withdrawn and is not retained is deleted at the time of return; The early source is still valid for the child reservation. Repeated references to the same child keep the source unrevoked, and indeed delete the live child that has no durable source. The absence of a list of sources for old events is based on explicit deletions to remove the corresponding Live identity, without assuming that the inactive history has been deleted. Source update, result, number of candidates submitted or rolled back on the same candidate as delta, with no step-by-step patches, and no waiting timers introduced.

Returning to cover both: retention of old lines of work successfully, new lines of work and rows of work child deletion, cross-references with identity, back-up, refusals and abnormal roll-backs, and continuous/replayable Incremental and reconnection is consistent with the calculation of cold seeds in the branch of activity.

## Authority link

```text
runtime SessionEvent / persisted transcript
  -> event-normalizer.ts unifies the canonical fact of live/cold
  -> ProductProjection reduces control/config/queue/rows and other product states
  -> ConversationTopicPublisher generates snapshot/delta, seq, logEpoch
  -> Host connection scope only does subscription ownership and frame forwarding
  -> ConversationProjectionStore atomic apply, does not reinterpret business events
  -> SessionPane rendered by rows with explicit availability
```

Current implementation portal:

- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/event-normalizer.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/product-projection.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/conversation-topic-publisher.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`
- `packages/ui/src/v4/conversationProjectionStore.ts`
- `packages/ui/src/v4/sessionDataLayer.ts`

## Projector Ownership Status

An A-section load of snapshot:

- `control`: case, stop state, active works, recent errors and API retry;
- `availability`: fork, compact, model/model switching, queue operation, goal operation available;
- `inputRouting`:`startNow | enqueue | guide | reject | choice`;
- `meta`,`config`,`usage`;
- `queue`,`pendingInteractions`,`pendingCommands`,`backgroundWorks`;
- `goal`,`plan`;
- `rows` with the window information.

UI can no longer extrapolate these fields from message arrays, last message, tool status or local task runtime. Ender only has draft, focus, scroll, layout and press `commandId` Associated temporary optimistic overlay.

## Five deltas

The incremental collection is closed:

```text
row.appended { row }
row.upserted { row }
row.removed  { fromRowId }
row.delta    { rowId, path, append }
state.updated { patch }
```

`state.updated` (a) Replace the whole of the key, and prohibit deep consolidation; `row.removed` From Assigned rowId Cut off. The structural changes that cannot be expressed by these five operations must be triggered. snapshot/resync, cannot add patches to the client.

Each user input, Timeline marker or child-session Keep the facts as far as possible. `sourceCommandId`. It's an order to be heavy. ACK After the loss `commands/query` And a common anchor point for the optimistic overlay.

## Live and cold restore

CLI The event log is a log within the process and is not a lasting fact of a re-launch. (b) Publicsher propulsion from live canonical events; CLI When restarting or first re-subscribing in cold format, `transcript-hydration.ts` It's a long one. message/part, timeline part, session input ledger and session metadata synthesis event, return the same normalizer/projection.

The current guarantee is therefore "the same lasting fact reverts to the end of the same product" and not "any history can be traced back". If live log only covers parts of transcript, gateway press footprint to check selection complete hydration/merge, off-site UI to render the information in the database.

## Commands the physical timing of actions

Yes, sir. `actions`(`canEdit` and `editDisposition`,`canRetry`,`canFork`,`canRewindFiles`♪ With a snapshot ♪ `availability` By `materializeCommandRowActions` Generate: After each live event has been contracted, the current snapshot + the current event delta (prospective) window calculates the change line by `row.upserted` It's all coming out together. `availability` Add a new article when changes `state.updated`, and synchronizes the current editable target used for the command layer. edit/retry/fork Target's side table is registered by reducer, not generated here. #Stract replay the same rule by event; No incident-by-incident materialization during the cold catch hydration period, only once at the end.

Exception: The event is an addition to the open stream and the result of this event is only `row.delta` Or empty, skipping materialization. There are three types of cases where the outcome of the engagement is empty: the preview of the document tool is saved; The file tool is outside the throttle window, but the cumulative content is empty with this delta; Tool input has been finalized into the original stream that is late after finalization. "Additional open stream" with publisher fast path on the same basis `establishedStreamingAppend(event) !== null`, i. e. running or prewarming, opened text/reasoning Rows delta and registered utility lines input delta. Such additions, if accompanied by other increments (e.g. removal) `apiRetry` It's... `state.updated`, subagent increment), normal.

- Equivalent reasons: Line actions read type, state, rotation, userInput It's... `origin`, rowId Order and existing `actions`, turnHeader It's... `fileChanges.state`,`control.activeWorks`(See only whether there is a command or any active work, for edit/retry) and messageId / entityId / edit target / turnHeader Four side tables; `availability` Read `control.phase`,`control.activeWorks`,`goal.status`,`queue` and `pendingInteractions`. Output Line `actions`,`availability` and update the current editable target. `row.delta` Only text fields are added, and the flowing paths are not written on these side tables, so the materialization results are empty and the editable target remains the same.
- Precedents: before events arrive accompanies `availability` Aligned with current status. Now three things will be assured: other live events will be visualized. One down at the end of the cold watch; Writer outside event(s)`seed*`,`setRuntimeInitialization`) does not change the above-mentioned input.
- Reason: Every token before was window-to-window-to-window-to-out event CLI Cost increases with historical linearity. The following figures are from the Node synthesizing playback (3 rows per round, temporary scripts are not in the library, only for quantitative reference), `ProductProjection.applyEvent` Process a text_delta: 3000 line 473 ms 16 ms, 8100 line 1319 ms 36 ms, 24000 line 4924 ms 166 ms. The remaining cost is basically immutable apply copy `rows.window`(approximately 21/39 / 152 ms) is a linear cost expressed in snapshot and is not covered by this rule.
- Constraints: Add only new generation `row.delta` - Reducer must not satisfy this finding if it is simultaneously rewritten for any of the above-mentioned entries; Outside of the event, the author of the input has to be physically modified. Otherwise actions with `availability` Will stop at the old value.
- The whole window is inherently: turnHeader, the first of this round required for the latest assistant and retry realUser It is being collected in the same scan; Line-by-line `nextRowActions` Quickly prove that the actions remain the same before you can start and do it. JSON Compare, output is fully consistent with original. Action Group for Each Line (`*_ACTION_GROUPS`) Defines only once, the fast-judgement is shared with the slow path, and the order of groups and keys is determined JSON key. Adding existing action key to write only by grouping constants; Adds an action to the object to calculate the switch and enters it by grouping position. Node synthesizes and replays line 10800, in progress, with the same process alternately measuring a single dimension approximately 4.6 ms 1.25 ms (absolute values vary with machine loads, approximately 3.7 times).
- Return:`apps/pixcode-cli/packages/bootstrap/tests/product-projection-streaming-actions.test.ts`. (a) An incident-by-incident determination of which events are not subject to physicalization in order to lock down the judgement; Also compares delta, snapshot and edit target with always-materialized reference projection to prevent output from returning. The reference's got a "porn alone." `row.delta` But you've changed your profile. `canEdit` Or the wheel of history. `canFork` The return of change; Runn Wheels `canRetry` And the current round `canFork`,`canRewindFiles` It's already closed, the reference is more discerned than the sentence, and this is locked in the call assertion.

## Atomic Event Matters

Completeness of Activity child/run Outcome and actor attributions are also included in the entry-by-record transactions; Actor belongs to a true-value service Map, reuses an existing mechanism. The total number of derived successes is used with the candidate to copy the target, accept it, refuse or exceptionally do not pollute the original value. Normal Workflow nodes, text and non-sub-agent streams update the full activity index without running through it; Life cycle changes and first-time inactor attribution are updated by the contribution of the individual identity before and after. The full Child torrent replacement can be recalculated in bulk. Returns must cover the number of hierarchies, repetitions/old events, same runbacks, actual weight eliminations, and index/water level/count consistency after candidate rejection and drop. This restriction applies to the joint projection of continuous and replayable.

Well, I'm sorry, I'm sorry. `applyEventAtomically`\_: Consistency on the projection, submitted only after passing (16 MiB frame ceiling); When rejecting, accept or accelerator, the current projection remains unchanged and the client can still recover from the last transferable snapshot.

- Top eight side tables (growth by line or by wheel: `rowIndexById`,`toolRowIdByCallId`,`messageIdByRowId`, `entityIdByRowId`,`editTargetByEntityId`,`turnHeaderRowIdByTurnId`,`productTurnIdByRuntimeTurnId`, `runtimeTurnIdByProductTurnId`) Do not copy: The candidate shares the current projection `TransactionalMap`, the first time each key is recorded in the service the state before writing, the time it is rejected or thrown wrong, the time it is accepted, the time it is dropped. The other three complete history tables share the same business. The remaining side tables are reproduced with the standard; of which hook call, subagent line index, compact/goal Marking and diagnostic arrays have also grown with history, but are usually very small and are reproduced as a whole.
- Rolling back must restore an iterative order: `rowIdForMessageId` , and then you can get the first match in the order in which you insert. New keys and rewriting existing keys do not change the order, and the record is cancelled; Keys that were already in the service before the first deletion (or `clear`, restore the whole table on rollback while restoring the complete contents of the transaction at the beginning. Such deletions occur only in a small number of events, such as rewind, at the same cost as the original copy.
- No variable: these eleven fields are always `TransactionalMap`. Batch Relay Period `rowIndexById` A normal Map with anaccumulator, to be replaced by at the end of the playback `TransactionalMap`; generated directly when rewinding index `TransactionalMap`. In the event of a normal Map, the atomic event is copied in the same way (slower), without sharing a table that cannot roll back.
- At the end of the period, submit or roll each table individually: when a table is thrown back, the rest of the table is rolled back as usual, all matters are closed (roll back to business and resume content) and every event that follows will not fail because of residual matters. The wrong table may have recovered only part of it, and the error (with the original error of contract or accept) was unified to `AggregateError` Throws, which is handled by the caller by a projection failure.
- Constraints: Large side tables can only be passed `set` / `delete` / `clear` Rewriting; The value object can only be replaced as a whole and cannot be modified in situ (same as the original light copy). When adding a table of sides to share, use `TransactionalMap` Yes. `cloneProjection` , and add a list of shared tables for the regression test. `accept` Only snapshots and deltas can be read, and no search methods can be called: it is executed by sharing a large side table with a candidate. The current snapshot is still old and the reading projection is a mixed state, which can be miscalculated, either eventually accepted or rejected.
- Reason: Each atomic event previously duplicated one copy of each of all side tables, and a tool event of about 1.7 ms spent on reproduction, increasing linearly with history.
- Return:`apps/pixcode-cli/packages/bootstrap/tests/product-projection-atomic-transaction.test.ts` Rejects each event sequentially, leaves accept to error, injects anomalies after the profile has been completed, makes the first shared table rolls backwards and throws errors after asserting that all fields of the projection (with Map / Set order) remain unchanged, then accepts and is directly associated with the projection `applyEvent` Comparison; After every step, it's assumed that 11 fields are... `TransactionalMap` And there are no residual services; Another group used the example of cold recovery in the first two rounds, followed by the same examination of the remaining incidents. `tests/transactional-map.test.ts` Overwrites the roll-back and submission of new, rewrite, delete re-joining, empty, etc., and closes the transaction after the slip-back has been dropped.

2026-11-18 Return of the historical affairs of the event: 10,000 Child, 10,000 Run, 5,000 Actor seeds, 1,000 consecutive nodes of events and subsequent recovery, and three complete historical indices of the event, and of the heavy weight and settlement; Rejects three types of abnormal rollback, all projection fields are the same as the original values. Real publisher continuous/replayable Text and tool streams are also not iterative or complete Child outcome; Changes in the relevant authority do not rewrite the same result, and the legal child life cycle continues to update the identity check. CLI Target 319/319, full cold restoration operating alone 125/125, adopted; The first round of six times with temporary plugin directory clean-up failed for parallel build, without adjusting the timeout. macOS Desktop 3 spec, 6 case passed, evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261118-131803-202`, to cover the activity and to resume the real reboot. This is proof of the number of visits and functional regressions, which do not represent a real-to-end delay or current round Windows/Cell phones are live.

## Session lock and row qualification

Fork is two-tiered with file revocation: line qualification is in line `actions`, session lock in `availability`. UI display entrance, CLI The verification order takes both of them.

| Actions   | Line qualification (%)`actions`)                                                     | Session Lock `availability`)                                                                                           |
| --------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| fork      | `canFork`: On the wheel `completedSuccess` Final part of the current cycle messageId | `fork`\_Other Organiser `compactOperationLock`                                                                         |
| File Undo | `canRewindFiles`: turnHeader No running, `fileChanges.state === "active"`            | `rewindFiles`\_Other Organiser `compactOperationLock`; When active work or sending information `fileRewindUnavailable` |

- Reason: The session locks are flipped at the beginning/end of each round, at the beginning/end of the compact. When the locks are written on the line, every flip is sent to every history line. `row.upserted`. Node synthesizing re-playing (2,700 rounds / 8100 rows, with document changes per round) about 2700 rounds start/end, compact start/end about 5,400 rounds, about 3.8 MB, single times CLI Approximates 150-330 ms and exceeds the subscription buffer limit (500 ops/ 1MB) and degrades to snapshot re-deal and client re-raised history. Lock to `availability` Only one more at a time. `state.updated`.
- `edit`/`retry` Do not open: at the same time, each of them will have at most one act true, and the flip will not be magnified.
- `availability` Only from prospective during materialization, reducer doesn't write it. The same event can be rewrited by multiple reducer patches `control` and `pendingInteractions`(e.g. cancelled with pending requests for authority) `TurnComplete`); If each check is based on the state before the event, the last one written will read the other half of the old value.
- Compatibility: `availability.rewindFiles` Optional in schema. Old CLI Do not issue and the client handles it as allowed; Old CLI It's... `canRewindFiles` Already contains the session lock, the result remains the same. New CLI When matching an old client, the old client only looks at line eligibility, locking it during the time The entrance may be spotable, and the command will be given by CLI Reject `guard.actionUnavailable`).
- Return:`apps/pixcode-cli/packages/bootstrap/tests/product-projection-session-locks.test.ts`.

## Subscriptions to delivery borders

- Use desktop `desktop-continuous`: Retain the online stream `row.delta`;
- Mobile remote usage `web-remote-replayable`: Dependency snapshot/gap Resume, filter the middle delta that cannot be reset;
- Profile can change the meso frames, not change the final or final phase;
- Every one connection/subscription Independent defence ownership, seq, logEpoch (a) With the recovery of generations;
- Host, desktop Main and relay do not save prevention and do not create a second reducer.

## Long Session Window

Schema has defined therows window to read semantics in the old line range. The client must be based on the window provided by snapshot, and it cannot be assumed that each snapshot always contains the full history. Current UI completes the super-long history `loadOlder` Interaction remains a capacity to be filled; This is a clear limit before you land, not a reason to be filled by a client scan of legacy message.

Approval of the cost limits for the conversion (2026-11-19): pendingInteractions The change only triggers the child materialization when the child is waiting for a change in the identity pool, using the same dependency calibre as the Bashir block. (a) The main agent approves the application/releases the full Child outcome index; The same child approvals only update their summaries on the first entry waiting and last release, and both files return.
