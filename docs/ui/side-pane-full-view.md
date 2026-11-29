# Side Pane Full View

Status: Achieved (2026-10-16), E2E Changed (2026-10-17): `ui-shell/panels/side-pane-full-view.test.ts`,`conversation-session/branching/conversation-session-side-pane-full-view.test.ts`. Desktop only Electron; Normal Web, remote control. `/remote` Do not provide access. Code module: `packages/ui/src/side-pane-full-view/`(managed, see) `CONTRACT.md`).

## Objective

The right panel temporarily fills all areas outside the left task list. Interlocutory dialogue areas no longer occupy layout space, and the dialogue becomes the first tab in the panel tab bar and provides a floating input window above the panel tab. The left task list remains the same as the upper left button group (toggle the sidebar, back, forward, new dialogue).

## Entry and Exit

| Actions                                                                                                          | Result                                                                                             |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Panel upper right corner "Entry full view" button (on the left side of the panel switch), `⇧⌘F` / `Ctrl+Shift+F` | Enter the full view, current tab maintains as panel tab and window closes                          |
| The same button (at this time, "out of full view"), the same shortcut key                                        | Exit full view and return to the original three-column layout                                      |
| Panel switch, twilight.                                                                                          | Closes the panel and exits the full view; Opening the panel again will not return to the full view |
| Close Last Panel Tab                                                                                             | Panel closes according to the established rules and exits the full view                            |
| Press shortcuts when panel closes                                                                                | Open the panel and enter the full view                                                             |

- Shortcut command id is `toggleSidePaneFullView`, which can be changed by setting the page; Webend does not register processors and is not displayed on the settings page.
- The exit view does not modify any of the existing status: the value before entry is used for the visible sidebar, the sidebar width, the panel width, and the terminal opening.

## Layout

```
Normal view Full view
┌────────┬────────────────┬────────────┐   ┌────────┬───────────────────────────────┐
│ Task List │ WorkspaceHeader │ [tabs][⤢][◫] │ │ Task List │ [💬 Dialog][tab…][+] [⤡][◫] │
│ │ Dialogue │ Panel content │ │ │ Panel content (or dialogue full width) │
│ │ Terminal │ │ │ │ ┌─────────────┐ │
└────────┴─────────────────────────────┘ │ │ │ Floating input box │ │
                                           └────────┴──────────────┴─────────────┴─┘
```

- The left task list, the top left button group, is shown as usual, and the sidebar switch is used as usual. When the sidebar is closed, press the left of the tab bar `WorkspaceHeader` and the same rule is left blank for button groups; Do not leave the sidebar open.
- `WorkspaceHeader` Do not show, panel tab bar replaces it as the top of the content area; Windows/Linux the window button remains on the top right corner of the panel.
- The dialogue tab is fixed to first: chat icon + the current task title (the draft displays " new tasks "), cannot close, cannot drag sorting, and does not have the " Zip " menu (the task menu still exits the title bar after the full view). tab bar is the window drag field (`app-region: drag`) The dialogue tab must be marked as `no-drag`, otherwise the real mouse click will be used as a drag window.
- Point dialogue tab: dialogue is displayed in the panel content area in a wide range (with bottom terminals). Point Any panel tab: Shows the tab with a floating input window.
- When switching between dialogue tab and panel tab, the host position and size are in place immediately before drawing, and the input box and the answer bubble cannot shrink from the entire page size or move across screen. (b) The expansion, removal, focus and sorbence within the window will retain a partial transition; We need to minimize and restore the existing scaling down. The rule remains the same as the draft.
- Panel outer frame in full view `absolute inset-0 z-0`: create only your own layered context, not the upper level. Plugin UI page is not on panel DOM It's in there. It's hanging. `body` Ended fixed docking layer ()`[data-sandbox-page-parking]`None z-index) and set by the coordinates of the tab-holder element; If the frame is correct. z-index, the non-transparent background is painted on the plugin page. The conversation is in the host. `fixed z-30` In the window, the window is still on the plugin page.
- Empty label collections after panel expansion by `useAppPanels` Completing "New Tab" Tab (see `docs/ui/side-pane-tabs.md`), complete viewing follows; The instant content area before the build-up shows the same start-up page, and the tab bar only talks to tab and "+".

## Single-example principle

There's only one left in the dialogue area. `SessionPane` Example. The complete view only changes the location of the container in which it is located. DOM, do not remount, do not copy a second composter.

```
WorkspaceShellLayout (React tree structure is the same in three forms)
└─ #content / ResizablePanelGroup (the proportion of the saved panel will not change)
   ├─ conversation-column
   │ └─ Complete view host (fixed existing wrapping layer)
   │ ├─ Normal view: static layout, h-full
   │ ├─ Full view + dialogue tab: position: fixed, filling the panel content area (slot)
   │ └─ Full view + panel tab: position: fixed, float in slot according to the adsorption position
   ├─ ResizableHandle: hidden in full view
   └─ Panel panel: full width in full view
```

Reason:

- Two coposer binds to the same session each with a copy of the draft and the final writer overwhelms the other; Attachment upload controllers are also saved as examples.
- The re-container remounts SessionPane and loses the scroll position, focus and uploading attachments.
- Permissions / Q & Questions card relies on dialogue constext, and must remain in the original React tree.
- Esc Stop Focusing on Dialogue DOM It's effective inside, and the window is still the same. DOM, so press Esc in the browser tab will not stop angent.
- The embedded browser is DOM `<webview>`, HTML Float can be covered on the web page.

Slot is the content area below the panel tab bar. The host reads the coordinates of the slot through the ResizeObserver window and writes on the host syle; It's just... DOM Layout projection, not business state.

Panel width: complete view does not change react-resizable-panels flex managed, panel outer frame changed to `absolute inset-0`, with PanelGroup to fill the locator container with a full line. Library by Panel `offsetWidth` , and calculate the size of the group, if CSS Pressing the dialogue bar to zero, the panel size of 0, is not working when it is being expanded from the start.

## Status Attribution

```
By session memory: taskSidePaneMemory.sidePaneFullViewByOwner[ownerTaskId ?? "__draft__"]
└─ { surface: "conversation" | "side-pane", floating: "collapsed" | "expanded" | "minimized" } | Default

Global preference: localStorage "pixcode:side-pane-full-view:floating-anchor"
└─ One of 7 snap positions, default bottom-right

Temporary state within the host component (not memorized)
└─ Coordinates during dragging, whether the operation bar is displayed, and the height of the bottom input area

read-only derived
├─ Full view takes effect = desktop && non-remote control && panel open && current owner has records
├─ WorkspaceHeader display = !Full view takes effect
└─ Floating window display = full view takes effect && surface === "side-pane"
```

- own with `sidePaneCollapsedByOwner` Same: official mission taskId, the draft. `__draft__`. Cuts and cuts back to the same session, and maintains the full view, the current surface and the floating window form.
- Only exists in memory, like panel tab, by workingspace LRU; Do not keep applications after refreshing or restarting.
- The bottom panel of the same owner moves from open to clear the record of the owner when it closes (this is the last of the tabs that are closed). Toggle the change in panel opening without clearing any records.
- The automatic wrap-up policy when windows become narrower is only effective in the normal view; The dialogue in the full view is located by the host, and the width of the dialogue column does not mean that the dialogue area is visible, and the panel or sidebar cannot be closed accordingly.

## Floating input window

The window consists of two layers: the input box itself, followed by a drawer. (b) The pull-out only sees input frames, without outer borders and white; The drawer is hidden behind the input box, and the focus slides upwards from behind the input frame and shows the operating column; The drawers continue to be raised as they expand, and there is a narrow stream of information.

```
 Collapse (out of focus) Collapse + Action bar (focused) Expand
                        ┌──────────────────────┐   ┌──────────────────────┐
                        │ [−] [⌃] ◌        [⠿] │   │ [−] [⌄] ◌        [⠿] │
                        │╭───────────────────╮│ │ Narrow message flow │
 ╭────────────────────╮ ││[+] Input... [Control][↑]││ │╭────────────────────╮│
 │[+] Enter… [Control][↑]│ │╰──────────────────╯│ ││[+] Enter… [Control][↑]││
 ╰────────────────────╯ └──────────────────────┘   │╰────────────────────╯│
                          ▲ The drawer slides up from behind the input box └──────────────────────┘

 ◌ = loading while the dialog is running, not displayed when idle
 Focus enters the floating window ─▶ The drawer slides out (folded + operation bar); focus leaves the floating window ─▶ The drawer retracts behind the input box
 Click [⌃] ─▶ to expand; click [⌄] ─▶ to collapse
 Either form──「−」or menu「Minimize Editor」──▶ Minimize (round button, displays running status)
 Round button ── Click ──▶ Hide + action bar, the input box gets focus
 New permissions/Q&A requests appear when minimizing ──▶ Automatically restore to the collapsed state, and the card replaces the input box
 Drag ⠿ or drag the round button ── Release ──▶ to snap to the nearest location
```

- Input frame layer: Only the bottom input area of the SsessionPane is exposed (`data-v4-composer-dock`) The input area under the float window form does not leave the inner margin, and the input frame shell is the outermost layer of the window and is accompanied by `shadow-lg`. Internal SesionPane maintains a fixed and bottoming of the active height, and the contents above the input area have been severed and are still mounted. Permissions / Question and Answer cards become higher and the window becomes higher, and behaviour is consistent with desktop master dialogue.
- The input area below the float window form is not in the message scroll container: it is still the same DOM Node (not remounted), but from sticky to bottom relative to the time line root; At the bottom of the scroll container, leave the "Input Area Height + 12px " and leave a 16px blank at the bottom of the message, the scrollbar stops above the input box and does not extend beyond the input box. The message layer under the floating window form is covered with no background (the message does not go through input boxes). Dialogue tab with normal view is still a sticky input area.
- The dialogue under the float window does not use empty session layouts, the input area is always bottomed, and the "Select Item / Branch" column at the top of the draft is not shown (tick to dialogue tab to select items).
- Enter a single-line layout in a float window form: `[+] [input area] [model / Model and other controls] [send]` Line up in the same line. At least half the width of the input area; If the control cannot be set down, follow the rule of the primary input box toolbar (first text, last only icon). When text exceeds a line, the input area is up and up, and the left and right buttons are down. Attachments, etc. `topContent` Separately takes a whole line above the input line.
- Single-line sharing of two regular layouts. DOM Tree, toggle styles only: Editor nodes remain unchanged, switch between float windows and chat tabs does not remount the editor, drafts, cursors and undo history are kept. Only the "+ " menu button will be remounted.
- Run a bit: Enter a box position text to show "work {long}" when dialogue is running under a float window form `chat.history.workingFor`) Long time taken `workStatus.durationMs`(upper second) A full-second summary is maintained in the window slot, one tenth of a second at the bottom of the message stream, and the top run label is no longer displayed; Placeholder Use Formatting Function (%2)`formatConversationWorkDuration`, day/ time / minute / second suffix, maximum of two paragraphs. (b) Retain the original position as long as it has not yet occurred; Dialogue tab does not change with normal view.
- Answer the bubble: In the window form, when the round ends (a completed round with the final answer being a complete and different from the baseline), a bubble is displayed above the window (at the bottom of the top adsorption position), only the first two lines of the pure text of the answer text are shown without the icons and headings. Baseline: the completed round is counted when the float window first sees a session, and the running round is not counted; The answer that was seen in the dialogue Tab did not pop up, as the window form was removed from the baseline and the window was re-established. No requirement to see "working": a playback or a quick answer may never begin to end in a single rendering.
  - There are only two ways to make bubbles disappear: a little top left angle x; Light up the bubble itself (and cut the window to expand to show the stream). Keeps the bubble when you send the next message and replaces it with a new answer after the next round.
  - A bubble is recorded by session (in memory only) and the removal is still ongoing; Only floats are shown to be hidden but not removed when they are spread and minimized.
  - Data source unique: last round of the time line (render unit) is also given turnKey, state of operation, length of operation and final answer, `reportFloatingStatus` One-time reporting to avoid a discrepancy between the operational status and the response from both sources.
- Drawer: As wide as the input frame, `rounded-2xl`,`bg-background`,`border-border`,`shadow-lg`. The whole of the loss of focus is hidden behind the input box; The operating column is visible and extends down to the bottom of the input frame, with the line on both sides continuing through the end, and the background of the drawer is revealed outside the corner of the top of the input frame (only a small part of the input frame is reached where the bottom of the drawer and the top of the input frame is visible). The height moves with the size of the float window, creating an effect that slips from behind the input box.
- The action bar has only buttons: the left side of "-"minimizes, the left side of the message stream is "silent" / "silent" and the right side of the message stream is a drag handle with the menu. Do not show the task title (title on dialogue tab). Dialogue in progress (in progress)`snapshot.control.canStop`, the same state source as the circle button) shows a rotating loding icon on the right side of "Zoo / Zoo" and does not show it when you are free. There is no click action in the blanks of the operating column, and click without taking the input box focus.
- The operating column is displayed only when the focus is in the float window or when the menu is open; The expansion is always shown.
- Suspend hint "Draw to move. Click to see options". Click (less than 4px) to open the menu: "Open in full view" to talk to tab; Minimising editor is minimised. When you drag a window above 4px, follow the pointer, unhand the adsorption. Click on portal to bubble along the React tree, and the operating column container cannot hang the click behavior.
- When the switch between minimization and restoration is made, the window size is directly in place, without a wide transition; Change to the sorbent angle (0.92 1) where the circle button is located and faded to 150 ms. The input layer will remain in the window width (unvisible) during the minimization period, and will not be reset with the 48px button. Reason: The single-line input box will be converted into multiple lines at the time of the transition from 48px to 560px, the measured input area will be larger and retrenched, and the window background will become higher and then fall.
- Sorbing position: top left, top right, middle left, middle right, bottom left, centre bottom, bottom right; Keep 16px with the slot edge. The top position spreads down, the bottom position spreads upward, and the central position is in the centre.
- Expands the width of 560 px, high min (640 px, slot height − 32 px), with the message flowing in the window; (b) The same size as the state; slot width shrinks to slot width -32px when it is too narrow.

## Split pane entrance down

This function also splits all entrances to the pane dialogue area (see `docs/v4-split-pane-workbench.md`): The task line right button "opens the screen" and drags the task line to the edge of the dialogue area to create a split. The task drags to the item to move the task remains. The already existing disassembly bureau can still be displayed and closed. Full view float window only shows the current focus pane.

## Authentication

- Module tests: Sorbing position calculations, recent sorbent points, owner memory and exit rules, shortcut tables.
- Desktop E2E(formal): See `docs/testing/side-pane-tabs-e2e-case-catalog.md` It's... SPFV Example.
