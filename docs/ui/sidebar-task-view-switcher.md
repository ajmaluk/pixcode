# Sidebar Task View Switcher

## Current conduct (2026-10-20)

The sidebar is filtered as " By Item / Grouping / Recent Update / Unread ", the icons are kept and the old two-stage switch is not restored. (a) Bell, which is used "by unreading" to aggregate the source with the system corner sign; See Sorting, Page Breaks and Read Behaviours[Task not read](task-unread-state.md). Clusters and projects are independent of each other, as detailed in the compacts[Group View](task-grouped-view.md). The client has a valid new one. `view` To be followed; Otherwise, the old ones will be moved. `organizeBy`:`grouped` → `grouped`, `chronological` → `timeline`,`project` → `projects`. No valid historical preference default by clicking on the item. The subsequent visible switch is based on the new preference; Toggles the task, the order of the item or the directory of execution. Under the desktop mouse, the task line clicks to immediately open the session and double-click to open the renaming window; Neither behaviour changes the identity, ranking or permanence preferences of the mission. First click on Unread view clears unread lines and removes them, so double-click to rename and keep the right-click menu.

## Historical two-stage switch (no longer used)

The view entrances in the sidebar mission area are divided into two levels:

1. First-class slider: `Group` / `Project`
2. `Project` : `By project` / `Timeline`and `Created` / `Updated`

The goal is to make the most common user-oriented "project-by-project" and "defined grouping" explicit transitions to avoid the use of "project-by-mission" or "defined grouping" `Project`,`Group`,`Timeline`, the sorting is all in the same drop-down menu. The non-project dialogue does not add a level 1 tab, but is `Project + By project` .

## StatusMap

Existing task view data status continues to be reused without adding a service end or protocol field:

- `Group` -> `taskOrganizeBy = "grouped"`
- `Project` + `By project` -> `taskOrganizeBy = "project"`
- `Project` + `Timeline` -> `taskOrganizeBy = "chronological"`
- `Created` -> `taskSortBy = "created"`
- `Updated` -> `taskSortBy = "updated"`

`Group` View does not respond `Created` / `Updated` Sort. Cut back. `Project` , then continue with the previous sub-view and sorting preferences.

`Project + By project` and `Project + Timeline` Sorts in two semantics, not directly applied to the entire table `taskSortBy`:

1. `prewarming/running` I'm sorry, I'm sorry. `hasBackgroundWork` (a) To be a task always top of the current regular task list (Run / Backstage bash / Separation sub-agent), (2026-09-09 trace: Backstage jobs are integrated into the operating layer);
2. Running Internal Press `createdAt` Rewind, and just stabilize. `taskId` Processing and creation;
3. Non-running Layer `Created` / `Updated` Preference.

So running together the original task with fork child does not cause `lastActivityAt` Switches with current events. Fork Child creates later, and stabilizes itself above the original task during running. Two running backstages of workwork run-like conversation: run-time events continue to advance `lastActivityAt`, but both rows are in the operating layer. `createdAt` Fixed, no more swapping.

An extra row of "Workflow Icon + Mini Orbital Lamp + Current Phase" (Project / Group / Timeline) with a workflow run-up session in three views (2026-09-14 trace: Workflow Run) with data from sidecar `workflowActivity`; This line only draws, does not participate in sorting, does not change the priority of the 16px slot. Line height follows 32 52 (up to two rows). The circle icon still recognizes only `prewarming/running` Backstage work doesn't light the circles. Pinned is still a separate structural area, Grouped, still subject to the user's persistent and visible pattern. `sort_order` And they're not gonna run across the layers.

`Projects` / `Tasks` Level 2 section use independent renderer-local Preferences `pixcode-sidebar-purpose-section-preferences`, separate and lasting `projectsExpanded`,`conversationsExpanded` and `sectionOrder`; Start all and press first, old version preferences, bad data or status when not available `Projects -> Tasks` Arrange.

## Interactive Layout

The task toolbar shows a compact two-part slider directly, without extras `Tasks` Title:

```text
[ Group | Project ] [expand]   [new group] [archive] [filter]
Pinned
  • task
```

- Use task toolbar outer layer `pl-2.5 pr-3`, the slider uses a light-size bill style: tabs shell fixes the actual height as `h-7`, tab in height `h-6`, horizontal padding used `pl-1.5 pr-2`, icons and scripts used `gap-1`, the width follows `Group` / `Project` Icons and file content, not horizontally filled toolbars; Tabs shell `bg-surface`, active background with no border `bg-background` Independent bill indicator follows the position and width of the current item and does not use large brand colours.
- `Group` Tab on the left. `Project` Tab on the right; Initialization remains `Project` view, avoids default changes in the entry to the task.
- `Group` / `Project` / `Timeline` / `Archived` in mode fixed rendering under slides and action buttons, above the normal task list; List packagings do not add additional margins, up and down, to avoid creating too much space between them and the sliders.
- `Group` The subject continues to receive only non-pinned, non-archived task; The top of the table moves to the same global penned area, only once. The current task must still be available after the top right share task menu is put to the top `Group` Page found, the whole page cannot disappear because the grouped main filtered membership.
- The original group members and user sequences remain unchanged; Uncapture to return to the original group or top level position. The top area is not data and continues to be hidden while loading, without rendering empty titles.
- `Expand all` / `Collapse all` Buttons are attached to the right side of the slider, which is a close neighbour action for the current view switch; `New group`, archive, filter, etc., remain on the right side of the toolbar.
- Toggle views, `Expand all` / `Collapse all` Show the model 's optimistic reservation, icons and disabled status first on the previous frame; When the new view is confirmed as empty, remove it, so that the action area is not replaced by a button or a short ash before returning to cause the whole line to blink.
- `New group` Yes. `Group` Keeps the original pure icon buttons in the view; Through tooltip and `aria-label` Exposure to the case, avoid over-wide right motion area.
- `Group` Keep right when selected `Expand/Collapse all`,`New group` Common actions such as archiving; Hides the sub-view and sorted filter menu, and the task toolbar does not display search buttons.
- `Project` When selected, the filter menu displays:

```text
View
✓ By project
  Timeline
---
Sort by
✓ Updated
  Created
```

`Project + By project` The mission area shall be fixed as follows:

```text
Pinned
Projects          [drag]     [chevron] [+]
  workspace rows
Tasks             [drag]     [chevron] [new task]
  conversation rows
```

- `Pinned` Only when data are available or loaded; conversation/project They're all just gonna show up once.
- `Projects` and `Tasks` Titles are always shown and separately developed/collected; Click on the title and right aaction, drag the remaining title line outside the handle to change the section, expand to show the lower arrow and close to show the right arrow.
- Specially drag and drag handles to support mouse, touch and keyboard. User can exchange two sections; Empty or closed section can still be moved, expand the state and content to follow section, and sustain immediately after change `sectionOrder`.
- arrow and right action hides, section cover, keyboard `focus-within`, menu opening or display when the device does not support the hoover; Action is a trigger sibling, clicking to execute action only, and not change section expansion.
- `Projects` Right `+` Menu reuse `Open folder` and `Remote connection`;`Tasks` Right `MessageCirclePlus` A new draft that is fixed on review returning workspace.
- `Tasks` . Use a single line with a normal workspace job row: not display an internal backing workspace directory name (e. g. `default`) and does not show grey spots for normal idle status; Unread, wrong, running medium-real state instruction continues to be maintained.
- Section closes only hidden contents, does not clear the workspace line open state, task cache or Dnd order. There are no real items, no conversion backing tab or workspace tabs during recovery are temporarily empty, and two titles and their respective empty status are rendered.
- Task query uses all workspace target; Only workspacerows, Dnd, roll-out and empty project filters are available `workspacePurpose=project`.
- `Group` Continue to show non-project tasks: the default top layer is not grouped and can be entered into the normal group; No automatic generation for backing path `default` workspace group.
- `Group` Top pinned and Grouped subjects use the same group of workspaces, but each maintains its own membership: the former shows only penned, the latter excludes penned and prohibits repeat lines.

- `Expand all` / `Collapse all` Continues working in the current view semantics: group mode controls group; Project mode is also controlled `Projects` Section and all project task forces, without prejudice `Tasks`; Timeline does not have a batch to expand objects without showing them.
- Allows the toolbar to break in narrow widths: Sliders pre-empt available widths, and action buttons must also remain visible for the next line, avoiding long translation text squeeze icon buttons.

## Web Remote Control Constraint

Web Remote Sidebar is still only used `Project` Level 1 mode, not displayed `Group` Slider entry. \_Other Organiser `listWorkspaces()` / replayable job index, there is no user-defined group remote recovery syntax at this time.

(b) The longitudinal rolling and drag logic of the upper navigation area is maintained by the mobile end remote control; This change does not change `clientMode`,`deliveryKind` The border is restored to the border.

Section renderer-local Preferences: current windows are updated immediately and other open windows do not require real time synchronization; Read the same persistent value after remounting. Complete borders and examples `docs/ui/sidebar-purpose-section-order.md`.

## Compatibility

- Reuse `readSidebarTaskPreferences()` / `persistSidebarTaskPreferences()`.
- Continue compatibility with desktop, Web, macOS, Windows, Linux, and PixCode Light / PixCode Dark.
- i18nkey; The new file has to be filled at the same time. `en-US` and `zh-CN`.

## Mobile remote-controlled job list gestures (2026-10-14)

Cell phone. `/remote` Re-use project sidebar component, by entry `isWebRemoteControl` Determines the ability to interact and does not extrapolate the desktop capacity by window width.

- (a) The item title is not registered as a sorting drag (including keyboard sequencing) to allow vertical touch scrolling; Click to continue or close. The top-zone project is also applicable.
- All session views (items, tops, groups, time lines) do not respond to the hover, nor do they switch operational areas or hide meta-information by touching. Opens a session with a click. (a) Touchend does not enable double-click renaming; Long press open task menu.
- Mobile phones retain a permanent operation and keyboard opening capability; Desktop continues to support project sorting, session over and Focus operations.
- Do not change the job identity, sort the job for a long time, share Host or replayable link.

```text
Mobile portal → Shared sidebar display configuration → Project disabled sorting/session fixed display → Click → Existing open link
Desktop entrance → Default interaction configuration → Project sorting/session hover + focus → Click → Existing open link
```

### Project Action Line Alignment

Projects Title Bar and right-hand operation button for line `icon-sm`,`gap-1` and 4px right-hand white; All expands/closes aligned to the file list button centre, and new items aligned to the new session button centre. The same geometric layout is used for deep themes and desktop/cell phones.
