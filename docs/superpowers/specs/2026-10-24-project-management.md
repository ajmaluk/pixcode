# Settings: Project management

User requirements (2026-10-24 design evaluation approved): Open items are cumbersome to delete on a case-by-case basis when many are opened. Sets the data and statistics to add a new "project management" page, which is before archiving management. The page first calculates the items suspected to be no longer in use and then confirms the bulk removal after the user has reviewed them; Removes the undoable item and the removed item is restored. The draft direction A (A0-A4) is the acceptance baseline.

## Behaviour

### Access.

- Set menu to share with page `projectManagement.nav`\_: Chinese for "Project Management", English for "Project Management" and corresponding translations in other languages (2026-11-05); The normal "project" case in the workspace remains unchanged. Accepts the names and displays of desktops and cell phones under narrow screens, deep themes.
- Set navigation partition id `projects`, Icons Folders, Group dataAndStats, in front of archives; The range available is the same as the archive management (not included) desktop-only).
- Add a new "Managing Item..." at the end of the Sidebar Line " More " menu line, after the partition line: the desktop end displays, and the setting of the partition is intended to open the setting-up sign (the duplicate device sets the entry) `setPendingSettingsSectionIntent` + `openSettingsTab`). The sidebar is not marked, hinted or posted at the entrance.
- Note to the next row of the header header: Removes only items from the sidebar and the project selections, the session is still in the process of being searched and the disk is not affected.

### List

- Line setup = shared `ProjectDirectoryProvider` undeleted items in the tree (local + remotes with offlines corresponding to this machine entry). Pages are not read separately Host, and there are no caches of copies.
- For each line: check box, item folder icon (repeated sidebar) `ProjectFolderIcon` The root number rule: Multi root displays Folders; Show FolderX when the home directory is missing, name (top-show nails), master directory (equivalent); Multiple root followed by the "+N" label, N for the remaining directories, suspension, keyboard focus or point label to indicate the remaining directories, with the main directory line remaining high, and equipment (local "n"); Remotely removes the same confirmation using connection type + device name, number of sessions, recent activities, suspected cause labels, more menus ("Edit item" and "Remove...").
- Sessions = same host+ in tree projectId Number of tasks (including archived); Recent activities = these missions CLI `updatedAt` Max, no task shows "never". There are no task facts for offline or unsolved remote projects, and two columns show "-".
- Search (name, roots, device name, case-in-case), filter (all items/ suspect no longer in use), sort (recent activity/ name/ number of sessions). 50 rows per page, "Show More" +50.

### Editorial items (2026-11-02)

- More menus for each row provide "editing items" before "removal..." and return to the front page `ProjectEditor`. Desktop suspension or keyboard focus menu button; The narrow screens and touch screens are often visible.
- Edit boundaries using the front page: Project services are available, Host online, the project has been solved and is not `legacySingleRoot` Show the editing entrance only. Locally edit names, folders and home directories; Remotely follow the individual fixed directory limit.
- Only saves the pages that are editing `projectKey`(Host + ID) takes items from shared directories, not matched by name or cwd. Closes the old editor when the item is removed, the device is offline or the capability is disabled.
- Draft forms, cancellations, saving, errors and deletions are handled by shared editors. Save and refresh shared directories, list and front page sidebar synchronized; Leaves the current settings page without creating a session or switching workspace. Delete the host soft deletion in the editor that follows the first page; The list "Remove..." still follows the rules for removing this entry on this page.

```text
Row menu Edit → projectKey → ProjectEditor (only form draft)
Save → original saveProject → refresh → shared directory → project management / homepage sidebar
Cancel → discard draft; Host + project identity invalidated → uninstall editor
```

Receiving and Inspection PJM08: modify only selected items in the cwd multi-item; (b) Cancel the unset; Update list and sidebar after saving name and home directory, already held cwd/Attribution remains unchanged. PJM06 The menu and editor of the 1200/390px can also reach the layout. PJM09 Validation of remote-controlled editing and desktop synchronization of mobile phones.

### Suspected no longer in use

Pure function is derived from the current tree and does not leave the disc. Topline items, deleted items, offline or unsolved remote items, lines (legacy single root, no entry) that cannot be removed from this page do not participate. One project will take only the first hit:

| Reason               | Conditions                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Synchronising folder | `primaryRootStatus === "missing"`                                                                |
| No session           | Zero missions, and `createdAt` Earlier than 7 days (`createdAt` Cache item not determined for 0) |
| N Unused months      | Tasks, recent activity predates 90 days                                                          |

All items are viewed and candidates are present, and the list above shows the recommended cards (total and three categories of count) and "review N". Click to screen to "suspect no more" and select all candidates. The user simply has to cancel the reservation.

### Select & Remove

- Select to be UI Draft: with `projectKey`(Host + ID) is the key; (a) emptied when searching for or filtering changes; The tree is refreshed and only the lines that are still visible are kept. The header check box is used for all lines currently filtered (without page breaks).
- When selected, the bottom line of the column floats: selected number, cleared, " Remove N Items". Line breaks when narrow screen width is insufficient to ensure that line menus and batch operations do not generate horizontal spills.
- The confirmation dialogue box (AlertDialog) lists the total number, the total number of sessions and the split by device: this machine is softly deleted; Remote items are removed only from the machine and remote items are not affected by other clients.
- Remove commands for each item:
  - Local projects: `projectService.deleteProject(id, "local")`(Soft deletion at present).
  - Remote items (including online editing) with the main portal: `remoteProjectService.removeEntry(entryId)`. Batch does not call remote `deleteProject`.
  - It's a non-local and unincorporated line.
- Batch (removal, revocation, reinstatement, re-try) on the same page is executed in the order in which it was initiated and does not go side by side or be discarded; Freeze candidatures upon confirmation; Sends item by item, records success/failure separately, and only one tree is refreshed after completion.

### Undo, fail and recover

- There are successful time-bulbs toast "remove N projects" with "undo"Toast will not pop up until after the end of the current batch (update completed) and the refreshing will not be completed. The other batch was withdrawn at point of departure and was later executed without being abandoned. Undo one-on-one execution of success items of this instalment: local `restoreProject`; Remote `addEntry`(Same as Host, original) projectId Name, roots, take the time. membershipId). Access. projectId The empty old entrance cannot be revoked and failed to account for.
- When there are failed entries, a warning banner appears at the top of the page: the number of failed and the name of the first failed item, the reason, and the "try again" only runs the failed item (which is still being executed in the tree). The next batch begins with the clear banner.
- " Removed Items" folding area (default close): Local Host removed items softly, press delete time (by default)`updatedAt` Rewind, "Recover" for each line. The remote entry is removed and no longer held, and the existing remote project selection (virtual project spec E1a) is re-added.

## Delete Data completely

User request (2026-10-24 design evaluation, orientation A "Additional option in the removal dialogue box" A1-A3 is the acceptance baseline): The items may be removed from this machine while they are removed PixCode Data.

### Scope

Only for selected ** HQ** items `removal === "delete"` And Host is local. The remote project data are on its equipment and only its own entrance is removed as usual.

| Contents                                                                  | Location                                                                                                                               | Author / Deleter           |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Sessions (main text, tool output, usage, to-do, workflow running records) | CLI `db.sqlite` Medium Item Sessions and their Future Generation Sessions (`parent_id`,`session_task_link`)                            | CLI                        |
| Session File                                                              | `cli/artifacts/<sid>`,`cli/exec/<sid>`,`cli/agents/<sid>`,`cli/sessions/<sid>`,`cli/{debug,rollout}/model-io-<sid>.jsonl`              | CLI                        |
| Memory                                                                    | `cli/memories/projects/<slug>-<hash>`(by catalogue, with CLI Memory parsing the same function)                                         | CLI                        |
| Document Checkpoint                                                       | `v2/checkpoints/<workspaceHash>`                                                                                                       | Host(git checkpoint store) |
| Job Index Line                                                            | `tasks`,`task_group_members`,`task_group_admissions` in the rows of these sessions; \_Other Organiser `projects`/`project_roots` Okay. | Host                       |

\_Other Organiser PixCode Self-built. `~/.pixcode/workspace/<id>`), application and CLI Log (14 days / 7 days rotation), checkpoint references in the Git repository, data on remote devices.

Item Session = All tasks of the project in the Host Tree (including archived, soft deleted). Directory collection = cwd of these sessions, less items that are still out of range, as root (** containing soft deleted items**: they can be restored, 2026-10-25 decisions prefer to remain unattended, or those that are not within the scope of this deletion as directories (earths and check points of shared directories). "Outside Sessions" = Ben Host `tasks.deleted=0` Task Line: Remove the item softly and delete the item line, and keep the task line open `deleted=0`, the session cwd of the item has been removed and is therefore protected; `deleted=1` Only indicates that the session itself has been deleted (the user deletes the session, or the line marked when this process directory fails), the deleted session cannot be restored and its cwd is no longer protected. The directory collection is calculated before the deletion of the task index line\*\*, otherwise the past cwd used for the task (e. g. the old directory before the item roots change) will be omitted.

** Database documents are not constricted (2026-10-24 award)**: CLI Library `auto_vacuum = none`, delete the line and leave the page to the library only for reuse and the file size remains the same. Toggle incremental vacum requires a full library VACUUM, hold the writing lock about 10 s/2 GB, which exceeds the lock of another process 5 s, will fail to write running sessions; belong to CLI Independent decision-making for storage maintenance, not at present. Therefore, all displays of sizes are only statistics** of documents that are actually removed from disks**; Databases are deleted as they are, but are not included in size.

### Interactive (A1-A3)

- Show option card below device splits when confirming box selection contains this machine item PixCode Data + Total Size, which indicates the row "The Sessions, Sessions, Checkpoints and Memory of this M Project". Every time I open it,** the default is not ticked**, not remember.
- dialogue box opens as this is the current caller `measureProjectData`; The result is the pre-size display "calculating...". Measurement failure (old) CLI Not supported, Agent Do not show this option when there is neither a session nor a file available) or if you have no candidate on this machine, the dialogue box remains as it is.
- After a checkout, the card is changed to destructive history, listing the size of the "N" session and its file" "File Checkpoint" "Memory" by row (checkpoint, memory is 0 omitted) and the end line "Do not delete: your folder, application log, and data on < long-distance device name's > (absorption of the device section when no remote item exists). Amend the title to read "Remove N items and delete their data"?"; The description should read "They will leave the sidebar and the item selector. This M session will be deleted along with the file. The folder on the disk is not affected."; The original "Recoverable" line was replaced by a line "This M-based project cannot be restored.""
- Check to see "Input delete to confirm " (in Chinese, delete) and disable before entering fully consistent main buttons; Main button file " Remove and Remove X " with a trash can icon. Clear input when ticking.
- After confirmation: remove all candidatures in the original process; Quick, quick, quick, quick, quick, quick, quick. `deleteProjectData`. This period shows the permanent progress "Data Deleting from M Projects..."+ progress bar+ "A/ Total X Deleted" (X for total measurement at confirmation, A for actual releases added by item).
- After the end of the process toast instead of the result, toast "Released N Project A" ** without revocation** (this machine project cannot be restored, only undoing remote would be misleading). Delete items for which the data failed or where the session was saved (or whose attachment is still in operation or is still quoted in another session) and include warning banners (kind) `purge` For the reasons given, "try again" only runs from these projects. `deleteProjectData`; When removal failed and data deleted failed in the same batch, the banners showed removal failed, reruning the item before reruning the previously deleted data; These items are still soft-dropped and can be restored in the "removed items".
- In the absence of a check in this instalment, the conduct is exactly the same (withdrawn).

### Command

`IProjectService.measureProjectData(ids, hostId?)` → `{ projects: { id, sessions, sessionBytes, checkpointBytes, memoryBytes }[] }`;`IProjectService.deleteProjectData(id, hostId?)` → `{ freedBytes, deletedSessions, runningSessions, referencedSessions, failed }`(`runningSessions` / `referencedSessions` = Number of sessions that were retained because they were quoted in the running / Annex; `failed` = Number of sessions that failed to be deleted + Number of directories.

- Only on-board Host; Path to Remote Host Report `project.data-local-only` Legacy single root only read.
- `deleteProjectData` Only items that have been softly deleted\*\* are accepted (otherwise) `project.data-requires-removed`(c) Ensure that items that are still in use are not deleted.
- Sessions by cwd grouping: the cwd is already running Agent (a) The process is performed by the process (which holds a session running state to judge the running and release the loaded session); Otherwise, it is referred to the management process (the same process as the global workflow, the plugin management) that does not reside in the real project. Measuring read-only, same carrier selection as global workflow: already active Agent Processes are used as they are, otherwise they are managed.
- CLI Delete: Runn Session (loaded and in transit) retained and returned `kept`(`reason: "running"`). The attachments are still kept in the whole session tree, which is not deleted from this session (in the current one)`reason: "referenced"`): fork, back and work stream copy part, `pixcode-artifact://<source session>/…` (a) The attachment directory that still points to the source session, and deletes the fork that would allow the live fork not to read pictures and tool products; Quote an artifact in part content URI Finds (covering all copy paths, not dependent on fork spectrum) that the retention of a tree will make the tree that is quoted "not delete this time" and will be done in an inverted manner. Loaded Free Session Press `deleteSession` release order closed, but** not published** `session.removed`(Release operational state only); Then delete the file and delete the session line in a matter (`pragma foreign_keys = on` Cascade message/part/usage etc.; No external keys `input_history`,`dwf_run`,`workflow_run` Evidently deleted) sessions-index Remove. File delete failed without deleting line `failed`, sessions-index Keep the host mirror as it is, and you can still find it next time.
- Host's here. CLI Returns to calculate the directory collection (cwd without memory and check points for retention or failure sessions), delete the directory, and then process the task index lines for deleted sessions: delete these lines when all directories have been successfully deleted, and remove items from any task, automation, free-time task references; Mark only these rows when directory deletion failed CLI Deleted `deleted=1, cli_deleted=1`, the list is not displayed anymore) and the item is kept softly deleted and the directory can be retrieved by using these lines when retrying. (b) Orders a normal return partial result without error due to retention (releases are to be counted into progress); UI. Yeah. `runningSessions > 0` Note the reasons `project.data-session-running` Yeah. `referencedSessions > 0` Remember `project.data-session-referenced` Yeah. `failed > 0` Remember `project.data-delete-failed`.
- And the result is `state:projects` (b) Broadcasting; sessions-index It's... `session.removed` When late, the line that does not exist is empty.

### Agreements

Add V4 query (read-only measurements / thalle etc. deleted, old CLI Back method-not-found, Host hides the option:

- `v4/storage/sessionData/measure`:`{ sessionIds, directories: { workspacePath, workspaceIdentity? }[] }` → `{ sessions: { sessionId, bytes }[], memory: { workspacePath, bytes }[] }`. Session size includes a file from a future generation session.
- `v4/storage/sessionData/purge`: Consistency `{ deleted: { sessionId, bytes }[], kept: { sessionId, reason: "running" | "referenced" }[], failed: { sessionId?, workspacePath?, code }[], memory: { workspacePath, bytes }[] }`. Repeats the caller, etc.: an existing session is successfully deleted by 0 byte.

## Resume Command

`IProjectService.restoreProject(id, hostId?)`, with `deleteProject` Symmetric:

- et al.: do not delete the direct return of the current item; There's no report. `project.not-found`; Trans Host `project.cross-host-move`.
- After the service level has read the project, reuse the existing repository recovery writing path `saveProject({ restoreProjectId, roots })` and send back roots: main directories, tops, order, reborn by the saving rules, and serial numbers when the name is not deleted (E4). The warehouse contract does not add a new method.
- Unserve `saveProject` to verify the directory. Home directory invalids continue by `primaryRootStatus` Show me. Show me. `prepareSession` Rejects the creation of new ones, consistent with the pre-deleted; Otherwise, the item "Paint does not exist" cannot be cancelled.
- Remote Host forwarding via existing root; Old Server returns the error when it is not available, and the page calls it only for local items.
- Existing 'Roots same hint when new '(s) is restored. `saveProject.restoreProjectId`No change.

## Time series and owner

```text
Host readTree ─► ProjectDirectoryProvider (unique directory owner)─► Sidebar / composer / Archive Management / Project Management
                                                          └► Pure derivation: row, reason, filter, sort
The project management page only holds: search/filter/sort/pagination, draft selection, project key being edited, batches in progress, and the latest result

Confirm ─► Freeze candidate ─► Item-by-command ──► Local: deleteProject ┐
                             └► Remote: removeEntry ├─► Success/failure list ─► refresh() once
                                                         ┘        │
                             toast (cancel) ◄── Success item ◄─────────────┤
                             Warning Banner (Retry) ◄── Failed Item ◄──────────┘
Undo ─► restoreProject / addEntry (only for successful items in this batch) ─► refresh() ─► toast

When "Delete data at the same time" is checked, execution continues within the same batch (still in the batch queue, not concurrent with other batches):
Remove successful local projects ─► DeleteProjectData one by one ─► Progress toast (accumulated release amount)
  deleteProjectData ─► Host read tree: session + directory (excluding shared directories)
                    ├► Press cwd to select process: existing Agent process/management plane process ─► CLI purge (keep running/referenced, delete files, delete lines)
                    ├► Host directory (the task line is still there)─► Delete memory + v2/checkpoints/<hash>
                    └► The directory is all successful: Host deletes the task index row (no references and then deletes the project row)
                       Directory has failed: task line marked as deleted, projects remain soft deleted ─► state:projects
Result toast (no undo) ◄── Amount released; warning banner (retry) ◄── Items that failed or retained the session
```

- Write Backbars As Used `state:projects` Radio or Windows directory changes are refreshed and the page does not maintain the second item status.
- Disable selection, filtering and removal of batches while on the way (toast revocation still possible, in queue); The unmounting page does not cancel the command that has been given, and the result is returned to Host and will be shown next time.
- Desktop continuous and mobile replayable links; A service contract already exists for editing on the front page.

## Structure

UI for managed module project-sidebar/ui:`project-management-view.ts`(pure birth)`useProjectManagement.ts`(Assignments, withdrawals, reinstatements)`ProjectManagement.tsx` and sub-components, publicly available through index `ProjectManagement`; SettingsPage only registers partitions and renders them. Service level changes: project services `restoreProject`(routing, zod checking, reuse storage to resume writing path), legacy single root only.

Delete data completely: project service add `measureProjectData` / `deleteProjectData` By injection. `ProjectDataPort`(node.ts Approximate: pixcode-agent Service session data measure/ remove +get checkpoint directory) to perform side effects, project module not dependent Agent Achieved; project-storage Repository Add `purgeTasks`,`purgeProjectIfUnreferenced`(only delete Host own line). CLI Add two new V4 Query, session store `purgeSessions`. The port of the session file. No schema, migration changes.

## Test

App Businesssheet has been pressed[Decommission specifications](../../testing/unit-test-quality.md) Remove. Below services/UI (a) The original individual determination to retain the scope of the verification to be completed, regardless of the existing coverage; CLI Test and sending E2E Continue to be retained and cannot automatically count retirement as a single measure E2E Overwrite.

- services:`restoreProject` Recoverable for missing directory items, thallium, etc., renumbered, retained roots/Top/Sequence, Unknown and Cross Host rejected; (b) Remote route routers; Legacy read only.
- ui: Pure derivatives (cause priority, 7 days/90 day boundary, roofing and offline exclusion, search/order/counting); Batch hook (local/telecommand assignment, partial failure, revocation, retest, freezing of candidates).
- Delete data completely: CLI `purgeSessions` Cascades and future generations, file port measurements/delegates and cross-border rejections, purge retention of running/quoted sessions (with no-move links), release of idle sessions without removed, file failure to move out of list, tiding, etc., referencing queries; Servicees directory deducts sharing rules (cwd with roots for removed items), directory before task line calculation (old cwd), directory failed to keep items and hide the task line before retrying successfully, nonsoft delete rejection, remote rejection, taskline and project line clean-up, running/referenced retention error reporting; ui options are invisible (inorganic, measurement failure, zero data), tick file switch, enter confirmation doorbar, remove before deleting, confirm progress and results without revocation, fail to retest the banner, remove failure and fail with data failure, and be quoted as cause case. E2E PJM07(pending): Checking to delete a session disappearing from Recent, `cli/artifacts/<sid>` \_Other Organiser
- E2E(pending, PJM01–PJM09,`manual-review/pending/conversation-session-project-management.test.ts`: Set the entrance and the sidebar entrance; It is recommended that the card be reviewed and one retained; The confirmation dialogue box splits by device, removes soft sessions and assigns no change; (a) The withdrawal only restores this instalment; Removed area restores missing directory items; In Chinese, in the dark, 1200/390px, no horizontal spill; Tick to delete the data and remove the session, session file and item line.

2026-11-02 Validation: PJM01–PJM09 Yes. macOS 9 adopted; A mobile phone that covers desktop 1200/390px, Chinese/English, deep-seated themes, and a Chrome touch screen viewer shares Host editing and desktop synchronization. Evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261102072543389-p405-86d835c273376265`. The example is still being used as pending, without automatic conversion or accession to CI; Real Remote Host, Windows/Linux Desktop and physical mobile phones are not verified.

2026-11-05 Name adjustment certification: PJM01, PJM06 Directed replay 2/2 is adopted, covering menus and page names, Chinese English, deep themes and 1200/390px layouts; Evidence `packages/desktop/.e2e-artifacts/desktop-e2e-20261105031714863-p56806-a6ed8f47824c0a79`. The first round of the whole spec is adopted by 8/9. PJM09 (b) Mobile phone touch screen access; PJM04 Unclaimed adjective read `pjm-empty` Not resumed, the process or assertion has not been modified at this time and the entire spec cannot be recorded as approved. First round of evidence. `packages/desktop/.e2e-artifacts/desktop-e2e-20261105031152882-p27417-7f94e477c01f8d17`. Windows/Linux Not verified with entity mobile phones.
