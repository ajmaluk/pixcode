# CUA Helper Recovery-Period Agent Startup Admission Specification (historical plan, deprecated)

> The `beginRecovery -> recycleUntilStable -> disposeWorkspace` plan recorded in this document has been superseded by P0/P2 of `2026-09-02-helper-lifecycle-agent-runtime-isolation-spec.md`. The current default assembly no longer injects the Helper recovery gate into the Agent process manager, and Helper ready/recovery must not block, recycle, or restart the Agent.
> The flow in this document is for incident review only and must not be used as the basis for new implementation.

## Background and Problem Definition

Version 3.9.1 showed "cannot chat after upgrade / all historical sessions fail to open" on Windows. Tickets `ZCT-2092090611952312320` and `ZCT-2092131182991814656` share a common pattern: during Helper cold start or recovery, the Agent had already been started but received `BROKER_UNAVAILABLE`, after which Helper ready triggered recycling; the UI, warmup, and recovery recycling simultaneously requested new Agents, so after the old client was disposed there were still in-flight startup promises writing back into the process pool. The result was repeated spawn/`workspace-dispose` for the same workspace in a short period, with the conversation protocol client in a disposed state and both the central content area and the input box unusable.

This is not a Windows-only protocol problem. Windows has no POSIX `.pending` rendezvous, so the Helper and Agent startup windows are more easily exposed; macOS can still trigger the same race when Helper first becomes ready, credentials rotate, and workspace dispose happen at the same time. Therefore the admission barrier belongs in the shared Host/Agent layer, not in a platform-specific Helper transport implementation.

## Goals and Non-Goals

Goals:

- After Helper recovery/credential rotation begins, prohibit new Agent child process spawns; startup requests already resolving command/env must re-check admission before the actual `spawn()`.
- Concurrent startups for the same workspace continue to merge into one promise; workspace dispose must not lose an unfinished startup promise from the tracking table.
- After recovery recycling completes and the current generation is committed, admission opens once, and later Agents start with the new Helper credentials.
- Stay fail-closed: when recovery fails, do not admit Agents carrying old broker state; requests return a retryable error, with the existing UI bounded retry as the fallback.
- Desktop uses the `continuous` realtime link and web remote uses the `replayable` recovery link; this specification does not change the message-delivery boundary between them.

Non-goals:

- Do not add a new infinite retry loop in the UI, and do not sink task/session state into the relay or Main.
- Do not mask the race by extending the Helper cold-start grace; Helper ready is still triggered by the existing watchdog/reconcile recycling.
- Do not change the Windows named pipe or macOS POSIX rendezvous protocol formats.

## State and Event Order

Each shared CUA Helper in the Host corresponds to one admission gate. The gate protects only Agent child process spawn and does not block the Helper's own startup/stop.

```text
                  beginRecovery(epoch)
       +----------------------------------------+
       |                                        v
   +--------+   close gate   +-----------------------+
   | OPEN   | --------------> | RECOVERING(epoch)   |
   +--------+                 +-----------------------+
       ^       commitRecovery / failRecovery |  ^
       |                                      |  |
       +--------------------------------------+  |
       waitForSpawnAdmission()                 |
       - OPEN: resolve                         |
       - RECOVERING: queue                      |
       - stale generation/dispose: reject      |
```

The correct order for recovery and startup is:

```text
Helper unavailable/credentials rotated
        |
        v
gate.beginRecovery()  --->  disposeWorkspace() increments generation
        |                                      |
        |                                      +--> in-flight start cannot spawn
        |                                           and remains tracked until finally cleanup
        v
registry.recycleUntilStable(dispose, guardedCommit)
        |
        +--> all registered workspaces disposed
        +--> revision stable
        +--> guardedCommit() attempts to publish the current generation
        |
gate.commitRecovery() ---> queued starts re-check generation/env, then spawn once
```

## Implementation Contract

### 1. Host admission gate

- `beginRecovery()` returns an incrementing epoch; a repeated begin does not open or reset an existing recovery period.
- `waitForSpawnAdmission()` is an optional hook of the Agent process manager, called before `spawn()`.
- `commitRecovery(epoch)` takes effect only for the current epoch and releases waiters.
- `failRecovery(epoch, error)` releases waiters as failures; the next request must still pass the fail-closed check in `resolveSpawnEnv`.
- The gate holds no workspace/session/task data and does not participate in desktop continuous or web replayable snapshot/queue logic.

### 2. Pending start and generation fence

- `startingByWorkspaceKey` is the workspace-level single lane; dispose may only increment the generation and must retain the in-flight promise until its finally cleanup.
- After command/env resolution and before the actual `spawn()`, the start promise checks in order: the manager is not disposed, the workspace generation is unchanged, and the admission gate is open.
- If any check fails, no child process may be created, and the old promise/client must not be written into `processesByWorkspaceKey`.
- A new request after dispose continues to reuse the old promise until it ends, avoiding a second spawn lane; after the old promise exits, the next request creates a new start promise, and finally cleanup may remove map entries only by promise identity.

### 3. Recovery closure

- `recycleUntilStable` still uses the workspace registry revision as the stability condition; the consumer uses guarded commit to open the gate and commit the Helper marker at the same time.
- After the gate closes, new `getClient` calls wait before command/env resolution, so they no longer keep creating registry revisions; only old requests already in resolution may contribute one extra pass, after which commit happens on a stable revision.
- The registry's duplicate admission semantics continue to be maintained by the producer; this fix does not change the Windows named pipe or the producer package version, avoiding coupling the consumer recovery fix with a CUA producer release.
- The producer's `commitRecovery` is currently a `void` callback, and spawn-env Healthy⇒clear may clear the marker before the producer's next read. Therefore the gate must not wait for "the producer will definitely callback again" as the condition to open, or it would deadlock permanently active; the current gate still closes on the consumer side through the commit/fail paths.
- A stale-generation commit may open the gate one short window earlier than the producer's final closure. That window does not issue old sockets/tokens, but may produce extra `BROKER_UNAVAILABLE` Agents; this is a P2 observation item, and this fix introduces no new cross-repository contract for it.
- If recovery throws, the gate fails closed, logs one warning/error, and leaves recovery to the next request and the existing UI bounded retry; the Host must not start background infinite retries.

### 4. Cross-platform and message links

- Windows: the named pipe has no `.pending` rendezvous and must rely on the Host admission gate to prevent the Agent from spawning before the Helper is ready.
- macOS: the POSIX rendezvous is retained to reduce cold-start races; the gate acts as the shared recovery barrier covering Helper restart/credential-rotation windows.
- Desktop `desktop-continuous` does not splice in web replayable recovery messages; web `web-remote-replayable` continues to recover through snapshot/gap.

## Acceptance and Observation

Cover at least the following regression scenarios:

1. With the gate closed, concurrent `getClient` calls retain only one pending start, and after Helper commit only one Agent spawns.
2. During a suspended command/env resolution, executing `disposeWorkspace` means the old start does not spawn after recovery; a subsequent new request can spawn successfully.
3. When recovery commit fails, waiters receive an error and no Agent with old credentials spawns.
4. Windows and macOS use the same gate behavior; platform differences exist only in the Helper transport/rendezvous layer.
5. Existing desktop continuous and web remote replayable session realtime tests keep passing.

Production logs should correlate the following one-time lifecycle events by workspaceKey/epoch: `recovery_begin`, `spawn_admission_wait`, `recovery_commit`/`recovery_fail`, `spawn_blocked_by_generation`; the commit log also records whether admission was actually released.
Do not judge stale generation solely by the number of spawns between two admission logs; generation or marker evidence must be combined.
Per-stream/chunk logging still uses debug to avoid log-volume explosion.
