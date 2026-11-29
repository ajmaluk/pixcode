# CUA Helper Lazy Startup Spec (macOS / Windows)

## Status

- Status: implemented (MR1/MR2 landed in feat/cua-helper-lazy-startup + producer feat/win-lazy-fork@5bcdde06); all gates green (typecheck/lint/architecture/services unit tests 3141); darwin real-device MC-1/2/3 and Windows full-path MC-4~7/9 pending real-device validation
- Date: 2026-09-21
- Scope: Desktop Host (services), Agent spawn/session paths, pixcode-cua SDK (producer),
  Computer Use Helper
- Platforms: macOS and Windows; Linux is outside this spec
- Prerequisite: M7 landed the darwin lazy-startup baseline (spawn always injects stable sockets, SDK first CUA calls self-launch,
  settings pages launch on demand). This spec narrows darwin residual paths and ports Windows to the same model
- Supersession: this spec supersedes spawn-env-related admission clauses in the
  [Helper Lifecycle Isolation Spec](./2026-09-02-helper-lifecycle-agent-runtime-isolation-spec.md)
  — §3.1's "2026-09-10 spawn fast path" entry and §3.3's
  bounded probe entry for "Agent spawn env deciding whether current broker tuples may inject". That spec's other
  clauses (fail-closed, process identity validation, generation fences, no periodic probes, Helper events never disposing Agents)
  remain fully effective

## 1. Product invariants

**Core invariant: Agent-facing credentials = (transport path, pluginAuthority) are pure data.**

Minting and derivation involve zero IO; injection (spawn env, resolver, settings pages) involves zero IO, zero waiting, zero health dependencies.
Helper start/stop and health affect only CUA tool call results and settings-page display, never Host startup,
Agent spawn, or session create timing.

Permanently required:

1. Host process startup must not trigger Helper installation, startup, or probing (orphan reaping executes only with authorization flows' host lazy creation).
2. Agent spawn env resolution must contain no Helper IO: no `checkHealth`, no `waitForTransport`,
   no acquire, no deadline races.
3. Legal Helper startup triggers are only three kinds:
   - Agent first CUA calls' SDK `ensureBrokerAvailable` (the sole first-call path);
   - Explicit user actions: settings-page `getStatus` launches, permission authorization flows;
   - Host maintenance actions: resolver restart entries like `restartAfterPermissionGrant`.
4. Standalone mode's 300s idle self-exit is a feature: unused means exit, never resident.
5. Spawn-injected credentials stay constant across Host process lifetimes (Windows stable pipe names, macOS stable socket
   derivation); Helper restarts or generation changes never reissue credentials, and credential-holding Agents need no update actions.

## 2. Current problems (2026-09-21 baseline facts)

**darwin (M7 landed, residuals exist)**:

- Spawn env already always injects stable sockets + spawn-minted authority (`node.ts:2184`); resolver is already
  peek-only pass-through (`node.ts:2308`); SDK first-call self-launch includes installation and bundled refresh
  (producer `computer-use-runtime.ts:91`).
- Residual blocking: when authorization flows just built managed hosts, spawn takes `buildCuaProductHelperAgentEnv`'s
  warm `checkHealth(1000)` / marker recovery probes / reservation races (`node.ts:1123`), with hung Helper
  scenarios consuming the full 1s.
- `warmHelperForBuiltInPlugin` warmup paths conflict with lazy-startup semantics.

**win32 (still the old model)**:

- Spawn `await getOrCreateDefaultCuaProductHelper` (including runtime resolution IO) +
  `waitForTransport(1000)` (`node.ts:1186/1193`).
- SDK `ensureBrokerAvailable` is a win32 no-op; Helpers launch only through Host forks
  (`windowsCuaDevHelperHost.ts:308`, pipe names already Host-minted and passed via argv `--socket`).
- Settings-page `getStatus` on win32 directly returns "CUA permissions are only available on macOS"
  (`node.ts:1900`), with no status whatsoever.

**Structural waste (proven by M7's darwin changes)**: spawn-side 1s grace races wait for complete
startup (including 750–1080ms bundle verification + Gatekeeper + health), while the tuples they issue become usable after `start()`'s
first await (placeholder bind, millisecond-level); conclusions are identical regardless of wait length.

## 3. Normative behavior

### 3.1 Credential minting and injection (unified across platforms)

| Platform | Transport path                                                                                                                                                  | pluginAuthority                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| darwin   | `resolveBrokerSocketPath()` stable derivation (PIXCODE_HOME-derived), zero IO                                                                                   | Minted at spawn (per-bootstrap config-provenance, current state retained) |
| win32    | Stable pipe names minted once per Host app process (with random segments; module-level singletons; Host rebuilds reuse names; always different across app runs) | Same as darwin                                                            |

- Spawn env injection = pure table lookup; function bodies must contain no Helper-related `await` IO.
- win32 spawn env additionally injects **fork recipes** (see 3.3).
- Resolvers always pass through (no acquire, no credential rewriting); CUA MCP credentials flow only through agent process env,
  aligned with M7 darwin.

### 3.2 Helper startup timing

Figure 1: macOS cold start → spawn → first CUA call (clean machine)

```text
Host                                Agent(SDK)                     Helper(standalone)
 │ app startup (zero Helper IO)             │                                │
 ├─ resolveSpawnEnv ─────────────────► │ spawn, returns <5ms                │
 │   env = { stable socket, authority }    │ (no socket connect, no liveness)          │
 │                                     │ ── non-CUA turns run normally ──        │
 │                                     │ ══ first CUA tool call ══          │
 │                                     │  connect(stable socket) ✗ ENOENT  │
 │                                     │  onUnavailable → ensure(5s cooldown) │
 │                                     │   ① ensure-installed (first install)     │
 │                                     │   ② LS open standalone ───────►│ bind stable socket
 │                                     │                                 │ flock single-instance, no launcherPid
 │                                     │                                 │ ⇒ 300s idle self-exit enabled
 │                                     │  ◄─ warmup-retry ───────────────┤ authenticate(signature gate)
 │                                     │ ─── broker call ───────────────►│
```

Figure 2: Windows cold start → spawn (zero IO) → first-call self-fork

```text
Host                                Agent(SDK)                     Helper(forked node)
 │ app startup: mint stable pipe name (one-time)      │                                │
 ├─ resolveSpawnEnv ─────────────────► │ spawn, returns <5ms                │
 │   env = { PIPE name, authority,          │ (zero acquire, zero waiting)           │
 │          RECIPE(see 3.3) }             │                                │
 │                                     │ ══ first CUA tool call ══          │
 │                                     │  connect \\.\pipe\… ✗           │
 │                                     │  ensure(win32 branch) fork ──────►│ bind pipe(~300-500ms)
 │                                     │   (--socket stable name,              │ authenticate/peer gate
 │                                     │    --parent-pid hostPid)        │ native initialization
 │                                     │  ◄─ warmup-retry(2s window) ───────┤
 │                                     │ ──── broker call ──────────────►│
 │  concurrent first calls: second fork bind fails and exits harmlessly; both Agents connect to one Helper        │
```

Figure 3: Recovery after death/idle (isomorphic across platforms)

```text
Agent(SDK)                                    Helper
 │ ── (darwin) 300s no connections && no in-flight ──► idle_exit: exit(0)
 │ ── (any platform) kill / crash ─────────────────► disappears
 │ ── later CUA calls ──► connect ✗
 │   ensure (once per 5s cooldown)
 │     darwin: LS open (rebind stable socket after flock stale cleanup)
 │     win32:  fork (same stable pipe name → new instance exclusive bind)
 │   ◄── warmup-retry connects ── recovered; caller credentials unchanged
```

Figure 4: Helper lifecycle state machine (triggers labeled)

```text
 [absent] ──Agent first-call ensure──► [starting bind+native] ──ready──► [serving]
    ▲                                │                            │
    │                                │ startup failure(peer gate/missing parts)       │ 300s no connections(darwin)
    │                                ▼                            │ kill / crash
    └────────────────────────────────┴────────────────────────────┘
 Host startup / spawn / session create / resolver appear on no transition edge (read pure data only).
```

Figure 5: Settings pages (explicit user demand boundaries)

```text
User                        Host(settings page/getStatus)              Helper
 │ enter computer-control settings directly          │                                 │
 │ ──────────────────────────► │ probe(300ms ping) ── ✗ ────────│(absent)
 │  (page loading)            │ darwin: LS open standalone ────►│ bind
 │                             │ win32:  Host fork ─────────────►│ bind pipe
 │                             │ poll ping(≤5s) ◄───────────────── ready
 │  ◄── permission_status truth │                                 │ idle timing starts
 │  launch failure → idle:true degraded copy ("starts automatically on first Computer Use")
```

### 3.3 win32 SDK fork contracts (new producer side)

- `ensureStandaloneHelperLaunched` gains a win32 branch:
  `fork(recipe.entryPath, ["--socket", stable pipe name, "--parent-pid", recipe.hostPid],`
  `{ env: { ELECTRON_RUN_AS_NODE: "1", [ADDON_ENV]: recipe.addonPath, …allowlist } })`.
- Recipes inject through spawn env under finalized key `PIXCODE_CUA_WIN_HELPER_RECIPE` (JSON values:
  `entryPath`, `command`, `root`, `addonPath`, `commandEnv`, `hostPid`; constants register into
  producer helperConstants, with PixCode using identical name literals — cross-repository contracts).
- `--parent-pid` is always **hostPid**: Helper lifecycles hang off Hosts (watchdogs recognize only Host pids),
  never exiting with forking Agents; after Agent process death Helpers persist, with stdio control channel write breaks
  as acceptable losses (that channel serves only launcher observability, see below).
- Single instance: named pipe exclusive binds. Concurrent first calls' second fork instances fail binds and exit harmlessly,
  with both sides connecting to one Helper.
- `transport_ready` control channels belong to forking Agents; Host spawn, status queries, and
  `restartHelper` never depend on them (Hosts connect pipes directly for queries; restarts re-fork with Hosts' own runtime
  recipes).
- Peer gate current state (M8 fail-closed, missing 4 native peer primitives) does not change under this spec; this spec changes only
  lifecycle timing without touching capability surfaces.

### 3.4 Death and recovery

- After Helper death or idle exit, recovery = next CUA calls' ensure relaunch (same path/pipe names,
  credentials unchanged); deaths during calls settle by delivery-state (`possibly_sent` prohibits automatic replay).
- Hosts set no periodic probes (per Isolation Spec §3.3); resolver `checkHealth` + `restartHelper`
  remain only for post-authorization restarts and permission maintenance entries.

### 3.5 Settings pages (unified across platforms)

- `getStatus`: probe (300ms ping, no launch) → launch when absent (darwin LS open / win32 Host
  fork, with Host-side runtime resolution retained for this purpose) → `permission_status` truth queries after readiness.
- Launch failure → `{ available:false, idle:true }` with friendly copy, without errors or disturbance.
- Launch candidates share sources with installation variants (producer `standaloneHelperCandidatePaths`):
  stable/preview/dev runtimes each enumerate only their own variant's install roots. **Production runtimes must not enumerate dev
  roots** — silently selecting unsigned packages with dev remnants present leaves settings pages permanently at "launch failed" disguised as permission problems
  (2026-09-22 ZCT-2102352739585175552). Dev runtimes additionally accept one-click bundles installed under stable names in `dev/` roots
  (2026-09-10 fix intent retained). Missing candidates → installation guidance along launch-failure paths.
- darwin launches must pass installers first, with the same semantics as SDK first-call paths: when in-package Helpers
  (`resolveBundledCuaHelperAppPath`, packaged as `Contents/Resources/cua-helper/…`) exist,
  run `createCanonicalCuaHelperInstaller(...).ensureInstalled()` first (signature / Team / buildId validation,
  atomic same-path replacement on mismatch, preserving TCC grants), then launch **installer-returned paths**; installation failures degrade as launch failures
  (`idle:true` + warn logs), **never falling back to launching installed old copies**. Only when in-package Helpers are absent
  (dev runtimes) do installed candidates enumerate per the previous rule.
  Counterexample (2026-09-29 real device, packaged 3.14.3): settings pages directly `open`ed installed 3.14.1 Helpers
  (IPC v2), brokers rejected new clients (IPC v3), and Apps' bundled new Helpers could never install.
- win32 deletes the "only available on macOS" short-circuit (permission truth query logic itself is platform-agnostic broker
  method calls).

### 3.6 Authorization-flow coexistence windows (darwin, conservative tradeoff)

- Authorization flows' managed hosts launch managed Helpers (random sockets, `launcherPid=Host`, no idle exit);
  spawns inside windows still always inject stable sockets; two Helpers briefly coexist without interference (different sockets,
  no flock conflicts); host dispose settles managed instances.
- Enhancement option (not included this time): mac managed hosts switch to stable sockets and adopt existing standalone
  instances, eliminating coexistence windows. Deferred until measured coexistence windows cause actual trouble.

## 4. Boundaries and state owners

| State/fact                   | Authoritative owner                                                        | Notes                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Stable pipe names (win32)    | Host module-level singletons                                               | Minted once per app process, reused across Host rebuilds                                    |
| Stable socket paths (darwin) | `resolveBrokerSocketPath()` pure derivation                                | Zero state                                                                                  |
| pluginAuthority              | Spawn-side minting                                                         | config-provenance semantics; Helpers never validate it                                      |
| Helper process lifecycles    | Launcher watchdogs (recognizing hostPid) + idle timing (darwin standalone) | Unused means exit                                                                           |
| Helper health                | On-demand queries (call retries, settings pages, permission maintenance)   | No periodic probes                                                                          |
| Spawn admission markers      | Deprecated (this spec)                                                     | Resolver-restart-internal recovery generations remain but spawn env no longer consumes them |

## 5. Phased implementation

### MR1 (pure services, darwin wrap-up; fully verifiable locally)

- Spawn env deletes peeked-host branches: darwin always injects stable sockets + authority,
  with `buildCuaProductHelperAgentEnv` unreachable on darwin.
- Tests: MC-1, MC-3; `cuaPermissionBrokerProductAgentEnv.test.ts` adjusted accordingly.

### MR2 (producer + services, win32 port + cleanup)

- Producer: `ensureStandaloneHelperLaunched` gains win32 fork branches + unit tests; delete
  `warmHelperForBuiltInPlugin` warmup paths ("warm up when no candidates" conflicts with invariant 3 under lazy startup);
  producer pin bumps use the atomic command
  `pnpm --filter @pixcode/pixcode-cua-plugin bump:producer`.
- Services: stable pipe-name singletons; spawn env injects pipe names + authority + recipes (deleting
  win32 acquire / `waitForTransport`); `getStatus` win32 aligns with 3.5.
- Cleanup (may merge into this MR or separate MR3): delete `buildCuaProductHelperAgentEnv` corpses,
  `CUA_PRODUCT_HELPER_SPAWN_READY_DEADLINE_MS`, spawn-side admission marker consumption, and
  `cuaProductHelperWorkspaceRegistry.setEnabled` spawn call sites.
- Tests: MC-4/5/6/7/8/9; Windows real-device validation gaps honestly labeled in MRs.

## 6. Validation matrix

| Case  | Platform       | Initial state                                  | Event                                    | Expected                                                                                                                                                                           |
| ----- | -------------- | ---------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MC-1  | darwin         | Cold-start app                                 | Spawn env resolution                     | No Helper IO (fake hosts assert start/checkHealth uncalled), millisecond-level                                                                                                     |
| MC-2  | darwin         | Clean machine                                  | First CUA call                           | Calls succeed after SDK install+launch (M7 regression)                                                                                                                             |
| MC-3  | darwin         | Authorization flow just ended (host present)   | Spawn                                    | Still always injects stable sockets; no probes, no 1s waits                                                                                                                        |
| MC-4  | win32          | Cold-start app                                 | Spawn env resolution                     | Zero waiting, zero acquire; env contains pipe names + recipes                                                                                                                      |
| MC-5  | win32          | No Helper                                      | First CUA call                           | SDK forks → connects within warmup windows → calls succeed                                                                                                                         |
| MC-6  | win32          | Helper killed                                  | Next CUA call                            | Retryable failure → ensure re-forks (same-name pipe) → recovery                                                                                                                    |
| MC-7  | win32          | Two Agents' concurrent first calls             | Simultaneous ensure                      | Pipe single-instance; second fork failure harmless; connect to one Helper                                                                                                          |
| MC-8  | Both platforms | Helper restarted/generation changed            | Spawn env and existing Agent credentials | Transport paths constant (same socket/pipe), Helper generation changes never reissue credentials; darwin authority mints per spawn and may differ per agent, as existing semantics |
| MC-9  | win32          | No conversation opened                         | Enter settings pages directly            | Probe → Host fork → permission truth; failures degrade to idle:true                                                                                                                |
| MC-10 | darwin         | Packaged builds, old-buildId Helpers installed | Enter settings pages directly            | ensureInstalled replaces with in-package Helpers before launch; installation failures degrade to idle:true without launching old copies                                            |

Regression red lines (per Isolation Spec §7, still effective):

- Helper lifecycle logs contain no `workspace-dispose` directly caused by readiness/recovery;
- Ordinary Agent spawn / session create timing contains no Helper IO;
- Non-CUA module startup time excludes Helper health budgets.

Required validation commands (per root AGENTS.md): `pnpm typecheck`, `pnpm lint`,
`pnpm architecture:check --changed`, affected unit tests; apps/pixcode-cli changes additionally validate per
[CLI rules](../../apps/pixcode-cli/AGENTS.md); desktop CUA E2E executes per the current case catalog.

## 7. Risks and unverified items

1. **Windows real-device gaps**: development machines are macOS. MR2 fork recipes, pipe binds, and transport_ready
   behavior cover only through unit tests; real-device validation awaits Windows colleagues' relay, honestly labeled in MRs.
2. **Windows M8 peer gates**: CUA currently fails closed on win32. This spec changes no capability surfaces, only
   lifecycle timing; spec behavior stays unchanged after peer gates lift.
3. **Idle self-exit side effects (darwin)**: PiP / ghost cursors close with Helpers after 300s without connections.
   Consistent with CLI current state, as lazy startup's natural semantics.
4. **Authorization-flow coexistence windows (darwin)**: see 3.6; enhancement options deferred until needed.
5. **Agent-side ensure vs managed Helper startup races (darwin authorization-flow windows)**: different sockets'
   flocks are independent, worst-case brief dual instances inside windows; authorization-flow host dispose settles them.

## 8. Implementation order

1. Confirm this spec (this document).
2. Implement MR1 with all required local validation completed.
3. MR2: producer first (win32 fork branches + unit tests) → pin bump → services-side integration → unit tests;
   label Windows gaps.
4. Evaluate and update desktop CUA E2E case catalogs per the [E2E workflow](../../.agents/skills/e2e-case-lifecycle/SKILL.md).
5. Run §6 validation commands at completion; platforms without real-device validation list risks and pending evidence
   in MRs.
