# WSL Task Status Inconsistency: Root-Cause Analysis and Fix Plan

Date: 2026-08-21 (T1/T2), 2026-09-04 (T3) | Status: analysis and fix complete | Branch: `fix/wsl-status`

## User Symptoms

When connected to a WSL project, task running states in the left task bar and chat area persistently disagree, in both directions:

- Symptom 1: the task list spins (loading) while the chat task has ended;
- Symptom 2: the task list does not spin while the chat task is still in progress.

Incident environment: PixCode 3.9.0 (commit cb07e825, Windows 11, production), workspace `remote:wsl:default:/home/dev`.
Evidence material: user log bundle `pixcode-logs-20260821-202010-wsl-status` (including 4 days of desktop logs, Windows-side CLI logs, and tasks-index.sqlite).

## Conclusion

**Probable (root-cause mechanism confirmed)**. The left task bar and chat area come from **two independent subscription pipelines** of the same CLI authoritative state
(sessions-index topic vs conversation topic), with divergence occurring at the publish gate / transport / recovery layer,
solidified into persistent inconsistency by two implementation bugs violating "declared invariants":

1. **Consumer side (T1)**: after renderer `SessionsIndexStore` enters `status="error"`, it retains the old projection,
   consumers do not check status, and error is a non-self-healing terminal state -- old `phase=running` continues rendering as spinning without live proof;
   after the subscription dies, new turns' running frames also never arrive.
2. **Authority side (T2)**: in no-subscriber windows, the CLI gateway uses the `hasSubscribers()` gate to silently drop phase transitions,
   and resubscription hitting an existing publisher does not replay live projection seeds -- every later subscribe/resync
   obtains a snapshot phase stuck at the old value.

The chat area has neither defect (the conversation store is freshly established each time a session opens; hydration force-synthesizes unclosed turns
into `TurnComplete(cancelled)` closure), so the two surfaces diverge. WSL scenarios frequently trigger the
entry conditions: on the incident day, the WSL Agent CLI changed generations 3 times (reopening the workspace hard-kills and restarts it), sessions-index
subscriptions jittered for 7 rounds (19:33-19:36), and the same-transport-stack SSH bridge had 1 ECONNRESET.

The sole reason for grading probable rather than confirmed: in production builds, all renderer logs are no-op
(`packages/ui/src/logger.ts:38`), so the two stores' state sequences at screenshot time cannot be replayed.

## Violated Invariants (all declared in code/spec)

- "Task-list loading must be explicitly proven by the current runtime"
  (comment at `packages/ui/src/lib/taskListItemPresentation.ts:28`;
  dormant-branch comment at `packages/ui/src/v4/sessionsIndexStore.ts:585`).
- "On disconnect, recover by snapshot / cold subscriptions are overwritten by the currently registered live projection"
  (`docs/v4-refactor/14-sessions-index.md:15,54`).
- "On CLI runtime restart, after existing listeners receive the restart signal, each active store full re-subscribes exactly once"
  (`docs/v4-refactor/04-sync-and-recovery.md:204,215-216`).

## Causal Chain and Event Order

```
Trigger: WSL bridge jitter / user reopens the WSL workspace (CLI generation change)
   │
   ▼
T1 (consumer side): resync/recovery fails in the jitter window
   -> failRecovery() only sets status="error", without clearing the projection or retrying
     (sessionsIndexStore.ts:522-527; resync failure likewise :459-468;
      handleFrame never changes status back to live)
   -> old phase=running continues existing without live proof
   │
T2 (authority side): TurnStarted/TurnComplete in no-subscriber windows are dropped by the gate
     (v4-gateway.ts:816), and resubscription takes the existing branch without replaying live seeds
     (v4-gateway.ts:932-940)
   -> every later snapshot remains at the old phase
   │
   ▼
Downstream symptoms: useWorkspaceSessionsIndexItems unconditionally consumes store.getSessions()
     (useWorkspaceSessionsIndexItems.ts:177-191, without checking status)
   -> stale running -> spinning (symptom 1); with the subscription dead, new running is invisible (symptom 2);
     chat displays truth through an independent conversation subscription + hydration self-healing -> persistent inconsistency
```

```
Current:
CLI(WSL)              renderer sessionsIndexStore           Task list      Chat area
  │ TurnStarted -->     live, phase=running                  spinning ●       streaming
  X bridge jitter/generation change: resync failure / recovery timeout
  │                     failRecovery → status=error
  │                     (retains old running, no retry)             spinning ●(stale)
  │ TurnComplete --> (subscription dead or gate-dropped, frame never arrives)
  │                     error=terminal, never converges                   spinning ●(permanent)  ended <-> inconsistent

After fix:
  X same failure
  │                     failRecovery -> status=error + clear projection  no spinning (does not claim unproven state)
  │                     bounded-backoff fresh subscribe (forceSnapshot)
  │  <-- subscribe --   snapshot = authoritative current value (R-B guarantees fresh reduction state)
  │                     status=live, phase=truth                consistent with chat ✓
```

## Incident Log Event Chain (local time UTC+8, 2026-08-21)

```
17:35:22  connect WSL (target=wsl:Ubuntu:dev) -> WSL-internal remote host pid 1061
17:35:42  Agent CLI gen1 starts (pid 1094)
18:05:48  [same-transport-stack SSH connection] read ECONNRESET (bridge connections do break, log:15098)
18:53:23  user reopens the WSL workspace -> gen1 killed (log:25108) -> 18:53:34 gen2 (pid 15160)
19:32:20  reopen again -> gen2 killed, turn unclosed (log:28225)
          -> persisted state remains running+activeTurnId (divergence breeding ground)
19:32:33  gen3 starts (pid 15402)
19:33:24  sess_5f6c01d1 readSession snapshot = sessionStatus:'running',
          activeTurnId:turn_60441ab9 residual confirmed (log:28667,28673,28677)
19:33-19:36  sessions-index subscription jitter for 7 rounds (subscribe -> unsubscribe seconds later, looping)
19:48-19:53  whole app restart
20:19:52  5th WSL connection (log:35050) -> 20:20:02 remote host (818) + agent generation change again
20:19:58  user exports logs (bundle ends 20:20:10)
```

Red-signal script (read-only assertions, CONFIRMED consistently across two consecutive runs):
`A1(agent gen2 exit)=1  A2(gen3 start)=1  A3(running+activeTurn residual snapshot)=1  B(renderer log lines)=0  C(remote bridge disconnect)=1  D(WSL manual reconnects)=5`

## Key Evidence Index

| #   | Fact                                                                                                                               | Location                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | The list spinner trusts only sessions-index real-time phase, not persisted status                                                  | `packages/ui/src/v4/taskListRowActivity.ts:35`, `packages/ui/src/lib/taskListItemPresentation.ts:24` |
| 2   | Error state retains the old projection with no exit; the dormant branch correctly clears                                           | `packages/ui/src/v4/sessionsIndexStore.ts:522-527,459-468` (contrast :585-590)                       |
| 3   | Consumers do not check status, and error is excluded from hydrating                                                                | `packages/ui/src/v4/useWorkspaceSessionsIndexItems.ts:85-91,177-191`                                 |
| 4   | The store is a workspace-level long-lived object, not rebuilt on tab switches/panel closes, so error lockup has no user rescue     | `packages/ui/src/v4/sessionsIndexRegistry.ts:88-142`                                                 |
| 5   | CLI no-subscriber gate + existing publisher does not replay seeds                                                                  | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts:816,932-960`              |
| 6   | `flushIndex` self-no-ops on empty subscriptions and deltaLog is bounded (gate removal is safe)                                     | `v4-gateway.ts:845-850`, `sessions-index-publisher.ts:93-99`                                         |
| 7   | Sessions-index is a downstream narrow projection of the conversation projection (both surfaces share a source)                     | `v4-gateway.ts:817-822`                                                                              |
| 8   | Cold-start seeds are unconditionally completedSuccess (never publish running)                                                      | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/v4-bridge.ts:1239-1250`                    |
| 9   | Hydration synthesizes unclosed turns into cancelled closure (chat self-healing)                                                    | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts:786-788`        |
| 10  | Remote lifecycle/restart passes implicitly through two-hop RPC without an explicit relay; RepoWiki has a prior failure             | `packages/desktop/src/host/remoteWorkspaceServiceCollection.ts:173,300-307`                          |
| 11  | Conversation-side generation changes use ReplaceableConversationTransport.replace(), freshly established each time a session opens | `packages/ui/src/v4/workspaceConnectionRegistry.ts:167-189`                                          |
| 12  | Production-build renderer logs are all no-op (the largest blind spot in this localization)                                         | `packages/ui/src/logger.ts:38-41`                                                                    |

## Excluded Candidate Causes

- CLI cold start publishes persisted running as-is -> counter-evidence: cold seeds force `completedSuccess` (v4-bridge.ts:1239).
- Sqlite tasks-index `status=running` residue directly causes spinning -> counter-evidence: the UI explicitly does not trust persisted status.
- The two surfaces are two state machines on the CLI side -> counter-evidence: sessions-index is a downstream projection of the conversation snapshot.
- Conversation-frame 30-150ms debounce timing differences -> sub-second, unable to explain screenshot-able persistent inconsistency.
- Mobile remote-control pipeline interference -> the screenshot is desktop, and web-remote bridge logs all point to local test-00x workspaces.
- Remote lifecycle events are not forwarded at all -> counter-evidence: the per-remote-session attachment channel + ProxyChannel
  delayed-discovery branch can pass them through (`packages/rpc/src/proxy-channel.ts:64-80`), and the Local Host itself consumed
  remote lifecycle (`pixcodeAgentConnectionScope.ts:627-645`). Reliability is not e2e-covered and is listed as a follow-up.

## Recommended Fix (minimal coherent change, two complementary parts, both root-cause fixes)

### R-A: `packages/ui/src/v4/sessionsIndexStore.ts` -- restore "loading must have live proof + eventual convergence"

1. `failRecovery`, resync-failure branches, and `connect` non-transient failure branches: on entering `error`, clear the projection consistently with `dormant`
   (`this.state = EMPTY_SESSIONS_INDEX_STATE; this.cachedList = null`).
2. `error` is no longer terminal: after entering it, automatically initiate a fresh
   `connect(transport, { forceSnapshot: true })` with bounded backoff (for example a 5s/15s/60s capped loop); on runtime-unavailable errors, follow the existing branch
   into `dormant` (preventing reconnect storms; dormant is woken by lifecycle available).

### R-B: `apps/pixcode-cli/.../v4-gateway.ts` `publishCurrentSummaryToIndex` -- restore "reduction-state fidelity"

- Remove `!indexPublisher.hasSubscribers()` from the early-return condition (retain `!indexPublisher`);
  `flushIndex` naturally no-ops on empty subscription sets, with frame semantics/seq accounting/schema all unchanged.
  Thereafter, subscribe/resync snapshots at any moment reflect the authoritative current phase.

### R-C (defense in depth, strongly recommended but not part of this symptom fix)

- Production-build renderer `logger.ts` should at least allow `warn/error` to persist through the bridge -- the largest blind spot in this localization,
  and a prerequisite for verifying fix effectiveness and upgrading probable to confirmed.

### Architecture Decisions Needed (not decided unilaterally, independent of this fix)

- Remote two-hop event pass-through lacks an explicit relay contract (RepoWiki has a prior case): add e2e assertions for cross-bridge lifecycle events.
- Sessions-index has no keepalive/watermark validation frames: after R-A+R-B land, incremental value is limited and can wait.
- Workspace-dispose hard-killing the agent causes running+activeTurnId persistence residue: chat hydration already closes it and
  cold seeds already use completedSuccess, making this hygiene improvement rather than this symptom's root cause.

## Root-Cause Elimination Proof (repair-sufficiency gate)

1. Eliminated cause-producing transitions: T1 = "after recovery failure, the store remains in a non-self-healing terminal state carrying old running"
   (R-A makes it non-reproducible: clear without proof and necessarily retry); T2 = "phase transitions in no-subscriber windows are permanently absent from
   reduction state" (R-B makes reduction state unconditionally follow live projection).
2. Invariants become true before any recovery/fallback runs: R-A clears on the same synchronous path that enters error (before retry);
   R-B corrects at the event ingest point (before any subscription/resync read).
3. It still holds with new retries disabled: R-A clearing alone eliminates "stale running spinning"; after R-B alone, any snapshot
   is the truth at that time.
4. Visible failure is not turned into silent corruption: `status=error` remains observable; clearing revokes only "unproven running claims",
   while persisted task rows continue displaying through tasks-index without row loss.
5. Only the combination is complete: fixing only R-A lets retries obtain stale snapshots (T2 scenario); fixing only R-B leaves error terminal
   lockup + old running rendering intact (T1 scenario).

## Risk Assessment

- Protocol, schema, persistence format, and public RPC contracts have zero changes; the two changes are mutually independent and separately revertible.
- R-A only tightens the `error` branch and adds backoff retries, leaving `live/connecting/dormant` paths untouched; retry failures fall into the existing
  dormant branch without storms.
- R-B's behavioral difference is only that reduction state advances normally without subscribers: CPU is summariesEqual-level comparison (ModelStreaming already excluded),
  memory is bounded by `maxDeltaLog`, and host syncers and mobile pipelines benefit equally.
- Desktop continuous and mobile replayable boundaries are untouched (stream/snapshot/queue semantics unchanged).

## Verification Plan (write tests first, then change code)

1. Regression test 1 (must be red before the fix): `packages/ui/test/sessionsIndexStore.test.ts`
   -- store live with `phase=running` -> inject recovery fail-closed -> assert projection cleared with no running;
   advance fake timers -> assert that after automatic fresh subscribe succeeds, `status=live` and the projection is the new snapshot.
2. Regression test 2 (must be red before the fix): `apps/pixcode-cli/packages/bootstrap/tests/v4-gateway-sessions-index.test.ts`
   -- first subscribe -> unsubscribe all -> inject TurnStarted+TurnComplete in the no-subscriber window -> resubscribe
   -> assert the snapshot phase is the current truth rather than the pre-window old value.
3. Invariant tests: enumerate all error-entry paths (failRecovery/resync failure/connect non-transient failure), none retaining
   sessions; no-subscriber ingest sends no frames and deltaLog does not exceed its cap.
4. Adjacent tests: `notOwned` self-healing branch, dormant->available wakeup, and retries hitting runtime-unavailable entering dormant
   without looping.
5. Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit:affected`.
6. Runtime replay (must be green after the fix): connect WSL -> send a long task -> reopen the workspace while running (reproducing the 19:32 generation sequence)
   -> assert list spinner and chat converge consistently within 30s; after R-C persistence, assert in logs that the store converged through fresh subscribe
   rather than fallback paths.

## Remaining Risks and Follow-Up Material

- In-device state at screenshot time cannot be replayed (renderer has no logs), so grading is probable; R-C landing can close the loop.
- On the next reproduction, have the user additionally export WSL-internal `~/.pixcode/cli/log` (the current bundle contains only Windows-side CLI logs).
- Remote two-hop implicit event pass-through reliability is not e2e-covered; follow up independently.

## Fix Implementation Record

This check confirms R-A/R-B align with the current implementation and regression phenomena; new fixes are:

- `SessionsIndexStore` immediately clears the sessions-index projection on recovery or non-transient subscribe failure, revoking
  `running` states without live proof; it then initiates `forceSnapshot` fresh subscribes with 5s/15s/60s capped bounded backoff.
  Runtime-unavailable continues entering `dormant` without starting polling.
- `ConversationV4Gateway.publishCurrentSummaryToIndex` removes the `hasSubscribers()` early return. Without subscribers,
  `SessionsIndexPublisher` still reduces and accounts, `flushIndex` naturally no-ops, and the next subscribe/resync
  snapshot therefore reflects the current phase within the window.

Regression test coverage:

- `packages/ui/test/sessionsIndexStore.test.ts`: recovery fail-closed clearing and fresh subscribe, non-transient
  subscribe 5s/15s backoff.
- `apps/pixcode-cli/packages/bootstrap/tests/v4-gateway-sessions-index.test.ts`: after `TurnStarted` in a no-subscriber window,
  resubscribe snapshots return `phase=running`.

R-C (production renderer allowing `warn/error`) and remote lifecycle e2e remain independent follow-ups, unchanged this round.

## Fix Review Record (2026-08-21, reviewed commit `41ef87616e`)

Conclusion: **the fix direction is correct and implementation quality is high, so it can be retained; one same-class omission was found and has been completed in a later fix.**

### Verified Correct

- **R-B** (`v4-gateway.ts` `publishCurrentSummaryToIndex`): consistent with the plan, removing only the
  `hasSubscribers()` gate while retaining the `!indexPublisher` early return; `flushIndex` self-no-ops on empty subscriptions and
  deltaLog is bounded (`sessions-index-publisher.ts` `record()` truncates by `maxDeltaLog` shift), making the change safe.
- **R-A** (`sessionsIndexStore.ts`): implementation is more detailed than the plan, with race points verified item by item:
  - `failAndScheduleRecovery` clears the projection + sets error + best-effort unsubscribes the old subscription + 5s/15s/60s
    capped-loop retries; retry callbacks carry triple guards for `closed / transport reference / generation`, so any external
    connect / replaceTransport / generation change invalidates old timers;
  - After clearing, `subscriptionId = null`, so `handleFrame` naturally rejects late frames from dead subscriptions, with no "error-state frame absorption" intermediate state;
  - The retry chain threads `errorRecoveryRetryAttempt`, with external connect alone resetting the count,
    keeping it independent from transient retries (EBUSY, etc.) and their separate backoffs;
  - New runtime-unavailable routing in connect / resync failures uniformly goes through `handleRuntimeUnavailable()`
    into dormant (without spinning on a dead runtime), also fixing the original implicit residue where "connect failure entered dormant without clearing the projection";
  - Existing paths such as `notOwned` special cases, dormant->available wakeup, and restart backoff were not broken.

### Non-Regression Proof (red -> green)

- Red verification: on parent commit `dc810f6df8` source, retaining only the new tests --
  2 new cases in `sessionsIndexStore.test.ts` failed and 1 new case in `v4-gateway-sessions-index.test.ts`
  failed (the new tests do catch the original defects).
- Green verification: both files fully green on fixed code (28 + 16 passing).
- Gates: root `pnpm typecheck` passed; `pnpm lint` had 0 errors (39 warnings, none involving this round's changed files).
  Local `tsc --noEmit` in `apps/pixcode-cli/packages/bootstrap` had 3 pre-existing/environment errors
  (`product-projection.ts:2457`, `workspace-model-catalog.ts:22-23`), none in this round's changed files,
  to be rechecked against CI.

### Omission (since repaired)

- The session-deletion path in `v4-gateway.ts` `cleanupSessionRuntime` (at :1927 during review) still retained the same gate:
  `if (indexPublisher?.hasSubscribers() && indexPublisher.removeSession(sessionId))`.
  This is another write point for the "reduction-state fidelity" invariant: sessions deleted in no-subscriber windows do not execute `removeSession`,
  leaving reduction-state residue -> deleted tasks "revive" in resubscribe snapshots (possibly spinning with old phase=running).
  `hasSubscribers() &&` has likewise been removed per R-B, with a regression test added asserting that resubscribe snapshots after cleanup in unsubscribe windows
  do not contain that session.
- `hasConversationSubscribers` at :1898 in the same file is a conversation-side residency-reclamation judgment, unrelated to this fix and excluded.

### Other Observations (non-blocking)

- R-C is unimplemented: the online "probable -> confirmed" observation loop is not yet established, and store state transitions remain invisible on reproduction.
- Existing dormant tests already indirectly cover clearing after first dormant entry through stale-running presets; no additional
  production behavior changes were added.

> Todo103: the following retains staging T3 historical investigation and adjudication; this round's evidence is recorded separately in the integration ledger, without treating historical verification as this round's pass.

## Second Incident (2026-09-04, PixCode 3.11.1): Settings Overlay on a Remote Workspace Displaces the Sidebar Sessions-Index Subscription (T3)

### Symptoms and Grading

The same user reported again on 3.11.1 (commit 87a07145) that "the left task spins while chat has completed"; this time only symptom 1 appeared and only one
task was affected. Grading is **confirmed**: Windows desktop logs + WSL-side CLI logs + code paths agree across three sources. R-A/R-B had landed,
but they cover only "error exists" and "no-subscriber gate" failure classes; this is a third mechanism, **T3: silent subscription replacement**, producing no
error at any point, so R-A's backoff retry pipeline is never triggered.

### Causal Chain

```
With a remote workspace (remote:wsl:default:root:/root/src/plancov, remoteSessionId df0312a2...) active, open the Settings tab
  -> Root.resolveRootWorkspaceShellTarget takes fallback: identity retained, workspaceRemoteSessionId=undefined
    (packages/ui/src/root/rootWorkspaceShellTarget.ts; commit a38a37f862 supplemented only identity)
  -> App.useWorkspaceTerminalTaskNotifications scope has no endpointKey
    -> sessionsIndexRegistry key "__base__\0<identity>" != sidebar useWorkspaceTaskLists key "<remoteSessionId>\0<identity>"
    -> creates a second SessionsIndexStore + transport and sends subscribeSessionsIndexV4 again for the same topic
  -> both subscriptions reach the CLI through the same host-rpc facade / relay facade with the same connectionId
    -> SessionsIndexPublisher.subscribeReserved "one subscription per connection": the sidebar subscription is deleted without any signal
  -> close Settings -> notification hook store unsubscribes -> that topic's subscriptions on that attachment reach zero
  -> sidebar store remains status=live and never receives frames again: tasks running at the freeze moment spin permanently, with time stopped at the moment Settings opened;
    later-created tasks do not exist in the store, rows fall back to tasks-index -> no spinning while running and no badges while awaiting input
```

Incident log anchors (local time UTC+8): 12:50:41 sidebar subscribes to plancov (583ms); 12:50:54 EDGES task resumes;
**12:51:03 open Settings -> second subscribe (11ms, remote round trip)**; 12:51:53 close Settings -> remote unsubscribe;
then four identical open/close cycles at 12:56/13:39/14:04/14:32; 15:36:56 CLI `turn.completed` and the remote syncer broadcasts the terminal state
(tasks-index already wrote completed, and the user mark-read before opening the task); at about 16:21 the screenshot sidebar still shows running + "3 hours"
(frozen lastActivityAt approx. 12:51). WSL CLI logs confirm a single process, single workspace key, and no agent restart, excluding CLI projection staleness.

### Fix (root-cause repair, minimal coherent change)

- `packages/ui/src/root/rootWorkspaceShellTarget.ts`: `resolveRootWorkspaceShellTarget` gains a `workspaceTabs`
  input; during Settings overlay, it finds the covered workspace tab by `workspaceKey` and backfills its `remoteSessionId`, making the shell target fully consistent with
  tab active state. Unconnected or closed tabs retain `undefined` (the same semantics as active state).
- `packages/ui/src/Root.tsx`: the call site passes all workspace tabs in the window (reusing the existing memo, renamed `windowWorkspaceTabs`).
- Registry, facade, CLI publisher, and UI display rules are unchanged: in Settings mode the notification hook and sidebar obtain the same registry key,
  `acquireSessionsIndex` takes the `refCount++` branch, and the second subscription is no longer produced at the source.

### Root-Cause Elimination Proof

1. Eliminated transition: the shell target outputting incomplete identity during Settings overlay (identity present, remoteSessionId absent).
2. The invariant holds before any recovery logic: acquisition hits the same entry, and the CLI replacement statement never executes.
3. No fallback dependence: even without R-A retries, heartbeats, or UI override rules, the original scenario no longer occurs.
4. No silent corruption introduced: closing Settings only decrements refCount, and the sidebar subscription survives continuously.

### Tests

- `packages/ui/test/rootWorkspaceShellTarget.test.ts`: corrected the original case (it had locked `workspaceRemoteSessionId: undefined`
  as expected) and added four cases: identity matching, unconnected tab, closed tab, and local tab. 2 red before the fix.
- `packages/ui/test/rootSettingsSessionsIndexSubscription.test.ts`: single-connection CLI replacement-semantics mock; sidebar scope +
  Root-resolved notification scope produce only 1 subscribe; after closing Settings, the sidebar still receives running->completedSuccess. Red before the fix
  (the second store subscription was `six-2`, replacing `six-1`).
- e2e `SSH-P0-TASK-03` (pending, `packages/desktop/test/e2e/conversation-session/remote/configuration/conversation-session-ssh-remote-settings-overlay-sidebar-status.test.ts`):
  continuation responses delayed 15s, toggling Settings while running, asserting the sidebar spins first and converges after completion; fixture contract checks pass, pending a real SSH run.

### Outside This Fix (not part of this symptom fix, requiring separate decisions)

- D1 observation (implemented, separate commit): at the `acquireSessionsIndex` entry, reverse-look up the remote session an agentService object belongs to by object identity
  (`findRemoteWorkspaceSessionIdForAgentService`); when a scope's `endpointKey` (defaulting to `__base__`) is inconsistent with it, persist
  `v4.sessions_index.scope_endpoint_mismatch` through `logger.lifecycle.warn` (with endpointKey / remoteSessionId /
  workspaceKey / workspacePath), recording only one entry per scope. It only records, without changing keys or subscriptions -- this production log had no
  renderer traces and could only be reverse-inferred from RPC fingerprints (`system.listIntegratedTerminalShells` +/-3s); this log exposes same-class key inconsistencies
  directly in user logs. Test: `packages/ui/test/sessionsIndexRegistryEndpointMismatch.test.ts`.
- D2 design decision: CLI "one subscription per connection, replacement without notification" (10 section 3.1) + attachment facade unified connectionId let any secondary subscription bypassing
  the registry silently kill the first; the earlier premise for judging keepalive "deferrable" (failures manifest as errors) has been overturned.
  Candidates: on CLI replacement, send a `subscription.replaced` fault to the old subscription's connection (directly connecting into R-A's error->fresh subscribe),
  or have the facade notify the old owner when `remember()` evicts an owned entry.
- D3 mitigation (not recommended): letting newer terminal tasks-index rows override stale running activity would mask symptoms and run opposite to
  "loading must be proven by runtime".
- Incidental finding (separate ticket): twelve `pixcode-agent.createSession FAIL` events from 14:50:36-14:51:38 routed a local workspace key to the WSL remote service.
