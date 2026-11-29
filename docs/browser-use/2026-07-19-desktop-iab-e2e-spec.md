# Desktop IAB Browser Use E2E Specification

> Date: 2026-07-19
> Status: product boundaries confirmed, first-batch automation entered `manual-review/pending`.
> Related: `docs/testing/browser-use-coverage-matrix.md`,
> `docs/conversation-session-case-catalog.md`,
> `docs/testing/conversation-session-e2e-coverage-matrix.md`.

## Feature Summary

| Field                 | Value                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Add repeatably executable Electron WDIO E2E for Desktop local IAB Browser Use, no longer treating unit tests or one-time manual smoke as formal E2E   |
| User-visible surfaces | conversation, Browser/browser-use side panes, real `<webview>` guests, Node REPL images and turn-tail screenshots, free-size viewport                 |
| Existing owners       | CLI runtime/browser-client, host/main BrowserControl, `BrowserGuestManager`, renderer side panes, conversation projection                             |
| First batch           | Local Desktop `desktop-continuous` + IAB; providers case-local deterministic replay; visual assertions geometry/CDP metrics primarily                 |
| Deferred              | SSH/WSL/Docker, mobile replayable formal recovery, Windows UAC/App-Bound real devices, extension positive paths, unclosed Browser safety confirmation |

## Clarification Log

| Round | Question                                                                               | User answer                                                            | Boundary fixed                                                                                                                                                                |
| ----- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Whether first batch limited local Desktop IAB                                          | Continue per suggestions                                               | Desktop IAB this round formal targets; remote/mobile register gaps only                                                                                                       |
| 1     | Whether synthetic provider replay may drive real `mcp__node_repl__js`                  | Continue per suggestions                                               | Replay fixes only model selections, Browser commands real host/main/webview/CDP                                                                                               |
| 1     | Visual evidence pixel diff or geometry/CDP metrics                                     | Continue per suggestions                                               | Geometry, guest metrics, PNG sizes primary, few screenshots review evidence                                                                                                   |
| 1     | Whether Windows native import this-round hard gates                                    | Continue per suggestions                                               | Protocols/unit retained; signed Chrome, UAC, service cleanup Windows-dedicated subsequent gates                                                                               |
| 1     | Whether unimplemented safety confirmation/deny anti-bypass written formal assertions   | Continue per suggestions                                               | Retain undefined/deferred; guess no product semantics current implementations                                                                                                 |
| 2     | Whether add "multiple sessions simultaneous conversations, simultaneous multiple tabs" | Users explicitly require additions                                     | Same-workspace A/B two running sessions, each two IAB tabs, validate permissions, provider continuation, tab/guest/page states, side pane isolation                           |
| 2     | Whether add subagent Browser Use boundaries                                            | Users explicitly require additions; 2026-10-09 changed subagent usable | Foreground built-in children ordinary Node REPL/Browser, share Tabs conversations, new Tabs panel-visible retained after ends; returning main Agents original bindings usable |
| 2     | How concurrent permission order representatives                                        | High-risk state combination pruning                                    | Approve foreground B first then switch approving A; arrange no 3+ session/tab, deny/allowAlways, all subagent methods                                                         |

## Domain Scope And State Owners

```text
case-local provider replay
  -> V4 conversation send
  -> mcp__node_repl__js
  -> browser-client / BrowserControlPort
  -> host process
  -> Electron main BrowserGuestManager
  -> renderer <webview> ready/attach
  -> guest CDP / trusted input / screenshot
  -> tool result + response meta
  -> conversation projection
  -> turn-tail screenshots before normal completion
  -> TurnComplete
```

| State / fact                                        | Authority                    | E2E evidence                                                              |
| --------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------- |
| Browser APIs and REPL bindings                      | CLI runtime + browser-client | provider requests, tool results, structured errors                        |
| Tab scopes, selected, pending commands, generations | `BrowserGuestManager`        | main-side guest registry, command results, real guest URLs                |
| Tab visibility/background mounting                  | Renderer side-pane registry  | DOM test ids, webContentsId, pre/post-switch web JS states                |
| Viewport, DPR, screenshot backpressure              | Guest CDP + main manager     | `innerWidth/innerHeight/devicePixelRatio`, PNG dimensions, capture counts |
| Conversation image facts                            | CLI event log/projection     | Live UI, cold hydration, row source/order/count                           |

## Dimensions And Equivalence Classes

| Dimension  | Included values                                                                                                     | Pruned/deferred values                                                                 | Reason                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Backend    | IAB; existing CLI managed CDP smoke independent representatives                                                     | Extension positive actions                                                             | Extensions unimplemented, stubs cannot prove usability                                             |
| Client     | Desktop local `desktop-continuous`                                                                                  | Mobile `web-remote-replayable` formal recovery                                         | Mobile creates no Browser runtimes/panes; subsequent shared-host recovery validation only          |
| Session    | Same-workspace dual sessions simultaneously running, dual tabs each; background sessions; single-session dual turns | 3+ session/tab full lifecycle Cartesian products                                       | 2 × 2 crosses conversation, interaction, broker, renderer, guest ownership boundaries              |
| Tab        | agent-created, dual tabs, background keepalive, cross-turn stable ids                                               | human claimed, blank, closed/stale reentry, app-restart recovery                       | Products promise only in-process tab persistence; human/blank/stale independent lifecycle cases    |
| API        | `tabs.new/list/get/finalize`, `tab.close/goto`, `domSnapshot`, locator `count/fill/click`, CUA `type`, `screenshot` | `press`, dialog, remaining method × OS                                                 | Input, pointer, visual, lifecycle equivalence representatives                                      |
| Viewport   | normal/free, Fit/50%, zoom `0/+2/-2`, boundaries/out-of-range                                                       | UA/touch/network/device emulation                                                      | Current CSS viewport only                                                                          |
| Completion | Normal, conversation image cold restore                                                                             | stop/failure, over-budget, consecutive two turns, each failure code                    | First batch normal-completion dual-image facts; negative terminal states BTA gaps                  |
| Security   | Replay dynamic URLs loopback only fail closed; subagent Browser Use shares Tabs conversations                       | URL scheme product rejection, payment/delete/upload/secret confirmation cross-API deny | Subagent tab ownership (parent sessions) confirmed; Browser safety product implementation unclosed |

## Candidate Decisions

| ID         | Setup / action                                                                                                               | Expected assertions                                                                                                                                                                    | Status                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| BU-E2E-001 | A loaded Browser/browser-use tabs, switch tabless B then A                                                                   | B collapses; A guests mounted; webContentsId, URLs, history/JS states unchanged; returning proactively expands                                                                         | accepted                                                                                             |
| BU-E2E-002 | Replay models execute `tabs.new -> goto local fixture -> domSnapshot -> locator fill/click/press -> screenshot`              | Real IAB panes activate; trusted input changes guests; tool/meta correct; screenshots nonempty PNG                                                                                     | accepted                                                                                             |
| BU-E2E-003 | Same-session two tabs cross two turns, execute `turnEnded`, `finalize({keep:[A]})`, then `list -> get(B)`                    | A/B retained; unlisted tabs unclosed; get(B) activates manager/UI; explicit close target only                                                                                          | accepted                                                                                             |
| BU-E2E-004 | A/B same workspace, A human tabs; mixed blank human tabs/agent-created blank                                                 | B `user.openTabs=[]` unclaimable; A recoverable; human blank filtered, agent blank `tabs.list`                                                                                         | accepted                                                                                             |
| BU-E2E-005 | Web inputs focused force host Composer focus-steal, locator fill, CUA/DOM CUA type                                           | Text guests only Composer empty; focus token drift fail closed                                                                                                                         | accepted                                                                                             |
| BU-E2E-006 | Animation/hidden duplicate/overlay/iframe/navigation race pages fill/click                                                   | Fill waits no click stable/hit-target; unique-visible succeeds; real ambiguities candidates; failures leak no AbortError, TypeError, `undefined.count`                                 | accepted                                                                                             |
| BU-E2E-007 | Agent new/show/activate/set/reset viewport multi-frame layouts, post-stabilization user resize                               | Model layout settlement 0 warnings; post-stabilization user resize one prompt dimming pages unblocked                                                                                  | accepted                                                                                             |
| BU-E2E-008 | Free sizes `393x852`, `393x1200`, `3840x2160`, out-of-range drafts, exit/reentry                                             | Strict ranges; failures partial application none; same guests; tab-local sizes retained; reentry zoom Fit                                                                              | accepted                                                                                             |
| BU-E2E-009 | Same tabs Desktop zoom `0/+2/-2`, Fit/50% respectively                                                                       | Frame/native guest four-edge coincident; viewport/DPR=1 unchanged; no clipping/extra scroll extent; center pointer mapping correct                                                     | accepted                                                                                             |
| BU-E2E-010 | Qualifying Browser APIs normal completion, explicit `emitImage`, discovery/failure/stop, consecutive two turns, cold restore | Normal turn tails append; explicit images suppress no tail images; negatives append none; over-budget compression; recovery once stable order                                          | accepted                                                                                             |
| BU-E2E-011 | Human top/iframe alert/confirm; Agent `getDialog/handleDialog`                                                               | Humans one trusted `<host> says` system boxes; automation Chromium/CDP dialogs                                                                                                         | accepted                                                                                             |
| BU-E2E-012 | Main Agents cache Browser objects, subagents list conversation Tabs opening Tabs operating, return main Agents               | Subagent Browser calls succeed seeing main Agent Tabs, new Tabs current conversation panels visible; ordinary Node REPL available; child-end Tabs retained; main Agent bindings usable | accepted                                                                                             |
| BU-E2E-013 | Window B reports window A guest webContentsId                                                                                | Fail closed, B cannot operate A guests                                                                                                                                                 | bug-candidate; current implementations suspected missing `hostWebContents` validation, no pass gates |
| BU-E2E-014 | SSH/mobile/Windows signed Chrome/UAC                                                                                         | Each-end real-link regression                                                                                                                                                          | deferred; dedicated environments required                                                            |
| BU-E2E-015 | payment/delete/upload/secret confirmation switch evaluate/CUA/backend bypass                                                 | Same intents rejected                                                                                                                                                                  | undefined; Browser safety product implementation confirmation pending                                |
| BU-E2E-016 | A/B simultaneously running each Browser permission requests each two IAB tabs; switching sessions during operations          | Each permission source sessions only; A/B `tabs.list`, tab ids, URLs, page states, side pane visibility no cross-wiring; background completion preempts no foreground                  | accepted                                                                                             |

Concurrent representative states/permission order fixed:

```text
A running -> Browser permission A pending -----------+-> approve A -> A1/A2 -> A completes
                 switch session                      |
B running -> Browser permission B pending -> approve B -> B1/B2 -> B completes
                 ^                    |              |
                 +---- foreground ----+---- switch --+

Expected: permission/task, provider continuation, tab registry, guest/page state, side pane
      all session-isolated; background ready/show/completion changes no foreground sessions.
```

Background execution viewport semantics fixed:

```text
renderer inactive / display:none
  -> users currently cannot see panes only
  -> main provides Browser commands stable nonzero execution viewport
  -> tabs.new/list/get subsequent DOM / Playwright commands background-complete
  -> sessions foreground-visible again restore host natural viewport

Forbidden: hidden guest 0×0 host layouts BrowserTabSummary viewport returns/direct errors;
Forbidden: viewport fixes activating background sessions, preempting foreground side panes, cross-session tab reuse.
```

Subagent boundaries fixed:

```text
main: bootstrap -> cache Browser/Tab -> parent-before
  -> child: ordinary Node REPL succeeds
  -> child: documentation/capabilities/tabs/cached Tab/re-bootstrap all denied
  -> main: same Browser/Tab -> parent-after
```

## Pruning Decisions

| Decision                                                        | Guard / invariant                                                                                           | Representative coverage                              |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Playwright not backends                                         | Playwright tab API families                                                                                 | IAB full chains + CLI managed CDP smoke              |
| Mobile no separate runtimes                                     | `/remote` shared-host attachment                                                                            | Subsequent mobile replayable conversation facts only |
| App-restart tab recovery untested                               | IAB current PixCode processes persistence only                                                              | BU-E2E-003                                           |
| All method × OS × zoom untested                                 | High-risk equivalence/pairwise distinguish behavior                                                         | BU-E2E-005/006/008/009                               |
| Stubs claim no extension usability                              | Unavailable members/backends hidden                                                                         | Discovery contract/unit; positive deferred           |
| Unconfirmed safety behavior unfixed                             | Current matrices pending implementation                                                                     | BU-E2E-015 undefined                                 |
| 3+ sessions, 3+ tabs, all permission response orders unarranged | 2 × 2 crosses conversation, interaction, broker, renderer, guest ownership boundaries                       | BU-E2E-016                                           |
| Subagent × all Browser methods no full permutations             | Initialization, tabs.new/list, goto, fill, reads cover initialization, transport, tab ownership equivalence | BU-E2E-012                                           |

## E2E Handoff

- `BU-E2E-001/002/003/005/006/007/008/009/010` first-batch representatives conversation `manual-review/pending`, case-local replay; each case matrix partial, complete candidates uncovered.
- Pure Browser UI/guest lifecycle cases Browser Use dedicated manual-review specs; local HTTP fixtures test processes start, URLs replay markers inject, public networks forbidden.
- This round implements `BU-E2E-002` real full chains, `BU-E2E-003` cross-turn multi-tab independent cases merging `BU-E2E-001/005/006/007/008/009/010` high-risk representatives; second batch `BU-E2E-012` subagent runtime boundaries, `BU-E2E-016` dual-session × dual-tab × permission routing. `BU-E2E-004/011` partial remaining branches `missing`, unit/manual smoke infer no formal WDIO coverage.
- Formal promotion manual review, fixture checks, isolated replay; Docker presets single-spec container admission.

## First-Batch Implementation and Verification Records

- Candidate specs: `packages/desktop/test/e2e/conversation-session/browser-use/manual-review/pending/conversation-session-browser-use-iab-full-chain.test.ts`
- Multi-tab lifecycle specs: `packages/desktop/test/e2e/conversation-session/browser-use/conversation-session-browser-use-iab-multitab-lifecycle.test.ts`
- Provider replay: title, bootstrap, action, final four case-local fixtures; local HTTP ports user markers dynamically fill loopback URLs only.
- Replay continuation latest `user/tool_result` success markers, assistant tool code same-name strings manufacture no false positives; permission helpers each stage unique `allowOnce` once, rapid consecutive calls misapprove no next permission cards.
- 2026-07-19 fixture checks, E2E TypeScript checks, macOS Electron isolated replay passed. Real links two build-mode MCP "allow once", real IAB guests, moving input unique-visible fill, strict duplicate/overlay rejection, host Composer focus-steal CUA type, DOM locator clicks, explicit/turn-tail images, session-switch keepalive, free sizes, 50%, Desktop zoom `+2/-2`, conversation image cold restore.
- Multi-tab cases six case-local fixtures covering first-turn A/B + `finalize({keep:[A]})` handoff, normal `turnEnded`, second-turn independent `tabs.list()`, URL/stable-id `tabs.get(A)`, page-state continuity, explicit `close(B)`. Isolated replay product assertions consecutively passed (latest report `1 passed / 0 failed`); WDIO session-deletion teardown timeouts process exit code 1 runner infrastructure retained, product-case failures/complete pass gates not written.
- Dual-session × dual-tab cases fixture/typecheck isolated replay: A/B Browser permissions task-switch recoverable; foreground B approval B real two IAB tabs two stable ids/correct URLs completion. 2026-07-19 runtime logs/provider captures confirm: returning A approval permission routing, Node REPL, tool-result injection normal; actual failures tests immediately return B background A first `tabs.new()` attached guests `summary()` hidden `<webview>` `window.innerWidth/innerHeight=0` throws `invalid viewport`. Fixtures success markers only, error tool-result continuation `Missing Fixture` retries masking original faults.
- Post-fix `BrowserGuestManager` natural viewport 0×0 same-window latest valid natural sizes (no history 800×600) transient CDP viewport; renderer real `attachGuest(active=true)` host natural sizes, transient clear/explicit viewport set/reset serial. Isolated replay report `desktop-e2e-20260719-092055-600` product results `1 passed / 0 failed` (4.89s), A/B dual tabs, four different guest webContentsIds, URL/page states, side pane isolation passed; WDIO `DELETE session` teardown timeouts command exit code 1 product assertions separate.
- Subagent boundary cases eight case-local fixtures isolated replay product assertions `1 passed / 0 failed` (2.38s): child ordinary Node REPL 42; main Agent cached Browser documentation, capabilities, tabs, cached Tab, re-bootstrap child scopes uniformly rejected, first real provider-visible errors internal stacks absent; child completion main Agents same renderer webContents/Tab writes. WDIO `DELETE session` teardown timeouts command exit code 1 product assertions separate.
- Dual-image cases explicit normal context windows: manual-review 240-token automatic compact existing media budgets remove historical tool images mutually exclusive "explicit + turn-tail images persisted" semantics. Browser compact continuity independent cases no pseudo-coverage.
- Currently `manual-review/pending`: manual visual review incomplete; BU-E2E-003 human/stale/abnormal terminal branches, BU-E2E-004/011, BU-E2E-002 `press/response meta`, BU-E2E-005 iframe/OOPIF/focus-token drift, BU-E2E-006 iframe/navigation race, BU-E2E-007 show/activate/reset, BU-E2E-008 extremes/exit-reentry, BU-E2E-009 pointer/four-edge pixel human review, BU-E2E-010 failure/stop/over-budget/consecutive two turns subsequent cases.
