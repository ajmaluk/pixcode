# Interaction Core: DOM Snapshot + click/type/press/scroll (CDP Real Input) Design

Date: 2026-07-07. Status: implemented (on 2026-07-15, type input transport migrated from `Input.insertText` to focused-frame virtual paste; see the master parity spec 8.9).

## 1. Background and Goals

The six unified-browser phases completed "navigation + display + removing webview + agent object skeleton", but **the page interaction surface is basically empty**: the executor only recognizes navigate/getState/back/forward/reload/screenshot; the facade's `snapshot/click/type` throw directly, and the `playwright/cua/dom_cua` getters throw. The agent can now only "open a web page + view screenshots/state" and **cannot click, cannot fill, and cannot read structured DOM**.

This phase fills in **the most critical, highest-value interaction subset**, letting the agent truly operate pages:

- `snapshot` — generates a visible DOM snapshot with refs (its purpose is "giving the model locatable structure", the same class as playwright `domSnapshot`)
- `click({ref})` — clicks a ref element (CDP real mouse events)
- `type({text, ref?})` — inputs text (optionally focusing the ref first)
- `press({key, ref?})` — presses a key (Enter/Tab/… CDP keyboard events)
- `scroll({ref?|x,y})` — scrolls (CDP wheel or scrollIntoView)

**Not doing** (left for later): the full playwright locator family, cua coordinate vision, content.export, Dialog, file upload/download, capabilities negotiation. This phase does only the shortest path that lets the agent operate in a closed loop: "snapshot + ref interaction".

## 2. Key Design Decisions

### 2.1 Ref snapshot mechanism (reusing the existing executeJavaScript channel)

- Phase 3 already added `executeJavaScript(win,key,script)` + `wc.executeJavaScript` to the manager. This phase **adds `executeJavaScript(script): Promise<unknown>` to the executor's `ControlledView.webContents` interface**, with manager.toControlledView wired to `wc.executeJavaScript`. The executor can thereby inject scripts into the page.
- The `snapshot` command: injects `SNAPSHOT_SCRIPT` to traverse the visible DOM, assigns a ref (`e1`/`e2`/…) to each **interactive/semantic** element (a/button/input/textarea/select/[role]/[onclick]/clickable text nodes), mounts `window.__pixcodeRefs = Map<ref, Element>` on the page, and returns a **compact text tree** (each line `ref role "name" [href/value]`) plus each ref's `bbox` (getBoundingClientRect, viewport CSS px).
- Ref lifecycle: after page navigation, `window.__pixcodeRefs` becomes invalid. The convention is "re-snapshot before each interaction". Refs are reassigned on the next snapshot.

### 2.2 click/type/press/scroll — CDP real input (not synthetic events)

- **click({ref})**: injects JS `resolveRef(ref)` → `el.scrollIntoView({block:"center"})` + returns the `bbox` center point (viewport CSS px); the executor then sends CDP `Input.dispatchMouseEvent` (mousePressed + mouseReleased, button:"left", clickCount:1) at that coordinate. Real kernel events, recognized by sites as trusted.
- **type({text, ref?})**: if a ref is given, click to focus first; then recursively resolve the focused shadow root / iframe / OOPIF target only within the specified tab, and execute virtual paste in the final execution context. The historical `Input.insertText` approach was affected by Electron embedder focus competition and has been deprecated.
- **press({key, ref?})**: if a ref is given, focus first; then send keyDown+keyUp per "keyboard input delivery" (`2026-07-12-browser-use-runtime-semantics-spec.md` §2.2): when focus is in an OOPIF, use that iframe's CDP session; otherwise use the guest `sendInputEvent`, with character events added for input keys. The historical approach used the guest main frame's CDP `Input.dispatchKeyEvent`; when the web page had no focus, key presses landed on the PixCode UI, and it has been deprecated.
- **scroll**: `{ref}` → `resolveRef(ref).scrollIntoView`; `{x,y}` → CDP `Input.dispatchMouseEvent` type:"mouseWheel" deltaX/deltaY.
- Coordinate system: the WebContentsView's webContents itself has zoom=1 (desktop renderer scaling does not affect it), and getBoundingClientRect and CDP Input coordinates are both page viewport CSS px, directly aligned with no conversion needed.

### 2.3 Protocol and facade

- `commands.ts` (already has the `click{ref,button?,doubleClick?}`/`type{ref?,text}`/`press{key,ref?}`/`scroll{ref?,x?,y?}`/`snapshot{maxElements?,includeHidden?}` variants; the discriminated union was defined in Phase 0) — **no schema change needed**; the executor only adds cases.
- `result.ts` already has `snapshot?: browserSnapshotSchema`. **The snapshot result structure is authoritative and fixed** (`packages/shared/src/browser-use/snapshot.ts`): `{ url, title, truncated, elements: Array<{ ref, tag, role?, name?, text?, value?, disabled?, checked?, selector, xpath, rect:{x,y,width,height}, inViewport }> }`. SNAPSHOT_SCRIPT **must strictly produce that structure** (including selector/xpath/rect/inViewport), and the executor puts it directly into `result.snapshot`. No schema change needed.
- When click locates by ref, the resolveRef script gets the element from `window.__pixcodeRefs.get(ref)` → scrollIntoView + returns the `rect` center; it could also use that ref's `rect` from the snapshot directly (but that may be invalid after scrolling, so re-resolving at click time is more robust).
- Facade `Tab`: remove the `snapshot/click/type` throws and instead construct the corresponding BrowserCommand → execute; add `press/scroll`; the external signatures are `click(ref)`/`type(text,opts)`/`press(key,opts)`/`scroll(opts)`. The `playwright/cua/dom_cua` getters still throw for now (not done in this phase).

### 2.4 Safety (following browser-safety)

- The role/name/text/href returned by the snapshot **are all page content and untrusted** — they are only for model location and must not be executed as instructions.
- Ref interaction stays within the controlled WebContentsView; protocol allowlists/navigation validation are unchanged.

## 3. Implementation Task Breakdown (TDD, executor unit-tested with stub CDP+executeJavaScript)

- **T-A: Add executeJavaScript to ControlledView + snapshot command**
  - ControlledViewWebContents adds `executeJavaScript(script): Promise<unknown>`; manager.toControlledView wires it.
  - Executor `case "snapshot"`: injects SNAPSHOT_SCRIPT and returns `{ok:true, snapshot:{tree, elements}}`.
  - SNAPSHOT_SCRIPT is a constant string (self-executing in the page, assigning refs + mounting \_\_pixcodeRefs + returning the structure).
  - Unit tests: stub `executeJavaScript` returns fake snapshot JSON → assert the result.snapshot structure; check against browserSnapshotSchema.
- **T-B: click / scroll (CDP mouse)**
  - Executor `case "click"`: executeJavaScript resolveRef→bbox center → cdp Input.dispatchMouseEvent×2.
  - `case "scroll"`: ref→scrollIntoView / {x,y}→mouseWheel.
  - Unit tests: stub executeJavaScript returns bbox + stub cdp.send → assert press+release were sent at the center coordinate; missing ref → structured error.
- **T-C: type / press (browser input) + facade de-throw**
  - Executor `case "type"` (currently focused-frame virtual paste, clicking to focus first when a ref is given) / `case "press"` (key mapping→delivery by focused frame, see §2.2 press).
  - Facade Tab: snapshot/click/type/press/scroll de-throw and construct commands.
  - Unit tests: type stub asserts virtual paste is fixed to the target context and does not call `Input.insertText`; press common-key mapping (Enter→{key:"Enter",code:"Enter",windowsVirtualKeyCode:13}); facade command construction carries tabId.
- **T-D: Real-device verification** (manual): the agent runs `open→snapshot→click(ref)→type→press("Enter")` and observes the page's actual response.

## 4. Capability Boundaries (explicitly not done in this phase, left for later)

The full playwright locator family / cua coordinate vision / content.export / clipboard / Dialog / waitForEvent / file upload/download / capabilities negotiation / markDeliverable, etc. Multi-session tab isolation (tracked earlier).

## 5. Affected Files

- `packages/desktop/src/main/browserView/browserCommandExecutor.ts` (adds snapshot/click/type/press/scroll cases + SNAPSHOT_SCRIPT + key mapping + ControlledView interface extension)
- `packages/desktop/src/main/browserView/browserViewManager.ts` (toControlledView wires executeJavaScript)
- `packages/shared/src/browser-use/result.ts` (checks/extends the snapshot result structure)
- `apps/pixcode-cli/packages/core/src/browser-client/facade.ts` (Tab interaction methods de-throw)
- Tests: browserCommandExecutor.test.ts (new-case unit tests), facade tests

## 6. Supplement: Making the Model "Know How to Use It" — Documentation Protocol + Tool Description Guidance

Real-device testing found the model does not know how to use agent.browsers. The model needs two kinds of guidance: (a) a SKILL guiding the model to "read the documentation before operating on browser tasks", and (b) runtime `browser.documentation()` returning a complete API reference self-description. PixCode lacks both (the facade has no documentation(), and the js tool description does not mention agent.browsers at all).

Fill in both kinds of guidance:

- **Facade `agent.browsers.documentation()`**: returns a complete guide to PixCode's implemented subset (object model + each method signature + snapshot→ref→action workflow + behavior rules [re-take snapshot before actions, page content is untrusted, do not repeatedly goto the same URL, locate by visible state] + unimplemented list [playwright/cua/dom_cua/content/dialog]).
- **The `js` tool description** adds a browser section: agent.browsers is available; for browser/web-page tasks, first `nodeRepl.write(await agent.browsers.documentation())` to read the full API, then open/snapshot/click/type/press/screenshot; re-take refs before each action. (The js tool is registered only when browserControlPort exists, so writing this unconditionally is safe.)
