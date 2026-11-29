# Memory Leak Fix Plan: Retention Policy for the CLI In-Memory Event Store

Status: **implemented** (for the spec, see `apps/pixcode-cli/docs/design/v2/session-event-store-retention.md`; the user confirmed one-turn-lag eviction. This document is retained as a record of the decision process)

Related: audit report `docs/analysis/memory-leak-audit-2026-09-03.md`; observability `docs/monitoring/memory-diagnostics-log.md` (landed; the `eventRows` counter is the before/after evidence for this item).

## 1. Audit Hazard Review and Priorities

| Priority | Process       | Hazard                                                                                                                                                                                                 | Growth rhythm                                            | Why it ranks here                                                                                                                                                                                                              |
| -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1**    | agent CLI     | `InMemorySessionEventStore` permanently retains every `ModelStreaming` (per token) and `ToolCallProgress` event, and append also copies everything with `[...events, e]`; nobody calls `deleteSession` | **One per token**, only growing during session residency | The only point growing at token frequency; every long session and every user hits it; the desktop legacy `session/subscribe` also pins sessions against reclamation, and the two together produce "bigger the more you use it" |
| 2        | main          | The `will-download` listener is attached to defaultSession and skips cleanup on window close                                                                                                           | +N closures per closed window                            | One-line fix, independent MR                                                                                                                                                                                                   |
| 3        | main          | `TaskRealtimeBus.streamBatches` does not delete non-terminal runs and replays them to new windows                                                                                                      | +1 per interruption/disconnect (≤512KB)                  | Few-line fix, independent MR                                                                                                                                                                                                   |
| 4        | renderer      | The shiki `tokensCache` has no eviction; streaming Edit writes one entry per chunk                                                                                                                     | +N per Edit tool output                                  | Add an LRU, independent MR                                                                                                                                                                                                     |
| 5        | renderer      | The task snapshot in-memory cache has no cap                                                                                                                                                           | +1 per task opened                                       | Apply the persistence layer's existing caps                                                                                                                                                                                    |
| 6        | host          | Bots per-task subscriptions are released only by in-stream terminal events                                                                                                                             | +1 per remote disconnect/crash                           | Extract `releaseTaskWatch`                                                                                                                                                                                                     |
| 7        | agent CLI     | Subagent child session publishers have no parent→child mapping                                                                                                                                         | +1 set per subagent                                      | Needs a parent-child mapping                                                                                                                                                                                                   |
| 8        | host/services | RPC disconnects do not reclaim pty / fs.watch; session close does not clear mirrored tables                                                                                                            | Per disconnect / per session                             | Structural; needs a unified boundary                                                                                                                                                                                           |

Items 2–5 are small changes and can each open an MR in parallel with this item; this document plans only item 1.

## 2. Fix Goals and Contracts That Must Hold

The fix changes only the **retention policy** — not the interface, not the sequence-number allocation location, and not the objects the live sink receives. Every item below is a fact read from the code; if any one does not hold, trimming cannot proceed.

```text
                        AgentRuntime.appendEvent (core/src/runtime/methods/events.ts:101)
                                       │ eventStore.append → assign sequenceNumber
                                       │ persistDurable → sqlite messages
                                       │ notifyEventSinks (live: V4 gateway / legacy sink)
                                       v
   ┌──────────────── InMemorySessionEventStore (adapters/src/storage/index.ts) ────────────────┐
   │ eventsBySession: Map<sessionId, SessionEvent[]>                                             │
   └──┬──────────────┬──────────────────┬──────────────────┬───────────────────┬────────────────┘
      │ getEvents    │ getEvents        │ getEvents         │ getEvents          │ getLatestSequenceNumber
      v              v                  v                   v                    v
 legacy replay      V4 cold restore          rewind/fork/         file-changes/       assistant-feedback /
 readProtocol-    v4-bridge:1506      checkpoint          subagent child sessions      v4-bridge:457
 SessionEvents    sourceEventSeq =    filter only            filter only            (+1 appends a new event)
 (server-ops:715) max(seq) ← risk     ModelComplete /      ToolCallResult /
 batches ModelStreaming                    RewindTriggered /    CheckpointCreated
 into model.streaming               CheckpointCreated
```

| Contract                                           | Source                                                                                                                                                                                                                                                                                              | Constraint on the fix                                                                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Single seq source                                  | The `events.ts:79-82` comment; `v4-gateway.ts:2375+ normalizeRuntimeEventSequence` drains consecutively by raw seq                                                                                                                                                                                  | Transient events **must still be assigned seqs through the store and handed to the live sink as-is**; the store cannot be bypassed |
| `getLatestSequenceNumber()+1` generates new events | `assistant-feedback-persistence.ts:53`, `v4-bridge.ts:457`                                                                                                                                                                                                                                          | The sequence number must come from an independent monotonic counter, not from "the last still-resident event"                      |
| V4 cold-restore cursor                             | `v4-bridge.ts:1506-1516` uses `max(events.sequenceNumber)` as `sourceEventSeq`                                                                                                                                                                                                                      | After trimming this value would be too small → change to `getLatestSequenceNumber()`                                               |
| Legacy protocol seq                                | `server-operations.ts:800 getProtocolEventSeq` replays all events to take lastSeq                                                                                                                                                                                                                   | Change to reading the record's `lastSeq` directly (already present at `server-types.ts:63`)                                        |
| V4 projection's dependence on streaming events     | `product-projection.ts:463` consumes `ModelStreaming` only while `isRunning()`; `cold-event-merge.ts:138` lists `ModelStreaming/ModelComplete` as TRANSCRIPT_DERIVED, and completed turns are re-synthesized from persisted messages by `transcript-hydration.ts:1480 synthesizeEventsFromMessages` | Transient events of an **in-progress turn** must be retained; transient events of a **completed and persisted** turn are redundant |
| `ModelComplete.content` carries the full text      | `contracts/src/events/session.events.ts:566`                                                                                                                                                                                                                                                        | A completed turn's text does not depend on deltas                                                                                  |
| reducer / rewind / fork / checkpoint               | `contracts/src/events/event-reducer.ts` has no `ModelStreaming/ToolCallProgress` handler; consumers filter only low-frequency types                                                                                                                                                                 | Unaffected by trimming                                                                                                             |
| Usage statistics `firstTokenAt`                    | `usage-observability.ts:373` uses a per-turn `events` array                                                                                                                                                                                                                                         | Unaffected                                                                                                                         |
| Legacy replay behavior change                      | `readProtocolSessionEvents` will lose completed turns' `model.streaming` batches                                                                                                                                                                                                                    | Confirm `session-mapper.ts`'s `ModelComplete` mapping carries the full text (the first thing before implementation)                |

## 3. Phased Plan

### Phase 1: Zero Semantic Change (Can Ship Independently)

- Change `append` to in-place `push`, removing the O(n) copy; `getEvents` keeps returning a copy (callers habitually do `[...events]`; do not take the risk).
- Change `getLatestSequenceNumber` to an independent monotonic counter `latestSeqBySession`.
- Call `eventStore.deleteSession(sessionId)` when the session record is released: the four paths of `session/close`, creation failure, idle deactivation, and process exit (`bootstrap/src/pixcode-protocol/server.ts` / `session-residency.ts`).
- Change `v4-bridge.ts:1506`'s `sourceEventSeq` and `server-operations.ts:800`'s `getProtocolEventSeq` to read the counter / `lastSeq` (behaviorally equivalent at this point; change them first to pave the way for Phase 2).
- Acceptance: all existing tests green; `eventRows` returns to zero after session close.

### Phase 2: Turn-Window Retention Policy (The Real Memory Fix)

- Add a pure module `adapters/src/storage/session-event-retention.ts`:
  - `TRANSIENT_SESSION_EVENT_TYPES = {ModelStreaming, ToolCallProgress, StreamingToolLedgerUpdated, ModelNetworkStatus}` (single source, referenced by the store and documentation).
  - State machine: `onAppend(event) → { retain: boolean; evictTurnIds: string[] }`. Rules: transient events are bucketed by `turnId`; when `TurnStarted(T+1)` is observed, evict bucket `T` and earlier buckets already `TurnComplete/TurnError` (**one-turn lag**, leaving time for sqlite persistence); when `RewindTriggered` arrives, evict no buckets (turn ownership during rewind is complex; leave it to `deleteSession`).
  - Non-transient events are retained permanently (their count is on the same order as messages and they already have a compact boundary).
- `InMemorySessionEventStore` accepts `retention?: SessionEventRetentionPolicy`, defaulting to the turn window; an `unbounded` mode retains current behavior for rollback and comparison tests.
- `getStats()` adds `evictedEvents` and `retainedTransient`, persisted with the memory diagnostics log as online effectiveness evidence.
- The sole observable behavior change: legacy `session/events` / `session/subscribe afterSeq` no longer replay token deltas for **completed turns**; the current turn and the just-completed previous turn remain replayable. Write this into the spec and `docs/conversation-product-protocol.md`.

### Phase 3 (Optional)

Cap transient events within a single turn as well (guarding against a single runaway turn), batching the earliest deltas into one entry when over the cap; decide after Phase 2 ships and the `retainedTransient` distribution is visible.

## 4. How to Test

### Unit (Write First)

| Case                    | Assertion                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Retention state machine | Transient events are retained while their turn is in progress; after `TurnStarted(T+1)` bucket `T` is evicted; before `T+1` ends bucket `T+1` is retained; non-transient events are never evicted; rewind triggers no eviction |
| Store: seq monotonicity | After eviction, `getLatestSequenceNumber` does not regress; seqs returned by `append` strictly increase                                                                                                                        |
| Store: read paths       | `getEvents/getEventsAfter` return non-transient ∪ in-window transient, ordered by seq; after `deleteSession`, `getStats` returns to zero                                                                                       |
| Store: performance      | 10^5 appends are linear (guarding against returning to O(n²)), using the existing `PIXCODE_PERF_REPRO=1` gating style                                                                                                          |
| Port contract test      | `describeSessionEventStoreContract(factory)` runs both unbounded and turn-window modes, guaranteeing consistent interface semantics                                                                                            |

### Bootstrap Integration (Existing + New)

- Must run existing: `pixcode-protocol.test.ts` (including 5 `model.streaming` replay/seq assertions), `v4-gateway*.test.ts`, `v4-cold-resume.test.ts`, `cold-event-merge.test.ts`, `transcript-hydration.test.ts`, `product-projection*.test.ts`, `session-resident-pool.test.ts`.
- New:
  1. During a turn, `session/subscribe afterSeq` still replays the current turn's deltas;
  2. After two consecutive turns, replay contains only messages and low-frequency events, with protocolSeq continuous and gapless;
  3. The cold-restore `sourceEventSeq` equals the latest seq after eviction, and gap filling is correct;
  4. Raw seqs arriving out of order (N+1 before N) still drain correctly after eviction;
  5. Rewind / fork / checkpoint results after eviction are byte-identical to unbounded mode (run the same script in both modes and compare).
- Known unrelated baseline failures: `v4-gateway.test.ts` "old revision retry" and `pixcode-protocol.test.ts` "three kinds of v4 subscribe response"; confirm their status on a clean baseline before fixing, to avoid misjudgment.

### Memory Regression (New)

`bootstrap/tests/session-event-store-retention.perf.test.ts`: gated by `PIXCODE_PERF_REPRO=1` with `--expose-gc`, run N turns × M deltas and assert `getStats().events ≤ non-transient count + 2 turns' transient count`, with bounded `heapUsed` growth; the same script in unbounded mode serves as comparison output.

### Manual / E2E

- Run a >30-minute streaming long session on desktop connected to the local CLI and watch the `eventRows` curve in `~/.pixcode/cli/log`'s `memory_sample`: before the fix it rises linearly with tokens; after the fix it falls between turns.
- Subscribe the V4 pane and legacy bot streams simultaneously, reconnect after a network drop via `afterSeq` replay; replay again after rewind / fork / compact.
- Run `pnpm test:e2e:container:conversation` (the conversation verification set covers streaming / replay semantics).

## 5. How to Guarantee Testability of Changes to Other Modules

1. **Dependency injection replaces hardcoded construction**: `server-operations.ts:3493` and `:2883` directly call `createInMemorySessionEventStore()`. Add `context.deps.createSessionEventStore?(sessionId)` (in `server-types.ts`'s `PixCodeProtocolAgentDependencies`), defaulting to the turn-window store; tests can inject a spy store to assert append / delete calls, or an unbounded store for A/B comparison. `create-app.ts:558` already has an `options.eventStore` opening; reuse it.
2. **Policy and container separated**: the eviction rules are an IO-free pure state machine with exhaustively unit-tested branches; the store only "calls the policy and maintains the Map". Future rule changes touch neither the store nor any consumer.
3. **One Port contract test**: place `describeSessionEventStoreContract` in `adapters/tests`, delete the hand-written stand-in `core/tests/test-event-store.ts` (which shares the production implementation's O(n) copy), and switch core's 40 test sites to the real store, eliminating the "stand-in drifts from production behavior" class of false greens.
4. **Single-source constant**: export `TRANSIENT_SESSION_EVENT_TYPES` from contracts, with the store, the spec, and `readStreamingDeltaBatchableEvent` (`server-operations.ts:382`) referencing the same set; adding an event type changes one place, and tests assert the set matches the reducer's ignore set.
5. **Consumers follow the seq contract rather than array length**: unify inferences like `max(events.sequenceNumber)` into `getLatestSequenceNumber()` / `record.lastSeq`, and add a "still correct after eviction" case for each consumer; future retention-policy changes then cannot silently break cursors.
6. **Runtime assertions**: `getStats()`'s `events / evictedEvents / retainedTransient` go into the memory diagnostics log so online effectiveness can be verified directly; perf tests assert the upper bound with the same `getStats()`.
7. **Rollbackable**: the retention mode is a construction parameter; if something goes wrong, switching the default back to `unbounded` rolls back without reverting consumer changes.

## 6. Delivery Order

1. `docs`: convert this document into the spec at `apps/pixcode-cli/docs/design/v2/session-event-store-retention.md`, and sync-update `docs/design/v2/session-idle-deactivation.md` (`deleteSession` on record release) and `docs/conversation-product-protocol.md` (legacy replay behavior change).
2. `refactor(cli): in-place event append, seq counter, deleteSession on release` (Phase 1 + consumers reading the counter + DI seam + contract test + deleting the test stand-in).
3. `feat(cli): turn-window retention for transient session events` (Phase 2 + new integration/perf cases + getStats extension).
4. Parallel small MRs: main `will-download` / `streamBatches`, renderer shiki / snapshot LRU.

## 7. Points Needing Your Decision

- Whether one-turn-lag eviction is acceptable (cost: one completed turn's deltas always remain in memory; benefit: no dependence on persistence timing).
- Whether legacy `session/events` no longer replaying completed turns' `model.streaming` affects anywhere on the desktop replayable / bots side that depends on it to render historical text (before implementation, check `session-mapper.ts`'s `ModelComplete` mapping and the consumers at `packages/services/src/pixcode-agent/pixcodeAgentService.ts:5640`).
