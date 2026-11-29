# Task Unread State

## Current constraints

- The unread truth source of the task is unified to tasks-index membership `unreadAt`
- UI Blue Dot, Dock Budge, read-cleared after task selection, all around only `unreadAt` Work
- Queary row consumes through membershipjoin `unreadAt`; Old `taskUnreadByTaskId`,`taskListCache` and `optimisticTaskListByTaskId` No longer serve as the basis for the sidebar judgement
- `lastActivityAt` Only for Updaed sorting, not participating in unread extrapolation or removal

## Press unread view (2026-10-20)

- Sidebar filters the new Press Unread, which is located after the " Recent Update " and uses the Bell icon to tick the original single.
- Unread collection shared with system corner sign `ProjectTree` Selector: Only non-archived and available `unreadAt` (a) The mandate; Include tasks that are top-of-the-line, locally uncategorized, undeleted. Excludes the remaining orphans, deleted items and uncategorized tasks at the remote end. Press `hostId + (workspaceIdentity || workspacePath) + taskId` Go heavy.
- Repeats the recently updated line, date title and 20/20 page, press CLI Updates the time sorting, not by unreading time or reset to top. No results indicate "no unread tasks at this time". The notification switch controls only the system corner sign and does not affect this list.
- View preference to use existing client storage to synchronize with the same-source window; Switches to do not change the current mandate, project/cluster folding or task organization.
- Opens a task to follow the read-in process of desktop and mobile phones. The list automatically removes the read line after the Host has submitted it; We'll continue to comply with the late clearance. `expectedUnreadAt` CAS. The chat is not closed because the filter results have disappeared.

```text
Host tasks-index.unreadAt → Shared ProjectTree → Common unread selector → By unread list / system index
Open the task on the desktop or mobile phone → Original read command (CAS) → Host submission → Shared tree refresh → List update
```

SBV07 Desktop validation menus, updated time order, page breaks, reload preferences, read removal and empty; Cell phone. shared-host Verifys that touch filters, opens the real task to clear unread, returns empty after the task, and does not add host. Selector single-covered archive, project visibility, roofing, complete remote identity and weighting; GUI Keep pinging.

## Key links

### Active tag not read

- Entry: right-click menu, Header more menu
- Action: Call `pixcodeTaskService.setTaskUnread(..., true)`
- Renderer only applies to query row `{ unreadAt }` Field overlay; After success with tasks-index Remembership reconciliation, block the entire session of return activity/status

### Passive tag not read

- Entry: Host `background_terminal` (a) the signal is completed in real time; Normal status, history reading and replay do not create unread. Only `completedSuccess`(and Goal verified/no Goal) with `error` (a) Generate the signal; `completedInterrupted` Indicates that the user stops the old execution on its own initiative, interrupts the new message or creates a new dialogue without creating an unread alarm.
- Action: dektop base unique directory tasks-index; Purging trees after lasting success, without first making UI unique unreadable.
- v4 sessions-index Reconstructing the backstage operating state no longer held by the old renderer monitor; host `taskIndexSyncer` I'm only responsible for reducing the final harvest of the case. `task_status_changed`, don't judge whether a renderer is currently looking at that tsk.
- Views the status of a complete desktop navigation address, or the same task that is actually displayed on Web Front. Home, backstage, draft, covered chats and disconnections are not viewed; You can't just look at it. activeTaskId Or the final navigation position.
- The moment of Main `mobileTaskView` Event-by-incident evacuation by intergenerational, serial and Bridge identification; The broad screen shared the paper, and Web was not the second automatic writer. Reservations `mobileViewState` For navigational restoration.
- Writing and new viewing for completion of the same task/CAS Threads in the only writer: returns the marker in the way and writes from the ownr after the exact reader CAS. Slow reading cannot clear new completions after departure; Repeats the valid view status without removing manual unreading. Detailed time series and owner's contract. [\_Other Organiser](../task-list-refresh-semantics.md).
- `task_status_changed` This post is part of our special coverage Global Voices 2011. Only then. `setTaskUnread` Sent `task_meta_changed` It's driving. task-index Remembershipjoin `unreadAt`.
- (a) Exiting the backup and autocleaning of the front desk: the user is looking at the signal when it is completed (complete desktop navigation address or valid Web front desk) and does not immediately write unread, but only records the "front desk completed"; Window failure, minimization, or page hiding adds to unread taskbar bubbles, tray red dots, blue dots when the user leaves (covers the scene " Watching the task done minimizes the person directly "). The user returns to the window (refocus/revisible visible) and returns the exact marker automatically by writing when the task is still in front of the task - the blue dot is not allowed to be stuck on the job that is being opened, forcing the user to move back and forth; When the user goes to another task while leaving, the unread alarm is kept as a back-processing reminder. (b) Never during the focus period; The task opened after completion was cleared on the basis of the read-out contract. Known boundaries: Reopen the same task before writing and leave, and will be completed when leaving; The remaining writings before closing the entire application are done as best as possible and do not guarantee that they will be left behind. I'll see you there. `useProjectUnreadSignals`.

### Clear read after viewing the task

- Desktop entry: `useWorkspaceTaskNavigation`
- Action: Activate target tab first, then press current tab `remoteSessionId` Parsing precise service examples
- Read from the currentsk query row `unreadAt`; Apply first when you exist `{ unreadAt: undefined }` Field overlay, call again `pixcodeTaskService.setTaskUnread(..., false)`
- Press after success tasks-index Remembership reconciliation and remove overlay; Remove overlay, re-extract membership if failure allows blue dots back
- dsktop timed job execution session repeats the same read contract: Scheduler ends when the user stays in Automations route `cronAutomationId` performance session marked as unread; A visible selection of "not working on a project" requires that the executive session be part of the "task" partition of the project. Click on a blue dot or task line to read from the clicked queryrow `unreadAt` Press accuracy. `workspaceKey + taskId` Clears, not relying on current active session, or skipping on cron education.
- This process must be maintained sessions-index `lastActivityAt`, open the task or unread the task so that the historical task does not jump to the top
- Cell phone Web Remote Control Entry: a hit on the first page of the assignment `WebRemoteControlTaskTarget.unreadAt` It's a visual snapshot of this user. If Existing, with workspace called after the target is created by the current Bridge, cross workspace `pixcodeTaskService.setTaskUnread(..., false, expectedUnreadAt=task.unreadAt)`; No cell phone can be relied on for query cache hydrating.
- Cell phone read. compare-and-clear: tasks-index Current `unreadAt` Still equals `expectedUnreadAt` We're not going to be able to do this until we get rid of it. If the task is followed by a new final unread, the late old clearance must no-op , and returns the current meta. This comparison and writing must be at the same level of repository atomic boundary, not at the Web/UI Check it out and write.
- `unreadAt` I'll take the unread one. CAS marker; The same task must generate strict incremental value in SQLite writing services every time you write unread. Use the previous value plus one when system time does not go forward or call back, and the caller is forbidden to direct `Date.now()` As the only version. Clear `unreadAt` Change only unread membership and not reset final distribution of durable marker.
- The cell phone failed to read and write without stopping the opening of the task, reverting to the front page and reusing it tasks-index Authority snapshots; desktop `useWorkspaceTaskNavigation` Existing query-cache Overlay with `desktop-continuous` The chain remains unchanged.

## UI Read calibration

- \_Other Organiser `membership.unreadAt`
- System corner sign and press unread list: share Host `ProjectTree` Unread Selector, but counting semantic fork - blue dot = all unread, horn mark = this app runs the new unread ()`countUnreadTasksSinceBaseline`, baseline by `mergeBaselineForHostsInTree` Press the host to create and absorb the remote unread history of late online. The blue dot and angle 0 at startup is the expected form, not the bug. For more details. `docs/desktop/windows-taskbar-unread-badge.md`

Both entrances end up being consumed. tasks-index `unreadAt`; You can re-assembly, helper, but not back to old `taskUnreadByTaskId` As a matter of operational fact.
