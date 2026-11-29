# side-pane-full-view

Side Pane full view: The panel fills the window, the dialog becomes the first tab, and a floating input window is provided above the panel tab. See `docs/ui/side-pane-full-view.md` for the behavior contract.

Invariants:

- The only state owner is `useSidePaneFullView`, and the record is based on workspace + conversation owner and exists `taskSidePaneMemory`; the sidebar, WorkspaceHeader, and floating window display are all read-only derived, and the original state is not written back.
- There is only one `SessionPane` instance in the dialog area; the host only changes the positioning method, does not move the DOM or remount it, so there is only one copy of the draft and attachments.
- Does not cover panel flex managed by react-resizable-panels: The library uses the sum of `offsetWidth` of each panel as the group size. Pressing it to 0 will cause resize to get NaN. The full view fills the Group with the panel outline `absolute inset-0`.
- The controller object reference is only updated when the state changes, and it goes into the memo's WorkspaceShellLayout.

Intersection:

- `SessionPane` / `ConversationTimeline` / `V4WorkspaceChatArea` reads the display form through `useConversationPanePresentation` and reports the running status, blocking interaction and input area height; if it is not read in the full view and is docked by default, the behavior remains unchanged.
- In the floating window form, `ConversationTimeline` reports the last turn (turnKey, running status, running duration, final answer, the same render unit) via `onLatestTurnSummaryChange`, `SessionPane` hands the duration to the single-line input box, and hands the turnKey/running status/answer to the host via `reportFloatingStatus`; the host presses owner Record baseline and advance answer bubbles (`reduceFloatingAnswerBubbles`): Ended rounds that appear after the baseline will pop up, and do not require observation of the running.
- The shortcut key `toggleSidePaneFullView` is registered in the `packages/shared/src/shortcutCommands.ts` command table, and the handler is only registered on the desktop.
