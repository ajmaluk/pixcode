# Desktop Context Prompt Rollout Decision Chain and First Host Gate

> spec / trajectory document: how server rollout (Desktop Context Prompt, abbreviated Desktop SP / DSP) decides whether the Agent
> outputs `::code-comment` directives; and the CR-01 fix for "rollout decision has no effective path when the first Host is created".

## 1. Background: What Is Desktop Context Prompt

The server distributes single-feature rollout through `/api/v1/client/configs`: `data.configs.desktopContextPrompt.enabled`.

- `enabled: true`: Agent starts with **desktop surface**, system prompt injects the `::code-comment{...}` directive segment
  (`apps/pixcode-cli/packages/core/src/context/sections/desktop.ts`), and the assistant outputs inline code-comments.
- `enabled: false` or not distributed: Agent starts with **terminal surface**, skipping that segment and outputting normal terminal prompts.

## 2. Frozen Chain (Core Facts)

Once the decision leaves desktop main, it is frozen by multiple process boundaries. The full chain is as follows:

```
desktop main process
  └ createDesktopContextPromptRollout          <- fetch + cache decision (TTL 1h, request timeout 3s)
        │  getSnapshot().enabled (live, updates with successful refresh)
        ▼
  └ resolveDesktopContextPromptEnabledForHost()  <- synchronously read snapshot at Host fork
        ▼
  └ spawnHostProcess(env: PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED="0"|"1")  <- baked into child process env
        │  (desktopHostProcess.ts:291)
        ▼
Host child process (Local Host / Remote Host)
  └ services/node.ts:614-621 top-level const reads env once -> desktopContextPromptEnabled
        ▼
  └ resolvePixCodeAgentPresentationSurface({...})  <- computed only at Host startup
        ▼
  └ PixCodeAgentProcessManager.presentationSurface (frozen within Host lifecycle)
        ▼
  └ spawn CLI: --surface desktop | (default) --surface terminal
        ▼
Agent child process (CLI)
  └ run.ts:192 normalizePresentationSurface -> "pixcode_desktop" | "terminal"
  └ pixcode-protocol-entrypoint.ts:31 runtimeConfig.presentationSurface (frozen in process)
  └ context/builder.ts:114 injects desktop context section only when "pixcode_desktop"
```

**Two freeze points** determine that running Hosts/Agents do not re-evaluate rollout. Only **newly forked Hosts** read the
latest snapshot. Therefore decision "reachability" depends entirely on whether `getSnapshot()` at Host fork is already server truth.

## 3. CR-01 Problem: Decision Has No Effective Path at First Host Creation

### Root Cause (Design Tension)

- Bypass constraint: `index.ts` comments explicitly state — "network requests must not block Local/Remote Hosts". Bootstrap's
  `void rollout.refresh()` and `void rollout.refresh()` inside `resolveDesktopContextPromptEnabledForHost()`
  are both **fire-and-forget**.
- Freeze constraint: surface freezes at Host/Agent startup (see Section 2).

Combined, **asynchronous success results have no reachable effective path to already-created first Hosts/Agents**:

```
t=0      app.whenReady -> void refresh() (send request, ≤3s, no await)
t≈500ms  first Local Host dom-ready -> resolveDesktopContextPromptEnabledForHost()
           ├ void refresh() (hits inFlight, reuses t=0 request)
           └ return snapshot.enabled  <- synchronous read -> false (request not yet resolved)
         spawnHostProcess(env="0")  <- baked in
t≈1.8s   network succeeds enabled=true -> snapshot updates (but first Host already running with "0")
         -> Host/Agent frozen -> entire app session continues with terminal prompt, no ::code-comment
```

Only "request resolves before first Host fork" (fast network/cache hit) can hit rollout; on slow networks the first session necessarily misses,
usually requiring a new window or restart to recover. Remote workspaces reusing that Local Host also inherit the wrong decision.

### 4. Fix: Bounded Decision Gate Before First Host Creation

Give "success results" a **bounded effective path**: await one decision before first Host fork, still fail-open on failure/timeout.

```
app.whenReady
  ├ void rollout.refresh()                  <- preheat (send request earliest, reuse inFlight)
  └ ensurePrimaryWindow -> createWindow
        └ dom-ready handler (async):
              … synchronous setup (cancel/gen/win32 show/oldChild handling) unchanged …
              if (awaitFirstHostSpawnDecision)            <- new: bounded gate
                  await awaitFirstHostSpawnDecision()     ≤2s, first-only permanent latch
              spawnLocalHost()                            <- snapshot now is server decision
```

### Key Design Points

1. **`rollout.awaitFirstDecision(timeoutMs)`** (`desktopContextPromptRollout.ts`)
   - `Promise.race([refresh(), setTimeout(timeoutMs)->snapshot])`.
   - Reuses `refresh()` TTL/inFlight deduplication + internal 3s request timeout; both branches resolve (refresh internally catches,
     timeout falls back to current snapshot), never rejecting.
   - **Stateless** — the first-only latch is held by the caller (desktop main).

2. **`firstHostSpawnDecisionPromise` + `awaitFirstHostSpawnDecision()`** (`index.ts`)
   - Module-level permanent latch (not cleared after first creation). All forks after the first Host await the already-resolved promise, near 0ms.
   - Timeout `DESKTOP_FIRST_HOST_SPAWN_DECISION_TIMEOUT_MS = 2_000` (< internal 3s request timeout, leaving buffer).
   - Even if the first Host times out falling back to `false`, after the background request eventually succeeds `getSnapshot()` becomes true — **subsequent Host forks**
     (new window/reload) synchronously reading the live snapshot can hit, without re-arming the latch.

3. **Local path** (`desktopWindowLifecycle.ts`)
   - dom-ready handler changed to `async`; insert after the reattach early-exit path and before `spawnLocalHost`
     `if (options.awaitFirstHostSpawnDecision) { await options.awaitFirstHostSpawnDecision(); }`.
   - **Use `if` guard rather than `await cb?.()`**: when cb is absent, **no await is triggered at all**, and the async handler runs synchronously to completion —
     existing callers and tests without gate injection have zero regression.
   - `spawnHostProcess` signature/return type **unchanged**, `spawnLocalHost` remains synchronous.

4. **Remote path** (`desktopRemoteSessions.ts`)
   - `createRemoteWorkspaceSession` (covering SSH/WSL/Dedicated three fork points) and
     `createBotRemoteWorkspaceRuntimePort` (4th fork point, not via createRemoteWorkspaceSession)
     await the gate after `appShutdownStarted` checks.
   - **Teardown re-check**: referencing `:1841` existing "window/app may teardown during await" protection, after crossing the await point
     must re-validate `appShutdownStarted` and `win.isDestroyed()`, throwing on hit to prohibit forking outside the exit barrier.
   - `spawnHostProcess` signature/type **unchanged**, 4 fork points need no async conversion and no pool collateral changes.

### Timeout / Latency Semantics

| Scenario                                 | First Host Delay                               |
| ---------------------------------------- | ---------------------------------------------- |
| Fast network/cache hit (request < 500ms) | ~0ms (gate already resolved before dom-ready)  |
| Slow network (request > 2s)              | At most +2s (fail-open continues with `false`) |
| All forks after first Host               | ~0ms (latch resolved; read live snapshot)      |

The +2s on slow networks is added before "first workspace open", not before window display. Confirmed as an acceptable trade-off.

## 5. Multi-Client / Boundary Compatibility

- **Desktop**: gate only in desktop main process; Local and Remote (SSH/WSL/Docker) share the same first-only latch.
- **Web / mobile**: no host fork, unaffected. Mobile `/remote` connects via shared-host attachment to desktop existing
  Local/Remote Hosts, inheriting that Host's creation-time decision — precisely the value of the gate ensuring "first Host decision correct".
- **Web remote-control protection**: gate sinks no session/task/stream state to relay/main; it is only a one-time await in the main process.
  It does not affect `continuous` (desktop) and `replayable` (mobile) chain boundaries.

## 6. Test Coverage Index

| File                                                        | Coverage                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/desktop/test/desktopContextPromptRollout.test.ts` | rollout parsing, TTL, inFlight deduplication, 3s timeout; `awaitFirstDecision` slow response/timeout fallback/concurrency; **CR-01 integration style** (slow response `enabled=true` + bounded await -> synchronous snapshot read is true value) |
| `packages/desktop/test/desktopWindowLifecycle.test.ts`      | Local dom-ready -> spawn flow; **no spawn before gate resolves, spawn after resolve**                                                                                                                                                            |
| `packages/desktop/test/desktopRemoteSessions.test.ts`       | Remote fork points; **gate blocks spawn, completes session after resolve**; **teardown during gate await -> re-check intercepts, no spawn**                                                                                                      |

## 7. Related Constants / Environment Variables

| Name                                           | Location                             | Description                       |
| ---------------------------------------------- | ------------------------------------ | --------------------------------- |
| `PIXCODE_DESKTOP_CONTEXT_PROMPT_ENABLED_ENV`   | `packages/shared/src/runtimeEnv.ts`  | Main->Host env name (`"0"`/`"1"`) |
| `DESKTOP_CONTEXT_PROMPT_REQUEST_TIMEOUT_MS`    | `desktopContextPromptRollout.ts:9`   | Single request timeout 3s         |
| `DESKTOP_CONTEXT_PROMPT_CACHE_TTL_MS`          | `desktopContextPromptRollout.ts:10`  | Success cache TTL 1h              |
| `DESKTOP_FIRST_HOST_SPAWN_DECISION_TIMEOUT_MS` | `packages/desktop/src/main/index.ts` | First Host gate timeout 2s        |
