# Mobile-end remote control mission homepage re-engineering programme

> ** State: Obsolete (2026-10 confirmed when combining status). ** Cell phone home shared with desktop after virtual project re-engineering `ProjectSidebar` (See `docs/superpowers/specs/2026-09-09-virtual-project-design.md` § 6.0.3 and deviation records D64 The home page of the exclusive mobile phone, the desktop cell phone screenshot and the associated code have been deleted. The following is a historical background and does not provide a basis for realization.

> ** Current status: implemented. ** Original code entry is `packages/ui/src/WebRemoteControlMobileShell.tsx`, `WebRemoteControlMobileTaskHome.tsx` and `hooks/useWebRemoteControlTaskOpen.ts`; The "recommended/executed order" below retains the design trail and does not mean that it is to be achieved. Current remote-control links using external replay `data.payload` app payload. The interaction in this paper with respect to the mission's home page/truck workspace remains valid; Old play token, HTTP bootstrap,`bridgeToken/wsUrl` Assumptions are abandoned and no longer serve as a basis for realization.

See product and architecture overview. [Web Remote Control Overview](./web-remote-control-architecture.md). This is a record of the interactive contract between the home page and the chat page on the phone. Topics such as time lines, themes and broad screen lists are integrated navigation in the overview.

## Background (before modification)

Before the change, the cell phone-end Web remote control used the desktop end again `WorkspaceSidebar` and chat areas:

1. Cell phone page under a small screen. `WorkspaceShellLayout` Change to top-down structure.
2. The first half of the table sidebar is still a tailor that contains workspace, task entrance and some desktop sidebar capabilities.
3. Use the desktop chat area for the second half.

This structure can quickly re-use the existing logic, but is not suitable for the new cell phone-end information architecture. The new goal is to turn the end of the phone into two clear pages:

1. First page: Workspace and task list on current device.
2. Chat Page: Continue with the desktop chat component after a task is selected.

Core changes are that the desktop tasklist UI is no longer used by the mobile phone end, but the business logic of task clicks, cross workspace switching, mobile view state reporting continues to re-use the existing desktop remote-control links.

## Objective

1. The home page of the remote-controlled mobile phone displays workspace card, card can be expanded, and then the job under the workspace can be displayed.
2. Click on the task to enter the chat page, which continues to use the existing header and V4 session chat history.
3. Task click logic reuses existing Web remote logic:
   - Also workspace task: directly select the task and report to Mobile View state.
   - Crossworkspace task: Request new workspace Bridge, re-enter the corresponding task.
4. Scanning the initial state does not automatically enter the chat page.
5. If the scan entry has an initial tab, the front page automatically expands the workspace card of the tab and displays the corresponding tab rows as the selection.
6. Keep desktop and mobile selected mode separated, and no reverse switch to the current desktop tab/task.
7. Compliance `workspaceKey = workspaceIdentity?.trim() || workspacePath` Rules for identity segregation.

## Non-target

No first edition:

1. A new workspace for the phone end.
2. New Cell Phoneend SSH / WSL / Docker remote session.
3. Cell phoneend manages workspace outside the desktop window.
4. Multiphones control the same desktop window.
5. Redo chat components, PixCode Runtime or replay protocol main link.
6. Allows desktop to synchronise to the cell phone-side selected task.

## 2026-05-02 Supplement: new task portal at workspace level

To complete the closering of the end of the mobile phone, the first page of the mission provides the "New Job" portal (2026-09-23 is the right bottom-hand suspended button) + the field selects the bomb layer, see the "First Page" section), with the following behaviour following the selected workspace:

1. And workspace:
   - Call `startDraft(workspacePath, workspaceIdentity)` Enter the draft.
   - Report. `updateMobileViewState(workspaceKey)`(No, I don't. taskId) avoid continuing to highlight old task.
   - Enter the chat page.
2. Cross workspace:
   - Come on. `switchWorkspace(workspaceKey, { mobileNavigationIntent: "chat" })`, and not passed `taskId`.
   - Target Root to `initialTaskId=undefined` Starts, enters the draft of the workspace.
3. Web Remote Control `switcher` Add Optional `startDraft(workspaceKey, { mobileNavigationIntent })` (b) Capability, which allows for uniform access to mobile phones; If you do not support the realization of this capability, you can still retreat. `switchWorkspace + updateMobileViewState`.

This should be supplemented by maintaining the existing rules on identity segregation: `workspaceKey = workspaceIdentity?.trim() || workspacePath`.

## Recommended programme

Use mobile shell instead of continuing the remodeling `WorkspaceSidebar`.

UI:

```text
WebRemoteControlMobileShell
  ├── home: WebRemoteControlMobileTaskHome
  │     └── workspace card list
  │           └── task rows
  └── chat: existing chat header + V4 session chat surface
```

Desktop End and Wide Screen Web Remotely Continues the Existing `WorkspaceShellLayout` the layout of the desktop. Only satisfaction. `webRemoteControlWorkspaceSwitcher` , and only two pages of shell are entered at the moving end.

The benefits of doing so are:

1. The first page UI can be designed entirely on the end of a cell phone experience, free of the historical structure of the desktop sidebar.
2. The chat pages still use existing chat capabilities to reduce risk.
3. point click, workspace Bridge, mobile view state not re-created, only pull out for shared hook.
4. Follow-up does not contaminate the desktop if the front page of the cell phone continues to evolve, such as search, status screening, equipment login.

## Page Model

### Home Page

The first page will be used to browse open workspace and task in the current desktop window. 2026-09-23 Grouping List for Original App style, according to priority to " Process Blocking > Seeing Progress > Continue Work > Switching Computers " (prototype confirmed on file) `prototype/mobile-remote-redesign` Branches).

```text
┌──────────────────────────────────────┐
│ [] Alice’s MacBook Pro ● ⌄ (…) │ ← Header: platform icon + computer name + online point, click to return to the device list
├──────────────────────────────────────┤
│ Pinned 1 │
│ All tasks [Recent | Workspace] │
│ Today 3 │
│ ┌──────────────────────────────────┐ │
│ │ ✋ Migrate device list to relay v2 interface │ │
│ │ z-code · 2 minutes ago · 2 items to be confirmed │ │
│ │ ◌ Supplementary attention deduplication signature test │ │
│ │ z-code · Just now │ │
│ │ • Fixed flashing when switching themes on mobile phone │ │
│ └──────────────────────────────────┘ │
│ Yesterday/This Week/Earlier… [+ New Task] │
└──────────────────────────────────────┘
```

1. Header (fixed to top):
   - Device entrance (2026-10-14, home cell phone shared with wide screen remote control the current behavior behind the project sidebar, prototype archived on `prototype/mobile-device-row` Branch: Above the top of the sidebar, on the "New Task", with the "New Task" as ghost `lg` All right, no line. Lines are the platform icons (the device platform remembered by the machine, the generic computer icon when unknown), the computer name (the computer)`font-medium`, single-line cut-off without renaming; Missing display of Unnamed Devices with `ChevronsUpDown` Arrows; No "Current device: " prefix and no online points. Line-wide dots, readable names and tooltips for Switching Devices, click to call `deviceNavigation.chooseOtherDevice()` Returns the device list. Cellular end-user line to top of original white (no additional) `pt-11`), wide screen is located `h-12` Pull down the block. Not injected `deviceNavigation` Do not render equipment rows from time to time.
   - The remote sidebar does not show " Automation " and " Plugin Market " entrances. And narrow screens and broad screens, home-only (b) To adhere to the same boundary as the created workspace Bridge page; Equipment switching and new task entrances are maintained. The current remote control does not carry these two main views and cannot leave a click to be reset the chat portal. The desktop end still displays the original entry and follows the original navigation, not hidden by window width.
   - The term transfer is `reconnecting` , following the floating hint in the top of the mobile shell "are automatically reconnecting... " (do not intercept the click) and the device does not load the connection state.
   - The " More " menu on the right: Sorting (update / creation time), All (workspace view only), Appearance (theme submenu), Refresh.
2. Do not show the number of scans, "Workspaces and tasks on current device" headings and "n workspaces. m jobs" again.
3. Partition top-down: a list of all tasks (toggle right by the " Recent Workspace " segment) has been put on top. 2026-09-24 Cancel the priority for processing, running independent partitions and mobile phone operations without adding status filters:
   - Toped: all unarched `pinned` task, including tasks in operation, pending approval.
   - Normal list: the rest of the non-archived table. Recent views (default) group by desktop timeline; The Workspace view is for the first time grouped in the order of workspace returned by desktop. Shows the first time you want to update / create the time in reverse by the selected time.
   - Every task only shows up once. Status, attention, back-office work or time change only updates the line content, does not move the displayed tasks, and does not change the order of this stop date drum relative to the already existing group.
   - New tasks are immediately inserted into the first of the groups to which they belong, and new assignments are sorted according to current time preferences; Adds a new group to the end of the normal list, without automatic expansion and without automatic scrolling. (b) Change attribution immediately by toping/elimination; The top zone remains at the top. The task of archiving, deleting or snapshot removal is immediately removed from the display.
   - First load, successfully refresh (including retrying/returning on the first page), re-entering the first page, switching or sorting in a single row. Refresh failure to keep current order and content; Automatically push no reset. Recalculates the dates when the language changes.
   - No member top/date partition as a whole is shown; The working area remains removable with a foldable title and empty state. Subsectors with subheadings with small words and numbers, each of which is a group `rounded-xl` list.
4. Task Line (but not below 56px can be clicked):
   - Fixed 20px status bar on the left: toggle to circle; Need to process hand-raising icons for warning colours; (a) Running in circles; (a) The error is reported as a red alarm icon; Not read blue dots; It's still empty. icon with a different shape with a readable name, and not just a colour.
   - First line header single line cut; The secondary behaviour " Workspace Name. Relative Time " (the working area view omitted the working area name) by adding a warning "{count} item to be confirmed at the end of the processing period, and a red "backing error" at the end of the error reporting; Lines do not place status tags on the right side.
   - Draws a running line at the bottom of the row when there is a workflow running.
   - Currently select a task using a selected background; Disconnects the tab in the remote working area.
5. Grouping titles for the workspace view can be clicked on folding: the workspace icon (local folders / remote cloud / dialogue), name, "tele" label for the remote workspace, number of tasks, folding arrows; Unread displays the aggregate blue dots when closing. The heading also shows " n " in operation " " " m, hidden when the number is 0 and visible for extension/repeal. (a) Only the group is not capped and is to be dealt with by the number of questions rather than by the number of entries; Tasks with antention are included in pending tasks, while the remaining tasks that run or have back-office jobs are included in operations. Count changes do not automatically expand or sort. Path is hidden by default, only in small words when the working area is renamed. Displays the " Unconnected" and "Reconnected " buttons when remote disconnects are disconnected. `lastConnectionError` Displays in small words under the heading. Default to expand the current workspace, " Put All Up " in more menus.
6. New task: The bottom right-hand hover button "+ New task" (both views). Select the working area from the bottom after clicking: the latest active time by the working area (maximum size of the group) `updatedAt`) Sort, display type, path and nearest time; Direct access to drafts when there is only one available workspace; Disconnected remote workspaces are ashted and provided with "reconnection". Continue above after selection `startDraft` Rules.
7. Status: first load showing skeleton lines; Show the New Job button when no task exists (hidden suspended button at this time, not shown button when no workspace exists); Loading or operation failed to show inline error entries and " Try again ".
8. The wide screen remote-manufactured tasklist is not in the scope of this re-enactment, nor is it shown `attention`.

2026-05-28 Supplement: Add a global pinned section to the top of the front page of the mobile phone. Desktop Enderer is read at the same time as synchronizing job snapshots `kind: "pinned"` and `kind: "timeline"` Two types of sqlite list; Mobile First Page `pinned === true` Take out the top partition and hand over the non-top task. workspace/timeline Normal list. The top job will not be repeated in the normal workspace card or timeline list, but an active check and selection must be matched by a pinned partition and normal grouping. 2026-09-24 no longer affects subdivision attribution.

The front page has its own scroll area and cannot rely on the desktop sidebar 's scrolling container. Workspace snapshot (first load, return home update, `onWorkspaceListUpdated` by: `WebRemoteControlMobileShell` Pass. `useWebRemoteControlWorkspaceList` (a) Unanimously hold the same projection with the first page and the top column of the chat page; It's just a display cache for desktop snapshots, without adding a query entry or rotating it.

### Scroll Border of Workspace Queue

(a) Each extended group shows the full height of the first five tasks after switching the first page to the Workspace view; When more than five entries are made, the list of tasks is rolled vertically within the group and the full tasks and the existing clicks are retained. Five are displayed in high order by content, and no lines are set aside. The group header remains outside the scroll area of the list, and the count still indicates all tasks of the group.

The height is calculated using the actual first five task lines, updated with changes in the interface font, workflow lines, etc., and does not specify Article 5. The workspaces are rolling independently, and the front pages can still be rolled to other groups. The " Recent " view, the global top area, the wide screen and the desktop list are maintained as presented. This limit is UI layout only, without changing snapshots, sorting, task owning or continuous/replayable The link.

Receiving and Inspection MH05\_: Covered by 0, less than 5, exactly 5 and more; Over and above the end of the article, other groups and headings are not scrolled along the group; The limits of roll-out/folding, additions and subtractions of tasks, symbols and changes in the prevalence of work are still correct. Cell phone. PixCode Light / PixCode Dark, Chinese and English verify and keep wide screen returns. Example used in browser `remote-device-switch.mjs`, the scrolling assertion is located `remote-mobile-workspace-scroll.helpers.mjs`, still pending controlled replay validation.

### Attribution and acceptance of the order displayed on the first page of the cell phone

```text
Desktop task owner → existing replayable snapshot → Shell's unique snapshot projection
                                         ├→ Task line/workspace count: read latest facts
                                         └→ The display order of this stay on the homepage (only identity key, date bucket)
Automatic push → retain existing ownership/order + insert new items at the beginning + remove invisible items
Refresh successfully/switch view or sort/re-enter → Rebuild display order according to latest snapshot
Leave the home page → discard this display sequence; do not persist, do not increase the accepted queue
```

Use of Identity `workspaceIdentity?.trim() || workspacePath` Add `taskId`; The same taskId The different work areas cannot be shared. (a) Refreshing successful and fast-photo atoms; Expire refreshment cannot cover the push of arrival between them, and failure cannot trigger re-alignment. This display of memory belongs only to the mobile phone UI, without changing the fact of the desktop continuous, mobile phone replayable task or restoring borders.

Receiving scene:

- MH01: Operation pending approval Recovery Completion/faulting/end-office completion: line content and header count updates, workspace/date barrel and existing rows remain in relative order.
- Yesterday's mission was updated to this day and sent across midnight: the current stop does not change the date barrel; Resets the current date and time fields after successfully refreshing.
- MH02\_: additional tasks to be added to the top of the cluster; Rotation without delay and without repetition; Archived/deleted/workspace removed from snapshot immediately.
- MH03: Displays the number of active, pending tasks when the workspace is folded, does not top up the whole picture and does not count multiple interactions of a task as multiple tasks.
- MH04: manual refreshing successfully, failure to retain, relatively new push during refreshing not being covered by old requests; Returns the first page and replaces the sorting/view using the new order.
- Cell phones are subject to deep-seated themes, in Chinese and English, and are entitled to read titles with no horizontal spills under long working areas; The broad screen and desktop still use the existing sorting semantic.

### Chat Page

Chat page returns the main contents of the existing workspace:

1. Topbar: The left side of the "snip" returns the first page; In between the current title of the task (draft is "new task") and the name of the workspace, the subtitles for reconnecting are replaced by the circle and "is automatically reconnecting..."; Keeps the theme menu on the right.
2. Return button with warning numeric agglomerations: Counts in addition to the current tab `attention` , the number of tables not displayed at 0; Readable names contain that number.
3. Browser tab title with prefix "(n)" (all statistics on the front page, chat pages do not contain current tab) while leaving remote control page.
4. Continue to replay the simplified movement chat header and Root injections of V4 chat center (finally by `packages/ui/src/v4/SessionPane.tsx` (c) Carrying the session.
5. Mobile-end presentation rules for metinal, Browner, sidepane follow existing remote control strategies and are not extended this time; Chat content area does not change.

### Chat Page Interactive Float Borders

Cell phones remote-controlled chat pages reuse desktop session components and maintain a layering and operating pattern consistent with the desktop; The end of the cell phone is just tightening the size of the layer to avoid introducing another model selection to fit the narrow view. Yes. `web-remote-replayable` And in the face of the phone, the interactive float must satisfy:

1. The full interactive content after opening is located in the current visual view, and the left or right may not be circumscribed by the root of the page.
2. Models select to continue using the programmer first and Model second menus consistent with the desktop; The mobile end model 2nd menu is capped at a narrower width and automatically shrinks to the edge of the view via the current range of Radix; When shrinking, removes the minimum width limit of the shared menu, and the long model name is cut inside the menu entry without changing the first and second content to a single column long list.
3. The branch selection and the Todo fold preview in the right state panel are pre-opened vertically, with Radix flipping between top/down; It is prohibited to hold them on the left side of the status panel.
4. The width of a single layer should not exceed `calc(100vw - 2rem)`; Long model names, branch names and Chinese English scripts are cut or scrolled from the inside of the float and cannot be rolled horizontally by the page itself.

The current boundary with the rehabilitation is:

```text
Current (mobile phone)
provider root menu -> desktop-width model submenu -> viewport clip
status panel row    -> forced left popover             -> viewport clip

After repair (mobile phone)
provider root menu -> narrow model submenu (maintains second-level interaction)
                   -> min(desired width, Radix available width) -> viewport edge
status panel row    -> bottom/top popover                       -> viewport collision handling

Desktop/Widescreen Web
provider root menu -> desktop-width model submenu (keep status quo)
status panel row -> left popover (maintain status quo)
```

This boundary belongs only to the renderer establishment; Do not change mobile shell navigation, task/session Projection, `CommandInbox`, owner/lease, relay or `desktop-continuous` / `web-remote-replayable` Semantics of delivery.

## Scanning Initial State

In the current chain, desktop main will pass. `initialViewState` Back to when the scan started. workspace/task.

New behaviour:

1. Bootstrap still choose `mobileViewState -> initialViewState -> first one workspace`.
2. Web still open the corresponding workspace Bridge, secure the current Root/App There is a workspace service available.
3. Mobile shell initial page fixed to `home`.
4. Page Based on `activeWorkspaceKey` Expand corresponding workspace card.
5. Page Based on `activeTaskId` Mark the corresponding taskrow as selected.
6. Do not automatically enter the chat page.

`initialTaskId` At this stage, only the " page selection " is expressed, which cannot be triggered `onNavigateToChat`, and do not re-open the process by clicking on the task.

So the user scan first sees all of the current device. workspace/task , and you can clearly know which workspace is under the desktop sweep.

## Click on task flow

Task opens logic from existing `WebRemoteControlTaskIndex` , and then we'll share it.

```text
useWebRemoteControlTaskOpen
  input:
    switcher
    activeWorkspacePath
    activeWorkspaceIdentity
    activeTaskId
    onSelectTask
    onNavigateToChat
    onSwitchingChange

  output:
    openTask(task)
    switchingTaskKey
    error
```

A one-time navigational intent is required to cross a workspace and enter the chat page. `initialTaskId` Inverse:

```ts
type WebRemoteControlMobileNavigationIntent = "chat";

interface WebRemoteControlWorkspaceSwitchOptions {
  taskId?: string;
  mobileNavigationIntent?: WebRemoteControlMobileNavigationIntent;
  markTaskReadExpectedUnreadAt?: number;
}

interface WebRemoteControlMobileShellProps {
  initialNavigationIntent?: WebRemoteControlMobileNavigationIntent;
}
```

Rules:

1. `WebRemoteControlWorkspaceSwitcherApi.switchWorkspace()` , and expand the second parameter to `WebRemoteControlWorkspaceSwitchOptions` Old calls are not passed. `mobileNavigationIntent` The behaviour remains the same.
2. Web's on call. `openWorkspaceBridge()` Front `mobileNavigationIntent` Suspended as memory pending incent.
3. New Bridge rendering Root/MobileShell , and then sending intent as `initialNavigationIntent` Enter, MobileShell consumes and emptys after the first time.
4. Sending incent not written URL, do not write `mobileViewState` And it doesn't go to the disktop mine; It only addresses the drop point of the current browser page after Root return.
5. Scanning Initial `initialTaskId` Do not set sending indents, so only the front page card and tickrow are expanded.

Also workspace task:

1. Calculator `taskWorkspaceKey`.
2. Determines whether this is equal to the current `activeWorkspaceKey`.
3. If the tab in the front page snapshot has `unreadAt` From current Web remote control Bridge `switcher.markTaskRead(task)` Visible Call `setTaskUnread(..., false)`; This move must not rely on Root's internal desk query Cache already hydrated.
4. Call `onSelectTask(task.workspacePath, task.taskId, task.workspaceIdentity)`.
5. Call `switcher.updateMobileViewState(taskWorkspaceKey, task.taskId)`.
6. Switch Mobile shell to `chat` page.

Crossworkspace task:

1. Sets the status of switching.
2. Call `switcher.switchWorkspace(taskWorkspaceKey, { taskId: task.taskId, mobileNavigationIntent: "chat", markTaskReadExpectedUnreadAt: task.unreadAt })`.
3. Webend to target workspace shared-host After Bridge, use target Bridge `workspacePath/workspaceIdentity` And in the front page. `unreadAt` Call `setTaskUnread(..., false, expectedUnreadAt)`; Failed to record logs only, and not to prevent task opening.
4. Root receives new Bridge rendering after finished `initialTaskId` , and select the task.
5. MobileShell consumes the one-time navigational intent of this user click process, enters `chat` page.
6. Record when Failed `logger.error`, and stay on the front page to display the error.

The identity and failed boundary opened by a remote mission (2026-10-13):

- The remote project adaptor for Host must be `resolveSessionDirectories` Before returning, use and `readTree`,`prepareSession` Same resulter registered and completed as true cwd** returned** `workspaceIdentity`. No direct copying of the requested identity, no changes to cwd, project attribution and additional catalogues; Can not open message
- `project-workspace-navigation` Retain tasks, directories, equipment identities and member replacements. If the directory or identity is inconsistent, it is rejected without creating a new local scope or relaxing it to a comparative path only.
- Click to cross a workspace job only set a waiting condition. Old Root does not enter chat pages in advance; Target Bridge, once successful, by the new Root `chat` Intent to complete navigation. Failed to keep home page and original active task, not registering failed target as current UI workspace/task; Click to retry again, without automatically retrying or switching to a local task.
- Bridge has failed to structure `{ reason, message }` Should Show `message`, Retain `reason` For transmission recovery judgement. It's not allowed. `String(object)` The display of errors should also not be used to rewrite the type of transmission error to undermine the recovery contract. Continues to select and enter the chat page directly with the workspace task.

```text
Click on the phone list → wait for bridge → Host restores the existing task directory → adapter registers remote identity
                                               → Navigation verification → shared-host attachment
                   ├─ Success → New Root Consuming Chat Intent → Target Remote Task
                   └─ Failure → Exit waiting, display message → Keep list and original task
```

Return `MRO01` Overwrites the existing remote task success, directory/identity mismatch rejection, structured failure, failed retry and coworkspace opening. (b) The use of real project storage and identity adapters at the service level; The interactive candidate for mobile phones is located in `packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-task-open.mjs`, via the real Web entrance and RPC Frame protocol control Bridge success/failure, covering deep themes and Chinese and English. That doesn't mean it's real. SSH, real or online deployment has been verified.

2026-10-13 Validation: 4 sets of themes/language configurations of the local Chrome 390px passed; Opens the local history, then asserts that the long-range Bridge waiting/failing list, message hint, the remote body and identity after a successful re-test, opens the same workspace without creating a new Bridge. Controlled history snapshot through V4 schema and real RPC Event enters page without model request; Interception and communication records are located at `.tmp/remote-task-open-e2e/`. Keep using examples.

Note: The scan starts with a question that affects only the selection of the front page, and does not call this click process.

### Unread Clear Borders After Cell Phone Opens Task

The blue dot from the first page of the cell phone assignment is sent by the desktop reprieve. `WebRemoteControlTaskTarget.unreadAt` Photos; Task query Cache in Root is another data surface with the current Bridge walk-in. Query Cache cannot be hit while clicking on a task `unreadAt` As to whether to clear unread prefixes, otherwise the same challenge skips persevering when it is active, cold or cross Root remount.

```text
mobile home snapshot task.unreadAt
  │
  ├─ same workspace -> current bridge markTaskRead(expectedUnreadAt)
  │                     -> tasks-index compare-and-clear
  │
  └─ cross workspace -> switch option markTaskReadExpectedUnreadAt
                         -> target bridge connected
                         -> target service compare-and-clears tasks-index unreadAt

desktop task selection -> existing query-cache optimistic clear (remain unchanged)
```

Binding:

1. Only the first page of the phone is clicked and the snapshot is clearly on. `unreadAt` , at which time writing is initiated; Read task doesn't create meaningless mutation.
2. With workspace using the current Bridge service; Cross workspace must wait for target Bridge to use target after creation service, ban main/relay Holds or changes the business status.
3. Target parameters have to go through. `workspaceIdentity`; Continue the path execution semantic `workspacePath`.
4. Tag failed to read the navigation. Back to front page with authority tasks-index Snapshot to determine whether blue dots are back on.
5. Desktop `desktop-continuous` It's... `useWorkspaceTaskNavigation`, query-cache Overlay, Sort and `lastActivityAt` The logic remains unchanged; This action only exists on the Web remote control switcher.
6. The cell phone has been read to confirm this first page of the snapshot alert: repository must be written at the same atom within the boundary. `unreadAt` and `expectedUnreadAt`.(a) Clearing on equal terms; Returns the current meta when it is not equal and does not change the event, and it is forbidden to overwrite the subsequent background by late old clicks or error unread.

## Component Split

It is proposed to add or adjust the following UI files:

1. `packages/ui/src/WebRemoteControlMobileShell.tsx`
   - Cell phone controls two pages of shell.
   - Management `home/chat` page status.
   - Manages to return home.
   - A one-off result of the consumption of workspace click `mobileNavigationIntent`.
   - Holds the transition overlay.
2. `packages/ui/src/WebRemoteControlMobileTaskHome.tsx`
   - Render the head page.
   - Load workspace/task Quickshot.
   - Manages the workspace card rollout state.
   - According to act workspace/task Initialize and expand and select.
3. `packages/ui/src/hooks/useWebRemoteControlTaskOpen.ts`
   - There's a smoke. `WebRemoteControlTaskIndex` The task opens the logic.
   - For moving the home page and the old task index to reuse.
4. `packages/ui/src/lib/webRemoteControlTaskIndex.ts`
   - Keeps and expands grouping, sorting, and defaults to expand the key calculation.
5. `packages/ui/src/app-shell/WorkspaceShellLayout.tsx`
   - Render the cell phone at the remote control point. `WebRemoteControlMobileShell`.
   - Removes the remote-controlled dependence of mobile phones on topsidebar height drag.
   - Desktop end remote-control layouts remain as they are.

## Data model supplement

Current `WebRemoteControlTaskTarget` The base fields required for the first page are already included:

1. `taskId`
2. `title`
3. `workspacePath`
4. `workspaceIdentity`
5. `remoteSessionId`
6. `workspaceLabel`
7. `workspaceKind`
8. `createdAt`
9. `updatedAt`
10. `provider`
11. `unreadAt`
12. `pinned`

Show field on the first page:

1. No new top device section, version 1 `deviceLabel` protocol field, only displays the current remote connection status. Next time you want to show the real name of the device, you need a visible extension. `WebRemoteControlWindowBootstrapResult` / `WebRemoteControlWorkspaceListResult` Add Optional `deviceLabel`, and provide the connection status file as fallback.
2. The latest update of the workspace card is not added `workspaceUpdatedAt` protocol fields, grouping by workspace on the front page of the Mobile to get the maximum of the group task `updatedAt`. No workspace without a desk does not show the update time.

In order to support the status pill in the screenshot, it is proposed to add an optional display field:

```ts
displayStatus?: "idle" | "running" | "completed" | "error";
// 2026-09-09 Postscript: Whether the session is hung with background work (dynamic workflow run / background bash / separated subagent).
// Only participates in list running layer sorting, does not affect displayStatus; the source is hasBackgroundWork of sessions-index sidecar.
hasBackgroundWork?: boolean;
// 2026-09-14 Postscript: Workflow run summary (≤ 4 runs: running first, followed by the most recent one), the source is the workflowActivity of the sidecar.
// The mobile phone row draws the Workflow icon + mini track light + current phase name (24px, 13px text) under the title; it is only drawn and does not participate in sorting or status pill.
workflowActivity?: SessionWorkflowActivity;
// 2026-09-23 Postscript: For pending interactions (permission approval/user questions) that are pending in the session, see "Signals need to be processed" below.
attention?: { kind: "permission" | "userInput"; count: number };
```

Field sources are layered by authoritative level and multiple caches cannot be considered as equivalent:

1. Task Line with sessions-index Real time, activity sidecar `phase` It's the only authority in the current state of display:
   - `prewarming` / `running` → `running`
   - `completedSuccess` / `completedInterrupted` → `completed`
   - `error` → `error`
   - `draft` Do not produce lasting task rows; If the data is accidentally brought in `draft`♪ Don't take it as a last resort ♪ ♪ Keep walking down the first level fallback ♪
2. Nothing. sessions-index Read the current renderer 's name only when it is available:
   - `creating` / `queued` / `streaming` / `waiting_permission` / `waiting_user_input` Wait for my life. `running`
   - `failed` → `error`
   - `completed` → `completed`
3. Read only when runtime Cache is not in a clear state tasks-index Enduring Final:
   - `completed` → `completed`
   - `error` → `error`
4. Single Endurance `status=running` Just to indicate that the old process may not have been properly finished and cannot prove that the current host is still running, fallback is `idle`.

This priority must cover all directions of conflict, not just repair. `running`:

| sessions-index activity                     | Old runtime / lasting cache      | Cellular display                                       |
| ------------------------------------------- | -------------------------------- | ------------------------------------------------------ |
| `prewarming` / `running`                    | `completed` / `failed` / `error` | `running`                                              |
| `completedSuccess` / `completedInterrupted` | live / `failed` / `running`      | `completed`                                            |
| `error`                                     | live / `completed` / `running`   | `error`                                                |
| Missing or compatible `draft`               | Any                              | Keeps the current runtime poach lasting final fallback |

And so... sessions-index The new frame will make it old. `completed/error` Cache Pushes As `running` And you can shut down the old live Cache. `completed/error`. The front page of the mobile phone does not merge these sources.

Convergence boundary:

1. `displayStatus` Builded by desktop renderer `WebRemoteControlTaskTarget` (a) Scatter-time calculation; `buildWebRemoteControlTaskTargets()` Read the task first. sessions-index Activity, fallback to Zustand task runtime state and `PixCodeTaskMeta.status`.
2. Mobile First Page Only `WebRemoteControlTaskTarget.displayStatus`, can't read directly PixCode Runtime, Repo, Service or sustainability.
3. Synchronization links are still renderer `syncWebRemoteControlTasks()` -> desktop main -> relay -> mobile bootstrap/listWorkspaces, do not add a mobile side status query entry.
4. sessions-index Activity or compatibility test runtime state both trigger re-constructing and syncing; avoid `running` / `completed` / `error` Pill lags to next time ask list refresh.
5. This field is for the front page of the cell phone only, and it's not changed. PixCode Runtime's real state source. Mobile front-end fallback is as long as old data is missing `idle`.

### Need to process the signal (attention)

The "needs to process" section on the front page of the mobile phone only receives tasks to be confirmed for interaction (authorization approval or user questions); I'm sorry, but it's not a matter of processing. `displayStatus = error` Expression. The signal is two independent dimensions: until confirmation is confirmed, the message usually remains `running`, so don't expand `displayStatus` It's a single charge, but it's carried alone. `attention`.

1. Source: sessions-index It's an event sidecar. `pendingInteractions`(`permissionCount` / `userInputCount`, by desktop renderer `buildWebRemoteControlTaskTargets()` Center to reuse desktop sidebar `getTaskListAttention()` Integrative: `count = permissionCount + userInputCount`; When asked by the user `kind = "userInput"`, otherwise `"permission"`.`count = 0` Or do not carry the field when it is missing.
2. schema:`count` I don't know. `kind` Only allowed `permission | userInput`; Cellular pages are deployed with the same version of the desktop and no additional compatible branch is reserved for the old version.
3. owner: to be confirmed, the interactive facts are still attributed to session runtime/ sessions-index; Disktop Main, Relay and the mobile phone are only telecast and displayed without changing the status of the task or session. Cell phones do not read runtime or Repo extrapolation.
4. Press your cell phone. `attention` Whether or not to remove the "need to process" partitions; The file returns the syntax of the desktop "waiting confirmation" and the number is shown as "{count} Item to be confirmed".

```text
sessions-index pendingInteractions ─> getTaskListAttention ─> WebRemoteControlTaskTarget.attention
                                                                   └─> main snapshot signature ─> relay ─> mobile phone "needs processing"
```

### First page snapshot to the heavy border

Desktop Main only built on renderer `WebRemoteControlWorkspaceListResult` Do transfer to weight, do not own or re-explain the task state. To re-sign must cover fields that need to be used immediately on the first page of the mobile phone but change only at the node of the life cycle or at the user's operation:

1. task:`title`,`unreadAt`,`displayStatus`,`attention`,`pinned`,`archived`,`remoteSessionId`;
2. Workspace connection status: `kind`,`connectionState`,`remoteSessionId`,`lastConnectionError`;
3. task/workspace The SDS field continues to be involved in signing to ensure that new, deleted, and cross-workspace changes are visible.

Field by end of cell phone display semantics: missing `displayStatus` Equivalent `idle` Missing `connectionState` Equivalent `connected`, missing optional string equal to empty string, missing Boolean membership equal to `false`. Any of the above changes in active values must be sent new `workspace-list-updated`.

`updatedAt` From sessions-index `lastActivityAt`, fluent text and tool events are subject to high frequency changes. This round does not add it to the immediate delivery of signatures; If you need to update the relative time and time sequencing in real time, you must design a separate flow/merger policy, which does not allow each current event to send a snapshot of the entire task head page.

```text
Low-frequency display/connection field changes ──> main snapshot signature changes ──> workspace-list-updated ──> mobile phone adoption immediately
High-frequency updatedAt changes ────> This round does not trigger instant push of the entire table (retains subsequent throttling/merging boundaries)
```

### State projection affects boundaries

This restoration belongs to the presentation/ state-source Precedence, do not change the session command, runtime, durability or resumption of the agreement.

```text
sessions-index phase (real-time activity) ───────────────┐
                                                     ├─> desktop renderer target projection
renderer runtime cache (only fallback when activity is missing) ┤ └─> relay payload ─> phone status pill
tasks-index terminal status (last fallback) ─────────┘

desktop task list ── sessions-index continuous projection (maintain the original link)
mobile /remote ───── renderer task snapshot + replayable delivery (only correct the payload field)
```

It is important to maintain:

1. ♪ Relay, desktop main ♪ shared-host Attachment is still only passing through, not holding task/session Business status.
2. Desktop `desktop-continuous` With a cell phone. `web-remote-replayable` It's... snapshot/gap, owner, queue is the same.
3. tasks-index ♪ Keep on holding on to it ♪ row/membership; sessions-index Activity only has real time case.
4. `workspaceIdentity?.trim() || workspacePath`,`remoteSessionId` and pinned/archived Membership is not affected by the status merger.
5. Cell phone. running-first Sequence continues to consume the final `displayStatus`, therefore status Cache does not put the final line error on top or put the real running line back in the normal time order.

Focused returns a combination of all case and conflict cape; Do not add a new conversation this time E2E, because no interactive, command or behavioral behaviour has been added, run-time NDJSON It's proven. sessions-index Issue the correct case on the wrong window continuously, the defect is in pure renderer target protection.

In support of the Pinned Division, `WebRemoteControlTaskTarget` Add optional fields:

```ts
pinned?: boolean;
```

\_Other Organiser

1. - Desktop renderer. `Root` Adopted separately `useGlobalTaskList({ kind: "pinned" })` and `useGlobalTaskList({ kind: "timeline" })` Read the task.
2. `buildWebRemoteControlTaskTargets()` Yes pinned query result tags `pinned: true`, timeline query results are not marked.
3. The first page of Mobile only consumes the display field for partitioning; Do not read directly PixCode Service or runtime.
4. `workspace_task_list_changed` The incremental event with the task meta means only changes in metadata such as title, time, status, etc., not pinned/archived Changes in membership relations. The front-end cache update must keep the existing list attribution and avoid refreshing the status to move the top jobs out of the pinned partition.

## Status and route

The cell phone Shell holds the current view. \_Other Organiser URL; Browser history is used only to refresh recovery and browser's own forwards and backwards.

```text
currentMobilePage: "home" | "chat"
```

\_Other Organiser

1. Setup after user opens the task or draft successfully `currentMobilePage = "chat"`.
2. Record in browser history when narrow screen chats are displayed `pixcodeMobilePage: "chat"`. Initial entry for chat `pushState`, marked to `chat` Do not repeat; The current record is from the arrow. `home` Time, use `replaceState` Reuse this one.

Return home page:

1. Click on the header, directly set `currentMobilePage = "home"`, keep the current task selected. You can return the list even if the chat is the first in the browser history.
2. If the current history item is marked `chat`♪ With ♪ `replaceState` For the existing text substitute `home`, Reservations URL and the other fields of the subparagraph. Refreshs the list of tasks to stay in; Unable to add a historical item if you repeatedly exit with an arrow and open the task again.

Browser returns key:

1. Phone Shell Initial Entry `home` Do not write history from time to time and keep the history warehouse of the sweep entrance.
2. Browser Forward or Back Trigger `popstate` Then Shell displays the interface by target entry: mark as `chat` , and the rest of the situation shows the task list. When the list is returned with a page arrow, the browser will still access the previous item back; If the previous is also a task list, the interface is kept in the list.
3. Open task and remount Root over the workspace, press one-time `mobileNavigationIntent` Displays chats and synchronises history according to the same rules. Scanning Initial `initialTaskId` Select only the task, do not enter the chat.
4. Shell removes the cell phone when unmounting `popstate` Listening. The wide screen still shows the sidebar directly; Local interfaces do not change remote connection, task attribution or replayable delivery.

MRO01 Return: Enter chat from task list, exit with a header and re-open without increasing the length of history; Browser Back to List, Forward to Chat. Place the current chat first in history, and nod the header, keep the current URL, immediately show the list, refresh the list and stop.

Don't put that on me. workspace/task Status in. URL, avoid co-locating with the scan entry and matching.

## Style Rules

UI Subject to Root Directory `DESIGN.md`:

1. Use semantics token, e.g. `bg-background`,`bg-card`,`border-card-border`,`text-foreground-subtle`.
2. Use Group List Containers `rounded-xl` Internal control press DESIGN.md Decline in the round-angle level; The bottom layer follows. `BottomSheet`, the shell uses the dialogue box `bg-popover border-popover-border rounded-t-2xl`.
3. The first page is a business tool interface, which is compact, clear, scanned and not a marketing page.
4. Support for light, dark, PixCode light, PixCode dark.
5. The length of the English-Chinese case is supported without reliance on a fixed English sentence.
6. Button With Existing `Button` Component and lucci icon.
7. The front page scrolls, card heights, task row heights need to be stabilized, and the roll-out/take-off does not result in uncontrolled horizontal spills.

## Log

Logs are required to assist in locating and not speculate about the state of affairs when it comes to interactive issues.

UI Layer Unified use:

```ts
import { logger } from "@/logger.js";
```

Suggested log points:

1. Load First Page workspace/task Scatter failed: `error`.
2. Failed to update mobile view state after clicking on workspace task: `error`.
3. Crossworkspace task start switching: `info`.
4. Cross workspace challenge switch failed: `error`.
5. Scanning initial state cannot match workspace/task:`warn`.

HF rendering and normal hover don't play logs.

## Achievement and regression tests

It is necessary to implement:

```bash
pnpm typecheck
pnpm lint
```

Current test entry:

1. `packages/ui/test/webRemoteControlMobileTaskHome.test.ts`
   - Workspace groupes in the order in which you return to your desktop.
   - Default Expand `activeWorkspaceKey`.
   - `activeTaskId` This corresponds to the list displayed.
   - You need to process / running / top/ normal list at the priority level, each tab appears only once.
   - The intra-line status icon and the sub-line " n-item to be confirmed ", " Error reporting ", the working-area view omits the working-space name and renames the working-space to show the path.
   - Header device entrance, more menus, empty status and new task entrance.
2. `packages/ui/test/webRemoteControlMobileShell.test.ts`
   - The topbar of the chat page shows the current tab title and workspace; Returns the corner sign that does not count the current task.
   - Reconnection status to the header/topbar without rendering float tips.
3. `packages/ui/test/useWebRemoteControlTaskOpen.test.ts`
   - Same workspace challenge call `onSelectTask` and `updateMobileViewState`.
   - Crossworkspace challenge call `switchWorkspace` Time to go. `{ taskId, mobileNavigationIntent: "chat" }`.
   - Toggle the failure to keep the error and clear the switching status.
4. `packages/ui/test/workspaceShellRemoteMobileLayout.test.ts`
   - Cell phone remote-controlled breakpoint rendering mobile shell.
   - Continue rendering existing non-cellular breakpoints shell/sidebar.
   - Scanning initial tab only opens the front page card and selects tabrow, not into chat.
   - User click on Chat to supplement only one headory state, and the browser returns home.
   - Spend once while clicking over workspace remounting Root `mobileNavigationIntent` Get into the chat and clear it out after consumption.
5. `packages/shared/test/webRemoteControl.test.ts`
   - If add `displayStatus` I'm sorry. schema/Type compatibility test.
6. `packages/ui/test/webRemoteControlTaskIndex.test.ts`
   - `buildWebRemoteControlTaskTargets()` Press sessions-index activity → task runtime → `PixCodeTaskMeta.status` Priority calculations `displayStatus`.
   - Overwrite live case with stale runtime/persisted Cache is in conflict in three directions: running, running, running, running, and roror.
   - Activity missing or compatible `draft` Keep it that way. runtime/persisted Fallback, persistent `running` No fake running.
   - `pendingInteractions` Incorporated `attention`(kind/count), count 0 or no activity without carrying and without changing `displayStatus`.
7. `packages/desktop/test/webRemoteControlManagerExternalRelay.test.ts`
   - Same task. Only change. `title`,`unreadAt`,`displayStatus`,`attention`,`pinned`,`archived` or `remoteSessionId` It has to be delivered. `workspace-list-updated`.
   - Same workspace. Only change. `connectionState`,`remoteSessionId` or `lastConnectionError` They must be sent; The exact same valid field snapshot should remain heavy.
   - Change HF alone `updatedAt` Not part of the present round of instantaneous rollovers.

2026-09-23 Alternating validation: the above-mentioned single-detection new `packages/ui/test/webRemoteControlMobileShellAttention.test.ts`(jsdom) New draft directly from the back corner header and tab header, header device entrance and single-working area, which covers the thrust drive. Phening Browser Example `packages/web/test/e2e/remote-control/projects/manual-review/pending/remote-device-switch.mjs` The first page after the connection is changed to a snapshot with a sample of partitions, a cell phone. bridge/home-only The screenshot covers the "recent" "working area" view and the new task bomb layer, with 12 configurations passed; A controlled desktop response does not amount to a real mobile phone or online deployment acceptance.

## Historical implementation order

It is suggested that this be done in the following order:

1. Pull out. `useWebRemoteControlTaskOpen`\_Other Organiser `WebRemoteControlTaskIndex` Behavior remains unchanged.
2. Adds a new mobile home page component, first working space card and taskrow with the existing task target field.
3. Adds a new mobile shell and accesss it in small screen remote control mode.
4. Adjusts the initial state of the sweep: The default stays on the front page, expands only and selects the corresponding task.
5. Supplementary `displayStatus` field and status bill.
6. Removes or sideline mobile phones to remotely control the old sidebar top drag-and-crush logic.
7. Retrotest. Execute. `pnpm typecheck` and `pnpm lint`.
8. Update `docs/web-remote-control/web-remote-control-architecture.md` is the current UI description of the phone.

## Risk point

1. Click to cross workspace task to recreate Bridge, and the new Root frame must be aligned with the mobile shell page, avoiding flashing the head page before entering the chat.
2. Scanning the initial state still requires the opening of a workspace Bridge, otherwise chat pages cannot be reused for existing services; But UI should not jump to chat automatically.
3. Remote workspace must always be used `workspaceIdentity` You can't just be a key. `workspacePath`.
4. `WorkspaceShellLayout` A remote mobile phone layout has a more historical logic, and desktop remote control behaviour is carefully maintained when accessing mobile shell.
5. If you're going to be real after that, URL Routes, need to avoid short-term `remoteControlToken` mixed with the internal task page status.

2026-09-24 Location stability verification: `webRemoteControlMobileTaskOrder.test.ts` Covered date drums, identity isolation, termination of status and attribution of tasks; `useWebRemoteControlMobileTaskOrder.test.ts` Overwrites success/fail/supplied and expired responses, Shell returns the reset after the back of the chat. above MH01–MH04 Example for confirmed semantics, pending browser `remote-device-switch.mjs` Reuse `remote-mobile-task-order.helpers.mjs`, check the original update after completion, success/failure refresh, first task, top migration, removal and folding by authentic Web entry and controlled replay. Cell phone. bridge/home-only Continue with the broad screen Bridges deep theme, Chinese and English combination MD07; The screenshot is on `.tmp/remote-device-switch-e2e/`. No correction, controlled interface validation is not a substitute for real machine and online environmental acceptance.
