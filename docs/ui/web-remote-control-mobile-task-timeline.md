# Web Remote Control Mobile Task Timeline

> ** State: Obsolete (2026-10 confirmed when combining status).** Cell phone home shared with desktop after virtual project re-engineering `ProjectSidebar` (See `docs/superpowers/specs/2026-09-09-virtual-project-design.md` § 6.0.3 and deviation records D64The home page of the exclusive mobile phone, the desktop cell phone screenshot and the associated code have been deleted. The following is a historical background and does not provide a basis for realization.

The normal list on the front page of the moving-end remote control task supports both organizational methods, switching from the " workspace " to the " workspace " on the right side of the " All jobs " line (preferably write to this machine):

- Recent (default): Scroll tasks across the workspace, grouping by desktop time line (Today/ Yesterday/ This Week/ Earlier etc.), dates are grouped directly as a parallel partition and are no longer embedded under " Recent ".
- Workspaces: maintain break-up groups, roll-out/close-off, break-off reconnection of remote workspaces.

Both views affect the normal list only; (a) Only the " top-set " partitions are retained above and the top jobs do not recur in the normal list; Run and pending status remain in the task line, no longer separate partitions, and no status filters are provided (see rules).[Cellular Job Home Page](../web-remote-control/mobile-task-home-design.md#home-page)).

Timeline tasklines must retain the workspace identifier to avoid confusion of the same name in different workspaces; The working area view omitted the working area name. Disconnected remote workspace tasks are also not directly open in the time line, and the interactive rules are consistent with the work-segregation model.

Sorting (update / creation time) is on the " More " menu at the top of the page. Sort Logical Focus `packages/ui/src/lib/webRemoteControlMobileTaskHome.ts`, Default Press `updatedAt` Rewinding; Toggle to the creation time by `createdAt` Invert and continue with another time field and `taskId` Do a steady bottom sort.

During this stay, the sequence of tasks and the drums in place remained stable and new snapshots of the state and time file were introduced; New tasks are inserted into the first of the groups to which they belong, and new groups are added at the end. Reorders when you have successfully refreshed, returned the head page, switched organization or sorted. Workspace titles aggregate the number of active/to-dos in the group of non-capable tasks, details and exceptions can be found on the mission's first page specifications.
