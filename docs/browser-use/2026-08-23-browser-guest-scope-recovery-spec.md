# Browser Use Guest Scope Freezing and Binding Self-Healing Specification

> Status: implemented (§5 human Browser tab: 2026-10-23; §3.4 Agent tab residual shells: 2026-11-16)
> Scope: Desktop `desktop-continuous` Browser / Browser Use `<webview>` guests.
> Not applicable: mobile `web-remote-replayable` independent recovery semantics, relay/main session/stream business states.

## 1. Problem Definition

Browser Use tab ownership at `BrowserViewReady` creation freezes:

```text
(windowId, workspaceKey, remoteSessionId?, sessionId, browserId, browserGeneration)
```

Where:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
```

`workspaceKey` identity/isolation only; `workspacePath` execution/display only. Created tabs current workspace,
task, remote connection switching ambient scope rereading forbidden.

Production renderer old/current workspace scope guest reports main owner-scope rejections structured
results absent callers attach timeout waits scope errors `browser guest not attached`. This specification scope
rejections, guest recovery, stale command protection one state machine.

## 2. States and Event Links

```text
main owner scope W1/S1
        |
        | BrowserViewReady(W1/S1/tabId/generation)
        v
renderer side-pane tabs freeze W1/S1
        |
        | did-attach + attachGuest(W1/S1/generation)
        v
main validates binding guests
        |
        +--> accepted -> resolve recovery flight -> execute commands
        |
        +--> scope-mismatch / stale / destroyed
                |
                v
          mark current generations invalid
                |
                v
          request rebind (tab owner scopes retained)
                |
                v
          renderer detach ACK -> replace webview generations
                |
                v
          new guest did-attach -> reattach
                |
                v
          one bounded retry; failures typed errors
```

Same-tab concurrent commands one recovery flight shared. Guest A B replacement captured A old commands actual CDP
dispatch pre `stale_guest`, actions B sending forbidden.

## 3. Implementation Contracts

### 3.1 Scope Passing

- `BrowserUseSidePaneTab` creation-time `workspaceKey`, `sessionId`, `remoteSessionId` saved used.
- `AnimatedSidePanePanel`, `BrowserUseSidePaneContent`, `UnifiedBrowserView` current active workspace
  existing tab identity scope backfill none.
- Attach dedup fingerprints guest id, active, workspaceKey, remoteSessionId, sessionId,
  residency generation; scope changes guest ids unchanged reattach.
- Remote workspaces `workspaceIdentity` workspaceKey/`remoteSessionId` path-only
  equality forbidden.

### 3.2 Attach Results

`browserViewAttachGuest` structured results. Main fail-closed scope/session/generation rejections
silent swallowing/generic timeouts forbidden; rejected non-current incoming guests cleanup orphan WebContents prevention.
Closed (`closed`) tab rejections incoming guests closure: other-workspace residual shells remount new guests recovery URL loading
unclosed main-unmanaged (unmuted, unclosed) pages (§3.4).

### 3.3 Self-Healing Boundaries

- Main per-tab attaching/recovering single-flights; recovery success all waiters one-time wake.
- Scope mismatch one controlled rebind/attach retry; unbounded loops forbidden.
- Renderer rebuild main CDP detach ACK waits webview replacement.
- Same-workspace task switching live guests unloading none. Side panes workspace-stored workspace switching original
  workspace shells unloading guests destruction (§3.4). Guest crash, eviction, attach timeout recovery.
- Complete application restarts Browser Tabs recovery none; 32-tab residency/existing close semantics unchanged.

### 3.4 Guest Destruction (Agent Tabs) and Residual Shells

```text
Agent tabs W1, currently displayed W2 (switch W1 away, or Agents user-staying W2 tab opening)
        |
        v
W1 shells unload → guest destroyed → main BrowserViewReady
        |
        v
Renderers Ready current workspaces (W2) → W2 hidden browser-use shells → new guest attach recovery URLs recovery
  (currentTask=false → muted, main-managed)
        |
        +--> Users return W1: W2 shells unload → guest destroyed → Ready W1
        |      W1 existing shells: owning shells remount recovery; W1 shellless (Ready W2 only): W1 new shells recovery
        |
        +--> Archive / delete sessions / close tabs: main tabs closed current guests closure,
               BrowserViewCloseTab W1 shells removal W2 shells residual
                       |
                       v
               Users return W2: residual shells remount new guests → attach closed rejections
               → main incoming guests closure (no audio, no residency)
```

- Guest destruction Agent tabs `BrowserViewReady`, tab-owning workspaces shellless (Agents
  users other workspaces tab opening) users owning workspaces tabs visible. Human tabs Ready none (§5).
- Background-recovered guests current conversations no `currentTask=false` muted; audio current-conversation tabs only.
- Production 3.18.2 Windows feedback (logs `request guest rebind reason=guest-destroyed`
  `guest rebind restore complete`): post-close residual-shell loaded guests old implementations rejection closure none autoplay pages main
  management audio continuous. §3.2 `closed` rejections incoming guests closure.
- Known boundaries (unchanged product confirmation pending): Ready current workspaces `payload.workspaceKey` owning
  workspaces no switching background page reloads once (muted), post-close W2 side pane memory tab shell
  records remount new guests closure once. Root fixes owner-workspace Ready writes product-behavior changes.
- Renderer guest rebuild (`render-process-gone` generation changes) Ready independence unaffected.

## 4. Acceptance Cases

| Case    | Scenario                                      | Assertions                                                                           |
| ------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| BGR-001 | Tabs W1/S1 interfaces W2/S2                   | Attach W1/S1 scope drift none                                                        |
| BGR-002 | Same webContentsId scope changes only         | Attach fingerprints change re-report main validation                                 |
| BGR-003 | Main workspace-mismatch returns               | Renderers typed rejection generic 10-second timeout waits none                       |
| BGR-004 | Multiple commands missing guests simultaneous | One recovery flight success all waiters converge                                     |
| BGR-005 | Guest A command waits B replacement           | Old commands `backend_unavailable` B dispatch none                                   |
| BGR-006 | One rebind failure                            | Bounded retry `backend_unavailable` tab shell leakage none                           |
| BGR-007 | Local/remote same paths                       | workspaceIdentity/remoteSessionId cross-wiring none commands/tabs mutually invisible |
| BGR-013 | Agent tab-owning W1 W2 switching              | W2 background-recovered guests muted; W1 owning shells recovery unmuting             |
| BGR-014 | Agent tabs archived W2 switching              | Residual shells new guests attach closed rejections live guests none                 |

## 5. Human Browser Tabs (`browser:*`)

Human Browser tabs user/webview popup-opened currently Agent-unclaimed `browser:*` tabs. Main criteria:
`tab.owner` `tab.userOwner`.

### 5.1 Scope

- Sidebar human tab rendering `workspaceKey` tab-creation-frozen `tab.workspaceKey` Browser Use tabs
  same. Current workspace paths execution/display only.
- Reasons: workspace-switch commits workspace props new sidebar tabs old workspaces
  (tabs parent effects replacement). Human tabs current workspace readings wrong-scope attach
  `workspace-mismatch`.

### 5.2 Rebind Ownership

- Human tab guests owning-workspace existing Browser shells creation only.
- Main human tab rebind `attachFailure` records `BrowserViewReady` sending none. `BrowserViewReady`
  Browser Use tabs (Agent-created/claimed) only.
- Owning workspaces invisible rebind none. Users workspaces shell remount attach main recovery URLs
  page recovery.
- Reasons: renderers `BrowserViewReady` Browser Use events current workspaces same tabId new
  hidden `browser-use` shells. Shells attach success user-invisible workspaces page reloads.

### 5.3 Recovery URLs

Recovery URLs (renderer `lastRestorableUrl` / side pane `browserUrls`, main `cachedUrl`) main-frame **committed**
URLs guest `getURL()` values only.

- Pre-navigation recovery URL writes none. `initialUrl`/external navigation requests navigation intents only.
- Navigation ends uncommitted (download responses, `ERR_ABORTED`, `ERR_FAILED`) recovery URLs current committed URLs fallback.
  `about:blank` recoverable pages none.
- Main-frame `did-fail-load` `browserState.currentUrl` writes none: failed navigation uncommitted address bars/error states
  `validatedURL` display; download confirmations download-address-displaying address bars committed URLs fallback subsequent drafts overwrite none.
- Renderer-reported `restoreUrl` source `lastRestorableUrl` only `currentUrl` fallback forbidden. Fallback
  failed-navigation attachment addresses main `cachedUrl` next recovery downloads retriggered.
- Main recovery (pageState/URL) completion `cachedUrl` guest committed URLs fallback.
- Network error pages document commits `getURL()` failed URLs recovery/retry.
- Reasons: `Content-Disposition: attachment` URLs download starts pages uncommitted. Recovery URLs
  rebind/shell remount downloads repeat.

## 6. Acceptance Cases (Human Browser Tabs)

| Case    | Scenario                                                                 | Assertions                                                                          |
| ------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| BGR-008 | Human tabs W1 interfaces W2                                              | Attach W1 `workspace-mismatch` none                                                 |
| BGR-009 | Human tab guests destroyed/scope rejected                                | Main `BrowserViewReady` sending none; owning shells reattach recovery               |
| BGR-010 | Human tabs attachment URLs navigation (downloads navigation uncommitted) | Recovery URLs attachment URLs change none; remount URL requests none                |
| BGR-011 | Main recovery URLs uncommitted                                           | `cachedUrl` committed URLs fallback next rebind URL requests none                   |
| BGR-012 | Human tab main-frame `did-fail-load` (non-`ERR_ABORTED`)                 | URLs recovery states entry none; address bars/error states failed addresses display |

## 7. Validation

App business unit tests retired; implementations affected Desktop E2E, `pnpm typecheck`, `pnpm lint`, architecture checks. Windows Electron real regression
guest idle activation, new tabs, workspace/task switching, `render-process-gone`, Desktop continuous
links mobile replayable snapshot/queue semantics introduction none.

### Attachment Navigation Error Display

Electron `will-download` download-start sole fact sources. Main processes guest identity owning windows URL chains; interfaces matching guest/URL ERR_FAILED(-2) navigation errors clear other network failures shielding none. Download events/navigation rejections arbitrary order; new navigation previous matching information clears. Successful matches address-bar convergence: failed download URL-displaying values replacement recovery addresses `settleRestorableUrl` reuse; subsequent edited drafts late download notifications overwrite none. Download saving/cancellation Electron handling.

Acceptance: local attachment responses one request page errors none; ordinary network failures errors display; workspace switching repeat downloads none. Desktop operating systems event chains shared Web desktop event capabilities none.
