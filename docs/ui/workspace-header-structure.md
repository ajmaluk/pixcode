# Workspace Header Structure

Update `packages/ui` Workspaceheads are the right and left partition structure:

- Left: task name, project name, editor shortcut button, more menu
- Right: Editor Shortcut, Terminal Switch, Side Panel Switch

Design constraints:

- Task name as main title and item name as sub-information
- The entry for terminal and browser should read icon-only, the visual alignment sidebar folds/extended buttons
- The editor shortcut button displays the last selected editor icon, the main button opens the current workspace directly, and the arrow button drops down and lasts the selection; File Manager portal continues to be kept on more menus
- Workspace Header does not show status panel switch buttons; Start of status panel / close by the panel itself closing button and the Mini summary line
- New Task Draft State (New Task)`activeTaskId === null`) Do not show complete Workspace header; Draft main input area continues to have a top-only focus, with the help entry and the Terminal switch entry only at the top right corner of the desktop end light title bar, before restoring the header, workspace context and the task menu until the start of creating a stable desk
- Draft Terminal entry returns the same button, shortcut hint, selected state and switch; macOS/The average desktop is next to the help entrance. Windows/Linux Places next to the self-drawn merge menu. Cellular Web Remote Control does not add the desktop titlebar entry
- Side Panel Switch buttons only keep icons and do not show Git `+added -removed` (a) A summary of the changes; Git extract changes and submission / push-in to the Git Tools of Chat status panel
- More menus focus on replicating file manager, path, task and link ID to facilitate the referencing of problems
- The Open project config menu item uses a plain text text file to reuse the currently selected external application in the top right corner and does not maintain edito status on its own
- Remote Window behaviour is not covered here (local desktop window only for current round)

Current menu entry:

- macOS: Open in Finder
- Windows: Open in File Explorer
- Other platforms: Open in File Manager
- Copy path
- Copy task ID
- Copy trace ID
- Copy session ID
- Copy log path
- Open provider config
