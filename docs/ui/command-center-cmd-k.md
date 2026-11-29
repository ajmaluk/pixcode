# Command Center Cmd+K Initial State

## Objective

`Cmd/Ctrl+K` Opened Command Center requires both a working-area shortcut and a context portal for the current task. By default, display the recent changes in the current task, recent tasks and semanticly divided command groups as a priority when opening; Enter the search word and continue to use the existing commands / tasks / files mixed search capability.

## Default content

Empty search range `All` This will be presented in the following order:

1. `Recent changes`
   - The data source is currently loaded ansistant messages.
   - Every round with chat area `summary changes` Keep Same Source: From Asistant tool calls `raw` / `input` / `output` / `display` A summary of the document changes is analysed in the structure.
   - Do not read sqlite `summary_*` fields, do not read `PixCodeTaskMeta.changeSummary` I don't know. `perTurnFileChangesByTaskId` / `perTurnSummariesByTaskId` Do the bottom.
   - Show only recently modified files of the current task, not using the entire workspace Git unstaged/staged Change.
   - Default display of up to three bars.
   - Show file icons, workspace relative paths, `+added -removed`.
   - The group is hidden when the current task does not change the summary.

2. `Recent tasks`
   - The data source is the current workspace loaded tasklist.
   - Default display of up to 3 recently updated jobs.
   - Switches to the corresponding task after clicking.

3. Command Grouping
   - Original Single `Quick actions` Disassemble `Suggested`,`Chat`,`Navigation`,`Panels`,`Configure`,`App`.
   - Cluster models remain stable; No empty titles are displayed in groups with no default commands but cannot be removed from registry / i18n / section order.
   - `Suggested` Show Only `New task`,`Open workspace`,`Settings`.
   - `Chat` and `Navigation` There is no default command, and follow-up dialogue and navigation actions are returned to the corresponding classification.
   - `Panels` Presentation `Toggle sidebar`,`Toggle terminal`,`Toggle preview`,`Add terminal tab`,`Add browser tab`,`Add review tab`.
   - `Configure` Presentation `Settings`,`Switch theme to light/dark`,`Skills`,`MCP Servers`.
   - `App` Presentation `Feedback`,`Community`,`Product docs`,`Connect/Disconnect`.

## Range Tabs

Always display range below search box tabs: `All`,`Actions`,`Tasks`,`Files`. Tabs are range filters, not just for prefix shortcuts; So even if you do not enter the content, switch to Tab must display the default content of the corresponding range.

- `All`
  - Show the full default home page when searching empty: `Recent changes`,`Recent tasks` command grouping, where context grouping shows only a maximum of 3 previews.
  - Enter search words and mix them with entries, files, files; Tasks and document results are folded at the preview pace of the first page.
- `Actions`
  - Show only command groups when searching empty: `Suggested`,`Chat`,`Navigation`,`Panels`,`Configure`,`App`.
  - Enter the search word to search only for actions.
- `Tasks`
  - Shows only recent tasks when searching empty, and cannot be followed `All` 3 preview limit on the first page.
  - Enter search words and search only for questions and display the task result list directly, not following `All` . The 3 preview limit.
- `Files`
  - Show only files that are modified by the current active task during empty search, i. e. `Recent changes` I can't do that. `All` 3 preview limit on the first page.
  - Enter search words and search only for workspace files and display the list of file results without using `All` . The 3 preview limit.
  - The workspace files and Composer `@` File candidate to reuse the same Host side `listWorkspaceFiles` Index and[Default Filter](../superpowers/specs/2026-08-07-workspace-file-search-default-filter-design.md); UI does not maintain an independent blacklist and does not provide a custom rule configuration portal for this period.

Visual search frames and ranges tabs belong to the same header block, header block using a compact 8px horizontal padding, without partitioning; Use weak partitions only below tabs before entering the result list. The search box is based on a frame-based capsule input shell that follows the input background, border, cover and focus token. Tabs uses small-sized capsule buttons to keep compact, horizontally rolling and avoid moving-end long-text squeezing search boxes.

## Search Status

After entering the search word, keep the current Command Center search syntax:

- Search for both commands, tasks, files without prefixes.
- `>` Compands.
- `#` Limit the questions.
- `@` Limit the files.
- The search results are still presented by command, task, file group and history of the search is maintained.

## Historical Task Search Scope

- When you enter a keyword, the Command Center that you share with your cell phone requests all the persistent tasks of the current Host. UI Submission of keywords only, sorting, quantity ceilings and `workspaceScopes: "host"` I can't use it. `tabStore` or the task cropping range has been loaded.
- Host from his own `tasks-index.sqlite` Query title and indexed body, press storage `host_id` Segregation. Including unopened directories, uncategorized, topslided and archived tasks; Exclude App/CLI Deleted task and other post caches. Not dependent CLI Started, and did not search for offline equipment.
- `kind: "all"` This means that all the members of the group are not deleted; Workspace Pressed active/pinned/archived/timeline Lists and empty keywords for the current working area keep the semantic for the most recent task.
- Search results are filtered and sorted by Host. Reopening search or replacing keywords must reread Host, and cannot be reused to overwrite the permanent cache of open workspaces only.
- When clicking on a search result that does not open a local directory, re-open the target workspace using the task navigation portal and then select the target task; Read the archived task without changing the status of the archive.
- This time, no more historical entries will be added. The old text with the index empty is still not matched; The current subscription to the active account only ensures that history is readable and cannot be considered a text index to be filled back.

```text
Desktop/mobile keywords → Window Host → Persistent index of current host_id → Sorting and fragments → UI
Click the result → open the target workspace → select the task → existing continuous / replayable history reading
```

| ID            | Operation                                                                                                            | The assertion.                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| CC-HISTORY-01 | Cold Start, open only one directory, search 36 days ago for other directories and uncategorized task titles and body | Do not need to open the task or start it CLI It's a hit; Including roofing, archiving, excluding deletions and other Host |
| CC-HISTORY-02 | Click on the unopened directory search results, then close and reopen the search                                     | Open the correct task; The range does not change with tab; Archiving status remains unchanged                             |
| CC-HISTORY-03 | Cell phone goes through reality. shared-host Search for the same historical tasks after pairing                      | Use the same Host index and isolation range                                                                               |

Official use of examples:`packages/desktop/test/e2e/ui-shell/navigation/command-center-history-search.test.ts`. Use isolation to perpetuate history without sending model requests.

## Task Line Selected Identity

- cmdk is the only holder of the selected panel status; React `key` with cmdk `value` It is important to use a stable line identity.
- Recent missions `value` Use `recent-task:${workspaceKey}:${taskId}`; Task search results are used `task-result:${row.key}`, where `row.key` Already contains the working area identity, task ID and the serial number of the session with the body clip.
- Titles, working areas displaying names and search clips are used only to display and match existing searches and cannot be used as selected identities. The reason is that the same text will be given to the renamed task in the workspace, cmdk press `value` The selection is judged to be both high-profile and multi-line, and to influence keyboard positioning.
- Allows only the target line to be located when the mouse moves or the keyboard moves up or down `aria-selected=true`; Enter and click to continue to open the corresponding task/text clips via the original callback of the line.
- Local task using path fallback, remote task using `workspaceIdentity?.trim() || workspacePath`; The selected values cannot be shared in different remote working areas with the same path, the same title and even the task ID.
- This is a line-ID fix in shared UI without adding a permanent or moving, and without changing desktops continuous, mobile, replayable, Host/CLI Mission data and incident boundaries.

```text
Mouse movement / keyboard up and down keys → cmdk saves the unique row value → only the target row is selected → original task open callback
```

### Example for regression

| ID           | Pre-state and Operations                                                                               | The assertion.                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| CC-SELECT-01 | The most recent missions have three re-named missions to the same working area; Over, top down, Enter  | Always only select target rows, open target tasks                                                                              |
| CC-SELECT-02 | Search for different tasks with the same title, the same working area display name, the same text clip | Each row is independently selected; Different remote fields and different parts of the task can also be selected independently |

Component returns: `packages/ui/test/commandCenterSelection.test.ts`. Desktop interactive candidates: `packages/desktop/test/e2e/ui-shell/navigation/command-center-selection.test.ts`, validates the true index list and interacts with cmdk mouse/keyboard; Do not send model requests.

## Visual Details

- When the search box is focused, only the focus border and background of the outer capsule is used, and internal input elements are not shown in additional rectangles outlines; Deep themes are consistent with narrow screens. No more global pop-up from bullet windows, remote controls, or navigational settings, outlines, and command centres do not keep their corresponding `!important` Local coverage. `ui-shell/manual-review/pending/command-center-focus.test.ts`(CC-FOCUS-01) Independent internal inspection `outline-style: none`None box-shadow , do not depend on tasklist data. Electron 44 calculation style in `outline-style: none` Time to return `outline-width: 3px`; This value is not used to determine whether or not to draw a border.
- List of ComandCenter and QuickPick items `rounded-xl`, make the keyboard selects the mode and the over the state softer.
- Bottom `CommandItem` Hold `rounded-lg` Default value; Cmd+K/QuickPick To avoid affecting other command lists by sharing the item class over a larger circle.
- command icon to re-use the Lucide icon for the existing entry; The same actions cannot be used in Header, Sidebar, Sidepane and Cmd+K.

## Compatible borders

- The UI must be compatible with the desktop and webends.
- Main shortcuts continue to follow Platform rules: macOS Photo by Flickr user Comand. Windows/Linux Use Ctrl.
- Recent tasks for local and remote workspace still have a task list list service boundary, UI does not read session JSON.
- `workspaceIdentity?.trim() || workspacePath` Keep it as a task and as a historical isolation, key.
