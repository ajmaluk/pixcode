# Session Line Suspended Card

## Objective

Shows a taskcard, contents and [Workspace header](workspace-header-structure.md) The card aligns the icons of the left working area. It addresses two high frequency issues:

- Worktree Tasks in the Sidebar Only `GitBranch` icon, the actual execution directory and the associated worktree are not visible.
- Before cutting to a non-current session, you need to confirm which directory it is running, whether it is active recently, whether it is active and current HEAD What's that?

The task card is not a project identity card. The project line continues to display complete project identification details; The taskcard shows only the mission ' s own directory, recent activity, branch and change of statistics. A remote task displays an additional device logo, but does not show the address, type of connection, state of connection or setting the entry.

## Coverage

| View                       | Line Component                       | Behaviour                                                                                                               |
| -------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| By item                    | `TaskListItem`(`variant="default"`)  | Show taskcards for local and remote session lines                                                                       |
| Top Area                   | `TaskListItem`                       | Ibid.                                                                                                                   |
| Timeline / Unread          | `TaskListItem`(`variant="timeline"`) | Ibid.                                                                                                                   |
| Group by Group             | `GroupedTaskRow`                     | Replace the original single line of Tooltip with the same taskcard; Original Tooltip `+/-` Change statistics into cards |
| Web remote (Apparent View) | Do Not Mount                         | Subject matter of project `hoverEnabled=false` Disable, grouping lines by `disabled` Visible Disable                    |

All sessions go the same. `TaskRowIdentityHoverCard`, does not follow the view or local/remote copying field logic.

## Trigger and close

- Delay 300 ms when desktop pointer enters session line, open and follow `ProjectIdentityHoverCard` by the hyena; Move out to close immediately.
- Keeps the pointer closed when moving from session line to card, allowing the path in the card to be selected and copied.
- The right-hand key in the card does not glide to the session list `ContextMenuTrigger`, keep the system original Copy menu.
- Press the card itself. `side="right"`,`align="start"` Position to the right of the session line, wide `w-80`, shrink by the width available for Radix when space is insufficient.
- (a) The touch screen pointer does not open the card; Keyboard `:focus-visible` Starts the focus session line with a delay.
- `hoverEnabled=false`(Phone remote/Web remote) items, tops, time lines unmounted; Group Row Passes `disabled` Don't mount.
- Group View Drag Period `tooltipsDisabled`) Do not mount the card.
- `Escape`, click outside or click the pointer to leave the line and close the card.

## Card content

```text
[icon] workspace/worktree label [device logo]
       ~/.pixcode/worktrees/787b/z-code
──────────────────────────────────────
Recent activity 1 minute ago
branch main / free HEAD
+12 -3 (when statistics are changed)
```

- ** Title**: `worktreeRoot` Use when Existing `formatWorktreeLabel`(`<Warehouse name> · <bucket>`); Otherwise use the working area name of the session line (see box). `workspacePath` The leaf directory.
- ** Icon**: Remote Job `Cloud` Worktree. `FolderGit2` Local normal items `Folder`.
- ** Path**: Mission `cwd ?? workspacePath`, the worktree job displays the worktree root directory, without using the main project directory. Local and connected remote by home abbreviation for Host `~`; Displays the original path directly when the remote is not connected.
- **Recent activity**: reuse `WorkspaceLastActivity` Take it. `getTaskListRowActivity(task).lastActivityAt ?? task.updatedAt`.
- ** Branch**: cards open and `rpcReady` Cwd Call on Task `git.getRepositorySummary`;`isRepository` Show as True `branchName`,`headRefType === "detached"` Show "Live" at times HEAD".
- ** Change of statistics**: `changeSummary` Yes. `added` / `removed` Show time `+N -N`, the color follows. `text-diff-added` / `text-diff-removed`.
- ** Remote**: shown already `RemoteTaskDeviceLabel` Device logo (equipment name + existing short state). Do not show the connection address, the type of connection, the connection status details or the settings entry; These still belong to the project line and the head of the session.

## Remote Connect Status

| Status               | Label | Path                                  | Activities | Branch       | Device logo | RPC                      |
| -------------------- | ----- | ------------------------------------- | ---------- | ------------ | ----------- | ------------------------ |
| Local                | Show  | Local path, `~` Abbreviations         | Show       | Show         | Do Not Show | Local Git                |
| Remotely Connected   | Show  | Remote path, remote `~` Abbreviations | Show       | Show         | Show        | `system.info` + Git each |
| Remote Not Connected | Show  | Original Remote Path                  | Show       | Quietly hide | Show        | No, no, no, no.          |

(b) The line "Loving unconnected" is added when remote connectivity is not available; The branch has disappeared silently. The device logo follows its own short-state display and no contact details are added. If the connection is restored, the next time the query is suspended, no more questions are asked.

## Data sources and boundaries

| Fields               | Unique Data Source                                                            | Annotations                                                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Worktree Tab         | `tasks-index.worktree_root` → `formatWorktreeLabel`                           | Co-source with head capsule, line icon, not save copy in UI store                                                                               |
| Path                 | `tasks-index.root_path` → `task.cwd`                                          | Worktree Tasks `workspacePath` It's the main directory of the project, which cannot be displayed or asked for Git()`docs/git/worktree.md` §3.7) |
| Recent activities    | `sessions-index.lastActivityAt` / `task.updatedAt`                            | Reuse `getTaskListRowActivity`                                                                                                                  |
| Branch               | `git.getRepositorySummary({ workspacePath: task.cwd ?? task.workspacePath })` | Only open the card and `rpcReady` \_Other Organiser Hide branch lines while failing or not in Git repository                                    |
| Device logo          | `RemoteTaskDeviceLabel` + task/source Projection                              | Read only existing metadata, no new RPC                                                                                                         |
| Change of statistics | `task.changeSummary`                                                          | Do not show when no statistics                                                                                                                  |

Branch queries are read-only snapshots, do not rotate questions, and do not write back tasks or workspace status; The card closes and is discarded. The real-time source of Git status is still the current session header `useGitRepository`.

Source of services fixed by mission status: local mission use `useBaseWorkspaceServices()` Reads home and Git, not inheriting session because the remote tab of the same path is active; Remote Tasks Only `useWorkspaceServicesResolution` Route to corresponding Host. Path formatting also distinguishes local from remote, not just by `workspacePath` Inference.

## Border with Project Line Cards

- The project card displays the project identity: the name of the device, the type of connection, the address, the state of connection, all roots, and the device setting entrance at pending.
- The mission card shows the mission context: mission cwd, recent activities, branches and changes in statistics; Remote tasks display only additional device logos.
- The taskcard does not copy the address, type of connection, status details or setting entry of the project card to avoid repetition of the item identification details in the session line.
- Grouping view, keep the original Tooltip `+/-` Change the statistics to avoid the total loss of the statistics in the line when the suspension is replaced by the operational button.
- `bucket` This post is part of our special coverage Global Voices 2011. Whether or not to hide the bootet is a stand-alone product decision. See `docs/git/worktree.md` §3.7.

## Authentication

- E2E:`packages/desktop/test/e2e/conversation-session/task-management/manual-review/pending/conversation-session-task-row-hover-details.test.ts`(pending). Overwrites the suspension by line and by line, card fields, and moves out to close.
- Remote guard: `conversation-session-project-device-selection.test.ts` \_Other Organiser `task-row-details` come on, and `remote-identity-details` Don't show up.
- Desktop and mobile remote control verify that the desktop has a card suspended, the mobile phone has no remote control/touch screen and click to open the session.
- The right-click validation system of the card is available on the original Copy menu.
- Check the background of the card under a shallow theme `bg-popover`,`border-popover-border`,`rounded-xl`.
