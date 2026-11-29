# task-row-hover

Display module for conversation row hover cards. The four conversation lines of the sidebar, by project, top, timeline, and by group, share the same card to avoid having to write separate fields and trigger logic.

intention:

- Gives the task's true working directory, recent activity, and current HEAD on hover, rather than letting the user guess from the worktree icon or inline meta-information.
- The card is read-only: tasks, workspaces, and Git status are not modified, and no store is written.

Invariants:

- Both local and remote sessions mount cards; remote tasks display the device logo but not the address, connection type, connection status details, or settings entry. Project identity details are still carried only by the project entry and session headers.
- Local tasks are fixed to use `useBaseWorkspaceServices()` to read the local home and Git; they cannot inherit the remote session because the remote tab with the same path is active. Only remote tasks use `useWorkspaceServicesResolution`.
- Paths and Git queries use the task's `cwd ?? workspacePath`; the worktree task's `workspacePath` is the project home directory and cannot be used for display or Git queries.
- The label and worktree name come from the `worktreeRoot` of the task, which has the same origin as the head capsule and inline icon.
- Git snapshots are only queried once after the card is opened; they are discarded when closed and are not polled.
- Do not send `system.info` or Git requests when the remote is not connected (`rpcReady=false`), display the original remote path and hide the branch; the card itself is still displayed.
- When `hoverEnabled=false` (mobile phone remote control / Web remote), project, pinned, and timeline rows are not mounted; grouped rows are explicitly disabled by `disabled`; they are not mounted during group dragging.

Intersection with other modules:

- Row components (grouped row of `TaskListItem`, `ProjectTaskSidebar`) are only responsible for passing in task facts and row elements; triggering, positioning and closing are all completed within this module.
- The header card of `WorkspaceHeaderSections` is another display surface, and the field caliber should be consistent; do not copy field derivation in row components.
- See `docs/ui/task-row-hover-details.md` for behavioral specifications and `docs/git/worktree.md` §3.7 for worktree naming rules.
