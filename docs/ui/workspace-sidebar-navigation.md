# Workspace Sidebar Navigator

## Objective

- The sidebar shows all open workspaces to `workspace -> task` Second-tier menu presentation.
- New Task, Menu `File > New task`,`Cmd/Ctrl+N` "Most recent activity workspace".
- Open Workspace, Menu `File > Open Workspace`,`Cmd/Ctrl+O` Sets the working area action to the root level.

## Status Design

- `packages/ui/src/store/tabStore.ts`
  - Save open workspace order in the window `workspaceTabs`) for session recovery and over-window heavy.
  - `activeWorkspacePath` is the current or most recently activated workspace.
  - Open the workspace without cutting to the stand-alone middle page; Menu, shortcut and sidebar entrances directly perform root level opening actions.

## Interactive constraints

- The sidebar provides "automated" and "plug-in" shortcuts at the top of the page; Plugin is fixed below Automation using a puzzle icon consistent with the settings page, click on the settings page and position it to `plugins` Division. Cell phone. `/remote` No Automations, only the Plugin entry is maintained.
- The left bar displays all open workspaces, the list of tasks is by default all open.
- Only 5 entries are shown on the first screen for each ordinary job that has been started on workspace; Click " Show More" to add only the next five entries until all tasks are visible and the entrance is hidden, without " Show Less."
- Page Break Progress renderer-local temporary state, and press `workspaceKey = workspaceIdentity?.trim() || workspacePath` Segregation; One workspace loads more visible bars that cannot change another workspace.
- Clears the progress of the corresponding page when a single workspace closes, the project area closes, all closes, leaves the workspace view or removes the workspace; Expand again from the default 5 article. Switch Only created/updated Sorts without resetting the current visible bar number.
- "Task List / \_Other Organiser `text-ui-base + font-medium + text-foreground-subtle`.
- The " task " for " toped " is grouped under the same sidebar heading and is used uniformly `text-ui-base + font-medium + text-foreground-subtlest`; The title number shall not change because it can be folded or dragged.
- Click on the workspace line to expand/ close the list of questions to switch to the workspace, and create it as the current active workspace.
- New Task buttons and shortcuts will all try to return first. `activeWorkspacePath`, then to the draft.
- The sidebar New Task button shows shortcuts to the right of the current platform: macOS Yes. `Cmd+N`, Windows / Linux is `Ctrl+N`.
- Desktopend `Cmd/Ctrl+O` Send via Native Menu accerator `OpenWorkspace` Platform event, Webend root level `keydown` Fallback Intercepts file opening behaviour by default.
- If there is no workspace at this time, Root will create the default workspace wall floor to avoid entering blank pages or opening the middle page of the workspace.
- `SettingsPage` Provides a "return to work area" entrance when there is a recent active workspace.

## Device information and operations for remote projects

The project remains lined and identity, sequencing and route segregation continue `workspaceIdentity`. The project line shows only one five-state icon, project name and broad-limited device label; Replaces the offline label with a short state and the operation occurs when suspension/focus occurs. Click or hover the device label 400 ms to open the right-hand details of the entire row, connect to the original directory, disconnect to the device-level action, edit to use the existing forms, and manage the one-time location settings device card.

Project + Opens a remote project listing equipment (including on-line but without a project) from the device management snapshot, selected priority connections from the unified presentation model, connect or reuse the selected directory; Creates a new remote connection to the last item. The session and the draft header, the input box item menu displays the name with the same device, and the task line shares the device label style. Full contract and acceptance [RDUX-12 Navigation contract](../remote/project-first-remote-navigation-spec.md#21a-sidebar-details-and-device-menu-performancerdux-12).

## Sort Rules

- Project / Task Level 2 is sorted by drag and drag through a special handle, sequenced to last with each other's roll-out. renderer-local `pixcode-sidebar-purpose-section-preferences`; The default order is " Project task".
- Left Workspace list supports drag-and-drop sorting, re-use `tabStore` Medium `workspaceTabs` Subsequence.
- Workspace starts to drag and only the tab list of the towed items is temporarily closed and the header is displayed through the independent Drag overlay; Drop or cancel after returning the opening semantic before dragging. The temporary collection is... renderer-local Drag the pie ecology, not written. `expandedWorkspacePaths` or `localStorage`.
- Brethren yield distance in sequence is fixed by geometry after full collection: project line `32px` Add item spacing `8px` Make way for `40px`; The height of the whole line following the expanded list of questions cannot be used, otherwise drag up will push the top item to the old position before jumping back.
- taskitem in the project partition allows drag-and-drop into the Workbench/ partition but does not participate in the task sorting within the project; The drag-and-drop entry for project sorting remains restricted to the head of the project. Original Drag view retains the original content of the questionitem, using only background, borders and shadows of Grouped task Drag overlay.
- Workspace Drag overlay to keep the background, frame, shadow, text and pointer style of the Grouped Float; Scale to Item List Button `h-8 px-2.5 gap-2` and unanimously adopted `[&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0` Compress the preview icon.
- Workspace drag position previews by currently visible subsequence, but the project id must be mapped back when submitted `workspaceTabs` , does not allow filter entries such as review workspace to change the drop point.
- The newly opened workspace defaults to the top of the list to facilitate the return of the newly opened item as a matter of priority.
- Workspace Extension/Close will press extra `workspacePath -> expanded` ♪ To last ♪ `localStorage`, next time you return to the same workspace, continue with the previous sidebar switch.
- Left `task` Supports drag-and-drop sorting. Sorting is limited to the current workspace, and does not allow drag-and-drop across workspace.
- This is how you can use the word "workspace" in order of workspace dimensions for local storage; New, unmanageable, task will show the history before it's manually sorted and avoid being buried in the old order.

## Workspace Task Page Acceptance

| Case      | Setup                            | Action                                  | Assertion                                                                                       | Status   |
| --------- | -------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------- | -------- |
| `WSTP-01` | Workspace has 0-5 regular tasks  | Expand Workspace                        | Show all existing jobs, do not show Show More                                                   | accepted |
| `WSTP-02` | Workspace has six ordinary tasks | Click " Show More" once after expansion | Visible number from five to six. The entrance's gone.                                           | accepted |
| `WSTP-03` | Workspace has 12 ordinary tasks  | Click "Show More" consecutively         | Visible Press `5 → 10 → 12` Incremental. Last entrance disappears.                              | accepted |
| `WSTP-04` | workspace A/B More than 5        | Click "Show More" only in A             | A add 5 and B keep the default 5                                                                | accepted |
| `WSTP-05` | Workspace has shown more than 5  | Put it back in place by any path.       | Restore the default 5                                                                           | accepted |
| `WSDR-01` | Workspace A Expand, B Expand     | Start dragging the aces                 | A temporary collection only; B to remain open; Overlay without task                             | accepted |
| `WSDR-02` | Workspace A Expand               | Drag A After Drop                       | (a) Submitted in sequence; A. Restoring the process; Expand preference not temporarily rewrited | accepted |
| `WSDR-03` | Workspace A Expand               | Drag A later cancel                     | (a) The order remains unchanged; A. Resume rollover                                             | accepted |
| `WSDR-04` | Workspace A originally closed    | Drag ace and finish.                    | A, keep it close.                                                                               | accepted |

Timelines, roofing, archiving, grouping and Web remotely controlled independent task index do not repeat this page break state and are covered by the pruned of this change; This change does not modify the conversion, desktop continuous or mobile replayable data stream.

## Accept & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & & &

- `Task list`,`Pinned`,`Projects`,`Tasks` Use both base characters; Keep the original colour, spacing and interaction of the overall title and the group title.
- `command-center-focus.test.ts` Check the overall title, group title equals `--ui-font-size`, with a difference of 0 fonts and verification of deep themes and narrow screens.
- Authentication order is `pnpm typecheck` → E2E Build Queen E2E Run. Do not parallel the first two steps: `tsconfig.host.json` Yes, it is. `out/host` Output unpacked JS, shared directory with desktop bookle, which may result in Host directly loading workspace TS and because `.js` module does not exit. Rebuild after type check, without modifying the host product logic to bypass product contamination.
