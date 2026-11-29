# Protocol Schema: V4 Core Conjunction of Dialogue

This is... [10-protocol-spec.md](./10-protocol-spec.md) , define the public shape of V4 wire v3, definition topic, input intent, recheck and fork. The synonyms, limits and guards of the field shall be 10; See Subscription Restoration and Back Pressure, respectively. [04](./04-sync-and-recovery.md) and [05](./05-transport-and-backpressure.md).

## Design position

1. UI only CLI Authority program, not extrapolated from case, array position or Raw message queue/fork Status.
2. (b) The replacement of small objects as a whole; We're going to need to get to the bottom of this, and we're going to need to get to the bottom of this. snapshot forever atom replacement.
3. All submitted inputs shared one CLI `CommandInbox` FIFO; UI keeps only draft with optimistic overlay.
4. transport/profile You can only change the meso frames, not the syntax of the command, queue, row or final state.

## 1. Wire v3 handshake and credible connection

```ts
interface HelloMessage {
  kind: "hello";
  protocolVersion: 3; // wire version; projection snapshot schema is still independently versioned
  connectionId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryProfile: "continuous" | "replayable";
  serverTime: number;
  capabilities: HostCapabilities;
  auth: { userId?: string };
}

interface ClientHello {
  kind: "clientHello";
  protocolVersion: 3;
  clientId: string;
  clientKind?: "desktop" | "web" | "mobileRemote" | "mobileApp"; // Telemetry/display only
  appVersion: string;
}
```

`connectionId/clientMode/deliveryProfile` The client cannot overwrite: desktop (incl.) by a host by an attachment type SSH/WSL/Docker)=`continuous`Cell phone. remote/WebSocket=`replayable`.

```ts
interface SubscribeParams {
  topic: string;
  base?: { logEpoch: string; seq: number };
  visibility?: "foreground" | "background";
  // Disable automatic injection of clientMode/deliveryProfile/connectionId: connection facade.
}

interface SubscribeAck {
  subscriptionId: string;
  mode: "snapshot" | "resume";
  logEpoch: string;
}

interface ConversationResyncParams {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean;
}
```

Method name: `v4/conversation/subscribe`,`v4/conversation/unsubscribe`,`v4/conversation/resync`. Port closes the value equal to that `connectionId` All subscription execute unsubscribbe.

Subscribe return only `SubscribeAck`. ACK After writing, initial snapshot/resume Common to the online frame with owning attachment `TopicWireFrame` notification; Prohibit embedding logical snapshot or `frames[]`.

## 2. Logical TopicFrame and philpicwireFrame

```ts
interface TopicFrame<S, D> {
  topic: string;
  subscriptionId: string;
  fromSeq: number;
  toSeq: number;
  sentAt: number;
  payload: { kind: "snapshot"; snapshot: S } | { kind: "deltas"; deltas: D[] };
}

type TopicWireFrame<S, D> =
  | {
      wireVersion: 3;
      kind: "complete";
      logicalFrameId: string;
      frame: TopicFrame<S, D>;
    }
  | {
      wireVersion: 3;
      kind: "fragment";
      logicalFrameId: string;
      subscriptionId: string;
      fragmentIndex: number;
      fragmentCount: number;
      logicalBytes: number;
      checksum: { algorithm: "crc32"; value: string };
      dataBase64: string;
    };
```

- Every physical JSON/RPC fame company strict `<=1 MiB`.
- Subscriber Buffer must be both after the profile filler + coalesce `<=500 ops`,`<=max(1 MiB, snapshot upper bound)`(see 05 §3); Over-limit emptied and turned resync, next only latest snapshot.
- snapshot/resume I don't know, I don't know. `<=16 MiB`; Verify complete atoms apply, missing film/conflict/extra-limit trigger resync.
- `toSeq <= localSeq` Quietly forsake; gap single-flight resync; Resume again gap mandatory snapshot.

## 3. ConversionSnapshot and Authority Actions

```ts
interface ConversationSnapshot {
  protocolVersion: 1; // projection schema version, separated from wire v3
  sessionId: string;
  logEpoch: string;
  seq: number;
  revision: number;
  control: SessionControl;
  availability: SessionActionAvailability;
  inputRouting: InputRouting;
  config: SessionConfigState;
  usage: SessionUsageState;
  queue: QueueState;
  pendingInteractions: PendingInteraction[];
  pendingCommands: CommandStateSummary[];
  backgroundWorks: BackgroundWorkSummary[];
  goal: GoalState | null;
  plan: PlanState | null;
  rows: RowsWindow;
}

type ActionAvailability = { allowed: true } | { allowed: false; reasonCode: string };

interface SessionActionAvailability {
  fork: ActionAvailability; // session/global operation lock; target qualification still depends on row.actions.canFork
  compact: ActionAvailability;
  switchModelConfig: ActionAvailability;
  setFollowupMode: ActionAvailability;
  queueEdit: ActionAvailability;
  sendQueuedNow: ActionAvailability;
  resumeGoal: ActionAvailability;
}

interface RowActions {
  canFork?: true;
  canEdit?: true;
  canRetry?: true;
}
```

The UI display fork condition comes from `availability.fork` Line with Target `actions.canFork`, forbidden from `control.phase`, Asistant is at the end of an array or Raw message type.

## 4. ConversionInputIntent: Enter full field constant

```ts
interface ConversationInputIntent {
  sourceCommandId: string; // Original submission commandId, throughout all subsequent facts
  queueItemId: string; // allocated during admission, edit/reorder/reserve/drain remain unchanged
  clientId: string;
  kind: "sendText" | "sendGoalCommand";
  text: string; // Original text, no parsed summary replacement value is stored
  attachments: AttachmentRef[]; // No attachments are [] to avoid losing undefined fields along the way.
  delivery: {
    requested: "auto" | "startNow" | "queue" | "guide";
    admitted: "startNow" | "queue" | "guide";
    fallbackReasonCode?: string;
  };
  order: {
    admissionSeq: number; // CLI serial admission sequence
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
  admittedAt: number;
}

type QueueItem = ConversationInputIntent & {
  dispatch: ConversationInputIntent["dispatch"] & {
    state: "queued" | "reserved" | "promoting";
  };
};

interface QueueState {
  items: QueueItem[]; // order = authoritative FIFO order after CLI admission/reorder
  autoDrain: boolean;
}
```

The same incent running through:

```text
CommandInbox admission
  -> QueueItem(sourceCommandId=S, queueItemId=Q)
  -> drain/guided event(sourceCommandId=S, queueItemId=Q)
  -> UserInputRow(sourceCommandId=S, attachments, guided, clientId)
  -> transcript message anchor(sourceCommandId=S)
```

guide not applicable, with attachments, compact/verifier The busy must keep the full intent return normal Queue. empty/oversize/runtime reject must return `rejected/failed` Can't clean up the UI and drop the payload.

`editQueueItem` Update in situ, retain `queueItemId/sourceCommandId/clientId/order/attachments`; Only new fields that have been explicitly submitted have been modified. `sendQueuedNow` Yes:

```text
reserve(Q) -> stop barrier -> start/promote(Q) -> remove(Q)
   │                              │
   └─ timeout/failure -> release ─┘ (original item, original position, original field retained)
```

Only one continuous click or multiple-end competition for the same Q is available.

## 5. Row, marker and sustainable anchorage

```ts
interface UserInputRow extends RowBase {
  kind: "userInput";
  text: string;
  origin: "realUser" | "backgroundResult" | "goalContinuation" | "mailbox" | "synthetic";
  sourceCommandId?: string; // realUser/guided required
  queueItemId?: string;
  clientId?: string;
  guided?: true;
  attachments?: AttachmentRef[];
}

interface TimelineMarkerRow extends RowBase {
  kind: "timelineMarker";
  sourceCommandId?: string; // The marker generated by the user command must be included
  marker: TimelineMarker;
}

interface MessageAnchorMetadata {
  sourceCommandId?: string;
  productTurnId?: string;
  orderedMessageIds?: string[];
  boundaryMessageId?: string;
}

interface ChildSessionMetadata {
  parentSessionId: string;
  sourceCommandId: string; // fork duplicate returns the same child
  forkTarget: StableForkTarget;
}
```

QueueItem, Drain event, user row, message anchor, user-generated marker and fork child metadata must keep the original `sourceCommandId` No, it's not. promotion/send-now Replace with a new command id.

## 6. Command ACK Queries and single-flight

```ts
interface CommandKey {
  sessionId: string;
  commandId: string;
}

interface CommandsQueryParams {
  commands: CommandKey[]; // 1..64
}

interface CommandsQueryResult {
  results: Array<{
    key: CommandKey;
    result: CommandAck | "unknown";
  }>;
}
```

The search order for each key is fixed:

```text
in-memory LRU
  -> transcript user/message anchor sourceCommandId
  -> timeline marker sourceCommandId
  -> fork child metadata sourceCommandId
  -> discarded input ledger
  -> unknown
```

Discarded, hit and returned. `CommandAck{status:"failed", reasonCode:"fault.command.inputDiscardedOnRestart", result:{type:"inputDisposition",delivery}}`No, it's not. `unknown`. Same as Key `command execute` and `commands/query` Share single-flight/Cross-checking of entrances, no query "started, not written yet" LRU/transcript. The window is misreported unknown, nor can it trigger a second side effect.

UI pending registry TTL 24h: normal text/goal save redealable payload, sensitivity save only digest; QueueItem/guided The protocol appears to remove the record immediately. CLI After the restart discorded `queue/guide` I'm sorry. I'm sorry. `unknown` Keeps the trail to confirm and does not alert to re-issuance, except for untrascript-enabled Discarded `startNow` Reminds users to confirm re-issuance; Never automatically restored or automatically replayed.

## 7. Stabilization

```ts
interface StableForkTarget {
  productTurnId: string;
  transcriptTurnId: string;
  orderedMessageIds: string[];
  boundaryMessageId: string;
}

type StableForkGoalBoundary =
  | { kind: "none" }
  | {
      kind: "snapshot";
      target: SessionGoal;
      verificationEntryIds: string[];
    };

resolveStableForkTarget(target: { rowId: number; entityId: string }, baseLogEpoch: string):
  | {
      ok: true;
      target: StableForkTarget;
      goalBoundary: StableForkGoalBoundary;
    }
  | { ok: false; reasonCode:
      | "guard.forkAssistantOnly"
      | "guard.forkTargetNotStable"
      | "guard.forkTargetAmbiguous"
      | "guard.compactOperationLock" };
```

The only legitimate objective is to... `completedSuccess` ** Final paragraph of regulation turn **The new data is based on a durable turn anchor; Old data only message/turn Boundaries only when fallback.

At the end of the new data, ansistant anchor must `TurnComplete` Raw message security, terminal and visible before release `goalBoundary`.`goalBoundary` The default represents historical data only; No new data must be written `{ kind: "none" }`, do not use the parent current goal guess fork point state. `snapshot.verificationEntryIds` Only the transcript baseary that has been durable before.

- The goal can be stabilized earlier when it comes to the initial turn, foreground subagent, goal communication, goal verifier running.
- Compact remains global operation lock.
- streaming/interrupted/failed Partial, Middle Asistant, user/tool/timeline They all refused.
- Running fork only stable transfer, fork point config, fork point goal; Do not copy Queue, active/background Work, coordination inbox, no renewed workspace, continuing running.
- completed/idle The existing workspace checkpoint behavior does not expand.
- The same. `sourceCommandId` Try again to return the same child.
- E10/FX08 Logical copying of the toolbar, the final assistant after the result and the resulting document fact of the turn cannot be stopped by the "last Raw assistant message".

## Delta and Final NonVariance

```ts
type ConversationDelta =
  | { op: "row.appended"; row: ConversationRow }
  | { op: "row.upserted"; row: ConversationRow }
  | { op: "row.removed"; fromRowId: number }
  | { op: "row.delta"; rowId: number; path: StreamablePath; append: string }
  | { op: "state.updated"; patch: StatePatch };
```

No, coalesce. `row.removed`;`state.updated` Only the whole of the key level replacement; tream path is closed white list. Any structure that cannot be safely expressed, butffer exceeding the limit or seq is sent snapshot resync, which is not introduced in UI to compensate reducer.

Final non-variable: each submission must and can only be made `queue / guided row / transcript / explicit rejected|failed|discarded` One of them; At no point can "UI be emptied, but there is no record of authority".
