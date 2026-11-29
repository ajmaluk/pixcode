# Subscriptions and Restores: Connect Level Resonc is the only restore path

> Current facts (V4 wire v3): Refresh, gap, slow-subscriber spill, relay reconnect, reconstruction and reconstruction CLI Quite the same as the rest of you, runtime restart connection-scoped Restore. Active subscription gap/fault Come on. same-sub resync; Just... attachment/runtime Intergenerational reconstruction. fresh-subscribe. Restore unchanged `continuous` / mobile `replayable` Boundary.

## 1. Subscription life cycle

Client cannot select the profile. Most injection from a credible context `connectionId/clientMode/profile`, and only return frame to the port with subscription.

```text
client                  connection facade               CLI publisher
  │ hello(v2, connectionId, trusted clientMode)              │
  │ clientHello(clientId, version, telemetry kind)            │
  │ subscribe(topic, base?) ─►│                                │
  │                            │ inject connection/profile ───►│
  │◄─ SubscribeAck{subId,mode,logEpoch} ───────────────────────│
  │ (After ACK response is written) │
  │◄════════ initial/online TopicWireFrame(subId) only ═══════│
  │                                                            │
  │ gap / fragment loss ── v4/conversation/resync{subId,base} ►│
  │ (Same connection as single-flight) │
  │◄───────────── resume; if gap occurs again, forceSnapshot ──────────│
  │                                                            │
  │ attachment close          │ unsubscribeAll(connectionId) ─►│
```

Service-level award:

- `base.logEpoch` With Current CLI epoch same, and `base.seq` Still in the window: `mode="resume"` From `(base.seq, now]` Continue.
- No base, epoch different, base exceeding reserved window or client requirements `forceSnapshot`:`mode="snapshot"`.
- The same `(connectionId, topic)` Resubscribe only to replace the old connection; Another connection with topic subscription is not affected.
- Active Subscriptions `v4/conversation/resync` The current profile must be accurately hit `subscriptionId` Keep the same. subId/profile/topic; The client cannot select topic, connection or decryption profile using resonc. valid base rescission from the subscriber 's client water level, not using publicsher `sentSeq` Replace.

Subscribe response only small ACK, cannot embed logical snapshot, cannot return `frames[]`(The whole array may still exceed 1 MiB. ACK After writing, initial snapshot/resume It's normal. owned-port Fire notification; Client complete assembly maintains old store or loating status.

`SubscribeAck.logEpoch` Proves only that this subscription admission and service-level decision,** does not create the resume base** in vacuum. If the client does hold a consistent profile before requesting, and ACK=`resume` And confirm that, with epoch, the proven old base could continue to be used; ACK=`snapshot` . The old base is invalidated immediately until a complete atom is available. No existing base review, sessions-index, workspace-config We have to wait until we finish logical snapshot, assembly, schema/checksum Only create after checking apply `{logEpoch,seq}`. If initial before fault/overflow, the client must have `base:null + forceSnapshot:true` Restore (or fresh snapshot subscribbe); Prohibited ACK epoch spell `{epoch,0}`. Especially. sessions-index The cold sawd not enter delta log, forge seq = 0, may get a legal empty resume, but permanently miss the cold session baseline. When no valid base delta is applied; Full owned snapshot (including online overflow snapshot) can still be created base.

### 1.1 ACK After Physical Watch and Public Access (04B)

Three types of subscribe sessions-index, workspace-config The public is all state. `{ ack }`. CLI publicsher create a non-destructive supply, Gateway encode this logical non-section watch, server press request id to save `{messages, commit}` One-time post-response outbox. NDJSON Conneaction executes each request mechanically:

```text
publisher reserve R(frame, stable logicalFrameId, deliveryKind)
                         │
gateway encode R -> { ack, physical notifications[0..k], commit }
                         │
                         ├─ response.result = { ack }
                         └─ requestId outbox = { messages[0..k], commit }

connection: take(requestId)
  -> write(response line)
  -> write every physical notification in order
  -> commit R only after every line entered this connection-owned write queue
```

Encoding failed, sync enqueue dropped wrong, or connection closed in the middle of the watch admission; Next time we must return to the same `logicalFrameId` Same as the logical center. Node `Writable.write()` Normal return (including `false` Back-pressure signal) indicates that the line has been taken over by the current connection, and can be used at this time; If you walk away later, EPIPE/close, the connection epoch ends as a whole, old subscription/outbox Do not migrate to the new conduit, the client must resubscribe on the new attachment. Reservation enters the next buffer and cannot be eaten by the current committee; Unsubscribe/ reset for obsolete submission, late committee back false; But the new imital encode is ACK When an admission failed before, replacement must rollback to the old subscription/mapping/flush State, the old client can't stop. No initial frame outbox is empty, only write resonese. Online frame uses the same value encode emit-all commit pipe.

Each reservation must be conferred by public authority `deliveryKind`, encoder writes it as it is in every pysical nonification: subscribe admission `initial` normal flush (including publicsher autonomous) buffer-overflow ♪ I'm so sorry ♪ `online`Shower `v4/conversation/resync` Generate `recovery`. All fragments for the same logical rame must be carried with the same value, assembler against inconsistent failed. UI Prohibits calling under "just called" subscribe/resync", Promise conversion or type of guessing of the array position of the frame received; Late online non-complicate can't consume the label.

Most facade, UI transport and task-index Syncer's in. ACK Pending before entry into force are physical wires, up to 1,024 frames, 32 MiB transport bytes. An urbanship determines that it has to be before it is assembly; foreign `subscriptionId` No consumption of assembly RAM. Suspended spills must be emptied in bulk and visible failed/marked `fault.subscription.initialFrameStagingOverflow`, is forbidden only the oldest part. Stamped, unsubscribe and close clears the status, assembly and time-out references.

### 1.2 same-sub Resync and reservation

`v4/conversation/resync` The public parameters/results are fixed to:

```ts
interface ConversationResyncParams {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean;
}
interface ConversationResyncResult {
  ack: SubscribeAck; // subscriptionId remains unchanged
}
```

Server with subscribe post-response Outbox: write first `{ack}` Backsonse, complete hysical compliance watch, all in. connection-owned Queue comes after me. Resync admission immediately subsupendes the old supply; The late arrival of the old reservation committee must return `false`. The authoritative event that entered after the old reservation is still new. snapshot/replay Overwrite, cannot be lost by supersede.

`base` Match epoch, reserved window, not required `forceSnapshot` Timeback `mode="resume"` From `(base.seq,currentSeq]` Recreate; Other cases `mode="snapshot"`. The other topic with the same connection, and the other conneaction with topic are not affected.

## 2. Client specifications

Client first restores the philifical profile of Wire v3 as a logical topic frame and retains the authority of the envelope `deliveryKind`; Only atoms are applied if the total number of envelopes, types, lengths, fragments and checksums are passed. The missing film, repeated conflict, checksum inconsistent or assembly excessive cannot be partially modified.

Assembly executes every subscription before `logicalFrameOrdinal` Single-tone gates: less than completed/ fault/timed-out The wire of the Ordinal silently abandoned; Same ordinal only `logicalFrameId` # Duplicate film, id must be produced # `proto.frameAssemblyOrdinalConflict`; Higher ordinal can subsede the current remains, but consumer must keep ordinal tombstone until unsubscribe cleans up for the same fault execution.

```ts
function onLogicalFrame(store, frame, deliveryKind) {
  if (frame.subscriptionId !== store.subscriptionId) return; // old generation

  if (frame.payload.kind === "snapshot") {
    store.replaceAll(frame.payload.snapshot); // Overall replacement
    store.logEpoch = frame.payload.snapshot.logEpoch;
    store.seq = frame.toSeq;
    store.hasAppliedBase = true;
    // The online overflow snapshot is the authoritative full volume and can be used to create a base, but it cannot pretend to be a recovery or closing flight.
    if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
    return;
  }

  if (frame.toSeq <= store.seq) {
    // aligned `(N,N]` or recovery that has been overwritten by an updated snapshot is still a valid logical frame.
    if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
    return; // Late/duplicate, no change to projection
  }

  if (deliveryKind === "online" && store.recoveryFlight) {
    //The residual online after recovery has been applied is handed over to the successor after ACK; the previous online
    // Has been covered by the authoritative interval of this recovery. Neither can consume the current recovery flight.
    if (store.recoveryFlight.validFrameSeen) markSuccessorRecoveryNeeded(store);
    return;
  }

  if (frame.fromSeq !== store.seq) {
    requestResyncOnce(store, {
      base: { logEpoch: store.logEpoch, seq: store.seq },
      forceSnapshot: store.lastSubscribeMode === "resume",
    });
    return;
  }

  applyDeltasAtomically(store, frame.payload.deltas);
  store.seq = frame.toSeq;
  store.hasAppliedBase = true;
  if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
}
```

Closure rules:

1. Snapshot is forever replaced as a whole, never merge.
2. `toSeq <= localSeq` Never repeat changes to regulation or create additional resubscribe; If it is complete and valid, it is still necessary to mark the delivery of the flight.
3. The first Gap created only one inbound resonc; Yes. `deliveryKind="recovery"` , and then follow-up on the full validation and acceptance of the gap/fault Reuse the same flight, not in RPC ACK Clear early on arrival.
4. Just... `deliveryKind="recovery"` It's... `resume` Once again, frame broke up before the same flight was upgraded and sent again. `forceSnapshot=true`; Status must cross-synchronous ACK Activation survives and prohibits unlimited resume circulation.
5. snapshot/resume The old store continues to be readable during the logical frame; Assembly completes and validates a one-time replacement/apply.
6. `base` (a) Dies with a projection: not only seq should be retained when a missing memory projection is refreshed; subscribe ACK Nor can you create a base alone. Just... initial/recovery/online After the atomic apply epoch/seq It's only possible to continue.
7. Once it's in, it's in the first place, it's in the first place. same-sub Recover, we have to clear. `awaitingInitial`; Next recovery lap priority upgrades to the recovery rule and cannot be missed.
8. resync ACK Not back done. ACK If 30s does not even have a complete logarithmic frame (zero) wire/Whole lot of lost also), normal resume tries to upgrade once; UI's force tries to be clear again. ERROR, task-index Only malfunctions fresh-subscribe It doesn't affect sibling.
9. After full validation and acceptance (mark seen), ACK non-duplicate before submission frame/gap, may not be swallowed by the old flight; ACK Open normal accessor resonc immediately after the old flight.
10. `markRecoveryFrameSeen` Only labeling authority complete arrival; It's with ACK Both conditions are met before closing. aligned `(N,N]` Or if you have been updated to cover snapshot, recover this without changing the program, you must also mark to avoid zero changes returning to permanent suspense.
11. **Fault of certainty without taking the transient steps. ** The default promotion for rule 3/4/8 is transient (discard film, timeout, check and check not to match, re-input might be fine). `proto.frameAssemblyInvalidPayload` No: byte is over. length/checksum/UTF-8/JSON Four levels, denied that the client could not read what was sent to the end**, and `resume` The file will only throw the same delta again. So this type of fault is sent directly once. `forceSnapshot=true`(The only means by which different bytes may be produced — snapshots are regenerated and may no longer be available), ** Skip resume \*\*; Stop handing, final writing when mandatory snapshot is still rejected by content `fault.subscription.contentRejected` And not... `recoveryFailed` and sessions-index Do not list, avoid subscriptions (that is a cycle of certainty failures that never ceases: clear projection resubscribe and then rejected). Self-healing path is still in place: runtime change, fresh connect, user re-subscribe. Deciding Functions and Two Codes See `packages/shared/src/pixcode-protocol-v4/wire-fault.ts`; The rest of the rest of the rest of the rest is still being processed in a transient way -- it's worse than a single useless re-test that miscalculation of the transient would have allowed the otherwise self-rehabilitated gap to remain in place.

The cost of doing so (2026-09-21, sess_4142de31) is two more keys to a tool card load, three more frames burned on the same element of the ladder, and the user "reconnected" manually twice and three more frames per time, without opening the session. See you at the bottom of the decorative charge. protocol-spec § 4.4.5 (display does not have a door on the envelope). There is no backup for the slant between the field and the unknown line type, and this rule can only be used to park subscriptions there; The real backup is the line-by-line downgrading of rule 13, which makes the rule final** only if the envelope itself is damaged.**

12. **fail-closed The link log has to go. `logger.lifecycle`.** Renderer's `logger.warn` Under the construction of production, it's complete. no-op(`packages/ui/src/logger.ts` It's... `isRendererProductionBuild` So this link in the package is completely uncharted: assembly refusal, recovery cause, fail-closed The final state is all invisible, and it's the packaged log that's on the user's bug. 2026-11-03, check once. `fault.subscription.contentRejected` And the time is here -- the dev build can prove that it didn't trigger, and the wrapping version can't be verified or ruled out. Use the following everywhere. `logger.lifecycle.warn`:

    | Location                                                  | event                                        | Questions answered                                                           |
    | --------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
    | `topicWireDecoder` We're not gonna make it.               | `v4.topic_wire.physical_assembly.rejected`   | Which frame of the topic was rejected by which?                              |
    | `conversationProjectionStore` starting point for recovery | `v4.conversation.store.recovery.started`     | What's the cause of resonc this time?                                        |
    | `conversationProjectionStore` fail-closed Final           | `v4.conversation.store.recovery.fail_closed` | Endo code failed with content or transmission failed                         |
    | `sessionsIndexStore` fail-closed Final                    | `v4.sessions_index.recovery.fail_closed`     | The reason why the list was emptied and whether or not a retry was scheduled |

Recover cause of call point `RecoveryReason` Visible given, not reversed from status: six entrances (`staleAuthority`, `deltasWithoutBase`,`applyGap`,`contentFault`,`assemblyFault`,`acceptedInputSilent` Neither was previously recorded, but only was resonc seen once in the log, and it was impossible to distinguish between rejection of content or invalidity. The new entrance must be registered simultaneously, otherwise the chain will be degraded into irretrievable. High frequency logs at stream level are still in use `logger.debug` / `logger.warn` Don't use this rule to move them into the production bag.

13. ** The last stage of the ladder must be irrefutable. ** Rule 11 Sends a failure of certainty directly to `forceSnapshot` But that level is the same whole frame, Schema, so "I can't read a line" and "I can't read a frame" is the same thing -- one line is broken and the whole session disappears. The last stage of the ladder can be rejected, and there is no end.

It's a three-spectrum failure, not a one-size-fits-all:

    | Regional                                                                            | Strictness       | Rationale                                                               |
    | ------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------ |
    | Area A (A)`control`,`availability`,`inputRouting`,`config`,`queue`,`usage` …) | ** Strictly unchanged** | These driving behaviors. I can't read, I can't run my sessions. It's worse than turning down a frame.                     |
    | Snapshot `rows.window`,`rows/range` History Retrospect                              | ** Downgraded line by line** | It's a show of history. The version should be downgraded, not faded.                           |
    | `payload.deltas`                                                                | ** Strictly unchanged** | Throwing a delta would disintegrate the projection and the authority, and the weight would be worse; Continue Fault Resync |

The three-bed closed ring: deltas still strictly triggers the constant resolution of the endpoint of the ladder that is bound to land on the snapshot output. `contentRejected` Therefore, degradation from the common end state to the envelope level damage is required.

Degraded product is a **-synthesis of the consumer end**`kind: "unreadable"`, for definition, see 10-protocol-spec § 4.4.9), it's not going to be a wire, it's just keeping `RowBase` The most stable four fields and original `kind` String. Keep the placeline as it is. `rowId` and `turnId`, so in order, in turn, on the tour page and `totalCount` It's not going to change the status and position of the line, or the "less" will become "the wrong screen."

§ 4.4.5: The tilt becomes quiet, so the test of tectonic and mirror-side parity is the means to discover it, not to get online subscriptions to discover it. It's more deceptive than the wrong panel.

## 3. Auto-recovery trigger matrix

| Trigger                              | Client/host Action                                                                                  | Restoration of authority results                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| Page Refresher, New Line, New Device | Subscribe without valid base                                                                        | snapshot                                                          |
| Short. Memory projection still in.   | The tape. `{logEpoch,seq}` subscribe                                                                | Resume or snapshot                                                |
| delta gap                            | single-flight `v4/conversation/resync`                                                              | resume; Also gap enforce snapshot                                 |
| `sendText` `accessed                 | duplicate`after a short grace period`sourceCommandId♪ queue itsem / real-user Row, still invisible. | Current owned subscription single-flight `v4/conversation/resync` | Resume or snapshot; Resume projection only, not replay |
| missing/checksum failed              | Discard entire assembly + resync                                                                    | Do not create semi-appliance status                               |
| Subscriber Buffer Superlimit         | Publicsher clears the sub buter, mark resync                                                        | Only the next snapshot.                                           |
| relay/attachment Reconstruction      | Automatically resubscribe all active topics after v2 handshake                                      | New subId; Discard old frame                                      |
| CLI runtime restart                  | New `logEpoch`; Client Autosubscribe                                                                | snapshot; Old Base Do Not Continue                                |
| port close                           | host `unsubscribeAll(connectionId)`                                                                 | Release buffer/assembly, without prejudice to other connections   |

Cell phone. relay/main Only payload and connect life cycle; I don't know, Raw adapter. `onSaturated/onDrained` By writing "Destop" `connection-flow-v1` MessagePort sideband, by host as trusted connectionId Send in. CLI.main/relay Could not cache snapshot, fill the Gap, maintain seq or choose your own table target. Desktop MessagePort with the same strictness control/binary Distinction, except that continious local links usually do not trigger network-level congestion.

conversation, sessions-index and workspace-config They're independent. `{subscriptionId,appliedBase,recoveryFlight,recoveryFrameDeadline}`. A topic. gap/assembly If you can only recover yourself, you can't empty your body; task-index It's... pre-ACK Overflow must exit paused state and fresh-subscribe Can't ever freeze. CLI Runtime restart is invalid only runtime and old subscriptions and does not destroy workspace-level persistent emitters; Existing listner, active store full after receiving the restart signal re-subscribe Once. Really. workspace/service I don't know what you're talking about, but I don't know what you're talking about.

## 4. Three types of vulnerable state, not offline queue

```text
1. subscriber flush buffer (per subscription, millisecond level)
   After filter + coalesce ≤500 ops and ≤max(1 MiB, snapshot upper bound); the connection is lost when it is closed

2. fragment assembly (per logical frame)
   ≤16 MiB; atomic apply after complete verification; discard and resync if failed

3. session event log/projection (CLI authoritative)
   The event log is bounded; projection can always generate the latest snapshot
```

Service end is not a backlog of offline clients per-client Persistent events queue. Long breakback either returns the authority that remains inside the window event log, or directly snapshot. A slow-scription flush bumper spill can only make it self-resync and cannot block desktops or other pane in the same window.

The "free-line event queue" here does not equal "no entry queue": all submitted busy/running Enter all inputs CLI/runtime The one. `CommandInbox` FIFO; The input queue is a conversion business fact. See [10-protocol-spec.md](./10-protocol-spec.md) §4.2.5/§6.

## Command and input recovery

UI Saves 24h for sent-out normal text/goal pending-command I'm sorry, but I'm sorry. Sensitivity saves only digest. QueueItem/guided (a) Remove the corresponding record if a protocol appears; Only authoritative delivery of unknown windows is covered by registry, not the second queue.

```text
send(commandId, payload)
        │
        ├─ ACK / queue / row arrives ──> Use sourceCommandId to reconcile
        │
        └─ Reconnection or ACK lost ────────> commands/query[{sessionId,commandId}]
                                      │
                                      ├─ duplicate/noop/failed -> close
                                      ├─ discarded queue/guide -> Silent clearing
                                      ├─ discarded startNow -> Only after user confirmation can the new command be used to resend.
                                      └─ unknown -> keep clues for confirmation and do not present UI errors
```

CLI Que only assures the credibility of the current process. CLI Reformed but not yet entered transcript does not automatically restore to an executable, but writes tombstone in discarded ledger; `commands/query` Back `failed` + `fault.command.inputDiscardedOnRestart` + Persistence `delivery`. ledger is only used to prove that "the input has been expressly discarded" and cannot carry an automatic semantic. UI. Yeah. `queue/guide` (a) Silence in the settlement of accounts; No authoritative conclusion `unknown` Keep the trail to be confirmed until the result is clear, authoritative projection or established TTL, does not present errors; Only those that do not enter transcript `startNow` Retain the original text and attachment references, pending confirmation by the user** commandId** Reissued.

Service-end memory level is as `in-flight pinned / live queue-or-guide pinned / settled LRU`;512/session ceiling only works on settled. Query and execute use the same keymate, lasting back source by session to create inert index and new anchor/marker/child/discarded Factual incremental update. Any lasting reading failure must return `fault.command.queryUnavailable` We can't pretend to be `unknown`;`unknown` It doesn't slow down in itself.

Final non-variable: each submission must and can only be made `queue / guided row / transcript / explicit rejected|failed|discarded` One. ACK None of the lost, gap, reconnect, or restart can result in "UI emptied, no record of authority."

Mirror not variable (renderer side): Once an input is taken over by authority (ACK accepted/duplicateor queue/row/marker It's... `sourceCommandId` (Accounts), the body of this submission must be emptied and the obligation does not follow the example of the component of the Composer. Transfer Layer Failed (e. g. remote ChannelClint dissose) is only ""ACK Unknown, not "no admission": the text can be returned to the draft first, but is to `{commandId, text}` Registered to `composerSubmissionSettlement`(module level, memory only) with a subscription to registry resolution; When the new composter returns to fill out the draft, it claims the settlement, as a result of the unloaded reconstruction. Users continue to edit the body back to fill it in, which is not clear; failed/discarded (b) Final deletion of the registration and retention of the body of the text; Unknown is not final, keeping registration and closing subscriptions.
