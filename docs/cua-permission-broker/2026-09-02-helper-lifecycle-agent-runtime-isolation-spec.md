# Helper Lifecycle Must Not Affect Agent Runtime Spec

## Status

- Status: P0/P1/P2 implemented; default assembly's timed health probes and their automatic recovery removed
- Date: 2026-09-02
- Last updated: 2026-09-03
- Scope: Desktop local Host, Computer Use Helper, PixCode Agent runtime, `pixcode-cua` MCP broker
- Related issues: `ZCT-2094300783841067008`, `ZCT-2095050283542110208`
- Supersession: once confirmed, this spec supersedes the old "Helper ready/recovery must recycle persistent Agents" agreement;
  Agent recycle parts in the [CUA Helper Recovery-Period Agent Start Admission Spec](./cua-agent-recovery-admission-gate.md)
  must converge per this spec. The old spec's fail-closed, process identity validation, and spawn generation fences remain.
- Superseded clauses (2026-09-21): this spec §3.1's "2026-09-10 spawn fast path" and §3.3's bounded probe entry for "Agent spawn env
  deciding whether current broker tuples may inject" are superseded by the
  [CUA Helper Lazy Startup Spec](./2026-09-21-cua-helper-lazy-startup-spec.md) — spawn env
  credential injection no longer performs any health judgment; this spec's other clauses remain effective.

## 1. Product invariants

Computer Use Helper is CUA's capability provider, not the Agent runtime's lifecycle owner.

Permanently required:

1. Helper cold starts, delayed readiness, health probe failures, permission recovery, and process restarts must never proactively terminate or restart Agents.
2. Helper lifecycle events must not block other modules' startup or recovery, including model providers, MCP, task index, session
   hydration, conversation subscriptions, and ordinary Agent turns.
3. When Helper is unavailable, only CUA tool availability degrades; non-CUA conversations, ordinary MCP, and Agent runtimes must not enter
   `workspace-dispose`.
4. Agent restarts are decided only by Agent crashes, workspace closes, explicit user operations, or Agent runtimes' own recovery policies.
5. "Helper ready" is not an implicit "Agents must respawn" signal.
6. Hosts must not poll Helper health by timer; health checks occur only at explicit on-demand boundaries like CUA startup, resolution, calls, and permission confirmation,
   with check failures never triggering Agent runtime lifecycle actions.

Target state:

```text
Helper lifecycle:  STARTING -> READY -> DEGRADED -> READY/STOPPED
                         |         |          |
                         |         |          +--> CUA tool retryable error
                         |         +-------------> CUA tool available
                         +------------------------> CUA tool waits/retries

Agent lifecycle:   STARTING -> RUNNING ------------------------------> STOPPED
                                  ^                                     ^
                                  |                                     |
                 Helper events --+-- never call disposeWorkspace ------+
```

## 2. Current problems and evidence

Historical implementations had two Helper → Agent reverse control chains (this P0 severed Agent-recycling side effects):

```text
resolveSpawnEnv
  -> buildCuaProductHelperAgentEnv
  -> start/checkHealth Helper
  -> may wait or return BROKER_UNAVAILABLE

Helper timed liveness/recovery (historical path, now removed)
  -> resolver.restart() / reconcileRecoveredHelper()
  -> recycleUntilStable()
  -> disposeWorkspace()
  -> cleanupManagedProcessWithRetry("workspace-dispose")
  -> Agent SIGTERM + new Agent spawn
```

Related facts:

- Agent spawn stages wait for Helper env resolution in [node.ts](../../packages/services/src/node.ts);
- `reconcileRecoveredHelper()` historically executed persistent-agent recycle; it now only cleans later spawn
  admission markers, see
  [cuaProductMcpResolver.ts](/Users/dev/pixcode-cua/src/broker/server/cuaProductMcpResolver.ts);
- `disposeWorkspace()` ultimately cleans Agents with `workspace-dispose`, see
  [pixcodeAgentProcessManager.ts](../../packages/services/src/pixcode-agent/pixcodeAgentProcessManager.ts);
- Both tickets show `Helper unreachable -> Helper ready -> Agent SIGTERM(workspace-dispose) -> new Agent`.

### Cold-start pre-reservation and recovery recycling are not the same path

At cold start, Hosts may pre-reserve sockets/tokens first, Agents use pre-reserved tuples, and Helpers atomically hand over transport after readiness;
that path's design goal is not restarting Agents.

But these cases fell into old recycling paths:

- Agent spawns exceeding grace marked `BROKER_UNAVAILABLE`;
- Helper liveness watchdogs probing every 10 seconds and directly calling `resolver.restart()`;
- Helper restarts generating fresh sockets/tokens while old Agents still hold old credentials;
- `reconcileRecoveredHelper()` batch-calling `disposeWorkspace()` by workspace registry.

Deleting one `disposeWorkspace()` is therefore insufficient: P0 simultaneously removed recovery callbacks' Agent side effects
and made ordinary Helper restarts prefer reusing host transport; later P1 continues solving Agent spawn full non-blocking and long-term
stable facades.

## 3. Normative behavior

### 3.1 Helper startup

- 2026-09-10 spawn fast path: complete startup stays with the original tracker; with safe `reservedTransport` present
  and no unavailable markers, return immediately without waiting 1s to read the same tuple. Windows still waits for
  `transport_ready` first; no-reservation, warm health failure, and background startup failure keep original admission rules.
- Helper startup must be Host-internal detached/background operations.
- General service initialization, Agent spawn, session resume, task index, and ordinary MCP initialization must not wait for Helper
  full readiness.
- Hosts should generate and hold broker transport admission tuples early; tuple generation itself must not wait for Helper
  native backends, TCC, or complete health probes.
- If tuples can safely pre-reserve, Agents may start carrying them; broker clients use
  bounded, cancellable retry while Helpers are not ready.
- If tuples are temporarily unavailable, Agents may still start, but CUA tools must fail with retryable `broker_not_ready`;
  that state must not register workspaces that later trigger Agent recycle.

### 3.2 Helper ready

Helper ready may complete only these actions:

- Publish current Helper readiness, generation, and socket/transport availability;
- Clean Helper's own startup markers;
- Wake waiting CUA tool retries;
- Record one low-frequency lifecycle telemetry entry.

Helper ready prohibits:

- Calling `disposeWorkspace()`;
- Calling `recycleUntilStable()`;
- Closing or rebuilding Agent protocol clients;
- Triggering session resume as Helper-ready side effects;
- Triggering any Agent operations in other workspaces.

### 3.3 On-demand health checks and Helper recovery/restart

Default product assembly must create no periodic Helper liveness timers and must not auto-call
`resolver.restart()` over one idle-period probe failure. Permitted health-check entries require explicit demand triggers:

- Agent spawn env deciding whether current broker tuples may inject;
- CUA MCP server resolve/request boundaries confirming current Helper availability;
- Users completing permission authorization, requiring explicit verify/restart;
- Host startup, shutdown, or Helper process-exit events completing only their own state settlement; exit events never proactively restart,
  with next CUA demand boundaries starting/recovering on demand.

Even if Helpers hang during idle periods, therefore, no background timed tasks proactively probe or restart them; next CUA on-demand boundaries
execute bounded `checkHealth`, with failures only recovering Helpers or returning CUA-only retryable/fail-closed results. Non-CUA
modules, Agent runtimes, sessions, and task state never participate in that recovery.

Helper recovery must split into two uncoupled results:

```text
Helper recovery result
  ├─ readiness: starting | ready | degraded | stopped
  ├─ helperGeneration / processIdentity
  └─ agentInvalidationRequired: false
```

Under this spec `agentInvalidationRequired` defaults constantly to `false`. Helper recovery must not implicitly trigger Agent restarts.

If Helper processes truly exit:

- Hosts reclaim and revalidate Helper process identities;
- Host broker facades keep Agent-side connection contracts unchanged;
- Current CUA requests return retryable or `possibly_sent` per delivery-safety rules;
- New CUA requests retry after Helper readiness;
- Ordinary Agent turns, session events, task index, and other MCP keep using original runtimes.

### 3.4 Credentials and transport

Final implementations must satisfy either equivalent condition:

1. Agents see broker facade sockets/tokens stable across Host lifetimes, with Helpers only as facade downstream implementations;
2. Agent-side MCP clients support in-place reconnection on Helper generation changes, obtaining current valid credentials through Hosts,
   without Agent restarts or session rebuilds.

Prohibited approaches:

- Merely deleting Agent recycle while still generating brand-new sockets/tokens per ordinary Helper restart;
- Letting Agents keep old bearer tokens while expecting old MCP connections to gain new credentials automatically;
- Writing new tokens into global Agent env, ordinary MCP env, hooks, or Bash subprocess environments.

Credentials must keep original security boundaries: injected only into official CUA MCP servers, with Helper process identity, peer, generation, and
old-process exit evidence must keep fail-closed validation.

### 3.5 CUA behavior when Helper is unavailable

CUA tool calls process in this order:

```text
CUA tool request
  -> Host facade has current Helper
       ├─ yes: normal call
       └─ no: bounded wait/retry
                ├─ Helper ready: continue current request
                ├─ retryable timeout: return broker_not_ready
                └─ possibly_sent: no automatic replay; existing safety semantics decide
```

`broker_not_ready` affects only that CUA tool call, never escalating to `workspace-dispose`, session errors, or Agent
runtime restarts. Retries require absolute deadlines, never infinite background retries inside Hosts.

### 3.6 CUA plugin toggle startup gating

When plugin settings switch CUA from enabled to disabled and configuration commits, that commit writes only startup configuration without touching current runtimes:

```text
plugin disable committed
  -> persist plugin enabled=false
  -> show "Existing conversations need a PixCode restart to take effect"
  -> leave existing Agent/MCP/Helper untouched

next session create/resume (including the same workspace Agent process)
  -> read plugin enabled=false
  -> do not inject CUA MCP
  -> do not start or consume Helper
```

That path must not depend on periodic watchdogs, background health probes, or Agent restarts. Running Agent processes, sessions,
existing CUA MCP, Helper, ordinary MCP, and non-CUA subprocesses stay unchanged; existing conversations after settings disable therefore need PixCode restarts
to fully switch to new startup configuration. Agent subprocesses may keep reusing by workspace, but each newly created or re-materialized
session runtime must re-read plugin gating; new conversations after disabling must not inject CUA MCP or regain CUA capability from background Helpers.
Helpers may remain resident until Host/App lifecycle ends, unconsumed by new sessions.

## 4. Boundaries and state owners

| State/fact                   | Authoritative owner                | Helper may modify | Agent may be affected                                          |
| ---------------------------- | ---------------------------------- | ----------------- | -------------------------------------------------------------- |
| Helper process/readiness     | Host + Helper lifecycle            | Yes               | Only CUA tool readiness                                        |
| Broker transport facade      | Host                               | Yes               | Agent connection contracts unchanged                           |
| Agent process/runtime        | Agent process manager              | No                | Only Agent's own lifecycle policies may modify                 |
| Session messages/active turn | Agent runtime/session store        | No                | Helper must not clear or rebuild                               |
| Task index metadata          | Host task index syncer             | No                | Helper ready must not trigger Agent dispose                    |
| CUA tool retry state         | CUA broker client/facade           | Yes               | Only current CUA requests                                      |
| Desktop realtime             | `desktop-continuous` attachment    | No                | No Helper-dedicated replay messages inserted                   |
| Mobile remote realtime       | `web-remote-replayable` attachment | No                | Snapshot/gap recovery continues; no independent Helper created |

Workspace isolation keeps using `workspaceIdentity?.trim() || workspacePath`; Helper recovery must not mistake different remote workspaces for one Agent by bare
`workspacePath`.

## 5. Phased implementation

### P0: sever reverse lifecycle control (hemostasis)

- Remove `disposeWorkspace` side effects from Helper ready, liveness recovery, and `reconcileRecoveredHelper` paths.
- `CuaProductHelperWorkspaceRegistry` no longer serves as Agent recycle target sets; if temporarily retained, only for readiness
  observation and telemetry.
- `resolveSpawnEnv` stops waiting for complete Helper readiness; it consumes pre-reserved tuples, stable facade tuples, or immediately
  returns CUA-only `broker_not_ready` states.
- Keep old process identity, generation fence, and fail-closed checks, avoiding old-token pass-through in the name of "decoupling".

### P1: establish stable broker facades

- Hosts hold stable Agent-facing sockets/capabilities; Helper connections are replaceable downstreams.
- Helper process generation changes update only facade downstream handles.
- Facades execute bounded retry, cancellation propagation, and delivery-state classification for CUA requests.
- Ordinary Helper restarts no longer mint new Agent-facing tuples consumable only through Agent respawn.

### P2: delete old Agent recycle contracts

- Delete `onHelperCredentialsRotated -> recycleUntilStable -> disposeWorkspace` product semantics.
- Limit admission gates to Helper's own startup/transport admission, no longer blocking Agent spawn.
- Update old recovery specs, comments, test names, and telemetry fields, avoiding wrong "recovery must recycle Agents" documentation continuing to
  induce implementations.

## 6. Validation matrix

| Case   | Initial state                                                   | Event                                   | Expected result                                                                                                                                                                                                                        |
| ------ | --------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HLR-01 | Helper cold-start, ordinary Agent spawn                         | Helper delayed ready                    | Agent starts immediately; PID/runtime generation unchanged                                                                                                                                                                             |
| HLR-02 | Helper cold-start, pre-reserved tuple published                 | Helper ready                            | Agent does not restart; the same CUA MCP connection eventually works                                                                                                                                                                   |
| HLR-03 | Helper cold-start, tuple temporarily unavailable                | CUA tool request                        | Bounded retry or `broker_not_ready`; no Agent recycling                                                                                                                                                                                |
| HLR-04 | Agent has active CUA turns                                      | Helper health probe failure             | No Helper-induced Agent restart; current requests settle by safe delivery state                                                                                                                                                        |
| HLR-05 | Agent has ordinary non-CUA turns                                | Helper recovery                         | Conversation continues; non-CUA MCP, model providers, and task index unaffected                                                                                                                                                        |
| HLR-06 | Helper hangs or processes exit while idle, without CUA requests | Wait beyond historical watchdog periods | No timed probe/restart or exit-event auto-recovery; Agent PID/session unchanged, next CUA demand recovers on demand                                                                                                                    |
| HLR-07 | Multiple workspaces in parallel                                 | Single Helper recovery                  | No cross-workspace Agent dispose; workspace identity isolation holds                                                                                                                                                                   |
| HLR-08 | Desktop continuous                                              | Helper ready/recovery                   | No replayable recovery messages injected; continuous cursors unchanged                                                                                                                                                                 |
| HLR-09 | Mobile remote/replayable                                        | Desktop Helper recovery                 | Phones recover only through shared-host attachments, creating no second Helper/runtime                                                                                                                                                 |
| HLR-10 | Helper recovery concurrent with Agent spawn                     | Generations interleave                  | No old tuples issued; generation-check failures never dispose running Agents                                                                                                                                                           |
| HLR-11 | Helper token/identity validation failure                        | Recovery completes                      | CUA fail-closed; Agents and ordinary modules keep running                                                                                                                                                                              |
| HLR-12 | Users close workspaces / Agents crash themselves                | Non-Helper events                       | Existing Agent dispose/restart semantics allowed; never attributed to Helper recovery                                                                                                                                                  |
| HLR-13 | Helper already unavailable                                      | Next CUA resolve/spawn boundary         | One bounded on-demand probe/recovery executes; no periodic timers start, no Agent recycling                                                                                                                                            |
| HLR-14 | CUA plugin running with active Agents                           | Settings commits disable                | Startup configuration only; existing CUA MCP/Helper stay open, Agents do not restart; existing conversations keep original capabilities, new conversations inject no CUA MCP; hints state existing conversations need PixCode restarts |

Mandatory assertions:

- Helper lifecycle logs contain no `workspace-dispose` directly caused by readiness/recovery;
- The same Agent's `runtimeIdentity`, session event sequence, and active turn never change from Helper ready;
- CUA request failures carry retryable/delivery-state facts, never disguised as Agent crashes;
- Non-CUA module startup time excludes complete Helper health budgets;
- Desktop and mobile delivery profiles never diffuse into each other.

## 7. Observation and fault attribution

Add or retain these low-frequency lifecycle fields:

- `helperGeneration`, `helperProcessIdentity`, `readiness`;
- `agentRuntimeIdentity` (correlation only, never Helper control);
- `recoveryCause`: `cold-start`, `health-degraded`, `process-exit`, `permission-refresh`;
- `agentInvalidationRequired`: spec implementations must keep it `false`;
- CUA requests' `retryable`, `request_delivery_state`, `possibly_sent`.

These phenomena judge directly as regressions:

- Agent `SIGTERM`, `workspace-dispose`, or new runtime generations after Helper ready/recovery;
- Session resume triggered only by Helper ready;
- Ordinary Agent spawn waiting for complete Helper startup;
- Helper tokens entering Agent global env or non-CUA subprocesses.

## 8. Implementation order after spec changes

1. Add/update service and producer resolver contract tests first, locking "Helper events must not dispose Agents".
2. Implement P0, confirming Agent startup/recovery decoupling from CUA readiness.
3. Implement P1 stable broker facades; broker protocol involvement synchronously updates producers and shared types/runtime validation.
4. Finally delete old recycle semantics and update conversation/CUA E2E case catalogs and coverage matrices.
5. Run `pnpm typecheck`, `pnpm lint`, affected unit tests, and desktop CUA E2E; platforms without real-device validation
   must list risks and pending evidence in MRs.

This spec prohibits "extending Helper wait times" as final solutions. Wait times only ease cold-start perception without changing Helper
and Agent runtime ownership errors.

## 9. This implementation status

### Todo103 integration supplement: explicit stops and late transport messages

Windows Hosts are transport tuples' sole owners. Abnormal exits may retain tuples for on-demand recovery; explicit stops clear them.
When stops have begun but old subprocesses have not exited, late ready/transport_ready must not republish invalidated tuples; next cold starts must produce new tuples.

```text
Explicit stop -> invalidate current generation, clear tuple -> wait for old process exit -> new generation
                     |
                     `-> old ready/transport_ready: ignored, publishing no tuple or health handle
```

This adds no Agent lifecycle or synchronization mechanisms, only completing source-added tuple caches' combination boundary with existing stop epochs.

- P0 implemented: `reconcileRecoveredHelper` and ordinary Helper recovery no longer call Agent recycle callbacks; Desktop
  recovery admission no longer closes or rebuilds Agents through `disposeWorkspace`.
- macOS product Host ordinary recovery prefers reusing verified transport; Helper processes may therefore restart while existing Agents
  keep using the same socket/token.
- Windows recovery now also reuses existing named pipes/tokens; Helper processes are replaceable with existing Agents' host-facing
  transport unchanged. Cold/fresh fallbacks without verified handles affect only later spawn admission, never triggering Agent
  recycle.
- P1 stable facades landed as "Host-owned facades": macOS/Windows Hosts reuse one
  Agent-facing socket/token in ordinary recovery, with Helper processes only as replaceable downstreams; broker clients keep handling brief Helper exits through existing bounded
  warmup retry and delivery-state, without new independent resident processes.
- P2 settled: default services assembly no longer injects `CuaAgentAdmissionGate`, with `recycleUntilStable` and
  `onHelperCredentialsRotated` deleted; `CuaAgentAdmissionGate` types remain as compatibility exports but no longer participate in
  default Agent spawn.
- Default services assembly no longer starts `startCuaHelperLivenessWatchdog`, eliminating 10-second probe-failure auto
  `resolver.restart()` chains; bounded `checkHealth` in spawn env and Producer resolvers remains as on-demand checks.
- CUA plugin toggles align with BUA as startup gating: explicit disables write configuration only, without handling running Agents, existing CUA MCP,
  or Helpers; new Host/Agent/App starts reading disabled inject no CUA MCP and start no Helpers. Settings pages must hint that
  existing conversations need PixCode restarts to take effect.
