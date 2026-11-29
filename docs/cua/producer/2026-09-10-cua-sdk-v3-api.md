# PixCode CUA SDK v3 API Design (Model-Visible Surface, CUA Only)

> Status: Draft, pending review
> Date: 2026-09-10
> Upstream proposal: [PixCode CUA Refactoring Technical Proposal: From 30 MCP Tools to node_repl Code Execution](https://internal-docs.example.invalid/redacted)
>
> **Revision history**
>
> - v2 draft (same day, discarded): PixCode-style bound objects, with method names/signatures designed in-house.
> - v3 draft (same day, discarded): the bound-object API frozen as the minimal model surface, but PixCode-only capabilities merely "sunk" into an escape hatch, with all 30 tools retained.
> - **v3.1 (this document)**: review overturned "sinking is enough". **Model-visible members are fixed as the existing 17 interaction-surface members + `requestAccess` + `stop`; for any new capability, first ask whether it can be deleted; one that cannot be deleted and cannot be replaced by composition may appear only as an optional option key or a trailing optional parameter**. Capabilities replaceable by composition or SDK mechanisms are deleted outright from the tool layer, with no escape hatch left; **broker methods and native implementations that lose their consumers are deleted along with them**, with no primitives kept "just in case". `zoom` is deleted as well. Adds the independent change "compact unconditionally carries actions; delete detail". Tool surface **30 → 14**, broker protocol **63 → 49**; see §3. Review confirmed acceptance of two capability reductions: "hold → observe → release" and clipboard reading.

Scope of this document: refactoring the model-visible API of the `@pixcode/cua` SDK, its internal layering, and **one explicit slimming of the tool surface and broker protocol**. It does not change Helper authentication (M1), Helper lifecycle (M2), AX normalization (M3), or the node_repl MCP tool surface; but it **will bump the broker IPC protocol version** (1 → 2) to delete methods that lost their consumers, going through the existing `version_mismatch` fail-closed path from M2 (§7.3). **Browser Use is not merged in**: `agent.browsers` / `browser-use-plugin` are untouched.

---

## 0. TL;DR

### 0.1 Target Shape

The CUA API the model sees is a camelCase `cua` global object (without the browser half). Model-visible members are fixed as the existing 17 interaction-surface members + `requestAccess` + `stop`; signatures, method names, parameter names, option names, and return types are in §2:

```js
const state = await cua.getState(); // display the app list
const app = await cua.getApp("Notes"); // bind + display the initial full AX tree
await app.click(42);
await app.typeText("hello");
await app.pressKey("Return");
await app.getAXState(); // auto-displayed; returns string
```

The model-visible surface converges to **two safety methods + four optional option bags**, with no additional members of any kind.

### 0.2 Three Counts

| Dimension                                | Current      | v3.1                                                                              |
| ---------------------------------------- | ------------ | --------------------------------------------------------------------------------- |
| Model-visible tools / methods            | 30 MCP tools | 19 SDK members (17 interaction-surface members + `requestAccess` + `stop`)        |
| Underlying tool surface (`cua.computer`) | 30           | **14** (16 deleted, §3.2-3.5)                                                     |
| Broker protocol methods                  | 63           | **49** (15 deleted + `paste` added; deleting 6 more test probes reaches 43, §3.6) |
| Additional model-surface members         | ——           | **0**                                                                             |
| Additional model-surface options         | ——           | 4 option bags, 5 keys total (`modifiers` / `strategy` / `holdSeconds`)            |

### 0.3 Two Special Semantics (Must Be Stated Explicitly in the Model Documentation)

1. **Worker lifecycle**: every node_repl `js` call is a fresh Worker (2026-07-28 stateless spec); `const app` does not survive into the next cell, so the model documentation must not teach the model to store cross-call handles in a `const`. Mitigation in §5.1.
2. **`possibly_sent` anti-replay**: the public action signature is `Promise<void>`; the "possibly already dispatched" information occupies no signature slot and is hidden inside the error object. See §5.2.

---

## 1. Model-Surface Minimization Principles

> **R1 | Model-visible members are fixed.** Model-visible members are fixed as the existing 17 interaction-surface members + `requestAccess` + `stop`. No "better naming", no added positional parameters, no changed return types.
>
> **R2 | For a new capability, first ask whether it can be deleted.** The criterion is not "is it useful" but **"can it be replaced by two lines of JS, one composite call, or an internal SDK mechanism"**. Replaceable ones are deleted; irreplaceable ones with supporting evidence may appear only as an optional option key or trailing optional parameter of an existing method.
>
> **R3 | Safety semantics are hidden, never deleted.** `state_id` strong validation, exact frame raster, `possibly_sent`, controller lease, and kill switch are all retained, but become internal fields or typed errors occupying no signature slot.

R2 is the core change of v3.1 relative to the v3 draft. The previous version stuffed unique capabilities into the `cua.computer` escape hatch wholesale, on the grounds that "an escape hatch costs the model nothing". That reasoning holds only for the model, not for the codebase: every tool must maintain a schema, a handler, a tier-table entry, an annotation, an e2e oracle, and one act-verify scenario per platform across three platforms. Half of the 30 tools are artifacts of the "30 MCP tools" era — back then every extra round trip cost a model turn, so compressing repeated operations into parameters was right; after switching to code execution, those parameters and tools become pure maintenance burden.

---

## 2. Model-Visible Surface

### 2.1 Complete TypeScript Declarations

`// + PixCode` marks items added under R2 (optional keys / trailing optional parameters only).

```ts
// ───────────────────────────────────────────── scalars
type Vec2 = [x: number, y: number];
type Direction = "up" | "down" | "left" | "right" | "u" | "d" | "l" | "r";
type MouseButton = "left" | "right" | "middle" | "l" | "r" | "m";
type SelectionType = "text" | "cursor_before" | "cursor_after";

interface ObservationOptions {
  /** Display the observation to the model. Defaults to true. */
  emit?: boolean;
}
interface StateOptions extends ObservationOptions {
  disableDiffing?: boolean;
} // ← detail deleted (§3.3)
interface ClickOptions {
  mouseButton?: MouseButton;
  clickCount?: number;
  modifiers?: string; // + PixCode ("cmd+shift")
  strategy?: "auto" | "a11y" | "event"; // + PixCode (default auto)
}
interface SelectTextOptions {
  prefix?: string;
  suffix?: string;
  selectionType?: SelectionType;
}
interface PasteOptions {
  format?: "text" | "md" | "html";
} // ← restoreClipboard deleted (§3.4)
interface StateAndScreenshot {
  state: string;
  screenshot?: Uint8Array;
}
interface PressKeyOptions {
  // + PixCode (the whole second parameter is added)
  holdSeconds?: number; //   > 0 goes through hold_key
  strategy?: "auto" | "a11y" | "event";
} // ← repeat deleted (§3.4)
interface ScrollOptions {
  // + PixCode
  strategy?: "auto" | "a11y" | "event";
} // ← amount deleted (§3.4)
interface DragOptions {
  // + PixCode
  modifiers?: string;
  strategy?: "auto" | "a11y" | "event";
}

// ───────────────────────────────────────────── interaction surface (12 members)
/** The shared interaction surface of an explicitly bound app. */
interface Target {
  /** Display and return the current accessibility state. */
  getAXState(options?: StateOptions): Promise<string>;
  /** Display and return the screenshot. */
  getScreenshot(options?: ObservationOptions): Promise<Uint8Array>;
  /** Display and return accessibility state and its screenshot, when available. */
  getAXStateAndScreenshot(options?: StateOptions): Promise<StateAndScreenshot>;

  paste(text: string, options?: PasteOptions): Promise<void>;
  click(target: number | Vec2, options?: ClickOptions): Promise<void>;
  drag(from: Vec2, to: Vec2, options?: DragOptions): Promise<void>;
  pressKey(key: string, options?: PressKeyOptions): Promise<void>;
  scroll(
    target: number | Vec2,
    direction: Direction,
    pages?: number,
    options?: ScrollOptions,
  ): Promise<void>;
  selectText(elementIndex: number, text: string, options?: SelectTextOptions): Promise<void>;
  setValue(elementIndex: number, value: string): Promise<void>;
  typeText(text: string): Promise<void>;
  performSecondaryAction(elementIndex: number, action: string): Promise<void>;
}
// ← Target.zoom deleted (§3.2). Additional members: 0.

/** No additional documented members. */
interface App extends Target {}

// ───────────────────────────────────────────── data
interface AppInfo {
  // listApps passes through the producer's list_applications wire shape (no mapping at the tool layer).
  pid: number;
  name: string | null;
  bundle_id: string | null; // macOS bundle id / Windows AUMID
  active: boolean; // whether frontmost
}
interface State {
  apps: AppInfo[];
  // PixCode does not merge BUA; this key **does not exist** (§5.3).
}

// ───────────────────────────────────────────── root object
declare const cua: {
  getState(options?: ObservationOptions): Promise<State>;
  getApp(target: string): Promise<App>;
  listApps(options?: ObservationOptions): Promise<AppInfo[]>;
  computer: Computer; // contents in §3.5

  /** + PixCode: safety surface. Deliberately at the top level, not hidden in an escape hatch. */
  requestAccess(capabilities?: string[]): Promise<AccessStatus>;
  stop(reason?: string): Promise<void>;
};
```

### 2.2 Member List and Option Differences

All 12 `Target` members keep the same names and signatures; the differences are only in the option bags:

| Member                                                            | Difference                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| `getAXState` / `getScreenshot` / `getAXStateAndScreenshot`        | None                                                               |
| `paste`                                                           | None                                                               |
| `click`                                                           | `ClickOptions` adds `modifiers` / `strategy`                       |
| `drag`                                                            | Adds trailing optional parameter `DragOptions`                     |
| `pressKey`                                                        | Adds trailing optional parameter `PressKeyOptions`                 |
| `scroll`                                                          | Adds trailing optional parameter `ScrollOptions` (`strategy` only) |
| `selectText` / `setValue` / `typeText` / `performSecondaryAction` | None                                                               |

The `cua` root object: `getState` / `getApp` / `listApps` / `computer` form the base surface, `State` has no `browsers` key; `requestAccess` / `stop` are added. The browser half (`browsers` / `getBrowser` / `createBrowserTab` / `getTab` / `listBrowsers` / `listTabs`) **does not exist**.

### 2.3 Semantic Rules (Not Just Signatures)

Model-visible semantics are defined by `apps/pixcode-cli/packages/pixcode-cua-plugin/docs/computer-use.md`, with no arbitrary changes:

- **Observation methods auto-display their results**; action methods do not display. `{emit:false}` turns it off.
- **Binding is observing**: `cua.getApp(...)` displays that app's **full** AX tree before returning.
- **AX text is diffed by default**; `{disableDiffing:true}` fetches the full tree; "if a standalone `getAXState()` reports no change, do not immediately repeat it without an intervening action".
- **Built-in settle; model sleep is forbidden** (about 1s, increasing to 5s when there are loading signs).
- **Index freshness**: after an action, call `getAXState()` again before deciding the next step.
- **Batching**: deterministic actions + one final `getAXState()` go in the same cell.
- **Failure throws**: actions are `Promise<void>` with no return value on success.
- **Progressive disclosure of first-use documentation**: the first call of any kind displays the full API text.
- "Attempting an action is not completion: verify that the returned UI state visibly shows the requested result" is retained verbatim.

---

## 3. Tool Surface Slimming: 30 → 14

### 3.1 Criteria

Ask two questions of every tool; it stays only if both answers are no:

1. Can it be replaced by one composite call?
2. Can it be replaced by two lines of JS or an internal SDK mechanism (settler / binding / paste composition)?

### 3.2 Whole-Cluster Deletion: the Full-Screen Pixel Subsystem (5)

`screenshot` (full-screen), `zoom`, `list_displays`, `switch_display`, `cursor_position`.

These five form a **mutually interlocking cluster**, a leftover of the 19 pixel-CUA tool era: `screenshot` captures "the screen selected by `switch_display`", `cursor_position`'s return value carries `selected_display` (`electronNativeBackend.ts:1036`), and `zoom` crops from the retained raster.

The key evidence that they can be deleted: **per-app capture does not depend on the selected display**. There is no `selectedDisplay` reference anywhere in `axReadOnly.ts` / `axSkyshot.ts`; display-selection state is consumed only by `screenshot` and `cursor_position`. Deleting this cluster therefore does not affect `getApp` / `getAXState` / `app.getScreenshot()` (the per-app path).

A separate note on `zoom`. It is not a capability; it is **compensation for our own lossy compression**: PixCode screenshots go through a JPEG quality ladder, chain-shrinking dimensions when they cannot fit the byte budget (`jpeg-budget.ts:124`), so small text blurs and needs a magnified retake. Deleting it has an extra benefit: `frame-registry.ts:31` states that exact raster bytes are "retained **only** for frame-bound zoom"; after deleting zoom, the frame registry no longer needs to keep every delivered raster in memory.

**Internal facilities that must be retained**: `display-topology` / `display-provenance` are used by `axReadOnly.ts` and `electronInputHandlers.ts` for DIP coordinate conversion and input dispatch — **keep**. What is deleted is only the "screen selection state" layer (`selectedDisplayId` in `electronDisplaySelection.ts`, and the same-named state in `session.ts`). Whether the `screen_size` broker method stays is to be verified at implementation time (`electronNativeBackend.ts:999`, apparently used only internally/for diagnostics).

**Accepted cost**: the model loses the ability to "see the whole desktop". The replacement path is `listApps()` + `getApp()`; on macOS, menu-bar extras, Notification Center, and the Dock are all processes with AX, so `getApp` covers them. In multi-display scenarios, per-app capture works by the screen the window is on; no screen selection is needed.

### 3.3 Delete `detail`; compact Unconditionally Carries actions (an Independent Defect Fix)

Relative to compact, `detail:"full"` adds only two things: `bounds` and `actions` (`format.ts:135-139`). And:

- `bounds` is something the model is **forbidden to use**. `SKILL.md:465` says verbatim: bounds are global screen-point diagnostic information, not raster pixels, "**never** copy them into a coordinate target".
- `actions` is the **only** legitimate source of values for `performSecondaryAction`, and SKILL further requires "use only actions the element declares; do not guess".

The default tier is compact. In other words, **the default tier hides data required for semantic actions, and getting it requires switching to the tier that also dumps the forbidden field**. That is not the shape a switch should have.

Change: compact unconditionally carries `actions` and never carries `bounds`; the `detail` parameter is deleted entirely (from both the tool layer and `StateOptions`). This item can land first as an independent small PR.

### 3.4 Folded into Options: 4 Click Variants + hold_key (5)

| Deleted tool   | Replacement                         | Broker side                                          |
| -------------- | ----------------------------------- | ---------------------------------------------------- |
| `double_click` | `click(t, {clickCount: 2})`         | `click` already carries button + clicks; zero change |
| `triple_click` | `click(t, {clickCount: 3})`         | Same as above                                        |
| `right_click`  | `click(t, {mouseButton: "right"})`  | Same as above                                        |
| `middle_click` | `click(t, {mouseButton: "middle"})` | Same as above                                        |
| `hold_key`     | `pressKey(key, {holdSeconds})`      | `hold_key` / `hold_key_to_app` stay as primitives    |

**Parameters** deleted in the same batch:

- `key`'s `repeat` — replaced by two lines: `for (let i = 0; i < 3; i++) await app.pressKey("Down")`. It also carries three special rules (negative rejected, `0` is a no-op, clamped to 1..100) and occupies a dedicated branch and copy in `keyboard-runtime.ts`.
- `scroll`'s `amount` — `pages` is more semantic.
- `paste`'s `restoreClipboard` (added by me in the v3 draft) — paste semantics **are** "restore after pasting"; providing a switch amounts to letting the model pollute the user's clipboard.

### 3.5 Tools Deleted Together with Their Broker Methods (6 Tools)

| Deleted tool      | Why                                                                                  | Corresponding broker method   |
| ----------------- | ------------------------------------------------------------------------------------ | ----------------------------- |
| `wait`            | With a settler, calling wait fights the SDK; built-in settle expressly forbids sleep | None (local sleep)            |
| `read_clipboard`  | Content AX cannot read is a fallback of a fallback                                   | `read_clipboard` **deleted**  |
| `write_clipboard` | Replaced by `paste`                                                                  | `write_clipboard` **deleted** |
| `mouse_move`      | Hover-to-tooltip is rare                                                             | `move_to` **deleted**         |
| `left_mouse_down` | An unpaired press has an input-hold leak surface                                     | `mouse_down` **deleted**      |
| `left_mouse_up`   | Same as above                                                                        | `mouse_up` **deleted**        |

The only real combined use of `mouse_move` + `left_mouse_down` + `left_mouse_up` is "hold → observe → release" (drag-hover to expand a folder, slider fine-tuning). **v3.1 exposes no hold-type primitives**; `drag(from, to)` is the only drag entry point.

Side benefit: the model can no longer obtain an unpaired `left_mouse_down`, so the **model-side leak surface of `InputHoldRegistry` + `pointerHoldGuard` disappears entirely** (`hold_key` still survives, so internal cleanup keeps `cancel_input_holds`).

**Accepted capability reductions (confirmed in review)**: hover-expand drag-and-drop, slider fine-tuning, and clipboard reading are given up outright. No broker primitives are kept "just in case" — restoring them means re-adding methods, re-adding native implementations, and bumping the protocol version; the cost is written out in §9.

### 3.6 Broker Protocol Slimming: 63 → 49

After deleting the tool layer, a batch of broker methods loses all consumers. Review decided to **delete them together, keeping no primitives**.

**Already dead methods (unrelated to this refactoring, long without consumers): 6**

| Method                         | Current state                                                                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `screen_size`                  | Zero call sites in src                                                                                                           |
| `get_skyshot`                  | Zero call sites in src (per-app screenshots actually go through `capture_app`)                                                   |
| `click_element_at_point`       | Zero call sites in src (coordinate-through-AX actually goes through `element_at_point` + `element_press`; see `target-utils.ts`) |
| `key_down` / `key_up`          | Helper-side implementation only (`electronInputHandlers.ts:4284-4301`), no callers                                               |
| `type_text_into_current_focus` | Same as above (`:4208-4223`)                                                                                                     |

**Losing consumers as tools are deleted: 9**

`screenshot`, `list_displays`, `set_display`, `cursor_position`, `move_to`, `mouse_down`, `mouse_up`, `read_clipboard`, `write_clipboard`.

**Added: 1**

`paste` — a native implementation (NSPasteboard save / write / send paste key / restore inside the Helper); see §6.6. It is a native Helper action, not assembled host-side from clipboard primitives.

**Optional cleanup in the same pass: 6 test-only probes**

`pip_live_probe_start_test_panel` / `_window_bounds` / `_drag_panel` / `_move_test_panel` / `_sample_ownership` / `_initial_hit_surface`. Their only consumers are `scripts/pip_live_*` and `test/pip-live-*` — six **methods that exist only for tests living in the production broker protocol**. Recommend moving them behind a DEBUG build gate, or driving the panel through a test-only entry point. Doing so takes 63 → 43.

**The protocol version bump is an in-design operation**: the comment in `ipcVersion.ts` states verbatim that "semantic changes (**adding/removing methods**, request/response shapes, auth model) must bump", and old/new mismatch goes through `version_mismatch` (no retry, prompt to upgrade). Deleting broker methods therefore does not bypass M1 / M2; it walks the road they already paved: `CUA_BROKER_IPC_VERSION` goes from `1` to `2`.

### 3.7 The 14 Surviving Tools (`cua.computer`)

```
list_apps  open_application  list_windows  get_app_state
left_click  scroll  left_click_drag
type  set_value  select_text  key
perform_action
request_access  stop_computer_control
```

The role of `cua.computer` is to expose the **platform-specific low-level computer API** (semantics in `apps/pixcode-cli/packages/pixcode-cua-plugin/docs/computer-use.md`). The model documentation mentions it in one line without expanding.

PixCode-only capabilities living here: **window addressing** (`list_windows` + `app_ref.window_id`, §4.1), **exact pid selection**, **`open_application`'s `activate` / `confirm_focus_steal` / `new_instance` / `urls`** (a prerequisite of the strategy=event flow; `cua-14-tool-e2e-validity.md` states that file panels need "confirmed open_application followed by a fresh observation"), and **`select_text`'s range form** (the internal implementation of text matching, §6.3).

### 3.8 Three Items That Must Be Retained, With Evidence

| Capability          | Evidence                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strategy: "event"` | `cua-14-tool-e2e-validity.md`: Finder rename (M01/M04), TextEdit character styling (M08-M10), and Chromium keyboard navigation (C16) **must** use `strategy=event` + an exact `window_id`; otherwise AX returns success but the document model does not change (the reality of the responder chain). PixCode's "does not steal the user's focus" is a core selling point, and its price is needing this escape hatch |
| Window addressing   | Same document: M01 / M04 / M08-M10 / C16 all require binding an exact window. The tool description at `observation.ts:1008-1011` is precisely what teaches the model to fill back `window_id`                                                                                                                                                                                                                        |
| `modifiers`         | cmd+click (open in new tab) and shift+click (range selection) cannot be expressed by composition — the modifier must take effect at the instant of the press                                                                                                                                                                                                                                                         |

`strategy: "a11y"` (force AX; fail-closed when no action is available) is used extremely rarely, but as an option key it costs nothing and is the only means of preventing silent degradation to coordinates; retain it.

---

## 4. Three Dispositions Requiring Special Explanation

### 4.1 Window Addressing

PixCode's tool surface uses unified naming across the three platforms (the core decision of AGENTS.md §2); `getApp` is available on all three platforms and is not split into two binding forms by platform. R1 takes precedence:

- **Documented surface**: `App` has no window members. `getApp` binds the main/key window.
- **Escape hatch**: `cua.computer.list_windows({app_ref})` + stuffing `window_id` back into `app_ref`.
- **Undocumented member**: `cua.getWindow(app: string, windowId: number): Promise<App>`, returning an `App` bound to that window (same `Target` interface). It enters neither SKILL nor `documentation.get()`.

**Correctness benefit retained**: today, passing a stale `window_id` makes the Helper silently degrade to the frontmost window, returning only `window_id_fallback: true` plus a note (`axReadOnly.ts:1235-1244`); the model easily reads past it and keeps operating on the wrong window. `cua.getWindow()` **throws directly** with `STALE_STATE` on fallback.

**Known gap**: single-window foregrounding (`activate_window`). The native capability exists (`activateWindow(pid, bundleId, windowId)` at `electronNativeBackendTypes.ts:352`, atomic raise + focus + activate + identity revalidation) but is not exposed as a broker method; it is called only inside window-scoped raw input (`electronInputHandlers.ts:963-970`). Enable it after S5 adds an `activate_window` broker method.

### 4.2 Structured AX View: a Trade-off Needing Measurement

R1 requires `getAXState(): Promise<string>`. This carries a **real cost**: today's SKILL teaches completing "observe → structured-find element → act" in a single cell, which a string return cannot do; when an index is unknown, one discovery costs an extra round trip.

Disposition: the documented surface returns `string` per R1; `app.elements(): Promise<AppElement[]>` retains the structured view; during the S4 gray period, GUI eval measures both versions' round trips and pass rates, and if the text flow is significantly worse, `elements()` is promoted to a documented member. **This is the only minimal-surface decision in the whole document that retains room for reversal.**

**S4 conclusion (2026-09-16, reversal in effect)**: `elements()` is promoted to a **documented member**. The criterion is not tokens or round trips but "when the tree is pruned, the model has no other way out": `targeting/format.ts`, when over the limit, selects elements by priority and restores ancestor chains, with a note reading `indices are sparse; N hidden` (736 → 300 on a real device). At that point the hidden elements' indices do not appear in the tree text at all and the model can only guess — while the structured table returned by `elements()` is always the full table ("text may be a diff; structure must be complete") and is the only reliable way out. It therefore appears in SKILL's Keyboard section and in the API section of `computer-use.md`; the implementation side still keeps `enumerable: false` (R2 constrains the **enumerable** surface; it does not forbid named escape hatches).

The accompanying safety declarations are not optional: `elements()` observes without displaying, so it must pass `tree_shown_to_model: false` in the same tier as `bindApp` / `getScreenshot`, and clear the SDK-side `treeSeen` (otherwise the next `getAXState` would produce a diff against a tree that was never shown). The 2026-09-16 review found both of these missing at the time; they have been filled in with regression tests (PixCode `tests/sdk.node-test.mjs`, "every silent observation declares...").

Removing `state_id` from the model surface is a net gain unrelated to the structured view: indices are resolved by the SDK using the target's current `stateId` (§5.5), the model can no longer write a wrong `state_id`, and stale cases uniformly fail closed — stricter than today. The premise of the 2026-08-25 hardening "structured AppState is the Worker's sole source of truth" (that the model must assemble `{state_id,index}` itself) no longer holds in v3.1; it is demoted to an **internal** invariant: the bridge still throws `CUA_STRUCTURED_STATE_UNAVAILABLE` on a response without a structured AppState, but it is no longer required to be passed through to the Worker.

### 4.3 One Explicit Unfreezing of the Frozen Contract

`TOOL_NAMES` (30) + `TIER_TABLE` + `TOOL_REGISTRY` + the cross-repo evaluator manifest form a 4-way drift gate (the `manifest.ts` comment + `test/manifest.test.ts`), and `docs/cua-14-tool-e2e-validity.md` is the normative regression contract, in which `protocol.all_30_tools_have_passing_oracles` requires all 30 names to have passing oracles.

The purpose of this gate is to **prevent accidental drift**, not to forbid intentional deletion. v3.1's tool deletion is an **intentional unfreezing** and must state, in both the commit message and that normative document: the deletion list, each item's replacement path, and the new tool count. The gate itself is retained (14 ways still agree four-way); only the baseline number changes from 30 to 14.

---

## 5. Special Semantics and Boundaries

### 5.1 Worker Statelessness and Cross-Cell State

PixCode follows the 2026-07-28 stateless spec: one disposable Worker per `js` call, and `const app` does not survive into the next cell.

Mitigation: `stateId` / `frameId` / diff baseline / first-use documentation marker are all held by the **shared host's runtime session**. In the next cell, `await cua.getApp("Notes")` is a **re-binding, not a re-observation**: when that app's most recent `stateId` can be retrieved, it displays only one line, `reattached: Notes (stateId=…)`, instead of dumping the full tree again. The model documentation does not claim "state is persistent across calls"; instead it gives a per-cell bootstrap template (§7.4) and explains that "bindings do not cross cells, but UI state does".

### 5.2 `possibly_sent` Anti-Replay

The public action signature is `Promise<void>`; failures throw `ComputerUseError{code, errorName}` (string error codes). The "the action may already have been dispatched" information occupies no signature slot: PixCode's `action_sent` / `dispatch_status` are incident-driven — a click may already have landed, and a blind retry would double-click. R3 requires hiding, not deleting:

```ts
declare class ComputerUseError extends Error {
  readonly code: ComputerUseErrorCode; // string code, mapped from BrokerErrorCode
  /** Whether the action was dispatched. Only false allows safely retrying the same non-idempotent action. */
  readonly actionSent: boolean;
  readonly dispatchStatus?: "accepted" | "possibly_sent";
  readonly retry: "reobserve" | "retry" | "never";
  readonly details: Readonly<Record<string, unknown>>;
}
```

| runtime receipt                                     | v3.1 behavior                                      |
| --------------------------------------------------- | -------------------------------------------------- |
| `action_sent:true, dispatch_status:"accepted"`      | resolve (void)                                     |
| `action_sent:true, dispatch_status:"possibly_sent"` | **reject**, `actionSent:true`, `retry:"reobserve"` |
| `action_sent:false`                                 | reject, `actionSent:false`, `retry` per code       |

Error codes: `PERMISSION_DENIED` `NOT_AUTHORIZED` `APP_NOT_FOUND` `AMBIGUOUS_APP` `LAUNCH_FAILED` `INVALID_APP` `ELEMENT_UNAVAILABLE` `STALE_STATE` `NOT_SETTABLE` `NOT_SELECTABLE` `ACTION_UNAVAILABLE` `FOREGROUND_REQUIRED` `CONTROLLER_BUSY` `CONTROL_STOPPED` `SCREEN_LOCKED` `HELPER_UNAVAILABLE` `VERSION_MISMATCH` `TIMEOUT` `STRUCTURED_STATE_UNAVAILABLE` `INTERNAL`.

Second retention: **the exact frame raster contract**. PixCode's `frame-contract/` + `official-frame-integrity-v1` must be retained, by fully internalizing them: `getScreenshot()` returns a bare `Uint8Array`, `frameId` is recorded by the SDK on the target, coordinate actions bind internally, and the model never sees or needs to pass it.

### 5.3 Not Merging BUA

- On `cua`, `browsers` / `getBrowser` / `createBrowserTab` / `getTab` / `listBrowsers` / `listTabs` **do not exist**; `State` contains **no** `browsers` key.
- `Target` is implemented only by `App` and shares neither types nor implementation with the browser `Tab`.
- `agent.browsers` continues to be provided independently by Browser Use; CUA does not read, write, or overwrite it.
- The `agent.documentation.get(name)` delegation chain stays as is: CUA handles only `"computer-use"`.
- The two plugins' respective `computer-use-client.mjs` files stay independent; this round changes only the CUA one; the shared bridge is unchanged.

### 5.4 Explicitly Not Doing

Audio recording, organization-level app blocklists, and per-app approval dialogs (PixCode covers the same class of needs with controller lease + kill switch + the outer `js` one-time high-risk approval; the upstream proposal already decided: no new per-action approval in the inner layer).

### 5.5 Index and Coordinate Resolution

```ts
function bindTarget(t: number | Vec2, ctx: TargetSession): ResolvedTarget;
// number → {type:"element", state_id: ctx.stateId!, index: t}
//          missing stateId → throw STALE_STATE (message gives `await app.getAXState()`)
// [x,y]  → {type:"coordinate", frame_id: ctx.frameId, x, y}
//          missing frameId → throw STALE_STATE (message gives `await app.getScreenshot()`)
```

**No automatic supplementary observation.** Auto-re-observing would turn "the model thinks it clicked A but actually clicked B" into a silent error. The two ends of `drag(from, to)` bind separately.

---

## 6. Internal Layering and Implementation

### 6.1 Layering

```
Worker (model code)
  globalThis.cua / App                     ← rewritten: scripts/computer-use-client.mjs
       │  bridge.call(method, input)        ← unchanged (Symbol pixcode.node-repl.computer-use-bridge)
       ▼
shared host: CuaRuntimePool                 ← unchanged
  └─ ComputerUseRuntime.execute({toolName, arguments, context})
       ├─ withActionPolicy (§6.2)
       ├─ ActionSettler (§6.4)
       ├─ TargetBinder (§5.5)
       └─ TargetSessionStore (§6.5)
       ▼
  14 surviving handlers (observation/pointer/keyboard-runtime/semantic)
       ▼
  BrokerClient → signed Helper
```

For S0-S4, the **Helper protocol has zero changes**: deleting the tool layer does not require deleting broker methods. Helper-side dead-method cleanup is a separate PR (§7.3), to avoid entanglement with M1 signing / M2 lifecycle.

### 6.2 `withActionPolicy`

Gather the cross-cutting concerns scattered across handlers into one decorator:

```
killSwitch.ensureRunning()          // current withKillSwitchPreflight
  → setAppDisplaySideband(target)   // current runWithTargetAppDisplayContext (PiP / Win indicator)
  → controllerLease.ensure()        // → CONTROLLER_BUSY
  → settler.wait(targetKey)
  → handler(args)
  → settler.defer(targetKey)
  → telemetry({durationMs, terminalStatus, toolName, appId})
```

The TOCTOU hardening (post-hoc rewriting of the binding target from `app_ref`'s pid / window_id) already exists; retain it. **No per-app approval dialogs are introduced.**

### 6.3 `selectText` Content Matching

The model-surface signature is `selectText(elementIndex, text, {prefix, suffix, selectionType})`; PixCode's existing one is `select_text({target, text_range:[start,length]})`.

**No Helper change is needed**: the SDK reads the element's value (through the existing `read_element`), the host locates the unique match using `prefix` / `suffix`, computes `[start, length]`, then calls the existing `element_select_text`. A non-unique match throws `NOT_SELECTABLE` with the candidate count. `selectionType` maps to a collapsed selection with `length:0`.

### 6.4 `ActionSettler`

Add an `ActionSettler` (`defer()` pushes the deadline out, `wait()` waits until the deadline), acting across all platforms and bucketed by target. Parameters: `postActionMs` between consecutive actions defaults to 100ms; the base wait before observation is about 1000ms, increasing to at most 5000ms when there are loading / busy signs. The latter is implemented in S3 with a local stability check of "element-table hash identical twice" (no Helper change needed); in S5 the Helper provides a busy signal. This is what makes deleting the `wait` tool possible (§3.5).

### 6.5 `TargetSessionStore`

Each bound target holds `{ appRef, stateId, frameId, diffBaseline, appInstructionsShown, settleDeadline }` on the host side. Uses: the basis for index/coordinate resolution, the diff baseline, reattach on `getApp` re-binding, and showing app-specific hints only once (`Set` deduplication). The lifecycle follows the runtime session, not the Worker.

### 6.6 `paste` (Native Broker Method)

**Implementation: a native Helper action, not host-side assembly.** The Helper internally completes clipboard save → write → send paste key → restore.

PixCode adds one broker method `paste` with parameters `{app_ref, target?, text, format}`, implemented natively on the Helper side (macOS NSPasteboard; Windows / Linux use their respective clipboard APIs), with save/restore completed entirely inside the Helper.

Why not host-side composition (`read_clipboard` → `write_clipboard` → paste key → restore): that would require retaining two broker clipboard primitives, which in v3.1 have no other consumers (§3.6). Putting the restore logic inside the Helper also fixes a race: between the four steps of host-side composition, the user or another process may rewrite the clipboard, and the restore would overwrite the user's new content.

Value: `typeText` goes through per-character input, has a historical macOS unicode defect, and multi-line text triggers auto-indent / auto-complete; formatted content and multi-line text should prefer `paste`.

**Scheduling impact**: `paste` depends on Helper changes, so it lands in S0c (the protocol-slimming PR), not S1. `md` / `html` need multi-flavor pasteboard support — S0c does only `text`; passing `md`/`html` throws `ACTION_UNAVAILABLE` with a downgrade hint, completed in S5.

### 6.7 Key Alias Normalization

The model has priors for xdotool / keysym-style key names. Add a normalization layer before `findUnsupportedKeyToken`:

| Input alias                                        | Canonical token                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `Return` `Enter` `KP_Enter`                        | `return`                                                                              |
| `Control_L` `Control_R` `Control` `Ctrl`           | `ctrl`                                                                                |
| `Alt_L` `Alt_R` `Meta_L`                           | `alt`                                                                                 |
| `Super_L` `Super_R` `Super`                        | `cmd` (darwin) / `super` (linux) / `win` (win32)                                      |
| `Shift_L` `Shift_R`                                | `shift`                                                                               |
| `Escape`                                           | `esc`                                                                                 |
| `Prior` / `Next`                                   | `pageup` / `pagedown`                                                                 |
| `period` `comma` `greater` `slash` `minus` `equal` | `.` `,` `>` `/` `-` `=`                                                               |
| `KP_0`…`KP_9`                                      | Needs Helper mapping; when missing, throw a clear error rather than silently dropping |

Input-side compatibility only; the internal token set and cross-platform modifier rules are unchanged (macOS `cmd`, Linux / Windows `ctrl` — the documentation continues to state this explicitly).

### 6.8 Files to Add / Modify / Delete

| File                                                                      | Change                                                                                                                            |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `z-code .../pixcode-cua-plugin/scripts/computer-use-client.mjs`           | **Rewrite**: `cua` global, `Target`/`App`, automatic emit, error mapping, `cua.computer` (14), undocumented members               |
| `z-code .../pixcode-cua-plugin/docs/computer-use.md`                      | Rewrite as the v3.1 reference (remove the browser half + per-cell bootstrap section)                                              |
| `z-code .../pixcode-cua-plugin/skills/computer-use/SKILL.md`              | Rewrite                                                                                                                           |
| `pixcode-cua/plugin/skills/computer-use/SKILL.md`                         | Rewrite (producer source of truth)                                                                                                |
| `pixcode-cua/src/tools/zoom.ts`                                           | **Delete** (480 lines)                                                                                                            |
| `pixcode-cua/src/broker/server/electronDisplaySelection.ts`               | **Delete** (S0c; the screen-selection state layer; topology stays in `lib/display-topology.ts`)                                   |
| `pixcode-cua/src/tools/manifest.ts`                                       | `TOOL_NAMES` 30 → 14; `APP_ASSOCIATION_MODE_BY_TOOL` in sync                                                                      |
| `pixcode-cua/src/tools/tier-table.ts`                                     | `TIER_TABLE` / `READ_ONLY_TOOLS` / `SAFETY_CONTROL_TOOLS` in sync (`left_mouse_up` leaves SAFETY_CONTROL)                         |
| `pixcode-cua/src/tools/schemas/{observation,pointer,keyboard,runtime}.ts` | Delete the 16 tools' schemas; delete `detail` / `repeat` / `amount`                                                               |
| `pixcode-cua/src/tools/{observation,pointer,keyboard-runtime}.ts`         | Delete the corresponding handlers; remove the repeat branches from `type`/`key`                                                   |
| `pixcode-cua/src/targeting/format.ts`                                     | compact unconditionally carries `actions`, never carries `bounds`; delete the `detail` branch (§3.3)                              |
| `pixcode-cua/src/targeting/frame-registry.ts`                             | No longer retain exact raster bytes for zoom; remove the `zoom` hint from error copy                                              |
| `pixcode-cua/src/targeting/session.ts`                                    | Delete the `selectedDisplayId` state                                                                                              |
| `pixcode-cua/src/tools/observation.ts`                                    | Open up delta: all three states map to a complete internal AppState; remove the two unconditional `force_full:true` (:644, :1092) |
| `pixcode-cua/src/broker/server/axReadOnly.ts`                             | delta / no_change responses fill in the full `elements` table + issue a new `state_id`                                            |
| `pixcode-cua/src/runtime/action-settler.ts`                               | Add (§6.4)                                                                                                                        |
| `pixcode-cua/src/runtime/target-session-store.ts`                         | Add (§6.5)                                                                                                                        |
| `pixcode-cua/src/tools/action-policy.ts`                                  | Add (§6.2), replacing the `withKillSwitchPreflight` call sites                                                                    |
| `pixcode-cua/src/tools/target-binder.ts`                                  | Add (§5.5)                                                                                                                        |
| `pixcode-cua/src/broker/types.ts` / `ipcVersion.ts`                       | **S0c**: `BROKER_METHODS` 63 → 49; IPC version 1 → 2 (§7.3)                                                                       |
| Helper native layer                                                       | **S0c**: delete native exports that lost their consumers; add native `paste` (one per platform, §6.6)                             |
| `pixcode-cua/src/tools/keyboard-runtime.ts`                               | Key aliases (§6.7); `select_text` content matching (§6.3)                                                                         |
| `pixcode-cua/src/tools/legacyToolMap.ts`                                  | Add two columns: `computer` (the surviving 14) and `v3`; deleted tools marked `removed` + replacement path                        |
| `pixcode-cua/docs/cua-30-tool-e2e-validity.md`                            | **Rename + change content**: 30 → 14, shrink the `FULL_SURFACE_ORACLE_CHECKS` set, state the unfreezing rationale (§4.3)          |

---

## 7. Compatibility, Cleanup, and Tests

### 7.1 Compatibility Channels

1. **`cua.computer.*`**: the surviving 14 methods, with schemas and return envelopes retained verbatim.
2. **`agent.computerUse`**: retained for one version as an alias of `cua`, deleted in S5.
3. **`legacyToolMap`**: deleted tools marked `removed` + replacement path, used only for read-only parsing and troubleshooting of historical transcripts, no longer executed.

### 7.2 Deletion Cleanup Checklist (S0's Actual Workload)

| Consumer                                                                            | What must be done                                                                                                                      |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `test/manifest.test.ts` 4-way drift gate                                            | Baseline 30 → 14; the four sides must still agree                                                                                      |
| `test/tier-table.test.ts` / `annotations.test.ts`                                   | Sync                                                                                                                                   |
| `docs/cua-14-tool-e2e-validity.md` (normative)                                      | `protocol.all_30_tools_have_passing_oracles` → 14; delete the corresponding `FULL_SURFACE_ORACLE_CHECKS` entries; state the unfreezing |
| `evals/pixcode-gui-eval/`                                                           | Delete or rewrite scenarios targeting deleted tools (the C18 full-surface coverage case is affected most)                              |
| `scripts/cua_act_verify*.py` + `docs/cua-act-verify-{,windows-,linux-}scenarios.md` | Sweep all three platforms' scenarios; `hold_key` / `wait` / `select_text` appear in scenarios and must be rewritten into the new forms |
| `scripts/windows-*-live-smoke.mjs` / `verify_linux_*.mjs`                           | Sync                                                                                                                                   |
| `test/legacy-tool-map.test.ts`                                                      | Add `removed` assertions                                                                                                               |
| Remaining `docs/`                                                                   | Paragraphs referencing deleted tools                                                                                                   |

### 7.3 Broker Protocol Slimming (S0c, in Scope for This Round)

The deletion list is in §3.6: 15 deleted + 1 added (`paste`), optionally 6 more test probes. **A standalone PR**, but **no longer deferred to the end** — `paste` depends on it, so it comes before the SDK refactoring.

To change together:

| Item                                            | Change                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/broker/types.ts`                           | `BROKER_METHODS` 63 → 49; `READ_ONLY_BROKER_METHODS` removes deleted entries in sync                                                                                                                                                                                  |
| `src/broker/ipcVersion.ts`                      | `CUA_BROKER_IPC_VERSION` 1 → 2 (the `ipcVersion.ts` comment already mandates a bump when methods are added/removed)                                                                                                                                                   |
| `src/broker/server/electronInputHandlers.ts`    | Delete the `move_to` / `mouse_down` / `mouse_up` / `key_down` / `key_up` / `type_text_into_current_focus` / `read_clipboard` / `write_clipboard` handlers; add `paste`                                                                                                |
| `src/broker/server/electronNativeBackend.ts`    | Delete the `screenshot` / `list_displays` / `set_display` / `cursor_position` / `screen_size` / `get_skyshot` / `click_element_at_point` handlers                                                                                                                     |
| `src/broker/server/electronDisplaySelection.ts` | Delete entirely (topology stays in `lib/display-topology.ts`)                                                                                                                                                                                                         |
| Native layer                                    | Delete the corresponding addon exports (`moveTo` / `mouseDown` / `mouseUp` / `keyDownGlobal` / `keyUpGlobal` / full-screen `screenshot` / the display-enumeration parts used only for screen selection); add native `paste` (one each for NSPasteboard / Win / Linux) |
| `test/broker/*`                                 | `types.readOnlyMethods.test.ts` etc. updated to the new list                                                                                                                                                                                                          |
| Cross-version compatibility                     | Old Helper + new host goes through `version_mismatch` (no retry, prompt to upgrade), already an existing M2 path                                                                                                                                                      |

**Rollback granularity**: S0c is a standalone commit / PR. Rolling it back also rolls back `paste`, so S1's `paste`-related tests must skip rather than fail when `paste` is absent.

### 7.4 Contract Test Change List

| Test                                                    | Current assertion                                                        | Change                                                                                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `z-code .../pixcode-cua-plugin/tests/sdk.node-test.mjs` | `METHOD_NAMES.length === 30`                                             | Change to: `cua.computer` has 14 entries + `Target` has all 12 members + `cua` has no browser members                                                                                |
| Same as above                                           | Action results contain `action_sent` / `dispatch_status`                 | Success resolves to `undefined`; `possibly_sent` rejects with `actionSent === true`                                                                                                  |
| `pixcode-cua/test/skill-keyboard-contract.test.ts`      | Pins `nodeRepl.write(nextState.text)`, `return_state="none"`, 22KB limit | Change to pin "observation methods auto-display", "no writing observation results again", "per-cell bootstrap"                                                                       |
| `pixcode-cua/test/observation-tools.test.ts`            | delta / no_change → `null`                                               | Invert: all three states return a complete internal AppState                                                                                                                         |
| New                                                     | ——                                                                       | Surface exact assertions (§7.5), `target-binder.test.ts`, `action-settler.test.ts`, `key-alias.test.ts`, `paste.test.ts`, `error-mapping.test.ts`, `compact-carries-actions.test.ts` |

### 7.5 Surface Gate

`apps/pixcode-cli/packages/pixcode-cua-plugin/tests/sdk.node-test.mjs` makes exact surface assertions on the model-visible surface:

1. `Target`'s 12 interaction-surface members **exist with positional parameters in the same names and order**;
2. Relative to the core interaction surface, **additions may only be** optional option keys or trailing optional parameters, or allowlisted members (current allowlist: `cua.requestAccess`, `cua.stop`, `cua.computer`); **the number of additional members on `Target` must be 0**;
3. No browser members exist on `cua`, and `State` has no `browsers` key.

An addition outside the allowlist fails the test, forcing the next person to change the API to decide explicitly.

### 7.6 Bootstrap Template

```js
const root =
  process.env.PIXCODE_CUA_PLUGIN_ROOT ??
  process.env.PIXCODE_PLUGIN_ROOT ??
  process.env.CLAUDE_PLUGIN_ROOT;
const { join } = await import("node:path");
const { pathToFileURL } = await import("node:url");
const { setupComputerUseRuntime } = await import(
  pathToFileURL(join(root, "scripts", "computer-use-client.mjs")).href
);
await setupComputerUseRuntime({ globals: globalThis }); // assembles globalThis.cua

const app = await cua.getApp("Notes");
await app.click(42);
await app.getAXState();
```

`setupComputerUseRuntime` is idempotent and must run in every cell. `cua.getState()` is called only when the app list is needed; reference documentation is fetched on demand (`agent.documentation.get("computer-use")`), with no first-use push.

---

## 8. Phased Implementation

| Stage             | Content                                                                                                                                                       | Acceptance                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S0a**           | **Independent small PR**: compact unconditionally carries `actions`, never carries `bounds`; delete `detail` (§3.3)                                           | `compact-carries-actions.test.ts`; `perform_action` no longer needs `detail:"full"`                                                                      |
| **S0b**           | **Tool surface slimming 30 → 14** (§3.2 / §3.4 / §3.5) + full cleanup (§7.2) + unfreezing documentation (§4.3)                                                | 4-way drift gate baseline 14 with all four sides agreeing; evals / act-verify / smoke all green; `pnpm typecheck` passes after `zoom.ts` deletion        |
| **S0c**           | **Broker protocol slimming 63 → 49 + native `paste`** (§3.6 / §7.3), including the native layer and `electronDisplaySelection.ts` deletion, IPC version 1 → 2 | Old Helper + new host goes through `version_mismatch`; three-platform Helper builds pass; `paste` (text) has a real paste oracle                         |
| **S1**            | `cua` global + `Target`/`App` + `TargetBinder` + `TargetSessionStore` + error mapping + `cua.computer`                                                        | `sdk.node-test.mjs` surface assertions green (`Target` additional members 0); `error-mapping.test.ts` covers all codes                                   |
| **S2**            | Automatic emit + first-use documentation disclosure + delta opened up (Helper fills in `elements` and new `state_id`)                                         | Same-task observation tokens down ≥60% vs S1; `no_change` no longer triggers force_full; no duplicate output                                             |
| **S3**            | `ActionSettler` + `withActionPolicy`                                                                                                                          | All "the model waits itself" wording removed from SKILL; act-verify pass rate does not drop                                                              |
| **S4**            | `selectText` content matching, key aliases, `getWindow` (stays undocumented) / `elements` (promoted to documented); §4.2 trade-off measured                   | 4 groups of new unit tests + one new act-verify scenario per platform; produce the conclusion on whether `elements()` is promoted to a documented member |
| **S5**            | SKILL / `computer-use.md` / legacyToolMap / provenance sync; gray release; delete the `agent.computerUse` alias; `activate_window`; `paste`'s `md`/`html`     | Contract tests all green; `pnpm typecheck` `pnpm lint`; GUI eval does not regress                                                                        |
| **S6** (optional) | Delete the 6 `pip_live_probe_*` test probes (63 → 43), busy signal, `numpad` keysym                                                                           | ——                                                                                                                                                       |

S0a can start immediately and depends on no model-surface decisions. Doing S0b first halves the change surface for everything after. S0c must precede S1 because `paste` depends on it. Gray-release switch `PIXCODE_CUA_SDK_SURFACE=v1|v3` (default v1; flip to v3 after the observation period).

---

## 9. Risks

| Risk                                                                                                    | Countermeasure                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| After deleting 16 tools + 15 broker methods, one turns out to be genuinely needed                       | **Restoration cost is already substantial**: schema + handler + broker method + three-platform native implementations must be re-added + one more IPC version bump. So every item's deletion rationale and replacement path is on record (§3.2-3.6, Appendix B); S0b and S0c are separate PRs for whole rollback. Review confirmed acceptance of this cost |
| Losing "hold → observe → release" and clipboard reading                                                 | Review already confirmed acceptance (§3.5). No broker primitives kept "just in case"                                                                                                                                                                                                                                                                       |
| Losing full-screen observation                                                                          | Replaced by `listApps()` + `getApp()`; macOS system UI are all processes with AX                                                                                                                                                                                                                                                                           |
| Small text unreadable after deleting zoom                                                               | Quantify the actual per-app screenshot scaling rate in S0b. If scaling is truly severe, the right fix is tuning the per-app screenshot budget, not restoring zoom                                                                                                                                                                                          |
| Rolling back S0c also rolls back `paste`                                                                | From S1 on, `paste` tests skip rather than fail when the `paste` method is absent (§7.3)                                                                                                                                                                                                                                                                   |
| Native `paste` written once per platform: more work and regression surface than host-side composition   | In exchange: two fewer broker primitives + the restore race fixed (§6.6); S0c does only `text`, `md`/`html` deferred to S5                                                                                                                                                                                                                                 |
| `getAXState()` returning string adds a round trip to "discover elements"                                | `app.elements()` as the fallback; S4 already concluded promotion to a documented member (§4.2)                                                                                                                                                                                                                                                             |
| `possibly_sent` changing from a text hint to a throw may make Electron/Chromium throw at high frequency | S1 first only **counts** (resolve as before + instrument frequency); flip only after the baseline is confirmed; keep `PIXCODE_CUA_POSSIBLY_SENT=throw\|warn`                                                                                                                                                                                               |
| After opening up delta, the model reuses stale indices                                                  | delta also issues a new `stateId`; indices are resolved by the SDK with the current `stateId`; stale uniformly fail-closed (stricter than today)                                                                                                                                                                                                           |
| Automatic emit and the host structured sink double-writing causes duplicate output                      | Keep the existing `hostProjectionResult` / `imageAuthorityResult` boundary; extend `format-model-facing-budget.test.ts` with a duplicate check                                                                                                                                                                                                             |
| "Bindings do not cross cells" misread as "state is lost"                                                | The documentation states explicitly "re-`getApp` every cell; UI state and stateId are retained by the host"; reattach outputs one line only                                                                                                                                                                                                                |
| Unfreezing the 30-tool contract weakens drift prevention                                                | The gate is retained; only the baseline changes; the unfreezing rationale and deletion list go into the normative document and commit message                                                                                                                                                                                                              |
| `getApp` semantics on Windows / Linux inconsistent with macOS                                           | PixCode does **not** throw on non-macOS (three-platform uniformity is an existing advantage); missing capabilities go through typed errors: Linux with no AX elements → `ELEMENT_UNAVAILABLE`; Linux/Windows keyboard without pid targeting → `FOREGROUND_REQUIRED`. `cua.computer.target` exposes the platform for model branching                        |

---

## Appendix A: v3.1 Use Cases

```js
// ── Recipe 1: bind → act → observe
const app = await cua.getApp("Notes"); // displays the initial full tree
await app.click(42);
await app.typeText("hello");
await app.pressKey("Return");
await app.getAXState(); // auto-displays the diff

// ── Recipe 2: coordinate fallback (canvas / Electron / no AX elements)
const app2 = await cua.getApp("Figma");
const png = await app2.getScreenshot(); // per-app screenshot; establishes the internal frameId and displays
await app2.click([640, 240]); // pixels taken from this raster
await app2.getAXStateAndScreenshot();

// ── Recipe 3: PixCode additions (in option bags only)
await app.click(42, { mouseButton: "right", modifiers: "cmd", strategy: "a11y" });
await app.pressKey("Return", { holdSeconds: 0.5 });
for (let i = 0; i < 3; i++) await app.pressKey("Down"); // replaces the deleted repeat
await app.paste("multi-line\ncontent");

// ── Recipe 4: escape hatch (multi-window)
const wins = await cua.computer.list_windows({ app_ref: { name: "Preview" } });
const w = await cua.getWindow("Preview", wins[1].window_id); // undocumented member
await w.click(7);
await w.getAXState();

// ── Recipe 5: error handling
try {
  await app.performSecondaryAction(7, "Show Menu");
} catch (e) {
  if (e.code === "ACTION_UNAVAILABLE") {
    await app.getAXState({ disableDiffing: true }); // compact already carries actions; see the legal values
  } else if (e.code === "CONTROLLER_BUSY") {
    nodeRepl.write(`another PixCode Computer Use session owns control: ${e.details.owner}`);
  } else if (e.actionSent) {
    await app.getAXState(); // may have landed; look at the state before deciding
  } else throw e;
}
```

---

## Appendix B: Disposition of the 30 Tools

| Tool                       | Disposition                          | Replacement path                                                                  |
| -------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| `list_apps`                | **Keep**                             | `cua.listApps()`                                                                  |
| `open_application`         | **Keep** (escape hatch)              | `getApp` already launches transparently; `activate` goes through the escape hatch |
| `list_windows`             | **Keep** (escape hatch)              | `cua.getWindow()` (undocumented)                                                  |
| `get_app_state`            | **Keep**                             | `app.getAXState()` / `getAXStateAndScreenshot()` / `getScreenshot()`              |
| `left_click`               | **Keep**                             | `app.click(t, opts)`                                                              |
| `scroll`                   | **Keep**                             | `app.scroll(t, dir, pages)`                                                       |
| `left_click_drag`          | **Keep**                             | `app.drag(from, to)`                                                              |
| `type`                     | **Keep**                             | `app.typeText(text)`                                                              |
| `set_value`                | **Keep**                             | `app.setValue(i, v)`                                                              |
| `select_text`              | **Keep** (escape hatch = range form) | `app.selectText(i, text, opts)`                                                   |
| `key`                      | **Keep** (remove `repeat`)           | `app.pressKey(key, opts)`                                                         |
| `perform_action`           | **Keep**                             | `app.performSecondaryAction(i, a)`                                                |
| `request_access`           | **Keep**                             | `cua.requestAccess()`                                                             |
| `stop_computer_control`    | **Keep**                             | `cua.stop()`                                                                      |
| `screenshot` (full-screen) | **Delete**                           | `app.getScreenshot()` (per-app)                                                   |
| `zoom`                     | **Delete**                           | None (tune the per-app screenshot budget)                                         |
| `list_displays`            | **Delete**                           | None (per-app capture works by the window's screen)                               |
| `switch_display`           | **Delete**                           | Same as above                                                                     |
| `cursor_position`          | **Delete**                           | None (pure diagnostics)                                                           |
| `wait`                     | **Delete**                           | SDK built-in settler                                                              |
| `double_click`             | **Delete**                           | `click(t, {clickCount: 2})`                                                       |
| `triple_click`             | **Delete**                           | `click(t, {clickCount: 3})`                                                       |
| `right_click`              | **Delete**                           | `click(t, {mouseButton: "right"})`                                                |
| `middle_click`             | **Delete**                           | `click(t, {mouseButton: "middle"})`                                               |
| `hold_key`                 | **Delete**                           | `pressKey(key, {holdSeconds})`                                                    |
| `mouse_move`               | **Delete**                           | None; broker `move_to` deleted with it                                            |
| `left_mouse_down`          | **Delete**                           | `drag(from, to)`; broker `mouse_down` deleted with it                             |
| `left_mouse_up`            | **Delete**                           | Same as above; broker `mouse_up` deleted with it                                  |
| `read_clipboard`           | **Delete**                           | None; broker method deleted with it                                               |
| `write_clipboard`          | **Delete**                           | `app.paste(text)` (native broker `paste`); old broker method deleted with it      |

14 survive, 16 deleted. Of the deleted items, 9 have equivalent replacements, 5 (the full-screen pixel cluster) have their capability covered by the per-app path, and 2 (`read_clipboard`, the hold class) are capability reductions confirmed accepted in review.

The broker protocol syncs 63 → 49 (15 deleted + native `paste` added), optionally 6 more test probes deleted to reach 43. See §3.6.
