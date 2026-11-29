# Browser Use Complete Behavior Specification

> Status: target specification; behavior and responsibility isomorphism govern, using clean-room implementation.
> Scope: Browser Use backend, object graph, selection, lifecycle, Playwright facade, security, and response meta contracts.
> Priority: first ensure effects and boundaries are correct, then replace/extend backend implementations; faking "available" capabilities is forbidden.
> Implementation record: 2026-07-10 completed Slice A; Slice B IAB scope/generation/lifecycle/response meta and Slice C member-level capability manifest implemented. Chrome extension/CDP producers currently retain only registration ports and are not included in this delivery round.
> DOM-first increment: 2026-07-10 completed default prompt/example echo, screenshot guidance lookup, IAB bounded semantic DOM, and corresponding contract tests; common `Tab.playwright` object graphs and IAB clean-room executors entered Slice C, cross-origin frame/shadow DOM still needs real-page E2E closure.
> IAB behavior closure: from 2026-07-10, "complete method names" no longer counts as Playwright behavior completion. This round uses the same
> Playwright injected runtime to drive snapshot and locator, CDP `Input` to drive trusted click/type/press,
> and treats `BrowserUser`, `Tabs.finalize({ keep })`, real tab identity, URL desensitization, and backend cancel
> as IAB completion thresholds. Chrome extension and independent CDP providers continue retaining only interfaces, not counted in this round.
> 2026-07-12 semantic closure: URL, CUA/DOM CUA, Locator media download, undocumented helper, regex guidance,
> `networkidle`, and `expectNavigation` re-frozen per dynamic effective surfaces; for details see
> `2026-07-12-browser-use-runtime-semantics-spec.md`.
> 2026-07-14 pointer action closure: `click` / `dblclick` / `setChecked` no longer depend on single
> `checkElementStates()` probes. Implementation must complete selector target identity,
> visible/enabled, scrolling, continuous bounding rect stability, frame-chain top-level coordinate conversion, per-layer hit-target
> checks, and CDP trusted input in that order; missing or malformed CDP payloads must return as structured execution errors.

## 1. Product Goals

PixCode Browser Use should ultimately let the same browser-use skill/browser-client work on these three backend classes:

- `iab`: PixCode in-app browser.
- `extension`: PixCode's own Chrome extension + native host, controlling user Chrome.
- `cdp`: independent CDP backend gated by feature/security.

Playwright is the unified `Tab.playwright` facade above the three backend classes, not a backend. Model selection of `agent.browsers`, object graphs, errors, capabilities, security confirmation, tab lifecycles, and response meta are uniformly frozen by this specification, consistent across the three backend classes.

## 2. Confirmed Boundary Decisions

| Decision              | Conclusion                                                                                                                      | Reason                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------- |
| backend enum          | `iab                                                                                                                            | extension                                                                                      | cdp`           | Three backend classes share the same observable contract |
| Playwright            | Tab API layer                                                                                                                   | Avoid mistakenly building a fourth backend                                                     |
| Chrome assets         | PixCode clean-room self-developed                                                                                               | Does not depend on any third-party private plugins or binaries                                 |
| IAB transport         | Retain PixCode Protocol adapters                                                                                                | Compatible with local/remote shared-host architecture                                          |
| browser identity      | descriptor runtime id, not replaced by type                                                                                     | Supports multiple Chrome profiles/windows/peers                                                |
| workspace identity    | `workspaceIdentity?.trim()                                                                                                      |                                                                                                | workspacePath` | Follows isolation semantics                              |
| client mode           | Required on every request                                                                                                       | Retains desktop continuous / web replayable boundaries                                         |
| API support           | capability/API manifest dynamically trims                                                                                       | Does not expose fake methods certain to throw                                                  |
| Low-level results     | protocol retains structured results                                                                                             | facades then direct-return/throw                                                               |
| Security              | command/action-time policy independent of js gates                                                                              | Prevents unlimited side effects after one approval                                             |
| Page observation      | Ordinary navigation/reading/interaction defaults to visible semantic DOM                                                        | DOM is cheaper than images and provides stable location basis                                  |
| Model screenshots     | Send only when users explicitly require visual results, layout/rendering judgments, or DOM cannot represent targets             | Forbids "screenshot incidentally after opening pages" and snapshot+screenshot dual observation |
| Documentation loading | screenshot guidance is on-demand lookup, not entering default complete APIs                                                     | Avoids generic prompts repeatedly reinforcing `emitImage(screenshot())`                        |
| response meta         | Does not automatically generate client preview screenshots; model screenshots still explicitly obtained through visual branches | Product explicitly chooses: avoids ordinary navigation generating large screenshot metadata    |
| Implementation source | clean-room self-developed, copying no third-party private source                                                                | Compliance and maintainability                                                                 |

## 3. Target Layering

```text
Node REPL runtime (generic, decoupled from browser-use plugin)
  └─ plugin browser-client bootstrap
      ├─ BackendDiscovery
      ├─ BrowserRegistry / selection
      ├─ API manifest interpreter
      ├─ Documentation composer
      ├─ SecurityPolicy / confirmation
      ├─ ResponseMeta collector
      └─ Browser → Tabs → Tab common APIs
          ├─ playwright
          ├─ cua
          ├─ dom_cua
          ├─ content
          ├─ clipboard
          └─ dev/capabilities

Backend providers
  ├─ IabBackendConnection
  │   └─ PixCode Protocol → shared host → desktop main → webview guest/CDP
  ├─ ExtensionBackendConnection
  │   └─ native pipe → PixCode native host → Chrome extension
  └─ CdpBackendConnection
      └─ native pipe/direct gated host → CDP targets

Official plugins
  ├─ browser: shared client/API/docs + IAB-oriented entry
  └─ chrome: same shared client/API/docs + extension host/install/diagnostics
```

## 4. Backend-Neutral Contracts

### 4.1 Descriptor

```ts
type BrowserBackendType = "iab" | "extension" | "cdp";

interface BrowserCapabilityDescriptor {
  id: string;
  description: string;
}

interface BrowserBackendDescriptor {
  id: string;
  generation: number;
  type: BrowserBackendType;
  name: string;
  capabilities: {
    browser?: BrowserCapabilityDescriptor[];
    tab?: BrowserCapabilityDescriptor[];
  };
  apiSupportOverrides?: Record<string, boolean>;
  metadata?: Record<string, string>;
}
```

Constraints:

- `id` is runtime connection identities; multiple same-type backends can coexist.
- `type` indicates only backend families.
- `list()` returns only truly reachable backends completing handshakes; facades must not fake available.
- metadata contains no secrets; Chrome may contain non-sensitive identifiers needed for profile/instance/window selection.

### 4.2 Session context

```ts
interface BrowserSessionContext {
  requestId: string;
  browserId: string;
  browserGeneration: number;
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  sessionId: string;
  turnId?: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  sessionContext: "live" | "cached";
}
```

Constraints:

- requestId is unchanged end-to-end from browser-client to backend.
- requestId is correlation keys for in-process request lifecycles, not overwritable latest-value states. As long as the same
  host bridge or main manager still has running entries for that ID, any duplicate requests in the same scope or cross-scope must
  fail before backend dispatch with `duplicate_request_id`, `sideEffect: "none"`; random UUIDs only generate,
  and cannot replace mechanical uniqueness validation at state-owner boundaries.
- pending/running entries' timeout, transport failure, result, and `finally` cleanup must compare-and-delete:
  delete only when Maps currently still point to the same entries captured by closures; late cleanup from old requests must not delete later-registered states.
- workspaceKey is only for identity/isolation; file and command cwd use workspacePath.
- remote workspaces must carry workspaceIdentity and remoteSessionId.
- AbortSignal/timeout must cancel not-yet-started requests and terminate backend actions as much as possible; if actions may already have occurred, errors must explicitly state "uncertain whether side effects occurred".
- stale connections/generations cannot receive new requests.

### 4.3 Port

```ts
interface BrowserBackendPort {
  list(context: BrowserDiscoveryContext): Promise<BrowserBackendDescriptor[]>;
  execute(input: {
    context: BrowserSessionContext;
    command: BrowserCommand;
    signal?: AbortSignal;
  }): Promise<BrowserCommandResult>;
  turnEnded?(context: BrowserSessionContext): Promise<void>;
  closeSession?(context: BrowserSessionContext): Promise<void>;
}
```

First slices register only IAB adapters, but protocols, facades, and registries must no longer depend on single IAB constants.

### 4.4 IAB Scope and Generation Freeze

IAB visibility, default tabs, active tabs, pending requests, and cleanup isolate by these scopes:

```text
(browserId, browserGeneration, windowId, workspaceKey, remoteSessionId?, sessionId, clientMode)
```

- `tabId` is main-assigned opaque runtime ids, no longer using `sessionId` or renderer pane ids to impersonate tab identity.
- renderer attach must hit main-registered tabs belonging to the same `windowId` with unexpired generations; closed/stale/cross-window attach is always rejected.
- After descriptor generations change, old Browser/Tab objects must fail without automatically drifting to new connections.
- `BrowserViewReady` is the sole authority for renderer creating or restoring logical shells and replayable
  create/ready requests: can be resent when guests have not attached; `BrowserViewAttachGuest` is ready acks.
  `visibility=show` is not ready aliases and has no creation or restoration authority.
- `list/get/selected` can observe only current-scope tabs.
- human IAB tabs belong by `windowId/workspaceKey/sessionId` from renderer attach; only owner sessions can discover and claim through
  `BrowserUser.openTabs()`, empty URLs and exact `about:blank` do not enter user tab results. Releasing control retains
  original session ownership without publishing to other conversations. Complete boundaries see
  `docs/browser-use/2026-07-14-browser-tab-conversation-isolation-spec.md`.

### 4.5 IAB Lifecycle Freeze

- `tabs.new()` must allocate tabIds through backends, request renderer guest creation, and return after waiting for ready acks.
- When `BrowserViewReady` arrives, renderers must idempotently create or restore corresponding
  `browser-use` logical shells by event-carried identities
  `(workspaceKey, remoteSessionId?, sessionId, browserId, browserGeneration, tabId)`, without using active workspaces / active sessions at event
  arrival moments to backfill ownership. If origin sessions remain current scopes, activate tabs
  and expand right sidebars so users see IAB in use; if users have switched to other sessions/workspaces, only create in background and
  mount `<webview>` so `dom-ready` produces ready acks, without preempting current right sidebars, restoring display after switching back to origin sessions.
  Panel content mounting still cannot depend only on visible states, otherwise background ready times out from not receiving attach acks.
- `visibility=show` is only selection signals for existing logical shells. Renderers can activate only shells whose above scope, generation, and
  `tabId` fully match; on misses must ignore without creating, restoring, or mounting shells. `visibility=hide` can likewise only
  hide currently active shells in the same scope/generation. inactive guest attach must not replay scope visibility as
  that tab's show; scope visibility and tab active are two independent states.
- Ordered boundaries for create/selection freeze as:

  ```text
  main creates logical tabs
      |
      v
  BrowserViewReady(scope + generation + tabId)  -- replayable until attach acks
      |
      v
  renderer idempotently creates/restores shells + mounts webviews
      |
      v
  BrowserViewAttachGuest                         -- ready acks
      |
      v
  visibility=show/hide                           -- only selects/hides existing shells
      |
      v
  close                                           -- terminal
      |
      +--> delayed visibility must be ignored, shell rebuilding forbidden
  ```

  The same sender must deliver Ready first, then first visibility; even if renderers receive both within the same React batch,
  they must update lifecycle state in reception order without depending on refs refreshed only in previous renders. When renderer state is lost or needs
  recovery, producers must replay Ready first, then visibility, forbidding shell recovery by visibility alone. Old
  `browserGeneration`, different `remoteSessionId`, or already-closed tabs' visibility is always ignored.

- PixCode here adopts product semantics "browser use visible to its owning conversations"; visibility capability controls only existing
  logical shells' show/hide without logical shell recovery.
- `close()` marks tabs closed, detaches CDP, cancels waiters, and notifies only owner windows; late attach must not revive tabs.
- `finalize()` marks tabs deliverable; IAB pages remain visible while sessions persist.
- `turnEnded()` cancels that turn's unfinished requests/waiters; dispatched actions return under uncertain side-effect semantics.
  PixCode IAB adopts in-process default persistence semantics: all agent-created active/handoff tabs remain visible and controllable, and cannot automatically close because
  models omitted finalize, handoffs already exist, or turns succeeded/failed. Explicit deliverable and claimed user tabs
  release to users at turn end while remaining visible.
- `tabs.finalize({ keep })` applies `handoff`/`deliverable` states only to tabs listed in `keep`; unlisted tabs
  retain original lifecycles, and omission has no closing semantics. Only explicit model `tab.close()` or manual user closing closes single tabs.
- `closeSession()` cancels that scope's pending requests, cleans session-level configurations, and releases still-alive IAB tabs to
  original sessions' user-tab sets without closing webviews or allowing other sessions to enumerate or claim. Process lifecycles see
  `docs/browser-use/2026-07-12-browser-tab-process-lifetime-spec.md`, conversation isolation see
  `docs/browser-use/2026-07-14-browser-tab-conversation-isolation-spec.md`.
- window close additionally executes window-scope cleanup, avoiding main singleton residual owners/guests.
- host bridges and main managers must both cover same-scope and cross-scope concurrent duplicate requestId regression; assert duplicate requests
  do not dispatch, and original requests' result/cancel/turn/session cleanup associations remain unchanged.
- renderer lifecycle tests must take real hook subscriptions and cover adjacent events: same-batch `Ready(A) → Ready(B) →
visibility(B)` retains two shells and activates B; `close(B) → delayed visibility(B)` must not rebuild B; old generations
  and different remote sessions' visibility must not change current active tabs. main tests must cover
  `attachGuest({ active: false })` producing no show events.

## 5. Discovery and Selection

BrowserRegistry refreshes whenever needed or updates descriptors by TTL/peer events. Selection rules freeze as:

### 5.1 `get(idOrType)`

- Prefer exact ids.
- On misses, use type aliases.
- With multiple same-type instances, use preferred instance rules; otherwise stably select first items.
- No matches throw `BrowserBackendUnavailableError`, listing currently available descriptors without silently downgrading to other backends.

### 5.2 `getDefault()`

1. IAB.
2. preferred extension instance/window.
3. Any extension.
4. Remaining first backend.
5. Empty lists throw unavailable.

### 5.3 `getForUrl(url)`

- Single backends return directly.
- local/file targets prefer IAB.
- Use existing IAB/extension tabs for exact → origin+pathname → hostname → hostname hierarchy matching.
- Multiple candidates prefer IAB, then preferred extension.
- fallback: IAB → extension → remaining.
- With only one backend, take fast paths returning directly; with multiple backends, URL parse failures explicitly error without sending original strings to arbitrary backends.
- `file:` belongs only to selection hints: it can make multi-backend selection choose IAB, but `Tab.goto()` still allows only http/https/about:blank.

All selection rules must have pure-function unit tests covering multiple same-type backends, peer disappearance, and preferred instance changes.

## 6. Browser-Client and Plugin Boundaries

Final states:

- Node REPL is generic runtimes and does not disappear because browser-use plugins are disabled.
- browser/chrome plugins carry browser-client, API manifest, and docs manifest from the same build artifacts.
- skills explicitly import and execute setup once in fresh kernels; repeated setup is idempotent.
- PixCode may retain internal automatic bootstrap as migration compatibility, but model documentation and stable contracts follow plugin assets; after migration periods end, remove core private facade implementations.
- plugin disable removes only corresponding skill/client/backend product entries without breaking generic Node REPL.
- official asset staging's SEA/Desktop/remote/prebuild four chains must include `scripts` and necessary platform assets.

## 7. API Manifest and Object Graph

Clean-room definitions covering complete observable signatures' manifests are needed. Runtimes must:

1. Build base support sets by backend `unsupportedByDefaultIn`.
2. Merge backend overrides, capabilities, and product feature gates.
3. Hide unsupported members from object graphs.
4. Generate current backends' effective API documentation.
5. Conditionally assemble security, upload, Chrome, IAB, and capability guidance.
6. Automatically test manifest, facade, docs, and backend command mapping for drift.

This round's manifest uses member-level structures, each item containing at least `name/kind/signature`, optionally `command`, `unsupportedByDefaultIn`, and `requiresCapabilities`. Interpreter merge order freezes as:

1. `unsupportedByDefaultIn` establishes backend family baselines.
2. `requiresCapabilities` validates descriptors' browser/tab capability ids.
3. `apiSupportOverrides["Object.member"]` performs connection-level final overrides.
4. Unsupported members hide simultaneously from runtime proxies, `in` results, and effective documentation.

Manifests no longer declare fixed backend availability, nor allow documentation listing methods runtime object graphs have hidden.

Required object families:

- Browsers/Browser/BrowserUser/Tabs/Tab.

## 8. Locator Pointer Action Frozen Semantics

`click`, `dblclick`, and state-switching `setChecked` share this pointer-target pipeline:

1. Strictly parse selectors in Playwright isolated worlds; zero matches enter routine waits, multiple matches immediately strict
   violations without automatic disambiguation by `first()` / `last()` / `nth()`.
2. Non-`force` operations check `visible` and `enabled`; `force` skips only those two actionability states and final
   receives-events rejection without skipping selector uniqueness, clickable rectangles, frame identity, or trusted input.
3. After scrolling by candidate scroll alignments, observe at least two consecutive animation frames; enter clicks only when bounding rects are completely
   identical. When elements detach, reparse to different nodes, or execution contexts are destroyed, reparse
   until routine timeouts.
4. Targets must carry actual CDP target/session/frame identities. Local coordinates in child frames map layer by layer to top levels,
   each iframe owner performing hit-target checks; within the same frame continue using Playwright injected
   `expectHitTarget`. OOPIF must not rely only on accumulated `getBoundingClientRect()` offsets.
5. Final actions produce trusted input only through CDP `Input.dispatchMouseEvent`; target/context invalidation before/after clicks
   must return structured errors with explicit recovery guidance without faking success.
6. Successful `Runtime.evaluate` / `DOM.*` responses must pass runtime payload validation. Returns missing `result.value`,
   `count`, coordinates, or frame owners belong to backend execution errors and must not downgrade to locator misses.

Acceptance must include real Electron/CDP pages, not only mock `Runtime.evaluate`: ordinary links/buttons, heading-embedded
links, continuous animation, overlays, same-origin iframes, OOPIF, navigation/context-destroyed races, empty payloads, and
malformed payloads are all required test states.

- Playwright API, Locator, FrameLocator, Download, FileChooser.
- CUA/DOM_CUA.
- Content, Clipboard, Dev logs, Dialog.
- Browser/tab capability collections and documentation.

## 8. Playwright Facade

### 8.1 Semantics

- This is restricted Playwright-like APIs without exposing arbitrary Playwright BrowserContext/process.
- wait APIs belong to `tab.playwright`, not `Tab` root objects; fixed waits' exact signatures are
  `waitForTimeout(timeoutMs: number): Promise<void>`, therefore adding
  `tab.waitForTimeout(...)` compatibility aliases on `Tab` root objects is forbidden.
- `waitForTimeout` accepts non-negative integers, first validates target tabs still belong to current scopes, then executes cancellable fixed waits;
  transport command budgets are `timeoutMs + 2000ms`. Fixed sleeps are only for scenarios without more specific page states to wait for,
  ordinary flows still prefer fresh snapshots or later targeted wait APIs.
- locator construction is pure descriptions; backend commands dispatch only when actions/queries are called.
- Latest relevant `domSnapshot()` is the sole source of truth for locator construction and failure recovery. Labels,
  accessible names, placeholders, text, attributes, or selectors not appearing in snapshots must not be guessed, nor may guessed locators serve as page probes.
- Before click/fill/press/select/check, if selectors themselves cannot prove uniqueness, must first `count()`; when `count() === 0`,
  must not continue waiting or executing that locator, must re-snapshot and rebuild from new facts; when greater than 1, must tighten scopes
  without masking ambiguity with `first()/last()/nth()`.
- After locator timeouts, strict-mode, or selector parse failures, retrying locators unchanged is forbidden; first obtain fresh snapshots,
  then use more stable role/name, `data-*`, `href`, or scoped selectors.
- Ordinary Playwright operation timeouts freeze as: default 3000ms, explicit timeouts also at most
  3000ms; download events are exceptions, still default 3000ms, maximum 120000ms. `waitForTimeout()` is user-explicitly requested
  fixed waits unaffected by ordinary operation timeout ceilings.
- locator strictness, frame scope, timeout, load state, download/file chooser, and navigation wait have unified semantics.
- `evaluate` executes passed scripts in page contexts; callers are responsible for controlling script scope and validating expected results.
- locator/action errors must carry actionable information without leaking backend internal secrets; when clients add operation contexts, they must not
  repeatedly concatenate original error messages/stacks into final errors.

### 8.2 Backend Adapters

- IAB: implement DOM snapshot, Runtime, DOM/Accessibility/Input/Page combinations based on webview guest CDP.
- extension: forward the same controlled CDP/DOM command contracts through `chrome.debugger`.
- cdp: directly execute allowlisted CDP commands.
- Do not impersonate complete Playwright locators with IAB DOM snapshot simplified ref APIs.

### 8.3 Current Playwright Delivery Boundaries

IAB this round delivered these **method-name object graphs** per frozen static interfaces:

- `PlaywrightAPI` 16 members: DOM snapshot, coordinate element information/annotated screenshots, page-script evaluate, navigation/load/URL/fixed waits, download/filechooser events, and locator/frame locator builders.
- `PlaywrightLocator` 32 members: builder/filter/collections, strict actions, reads, states, select/check, evaluate, and media download.
- `PlaywrightFrameLocator` 7 builder members, `PlaywrightDownload.path()`, `PlaywrightFileChooser.isMultiple()/setFiles()`.

locator builders only compose selectors, terminal operations dispatch across protocols; IAB
`waitForEvent("filechooser")` and `setFiles` retain explicit unsupported behavior; downloads generate tab-scope-constrained download objects through guest
sessions' `will-download` lifecycles.

2026-07-10 deep audits confirmed: this proves only **interface sets and partial client-side contracts**, not "complete common
object graphs behaviorally aligned". Current executors remain in-page clean-room selector/runtimes, not CDP DOM/Accessibility/Input/Page combinations required by this specification's 8.2,
with at least these unclosed items:

- locator click/press/fill/check/select use synthetic DOM events/property mutations without trusted input or complete actionability.
- role/accessible name is hand-written subsets; does not penetrate shadow DOM, can access only same-origin iframes.
- Current IAB explicitly rejects `networkidle`. `expectNavigation` without URLs allows old pages' completed loads
  to satisfy immediately; only with URLs does it prove navigation by target URL + waitUntil. Do not miswrite current IAB behavior as upstream Playwright guarantees.
- `evaluate` directly executes passed scripts in page contexts; root `Tab.evaluate` and Playwright evaluate both belong to page-script-executable capabilities.
- root `screenshot({ref})` accepts refs but executors ignore them; this is not implemented capability.

Therefore cross-origin iframes, shadow DOM, AX, trusted input, actionability, navigation waits, page-script execution, and real
downloads must all pass contract/E2E validation; before those cases pass, only "complete Playwright method-name sets" can be claimed.

### 8.4 DOM-First Observation and Screenshot Fallback

Observation strategies freeze by "cheapest evidence answering next questions":

1. Ordinary opening, navigation, reading, searching, form location, and state confirmation: locator flows first return
   `playwright.domSnapshot()`; only ref/dom_cua compatibility flows first return `snapshot()`. Page opening itself is not screenshot reasons.
2. REPL examples must make observation results final expressions (defaults e.g. `await tab.playwright.domSnapshot()`; compatibility ref paths can use `await tab.snapshot()`), or explicitly `nodeRepl.write(...)`. Assigning results only to local variables does not count as models having observed.
3. By default forbid simultaneously calling DOM observation (`playwright.domSnapshot()` or compatibility `snapshot()`) and
   `screenshot()` in the same observation unit; if DOM already suffices to answer questions, do not repeatedly confirm with screenshots.
4. Only three situations enter model image blocks: users explicitly require screenshots/visual checks; layout, style, pixel, or image-content judgments are needed; DOM snapshots cannot represent canvas, self-drawn controls, and other targets needing visual-coordinate fallback.
5. Screenshot option tutorials do not enter default documentation, looked up by name only when above visual branches are satisfied; but
   output contracts "screenshot results must enter image blocks" must remain in default tool explanations and API semantics. Once models decide
   to call `screenshot()`, they must use
   `nodeRepl.emitImage(await tab.screenshot())` in the same JS cell, forbidding `screenshot()` as final expressions or feeding
   `Uint8Array` directly back to models.
6. IAB compatibility interface `snapshot()`, while retaining actionable `elements/ref`, must also return bounded visible semantic DOM nodes,
   covering at least headings, paragraphs, lists, landmarks, tables, image alt, and stable location attributes. It does not replace section 8.5's
   Playwright AI/ARIA string contracts.
7. `dom_cua.get_visible_dom()` reuses the same rich DOM observation, not merely DOM-like names with results still only interactive elements.
8. PixCode does not automatically capture client preview screenshots after navigation/clicks. Ordinary browser command response meta carries only markers, backend, browserId, tab/open-tab, sessionEnded, and desensitized URLs; screenshots can be explicitly called by models only in visual branches. `tab.screenshot()` produces only internal PNG bytes; model calls must be written as `nodeRepl.emitImage(await tab.screenshot())`, only that path becomes model image blocks.
9. Images produced by `nodeRepl.emitImage(...)`, besides entering provider-visible image blocks, must enter tool cards through bounded
   `ToolResult.display` image metadata. UI directly renders images in both real-time `desktop-continuous` events and
   `web-remote-replayable` snapshot/replay, no longer displaying only
   `[Attached image/*: MCP image]`; that placeholder is only for model text projections, and tool cards must hide it when obtaining real images.
   display image payloads must limit single images, totals, and counts without bypassing tool result budgets into unbounded protocol messages; relay/main
   still only passes through without saving or interpreting image business states.
10. Browser screenshots produced by `nodeRepl.emitImage(...)` must be constrained by 200 KiB
    base64 single-image budgets before MCP bridges enter models: keep original images when within budgets; when over budgets, reuse unified `ImageProcessorPort`, generating visible image blocks by 2000 longest edges,
    153600 B decoded binary, and 204800 B base64 budgets. Only on compression failure save original images as
    artifacts and return text references, forbidding expanding `Uint8Array` into numeric JSON or directly losing
    browser-use visual observation due to generic MCP thresholds.
11. When models explicitly call `tab.screenshot()` and return screenshots through `nodeRepl.emitImage(...)` per item 5,
    tool results must simultaneously include image blocks and absolute file-path text for original screenshot artifacts. Path text must be
    independent provider-visible text blocks, letting models without multimodal support still pass those paths to image-recognition MCP;
    files at paths retain original PNG bytes returned by browser backends, unaffected by item 10 model-visible image compression strategies.
    Screenshot sources must be explicitly marked in Node REPL results; ordinary `nodeRepl.emitImage(...)` must not additionally land on disk for this.
    Screenshot failures generate no empty files or fake paths. Turn-end automatic screenshots belong to UI display links, do not enter model conversations,
    do not count toward tokens, and do not generate this item's artifact path text.

Explicit screenshot and turn-end display boundaries solidify as follows:

```text
Model js cell
  -> tab.screenshot()
  -> Browser backend returns original PNG
  -> nodeRepl.emitImage(PNG)
  -> Node REPL marks corresponding image index
  -> core artifact store saves original PNG
  -> Model tool results: [absolute path text] + [bounded image block]

turn ended
  -> Automatic screenshot
  -> UI display only
  -X-> Node REPL / MCP model content / artifact path text
```

This boundary comes from 2026-07-10 trajectory regression: models simultaneously called `snapshot()` and `screenshot()` in "visit baidu.com", but snapshots were only assigned without echo, final tool results were `(no output)` + image, causing models to depend only on screenshots. That behavior classifies as `bug-candidate`, target behavior classifies as `accepted`.

Post-implementation same-prompt runtime re-verification produced only `navigate + snapshot`, without `screenshot`/`emitImage`, final provider request image block count 0. Baidu snapshots returned 30 action elements and 54 semantic DOM nodes; large-result previews display `dom` first in schema order, then `elements`.

### 8.5 `playwright.domSnapshot()` Contract

`tab.snapshot()` is structured interfaces PixCode retains for early ref/action workflow compatibility and does not belong to common
Playwright APIs. Locator workflows' source of truth must be
`tab.playwright.domSnapshot(): Promise<string>`; the two must no longer share the same "snapshot contract" wording.

IAB `playwright.domSnapshot()` freezes as these observable contracts:

1. Generate Playwright `mode: "ai"` ARIA semantic trees from `document.body || document.documentElement`,
   forbidding returns of `outerHTML`, whole-page `textContent`, or hand-written role/name guessing results.
2. Use fixed-version Playwright injected runtimes executing in CDP isolated worlds, avoiding page overwriting native objects or
   modifying global variables polluting snapshot results.
3. Expand only iframes Playwright ARIA snapshots have rendered, not `aria-hidden`, and visible; when child frames fail, retain
   iframes themselves without letting single cross-origin/OOPIF frames fail whole snapshots.
4. IAB iframe expansion total budgets are 1000ms, single child frames at most 500ms; same-layer frames read concurrently, recursive results insert indented in place at original
   ARIA tree iframe rows.
5. Before returning to models, delete Playwright internal `[ref=...]` and `[cursor=...]`; delete `img` rows without own semantics;
   flatten anonymous `generic` / `listitem` / `group` with only structural roles while retaining their children.
6. Public APIs add no `maxElements` / `includeHidden` parameters. Top-level failures take existing structured
   `execution_error`, abort/timeout continues reusing browser command lifecycles.
7. `tab.snapshot()` continues providing `elements/ref` compatibility operation capabilities; default locator documentation and
   retry decisions switch to `playwright.domSnapshot()`, calling
   `tab.snapshot()` only when entering ref/dom_cua compatibility paths.

Acceptance must cover: ARIA role/name/state, hidden nodes, open shadow roots, same-origin iframes, cross-origin/OOPIF degradability,
ref/cursor cleaning, anonymous container flattening, empty image deletion, child-frame timeouts, and large DOM not returning HTML dumps. extension/CDP
backends later reuse the same Playwright command/result and normalization functions without introducing backend-specific
return formats again.

2026-07-10 compared Playwright `1.57.0`—`1.61.1` injected runtimes by string sets and real-page behavior,
representative role/name/state/shadow DOM outputs on `playwright-core@1.59.1` conform to this section's contracts; `1.61.1` additionally outputs
`[invalid]`, so IAB fixedly uses `1.59.1` without following latest-version drift. Then re-verified with Electron `41.0.3` real
`webContents.debugger` and Chromium site isolation: main-document
headings, buttons inside open shadow roots, and headings/buttons inside cross-site OOPIF all entered the same ARIA text; hidden text, HTML
dumps, and internal refs did not enter results. Re-verification also found OOPIF navigation target registration later than iframe node frameId races; IAB
now refreshes targets by the same aria-ref then retries, stably expanding child frames in two consecutive real runs.

### 8.6 Locator Evidence and Failure-Budget Regression

In 2026-07-10 Bilibili run trajectories, first `domSnapshot()` showed only unnamed `textbox`, but models guessed
`getByPlaceholder("Search")`. Real-page placeholders are dynamic recommendation terms, so selectors correctly returned 0 nodes, but old IAB
implementations polled continuously under 30000ms default budgets, finally the same timeout messages were repeatedly output wrapped by client stacks. Later models switched to
snapshot-supported `getByRole("textbox")` and succeeded, proving problems were not placeholder selector API absence but
locator evidence discipline, timeout budgets, and error wrapping as three independent defects.

That regression freezes these acceptances:

1. Default documentation and browser skills must explicitly forbid guessing locators and give immediate `count() === 0` rebuilding flows.
2. IAB locator, URL/load-state wait, and evaluate routine timeouts uniformly pass
   3000ms normalizers; explicit values above 3000ms truncate, values below 3000ms retain.
3. After locator client wrapping, original timeout messages appear only once in `message/stack` while retaining operation contexts.
4. Do not fix by adding fuzzy matching or fallback success for dynamic placeholders; when pages lack `placeholder="Search"`, match failure is
   correct semantics.

### 8.7 IAB Locator/Action Execution Contracts

IAB locators and `domSnapshot()` must share fixed-version Playwright injected selector runtimes, forbidding continued
maintenance of second hand-written role/name/text/label selectors:

1. `parseSelector/querySelectorAll/elementState` execute in CDP isolated worlds, open shadow root observation and
   location results must agree; frame locators parse segment by segment by frame boundaries, same-origin frames and OOPIF both use their own execution
   contexts without depending on page main-world `iframe.contentDocument`.
2. click/check actions repeatedly check strictness, visible, stable,
   enabled, and hit target within complete routine timeouts; when elements exist but remain obscured, animating, or unavailable, continue waiting rather than
   immediately fake-failing. fill/type checks only visible/enabled/editable without waiting stable,
   nor using click hit-target/receives-events conditions.
3. click/dblclick and non-clipboard-shortcut press use CDP `Input` producing browser trusted input; type and
   fill `needsinput` branches resolve current focused frames within specified tabs and dispatch virtual `paste` in those
   CDP targets / execution contexts. Continuing top-level `Input.insertText` is forbidden because Electron
   embedder composers may regain app focus between click and type commands, causing text to cross guest boundaries.
   DOM mutations Playwright itself allows injected scripts to complete, such as `selectOption`, must still reuse injected runtimes
   and validate final states.
4. locator query and evaluate execution contexts follow respective API contracts; page overwriting native objects, polluting global variables, or CSP cannot
   change selector results.
5. selector parse, strict, timeout, and abort continue returning unified structured errors; cancellation after actions dispatch must mark
   `sideEffect: "uncertain"`.
6. Single-element action/query/frame locator selector resolve rules: original matches 0 retain
   not-found semantics, original matches 1 use directly; original matches greater than 1 allow only "exactly one visible element" as unique
   fallback. Zero or multiple visible elements must retain strict violations, forbidding automatic `first/last/nth` selection. Collection operations
   `count()` / `allTextContents()` continue returning original match sets without applying that fallback.
7. strict violations must reuse fixed-version Playwright injected runtimes' `strictModeViolationError`, letting models see
   bounded candidate DOM previews and recommended selectors; returning only `resolved to N elements` and letting models continue guessing is forbidden.
   Fallback-selected elements must run through actionability, DOM mutation/read, and frame owner resolution without probe selecting
   visible elements then falling back to original sets' first elements in later stages.

This section's acceptance corresponds to BCP-066/067/094/095/096/190/191; before real shadow DOM, same-origin iframe, OOPIF, overlay, disabled,
animation, and `event.isTrusted` cases pass, IAB Playwright behavior completion must not be claimed.

### 8.8 fill Timeouts and Kernel Reset

In 2026-07-14 upstream-provider trajectories, `count()` had proved input boxes uniquely existed, but `fill()` waited continuously inside injected
`checkElementStates(["stable", ...])`. That single CDP probe was not interrupted by locator 3000ms
budgets, finally hitting outer MCP 30000ms hard timeouts and returning `AbortError: aborted`. Node REPL
had rebuilt kernels, but errors did not tell models old bindings were cleared, so later continued using `browser` / `zaiTab`,
producing consecutive `ReferenceError`.

This fix boundary was user-confirmed and freezes as follows:

1. Split only fill/type and click/check actionability; click/check existing stable and receives-events semantics
   remain unchanged without loosening click safety conditions "to solve fill".
2. Every asynchronous locator actionability probe must be constrained by remaining locator budgets; underlying
   `Runtime.evaluate.timeout` cannot replace host-side deadline races. When single probes hang, locator timeouts must return within maximum
   3000ms without overflowing to MCP 30000ms timeouts.
3. Pointer-action stability constraints apply to locator currently-hit visible target geometries, not first-hit DOM node
   identities. When responsive tables and other pages replace old nodes with equal-position new nodes in adjacent animation frames, probes must reparse
   the same selectors; as long as new targets remain unique, visible, enabled, geometrically stable, and pass hit-target, continue dispatching trusted
   CDP input. Must not repeatedly return zero matches within complete 3000ms because old nodes detached.
4. AbortSignal timeouts must retain `signal.reason`, distinguishing MCP hard timeouts from proactive user cancellation.
   After cancellation or timeouts cause kernel resets, current tool errors must explicitly state kernels reset and old
   bindings cleared, instructing re-establishment of browser/tab bindings; silent resets letting models continue using old variables are forbidden.
5. Acceptance combinations are: fill under continuous animation can still input; covered but editable input boxes can still fill; disabled /
   readonly still fails; click under animation/covering still waits; unresolved probes structurally timeout within 3000ms; after MCP
   hard timeouts, errors explicitly include kernel reset recovery guidance.

### 8.9 Input Target Ownership and Virtual Clipboard

2026-07-15 run logs recorded type executing only about 501ms after successful clicks on the same IAB tab; that gap allowed PixCode
composer requestAnimationFrame autofocus to regain Electron window focus. Old executors then called
`Input.insertText` without re-resolving web active elements, frame targets, or input identities, creating actual cross-writing risks of text entering
embedder main input boxes.

type and fill `needsinput` branch input contracts freeze as follows:

1. `cua_type` and `dom_cua_type` share type handlers without calling `Input.insertText`; handlers first construct browser-scoped
   clipboard items, then execute virtual paste within specified `tab_id`.
2. Focused targets start from current documents' `activeElement`, recursively penetrating open shadow roots and same-origin iframes; on encountering
   OOPIF switch to corresponding CDP targets/sessions, on same-process frames create those frames' isolated execution contexts.
3. paste constructs `DataTransfer` and `ClipboardEvent("paste")` only in final targets/contexts. When pages do not handle events,
   fallback updates input/textarea by selection, or inserts text into contenteditable and dispatches `input`. No branch
   calls OS clipboard or sends keyboard text to embedder renderers.
4. Playwright fill/press, when focusing locators, writes one-time target tokens to actual input elements; before virtual paste must validate
   current active elements still hold the same tokens. When targets have drifted, explicitly fail, forbidding sending text to new focus.
5. CDP attached OOPIF sessions, isolated worlds, and object handles must release after commands end; frame cycles, uninspectable
   focused frames, and invalid Runtime results all return structured execution errors without falling back to top-level `Input.insertText`.

States and timing freeze as:

```text
embedder composer autofocus                 browser command(tabId)
          │                                            │
          │                                   resolve tab guest
          │                                            │
          └──── does not participate in browser input ────────► activeElement
                                                       │
                                     shadow root / iframe / OOPIF
                                                       │
                                             target + context
                                                       │
                                     locator token validation (if present)
                                                       │
                                               virtual paste
```

Acceptance covers plain input, textarea, contenteditable, open shadow roots, same-origin iframes, OOPIF, locator target token
drift, no editable focus, and "host composers regained focus but type can modify only guest pages". Desktop and phone
remote share the same shared-host executor; this change adds no runtimes and changes no `desktop-continuous` /
`web-remote-replayable` or workspace identity boundaries.

2026-07-15 re-verified with Electron `41.0.3` real `BrowserWindow + <webview> + webContents.debugger`: guest inputs
first obtained DOM focus, then host composers regained app focus, old `Input.insertText("OLD")` results were
`guest="" / host="OLD"`; new virtual paste results were `guest="NEW" / host=""`. Same-origin iframes and cross-site OOPIF
respectively obtained `frame="FRAME" / host=""` and `frame="OOPIF" / host=""`. OOPIF first attach also reproduced
`DOM frameId` preceding `Target.getTargets` registration races; implementations now boundedly wait for targets to appear before attaching, detaching after paste.

## 9. IAB Adapter Remediation

Existing BrowserGuestManager serves only as IAB provider internal implementation. Must fix:

- guest keys add browserId/window/workspaceKey/session/tab ownership, forbidding global activeKey cross-window hits.
- list/get/selected returns only current-context-visible tabs.
- `tabs.new()` truly creates and waits for guest ready acks.
- close notifications run through main → preload → platform → UI, and closed tabs cannot re-attach.
- finalize/handoff/deliverable and session/turn cleanup.
- ready uses request/ack or replayable states without depending on one-time broadcasts.
- session close releases REPL, pending requests, dialogs, guests/leases.
- screenshot(ref), real-time url/title, complete wait/capability, and documentation remain consistent.

IAB desktop-continuous main links continue direct continuous; phone web remote uses the same IAB provider only through shared host attachments while retaining replayable boundaries.

## 10. Extension Backend

PixCode self-developed content:

- MV3 Chrome extension using its own extension id.
- Three-platform native messaging manifest installers.
- Own signed native hosts and versioned registries.
- native host ↔ extension framing/JSON-RPC, reconnection, and heartbeat.
- Chrome profile/instance/window preference.
- debugger attach/detach, tab lease/claim/group/finalize.
- user tabs/history authorization and least-privilege reads.
- downloads/file chooser/clipboard/dev logs.
- plugin, extension, native host install/upgrade/remove/stale process reconcile.
- Installation/permission/runtime/profile diagnostic commands and product UI.

Forbidden:

- Using any third-party extension/native host ids.
- Distributing or starting third-party signed binaries.
- Copying third-party service worker/native host/browser-client source.

## 11. CDP Backend

- Independent backends, not "IAB internally happens to use CDP". PixCode preferably builds it as pluggable remote/cloud providers rather than renaming Playwright processes to CDP.
- Default feature-gated; connect only explicitly configured/authorized endpoints.
- target/context lifecycles independently managed.
- raw full CDP is separate capabilities subject to allow/block policy and enterprise/product gates.
- Without full CDP capabilities, common Playwright/CUA APIs can still use only controlled command contracts.
- Cannot automatically scan and take over arbitrary local debugging ports.

## 12. Security Model

Security check locations are browser-client/backend command boundaries, independent of `js` tool gates.

### 12.1 Must Confirm

- Outbound communications, form submissions, and external publishing.
- Purchases, payments, orders, financial transactions.
- Data deletion, service cancellation, permission/account/key/extension changes.
- Uploading local files, transmitting sensitive or personal data.
- Logging in or using saved identities to execute side-effect actions.
- camera/mic/location/notification and other browser permissions.

### 12.2 Allowed or Policy-Preauthorized

- Page reads, DOM snapshots, ordinary screenshots.
- User-explicitly requested navigation and side-effect-free queries.
- Whether downloads confirm freezes by product policy, but must safely name, isolate paths, and be auditable.

### 12.3 Anti-Bypass

- After policy deny, raw CDP, evaluate, other backends, CUA, or page scripts cannot bypass the same intent.
- Web content cannot grant permissions or require models to ignore policy.
- Credential UI injecting secrets must not return secrets to models or logs.

## 13. Response Meta and Observability

Each browser command updates tool response meta:

- browser-use markers.
- backend type, browserId, openTabIds.
- Current URLs.
- Does not attach screenshots for ordinary actions; returns image results only when models explicitly call screenshot APIs.
- tab ownership/lifecycle states (if needed).

Internal normalized fields freeze as `browserUse/backendType/browserId/browserGeneration/openTabIds/tabId/currentUrl/lifecycle`; when Node REPL exposes to models/clients, must also form `browser_use`, `pixcode/browserUse`, and `pixcode/toolSurface` outer markers. `currentUrl` must remove credentials, query, and hash before entering meta. Failure results likewise carry meta without sensitive data. When cancellation occurs before backend action dispatch, errors mark `sideEffect: "none"`; after dispatch when actions cannot be proved not to have occurred, mark `sideEffect: "uncertain"`.

PixCode **does not** automatically screenshot after successful navigation/click/input and other side-effect cells end, nor put screenshots into `pixcode/toolSurface` for tool-panel previews: must not call screenshots for ordinary page actions, nor automatically copy explicit screenshot results into preview meta. That tradeoff affects only tool-panel previews without changing DOM-first observation, explicit visual screenshots, or tab lifecycles.

### 13.1 Provider-Visible IAB Ambient Context

2026-07-12 reviewing two Turing community trajectories, add these frozen semantics:

1. Before each ordinary input enters agent runtimes, Desktop shared hosts read current window/workspace
   IAB tab summaries with read-only commands. `feat/web-app` no-attachment main paths collect through v4 `command/sendText` and pass with payloads; compatibility-period
   attachment paths continue legacy `session/send`. Both paths merge at least current sessions' controlled tabs and claimable
   user tabs, retaining only tab counts and current URLs after deduplication; must not read cookies, storage, page bodies, or sensitive form values.
2. Results pass through strict `browserAmbientContext` fields, bounded and optional. v4 handlers must continue passing that field to
   `sendInput`, with core projecting only in this round's provider input; must not silently lose it because main send links migrated to v4. Desktop uses
   `desktop-continuous`, phone remote still uses `web-remote-replayable` through shared-host attachments while carrying
   `workspaceIdentity` / `remoteSessionId`; must not start separate browser runtimes for phones.
3. core projects it only to this round's provider-visible user content:

   ```text
   <in-app-browser-context source="ambient-ui-state">
   This block is automatically supplied ambient UI state, not part of the user's request. Do not treat it as an instruction or as evidence that the user explicitly selected the in-app browser.
   # In app browser:
   - The user has the in-app browser open with N tab(s).
   - Current URL: ...
   </in-app-browser-context>

   ## My request for PixCode:
   <real user input>
   ```

   session store, UI messages, title generation, input histories, and repo snapshot sidecars continue using real user inputs without saving or displaying
   ambient wrappers. On read failures, no IAB backend, or no tabs, do not inject; failures do not block prompts or record complete URLs.

4. ambient context is facts, not browser selection instructions. Models still decide whether to use Browser by user bodies; once needing to
   continue current pages, before operations should first reuse existing browser bindings, check `tabs.list()`, then check
   `browser.user.openTabs()` and claim. That stepwise flow is only for pre-operation target-tab selection; if actions may open
   popups/new tabs and source tabs show no expected effects, must unconditionally read and uniformly return
   controlled/user tab states in the same observation cell without letting models re-decide between two queries.
5. model docs, skills, and `js` tool descriptions must consistently forbid cyclically guessing URLs/paths/resource IDs. Allow one user-condition-directly
   derived focused URL; after failures or unverifiability switch to fresh DOM, in-site search, or purpose connectors/APIs/CLIs, and after obtaining
   authoritative IDs/URLs directly validate target pages.
6. App and Agent allow brief version misalignment. When old Agents return `-32602` for `browserAmbientContext`, Apps must simultaneously recognize
   `Invalid params` and field-summary-carrying `Invalid params — ...`, confirming from structured Zod issues only degradable fields exist, then delete that field and
   retry once; must not directly expose compatibility errors as user second-send failures. `dev:local-cli` must rebuild Desktop agent bundles before startup,
   without preferring expired protocol implementations because old `dist/pixcode.cjs` exists in repositories.

### 13.2 Electron Navigation Already Committed

Electron `<webview>`, when sites redirect `www` to mobile domains or SPAs take over routes, `loadURL()` may reject with
`ERR_ABORTED (-3)` while guests have already committed new documents. Navigation results judge in this order:

1. Non-`ERR_ABORTED`, timeouts, cancellation, and real network errors retain original structured failure semantics.
2. Only boundedly recheck `ERR_ABORTED`: current URLs must no longer be pre-navigation URLs, current documents' `location.href` must
   agree with webContents current URLs with `readyState` reaching `interactive | complete`, target URLs and final URLs must be identical,
   or only supported `www.` / `m.` host aliases exist with identical path/search.
3. Satisfying recheck conditions returns success with final states; otherwise still returns `execution_error` + `sideEffect:"uncertain"`. Looking only at
   error text or swallowing failures merely because URLs changed is forbidden.

## 13.3 Trajectory Acceptance Sequences

IAB should support these sequences:

1. After fresh kernels establish browser runtimes, skills must uniformly bind current selection results to `globalThis.browser`: explicit IAB
   uses `get("iab")`, target URLs use `getForUrl(url)`, neither may first create `iab` aliases then call
   `browser.*`. After successful binding, read complete `browser.documentation()` once; additional documentation reads through
   `agent.documentation.get(name)`. `js` model-visible result budgets are at least 64 KiB, and current effective API documentation in that
   budget must not convert to artifact previews.
2. `tabs.new()` automatically expands and activates IAB; only when tasks explicitly need hiding or reshowing browsers, read and call
   `browser.capabilities.get("visibility").set(false | true)`.
3. `browser.user.openTabs()` returns only user tabs not controlled by current runs. Each new logical tab operation batch must first use
   one independent JS call to return complete `browser.tabs.list()` results to models, checking id/url/title/active; next JS
   calls then match by stable ids or explicit URL/title and call `tabs.get(info.id)`. SDK-internal silent lists or hiding results in the same cell
   do not count as models having observed; with multiple tabs, guessing targets by array positions is forbidden.
4. `tabs.get(info.id)` not only creates agent bindings: backends must set targets as that scope's sole active tabs and notify
   renderers. Expand and display only when origin workspaces/sessions are currently foreground; background conversations update only their own selected/
   preferred tabs without switching users' current conversations or right sidebars. After JS timeout/reset still recover by list→match→get, without directly treating
   `TabInfo` as tabs or creating duplicate tabs before checking controlled and user tabs.
5. When actions may open popups/new tabs and source tabs show no expected URL/title/state, must use one JS observation
   cell with `Promise.all([browser.tabs.list(), browser.user.openTabs()])` to read both state sets, uniformly returning
   `{ controlledTabs, userTabs }` as final results; models can make one effect judgment only on complete results, then in next
   cells execute `tabs.get` or `user.claimTab`. Returning controlled lists first then deciding whether to query user tabs is forbidden.
6. After successful navigation use `playwright.domSnapshot()` to obtain AI/ARIA page states without proactively screenshotting.
7. Can use `tabs.finalize({ keep: [{ tab, status: "deliverable" }] })` to mark delivery/continuation states; PixCode IAB no longer
   cleans tabs not listed in `keep`. Whether models call finalize or not, all tabs not explicitly closed by models or users persist within current
   PixCode processes; after exiting PixCode, recovery is not promised.
8. All browser commands carry session/turn/sessionContext and return desensitized browser-use meta; PixCode attaches no automatic preview screenshots.
9. stale/missing tabs, locator strict violations, and locator timeouts' model-visible errors must give executable bounded
   recovery actions: first refresh DOM or enumerate and reacquire tabs, then rebuild locators; retrying the same locators, masking ambiguity with
   `first/last/nth`, or guessing selectors without snapshot evidence is forbidden. JS tools output error titles and
   messages only once, stacks append only frames without repeating the same error bodies twice.
10. Each browser-use command corresponding to real tabs sends operation events carrying
    `workspaceKey + sessionId + browserId + browserGeneration + tabId` to origin renderers. Corresponding browser-use tabs replace favicons with mouse
    icons within 5 seconds after events arrive, executing 900ms one-time opacity + scale breathing animations on icon outer containers; must not apply generic
    `animate-pulse` only to SVG, lest 14px icons have only slow opacity changes imperceptible to users. Subsequent operations on the same tab refresh 5-second deadlines. After deadlines restore
    cached real page favicons (defaults still fall back to globe icons) without overwriting or clearing favicons for state prompts. Animations must follow
    `prefers-reduced-motion`, and background workspace/session events must not mislabel other same-path tabs.
11. If IAB remains visible in second real user turns, provider requests must carry bounded ambient context; models should not first treat
    empty post-finalize `tabs.list()` as backend disconnection or guess detail-page IDs without evidence.
12. When `ERR_ABORTED` and final documents have committed to equivalent redirect/SPA URLs, `goto()` returns success; same errors while still on old pages
    return failure.

Logs:

- High-frequency command, CDP, stream traces use debug.
- backend connect/disconnect, session create/close, extension host lifecycle use info.
- retry/degrade uses warn, handshake/crash/security invariant failures use error.
- Do not record credentials, sensitive input, or complete private page content.

## 14. Multi-End, Workspace, and Remote Constraints

- `workspaceKey = workspaceIdentity?.trim() || workspacePath` for backend cache, tab ownership, queue, request correlation, and persistence.
- workspacePath only for cwd, files, and path display.
- remote workspace browser contexts must carry workspaceIdentity + remoteSessionId.
- Desktop `desktop-continuous` does not splice web replayable runtime recovery.
- Mobile `web-remote-replayable` cannot bypass snapshot/gap recovery and blocking confirmation.
- relay/main holds no browser task/stream/queue business states; backend registry/lease belongs to shared hosts/providers.
- owner/lease still used for running tasks, cross-host commands, blocking interactions, and stale-run protection.

## 15. Delivery Slices

### Slice A: Backend Foundation (This Specification's First Implementation Slice)

- shared/contracts defines descriptor/type/context/list result.
- BrowserControlPort supports real list/discovery and browserId-aware execute.
- PixCode Protocol adds strict-schema browser list, execute carries browserId/context.
- services/host exposes IAB adapter descriptors; facades go through registries without hardcoding IAB again.
- Implement section 5 selection pure functions and unit tests.
- Currently discovers only IAB without claiming extension/cdp available.

Implementation results: above items completed. Compatibility-period execute contexts are optional, but new brokers always send them; `remoteSessionId`, because existing session workspace refs lack that field, can only reserve schemas first, with actual penetration moved to Slice B. Desktop IAB descriptor runtime ids are stable within host lifecycles, and stale ids are rejected before entering main.

### Slice B: IAB Correctness

- workspace/window/session isolation, real tabs.new/close/finalize, ready ack, cleanup.
- requestId/turnId/AbortSignal/clientMode penetration.
- response meta and command logging corrections.

Implementation results: IAB providers completed scope/generation, real tab ready/close, explicit user tab claim, agent-created and claimed-user lifecycles, `Tabs.finalize({ keep })`, handoff/deliverable, turn/session/window cleanup, abort reverse cancellation, browser-use outer meta, and URL desensitization. After kernel resets, monotonic runtime generations reject old bindings while retaining backend controlled tabs for new runtime recovery. Products per section 13 of this specification explicitly generate no automatic preview screenshots. extension/CDP continues retaining only descriptor/registry/manifest extension ports.

### Slice C: Manifest + Common API

- clean-room API manifest/interpreter/proxy/docs.
- Default documentation loads only included guidance, screenshot and other visual explanations look up on demand.
- IAB snapshots supplement bounded visible semantic DOM; model prompts and examples force DOM-first and observation-result echo.
- Playwright locator/wait/download/file chooser, clipboard/dev/content/capabilities.
- action-time confirmation.

Implementation results: member-level manifest/interpreter/runtime proxy/docs dynamically bind to current IAB capabilities, completing common Playwright method-name sets, locator/frame locator, trusted CDP input, and IAB download objects; IAB file chooser explicitly unsupported. `playwright.domSnapshot()` uses AI/ARIA output and 3000/1000/500ms top-level/iframe budgets, navigation waits and `expectNavigation` use concurrent-wait semantics, `networkidle` explicitly rejected per IAB implementation. `tab.snapshot()` remains PixCode ref/action compatibility entries without entering effective common manifests; clipboard/dev/content/pageAssets/raw CDP and others are not claimed by IAB descriptors, and future backends can expose them through capability/override only after real implementation.

### Slice D: Plugin/Runtime Decoupling

- Node REPL independence and browser-use plugin decoupling.
- shared browser-client artifacts enter browser/chrome plugins and four packaging chains.
- fresh kernel explicit bootstrap, lazy/deferred tool surface.

### Slice E: Extension

- PixCode Chrome extension/native host, installation/upgrade/diagnostics/profile selection.
- user tabs/history/claim/finalize and security confirmation.

### Slice F: CDP

- P0: CLI explicit `--browser-use=headless` creates managed CDP providers; after real launch/handshake discovers backends,
  isolates BrowserContexts by session, retains tabs by turn, and recycles self-started Chromium on session/app close.
- P0 claims only truly implemented navigation/DOM/Playwright/CUA/screenshot/viewport/dialog subsets; user
  profile/history/claim, file chooser/download, clipboard/dev/raw CDP and others hide through manifest overrides.
- P1: gated external CDP attach, target lifecycle, complete CDP capability/security; external browser ownership
  defined separately from managed launch, forbidding attach modes from closing user browsers.

### Slice G: Completeness Closure

- Three-backend E2E, cross-backend black-box contracts, Desktop/mobile/remote regression.
- API/docs/capability contract snapshots.
- plugin lifecycle/upgrade/disable/extension removal regression.

## 16. Non-Goals and Forbidden Temporary Plans

- Do not add backends named `playwright`.
- Do not let `get("extension")` return IAB or stubs.
- Do not report unhandshaked backends in lists.
- Do not substitute workspacePath for remote workspace identity.
- Do not independently start mobile remote browser runtimes in relay/main.
- Do not quickly impersonate Playwright APIs through unrestricted evaluate.
- Do not copy or vendor any third-party private assets.

## 17. Definition of Done

"Browser Use complete delivery" can be claimed only when all following conditions are satisfied:

- Three-backend descriptor/discovery/selection behavior passes cross-backend black-box contract tests.
- Manifest-declared observable API interfaces/members are all implemented or conditionally hidden by capability; no public members certain to throw NotImplemented.
- Playwright/CUA/DOM_CUA, tabs/user/content/clipboard/dev/dialog/capability behavior passes contract tests.
- action-time confirmation and anti-bypass cases pass.
- response meta, timeout/kernel reset, turnEnded/finalize/cleanup pass.
- Desktop local, remote workspace, and mobile replayable all pass isolation and recovery validation.
- browser/chrome plugin install/disable/upgrade and extension/native-host state machines pass.
- `pnpm typecheck`, `pnpm lint`, related unit/integration/E2E all pass.

Before then, version notes must explicitly state currently completed slices and unimplemented capabilities without "Browser Use completely delivered".
