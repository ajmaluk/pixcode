# PermissionRequest Hook and approval interactive race (Permission Responder Race)

Maturity: `L3 Implementation Contract`. This article revise `hooks.md` Decision Priority Item 7/8 and
`permission-broker.md` Execution timing of step 4 of the runtime process; the two old texts are subject to this article.

## Background (root cause of the accident)

2026-08-26 Real machine accident: The user configured a synchronized `PermissionRequest` command hook (vibe-island
Bridge, matcher `.*`), the implementation of this hook is to forward the permission request to the external UI and **block waiting for external clicks**.
This is a deadlock under the old timing:

```
core (permission-flow)            UI (v4)                     hook (vibe-island)
──────────────────────            ───────                     ──────────────────
emitPermissionRequested ─────────► Confirmation window has been rendered
                                  (The response channel has not yet been established)
await runPermissionRequestHooks ──────────────────────────────► External UI display, blocking wait
        │ User clicks Start
        │ resolveInteraction ──► ✗ no pending interaction (silent discard)
        ▼
(Only if the hook returns with no decision)
permissionBroker.requestPermission ► Registration response deferred ← The channel is not established until here
```

Three superimposed defects:

1. **Timing defect (fixed in this article)**: The confirmation window is visible to the user (`emitPermissionRequested` has been issued) and
   Between the establishment of the response channel (broker registration interaction deferred), there is an unbounded third party sandwiched serially.
   hook. All responses within the window period are silently discarded by `resolveInteraction` with idempotent semantics.
2. There is no escape when the hook is stuck: the confirmation window dies permanently and turn hangs permanently. `alwaysAsk` tool
   (`CreateWorkflow`) takes the ask path in any permission mode and is therefore inevitably exposed.
3. Residual risk (this article will not be revised, see the end of the article): runner issues `await` before executing the hook callback
   `HookRunStarted` event (`runner.ts`), the await is not protected by hook timeout; event pipeline
   When stuck, even if it times out for 60 seconds, it cannot be rescued.

## Design Decisions

| Forks | Decision |
|---|---|
| Hook semantics | Retain the decision ability (allow/deny/modify), **not** change to a pure notification async hook - that will make external UI clicks never return decisions |
| Execution timing | The hook chain and broker wait for **Concurrent Racing**, and the decision that comes first takes effect |
| First Decision | Single settled latch; late arrivals void |
| Loser processing | Immediate abort (AbortSignal is propagated to hook sub-process/broker reverse RPC), **not waiting** for its completion - waiting will turn the stuck hook into a blocking point again |
| Hook chain failure/timeout | Treated as "the responder quits": warn log + continue to wait for the broker, **no longer** changes to deny. The failure of the secondary responder should not make the denial decision for the user |
| No hook configuration | Racing degrades to broker unilateral waiting, the behavior is equivalent to the old path byte by byte |
| Strategic forced denial | Attribution to `PreToolUse` hook (you can deny before the confirmation window appears and do not participate in the competition); the positioning of `PermissionRequest` hook converges to "another response surface" |
| Loser external UI finishing | v1 relies only on abort → child process termination; external integration should understand "terminated" as "responsed elsewhere". The independent `PermissionResolved` notification hook event is left for later |

## New timing

```
core (permission-flow) UI (v4 / TUI) hook (external response surface)
──────────────────────            ─────────────               ──────────────────
emitPermissionRequested ─────────► Confirmation window rendering
        │
        ├─ Start broker concurrently and wait ─► Respond to deferred registered (click to reach it at any time)
        ├─ Start hook chain concurrently ────────────────────────► External UI display
        │
        └─ await whichever comes first {hook decision, broker response, broker timeout/cancellation}
                                  User clicks Start
                                  resolveInteraction ──► ✓ Hit deferred, race to close
        abort loser ───────────────────────────────────────────────────────────────► hook child process receives abort
emitPermissionResolved ──────────► Confirmation window is eliminated (external UI should be eliminated by itself)
```

State machine (racing latch for a single ask):

```
            ┌─────────────── racing ───────────────┐
            │  hookPending: true   brokerPending: true │
            └──┬───────────┬───────────┬────────────┘
   Hook decides first arrival│ broker responds first│ broker rejects/times out/cancels│
               ▼               ▼                     ▼
        settled(hook) settled(broker) throw (follow the old catch → deny)
        abort broker     abort hook           abort hook
               │               │
   Hook has no decision/failed: no state is migrated, only the broker is left to wait unilaterally (hookPending: false)
```

## Contract

Added core internal module `packages/core/src/tool/executor/permission-responder-race.ts`:

```ts
interface PermissionResponderRaceInput {
  /** Hook chain: resolve undefined means no decision (retirement); if an error is thrown, it will be treated as exit and callback onHookFailure. */
  runHooks: (signal: AbortSignal) => Promise<PermissionBrokerResult | undefined>;
  /** Broker waiting: The registration response deferred must be completed synchronously within this function call (existing contract). */
  requestBroker: (signal: AbortSignal) => Promise<PermissionBrokerResult>;
  signal?: AbortSignal; // Outer turn cancels, aborts both sides
  onHookFailure?: (error: unknown) => void; // Callback when the hook chain throws an error and the broker is still waiting (warn log)
}

interface PermissionResponderRaceOutcome {
  result: PermissionBrokerResult;
  source: "hook" | "broker";
}
```

Semantic details:

- When `requestBroker` rejects (timeout, cancelled, no broker fail-closed) and the hook has not yet won,
  Throw it up and abort the hook chain as is - consistent with the catch → deny error form of the old path.
- After the hook wins, the rejection generated by the abort of the broker must be swallowed (that is our own cancellation); vice versa.
- The loser's promise is not awaited: `catch` must be hung to prevent unhandled rejection, and its ending is
  Hook timeout (default 60s) and abort propagation are covered.
- `modify` decision can only come from hook winning (broker's modify takes the existing path), so it will be used
  Modified input revalidation of `recheckPermissionHookModifiedInput`.

## Compatibility and behavior changes

1. **hook chain error no longer deny** (behavior change, intentional): old path `runPermissionRequestHooks`
   Throw error → catch → The entire call fails by denying. Warn the new path and continue waiting for the user. reason:
   The runner has reduced single hook failure/timeout to "no decision", and only the infrastructure can be thrown to this layer.
   Failures (event pipeline, admission crash), they are not related to the user's approval intention.
2. **TUI prompt may appear first and then be eliminated by hook decision**: the old path hook goes first, and TUI when hook decides
   You will never see the prompt; the new path broker will start immediately, the prompt will appear first, and the hook will be pressed after arriving.
   `PermissionResolved` is eliminated. The v4 desktop renders first (events are sent first), so this behavior is just to
   The two types of clients are aligned. The broker implementation must continue to comply with "Support AbortSignal, abort cleanup pending
   Prompt" existing contract (`permission-broker.md`).
3. **Policy Semantics**: User clicks may be faster than the hook's deny decision. Requires "user-insurmountable" enforcement
   Denial must be expressed using `PreToolUse` hook (takes effect before ask) or permission deny rule;
   The `PermissionRequest` hook is no longer guaranteed to answer before the user.

## Testing requirements

executor level (`packages/core/tests/permission-responder-race.test.ts`):

- When the hook chain never returns, the broker's `requestPermission` is still called immediately (the response channel precedes
  The hook is established - a direct return to the accident scene).
- Broker response allow during hook pending: tool execution, hook link receives abort.
- The hook determines whether allow/deny comes first: the broker receives the abort, and the result is closed according to the hook decision.
  The `PermissionResolved` event is emitted normally.
- The hook determines which modify comes first: the input will take effect after modification (re-verification path will be followed).
- The hook chain has no decision (returns undefined): it completely degenerates into one-sided waiting for the broker.
- The hook chain throws an error: the warn callback is triggered, the broker response still takes effect, and no deny is generated.
- Broker rejection (no broker fail-closed / timeout / outer layer cancellation): the error form is consistent with the old path,
  Hook chain receives abort.
- Both sides decide at the same tick: only one winner, no duplicate `PermissionResolved`.

Runner level (existing coverage, no new addition): hook timeout/cancellation distinction has been
`hook-runner-lifecycle.test.ts` pinned.

## Residual risk (documented, this article will not be revised)

- `InMemoryHookRunner.run` `await emitHookEvent(HookRunStarted)` before hook callback,
  This await is not protected by hook timeout; when the event pipeline is stuck, the entire hook chain freezes. Racing to make it no more
  Freezes the confirmation window (the broker side works as usual), but the observability events of the hook chain itself will be missing.
  Later, the lifecycle event emission can be changed to bounded or non-blocking.
- The external response surface (vibe-island class) only receives the process termination signal on the loser path, which is not structured
  "Answered elsewhere" notification; `PermissionResolved` notification hook event is reserved for subsequent proposals.
