# Built-in Browser: Design Tools

Date: 2026-11-03
Status: Implemented

In the built-in browser, click-select references, edit values, switch variants, and turn pages on HTML design mockups / slides: a click-selected element enters the composer as a reference, and the user hands it to the Agent in one sentence;
values changed in the properties panel are explicit changes, written straight back to the local HTML source file, with Cmd/Ctrl + Z to undo (11-05 user feedback).
For the prerequisite capability, see [Element selection with screenshots and auto-refresh](2026-11-03-browser-element-screenshot-and-live-reload-spec.md).

## 1. Components

| Part                   | Location                                                                                                                    | Responsibility                                                                                                                                                                                                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design runtime         | `packages/design-runtime` (`@pixcode/design-runtime`, pure TS, no React, no host dependencies)                              | Script injected into the page: fixed commands, selection box, design-mockup signals; element location / unique selectors (the element-selection script reuses the same copy); host-side parsing and limits; pure functions such as CSS variables → controls and WCAG contrast |
| Source write-back      | `packages/design-runtime/src/sourceEdit.ts` (parse5, host side only)                                                        | Finds that element / CSS variable declaration from the page in the HTML source and changes only its `style` attribute, text, or variable value, leaving the rest of the file's bytes untouched                                                                                |
| Page → host forwarding | `packages/desktop/src/preload/embeddedBrowserDesignBridge.ts` (fixed guest preload for the built-in browser)                | Validates the origin, namespace, and size of page `postMessage` calls and forwards them to the host with `sendToHost`                                                                                                                                                         |
| Communication          | `packages/ui/src/browser-use/useBrowserDesignRuntime.ts`                                                                    | Signal probing, injection, receiving events via `ipc-message`, sending commands via `executeJavaScript`                                                                                                                                                                       |
| State and actions      | `packages/ui/src/browser-use/useBrowserDesignMode.ts`                                                                       | The single owner of whether the design tools are shown, the selection set, the panel, variants, and page numbers (one per browser tab)                                                                                                                                        |
| File writing and undo  | `packages/ui/src/browser-use/useBrowserDesignSourceWriter.ts` + `IFileService.readDesignSourceFile / writeDesignSourceFile` | Reads the source, computes the change, writes it back with a "the file is still the one that was read" check; undo / redo stack                                                                                                                                               |
| UI                     | `BrowserDesignToolbar.tsx`, `BrowserDesignInspector.tsx`                                                                    | Design tool row; the properties panel fixed on the right side of the canvas                                                                                                                                                                                                   |
| Into the composer      | Web element references (`dispatchWebElementContextAddToChat`, `inline: true`) + `ElementMentionSyncPlugin`                  | Click-selected elements enter the composer body as tokens, with screenshots hidden and sent with the message (all pages in human tabs use this; Agent tabs still use the original element cards)                                                                              |

## 2. Communication

```text
Host (renderer)                                         Page (guest)
  dom-ready / did-stop-loading ──signals script──▶  Read data-pixcode-design, :root CSS variables, data-variant, section.slide
  When the runtime is needed, dom-ready ─────install script─────▶  window.__pixcodeDesignRuntime (reuse if the same version is already installed)
  run(command) ──────────────executeJavaScript───▶  set-mode / set-selection / set-element-style / set-element-text /
                                                     set-css-variables / set-variant / go-to-slide / locate-for-capture /
                                                     end-capture / read-info / read-document-token / dispose
  ipc-message(DesignEvents) ◀─sendToHost─ preload ◀─ window.postMessage({ __pixcodeDesign: 1, events })
                                                     selection-changed / slide-changed / mode-changed
  ipc-message(DesignUndoShortcut) ◀─sendToHost─ preload keydown (capture, isTrusted, target is not a page input)──▶  Host undo / redo write-back
```

- The preload forwards only messages where `event.source === window`, carrying `__pixcodeDesign: 1`, with `events` a non-empty array and a serialized size of at most 256 KB
  (the constant is in shared's `EMBEDDED_BROWSER_DESIGN_BRIDGE`, the channel in `EmbeddedBrowserWebviewChannels.DesignEvents`).
  The Coding Plan webview uses a different preload and is unaffected.
- Page scripts can still forge such messages: on the host side, `parseDesignRuntimeEvents` / `parseDesignPageInfo` / `parseDesignPageSignals`
  validate field by field, and all strings and arrays are truncated per `DESIGN_PAGE_LIMITS`. A forged selection can at most become an element reference the user can see and delete;
  a forged source path can at most make the write-back fail to find the element (write-back changes only the element in the source whose path, tag, id, class, and sibling count all match).
- The runtime is injected when the design tools are shown, or when a human tab has click-selection open (on ordinary web pages it is removed as soon as click-selection exits). It is re-injected after `dom-ready`:
  when the same page refreshes, the host pushes the mode, selection (by selector), CSS variable previews, and current variant back to the page; when navigating to another page it exits click-selection,
  collapses the panel, clears the selection, and resets the variant; single-page-app route changes (pushState, back/forward) do not re-inject, but a changed address likewise exits click-selection (a transient fallback to about:blank when reading the address fails does not count as a page change). Late injection results from an old page are discarded. When the runtime is removed it calls `dispose`: removing overlays, restoring CSS variable previews, and making all variants visible again.

## 3. Entry point and when it appears

- The design tools appear only on design-mockup pages (design artifacts): the page carries `<html data-pixcode-design>`; or it is a local page (`file://`, `localhost`, `127.0.0.1`)
  with CSS variables in a `:root` / `html` rule, `[data-variant]`, or `section.slide`. Many ordinary sites also declare `:root` variables, so those three signals are only checked for local pages.
- The address-bar "Select element" in human tabs is the same click-selection on every page (click again or press Esc in the page to exit), replacing the original element picker
  (11-06 product decision: one button, one logic; the original picker only gave the model element info, the new click-selection gives the same and can also edit directly).
  Selecting does not switch the layout (the conversation stays in a left/right split, 11-11 user feedback); on design-mockup pages an "Adjust panel" floats at the top right, while on ordinary web pages the element is only added to the composer with no panel; whether editing is possible is decided by the page: local HTML files are edited in the panel and written back to source,
  while other pages (ordinary sites, localhost dev servers) get a read-only panel with the hint "You can only view here; to make changes, tell the Agent in the composer".
- Design-mockup pages additionally get the design tool row (variants, page turning, adjust-panel toggle), a dark dotted canvas, and stage-style de-framing; ordinary web pages do not.
- The Agent's Browser Use tab: still the original element picker (click an element and an "N web elements" tag appears above the composer).
- Only browser tabs opened for human users probe for design-mockup signals.

When the design toolbar runs out of space, size controls wrap to the next row first at their full width; when a control group itself is wider than the sidebar, its inner controls keep wrapping and must not be squeezed outside the toolbar; narrow-window acceptance must be measured with the sidebar visible — zero size does not count as reachable.

### Design plugin dependency (2026-11-09)

- The built-in Design plugin is off by default; saved explicit choices by the user and project are preserved. Design probing, the tool row, and click-selection in the human Browser open only after Design is effectively enabled in the current workspace.
- Clicking "Select element" first reads the current workspace's plugin state. When Design is not installed or not enabled, it shows the shared confirmation dialog: "Design plugin required" / "Selecting elements requires installing and enabling the Design plugin. Please go to the plugin page to finish setup." The buttons are "Cancel" and "Go install".
- Confirming only navigates to Design's plugin detail page; it does not auto-install, enable, or enter click-selection. Cancel, Esc, and closing the dialog all stay in the browser; after enabling, clicking again works.
- A failed query shows a read-failure hint and is not treated as the plugin being missing. If the user leaves the current tab, switches workspace, or changes page during the query/dialog, the old request is cancelled and cannot open a new page or enable click-selection on the old page. Install/enable/disable refresh through the existing plugin change channel; disabling removes the design runtime and clears temporary selection state, keeping references already in the composer.
- The Agent Browser Use ordinary element-reference picker and free-size features keep their existing capability boundaries. Web/mobile have no separate built-in browser, so no new entry point is added; the shared dialog supports light/dark themes, Chinese and English, and narrow screens.

```text
Click Select element → current workspace CLI plugin state
  ├─ Enabled → current tab enters click-selection
  ├─ Not installed/not enabled → install prompt → Confirm → Design plugin detail page
  │                              └─ Cancel → current page
  └─ Query failed → show failure hint, stay unselected
Plugin install/enable/disable → existing change notification → workspace query projection → design runtime
```

Acceptance: off by default, a user's explicit enable stays effective; clicking while not enabled selects nothing, and cancel/confirm navigates; after enabling on the detail page, returning to the original Browser allows click-selection; after disabling, the old design runtime is removed; while loading or switching targets, stale results are not used. Candidate case: `plugins/marketplace/manual-review/pending/plugin-design-builtin.test.ts`; the existing BU-E2E-021/022/023 explicitly prepare Design as enabled.

## 4. Click-selection = element tokens in the composer body (like Goal / Skill)

1. In click-selection, clicking an element selects it (replacing the previous selection); Shift + click adds it to / removes it from the selection. Clicking text or an icon inside a button / link selects the button itself.
   A selection box is drawn around each selected element on the page, and with multiple selections the numbers 1, 2, 3 (selection order) sit outside the box's top-left corner, above all boxes; pressing the mouse during click-selection does not select page text (Shift + click will not select a span of text). The panel's "Select outer" swaps the primary selection for its outer element.
2. The selection set is exactly the element tokens in the composer body (11-05 feedback, like selecting a Goal / Skill): each selected element is a token with a pointer icon
   (`PromptMentionNode`, category `elements`), inserted at the end of the body, with text and line breaks able to be interspersed and edited afterwards. On send it serializes to
   `[@element name](pixcode-element://reference id)`, and the same element in the web-element block at the end of the message carries `Reference: pixcode-element://reference id`, which the model uses to match them up;
   in history messages it renders back as an element token from the same link. Element screenshots are pre-uploaded and sent with the message as usual, but no thumbnail appears in the attachment row (failed uploads display as usual).
   Token/reference-list sync lives in `ElementMentionSyncPlugin` only: more references insert tokens, fewer remove them; when the user deletes a token in the body
   (programmatic clearing / clearing after send / history backfill do not count), that reference is removed and the page selection is cancelled.
   A click adds the reference (text) immediately, and the screenshot is filled in on the same reference in a serial queue (main-process frame capture can take ten-plus seconds, and when the window is occluded the page produces no frames and may never deliver one);
   page commands and screenshots both have caps (3 s / 20 s), on timeout only text is carried, and no stuck step blocks later click-selection; each new document gets a new queue generation.
   After being sent with a message, only the reference is forgotten and the selection stays; clicking the same element again references it anew.
3. Exiting click-selection only collapses the selection boxes; references already in the composer stay; clicking an element afterwards is a new selection.
4. With no composer able to receive (a read-only pane, no conversation, or a composer that does not accept references), selection and value editing still work, with a one-time hint "There is currently no composer that can receive this" (shown once per click-selection round: re-reads of the selection caused by write-back or undo within the same round do not re-show it; it resets on exiting click-selection, changing page, or a reconciliation in which all references are accepted).

## 5. Adjust panel (floating at the canvas top right; value edits write straight back to the source file)

1. The "Adjust panel" (renamed from "Design" on 11-06: "Design" was unreadable) is a card floating at the canvas top right (`BrowserDesignInspector`, not filling a column, height following content with internal scrolling when it overflows, 11-05 feedback),
   modeled on Figma's Design panel:
   the title is the element type (section / text / button…, "N selected" for multi-select), and the sections are Layout (W × H read-only, four-side padding) / Appearance (opacity, corner radius) /
   Text (font weight, font size, alignment; buttons additionally get text color) / Fill (text color for text-like elements, background otherwise) / Variables; fields always show borders, and the border changes color on hover / focus. It opens when an element is clicked (reopening even if previously closed; it does not open on first entering click-selection before anything is selected), and the tool-row button toggles it. Selecting an element does not enter the full view (11-11 user feedback: the conversation got squeezed into a bottom-right floating window with no visible content); in half-screen the panel floats on the right side of the canvas and collapses when click-selection exits. While the panel is open the prototype's size and position do not change (every preset fits the whole page and centers in the canvas), with the panel floating at the canvas top right; when the canvas is narrower than 720px the panel goes 256 → 192px to cover less of the prototype. Users who need a larger canvas enter the full view themselves (on 11-05 selection was changed to enter full view, withdrawn on 11-11). Being able to write back is the default, so the panel does not explain it further; it states the reason only when write-back is impossible.
   With a selection, the upper half is element properties and the lower half page variables; with no selection there are only page variables. Numbers first, no sliders (designers are sensitive to numbers).
2. Element properties (with multi-select, the values of the last-clicked element are shown, and changes apply to all selected elements):
   - Number fields: Enter / blur commits after input, ↑↓ nudge (Shift × 10), dragging the left label changes the value.
   - Color (fill, text color, color variables) is one row of "swatch | hex | opacity %": the swatch pops up the page's `:root` color variables + a custom color picker;
     At 100% opacity it writes `#RRGGBB`, otherwise `rgba()`.
   - Text content: with a single selection where the element in the source contains only text, the "Text" section shows a text field (Enter or blur commits).
   - No direct editing on the page (!3450 CR-01): page scripts can forge messages to the host, so operations that cause write-back all live on the host side — panel fields and
     real key presses received by the preload; page messages cover only selection, page turning, and exiting click-selection. The earlier double-click text editing and drag-the-dot whitespace editing are gone.
3. Write-back: the page previews immediately first, and the source file is written on commit:
   - Only for local HTML files (`file://…/*.html|htm`). The runtime gives the tag, index, and sibling count at each level from `<html>` down to the element (not counting the runtime's own nodes),
     the host parses the source with parse5 and walks the same path; it counts as found only when the tag and sibling count match at every level and the last level's id / class also match;
     then it changes only the `style` attribute in that element's start tag (merging the changed declarations, inserting it if absent), and text is replaced only when the element in the source contains only text.
   - Page variables change the value of that declaration in a `:root` / `html` rule inside `<style>`; if it is not found or found in more than one place, nothing is written.
   - When not found (script-generated elements, the page is not a local file, localhost dev servers), the panel shows "You can only view here; to make changes, tell the Agent in the composer"
     (script-generated elements and non-UTF-8 files each carry their own reason), and the number fields are read-only.
   - Only losslessly round-trippable UTF-8 files are accepted (BOM included): if strict decoding fails (GBK etc.) the file counts as unreadable, the panel is read-only and states the reason, and not one byte of the file changes.
   - Both the before and after values for text edits come from `textContent` (not the rendered `innerText`, to avoid writing `text-transform` and whitespace-collapsing results into the source).
   - The text field appears only with a single selection where the element in the source contains only text (elements with span / strong can change style but not text); line breaks are written as text line breaks rather than `<br>`, and remain editable after write-back.
     Text read back from the page is truncated to 6000 characters, and elements truncated at the cap get no text field, to avoid replacing a whole passage with a truncated value (!3450 CR-03).
   - Style merging: when the same declaration appears multiple times (`color: red; color: blue`), the first is replaced with the new value and the rest of the same name are removed, so later old values do not keep taking effect.
     When the originally effective declaration carries `!important`, the new value keeps `!important` (the page preview is likewise set at the original priority); the panel does not change priority.
     When a related shorthand / longhand carries `!important` (`background` when writing `background-color`, `padding-top` etc. when writing `padding`),
     the new value also carries `!important` and moves to the end (at equal priority the later one wins), and the preview is set to important by the same rule, so source and preview agree.
   - Writes are checked: `writeDesignSourceFile` writes only while the file content is still the one that was read, otherwise it gives up and shows a hint (the Agent or someone else just changed it); read/write errors (permissions etc.) get their own hint.
     "Read, compare, write" is serialized per file in the Host file service (shared by all tabs in the same process); when two tabs commit at once, only one succeeds and the other is told it changed.
   - On write-back failure the page rolls back: elements are restored from the style attribute and text recorded at selection time, variables from the source's current values, and the page keeps no value that was not written to source.
   - In-place writing (no temp file + rename): preserves file identity, permissions, and hard links, and replacing an in-use file on Windows does not fail either; symlinks are followed to the target file (consistent with what the page displays).
   - Changes we wrote ourselves do not trigger auto-refresh: only this tab's writes that have not yet received a change event count (recorded before writing, at most 4, with unwritten ones dropped),
     and refresh is skipped only when the file content equals one of them. With consecutive write-backs, when the first event arrives late and the file already holds the second content, it still counts as ours.
     After matching the i-th write, it and the ones before it are all consumed, and a later external change back to an already-confirmed self-written version refreshes as usual; reading different content (externally changed) voids them all.
     Duplicate notifications for the same write are deduped by the main HTML fingerprint: the main HTML fingerprint is mtime + size + content hash (other resources remain mtime + size),
     and an unchanged fingerprint means no refresh and no further self-write check; an external change with the same size and a preserved mtime has a different content hash and refreshes as usual.
     When the main HTML text cannot be read (over the write-back cap, not UTF-8, etc., where `readDesignSourceFile` refuses), it falls back to mtime + size only:
     such files cannot be written back anyway and have no self-writes, leaving only the one degradation "an external change with the same size and a preserved mtime does not refresh".
     Another tab opening the same file refreshes as usual. Selection and scroll position are not lost.
     Merged change events (multiple files changed in one debounce window) first recompute all resource fingerprints, and are skipped only when "only the main HTML changed, and this tab wrote it".
   - A write-back task records the page generation when enqueued (incremented on page change), and is voided if it no longer matches after any async step: the undo stack is not updated and the new page is untouched.
   - Write-back failure rolls the page back from the source this task actually read (consecutive commits do not also roll back the previous successful result); the pre-write text in the undo record likewise comes from the source.
4. Undo: there is no "Reset" button. When focus is in the panel (with no uncommitted input in a field) or on the page during click-selection, Cmd/Ctrl + Z undoes the last write-back and Cmd/Ctrl + Shift + Z redoes it.
   Key presses in the page are received by the guest preload in the capture phase of the isolated world (`DesignUndoShortcut`): only trusted real key presses count (`isTrusted`; a page `dispatchEvent` cannot forge one),
   `composedPath()` determines the key press's target at that moment, and if it lands in a page input / editable area (including inside open Shadow DOM; a closed shadow root is invisible from outside and counts as its host element) it belongs to the page's input undo and the host is not notified;
   the preload runs only in the main frame, so key presses in iframes do not trigger write-back undo (design mockups are single-document HTML, not edited inside iframes). It only notifies and never intercepts, and the host handles it only during click-selection on a design-mockup page:
   the file is restored only while it still holds the content after that write, with the page restored in sync; if the file has been changed by another edit, it shows a hint and clears the undo stack. The undo stack is one per tab and clears on page change.

```text
User changes a value ──▶ page preview (set-element-style)
    │ commit (Enter / blur / nudge / release)
    ▼
Read source readDesignSourceFile ──▶ sourceEdit finds element by path ──not found──▶ panel read-only + hint
    │ found
    ▼
writeDesignSourceFile(expected = content read) ──file changed──▶ give up + hint
    │ written
    ▼
Undo stack push {file, before, after, page styles before/after}; auto-refresh sees "content = a write with no event yet" and skips
```

## 6. Dark canvas

- On design-mockup pages at free size, the canvas outside the device frame is a dark infinite canvas: a `neutral-950` base + light dots at 16px spacing (pure black feels airless, 11-05 feedback).
  Ordinary web pages keep the original `background-alt`.
- Stage-style mockups do not nest frames (11-05 experience feedback): when the page has a self-backed artboard (under 70% of the page width, at least 160px in both dimensions, outermost one), nothing sits outside the artboard,
  all rendered text is light-colored (readable on the dark canvas), and the whole page content fits the viewport (no scrolling needed, otherwise with transparency the viewport boundary is invisible and overflow looks clipped), the runtime makes html / body / full-bleed outer containers transparent in the preview (injecting styles only, source untouched),
  and the host removes the viewport frame and the webview's white background so the artboard sits directly on the canvas. Pages like landing pages with dark headlines pressed directly on a light base do not count and stay as they are.
- The page background is not click-selectable: html / body / full-bleed outer containers, and on stage pages the layout containers wrapping the artboard with no background of their own, do not select on click and draw no hover box;
  holding Option / Alt and clicking still selects them (for changing the page background color).

## 7. Variants and page turning

- When the page has `[data-variant]` elements, a variant dropdown shows: "All" + each variant name (deduped in document order). Selecting a variant shows only that variant's elements
  and sets `data-pixcode-active-variant` on `<html>`; selecting "All" restores.
- When the page has `section.slide`, it shows "‹ n / N ›". Page turning scrolls the corresponding slide to the top of the viewport; when the user scrolls themselves, n updates from the slide at the viewport centerline.

### Design tool capability signal

The built-in browser's ambient state (`<in-app-browser-context>`) is collected by the desktop Host on each sendText; the same session remotely controlled from a phone
collects it too (on the main side, `listUserTabs` finds tabs by session ownership, ignoring clientMode), as does a Bot (Feishu / Lark / Weixin / Telegram / Discord / WeCom, direct and group chats) driving the same session,
but the design tools can only be operated in a desktop window. So only when the input source is desktop (the Host's trusted clientMode-injected `inputOrigin: "desktop"`)
and not Bot input (the command envelope clientId has no `bot:` prefix; the Host uses `bot:<botId>:<chatId>:<userId>` for all Bot-channel direct and group input. Bot input's inputOrigin is a telemetry semantic and is also recorded as desktop) does the CLI add one more line to this block,
`- Design mode: available. …`, explaining that the design tools appear with design-mockup pages (plus the address-bar "Select element"),
that click-selected elements come in as web element references with screenshots (Shift for multi-select), that property-panel value changes are written by the App directly into the local HTML (the Agent must re-read before editing the file), and variants / page turning. The design skill prompts the user to use them only when it sees this line;
without it (browser not open, phone remote control, Bot input, unknown source) it falls back to "open in browser + describe in text". No new protocol fields: an old CLI's strict schema would reject unknown fields,
and `inputOrigin` and the envelope `clientId` are both existing fields (`botDeliveryTarget` exists only for Feishu / Lark / Weixin and cannot be used to judge).

## 8. Not doing

- No auto-send; no dragging, layers, or multi-user collaboration.
- localhost dev servers (React etc. component source) are not written back directly; they go to the Agent.
- The Agent opening file:// is out of scope for this phase.

## Acceptance

- Only one entry point, the address-bar "Select element", with the same click-selection on all pages in human tabs. Design-mockup pages: dark dotted canvas, design tool row, and on selection the adjust panel pops up at the top right with editable values;
  ordinary web pages: no design tool row, click-selection still enters the composer as tokens (no more original element tags), and no adjust panel pops up (11-11 user feedback: they only want to add the element to chat; the panel blocks the page).
- Click an element on a design-mockup page → an element token appears at the end of the composer body (same icon as "Select element"), the cursor lands after it, and text can be interspersed before and after;
  Shift + click another → one more token; then a plain click on a third → only its token remains.
- Delete a token in the body → the corresponding reference is removed and the page selection is cancelled; undo does not bring back a deleted reference's token (the reference's screenshot and page info are gone);
  after sending, tokens and references clear together, and history messages likewise show them as element tokens.
- In a local mockup, select the title and change the font size to 46 → the page changes immediately, the title's `style` in the source file gains `font-size: 46px`, and the page does not refresh;
  on the page (focus not in a page input) Cmd + Z → source file restored, page restored; Cmd + Shift + Z changes it back; with focus in a page input, Cmd + Z only undoes page input.
  Forged page-script messages cannot change the source file.
- Change a page variable's value → that declaration's value in the source file's `:root` changes. Script-generated element → panel read-only with a hint.
- Three-variant switching and 3-page turning work.
- E2E: `packages/desktop/test/e2e/browser/design/browser-design-mode.test.ts`; `browser-design-page-tools.test.ts` (device presets, export, file:// auto-refresh, preload bridge).
