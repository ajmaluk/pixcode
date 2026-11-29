# Side Pane Terminal Tabs

## Background

Workspace There's the bottom Terminal panel and the right side side side pane tabs. User wants side pane `+` menu to keep the terminal in the right tab container with Brownser, Review, Code Viewer, etc.

## Definition of conduct

- side pane add `terminal` Tab type.
- `+` Menu creates a new side pane per click on Terminal, without a single example.
- Side pane Term tab named after the current workspace:
  - First: `workspace-name`
  - Second: `workspace-name 2`
  - Third: `workspace-name 3`
- Workspace is a final level 1 directory from the current workspace path; If you can't solve it, back to `Terminal`.
- Each side pane Terminal tab corresponds to a stand-alone terminal example, no more embedded internal tabs, and no new terminal buttons for the second layer.
- side pane Terminal tab reuse bottom `TerminalSession` Capability, therefore, still supports xterm themes, link openings and copying paste.
- Bottom Terminal panel maintains its original behaviour, does not share terminal session status with side pane Terminal tab.
- Close a side pane Terminal tab will unload the tab internal `TerminalSession` and release the corresponding terminal process; Toggle to other side pane tab or close side pane to keep mounted without interrupting the running command.

## Compatible borders

- Workspace level naming continues to use the current workspace path; Remote/local service segregation is still performed by current windows servicees and `workspaceIdentity` Context carries.
- Remote workspace continues through the current window's serviceces and `workspacePath` Create terminal, do not add independent Agent runtime, local host, SSH/WSL/Docker session.
- This function changes only the UI load position, without modification PixCode session/task Realtime Messages, Not Related `desktop-continuous` and `web-remote-replayable` Transfer the boundary.
- Web remote-controlled reuse existing side pare overlay path; Terminal tab does not change replayable semantics.

## Reach the portal.

- `packages/ui/src/lib/workspaceSidePane.ts`: Add `TerminalSidePaneTab` Status type and creation function.
- `packages/ui/src/hooks/useAppPanels.ts` Adds the handler that opens the Telminal side pane tab and produces the only title by the name of the workspace.
- `packages/ui/src/app-shell/AnimatedSidePanePanel.tsx`\_Other Organiser `+` The example of a menu and tab content access list, Terminal.
- `packages/ui/src/SidePaneTerminalPane.tsx`: Load individual with no embedded tabs `TerminalSession`.
- `packages/ui/src/app-shell/SidePaneTabTrigger.tsx` / `SidePaneTabOverview.tsx`: Titles, icons and search labels.
