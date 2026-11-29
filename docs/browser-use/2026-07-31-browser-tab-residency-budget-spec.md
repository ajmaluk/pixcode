# Browser Tab 32 Hard Cap and Process Lifecycle Spec

> Status: revised 2026-08-05 per user production-behavior real-device tests/product adjudication.
>
> Alignment baseline: current released production versions complete exits restore no Browser Tabs.
>
> This document is Browser / Browser Use tabs current resource-lifecycle fact source. It supersedes historical versions'
> "cross-restart shell catalog, page-state, suspended/restoring lazy recovery" designs.

Current product boundaries: **Each BrowserWindow retains at most 32 logical Browser / Browser Use tabs; creating 33rd,
longest-inactive safe candidates completely close disappearing UI. PixCode processes complete exits persist/restore no Browser Tabs.**

## 1. Feature Summary

| Field            | Value                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Retain per-window 32 logical Tab hard caps removing cross-application-restart recovery                                                      |
| Capability       | Desktop embedded Browser logical tab lifetime                                                                                               |
| Change layer     | persistence / recovery / commit-effect                                                                                                      |
| Operating mode   | implementation handoff                                                                                                                      |
| Primary seeds    | `BrowserGuestManager`, `useAppPanels`, `AnimatedSidePanePanel`, Desktop main wiring                                                         |
| Out of scope     | In-process multi-turn reuse, guest renderer abnormal-exit in-place recovery, Browser commands, mobile replayable, remote workspace runtimes |

### 1.1 Fixed Product Constants

| Item                       |                  Value | Semantics                                                                                    |
| -------------------------- | ---------------------: | -------------------------------------------------------------------------------------------- |
| Logical Browser tabs       | Per BrowserWindow `32` | Ordinary Browser/Browser Use combined counting; over-limit UI/main registry complete closure |
| Cross-restart Browser tabs |                    `0` | Complete exits new processes empty Browser Tab sets                                          |

Browser Tab page-state 100-page, 64 MiB, 500 history product capacities absent; values retired recovery-repository implementations only.

## 2. Impact Brief

### 2.1 UI Surface Matrix

| User scenario                | UI entry              | Shared implementation                              | Display/draft owner                          | Commit action                    | Authority/persistence                                              | Mode boundary           | Must remain isolated from                                           |
| ---------------------------- | --------------------- | -------------------------------------------------- | -------------------------------------------- | -------------------------------- | ------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------- |
| Open/switch ordinary Browser | Side Pane Browser tab | `UnifiedBrowserView`                               | Renderer side-pane registry                  | attach/report/close              | Current Electron process memory; no disk                           | Desktop only            | Mobile replayable, other workspace/session                          |
| Agent operates Browser Use   | Browser Use side pane | `BrowserUseSidePaneContent` + `UnifiedBrowserView` | Renderer shells + main `BrowserGuestManager` | Browser command / attach / close | Current Electron process memory; no disk                           | Desktop continuous      | Relay, Host task snapshots, mobile independent runtimes             |
| Create 33rd Tabs             | Side Pane tab strip   | Residency coordinator                              | Main logical catalog                         | `closeTabDurably()`              | UI/main/guest simultaneous deletion; no cross-restart repositories | Per BrowserWindow       | Current operations, screenshots, downloads, media protection leases |
| Complete exit restart        | Desktop lifecycle     | `prepareAppQuit` + renderer bootstrap              | New processes empty registries               | No Browser Tab restore           | No Browser Tab recovery file authority                             | dev/packaged consistent | Conversation/task own cold recovery                                 |

### 2.2 Shared And Divergent Behavior

| Concern               | Shared across surfaces                               | Deliberately different                            | Why it matters                                                   |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| Tab caps              | Browser/Browser Use per-window 32 logical Tabs       | Protection signals respective runtime aggregation | One Tab class total-cap bypass forbidden                         |
| In-process reuse      | Stable logical tabId/live guests in-process retained | Guest crash webContentsId replacement             | Cross-restart recovery removal in-process continuity intact      |
| Complete restarts     | Both Tab classes unrestored                          | Conversation/task data respective cold recovery   | Browser UI states task recovery no mixing                        |
| Mobile remote control | Independent Browser runtimes none                    | Shared-host attachment current Desktop processes  | Desktop Tab persistence semantics replayable snapshots no spread |

### 2.3 Feature Relationships

| Rank           | From                   | Semantic edge      | To                        | Why inspect it                                                     | Evidence                        |
| -------------- | ---------------------- | ------------------ | ------------------------- | ------------------------------------------------------------------ | ------------------------------- |
| must-inspect   | Browser tab hard limit | closes through     | `BrowserGuestManager`     | 33rd Tabs complete logical-tab closure                             | manager/coordinator tests       |
| must-inspect   | Desktop bootstrap      | must-not-call      | Browser Tab restore       | New processes empty Tab strips                                     | `useAppPanels` + Electron E2E   |
| must-inspect   | Desktop main wiring    | must-not-inject    | persistent recovery store | Runtime recoverable shell/pageState writes forbidden               | Main wiring + userData evidence |
| should-inspect | App shutdown           | releases           | live guests               | Normal exits existing business resources only Browser Tabs unsaved | `prepareAppQuit`                |
| invariant-only | guest crash recovery   | remains in-process | replacement guest         | Mounted guest abnormal exits in-place recovery                     | `UnifiedBrowserView` tests      |
| invariant-only | mobile remote          | remains isolated   | Browser Tab lifecycle     | Task snapshot/runtime fields none                                  | Architecture constraints        |

### 2.4 State Owners And Commit Sinks

| State/fact                 | Display owner                         | Authoritative owner              | Commit command/service | Persistence/cache |
| -------------------------- | ------------------------------------- | -------------------------------- | ---------------------- | ----------------- |
| Current Tab strips         | Renderer workspace side-pane registry | Renderer + main logical catalog  | open/close/limit close | In-process only   |
| Live guest/CDP             | `UnifiedBrowserView`                  | `BrowserGuestManager`            | attach/detach/close    | No persistence    |
| 32 caps/LRU                | No independent UI                     | `BrowserTabResidencyCoordinator` | `closeTabForLimit`     | In-process only   |
| Browser Tab restart states | None                                  | None                             | No restore commands    | No recovery files |

### 2.5 Must-Preserve Invariants

- `workspaceKey = workspaceIdentity?.trim() || workspacePath`; remote tabs `remoteSessionId`.
- Desktop local/remote workspace logical tabs owning BrowserWindow same caps content/command scopes invisible mutually.
- Current selected/visible, Browser operation, screenshot/capture, audio/media, loading, downloads automatic closure forbidden.
- In-process `finalize({ keep })`, turn switching, session switching implicit unlisted Tab closure none.
- Guest renderer killed/crashed/oom/memory-eviction in-place recovery retained; application-restart recovery no.
- Mobile `/remote` Browser runtimes, Browser Tab snapshots, replayable recovery fields none.
- Dev/packaged Desktop same "no cross-restart recovery" product semantics; data-directory differences behavior unchanged.

### 2.6 Codegraph Evidence

Current environments repository codegraph query tools unavailable feature-graph seeds/`rg` direct call-site tracing:

| Seed                      | Key path                             | Depth | Interpretation                                   |
| ------------------------- | ------------------------------------ | ----: | ------------------------------------------------ |
| `BrowserGuestManager`     | main wiring → attach/report/close    |     2 | Hard-limit/runtime owners                        |
| `browserViewRestoreTabs`  | UI effect → platform → IPC → manager |     2 | Renderer bootstrap cross-restart entries removal |
| `BrowserTabRecoveryStore` | Desktop main constructor injection   |     2 | Persistence sink assembly stop                   |
| `AnimatedSidePanePanel`   | side-pane registry → Browser surface |     2 | 33rd Tab close UI consumers                      |

### 2.7 Graph Drift / Delta

- `capability.browser-tab-residency` old labels "32 caps"/"cross-restart recovery" binding pure in-process hard caps.
- `persistence.browser-tab-recovery-store` legacy/disabled nodes runtime services disconnected.
- Local development/packaged Desktop same "no Tab recovery" boundary semantic edges.

### 2.8 Unresolved Questions

None. Users explicitly adjudicated: complete PixCode closure restart Browser Tabs disappear entirely.

## 3. State Models

```text
Electron process N
  logical tab lifecycle: active | handoff | deliverable | closed
  guest residency: live-visible | live-background | transient-replacing

              complete app quit
                      |
                      v
              all Browser tabs end
                      |
                      v
Electron process N+1: empty Browser tab registry
```

- `closed` in-process terminal states; Tab shells, guest/CDP/listeners, main registry deletion.
- Over-limit victims direct `closed`, suspended no.
- Application exits all Browser Tabs end; new processes logical tabs, stable tabId, URLs, titles, favicons, history rebuild none.
- `transient-replacing` same-process guest renderer abnormal-exit replacements no disk/cross-process.
- `suspended/restoring/residencyGeneration` reachable product restart states no; retained compatibility types Desktop assembly triggers none.

## 4. 32 Logical Tab Hard Caps

Each BrowserWindow independently:

```text
logicalTab(tab) = tab.lifecycle != closed
overLimit = count(logical tabs in BrowserWindow) > 32
```

- Ordinary Browser/Browser Use same window caps.
- Local/remote workspaces physical window counts only tab content, commands, scopes unshared.
- Guestless brief crash replacements same logical tabs counting bypass none.
- Closed/tombstone tabs uncounted; late attach cap-closed tabs revival none.

## 5. Protection Sets and Closure Order

Any condition cap automatic closure forbidden: currently selected/actually displayed, Browser Use operations, screenshots/capture, audio/media,
loading, downloads. All excess tabs protected temporary over-32 allowed; protection release automatic reevaluation.

Safe candidates order:

```text
Earliest lastActivityAt -> earliest lastSelectedAt -> earliest openedAt -> tabId lexicographic
```

`preferred/main/currentTask` extra 30-minute protection none; longest-inactive safe candidates close first.

## 6. Over-Limit Closure Transactions

```text
BrowserTabResidencyCoordinator      BrowserGuestManager       renderer
             |                              |                       |
             | choose oldest safe victim    |                       |
             |----------------------------->| close guest/CDP        |
             |                              | remove main registry   |
             |                              |---------------------->| close tab shell
```

1. Cap closure unique close authority WebContents destruction only no.
2. Guest/CDP/listener closure main registry deletion owner BrowserWindow targeted close.
3. Renderers existing reducers tab triggers deletion active/collapsed UI sync.
4. Automatic closure window/workspace/session/remoteSessionId authority other scopes broadcasts none.
5. Lifecycle logs `debug` `reason=tab-limit`.

## 7. Application Exits and Next Starts

```text
complete quit
  -> release/kill all live Browser guests
  -> do not persist shell/pageState
  -> next process does not request browserViewRestoreTabs
  -> Browser tab strip starts empty
```

- Normal exits, Cmd+Q, Windows quit, update-install exits Browser Tabs unsaved.
- Old development `browser-tab-recovery.json` authoritative data no current runtimes read/append none.
- Renderer reload, window destruction, complete application exits recovery catalog Browser Tab revival none.
- Conversation/task SQLite/session cold resume Browser Tab lifecycles independent.
- In-process workspace/task switching existing registries Tabs retained; complete process/window lifecycles end clearing only.

## 8. IPC and Layering Boundaries

Continued capabilities:

| Direction       | Capability                   | Use                                                       |
| --------------- | ---------------------------- | --------------------------------------------------------- |
| renderer → main | `browserViewCloseTab`        | User explicit close                                       |
| main → renderer | `onBrowserViewCloseTab`      | User/Agent/cap closure Tab shell deletion                 |
| renderer → main | `browserViewReportResidency` | Selected/visible/protection states trusted sender windows |
| renderer → main | `browserViewAttachGuest`     | Live guest attach late-event protection                   |

`browserViewRestoreTabs`, `onBrowserViewSuspend`, `onBrowserViewRestore`, recovery generations legacy compatibility;
Desktop bootstrap/main production wiring calls/injects persistence stores none. Agent stdio BrowserCommand modifications unnecessary.

## 9. Case Planning and Pruning

### 9.1 Boundary Decisions

| Boundary                      | Decision                                | Includes                              | Excludes / prunes                                      | Source                                                  |
| ----------------------------- | --------------------------------------- | ------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------- |
| 33rd Tabs                     | Oldest safe candidates complete closure | Browser + Browser Use                 | Suspend shells, 30-minute protection                   | User adjudication + runtime feedback                    |
| Complete application restarts | Browser Tabs disappear entirely         | dev + packaged, local + remote tab UI | Shell/pageState/history recovery                       | User production real-device tests/explicit instructions |
| In-process switching          | Live tabs retained                      | Task/workspace/session switching      | Cross-process stable tabId                             | Existing BTL01-03                                       |
| Guest crash                   | In-place replacement                    | Recoverable renderer exits            | Post-application-exit replacement                      | BCP-207                                                 |
| Mobile remote control         | States none                             | Shared-host attachment                | Independent runtimes, replayable Browser Tab snapshots | Architecture constraints                                |

### 9.2 Accepted Cases

| Case     | Setup / event                                               | Assertions                                                                        | Status   |
| -------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------- | -------- |
| BTL01-03 | No-budget-pressure multi-turn / dual-session multi-tabs     | In-process stable tabs, guests, scopes continuous                                 | accepted |
| BTL04    | Existing 32 logical tabs 33rd creation                      | Oldest safe candidates DOM, main registry, guests disappear completely; totals 32 | accepted |
| BTL05    | All excess candidates runtime-protected                     | Temporary over-limit; protection release oldest safe candidates automatic closure | accepted |
| BTL10    | Local/remote, different workspace identity windows          | Shared physical caps scope/commands no cross-wiring                               | accepted |
| BTL11    | Users close live tabs                                       | UI/main/guest complete closure; late attach revival none                          | accepted |
| BTL12    | Complete exits multiple Browser / Browser Use tabs          | Next-process Browser tab strips, main registries, webviews 0                      | accepted |
| BTL19    | Remote tab visibility/attach/list/claim                     | `remoteSessionId` retained cross-remote-scope fail closed                         | accepted |
| BTL20    | Current-process catalogs temporarily guestless logical tabs | 32 caps counted oldest safe candidates complete closure                           | accepted |

### 9.3 Retired / Pruned Cases

- BTL06-09, BTL13-18, BTL21-23: suspended, pageState, shell catalog, recovery repositories,
  recovery deletion barriers cross-restart recovery retired.
- Browser/Browser Use × each exit method full permutations none; one real complete-process restart E2E representatives exit policies focused tests.
- Local/SSH/WSL/Docker × restart full permutations none; "persist no Browser Tabs" unified invariants.
- Mobile replayable/Desktop Browser Tab cold recovery combinations none mobile independent Browser runtimes absent.

### 9.4 Planning Handoff

| Item            | Destination                                     | Status   |
| --------------- | ----------------------------------------------- | -------- |
| Spec update     | This document                                   | complete |
| Case catalog    | `docs/conversation-session-case-catalog.md` BTL | complete |
| Coverage matrix | Conversation + Browser Use matrices             | complete |
| Feature graph   | `pixcode-feature-graph.yaml`                    | complete |
| E2E handoff     | `browser-tab-residency.test.ts`                 | complete |

## 10. Completion Gates

- Each BrowserWindow logical Browser / Browser Use tabs normally maximum 32.
- 33rd tabs oldest safe candidates UI, main registry, WebContents complete closure.
- Full runtime protection temporary over-limit protection release user-operation-free reconvergence.
- Complete-exit restarts Browser tab strips, main logical lists, live guests 0.
- Desktop main persistent Browser Tab recovery stores unassembled; renderer bootstrap recovery shells unrequested.
- In-process multi-turn/session switching recoverable guest crash no regression.
- WorkspaceIdentity, remoteSessionId, session, window, clientMode boundaries no regression.
- Desktop continuous mobile replayable states unabsorbed relay/Host/task snapshots Browser Tab states none.
- `pnpm typecheck`, `pnpm lint`, focused unit, real Electron 33-Tab + restart E2E pass.
