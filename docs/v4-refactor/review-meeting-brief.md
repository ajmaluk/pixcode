# V4 Reconstructed Review Draft: Conversation Status Consistency and Multi-end Agreements Consistency

- Objective of the meeting: To assess whether the re-engineering of v4 will systematically address the problem of inconsistent status, weak net restoration and remote/local protocol forklifts.
- Scope of discussion: Conversion product projection, command model, subscription restoration, transmission back pressure, dektop continuous and web remote unified border.
- No scope to discuss: Specific UI visual adaptation, final TypeScript name for individual fields, relay business adaptation.

## Background

A large number of bugs used to be used for conversion appear to be scattered: repeat messages, misplaced timline, missing update half-messages, stop inconsistent, lost access window after remote re-control of mobile phones, lost or sent over again. But behind them is the same structural problem:**conversion does not have a single source of authority.**

Now, renderer, service, host, desktop main, mobile replay mirorr all maintain a part of the operating state at different levels. STream and snapshot are also written into UI memory, which requires after-action consolidation, compensation and guesswork. This model can still be maintained by patches under local short links, but it's on web, mobile remote control, remote workspace, seconds. RTT, refreshing/disconnecting the network environment, magnifies the time-series difference into the product bug.

The target for v4 is not to add a new backbar to each of the bugs, but to replace the definition with:

```text
CLI/agent runtime is the single source of truth
  -> Generate Conversation Product Projection
  -> host only does forwarding, buffering, backpressure and recovery scheduling
  -> desktop / web / mobile all only render the projection and submit the command intent
```

Core change sentence: ** Client downgraded from "State reducer" to "Proposer of projector + code".**

## Previous issues and corresponding improvements

| The question before.                                                                               | It's a phenomenon                                                                               | v4 Corresponds to Improvements                                                                                                                                                                                                 | Evaluation of acceptance points                                                                                            |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| Renderer RAM is one of the facts of the review, sstream and snapshot double-written message arrays | Refresh and omit messages, repeat messages, Timeline error, turn group needs patches            | CLI Side Generate `ConversationProductProjection`, rows, turn, actionAvailability, sessionControl It's all an authoritative projection. Client received snapshot whole replacement, received delta only continuous application | UI no longer extrapolates turn and button status from flat messages; The same event is stable after play                   |
| Action Guard scattered in UI and operation                                                         | `canStop`,`canFork` Unsatisfactory, queue route, multiple-end button status                     | All actions that change the profile are unified to command incent; CLI Adjudication by projection and rule module, return ACK                                                                                                  | Any client sees the same actionAvailability; Repeat stop/Permissions to respond to silence.                                |
| Breakline restores multiple paths, and base level and UI status are different.                     | The old snapshot and the new stream are not available after the cell phone plays gap            | Harmonization `subscribe(topic, base?)`: base valid continues, case invalid snapshot; `logEpoch + seq + subscriptionId` Clear intergenerational.                                                                               | The late arrival of old subscriptions to the frame silently discarded; Disconnect only triggers single-flight resubscribe  |
| HF delta directly through relay and IPC Client side only allows approval                           | Weak subnet frames are skyrocketing. RTT Zoom in, cell phone power and frame loss.              | Move to the host channel layer, topic declaration before batch coalesce/resync; The frame is only responsible. ACK Heart beats, reconnections and jamming signals.                                                             | A round of output from "per delta one frame" condensed to deliver by window; Snapshot when spilling, not random frame loss |
| Desktop continuous and mobile capability are two code paths                                        | Local and remote controls are inconsistent. One end is easy to break the other.                 | Use the same set of topic / snapshot / delta / command protocols, and keep the difference as a full profile parameter                                                                                                          | Client apply logic doesn't matter; default custom, mobile default available, but same as last                              |
| Remote controller relies on extra bridge/mirror Semantic                                           | Cell phones are like a sideline client, easily bypassing the locals. host/runtime Boundary      | Keep remote control. shared-host Attachment: relay and desktopmain `rpc-frame` The phone, the attach. It's on the desktop. local/remote host                                                                                   | relay/main Do not sink atsk, sstream, queue, snapshot business state                                                       |
| queued program and optimistic UI maintained from local memory                                      | Photo by Flickr user @Ambassy. ACK I lost my pending, I stopped, I did it again by inspiration. | Comand tape `commandId` Authority row/queue Item `sourceCommandId`; Overlay, just press. commandId Show, never enter real data.                                                                                                | The starter must also read its own authoritative results from subscription, overlay by projection                          |
| workspacePath Used in semantic identity isolation.                                                 | SSH/WSL/Docker Serial status when workingspace with a remote                                    | All Identity/Segregation Key Use `workspaceIdentity?.trim()                                                                                                                                                                    |                                                                                                                            | workspacePath`Path execution is still only used`workspacePath` | Remote workspace Bridge, snapshot, queue, own company |
| Current bug lacking recapable protocol level evidence                                              | The repair relies on manual recurrences and UI guesses, and returns are easy to miss.           | Construction of gold testing and network mixing devices: snapshot atomicity, end-state consistency, duplicate/late frame processing, guard co-source with prevention                                                           | For each type of history bug corresponds to a protocol not variable or reducer case                                        |

## Status Ownership

v4 First, make it clear who owns the state. The source of the non-sync state is not the lack of a sync code, but the fact that multiple layers feel they can write a conversion.

```text
CLI / agent runtime # The only source of truth for conversation, responsible for cutting raw events into product-visible states
|-- canonical transcript # Authoritative conversation record, including user input, assistant output, tool results and other permanently recoverable content
|-- runtime facts # Current running state facts, such as active work, pending permission, token usage, background tasks
|-- event log / logEpoch / seq # Incremental recovery water level, used to determine whether the client can continue to delta, or whether it must pull the snapshot again
|-- command guard and idempotency # Serial judgment, idempotent deduplication and guard judgment of command to avoid multiple terminals deciding whether they can be executed.
`-- Conversation Product Projection # Authoritative product projection for UI, normalizing transcript/runtime facts into renderable views
    |-- rows # timeline row list, authoritative source to solve turn grouping, message attribution, virtual scrolling key
    |-- actionAvailability # Currently available action collection, such as canStop/canFork/canRetry, to prevent the UI from scanning the status guess button by itself
    |-- inputRouting # Input routing decision, determines whether new input is executed immediately, enters the queue, or is rejected by guard
    |-- sessionControl # session top-level control state, such as phase, sessionEnded, stopState, lastError
    |-- queue / pendingInteractions / backgroundWorks # Queue, waiting user response items and background work list, refresh/multiple terminals are all restored from the same projection

Host / service # app side connection and service layer, responsible for transmission, subscription, buffering, no new conversation product semantics
|-- topic subscription registry # Record which topics each connection is subscribed to, and the corresponding subscriptionId/visibility/profile
|-- per (connection, topic) flush buffer # A short-term sending buffer for each connection and topic, used for batching, current limiting and soft state of disconnection and discarding
|-- coalesce / conflation / backpressure # Merge delta according to topic rules, retain the latest status, and adjust the sending rhythm according to transmission congestion
`-- no new conversation product decision # Explicitly prohibit host/service from judging turn ownership, button availability or session product status

Renderer / Web / Mobile # The client is only responsible for displaying and submitting intents, and cannot be the conversation fact source.
|-- render projection # Render authoritative projections such as rows/sessionControl/actionAvailability issued by CLI
|-- send command intent # Submit the user action as a command and let the authority decide instead of directly changing the fact state locally.
|-- optimistic overlay by commandId # Use commandId for local immediate feedback, and wait for the authoritative row/queue item to come back before closing.
`-- local-only UI state # Only keep the local interaction state that does not affect the conversation fact
    |-- draft # Input box draft, which belongs to the local experience of the current client and does not participate in multi-terminal fact synchronization
    |-- scroll anchor # Scroll anchor point and visual range, use rowId to restore the reading position, without changing the session content
    |-- hover / focus # Mouse hover, focus, selection and other instantaneous interaction states only affect the current interface
    |-- pane layout # Layout preferences such as split screen, panel expansion and collapse, etc., belong to the local display state of the client
```

The proceeds of this boundary are that the syntax of the product of the conversation only needs to be CLI Reducer and protocol test proved once. Disktop, web, and mobile no longer write a set of logic for how to spell stream into dialogue.

## Subscription, Restoration and Weak Web

This section deals with: **The client has broken, refreshed, or the new device is first opened, how to re-track CLI The state of authority is aligned.**

v4 No more three separate recovery logics for "uploading" "disconnected reconnection" "New Sweeping on mobile phones". All clients do only one action: subscribe to the current conversion topic. The difference lies only in whether the client has a credible old state in his hands.

```text
Client Local State Subscription Request CLI Verification
------------                         --------                         --------
no old state
  For example, refresh, open a new device -> subscribe(topic) -> send a complete snapshot

There is an old state and the water level W is remembered.
  For example, come back after a brief disconnection -> subscribe(topic, base=W) -> If W is still valid, only the deltas after W will be supplemented

There is an old state, but the water level is too old or has changed generationally
  For example, after being disconnected for a long time, the CLI restarts -> subscribe(topic, base=W) -> abandon the old state and resend the complete snapshot.
```

Several of the words here can be understood in terms of words:

```text
topic = Which conversation to subscribe to, such as conversation/<sessionId>
snapshot = the complete current picture calculated by the CLI at a certain moment
delta = incremental change since the last water level
seq = the water level of the CLI event stream, indicating "what event number have I seen?"
logEpoch = the generation of the CLI process/event log. If the generation changes, it means that the old seq cannot be continued.
base = The client tells the CLI: "I have the same picture at the time of logEpoch=X, seq=W"
```

The real key is this nonvariant:** Only if the client actually holds a consistent image of the seq=W moment is it allowed to take it? `base=W` Go to renew the increment.**

So the chain is back:

```text
Short network interruption:

The client still retains the screen (seq=120)
  -> Subscription with base=120 after network recovery
  -> CLI judgment 120 is still in the retention window
  -> Only deliver deltas of 121..now
  -> The client is connected and the screen is not interrupted

Refresh / new device / long disconnect:

The client does not have a trusted picture, or the base has expired.
  -> Without base, or even with it, the CLI will judge it as stale.
  -> CLI delivers snapshot(seq=now)
  -> The client replaces the local projection as a whole
  -> Continue to receive deltas from the seq of the new snapshot
```

The client, after receiving the frame, does not guess, does not fill the hole, but only follows these five lines:

```text
1. The subscriptionId does not match -> This is a late frame of the old subscription and is discarded directly.
2. The payload is snapshot -> replace the current projection as a whole and do not merge with the old array.
3. toSeq <= local seq -> Duplicate frames or late frames will be discarded directly.
4. fromSeq != local seq -> There is a break in the middle, re-subscribe to get the snapshot
5. fromSeq == local seq -> water level is continuous, safe apply deltas
```

Weak webs recover in two layers:

```text
Jitter from a few hundred milliseconds to a few seconds
  -> @pixcode/rpc uses ACK / heartbeat / reconnection and replay to solve the problem
  -> Conversation topic is not aware, seq is continuous

Refresh, long disconnection, relay/mobile page reconstruction, CLI generation changes
  -> Conversation topic is solved with subscribe(base)
  -> If base is available, fill in delta, if base is unavailable, use snapshot
```

It's the easiest thing to do right now: the end of the phone is holding an old picture and continuing to spell new stream, and finally UI shows a little bit of it. CLI Never recognized the status of the conversion.

## Protocol merge: Replay and Continue

v4 The protocol model that you want to merge is not the correct word for all ends.

```text
The same set of protocols:
  topic = conversation/<sessionId>
  snapshot = current complete projection
  delta = row/state patch
  command = user intent
  ack = accepted / rejected / stale / duplicate / failed

Different delivery profiles:
  desktop continuous
    - Local MessagePort default
    - Low latency, high streaming granularity
    - Maintain direct continuous live link

  web remote replayable
    - relay / weak network default
    - Larger flush window
    - Mechanical products such as tool output use less flow type and more use of final state closing
    - Use snapshot + replay to restore after disconnection
```

So, desktop goes the same way as Mobile. `subscribe/apply/command` semantics, but delirious profile is a list of parameters:

```text
model event stream
  -> CLI reducer generates authoritative projection delta
  -> host channel layer coalesce by subscriber profile
  -> @pixcode/rpc is responsible for frame-level ACK/heartbeat/reconnection replay
  -> The client renders using the same apply algorithm
```

This allows for two constraints at the same time:

- Desktop end is not contaminated with cell phone replayable semantics and remains a continuous main link.
- Cell phones do not bypass replayable to restore borders, big Gap must be aligned after snapshot.

## Long-range border with local links

Remote V4 should not turn relay or desktop Main into a business status layer. The fact remains that... shared-host attachment:

```text
mobile /remote
  -> external relay: auth / pair / heartbeat / payload relay
  -> desktop main: workspace bridge and rpc-frame routing
  -> existing host process
  -> services / runtime / task persistence
  -> CLI / agent runtime
```

This means:

- Relay, it's just passing through. `rpc-frame`, does not solve questions, sessions, sstream, queue, snapshot.
- Only do antachment scheduling, do not hold a conversion state.
- Cell phones can't be independent for remote control. Agent I can't create a new independence. SSH/WSL/Docker session.
- The bridge, snapshot, queue, own company must pass through. `workspaceIdentity` and `remoteSessionId`.

## It's not like you're a big fan.

The client for v4 is not a writer, but a proponent:

```text
UI action
  -> command(commandId, clientId, sessionId, baseRevision, type, payload)
  -> CLI guard / dedupe / enqueue / execute
  <- ACK
  -> projection delta
  -> UI uses sourceCommandId to close overlay
```

Design focus:

- `accepted` It's only on the side of authority that it's accepted, and it doesn't mean UI can write real news locally.
- Overlay only for instant feedback, press commandId Mount, never merge into rows.
- Authority userInput ♪ Row, queue itsem, timeline marker ♪ `sourceCommandId`.
- Unsuspected after disconnection used `commands/query` Reconcile, not blind reissue.
- Multi-end and co-generation CLI Serial ruling, no. OT/CRDT.

This model harmonizes the boundaries between " continue sending " and " restore play ": continue is command, replay is resumed subscription. Both of them revolve around the same projection closing, and no longer a local queue plus a remote-controlled mirror stream.

## Landing phase

It is recommended that the review confirm, in accordance with four paragraphs:

| Phase                                       | Objective                                                                                                  | Main products                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Chase 0: Final protocol                     | Fixed-state ownership, topic five packages, command ACK, delivery process and no variables                 | Update field specifications, case datalog, coverage matrix, golden test list |
| Phase 1: CLI projection                     | Put the rows, actionAvailability, sessionControl, queue, etc. CLI reducer                                  | Reducer, schema, snapshot, sourceCommandId anchor                            |
| Phase 2: Subscriptions Restore and Transfer | Harmonization subscribe/apply Production ACK/Repeated/back pressure, remote control maintained shared-host | topic runtime, coalesce, logEpoch, subscriptionId, chaos test                |
| Phase 3: UI Tilt                            | UI delete local reducer and extrapolate logic, render only case + overlay                                  | v4 Chat store, virtual scroll rowId Anchor, old chain delete plan.           |

## Priority issues for the review

1. Whether or not to approve."CLI "Projection is the sole source of authority for product fact"?
2. Whether or not to approve the "Consolidation of Agreements" = the same set topic/command/apply, the end difference is expressed only in the description profile"?
3. Whether or not to approve "do not do" per-client Offline queue, break/ refresh snapshot restored?
4. Whether to accept 'relay and desktop Main 'to not sink task/session/stream Business state?
5. If you have a common inbox / queue, you can recover the breaker. host/CLI Process exit does not promise to continue. `sourceCommandId` Waiting to shut up?
6. G-12 value datalog and G-13 Does the power of attorney make Phaase 0 a mandatory addition?

## Expected income

- - test.
- Web and mobile phone weak webs no longer rely on UI guessback, refreshing and disconnecting are routine subscription paths.
- Remote controller shares the same protocol model with local links, while retaining the difference border between desktop continuous and mobile replayable.
- host/relay/main The role is lighter and the state is no longer spreading in the repeater layer.
- Following the addition of an end form, you need only implement the transition and capability, without rewrite the review reviewer.

## Association Documents

- [V4 Reconstruct README](./README.md)
- [PixCode Protocol v4 field level instruction](./10-protocol-spec.md)
- [Subscriptions and Restores](./04-sync-and-recovery.md)
- [Transfer and back pressure](./05-transport-and-backpressure.md)
- [V4 Reconstruct Design Review](./design-review.md)
- [Web Remote Control External Relay Architecture](../web-remote-control/web-remote-control-architecture.md)
- [Task Realtime Sync](../web-remote-control/task-realtime-sync.md)
- [Cell phone remote command line](../web-remote-control-task-command-queue.md)
