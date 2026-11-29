# Workspace Layout

The main interface for the current workspace is structured in three segments:

- Fixed left to `WorkspaceSidebar`
- Top right is the workspace. `Header`
- The main content area is below right.

Additional constraints:

- The sidebar's hidden in the entrance. `packages/ui/src/App.tsx` Shell, not put in `WorkspaceSidebar` Inside.
- When the sidebar is hidden, the upper left corner retains the "re-open" entry and does not hide the resumption together.
- This entry is covered by absolute location at the top left corner of the shell, with a fixed altitude `h-11`, the width follows the content of the button.
- macOS Additional red and green light safety zones on the left are required to avoid overlap between buttons and window control areas.
- Expand state only `PanelLeftClose`;\_Other Organiser `PanelLeftOpen` and `MessageCirclePlus`, the latter directly triggers the creation of a new task.
- `WorkspaceSidebar` The default width and the minimum width that can be dragged `264px` or 256 px content width plus 8 px safety residuals; Drag, Keyboard Home and `aria-valuemin` This border must be shared.
- The global Pinned sector is shown only when a top job exists or is loading a top job, and is used above the list `taskList.pinnedSection` As a separate title.
- (a) The project line operating area provides the file tree portal; Click to open a separate file tab on the right, and the left tasklist remains available. See the details of the file tree. `docs/ui/workspace-file-tree.md`.

The main content area is to be broken down into two more layers:

- Upper Layer Double-row Layout: Left `Conversation` Right. `Browser`
- Downstairs across the lines. `Terminal`

Layout principles:

- `Header` Only right working area, no more left `WorkspaceSidebar` Bandit
- `Browser` Open and take up the right-hand stand-alone column of the upper layer, no longer with `Terminal` We fight for the bottom space.
- `Terminal` Independence at the bottom line and support vertical drag between upper content areas
- `PreviewPane` Still exists as the outermost attachment panel, avoiding and `Browser` Overlap of responsibilities
