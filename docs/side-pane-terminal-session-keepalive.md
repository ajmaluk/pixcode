# Side Pane Terminal Cross-Workspace Session Keepalive

> This spec is an increment to [`docs/ui/side-pane-terminal-tabs.md`](../ui/side-pane-terminal-tabs.md).
> The original design specified only "stay mounted when switching tabs inside the side pane / collapsing the side pane" (line 19),
> **not covering "cross-workspace switching"**. This spec fills in that contract and gives an implementation plan.

## 0. Relationship to the existing design (must not be violated)

2026-10-22 addition: keepalive entries also hold the current terminal service connection. After the mobile workspace bridge changes generation,
the same workspace's entry rebinds input, output, and exit notifications, retaining the original PTY and xterm; identical service references are not resubscribed,
and closing releases through the latest connection. Different client namespaces or workspaceKeys never reuse an old PTY; the bottom terminal lifecycle is unchanged.
For the complete contract and the MRO04 regression, see [Mobile terminal connection generation change](web-remote-control/web-remote-control-architecture.md#Mobile terminal connection generation change 2026-10-22).

`docs/ui/side-pane-terminal-tabs.md` already states clearly:

- Lines 10/16: each side pane terminal tab is an **independent terminal instance**, and the `+` menu creates a new one each time without reusing a singleton.
- Line 18: **the bottom Terminal panel does not share terminal session state with side pane Terminal tabs**.
- Line 19: closing a tab unmounts `TerminalSession` and releases the terminal process; **switching other side pane tabs / collapsing the side pane keeps it mounted**.

This plan strictly obeys: **no session sharing with the bottom panel**, **each side pane terminal remains independent by tab.id**. It only **extends line 19's keepalive contract to "cross-workspace switching"**.

## 1. Root cause (why the first version's forceMount pool did not work)

`TerminalSession.tsx:309-639` binds **the XTerm instance + PTY + subscriptions all into one effect**:

```
effect creation:  new XTerm(:318) → term.open(container)(:338) → terminalService.create(:440) → subscribe data/exit
effect cleanup(:606-628):  terminalService.dispose(kills PTY,:622) + term.dispose(destroys xterm+scrollback,:626)
effect dependencies(:629-639):       [cwd, sessionId, services, onShellLabelChange, multiple resize callbacks, ...]
```

**As soon as any dependency's reference changes, the effect reruns → cleanup → xterm+PTY fully disposed → history lost.**

The sidebar terminal lives in the `sidePaneState` system (per-workspace, replaced as a whole by `sidePaneMemoryKey`, `useAppPanels.ts:229-243`). Cross-workspace switching inevitably triggers a component unmount or dependency change → effect rerun → dispose.

The first version tried adding a parallel pool + forceMount at the render layer to "prevent component unmount", but forceMount cannot stop effect dependency changes, and two parallel systems with the sidePaneState replacement mechanism easily become inconsistent — i.e. "the layer is too low". **The correct solution is to move xterm+PTY ownership out of the component tree**, so arbitrary component unmount/remount does not affect them.

The bottom panel does not lose state because `panelState` (`Terminal.tsx:99`) was never in the per-workspace system from the start (a single-instance component state stores all workspace sessions), relying on forceMount to keep TerminalSession mounted. The sidebar lives in the per-workspace system and cannot move that approach over.

## 2. Plan: move xterm+PTY ownership up to a module-level registry (Plan B)

A module-level singleton `sidePaneTerminalSessionRegistry` holds `persistentKey(=tab.id) → { xterm instance, fitAddon, terminalId, subscription disposers, cwd, hostEl, profileTheme }`. `TerminalSession` gains a `persistentKey?` prop: with it, the registry reuse path is taken; without it, the original path (zero change for the bottom panel).

```
                      Module-level singleton (side pane only, fully independent of the bottom panel's panelState)
                  ┌──────────────────────────────────────────────────────────┐
                  │ sidePaneTerminalSessionRegistry                           │
                  │   Map<persistentKey(=tab.id), entry>                      │
                  │   entry = { key, term: XTerm, fitAddon, terminalId,        │
                  │             cwd, workspaceKey, hostEl(resident div,            │
                  │             term.open on it), profileTheme(create return, │
                  │             resident across remounts), dispose(injected by creator) }           │
                  │   + stashDiv(display:none mounted on document.body)               │
                  └──────────────────────────────────────────────────────────┘
                  API: has/get/register/attachDom/detachDom/release/releaseByPredicate
                       (the registry has no built-in factory — resource creation is done by TerminalSession, then registered)
                           ▲
                           │
              TerminalSession gains persistentKey?: string + workspaceKey?: string
              ┌────────────────────────────────────────────────────────────┐
              │ With persistentKey (only SidePaneTerminalPane passes = tab.id):    │
              │   effect:  get(key) hit→reuse / miss→create and register         │
              │             attachDom(key, container)                       │
              │   cleanup: detachDom(key)  ← no dispose, hostEl moves back to stash  │
              │ Without persistentKey (bottom panel): original effect (byte-identical)          │
              └────────────────────────────────────────────────────────────┘
```

### Timing

```
[workspace A] Open a side pane terminal tab (tab.id = terminal:uuid1)
  SidePaneTerminalPane(persistentKey=tab.id, workspaceKey=A, cwd=A)   ← no longer useState(createUuid)
   └ TerminalSession effect [with persistentKey]
       ├ get(tab.id) hit → reuse; miss → create: new XTerm + open(hostEl) + create PTY + subscribe
       │                    → entry.workspaceKey = workspaceKey → register(tab.id, entry)
       ├ termRef/fitAddonRef/terminalIdRef ← the entry's references
       ├ attachDom(tab.id, containerRef)  → hostEl moves from stash into container
       └ fitAddon.fit()                   → resize the PTY to the real size

[Switch to workspace B] sidePaneState is replaced as a whole, the old SidePaneTerminalPane unmounts
  TerminalSession cleanup [with persistentKey]
   ├ Release component-local observers (ResizeObserver/MutationObserver)
   └ detachDom(tab.id)  → hostEl moves back to stashDiv (term/PTY/subscriptions are not disposed)

[Switch back to workspace A] SidePaneTerminalPane remounts (tab.id stable)
  TerminalSession effect [with persistentKey]
   ├ get(tab.id) → hit, returns the existing entry
   ├ attachDom(tab.id, containerRef) → hostEl moves back into container
   └ fitAddon.fit() → scrollback history fully retained ✓

[Explicitly close the side pane terminal tab] (useAppPanels close single/other/all)
  └ release(tab.id) → entry.dispose()(kills PTY + destroys xterm + releases subscriptions) ← process reclamation (guarding the line-19 contract)

[Workspace tab truly closes] (WorkspaceShellLayout listens to openWorkspaceKeys)
  └ releaseByPredicate(entry => entry.workspaceKey not in openWorkspaceKeys)
       → reclaim that workspace's residual resident PTYs, symmetric with the bottom panel's Terminal.tsx:145-177
```

## 3. xterm instance reuse mechanism (the technical crux)

xterm scrollback lives in the XTerm instance's buffer. Reuse must **retain the same XTerm instance**; it cannot dispose + new.

- `term.open(el)` is called only once (on first creation, opening onto the entry's `hostEl`).
- Reuse = **physically moving** `hostEl` (including the `.xterm` DOM subtree) with `appendChild` into the current container; after moving, call `fitAddon.fit()` to restore size.
- Detach = move `hostEl` back to `stashDiv` (`display:none`, mounted on `document.body`, lazily created by the registry), avoiding React destroying the xterm DOM along with the container on unmount.
- Community precedent: VS Code terminal tab switching uses xterm DOM-move reuse, and after a canvas/webgl renderer moves, fit restores it.

### 3.1 Input subscriptions must be registry-scoped (key contract, previously a pitfall)

`term.onData` (keyboard input → PTY) and the Windows IME textarea fallback **must be mounted into `registryDisposers` (resident with the entry), not into `localDisposers`**.

- `localDisposers` are all disposed at cleanup (detach) — if `term.onData` were among them it would be cancelled at detach, and the reuse path does not rebind it → **after switching back to the workspace, scrollback exists but input interaction is impossible** (PTY/xterm are both alive; only the input pipeline is cut).
- `registryDisposers` stay resident with the entry and are not cancelled by detach; only `release` (closing the tab / workspace) has `entry.dispose` clean them up.
- The Windows textarea fallback originally depended on the single-effect closure variable `ptyCancelled`; after moving to the registry that check must be removed (`ptyCancelled` becoming true after detach would permanently disable the fallback); on release the disposer removes the listener, and writes after the PTY is disposed are no-ops, which is safe.
- **The persistentKey path's `onData` must be byte-aligned with the original path** (including `inputFallbackKeydownCandidate` deduplication + `recordTerminalInputFallbackHandledData`/`recordTerminalInputFallbackRecentData` history maintenance). Simplifying this away once caused the Windows Chinese IME to be unable to type English directly by switching with Shift (only Enter submission worked). `customKeyEventHandler` attaches to the term at first creation and stays resident with the term, with keydown writing the candidate; the registry-scoped onData consumes the candidate and maintains history, and the textarea fallback then consumes the history — all three share the first-creating component instance's refs and stay self-consistent across detach/reattach.
- **After the PTY is ready, `flushTerminalServiceResize()` must run** (symmetric with the original path): sizes queued into `pendingTerminalSizeRef` by the ResizeObserver during creation are flushed immediately after `terminalIdRef.current = id`; otherwise `scheduleFitAndResize("init")` is skipped by pending deduplication and the PTY stays at the wrong cols/rows.
- **The exit subscription is symmetric with the original path**: with `onExit` it calls back (autoClose), otherwise it writes the exit prompt. The side pane currently passes no `onExit`, so the two are equivalent; keep the symmetry against future wiring.

## 4. Implementation strategy: an independent registry path, the original path untouched (guarding zero regression for the bottom panel)

To thoroughly guarantee the bottom terminal (a core feature) does not regress, `TerminalSession`'s persistentKey path **independently writes its own resource-creation logic** (a factory) and does not extract or disturb the original effect's 300 lines of creation + subscription code:

- **Original path (no persistentKey, bottom panel)**: effect logic, cleanup, and the dependency array are **byte-identical**.
- **Registry path (with persistentKey)**: the effect forks at its start into `ensureSession(key, factory)`; inside the factory it news an XTerm + opens(hostEl) + creates the PTY + subscribes (logically symmetric with the original path but independent as a function, reusing the same `terminalService`).

Cost: the factory duplicates the original path's creation logic. Benefit: zero risk to the bottom panel (it is untouched), and the registry path is independently controllable and testable.

## 5. Boundaries and compatibility (obeying multi-device/remote-control/workspace constraints)

- **Side pane only**: `persistentKey` is passed only by `SidePaneTerminalPane` (= `tab.id`). The bottom `Terminal.tsx` does not pass it and takes the original path with zero regression (guarding line 18 of side-pane-terminal-tabs.md).
- **`terminalService` is untouched**: the PTY remains in the root-level shared singleton (local workspaces share `baseServices`); only the dispose timing is controlled by the registry (dispose only on explicit tab close).
- **The `sidePaneState` replacement mechanism is untouched**: browser/subagent/plan and other tab behaviors are unchanged.
- **The registry is isolated by `persistentKey` (=tab.id)**: it does not match by `workspacePath` (complying with the workspace identity constraint). A remote workspace's PTY still belongs to the current window's services (line 24); the registry stores only the PTY id reference and does not change ownership.
- **Session/task realtime and replayable/continuous pipelines are not involved** (lines 25-26): pure renderer terminal DOM reuse.
- **Reclamation points are complete** (preventing orphan PTYs):
  - Explicitly closing a side pane terminal tab → `useAppPanels`' `handleCloseSidePaneTab` / `handleCloseOtherSidePaneTabs` / `handleCloseAllSidePaneTabs` call `release(tab.id)`.
  - A workspace tab truly closing → `WorkspaceShellLayout` listens to `openWorkspaceKeys` changes and batch-releases with `releaseByPredicate` by `entry.workspaceKey` (symmetric with the bottom panel's `Terminal.tsx:145-177`). `workspaceKey` is passed through `SidePaneTerminalPane → TerminalSession` and written into the entry.
  - Registry module unload/tests → `clearForTest()`.

## 6. Risks

- Renderer refresh after physically moving the xterm DOM (section 3) — verify during implementation that fit recovers it; if abnormal, fall back to projecting `hostEl` resident via a React Portal (still without disposing the instance).
- Registry memory management: workspace closes and tab closes must both release, avoiding orphan PTYs.
- Long-term synchronization of the factory's duplicated code with the original path — currently guarded by `TerminalSession` reuse contract tests + the existing `terminalPanelState.test.ts`, but the two copies have already drifted 3 times (see section 8); the fundamental solution is section 8's `wireTerminalProcessing` convergence refactor.

## 7. Execution order (spec first → tests first → then code)

1. **Spec**: this file.
2. **Tests (written first)**:
   - `sidePaneTerminalSessionRegistry.test.ts`: ensureSession hit/miss, attachDom/detachDom hostEl ownership moves, release truly disposing (term+PTY+subscriptions), the entry still existing across a "switch" (after detach), and releaseByPredicate batch reclamation.
   - `TerminalSession`/`SidePaneTerminalPane` reuse contract: with persistentKey it takes the registry path, without persistentKey it takes the original path (source assertions + behavior).
3. **Code**:
   - Create `packages/ui/src/terminal/sidePaneTerminalSessionRegistry.ts` (module-level singleton + stashDiv, with `workspaceKey` in the entry).
   - `TerminalSession.tsx` gains `persistentKey?` + `workspaceKey?` props, and the effect forks at its start into the registry path (reuse=attachDom, first creation=register, cleanup=detachDom / half-finished release).
   - `SidePaneTerminalPane.tsx`: `sessionId` comes from props (= tab.id, stable across workspaces), passing `persistentKey={sessionId}` + `workspaceKey`; delete `useState(createUuid)`.
   - `AnimatedSidePanePanel.tsx`: when rendering `SidePaneTerminalPane`, pass through `sessionId={tab.id}` + `workspaceKey`.
   - `useAppPanels.ts`: explicitly closing a side pane terminal tab (single/other/all) → `release(tab.id)`.
   - `WorkspaceShellLayout.tsx`: listen to `openWorkspaceKeys`, and when a workspace tab closes batch-release with `releaseByPredicate` by `entry.workspaceKey` (symmetric with the bottom panel's `Terminal.tsx:145-177`).
4. **Verification**: `pnpm typecheck` + `pnpm lint` + the new tests + `terminalPanelState.test.ts` regression.
5. **commit**: `fix(ui): keep side pane terminal alive across workspace switch via session registry`.

---

## 8. Pending refactor: converge terminal processing logic into a single `wireTerminalProcessing` (design draft, not implemented)

> This section is a **design**, recording the architectural defect exposed after keepalive landed and the target refactor plan. The current implementation has not yet been refactored this way; it is retained for later dedicated handling.

### 8.1 Problem: the two paths are "copies" rather than "shared"

The ideal shape (and the product's intent): **terminal processing logic exists only once**, and the persistentKey path and the original path (bottom terminal) fork only in **container management**. In the current `TerminalSession.tsx` effect, however, there are two ~370-line parallel branches, kept byte-aligned manually through comments + `terminalSessionFocus.test.ts` structural assertions.

```
Current structure (the problem):
useEffect(() => {
  if (persistentKey) {
    Reuse path: registry.get → attachDom/fit/focus
    First-creation path: new XTerm → open(hostEl)
              ┌─────────────────────────────────────┐
              │ customKeyEventHandler               │  ◀── Terminal processing
              │ themeObserver / registerLinkProvider│      (first copy)
              │ .create().then(flush+opts+data+exit │
              │   +onData+textareaIME)+resize+catch │
              └─────────────────────────────────────┘
    → registryDisposers / localDisposers
    cleanup: detachDom (keepalive)          ┐
  }                                    │ Container management (reasonable fork)
  else {                               │
    new XTerm → open(el)               │
    ┌─────────────────────────────────┐│
    │ The same processing logic, written again ││  ◀── Terminal processing (second copy)
    └─────────────────────────────────┘│
    → disposables (effect-local)        │
    cleanup: dispose everything (destroy)       ┘
  }
})
```

### 8.2 Evidence: 3 drifts have already occurred

Whenever either copy changes, the other is easily missed. Confirmed drifts:

| #   | Item                                                               | Consequence                                                                                                                        | Status              |
| --- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | `flushTerminalServiceResize()`                                     | The persistentKey path did not flush creation-period queued resizes after the id was ready, leaving the PTY at the wrong cols/rows | Fixed (f8cfca38b7)  |
| 2   | The exit subscription checking `exitHandlerRef`                    | The persistentKey path's exit subscription did not check the onExit callback, asymmetric with the original path                    | Fixed (f8cfca38b7)  |
| 3   | The paste shortcut `logger.debug("[Terminal] paste via shortcut")` | The persistentKey path's customKeyEventHandler missed that debug log                                                               | Aligned (this time) |

All 3 are direct products of "two copies inevitably drift".

### 8.3 Target structure

Extract **the sole** terminal processing function, leaving each path with only pure container management:

```
// Terminal processing: globally unique
function wireTerminalProcessing(term, host, ctx): {
  termDisposers: IDisposable[],   // Follow the term lifecycle (data/exit/onData/linkProvider)
  domDisposers:  IDisposable[],   // Follow the DOM container lifecycle (themeObserver/resizeObserver)
  cancelPtyCreate: () => void,    // Orphan-PTY guard when cleanup precedes create resolve
}
{
  // All of the following are written only once:
  // - attachCustomKeyEventHandler(IME candidate + Ctrl/C/V)
  // - themeObserver (documentElement class → color scheme)
  // - registerLinkProvider
  // - terminalService.create().then(
  //     flushTerminalServiceResize + windowsPty/font/theme options +
  //     (theme is written into entry.profileTheme, resident across remounts; the observer reads from the entry and must not use a component-local ref — CR-01) +
  //     onDynamicData + onDynamicExit + onData (IME three-stage deduplication) + textarea fallback +
  //     scheduleFitAndResize("init") + requestFocus)
  // - ResizeObserver(observe host)
  // - .catch (write-failure prompt + release the registry placeholder entry: ownership check
  //   release only when registry.get(key)===this entry, avoiding a zombie entry being misused by the reuse fast path
  //   and making the terminal permanently unable to connect; the check prevents deleting a new entry after remount)
}

useEffect(() => {
  if (persistentKey) {
    const existing = registry.get(persistentKey)
    if (existing) { attachDom(hostEl); fit; focus; return () => detach }   ┐
    const term = new XTerm({...}); term.open(hostEl)                        │ Container management
    const { termDisposers, domDisposers, cancelPtyCreate } =               │ (fork)
        wireTerminalProcessing(term, hostEl, {...})                         │
    registry.register(persistentKey, { term, termDisposers, workspaceKey }) │
    localDisposers = domDisposers                                          │
    return () => { cancelPtyCreate(); detachDom; drain(domDisposers) }      ┘
  }
  const term = new XTerm({...}); term.open(el)                             ┐
  const { termDisposers, domDisposers, cancelPtyCreate } =                 │ Container management
      wireTerminalProcessing(term, el, {...})                               │ (fork)
  const disposables = [...termDisposers, ...domDisposers]                  │
  return () => { cancelPtyCreate(); drain(disposables); dispose(term+pty) } ┘
})
```

### 8.4 Why disposers split into two kinds

This is the **sole** non-trivial point the refactor must think through, and the reason the persistentKey path today uses the two buckets `registryDisposers` / `localDisposers`:

- **Following the term (termDisposers)**: `onDynamicData` / `onDynamicExit` / `term.onData` / `registerLinkProvider`. They bind the PTY ↔ term data pipeline; on the persistentKey path the term survives detach, so these subscriptions **must** stay resident with the term (otherwise after switching back scrollback exists but input is dead, i.e. the root cause of bug #1 / commit 9e32c2d2d9).
- **Following the DOM (domDisposers)**: `themeObserver` (observing documentElement) and `ResizeObserver` (observing the current `el`). On the persistentKey path each remount's `el` is a new node, so observers must rebind with the effect.

On the original path the term does not survive the effect, so both kinds can go into the same `disposables` — exactly how the original path is written after the refactor (`[...termDisposers, ...domDisposers]`).

### 8.5 Tests first (the refactor must go red before green)

1. **Add a contract test**: assert that the `TerminalSession` effect calls the same `wireTerminalProcessing` in both the persistentKey and non-persistentKey branches (source-level: grep occurrence count = 2, and not duplicated within the same if). This is the mechanical guardrail ensuring "processing logic exists only once".
2. **Retain** the existing `terminalSessionFocus.test.ts` behavior contracts (IME onData bytes, exit symmetry, flush timing); after the refactor each must still be green.
3. **Regression**: `terminalPanelState.test.ts` (bottom panel) + `sidePaneTerminalSessionRegistry.test.ts` (keepalive) must not degrade.

### 8.6 Risks and prerequisites

- Change surface: extract ~250 lines of shared code, slimming each effect branch to ~40 lines. Mostly mechanical movement, but it involves **async create timing, pending resize flush, and composition three-stage deduplication**, a timing/IME-sensitive zone.
- There is currently **no e2e safety net** (this feature's e2e was listed as "optional later" in the original plan). Before refactoring, add one e2e for cross-workspace switching + IME input (following the `browser-tab-close-cross-workspace.test.ts` skeleton), otherwise regressions rely only on unit tests + manual smoke tests.
- The refactor is **purely structural with zero behavior change**: after merging, both paths' externally observable behavior (scrollback keepalive, input, IME, resize, theme, exit prompts) must align one by one with before the refactor. The refactor commit should be its own MR with no behavior changes mixed in.

### 8.7 Origin of this design

On 2026-08-12, auditing the differences between the persistentKey path and the original path found 3 drifts (8.2). The user judged this a **design defect** (duplicated branches) and asked to solidify the design first and refactor later; for now only the discovered drifts are aligned one by one. This section is that design-solidification artifact.
