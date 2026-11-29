# Desktop Startup Critical Path Optimization

## Background and Baseline

Sampling of production cold-start logs and runtime marks on 2026-08-05 showed:

- The Local Host's median across the latest 12 runs from `initializing local services` to `local services ready` was
  `2.081s`, with the latest at `2.208s`.
- Two separate executions of the existing login shell probe on the same machine each took about `0.97s`: one reading only `PATH`, one reading
  `env -0`. The latter already contains `PATH`, so the two serial probes are duplicate work.
- In the first second after Local Host ready, about `146` RPCs occur; when restoring 13 workspaces, task list
  list/archive/pin/delete queries enter the data source with all tabs simultaneously.
- The latest production cold start estimated input availability at about `5.3s`; in the built-in T0-T5 marks, React's first commit took only
  `24ms`, with the main waiting in Host initialization and workspace restoration after the startup gate.

This document defines two P0 changes that shorten only the Desktop local window's startup critical path, without changing task/session
authoritative state, remote workspace connection semantics, or phone remote-control recovery protocols.

## P0-1: Collect the Login Shell Environment Once, Asynchronously and Early

### Current State

```text
renderer dom-ready
  -> fork Local Host
     -> createLocalServices()
        -> zsh -ilc <capture PATH>   ~0.97s, blocks the Host event loop
        -> zsh -ilc 'env -0'         ~0.97s, blocks the Host event loop
        -> construct services
        -> publish RPC port
```

### Target Timing

```text
Desktop Main module initialization
  +-> async shell -ilc 'marked env -0'  --------+
  |                                              |
  +-> app.ready -> create window -> renderer DOM |
                                                 v
renderer dom-ready -> await prewarmed snapshot -> fork Local Host
                                               -> InitLocal(envPatch)
                                               -> createLocalServices(envPatch)
                                               -> publish RPC port directly
```

Constraints:

1. The shell executes only once; the same null-separated snapshot provides both `PATH` and inheritable environment fields.
2. Main uses async `execFile`, with collection parallel to Electron/app/window initialization; synchronous shell IO must not be used on Main or Local Host
   critical paths.
3. Main only collects and passes filtered runtime patches, without writing shell environments directly into Main itself.
4. `InitLocal` may carry `runtimeProcessEnvPatch`; Remote Hosts do not reuse the local patch, avoiding bringing local
   `PATH`, `SSH_AUTH_SOCK`, or workspace authority into SSH/WSL/Docker.
5. Windows currently executes no POSIX shell probing and continues using original bootstrap/Node path rules. macOS and Linux
   use the same async implementation.
6. Old synchronous creation entries for non-Desktop Local Hosts temporarily retain a single-snapshot fallback, preserving remote server
   and test-call compatibility; they no longer execute the duplicate PATH + env two-probe sequence.
7. Snapshot failure or timeout fails open: using the current process environment, POSIX bootstrap path, and bundled tools,
   without blocking window startup or recording environment values or secrets.

### Safety Boundaries After 2026-08-09 Production Feedback

The performance optimization is retained, but environment prewarming can only be a bounded startup accelerator, never a single-point Local Host startup gate.
Production logs confirmed two independent fault classes: macOS white-screen samples had only `dom-ready` with no Host fork ever afterward; Windows
samples started Hosts normally, but after expanding the case-insensitive `Path` into an ordinary object, downstream reads by `PATH` ultimately wrote only
bundled tool directories into the new `PATH`, overwriting users' original command directories.

Correct timing must satisfy:

```text
Main module import
  -> per-window async login-shell capture
       | success before deadline -> complete filtered patch
       | failure / hard deadline -> shell-free fallback patch
       v
renderer dom-ready
  -> bounded wait (cannot wait on a Promise indefinitely)
  -> fork Local Host exactly once
  -> InitLocal always carries a complete patch
  -> Host must not synchronously execute login shell again because of fallback
```

Environment invariants:

1. Windows environment variable names are case-insensitive per OS semantics. Once `process.env`, dotenv, and prewarm patches copy into
   ordinary objects, all `Path` case variants must first merge into a unique `PATH`; the real process environment takes priority over dotenv.
2. Fallback patches must compute directly from the current process environment, platform bootstrap paths, and bundled tools, never using
   `undefined` to trigger the Host's old synchronous shell fallback.
3. Login shell collection itself must have a hard deadline; after POSIX timeout, that collection's process group terminates and the Promise settles immediately,
   avoiding profile-started descendant processes inheriting stdio and making `execFile` wait forever for close.
4. Window lifecycles need independent deadlines. Even if test injection or a future executor never settles, the Local Host must
   still be created with fallback; late prewarm results must not create a second Host.
5. The first window reuses prewarming already started at Main import; later new windows each re-collect asynchronously, avoiding permanent
   reuse of stale shell environments across a process lifetime. Renderer reload with an existing Host continues directly reattaching ports without re-waiting or creating Hosts.
6. Logs record only durations, success/degradation reasons, and lifecycles, never PATH contents, environment values, or secrets.

## P0-2: Restore the Active Workspace First, Backfill Inactive Ones After the First Frame

### Current State

```text
settings.get
  -> ensure conversation workspace
  -> restoreTabs([workspace 1 ... workspace N], activeIndex)
  -> all tabs enter task/sidebar/session hooks simultaneously
  -> N workspaces' index subscriptions and membership RPC fan-out
  -> startup gate clears
```

### Target Timing

```text
settings.get
  -> resolve the complete, deduplicated persisted session
  -> restoreTabs([active workspace], 0)
  -> startup gate clears -> active input available (T6)
  -> post-first-frame browser idle callback
     -> completeTabRestore(full persisted session)
     -> retain active tab id / current focus / user-newly-opened tabs
     -> inactive workspaces enter task list data sources in the background
     -> allow subsequent tab session persistence
```

State constraints:

- Active-first enables only on the Desktop main window's local `desktop-continuous` recovery path. Web, phone
  `web-remote-replayable`, and secondary windows without session restoration keep current behavior.
- The Renderer restores the last activated project by `lastActiveTabIndex`, including disconnected remotes.
  `resolveStartupLocalWorkspaceSessionIndex` decides only Main's local prewarm target and may differ from the Renderer's
  activated project; remote auto-reconnect-disabled semantics are unchanged.
- Inactive backfill must be a merge, never rebuilding the already-restored active tab, stealing focus, or overwriting
  settings/workspace tabs the user newly opened before backfill.
- Active-only is a transient projection, not a new persistence fact. Before inactive backfill completes or fails, tab persistence
  must not write active-only state back to `lastWorkspaceSession`.
- When `requestIdleCallback` is unavailable, an async timer fallback is used; both must be cancellable, and after Root unmount they must not
  modify old-window stores.
- Backfill failure records a UI logger error and releases the persistence gate; startup input remains available.

Active-first is the Renderer's internal two-stage recovery state, not an externally publishable full workspace snapshot:

```text
pending
  -> active-ready
       | Renderer: allows active workspace first screen and input
       | Main/TaskRealtimeBus: still waiting, does not publish workspaceKeys=[active]
       | Web remote: still waiting, does not publish single-workspace snapshots
       | persistence: still closed
  -> complete
       | merge inactive workspaces
       | publish complete workspace scope
       | open persistence gate
```

Supplementary constraints:

1. `syncWindowTabs`, `syncWebRemoteControlWorkspaces`, Web remote-control task indexes, and telemetry scopes depending on complete workspace sets
   may consume tabs only after `complete`. Desktop remains `desktop-continuous` and phones remain
   `web-remote-replayable`; no new replay/snapshot states are introduced here.
2. If the user closes the startup active tab between `active-ready` and `complete`, backfill must treat that close as this window's user intent
   and must not re-add it from the old persisted snapshot. Workspace/settings tabs newly opened in the meantime and current focus must still be retained.
3. Complete restoration continues using `workspaceKey = workspaceIdentity?.trim() || workspacePath` for identity equality; file execution and
   display continue using `workspacePath`.

## Acceptance and Tests

Automation must cover:

1. One async shell call simultaneously generates login `PATH` and inheritable fields; failure uses fallback.
2. `InitLocal` passes the precomputed patch to the Local Host, and `createLocalServices` uses injected values without triggering shell again.
3. Windows do not spawn new Local Hosts while patches are incomplete; renderer reload reusing existing Hosts neither waits nor rebuilds.
4. The active-first first stage has only one workspace; the deferred stage backfills in original order while retaining active tab id/focus.
5. Active-only snapshots are not persisted before deferred completion; scheduling is cancellable.
6. Remote restore, Web/phone replayable, and workspace identity behaviors keep existing tests passing.
7. Windows `Path` input generates a unique `PATH` retaining user directories; Host process environments have no case-duplicate keys.
8. Never-settling, rejecting, and late-resolving prewarm Promises each create only one Local Host and use complete fallback patches after deadlines.
9. The active-only stage publishes no single-workspace snapshots to Main/phone remote control; after the user closes the active tab, backfill does not resurrect it.

Mechanical verification: `pnpm typecheck`, `pnpm lint`, and related Vitest; performance verification uses the same isolated production
workspace/session data, running at least 3 pre/post cold starts each and reporting medians plus changes in the Local Host ready and T6
stages, without using single best values as conclusions.

## 2026-08-05 Measured Results

The baseline used a detached worktree of the same pre-change commit; both pre- and post-change built production bundles and copied the same
isolated storage fixture containing 15 persisted workspaces. Each round used fresh Electron processes, user data,
and database clones, alternating baseline/optimized for 5 runs each; OS file caches were not cleared, so "cold start" here
means cold-process startup without treating uncontrollable whole-machine cold caches as a premise.

| Metric                          | Pre-change median | Post-change median |                  Change |
| ------------------------------- | ----------------: | -----------------: | ----------------------: |
| T0 to input available (T6)      |           5,441ms |            3,249ms | -2,193ms (40.3% faster) |
| Local Host initialization       |           2,707ms |               17ms | -2,690ms (99.4% faster) |
| Startup gate after React commit |           3,278ms |              579ms | -2,699ms (82.3% faster) |

The new single async login shell snapshot itself still medians about `1,626ms`, but it starts at Main module initialization, overlapping
Electron ready, window, and renderer loading; in all 5 rounds it completed before Local Host creation, so it no longer enters the Host
critical path. Host-stage reductions do not convert one-to-one into T6 reductions because Agent/provider readiness and renderer loading
originally overlapped partially; the final user-perceptible conclusion is T6's `2,193ms` median improvement.

## Follow-Up Extreme Route: Recoverable App Shell, Not SSR

Traditional SSR is not the next-stage scheme. The Desktop renderer is already local static resources, with the current sampled React first
commit at about `24ms`; moving JSX to Main/Node pre-rendering still requires hydration and cannot eliminate Host, authentication,
provider, and workspace RPC waits, while adding two rendering environments and stale-UI risk.

The real next-stage goal separates "typable" from "data fully verified":

1. Continuously atomically write a versioned, minimal startup projection; do not rely only on normal-exit callbacks, because crashes,
   forced updates, and system shutdowns may all skip exit wrap-up.
2. The projection contains only active workspace identity/purpose, tab order, limited task-row display fields, unsent
   drafts, and UI preferences; it stores no tokens, credentials, complete conversations, running authoritative states, or remote connection capabilities.
3. Main injects the projection once with bootstrap when creating windows. The Renderer synchronously initializes tab/sidebar/draft stores before any service RPC,
   mounting an editable input first; Send enters local pending before Host ready,
   then follows the original authoritative command chain after ready.
4. Host, settings, and sessions/tasks indexes recover in parallel in the background, validating projections with schema versions, storage profiles,
   workspace identities, and update times; mismatches replace locally without whole-page resets.
5. Long-list recovery continues in chunks inside `requestIdleCallback`; input, workspace switching, and sending are user-critical actions
   and must not enter idle callbacks.
6. Optionally save window screenshots as startup covers, improving only "seeing the UI" time without counting them as T6 or covering already
   editable real App Shells.

This route is expected to let "seeing the UI" and "starting to type" precede Host ready; complete task/session authoritative projections still complete through background
recovery. Concrete budgets must be re-set from the post-P0 baseline, without promising fixed millisecond figures at the design stage.
