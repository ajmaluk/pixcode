# Side Pane Tabs E2E Case Catalog

## Scope

This document records the desktop UI for the response width, spill, operation button and title Tooltip for Side Pane Tab strip E2E Semantics. The power belongs to the UI shell provision, not dependent on Agent This post is part of our special coverage Global Voices 2011.

## State dimensions and cuttings

| Dimensions        | Equivalent category                                                                   | Decision-making                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Width Available   | Allows 156px / needs to shrink between 156px and 60px / 60px still cannot accommodate | All three are covered.                                                                                                     |
| Tab Type          | Browser / Terminal / Diff / Code Viewer / session-scoped tab                          | Use recreateable Terminal for sharing `SidePaneTabTrigger`; Type exclusive content not overwrite in this group             |
| Tab Status        | active / inactive                                                                     | Close button case while overwhelming                                                                                       |
| Tooltip hover     | Less than 1500 ms / Full 1500 ms / Cross Tab                                          | All three are covered.                                                                                                     |
| Client            | Desktop / mobile Web touch                                                            | Disktop overwrite; Touch screens do not depend on hover, branch cut; Mobile layout overwhelmed by component response tests |
| Middle Mouse      | active / inactive tab                                                                 | Disktop overwrite; Middle button closes target inactive tab and prevents the browser from rolling by default               |
| Other interactive | Drag, Right Key, Tab Overview                                                         | Not part of this change, use existing component tests, not overwrite in this group                                         |

## Accepted Case

### STF05–07 Animated sidebar performance for rich session

Accept [Layout cost specification](../performance/sidebar-toggle-rendering.md) Real long sessions, tables, anchors and alternate production structures. New Candidates Maintained manual-review/pending; Synthetic regression and real conversational evidence must be separated. Table exclusive interactive reuse existing Markdown table layout/enhanced-scroll E2E.

### DGJ01–03 Draft title matching and stable input box

Accept [The greeting specifications.](../ui/chat-empty-time-greeting.md#Acceptance) Medium DGJ01–03. Real desktop returns to check the middle layout of the right panel switch, drag; Share component browser acceptance supplements continuous width, fast reverse, language switching and compact cell phone mode. Only change the layout, not request the model. Candidatures manual-review/pending.

### SPT-E2E-000 Angle and drag pointer lines for stand-alone panels platform

- Setup: A new desktop task draft, with the expansion of Side Pane and Bottom Terminal, using bright and dark themes, respectively.
- Action: Wait for platform status and layout to be ready, hold and drag Sidebar, Side Pane, Terminal handle.
- Issues: Windows 5px, Sequoia and earlier macOS 6px, Tahoe 26+ 12px, Linux 12px; Three hot zones maintained 4px, indicating line along 2px foreground-subtlest/50, no mask, hidden by default hover/Drag visible, real size changes.
- Central returns: Side Pane is the 3px hot zone, 2px indicator line; Light dark themes and drag, with a difference between the centre of the indication line and the centre of the left and right panel margins of less than 0.1 px.
- Data links supplement: useAppChromeStateAutoUpdate.test.ts Run real hook, return with platform step query macOS 15/26, validation radius and subscription clean-up; Used in Africa macOS CI capture macOS Questioning the issue of the guards skipping. There's no substitute. macOS Native visual acceptance.

### SPT-E2E-001 Default width and following plus sign

- Setup: The desktop window opens Side Pane, creating only a Terminal tab, space enough to accommodate the default width.
- Action: Watch Tab strip.
- Asserves: Tab width is 156 px (permissible for pixel error); Horizontal view no spills; Adds a new button to the scroll contents and follows the last Tab.

### SPT-E2E-002 Waiting for a broad contraction without rolling

- Setup: Create three Terminal Tabs to adjust the window to the size that needs to shrink but still allows each Tab to be larger than 60px.
- Action: Waiting for ResizeObserver to finish the layout.
- Asserves: equal width for all Tabs; Width in `[60px, 156px)`; Horizontal view no spills; The new button is still in the scroll contents.

### SPT-E2E-003 Scroll after minimum width

- Setup: Continue to create Terminal Tabs, allowing the sum of 60px 's minimum width to exceed the available space.
- Action: Waiting for spill status update.
- Asserves: All Tabs are not less than 60px; A view of the video. `scrollWidth > clientWidth`; Adds a new button to the right-hand operating area outside the view.

### SPT-E2E-004 Show turn off buttons when ticking or hoover and not activated

- Setup: At least two Tabs, the second is active, the first is activity.
- Action: Move the mouse and clear the focus and check the visibility of the off button; \_Other Organiser
- Asserves: ACTIVE Tab off button visible; Inactive Tab hides and sees after it does not hold; Active Tab is closed; Original active Tab maintains active.

### SPT-E2E-005 Tooltip Waiting independently 1500 ms

- Setup: At least two tabs.
- Action: Over the first Tab is not good for 1500 ms, move to the second Tab, and wait until the second Tab is full of 1500 ms.
- Asserves: Do not show Tooltip in the first waiting window; After crossing Tab, no longer inherits the waiting period. The second Tab is 1500 ms and displays the Tooltip with the full title.

### SPT-E2E-006 Middle mouse button closed and inactive

- Setup: At least two Tabs, the second is active, the first is activity.
- Action: Send a middle mouse button to the main object of the inactive Tab tab (`button=1`) Events.
- Asserves: inactive Tab is closed; Maintain active Tab; The event default action is stopped and the tag will not be activated.

### SPT-E2E-007 Double entry for empty and new tabs for plugin panels

- Setup: Real `AnimatedSidePanePanel`, plug-in found hook and open action; Sixture pass. `activateNewTabSidePane` . and the Unified Attribution Function creates and activates the label. The recommended list includes two surfaces, another development surfaces not recommended; Overwrite 1200 px/en-US/Bright color with 390px/zh-CN/Dark.
- Action: Default from first-expanded new-tab launcher, open the plugin and click "+" to create new-tab, double-open the same plugin from an active tabpanel; New another tab, use Tab/Enter Open the second plugin.
- Asserves: The two portals display the same recommended and localized titles; Request to keep the workspace/session field, and repeat open the plain tab; Install, open with a different point. The draft session hides the entire application plugin area and the partition line and looks at all plugin entry points; A session can be entered from the default empty or visible new tab to the market, and the default empty return will keep the panel open. No host, no bridge, no plugin; Suggests empty state as empty or configuration failed; Cold load display skeleton. The new tab remains visible, with no horizontal spills in the narrow screen.
- Operational progress returns: Control installation/enabled response, confirm that only target plugins are displayed and disabled, and other plugins retain original text and clickable status. (a) Submit two different plugins in a row, each keeping progress; A failed or successful self-cleaning plugin is still open. Repeated clicks on the same plugin will be submitted only once, failed to try again and will not be opened automatically. Covers empty and new tabs, desktop bright English and cell phone dark Chinese.
- Load icon returns: while waiting for response, the target entry displays visible rotation icons with `aria-busy`; Clear all after success or failure. Synchronizes the progress of two of the same plugins, and none of the other plugins; Decreases the animation preference for the icon to be kept but not rotated.
- (b) Recommended display regression: installed priority at mixed installation, suspended plug-in still ahead and stable in group; Install is finished and refreshs the sorting. Community labels are pre-described, only for community entries in the official market, and individual sources are not shown in the declaration; Covers the English-language brightness and narrow screen Chinese dark colour of the desktop.
- Boundaries: service is injected by browser fixture, check requests at plain tab owner border, do not activate sandboxes, Agent Or real phone remote control.
- Current validation: 2026-10-19 Autobrowser E2E 16/16 Adopts with 4 group simultaneous installation and operation unblocked, 8 group operating progress, and multiple surface / reduced animation preferences with the same plugin. Plugin Press the current panel owner to initialize the default new-tab; Still manual-review/pending It doesn't mean it's real. Agent Install, plug-in sandbox or mobile phone remote control verification.

### SPT-E2E-008 Closure and resumption of the dialogue separation (System)manual-review/pending)

- Setup: Same workspace A/B Both conversations have Brownser and site access settings tab.
- Action: B closes other, closes all; Cut back A to check reservations and close A settings tab; Cut B check for recently closed, then cut back to A to reopen.
- Asserves: B closes without removing A hidden tab; Recent closes only show the records of the current owner; A Reopen existing settings tab; Browner main closed to UI.
- Evidence: Real Electron menu/ tab/ settings page and renderer log. No model is requested, no web access decisions are made, and no problem fixure is required. Automatically maintain manual review pending.
- Single additional: different from the path workspaceIdentity, public/dialogue/draft tab, individual intrinsic owner types, invisible labels, walk-off waiting to switch between workspaces/dialogues or open new tabs, Main refuses to close.

## No Variables

Left-sidebar switch performance. STF01–04 accepted scene [Layout cost specification](../performance/sidebar-toggle-rendering.md). It is necessary to verify the real size animations on the right and the right and on the right and on the right, quickly reverse, reduce the animation preferences, drag / window resize and enter frames to be shaking; It is prohibited to replace them with instantaneous sizes or only tailoring. Use real shell, keep labels and composite heavy content loads; No request for models. Candidatures manual-review/pending, performance data and behavioural assertions are recorded separately.

- `+` Do not participate in the Tab etc. width calculation.
- The scroll can only take place after all Tab has reached the 60px lower limit.
- Turn off the button click without triggering Tab activation or drag.
- The middle mouse button cannot activate the target, Tab, or trigger the middle key scroll by default.
- Tooltip 's time-state cannot change Tab 's flex shink behaviour.
- This group of tests shall not start model requests or rely on models.

## Generic / Programming Interface Mode M1

Scope and MODE-01I'll see you in an example. [Mode Validation Matrix](general-coding-mode-verification.md). Add a new desktop example in `packages/desktop/test/e2e/ui-shell/navigation/general-coding-mode.test.ts`, overwhelm set preferences, the entrance is hidden and the panel is maintained; Manually accepted and converted ui-shell Officially, not yet Docker preset. The dialogue presentation is supplemented by a component sheet and the verification status is based on that matrix.

### New tab multi-open with standard label behaviour

- Setup: Open a Terminal tab.
- Action: Click "+" twice in a row to select the first new tab and close two new tabs.
- Assert: two ids independent, up-to-date page activated, entitled New Tab, not exceeding 156 px width; The old page can refocus and display the start-up entrance and close only to remove the target label.
- Entry adjustment: The original plus menu chooses to change to the start line in the new tab, using the existing application to open the action.

### SPT-E2E-009 Default New Tab & Tool Replace

- Setup: New Task Draft, no current scope tag.
- Action: Expand, select, close and expand, click plus, close the new label and last tool label.
- Asserves: for the first time, there is a new tab and additional numbering; The end replaces the label; (a) Restore retention id; Add additional numbers; Closes the last panel behind the label; Expands again the creation of a new tab.
- Scope: Desktop interactive and shared UI status, cross scope and walk-off is supplemented by a return to Hook.

SPT-E2E-009 Supplement: Last label closes the back board and does not add up; Reopens the creation of a new tab. The next context closure event is not stopped by App and can enter the window close when the only new tab is ordered to close by the real closed menu.

## Full ViewSPFV, spec:`docs/ui/side-pane-full-view.md`)

### State dimensions and cuttings

| Dimensions           | Equivalent category                                | Decision-making                                                                                                                      |
| -------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Access.              | Buttons/ Shortcuts                                 | Both cover entry and exit.                                                                                                           |
| surface              | Dialog Tab / Panel Tab / No Viewer Tab             | (a) Coverage of the first two categories; Start page when no tab is visible is carried by component logic and not covered separately |
| Floating window form | Collapse / Close + Operator Bar / Expand/ Minimize | Overwrite All                                                                                                                        |
| Quit with            | Button / Shortcut / / Close the last tab           | The first three categories are covered; Close the last tab reuse existing harvesting logic, covered by the owner memory monometry    |
| owner                | Same session cutback/ different session            | Overrided by case in provider                                                                                                        |
| Block Interact       | Shows when closing state appears / minimizes       | Overwrite when minimised (with proof that the card is in a float window)                                                             |
| Client               | Desktop / Web / Cellular Remote Control            | Desktops only; Web and remote unrendered portal, covered by component condition sheets                                               |

### SPFV-E2E-001 Entry, exit and single instance

- Setup: Desktop Draft, Open Side Pane and New Terminal Tab; To Lord SesionPane, node. DOM Mark.
- Action: Point "to Full View"Exiting again with a shortcut; A little more button in.
- Asserves: The left-hand list of tasks remains the same, the upper left button group is still in, the Worldspace Header does not exist, the side Pane frame width is close `#content` (a) Width; The tab bar starts with the chat tab and calculates styles `-webkit-app-region` Yes. `no-drag`(real mouse can click); (a) The exit backbar and panel width return to the entry; The whole process, SsessionPane, still has the same root node. DOM Tag (not remounted).

### SPFV-E2E-002 Dialog Tab Full width versus panel tab float window

- Setup: Pick up 001, full view is currently Terminal Tab.
- Action: point dialogue tab; More, Terminal Tab.
- Animated assertion: the first window frame cut back to the panel tab is in final position and size and the host does not produce `left/top/width/height` Transition; It is important not only to wait for the end of the animation to be checked.
- Asserves: dialogue host overslot (in error 2px) when dialogue tab activates, window does not exist, enter a two-line layout (`data-composer-layout=stacked`) and has a draft line; (a) The window after returning to Terminal Tab appears at the lower right corner of the slot (16 px distance) and shows only the input area: the input area is aligned with the window in width and bottom, with no outer layer remaining white, and the drawer is invisible; Enter a box in a single line (`data-composer-layout=inline`, with a window height not exceeding 64px, "+", input area, sending button in the same row from left to right, with a vertical error within 2px, with input area at least half width), and without a draft column; Toggle on input box node before switching DOM The tag is still on (the editor is not remounted).

### SPFV-E2E-003 Operations Bar, Minimize and Restore

- Setup: Catch 002, window close.
- (a) Action: Click on the float window input box and enter text; Click on the panel blanks; "-"; Click a circle button.
- Asserves: slides out of the action column when the input box is focused, without title (and without rooming) and extends to the bottom of the input box (in the 1.5 px error at the bottom, there are no dents on both sides); (a) Hiding after loss of focus; Only a circular button after "- "; Click to restore the status and enter the box to focus, text is still available; Toggle the dialogue tab to display the same text in the main input box after the tab.

### SPFV-E2E-004 Drag Suction and Menu

- Setup: Catch 003, the window closes.
- Action: Drag Zoo to slot upper left area to release; Click to open the menu and select " Open in full view ".
- Animated assertion: Sorbing after drag-and-leave continues to create a shift in position and eventually reaches the sorbent point.
- Asserves: slot top left (16px) behind the loose window; Global preferences `pixcode:side-pane-full-view:floating-anchor` \_Other Organiser `top-left`; Menu item selection is followed by the dialogue tab and the float window extension is not changed by a menu click (return: portal event bubbles along the React tree).

### SPFV-MODEL-001 Window Model Menu Off (pending)

- Setup: Full view float window with separate plugin pages behind it; There are two available models and one lock model.
- Action: Click the plugin area after opening the model menu; Open and select the model again (including current model and keyboard confirmation) and click on the outside to close; Reload and Switch Provider; Escape off.
- Asserves: a side click to close the menu without triggering the bottom plugin operation; The available models are selected to take effect, the menus are kept open and locking the models off; Transfer to Provider (a) Navigation is kept open; The model can be selected and the external side closed once, and the post-closure plug-in can be interactive. Desktop Electron uses real Webview, and browser cell phones use independent width, covering deep and shallow themes.
- Candidate automation: `packages/ui/test/browser/manual-review/pending/composer-menu-dismiss.test.mjs`; It's working out. `ui-shell/panels/side-pane-full-view.test.ts` Verify the full App window behaviour. Component-level binders do not cover plugin installation, Agent Shake hands and remote connections.

### SPFV-E2E-005 Expand and close the flow

- Setup: Floating Window + Operations Bar.
- Action: Point "P" button; I'm not sure if I'm going to be able to do this, but I'm going to do it.
- Animated the assertion that the host's high transition is maintained for both roll-out and collection.
- Asserves: Post-extension floats with an altitude greater than 400px and timeline visible, button `aria-expanded=true`; At least 8px (the scrollbar does not extend to the input box) at the bottom of the message scroll container above the top of the input area; I'm going to go back to the status quotient.

### SPFV-E2E-009 Plugin page layer is not covered by panel outers

- Setup: 005, full view of float window form, currently Terminal tab.
- Action: Press `pluginUiPagePlane` the same style, in `body` Dock Layer at End (`[data-sandbox-page-parking]`,`position:fixed; inset:0` None z-index Put one in. `position:fixed; z-index:10`, page nodes covering slot; Take in slot lower right area `elementFromPoint`.
- Asserves: Hits the page node and is not an element in the outer frame of the panel (return: frame) `z-10` Covers the plugin UI, the plugin tab blank.

### SPFV-E2E-006 Panel Switch Exit

- Setup: Full view.
- Action: Point Panel Switches; A little bit more panel switch on Workspace Header to reopen.
- Asserves: return to normal layout after closing; Reopens the normal view (not returning to the full view).

### SPFV-E2E-007 Floating Window Sends and Presss Session Memory

- Setup: Session A (first message complete), open Terminal tab to complete view.
- Action: Send a message in the float window input box; Create a new draft with command panel (K New task) in full view; Toggle back A in the left task list.
- Asserves: Messages appear in A ' s time line and replies are received; (a) The bubbles ejected above the window at the end of the answer, containing only the text of the answer (no icon, no title); Draft is a normal view; Resume complete view and float windows after cutting A and the bubble is still (only x or clicks disappear); The window spreads after the bubble, the bubble disappears and does not appear after it is collected (return: the session does not appear React #185, the panel is not going to stop gathering).

### SPFV-E2E-008 AsskUserQuestion (provider) when minimised

- Setup: Answer 007, Session A in full view, currently Terminal Tab.
- Action: Sending the trigger-activated AsskUserQuestion on the float window (relay of 4s) minimizes the user message as soon as it appears and waits for a question-and-answer request.
- Assserves: Shows loading on the right side of the action line / when the user message appears (question and answer request is in progress) and enters the box position text as " N seconds working " / `Working for …`, using a full-second summary and no folding entry on the top of the running (one tenth of a second on the bottom of the stream); The window automatically reverts to the closing condition, and the question and answer card appears in the window; The card disappears after the reply is submitted, and the input box is restored; The answer ends with a new bubble popping. `spfv-ask-done`), x-post-foams disappear and the window is kept closed; Dialogue free and focused float window, operating column visible but not available.

### No Variables

- Full view switch cannot remount SessionPane or write to the panel ratio or the length of the sidebar.
- Floating windows share the same draft with the dialogue tab.
- Panel tab's webview/ terminal example is mounted when the surface switch.
