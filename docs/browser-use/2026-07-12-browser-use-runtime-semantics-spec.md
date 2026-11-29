# Browser Use Runtime Semantics Closure Specification

> Status: implemented; real Chrome/remote/three-platform E2E still retains verification-pending items per section 7.
> PixCode baseline: `e420d6bbb8` (`feat/browser-use-cdp`).
> Goal: fix URL support declaration conflicts and converge current IAB same-name CUA, DOM CUA, and Playwright capabilities to dynamic effective behavior frozen by this specification.

## 1. Requirements and Clarification Records

| Round | Question                                                                 | User conclusion                                      | Fixed boundary                                                                                                                                                   |
| ----- | ------------------------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | How should URL conflicts and all medium-priority behaviors be traded off | Implement strictly per semantics frozen in section 2 | Adjudicate by dynamic documentation, runtime black boxes, and observable command behavior frozen in section 2, not by upstream Playwright or existing PixCode UX |

This round includes:

- `goto()` URL allowlist consistent with skill/API documentation.
- CUA complete drag paths, anchored scroll, combined keys, and modifier mouse move.
- DOM CUA in-node scrolling and page-center scrolling.
- IAB dynamically hiding CUA/DOM CUA `downloadMedia`, retaining and correcting Locator `downloadMedia`.
- `elementInfo` / `elementScreenshot` remain undocumented runtime helpers and switch to isolated worlds.
- `getByRole(..., { name })` `TextMatcher` and model guidance both accept string/RegExp and remain compatible with Node REPL
  VM-created cross-Realm RegExp.
- `expectNavigation`, `networkidle` frozen and documented per section 2.3 semantics without rewriting to upstream Playwright ideal semantics.

This round excludes: browser command action-time confirmation, root legacy API policy, Chrome extension/CDP provider, clipboard/dev/pageAssets, Browser product settings. They remain tracked by the Browser Use master specification.

## 2. Frozen Runtime Semantics

### 2.1 URL

- browser-client navigation allowlist accepts only `http:`, `https:`, and exact `about:blank`.
- `file:` can participate in multi-backend local target selection but cannot pass directly to `Tab.goto()`.
- Other `about:*`, `javascript:`, `data:`, `file:` must be rejected before backend actions.

Therefore PixCode skills no longer claim `file://` is navigable local targets; `getForUrl(fileUrl)` selection pure functions and `goto(fileUrl)` navigation permissions are two different contracts.

### 2.2 CUA / DOM CUA

| API                                          | Frozen semantics                                                                                    | PixCode implementation requirements                                                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cua.drag({path, keys})`                     | Non-empty paths; move in original point sequences, press at first points and release at last points | Protocols retain complete paths without taking only endpoints and re-interpolating                                                                                               |
| `cua.scroll({x,y,scrollX,scrollY,keypress})` | Mouse first moves to `(x,y)`, then scrolls by delta with `Input.synthesizeScrollGesture`            | Anchors, deltas, and modifiers not lost; Electron `<webview>` guests use equivalent CDP `mouseWheel` transport avoiding Chromium 146 silently not executing synthesized gestures |
| `cua.move({x,y,keys})`                       | Mouse moves carry modifiers                                                                         | Retain keys                                                                                                                                                                      |
| `cua.keypress({keys})`                       | keys denote combinations; keyDown in order, last keys down/up, then release in reverse order        | No longer attach only one bitmask to last keys; delivery rules see "Keyboard Input Delivery" below                                                                               |
| `dom_cua.scroll({node_id?,x,y})`             | With nodes execute delta scroll at node centers; without nodes execute at viewport centers          | No longer downgrade node scroll to `scrollIntoView`                                                                                                                              |

#### Keyboard Input Delivery

CUA/DOM CUA `keypress`, `press`, and locator `press` share one keyboard delivery set. Keys can reach only target-tab web pages,
not PixCode interfaces.

- Whether web pages have keyboard focus does not affect delivery. When Agents open new tabs, focus only through page scripts, or users type in Composer,
  web pages have no focus; keys still enter only web pages then.
- Each keypress first resolves focus frames inside web pages (shared resolution with `type` virtual paste):
  - Focus in cross-process iframes (OOPIF): send `Input.dispatchKeyEvent` through that iframe's own CDP session.
  - Other cases (main frames, same-process iframes): send to guests with Electron `webContents.sendInputEvent`.
- Sending keys through guest main-frame CDP sessions is forbidden. Reason: those sessions deliver by whole-window focus. When web pages lack focus,
  keys land on PixCode interfaces: Escape triggers "stop sessions", Enter and Backspace rewrite Composer drafts.
- Input-capable keys add one character event after keyDown, behaving like real keyboards:
  - Single character keys input that character; Shift plus letters inputs uppercase letters.
  - `Enter` inputs `\r`, thus triggering form implicit submission; `Space` inputs spaces.
  - Combinations with Alt, Control, Meta, and Shift plus non-letter keys, add no characters.
- Arrow keys convert to Electron key names on `sendInputEvent` paths (`Up`/`Down`/`Left`/`Right`).
- On Mac, Cmd+A and other editing shortcuts do not execute editing commands; pages can receive keydown. Shortcuts unhandled by web pages do not trigger
  PixCode menus.
- This rule is implemented only in Desktop main processes. `desktop-continuous` and `web-remote-replayable` take the same
  shared-host BrowserControl link with identical behavior.

Regression case: BU-E2E-028 (`docs/testing/browser-use-coverage-matrix.md`).

IAB dynamic APIs do not expose CUA/DOM CUA `downloadMedia`. Those two helpers in static manifests are
`unsupportedByDefaultIn: ["iab"]` and `documented: false`; IAB cannot fake success with ordinary clicks.

### 2.3 Playwright

- `PlaywrightLocator.downloadMedia()` remains current IAB effective APIs. It resolves hit elements' own or neighboring
  `img/video/source/a[href]` `currentSrc/src/href`, creates temporary `<a download>` in isolated worlds and clicks;
  missing URLs explicitly fail without downgrading to ordinary locator clicks.
- `elementInfo()`, `elementScreenshot()` exist in static API manifests but are `documented: false`. PixCode retains
  runtime helper compatibility while hiding them from effective documentation and executing DOM probes/overlays in isolated worlds.
- `TextMatcher` types and current PixCode Browser guidance both allow `RegExp`. Implementations cannot use current-Realm
  `instanceof RegExp` to judge matchers, or Node REPL VM-created RegExp will be wrongly rejected.
- `waitForLoadState({state:"networkidle"})` and `waitForURL(...,{waitUntil:"networkidle"})` finally enter the same
  backend load-state handler and explicitly report unsupported. PixCode keeps that error without faking network idle.
- `expectNavigation(action)` without URLs first establishes `waitForLoadState`, but if old pages already `load`
  it can complete immediately rather than waiting for 500ms timeouts. PixCode keeps this
  current behavior; strictly waiting for new navigation must pass `url`, and documentation must no longer claim "without URLs can also exclude old page states".

## 3. Domains, State Owners, and Cross-End Boundaries

| Domain               | State owner                                    | This round's role                                                      |
| -------------------- | ---------------------------------------------- | ---------------------------------------------------------------------- |
| Agent Browser facade | `apps/pixcode-cli/packages/core`               | Parameter validation, dynamic object graphs, command mapping           |
| Strict protocols     | `packages/shared/src/browser-use`              | Fully express paths, scroll anchors/deltas, keypress                   |
| IAB execution        | `packages/desktop/src/main/browserView`        | CDP trusted input, isolated worlds, download actions                   |
| Plugin documentation | `apps/pixcode-cli/packages/browser-use-plugin` | URL, RegExp, networkidle, expectNavigation, and effective API guidance |
| shared-host routing  | Existing host/services/main contexts           | Change no `workspaceIdentity`, `remoteSessionId`, `clientMode`         |

Add no runtime for mobile. `desktop-continuous` and `web-remote-replayable` both execute identical browser commands through the same shared-host
BrowserControl link; this round's commands introduce no task stream/snapshot/replay semantics.

## 4. State Combinations and Pruning

| Combination                                    | Classification            | Reason                                                                              |
| ---------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------- |
| IAB + http/https/about:blank                   | accepted                  | Navigation allowlist                                                                |
| IAB + file/other about/javascript/data         | accepted rejection        | Rejected before backend actions                                                     |
| CUA drag 1 point/multiple points + modifiers   | accepted                  | Requires only non-empty paths retaining all points                                  |
| CUA scroll + non-zero anchors/deltas/modifiers | accepted                  | Prevents parameters being silently discarded                                        |
| DOM scroll + node/no-node                      | accepted                  | Use node centers / viewport centers respectively                                    |
| IAB CUA/DOM downloadMedia                      | pruned from API           | IAB dynamically hides                                                               |
| IAB Locator downloadMedia + with/without URL   | accepted                  | With URLs trigger downloads; without URLs explicitly fail                           |
| networkidle                                    | accepted rejection        | Backends explicitly unsupported                                                     |
| expectNavigation + URL                         | accepted                  | URL waiters can prove target navigation                                             |
| expectNavigation + no URL + old pages loaded   | accepted current behavior | Keep section 2.3 semantics without upgrading to upstream Playwright                 |
| desktop/mobile × each input method             | pairwise                  | Both ends reuse the same host executor; retain one context schema/bridge regression |
| macOS/Windows/Linux × each ordinary key        | pairwise                  | OS differences extend only `ControlOrMeta` and representative modifier combinations |

## 5. Acceptance Cases

| Case    | Setup                         | Action                              | Assertions                                                                                                                                     | Evidence                         |
| ------- | ----------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| BCP-142 | Any IAB                       | Navigate various schemes            | Only http/https/about:blank pass; other schemes do not call `loadURL`                                                                          | executor unit                    |
| BCP-143 | CUA tabs                      | drag 3+ path points                 | CDP sends all points in original order, first points pressed and last points released                                                          | core + executor unit             |
| BCP-144 | CUA tabs                      | anchor scroll + modifiers           | mouse moves to anchors; scroll gesture distances and delta directions conform to section 2.2 contracts                                         | core + executor unit             |
| BCP-145 | CUA/DOM CUA                   | key combination                     | Modifiers separately down/up, last keys in correct modifier states                                                                             | core + executor unit             |
| BCP-146 | DOM CUA                       | node/no-node scroll                 | node centers or viewport centers execute delta scroll                                                                                          | executor unit                    |
| BCP-147 | IAB effective manifest        | Read CUA/DOM CUA                    | `downloadMedia` absent from object graphs and effective documentation                                                                          | manifest/facade docs unit        |
| BCP-148 | Locators point to media/links | `downloadMedia()`                   | Isolated worlds create temporary download anchors; missing URLs error                                                                          | locator executor unit            |
| BCP-149 | Playwright helpers            | element info/screenshot             | Helpers hidden from default documentation; DOM logic executes in isolated worlds                                                               | manifest + executor unit         |
| BCP-150 | Browser skills                | `getByRole` name                    | Guidance and `TextMatcher` both allow string/RegExp, cross-Realm RegExp usable                                                                 | plugin contract + runtime unit   |
| BCP-151 | load waits                    | networkidle                         | Explicit unsupported errors                                                                                                                    | executor unit                    |
| BCP-152 | loaded pages                  | `expectNavigation` with/without URL | With URLs wait first then action; without URLs keep section 2.3 loaded-state behavior                                                          | facade unit                      |
| BCP-153 | shared host contexts          | New input commands through bridges  | workspace/clientMode/remoteSession contexts unchanged, strict schemas reject dropped fields/illegal shapes                                     | shared + bridge unit             |
| BCP-154 | Electron `<webview>` guests   | CUA/DOM CUA anchor scroll           | Use real `mouseWheel` input retaining anchors, deltas, modifiers; do not call synthesized gestures silently ineffective in Chromium 146 guests | executor unit + Electron runtime |

## 6. Completion Conditions

- Specifications, current-fact documentation, plugin documentation, API manifests, and coverage matrices use consistent wording.
- Browser command schemas, facades, and Desktop executors have positive/negative automation for new input semantics.
- Do not expose currently unsupported IAB CUA/DOM CUA `downloadMedia`.
- Do not write unsupported `networkidle` or no-URL new-navigation guarantees as implemented.
- `pnpm typecheck`, `pnpm lint`, and related targeted tests pass.
- When real browser/remote/three-platform verification is incomplete, retain verification-pending items in submission notes.

## 7. Implementation and Verification Records

Completed 2026-07-12:

- shared/contracts added complete CUA paths, anchor/delta scroll, DOM scroll, and key-combination commands, keeping
  existing `workspaceIdentity`, `remoteSessionId`, `clientMode` request contexts unchanged.
- Desktop executors use original drag paths, `Input.synthesizeScrollGesture`, and per-key CDP down/up; DOM scroll
  uses node centers or cssVisualViewport centers.
- IAB effective manifests hide CUA/DOM CUA `downloadMedia`; Locator `downloadMedia` changed to isolated-world
  URL extraction + download anchors; Playwright helper DOM logic moved into isolated worlds.
- skill/API/docs unified URL, RegExp, networkidle, and expectNavigation wording.

Automation results:

- Browser targeted: root workspace 7 files 140 cases, Agent core/bootstrap 5 files 47 cases, 187 total passed.
- Root workspace `pnpm typecheck` passed.
- Agent workspace `pnpm typecheck` passed.
- Root workspace `pnpm lint`: 0 errors, retaining pre-existing repository warnings.
- Agent workspace full lint blocked by untouched files' pre-existing `max-lines` baseline errors; this round's contracts/core
  files scoped lint is 0 warnings / 0 errors.

Runtime boundaries:

- Currently running PixCode Dev instances still have user IAB pages attached and were not force-restarted this round to avoid destroying user states; therefore real
  Chromium drag/scroll/download, mobile shared-host, SSH/WSL/Docker, and Windows/Linux modifier behavior remain marked pending E2E.

2026-08-03 scroll compatibility correction:

- Runtime reproduction confirmed Electron 41 / Chromium 146 `<webview>` guests through
  `webContents.debugger.sendCommand("Input.synthesizeScrollGesture")` return success but produce no `wheel` events,
  with neither root pages nor nested containers scrolling; same guests' `Input.dispatchMouseEvent(type:"mouseWheel")` scrolls normally.
- Ordinary Chrome 150 tabs still have normal synthesized gestures, so differences belong to host runtime/target
  compatibility without changing Agent APIs and delta-direction contracts. Desktop IAB input adaptation layers switch to anchored, delta, modifier-carrying
  CDP `mouseWheel` without downgrading to `document.documentElement.scrollTo`, retaining nested scroll containers and page wheel handlers.
