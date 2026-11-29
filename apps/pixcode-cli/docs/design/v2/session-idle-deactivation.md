# Session Resident Pool (app-server in-process mixed resident pool)

## Document positioning

This article defines the session resident pool implementation contract within PixCode Protocol app-server. See product boundaries and renderer lifecycle
Repository root `docs/session-idle-deactivation.md`.

## Target

Each CLI process uses idle TTL as the main recycling strategy, and limits the number of sudden residents with high and low water levels:

```ts
DEFAULT_SESSION_RESIDENT_TARGET_COUNT = 8;
DEFAULT_SESSION_RESIDENT_HIGH_WATER_COUNT = 16;
DEFAULT_SESSION_RESIDENT_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
```

After the eligible session is idle for more than TTL, it will be activated regardless of the number of residents; when
When `context.sessions.size > highWater`, do not wait for TTL and recycle to target according to LRU. If the protected session
If the number exceeds highWater, overage is allowed, tasks will not be canceled, new sessions will not be rejected, and RSS hard caps will not be introduced.

## Core invariants

`DEACTIVATED` must be equivalent to "the current CLI process has never loaded this session":

- `context.sessions` has no record;
- Persistent sessions, messages, entries, tasks sqlite index retention;
- V4 publisher, hydration, attachment cache and memory event store have been released (the record release path is explicitly called
  `eventStore.deleteSession`; for the elimination of transient events during residence, see `session-event-store-retention.md`);
- Do not send `session.removed`;
- When V4 is used again, the entrance will explicitly determine whether activation is required before entering.
  `gateway readyFlights -> ColdSessionResumeCoordinator.ensureResumed -> activateSessionForResume -> projection hydration`;
  `hydratePublisher` itself is still only responsible for projection hydration. legacy resume maintains the original activation/snapshot entry.

## Components

### `SessionResidentPool`

Location: `bootstrap/src/pixcode-protocol/session-resident-pool.ts`.

Host narrow interface:

```ts
interface SessionResidentPoolHost {
  listSessionIds(): string[];
  readResidencyFacts(sessionId: string): SessionResidencyFacts | null;
  deactivate(sessionId: string): Promise<void>;
  onDeactivated?(sessionId: string): void;
  onError?(sessionId: string, error: unknown): void;
}
```

Responsibilities:

- Save `sessionId -> lastTouchedAt`;
- Save `sessionId -> eligibleSinceAt`;
- Save the full-process operation lease count and the lease count by session;
- Save `sessionId -> deactivation Promise` as a cold resume gate;
- Clear `eligibleSinceAt` when the protection fact exists or the session is touched, and start from the current time when it is re-eligible for the first time
  New TTL;
- Recycle fresh eligible sessions whose TTL has expired first;
- If the number of remaining residents exceeds highWater, press again
  `max(lastTouchedAt, record.updatedAt)` selects LRU in ascending order and recycles it to the target;
- Reread facts before each execution to prevent new work from appearing after candidates are selected;
- A single close failure will only be reported and other candidates will not be blocked.

### `SessionResidencyFacts`

```ts
interface SessionResidencyFacts {
  persisted: boolean;
  hasResidencyBlockingWork: boolean;
  hasPendingInteractions: boolean;
  hasQueuedCommands: boolean;
  hasSubscribers: boolean;
  hasLegacySubscriber: boolean;
  lastActivityAt: number;
}
```

eligible must meet:

```text
persisted
&& !hasResidencyBlockingWork
&& !hasPendingInteractions
&& !hasQueuedCommands
&& !hasSubscribers
&& !hasLegacySubscriber
&& pool.operationLeaseCount(sessionId) === 0
```

`deliveryKind !== undefined` must not be used as a guard condition. It is not subscribing to the reference count, and read operations may also write.
The old `session/subscribe` did not have an unsubscribe RPC, so it was only set when actually subscribe
`record.legacyStreamSubscribed`, with this field conservatively protected replayable/bot stream until the end of the CLI process.

### Authoritative running facts

`AgentRuntime` exposes a synchronous, read-only interface:

```ts
hasResidencyBlockingWork(): boolean
```

It aggregates uniformly:

- runtime command drain;
- runtime command queue;
- active turn;
- active turn start reservation.
- Background Bash, Agent, Workflow, and MCP monitor running in the runtime task registry;
- runtime-owned detached work count, including session title, goal title (including fallback persistence) and
  MCP startup, background-notification ledger write and goal heartbeat;
- pending/running work of project-memory extraction scheduler;
- not yet settled of project-memory recall prefetch.

runtime-owned detached work must be incremented when the Promise is started synchronously and `finally` of the same Promise
Count down. When adding a detached sidecar, you must use the same tracker and cannot guess one by one in the pool adaptation layer.

bootstrap also OR:

- `record.activeAbortController !== undefined`, as the active defense line of the protocol adaptation layer;
- `record.residencyFinalizationCount > 0`, covering background prompt, compact, goal continuation
  The command fact, ensure-model, snapshot and broadcast ending that are still executed after the active lock is released.

The finalization lease is registered when the background runner starts, and is released `finally` after all state-mutation finalization is completed.
It cannot be replaced by lazily clearing `activeAbortController`, since the latter is the ready lock for input admission.

```text
runtime sidecar start ──sync +1──> blocking
      promise finally ───── -1───> eligible candidate

protocol background start ─ +1 finalization
      active work complete ─ clear activeAbortController
      mutation complete ──── -1 finalization
```

Automation, scheduled/off-peak tasks, browser use, goal continuation and compact do not establish bypass criteria:
They must fall into the above prompt/runtime/finalization owner chain. SSH/WSL/Docker only changes the CLI of the running pool
Process position, does not change the source of truth.

## Operation lease

`PixCodeProtocolAgentServer.handleRequest` acquires the lease before dispatch and releases it after the entire async dispatch is completed:

```text
handleRequest(request)
  -> pool.acquireOperation(sessionIdFromRequest)
       ->Full process operationCount++
       -> Wait for in-flight deactivation of the same session
       -> session operationLeaseCount++
  -> touch(sessionId) and reset idle TTL
  -> dispatchRequest(request)
  -> release
  -> touch(sessionId) and reset idle TTL
       -> session operationLeaseCount--
       ->Full process operationCount--
       -> rebalance()
```

`sessionIdFromRequest` reads:

- Top-level `sessionId` of normal params;
- `conversation/<sessionId>` topic of V4 conversation subscribe/resync/unsubscribe;
- `sessionId` of each command key in `v4/commands/query`;
- none sessionId of workspace/global The request only holds the process level lease.

Process-level lease prevents cross-session await operations such as provider registry from being concurrent with sampler recycling; according to session lease
Also enter eligibility facts to facilitate testing and express ownership.

## Rebalance

Trigger point:

1. Each agreement requests lease release;
2. The `onSample` of the existing process resource sampler is low-frequency.

algorithm:

```text
rebalance()
  if globalOperationCount > 0: return
  resident = host.listSessionIds()

  for each resident
    facts = read fresh facts
    if !eligible(facts)
      eligibleSinceAt.delete(sessionId)
    else if no eligibleSinceAt
      eligibleSinceAt.set(sessionId, now)

  expired = eligible candidates where now - eligibleSinceAt >= idleTimeout
  for candidate in expired ordered by eligibleSinceAt then LRU
    fresh = readResidencyFacts(candidate)
    if eligible(fresh) and TTL still expired
      executeDeactivation(candidate, reason=idle_timeout)

  remaining = host.listSessionIds()
  if remaining.length > highWater
    candidates = remaining fresh eligible ordered by lastUsedAt
    for candidate until remainingCount <= target
      fresh = readResidencyFacts(candidate)
      if !eligible(fresh): continue
      executeDeactivation(candidate, reason=high_water_lru)
```

Sort using sessionId as same timestamp stable tie-breaker. TTL is only based on in-process `eligibleSinceAt` and will not
The very old `record.updatedAt` is used as the idle starting point of the freshly restored session. `touch` and protection state transitions will reset
TTL; LRU touch and `record.updatedAt` only determine the high-water candidate order.

Both the protocol request release and the existing 60-second process resource sampler call rebalance, and no new timer is added.
Therefore, the default TTL is executed approximately 10 to 11 minutes after becoming eligible.

The server assembly layer resolves compatible configurations according to the following contract:

- legacy `sessionResidentTargetCount` only expresses low-water and does not cover high-water;
- When only `targetCount` is passed, the assembly layer must parse out a valid high-water that is not lower than the target, and cannot use the default high-water
  Small and cause the entire Agent CLI to throw an error during construction;
- Illegal high/target combinations passed explicitly are still rejected by the `SessionResidentPool` constructor for validation.

## Deactivate execution plane

The first synchronous execution piece of `deactivateSessionRecord(context, sessionId)`:

```text
record = sessions.get(sessionId)
v4Gateway.assertSessionRuntimeDeactivatable(sessionId)
record.unsubscribe()
v4Gateway.deactivateSession(sessionId)
sessions.delete(sessionId)
promise = record.app.close()
```

`assertSessionRuntimeDeactivatable` is pure validation and must precede the first side effect. If the verification is rejected, record,
The runtime event subscription and gateway running states remain available; `app.close()` is the asynchronous end after removal.
Failures are logged as faulted by [session lifecycle owner](session-runtime-lifecycle.md) and are not included in rollbackable sync preflight transactions.

`deactivateSession` reuses the runtime cleanup of `disposeSession`, but
`notifyIndexRemoved=false`. Clean up publisher, hydration, flush state, projection waiter, attachment
cache, raw sequence, telemetry normalized status, and per-session settled LRU of `CommandInbox` and
admission sequence number, do not call `indexPublisher.removeSession`. `CommandInbox` If there is still an in-flight/live pin,
Fresh facts must prevent deactivation; the execution side will also reject it again before tearing down the publisher.

The pool's in-flight map only tracks policy tasks; the actual release and recovery of mutexes belong to the session life cycle owner.
Close fails and records warn with `onError`. After the policy gate ends, the life cycle remains faulted; cold resume returns explicitly.
recoveryRequired, new instances cannot be created because the pool's log processing has completed. Recycling of other sessions continues.

## Detached subagent child publisher

The running subagent child reuses the external event sink of the parent runtime and does not have its own bootstrap record, but the raw child
event will create an independent conversation publisher (`ingestDetachedLiveSession`) in the V4 gateway. it's not there
`context.sessions`, so the above resident pool and deactivation execution plane cannot control it.

Bug root cause: child is a one-time session with only one turn. After the publisher is built, there is neither a record release path nor a
Subsequent turn; every time the subagent is run on the real machine, an additional set of publishers (complete projection + up to 2000 logs) will reside in
The CLI process exits (the `v4.detachedLive` counter only increments, not decrements).

Life cycle contract:

1. The gateway records child → parent ownership in `ingestDetachedLiveSession(childId, event, parentSessionId)`.
2. When the parent record is released (`session/close`, creation failure, idle deactivation) and `cleanupSessionRuntime(parent)` is executed,
   Also release all detached child publishers that do not have their own records; if the child already has a record (is explicitly resumed),
   Give the child its own record life cycle.
3. Time guarantee: child’s `turn_complete` / `turn_error` records the final state time; the protocol server also uses the existing 60s resource sampling rhythm
   Call `pruneDetachedChildPublishers()`, the final state exceeds `DETACHED_CHILD_PUBLISHER_GRACE_MS = 120_000`,
   There are currently no conversation subscribers and children without records are also released. child `turn_started` again to undo the final state record.
4. After being released, the existing cold resume: child is persisted in the session store as `subagent_child`.
   `hasLiveConversation` returns false, that is, it will be restored according to the historical session without adding a second recovery link.
5. Release is not issued `session.removed`: detached child is not in sessions-index.

## Renderer

This implementation does not modify the protocol schema and does not add notifications. renderer's `SessionDataLayer` after the last pane lease is released
Execute according to the existing keep-warm timer:

```text
unsubscribe -> ConversationProjectionStore.close -> entries.delete(topic)
```

The unsubscribe makes the CLI's `hasSubscribers` false. CLI pool and renderer cache via existing subscription
leases are naturally connected and do not hold each other's life cycle status.

## Test first checklist

### Core

- idle runtime returns unified protection fact false;
- `hasActiveOrQueuedTurnWork` is true when any of active/queued/reserved/draining exists;
- Running background work in the runtime task registry makes the unified protection fact true and the final state is restored to false;
- The unified protection fact is true when any of detached tracker, MCP startup, title fallback, memory extraction/recall is not completed.

### Bootstrap pool

- The default idle TTL is 10 minutes, highWater is 16, and target is 8;
- After the TTL expires, if the resident is less than the target, it will also be recycled, and the touch/protection status will reset the TTL;
- When highWater 4, target 2, and resident 5, press LRU to recycle to 2;
- Overage is allowed when protected session exceeds highWater;
- runtime owned work / protocol finalization / pending / queue / subscriber / draft / operation lease
  Individual protection;
- legacy stream subscribe protection, and `deliveryKind` of ordinary `session/read` is not used as a lease;
- Fresh facts changes will be skipped after candidate sorting;
- operation lease blocks sampler rebalance and converges immediately after release;
- deactivation close in-flight blocks new operations with the same session;
- After close reject, the gate is released and other candidates continue;
- Deactivation clears `CommandInbox` settled/admission memory, in-flight/live pin rejection cleanup.

### Integration

- True sqlite session: TTL starts after subscribe + unsubscribe, and timeout triggers deactivation;
- sessions-index None `session.removed`;
- Resubscribe to create a new app, and snapshot rows contain both persistent user and assistant text;
- close gate does not materialize new records if resubscribed before release;
- The active runtime and running background runtime remain logged in when capacity is exceeded.
- legacy and V4 background prompt/compact/goal continuation After clearing active lock, in state mutation
  Remain on the books until completed.

## non-target

- Global pool across CLI/workspace;
- RSS/heap byte hard limit;
- Memory pressure adaptive;
- User settings or new environment variables;
- renderer recycling notification;
- Change desktop continuous or mobile replayable recovery semantics;
- Move session/task business status to Host, Desktop main or relay.
