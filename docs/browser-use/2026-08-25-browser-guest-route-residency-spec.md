# Browser Use Guest Cross-Main-View Residency Specification (Minimization Deferred)

> Status: current iteration implemented (minimization scenarios deferred)
> Decision date: 2026-08-25
> Scope: Desktop `desktop-continuous` Browser / Browser Use `<webview>` Guests.
> Non-scope: mobile `web-remote-replayable`, relay task/session recovery, independent background browser windows.

## 1. Background and Runtime Root Causes

Ticket `ZCT-2092076135526567936` CDP teardown fixes scheduled tasks "Automations" main views Browser Use
failures persist:

```text
browser-use newTab
  -> renderers BrowserViewReady register iab tabs
  -> 10 seconds browserViewAttachGuest absent
  -> waitForGuest timeout
  -> browser guest not attached (webview not ready)
```

Runtime reproduction automation pages two `newTab` 10-second timeouts; execution-session conversation pages switching old tabs
immediate `<webview>` creation `attachGuest` reports navigate / screenshot success. Root causes main Guest creation absent no
`WorkspaceShellLayout` conversation main-view branches `AnimatedSidePanePanel` rendering; automation main views
`AutomationsSection` only. Renderers Browser Use tab shells Guest DOM carriers absent.

Existing `shouldMountSidePaneContent()` contracts Browser / Browser Use tabs collapsed panels
`<webview>` mounted. Current gaps outer layers—entire Side Pane components main-view routing unloading contracts execution opportunities absent.

## 2. Current Iteration Scope and User-Confirmed Product Boundaries

- Current iterations PixCode windows existing unminimized chat, automations, plugins, Repo Wiki main views Browser Use operations.
- Main windows macOS Dock minimized existing Guest/cold-start behavior current iteration acceptance scope absent subsequent separate handling.
- Automation pages "Run now"/timer triggers execution-session conversation pages user entry prerequisites none.
- "Non-shrinkable transparent windows"/independent background BrowserWindows none.
- Automation, plugin, Repo Wiki non-conversation main views Side Pane display none; background Guests focus stealing/main-view changes none.
- Screenshot prepare physical Side Pane expansion none; Browser Use tabs existing windows fixed-size low-transparency composition layers Guest compositor surfaces right-layout participation none user tab-bar flashes none.
- Complete PixCode exits all Guests end; cross-process persistence/restart recovery none.

## 3. Goals and Non-Goals

### 3.1 Goals

1. `AnimatedSidePanePanel` Desktop workspace shells cross-`workspaceMainView` residency.
2. Conversation main views `isSidePaneOpen` expand/collapse; non-conversation main views forced collapse Browser Guest unloading none.
3. Automation pages `BrowserViewReady` `<webview>` creation main 10-second deadlines attach completion.
4. Conversation → automation → conversation Browser Guest teardown, generation changes, page reloads none.
5. Screenshot prepare non-chat main views physical Side Pane collapsed tab fixed-size composition layers real compositor surfaces; request release composition layers removal.

### 3.2 Non-Goals

- Transparent windows, offscreen windows, second Browser runtimes creation none.
- BrowserCommand / PixCode Protocol modifications task snapshot, queue, replay fields none.
- Automation pages Side Pane display background tasks foreground auto-switching none.
- 32-tab residency budgets, session/workspace ownership, CDP teardown handshake bypass none.
- Complete application exits Browser tab, URL, history, page state recovery promises none.

## 4. States and Event Links

### 4.1 Pre-Fix

```text
workspaceMainView = automations
        |
        +--> AutomationsSection (mounted)
        |
        X--> AnimatedSidePanePanel (routing branches unrendered)
                   |
BrowserViewReady --X--> no <webview> creatable
                   |
                   +--> main waitForGuest 10s timeout
```

### 4.2 Post-Fix

```text
Desktop workspace shell
        |
        +--> ResizablePanelGroup (cross-main-view resident)
                |
                +--> conversation-column
                |       +--> chat / automations / plugin-store / repo-wiki
                |
                +--> AnimatedSidePanePanel (cross-main-view resident)
                        |
                        +--> chat: isSidePaneOpen visible
                        +--> non-chat: collapsed non-interactive Browser Guest mounted
                                      |
BrowserViewReady --------------------> <webview> -> attachGuest -> CDP ready
```

### 4.3 Minimization Lifecycles (Subsequent Dedicated, Current Acceptance No)

```text
Main windows minimize
      |
      +--> renderer / Side Pane Host destruction none
      |       |
      |       +--> Attached Guests same generations
      |       +--> CDP/DOM/navigation original BrowserGuestManager
      |
      +--> screenshot
              +--> Bounded screenshot activity lease reuse
              +--> Success/failure/cancel release

Main windows close / app quit
      +--> Existing teardown/in-process lifecycles background-window takeover none
```

## 5. Impact Brief

### 5.1 Change Classification

| Item                 | Conclusion                                                                  |
| -------------------- | --------------------------------------------------------------------------- |
| Change layers        | `presentation` + Desktop Guest `recovery/lifecycle`                         |
| User entries         | Automation main views "Run now", timer triggers, conversation Browser Use   |
| Authoritative states | Logical tabs/Guests Desktop main; renderers `<webview>` carrying attach     |
| Commit side effects  | New business commits none; Side Pane Host mount positions/visibility gating |
| Persistence          | None; complete restarts empty                                               |

### 5.2 UI Surface Matrix

| Scenario                  | UI entry                            | Shared implementation                          | Visibility owner        | Guest owner                   | Mode boundary                    | Must isolate                           |
| ------------------------- | ----------------------------------- | ---------------------------------------------- | ----------------------- | ----------------------------- | -------------------------------- | -------------------------------------- |
| Conversation Browser Use  | `WorkspaceShellLayout` chat         | `AnimatedSidePanePanel` / `UnifiedBrowserView` | `isSidePaneOpen`        | Desktop `BrowserGuestManager` | Desktop local/remote shared host | Session, workspaceKey, remoteSessionId |
| Automation immediate runs | `AutomationsSection`                | Same resident Side Pane Host                   | Main-view forced hidden | Same                          | Desktop only                     | Focus stealing/session switching none  |
| Scheduled background runs | Automation service-derived sessions | Same resident Side Pane Host                   | Main-view forced hidden | Same                          | Desktop continuous               | Mobile replayable snapshots entry none |
| Mobile `/remote`          | Mobile shell                        | Electron `<webview>` none                      | Existing mobile drawers | Shared-host attachment        | `web-remote-replayable`          | Browser runtimes creation none         |

### 5.3 Impact Relationships

| Level          | From                            | Relation                  | To                           | Reason                                                |
| -------------- | ------------------------------- | ------------------------- | ---------------------------- | ----------------------------------------------------- |
| must-inspect   | `WorkspaceShellLayout`          | Cross-main-view retention | `AnimatedSidePanePanel`      | Current unloading points/direct root causes           |
| must-inspect   | `AnimatedSidePanePanel`         | Background mounting       | `BrowserUseSidePaneContent`  | Tab `<webview>` real carrier links                    |
| should-inspect | `useAnimatedResizablePanel`     | Collapse unloading none   | Side Pane panel              | Non-conversation pages visible widths occupation none |
| invariant-only | Browser tab residency           | Retention                 | 32-tab/teardown/scope        | Residency recycling/isolation bypass none             |
| invariant-only | Web remote                      | Unchanged                 | Replayable/shared-host       | Mobile Guest/recovery states none                     |
| evidence-only  | UI layout tests + Electron logs | Proof                     | Attach/navigation/screenshot | Static structures/runtime evidence complementary      |

### 5.4 Graph Drift

Existing feature graphs Browser tabs collapsed panels/conversation switching mounted declarations automation main views Side Pane display absent background Browser Use triggers declarations absent. Pre-implementation confirmed relationships
`pixcode-feature-graph.yaml`.

## 6. Implementation Contracts

### 6.1 Workspace Shells

- Desktop main content same `workspace-body-layout` carrying.
- `conversation-column` `workspaceMainView` chat / automations / plugin-store / repo-wiki selection.
- `AnimatedSidePanePanel` layout stable siblings; main-view switching React identity changes none.
- `useAnimatedResizablePanel.open` chat/user Side Pane opening true; non-chat collapsed screenshot panel layout changes none.
- Non-chat screenshot prepare target TabsContent existing windows viewport-size fixed carrier layers
  `opacity: 0.001` Chromium compositor surfaces Side Pane layout participation none automation tab bars/white-screen flicker avoidance.
- Non-conversation main views logical `isSidePaneOpen` clearing none; chat returns user original expansion intent recovery.

### 6.2 Guest Mounting

- `shouldMountSidePaneContent(false, tabs)` Browser / Browser Use tabs true.
- Mounted `<webview>` main-view switching unloading none; Inactive/screenshot composition existing rules unchanged.
- New `BrowserViewReady` automation pages side pane states next renders corresponding
  `UnifiedBrowserView` trusted IPC sender `attachGuest` reports.
- Screenshot prepare renderer receipts tab registries attach/restore
  `browserGeneration` updates; requests stable `tabId + workspace/session/browser` routing final stale
  validation main coordinator execution.
- Singleton global Guests none; logical tabs stable tabId, scopes, guest generations.

### 6.3 Screenshots and Minimization Deferral

- Main windows permanent `backgroundThrottling=false` none transparent windows none.
- Owner renderer + target Guest screenshot activity leases reuse; minimized first creation/screenshot results subsequent specifications.

## 7. Acceptance and Pruning

| Case    | Setup                                                              | Action                                      | Assertions                                                                                       | Status   |
| ------- | ------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------- |
| BCP-227 | Automation main views immediately runnable Browser Use automations | "Run now" conversation pages switching none | `BrowserViewReady -> attachGuest -> newTab ok`; automation pages visible Side Pane exposure none | accepted |
| BCP-228 | Chat attached Guests                                               | chat → automations → chat                   | `<webview>` identity/guest generation/URL unchanged; teardown/rebind none                        | accepted |
| BCP-229 | Attached Guests main windows minimized                             | Background navigate/DOM/screenshot          | Current iteration acceptance none minimization dedicated deferral                                | deferred |
| BCP-230 | Guestless main windows minimized first                             | Background first `newTab` screenshots       | Current iteration acceptance none minimization dedicated deferral                                | deferred |

Pruning: themes, languages, models/providers Guest attach semantics unchanged structural unit tests/one real Desktop representative; mobile
`/remote` Electron `<webview>` absent path creation none four Desktop cases Cartesian products none.

## 8. Tests and Runtime Evidence

1. UI SSR/component regression: automation main views unique `AnimatedSidePanePanel` visibility false;
   `workspace-body-layout`/`conversation-column` stable.
2. Existing `workspaceSidePane` / `BrowserUseSidePaneContent` / `UnifiedBrowserView` tests hidden mounting,
   session/workspace scopes, Guest attach validation.
3. macOS dev real regression:
   - Automation pages "Run now" `newTab -> attachGuest -> screenshot` windows completion;
     generation post-attach updates screenshots about 1.3 seconds;
   - Conversation returns page/Guest identity retention;
   - Minimization Cases BCP-229/230 current pass conditions no subsequent dedicated.
4. Required: affected UI tests, `pnpm typecheck`, `pnpm lint`.

## 9. Completion Conditions

- BCP-227/228 automation/dev runtime evidence passes.
- BCP-229/230 deferred current iteration blocking none.
- Automation main views Side Pane visible regression none chat returns original expansion intent recovery.
- Desktop continuous, mobile replayable, workspace identity, 32-tab residency, CDP teardown contracts unchanged.
