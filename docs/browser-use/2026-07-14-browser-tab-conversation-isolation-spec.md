# Browser Use Conversation-Level Tab Isolation Specification

> Status: conversation isolation implemented; guest background residency absolute boundaries updated by
> `2026-07-31-browser-tab-residency-budget-spec.md` to "switching itself does not unload, budget excess may suspend".
> Trajectory evidence: `model-io-sess_e97033af-cf74-4f32-b9e8-fbc702a88837.jsonl`

## 1. Problem and Root Cause

Both new conversations first executing `browser.user.openTabs()`:

- Expected: explicit IAB bindings return `[]` without observing other conversations' tabs.
- Actual: PixCode returns 5 user tabs under the same window/workspace, 4 `about:blank` or URL/title both empty.

PixCode leakage comes from two existing designs stacking:

1. Ordinary right-side Browser tabs attaching guests to main carry only `workspaceKey` without their UI-state-existing
   `ownerTaskId`; main can therefore register them only as workspace-level globally claimable tabs.
2. `turnEnded` / `finalizeTabs` / `closeSession` releasing control changes tab sessions to generic
   `unclaimed`, letting other sessions' `listUserTabs` rediscover them.

Blank items are not model fabrications but mounted `<webview>` ready as `about:blank` before first navigation, and
`openUserTabs()` excludes no blank or not-yet-loaded guests.

## 2. Frozen Semantics

### 2.1 Conversation Isolation Is Mandatory Boundaries

IAB tabs' observable/claimable boundaries continue using complete browser scopes; human tabs at attach stages freeze at least:

```text
(windowId, workspaceKey, sessionId)
```

- Renderers must pass tabs' own `ownerTaskId` as `sessionId` to
  `BrowserViewAttachGuest` without reading current active tasks when events arrive.
- `browser.user.openTabs()` returns only uncontrolled user tabs matching callers' `windowId + workspaceKey + sessionId`
  entirely.
- After tabs claimed, deliverable, turn cleanup, or session cleanup releases, original session ownership remains;
  "releasing control" does not equal "publishing to other conversations".
- Old renderer attaches missing `sessionId` retain only visible UI without becoming any new sessions' claimable tabs.
- Different remote workspaces with same workspacePath still isolate by existing `workspaceKey = workspaceIdentity?.trim() ||
workspacePath`; do not degrade to path-only comparison.

### 2.2 Blank/Unloaded Tabs Do Not Belong to `BrowserUser.openTabs`

User tabs discoverable only when guests alive and current URLs nonempty, not exact `about:blank`.

- Empty strings: incomplete valid page loading, filter.
- `about:blank`: UI placeholder pages, filter.
- Other URLs: remain discoverable; whether agents may navigate still independently adjudicated by browser-client http/https/about:blank action
  allowlists.
- Current sessions' controlled `about:blank` created through `tabs.new()` can still appear in `browser.tabs.list()`; this rule constrains only
  `browser.user.openTabs()` without breaking standard agent new-tab-then-navigate flows.

### 2.3 Lifecycles

- `turnEnded()` continues cancelling only requests without closing current sessions' agent tabs.
- `finalize({deliverable})` / `finalizeTabs({keep})` can release tab control, but tabs return only to original sessions'
  user-tab sets.
- `closeSession()` can retain user-visible views but must clear that scope's controllable states; other sessions must not enumerate or claim
  those views. Same sessionId later resuming can rediscover its own nonempty user tabs.
- `closeSession({ closeTabs: true })` truly closes all tabs under that session: still-controlled and previously
  finalize / deliverable-released back to that session user-tab sets. Other sessions' tabs unaffected. It serves only sessions never
  returning to claim—dwf subagent sessionIds are no conversations, retained views invisible and unclaimable to anyone,
  only hanging guests indefinitely (`apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md` "Subagent sessions").
- After tasks archived or permanently deleted, truly close all tabs owned by that taskId as sessionId: user-opened Browser tabs
  and browser-use tabs included. Trigger sources are task fact streams, not command entries: Window Host Controllers receiving current sources'
  `workspace_task_list_changed` (reason `task_archived` / `task_deleted` with taskId) through
  host→main browser bridges send `closeSession({ closeTabs: true })` for that taskId, owner scopes taking that source's
  workspaceKey and remoteSessionId. Manual archive/delete, mobile remote control, automatic archive (scanning then individually sending `task_archived`),
  and CLI-side session deletion all pass this fact stream. Bulk permanent deletion sends only one taskId-less event acting only on archived
  tasks, tabs already closed at archive. After main closes guests it normally notifies renderers removing shells. Tasks leaving lists have no
  visible scopes, residual tabs have no UI to close, audible tabs residency-protected from eviction. Cleanup failures only
  warn without rewriting committed archive or deletion results. Unarchiving restores no closed tabs. Subagent-session tabs outside this
  scope still follow subagents' own closeSession handling.
- window close / user explicit close still truly close tabs.

### 2.4 Visibility and Background Keepalive When Switching Conversations

Ordinary Browser tabs and browser-use tabs renderer registries must not bind current active sessions. Mere task switching
does not immediately unload guests; but guests becoming eligible background after switching can suspend by window residency budgets. Users from
Browser/browser-use-tab Session A switching to tabless Session B then back to A:

```text
A active: registry[A] + mounted webview[A] + side pane expanded
  -> switch B
B active: registry[A] + live-background webview[A] + side pane collapsed
  -> optional budget suspend
B active: registry[A] + suspended shell[A] + side pane collapsed
  -> switch A
A active: resolve active tab from registry[A] + ensureResident[A] + side pane expanded
```

- Switching to B changes only current visible scopes without deleting A tabs from workspace-level side-pane registries; switch events themselves unload no
  A `<webview>`, background guests first retaining pages, CDP, and in-process states.
- Only current conversations' tabs produce audio. Renderer residency reporting `currentTask` shares tab-bar visibility's scope
  determination (`getVisibleSidePaneTabs`); main calls guest `setAudioMuted(!currentTask)` accordingly. Unselected tabs within current conversations
  do not mute. New guests (including rebind) reuse latest reported values; main does not mute before first reports.
- If owning BrowserWindow live-detached guests exceed 32, residency coordinators can suspend
  A guests when protection rules allow; suspension unloads only page resources, stable tabId, ownership, and shells unchanged.
- B without its own visible tabs must collapse side panes without displaying A tabs or empty tab strips.
- Returning to A, while A still has its own visible tabs, must select A preferred/current/latest tabs proactively expanding;
  suspended tabs must lazily recover first without inheriting B `collapsed=true`.
- After users manually collapse panels in A, leaving A then returning still restores per "current conversations with tabs proactively expand"; explicitly closing tabs
  terminates those tabs' recovery eligibility.
- Ordinary Web / mobile `/remote` supports no Electron embedded browser-use panes; this rule adds no mobile snapshot fields
  or changes `web-remote-replayable` recovery boundaries.

## 3. Protocols and Layering

- `packages/shared` platform channels add optional `sessionId` to `BrowserViewAttachGuest`, retaining old renderer
  wire compatibility.
- `packages/ui` reports tab ownership only through `IPlatformService.browserViewAttachGuest` without directly accessing Repo/main.
- `packages/desktop` main binds `windowId` from senders, passing renderer-provided `workspaceKey + sessionId` to
  `BrowserGuestManager`; renderers cannot forge windowId.
- This change modifies no PixCode protocol agent stdio BrowserCommand, adds no main/relay business states, and changes no
  Desktop `continuous` and mobile `replayable` message streams.
- Mobile Web has no Electron `<webview>` attach; retain existing fallback without separate browser runtimes.

## 4. Acceptance Cases

| Case    | Setup                                                          | Action                                                 | Assertions                                                                                        |
| ------- | -------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| BCP-176 | Sessions A, B same window/workspace, A has nonempty human tabs | B calls `user.openTabs()`                              | Returns `[]`                                                                                      |
| BCP-177 | Session A has nonempty human tabs                              | A calls `user.openTabs()`                              | Returns A tabs claimable                                                                          |
| BCP-178 | A after claim turn end / deliverable / closeSession            | B calls `user.openTabs()`                              | B never sees; A resuming still sees nonempty tabs                                                 |
| BCP-179 | A has URL `""`, `about:blank`, https three human tabs          | A calls `user.openTabs()`                              | Returns only https tabs                                                                           |
| BCP-180 | A calls `tabs.new()`, guests currently `about:blank`           | A calls `tabs.list()`                                  | Still returns controlled tabs                                                                     |
| BCP-181 | Old renderer attaches missing sessionId                        | Any session calls `user.openTabs()`                    | Old tabs unclaimable without cross-conversation leakage                                           |
| BCP-182 | Same path, different workspaceIdentity/session                 | Both sides enumerate separately                        | No workspace or session mixing                                                                    |
| BCP-206 | A has mounted Browser/browser-use tabs; B has no owned tabs    | Without budget pressure A → B → A switch conversations | A webviews remain mounted; B collapses; returning A reselects original tabs proactively expanding |
| BCP-217 | A background guests suspended by window budgets                | Return to A                                            | Stable tabId/shell unchanged; new guests display after recovery; B states do not leak             |

## 5. Completion Conditions

- Trajectory phenomena, code root causes, and new frozen semantics consistent.
- shared channels, preload/platform, React views, Desktop manager session ownership end-to-end.
- Manager unit covers cross-session, lifecycle release, and blank filtering; UI/IPC unit covers sessionId reporting.
- Execute related targeted tests, `pnpm typecheck`, `pnpm lint`.
- Real Desktop regression at least validates: A/B conversations each open tabs invisible after switching; blank human tabs enter no
  `openTabs()`; original conversations resuming still claim own nonempty tabs; A → tabless B → A A webviews not destroyed and
  side panes automatically expand.

## 6. Implementation and Verification Records

Completed 2026-07-14:

- `BrowserViewAttachGuest` carries `sessionId` from UI tabs themselves to Desktop main; main continues binding trusted
  `windowId` from IPC senders rejecting same-tabId cross-session late attaches.
- `BrowserGuestManager` human tab claims add session equality; release/closeSession retain owner sessions
  switching to independent unclaimed browser scopes avoiding `tabs.list()` and `user.openTabs()` confusion.
- `user.openTabs()` filters empty URLs and exact `about:blank`; controlled `tabs.list()` behavior unchanged.
- Old renderers missing `sessionId` fail closed: views retainable but agents cannot enumerate or claim.
- Automation passed: root related unit tests 6 files / 152 tests; CLI core 2 files / 29 tests; CLI bootstrap
  1 file / 123 tests; `pnpm typecheck`; `pnpm lint` (0 errors, repository pre-existing warnings retained).

Real-device pending items:

- After restarting Desktop to this main/preload/renderer build, perform two real conversations' tab visibility and claim smoke.
- SSH/WSL/Docker same path, different `workspaceIdentity` real shared-host attachment regression.
- Mobile Web has no Electron `<webview>` attach, this time adding no runtimes; still confirm in remote-control regression existing
  `web-remote-replayable` paths no regression.

2026-07-23 guest recovery supplementary clarification records:

| Round          | Question                                                                       | User confirmation                                                                                         | Fixed boundary                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1              | Whether historical conversation browser tabs should release due to switching   | "Even switching conversations should always retain in background"                                         | Ordinary switching continues same guests without refresh/rebuild                                                                                         |
| 2              | How Chromium-abnormally-terminated guests handled                              | Users after receiving "last URL + stable tabId in-place recovery" root cause/scheme required modification | Replace only failed guests; explicit close no recovery; do not extend cross-process restart persistence                                                  |
| 3 (2026-07-31) | Whether background Tabs introduce budget suspension and cross-restart recovery | Confirm introduction                                                                                      | task switching itself still unloads nothing; per-window over 32 live-detached allows protection/LRU suspension, adding cross-restart page-state recovery |

Round 3 supersedes first two rounds' "always same guests" and "no cross-process recovery" without changing conversation/workspace isolation.

Completed 2026-07-23 with runtime evidence:

- Same `workspaceKey` A → B → A switching, real Electron `<webview>` always DOM-connected,
  `webContentsId=4`, node identity and URLs unchanged, ordinary switching entered no recovery branches.
- Through CDP `Page.crash` forcibly terminating guest 2, renderers captured `reason=crashed` replacing only failed nodes;
  guest 3 automatically recovered original `data:` test URLs, main logs confirming same browser tab keys re-
  `attachGuest ... cdp=true`.
- First real-device validation additionally found: old guests destroyed, download listeners' `removeListener` throws
  `Object has been destroyed` blocking new guest attach. `BrowserGuestManager.detachGuest` now treats that cleanup as
  best-effort continuing unbinding/rebinding; second crash smoke confirmed no IPC handler errors.
- Cross-`workspaceIdentity` switching still follows workspace isolation without promising same guest reuse; returning original workspaces uses latest URLs
  recovering. This boundary leaks no workspace live guests to other workspaces.
- Automation passed: related 6 files / 139 tests; `pnpm typecheck`; `pnpm lint` (0 errors,
  52 repository pre-existing warnings).
