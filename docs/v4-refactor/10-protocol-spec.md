# PixCode Protocol v4: Field Level Regulation

Add read-only query `v4/conversation/backgroundBashOutput`: sessionId/workId Positioning the current runtime backstage Bash, only return kind/workId/status/output/truncated/outputPath, where output is the end window of the fixed 8 KiB original byte; No command, time, exit code or file size, no topic event or resume session. Fields, errors and life-cycle contracts [Backstage Bash Output Details](../background-bash-output-details.md).

- Status: ** Current facts (2026-07-11) target/action/edit/retry Closed)**. This version raises the fire to v3 on the existing program schema, connects to a trusted connection subscription, physical segment/resync, CLI Authority input and `commands/query`................................................................................................................................ Details [09-protocol-schema.md](./09-protocol-schema.md); Subscriptions/Restores/back-down semantics by [04](./04-sync-and-recovery.md)/[05](./05-transport-and-backpressure.md) Yes.
- Absorbed [design-review.md](./design-review.md) All R/G/D The conclusions and two decisions (que not durability, inbox RAM) were adopted.
- §9.2 Has adopted **Program B**: Event logs are logs within the process, `logEpoch` As you wish. CLI Intergenerational changes in runtime; Cross-renewal through protracted transcript/input Facts hydration generates new snapshots, without restoring old epochs.
- The thorium in the text is the design-period decision mark; § 10 The final award has been recorded and can no longer be interpreted as currently pending.
- The type is discussed as a discussion base using the TypeScript representation and is achieved by zod schema on landing; `?` = Default, the default syntax is in the note.

Range: Connect/subscribe to General Layer + conversion topic + sessions-index topic + command/query Layer. terminal/git/workspace Other domains are not covered by this paper; They may not be inferred from this as having moved to the same topic schemea.

---

## 1. Marking and clocks

| Identification                             | Type                                          | Generator                                           | Life cycle                                                                                 | Purpose                                                                              |
| ------------------------------------------ | --------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `sessionId`                                | `string`                                      | CLI(createSession (hours)                           | Permanent                                                                                  | Session Identity                                                                     |
| `workspaceId`                              | `string`                                      | host                                                | Permanent                                                                                  | Workspace capability R-16: ** Not naked path**, SSH/WSL/Identities of the container) |
| `clientId`                                 | `string`                                      | Client's primer generation, localStorage            | Long-term interconnection                                                                  | I'm sorry, I'm sorry. ** Not participating in route**                                |
| `connectionId`                             | `string`                                      | host (allocation when creation)                     | Single Connection                                                                          | Envelope routed, subscribe to (R-08\_: with clientId (Segregated))                   |
| `clientMode`                               | `desktop-continuous \| web-remote-replayable` | host (injected by class)                            | Single Connection                                                                          | Trustable. desktop/mobile (b) Borders; Client cannot overwrite                       |
| `subscriptionId`                           | `string`                                      | host (subscribe allocated for processing)           | Single Subscription                                                                        | Frame-to-generational, anti-old flow. R-01)                                          |
| `logicalFrameId`                           | `string`                                      | publisher/wire encoder                              | Single moder                                                                               | Physical description assembly and verification                                       |
| `logicalFrameOrdinal`                      | `positive safe integer`                       | Publicsher (every subscription)                     | Singles in subscription, starting with 1                                                   | Late phase-out loginal replay; Conflict with ordinal id = protocol                   |
| `logEpoch`                                 | `string`                                      | CLI(Generated at the start of the process, if ULID) | CLI Process life cycle                                                                     | `base` Validity determination: epoch does not match                                  |
| `seq`                                      | `number`                                      | CLI Event Log                                       | session monotonic, epoch valid                                                             | Billing between frames, breaking points                                              |
| `revision`                                 | `number`                                      | CLI reducer derived (§4.5)                          | session monotonous,** cross-rebooted stable**                                              | command CAS                                                                          |
| `rowId`                                    | `number`                                      | CLI Reducer                                         | Single tone within session, never repeated, ** event log 's certainty pure function**R-04) | Line Identity, Virtual Scroll Key, Cursor Pages                                      |
| `turnId`                                   | `string`                                      | CLI                                                 | Permanent (set on message)                                                                 | Line Group Tabs                                                                      |
| `commandId`                                | `string` (uuid v7)                            | Client                                              | No change during retesting                                                                 | I'm an identity.                                                                     |
| `interactionId` / `queueItemId` / `workId` | `string`                                      | CLI                                                 | Object life cycle                                                                          | `queueItemId` In the distribution, edit/reserve/drain No change.                     |

Clock rule (extermination) P1-11 Class clock patch:

- `type Timestamp = number`(Unix ms,** All) CLI Clock**. Clients are prohibited from taking local clocks to reduce the protocol Timestamp.
- carry per frame envelope `sentAt`(§3.2), the client maintains it accordingly `clockOffset ≈ sentAt - localNow`, real-time beats like "N-seconds worked" = `localNow + clockOffset - startedAt`.
- Authorized working hours (%)`turnHeader.activeMs`, § 4.4 by CLI Upon completion, the client's jump value is a transitional display only, with the end value being authoritative.

`revision` and `seq` Relationship: `revision` It's a "structural event" count (§4.5 definition) and it's a "structural event" count. `seq` is the count of all events; Both are derived from the logs. `revision ≤ seq`.

---

## Connectivity and handshake

```ts
// After the connection is established, the host actively sends the first message
interface HelloMessage {
  kind: "hello";
  protocolVersion: 3; // V4 wire version; snapshot schema independent versioning
  connectionId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryProfile: "continuous" | "replayable";
  serverTime: Timestamp; // First clock calibration
  capabilities: HostCapabilities; // Platform capability negotiation (orthogonal to delivery profile, 05)
  auth: { userId?: string }; // ⚠ Authentication details belong to G-13, only space is reserved for this article
}

interface HostCapabilities {
  nativeDialogs: boolean; // Desktop native dialog boxes
  localTerminal: boolean;
  binaryFrames: boolean; // ws binary (for relay link detection)
  compression: "none" | "permessage-deflate";
  workflowRunDeltas?: boolean; // Can issue the workflowRun.* keyed op of §4.5; the default is equivalent to false, and the caller presses `=== true` to determine
}

// Client response (connection-level registration, once)
interface ClientHello {
  kind: "clientHello";
  protocolVersion: 3;
  clientId: string;
  clientKind?: "desktop" | "web" | "mobileRemote" | "mobileApp"; // Telemetry/display only, cannot override trusted clientMode
  appVersion: string;
  capabilities?: { workflowRunDeltas?: boolean }; // strict object: only the capabilities declared by the host in hello are allowed to be declared
}
```

Rules:

- `connectionId/clientMode/deliveryProfile` Credible context from host: desktop (include) SSH/WSL/Docker)=`desktop-continuous/continuous`; Cell phone. remote/WebSocket=`web-remote-replayable/replayable`. UI and `clientHello` None of them are self-selected.
- Capacity consultation is a single connection: host in `hello` Declare that the client will only post declared obsolete `clientHello` Declare, facade, and press the conclusion. `clientMode` The same injection path is written into the connection's subscribe (§ 3.1). It's working with every problem: `continuous` and `replayable` It may be the author of the declaration or the non-declared party.
- Each attachment must shake its hand independently and independently. Same session desktop/mobile Subscriptions are allowed to coexist.
- Connect health (%1)connecting/reconnecting/degraded) is **customer local UI state**, which prohibits mixing into any session syntax ()R-13).
- Disconnected cause classification carried by rpc layer close code: `authFailed` / `kicked` / `serverShutdown` / `unknown`. The client of the first two** stops automatic reconnection** and enters the corresponding terminal page (in English, French and Spanish)G-08); The rest of the unit will be set aside (0,1,2,5,10... top 30s, single entrance).

---

## 3. Subscriptions to common layers (all topics shared)

### 3.1 Subscription life cycle

```text
client connection facade CLI/service domain
  │ subscribe(topic, base?) ────►│                                  │
  │                              │── inject connection/profile ────►│
  │◄─ SubscribeAck{subId, mode} ─│◄───── subscription decision ────│
  │ (after ACK response is written) │ │
  │◄═ initial/online TopicWireFrame(subId) owned notifications ════│
  │                              │
  │ Flight break detection → resync(subId, base={logEpoch, seq}) ← single-flight
  │ │ same-sub recovery; profile/topic is determined by owned registry
  │ │ In the downstream, only the attachment port of owner(subscriptionId) is written.
```

```ts
interface SubscribeParams {
  topic: TopicKey; // "conversation/<sessionId>" | "sessions-index/<workspaceId>" | ...
  base?: { logEpoch: string; seq: number }; // Water level invariant: only when the client really holds a consistent state at that moment is it allowed to bring
  visibility?: "foreground" | "background"; // QoS hint, only affects scheduling, not semantics
  // connectionId/clientMode/deliveryProfile is prohibited from being passed in by the UI; the facade is injected from the trusted connection context.
  workflowRunDeltas?: boolean; // Same as above: facade is injected according to the declaration of clientHello of the connection, UI-facing subscribe cannot be optional
}

interface SubscribeAck {
  subscriptionId: string;
  mode: "snapshot" | "resume"; // resume = base is valid, resume incremental transmission from base.seq
  logEpoch: string; // Current log generation
}

interface UnsubscribeParams {
  subscriptionId: string;
}
interface UpdateSubscriptionParams {
  subscriptionId: string;
  visibility: "foreground" | "background";
}
interface ConversationResyncParams {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean; // resume and then force true when gap / fragment verification fails
}
interface ConversationResyncResult {
  ack: SubscribeAck; // same subscriptionId; public response is still ACK-only
}
```

Service-end award (%)CLI):`base.logEpoch === current epoch` and `base.seq` In retention window and not required `forceSnapshot` → `resume`; Or else... `snapshot`. Resync regenerated according to client base `sentSeq` (a) Guessing the client ' s state; ♪ It kept down ♪ `subscriptionId/topic/profile` and used to be in-flight service, old delayed committee returns false.

Connection closing must `unsubscribeAll(connectionId)`, and release the connection to the buffer, fragment assembly and flow control listner. CLI runtime restart/attachment Upon reconstruction, the client automatically resubscribes active topic upon the completion of a new handshake; Prohibit workspace broadcast and discard non-self-owned by the recipient subId.

Subscribe response allowed only small `SubscribeAck`.initial snapshot/resume Do not embed as logical `frame` I can't. `frames[]` Put it in the same restone; ACK Write and pass. owned-port Notification sends PHysical fire fires.

`SubscribeAck.logEpoch` Yes. admission/route Metadata, do not create seq=0 base. Three types of topic maintenance `hasAppliedBase`: real program before request can be ACK=`resume` And keep it with epoch; ACK=`snapshot` Invalids the old base until complete snapshot atoms apply. When there's no valid base, delta can't apply, intimacy assembly fault/ACK Moving overflow must be sent `base:null, forceSnapshot:true`(or replace fresh snapshot), from ACK Construct pseudo-base; Any complete online overload snapshot can be recreated. That's right. sessions-index/config It is also established; Cold sawd may not be in the incremental log, empty resume cannot replace intimacy snapshot.

Enforcement of doorbar 04B usage request-scoped post-response Outbox ensures byte order and water level: server IDSattch carries internally `{ack, physicalMessages[], commit}` Public result is still strictly only `{ack}`. Take the outsidebox of the rest id, write the reste line, and put all PHysical notification lines in the current one in order connection-owned Write queue, last public service. Could not close temporary folder:%s Enqueue afterward EPIPE/close End the entire connection epoch, subscription/outbox Do not cross attachment reuse. Prohibited microtask/timer Or a bottom network subcontracting guess. response/initial The sequence.

### 3.2 Logic frame and wire v3 physical envelopes

```ts
type TopicKey = string;

interface TopicFrame<S, D> {
  topic: TopicKey;
  subscriptionId: string; // R-01: generational identification
  fromSeq: number; // Interval accounting (fromSeq, toSeq]; snapshot frame fromSeq is fixed to 0
  toSeq: number; // This frame covers the position of the authoritative log
  sentAt: Timestamp; // CLI clock for clockOffset estimation
  payload:
    | { kind: "snapshot"; snapshot: S } // Whole replacement
    | { kind: "deltas"; deltas: D[] };
}

type TopicWireFrame<S, D> =
  | {
      wireVersion: 3;
      kind: "complete";
      deliveryKind: "initial" | "online" | "recovery";
      logicalFrameId: string;
      logicalFrameOrdinal: number;
      topic: TopicKey;
      subscriptionId: string;
      frame: TopicFrame<S, D>;
    }
  | {
      wireVersion: 3;
      kind: "fragment";
      deliveryKind: "initial" | "online" | "recovery";
      logicalFrameId: string;
      logicalFrameOrdinal: number;
      topic: TopicKey;
      subscriptionId: string;
      fragmentIndex: number; // 0-based
      fragmentCount: number;
      logicalBytes: number; // UTF-8 byte number of canonical logical JSON
      checksum: { algorithm: "crc32"; value: string }; // Transmission integrity, not used for security authentication
      dataBase64: string;
    };
```

```ts
interface ReservedTopicFrame<F> {
  deliveryKind: "initial" | "online" | "recovery";
  logicalFrameId: string;
  logicalFrameOrdinal: number;
  frame: F;
  commit(): boolean; // false = stale reservation after unsubscribe/re-subscribe
}
```

Binding:

- `TopicFrame` A logical rame that must be applied atoms; No, no, no, no. `(fromSeq,toSeq]`.
- `deliveryKind` It's the authoritative fact of publicization: subscribe initial `initial`, regular line flush (including publicsher autonomous snapshot) =`online` Shower same-sub resync=`recovery`. encoder copys the same value to each profile, assembler check the complete piece and follow it along complete/fault Mission to consumer. Fields are rejected as missing, false or inconsistent with the same group group; UI is not allowed RPC Time series, Promise conversion, or "resync after first frame" extrapolation.
- **Each physical JSON/RPC rame with stringent `<= maxFrameBytes = 1 MiB`**(R-12). Topic encoder must CLI NDJSON, Channel/Socket binary and mobile play case64 outer JSON Three to take maximum value, after deducting real value and base 64 costs; Attachments cannot be reused full-data RPC§ 6.5 has to be pressed. begin/chunk/commit Quest to a small independent reQuest, and with CLI NDJSON The two entrances are measured by real parameters.
- The subscriber buffer must be at the same time. `<=500 ops` and `<=max(1 MiB, current wire snapshot conservative upper bound)`(For the reasons for the amendment of the byte ceiling, see 05 §3); If you have any limit, empty the subscription buffer, tag resync, and send only the latest snapshot next time, instead of breaking the excess delta into a number of potentially inconsistent logical rames.
- It's huge. snapshot/resume I'll use it for you. `fragment` Envelope; Single maximum of 16 MiB, up to 1,024 fragment; A maximum of 32 co-optations, 32 MiB decoded staggering, 30s timeout from the first. Service validate only routers filtered assembler range/base64/checksum/logical Schema and produce typed fault, which prohibits early silent discarding of bad frames.
- publisher assigns strictly incremental to each subscription `logicalFrameOrdinal`; Retry ordinal/id No change. Later than tombstone's wire silently discarded, swapped with ordinal id generated `proto.frameAssemblyOrdinalConflict`; Finish, value, timeout and consumer reservation tombstone until unsubscribe/Change.
- publisher `reserve` I don't know. Buffer, no push. `sentSeq`; All physicaires are admitted only after the current admission period. Initial encode has to roll back. in-flight - Yes, sir. - Yes, sir. failed re-subscribe We have to get back to old times. subscription/mapping Let's keep it that way. subId The client continues to flow. Backset/ reset successfully and late for commission return false.
- New input/ attachment admission should be clear when transferable program exceeds 16MiB `rejected/failed`; Large running tool output rotation ref/head+tail, if the model text still breaks the ceiling, terminates the turn with a clear protocol default. No path can be stopped silently snapshot.
- ** Priority exists only between topics** (control/ACK > sessions-index >versionrows > multilateral rollbacks; ** The same topic inner frame strictly follows seq**, and no A frame overloads the frame. R-11).

### 3.3 Client apply algorithm (normative pseudocode)

```ts
function onWireFrame(store, wireFrame) {
  const { frame, deliveryKind } = assembleAndValidateAtomically(wireFrame, {
    maxBytes: 16 * 1024 * 1024,
  });
  if (!frame) return; // The store remains unchanged when not all assembled; assembly failure is handled by this function single-flight resync
  if (frame.subscriptionId !== store.subscriptionId) return; // ① Old intergenerational frames: silently discarded
  if (frame.payload.kind === "snapshot") {
    store.replaceAll(frame.payload.snapshot); // ② Whole replacement, never merge
    store.seq = frame.toSeq;
    store.hasAppliedBase = true;
    // Online overflow snapshot can create a base, but only the recovery envelope can prove that this flight has been delivered.
    if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
    refetchAroundScrollAnchor(store); // R-18: Backfill the visible range according to the anchor point rowId
    return;
  }
  if (frame.toSeq <= store.seq) {
    // aligned `(N,N]` / fully-subsumed recovery does not change the projection, but still completes the recovery delivery conditions.
    if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
    return; // ③ Late/duplicate frames: silently discarded
  }
  if (deliveryKind === "online" && store.recoveryFlight) {
    // The non-duplicate online after recovery has been applied is recorded as the successor after ACK; the one that arrived before
    // online has been covered by the recovery interval. online cannot clear the current flight.
    if (store.recoveryFlight.validFrameSeen) markSuccessorRecoveryNeeded(store);
    return;
  }
  if (frame.fromSeq !== store.seq) {
    resyncOnce(store, {
      forceSnapshot: deliveryKind === "recovery" && store.recoveryMode === "resume",
    });
    return;
  } // ④ gap: single-flight; resume and then gap to force snapshot
  applyDeltasAtomically(store, frame.payload.deltas); // ⑤ op semantics of §4.5
  store.seq = frame.toSeq;
  store.hasAppliedBase = true;
  if (deliveryKind === "recovery") markRecoveryFrameSeen(store);
}
```

Three branches (2 whole replacement / 3 discard / 4 resubscription) are closed collections; The client does not have any "Cache Compensation / Unsequenced Reorder / Gap Guess" code path. reconstruction or CLI `logEpoch` Auto-subscription after change; New subId All the old frames before the entry into force were left silently.

gap/fault Now, let's see if we can get this thing together. `(topic,subscriptionId)` Isolated and sustained. `deliveryKind="recovery"` This post is part of our special coverage Global Voices 2011. RPC ACK I can't clear myself. If `mode="resume"` , recovery rame and gap, original flash upgrade to once `forceSnapshot=true` Request.conversation, sessions-index and workspace-config Water level/flight is not shared; A restoration of topic cannot replace sibling subscription.

`markRecoveryFrameSeen` Only complete and verified records have arrived; It's a match. ACK Both content before closing. ♪ And it came even when it was signed ♪ `(N,N]`or `toSeq` The updated authority snapshot is fully overwrited and the tag must be completed without repeated modification of the program to avoid zero change returning to permanent suspense.

Original subscribe intimacy assemblly fine same-sub Consumer must clear the subscription first when resync `awaitingInitial`.recovery frame/fault (b) The award has priority over the initial subscribe state; Otherwise, every Gap will be miscalculated as fresh subscribe. Late. `online` Even if it's in resync. ACK Before that, you can only leave silently by duplicate, and cannot clear or consume every flight.

resync ACK The first full recologic frame is 30s deadline (as opposed to the "received first film" assembly timeout). nil notification/Resume allows upgrades only once when the whole batch is lost; UI's force tries to expire again to be clear ERROR, task-index Topic fresh-subscribe. I'm sorry, but... ACK Previously on "Continuation" non-duplicate I'm sorry, I'm sorry. ACK Only old flash, and then the normal accessor resync must be activated immediately from the new base; You can't swallow the Gap silently, you can't upgrade it. recovery-kind force.

"Runtime restart is full." re-subscribe Boundaries: Workspace Level Framing Emitter remains alive while runningtime invalidation, from the SessionDataLayer active/keep-warm Change stores, SessionsIndexStore and task-index Restart epoch is received and resubscribed exactly once. Only real. workspace/service Destroying emitter.

### 3.4 Mobile Raw Channel Transport Envelope

mobile shared-host A Raw Channel message using a separate transfer layer cannot be used as a Raw RPC WebSocket connection cannot be relied on to bypass an admission:

```ts
type RpcTransportPayload =
  | {
      pixcode_type: "rpc-frame";
      bridgeSessionId: string;
      bridgeGeneration?: number;
      recoveryId?: string;
      seq: number;
      messageSeq: number;
      fragmentIndex: number;
      fragmentCount: number;
      messageBytes: number;
      checksum: { algorithm: "crc32"; value: string };
      dataBase64: string;
    }
  | {
      pixcode_type: "rpc-frame-ack";
      bridgeSessionId: string;
      bridgeGeneration?: number;
      recoveryId?: string;
      ackMessageSeq: number;
    };
```

`seq` It's a physical film serial number. `messageSeq` is the atomic Raw Channel message serial number; Both are the same security integers in the Bridge education. encoder must be finally uncompressed JSON Accurate measurement, single `<=1 MiB`, logical message `<=16 MiB / 64 fragments`. RX has a statusing message, 30s timeout from the front; It's not a waste of time. active/last-settled Repeating identical non-repeat delivery, conflict, gap, illegal base64, length or CRC Not even typed value; Early PHysical seq by cumulative water level no-op. Full Raw message can only deliver 0 or 1 atom. `seq/messageSeq` Hit. `Number.MAX_SAFE_INTEGER` Only the current border is closed, and subsequent traffic must be replaced with a new Bridge extension, which cannot be bypassed.

raw cumulative ACK § 6.2 common ACK or transcript facts; First message does not create a fire ACK, only completed possession `ackMessageSeq` Accumulated. The results of the Raw Gap execution are unknown and must be reviewed at relay/main Read topic and resonc.

04D-3 Already desktop main/mobile Web Atom Cut bridge-scoped, double-directioned attacker; Global app parser officially accepts new state fragment/ACK, and delete legacy single `rpc-frame` branch. Raw transport payload will only be given to the current Bridge adapter, which cannot be consumed by the normal app requester or by the old Channel route.

The normative status of the project is as follows:

```text
TX reserve(batch, exactOuterBytes, queuedAt)
  -> replay total <=8MiB
  -> immutable FIFO send / same-bridge replay
  -> cumulative ACK releases batch prefix

RX assemble(one message, firstSeenAt)
  -> synchronous raw Channel delivery
  -> latest cumulative ACK, control-first flush
```

- Each batch completes the final outer bytes assignment before the first release; Disable part of the message before finding replay `8MiB+1`.`unacknowledgedBytes` Only not counted ACK Data watch, no statistics ACK.
- The project adapter `measureFrameBytes(frame)` and `sendFrame` Bind with the same immutable final-envelope serializer/cache; Initiality and same-bridge Replay reuses identical JSON Bytes, prohibit admission and WebSocket write to be measured separately or to float accounts due to time stamp changes.
- high/low Default `1MiB/256KiB` The status line is the same. `> high` and `<= low`; Continuous saturation or repetition ACK No repeat notifications.
- reserve/flush/replay The entrance with each one. ACK/data PHysical send to check the 45s age; Timer just wakes up mechanisms, can't be the only mechanism.
- replay bytes/grace Assembly timeout options `8MiB/45s/30s` Hard Caps, can't relax.
- future ACK The upper bounds are the largest that have been fully accepted by local transport `messageSeq`; reserved/partial Watch, no. ACK.
- pending cumulative ACK Keep the maximum and give priority to the flush; First Pending ACK 45s age is not renewed by higher cumulative values. Complete reject ACK, directly into single degraded; same-bridge Replay to stay the same physical/message seq with original 45s age.
- I'm gonna have to put up with that. `sendFrame` Synchronization ACK Return to this end for callable calls and ensure state status status string.
- Public `ConnectionFlowControl` Read exposed bytes only with saturated/drained event; Project mobile pass `connection-flow-v1` MessagePort sideband and trusted `v4/connection/flow` Send the status to the station. CLI. UI-facing Service method must refuse a multilateral caller, only host scope RPC Control Faces with trusted-host-relay Namespace to inject connectionId.
- CLI `pausedConnections` Watching condition: SAT Clear the connection timer and reserve the previous second check; ingest continues with sibling compliance. DRN The only thing that flush should do is connect. overflow/needsResync Naturally latest snapshot; Closed clear, owned unsubscribe separate cleanup of public state.
- dsktopmain ordinary app payload still has access to short-range buffer, but raw frame/ACK Around that buffer, only owned by an adapter replay. Both ends Raw WebSocket message in `JSON.parse` Former execution 1 MiB UTF-8 gate; No change in the status of the mission. Raw fault triggered only once, the new Bridge did not inherit the old unacked watch.

### 3.5 Topic 5 sets of statements

```ts
interface TopicDeclaration<S, D> {
  keyPattern: string; // "conversation/*"
  snapshotSchema: ZodSchema<S>;
  deltaSchema: ZodSchema<D>;
  coalesce: (deltas: D[]) => D[]; // Pure function, within @pixcode/protocol, golden test reuse
  resync: "snapshot"; //Realignment action when overflow/number break (all current topics are snapshots)
}
```

### 3.6 Delivery profile

```ts
interface DeliveryProfile {
  flushWindowMs: number; // The window of the unique merge point of the channel layer
  streamPaths: Record<StreamablePath, boolean>; // Which paths are streamed?
  streamOutputCapBytes: number; // Upper limit of output.text during streaming (0 = no streaming)
  toolProgress: boolean; // Whether to issue ToolProgress during operation
}

const DELIVERY_PROFILES = {
  continuous: {
    flushWindowMs: 30,
    streamPaths: { text: true, inputText: true, "output.text": true, summaryText: true },
    streamOutputCapBytes: 262144,
    toolProgress: false,
  },
  replayable: {
    flushWindowMs: 150,
    streamPaths: { text: true, inputText: false, "output.text": false, summaryText: false },
    streamOutputCapBytes: 0,
    toolProgress: true,
  },
} satisfies Record<string, DeliveryProfile>;
```

- Only trusted `clientMode` Injection: desktop/SSH/WSL/Docker=`continuous`; mobile remote/WebSocket=`replayable`.`SubscribeParams` and UI-facing API Do not expose the selection.
- ** Completed state is not relevant to profile**R-10: Any profile below which the tool is finished `row.upserted` It's... `output` Using the same terminal cut-off parameter (§ 8), the capacitating gold test can thus be asserted as "end-of-the-art by-the-word ".
- The client code prohibits the presence of profile variables (05 test stones).
- Events filtered by the profile must eventually be closed to a non-filtered event (05 no variable).

---

## 4. conversation topic

`TopicKey = "conversation/<sessionId>"`. Snapshot = `ConversationSnapshot`, Delta = `ConversationDelta`.

### 4.1 Snapshot Overview

```ts
interface ConversationSnapshot {
  protocolVersion: 1; // projection schema version; not equal to wire protocolVersion=3
  sessionId: string;
  logEpoch: string;
  seq: number; // Snapshot alignment water level (= frame toSeq; value from memory projection atom, R-03)
  revision: number;

  //──Area A: small object area. Update semantics = overall field-level replacement (state.updated), never deep merge──
  control: SessionControl;
  availability: SessionActionAvailability;
  inputRouting: InputRouting;
  config: SessionConfigState; // G-01
  usage: SessionUsageState; // G-02
  queue: QueueState;
  pendingInteractions: PendingInteraction[];
  pendingCommands: CommandStateSummary[];
  backgroundWorks: BackgroundWorkSummary[]; // G-03
  workflowRuns?: WorkflowRunsState; // dwf running state; the only key that also has a keyed increment op (§4.5)
  goal: GoalState | null;
  plan: PlanState | null; // G-04

  // ── Area B: rows. The only collection that uses patch──
  rows: RowsWindow;
}

interface RowsWindow {
  window: ConversationRow[]; // Tail window, rowId in ascending order (see §8 for size)
  totalCount: number; //The current total number of rows (will be reduced after truncation; only used for scroll bar estimation)
  firstRowId: number | null; // rowId of the first row in total order; the first row of the window is equal to it ⇔ has reached the top (cursor paging determination, R-06)
}
```

### 4.2 A sector field

#### 4.2.1 SessionControl

```ts
interface SessionControl {
  phase: "draft" | "prewarming" | "running" | "completedSuccess" | "completedInterrupted" | "error";
  // Ruling (2026-07-05, overturning P2): Keep "draft" - the product requires "create an empty session first and then enter".
  //Draft life cycle (default caliber, adjustable): pure memory state + sessions-index visible; no turn/row;
  // Without downloading, the CLI will disappear after restarting; firstInput arrives (sendText) → prewarming/running.
  //Difference from client-side null pane: pane bound to null is purely local layout state and has not yet createdSession;
  // If pane is tied to draft session, the server already has a session entity, which is visible to multiple ends.
  sessionEnded: boolean; // = phase ∈ completed* (derived value, reserved for UI convenience; see §10-D7)
  canStop: boolean;
  stopState: "idle" | "stoppable" | "stopping";
  stopTargetKind:
    | "assistant"
    | "tool"
    | "subagent"
    | "compact"
    | "goalVerifier"
    | "goalContinuation"
    | "turnSteer"
    | "mixed"
    | "unknown"; // + turnSteer（D-02）
  activeWorks: ActiveWorkSummary[]; // Used for lightweight evidence/suspended prompts, the UI must not deduce the flag based on this
  lastError: SessionErrorInfo | null;
  apiRetry: ApiRetryState | null; // provider request retry prompt (P2-12)
}

interface ActiveWorkSummary {
  kind:
    | "primaryTurn"
    | "foregroundSubagent"
    | "compact"
    | "goalVerifier"
    | "goalContinuation"
    | "turnSteer";
  startedAt: Timestamp;
}

interface SessionErrorInfo {
  code: string; // fault catalog namespace (G-12), such as "provider.rateLimited"
  message: string; // The localized display copy is generated by the client according to code; here is the English version
  recoverable: boolean; // true → UI provides retry entry (with canRetry on rows)
  at: Timestamp;
  source: "provider" | "runtime" | "tool" | "network";
}

interface ApiRetryState {
  attempt: number; // Current number of retries
  maxAttempts: number;
  nextRetryAt: Timestamp; // The client can count down
  reasonCode: string;
}
```

- `hasBackgroundWork` Remove from control: = `backgroundWorks.some(w => w.status === "running")`§ 10-D.7.
- `control` Any field change is the whole redeal (up to one for each flush window after conflation).

#### 4.2.2 Session ActionAvailability and InputRouting

```ts
type ActionAvailability = { allowed: true } | { allowed: false; reasonCode: string }; // reasonCode = product-protocol guard id, driver disabled tooltip

interface SessionActionAvailability {
  fork: ActionAvailability; // session-level operation lock; see row.actions.canFork for specific target qualifications
  compact: ActionAvailability; // manualCompact / runningCompactQueues / *OperationLock
  switchModelConfig: ActionAvailability;
  setFollowupMode: ActionAvailability;
  queueEdit: ActionAvailability; // editQueueItem / reorderQueueItem / deleteQueueItem(queueContentIndependence)
  sendQueuedNow: ActionAvailability; // sendQueuedNowStopsBeforeDrain / *OperationLock
  resumeGoal: ActionAvailability;
  rewindFiles?: ActionAvailability; // Session lock for file revocation: compactOperationLock / fileRewindUnavailable (with active work or pending interaction); see turnHeader.actions.canRewindFiles for specific target qualifications. The old CLI will not be delivered, and the client will process it as allowed.
}

interface InputRouting {
  mode: "startNow" | "enqueue" | "guide" | "reject" | "choice";
  reasonCode?: string; // mode=reject is required; mode=enqueue/guide/choice can be included (such as guide unqualified fallback reason)
}
```

- `choice`(2026-07-05 award, heldQueueInputRequiresChoice): held state (completed + queue>0 + autoDrain=face) enter silent entry - client presents "send queue after emptying / retaining queue immediately" with user selected dispossession `sendText`/`sendGoalCommand` Payload Up `heldQueueDisposition`), CLI Enforcement is effected by its decision.
- Enter during compacing = `enqueue`(compactingAcceptsFutureInput, F04/F05/G05/G06) Add queue, without interrupting the action; `/compact` Still subject()duplicateCompactRejected → `compactOperationLock`).
- `mode=guide` It's a route, no. disabled/reject. V4 Composer must keep the normal dispatch button with Enter; CLI accepted and indentable to empty the draft only after the account.
- `guide` Inline description; Normal `enqueue` Only means future turn. There can be no one for both. round-trip Drain consumption.

`availability.fork` Express only session/global Lock (particularly compact); If the target line is legal, it's only for the eyes. `RowActions.canFork`(§4.4.1).`availability.rewindFiles` and `RowActions.canRewindFiles` Same division of labour. UI must also consume session locks and line-level qualifications and prohibit local extrapolation based on case, array location or Raw message; CLI The verification of the order is also checked for both. edit/retry Only rank qualifications are still available.

session lock does not write a class actions: lock at start/end of each round, flip at start/end of the cycle, write for each history line `row.upserted`, the long-sessions that exceed the subscription buffer limit are down to snapshot re-deal (see [02-projection](./02-projection.md)"The session locks and line qualification."`availability` By CLI After each event has been contracted, the full prospective status is derived once, not by the local check of each reducer.

#### 4.2.3 SessionConfigState(G-01)

```ts
interface SessionConfigState {
  provider: string; // provider id (model-provider catalog namespace)
  model: string; // model id
  thought: string; // Thinking depth gear id (enumeration value defined by catalog)
  thoughtLevels: string[]; //The actual optional levels of the current provider/model; atomic update with model selection
  followupMode: "queue" | "guide";
  mode: string; // agent collaboration mode (core CollaborationMode; M5 additive, schema with default="build")
}
```

- Event writing path: `switchModelConfig` / `setFollowupMode` / `switchCollaborationMode`(M5 additive) Comand guard event (ModelSelected / FlowupModeChanged / SsessionModeChanged)`ModelSelected` Must carry the runtime after the switch is finished `thoughtLevels` and `contextWindow`♪ And so on ♪ `provider/model/thought/thoughtLevels` And the model's actual window is the same atom atom enrichment. Client Selector UI is optimistic overlay (by commandId Hang up), authoritative values reach the end -** no merged logic of "locally selected values vs resembling values"** (extermination) P2-10 Patches.
- Timeline hint for model switching by CLI Generate at the next turn start `modelChange` marker row(R-17) There is no "suspensive marker" status on the protocol.
  - **R-17 Timing rule (2026-07-07 VM decision, 2026-07-08 thought-only Boundary)**: comparative base for marker = ** model identity used in the previous actual startup **, model identity only `provider/model`, do not contain `thought`. Insulation: 1 Draft state/first round without the random dialer (first round starts with the final selection type, "first use with what" does not constitute "change"); 2 Edit phase ABA net change to zero, next turn not to produce marker; 3 Think only of deep changes (e.g., `high → max` Update `config.thought` Parameters with request, but no birth `modelChange`;4 Toggle immediate feedback for action is ** pure UI logic** (toast), no timeline. Marker position: Near the new turn turnHeader Before the row.
  - **R-17 By-laws for display (2026-07-29, 2026-07-29 amended)**: marker `fromProvider/fromModel/toProvider/toModel` It's a complete model identity, and the semantics of comparison do not change because of the cropping. Use current programr snapshot to map programr ID to `provider.name`; Only internal suppliers are shown in accounts files modelId, other suppliers press `provider.name/modelId` Display, configuration deleted or not hydromed back to `providerId/modelId`. This rule corresponds to the model trigger and toast and does not change marker schemea, timing or replay syntax.

**config seed semantics R-19 2026-07-07 award; Drop M6 TODO"draft period free view feed channel"**:

- **First snapshot `config` Must be equal to the true value of runtime**: `provider/model/thought` = Runtime Current Model Selection (including workspace datalog default model / durable preference resolution on startup)`thoughtLevels` = `listThoughtLevels()` The results of the current model of the runtime are as follows: `mode` = Runtime Current Collaboration Mode (includes project sustainability permission mode preferences). It's forbidden to use space. `provider/model` Write death. `mode="build"` or the client will use the five tranches as the opening value.
- ** Seed channel = snapshot construction, not event delta**: torrent reads injection from runtime at projection initialization (`getModelRef()` / `getMode()` / thought level) `state.updated`§4.2.1 is not undermined by the decision not to add-draft's "unseeable delta, no bomp review" (§4.2.1). R-04 ** The change in config** is due to an increase in the beginning value of the seed.
- ** Cold restores the same calibre**: re-interception / cold recreates first by pressing runtime real seeds and then re-covered by ModelSelected / SsessionModeChanged in the log (reordered after the torrent, the final value is the log).
- **hydration without losing live tail**: first re-established by session single-flight; Read memory eventStore Quickshot to raw event before publisher's replacement into temporary buffer. Raw Sequence can be prolonged by events, await arrives in a disorderly order, and must be pressed. `sourceEventSeq+1` Suspended and continuous Delain, no discarding late with "seen bigger seq" queue/stream Fact. Synthetic sequences create monotonous infset with runtime raw seq through snapshot cursor, eventId +cursor is used only to remove true repetitions already in the snapshot.
- ** The first subscription must not change the final snapshot**: if the first round of response is the first of the client's first round `subscribe` Before done, cold delivery must be drawn from message/part Rebuilds the same visible endpoint as early subscriptions to live path, which contains a durable user and ansistant text. `providerVisibility` and `uiVisibility` / `transcriptVisibility` is a positive dimension; Normal `assistant_response` See also for provider, UI, transcript, not for `providerVisibility=visible` Be classified as provider-context-only. desktop `desktop-continuous` With a cell phone. `web-remote-replayable` You can have different intermediate delivery strategies, but the first complete snapshot of the same durable transport must be consistent. Disguised to mask this non-variant with delayed provider, early subscription, retry or client frame.
- ** Seed source scenario (priority nailing, protection against monogamous reading of workspace defaulting on session history)**
  - New Session (draft first): `createSession.config`> Runtime starts default (workspace datalog default model / project durability Mode preferences).
  - Historical sessions resumed:** Sessions of their own historical preferences** —`derivePersistedRuntimeSettings` Take last used model (thought) in the Lasting message reverse order `modelRef.variant`) and mode, through `reconcileResumedRuntimeSettings` Write back to runtime. The model must be analyzed in the current Envirronment Registry; Provider Refactor deleted App from `runtimeModel` Authority coverage. V4 Gateway with one READY \_Other Organiser Promise serialization with prevention hydration; The V4 level of session snapshot cannot be built or returned. Old `session/resume` Continue with `activation + legacy snapshot` Packaging is compatible. ** Seeds must be taken after the event has been completed** (gateway sequence activity hydrate), the syntax of which is "to open the model and depth of reflection before the history session is selected by default". I'll see you at the full border. [17-cold-resume-runtime-activation.md](./17-cold-resume-runtime-activation.md).
  - Intra-session switch: Commanded / SessionModeChanged overwrites, as § above writes in the path.
- **`createSession.config` Must be consumed**: Payload carries partial config (draft UI first option, see m5-composer-parity § V), CLI (b) The initial value is added to the session when it is created by "requesting config over runtime defaults" and the projection is injected by the above-mentioned seed channel; Default field returns the runtime true value. The current achievement is a shortfall when only schema receives the field, and Handler is not consumed.
- ** Equivalent Switch ACK The difference must be made**: `switchModelConfig` / `switchCollaborationMode` Hit runtime back at current value `noop` + `reasonCode="config.unchanged"`, may not be swallowed silently. The noop semantic is correct when the "UI displayed value = runtime real value" is created when the torrent is aligned.
- Bug Record (2026-07-07, v4 desktop preview): The absence of seeds causes two users to see faults -1 the new session model selector displays empty (`ModelSelected` Only switchModelConfig (a) Afterward, the entire chain is not available; 2 When the project lasts with mode = yolo UI shows bueld by torrent ("confirmed before change"), click on yolo hit handler 's equal return early (no event), UI can never shrink. The root of the two is the same:** The same value is judged by the true runtime, UI shows the projection seed, and neither side is timing**.
- Bug Record (2026-07-16, E11/FX11: Old snapshot only project current `thought`, does not project " what the current model supports ". The parent session may read the directory from Legacy task config Cache, fork child returns to the UI's 5-case death without the cache, causing GLM-5.2 Also show the fifth tranche. Capability is part of the model configuration group, which must enter from Child runtime snapshot/event; I can't. localStorage, workspace directory or client fallback guess.

#### 4.2.4 SessionUsageState(G-02)

```ts
interface SessionUsageState {
  contextWindow: {
    usedTokens: number;
    maxTokens: number;
    autoCompactThresholdTokens: number | null; // null = auto compact off
  } | null; // null = There has not been a model round trip yet
  cumulative: {
    // Session accumulation (accumulation across compact, no rollback)
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
  };
}
```

Commation semantics: value undecided (P-05); Area A as a whole replacement ensures that there will be no growth in the category of "no positive number used to cover 0" bugs. Counting plan is not part of the definition topic, in the usage domain.

** Model switch window syntax (2026-07-17)**: `usedTokens` Indicates the following occupation in the current history and does not recalculate when switching the model; `maxTokens` The window that indicates that the current runtime has applied the model must be followed `ModelSelected.contextWindow` Replace immediately and update the projection interior for follow-up `ModelComplete` Back used `contextWindowMax`. Old Endurance events allow the field to be missing, while keeping the existing window waiting for the runtime event calibration of the subsequent window. Disables renderer to overwrite the field from the model directory, otherwise session runtime override, remote registry and UI directory will recreate the multi-source contest.

- Bug Record (2026-07-17): After the history session cuts from Model A to B, runtime has correctly applied B contact window, but old `ModelSelected` Only release models and think power, V4 projection until next time. `ModelComplete` Only then did you see the B window, resulting in the toolbar displaying the A-capacity denominator for a long time. Root is the model capability metadata release that is incomplete, not a fact cache or runtime switch failed.

#### 4.2.5 QueueState(D-03 / R-07)

```ts
interface QueueState {
  items: QueueItem[]; // Consumption order = Array order
  autoDrain: boolean; // after stop = false (held); setAutoDrain resumes
}

interface ConversationInputIntent {
  sourceCommandId: string; // Original commandId, queue/runtime/transcript is not changed throughout the process
  queueItemId: string; // allocated during admission, edit/reorder/reserve/drain remain unchanged
  clientId: string;
  kind: "sendText" | "sendGoalCommand";
  text: string; // User original text (R-07: /goal saves the original text, objective parses and puts the goal status)
  attachments: AttachmentRef[]; // No attachment is [] to avoid missing fields in the queue/drain path
  delivery: {
    requested: "auto" | "startNow" | "queue" | "guide";
    admitted: "startNow" | "queue" | "guide";
    fallbackReasonCode?: string;
  };
  order: {
    admissionSeq: number; // CLI CommandInbox serial admission sequence
    queuePosition?: number;
  };
  steer: {
    state: "notRequested" | "submitting" | "steering" | "guided" | "fellBack";
    reasonCode?: string;
  };
  dispatch: {
    state: "admitted" | "queued" | "reserved" | "promoting" | "drained";
    reservationId?: string;
  };
  admittedAt: Timestamp;
}

type QueueItem = ConversationInputIntent & {
  dispatch: ConversationInputIntent["dispatch"] & {
    state: "queued" | "reserved" | "promoting";
  };
};
```

Enter the constant and retreat rules:

- desktop/mobile Submitted busy/running Enter the same entry first. CLI `CommandInbox` FIFO in the order `order.admissionSeq` Whichever is applicable; Cell phone V4 does not go in the second line of host runtime.
- guiide not applicable, with attachments, compact/verifier When busy, the indent will be the same (original, attachment, clientId, sourceCommandId No change) return normal Queue and record `delivery.fallbackReasonCode/steer.state="fellBack"`.
- I would like to ask you to wait until you show up before you show up. Runtime press admission after submitting a single model step of all options (success or failure) FIFO An inline drain all waiting terms, start the next provider return. Single parallel sibling cannot be done earlier without; The same take-out of the paragraph becomes a neighbouring paragraphed row, shared with the opening paragraph of the article.
- Current turn text-only Not necessary to draw specific data when there is no available to form a tool feed delivery/fallback fact change in place; `sourceCommandId/queueItemId/clientId/admissionSeq/payload` All of it. live/cold Projection is consistent.
- Normal Queue automatic upgrades must be met simultaneously `autoDrain=true`, session ready/no I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry. `target` Existing or Not `target.status=complete`. The guard covers text, Goal Command, all kind; One time verification marker can't unlock alone.
- Verifier visible pass with fail-open Write first. `passed=true` and update the target complete and re-evaluate it normally; Manual Stop/abort Yes. cancelled/failed + target paused + `autoDrain=false` Not counting pass. `sendQueuedNow` The exception to this is the status + Stop barrier.
- empty/oversize/runtime reject returns clear `rejected/failed`; UI Keep text and attachments and cannot be cleared before silent failure.
- `editQueueItem` Update in situ, retaining ID, location, attachments and source orders; `reorderQueueItem/deleteQueueItem/drain` ♪ By all `queueItemId` Operation is the same incent.
- drain/guided row/message Anchor has to follow the original. `sourceCommandId`, cannot be changed to program or send-now commandId.
- `sendQueuedNow` Fixed to `reserve → stop barrier → start/promote → remove`; Only if you start successfully. timeout/Failed to release reservation, as it stands; Only one continuous and multiple-end click can be used.

`sendQueuedNow` \_Other Organiser CLI Runtime press `queueItemId` Hold on, `TurnSteerDispatchChanged` Take it. `queued/reserved/promoting` Projection to QueueItem. Normal roottrip dry, normal delete must also hold the same reservationId; The upgrade can only be entered from a complete QueueItem. `inputId` Keep using the original. `sourceCommandId`, proscribes degradation to text-only Or change it. send-now commandId. Start barrier failed; Start updated if remove abnormally maintains promoting and prohibits repeated execution after release.

`remove` It's... `promoted` Reason is only taken from the queue projection, cannot be taken session-input If you can't write the message in front of the backstage, you can recreate it. `queue has disappeared → transcript Not yet placed` The crash window. edger keep maintained until message/parts Submitted on the same business as ledger; Submit later `SessionInputPromoted`, gateway disables old transcript query seed, unties CommandInbox live pin. If submitted before CLI Quit, restore cleanup explicitly `discarded(session_resumed)`.

Queue only for current CLI It's reliable within the process. CLI Instead of resuming execution, restart left tombstone; `commands/query` Back `failed/fault.command.inputDiscardedOnRestart`, and long-lasting in typed result `delivery`.`queue/guide` (b) Settlement by the client in silence; No authoritative conclusion `unknown` Keep the trail to be confirmed until the result is clear, authoritative projection or established TTL, does not present UI errors; Only those that do not enter transcript `startNow` Only then will the user be allowed to confirm it as new commandId Redeal.

`ConversationInputIntent` Yes. CLI The only input fact after the admission must be rigorously schema; `attachments` Regulate as when default `[]`.`inFlight`(ongoing)`liveInputFacts`(continued) queue/guide) and `settled LRU` Three tables: the first two pinned, not allowed. LRU Churn's out. CLI Allocation for each session serial `order.admissionSeq`, different session can go in parallel.

Enduring borders frozen as follows: `metadata.conversationInputIntent` and session-input It's the Ledger. `payload.conversationInputIntent` (a) Save complete and strict objects; `message.anchor.sourceCommandId` Saves fast check anchors. Enter command to write edger (include) before running business handler startNow/createSession.firstInput), UI is allowed to receive; Queue/guide The actual route events are the same. `queueItemId` Zooming etc. delivery/fallback. Before execution admission simultaneously pin into ComandInbox, only atom program, visible cancellation/failed or discarded can be deactivated and not released by 512 LRU Churn's out. draft must first create session by the runtime unified and lasting boundary, then write LEDger; We can't turn back. We can't rely on the back. startPromptTurn Create a session, otherwise an admission will fail at the FK border and lose its authoritative record. `createSession.firstInput` This is the number one number of people who have changed their lives. `sessionId=null` Global barrel, but... ledger/transcript New session; Iedger has to save extra `sourceCommandType="createSession"`, and allow to use the only one in the world `queue_<sourceCommandId>` In unknown sessionId , and then find the real session. Atom program after same commandId Try again to return the first one `result.sessionId`; restart still dated preset discaarded and returned `fault.command.inputDiscardedOnRestart`, the creation of a second session is prohibited. Early transcript `metadata.inputIntent` Seed read only as compatible, new writing cannot save only seed. Runtime Internal Available `TurnInputIntentMetadata + input + unresolved attachments` The layer carrier avoids relying on the wire package, but only produces the complete object as described above through the same canonical device. projection/hydration It is forbidden to extrapolate each other to everything, staff or dissatch.

No use of successful side effects of user message `session_entry(type="v4/command_fact")` Save timeline/child ACK; Compact timeline part `sourceCommandId`. CLI Restarted as old session-input Atoms at first persistent query/restoration are: `discarded(session_resumed)`,`commands/query` We must return. `failed/fault.command.inputDiscardedOnRestart`, cannot return unknown or automatically replay.

```text
query / execute same as key
        |
        v
key gate(sessionId|null, commandId)
        |
        +--> inFlight / liveInputFacts / settled LRU
        |
        `--> persistent index fallback
                 |
                 `--> New commands only enter the per-session admission gate
                              -> assign admissionSeq -> pin inFlight
```

#### 4.2.6 Pending Interaction (interactive state of blockage)

```ts
interface PendingInteraction {
  interactionId: string;
  kind: "permission" | "userInput";
  anchorRowId: number | null; // Which toolCall row to hang next to; null = session level (such as provider interaction)
  createdAt: Timestamp;
  payload: PermissionRequestPayload | UserInputRequestPayload;
}

interface PermissionRequestPayload {
  kind: "permission";
  toolCallId: string;
  toolName: string;
  summary: string; // One-line summary ("run rm -rf dist")
  detail: unknown; // Structured details (command full text/path/diff preview ref), rendered by toolName
  options: PermissionOption[];
}
interface PermissionOption {
  optionId: string;
  label: string;
  kind: "allowOnce" | "allowAlways" | "deny" | "custom";
}

interface UserInputRequestPayload {
  kind: "userInput";
  prompt: string;
  freeText: boolean; // Allow free text
  options?: { optionId: string; label: string }[];
  sensitive?: boolean; // true → The input box is processed according to the password, and the client does not enter the draft/history
  toolName?: string; // AskUserQuestion / ExitPlanMode and other trigger source tools
  toolCallId?: string;
  traceId?: string;
  input?: unknown; // Original tool input, retained for UI/recovery diagnostics
  schema?: unknown; // For example { interaction: "plan_approval", toolName: "ExitPlanMode" }
  questions?: {
    question: string;
    header: string;
    options: { value: string; label: string; description?: string; preview?: string }[];
    multiSelect?: boolean;
  }[];
  currentQuestionIndex?: number; // You can optionally synchronize the current question number when remote control is restored
  answerDrafts?: Record<string, string[]>; // Optional synchronization of draft answers when remote control is restored
  origin?: InteractionRequestOrigin; // subagent agent and other source attribution
}
```

Life cycle: both emerge and disappear `state.updated.pendingInteractions` Replaced as a whole. Response = `resolveInteraction` command; He replied that the next frame of the end disappeared without the need for a special sync logic. CLI Restart the running turn of the death array naturally empty (§9.3).

`AskUserQuestion` and `ExitPlanMode` All of them. `userInput` / Elicitation, not normal mission. They're still sent by core `permission_requested` Waiting for the state, but v4 protection must put these user-input-backed ToolMap As `pendingInteractions.userInput`, Reservations `questions[]` and `schema`, repeated by client `ElicitationDialog` Answer. Normal tool permission to continue `pendingInteractions.permission` and `PermissionDialog`.

UI Layout constraints: `pendingInteractions[0]` This is the current session of the bottom dock blocking interactively, which must be shared with the coposer `ConversationTimeline` , the width of the sticky cock and the main column; I can't do it. `SessionPane` The outer layer is retrofitted in a wide base area. Keep mount but hidden while blocking (e. g. through) `blockingRequestId` Settings `aria-hidden=true` and `display:none`) avoids loss of drafts, editor examples and attachments when switching privileges / exclusion. Queue Panel belongs to the same dock to send a reminder to continue to display before blocking interaction.

#### 4.2.7 CommandSateSummary and BackgroundWorkSummary

```ts
interface CommandStateSummary {
  // Visibility of command in transit for all clients
  commandId: string;
  clientId: string;
  type: CommandType;
  state: "accepted" | "executing";
  at: Timestamp;
  // Completion/failure disappears from the array; user-visible consequences of failure are carried by the effect itself
  // (row status / lastError / ACK failed returns to the originator), other ends do not bounce errors (the first round of y item ruling)
}

interface BackgroundWorkSummary {
  // G-03: Background drawer data source
  workId: string;
  kind: "bash" | "subagent";
  title: string; //Command line summary or subagent description
  status: "running" | "resultPending" | "failed" | "cancelled";
  // resultPending = completed, the result is in the continuation inbox waiting for the foreground to be idle (product-protocol backgroundResultContinuation)
  //The entry disappears after the result is delivered (the result body becomes the userInput row of origin=backgroundResult)
  startedAt: Timestamp;
  endedAt?: Timestamp;
  anchorRowId: number | null; // Initiate its toolCall/subagent row
  childSessionId?: string; // when kind=subagent
}
```

#### 4.2.8 Goalstate and Planstate

```ts
interface GoalState {
  objective: string; // Current target text (after parsing)
  status: "active" | "paused" | "verifying" | "verified" | "notSatisfied" | "failed";
  // paused: when stop acts on any foreground work, the target is forced to enter (stopPausesActiveGoalTarget)
  // notSatisfied is separated from failed: the former is a valid conclusion, the latter is a failure in the verification process (goalVerificationOutcomeSeparation)
  iteration: number; // Which round of verification cycle
  verifications: GoalVerificationSummary[]; // Recent N items (§8), complete history in rows of goalVerify marker
}
interface GoalVerificationSummary {
  iteration: number;
  outcome: "pass" | "notSatisfied" | "failed";
  at: Timestamp;
  anchorRowId: number | null; // Corresponds to goalVerify marker row
}

interface PlanState {
  // todo/plan panel (G-04; todo table is persisted, here is the projection)
  items: PlanItem[];
  updatedAt: Timestamp;
}
interface PlanItem {
  id: string;
  content: string;
  status: "pending" | "inProgress" | "completed";
}
```

### 4.3 Line Breaks (Trucial Marker System, R-06)

- Snapshot only with a tail window; Early history. `rows/range`(§ 7.1) Press `beforeRowId` A trip to draw.
- ** No index syntax**: full order of rows = rowId (a) Upscaling; Client merge with all rowId to sort the key.
- Patch Unmounted rowId(rolled out and evicted by client/ in unraved historical section) = **no-op** Expulsion can only be effected through re-establishment `rows/range` Take it back.
- `row.removed(fromRowId)` Act on all of the client's loaded collections `rowId >= fromRowId` , thus cutting off natural consistency without seq door control.

### 4.4 ConstructionRow (8 species, self-incorporated, full field)

#### 4.4.1 RowBase

```ts
interface RowBase {
  rowId: number; // §1 Deterministic rules
  turnId: string; // Compatible field; new projection has the same value as productTurnId
  entityId?: string; // New CLI must pass; persistent entity identity, old frames are optional
  productTurnId?: string; // Required for new CLI; UI is prohibited from rebuilding from row position
  visibility?: "visible"; // New CLI must pass; modelOnly/stateOnly facts are not included in rows
  createdAt: Timestamp; // G-05
  createdAtSeq: number;
  actions?: RowActions; // Default is all false; only keys that are true are delivered
}
interface RowActions {
  canFork?: true; // resolveStableForkTarget The stable final assistant that can be uniquely resolved; does not include session lock (availability.fork)
  canEdit?: true; // Only the last round realUser userInput row (latestQueryEditOnly / editUserOnly)
  canRetry?: true; // Only the last round assistantText row (latestAssistantRetryOnly)
  canRewindFiles?: true; // turnHeader has ended and file changes have not been undone; does not contain session lock (availability.rewindFiles); orthogonal to conversation rewind
  editDisposition?: "rewind" | "fork"; // legacy decode only; the new projection will no longer be issued, and edit will always be the original session rewind
}
```

#### 4.4.2 turnHeader(New row type, G-05 ♪ The drop point ♪

```ts
interface TurnHeaderRow extends RowBase {
  kind: "turnHeader";
  // The boundaries of a product turn: authoritative work hours + document summary for each round; guide internal visual boundaries see workSegments.
  // Ordinary turn still only has one "Worked for N seconds" folding head; guide turn renders multiple independent folding heads according to workSegments.
  origin: "userInput" | "backgroundResult" | "goalContinuation" | "editRerun";
  state: "running" | "completedSuccess" | "completedInterrupted" | "failed";
  startedAt: Timestamp;
  endedAt?: Timestamp;
  activeMs?: number; // Authoritative working hours: exclude permission waiting/user input waiting/verifier waiting (P1-11 semantics closed)
  outputTokens?: number; // Current product turn's main link ModelComplete output usage cumulative; optional compatible with old snapshots
  // Only guide turns need to be issued explicitly; ordinary turns default and continue to use turn-level working hours.
  // accepted guide closes the previous section and opens the next section with guided user entity, but does not cut product turn;
  // Multiple guides taken out at the same time will only start with the first one. The UI is only segmented according to triggerEntityId and does not infer it by itself.
  workSegments?: Array<{
    segmentId: string;
    triggerEntityId?: string;
    startedAt: Timestamp;
    endedAt?: Timestamp;
    activeMs?: number;
  }>;
  fileChanges?: {
    // Summary of file changes in each round (P3-6 drop point), appears with row.upserted at the end of turn
    additions: number;
    deletions: number;
    files: number;
  };
  // The background notification wheel of origin="backgroundResult" is present (BackgroundResultOriginMeta).
  originMeta?: {
    backgroundSource: "bash" | "subagent" | "workflow";
    workId: string;
    title: string;
    // workflowNotification / workflowBlocked: The load of the workflow notification wheel. For the shape, see shared workflow-row-meta.
    //Only present on the subagent's single notification wheel: the final state and failure of the background Agent. Product Status reads it and does not parse the notification text.
    // Optional and loose: unknown keys are stripped off; when the value is illegal (such as status that will be added in the future), the entire field is treated as undefined.
    // The interface returns the notification text to prevent the entire frame from failing to parse.
    subagentResult?: { status: "completed" | "failed" | "killed"; error?: string };
  };
}
```

Overwrite P1-12b_Other Organiser CLI It's decided which line of action falls. turnHeader And then the client goes to zero.

#### 4.4.3 userInput

```ts
interface UserInputRow extends RowBase {
  kind: "userInput";
  text: string; // User original text (R-07)
  origin: "realUser" | "backgroundResult" | "goalContinuation" | "mailbox" | "synthetic";
  originMeta?: {
    // Structured origin when origin ≠ realUser (eliminates P1-8 text sniffing)
    backgroundSource?: "bash" | "subagent";
    workId?: string;
    senderSessionId?: string; // mailbox: which session/agent it comes from
    senderLabel?: string; // mailbox: display name
  };
  guided?: true; // injected via turn-steer (guideModeTurnSteer)
  sourceCommandId?: string; // realUser/guided is required; system source is default
  queueItemId?: string; // retained when coming from queue/guided drain
  clientId?: string; // realUser/guided is required and will not be lost at the source end.
  attachments?: AttachmentRef[];
  //Structured source written by the trusted caller (pluginUi/genUi/session/extension), default = user input.
  // See apps/pixcode-cli/docs/design/v2/conversation-input-source.md for the type, who can set it, capability bits and compatibility.
  source?: ConversationInputSource;
}
```

#### 4.4.4 assistantText / reasoning

```ts
interface AssistantTextRow extends RowBase {
  kind: "assistantText";
  text: string; // Streaming: path="text"
  state: "streaming" | "complete" | "interrupted" | "failed";
  model?: string; // Produce the model of this segment (historical annotation after switching models)
  feedback?: "like" | "dislike"; // User feedback; persist after setAssistantFeedback succeeds and restore with snapshot
}

interface ReasoningRow extends RowBase {
  kind: "reasoning";
  text: string; // Streaming: path="text"
  state: "streaming" | "complete" | "interrupted";
  durationMs?: number; // Appears when completed
}
```

Non-variant (09 §3 reserved): Add only `state="streaming"` (b) Rows; Normal new model response necessarily new `rowId`. The only exception is in the same program turn output-token Continue: Previous request `ModelComplete(stopReason="length", toolCallCount=0)` Shut up, and the next visible section is still close to one. `assistantText` , the ProjectProjection must reset the original line to `streaming` And at the end of the same Markdown text continues to add. Any tool, reasing, visible usr, timline baseary, produt turn or non- `length` The portal will be disqualified. Period of reuse `rowId` Stay stable. `entityId`,`assistantResponseId` I'm not sure what I'm talking about, but I'm not sure if I'm going to be able to do it. Endurance of cold reuse `assistant.info.finish` Rebuilding the same results.

#### 4.4.5 toolCall

```ts
interface ToolCallRow extends RowBase {
  kind: "toolCall";
  toolCallId: string;
  toolName: string;
  status: "inputStreaming" | "pendingApproval" | "running" | "success" | "error" | "cancelled";
  inputText: string; // Streaming: path="inputText" (continuous file only)
  input?: unknown; // structured input, appears when entering running
  output?: ToolOutput; // The final state appears (both success/error can be present)
  error?: { code: string; message: string }; // Required when status=error
  progress?: ToolProgress; // Only replayable files appear during running, and the final state is cleared
  approvalInteractionId?: string; // points to the pendingInteractions item when status=pendingApproval
  backgrounded?: true; // Has been transferred to the background; will be tracked later in backgroundWorks
  workId?: string; // Required when backgrounded
  startedAt?: Timestamp; // When entering running
  endedAt?: Timestamp; // final state
}

interface ToolOutput {
  text: string; // Final state: unified head+tail truncation for all files (R-10, see §8 for parameters)
  display?: ToolResultDisplay; // Structured tool card load; **No gate**, see below
  truncated?: {
    totalBytes: number;
    ref: string; // artifact store reference, toolOutput/get pulls on demand (§7.2)
  };
}
interface ToolProgress {
  bytes: number;
  previewLine?: string; // Preview of the last line
  updatedAt: Timestamp;
}
```

**display does not set doors on the envelope. ** Four Embedded Points -`ToolCallRow.display`,`ToolOutput.display`, `pendingInteractions[].payload.display`(confirmed preview)`turnHeader/userInput.workflowLaunch.display` (start line) - The loads are all `.optional().catch(undefined)` Display: Unrecognised dispossessed \*\*, frame delivery as usual, card decays to pure text. Member Schema itself is still... `.strict()`(They define the shapes recognized by this end), unknown fields, unknown number, unknown number, unknown `kind`(New card added by the new client) The load of this card is always dropped.

The reason is that the weight is not equal: display is a decorator load, but it is in a key envelope of Livings. One more key once made the frame... `proto.frameAssemblyInvalidPayload` Resume the ladder retrying on the same content `providerStop` 2026-09-21 `list_workflow_runs` Lineage key, same shape twice. Strictness is not lost. It's just moved to the rendering layer: `readToolResultDisplay` It's on. `kind` And one by one, sort of deciphering and repurting the text when it fails -- that's exactly what the specs have been promised, the door in the envelope is the second door to repeat, and the only effect is to kill the session.

The cost is a schema slant on both sides** silent** (the card quietly degenerates into text). The remedy is to construct the parity test on the side and mirror side, not to get the line to subscribe to find it. The slant of the field is not to be lost, no frame is to be rejected, but the whole line is downgraded to the slot line of § 4.4.9 (see 04- for the rules). sync-and-recovery (c) Rule 13 on closure. I'll see you around. `apps/pixcode-cli/packages/bootstrap/tests/conversation-row-degradation.test.ts`\_Schema by `@pixcode/shared` Provision, CLI Share with App so that cross-slanted consumer-end contracts are placed CLI Keeps the test package. (The original pointer here) `packages/shared/test/pixcodeProtocolV4DisplayTolerance.test.ts` Deleted with App single-scale retirement.)

#### 4.4.6 subagent

```ts
interface SubagentRow extends RowBase {
  kind: "subagent";
  parentToolCallId?: string; // The Agent/Task toolCallId that triggered it; the new projection must carry
  subagentType: string;
  status: "running" | "success" | "failed" | "cancelled";
  summaryText: string; // Streaming: path="summaryText" (continuous file only)
  childSessionId?: string; // exists → UI drill-down subscription conversation/<childSessionId>
  backgrounded?: true;
  workId?: string;
  startedAt?: Timestamp;
  endedAt?: Timestamp;
}
```

Preconditions R-05: Subagent mirror events must be entered in the event log and the flow and inter-branding of the line is established.

UI Rendering Award (2026-07-16 revision): Fathers still retain a projection to trigger it `Agent`/`Task` `toolCall` Lines and Correspond `subagent` Two facts; The projection must be made of the incident. `parentToolCallId` Keep To `SubagentRow` The rendering layer can only be used `toolCallId === parentToolCallId` Precise pairing. A sidekick. spawn/The order of completion does not guarantee consistency with the order of the tool call of the model output, and guesses by line location, title or time are prohibited. Compatibility with the missing historical data for the field is only the same turn which happens to have one unmatched remaining Agent/Task Allows a one-to-one downgrading of rows and an unrelated subagent line; There are differences, but there is still a case of independence. Accurate pairs `subagent` No longer generate the timeline blocks alone, but instead, the timeline blocks `childSessionId` The bottom drill and the "open right" entrance put it in the extension of the "sub-intellectual body" block that triggers it. P9 Semantics unchanged: Bottom drill content by subscription `conversation/<childSessionId>` Get, don't write Childrows back to the father.

#### 4.4.7 timelineMarker

```ts
interface TimelineMarkerRow extends RowBase {
  kind: "timelineMarker";
  sourceCommandId?: string; // Required for user-triggered markers (R-07: compact/fork/goalSet/modelChange)
  marker:
    | {
        type: "compact";
        origin: "manual" | "auto";
        status: "running" | "success" | "failed" | "noop" | "cancelled";
        tokensBefore?: number;
        tokensAfter?: number;
        summaryRef?: string;
      } //Compact summary Press ref to pull the full text (same as toolOutput/get)
    | {
        type: "forkNotice"; // Appears in the child session header (forkTimelineIsBoundary)
        parentSessionId: string;
        parentRowId: number;
      }
    | {
        type: "forkCreated"; // Appears in parent (optional display)
        childSessionId: string;
        atRowId: number;
      }
    | {
        type: "modelChange"; // Only indicates provider/model identity changes; thought-only does not produce markers
        fromProvider: string; // UI is mapped to provider.name. If missing, this ID will be displayed directly.
        fromModel: string;
        toProvider: string; // UI is mapped to provider.name. If missing, this ID will be displayed directly.
        toModel: string;
        toThought: string;
      }
    | { type: "goalSet"; objective: string; previousObjective?: string }
    | {
        type: "goalVerify";
        iteration: number;
        outcome: "running" | "pass" | "notSatisfied" | "failed";
        detail?: string;
      }
    | { type: "retryNotice"; attempt: number; reasonCode: string }
    | { type: "checkpointRestored"; checkpointId: string }; // The receipt of the workspace domain action on the timeline
}
```

#### 4.4.8 StableForkTarget and running fork

All V4 fork targets must go through the sole decomposer. UI cannot scan their own Raw message:

```ts
interface StableForkTarget {
  productTurnId: string;
  transcriptTurnId: string;
  orderedMessageIds: string[];
  boundaryMessageId: string;
}

interface MessageAnchorMetadata {
  sourceCommandId?: string; // Transcript duplicate check anchor point of user row / marker
  productTurnId?: string;
  orderedMessageIds?: string[];
  boundaryMessageId?: string;
  goalBoundary?:
    | { kind: "none" }
    | {
        kind: "snapshot";
        target: SessionGoal;
        verificationEntryIds: string[];
      };
}

interface ForkChildMetadata {
  parentSessionId: string;
  sourceCommandId: string; // duplicate fork returns the same child
  forkTarget: StableForkTarget;
}

resolveStableForkTarget(target: { rowId: number; entityId: string }, baseLogEpoch: string):
  | {
      ok: true;
      target: StableForkTarget;
      goalBoundary: NonNullable<MessageAnchorMetadata["goalBoundary"]>;
    }
  | { ok: false; reasonCode:
      | "guard.forkAssistantOnly"
      | "guard.forkTargetNotStable"
      | "guard.forkTargetAmbiguous"
      | "guard.compactOperationLock" };
```

Normative decisions:

1. The goal must be `completedSuccess` Last paragraph of the regulation turn `state="complete"` assistant; Returned turn/message/boundary id fixed between retests.
2. The new data is based on a durable turn anchor; Old data only message/turn When the border is clear, fallback, otherwise `guard.forkTargetAmbiguous`.
3. Early stability is possible when you turn, foreground subagent, goal communication, goal verifer running; Compact remains operation lock.
4. Current streaming/interrupted/failed Partial, Middle Asistant, user/tool/timeline They all refused.
5. Running fork no entry `ensureNoActiveTurn` : only copy stable transcript, fork point config and fork point goal; Do not copy Queue, active/background Work, consultation inbox, no renewed share workspace, continuing as it is.
6. completed/idle The existing workspace checkpoint behavior does not expand.
7. E10/FX08 Copying the toolbar with a logical turn baseary, the final assistant after the result of the tool, and the generated document fact of the turn, without "Rraw assistant message".
8. Child mettata must last forever. `sourceCommandId` and `StableForkTarget`; The same commandId Try again to return the same child.
9. The new data must be `TurnComplete` Final permanence of the subscriber is completed before it is visible; anchor fix Raw message security, baseary and visible `goalBoundary`. Defaults `goalBoundary` This means only legacy, and cannot read the parent current goal impersonating a historical snapshot.

#### 4.4.9 unreadable

```ts
interface UnreadableRow {
  kind: "unreadable";
  rowId: number;
  turnId: string;
  createdAt: Timestamp;
  createdAtSeq: number;
  sourceKind: string; // The self-reported kind of that line in the original frame, keep it as is for diagnosis
}
```

** Sender never produces this kind. ** It's a downgrade product that consumers synthesized when "this business can't read": a decomposition `rows.window` and `rows/range` When the history is restored, the strict union is analysed in § 4.4.1-4.4.8 before it is taken down to the top. The trigger is unknown. `kind`(New line type added by the new client), close-set additions, and slants for any required fields.

Keep Only `RowBase` , the four most stable fields: `rowId` and `turnId` The decision to identify, sequence and divide is a matter of concern. `createdAt` and `createdAtSeq` Determines the time axis position. The four fields have remained unchanged since the V4 freeze, the line "not even if it can read or the envelope is broken."The remaining fields were not retained, as it was not possible to determine whether the one in which the bias was being tilted was there.

`totalCount`,`firstRowId` And with the jiggle page, it's the same -- the only thing that's changing down is whether or not a line can be rendered, without changing whether or not it exists and where it's rowed. The interface must show it and explain the reasons (see DESIGN.md and `ConversationRowView`, don't skip silently: Silently throws people into the world to think the news is missing.

Deltas don't take this road. `row.appended` / `row.upserted` The failure of the resolution still refuses the frame and triggers resonc, because the loss of a change in the line will disperse the projection and authority (04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-06-06-06-06-06-04-06-06-06-06-06-06-06-06-04-06-04-06-06-06-06-06-04-06-04-06-06-06-04-04-04-04-06-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-04-sync-and-recovery Third tranche of rule 13.

### 4.5 Delta: seven operations + codece + review

```ts
type ConversationDelta =
  | { op: "row.appended"; row: ConversationRow } // Append to the end (99%)
  | { op: "row.upserted"; row: ConversationRow } // Replace the entire row according to rowId (state machine migration)
  | { op: "row.removed"; fromRowId: number } // Delete this row and all after it (rewind/edit)
  | { op: "row.delta"; rowId: number; path: StreamablePath; append: string }
  | { op: "state.updated"; patch: StatePatch }
  | {
      op: "workflowRun.updated"; // Keyed increment by runId; only workflowRuns has
      runId: string;
      revision: number; // workflowRuns.revision after this change (absolute value, non-negative integer)
      run?: Partial<WorkflowRunHeader>; // Replace header key level as a whole, never merge deeply
      cleared?: WorkflowRunHeaderKey[]; // Change to the default header key (the convention for this key is "empty means default")
      removedActors?: { siteId: string; ordinal: number }[]; // Removed entries, key = (siteId, ordinal)
      removedNodes?: { siteId: string; ordinal: number }[]; // Same as above
      actors?: WorkflowRunActor[]; // Entire entry, same key
      nodes?: WorkflowRunNode[]; // Same as above
    }
  | { op: "workflowRun.removed"; runId: string; revision: number };

type StreamablePath = "text" | "inputText" | "output.text" | "summaryText"; // Closed whitelist (09§9)

interface StatePatch {
  //Replace the key level as a whole (Object.assign), the key set is closed
  revision?: number;
  control?: SessionControl;
  availability?: SessionActionAvailability;
  inputRouting?: InputRouting;
  config?: SessionConfigState;
  usage?: SessionUsageState;
  queue?: QueueState;
  pendingInteractions?: PendingInteraction[];
  pendingCommands?: CommandStateSummary[];
  backgroundWorks?: BackgroundWorkSummary[];
  workflowRuns?: WorkflowRunsState; // Integer mode; still the only mode for snapshot and undeclared capability subscribers
  goal?: GoalState | null;
  plan?: PlanState | null;
}
```

`workflowRuns` The only state key with an incremental type of key: only a few header fields and a few entries will be replaced by a run-off engine event, and the whole key will be rerun by O(N2) bytes. Entries do not disappear as a result - snapshot is still carried by the key, and the boundaries are its budget (see [presentation.md](../dynamic-workflow/presentation.md)「The run state the pane draws」). `WorkflowRunHeader` = `WorkflowRunState` Get rid of it. `actors`/`nodes`, by schema `.omit` I'm not a handwritten dictionary. Semantic:

- Header Key Press `run` Whole Replace, Press `cleared` Delete; Small collections in header `reports`/`artifacts`/`phases`/ `pendingQuestions` ...) remains the value of the total replacement without a secondary increment.
- `removedActors`/`removedNodes` Press `(siteId, ordinal)` Delete entry (the undecided key is) no-op),`actors`/`nodes` Press the same key upsert: Replace with the hit, add to the end of the unhit. Entries** not re-numbered** - producers only phase out at touchpoint ([presentation.md](../dynamic-workflow/presentation.md)"Reduction," the phase-out has to be said with these two keys, and the model that removes sequence changes is still not clear. Boundaries of the four arrays = `WORKFLOW_RUNS_LIMITS.maxActors` / `maxNodes`.
- The application sequence in an op fixed to **header delete upcert**: the same key is deleted and added in an op, it falls at the end of the table, which is consistent with the result of the article-by-article imposition of two ops.
- apply:`workflowRuns` Press on default `{revision: 0, runs: []}` Start. Hit run by several above; ♪ Uncut run ♪ `run` Yes ** complete header** (full text of header field) = newer, add to `runs` End of sentence; Uncut and header incomplete = clearly defined no-op(with `row.upserted` If the same rule is not applied, the error shall not be made. `workflowRun.removed` Filter out the run, push only when missed. Containers `revision` Remove `max(current, op.revision)`(Coalesce will move the op forward with run, see below). The unmodified run keeps the object identity with the unmodified entry, and the changed run with the container is the new object.
- ** Client never executes the domain**`maxRuns`, Entries, Total Budget: The phase-out is done only by producer, and explicitly - the whole run `workflowRun.removed`, the entry in the table is used `removedActors` / `removedNodes`.
- One engine event for one, run at most one. `updated`(node, derivative actor state, usage and `lastEventSequence` Atoms Together, plus run-off `removed`.
- Neither op entered profile filter (and `state.updated` Same, §3.6, and no incremental review: `workflowRuns` Unique access, no command baseRevision CAS Read it.
- Undeclared `workflowRunDeltas`(§ 2) The subscriber can't get these two pop: publicsher to make the whole batch for it. `workflowRun.*` Downgraded to a whole key. `state.updated{workflowRuns}`, and press the old-world plier ([05 §1.1](./05-transport-and-backpressure.md)).

Coalesce Rules `@pixcode/protocol` Pure function:

1. Neighborhood `(rowId, path)` It's... `row.delta` append spell;
2. Next door. `state.updated` Patch Light Merge (overall key replacement, secure);
3. `row.delta` Later. rowId It's... `row.upserted` The former is abandoned;
4. `row.removed` (a) is a barrier, and no rules may be crossed;
5. Merge Single Frame Over `maxFrameBytes` § 3.2 split;
6. The same runId It's... `workflowRun.updated` Merged forward into windows** last** commons without barriers** runId `workflowRun.updated`: header key last-wins And with `cleared` Reconciliation (subsequent grant moves the key out) `cleared`, and then clean it out. `run`), the entry is pressed `(siteId, ordinal)` last-wins The first time I saw it was in the same order as the first time. `revision` Take the last one. Delete and upsert and click on the "Consolidation equals the order of imposition" to introduce: `removedActors` / `removedNodes` Take both sides of the equation (by weighting the first appearance), and ** the last of the last upset removes all the keys that the latter has deleted** and folds the latter with the rule above. So one of the keys that was deleted and then added at the end of the table -- two of them in sequence, and that's exactly where it came from. There are two types of barriers: catch containing `workflowRuns` It's... `state.updated`(overlaying), same runId It's... `workflowRun.removed`; `removed` I've swallowed all of that since the last barrier. `updated`(The same window was deleted and the client never saw this run, the equivalent). ** Any of the four consolidated entries will not be merged when they exceed the upper line**, and the two ops will remain as they are. In fact, the hyperboundary is actually only two ** deleted ** tables: each key left in the top of the consolidation rule above is still in the table after the op has been applied, and the table itself has a boundary; Removes the table without this bar - the combination does not distinguish between "the key that was born in the window and the key that the client held long ago" and "the key that the client held" and each phase-out gives up a seat, so a wide window can be deleted with more different keys than the surface (not possible before phase-out: the table will only increase and not decrease). All four of them are just because they're cheap and they shouldn't have relied on that argument. The superload will not be stripped of a key -- it makes the whole patch fail, the whole frame is lost. Merge is optimized and rejection does not change the final state. Target ** last** instead of earlier, precisely because of this situation: there's only one barrier left after the merger has been successful. `updated` The "first" is the same as "last" article; Once rejected, the later upsert jumps to the middle before the deletion**, and the one that was deleted and added disappears.

Rule 6 Forward crosses the centered row op, other runId & Op and does not contain `workflowRuns` It's... `state.updated` It's interchangeable: they work in a state of intermingling, and run freshmen move in the order of their first appearance. `runs`, the order remains the same. The only thing that can't be exchanged is containers. `revision`- The last of the merged output series must still carry the highest view, which is taken by apply `max` Guarantee (revision in a single way on a contract). The ruling is still the same equation that has been tested for gold: `applyAll(s, coalesce(ds))` and `applyAll(s, ds)` Bytes are consistent. After merging, each of which is flying run by up to 2 ops per window (more than a few times when you hit the line and refuse to merge), with fan-out The width is irrelevant, and the 500 op boundary of § 3.2 is therefore not threatened by these two ops.

**Revision Progressive Rule R-04, Closed Definition)**: the following events are each +1, the rest (purified) `row.delta` Text flow, `usage` Change,`pendingCommands` Change,`workflowRuns` Change (inclusive of two `workflowRun.*` op),`ToolProgress` (updated)** no incremental**:

| Incremental review events                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- |
| row.appended / row.upserted / row.removed(Any line structure and status change)                                        |
| control / availability / inputRouting / config / queue / pendingInteractions / backgroundWorks /goal / plan any change |

Carrying rules: any frame containing an incremental event shall contain `state.updated.revision`(conflation after natural satisfaction: at least review key present). CAS(§ 6.2) This semantic is clear: **revision remains unchanged no visible changes in status**.

---

## 5. sessions-index topic

`TopicKey = "sessions-index/<workspaceId>"`. List activity/(a) Authential data sources for status points; Conflated state of the art, never spill. Unread belonging to tasks-index Membership, don't extrapolate from activity time.

```ts
interface SessionsIndexSnapshot {
  protocolVersion: 1;
  workspaceId: string;
  logEpoch: string; // Host-level list log generation (independent of the logEpoch of each session)
  sessions: SessionSummary[]; // Unordered; sorting is client display logic
}

type SessionsIndexDelta =
  | { op: "session.upserted"; session: SessionSummary } // conflation key = sessionId
  | { op: "session.removed"; sessionId: string };

interface SessionSummary {
  sessionId: string;
  workspaceId: string;
  parentSessionId?: string; // fork tree
  title: string;
  phase: SessionControl["phase"];
  sessionEnded: boolean;
  hasBackgroundWork: boolean; // Used for list dots (retain Boolean here to avoid subscribing to the entire backgroundWorks for the sidebar)
  goalStatus?: GoalState["status"];
  lastActivityAt: Timestamp; // Updated is the only authority for sorting; tasks-index mutation must not be overridden
  pendingInteractionSummary?: {
    // optional compatible extension; does not contain sensitive interaction payload
    permissionCount: number;
    userInputCount: number;
  };
  lastAssistantPreview?: string; // ≤120 characters
  createdAt: Timestamp;
}
```

---

## Command Layer

### 6.1 Envelope

```ts
interface CommandEnvelope<T extends CommandType = CommandType> {
  commandId: string; // uuid v7, generated by the client, unchanged after retry
  clientId: string;
  sessionId: string | null; // null when createSession
  baseRevision?: number; //Required for commands marked "CAS ✓" in the table
  type: T;
  payload: CommandPayloadMap[T];
  issuedAt: Timestamp; // Client clock, telemetry only; server not used for any ruling
}
```

### 6.2 ACK

```ts
interface CommandAck {
  commandId: string;
  status: "accepted" | "rejected" | "stale" | "duplicate" | "noop" | "failed";
  reasonCode?: string; // rejected/stale/noop/failed required; = guard id or fault code
  message?: string; // Full English; the display copy client is localized according to reasonCode
  revisionAtDecision: number;
  result?: CommandResult; // duplicate plays back the cached result; accepted can also be brought in immediately (fork)
}

type CommandResult =
  | { type: "createSession" | "forkAssistant"; sessionId: string }
  | { type: "resolveInteraction"; resolvedBy: { clientId: string; optionId?: string } };
```

| status      | Semantic                                                                                                                                                                                                                        | UI Shutdown                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `accepted`  | CLI Orders accepted; enter command completed serial entry and entered input ledger/inbox.**Input not committed CLI The process continues**; End of story: `sourceCommandId` Hit. QueueItem/row/transcript Or explicit discarded | Keep optimistic and pending authority, etc.                                 |
| `rejected`  | Guard Rejects                                                                                                                                                                                                                   | Get out of here, press. reasonCode Hint                                     |
| `stale`     | baseRevision Old.                                                                                                                                                                                                               | Get out of the way! Reissued by user after pulling up the latest projection |
| `duplicate` | ** Same as commandId** Processed                                                                                                                                                                                                | Use result to close without replaying side effects                          |
| `noop`      | The order is valid but nothing to do (R-09): stop-while-stopping, resolveInteraction He's got rid of it.                                                                                                                        | (b) Silence; Resault, carry the existing conclusions.                       |
| `failed`    | Could not close temporary folder:%s                                                                                                                                                                                             | Press reasonCode (a) Demonstration; Complement lastError/row Status         |

§ 9.3 Caliber after award:

- Service recheck order: Memory LRU → transcript user/message I don't know what I'm talking about, anchovies, timline marker, fork child metada. `sourceCommandId` → discarded input ledger → `unknown`. Discarded, hit and returned. `failed/fault.command.inputDiscardedOnRestart` Can't be degraded to unknown.
- The same `{sessionId,commandId}` Query shared with execute single-flight/Cross-checking of entry points, elimination of "implementing initiated, not written" LRU/transcript"Windows; Side by side duplicate/fork Duplicate can only perform one side effect.
- Client 24h pending review: Normal text/goal saves payload, sensitivity saves only digest. QueueItem/guided (a) delete the record if the protocol appears; We'll start again. `commands/query` Reconciliation, discoarded `queue/guide` Quietly clear the books, unknown. `startNow` (b) Maintain manual confirmation; No branch** will be automatically reissued**.
- Registry by `{sessionId,commandId}` Write for key for persistent storage of renderer, writing must be earlier than first `v4/command` (a) Uplink; TTL Fixed 24h from initial writing, refresh, rebuild or CLI Runtime cannot be renewed. `sendText`,`sendGoalCommand` ♪ With a hand ♪ `firstInput` It's... `createSession` Save for re-issuance `resolveInteraction` Save only payload digest, no drop-off permission answers, freeText Or elicitation content.
- Input command received `accepted/duplicate` Prove only admission, not deletion separately; Same with `sourceCommandId` It's... QueueItem/guided Projection or transcript userrow, visible rejected/stale/noop/failed/cancelled, discarded `queue/guide` or TTL \_Other Organiser Sensitivity, acceptance. ACK I'll be able to delete it. ACK Delete when unknown after the result of the reconnection query is clear; `unknown` Retain to a clear result or existing TTL.
- Each transfer subscribe enters live (including runtime restart followed by fresh snapshot) first by ssession in groups querying registry, with a maximum of 64 individual batches. `unknown` Retain the trail to be confirmed; delivery=`queue/guide` It's... `failed/fault.command.inputDiscardedOnRestart` Directly clear and do not present UI errors; ♪ Only Delive ♪`startNow` Generate a recoverable notice. UI Use ** new only after user click "retransmit" commandId** Submitted saved input payload. No payload sensitivity encountered `unknown` Also keep a trail to be confirmed. queryUnavailable Keeps the entry and waits for the next connection reconciliation, not disguised as unktown.
- The frame dropped during the connection is replayed by rpc, and the client does not reissue the application layer at any time.

### 6.3 Multiple-end concurrent awards (03 closure, used) ACK Element is recapitulated.

| scene                            | First caller. | Late arrivals (different) commandId)                                          |
| -------------------------------- | ------------- | ----------------------------------------------------------------------------- |
| Both ends at the same time stop  | accepted      | **noop**(reasonCode=alreadyStopping, result empty)                            |
| Same answer for both ends        | accepted      | **noop**(reasonCode=alreadyResolved, result.resolvedBy Carrying first arrive) |
| Operation based on old review    | accepted      | stale                                                                         |
| The same commandId Network Retry | accepted      | Duplicate (result)                                                            |

### 6.4 Full set of commands (payload field level)

CAS = Envelope Always `baseRevision`. All row-targeting The orders must also be taken. `baseLogEpoch`, payload `target: { rowId, entityId }`; CLI Strictly verify the epoch entity action, and the client should not submit the action solely by display row. Guard as product-protocol It's... guard/invariant id.

| type                   | payload                                                                                                                                   | CAS | Effects (projection visible)                                                                                                                                                                                                                                                                                                                           | guard                                                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSession`        | `{ workspaceId: string; firstInput?: { text: string; attachments?: AttachmentRef[] }; config?: Partial<SessionConfigState> }`             | –   | Decision (2026-07-05): `firstInput` Optional. Default verse= Draft empty session (see § 4.2.1 draft life cycle); Carrying, boom, straight. turnHeader+userInput rows. ACK result.sessionId                                                                                                                                                             | `firstSend`                                                                                                                                                                             |
| `sendText`             | `{ text: string; attachments?: AttachmentRef[]; heldQueueDisposition?: "clearQueueAndSend" \| "keepQueueAndSend" }`                       | –   | Mr. Admission is complete. `ConversationInputIntent`; startNow Queueitem, guide, complete. tool-result Watch then, along with the others that have been waiting, become neighbours inline defined row. No guide tool boundary/Not applicable/Annex/compact/verifier Busy to return normal Que; empty/oversize/runtime reject Undefined rejected/failed | `runningPromptQueues` / `guideModeTurnSteer` / `guideDrainsAfterCompletedToolBatch` / `guideFallbackPreservesIntent` / `unfinishedSessionPromptQueues` / `heldQueueInputRequiresChoice` |
| `sendGoalCommand`      | `{ text: string; heldQueueDisposition?: "clearQueueAndSend" \| "keepQueueAndSend" }`                                                      | –   | ♪ I'm not sure what you're talking about ♪sendGoalCommand; Time of consumption set/update goal + goalSet marker;\_Other Organiser sendText Let's go, choice.                                                                                                                                                                                           | `unfinishedSessionGoalQueues` / `heldQueueInputRequiresChoice`                                                                                                                          |
| `stop`                 | `{}`                                                                                                                                      | –   | Abort All completion-blocking work → phase=completedInterrupted; queue reserve autoDrain=false; goal active→paused                                                                                                                                                                                                                                     | `stopBusySessionCancelsForegroundWork`                                                                                                                                                  |
| `compact`              | `{}`                                                                                                                                      | –   | startNow → compact marker; running/goal verifier/held Queueitem, a member of the Quéuéité. FIFO executes the project while it is in progress; Do not generate userrow; Repeat active/queued compact reject                                                                                                                                             | `manualCompact` / `runningCompactQueues` / `heldCompactQueues` / `compactOperationLock`                                                                                                 |
| `forkAssistant`        | `{ target: { rowId: number; entityId: string } }`                                                                                         | ✓   | Unified first `canFork=true` and `availability.fork` Allowed); Running time conversation-only Copy stable turn, parents continue and share workspace not rewinded; The same commandId Return to same child                                                                                                                                             | `runningStableAssistantForkAllowed` / `forkAssistantOnly` / `forkTargetAmbiguous` / `compactOperationLock`                                                                              |
| `applyFileRewind`      | `{ target: { rowId: number; entityId: string } }`                                                                                         | ✓   | Only `turnHeader.actions.canRewindFiles=true` and `availability.rewindFiles` When permitted. preview/apply Workspace file changes; Uninterrupted conversion history                                                                                                                                                                                    | `fileRewindTargetOnly` / `fileRewindUnavailable` / `compactOperationLock`                                                                                                               |
| `editUserQuery`        | `{ target: { rowId: number; entityId: string }; newText: string; attachments?: AttachmentRef[]; workspaceMode?: "preserve" \| "rewind" }` | ✓   | When you're done, stop barrier; Compact is always the same as before, session append-only Blanch Cut and replay by canonical intent. `workspaceMode=rewind` In the same city, security pre-screening and document restoration are being carried out. unsafe/ignored returns blocked without change branch/file                                         | `latestQueryEditPreemptsActiveTurn` / `compactCoveredLatestEditRewindsInPlace` / `editUserOnly` / `editKeepsQueue`                                                                      |
| `retryTurn`            | `{ target: { rowId: number; entityId: string } }`                                                                                         | ✓   | From canonical `ConversationInputIntent` Run again. canRetry= last seen turn, retain input kind, attachment and protocol                                                                                                                                                                                                                               | `latestAssistantRetryOnly`                                                                                                                                                              |
| `setAssistantFeedback` | `{ target: { rowId: number; entityId: string }; feedback: "like" \| "dislike" \| null }`                                                  | ✓   | Only assistantText (a) Writable; Non-full value lasting to ansistant message/row, nul delete feedback; Equivalents can be used as et cetera. accepted/noop Shut up.                                                                                                                                                                                    | `assistantFeedbackTargetOnly`                                                                                                                                                           |
| ~~`rewind`~~           | —                                                                                                                                         | —   | ** Deleting the independence order**. Yes, conversation returned `editUserQuery` UI entrance; workspace-only Still go. `applyFileRewind`, combination semantic by `editUserQuery.workspaceMode` Yes. Agent Internal Atom Coordination                                                                                                                  | —                                                                                                                                                                                       |
| `sendQueuedNow`        | `{ queueItemId: string }`                                                                                                                 | ✓   | `reserve → stop barrier → start/promote → remove`; Successfully started to remove, failed/timeout release reservation unchanged, multi-end competition list                                                                                                                                                                                            | `sendQueuedNowStopsBeforeDrain` / `*OperationLock`                                                                                                                                      |
| `editQueueItem`        | `{ queueItemId: string; newText: string }`                                                                                                | ✓   | Text/goal items are updated in situ and distributed in their entirety; Keep ID, location, attachments, clientId, sourceCommandId; kind=compact not editable                                                                                                                                                                                            | `queueContentIndependence` / `queueItemNotEditable`                                                                                                                                     |
| `reorderQueueItem`     | `{ queueItemId: string; beforeQueueItemId: string \| null }`                                                                              | ✓   | Idem (null = move to tail)                                                                                                                                                                                                                                                                                                                             | Ibid.                                                                                                                                                                                   |
| `deleteQueueItem`      | `{ queueItemId: string }`                                                                                                                 | ✓   | Ibid.                                                                                                                                                                                                                                                                                                                                                  | Ibid.                                                                                                                                                                                   |
| `setAutoDrain`         | `{ autoDrain: boolean }`                                                                                                                  | ✓   | queue.autoDrain Update (hold back to the portal, please). G-07)                                                                                                                                                                                                                                                                                        | `heldQueueInputRequiresChoice` Context                                                                                                                                                  |
| `resolveInteraction`   | `{ interactionId: string; answer: { optionId?: string; freeText?: string } }`                                                             | –   | This one from pendingInteractions (a) Disappear; toolCall Row state advance                                                                                                                                                                                                                                                                            | First come first, noop.                                                                                                                                                                 |
| `switchModelConfig`    | `{ provider: string; model: string; thought: string }`                                                                                    | ✓   | Config whole replacement; Next turn click provider/model Identity Change Generation modelChange marker; thought-only No birth marker                                                                                                                                                                                                                   | `sessionConfigScoped` / PB-AUTO-COMP-MODEL-N06                                                                                                                                          |
| `setFollowupMode`      | `{ mode: "queue" \| "guide" }`                                                                                                            | ✓   | config.followupMode Update                                                                                                                                                                                                                                                                                                                             | `followupInputModeExplicit`                                                                                                                                                             |
| `resumeGoal`           | `{}`                                                                                                                                      | ✓   | goal.status paused→active(G-07)                                                                                                                                                                                                                                                                                                                        | `stopPausesActiveGoalTarget` Inverse Operation                                                                                                                                          |
| `cancelBackgroundWork` | `{ workId: string }`                                                                                                                      | –   | Background WorkSummary #cancelled; No change. sessionEnded                                                                                                                                                                                                                                                                                             | `backgroundWorkDoesNotBlockSessionEnd`                                                                                                                                                  |
| `renameSession`        | `{ title: string }`                                                                                                                       | –   | sessions-index It's... SessionSummary.title Update                                                                                                                                                                                                                                                                                                     | –                                                                                                                                                                                       |
| `deleteSession`        | `{}`                                                                                                                                      | –   | sessions-index `session.removed`; To subscribe to client: Subscription to terminate signal + pane return empty (G-07 Linked cleanup is performed locally by the client                                                                                                                                                                                 | –                                                                                                                                                                                       |

### 6.5 Annex Top Line (Para. G-07)

```ts
attachment/begin {
  connectionId: string; // trusted host injection, UI cannot be selected
  uploadId: string;
  sessionId: string;
  fileName: string;
  mime: string;
  totalBytes: number;           // 0..20 MiB
  totalChunks: number;
  checksum: `sha256:${string}`;
} -> { uploadId: string; state: "staging"; nextChunkIndex: number }
   | { uploadId: string; state: "committed"; nextChunkIndex: number; ref: string }

attachment/chunk {
  connectionId: string;
  sessionId: string;
  uploadId: string;
  chunkIndex: number;
  dataBase64: string; // Single chip decoded <= 512 KiB
} -> { uploadId: string; nextChunkIndex: number }

attachment/commit { connectionId: string; sessionId: string; uploadId: string }
  -> { ref: string }

attachment/abort { connectionId: string; sessionId: string; uploadId: string }
  -> {}

interface AttachmentRef {
  ref: string; // artifact store reference
  fileName: string;
  mime: string;
  bytes: number;
  previewRef?: string; // Image thumbnail, etc.
}
```

```text
renderer/mobile bytes
  -> begin
  -> chunk[0..N) (sequential, piece-by-piece ACK, each physical envelope <= 1 MiB)
  -> commit (full bytes + sha256 verification)
  -> stable artifact ref
  -> sendText/createSession AttachmentRef
```

Service Key at least `(trusted connectionId, sessionId, uploadId)`. Try again to return the current begin with metadata `nextChunkIndex`/ Submitted ref; Conflict metadata refused. chunk accepted only the next index; Same index + same bytes Yes no-op, conflict explicitly failed or futility Gap. committee only the number of pieces, the total byte and the whole SHA-256 Atom writing after all matches; ACK Lost retry back to the same ref. Abort Zirconium, etc. I'm sorry, I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry, but I'm sorry. TTL, condition close, session close and CLI Restart has a hard-cleaned border and half-finished products don't enter the border.

UI still "put upper level ref" but programwire does not exist anymore `dataBase64` It's... `v4/attachment/put` fallback. Failed to upload unsure copy/annex; CLI Restart does not automatically play bytes. ref when not quoted by any message TTL Recycling (§8).

---

## 7. Query Layer (read-only, non-state, security overtime)

### 7.1 rows/range(R-06 Cursor system)

```ts
rows/range {
  sessionId: string;
  beforeRowId?: number; // Get rows with rowId < beforeRowId; default = forward from the current end
  limit: number;                 // 1..200
} -> {
  rows: ConversationRow[]; // rowId ascending order
  atSeq: number; // The water level when the server gets the value
  atLogEpoch: string;
  hasMore: boolean; // Whether there are earlier rows in the beforeRowId direction
}
```

Merger Code (Custom): Press rowId (a) Key insert; With Subscriptions `row.upserted/removed` Natural consistency (§4.3); `atLogEpoch` Not equal to the result of current epoch** as a whole** (cross) CLI Resumes old readings.

### 7.2 toolOutput/get, attachment/read With Artificed

```ts
toolOutput/get { ref: string; byteRange?: { start: number; end: number } }
  -> { bytes: binary; totalBytes: number }

attachment/read {
  sessionId: string;
  ref: string;
  offset: number;
  limit: number;       // 1..512 KiB decoded bytes
} -> {
  dataBase64: string;  // NDJSON-safe chunk
  mediaType: string;
  totalBytes: number;
  nextOffset: number | null;
}
```

`attachment/read` Strictly read-only query: the service must first bind the session water to the current project and then confirm the ref equals the session to any userrow photo attachment `previewRef ?? ref`; Non-photo, cross-session ref, random paths and cross-borders return to structured fault. One decoded chunk should not exceed 512 KiB, avoid break 64 and break 1MiB NDJSON envelope; Client Press `nextOffset` Sequence & & Check `totalBytes`/`mediaType` At least between chunks. The service can be the same session/ref Do 30 seconds, total read cache, session dispoose and CLI Dispose must be cleaned up.

Ref = valid for message life cycle (artifice stock drop, active for cross-relaunch). compact `summaryRef` Keep moving. `toolOutput/get`; attachment `previewRef` First priority. `attachment/read`. History only `ref` , the current sessionrow must still be authorized. query does not add conversion events, snapshots, queue or relay/main (a) State of operations; Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` Share that read the contract.

### 7.3 commands/query(re-link reconciliation)

```ts
interface CommandKey { sessionId: string | null; commandId: string }

commands/query { commands: CommandKey[] } // 1..64 items
  -> { results: Array<{ key: CommandKey; result: CommandAck | "unknown" }> }
```

Press every key `Memory LRU → transcript/message anchor → timeline marker → fork child metadata → discarded input ledger → unknown` query. query and execute single-flight. Discarded ledger returned from hit. `failed/fault.command.inputDiscardedOnRestart`; Only if all the facts fail. `unknown`. Client behaviour § 6.2.

Additional constraints:

- `commands` 1.64 with strict input order of results; `sessionId=null` Query Global/ `createSession` Waiting for a bucket. Bringing firstInput , and then click the Create command. `queue_<sourceCommandId>` Retrieving the new session Promoted Back `result.sessionId`, admitted-on-restart returns discaarded.
- The exact order of the memory is `inFlight → liveInputFacts → settled LRU`; The exact order of the pessistent is `message anchor → timeline marker → child metadata → discarded ledger`, just the exact same. `sourceCommandId` Hit, text or time stamping is prohibited.
- query shares with execute per-key gate; Fixed locking order as key gate per-session admission gate. Execute is already pin and query cannot return `unknown` Different from session commandId \_Other Organiser FIFO, different session without blocking each other.
- V4 cold READY I'm not sure if I'm going to do this. query/execute It is necessary to wait and then search for the current lasting facts in the original priority; The old water table may not be checked and the history session may not be activated.
- Read failed back to key-by-key `failed/fault.command.queryUnavailable` We can't downgrade. `unknown`;`unknown` No cache. Enduring index constructed and updated incrementally by session inert, workspace separator fixed to `workspaceIdentity?.trim() || workspacePath`, every query full scan is forbidden.

### 7.4 First Screen Bootstream

No Convergence Middle Layer (05): Connection established back-to-back client** parallel** launch `subscribe(sessions-index/<ws>)` + `subscribe(conversation/<active sessionId>)` +settings class RTT In-house completion. No specific Bootstream method.

### 7.5 Live conversation telemetry feed

Dialogue sites use independent feed, non-conversion topic, snapshot, fragment, recover or `rows/range`. The fact is only from the present. CLI Process runtime live ingest diversion:

```ts
interface ConversationTelemetryFactBase {
  version: 1;
  eventId: string;
  eventSeq: number;
  occurredAt: Timestamp;
  sessionId: string;
  sourceCommandId?: string;
  turnId?: string;
}

type ConversationTelemetryFact = ConversationTelemetryFactBase &
  (
    | { kind: "turn.started" /* metadata only */ }
    | { kind: "model.request.status" /* allowlisted request fields + hostname */ }
    | { kind: "stream.chunk"; streamKind: "thought" | "text"; chunkLength: number }
    | { kind: "tool.lifecycle" /* ids/status/allowlisted perf; no input/output */ }
    | { kind: "permission.lifecycle" /* request/response timing */ }
    | { kind: "usage.delta" /* token counters only */ }
    | { kind: "turn.terminal" /* success/fail/interrupted */ }
    | { kind: "compaction.terminal" /* old /report compaction fields */ }
  );
```

Forced borders:

- No actuals produced by pedestals, subscribe initials, cold snapshots and lap recoace; Live runtime event that arrived during hydration is still generated once.
- fact does not enter a transaction, ConversationRow, Event Log, relay or main business state.
- prompt/text chunk does not carry the text; No, no, no, no, no, no. input/output; Model URL Keep only the hostname after the resolution.
- Host relies on the credibility of Attachment. `clientMode` Open Subscriptions, only `desktop-continuous` Real reporter installed by renderer; `web-remote-replayable` The acquisition of calibres from old desktops should not be expanded by falsifying fields.
- Workspace user key `endpoint + remoteSessionId + (workspaceIdentity?.trim() || workspacePath) + serviceGeneration`; pane/SessionDataLayer The state must not be present during the life cycle.
- eventId Use around 2000 LRU; terminal and compact in addition to business key exactly-once.

Full event name, field compatibility and background matrix [`docs/monitoring/conversation-telemetry-v4.md`](../monitoring/conversation-telemetry-v4.md).

---

## 8. Constants and limits (initial values, actual reference)

| Parameters                                               | Value                                                                                             | Source                               |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `maxFrameBytes`                                          | 1 MiB(physical JSON/RPC Envelope)                                                                 | R-12                                 |
| `maxLogicalAssemblyBytes`                                | 16 MiB; Unlimited admission expressly refused                                                     | 05/§3.2                              |
| `maxLogicalAssemblyFragments`                            | 1,024                                                                                             | 05/§3.2                              |
| Assembly / decoeding / timeout                           | 32 / 32 MiB / 30s                                                                                 | 05/§3.2                              |
| flushWindowMs                                            | Continuous 30ms / replayable 150ms RTT Adaptation to 200 ms)                                      | 05                                   |
| Buffer per subscriber channel                            | #Filter+coalesce and then #500 op, #1 mib; Any limit + snapshot resonc                            | 05                                   |
| Event retention window (RAM)                             | Every session 2000 (08 open question calibre)                                                     | 05/§9.2B                             |
| snapshot tail window                                     | 60 rows                                                                                           | 02 One Screen Parameter              |
| `rows/range` limit                                       | ≤ 200                                                                                             | §7.1                                 |
| Tool output current ceiling                              | continuous 256 KiB; Replayable 0                                                                  | 05                                   |
| **tool output terminal cut-off (unified full slotting)** | Head 32 KiB + tail 32 KiB, overload `truncated.ref`                                               | R-10                                 |
| GoalState.verifications Reservations                     | Recent 20                                                                                         | §4.2.8                               |
| pendingCommands Show ceilings                            | Article 32 (above old)                                                                            | §4.2.7                               |
| rpc Heart beat/death/broadration                         | 5s / 20s / 45s 4MiB                                                                               | 05(R-02 (effective after completion) |
| We'll back off again.                                    | Zero, one, two, five, ten... top 30s, single entrance.                                            | 05                                   |
| Compand client TTL                                       | 24h                                                                                               | C-02                                 |
| Service Memory Tables, etc.                              | Every session 512 LRU + transcript/marker/child/discarded Head bottom.                            | §6.2/§7.3                            |
| query, timeout.                                          | Conversion domain 10s; Workspace deployment class operations are customised by this domain (G-14) | §7                                   |
| Single caps/ unquoted TTL                                | 20 MiB / 24h                                                                                      | §6.5                                 |

---

## 9. reasonCode Normative

- Namespace: `guard.*`(includes) `guard.forkTargetAmbiguous`,`guard.forkTargetNotStable`,`guard.compactOperationLock`),`fault.*`(includes) `fault.command.inputDiscardedOnRestart`),`proto.*`(Agreement level: `proto.staleRevision`,`proto.unknownTargetRow`,`proto.alreadyResolved`,`proto.alreadyStopping`,`proto.sessionNotFound`,`proto.payloadTooLarge`,`proto.invalidPayload`,`proto.missingBaseRevision`).
- Client Press reasonCode (b) Checking localized case files; `message` field only to bottom with the log.
- Evidentiary contract (Evidence contract)product-protocol §Evidence: e2e assertion reasonCode I've been keeping my mouth shut.

---

## 10. Differences with evaluation findings and pending lists

### Implemented as per evaluation findings (check-checked at review)

| #   | Decision                                                                                                                                                | Source                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 1   | `TopicFrame.subscriptionId` +apply 3rd Branch + resubscribe single-flight + Service-subscription replacement                                            | R-01                     |
| 2   | `base = { logEpoch, seq }`, revision does not participate in restoration.                                                                               | C-05/R-04                |
| 3   | I'm not sure if I'm going to be able to do this. `firstIndex/totalCount` Index semantic deletion (retention) totalCount For scrollbar estimation only)  | R-06                     |
| 4   | `sourceCommandId` Filled: QueueItem/drain/user row/message anchor/timeline marker/fork child metadata                                                   | R-07/Core closed circle  |
| 5   | ACK Increase `noop`; Change the syntax of late arrival across ends to noop+reasonCode,`duplicate` Strictly equal commandId                              | R-09                     |
| 6   | Final cut-out full-sizing (head+tail 32K) with flow ceilings on file                                                                                    | R-10                     |
| 7   | Fire v3 Physical frame envelope 1 mib; snapshot/resume {\cHFFFFFF}{\cH00FFFF} fragment assembly {\cHFFFFFF}{\cH00FFFF} 16 MiB, post-valid atoms applied | R-12/Core closed circle  |
| 8   | (b) The progressive rule of closure; revision/rowId/seq §1 for certainty                                                                                | R-04                     |
| 9   | New Area A config/usage/backgroundWorks/plan/goal(verifications)/apiRetry                                                                               | G-01~04                  |
| 10  | RowBase.createdAt + frame.sentAt + clockOffset Rule + turnHeader(activeMs/fileChanges)                                                                  | G-05                     |
| 11  | userInput.origin Increase mailbox/goalContinuation + originMeta Structure                                                                               | G-06                     |
| 12  | Command completion: retryTurn/resumeGoal/setAutoDrain/cancelBackgroundWork/renameSession/deleteSession/attachment Upline                                | G-07                     |
| 13  | queue is only reliable within the process; I'm sorry, I'm sorry, but I'm sorry. commands/query Return visible filed, no automatic playback              | § 9.3/3 Core closed ring |
| 14  | Include ConversionInputIntent through queue/runtime/transcript Ham steer/dispatch Status                                                                | D-03/Core closed circle  |
| 15  | stopTargetKind Increase turnSteer; activeWorks Light retention                                                                                          | D-02                     |
| 16  | D-05 Complete Undefined Type Completion (QueueItem/GoalState/SessionErrorInfo/Availability/AttachmentRef/marker payloads/Permission/UserInput)          | D-05                     |
| 17  | Most injections of trust for every attachment clientMode/profile; owned subscription routing, port close unsubscribe all                                | Core closed ring door 1  |
| 18  | commands/query Here. `{sessionId,commandId}` Query LRU→transcript/marker/child→discarded, query/execute single-flight                                   | Core closed ring door 2  |
| 19  | `resolveStableForkTarget` + running conversation-only fork; Father goes on, workspace no rewinded                                                       | Core closed ring door 3  |

### I've made your decision.

> P1, P4–P11 2026-07-05 confirmed by the user in bulk; P2/P3 See separate decisions. The user also confirmed the running fork syntax (%1)`forkAssistant` For stablerow, running, `runningStableAssistantForkAllowed` It's the desired product direction - it's the relative status quo. C-07 semantic change sheet.

| #   | Decision                                                                                                                                                                                                      | Reason / Alternative                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | ** New `turnHeader` Line type** Loading folding header/authority time/summary per document (** confirmed**)                                                                                                   | "0-9, only."turnId "Neighborship" does not mean that working hours and folding groups belong to each other. G-05/P1-12b). Option: Area A turnsMeta Map - No, unbridled growth and violation of "only rows for Patch" |
| P2  | ~ Delete = "draft" ** Declared: retained draft**, createSession It's... firstInput was replaced by the option; draft life cycle see § 4.2.1 (pure memory, unset disc, CLI Restart or disappear)               | The product needs to "build empty sessions before entering."                                                                                                                                                         |
| P3  | ~ Rewind pending ~ ** Rulingd: Delete the independence order**, rewind = editUserQuery UI portal, re-enactment. canEdit                                                                                       | One way or another.                                                                                                                                                                                                  |
| P4  | **`hasBackgroundWork` Delete from control**sessions-index \_Other Organiser                                                                                                                                   | backgroundWorks[ ] Already in Area A, with a line of code; Retention is a redundant, splitting truth.                                                                                                                |
| P5  | **`forkOf` From createSession Delete**, fork only forkAssistant                                                                                                                                               | One thing and one way; Two entrances are redundant.                                                                                                                                                                  |
| P6  | **rowId/`revision` With number, Timestamp with UNIX ms**; rowId Do not make string prefix                                                                                                                     | Sort/comparison zero cost. To reserve composite id space to swing, synchronize the cursor comparison rules                                                                                                           |
| P7  | **usage to set conversion A ** instead of independence                                                                                                                                                        | It's... per-session UI talks and life cycle. Alternative: usage domain stand-alone topic - cross session summary page to consider                                                                                    |
| P8  | **Command Envelope Delete clientMode**; Trustable. clientMode Injected by host attachment, ClintHello only reported telemetry `clientKind`                                                                    | Client Declare Inaction desktop/mobile (b) The delivery of the border; It doesn't make sense to repeat each order.                                                                                                   |
| P9  | ** Deep chain behavior**: sub-drive = subscription to child session, not embedded in parent projection Father session UI can match `subagent` It's got to go back to the drill. Agent/Task Inside the toolbar | The principle of self-inflicted inclusion; Child is normal session                                                                                                                                                   |
| P10 | **deleteSession Multi-end connection** defines "subscribe termination signal + client local state GC" only, does not define a wastebin/restoration                                                            | G-07 (b) Minimum closed rings; Soft delete product decisions                                                                                                                                                         |
| P11 | pendingCommands Upper limit 32 - Tables 32 - 512 LRU Annex 20MiB, etc.                                                                                                                                        | All marked at § 8, calculated by reality.                                                                                                                                                                            |

### External outstanding items relied upon (2026-07-05 partially adjudicated)

- ~ §9.2 Event log A/B~ ** Declared: Option B** (RAML + logEpoch, zero new tables; CLI Restart the back client once snapshot.
- ~~fork/createSession Crash window protection ~ ** Declared: child session `source_command_id`** (a column or metadata, fully protected).
- ~ Multi-end action permissions (~)C-01~ ** Declared: full parity** — any connected client can stop / answer permission bullet windows, conflict by the gate. Secular (Face of Rights)G-13 This post is part of our special coverage Syria Protests 2011.
- ~~fault catalog(G-12{\i1 \cH30D3F4}~ ** The vocabulary is fixed**: `fault.*` reasonCode and `SessionErrorInfo.code` I'll see you in a few minutes. [12-fault-catalog.md](./12-fault-catalog.md)(code wordsheet frozen; The product behaviour of each fault is still determined in order to be determined by order, and the decision is to change only the reducer branch and not the code).
- ~~PB- ** Declared (2026-07-05, M0 Decision Clearing House)**: F09 Manual effect failed to maintain manually used + failed marker (retry entrance); G11 Triple defeat continues uncompressed execution + Circuit breaker; G12 Align by stop with normal stop, marker `cancelled`; N06 Allow midcut models, pendingAction Consumer instant reading config snapshot. **Conclusion validates: This post is part of a review of the content of this article. `status` Enumeration running/success/failed/noop/cancelled) and `attempt`/`retryNotice` Sufficient expression, no need for amplification**. See you on the record. `docs/conversation-product-protocol.md`「Pending Product Boundaries」.
