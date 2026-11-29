# Transfer and back pressure: subscriber isolated, 1 MiB physical frame and atom resync

> Current facts (V4 fire v.3): current file file file, coalesce, bound subscriber buffer, physical fraction and restoration are the same transmission lines. Any limit is set. UTF-8 The true wire bytes after sequencing cannot be estimated using JavaScript characters.

## 1. Layers of boundaries

```text
CLI authoritative event log / projection
          │
          v
per subscription publisher
  profile filter -> coalesce -> calculate op/UTF-8 bytes
          │
          ├─ ≤500 ops and ≤max(1 MiB, snapshot upper bound) ──> logical TopicFrame
          └─ Limit exceeded ──────────────────────────────> Clear buffer + needsResync
                                                    Only the latest snapshot will be generated next time
          │
          v
wire v3 encoder
  logical ≤ physical budget ──> complete envelope
  oversized snapshot/resume ──> fragment envelopes (≤1 MiB each)
          │
          v
connection transport
  onSaturated / onDrained, ACK, heartbeat, short replay
          │
          v
owning attachment port only
```

Trigger signal in. connection/transport Level, decision of demotion at level:

- Only report `onSaturated/onDrained`, does not parse topic, seq or snapshot;
- Publicsher knows what deltas can merge and when they have to snapshot;
- relay/main Only pass-controlled signals and payload, not holding conversion butner or restoring the state;
- One subscription's buffer, resync or assembly can never block another subscription.

Publicsher does not advance water levels when " generating logical water ". It has to keep a stable service, only after all its physical applications have been accepted

```text
committed sentSeq=N
  -> reserve R(frame=(N,M], logicalFrameId=L)
  -> encode R -> wire[0..k]
  -> emit every wire
       sync enqueue failure: keep R, sentSeq remains N
       all admitted to this connection queue: commit R, sentSeq becomes M
```

Same service must be maintained before retrying `logicalFrameId` and logical JSON No change. New Event Entering post-reservation buffer; The old service cannot quote variable buffer. Unsubscribe or reformulate the late commission by using the source token. `Writable.write() === false` (a) Only means back pressure, not rejection; An enqueué was not able to make a difference. EPIPE ................................................................................................................................ subscribe/resync Restore.

### 1.1 Subscriptions per code workflowRuns Growth Top

Keeps the active op in log. Every subscription remembers whether it's stated when you shake hands. `workflowRunDeltas` ([10-protocol-spec.md](./10-protocol-spec.md) § 2), encoding by subscription decision at the time the fan is out, with profile:

- Direct receipt by the author of the statement `workflowRun.updated / workflowRun.removed`(Same document §4.5).
- Undeclared parties were wiped out in each batch: all `workflowRun.*` Op discard and place a whole key at the last position `state.updated{workflowRuns}` value of current authoritative projection and press the old border pliers - each run only the pre 256 node and the first 256 inactors, and anything will be reduced. `truncated: true`. The "Front N" is the product of the old reducer rejecting the new semantic, the old reading end `.max(256)` So just right through. To undeclared parties the snapshot frame is applied to the same plier.
- When replayed from the retention log, the "current" status is newer than history: acceptable - finalist, simply skipping the middle, as is always done for coalesce.

The difference between the two ends is in code and not in code: continuous under the same code remains consistent with the endpoint of replayable (§ 2).

Public ingest of a workflow process event without the whole `JSON.stringify` Authority snapshot to judge the 16MiB cap: `snapshot Byte upper bound + This time op of UTF-8 byte + constant <= upper limit` (a) To be released from the upper bounds and to be added to the local surface (one time); upsert/patch At most let snapshot increase its own bytes and the upper boundary is set), otherwise it falls back to the slow path of precise measurement, which re-calibrates the upper boundary. It's the same caliber of the current speed path, not the second set of accounts.

## 2. Delivery profile injected by a credible connection

The UI and subscribe parameters do not contain the profile. connection-scoped Facade is based on the creditable injection of the host. `clientMode` Select only profile:

```ts
const DELIVERY_PROFILES = {
  continuous: {
    // desktop, including SSH/WSL/Docker windows
    flushWindowMs: 30,
    streamPaths: { text: true, inputText: true, "output.text": true, summaryText: true },
    streamOutputCapBytes: 262_144,
    toolProgress: false,
  },
  replayable: {
    // mobile remote / WebSocket
    flushWindowMs: 150,
    streamPaths: { text: true, inputText: false, "output.text": false, summaryText: false },
    streamOutputCapBytes: 0,
    toolProgress: true,
  },
} satisfies Record<string, DeliveryProfile>;
```

I'm sorry, I'm sorry, I'm sorry. command/ACK I don't know. I don't know. Same authoritative sequence of events. continuous/replayable, the meso frame is allowed to differ, but the final client condition must be field-by-field. Flow events filtered by profile must be unfiltered to complete state `row.upserted` Or snapshot.

## 3. Hard border of Subscriber Buffer

Each subscription independently preserves the loss-prone; Counting times fixed to **policy time after coales**:

```ts
const MAX_BUFFER_OPS = 500;
const MAX_BUFFER_BYTES = 1_048_576; // 1 MiB
```

Normal drain is fully conditioned to meet both boundaries:

```text
coalescedOps <= 500
AND serializedLogicalPayloadUtf8Bytes <= min(max(1 MiB, wireSnapshotBytesUpperBound), 16 MiB - 64 KiB)
```

`500/501 op` with byte upper limit `Previous byte/Just right/next byte` They are all based on super-mechanical decisions. Multibytes UTF-8 Characters must be coded byte length; Prohibited `string.length`.

Byte limit take `min(max(1 MiB, wireSnapshotBytesUpperBound), 16 MiB - 64 KiB)`(2026-09-30 revised):

- `wireSnapshotBytesUpperBound` It is the current public domain of the 16 MiB Assembly gate maintained by wire snapshot (60 lines in the end) logical frame. We'll get to the outer layer. `16 MiB - 64 KiB`(i.e. `PROJECTION_TERMINAL_RESERVE_BYTES` Preserve) guarantee that the buffer will still be hit after the frame shell `<= 16 MiB` Assembly ceiling; Walking beyond the physical frame as usual.
- Reason for revision: Overflow means "to replace the backlog delta with a smaller snapshot". A single large delta (e.g. 3 MiB bash output tool row upset) will replace a single miB when it is more than 1 miB itself, snapshot will only be larger (the same line is still in the end window), but will allow the client to replace the whole, discard the already loaded historical line, turn navigator then reset the full page; This is how each round of a long session circulates (measured host) CPU 100%, 15 s+ per round). Snapshot is no more profitable than a buffer hour downgrade, only at a cost.
- Only if the buffer is really larger than the snapshot upper bounds (e.g. backlog updates fall on a large number of lines outside the back window) is downgraded. Op ceiling remains unchanged.

Conducting an atomic state transport at excess times of any boundary:

```text
draining
   │ buffer > limit
   v
needsResync
   ├─ Immediately clear the delta buffer of the subscription
   ├─ Discard the previously sent logical delta frame
   ├─ It is forbidden to continue sending delta
   └─ onDrained/Only take the latest authoritative snapshot when it can be sent
          │ snapshot successfully written to transport
          v
draining (following the new water level)
```

Here's the "discard" that happens in. RPC Transport before and recovered from snapshot; Transport accepted philical route does not do semantic discards. If the connection continues, keep only `needsResync` Marks, don't pile up multiple snapshots for it.

## TopicwireFrame: away from physical

`TopicFrame<S,D>` Still expresses an atom-apply logical rame. Use fire v3 `TopicWireFrame` Physical envelope:

```ts
type TopicWireFrame<S, D> =
  | {
      wireVersion: 3;
      kind: "complete";
      logicalFrameId: string;
      logicalFrameOrdinal: number;
      topic: string;
      subscriptionId: string;
      frame: TopicFrame<S, D>;
    }
  | {
      wireVersion: 3;
      kind: "fragment";
      logicalFrameId: string;
      logicalFrameOrdinal: number;
      topic: string;
      subscriptionId: string;
      fragmentIndex: number; // 0-based
      fragmentCount: number;
      logicalBytes: number; // UTF-8 byte number of canonical logical JSON
      checksum: { algorithm: "crc32"; value: string }; // Transmission integrity, not used for security authentication
      dataBase64: string; // current fragment of canonical logical bytes
    };
```

Normative limits:

- Every physics. JSON/RPC ** with full international** UTF-8 Sequenced size must `<= 1_048_576` bytes. The measurement takes the maximum of three actual loads: CLI NDJSON No, no, no, no, no, no. Channel/Socket event binary, mobile relay `data.payload.rpc-frame` Outer JSON(Channel bytes and base 64)
- Mobile relay is the most stringent outer layer at this time. Encoder has to be real. meter/(b) Two-part search decision fractions; `bridgeSessionId/recoveryId` Waits for a maximum of 256 characters to be used to measure the upper limit and the worst number width.
- Encoder must calculate the cost of envelope before deciding. `dataBase64` (a) The length of the fraction; Can't cut a miB payload first and put an envelope on it.
- Normal delta logical frame bound by subscriber bytes: `<=1 MiB` Let's go. `complete`; single large delta moves a buffer more than 1 miB (but not above snapshot) as large snapshot `fragment`.
- Super snapshot or resume log frame `fragment`; No, no, no, no. `(fromSeq,toSeq]` or apply semantics.
- Single logical frame maximum contains `1_024` (a) fragment; Schema, encoder and reassembler must fail to create a false identity. `fragmentCount` Trigger Unlimited missing-index/assembly Distribution.
- publisher assigns every subscription strictly incremental from 1 `logicalFrameOrdinal`; Retry Same service ordinal/id No change. I'm sorry, I'm sorry, but I don't think it's a good idea. Same ordinal exchange `logicalFrameId` It's typed protocol fine.
- The same logical frame must have the same profile `logicalFrameId/logicalFrameOrdinal/topic/subscriptionId/fragmentCount/logicalBytes/checksum`.
- encoder can be accessed at UTF-8 A code point cut from byte stread; Each piece is legal, base64, and the client has to go back to the original bytes and one more time. UTF-8 decode, decode, decode, decoding text is prohibited.

## 5. Assembly atomicity and 16 MiB cap

Client Press `(topic, subscriptionId)` Keep only active assembly, by `(logicalFrameOrdinal, logicalFrameId)` Recognize logical rame, maximum allowed:

```ts
const MAX_LOGICAL_ASSEMBLY_BYTES = 16 * 1_048_576;
const MAX_LOGICAL_ASSEMBLY_FRAGMENTS = 1_024;
const MAX_CONCURRENT_ASSEMBLIES = 32;
const MAX_STAGED_DECODED_BYTES = 32 * 1_048_576;
const ASSEMBLY_TIMEOUT_MS = 30_000;
```

```text
fragment 0 ─┐
fragment 2 ─┼─> staging assembly (store unchanged)
fragment 1 ─┘        │
                     ├─ Full film + bytes + checksum correct ─> parse/schema validate ─> atomic apply
                     └─ Missing chip/conflict/overrun/verification failure ─────> Lose the entire assembly ─> resync
```

The following acts are prohibited: first, an apply part snapshot, making fragment as an independent seq frame, assembly ultra-extended cut, and still trying to avoid a checksum.

Only once for each fragment, aggregated in a fixed fraction slot, is eventually spelled only once, thus the total complexity is O(n). Overtime from the first film and repeated film does not extend; Finish, Fault, Timeout and Consumer fail-closed abort must keep the route ordinal tombstone until unsubscribe/Intergenerational clean-up, no late rebirth of old films. More ordinal action assembly; Late after the low ordinal cannot reverse the subside. Same repeater no-op, the conflict repeats the assembly and produces typed fault. The same `topic/subscriptionId` New `logicalFrameId` Time, old assembly `proto.frameAssemblySuperseded` Visible closings; The number of simultaneous rounds, total stagging buttons or single logical ceilings, has been dropped, and health expulsions are prohibited.

The new input/annex admission will cause transferable authority to be programmed beyond 16 MiB. CLI Must return explicitly before admission `rejected` or `failed`(`proto.payloadTooLarge` Or to afault. Large generated in running tool/model Output cannot cut the entire snapshot pocket: tool output turn artifact ref and keep protocol provisions head/tail, the model text still breaks the ceiling to explicitly terminate the turn. No path can generate a semi-transmittable authority.

## Gap and Automatic Resync

`v4/conversation/resync` It's a production path, not a test-aided method:

```ts
interface ConversationResyncParams {
  subscriptionId: string;
  base: { logEpoch: string; seq: number } | null;
  forceSnapshot?: boolean;
}
```

The trigger conditions include seq Gap, failure assembly, publiciser overflow and reconstruction. Client rules:

1. `toSeq <= localSeq` Quietly forsake.
2. The first lap is only launched once. Requests are not repeated during the journey.
3. Resume and then gap, upgrade `forceSnapshot=true`.
4. reconstruction or CLI epoch automatically resets subscribe; New subscriptionId Old streams are not accepted until effective.
5. snapshot complete assembly replacement whole; No change before any fragment arrives.
6. `proto.frameAssemblyInvalidPayload`(Schema refusal) is** the failure of certainty**, an instantaneous non-rule 2/3 step: sent directly once `forceSnapshot=true` Stop and write if you refuse. `fault.subscription.contentRejected`. Full semantics 04-sync-and-recovery Closed rule 11.

## 7. Mobile raw RPC Physical envelope

The 1 MiB commitment of the topicwire cannot replace the physical boundaries of the mobile Raw Channel transport. 04D-3 Decoding of the desktop main and mobile web atoms to share existing atomic data: a Channel message must be encoded as follows before entering external replay transport-only payload; Global app parser accepts only new state fragment/ACK♪ Legacy single ♪ `rpc-frame` No longer a program compatible branch. Relay, just keep it as non-transparent. `data.payload`:

```ts
type WebRemoteControlRpcTransportPayload =
  | {
      pixcode_type: "rpc-frame";
      bridgeSessionId: string;
      bridgeGeneration?: number;
      recoveryId?: string;
      seq: number; // physical fragment seq
      messageSeq: number; // raw Channel message seq
      fragmentIndex: number; // 0-based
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

Normative boundaries:

- Schema has to start; Extra fields, unsafe integers, illegal transfers id/base64/checksum (a) Rejected without exception;
- `bridgeSessionId/recoveryId` Maximum 256 JSON-safe ASCII Characters;
- Encoder for final, uncompressed `{type:"data",payload,client_ts,server_ts}` JSON Make it real. UTF-8 Measuring, and using a split search to determine the size of decoded chunk; Transport id and numbers are measured by the maximum width of the agreement;
- Every final play JSON `<=1_048_576` bytes; raw logical Channel message `<=16 MiB` and `<=64` fragments;
- Only one active Raw message assembly for each side of the receiving side, starting with 30s timeout; (a) Impairment of incompatible payload refused before occupying/producement assembly;
- active/last-settled ..the same description of which is no-op, conflict, philical cap, metadata/length/base64/CRC typed transport value; Early philsical seq only cumulatively no-op Never again. Only once a complete verification has been successful will the atom be delivered.
- `seq/messageSeq` Here we are. `Number.MAX_SAFE_INTEGER` This post is part of our special coverage Global Voices 2011. Any new film or news calls for a new Bridge development, which is prohibited from bypassing or continuing to add up on unsafe integer numbers.

raw `rpc-frame-ack` Only confirm full Channel message is handed over to the peer parser/enqueue. It's not V4 company. ACK, and can't prove that the input has been completed, cleaned pending-command Registry or replacement topic resonc. only return if the first message is not fully delivered no-op # And don't produce # ACK; Re-send the latest message when it's finished `ackMessageSeq`.

### 7.1 Production acknowledged adapter

The same adapter also carries TX replay in one direction and RX assembly in another direction, but saves only the translation fact. Asktop Main and Mobile Web directly from owning Bridge MessagePort/Channel Received the copy:

```text
Channel send(raw)
  -> encode immutable physical batch
  -> reserve exact final outer bytes before first send
  -> local transport accepts frames
  -> wait cumulative rpc-frame-ack

rpc-frame fragments
  -> one-message assembler
  -> complete + synchronous Channel delivery succeeds
  -> queue latest cumulative ACK (ACK always flushes before data)
```

- TX first to final set of play JSON Bytes do admission, retain immutable watch; `send=false` No change. `seq/messageSeq`, same-bridge ♪ Reume never ♪ ACK Batch's first film is replayed without refreshing the oldest reservation time.
- Only create immutable final play JSON;`measureFrameBytes` and `sendFrame` Quote Same serializer/cache Not ACK Replay the same byte string to prohibit " Measuring one " JSON, actually send another JSON"or change the book of accounts due to time stamping.
- `unacknowledgedBytes` Is all uncumbered ACK Watch Final Uncompressed Outer JSON bytes; Default high/low Yes. `1 MiB / 256 KiB`, just `> high` and `<= low` , the status of the person is notified on each side.
- I'm not gonna let you go, so I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and I'm gonna go, and, and I'm gonna go, and, and I'm gonna go, and I'm gonna go, `8 MiB` Not with the first article ACK Back `45s` Restrictions; Crossing the border before sending half a logical message into typed degraded. reserve/flush/replay The entry and every PHysical payload must be synchronized before sending the message, and cannot rely solely on timer callback. RX after the first film `30s` Assembly deadline exists independently, duplicate does not renew.
- `8MiB / 45s / 30s` - Hard upper bases; Test or caller options can only be tightened and not relaxed.
- ACK `K` Release all at once. `messageSeq <= K`; Old ACK no-op Max, exceeding 'wholly-specified conflicts have been accepted locally ' messageSeq It's typed fine. ACK Payload does not itself enter the play accounting.
- Complete bytes only in sync `onMessage` You can't wait until you're back in line. ACK; Delever error, fragment fault, future ACK, byte/age Overflow triggers only once.
- queued ACK Only retain maximum possible value and take precedence over data flush; First Pending ACK Also bound by 45s age deadline, subsequent higher cumulative values may not be renewed. Send callback ACK, adapter has to serialize this re-entry path without miscalculation ACK or delete the watch that is being sent.
- New Bridge idity, triminal degraded and disposose clears old timesr, assembly citation, pending ACK With unacked watch; No breakover autoplay.

## Connection Flow Control

Transport exposed read-only convulsion interface:

```ts
interface ConnectionFlowControl {
  readonly unacknowledgedBytes: number;
  onSaturated(listener: () => void): Disposable;
  onDrained(listener: () => void): Disposable;
}
```

- `onSaturated`\_: suspending the connétion's public drain and continuing within the limits of each subscription itself; Unlimited subscription rotation `needsResync`.
- `onDrained`\_: equitable recovery `needsResync` Subscription prioritizes sending a newest snapshot, and other subscription is not reset.
- Cell phone, play. Get the signal through. shared-host attachment; relay/main Not saved ACK Conversion event.
- Local MessagePort can be degraded into never-ending straight-through, but it still uses the same interface and owning.
- Port close must clean up control registry, butter, assembly and listner.
- `PersistentProtocol` Declare only that the structure meets the public `ConnectionFlowControl` And, uh, protection mobile doesn't replace it.
- Use strict sideband to run through CLI, do not enter Channel deseriize:

```text
raw adapter SAT/DRN
  -> desktop main owning MessagePortProtocol.sendFlowState
  -> host attachment MessagePort sideband (only consumes control object)
  -> PixCodeAgentConnectionScope per-scope serial chain
  -> trusted v4/connection/flow {connectionId,state}
  -> CLI pausedConnections
  -> Only pause/resume the connection's conversation/index/config subscriptions
```

- ♪ Just the sideband ♪ `saturated|drained`; Most completed in port close `closed`.terminal RPC Caller can't just... transport-control method; remote trusted-host-relay Keep going downstream. connectionId Make a namespace.
- `saturated` Cleaning up the connection pending flush timer, ingest/coalesce Continue; `drained` Only immediately draw that condition, `needsResync` Subscripption by the publicsher natural priority snapshot; `closed` Just keep it up, owned facade disposes unsubscribe/registry Clean up.
- The same scope speed SAT→DRN Lines with promise chain, repeat state not to send RPC; New subscript ACK Syncs the current state immediately to its trusted connection/workspace route.
- 50 pending bugs reserved only for bootstrap/workspace/platform ♪ I'll be back in a minute ♪ `rpc-frame`/ACK By adapter exclusive replay ownership, never enters the second level of buffer.
- Both ends in `JSON.parse` Press Raw UTF-8 Bytes do `<=1 MiB` Hardlock. Permanent oversize is different from temporary socket unviilable; Oversize immediately typed fault/hard Bridge search, no more buffer.
- Only send generic when recreated Bridge `bridge-degraded: rpc-transport-fault`; checksum, gap, future ACK, oversize etc. specific typed reasonCode Only a secure local log cannot be uniformly disguised as fame lap.

### 8.1 Uploading attachments is not a logical frame fraction

Annex Bytes Walking Independent Business, Can't Put 20 MiB `dataBase64` One time. Channel/NDJSON After that, expect to see the mobile Raw adapter split: it can only be confined to play outer, not to host CLI NDJSON.

```text
UI high-level put(bytes)
  -> attachment/begin
  -> attachment/chunk x N       decoded <= 512 KiB / physical request <= 1 MiB
  -> attachment/commit
  -> artifact ref
```

- UI transfer default film long 384 KiB (separable by 3 except for the last, base64 not pedding) for workspace, Channel method/header And trusted carrier to leave space; The hard ceiling of the agreement remains 512 KiB decoed.
- Rendererhost Channel request with host CLI NDJSON Request is measured by actual parameters; Either more than 1 MiB immediately `proto.frameTooLarge`, cannot hand over oversized request to the lower level relay and then tear it down.
- CLI #Staggering decoeded bytes, # `20 MiB/upload`, active upload and global staged bytes; Only keep the digite chunk digest/There are bytes, no double counting.
- trusted `connectionId` Joined upload key. `closed` Clear the connection. `disposeSession` I don't know. TTL Expiry. CLI restart is naturally emptied from the process memory; None of these clean-ups produce artifact.
- Compit check complete chunk count, totalBytes and SHA-256 I'll write a copy of the report. Artificial content maintained data-URL form, but the base64 only CLI Memory/store boundary generation, no longer passing RPC. Successfully leave the result as "idemotency tombstone, committee" ACK Lost retry returns with ref, do not repeat the drop.
- abort aluminum, etc.; The upload failed by throwing it up from the call anchor and submitted to command has not yet taken place, so the text and attachment must be retained.

RPC It's... ACK The heart beats and short-term re-lays are only for detection and the switch of pipes: the same card dies. TCP/ws (a) Is reissued in the same place; New socket adjoining msgId Replay Not ACK Physical Africa, heavy on the end. Long or wide windows are still coming back. subscribe/resync.

## 9. Borders of acceptance and inspection

The protocol gold tests cover at least mechanically:

- continuous/replayable (a) The meso frames are different and the end-state field is consistent;
- `workflowRunDeltas` The final state of the declarant is an authoritative projection, the undeclared end is the same as the old whole key code (post-clip) and the same subscriber snapshot is the same as the extruder;
- buffer `500/501 op`;
- physical JSON/RPC `1 MiB-1 / 1 MiB / 1 MiB+1`;
- mobile raw RPC 1/2 multi-atomic reduction, duplicite tombstone, education meshmetch, `16 MiB/+1`,`64/65` 30s timeout;
- Multibytes UTF-8 (a) Crossing borders;
- fragment sprawl, repeat the same film, missing film, field conflict, checksum failure;
- assembly `16 MiB` It's just with the superbyte.
- Overflow followed by only the latest snapshot;
- Single large delta exceeding 1 MiB but not exceeding snapshot upper bounds continues to issue deltas (not whole replacement), and the client ' s end state corresponds to the full reset; Buffer downgrades when it exceeds the upper snapshot;
- Two transactions and subscriptions to the session slowphone resonc does not affect the desktop and the cell phone link never appears on the desktop `subscriptionId`.
- attachment 20 MiB exactly,20 MiB+1 pre-admission Reproject, piece by piece Channel/NDJSON envelope `<=1 MiB` and empty/missing/future/duplicate-conflict/checksum/ACK-loss/abort/TTL/close/restart Clean up.

These boundaries are a prohibition of correctness of the agreement, not of performance.
