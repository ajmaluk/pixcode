# Task Grouped View

## 2026-10-13 Restoration of award (current)

Status: Achieved, GUI Maintain as an example manual-review/pending. The following decision covers the historical realization statement that follows this paper.

- The filter menu is then " By Item / Group / Recent Update / Unread " and does not restore the old two-stage switch. Compliance by Unread[Task not read](task-unread-state.md) and shared collection, ranking and read-out contracts.
- One task belongs to a maximum of one item and one subgroup. Grouping allows the mixing machine and remote project tasks, only organizing the members and order, without changing the project_id, cwd, additional directory, configuration, permission or CLI Activity time.
- (b) Maintain existing manual, automatic generation, empty groups, time and free-time groups; No longer press workspace to automatically form a group. Query read-only, without restoring 7 days of mandatory archiving; Auto-archiving follows the Host Scheduler and user settings.
- Restore names, seven colours, folding, all expands/closes, manually drags, suctions, virtual lists and ungroups. Ungroup all members back to the top of the original layer in the original order, without deleting or archiving tasks.
- Recapturing the mission area by top of the grouping, with no repetition of the display of the subject; Archive tasks are hidden but members and locations are reserved. pin/unpin, archive/unarchive No grouping changes; Clear references only when deleted explicitly.
- The task menus of the four views are shared to add/ remove from the group. Move items and move groups separately and without modification.
- New fixed placement within the group to that group; The execution project is still selected by Composer. The draft placement is followed for the remote directory confirmation after the normal item selection and chat connection; There are sessions to initiate new drafts without reading residual drafts. Group views create a new global group to inherit the current task, or enter the top layer. Fork new mission to top level.
- Placement bound stable draft idity, first sent to re-use existing preheat single-flight; Creates a successful post-synthesis group, which cannot be extrapolated from the normal task navigation. Target group cancelled, then top level. The organization failed to submit only the tissue action, not the session.
- The initial directory confirms the separation from the submission of the organization: release the shared directory and complete the details upgrade as soon as the authoritative task line arrives; register the group for independent execution; and reread the group without entering the initial barrier. Navigation abort immediately ends UI waiting; If the task line has not yet arrived, owner keeps this created organizational call back, confirms it only once, and cannot navigate back the details of the departure. (b) The registration shall not be suspended or failed to take over the directory to read, block or trigger a double creation; Failed to follow original creationId Try again.
- Systems groups continue to receive new scheduled/tied tasks; The first registration is submitted to the same member/sequencing transaction, repeat sync without topsetting, and the user cannot reset after moving out or sorting out.
- Display preferences to the current client; Prefer to a valid new view. When the new preferences don't exist, move old `pixcode-sidebar-task-preferences.organizeBy`: `grouped` • By grouping, `chronological` • Recent updates, `project` • By project; No valid preference default by item. Upgrade the user of the pre-selected group and, by default, select the grouping after the upgrade; The next visible switch is based on the new preference. The sequence of items and grouping does not affect each other, and the Composer project directory does not respond to the view switching.

```text
Host task/project projection──┐
                         ├─ Shared directory owner ── By project / By group / Recently updated / By Unread
Control end Host group structure ────┘
Menu/drag and drop -> Host verification -> SQLite single transaction -> Submit -> Broadcast invalidation -> Reread
Draft -> capture identity/placement -> same creation -> authoritative catalog confirmation -> release catalog/promote real task
                                                        └-> Independent group submission -> Group reread
Desktop continuous / mobile phone replayable -> same organization owner, the original session link remains unchanged
```

- I'm not sure if I'm going to be able to use this. The Bootstrap table only keeps history. Group service provides structure for reading, reading, CRUD, single-node move and first job register, save to control end tasks-index.sqlite.
- Task citation retention Host, Canonical workspace information, taskId; Temporary remoteSessionId Do not enter the Endurance Key. Reuse the current shared task tree without creating a separate task fact cache and not creating a group query line remotely or pulled up Agent.
- The movement involves nodes and anchors only, the internal check of the source and target, the invalid rejection and the updating of the service. No visible list is required to overwrite the full library and keep the offline/archive/top members. Disconnection or absence of snapshots does not mean deletion. Remote migration to update members and top level key; The late response cannot restore the removed entry.
- Cancel Group Project conversion, keep workspace project and CLI The facts are on the way. Do not modify existing migration ID/SQL Checksum, no rerun recorded migration; The necessary initialization is carried out by adding. This remodel has not been published, and the converted developer does not guess to delete items by name or directory.

### 2026-10-14 Presentation and interactive recovery of old versions

Present and Interact `fd2f4f38a4a^1`(group to delete before integration) `workspace-grouped-tasks/`, `WorkspaceGroupedTasksSection.tsx` and sidebar toolbars, which are based on the source code, and only assist with checking. Resumes the original component, connects to the current directory and organizational service, without redesigning styles or gestures.

- Filter grouping for use `Hash`; New Grouping and All Collapse Entry Returns the List Toolbar, without inserting the " Grouping " title in the list.
- The original task line density, the title is hidden, the time/state/suspension operation, the right-key menu, the renaming dialogue box and the file entry are restored.
- Original group colour cursor, rear arrow, number, MessageCirclePlus, colour vertical line, empty click-line recovery. Click to recolor the dot; Title/head folding; Right-click to change name, colour or group. The system group is prohibited from renaming and cancellation by old components. Create a new first-formula group, then enter a name edit and open a colour menu; Reservations IME with the focus protection of the menu.
- Only drag and drag are disabled during name change, and input frames are not marked as non-available; Menu end-focus cannot recheck all text entered, no IME . Enter is explicitly submitted. The above is verified by the return of the real components and the change of name of the mobile phone.
- Restore whole row drag, insertion before and after directional decision, head/tail/ empty group drop point, temporary folding of drag group and undoing, preview animation and Workbench subscreen interface; Do not submit group moves when the partition is taken over. Original Virtual List and Mask Outsucking Top Reuse.
- A draft of the group displays a placement using the current Composer Draft, and no more copy of the task fact or sustainability organization can be created. The current draft displays subscriptions to the existing workspace memory draft when the empty text is not sustained `draftTaskGroupId`; Only physically saved unsubmitted drafts are displayed when viewing a session, and there are no empty lines left after start-up. Closes only to clear memory intent and group fields in the saved body, and keeps the body, project, model and preheater state.
- The new entrance to the free-time system group is still open. Close the draft line only to withdraw the grouping intent and to retain the text and the project selection.
- The view required by the old component is only a projection of the current task tree and the host group structure. (a) Drag previews only to survive during the gesture and submission, and to be removed if completed or failed; Unhand only the current nodes and anchors, keep the original source check and do not restore the old full volume applyOrder Write back. Launch directory and register with independent subgroups CR-01 The restoration remains unchanged.

GRP11(ccepted): Desktops cross-check old components with mobile phones, deep themes; Actual click colour, right-click rename/cancell, empty group new, draft, row-to-group/top move, group sorting, cancel and snuffing, asserting that Host belongs and that the current task is unstrung.

This is a mobile phone, Web shared-host 1/1 Adopted (Preliminary)`desktop-e2e-20261014050943064-p51374-dd60ab66d87ef0e2`: Touching the dots colouring, expanding/folding, long grouping by rename and ungrouping, read back through real Host; The shallow thematic cut-off has been checked against the visual boundary. See you at the end of the desktop.[Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md). GUI Maintain as an example manual-review/pending, which does not extend to physical mobile phones, Windows/Linux Or a real long-range reconnection.

### Restore acceptance

| Case  | Setup → Action → Assertion                                                                                        | Evidence               |
| ----- | ----------------------------------------------------------------------------------------------------------------- | ---------------------- |
| GRP01 | Old group/space group/system group/mixture upgrade twice Group retention, no Group, workspace item normal         | SQLite Hashi/Ledger    |
| GRP02 | Three View Toggle/Reload Prefer and Collapse, the order of the items and the current tasks remain unchanged       | GUI/localStorage       |
| GRP03 | Create/rename/rename/ ungroup Query Reactivate Query Last without delete tasks                                    | GUI/SQLite             |
| GRP04 | Top level/inline/space group and invisible members Menu/ drag & Only target nodes, with no change in scope        | GUI/Host               |
| GRP05 | Tasks within the group pin/archive/Resume/delete No duplication, position restored, explicitly deleted references | GUI/SQLite             |
| GRP06 | Preheating drafts Initial/Cutting/Cutting/Ungrouping/Delay/Delay ACK A session, place without a string            | GUI/Create Call        |
| GRP07 | First mark on time/time free Sync/move/relaunch Group once, respect the sorting                                   | Host/GUI               |
| GRP08 | Different Host Same Path taskId • Group/offline/reconnection/education                                            | identity/GUI           |
| GRP09 | Two windows/cell phones move together staggered submission non-overcovery nodes, failure anchor denied            | Two Connections/SQLite |
| GRP10 | Big list/suspensive activity/scatter drag Scroll and switch no flash, no break-screen sorting                     | GUI/runtime            |

Receiving and Inspection Cover Desktops and Cell phones shared-host, Deep theme and English in Chinese. A narrow screenshot is not a substitute for mobile phone evidence. Add GUI Use the example first. manual-review/pending, actual runaways are recorded separately from official access. Model/provider Full Arrangement, Scheduler Reconstruction and Real Development Library Restoration are not in range.

### Current round of validation (2026-10-13)

- macOS Desktop 4/4 passed, runId:`desktop-e2e-20261013112431949-p31219-24a66fb6a84a439e`. Override old group preferences, new view reload priority, group editing, start-up, top/archive recovery, cross-group handle moves, thousands-line list virtual scrolling, snuffing and folding loads; The screenshot covers light Chinese and dark English.
- Databases, co-directional commands, host attribution, draft placement and view projection are validated by the impact single test. Existing migration SQL/checksum (a) To remain unchanged; Add `0006_task_group_admissions` Records the first registration and prevents the system tasks from being removed by the user and being pulled back in sync. Schema baseline is consistent with the results generated.
- Cell phone. shared-host The results and the evidence are available.[Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md). Real. SSH/WSL/Docker Group whole machine interactive, disconnected and created ACK Restoring, sustained long-term activity pressure unverified. No claim based on this. GRP01–GRP10 . All combinations are covered, not automatically correct.
- `pnpm typecheck`(includes) E2E Type)`pnpm lint`,`pnpm architecture:check --changed`, `pnpm db:schema:check` Adopted; Eight files that were affected by the single head run corrected the old assertion/service mark and then re-directed 50/50 passed, eventually core returns 26/26, sidebar returns 20/20. No full-scale root measurement called. The 10 hits scanned by open-source words are in the original historical document and this time add 0.

## Historical realization statement (not current data link)

> It is recorded below that 2026-09 and earlier subgroups were achieved, and that the current conduct was based on the resumption of the award above. The old workspace Bootstream, group query automatic archive and the old two-stage switcher are not restored.

`Group` It is the visible view portal for users in the sidebar mission area, which is used to display user-defined cross-workspace task group and ungrouped task in the same composite table. Internal status, interfaces and permanence remain in place `grouped` / `Grouped` Naming, avoiding the destruction of existing data structures.

Current support achieved `Group` View entrance, `New Group`, crossworkspace task/group Mixed displays, moving menus to group / move out group, SQLite Endurance, Optimistic Submission, group name, group color, group header right-key menus, and a limited list of drag and drag moves.

Sidebar In `Group` While still using the global top of the grouped subject `Pinned` District. The Grouped Subject presents only non-pinned, non-archived task; Top task only move to the same page `Pinned` Zone, do not repeat in group or top layer. pin/unpin Do not change the old group membership and user sorting, you must return to your original position after the top is removed.

## View Order

The task view menu order is fixed to:

1. `Group`
2. `Workspace`
3. `Timeline`

`Workspace` Keeps the current task view of the workspace grouping; `Timeline` Keeps the current task view displayed by time line.

## List Structure

`Grouped` The main structure of the view is as follows:

```tsx
<task-group-list>
  <new-group-item />
  <new-task-item />

  <task-item />
  <task-item />
  <group-item>
    <group-title />
    <task-list>
      <task-item />
      <task-item />
    </task-list>
  </group-item>
  <task-item />
  <group-item>
    <group-title />
    <task-list>
      <task-item />
      <task-item />
    </task-list>
  </group-item>
  <task-item />
</task-group-list>
```

- `new-group-item` and global `new-task-item` Fixed at the top of the composite table, not participating in the user-sortment per diem.
- Click `new-group-item` The new real group needs to be written immediately to top-level user sorting and placed at the top of the composite table.
- Top Level `task-item` This indicates that no group has been added to the list.
- `group-item` indicates the user-defined group.
- Group `task-item` Not at the top anymore.
- Or deleted task in `Grouped` view is completely invisible, including inside the group.
- No, penned task. `Grouped` Subject, but in the same `Group` Global top of page `Pinned` Area visible; It's not delete, archive or disarm group membership.
- Empty group maintains displays to avoid the loss of containers created by the user because members are temporarily invisible.
- `Grouped` The grouping and grouping order of the group is independent of the global task ranking; Switch `Workspaces`/`Timeline` , the creation time or update time sorting should not change `Grouped` View.
- Grouped view at first mounted in structure/membership AND THE FIRST REQUEST OF sessions-index The main content area remains empty until the first snapshot is completed, without rendering the list of "getting jobs ", temporarily stored Grouped draft, group container, empty state or empty list in Stoe; Can not delete folder:%s: No such folder Both data sources are ready to display the draft and authoritative lists once; Retains the contents in the following background to avoid flashing the list or breaking the sight with the loading file.

## New Task Draft attribution

`Grouped` Mode, Global `New task` The entry needs to extrapolate the draft location from the current active task:

- Click on the global context when the current active task is in a group `New task` Creates a grouped draft in the same group and automatically expands the group to ensure that the draft is visible.
- Click on the global scene when the current active task is top-level ungrouped `New task` The top layer should be created.
- No active task, active task is not currently in the grouped view, or grouped view is not yet loaded, using top-level grouped draft as the bottom.
- Click again on the global if currently in Grouped Draft state `New task` Reuses the current draft placement to avoid the unexpected move of the editr group draft to the top level.
- Single group header/menu Inside `New task` Always create the corresponding group in a visible way, independent of the current active task.
- The placement of the grouped draft can only be attached to a new task id after the actual creation or preheating session of the draft session has succeeded. The creation command must capture stable d lateness and placement before the first walk; ACK or submit the snapshot only when reissuing and clear the draft only if the current draft education is still matching. null-session And you have to workspace space, and press it. `workspaceIdentity?.trim() || workspacePath` Filters to restore access, and no other workspace displays or consumption. The normal task selection, forrk jump and restore existing session is only for navigation and cannot be extrapolated to raise the draft, avoiding misalignment of existing group belongings and sorting.
- Host has to submit taskrow with top layer in the same SQLite transfer when root draft is first up `sort_order`, release is allowed only after the transaction has been filed sessions-index/task list refresh. Rénderer, even if he gets it first. sessions-index The frame of content, received later, must also remain at the top of the optimistic root, prohibiting the acquisition of authority that has not yet been obtained `sort_order` \_Other Organiser

## Expand and close

`Grouped` View reset the sidebar next to the title of the mission area `Expand all` / `Collapse all` tool button.

- Displays a batch button when the current grouped view exists at least one group.
- Expand/receiving is the current user, current device/ browser display preference, lasting on UI side `localStorage`♪ And, key ♪ `pixcode-grouped-task-collapsed-groups`.
- Endurance values only saved `{ [groupId]: true }` \*Stock-up group id; The group that does not appear is considered to be expanded. This will create a new group default to expand and avoid copying the full group order to the UI preference.
- If all groupes are uncollected, buttons are displayed `Collapse all`, write group id in the current view to collected set and sync localStorage.
- If any group is closed, the button displays `Expand all`, emptyed set and synchronized after clicking localStorage.
- Group delete or view refreshed is required to clean the current group id list of sale cleaned id and write back the cleanup results localStorage, avoid the subsequent new group being missed by the old state.
- individual group click `New task` The group will continue to be automatically launched to ensure that the new draft is visible.
- Use item tags for draft taskitem `text-ui-sm`, hover is displayed and position is maintained; The status point and the off button share the fixed width action slots and switch them to the current position at the top, click to close to clear only the current grouped draft, without archiving, without deleting the real task.

## Group Semantic

Group is a user-defined global task host:

- Supports naming.
- Supports setting colours, colour references macOS Finder tag color.
- You can include different workspaces for the task.
- A task can only belong to one group.
- Delete group only removes members, not delete, not archive them.

## Group Header Menu

Group header for roll-out/take-out. Right-click for the context menu, with the following structure:

```txt
New task
---
Rename
Change Color >
  Gray
  Red
  Orange
  Yellow
  Green
  Blue
  Purple
---
Ungroup
```

- `New task` Use the existing sidebar to create a new tab entry without changing the current group membership.
- `Change Color` Use the secondary menu, the colour entry shows only text and small colour points.
- `Rename` Enter the semantic title of bot channnel inline edit.
- `Ungroup` Move all table back to top of root of this group while deleting group; Do not make a second confirmation here because the challenge itself will not be deleted or archived.
- `Ungroup` The order of durability is to save new ones first. root/grouped View sort, then delete group. The removal of the group triggers membership cascade will not allow the original group to lose the user-visibility order.

## Task Item Menu

`Grouped` All task items in the view display the right key menu, including root task and group. The menu structure is as follows:

```txt
Move to group >
  Remove from group
  ---
  <dot color> <group title>
  <dot color> <group title>
---
Rename task
Archive task
Mark as unread
---
Open in Finder / File Explorer / File Manager
Copy path
Copy task path
Copy log path
Copy session id
Go to config
---
Feedback
```

- `Move to group` is the secondary menu, which lists all the group in the current group view and displays the group color dot before the name.
- The current group is disabled in the secondary menu to avoid double movement.
- Root task. `Remove from group` Disable; Move back root after clicking inside group task.
- `Remove from group` You will leave the task behind the original group and maintain the user-operated space context.
- `Rename task`,`Archive task`,`Mark as unread`, path copying, configuration jump and feedback portals follow the word name of the workspace view.
- Grouped task item supported double-click to open the same `TaskRenameDialog`; The right-click menu and double-click is the price equivalent entry. Double-click the second click to do no more re-open the task; Line tree, close, move to top, interactive capsule and workflow running lines do not trigger renaming. The right-click menu is open, drags in progress, reads only workspace or touch devices ignore double-clicks.
- dnd-kit . The 6px drag-in threshold remains unchanged: double-click without place move does not enter drag-in or submit sorting.

## Task Drag and Move Sort

Grouped View supports direct drag-and-drop between task items, cross-reference dnd-kit virtualized sortable list:

- Drag and Drag Sort By dnd-kit `over` Result drivers: `collisionDetection` I'm only responsible for choosing the current one. `onDragOver` Update preview view according to dropable type, no more `dragMove` Scan all tabs or insert positions using the middle line of the pointer; `dragMove` Only the current drag-and-drop direction of the adjacent frame delta changes is recorded, and the latest over target is updated when the direction is reversed but the over target remains unchanged.
- Drag and drag automatically scroll with dnd-kit `autoScroll.threshold = { x: 0.1, y: 0.1 }`, the drag-and-truck rectangle enters the left-and-right edge of the scrollable ancestral container 10% of the area to trigger the scroll, avoiding the default 20% trigger area being too sensitive in the short list container.
- Only aim, group header, group target, group group group group, group group, empty drop Zone and group Drafts, desk, fixed `New group` / `New task` Line or blank area is not involved in sorting.
- When dragging root task, the target parent is root.
- The target parent is the group when dragging a group task.
- The insertion position of the task over the task is determined by the current direction of the drag-and-drop process, which is continuously refreshed: move down to target and move up to target; Unable to pass within the same over task `dragMove` The middle line is rotated repeatedly.
- Group item as independent; Take over group by `dragOver` Directional root layer inserted before/after group.
- The structure syntax for group expansion is: `<group><header /><content /><footer /></group>`: header as independent, task overhead by `dragOver` direction, move up to root and insert in front of group, move down to group and insert in front of the first desk; Continue to sort through task over task within the center; Footer is independent of normal layout, without use of automatic bottom paddy, task over footer by `dragOver` Direction determines, move up to the end of group list, move down to root and insert after group.
- When the group is active and empty, empty droppage zero as independent, task over empty drop zero by `dragOver` Move to the top of the group.
- empty group drop zone synchronizes/dismounts with empty group status, does not use opacity to fade out, and avoids hiding a transition period that still affects dragging to the end of the sentence.
- #Grow head is a group drag handle #The group is temporarily collected when you start dragging the group, then the group ends drag or cancels and returns to the pre-trawling status.
- The group drag float must revert to the normal header display title; System cron grouping displays localised names in normal header, sticky header and drag-and-truck floats, without exposing lasting biting values `cron`.
- Group drag and move the entire group only at root: group over root task and group over group by `dragOver` (b) Drag or drag before/after entering the target; group over group task/content Don't create a nest.
- The same parent moves as reorder; The different parent moves are moved out of the parent and then inserted into the target parent.
- Supported moves are limited to:
  - root task over root task
  - root task over group task
  - group A task over group B task
  - group task over root task
  - Ask over group item
  - task over empty group drop zone
  - group over root task
  - group over group
- Pass after Drag `applyGroupedTaskViewOrder` One-time submission of final root sequence and group membership; Roll back before drag when you cancel drag or save failed.
- task with workspace stability + task id key draggable/droppable id, avoid using index when scrolling windows are remounted.
- Drag the preview as the current preview drop, not the mouse float; The line styles for root preview and group preview are unified to be unobserved, do not show borders and background, and only keep structural differences such as natural indentation of the container in which you are located, and the left edge of the group.
- Drag overlay finger to a pure display float following the mouse and hang it through portal `document.body`, without rendering in a scrolled container that is not remixed in a grouped slot, and avoids being affected by scrollbars and cropping context; Overlay Usage `bg-background`, the width follows the actual width of the current preview row in the list and briefly transitions when the width changes, without tooltip, right-key menu or hurry operation, and then drops in with a short drop attachment.
- When Grouped task drags to the four edges of Workbench pane in the session area, re-use the Project task screen drop point and the session education rule; The successful partition is not allowed to submit a sorted preview, and the original level and order in the grouped view remains unchanged. Drag the group header still only for internal sorting of the grouped screen, which does not allow the creation of a partition.
- When drag and drag move do with currently mounted visiblerow FLIP (b) Animation of the position; When moving into/out of the group, changes in the height of the group container and later changes in the position of the top node are also involved in animations of the same rhythm; The unmounted nodes outside the virtual list window do not participate in animation and adhere to the system reducated motion preferences.
- Drag to change only the order of the user organization of the Grouped view, without change PixCode Messages from the session, the Task Realtime stand, dektoop continuous or webremote replayable resume semantics.

## Fork Top with New Job

New table that appears after the top of the new tab and fork has to be written `task_group_view_node_orders` , and use the new minimum `sort_order` Plugged to top of the Grouped list. New task in group has to write to the group member after it has been upgraded from the draft, and uses the new smallest member `sort_order` Insert first in the group. The optimism of UI is only immediate feedback, and the renewed source of truth remains SQLite.

- I'm not sure I'm going to be able to do that. `createSession` and `forkSession` It's all through. `PixCodeTaskIndexSyncer.syncSnapshotAndBroadcast(..., { moveGroupedTaskToTop: true })` Writes the top order of the task index and grouped.
- web remote replayable/shared-host Write the top-level order of the group when creating the tab.
- Already in a group table, and the new slot from the group draft, should not be removed from the group by regular snapshot; The top floor is only used for the entry of new root/fork such as the "New task first entry list ".
- The initialisation of the top order of the new table must be equal: the visible state of the same session, the headline and the complete snapshot may be sent back to the source, only when the top order is not available for the first time, and the new minimum is distributed when the top order is not available `sort_order`. The subsequent synchronisation only updates the task meta and does not top it again, otherwise the slower old task returns beyond the new task created later.
- The first top order must be sent after success. `task_created` Semantic event, to render the running Grouped Cache invalid and tore-off; sessions-index . The current process will not restore the correct order until the missing order is completed and restarted.
- \_Other Organiser `optimisticTaskListByTaskId` It will only enter into force. Initial V4 Ensure only active session with sessions-index Authority task visible; As long as promoted marker and authority is already present, you have to click marker to write group membersship and group first in order.
- I'm sorry, I'm sorry. create/send Accepted border raised to real task id must be written to the same renderer store with the minimum renderable placement `optimisticTaskListByTaskId` Metadata. You can't clear the draft row before you wait. sessions-indexOr else... ACK There will be a gap between the taskline and the authoritative list projection. This metadata is short-term UI overlay, not forgery protection; Other `updatedAt` Sentry values must be used below any authoritative session time, and no local ender clock may be used to compete for ranking or field authority. Following up on the rest of the paper, disktop continuous and web remote capable sessions-index Authoritative metadata reconciliation. Reconciliations must be combined with the task meta field level, with empty titles for the smallest overlay, default mode/provider/status I can't cover it. sessions-index Authority field to follow.

Colour does not store directly CSS value, shall be stored by semantic count and mapped by UI by theme to readable colour:

```ts
type TaskGroupColor = "gray" | "red" | "orange" | "yellow" | "green" | "blue" | "purple";
```

## Data Model

Suggest new service level repo/service, avoid UI direct access repo.

```ts
interface TaskGroup {
  id: string;
  title: string;
  color: TaskGroupColor;
  createdAt: number;
  updatedAt: number;
}

interface TaskGroupMember {
  groupId: string;
  taskId: string;
  workspacePath: string;
  workspaceIdentity?: string;
  sortOrder?: number;
  addedAt: number;
}
```

Ungrouped tab also requires top-level user sorting and therefore need to be recorded separately `Grouped` Top node order in view:

```ts
interface TaskGroupViewNodeOrder {
  nodeType: "task" | "group";
  nodeKey: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}
```

task type `nodeKey` Must contain workspace identity information, not just use `taskId`. For identity isolation or cross-workspace matching, use:

```ts
const workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

Path execution semantics are still used `workspacePath`.

## SQLite Endurance

Group data is persistent to the existing database index library:

```txt
~/.pixcode/v2/tasks-index.sqlite
```

Do not build a new group JSON The source of the truth is not to put the group state into UI store, relay or main process. SQLite is still read and write by the servicees layer repo, UI only service/hook Visits.

It is proposed that three new tables be added:

```sql
CREATE TABLE IF NOT EXISTS task_groups (
  group_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'gray',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_group_members (
  group_id TEXT NOT NULL,
  workspace_key TEXT NOT NULL,
  workspace_path TEXT NOT NULL,
  workspace_identity TEXT,
  task_id TEXT NOT NULL,
  sort_order INTEGER,
  added_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_key, task_id),
  FOREIGN KEY (group_id) REFERENCES task_groups(group_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_group_view_node_orders (
  node_type TEXT NOT NULL,
  node_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (node_type, node_key)
);
```

Index:

```sql
CREATE INDEX IF NOT EXISTS idx_task_group_members_group_order
ON task_group_members (group_id, sort_order, added_at);

CREATE INDEX IF NOT EXISTS idx_task_group_view_node_orders_order
ON task_group_view_node_orders (sort_order, created_at);
```

Binding Notes:

- `task_group_members` The primary key is `(workspace_key, task_id)`, mechanically assures that one task can only belong to one group.
- `group_id` Deleted and adopted `ON DELETE CASCADE` Automatic dissolution of membership.
- `task_group_view_node_orders` (a) Save top-level mix sequences; Group Do not save extras on its own `sortOrder` And avoid the sorting of truths that are divided.
- `node_type = 'group'` I don't think so.`node_key = group_id`.
- `node_type = 'task'` I don't think so.`node_key` It has to be. `workspace_key` and `task_id` Composition and use not to be SQLite/JS Secure code for string cut-off, e.g. `JSON.stringify([workspaceKey, taskId])`.
- `workspace_key` You have to. `workspaceIdentity?.trim() || workspacePath` Generate.

Service level realization reuse `getTasksIndexDatabasePath()` Opens the same SQLite file and follows the existing initialization custom for task index:

- `PRAGMA journal_mode = WAL`
- `PRAGMA synchronous = NORMAL`
- `CREATE TABLE IF NOT EXISTS` Start a schema
- Use to fill fields `PRAGMA table_info` + `ALTER TABLE ADD COLUMN`

Menu moves, draft upgrades, ungrouping sorting and membership changes must be submitted once using SQLite transfer. Broadcast after successful submission list/grouped View invalidation event.

## Query Results

The service level should return to the defined view model, UI for rendering and interaction only:

```ts
type GroupedTaskViewNode =
  | { type: "task"; task: PixCodeTaskListItem; sortOrder?: number }
  | {
      type: "group";
      group: TaskGroup;
      tasks: PixCodeTaskListItem[];
      sortOrder?: number;
    };

interface GroupedTaskView {
  nodes: GroupedTaskViewNode[];
}
```

Service level query rules:

- Filter archived/deleted task.
- Grouped task removed from top level.
- Only seesk in group.
- Group can workspace.
- Empty group maintained.
- Query if current visible top layer task/group Missing `TaskGroupViewNodeOrder.sortOrder`, the service layer immediately completes the user-order in reverse order of creation.
- When querying if currently visible inside group task missing `TaskGroupMember.sortOrder`, the service layer immediately completes the user-ordering in reverse order by the time of the addition.
- Query interface not received `sortBy`;`Grouped` View is only sorted using group of its own users and does not follow the global job sorting method.

### Visibility sources of truth and elimination retreat

The Grouped client projection is consolidated by three different functions. `sessions-index` Only the content of the display is available, but it cannot be shown separately:

```txt
sessions-index summary (title/status, etc.) ───────┐
active task entity keys (visibility allowlist) ────┼─> Grouped client projection
group structure (belonging and user sorting) ──────────────┘
```

- It's important that you take a look at the reality of the fact that you're not the only one who's not the only one who's not. `listTasks()` and press the results uniformly `workspaceKey = workspaceIdentity?.trim() || workspacePath` and `taskId` Grouping; Only exists. `sessions-index`, but the historical summary marked by the task index is not allowed into the Grouped projection.
- New task, continue with the existing ones until the authority of the task index appears promoted/optimistic Interim display of overlay; Active allowlist must not swallow newly created tabs that are already available, or upgrade the optimistic metadata to a durable source of truth.
- task must be written in the same SQLite transfer when moving from active to deleted `tasks.deleted = 1`, and delete corresponding `task_group_members` Top layer with the tab type `task_group_view_node_orders`. A change in the broadcast list is permitted after the transaction is submitted.
- This is the first time that you have to wait to clean up the historical memory and top order references of the old version of the dirty data.
- archived/pinned Group membersship and user sorting remain in order to support recovery and return to their original position; The physical clean-up mentioned above was only for deleted task.
- serviceend `applyGroupedTaskViewOrder` Continues to reject non-existence, archived, deted or penned task as protection for eventual consistency and cannot be replaced by silent neglect.
- No, no, no. sessions-index / Contractor's `kind: "active"` The list is used as evidence that "the bank should remain in the grouped" The caliber is... `!archived`** Contained penned task**, grouped with a "non-panned non-archived" calibre; Use it to offset the disappearance of the line, which will revive the top task and rest in the group. The difference between "attribution has really changed" and "slightly backward left watch" depends on the membership version and the structure version, and not on the level of activity.

Sort rules:

- Top level group: press `TaskGroupViewNodeOrder.sortOrder`.
- top level ungrouped `TaskGroupViewNodeOrder.sortOrder`.
- Group inside task: press `TaskGroupMember.sortOrder`.
- `createdAt` Only for the first-time completion of the missing top-level user sorting, and do not participate in subsequent top-level sorting.
- `addedAt` Sorts only those users in the group that are missing for the first time and does not participate in subsequent group sorting.
- New content must be configured first `sortOrder`, cannot rely on creating time to go to the bottom.

## Interactive

Group itsem presentation:

- Finder tag style colour point.
- group title.
- See the task count.
- Expand/close the entrance.
- More menus.

Group menu:

- Rename
- Set Color
- Delete Group

Task Menu:

- \_Other Organiser `Add to Group`.
- group internal task support `Remove from Group`.
- All table support `Move to top`, the entrance includes the overaction with the right key menu; The root task is executed as the first step of the Grouped view, and moves to the first step of the current group after the task is executed.
- The original pin, rename, archive, mark unread and so on continues to be reused.

## Move and Sort

Grouped task supports drag-and-drop movement, as well as moving task into group, out group or to the top through the right-key menu of task item. `Move to top` is the visible top-up action within the current level; It only changes the grouped view sorting without changing the name of the task workspace/session.

## Rendering stability (total flash is prohibited)

The Grouped subject allows hidden data only if the authoritative data on the first screen\*\* are not available; Once a non-empty list has been drawn, any refreshing, remounting or instantaneous space must continue to render a list - the old data is better than the blank. This constraint is exclusive to the grouped because it is the only task view that places the authoritative list in the component example state with a first screen-bargained view (see box). timeline/pinned/archived From the query cache rendering at the modular level, there is no space frame in nature.

- The first screen lock is a one-time lock, and it is forbidden to follow the Controller list at a moment. `loading`. Every current node of the running task (showing prompt, first tool display, output finished) triggers a round of rechecks, following which the whole subtree is unmounted.
- `loading` "There is no authority on the front screen."The background of the existing list should be refreshed, otherwise the blank text and the doorbar will go off.
- Last authoritative view slows the signature of workspace scope to the modular level, and the ancestors remount / HMR The painting will continue immediately. The cache does not have active invalidation: delete / archive / group changes that occur during unmounting will not take it out, the old lines will be visible and clickable after remounting, and the upper part of the dirty reading window is a refresh round trip. This is a clear compromise between "old data over blank" and not a flaw. To narrow it down, you can only add it. TTL or downgraded to a position, not by expanding windows in exchange for less RPC.
- View-related memo is always signed by value, not by array identity -- otherwise the parent-reconstructing array will create a "refresh change identity and re-upplay" self-absorption ring. The sorter for scope signatures must be hierarchical tie-break To all participating fields; When comparing only first elements, same workspaceKey Two tabs in different purpose are swapped in the tabs arrays and the new signature is replaced and the excess trigger is triggered.
- Two locks for first screen doors to block (`initialized`,`hasPaintedOnce`) Write ref during rendering. It's just because they're monotonous. `false→true`, never fall back) and the new value is based entirely on the input of this rendering: the discarded rendering under concurrent will also perform the value, and the one-tone lock will only open the frame in advance. Any state that can fall back or rely on the order of submission prohibits the reproduction of the writing, and must go effect.
- The reference to the list and the node stabilizes the short circuit by content parity, and the failure is silent (showed only as a flashback, no logs, no indicators). So the embedded object equivalent is always compared with a structure that ignores the key order, no. `JSON.stringify`— Upstream expands the object with conditions, and the order in which you insert is not consistent across the frame. The caliber by `taskListItemStabilization.test.ts` . The key order returns with an example lock.

See calibration and certification requirements. `docs/task-list-refresh-semantics.md` §4.2 / §5.1. Recovering must be fully restarted: vite HMR The old state of the mounted component will be retained, and the results of the observation in the heat replacement will not be conclusive.

## Group Suction Top

Grouped view scrolls with reference to the tree topsucking directory, adding the current group header 's top-suction copy to the outer floor of the skinsked scroller instead of relying only on the original group header CSS sticky.

- A copy of the suction top is shown only when the group header has rolled out of the top of the rolling container and the group content area still covers the top.
- Collapse group does not show top-suction copies; There is no scrollable inner group context for folding, and continuing to suck the top will mislead users to believe that the current is still inside the group.
- Sniffing copy must be used as a scrolled list sibling/External slot rendering, avoiding being cut by the sidebar at the top.
- Drag task/group , and avoids siphoning the header with the original list of heads.
- Suck the tophead to repeat group colours, folding, new task, colouring, grouping off, etc.; Sorting and membership remain unified by the original grouped viewment.

Status layer:

1. Server snapshot: service returned real `GroupedTaskView`.
2. Optimistic view: Menu moves, ungroups, drafts go up, apply optimistic UI, then call service library.

Process:

```ts
async function applyGroupedViewChange(nextView) {
  applyOptimisticView(nextView);

  try {
    await taskGroupService.applyGroupedTaskViewOrder(viewToOrderInput(nextView));
    await refreshGroupedView();
  } catch (error) {
    rollbackOptimisticView();
    toast(intl.formatMessage({ id: "taskGroup.updateFailed" }));
  }
}
```

View change process forbids the bump window without workspaces, and the sorting of unopened workspaces is forbidden by error.

## Service Level Verify

Drop library status must be verified on service level:

- Has a task exist.
- Ask if archived/deleted.
- Group exists.
- Ask if it belongs to another group.
- Crossworkspace task ref `workspaceIdentity?`.
- Whether or not the sorting position is valid.
- Finally, it's still meeting a task that belongs to a group at most.

## Multi-Eternity Boundary

`Grouped` An UI organizational view across workspace, but task executes, archives, deletes are still original workspace/task Process.

- Do not sink group status to play or mine process.
- Do not change desktopend `continuous` & With Cellular `replayable` It's... conversation/task Word-speech.
- Remote workspace member references must pass through `workspaceIdentity` and `remoteSessionId` Available context, ban only press `workspacePath` Match.
- Cell phone. `/remote` Passed still shared-host Re-opening already host, not separate from group view PixCode Agent runtime.
