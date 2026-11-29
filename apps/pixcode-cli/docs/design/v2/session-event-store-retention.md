#Session Event Store retention policy (turn window elimination of memory event store)

Status: **Confirmed, implemented according to this spec**

## question

Each PixCode Protocol session record holds an in-process `InMemorySessionEventStore`. It does two things:
Assign each `SessionEvent` a `sequenceNumber` (the unique sequence source of truth for live/replay/snapshot), and give
Legacy playback, V4 cold recovery, rewind/fork/checkpoint provide event reading.

The problem is that it permanently resides transient events such as `model_streaming` (token-by-token), `tool_call_progress` and the same frequency as the message flow.
`append` also copies the full amount of `[...events, e]` each time. During the session, the memory grows linearly by token, and the GC pressure is O(n²)
Growth; desktop legacy `session/subscribe` also makes the session permanent and not recycled. The superposition of the two means "the more you use it, the bigger it gets."

## in conclusion

Only the **retention policy** is changed, the `SessionEventStorePort` interface, the sequence number allocation position, and the objects received by the live sink are not changed.

1. `append` in situ `push`; `getLatestSequenceNumber` is returned by an independent monotonic counter and no longer takes the "last remaining event".
2. Transient events (`TRANSIENT_SESSION_EVENT_TYPES`) are bucketed by `turnId`. turn ends (`turn_complete` / `turn_error`)
   The next `turn_started` is not eliminated immediately; all transient buckets that have completed the turn are eliminated when the next `turn_started` arrives (one turn lag).
3. Time guarantee: the turn has ended. If there is no subsequent turn within `SEALED_TURN_TRANSIENT_GRACE_MS = 120_000`, the existing turn will be borrowed by the protocol server
   The 60s resource sampling beat call `pruneSessionEventStores()` is eliminated. The reason is that the subagent sub-session has only one turn and can never wait.
   Next `turn_started`; the last sub-session of the real machine left about 10,000 deltas until the record was recycled by the pool. Turns in progress are not affected.
4. The number of non-transient events is retained, but when the sealed turn is eliminated, **metadata slimming** is performed on `model_request` (see the next section), and the remaining non-transient events are retained permanently as they are.
5. Call `deleteSession` when the session record is released (`session/close`, creation failure, idle deactivation).
6. The reserved modes are construction parameters: `turn-window` (default) and `unbounded` (rollback/control test).

### model_request Metadata slimming (revised on 2026-09-30)

The original article 4 states that "the number of non-transient events is of the same order as messages and has a compact boundary", but the actual measurement does not hold true: `model_request.payload.messages`
It is the **complete context** sent to the model for each request. Each tool iterates one item. compact only truncates the context of subsequent requests and does not recycle old events that have already resided.
After 214 rounds (99 compacts) of the same session, the measured CLI GC heap linearly increased from 102MB to 264MB, and the event store resident increased by about 150MB.
The body is the messages of these historical requests.

There are no readers for `messages` in the memory store:

| Reader | Fields used |
| --- | --- |
| `bootstrap/src/pixcode-protocol/session-mapper.ts mapModelRequestPayload` | Only use `messages.length` (and the comment clearly does not push the full context to the desktop) |
| `core/src/runtime/methods/usage-observability.ts` | Use timestamp only |
| `tui/src/app-events.ts` | Set status only |
| `server-operations.ts` title filter | only use `querySource` |
| debug analyzer (`packages/debug/server`) | Read the JSONL written by the event sink, **does not read the memory store**; the live sink still receives the complete event |
| rewind / fork / checkpoint / V4 projection | do not consume `model_request` |

Rule: When the `turn-window` strategy eliminates a sealed turn (the same turn lags/the time beats), the `model_request` of the turn is
The resident copy is replaced with a new object (`slimRetainedModelRequest`) that removes `messages` and adds `messageCount` to `payload`; the event itself,
`sequenceNumber` and other payload fields remain unchanged, and the object returned to the live sink by `append` remains unchanged. In progress turn and `unbounded`
The schema remains intact with messages (test doubles and control tests rely on it to assert request traces). `mapModelRequestPayload` reads `messageCount` first,
Compatible with older full payloads.

### Why is it lagging by one turn?

`appendEvent` first `eventStore.append`, then writes the message to sqlite, and then notifies the live sink. The news may not have been placed when the turn has just ended;
V4 cold recovery will fall back to memory transient event text for unpersisted turns. Wait until the next turn starts (the user sends another message), the previous
The turn message must have been persisted. It is safe to eliminate it at this time, and there is no need to feed the persistence result back to the store. The price is that more is always kept in memory.
A transient event that has completed a turn, which is a bounded constant.

## Timing

```text
turn 1 started ──► delta ×N ──► model_complete ──► turn_complete ──► turn 2 started ──► ...
     │               │                                   │                 │
     │  retain       │  retain (turn 1 open)             │ seal turn 1     │ evict turn 1 transient
     │ │ │ (still retained) │ open turn 2
seq 1 2..N+1 N+3 N+4 (the counter does not roll back)
```

## Contract (dependencies verified one by one before implementation)

| Dependencies | Source | Constraints |
| --- | --- | --- |
| seq single source | `core/src/runtime/methods/events.ts` `appendEvent`; `v4-gateway.ts normalizeRuntimeEventSequence` according to raw seq continuous drain | Transient events are still allocated seq through the store and handed over to the live sink as they are |
| `getLatestSequenceNumber()+1` appends new events | `assistant-feedback-persistence.ts`, `v4-bridge.ts` | The sequence number comes from an independent counter, elimination does not fall back |
| V4 cold recovery cursor | `v4-bridge.ts loadPersistedEvents`: originally used `max(events.sequenceNumber)` | Changed to `getLatestSequenceNumber` synchronously with `getEvents` (`Promise.all`, no await between the two calls, consistent snapshot) |
| legacy protocol seq | `server-operations.ts getProtocolEventSeq` with record level `seqBySourceEventKey / lastSeq` | ​​Protocol seq of obsolete events still remain on the record, playback just skips them, seq continues monotonic |
| V4 Projection | `product-projection.ts` only consumes `model_streaming` in `isRunning()`; `cold-event-merge.ts` lists `model_streaming / model_complete` as transcript-derived, completed turn synthesized from messages by `transcript-hydration.ts synthesizeEventsFromMessages` | In-progress turn must be preserved; completed and persisted turn's transient events are redundant |
| `model_complete.content` carries the full text | `contracts/src/events/session.events.ts` | The text that completes the turn does not depend on delta |
| reducer / rewind / fork / checkpoint / file-changes / subagent sub-session | Each consumer only filters low-frequency types | not affected |
| legacy playback `session/events` / `session/subscribe afterSeq` | ​​`server-operations.ts readProtocolSessionEvents` | **Behavior change**: `model.streaming` batches of completed turns are no longer played back; legacy text always comes from snapshot messages / `session/messages`, `ModelComplete` itself is not mapped as a protocol event |

## Transient event collection

`TRANSIENT_SESSION_EVENT_TYPES = { model_streaming, tool_call_progress, streaming_tool_ledger_updated, model_network_status }`,
Single provenance `@pixcode/contracts`. If the event type is added at the same frequency as the message flow, it must be added to the set at the same time and the reducer ignore assertion must be added.

## Independent release boundaries for call and playback caches

- V4 raw event reuses `slimRetainedModelRequest` when cached into the database, retaining the ID, serial number and messageCount, and does not modify the complete live input. The EventStore replacement object cannot release old objects already held by other caches, and each holder must slim down on its own.
- Each model call has a releasable status sink. Clear runtime, events, and callback references on success, exception, and cancellation when leaving scope. ALS copies can preserve the sink shell but cannot extend the turn data life. Late status after release will no longer be written; operations that have entered publish before release can be completed.
- Normal calls, compact, headers, target validation, workspace text generation and sampling use the same release bounds.
- Regression covers raw cache and live input isolation, consecutive sequence numbers, late status after completion, and events/runtime can be recycled by GC when sink shell is retained.

## Observation

`getStats()` return `sessions / events / evictedEvents / retainedTransient`, with process memory local diagnostic log
(repository root `docs/monitoring/memory-diagnostics-log.md`) write `eventRows / eventEvicted / eventTransientRetained`,
The effectiveness of the strategy can be directly verified online.

## accomplish

- `packages/contracts/src/events/session-event-retention.ts`: transient collection + pure state machine strategy
- `packages/contracts/src/events/in-memory-session-event-store.ts`: store implementation (`@pixcode/adapters/storage` continues to re-export the factory with the same name)
- `packages/bootstrap/src/pixcode-protocol/server-types.ts`: `deps.createSessionEventStore(sessionId)` injection point, default turn-window
- `packages/bootstrap/src/pixcode-protocol/server-operations.ts` / `session-residency.ts`: record release call `deleteSession`
- `packages/bootstrap/src/pixcode-protocol/v4-bridge.ts`: cold recovery cursor modification counter
- `packages/core/tests/test-event-store.ts`: Test substitutes are changed to reuse contracts implementation (`unbounded`) to eliminate substitute drift

## Acceptance Case

| Case | Setup | Assertions |
| --- | --- | --- |
| RET-001 | turn-window strategy | turn transient event in progress retain; `turn_complete` will not be eliminated after `turn_complete`; `turn_started(T+1)` will eliminate T; non-transient will never be eliminated; `rewind_triggered` will not trigger elimination |
| RET-002 | store append and eliminate | `getLatestSequenceNumber` does not fall back; `append` returns seq strictly increasing; `getEvents` is ordered by seq |
| RET-003 | store | `getEventsAfter` only contains transient states within the window ∪ All non-transient states; `getStats` is reset to zero after `deleteSession` |
| RET-004 | unbounded and turn-window run the same event sequence | non-transient events are exactly the same as seq, only the number of transients is different |
| RET-005 | 50 turn × 200 delta | `getStats().events ≤ non-transient + 2 turn of transient` |
| RET-006 | Protocol server + fake app | The injected `createSessionEventStore` is used; `deleteSession` is called after `session/close` |
| RET-007 | Protocol server two turns | The first time `session/events` contains turn 1 delta; after turn 2 starts, playback does not contain turn 1 delta, seq is strictly incremented, `eventSeq` does not roll back |
| RET-008 | Strategy: sealed turn has no successor | `collectExpired` is empty in grace. The turn will be handed over after grace and only once; if the successor turn arrives first, it will not be handed over again |
| RET-009 | store: one-time session | `pruneTransientEvents` will eliminate its transient events after grace, and the sequence number will not be rolled back; ongoing turns will not be affected |
| RET-010 | Protocol server: turn ends without successor | `pruneSessionEventStores(now + 3min)` eliminates the delta of the turn, `session/events` playback no longer contains `model.streaming` |
| RET-011 | store: turn-window two turns | After turn 2 starts, the `model_request` of turn 1 has no `messages` and `messageCount`, which are equal to the original length, and other fields and seq remain unchanged; the `model_request` of turn 2 still contains complete messages; `append` returns an object containing complete messages; unbounded mode does not slim down |
| RET-012 | session-mapper | The `messageCount` mapped by the slimmed down payload is the same as the full payload |
