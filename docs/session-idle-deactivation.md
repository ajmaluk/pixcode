# CLI Session Hybrid Resident Pool

Status: **Confirmed, implement per this spec**

For the unified state, query, and mutation interfaces of runtime instances, see
[Session runtime lifecycle](../apps/pixcode-cli/docs/design/v2/session-runtime-lifecycle.md).
The protected/idle/LRU classification in this document expresses only reclamation policy, not a second lifecycle state set.

## Problem

Each workspace runtime corresponds to one resident `pixcode-cli app-server --stdio` process. Each loaded
session in the process holds a complete `PixCodeApp`, in-memory event store, MCP/runtime wiring, and V4 publisher. Normal task switching,
pane closing, or workspace switching does not delete persisted sessions, so the more sessions the same CLI process has browsed,
the larger its resident memory grows.

This feature solves only **the idle lifecycle and burst count of loaded sessions inside a single CLI process**. It builds no cross-
workspace global pool and sets no hard cap by RSS.

## Product contract

1. Each CLI uses a `10 minute` idle TTL for idle sessions meeting safety conditions; after TTL expiry it reclaims regardless of the current
   resident count.
2. Each CLI simultaneously uses quantity hysteresis with `highWater = 16` and `lowWater = 8`: when the high water mark is exceeded it does not wait for
   the TTL, reclaiming safely cold-resumable sessions by LRU until low water or no candidates remain.
3. Sessions that are running, queued, waiting for interaction, subscribed, or have protocol operations in flight are never reclaimed. "Running" includes not only
   foreground turns and the background task registry but also detached sidecars owned by the runtime itself, plus persistence, snapshot, and broadcast wrap-up unfinished after the protocol layer releases the active lock. If those sessions themselves already exceed
   high water, the resident count may continue exceeding the quota.
   the high water mark, the resident count may continue exceeding the quota.
4. The idle TTL starts after all protection facts disappear; new session operations or protection facts reset the timer. After long background
   work completes, timing must restart from when the completion-notification drain ends, without reusing the old time from before the background task started.
5. After reclamation, a session's memory state is identical to "the CLI just started and that session was never loaded":
   `context.sessions` has no record, while the persisted session and task index remain.
6. Later subscriptions/reads recover through existing cold resume, without a second recovery pipeline.
7. Reclamation is an internal lifecycle; it sends no `session.removed` and no "reclaimed" business notification to the renderer.

High/low water is therefore a **safety-first burst protection valve**, not a hard limit aborting tasks or rejecting concurrency. It does not conflict with
`crossSessionUnlimitedConcurrency`; the TTL guarantees that a small number of long-unused resident runtimes eventually
release as well.

## State and timing

```text
                        Any protection fact exists
                    ┌──────────────────────────┐
                    │ ACTIVE_PROTECTED         │
                    │ · runtime owned work     │
                    │   · active/queued        │
                    │   · task registry        │
                    │   · detached sidecar     │
                    │ · protocol finalization  │
                    │ · pending interaction    │
                    │ · subscriber             │
                    │ · protocol operation     │
                    │ · deferred draft         │
                    └────────────┬─────────────┘
                                 │ All protection facts disappear
                                 v
                    ┌──────────────────────────┐
                    │ IDLE_WARM                 │
                    │ Record eligibleSinceAt      │
                    └───────┬──────────┬───────┘
                            │          │
                 idle>=10min│          │resident>16
                            │          │ Reclaim by LRU down to 8
                            └────┬─────┘
                                 v
                    ┌──────────────────────────┐
                    │ DEACTIVATING             │
                    │ Synchronous second validation and record removal │
                    │ Asynchronously wait for app.close        │
                    └────────────┬─────────────┘
                                 v
                    ┌──────────────────────────┐
                    │ DEACTIVATED              │
                    │ No record in memory, disk remains   │
                    └────────────┬─────────────┘
                                 ├─ V4 subscribe/rows-range → cold READY flight
                                 └─ legacy resume           → legacy activation/snapshot
```

Concurrent sessions may exceed the target:

```text
highWater = 16
lowWater = 8

18 sessions are all running/subscribed
  -> resident = 18
  -> Reclaimable = 0
  -> Terminate no tasks, temporarily keep 18

12 of them become idle
  -> Already over highWater, reclaim 10 by LRU
  -> resident = 8

11 recently used, unsubscribed sessions
  -> Residents do not exceed highWater
  -> Stay warm for 10 minutes
  -> Reclaim at each TTL expiry, even when residents are already below 8
```

## Lifecycle and release matrix

"Lifecycle" here describes only whether a session is **resident in the current CLI process** and does not change disk sessions, the task index,
or product states such as pin/archive/unread. The pool initiates reclamation only from `IDLE_WARM`; other states either still have an owner or are already
absent from memory.

| Lifecycle          | Entry condition                                                                                      | Releasable by the pool                       | New-request behavior                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `DEACTIVATED`      | No record exists in the current CLI's `context.sessions`                                             | Already released, no further handling needed | Follows existing cold resume, rebuilding the app/runtime and restoring persisted history    |
| `COLD_RESUMING`    | Subscribe/query/resume is creating or restoring the record                                           | Not releasable                               | Reuses/waits for the same recovery; the operation lease protects the whole async window     |
| `ACTIVE_PROTECTED` | Any protection owner in the table below exists                                                       | Not releasable                               | Continues running, queueing, or subscribing by the original protocol                        |
| `IDLE_WARM`        | The record is persisted and all protection owners have been released                                 | Can become a candidate                       | Requests may directly reuse the warm record and clear any existing `eligibleSinceAt`        |
| `DEACTIVATING`     | Fresh second validation passed, the record is synchronously removed, and `app.close()` is unfinished | Releasing, not repeatable                    | Waits for close to settle, then follows cold resume; never hits a half-torn-down old record |

`ACTIVE_PROTECTED` is not a single boolean but the union of the following owners:

| Owner / sub-lifecycle      | Typical sources                                                      | Releasable | Exact boundary where protection lifts                                                        |
| -------------------------- | -------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| Foreground/background turn | Prompt, model stream, tool await, compact, goal continuation         | No         | The runner's runtime work completes                                                          |
| Runtime command            | Queued prompt, terminal notification, command drain                  | No         | The queue is empty and drain completes                                                       |
| Background task            | Background Bash, subagent, Workflow, MCP monitor                     | No         | The task registry is no longer running and its completion notification has drained           |
| Detached sidecar           | Session/goal title, MCP startup, notification ledger, goal heartbeat | No         | The tracker-wrapped Promise, together with fallback writes, releases in `finally`            |
| Memory work                | Project-memory extraction, recall prefetch                           | No         | The scheduler has no pending/running work and prefetch has settled                           |
| Protocol finalization      | Command fact, ensure-model, snapshot, broadcast wrap-up              | No         | `residencyFinalizationCount` returns to zero                                                 |
| Pending interaction        | Permission, elicitation, AskUserQuestion                             | No         | The interaction has been answered, cancelled, or closed                                      |
| Gateway command            | V4 command queue, in-flight/live inbox pin                           | No         | The command completes and unpins                                                             |
| Conversation subscriber    | Desktop continuous and mobile replayable online subscriptions        | No         | Unsubscribe completes                                                                        |
| Legacy subscriber          | Old `session/subscribe` replayable/bot stream                        | No         | The old protocol has no unsubscribe, so it is conservatively protected until CLI exit        |
| Protocol operation         | Subscribe hydration, rows query, resume, configuration reads/writes  | No         | The request dispatch operation lease is released                                             |
| Deferred draft             | A session record not yet immediately persisted                       | No         | It converts to immediate persistence; otherwise cold-resume equivalence cannot be guaranteed |

Therefore the judgment is not "whether this feature is called a background task" but "whether an async owner still reads or modifies the current
record/runtime":

```text
Any owner exists
  -> ACTIVE_PROTECTED
  -> Cannot reclaim even when resident > 16

All owners released + the session is recoverable from disk
  -> IDLE_WARM
  -> Reclamation is allowed only when the idle TTL expires, or by LRU when resident > 16
```

### User operations and feature scenarios

| Scenario                                                 | Releasable                                                       | Boundary notes                                                                                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foreground prompt / model streaming / tool execution     | No                                                               | An active turn or runtime work holds an owner                                                                                                          |
| Background Bash / subagent / Workflow                    | No while running                                                 | The foreground turn alone is insufficient; it may become idle only after the task is terminal and its completion notification drains                   |
| Goal long tasks / verifier / continuation                | No while running or wrapping up                                  | Active/runtime and finalization cover continuously; allowed when paused/completed with no continuation                                                 |
| Compact / memory extraction / recall prefetch            | No while pending, running, or wrapping up                        | Allowed after everything settles, without reusing the old idle time from before work started                                                           |
| Browser use                                              | No during turn/tool await or cleanup                             | Merely retaining an idle browser connection is not a permanent owner; at session reclamation it closes with the app/runtime                            |
| MCP                                                      | No during startup or while a monitor is running                  | Allowed when a server is connected but idle; later cold resume re-establishes the connection                                                           |
| Permission / AskUserQuestion                             | No                                                               | Reclamation would lose interaction state existing only in memory                                                                                       |
| Queued prompt / command inbox pin                        | No                                                               | Even before model invocation begins it is pending work                                                                                                 |
| Automation / scheduled tasks / off-peak tasks            | No while this trigger runs; allowed with only future definitions | After triggering it must enter the prompt runner's unified owner pipeline; persistent future schedule definitions must not permanently pin the session |
| Renderer visible pane / mobile online subscription       | No                                                               | The subscriber is a protection owner                                                                                                                   |
| Renderer pane closed with keep-warm/unsubscribe complete | Yes                                                              | The renderer projection releases first, and only then does the CLI start its own idle TTL                                                              |
| SSH / WSL / Docker session                               | Same rules as local                                              | Judgment happens in the remote CLI actually hosting the session; network connection or workspace type is not an extra special case                     |
| Completed historical background tasks                    | Yes                                                              | The task index / persisted history remain, but terminal history itself occupies no runtime owner                                                       |

Every "Yes" above must still satisfy all authoritative protection facts in the next section, with synchronous second validation before the record is actually removed. Any new request,
new subscription, or new owner pushes `IDLE_WARM` back to `ACTIVE_PROTECTED` and resets the idle TTL.

## Authoritative protection facts

A session is reclaimable only when **all** of the following conditions hold:

| Condition                          | Authoritative source                      | Reason                                                                                                                                                    |
| ---------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persisted                          | `record.persistence === "immediate"`      | A deferred draft cannot cold-resume after reclamation                                                                                                     |
| Runtime has no owned work          | `AgentRuntime.hasResidencyBlockingWork()` | Aggregates active/queued turns, the task registry, detached sidecars, and unfinished memory work                                                          |
| No protocol wrap-up work           | `record.residencyFinalizationCount === 0` | The active lock must release first to enter ready, but the original record/runtime is still needed before persistence, snapshots, and broadcasts complete |
| No pending interaction             | `V4InteractionRegistry`                   | Permission / AskUserQuestion and similar exist only in current-process memory                                                                             |
| V4 command queue / inbox pin empty | `ConversationV4Gateway`                   | The gateway queue and in-flight/live commands are current-process runtime state                                                                           |
| Conversation has no subscribers    | `ConversationTopicPublisher`              | Online consumers of both desktop continuous and mobile replayable are protected                                                                           |
| No legacy stream subscription      | `record.legacyStreamSubscribed`           | Old replayable/bot streams have no unsubscribe RPC and can only be conservatively kept alive until CLI exit                                               |
| No protocol request in flight      | `SessionResidentPool` operation lease     | Await windows such as subscribe hydration, rows query, resume, and configuration writes cannot be reclaimed                                               |

`record.activeAbortController` is not a complete runtime-busy fact and cannot alone decide reclamation.
`record.deliveryKind` is also not a legacy subscription lease: read paths such as `session/read` write it. The compatibility layer writes `legacyStreamSubscribed` only on a
real `session/subscribe`, avoiding ordinary reads permanently exempting a session; because the old protocol has no
unsubscribe, a marked stream as a protection item may let residents temporarily exceed the target.

The runtime's authoritative query must cover all async work it owns that touches session/runtime state:

```text
AgentRuntime.hasResidencyBlockingWork()
  = active turn / turn-start reservation
  || runtime command queue / drain
  || Running background Bash / Agent / Workflow / MCP monitor in the task registry
  || Detached session title / goal title generation and fallback persistence
  || MCP startup
  || detached background-notification ledger write / goal heartbeat
  || project-memory extraction schedule / drain
  || Unsettled project-memory recall prefetch
```

A detached sidecar registers its count at synchronous startup and releases it in the Promise's `finally`; it cannot rely on scanning Promises afterward,
nor protect only the real model call while omitting fallback writes. This way the count never leaks whether the outcome is success, failure, or abort.

The protocol layer's ready boundary needs an independent finalization lease:

```text
background prompt / compact / goal continuation
  -> acquire record finalization lease
  -> Execute model/runtime work (activeAbortController also exists)
  -> clear activeAbortController       # Allow the next input through admission
  -> Persist command fact / ensure model / snapshot / broadcast
  -> release record finalization lease
  -> Only then may it enter IDLE_WARM
```

The finalization lease cannot be replaced by delaying `activeAbortController` release, otherwise queued input would misjudge the old turn as still active at the ready boundary.
Legacy and V4 background paths must reuse the same counting protocol.

Scenario mapping follows the same owner rule without adding separate pool special cases:

- Automation, scheduled tasks, and off-peak tasks all ultimately enter the prompt runner; during runs they are protected by active/runtime
  facts, and ready wrap-up is protected by the protocol finalization lease;
- Background Bash, subagents, Workflows, and MCP monitors use the task registry as authoritative, and after a terminal
  notification enters the runtime queue they continue to be protected by queue/drain and detached ledger writes;
- Browser use during turn/tool await belongs to active work, and turn/session browser cleanup remains inside the runner
  Promise; a user merely retaining an idle browser session does not mean "a task is still running" and may be normally cold-reclaimed and closed;
- An MCP server connection itself is not a permanent pin; only startup or an MCP monitor still running in the registry
  blocks reclamation, and when ready with no tasks, cold-start rebuilding is allowed;
- Goal verifier/continuation and long compaction follow active/runtime facts, with the finalization lease catching them after the ready lock releases;
  finalization lease catches them;
- SSH/WSL/Docker still execute the same judgment inside the actual remote CLI, with workspace identity and cold-resume boundaries unchanged.

Protocol requests use a process-level operation lease and simultaneously record the hit sessionId:

```text
request admitted
  -> acquire operation lease
  -> If that session is DEACTIVATING, wait for close to complete
  -> dispatch / hydrate / mutate / query
  -> release lease + touch LRU
  -> rebalance
```

A process-level lease means reclamation does not start inside any protocol request's async execution slice. This also covers workspace configuration sync traversing multiple sessions,
avoiding a global-operation race remaining after locking only explicit `{sessionId}` requests. Running async tasks
continue to be protected by runtime/background authoritative facts.

## TTL, LRU, and triggers

- `eligibleSinceAt` is established only after all protection facts disappear; it is deleted on re-touch or renewed protection.
- TTL-expired candidates ignore the current resident count, with safety facts still re-read before execution.
- High-water reclamation sorts by LRU using `lastUsedAt = max(record.updatedAt, pool.lastTouchedAt)`.
- One rebalance first reclaims TTL-expired items, then judges by the remaining resident count whether highWater is exceeded; when exceeded, it reclaims down to
  lowWater or until no candidates remain.
- Each protocol request triggers one rebalance after it ends, promptly updating timing or converging after create/resume/unsubscribe.
- The existing process resource sampler backs this up every 60 seconds without new per-session timers; the 10-minute TTL's
  actual reclamation window is therefore about 10-11 minutes after becoming eligible.
- Default parameters are code constants, with tests able to inject smaller values and clocks; this round adds no environment variables or user settings and does not read RSS
  for reclamation decisions.
- The server assembly layer's compatibility field `sessionResidentTargetCount` overrides only low-water; without an explicitly provided
  `highWaterCount`, the default high-water is still parsed, and the legacy low-water cannot be written to both ends collapsing the hysteresis
  window. If only `targetCount` is overridden and it exceeds the default high-water, the assembly layer must resolve an effective high-water no lower than the target,
  so the Agent CLI does not throw at construction from the default combination; an explicitly passed illegal high/target combination is still rejected by
  pool validation.

## Reclamation execution surface

Reclamation and explicit close/delete both release the runtime, but their product semantics differ:

```text
resident eviction
  -> gateway.assertSessionRuntimeDeactivatable() # Pure validation; on failure it must produce no side effects
  -> record.unsubscribe()
  -> gateway.deactivateSession()   # Clear publisher/cache/inbox without sending session.removed
  -> context.sessions.delete()
  -> await app.close()

explicit close/delete
  -> gateway.disposeSession()      # Keep existing removal semantics
```

Pure safety validation must precede the first side effect; when validation rejects, the record, runtime event subscription, and gateway
runtime state all remain usable. After validation passes, `unsubscribe`, gateway cleanup, and `sessions.delete` complete in the same synchronous
execution slice. A new request either acquires the operation lease first and blocks reclamation, or sees DEACTIVATING and waits,
then follows cold resume after successful release; it never hits a half-torn-down record. `app.close()` is async wrap-up after removal; on failure the
lifecycle owner retains faulted and prohibits cold resume from creating a replacement instance; the pool records the error and continues with other candidates.

## Renderer memory boundary

The renderer does not mirror the CLI resident pool and receives no reclamation notifications. It already has an independent projection cache lifecycle:

```text
Pane closed/switched away
  -> release SessionDataLayer pane lease
  -> keep-warm 30s
  -> unsubscribe conversation
  -> ConversationProjectionStore.close()
  -> Delete that topic store from SessionDataLayer
  -> The CLI observes subscriber=0
  -> Enters the CLI 10-minute idle TTL; burst excess over highWater may also participate in LRU
```

If the renderer still holds a heavy projection needing real-time updates, it still has a subscription and the CLI will not reclaim; if the CLI
can already reclaim, the renderer's heavy projection has already been released by its own lifecycle. An extra "CLI reclaimed" notification would leak the internal cache
policy into the UI and could race generationally with a just-completed resubscription, an old notification clearing new state, so it is prohibited as a business protocol.

Shell state such as task list membership, pin/archive/unread, and workspace identity continues to be held by the task sqlite index
and renderer lightweight state; reclamation must not delete them.

## Multi-device and remote boundaries

- Desktop keeps `desktop-continuous`. A visible pane's subscription protects the session.
- Mobile/Web remote keeps `web-remote-replayable`. A present V4 subscription protects the session, and reclamation is allowed only when eligible after release; replayable/bot streams still using the old `session/subscribe`,
  because the protocol has no unsubscribe, are conservatively protected until CLI exit. Neither compatibility path changes existing snapshot/gap/cold-resume.
- Mobile still attaches to the desktop window's existing shared host; no independent runtime is added.
- Mobile still attaches to the desktop window's existing shared host; no independent runtime is added.
- The pool lives in the CLI process actually running the session. An SSH/WSL/Docker workspace's pool is in the corresponding remote CLI,
  not sunk into the relay, desktop main, or host.
- This feature manages lifecycle by sessionId without adding a workspace key; existing identity isolation continues using
  `workspaceIdentity?.trim() || workspacePath`.

## Acceptance

Focused tests must prove:

1. A first eligible appearance only starts the TTL, and after TTL expiry reclamation happens even when residents are below lowWater;
2. A touch or reappearing protection fact resets the TTL, and after background work completes it starts from a new idle window;
3. Equality with highWater does not reclaim, and exceeding highWater reclaims by LRU down to lowWater;
4. When all sessions are protected, exceeding highWater is allowed;
5. Active/queued runtime, background Bash/Agent/Workflow, detached title/MCP/memory sidecars, and protocol
   finalization, pending interaction, gateway queue, subscriber, legacy stream, operation lease,
   deferred drafts can each independently block reclamation;
6. TTL and high-water hits in the same round do not close twice, and changed candidate facts are skipped before execution;
7. Reclamation produces no `session.removed`;
8. Resubscribing after reclamation creates a new app and restores real historical rows, not merely a snapshot shell;
9. While `app.close()` is unfinished, a new request for the same session waits and then cold-resumes;
10. Desktop continuous and mobile replayable share no recovery state, and remote identity semantics are unchanged;
11. The renderer's existing last-pane lease tests continue proving store close, unsubscribe, and cache deletion.
12. Deactivation clears that session's `CommandInbox` settled LRU/admission sequence; in-flight/live pins
    block reclamation before they lift.
13. Legacy and V4 background prompt/compact/goal continuation remain unreclaimable after releasing the active lock and before completing
    state-mutation wrap-up.

This round adds no conversation GUI E2E. Capacity, races, and cold resume are covered by CLI/core focused tests; renderer memory
lifecycle reuses the existing `v4SessionDataLayer` tests.
