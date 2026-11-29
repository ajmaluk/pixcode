# Virtual project design planning

> New Draft, Models and Permission Defaults and Uncategorized Job Directory Life Cycle to [Unified design](../../ui/project-task-draft-lifecycle.md) Whichever: Segregate by client, target host and project ID; Consumption after initial admission is not classified as a directory to be sent. The other organizational forms of this paper continue to apply to the implementation of the catalogue.

> 2026-10-13 The award covers: Project coexisted with Group. Resumes the grouping in the filter menu, Group is a cross-project, cross-equipment organizational view saved by the control-end, and does not determine whether the execution directory or the project is attributed. Keep workspace project and cancel Group project for the first upgrade; The old cluster table continues to serve as authoritative data. Do not restore the mandatory archive when workingspace automatic grouping and grouping queries. Specific conduct and acceptance [Task Group View](../../ui/task-grouped-view.md). Here's a description of the merger group, the two views, F9/F10 Manual Group Transfer, M6 Group Conversion and Grouping API Old decisions that go down are replaced by this article. The reservoir that has implemented the old conversion does not automatically reverse clean-up; Do not modify existing migration ID or SQL checksum. 2026-10-15 Award supplement (old assignments at the remote end of the line): old version of the desktop control remote workspace list is kept only at the control end setting.json(`kind=remote` Remote Server owns `lastWorkspaceSession` It's empty. Original F8/M5 Reads only the hold house Host's own list, and for the first time a 0 item was created by a remote migration, all the old sessions were found uncategorized, while the remote uncategorized sessions were not entered in the sidebar, and the upgrade resulted in the selection of the original directory to create only a new empty item. Currently processed as an F8 exception: The first migration is also based on the historical task directory for the list root items and is classified when the holder owns it is not local. Implemented `0005_projects` (a) The storage of the buildings is not replenished or repaired; Migration ID with SQL Checksum remains unchanged. 2026-10-19 Hemorrhaging supplement (company multi-stock owner): owner = local desktop shared with Source Server (owner = server) `~/.pixcode/v2/tasks-index.sqlite`.`0005_projects` Only executes the library once, only writing to the first opener's host line; After opened owner missing its own hosts row, new item cause `projects.host_id` external keys failed. Each one of the homeer's startup every time `reconcileLegacy` Mid-Current Fills its own host line (`INSERT OR IGNORE`), do not change schema, migration ID and checksum, do not change any tasks `host_id` Attribution with project. Legacy (unrecovered): old line `host_id IS NULL` (a) By the first processor; Local by workspace_key, server does not look at the key and it's all for himself, A. The old session may be claimed by Source Server, SSH The old session may be classified as ssh address host. The rules on recognition and amendment of erroneous data are decided separately.

Status: ** In progress** (2026-09-10). Section 3 is the record of the award (2026-09-09 to 09-10 aligned article by article with the defender), and section 4 is the programme of the award. If a conflict with the award is discovered before its realization, the decision record will prevail and the document will be updated. Implementation of borders, testing and progress [Implementation records](../plans/2026-09-10-virtual-project-implementation.md).

## 1. Product conclusion (input)

1. Group merges with the Project and only the Project is retained in the product.
2. Project is no longer equal to a Forder Path, but organized according to the subject of the mission Session packagings; A project can have 0 or more local folders (Repo / Worktree/ Remote Workspace Not this time.
3. UI uses the traditional Project/ Folder level, not the Chrome label group.
4. Could create uncategorized without first building project Session, then drag and drag into/ out.
5. Removes the group with the project public administration portal.
6. Local & Remote Session (b) Not mixed management; Remote projects are presented in front of local projects and equipment is used only as identity and connection information.
7. Database adaptation is the core: throw it away. `tasks-index.sqlite`, constricted as a single data source; The migration can be downgraded, cross-versioned, back up before the migration.

## 2. Current status (conclusions)

### 2.1 The data sources in the left list today are 4

```text
setting.json (~/.pixcode/v2/settings/setting.json)
  ├─ recentProjects: string[] local path history (up to 10)
  └─ lastWorkspaceSession: Entry[] real sidebar workspace list (order = sidebar order)
       ├─ {kind:"local",  workspacePath, workspacePurpose}
       └─ {kind:"remote", workspacePath, workspaceIdentity, target(snapshot), lastConnectionStatus...}

tasks-index.sqlite (~/.pixcode/v2/tasks-index.sqlite, pay attention to the file name with s)
  ├─ tasks                      title / searchable_text / pinned / archived / deleted / unread / status
  │                              PK = (workspace_key, task_id)
  ├─ task_groups group metadata (title/color)
  ├─ task_group_members task ↔ group (one task group)
  ├─ task_group_view_node_orders top-level shuffle order
  ├─ task_group_workspace_bootstraps "Automatically create a group by workspace" one-time mark
  ├─ off_peak_tasks idle time tasks
  └─ automations / automation_runs scheduled tasks

cli/db/db.sqlite (~/.pixcode/cli/db/db.sqlite, owned by the CLI, with a proper migration runner)
  └─ session / message / part / local_setting / session_task_link ... Session text and CLI side status

renderer localStorage
  └─ View preferences, folded state, workbench split screen group (not related to sidebar group)
```

UI'S HERE. `useGroupedTaskView` / `useWorkspaceTaskLists` \_Other Organiser `listGroupedTaskViewStructure` + `listTasks/listPinned/listArchived/...` + v4 `sessions-index` Real-time frame and memory collage. That's the root of much of the bug.

### 2.2 `workspace_key` It's the pollution.

- caliber:`workspaceKey = workspaceIdentity?.trim() || workspacePath`(`packages/shared/src/task-realtime-core.ts:92`).
- Remote Falling Values `remote:ssh:dev.internal:22:developer:/work/demo`, the ssh account is written into the primary key.
- The same calibre is also used for: `~/.pixcode/v2/sessions/{hash}`,`agent-config/{provider}/{hash}`, CLI I'm sorry, I'm sorry. web-remote bridge key, automation/off-peak It's... `workspaceKey` field.** The change of the primary key will be accompanied by changes in these derivative Hash** and will require a migration or retention of compatible maps.
- Remote `pixcodeTaskService` Yes. RPC Agent to the far end, Host, written by the remote machine itself. `tasks-index.sqlite`, this machine does not have a remote copy of the index of the session.

### 2.3 Existing relocation infrastructure

- App side: ** No ** schema version number, no record of last run-off version. Use sqlite `CREATE TABLE IF NOT EXISTS + ensureColumn`, setting.json Move locally with zod preorder chain.
- CLI Side: `schema_migration(id, checksum, app_version)` +18 bar order migration `apps/pixcode-cli/packages/adapters/src/storage/session-store/migration-runner.ts` This model can be used directly.
- Backup/compression: already available `yazl`(exportLogs, feedback),`backupCorruptFile`,`copyDataDirectory`(basedir switch). \*\* No disk space check.
- Launch chain: Main `whenReady` → `mainSettingService.get()` spawn cron scheduler build window host `InitLocal` . Open sqlite for the first time. I'm sorry, I'm sorry. `RootStartupLoading`(`shouldShowRootStartupLoading` I can add one. `isMigrating` Enter.

### 2.4 Configuration list for "analyse by directory" on the side of anent (current root rule)

| Configure                              | User Level                                 | Project level path                                                          | Parsing Roots                                      | Multilayer Merger Rules                                                                                  |
| -------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| settings(model/permission/ui/storage)  | `~/.pixcode/cli/config.json`               | `<dir>/pixcode.json`,`<dir>/.pixcode/config.json`                           | cwd up to guit root, root in front cwd in back     | Deep merge, the latter overwhelm                                                                         |
| MCP servers                            | Ibid. `mcp.servers`                        | Ibid.                                                                       | Ibid.                                              | Press name: system project **user** env cli (user-level overwhelming project level); Project Source Mark |
| hooks                                  | `config.json.hooks` Directly enforceable   | Ibid.                                                                       | Ibid.                                              | Project level generation only hookCandidate Come on, workspace hook trust                                |
| skills                                 | `~/.pixcode/skills`,`~/.agents/skills`     | `<dir>/.pixcode/skills`,`<dir>/.agents/skills`                              | cwd up to guit root per first                      | All visible; Discovery first wins (user-level shadow project level)                                      |
| commands                               | `~/.pixcode/commands`,`~/.agents/commands` | `<dir>/.pixcode/commands`,`<dir>/.agents/commands`                          | Same as skills                                     | First-to-first-to-win by the same name + complete diagnostic                                             |
| subagents                              | `~/.pixcode/cli/agents/*.md`               | `<cwd>/.pixcode/agents/*.md`                                                | ** cwd level only, not up**                        | Map Press name, then load overwrite (project-level overwrite user-level)                                 |
| AGENTS.md                              | `~/.pixcode/AGENTS.md`                     | `<dir>/AGENTS.md`                                                           | cwd up to guit root, ** takes only the first hit** | use + workspace                                                                                          |
| ♪ And I'm gonna be so happy ♪          | —                                          | `~/.pixcode/cli/memories/projects/<slug>-<sha(identity‖path)>/memory`       | Press workspaceKey hash                            | One table of contents.                                                                                   |
| permissions ruleset                    | —                                          | sqlite `local_setting(scope=project, scope_id=projectIdFromDirectory(cwd))` | cwd Accurate Directory                             | One table of contents.                                                                                   |
| plugins                                | `~/.pixcode/cli/plugins` + `config.json`   | Plugin paragraph for the config project                                     | Same settings                                      | `resolvePluginConfigSources`                                                                             |
| workspace-config Topic (Setting Pages) | —                                          | —                                                                           | key = `workspace-config/<workspaceId>`             | One workspace.                                                                                           |

CLI There's a draft multi-working area on the side. `apps/pixcode-cli/docs/design/v2/multi-workspace.md`(`WorkspaceScope{primaryRoot, additionalRoots}`,`--add-dir`, roots save `local_setting(scope=workspace)`) Not yet achieved and may serve as a point of departure for the change on the side of this occasion.

> 2026-10: See the latest decisions on remote single directories, no host grouping, items before sessions, control-end unified mix. [Integration Specifications](2026-10-10-session-manage-upstream-integration.md). The historical record of this chapter and its conflict is no longer a basis for realization.

## 3. Record of the award (2026-09-09 ~ 09-10, maintainer)

### 3.1 Concepts and boundaries

| #   | Problem                                           | award                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | Sidebar Two Forms                                 | Form I = two blocks of Project / Task; Form II = Sort by Time (Timeline)                                                                                                                                                                                                                                                                                                             |
| A2  | Whether the real directory is visible             | Not as Node, just the root properties of the item                                                                                                                                                                                                                                                                                                                                    |
| A3  | Public administration removal                     | Remove Group/Project View switcher, group management menu and new group portal, centralized management page; Figure 7 To remove the toolbar as a whole and sort it (by time/by item) into the right-click menu for the heading "Projects"; Timeline maintains the realization but hides the entry, the archive entry and the extension/folding of all icons are no longer maintained |
| A4  | View Mode                                         | Save only the item tree + the time line                                                                                                                                                                                                                                                                                                                                              |
| A5  | Mission area                                      | Unclassified session classification: `project_id IS NULL`, without limiting the cataloguing; session must have a workspace, create a new global task by default `~/.pixcode/workspace/<unique directory>` As cwd; The session in the project can only be towed to another project, not outside the project                                                                           |
| A6  | The same true directory belongs to multiple items | Allow                                                                                                                                                                                                                                                                                                                                                                                |
| A7  | New session for 0 root items                      | Automatically Create `~/.pixcode/workspace/<Timestamp>` and add it as root of the project and set it as the main directory                                                                                                                                                                                                                                                           |
| A8  | session binding directory (cwd)                   | Always after creation                                                                                                                                                                                                                                                                                                                                                                |
| A9  | Creates a new cwd of session in the project       | Fixed to main directory, no options provided                                                                                                                                                                                                                                                                                                                                         |

### 3.2 Run model and angent side configuration

| #   | Problem                               | award                                                                                                                                                                                                          |
| --- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Run Model                             | Single cwd(session binding directory)+ a directory except for this cwd in the current project roots as an additional directory                                                                                 |
| B2  | CLI Sensibility project               | Unsure, only list of directories; `multi-workspace.md` The draft is invalidated and the data structure is redesigned from this document                                                                        |
| B3  | AGENTS.md                             | Read-only session binding directory chain                                                                                                                                                                      |
| B4  | skills / commands                     | All roots are available; (a) The same name and source of the marker; Models can also see all roots skill                                                                                                       |
| B5  | subagents                             | All roots load, same name save the source                                                                                                                                                                      |
| B6  | MCP(Project level) mcp.servers)       | Read-only session binding directory chain                                                                                                                                                                      |
| B7  | settings(model/permission/ui/storage) | Read-only session binding directory chain                                                                                                                                                                      |
| B8  | hooks                                 | Execute running session only cataloguing chains; Set page display and trust by real workspace                                                                                                                  |
| B9  | Plugins Project Level Configuration   | Only by placing a catalogue chain; Other roots only set a page scan display                                                                                                                                    |
| B10 | permissions ruleset                   | Press session binding directory                                                                                                                                                                                |
| B11 | ♪ And I'm gonna be so happy ♪         | Press session binding directory                                                                                                                                                                                |
| B12 | Tool Path Policy / Sandbox            | All roots read & writeable                                                                                                                                                                                     |
| B13 | Can not open message                  | All roots can @, add root name to the right of file name                                                                                                                                                       |
| B14 | Realization of principles             | Reservations CLI Press workingDirectory (a) The configuration consumption chain; Additional directories for skills, subagents, writeable ranges, and list only paths in environment prompt                     |
| B15 | Roots Time for change to take effect  | (a) The session run instance is effective at the next re-establishment; Scope of directories for regular subscriptions, resubscribes and reconnecting networks without refreshing running examples (see 4.3.1) |
| B16 | Same name skill target source         | CLI Gives a limited name. `<rootName>/<skill>`), prompt shares with UI                                                                                                                                         |
| B17 | Additional Directory Source           | Host uniform parsing directories, overriding cold recovery triggered by creating / visible subscription / V4; A directory snapshot for normal tasks without creation (see 4.3.1)                               |
| B18 | Angent Management Page / Time Free    | Angent capacity management workspace to switch to real workspace; Timed tasks, idle tasks, Bots with virtual projects                                                                                          |

### 3.3 Lists and interactions

| #   | Problem                       | award                                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Top                           | Keep the global top session area; The project can also be toped to the global top area and placed under the session; Remote session can also top                                                                                                                                                                                            |
| D2  | Drag                          | The project is a cross-project, drag-in from the "tasks" area, and sorting of projects. Do not manually sort and multi-select drag within the project; Target item does not include the real working area of this session.                                                                                                                  |
| D3  | New Task Entry                | The project is in draft form in the main catalogue of the project; Cmd/Ctrl+N Creates new items with the upper left corner to succeed to the current session or draft. No item is created automatically `~/.pixcode/workspace/<unique directory>` Drafts not categorized; Create a new visible draft of the task partition without grouping |
| D4  | Item Right Key Menu           | Edit items, tops, delete items; Editable remote items are consistent with local projects and do not show "to remove" "to add remote items"; Remove from this machine only shows (2026-10-16) when unedited (offline /error, legacy single root)                                                                                             |
| D5  | Web / Cellular Remote Sidebar | Show Project Levels                                                                                                                                                                                                                                                                                                                         |
| D6  | Right workbunk screen group   | It's not about this one. Don't move.                                                                                                                                                                                                                                                                                                        |

2026-10-15 Rules for the creation and expansion of the sidebar:

- New buttons for project partitions, task partitions aligned to the right edge of the new session button for the project line; A common layout of deep-seated themes, desktops and mobile phones.
- New button to the left of the project partition provides "Close All Projects / Start All Projects". (b) Any project that can be launched closes the entire project, or is otherwise fully developed; Include the top item. Offline projects are still not ready to go on and do not trigger connections. Disable if no project can be expanded.
- Batch operation to update the existing host + projectId The index is spread in favour of preserving the folding, sorting and current session of the partition itself, and maintaining it after it has been updated.
- The item of the current session belongs to the list index of the Host to which you can retrieve it. workspaceKey + taskId Accurately search, and cannot guess items by cwd; Read Current Draft draftProjectId. Visible projectId(including nuld) Priority. Desktops and mobile phones are at the same entrance to decipher the intent and the phone is still catalogued and handed over by Bridge; The navigation has changed after the step reading and the result is discarded.
- The inherited local project must remain on the list of valid items belonging to Host. (a) If the item has been deleted, the historical session retains its original attribution to the current page; Creates unclassified drafts when clicking again on the upper left corner to create new or shortcut keys, not using history project_id as a valid creation target. The draft succeeds to the same repeat project; The obvious selection item is still misreported and the reading failure is not considered deleted. There is no door to project creation at a remote end.

```text
Shortcut key / New in the upper left corner → Current session or draft → Project ownership → Host prepareSession → Draft
New task partition → Explicitly no project ─────────────────┘
Collapse/Expand all → Existing expanded preferences → Item row display (no navigation, no connection)
```

### 3.4 New / Edit / Delete

| #   | Problem               | award                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Delete Item           | Soft Deleted Packagings: Project Line Marked, Session Keep Project_id, CLI The library is not affected (information, title as it is); Timelines are still visible, open and dragable to other items; (a) The deletion on the offline of a remote item only removes its own entry (G5) and does not execute the remote soft deletion of this article; Keeps the machine portal after the remote items are deleted online, refreshs the remote deletion into the entrance cache online, does not display the portal when offline or reading the remote failed, and is next cleaned online when the remote is restored                                                                                                 |
| E1a | Restore               | Two entrances: 1 hint to restore a new item if the roots pool is exactly the same as a host deleted item (without looking in order and main directory); Restores = deleted zero and returns with this completed updated name / main directory, session as it is; Create a new empty item if you refuse. 2 Sets the project to be cancelled and the `removed project' restored (2026-10-24): `IProjectService.restoreProject`Resume write path from repository 1 and send it back to roots, main directory / top / order, rename and serial number, unverified directory exists, see`2026-10-24-project-management.md`. Re-adding remote project entry removed from this machine is not a remote restoration project |
| E1b | Delete completely     | Not available; Soft delete item for permanent retention                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| E2  | Remove root           | Leaves the session that bound the directory in the project                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| E3  | Validation in running | Delete Item / Remove root without a confirmation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| E4  | Project name          | Follow the first root name without hand-change (in the first place)`name_overridden`); with the only name in the host, renamed automatically by serial number; No root, nameless, "New Project."                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| E5  | Roots Validation      | Allowing paternity to be embedded; (a) Duplicate completely; Cannot initialise Evolution's mail component.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### 3.4.1 New items are listed at the top by default (2026-09-15)

A visible new, restored or added item is at the top of the display area at the current control end; Local and remote integration. Preferred Key is ()hostId, projectId), reconnect, refresh and rename. The top is separated from the normal area, drags unchanged, does not write far.

Host Project Repository allocated to the same host from the existing creation and writing services `min(position) - 1`, the Host is 0 when there are no items; Do not reset the history line, do not press UI time back, do not send it again after saving. Failed to roll back with the same matter, submitting a new one after the line attachment. Host's `projects.position` (b) Provide the sequence of the first demonstration and new project batches; The existing sidebar preferences of each control end continue to have a manual display order and do not write back to a remote end.

2026-11-04 Synchronization of new items: desktop, cell phone, and complete as soon as the authoritative catalogue is received `(hostId, projectId)` Identify items that have not appeared in this sorting record and return them in directory order before they are recorded. The relative order of items has been recorded to be fully preserved, including items temporarily offline, hidden and re-emerged; Rename, refresh and repeat snapshots without resetting them. First loads without a sorting record follow the directory order directly. Visible Create Prefix `prepend` Continue to be used for the current operation, and the other end does not rely on this local callback, but must also keep the new item in front of the refreshing and reloading. The roofing and ordinary projects remain separate.

This fixes only the consolidation rules of the shared sidebar preferences, without synchronizing the complete manual order of the ends, without adding a time stamp, timer, service field or second item status; Projects that have been recorded by the client are not re-scheduled retroactively. None schema/Migration changes, local sharing of the rule with the remote end, desktop constinuous, mobile and workspace identity boundaries remain unchanged.

```text
Save new project → Host atomically assigns first position → Authoritative directory
                                           ├→ Desktop: Undocumented item forward + keep old manual order
                                           └→ Mobile: unrecorded item forward + retain old manual order
Manual drag and drop → Current console sidebar preferences; Duplicate directory/Offline recovery → Keep recorded positions
```

2026-11-12 Cellular Remote Control (Female Control)PixCode App) Item order addition: After the crowd-viewed desktop sidebar drags in the sorting, the cell phone remote control items are not aligned to the order in the front of the list, and the refreshing and reopening of remote control is the same. The root is the only sidebar preference for the desktop renderer that exists manually in order (`pixcode-project-sidebar-preferences.order`, keys `[hostId, projectId]` I don't have this preference. Just press Host. `position` Platoon (Face-end Host project ahead, position item in ascending order) and drag without position or notice of change.

This article does not change "do not write back to a remote location": from a remote Host `projects.position` Shares multiple control ends connected to the same Host, and different Host positions cannot be compared and do not represent local and remote mixing. Change to show projection by desktop repderer:

- Desktop directory owner()`ProjectDirectoryProvider`♪ Permanently, ♪`isDesktop` And when the first reading is completed) show the actual order of the sidebar (top area in front, common area in back, machine in line with remote end) `window-controller.setProjectDisplayOrder({ order: [{ hostId, projectId }] })` Report. The phone Web doesn't report.
- Host only accepts `desktop-continuous` (a) The report of the attachment, the cell phone call to empty operations; Orders only exist in the Windows Host RAM, unset, unchanged. The content remains unchanged; There's a cell phone, antachment. `state:projects`(cell phone) `window-project-changes` In the last few days, the mobile phone was used to "reread when received" with both of the changes triggered by it.
- Cell phone, attachment. `project` / `window-project` Channel `readTree` Top layer after reporting order on the desktop `projectOrder`(full list of each Host readTree They're all the same, and the off-line entrance can be located in the same place; Desktop owns readTree No change.
- Grouping / Timeline / Unread View does not show items, and the cell phone always uses the order of the item view.

Compatibility: Old App Ignore `projectOrder`, the behaviour remains the same; The old desktop does not send the field down, the new App is sorted back; Host restarts the same back before renderer returns again.

```text
Desktop drag → Sidebar preferences (localStorage) → ProjectDirectoryProvider.projects (top to front)
        → window-controller.setProjectDisplayOrder → Window Host memory order
        → (with mobile phone attachment) broadcast state:projects → reread on mobile phone readTree(+projectOrder) → sort by desktop order
```

PRO01(accepted/pending): Create new items when they exist, the sidebar is immediately first and the retrofit is still first; Continue `workspace/projects/project-native-directory-picker.test.ts` The real creation path. Stores are individually measured to cover the library, create consecutively, reset manually for new, edit/restorate sequences and separate Host segregation. Not Local E2E It is claimed that the real cell phone/remote transmission has been verified.

PRO01 Authentication:`desktop-e2e-20260915130441227-p90013-a508c06fba08fa3a` 1/1 Adopts an affirmation of the order of the actual item after preservation and after renewal; The relevant monometric 8/ 54 documents were adopted, and the data is not yet available. root/E2E typecheck, Lint (0 error / 47 already warnings), relative HEAD Structure check passed. Default statusing baseline has pre-construction root result unmanaged-new-file; Real remote/cellular link and Windows/Linux GUI No running back. Keep pinging.

PRO02_Other Organiser A/B the manual order differs from the default order for Host; Keep the cell phone in order and keep it. shared-host Connect. When you create a new C on your desktop, you can show C on both ends. A/B (b) The relative position remains unchanged; Then create D directly through Host, verifying that both the receiving end inserts D in the front. The order following the reloading of mobile phones and desktops remains unchanged. Browser returns to cover additional batch additions, duplicate directories, recovery of known offline items and upgrade of identities; Do not simulate that the physical mobile phone or remote operating system is validated by browser.

2026-11-04 Validation: Both the old desktop/cellular browser pre-plug assertions failed; Recovered browser returns 3/3. Real Electron + 390px Touch browser shared-host It's... PRO02 1/1 Adopted. See you at the evidence.[Overwrite Matrix](../../testing/conversation-session-e2e-coverage-matrix.md). Entity mobile phone, Windows/Linux GUI And the truth. SSH/WSL Not running again this time.

### 3.5 Data attribution

| #   | Problem                        | award                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | Single Data Source             | Two libraries side by side, only belonging to each field:\*\* session CLI, organizational status                                                                                                                                                                                                                                                                                                                                                                                           |
| C2  | CLI Unique db.sqlite           | Existence and Soft Delete, Title + Title_source, time_created/updated Text, Goal, Fork, Trace, last_outcome                                                                                                                                                                                                                                                                                                                                                                                |
| C3  | Host Only Write App Library    | `project_id`, pinned, archived, unread + CAS,`sort_order`, item / roots / hosts / time/ free time; These organizational patterns exist only in the original column and are not copied. CLI The truth is... `cli_*` Mirror column storage, only writer taskIndexSyncer; Host does not write any extrapolating time/ state. Old Column `deleted`,`title_overridden+title` Define "Host delete / rename intent" in the new design, to be handed over CLI(See 7.4)                             |
| C4  | Header Offline Rename          | I'm sorry. CLI renameSession Command, pull up if necessary CLI; I'll mirror it when it's done.                                                                                                                                                                                                                                                                                                                                                                                             |
| C5  | Archive                        | Host unique; CLI Delete Deadbar `time_archived`(discard with migration tag, non-physical delete)                                                                                                                                                                                                                                                                                                                                                                                           |
| C6  | Delete                         | CLI Soft Delete: Add `time_deleted`, deleteSession The semantic should be deleted; Cold seed/ listSessions / TUI Filtering; app `deleted` Column = Host Delete Intent (Enstantly Hidden and Hand-over), `cli_deleted` = CLI Confirmed; Show rules `deleted OR cli_deleted`. snapshot's absence does not mean deletion, must pass `sessionsIndex/reconcile` Confirmation (see 5.2, 7.4)                                                                                                     |
| C7  | End result of round            | CLI Add `last_outcome` With Summary fields; App process_status back to mirror                                                                                                                                                                                                                                                                                                                                                                                                              |
| C8  | searchable_text                | Retain the status quo                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| C9  | tasks-index and sessions-index | App library = line assembly + organizational state + CLI (a) Only mirrors of the facts; sessions-index = CLI Authority live flow.                                                                                                                                                                                                                                                                                                                                                          |
| C10 | App library form               | Upgrade existing in situ `tasks-index.sqlite`, Introduction of Versionization                                                                                                                                                                                                                                                                                                                                                                                                              |
| C11 | Primary Key                    | Physico Primary Key Maintained `(workspace_key, task_id)`; Add `UNIQUE(host_id, task_id)` As logical keys; Add a new hosts table                                                                                                                                                                                                                                                                                                                                                           |
| C12 | derivative directory Hash      | Keep still.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| C13 | Remote Organization State      | Remote app library to save authoritative data on project content, roots and session attributions; This machine maintains the hosts connection log, added list of remote project entry points and base information caches such as names / roots / main directories. The list of entry points belongs to the machine and the cache does not replace the remote organizational state; Unconnected cannot be expanded. Offline delete only removes the in-house entrance and cache (see 4.2.1) |
| C14 | Project Fields                 | Name, roots, major directories, tops, sorting, soft deletions; Do Not Color / Icon / Archive / Description                                                                                                                                                                                                                                                                                                                                                                                 |
| C15 | Top-level Sorting              | The project area is independent of the mission area and is not mixed                                                                                                                                                                                                                                                                                                                                                                                                                       |

### 3.6 Compatibility and migration

| #   | Problem                                                                                                             | award                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | De-disciplined.                                                                                                     | The two pools will be added only and will not change the old syntax; Host-owned organizational state (%1)`pinned/archived/unread/title_overridden+title/deleted` (a) is only present in the original column and is not reproduced; CLI The truth is... `cli_*` (a) The mirror column storage; Every time the full chart is started with an "old column intent vs mirror" reconciliation (see 7.4), not only to add NULL;`schema.baseline.sql` + CI increases diff only; e2e overwrite upgrade downgrade (including modification of existing lines) and then upgrade                                                                                                                                                                                                                                                                                                                                                                                                                     |
| F2  | Compatible exit.                                                                                                    | Phase III, burden not to be retained permanently: V1 ** read only from the new column/ new table** and old column not read only (bilingual version only); V2 Write `schema_floor=V1`, lower than floor refused to open, stop double-write and setting.json ♪ Give birth back to ♪ NULL Fill it up, upsert to use `ON CONFLICT(host_id, task_id)`; V3 Physical delete old columns, old group four, CLI `time_archived`, recreate the primary key (host_id, challenge_id). V2V1, V3V2 is still fully available                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| F3  | Unaccompanied session first returned (first migration legacy, new downgrade, CLI First discovered new session etc.) | (a) Only once is determined at the time of the first migration or first discovery: binding the catalogue coincides with the only item in the list that has not been deleted; Match zero or more items Keep `project_id = NULL` is shown in the mission area. No priority will be given to projects according to their main directory, no automatic project will be built, no cwd will be changed. New assignments globally remain visible and uncategorized; Completed NULL It is a legal organizational state, where subsequent start-up, reconciliation or additional items are no longer automatically returned                                                                                                                                                                                                                                                                                                                                                                      |
| F4  | & Group Add & Delete                                                                                                | Ignore; The grouping project only moves once for the first upgrade                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| F5  | setting.json                                                                                                        | Continue with Double lastWorkspaceSession / recentProjects; Remote entries are derived from the remote project entrance that is still kept on the machine, which is removed and cleared of the corresponding old entries. Do not recreate from a remote full-volume list                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| F6  | Organisation                                                                                                        | main whenReady \_Other Organiser Failed fail-closed(Retry / Open Backup Directory), Do not do the second set.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| F7  | Backup                                                                                                              | Positioning: Ensure only that "relocation fails" / "replaces the library bad" is restored before upgrade, not as a downgrade mechanism or as a common data insurance; Normal processes produce only non-consumption. Practice: Generic tabular backup (see 7.1), only when the migration is pending, prior to the transaction, declared by the migration `touchedTables` Export to watch in the same reading question `~/.pixcode/backup/<Version>-<time>/<Library name>.sqlite` Write. backup.json 2, retained; No panorama snapshot. MB/12s, gzip 160MB/19s; Table CLI 1.9MB/70ms, tasks-index 14MB/165ms). If the current volume is not enough, then the other paper is not enough, then skip and hint and do not delete the track.                                                                                                                                                                                                                                                  |
| F8  | Old workspace                                                                                                       | The locals and the remotes are only old. lastWorkspaceSession , the item that is retained in the file is added to the list of root items, the entire session of which is included; history only recentProjects The directories in it do not create items, their task is to maintain the original cwd with the organization, and uncategorized when there are no matching items; This is it. lastWorkspaceSession The remote entry only imports the remote project entry and base information cache on the first migration and does not create remote authoritative items on this machine. Far-end exception (2026-10-15): First move is still undeleted, absent when the holder is not local `*/.pixcode/workspace/*` A historical task in the system directory that is not marked as a review root has been created as a list root and is included in it; The remote project will only enter the desktop sidebar via its own entrance, assuming that it will not be reborn and removed |
| F9  | Build handout group                                                                                                 | Only move manual group containing undeleted session (archived member valid), empty/suspensive/only deleted member skip; Roots = list of active members with no weight, mainly = list of most members; Retain and mark name_overridden; Colour Discard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F10 | mixed host group                                                                                                    | Press host to break into multiple projects, Name suffix hostname                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| F11 | System group (time / free time)                                                                                     | Do not spin items, members belong to their workspace items, keep cron / off-peak Icon                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| F12 | Autoarchy                                                                                                           | The seven-day mandatory archive of Bootstream follows the Group view line. Sets the auto archive of the page(s)`taskAutoArchiveEnabled` / `taskAutoArchiveOlderThanDays`) must continue to be effective: the trigger point is the Host Time Scan (first round after service startup, every hour thereafter, two automated archive settings are completed immediately after change; 2026-09-14 award, at the end of the text), not hanging on a project tree query or on any UI action; Scope = current host all items roots bound cataloguing to the mission area session (dicking, cwd outside the default directory); Remote host execution, sentence (2026-09-15 award): purely by time, `cli_updated_at` Files earlier than N days; Only run-time sessions observed with syncer tops do not read                                                                                                                                                                                    |
| F13 | Start the preheat.                                                                                                  | Only preheat the directory of last activity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

#### 2026-10-15 Visibility repair of old executive backend sessions

Project tree with existing tasklist/Controller using the same execution backend access rule: read-only `tasks.provider = PIXCODE_AGENT_PROVIDER`(currently as) `glm` The mission. This column is the back end of the execution and is not a model supplier; New Import to Current CLI ............................................................................................................ `migration_source` or the title filter. Projects, roofing, uncategorized, timelines, archiving and unread displays consume the Host project tree and perform the same reading at the remote end of the host.

Root cause: Migration to replace old lines `cli_*` , the project repository will then miss the old list's provider filter, which will make the old backend visible, but the list before the Controller operation will not be found. Fixing read-only, not deleting old lines, not rewrite provider/Time/organization, no change published migration/checksum; The library of the leedger already moved is also effective immediately. Do not use directory to exist or open tab to hide normal history.

```text
First migration/migrated database -> Host reads the current execution backend -> Desktop/mobile phone shared project tree
                       -> Same access as original task list -> Controller task operation
```

Receipt and inspection supplement VP28: normal, topless, archive lines at the old back end are not visible and the database is maintained in its original line; Normal CLI Sessions and newly imported sessions are visible and can be canceled. Covers first upgrades, existing ledgers, local and remote owners; Real desktop upgrades and mobile phones shared-host Read. Zero model request package does not represent real old. CLI Implementation.

### 3.7 Remote and Connectivity

| #   | Problem                                     | award                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Remote old library                          | (a) Run the same migration as the remote server bookle upgrades; Shows the new version of this machine downgraded to a single root project on the old remote end of the plane                                                                                                                                                                                                                                                                        |
| G2  | Remote single root                          | A valid directory must be selected at the time of creation and fixed once created; Locally still allowed.n roots                                                                                                                                                                                                                                                                                                                                     |
| G3  | Autoconnect                                 | Start automatic connection to all saved host; Only the remote project portal that has been added to this machine will be refreshed after the successful connection, without automatically importing all items from the remote end or re-adding items that have been deleted from this machine                                                                                                                                                        |
| G4  | Upper limit                                 | Remote host saves are not subject to a hard ceiling (2026-10-26); Connection execution continues to be controlled by the existing simultaneous-barreling system.                                                                                                                                                                                                                                                                                     |
| G5  | Offline / error state operations            | Remote virtual projects are not open and cannot be renamed, edit roots or major directories, and project operations allow only the removal of accesses and caches that are stored on this machine; Keeps a remote item, roots, attends, does not create a delete operation to be synchronized. Connection level still allows reconnection, delete host connection records; Remove host and remove its own project entry without deleting remote data |
| G6  | Re-add remote items                         | Re-establishment of the portal and reading of up-to-date information after the user has actively connected and selected the existing items at the remote end; Visit the original project and session. (a) A visible addition to the portal after the successful creation of a remote project online; General connection or refreshing does not execute additions                                                                                     |
| H1  | Time / Free Time / Bots                     | (b) Tie virtual projects; When creating, take the main directory as cwd, the rest of the roots as additional directories, and then fix                                                                                                                                                                                                                                                                                                               |
| H2  | Set the page angent configuration directory | All the projects, roots, re-painting.                                                                                                                                                                                                                                                                                                                                                                                                                |
| H3  | # Reference to                              | Group by Project                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| H4  | Global Search                               | Status quo                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| H5  | Remotely controlled cell phone              | Maintenance workspaceKey                                                                                                                                                                                                                                                                                                                                                                                                                             |
| I1  | Online.                                     | MR, same version published                                                                                                                                                                                                                                                                                                                                                                                                                           |
| I2  | E2E                                         | Item CRUD, drag and reject, up and down, and back up, 4.3.2 multi-director restoration, automatic archiving, effective under the project tree; 6.1 The receiving and inspection scene is covered by the attribution and initial return to the mission area; Remote offline access management coverage 6.2 acceptance scene                                                                                                                           |

### 3.8 Elimination of the maximum number of connections to be saved (2026-10-26)

The original 20 remote host hard cap of G4 has been confirmed to be cancelled. History or incomplete connection records are also included in the number, resulting in a new connection being made when the actual equipment is smaller SSH Probe was rejected before. Now save new connections and confirm new source identity. No greater fixed values are used instead. This change does not clean up inventory records or delete semantics. The existing owner continues to be responsible for the combination of connection examples, start-up re-issuance, certificates, identity checks and old addresses.

```text
Save connection → Old input and authentication → Transaction writing → Existing connection manager → SSH/WSL/Docker/Server
Confirm new Source → Original membership and confirmation verification → Transaction writing
```

Receiving and Inspection SSH-P0-CONN-10: 20 records already kept, true SSH The new connection and the second with the device project were successful, with the old record kept and only one stable source record with the device; More than 20 can still be confirmed as adding a different source, the old source does not move with the entrance. Normal SSH The double-project task chain continues to return to the established management of connectivity.

## 4. Objective architecture

G1! Shake hands! virtualProjects Capability selection adapter, no. RPC Proxy does not have a judgement and does not treat a new version as an old version. The old Server list projectors project from their old settings local directories to a stable single root id read-only container, and the task line still reads remote app indexes; The tasks of the review directory remain uncategorized. The old version supports the creation/restoration of sessions only within a valid single directory item and the additional directory is fixed to be empty; Do not display the ability of the project to edit, top, sort, move or create multiple roots, and do not slow down these operations. Normal mission command continues to go to the existing remote owner.

The ID of the old single root entry is clearly used legacy-single-root Prefixes, only reading adapter markings; Server upgrades to the single root of the reserved entry, matching the real item, and in the original entry ID/Version CAS Replace with real ID. Zero or more matches are left unsolved, and the user ' s selection is visible; No new entrance may be added to the late response. This machine does not create remote authoritative project lines.

The old Server does not necessarily save the file open by Controller; The adaptor's directory candidate also accepts that the machine remains in the portal. roots/Old cwd. This input is only an old protocol query search for address information, does not create remote or in-house authoritative items, and does not remove older items settings/history Rebuild the entrance.

Apply the same physical connection and access:

```text
server handshake → virtualProjects=true  → remote project RPC
                 → absent/false         → single-root read adapter
retained entry + request version → remote read → CAS refresh retained entry
```

### 4.1 Conceptual Models

```text
Host (physical machine) local | remote:ssh:<host>:<port>:<user> | remote:wsl:<distro>[:<user>] | remote:docker:<c> | remote:server:<id>
 ├─ Project (local 0..n roots; remote exactly one fixed root)
 │    ├─ roots[]: {root_path, position, is_primary}
 │    ├─ name(+name_overridden) / position / pinned / deleted
 │ └─ sessions[] (project_id is unique)
 └─ "Task" area: session with empty project_id, no limit on root_path

Session
 ├─ Binding directory root_path (= CLI directory, never changes) ├─ host_id ├─ project_id? (can be empty)
 ├─ Host organization status: pinned / archived / unread_at / sort_order
 └─ CLI fact mirror: cli_title / cli_title_source / cli_updated_at / cli_created_at / cli_last_outcome / cli_deleted
```

The ordinary division is determined by the attribution of the project; Put the top, archive and session deletions to continue filtering according to the respective rules. `~/.pixcode/workspace/*` A default catalogue of tasks created globally, not a screening condition in the mission area.

```text
Session (cwd is always unchanged)
  |
  +-- project_id points to the normal project --> project area
  |
  +-- project_id = NULL ------> task area (any cwd)
  |
  +-- project_id points to the deleted project -> timeline (inherit E1, retain ownership)
```

### 4.2 Processes and data flows

```text
CLI (one process per workspace, can be offline) Host (one process per window) Renderer
────────────────────────────────                         ─────────────────────────                          ────────
db.sqlite ── sessions-index / conversation snapshot ──► taskIndexSyncer ──Write cli_* mirror column──► tasks-index.sqlite ──► useProjectTree()
  ▲ ▲ ▲ (One query: projects ⨝ tasks,
  │ renameSession / deleteSession / createSession │ pin / archive / read / move / project CRUD │ stack sessions-index real-time field)
  └───────────── Host writes session facts via v4 command ◄───────────────┘ Host writes organization status directly ◄─────────────────────────┘
Forbidden: CLI writes app library; Host writes db.sqlite; Host writes Date.now() or derived values ​​for cli_* columns.
```

#### 4.2.1 Remote project portal and remote organizational state of the machine

(b) The machine saves the " List of Remote Virtual Items Added by Users ", which is used for sidebar displays; Hosts saves the information needed to connect the target and reconnect. The name, roots and the main directory in the project entry are the last successfully read caches for offline display and positioning only. The project content, assignment attribution and running directories are still authoritative data provided by the app library of the remote Host and cannot be used to edit or restore a remote project with its own cache.

```text
Local hosts connection record ----------------------> Reconnect to the specified host
                                                |
List of remote project entries added to this machine v
  | Read the remote projects corresponding to these entries
  +-- Offline: Show cache, cannot be expanded |
  |                                             v
  +-- Delete: Remove the local entry and cache <------ Only update the still existing entry cache
                                                |
                                     Do not insert or restore removed entries

Remote project/roots/session ownership: Offline deletion of this machine does not change these data
```

- (a) The project service provides clear removal access; It does not call for remote items to be soft, session to be deleted or stopped, nor does it write to delete queues simultaneously. This operation is separate from the online De-Authorization Project (E1); When an online deletion fails, it cannot automatically be removed and reported successfully.
- Re-connect to update the cache only for the remaining entrances, without the unconditional upsert. The user deletes the entry after the request has been sent and the late response cannot be reinserted; setting.json Write back to the list of entry points that have been submitted by this machine.

F5 writing boundaries: `lastWorkspaceSession` / `recentProjects` / `lastActiveTabIndex` Read submitted from Host in settings file lock projects/roots The remote full volume directory, the tab list and the reconnected response are not authorized to write to the portal collection. Old fields are used only for demotion; Only new editions will be restored when the new edition is launched `lastActiveWorkspace`(empty), item list directly to SQLite. This field only expresses the last active directory and does not create items or connect members; The initial upgrade can be taken from the old active index once and the old field will not be read back. Remote selection must still have its own connected members; The generic project catalogue must also be the item entry that remains, and the directory requires only that connections to members remain in place. Empty the selection with a visible nuld to avoid refilling old fields.

Settings updated file lock covers the complete "Reread the latest configuration Merge Patch from SQLite Atom Replace" and not only locks rename; Host of multiple windows of the same machine does not cover other fields from the old snapshots. The primary port reads only the database, without calling settings, connection manager or network, and avoids re-entry and handshake within the lock. Project/entry status pending compatible rebroadcasting; If compatibility fails, the SQLite submission is still valid, the error returns visible, and the next read/update is tested again. Queue without remote deletion. The session channel and the owner of desktop continuous and mobile replayable is unchanged.

Main Start Directory Selection, Renderer Restoration and Draft Preheat lastActiveWorkspace bound cwd. A new version of independent conversion cwd no longer applies the old "integration-to-default" rule; The default empty entrance is prepared only if no active option is available.

When the master directory of the project is disabled, the sidebar title is ash but can be extended and the entry to the new and view files is disabled; The state is derived from the host in real time and the editing entrance is maintained. See you on behavior, refresh and create a new check border [Availability of the project home directory](../../project-primary-root-availability.md).

```text
project / retained-entry mutation → SQLite commit → settings file lock
                                                    ├─ latest settings + latest catalog
                                                    └─ legacy projection → atomic replace → broadcast
renderer activation → lastActiveWorkspace ───────────┘
```

- The list of long-end full quantities is used only for the user ' s initiative to add items; The name of the remote new item or the old item / roots is the same as the cache and is not the basis for automatically adding the machine entrance. Deletes one entry point without removing the host or other entry point with the host, and removes the last entry without prejudice to reconnecting and manually adding after the user.
- This machine removes the entrance without trigger. E1/E1a , the remote soft remove or restore logic. When the user re-adds the same remote item at a later date, you can read the existing content and the session using the original item ID.

The physical connection saved can be accessed at the start of the existing reconnected batch, instead of being phased out at the latest online time; Keep respecting it. `remoteStartupAutoReconnectEnabled=false` And silent evidence requires that no new construction be initiated for the project. Agent. The independent door of the old workspace history restores logic tab does not change the eligibility for this physical connection.

Separation of the connection between the member relationship and the connecting operational state: the machine remote-projects It's the physics that's preserved. Host/(a) The sole author of the project entrance; Existing Source Directory continues to have access route and documented references, and ConnectionManager continues to have access examples/try again. New or visible reconnectivity gets immutable `hosts.membership_id`; Handshakes can only start with the membership ID to merge host to stabilize source host. Removes the re-generation of new membership IDs, and old handshakes cannot revive or re-link new entrances. Merge with entry host_id in the same app library service; Do not move remote authoritative items, do not copy tab indexes. The change of identity of the known stability source still takes place through the existing visible confirmation and does not move the old source project portal to another machine.

```text
Explicit save → Host membership ID → existing ConnectionManager connection/handshake
                              → Compare membership ID → Merge to stable Source ID
Remove connection → delete membership + local portal
Late handshake → membership mismatch → discard, cannot INSERT
```

Examples of members obtained by injection port before probe, handshake confirmed and binding submitted before release; Release this connection when you refuse. A visible user connection can add new members, and the start-up and failure automatic reconnection can only keep the existing member and cannot be saved again. When users confirm that the Source identity is changed, new independent new Source connection records will be added under conditions where the old members remain valid, and the old Source and its entry will remain in place; New Source calculates the capacity separately. This condition is checked and written in the same service.

Service at this entrance. connectHost (a) is a narrow reconnection portal with a pre-existing connector, only for members who remain in the reserve; The assembly port uses retain attachment, and no new members or entry are saved. Connect status read from ConnectionManager and attach to readDirectory As a result, no SQLite and no new status machines were built. The current service within the page does not support connection management when it is clearly rejected.

URL Server's physical connection is still held only by WindowsRemoteConneactionRegistry. Querying/starting reconnection to the Host portal of Registry does not create logical session or Agent; Creates a workspace attachment when opening an execution directory and reuses the same physical connection. Registry provides a read-only and stable source query for the current connection. No new connection status storage is added. SSH/WSL/Docker Continue with the physical connection held by the original SourceManager.

URL Host membership, token saves/gets past handshakes, only enters CrystalService, hosts only saves credential key. Automatic re-reading of existing members and supporting documents; Old handshakes removed/readded must expire. URL Unknown serverId The address can be sedated after the first handshake. target.serverId; Existing serverId Changed overtly reporting errors and did not remove old projects. Connection failed to release unpublished socket; The same. URL/StableSource's simultaneous request for re-use Registry owner. Removes the member without terminating the existing tab, but does not allow new directories/items to connect and automatically reconnect. Desktop continuous continues to travel along with a mobile phone with an existing workspace owner.

```text
saved URL member → credential lookup → Registry physical connection → membership CAS
                                                       ├─ project read (no logical session)
                                                       └─ workspace attachment → existing task owner
```

The remote link list only lists the hosts records of the machine with available connective targets; history shadow's need for target_json=NULL Identity does not mean that the user keeps the connection and does not display it; Saves the connection without a quantitative cap. Cache refresh always pushes the comparative exchange version and does not change the project 's broadcast while content remains the same, avoiding a feedback loop for read resh broadcast read.

The migration of the old workspace entry only resolves the ID of the old cwd when the only item in Host contains the old cwd; Zero or more matches to be kept to select the entry. Retain the ID of the parsed entry and remove the duplicate entry when multiple old cwd resolves to the same item; It's time to go with CAS Updates the implementation of the same services. The sidebars aggregate only the remote items and tasks of the portal that are reserved for this machine; Maintenance of uncategorized missions under Host into the mission area, and the history of softly deleted items remains on the timeline. Do not display or cache remote tab index.

Read the sidebar first in the directory of the machine entrance (in the column)`remote-projects.readDirectory`), read local and remote host trees in parallel; Single Host reading failure only affects that Host. Entry directory failed to read or access cache brush (2026-10-21):

- This window has not yet been successfully read in the directory (cold start-up): local project trees are displayed as usual, remote project rounds are not displayed, and the sidebar shows existing error lines; Try again next time to refresh (project change, tab change, window get focus). It is forbidden to allow access catalogue failure to empty local projects together.
- Successfully read snapshots are available: last complete snapshot (including remote items) is maintained and the error line is shown, and the empty remote part is not clear. The disappearance of a remote project in the cycle cancels the ongoing remote task navigation, unloads the project editing form, and hangs the initial submission.

Direct access to remote owner Web/Client, projectService Returning to the owner's authoritative tree, remote-projects Enter queries return empty directories; Can't falsify the Controller membership list, the entry order is denied. Controller queries for desktop windows are still based on their own base attachment, and workspace-scoped The remote services are separated.

### 4.3 and CLI Interfaces (%2)B14 Incremental)

Attached directories are other folders in a project that are available for use with the task, except for the default working directory of the session. For example, the item contains two directories, front and back, which are attached when the task binds the front-end directory. Both new tasks and the opening of historical tasks once restarted must fully load the capabilities provided by the corresponding directory.

```text
createSession / explicit resume / v4/conversation/subscribe parameter added (optional)
  additionalDirectories: string[] // Directory list resolved by Host; local absolute path or remote actual path
                                        // Only consumed when initializing the running instance; live subscribe does not update the directory scope
CLI consumption point
  1. skillPort.discoverSkills/loadSkill(roots?) → Append <dir>/.pixcode/skills, <dir>/.agents/skills, <dir>/.pixcode/commands for each additional directory
                                                   skill.qualifiedName = `${basename(dir)}/${name}` from attached directory; prompt and mention lists use qualifiedName
  2. subagents roots → append <dir>/.pixcode/agents; names coexist, qualifiedName is the same as above
  3. tool path policy → additionalDirectories merged into the readable and writable root
  4. Environment prompt → List Additional working directories after the warehouse status, including only the path; the empty list will not be output
Unchanged: AGENTS.md, config(settings/mcp/hooks/plugins), memory, and permissions are still only parsed by workingDirectory.
```

Environment programt received when initializing this run example `additionalDirectories`, keep the path item by item, without scanning the contents of the additional directory, without adding a statement of privileges. This list is uploaded via Runtime and writes session history with a snapshot of the environment bulletin, without adding a session field or database column; The directory changes are still in accordance with 4.3.1 Effective at the time of re-establishment of the operational example, supplemented by the latest announcement after the cold recovery `Additional working directories added/removed` Incremental, original environment block is not rewritten. See the format. `apps/pixcode-cli/docs/design/v2/loop/meta-user-context.md`.

#### 4.3.1 Sources of catalogues and timing of entry into force

Normal New Session Restore `sess_${crypto.randomUUID()}` suffixed with hyphens UUID v4, stop using the command Hashi. V4 commands the plant to allocate only once, pending payload and retry retention of the original ID, host to which the ID belongs. 3.16 Registered `session_<32hex>` / `session_<UUID>` Restores as non-transparent identity, does not move the primary key and does not generate aliases. See rules for reading and quoting compatibility with mailboxes. [Session identity compatibility](../../session-context-tool.md#session-identity-compatibility).

Create sequence: UI Only selected `projectId`(Currently Created Visible As NULL); Host allocates stable session ID to a file with a file of the same item and reads the directory before CLI Send create/firstInput. Keep the line. `cli_created_at` ♪ Empty, all lists hidden until ♪ CLI The issue of the facts of the long-term session. Repeats the origin that does not cover the transferred attribution; Failure does not forge the conversational facts. CLI Do not receive item IDs, only receive session IDs and `additionalDirectories`, and refuses to overwrite existing examples of operations or protracted sessions; The order to try again is still heavy by CommandInbox.

```text
Select project → Host reserved session ownership + read roots (transaction)
                         ↓
         CLI CommandInbox deduplication → create runtime → first input → persistent fact
                         ↓
                  The host list is visible after mirroring
```

#### 4.3.1a Fork's first project attribution (2026-10-30)

Fork for visible fork to inherit the parent ' s conversation at the time of the first admission of the child session in Host. The directory can belong to multiple items and cannot replace the attribution of a known parent session with the only match to the directory; The child's session is maintained when the father's session is clearly unclassified NULL. Father-son relationship. CLI Persistence, real time. sessions-index Send with id relay `parentSessionId`, CLI Do not receive item ID.

Host in the same business that was first written by the sub-line to be credible hostId, workspaceKey and parentSessionId Reads the parent line and writes about the child ' s affiliation and the first decision place. Completed attribution line (includes NULL) to maintain its original value; Duplicate summary, ACK Relay, reconcile or restart cannot overwrite subsequent movement of the user. Unequivocal failure when the parent is missing, the identity does not match, or the quoted item is missing, and rolls back to the first library this time, not guessing the item by directory, not converting the error to a decision NULL. Normal non-work finds that the only root rule in place is to continue; No change, Cwd, CLI Time, title, roofing, archive or unread. The old version of the determined empty attribution is not subject to bulk recalculation and is repaired through the existing mobile project operation.

```text
CLI fork / persistent recovery → parent-child relationship (summary / reconcile)
  → Host write transaction: first child row + same Host/workspace parent ownership + first determination bit
  → Submit → List broadcast → Display child rows in parent project
Duplicate Frame/Reconnect/Restart → Ownership Determined → Preserve User Organization Operations
Desktop continuous / mobile replayable → first admission rule for the same host
```

Receiving and Inspection TSL41: A, B share a directory, parent session is A; Real fork immediately assert subline project_id=A, only A DOM Containers appear, not in B or uncategorized area. To remove and repeat the assertion once it has been restarted; Manually move to B before synchronizing/recovering cannot be pulled back to A. Fathers ' sessions are not classified, first reconciliations follow real-time summaries, fathers ' lines are missing/identity isolated, and the same business rules are repeated for the first time. Tests to preserve evidence of persistent attribution and project packagings cannot only assert that a task line exists under a workspace with a record or a full page.

The only lasting source of project attribution with roots remains the app library of Host. Host Project Services provides a unified directory resolution logic for creation, visible restoration and re-entry of the V4 cold; CLI Accepts only directory lists, does not read app library, does not understand project_id, and does not add roots persistent copies of a normal task or directory sync protocol. A new version of Host. `[]`); Fields can be selected only to accommodate old calls, and the omission of parameters cannot mask the query failure.

- New normal task: Host uses the selected and validated item; Reinstatement of normal tasks: by mandate workspaceKey + taskId Query for a specific project_id, reread the current roots of the item. The cwd item cannot be guessed because the same real directory can belong to multiple items. The task attribution of a single reading and roots must come from the same database to read snapshots.
- `additionalDirectories = Project current roots Exclude after deduplication session fixed cwd`.(a) The exclusion is a session-bound catalogue, not the current main directory of the project; Changing the main directory or removing the original cwd from the item does not change the cwd of the historical task. Path Normalization and Reuse Platform Path Rules for Host.
- Uncategorized tasks are clearly used `[]`; Soft delete items remain attributed to roots, and historical tasks continue to be resumed with those roots. Three missing separate processes: the app library does not have a task line (TUI New, sessions-index Seed before arrival is considered uncategorized `[]`; Line exists but `project_id` Pointing to non-existent items — visible reporting of errors; The app library reads failed visible error reporting. Error reporting must eject to UI (fault hint + retry) and not be considered `[]` Nor should instances of incomplete operations be allowed to fail silently.
- Time jobs, idle tasks, and Bots follow the configuration of H1: Host to provide cwd and additional directories from when this capability is created, and do not retake current roots of the project when it is restored. Leaves attribution to the same transaction for the generation of a new session `tasks.execution_directories` Unremovable TEXT JSON); Normal session is NULL, still parses from the current item roots. The snapshot is an initialised configuration for the generation of the session, the only writer is Host to create a reservation; Delete the schedule/Bot definition or retry presets that cannot be removed/overrided, and manually open the three recovery portals of the historical mission to read it. It is not a synchronized copy of a normal item roots. The definition of binding within the session follows the existing session and does not change the working session to a permanent frozen directory.
- CLI Use the input list only when creating or really rebuilding an instance of a session run as a fixed initializing parameter for this operation. The normal subscription, resubscription, reconnection of mobile phones and retrofitting of a directory are not updated when run examples already exist; The effect of the project editing or the movement of tasks will be effective at the next reconstruction. Multiple Subscriptions and Resume Same Sessions to Revert Existing Gateway READY / cold-resume single-flight; This time you return to a definitive list of directories, and subsequent subscriptions do not merge or overwhelm it.
- Remote missions are deciphered by a remote-end Host that has data on the project ' s organization and transmits the physical path to the remote-end; workspaceIdentity, remoteSessionId And credible. clientMode Continue to pass along the existing attachment link. Desktop maintenance desktop-continuousKeep your cell phone on. web-remote-replayable, and share the example of the run of the previous session.

```text
Host app library: task ownership + project current roots (the only configuration source)
                         |
                Host uniformly parses the directory list
                         |
          +--------------+-------------------+
          |              |                   |
       create explicit resume V4 subscribe
          |              |                   |
          +--------------+-------------------+
                         |
               Does the CLI already have a running instance?
                 /                 \
               No Yes
               |                    |
      Initialize once with a directory list Reuse existing instances and directory ranges
               |
       The directory range is fixed during this run.
```

Realize landing point: in Host `subscribeConversationV4` Call the same directory to interpret logic before sending the request; But it's already in place. `resumeThoughtLevel` , but the directory query cannot be swallowed silently. Synchronize Update `packages/shared/src/pixcode-protocol/index.ts` It's... create/resume schema and `packages/shared/src/pixcode-protocol-v4/transport.ts` It's a subscribe schema; Will `additionalDirectories` Through Gateway Bang `ColdSessionResumeCoordinator` → `resumePersistedSession` → `activateSessionForResume`, hand over to the power and environment prompt consumption point before the running example is built. Host injects the resolution capability through a service interface, Renderer is not responsible for the folder list.

Implementation Supplement (2026-09-10): Current rowsRange / search may also trigger cold recovery before subscribbe. This path is reused. `session/requestRuntimePreferences` It's... runtime-materialization Request from Host Parsing Interface `additionalDirectories`; Do not create another directory cache or sync protocol. Visible create/resume/subscribe , which is still used only for the initialization of new examples; Host query failed to initialize. The reverse request has been made by READY single-flight Overwrite, so that only one directory snapshot is read when searching for a competition with a subscription.

The sub-session recovery supplement (2026-10-22): CLI Unity from Enduring `sessionKind / parentSessionId` Parsing `directorySessionId`, along the four types of auxiliary parent chain to the nearest independent mission; Inheritance is stopped. Checks the workspace identity and cwd layer by layer, rejecting missing, deleted, ringed or crossing the workspace parent chain. History child is allowed only to prove affiliation with a persistent parent chain with cwd if it lacks information. Query does not activate father runtime, does not return two libraries.

Host existing runtime/capabilities Statement in request `hostCapabilities.sessionDirectorySource`; CLI It's only visible when the same name is confirmed. session/list Metadata runtime-materialization Returning to carry `directorySessionId`. Old Host does not receive new fields; Old CLI Still following the existing meta-data parent-to-peer search, complete cold recovery requires both sides to support this capability. Follow the consultations CLI Connections are rebuilt, and no copy of the item or directory is saved.

```text
CLI persistence parent chain → directorySessionId ─┬─ session/list → Host subscription / explicit recovery
                                    └─ Cold recovery reverse request → Host local/external settings response
                                                         ↓
                                             Verify and read the directory in the same project warehouse
                                                         ↓
                                             Initialize the original child, the target ID remains unchanged
```

The cold recovery reverse request must be self-indeed: CLI Waiting for Host to return the package, while Host re-issues session/list It'll be after the current request, creating a cycle of waiting. Host returns to its own project warehouse; Do not add sidewalks to the simultaneous protocol, retry timers, child main task line or directory cache. The new independent task still uses its own pre-encumbered ID and the automated fixed catalogue contract remains unchanged. I'll see you at the check-in and check-out. SAT30: Reopen the child after the true process exits, check the body, original ID, master list segregation and two delivery modes.

#### 4.3.2 Recover local multiple directories for acceptance and acceptance

(a) A remote project fixed single directory, the following table relating to the additional directory/replacements of roots only for local use; Remote creation and cold recovery require empty additional directories, and it is prohibited to verify remote recovery with modified project directories.

| scene                                                                                                                                         | Projected                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projects have master directory A, additional directory B; Restart after creation of task CLI, open history jobs only through V4 subscriptions | cwd is still A, B skills, subagent is consistent with the scope of the tool catalogue and the visible resume; Could not close temporary folder:%s         |
| Running to reset the item attachment directory B to C, retract the page or disconnect the cell phone                                          | The current example is still B; Run instance reconstruction before using C                                                                                |
| Change the main directory of the project from A to B, and restore the historical task of binding A                                            | cwd is still A, B as an additional directory; Could not close temporary folder:%s                                                                         |
| Both items include A, with B and C, respectively; Both missions cwd are A                                                                     | Each of the directories is taken according to a specific project_id; The same. CLI The different sessions in the process do not match the directory range |
| Desktop and cell phone subscriptions to the same cold session                                                                                 | Initialize only one run example, two subscriptions share the range of this directory, each preserves its full scope                                       |
| Uncategorized tasks, historical tasks with soft deleted items, project queries failed                                                         | Use empty additional directories, keep items roots, visible errors; We can't merge these three situations into a blank directory.                         |
| Restore existing time, idle task or Bot after changing items roots                                                                            | Continue to use cwd and add-on directories that are solidified when this capability is created                                                            |

Agreement and CLI Single-scale coverage parameters cross-cutting, catalogue consumption and co-recovery; Host's single-scale coverage is attributed to the resolution, path weighting and failure branch. E2E Cover desktop and mobile phones, local and remote creation and cold recovery portals and verify that the additional directory will not change AGENTS.md / settings / MCP /Hooks' binding cataloguing rules. All remote fixed units; The old remote capability is still downgraded to G1 without displaying a multi-catalogue operation; These are acceptances pending in the implementation phase.

## 5. Data models

### 5.1 App Library `tasks-index.sqlite`(plus only, V1)

```sql
CREATE TABLE IF NOT EXISTS schema_migration (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, app_version TEXT, applied_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hosts (
  host_id TEXT PRIMARY KEY, -- 'local' | remote authority (identity removes the path part)
  kind TEXT NOT NULL,                  -- local|ssh|wsl|docker|server
  target_json TEXT, -- RemoteTargetSnapshot (credentials still in credentials.json)
  position INTEGER NOT NULL DEFAULT 0, last_connection_status TEXT, last_connection_error TEXT, last_opened_at INTEGER);
CREATE TABLE IF NOT EXISTS projects (
  project_id TEXT PRIMARY KEY, host_id TEXT NOT NULL REFERENCES hosts(host_id),
  name TEXT NOT NULL, name_overridden INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, pinned_at INTEGER,
  deleted INTEGER NOT NULL DEFAULT 0, deleted_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS project_roots (
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  root_path TEXT NOT NULL, position INTEGER NOT NULL, is_primary INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, root_path));
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_host_name ON projects(host_id, name) WHERE deleted = 0;
-- tasks: ensureColumn append, all can be empty
ALTER TABLE tasks ADD COLUMN host_id TEXT; -- deduced from workspace_key, NULL = old version written
ALTER TABLE tasks ADD COLUMN root_path TEXT;          -- = workspace_path
ALTER TABLE tasks ADD COLUMN project_id TEXT; -- nullable; soft deleted projects remain
ALTER TABLE tasks ADD COLUMN sort_order INTEGER; -- reserved (no manual sorting will be done this time)
ALTER TABLE tasks ADD COLUMN cli_title TEXT; -- Mirror column; old column title/title_overridden/updated_at/task_status Continue to write according to the old semantics
ALTER TABLE tasks ADD COLUMN handoff_pending INTEGER NOT NULL DEFAULT 0; -- Bit flags: 1=Delete intent pending handoff 2=Manual title pending handoff 4=CLI does not have this session (orphan) 8=Null ownership has been determined
ALTER TABLE tasks ADD COLUMN cli_title_source TEXT;
ALTER TABLE tasks ADD COLUMN cli_created_at INTEGER;
ALTER TABLE tasks ADD COLUMN cli_updated_at INTEGER;
ALTER TABLE tasks ADD COLUMN cli_last_outcome TEXT;
ALTER TABLE tasks ADD COLUMN cli_deleted INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_host_task ON tasks(host_id, task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id, archived, cli_updated_at DESC) WHERE deleted = 0;
```

The relation of the mirror column to the old column: Host organizational state (in%2)`pinned/archived/unread/title_overridden/deleted` Intent)** is the original column**, not a copy. CLI Fact: Code read-only `cli_*` Old Column `title`(non override time)`updated_at`,`task_status` For the V1 version only, double-written by syncer. Show rules: Title = `title_overridden ? title : cli_title`; Hide = `deleted OR cli_deleted`; Sort = `cli_updated_at`. additions / off_peak_tasks `project_id`,`host_id`.

Remove whole acceptor on run-time `TaskMeta` It's a universal and durable portal. Resume snapshots only to update models, targets, error details and search body; Title, time, existence and outcome must precede CLI reconcile ingestion. A draft that does not have a lasting fact returns only a temporary display value and does not insert a list. Claude Import must create real first CLI (a) Session, re-ingestion via the same de facto entry; Backup JSON Do not assume the duty of indexing or resuscitation to delete a session. Visible import again to create new CLI Session id, not external Hash to overwrite existing or deleted sessions; The old certainty ID is used only for reading and repair of existing backups. Re-test the old facts column with the re-tester. `meta_json`, verify that all lists are sorted, searched and displayed in mirrors only.

Old `session/create` Also share belonging preset with V4 creation: Host generates session ID before a wild request and saves atom project_id (if not specified) NULL); CLI Accepts distribution IDs that do not yet exist, and flatly refuses to overwrite memory, durable or identical IDs that are being created. Only short-term ID occupancy is retained during creation, and is released if failure occurs; It does not receive user input and does not constitute a second command queue. The V4 results are still saved by CommonInbox. The old native created additional directory is parsed by the Host attribution, and fixed configurations such as time/time are passed along visible parameters.

### 5.2 CLI Library `db.sqlite`(New migration 0020)

`0019_dwf_journal` It's already in the history version, this time. `0020_session_soft_delete_outcome` No history. SQL With checksum.

```sql
ALTER TABLE session ADD COLUMN time_deleted INTEGER; -- soft deletion
ALTER TABLE session ADD COLUMN last_outcome TEXT; -- completed|error|interrupted, write at the end of turn
-- time_archived reserved column, code mark @deprecated, no longer read and write
```

`listSessions` / sessions-index Increased cold seeds `time_deleted is null` Filtering;`SessionSummary` Add Optional `lastOutcome`, cold feed case by `last_outcome` Superintend (%1)NULL Back up. completedSuccess).v4 `deleteSession` Renumber to read `time_deleted` and closeSession Let's go. `session.removed`.

Add Requesting Command `sessionsIndex/reconcile { workspaceId, sessionIds[] }` Every id returns `{ exists, deleted, title, titleSource, updatedAt, lastOutcome }`(Soft delete line). Use: A line reconciliation for "locally unmarked but snapshot absent" after Host subscribes to snapshot, and back-reading after handover. The absence of snapshot itself never leads to app deletions.

### 5.3 Remote Project Entry and Cache

Save access and base information caches separately in this app library to avoid using them as remotes `projects` / `project_roots` The second can be edited. Connection parameters continue to be stored in `hosts.target_json` The evidence still follows existing evidence storage.

```sql
CREATE TABLE IF NOT EXISTS remote_project_entries (
  entry_id TEXT PRIMARY KEY, -- local entry identity, remove offline and click on it to locate
  host_id TEXT NOT NULL REFERENCES hosts(host_id) ON DELETE CASCADE,
  remote_project_id TEXT, -- remote project ID; the old workspace can be empty when it is to be parsed
  cached_name TEXT NOT NULL,
  cached_roots_json TEXT NOT NULL DEFAULT '[]', -- Recently read roots / sequence / main directory
  legacy_workspace_json TEXT, -- retain the original workspace path and identity during the first migration
  last_synced_at INTEGER,
  UNIQUE (host_id, remote_project_id));
```

The old remote workspace, which was first migrated, can save access and original identifications when they have not yet been connected; When the connection is successful, only the existing entry will be able to parse the remote project ID and update the cache, using the single root display of G1 at the old remote end. The portal is only added from the first migration, the user explicitly added or the online creation of the project; Normal refreshing does not have permission to create an entry. Remove entry to delete this line and its cache, and not after restarting. setting.json , or the remote list is rebuilt. The table does not save remote session index, task content or remote deletion intent to be performed.

Project services by prominence on base attachment `hostId` Route. The current Host request enters its own warehouse; Other Host only obtains online project service agents from the existing connection manager, which directly fails to leave the hangar. Read remote tree and register by existing source workspace information canonical/stable Map. The cell phone is also used for the base attachment route, and no application is made for a ban. source-settings Attachment, do not create a new runtime.

Workspace attachment also forwards remote project services, and the entry directory is always read from Contractor base attachment. New services are not added to the old v1 required channel collection to avoid the failure of the old Server to connect to the missing channel; Shake hands to choose. `capabilities.virtualProjects` A clear statement of new capabilities, defaulting on behalf of the old version of the root, cannot be based solely on the client-generated proxy. Create a new, independent cwd at a remote global level, with an already-arbitrary logical session bound to workspace not to re-link to a new cwd; Repeats the same physical connection and creates a new logical attachment.

The project tree contains a remote task that has not been opened tab. The list commands are reused by Windows Contractors mutateTask Route: Stable Source + workspaceIdentity Positioning existing online physical connections, first reading the taskline authentication address of the owner and then executing the same task service; Rename also forwards to original CLI Command. Query and pin/archive/read Do not create logical workspace, switch tab or start the list Agent. Create/reuse workspace attachment when opening a session, mobile phone still leaves shared-host replayable switcher; Unable to forge unopen tab list command remoteSessionId. Direct refusals without matching offline or identity are never made.

We're running the gate. `remote-projects` Service contracts: `readDirectory / saveHost / removeHost / addEntry / refreshEntry / removeEntry`. Project services only deal with authoritative items for the hold house Host, and entry services do not receive task indexing or remote writing. Add an entry to generate a new entry ID; Cache refreshing must carry the entry IDs and lastSyncedAt, SQL Only UPDATE And make a comparative exchange. When the entry is removed, the late response no longer has a writing target; The active addition of the same project ID after removal will create a new entry ID, which the old response still cannot overwrite. Host deletes the same SQLite service as the entry to which it belongs. Save new connections and confirm different source identities not rejected by the existing host number; The same host 's update, address identity consolidation, and validation of the membership maintenance contract. Connection running state continues to be attributed to the existing connection manager, which continues to be attributed to the certificate service and cannot be stored in target JSON.

```text
Explicitly add → local entry line (new entry ID) → initiate remote read
                                      │
Remove entry ────────────────── DELETE │
                                      ↓
Late read → UPDATE WHERE entry_id AND last_synced_at → 0 rows, no rebuild
```

Connecting an admission to review cancellations to the current owner after each awaiting time: Neither can online connection reuse return an old object that has been disconnected after a member has submitted a waiting file. Creates a new transport to be used by current connect for exclusive use before posting online; The cataloguing, identification or submission of any failure by the member releases the unpublished connection through the same clearance path. (a) Not releasing the link close cannot trigger another recovery logic for online connection; It was closed before it was released and refused.

Automation and free time `project_id / host_id / additional_directories` Solidises when creating the submission. Form selects items to be submitted only to the item ID, Host interprets cwd and add-on directories with the project service; Invalid or deleted items must fail before they can be numbered/dedefined. Resumes the saved configuration while scheduling, retrying and idle, without resetting the current roots of the item; The roots editing after the item does not modify these definitions. The semantics of the binding task within the session continue to be kept and the binding will not be converted to a new session with the directory option. Tie the tab and the newly selected items to be submitted simultaneously. Sending attached directories (with clear empty arrays) to carry host stored attachments, leaving only the validity of the item in question and the same as host, and no longer rejecting the existing definition with current roots or soft drop-outs; Normal New Still Verifyes Current Roots and Undeleted Items. CLI Only accept directories, not the item IDs.

## 6. UI Elements of Conduct

### Selecting draft items after creation (2026-10-16)

The sidebar "New Items" shares with the upper left-hand menu of the draft projects the creation of completed actions: once the project has been successfully saved (and this machine entrance has to be registered at the far end) and the directory has been updated, the new item is automatically selected if the chat is still the same draft at the time of launch. Continue Root/Host Navigator, keeping the main text of the current draft, the rich text and the intention of the grouping, without sending messages. The normal manual selection items are still in draft form by working area. Sessions, creation failure, cancellation, addition of existing items and editing items do not trigger this action.

```text
ProjectEditor Save → ProjectCreation Register and Refresh → Verify original tab / workspace / draft generation
                                               ├─ Same Draft → Read Editor Snapshot → Root Prepare New Project → Restore Text and Attachments
                                               └─ Switched or sent → Only the creation results are kept
```

Projects and catalogues remain host; The intention of the organization is still in the session store, the text in the body is in the current upload, and the annexes are in the current upload. Quick-action orders for sexual intercourse only in the renderer memory; Write draft objectives in text, and use original annex File/Paths are re-prepared for target, no old session upload references are used, and no attachments are added to the board. Root Reconstructed using the same hand-over order; The annex is handed over only once for the same generation of draft targets. The source draft remains as it is when the preparation fails. The late result of saving or refreshing a workspace, choosing a session or rebuilding a draft cannot be switched to the current workspace. Desktop and cell phones are reused to complete the same action and each follows a continuous/ replayable navigation. Receiving and Inspection PCD01–03 Cover local/remote completion, two portals, draft failure and failure isolation.

Implementation of clean-up: new project tree replacement for old WorkspaceSidebaritem, SortableWorkspaceSidebar, old Timeline/Pinned/Archived Division and useWorkspaceTaskLists; Quote audit confirmation that no production call was made and delete, without retaining parallel tasklist aggregation and workspace/group Sorts the status. The shared taskline display, workbech drag, search and Header still use their original public capabilities. The article-by-article reference to stabilization continues to be used again taskListItemStabilization The same snapshot does not rebuild the whole tree, and the project is attributed or actually changed before the corresponding line is updated; Host + Project ID, workspaceKey + task ID as an identity.

Old workspace store draftSessionId / setDraftSessionId No production writing, delete with the old session management path. Preheat session held only by V4 pane; Change in project, skills or plugin workspaceIdentity The failed version of the quarantine notified pane to recover and rebuild. Configure UIs not directly close draft session without copying running state IDs to global store; The side panel will only press the official panel activeTaskId Attribution, drafts processed in the existing symmetrical sense of attribution.

- Sidebar: Top global top (session + top item) > "Project" (right-click menu of title: by time / by item) < Task >. Timelines are maintained, currently hidden to switch entrances.
- New Item Wizard: Type (local/ remote) Queued Connection Remotely Select Multi-Select Folder (optional) Query Name (default first root/ "new item") Quest Directory (default first).
- Edit bullet windows: name, roots add, delete, and set the main (mainly automatically deleted and added first). The project operations menu uses non-modular navigation and only edits the bullet windows with a model pointer/focus limit; The menu exits the animation that has not yet been closed and the bullet window is quickly saved. The page interaction must also be restored and the body style cannot be manually changed or unlocked with timeout.
- Drag: session Other items (same host can only be dropped); Only local targets are missing the root time window "Add Folder to the Item" and remote target directory does not match the direct rejection; (c) Mission area session project (ibid., use of the true binding catalogue of the session to allow for the cwd outside the default directory); Sorts the project nodes.
- Delete items: E1 soft delete for local and online remote authoritative projects; Timeline still shows its session; New roots set of exactly the same (host) item when the bullet window "Recovers the deleted item P(N) session, whether" is restored, i.e. undelete; The sidebar does not provide for thorough deletion. 2026-10-24 Start Set Quantities to Remove Checkable 'and Delete PixCode Data, only to completely delete sessions, session files, document check points and memories from this project (see `2026-10-24-project-management.md`"Delete data completely."
- Remote project nodes: Cache and offline / error states, not spread, not name change, edit roots or main directories when offline or connection fails; Project operations allow only " delete ", meaning to remove access and caches from the machine, and to keep remote items and sessions. Connecting levels can still be reconnected or deleted; Reconnect does not automatically restore the removed project entry.
- Composer: @file cross roots plus root suffix; Skill / subagent qualifiedName;# Reference to clustering by item.
- Sets the page agent configuration management: drops down = all roots to repave; Looks trust press a real directory.
- Time / Free time / Bots: Select items; Solidises cwd = main directory, additional directory = the rest of roots when created. The form is presented from the project service and is not related to the open directory tab; Multiple projects with cwd are selected independently by the item ID. Empty roots items can be selected directly, only the default directory created by Host at the time of submission, and the model list previews the host service. Edit existing definition to keep it as it is cwd/Directory snapshot.

#### 6.0.1 Bot Project binding to old state

Bot's multi-project authorization follows the existing one. `allowedWorkspaces` Fields and `/workspace` command, but a new version of the candidate ID is for the Host + item and no longer for the cwd. Common candidate project catalogue reading compacts: current owner projects, and online remote items that remain on-site; Never. tab/history Construction project, no start-up for the count. Agent. The same cwd projects are presented separately; If a directory/name is entered in a different way, select the specified item.

Bot subject is the only lasting source of binding for the Bot. Call the Host when first creating contact (including first lasting of program offset), or when the user explicitly switches items `prepareSession`, Save projectId, hostId, cwd, workspaceIdentity and additionalDirectories. After that `/new`, status reading, model preview, and restart all keep this snapshot without rewriting cwd by the latest roots. The new generation task is sending this snapshot to the existing job creation preset. The restoration of an existing task continues to be based on its own Host set-up.

Bot Repo reads and updates individual contacts within the same file lock, commands, protocol cursor and deletes go through the entry and do not allow the entire old state read out of the service layer to overwrite other Bots. First binding by the current context in Repo CAS (a) Basis; Command to update the writer to keep independence Telegram/We're gonna need some credit. The file address is fixed when the Repo instance is created, and the walk does not reinterpret the environment path.

History context is only missing hostId Time and again: retain the original cwd, complete the only identified identity/item attribution, additionalDirectories Yes. `[]`. Multiple cwd items do not guess attribution, save clear NULL; Processed NULL No additional items were automatically added to the list. The old path authorization is converted to the project ID only when you are running for the only candidate, and does not extend the permission. The late click on the menu selection must again verify the current authorization, entry member and project existence, and cannot directly execute the old menu object.

`/task` Candidates are read from their host tree, which contains only the current fixed cwd/identity and clarity projectId (a) The mandate; This check cannot be mixed with other items of cwd, nor can task ID or the old menu be bypassed. Toggle existing tasks only activeTaskId, does not overwrite Bot 's selection of ID or the execution directory snapshot.

```text
Project/entry owner → Read candidate (check members and entries before and after)
Explicit selection → prepareSession → Bot Repo solidification execution binding → existing task creation reservation
roots editing ──────────────────╳ Do not change Bot context
Desktop continuous / mobile phone replayable → original owner, CommandInbox and recovery link
```

- Auto-archiving: setting the page switch and the number of days to be kept; Scanner Purely presses in a single writing transaction CLI Final active time mirror screening, modified only to arcchived; Excludes only top-to-top and non-finally observed conversations (2026-09-15 no result and unread) and does not start for query CLI, and do not perpetuate real-time case. The trigger point is the Host Time Scanner (starting the first round + every 5 minutes + setting changes) and neither the project tree query nor the clicking task is triggered; (a) A catalogue of all items roots bound to the mission area session; The archiving follows the entry of the time line into the archiving, without prejudice to the attribution of the project.

#### 6.0.2 Post-dependent injections executed at a remote end of Bot

Boot Remote Execute Direct Use Window Online in Host URL Registry service, no longer searching for workspace session, creating Bot logical session or forwarding to the second runtime Message Port. `/reconnect` Only call saved host connectHost; The request failed to delete the member, without reading the old settings resuscitation connection. Server owns Bot using the host local service.

Bot canonical entry via the reserved entry legacyWorkspace Parsing holder host, save only at first contact hostId; Follow-up to save hostId Route, remove unrewritten entry bound. cwd/identity. Stable Server idity and Visibility hostId Rejected when inconsistent. Check both before and after attachment of items host membershipId & id, remove and add unacceptable old prepareSession Results.

Remote directory reuse source workspacelias; Connect objects physically and during the waiting period membershipId Validation, late result denied. Configure candidates, project attribution and CLI The content is still determined by the current owner, and the project is left without a copy of the project, TaskMeta or connection status. Dynamic event maintenance for Bot `bot-channel-continuous`: Connection replacement only live subscriptions, no cell phones snapshot/replay; Command follows the original task service / own case / ComandInbox.

Bot Router can have a copy of his own consumer's subscription handle, the source connection notification drives resubscription and discards lateness after closing; No timer can be used to rotate the connection or create the second accepted queue. App runtime offers are read from existing settings, only the permanently bound Bot online targets participate in active synchronization.

```text
Bot context fixed address → Host router → existing Source/URL services → same CLI owner
Explicit /reconnect → retained host connectHost
Source connection replacement → replace Bot live subscription (no replay)
desktop continuous / mobile replayable → respective original attachments, not affected by Bot route replacement
```

#### 6.0.3 The new catalogue of mobile phone projects shared-host admission

Home home with desktop sidebar mounted on the same ProjectSidebar, reading line collections from the same base agreement; Removes the list cache of workspace groups, title/state extrapolation and duplicates that are reserved for mobile phones. Cell phone, shell, just responsible. home/chat, the browser back and the sidebar bomb layer, without a copy of the item/task. The open event for ProjectSidebar entered chat after success; The new draft is presented below. View/sort to share the sidebar control, and do not continue to read the outgoing mobile phone workspace group preference.

home-only(Initial target workspace not built, Bridge, Root no. projectService) There is no base agreement and there is no project contract. At this time, the project/mission area of ProjectSidebar will be changed to display relay layer `listWorkspaces` List of returned desktop window workspaces, cell phones and wide screen sharing; Project tree reading failures are not displayed here. list fact from desktop only: request once when mounted, then only use `workspace-list-updated` Send, no questions. If a request is sent, the late old response is discarded if the request is sent or a new request is received. Each row shows the name of the workspace and the state of connection:

- Buildable Bridge (local, or remote and taped) workspaceIdentity + remoteSessionId: Click by `switchWorkspace` Opens the working area Bridge Root, drops on the front page and does not automatically enter the chat.
- Cannot create Bridge: Show "unconnected. Connected" (Yes) `lastConnectionError` , click by `reconnectWorkspace` Handing over to the desktop has been reconnected; After success, rerequest the list, and the rows become open, without automatic switching.
- Desktop Report `reconnecting` or this page requests in progress: lines are disabled and links are shown. Requesting to fail to use a tooltip, the list keeps the desktop up-to-date fact.

```text
home-only Root (no projectService)
  ProjectSidebar → listWorkspaces ─┐   desktop workspace-list-updated ─┐
                                    └→ Workspace row (late response discarded) ←─────────┘
  Can bridge line → switchWorkspace → bridge Root (Home page)
  Disconnect line → reconnectWorkspace → desktop reconnect owner → list brings back remoteSessionId → bridge line
```

Cellular Sends Project/host Intent by Window Host ProjectService.prepareSession Parsing directories. The cell phone does not call first and then repeats the preparation through the main. main only forwards the dissensitized workspace return with Host, without reading the project/task library. Each user of a global task creates a new assigned directory, and a retest of the same navigation request cannot be created again. Share for the first time when multiple Navigatingjoin is the same directory Provider Configure the synchronized barrier; The scope replaces the old Bridge idity immediately. The scope created by the cell phone was subsequently used by the desktop feature and was still waiting for the connection to be recorded successfully.

Remote admission can only be reconnected to the current online physical source connection, creating or reused the logical scope in the window Registry; We can't create new ones in secret. SSH/WSL/Docker/URL Transport, Independent Host or Agent. Pre- and post-preparation to verify the retention of host membershipId Connect to physics owner, authenticate again after creating a scope, remove/replace late results reject. Offline maintains the current Bridge and drafts, with a visible reconnection executed along the original entrance.

It's a scope. remoteSessionId, workspaceIdentity Must match cwd with Host description. New scope still exists shared-host attachWorkspaceHost To be credible. web-remote-replayable Creates independent subscriptions; The original link to the desktop remains unchanged. Root replaces with project drafts, providers and initial inputs, first initializing the drafts and then allowing prewarm; The old Root does not write to the state of the new Root after a stepback.

Failure to submit project attribution as part of the main text/model as part of the browser draft: in existing V4 Composer workspaceKey + `__draft__` Save Optional in scope projectId(null is visible and not categorized). Normal text/model saving does not remove attribution, visible new overwrites it, and when the task is created successfully, cleans up with the original draft program. Replayable Root Rebuild & Page Reload Reads attributed to the same draft, visible initialTaskDraft Priority, already. initialTaskId Do not read drafts; The new draft is still in the original workspace syntax. No additions. main/relay . A copy of the status of the item or acceded input queue.

```text
mobile draft edit -> existing browser composer scope (workspaceKey, __draft__)
bridge recovery / reload -> Root restores projectId before prewarm
first submit -> Host validates project -> CLI accepts -> existing draft promotion
```

Opens both tasks in the project tree and uses this admission: client only submits taskId, workspaceKey with belong hostId Host confirms from the authoritative mission tree that the address exists. resolveSessionDirectories; No callable prepareSession Or assign a new directory to a historical task. (b) Check the retention of Host and online physics downer at a remote end before confirming the project entry that is kept on this machine; Open an unclassified task only requests that the Host member is still in existence. All late results are the same. membership/entry/physical Check the owner. Bridge. workspaceKey Still the original execution directory identity, not the project ID.

```text
mobile project intent -> main request routing -> Window Host ProjectService
                                                     | prepare cwd
                                             online Source lease check
                                                     | Registry logical scope
mobile replayable <- existing shared-host bridge <- trusted descriptor
```

#### 6.0.4 Read-only boundary of candidates for the Composer project

The old empty name scratch workspace and Root App Shell created a backlink. New Directory Harmonized by Selected Virtual Items prepareSession Or the global task assignment portal is responsible for not retaining the second set of creation actions without actual UI consumers.

`#` From current actual Host ProjectService.readTree Read candidate containing undeleted jobs without opening tab directory, press `(hostId, projectId)` Grouping; Empty attribution shows localized mission area titles, and soft-deleted existing tasks under containers are still shown by project name. Reads only the host of the current attachment and prohibits the selection of a session ID that is not readable to connect to another Host or from other Host Aggregation. Up to 20 entries per group independently searched, sorted from CLI Activity time mirror. `@` Can not open message workspaceKey, however, the line collection was changed to the same authoritative project tree. The project event refreshed the read-only query. owner/Could not close temporary folder:%s

`@` The file covers cwd binding with the rest of the roots of the item. \_Other Organiser resolveSessionDirectories, the draft is selected projectId It's... readProjects; The current cwd is the only draft that is not classified. Read candidate cannot be called prepareSession, cannot create directory or Agent. The old job to remove root still retains its own cwd. File Finds with Current Host fileService Execute, real absolute path as weightless key; Keep original relativePath, the current cwd canonical link continues the relative path, and the rest of the root uses the absolute path to avoid pointing the relative path to the wrong file. The right side of the candidate displays the root name, which displays information only and does not participate in the identity or the execution path.

```text
composer # -> current Host ProjectService.readTree -> project groups
composer @ -> task directories / selected project roots -> same Host fileService
                identity + request owner changed -> discard old response
desktop continuous / mobile replayable -> original attachment, no new runtime
```

### 6.1 Attribution and initial return to the mission area

Re-use item selection for scheduled/ idle hours readProjects, read only directories and items, and do not load candidates for displays or trigger automatic archiving. Here, replace the original "opened local workspace" with "all undeleted local virtual projects" and retain the existing product spec local scope, created directory fixes and old remote task management capability; Open-ended and new works require independent and clear decisions.

| scene                                                                                                                        | Projected                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New global task                                                                                                              | Yes. `~/.pixcode/workspace/<unique directory>` It's created. `project_id = NULL`, showing in mission area                                                |
| First discovered history outside the default directory session, binding directory matches the only undeleted item under host | Under this item, cwd remains unchanged                                                                                                                   |
| First discovered history outside the default directory session, binding directory to match multiple undeleted items          | Unclassified, shown in the mission area; No main directory preferences, no new items                                                                     |
| First discovered history outside the default directory session, binding directory does not match any undeleted items         | Unclassified, showing no new projects in the mission area                                                                                                |
| Match only deleted items or other host items with directories                                                                | Do not act as a valid match, keep uncategorized, do not restore deleted items, do not spread host to                                                     |
| Uncategorized session completed first determination (bit 8), followed by new items with cwd, start-up or reconciliation      | Still in the mission area and not automatically classified as the only match to the catalogue                                                            |
| Empty attribution in time line session drags into the same host item, target missing the directory                           | (a) The bullet window is confirmed to be included in the true binder catalogue; Move after confirmation and reject without the directory or attribution. |
| Empty attributed session satisfied F12 Autoarchy Conditions                                                                  | The same triggers automatic filing, without missing items due to non-attribution                                                                         |
| Delete local or online remote authoritative items                                                                            | Save Session `project_id` Timelines remain visible and are not transferred to the mission area                                                           |

The above scenes are consistent with the desktop and mobile web remote control; Use the same host limit and workspaceIdentity Segregation, without changing the desktop continuous border with mobile phone restoration.

### 6.2 Acceptance and inspection of remote offline project entrances

Remote Server `host_id` Use a credible start-up portal to inject a stable source Server identity. Cooney. `workspace_key` I can still keep the old SSH/WSL Canonical key, converted from existing identity apper; You can't deduce from these historical connections that there are different physical features, or change cwd, CLI Configure Hash or canonical key. Server Core is creating servicees / open RPC Finish your own app library migration before you finish.

| scene                                                                                    | Projected                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Failed to add remote project breakup or connection                                       | Basic information on this machine is still available; Unable to expand, change or edit roots/ main directory, the project operation allows only the deletion of this machine entrance               |
| Restart application after offline deleting remote items and re-incorporate with a host   | The in-house entrance and cache have been removed and the project does not return automatically; Remote items, roots, session attribution and content remain unchanged, no sync to delete operation |
| Requests for updates were sent, the project entrance was deleted and a response received | The late response is not to rebuild the entrance or the cache. setting.json Do not rewrite removed remote entries                                                                                   |
| host return removed items or add other items at a remote end while reconnecting          | (a) Only the portals that are reserved for this machine are refreshed; The full list does not automatically add items                                                                               |
| The user has volunteered to re-add the same remote item                                  | (b) Restore the in-house entrance and read the latest information and access the original session; No new remote project, no trigger for E1a undelete                                               |
| Delete an item entry with host, or delete the host                                       | The former retains connections and other project portals; The latter only removes its own connection and access, neither of which deletes remote data                                               |
| Connection interrupted while deleting remote items online, failed to confirm success     | Not confirmed or failed in the visible report, not secretly replaced with the deletion of the aircraft ' s entrance, without creating a remote image of the success                                 |

Desktop windows and mobile phones remotely use the same access data source and are read and written by the already available Host service; Cell phones do not maintain an additional editable list of entrances. Complementary service & desktop / cell phone for implementation phase E2E, confirm that the removal of the in-house entry will not modify the remote organizational state or the session's running status.

## 7. Migration (starting door-bargaining, re-use of the same migration)

Share migration module through `@pixcode/shared/sqlite-migrations` Export; CLI/desktop The build subpath map of an angent must be derived from a shared package of reports without maintaining the second manual subpath list. The actual bookle build and import is a migration delivery validation, which cannot only check the TypeScript source code.

2026-10-10 Consolidated with upstream observable start-up door: Host Worker prepares an app library before initialization of business services, then uses the same CLI Bookle 's storage ready entrance to prepare the session library. Worker must read the old settlings and pass them to the project for migration, and cannot book them before throwing the old project seeds away. It's used both ways. SQL, checksum, watch backup and Repo; Locks wait for a walk, release is successful, do not create a second set of sessions to migrate. Failed to enter the start error/retest process; Try again to complete the migration ID etc. skip the completed library without assuming that there are atomic matters between the two libraries. CLI Regularly open the database to still check migration, overwhelm the independent TUI Run with the far end. Two different names of 0004 and CLI (b) The relocation of both parties is retained and not covered by serial numbers; 0023_session_soft_delete_outcome identifies the 0020 identical content records of the development period that has been implemented.

### 7.1 Universal migration runner (shared, drawn from CLI Current Runner)

```text
migration definition
  { id, appVersion, up: SQL | fn, touchedTables: string[] } ← Explicitly declare the table to be written to

runner (backup is only for recovery after migration failure; untouched tables are the same data before and after migration, so table-level backup + untouched tables = complete state before upgrade)
  pending = Items in SQLITE_MIGRATIONS that are not recorded in schema_migration (unknown ids are ignored, errors are reported if the checksum does not match, and the existing semantics are used)
  tables  = ∪ pending[i].touchedTables
  1. Backup: ATTACH <backupDir>/<db>.sqlite AS b; CREATE TABLE b.<t> AS SELECT * FROM main.<t> for tables table by table; DETACH
     Space: required = the sum of the volumes of these tables; the current volume is insufficient → other mounted writable volumes → if both are insufficient, skip and mark skipped in backup.json
  2. BEGIN IMMEDIATE → execute up → INSERT schema_migration → COMMIT in sequence
  3. Failure ROLLBACK, backup retained; main bomb error (retry/open backup directory)

Backup metadata backup.json: column list, row number, content hash of each table (CLI library foreign key message/part/session_entry/session_target → session are all ON DELETE CASCADE, recovery must prevent cascading)

Recovery tool (for engineering, scripts/, manual DELETE is prohibited)
  Restore connection PRAGMA foreign_keys=OFF → BEGIN IMMEDIATE
  For each touched table: DELETE main.t; INSERT INTO main.t (<backup column list>) SELECT <same column> FROM b.t (leave the default for new columns when migrating)
  PRAGMA foreign_key_check must be empty; number of rows per table and hash must equal backup.json
  COMMIT; delete the corresponding schema_migration line; if any verification fails, ROLLBACK and keep the backup

Mechanical guarantee
  Each migration has a single test: content hash comparison of all tables before and after execution on the fixture library. Only touchedTables changes are allowed, otherwise it fails.
  schema.baseline.sql + CI diff: Only new tables/columns/indexes are allowed
```

This migration statement: CLI `0020_session_soft_delete_outcome` → `touchedTables: ["session"]`; app `0001_projects` → `touchedTables: ["tasks","task_groups","task_group_members","task_group_view_node_orders","task_group_workspace_bootstraps","automations","off_peak_tasks"]`(group tables read-only but incorporated back-up to restore the whole body).

### 7.2 Steps

2026-10-19 First upgrade order supplement: retain old upgrades at the control end of the migration from a project not yet implemented `lastWorkspaceSession` . The order of local/remote queues. Local Reuse `projects.position`, the remote entrance is saved empty. `initial_position`, only for the initial sorting of the sidebar; Do not write control end position to a remote item. Add a new independent migration, only the same migration was actually implemented `0005_projects` , the initial position is written now `0005_projects` Or old ID `0001_projects` The database is unfilled and does not change the old checksum. Only the remote entry with this migration mark is in place `legacy:<entryId>` Replaces the in situ sorting key when parsing to the real item ID; Follow the existing sorting algorithm and preference owner, and do not change the sorting identity across the board. First screen offline, connection complete, host identity binding, refreshing and manual drag-and-truck after upgrades are maintained; Failed to roll back again and start again without overwhelming the new sorting.

```text
A → Remote R → B → First Transaction Save 0/1/2 → Existing Sidebar Preferences for 3.15
                                      legacy:R → project:R (same sort slot)
```

VP28 Supplementary validation: Real cold start to move local/remote mix and offline refresh; SQLite and React return overwhelm Replace identity after connection, different path Host, manual sorting, old ledger not backfilling and migration, etc. Continue shared-host The directory and the same sorting logic, no change CLI♪ And the session belongs ♪continuous/replayable Or connect to schedule.

```text
M0 detection: tasks-index has no schema_migration or is missing '0001_projects' → enter migration; otherwise skip
M1 backup: Back up the two databases according to 7.1 table level → ~/.pixcode/backup/<ver>-<ts>/
M2 creates tables and adds columns (5.1, 5.3); the local remote project entry and the remote authoritative project are saved separately
M3 hosts: 'local' + remote authority resolved from tasks.workspace_key/setting.json remote entry
M4 tasks backfill: host_id, root_path (= workspace_path), cli_* Copy an initial value from the old column; the row of `deleted=1` is set with handoff_pending|=1, and the row of `title_overridden=1` is set with handoff_pending|=2 (the historical Host facts are to be handed over to CLI, see 7.4)
The M5 local and remote ends each only change the projects retained in the old lastWorkspaceSession workspace → single root project (name = directory name, name_overridden=0, primary = the root);
    The first position is assigned only in the original order of the Host project entries in the lastWorkspaceSession of setting.json (saved projects in the same directory without duplication and no session are also retained); conversation entries are not involved. Historical tasks, recentProjects, and Groups cannot expand the project collection; directories that have been removed, archived only, or deleted tasks do not rebuild projects based on history. Press F3 for an unowned task to retain the original cwd, title, time, archive/delete/top/unread status; the project will not be inferred from the task record when settings are missing or the list is empty. When the library owner is not local, press F8 to add remote exceptions: After the settings entry, in reverse order of the most recent activity time of the historical task, the roots that have not been deleted, are not `*/.pixcode/workspace/*`, are not conversation entries, and do not have projects in the same directory are built as single root projects; the ownership is still completed by the unique directory matching of M6a.
    position is only initialized during the first migration; when there is already a ledger, the conversion will not be rerun, the settings will not be rearranged, and the generated projects will not be automatically cleaned up. The user's editing and manual sorting after the upgrade will be retained. Remote entries are still imported according to the original Host/entry boundary, and the local arrangement is not written as the order of remote authoritative items; the default manual mode reads position, and the corresponding display rules are used when sorting by activity or top is explicitly selected.
    All tasks.project_id under it = the project; scheduled/idle time definitions match the saved projects according to the same Host + workspace_path, and the remote identity key is not used as the real directory; those that are not matched retain NULL and the original execution scope. The bootstrap group (task_group_workspace_bootstraps) no longer creates separate projects.
    The remote entry of the local lastWorkspaceSession is only imported into remote_project_entries during the first migration, retaining the basic information and original workspace identification, and waiting for the connection to resolve the remote project ID; the remote authoritative project is not built locally. The saved Source/valid Profile will import the connection membership at the same time. Priority will be given to the stable Source ID and preferred Profile; the old address entry is associated with the same stable Host, and the addresses that have not been handshaked retain the temporary address identity. After there is a migration ledger, it will no longer be reversely imported from settings.
M6 only converts the members of the current database host; the local remote shadow members are retained in the old table as migration evidence, and remote authoritative projects are not created locally.
    Hand-built group → project: roots = member directory to remove duplicates, primary = the one with the most members; if there are multiple hosts, split them by host and suffix the host name; the member project_id is changed to a new project; the system group is skipped
M6a press F3 to determine the historical tasks that have not yet been assigned after M5/M6; do not overwrite the existing project_id, and keep NULL for zero or more matches.
M7 automations / off_peak_tasks backfill project_id (press workspaceKey → its single root project), host_id, and solidify the old defined additional_directories into [] (the old version only binds cwd, and does not expand rights based on subsequent project roots)
M8 writes schema_migration('0001_projects'); the four tables of the old group are retained in place
Each time it is started: first identify the new rows of the old version with host_id IS NULL in the same transaction; complete the host_id/root_path of these rows, and only press F3 once for the rows that have not yet been assigned and then submit.
  project_id IS NULL itself does not indicate that it is to be migrated; unclassified rows whose host_id has been completed will not be repeatedly judged.
  The new session discovered for the first time by the CLI is determined by pressing F3 when the app row is inserted for the first time and is written atomically to host_id/project_id; the global new task directly writes host_id and project_id=NULL.
  Then execute 7.4 fact reconciliation (do not recalculate project_id of existing rows); derive from local projects/hosts and the remaining remote_project_entries and write back to setting.json (F5); do not import old remote entries into the entry table again
```

### 7.4 Reconciliation and Handover (each start-up + each workspace CLI (if available)

```text
Start full table comparison (4085 rows, milliseconds)
  deleted=1 AND cli_deleted=0 → handoff_pending |= 1 (old version or historical deletion intent)
  title_overridden=1 AND (cli_title_source<>'custom' OR cli_title<>title) → handoff_pending |= 2
  updated_at / task_status is inconsistent with the image → ignored (V1 read-only image)

When the workspace's CLI is available for any reason (not pulling up the Agent separately for handover)
  Batch: bit1 → deleteSession; bit2 → renameSession(title)
  Success → clear the bit and write back the image by sessions-index; CLI returns not found → clear the bit1 (considered to be deleted), set bit2 to orphan(4) to retain the app title

Subscribe to sessions-index after receiving snapshot
  Local cli_deleted=0 and not in snapshot line → sessionsIndex/reconcile
    deleted=true → cli_deleted=1 (and double deleted=1)
    exists=false → handoff_pending |= 4, alarm log, no line deleted
    exists=true → refresh cli_* with the return value (indicating that summary has not yet arrived)
```

Shows rules that do not match the handover complete: hidden = `deleted OR cli_deleted` Title = `title_overridden ? title : cli_title`, therefore, the user is consistent before and after the handover.

(a) Based on the results: M2 ~ M8 Total 175 ms; Table Backup CLI 70 ms(1.9 MB), tasks-index 165 ms(14 MB).

## 8. Phased MR (same version published)

| MR  | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                            | Main Directory                                       | Authentication                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | CLI 0020 migration, time_deleted / last_outcome, deleteSession Semantics, SessionSummary.lastOutcome,`sessionsIndex/reconcile` Orders, additionalDirectories Consumption points and V4 cold recovery parameters cut across, skill/subagent qualifiedName                                                                                                                                                                                            | apps/pixcode-cli                                     | Single + protocol schema test                                                                                                                                                |
| 2   | Universal migration runner (scraped from) CLI Plus... touchedTables With watch backup, restoration of scripts, separate measurements by table Hashi, 5.1 schema, space guard, front window construction, schema.baseline.sql + CI diff                                                                                                                                                                                                              | packages/services, packages/desktop/main, scripts/ci | Single measure: branches + up and down                                                                                                                                       |
| 3   | Attract: syncer only writes cli and old column mirrors; Delete 3 places Date.now; renameTask / deleteTask Reform CLI (a) Command and write the intention position; 7.4 Commencing reconciliation, inert intercourse, snapshot absent                                                                                                                                                                                                                | packages/services                                    | Single + e2e Header / State Return                                                                                                                                           |
| 4   | Project services: projects/hosts/roots CRUD, move session, soft-delete matching with recovery, 4.3.1 unified directory resolution and third-entry injection, F3 first-time placement NULL Organizational status reservations, setting.json Double-written, preheated last active directory, move the automatically archived trigger point to the project tree query, remote project entry and cache, offline removal and prevention of reconnection | packages/services, packages/shared                   | Single: Auto-archiving tasks other than the default directory, including initial placement, repeated start-up of non-replacement; Include import removal and late refreshing |
| 5   | UI: Project tree, mission area, time line, new / edit wizard, drag and check bullet windows, right key, top project, remote node, remove toolbars and group UI                                                                                                                                                                                                                                                                                      | packages/ui                                          | e2e: Projects CRUD 6.1 Location of the mission area, 6.2 offline access operations                                                                                           |
| 6   | Composer and Settings Page: @file suffix, qualifiedName List, # By Item, Setup Page Directory Source                                                                                                                                                                                                                                                                                                                                                | packages/ui                                          | e2e: 4.3.2 Multi root capacity and cold recovery                                                                                                                             |
| 7   | Time / Free Time / Bots Re-select                                                                                                                                                                                                                                                                                                                                                                                                                   | packages/ui/settings, services                       | e2e: Timed Job Selection Item                                                                                                                                                |
| 8   | Remote server bookle migration + old remote downshow + Web/ Cellular Sidebar Project Level                                                                                                                                                                                                                                                                                                                                                          | packages/server, web, desktop/main                   | Remote control e2e: contains 4.3.2 with subscriptions and remote directories restored; 6.2 Offline delete without changing remote data, manually re-adding                   |
| 9   | Documentback: abandoned grouped / Bootstream / task-sqlite-index Wait a spec, point to this                                                                                                                                                                                                                                                                                                                                                         | docs                                                 | —                                                                                                                                                                            |

## 9. Risks and needs to be validated

- 2026-09-10 revision: restoration of cascade text deletion (7.1 external keys closed + validation), downgrade modification of existing lines (7.4 full statement of intention reconciliation), history Host de facto transfer (M4 tag + inert intercourse), deletion of reconciliation source (`sessionsIndex/reconcile`). The four must be applied in the MR 2 / MR 3 single test: after recovery message/part (a) The number of lines remains unchanged; Old version written `deleted=1` The upgrade is still hidden; Old tombstone interface with orphan; Lost `session.removed` After concile.

- The downgrading display in the remote server booklet with the wrong version of this machine requires real machine authentication (Performance)SSH, WSL).
- CLI Soft Delete External TUI Visibility change (old) TUI Still indicated) Accepted and required to be stated in a note to be issued.
- `UNIQUE(host_id, task_id)`: task_id (if historical data are different from the host workspace_key)ACP Migration legacy) and indexing will fail, M4 will have to detect and record conflicts before the index is downgraded to a non-exclusive and warning level in case of conflict.
- The project name conflicts with the host unique index with the old workspace (e.g., two different paths) `z-code`): M5 automatically add a serial number.

Schema Automatic Door Ban Plus: Current Tables CHECK, table/column automatic UNIQUE Sorting/collation with indexing is an old written contract; Delete or rewrite must be refused, not due to sqlite_schema.sql=NULL . The automatic index is omitted. Adding new constraints to the old table may result in a failure of downgrade writing, door-barging requirement CHECK/Auto UNIQUE (a) Consistency of collections; The new form is freely declared as binding. SQL Compare to a single key/space, keep string font sizes, avoid WHERE value changes. This check reads only the memory database and does not modify the history checksum or baseline.

Remote real-time activity resumes the shared subscription to WindowsController TaskListRegistry. Project tree only press complete workspaceIdentity/workspacePath + taskId supersing phase/pending Inteaction, do not change the line collection, title, organization or CLI Sorts the time. Tasks cwd/roots It's made up of observations, through existing listTaskList Register homeer observers, do not create logical workspace or Agent. Direct owner client continues to use its own without a Controller sessions-index. Source offline or overlay removes the real-time properties after deleting, instead of treating the old running as a durable terminal.

Remove unread Renderer remotePinnedTaskStore / remoteTimelineTaskStore. The connection is completed by submitting only attachment, directory identity and drafts; Can not delete folder:%s: No further folder Host task service, current Header/A global search requires query protection to keep, but do not repeat unreaded remote list mirrors. The project sidebar is refreshed by its existing ProjectService query/change event. owner/lease and continuous/replayable The borders remain unchanged.

D2 Original Drag: Task Line also serves workbech copy and item attribution move, Drag source effectAllowed It has to be allowed. copyMove; Workbench continues to choose copy, item move. Send Post only after drop moveTask, without root's confirmation cancellation does not change any protracted status. The component test that constructs DataTransfer cannot be used only to replace the browser's primary event acceptance.

2026-10-16 Remote Project Menu portal: The editable (online and non-legacy single root) remote project menu is consistent with local projects and no longer shows " Remove from the machine" and "Add remote items "; Remote Synchronization and Connecting Actions remain the same. "Remove" from this machine is retained only as the only management action (G5) that is not editable. It's just a menu item. `removeEntry` RemoteProjectPicker and `addEntry` (a) The logical reservation; Adding remote items still takes other entry points, such as new items, equipment-connected selector.

2026-10-14 Item Menu Icon: Right, More and Multi-folder File Menu Common Action Icon: New Task MessageCirclePlus, View File Listtree, Edit Pencil, Top/PinOff Untop Pin, Delete Trash2, Remove Entry FolderMinus, Connect Plug, Add Remote Project FolderPlus, Sync RefreshCw. Icon is on the left side of text, unified `size-4`, prohibition of contraction, `aria-hidden` I'm using the menu. `gap-2` with text colours (includes deletion, disable and suspension). No change in menu order, file and action; Desktop and cell phone narrow screens PixCode Light / PixCode Keep text alignment below Dark.

The right side of the top item name is no longer commonly shown as nails. Supports an over-enabled device, with the left-hand icon on the same item when the mouse enters the item line `size-4` The slot switch to Pin and move out to restore the current folder or remote connection icon; Keeps the original icon without the top item and without the touchscreen. Pass. CSS The derivative shows that you do not add a new status or change the title to expand, drag and top of the menu. Accepts the top/unset, move/out, multi-director rollup, remote icons, dark themes and narrow screens, with text and operation buttons remaining unpaced.

2026-10-13 Multi Catalogue Icon: Local Projects Press Current `project.roots.length > 1` Displays a multi-directory identifier, not extrapolated by task number, opening tab number or current cwd. 0/1 root with Folder / FolderOpen, multiple roots with LucideFolders / corresponding FoldersOpen; Opens the page to keep the outline stacked and to expand the front-level folder. Sidebar selects the switch/off icon in the existing expander state; Composer does not add new semantics to the current item Chip and the item options using the wrap-up icon. Two common icon components, roots updated and repainted directly, with no stand-alone cache or persistent field. Remote projects continue to use existing connectivity/close icons. Size, width, theme colour and accessible name are used to maintain the control. Receiving and inspection covers 0/1/multi root, sidebar roll-up/receiving, coposer's current item/candidacy and roots are multiple variable; Reuse VP14 Desktop and VP13 For example, a cell phone is used to check the actual graphics and the path selected for the project on a shallow theme.

2026-10-13 D2 Target feedback: drag session into editable items, the entire project container displays a blue 2px border (`border-icon-blue`) and light-faced emphasis on the bottom ()`bg-accent`) round angle used `rounded-xl`. The scope includes the title and the list of tasks currently being developed; Collapse items only over the current title and do not start automatically. Decorations do not receive events and do not change dimensions. The feedback follows the original session payload with the current project acceptance conditions and does not mix the insertion lines in the sequence of items. (a) Keep high visibility when moving between headings, tasks and operating buttons of the same item; Leave items, drop or dragend (including Escape) to clear them immediately. The unconnected file/text drag and offline/old version read-only items do not show feedback.

```text
session drag -> project dragenter/dragover -> overall project highlight (only renderer temporary state)
              -> Internal child node switching -> Keep
              -> leave /drop/dragend -> clear
              -> drop -> existing moveTask/missing directory confirmation -> Host project ownership
```

Continue VP15 The original drag is used to supplement the entire boundary, unsegregated migration, departure/cancellation, pre-validation clearance, two-way movement and deep thematic cut-off. Original Escape is clean-up backcovered by component Dragend; WebDriver key not canceled Chromium raw drag, desktop E2E Use the tow project to verify cancellation without recording the step as Escape. The remote control of the mobile phone currently does not enable primary session drag (under unified control of Shell's break-in); This inspection of the shared project container showed it under the shallow theme of the cell phone narrow view and asserted that the entrance remained closed and that no new touch screen gestures were added.

```text
project tree (SQLite rows) ---------------------+
existing Controller -> sessions-index activity -+-> keyed UI overlay
                 metadata cursor/gap repair; conversation delivery unchanged
```

Metroller's metadata snapshot/gap Coordinate the continuation of existing agreements; Session desktop continuous and mobile returnable to the boundary unchanged.

Remote project change notification: physical connection owner subscribes to the connection after a successful handshake state: projects, forwards a "rereadable" notification to the same channel; No project data passed, no cache written. SourceManager with URL Registry owns and releases its own subscription; The late event after the replacement/disconnect is discarded by the original condition object. Controller Reread the remote authority library and keep only the portal for execution. CAS Refreshed, no new access points can be broadcasted. Other settings/state Channels do not enter this bridge.

All projects provided RPC Independent Server entrance with the same host assembly: stable serverId → app migration(owner hostId) → workspace identity mapper/alias service → createLocalServices(standalone-server) → HTTP/RPC. The assembly is reserved. CLI canonical workspace key, HTTP The same mapper translates stable transformation as ServerCore. Only enter declarations for completing this assembly virtualProjects; The port is not open if the migration fails. Configure directory still press cwd/identity, serverId Do not participate in real path calculations.

Sets the profile address of the service to fix it to the host when the instance is created HOME; The step projection, migration and writing queue are read/ locked/replaced along the same path and cannot be written across Host due to subsequent changes in environmental variables. Independent Server assembly integration testing must be done using a sub-process level on a temporary basis HOME, remove the segregation when the parent process is not in the back office while the task is still possible to run.

New URL Server work directory is not available SSH/WSL/Docker Host offers its own stability as its first canonical key; Registered lias with historical lgacy key always priority, not rewritten by upgrade CLI identity. New lias allows valid server route, real IO still using cwd.

H2 Execute Borders: Setup Page Candidates to be read through a pure project directory (readProjects) All undeleted items on this machine roots with still-held, online remote items roots press workspaceIdentity/path (b) Heavy weight; Do not read task testee, do not use tab member judgement directories exist. Tab only add existing remoteSessionId/localWorkspacePath. Candidates to use configuration directory type, prohibit synthesis of tab ID or make session. A remote response is to reread the member/entry before returning, remove the re-entry and also reject the old result by clicking on the membership.

Disktop Configure Hooks can request existing source settings attachment, select root to request, and physical connection still from Registry/SourceManager All; Configure set-up is not exposed Agent, cannot restore the link as a session. Cell phones remain credible workspace atachment, source settings permission boundaries remain unchanged.

Cannot open a remote configuration for logical workspace before writing, configuration attachment through existing sourceServerWorkspaceService Tie cwd to canonical key. Host offers a legacy route hint only for historical recovery; Hold until binding is complete remote-waiting, the old result of the change of target/attachment cannot open up the new target for writing. Source settings remain undiscovered Agent, task, file, or provider write.

New time/time definition for downgrade as host_id IS NULL The markings have not yet been handed over. Each start-up is matched with the mission ' s intention to complete the owner, determine the project 's attribution at the same time as the only host, additional_directors is fixed to the old version supported[]; Expands the old definition without the current number of roots. Has completed definition of host_id (including legal) NULL Project_id) is no longer recalculated and existing directory snapshots are not covered; Do Not Modify workspace_key/cwd Or history checksum.

Interface scope no variable supplement: the remote control portal of the project sidebar fouter is still receiving the current execution workspacePath, workspaceIdentity and remoteSessionId; The re-engineering of the project cannot be discarded, nor can it be deduced from cwd ' s remote affiliation.

The directory of the remote project navigation: ProjectService prepareSession / History Ask has provided cwd with workspaceIdentity, Renderer gives the value to an established Host bind, cannot re-establish it again and rebuild it with another path. Normal folder selection is still parsed by the original directory browser. Host retains identity/member verification, UI retains precise verification of binding results; No, it's not. `/tmp` and `/private/tmp` When the path aliases relax the owner judgement or rewrite history cwd.

```text
Host project/task -> fixed cwd + identity -> existing Host bind -> exact identity check
folder picker     -> existing canonical resolver -> existing Host bind
```

V4 Remote Replaceable Transport must be fully forwarded createSession , and then click the projectId), including after the change of service policy. projectId Not CLI Envelope, but must reach the host prepareSessionCreation♪ To be here ♪ CLI Create pre-atom pre-allocation and deconstruct additional catalogues; The parameter may not be cut off at the restoration of the agent layer, nor may it be re-characterized by Server by cwd.

When the remote historical mission is reopened with the attached tab, only the provisional logical attachment of the additional application can be released; If it comes in, sessionId That's the tab owner, must keep it. The current task may not be cancelled because of the successful reuse.

Cold recovery and runtime replacement: in transit subscribbe ACK It has to be abandoned from generation to generation. `fault.subscription.runtimeRestarted` is known to have been interrupted and enters the existing subscription recovery process, which cannot be made permanent; Do not replay the submitted command, do not include a new queue or another retry timer, desktop continuous/mobilable subscribe to maintain the original semantic boundary.

```text
subscribe in flight -> runtime available/restart -> old ACK rejected
                  -> existing bounded subscription recovery -> current owner ACK
```

## 2026-09-11 User UI Correction and Migration Supplement (overriding old UI awards)

- Follow the line and partition of this item and resume project/task folding, partition drag sequence and hover operation, following the original preference. New Plus in the project area and new MessageCirclePlus in the mission. Timeline capacity retained but not available for display; Sorts the item into the title right-click menu. Line does not show a standalone arrow, with Folder/FolderOpen (a) Expressing a folding state; hover/focus/touch Keeps the three buttons " More, View Files, Create New Tasks ". Right-key contains all operations for viewing files, creating new jobs and more menus, compatible keyboard menus/Shift+F10 And touch screen long.
- Creates a wizard that first selects the local/remote and then fills in the name and source folder. The name is entered using the folder icon and the source folder is used to click on the addition area; Path input belongs only to the directory browser. 0 root is still legal. The remote can select the existing item or create the remote item by saving the connection or adding the connection to the wizard; The sidebar does not provide a stand-alone " Add Connection ".
- Use name focus to share current form Input: Borders and Background DESIGN.md , do not fold outline or parent container focal rings. Automatic focus, mouse clicks and Tab returns follow this rule, with the same depth theme, narrow screen and mandatory colour pattern. `ui-shell/manual-review/pending/command-center-focus.test.ts` It's... DIALOG-FOCUS-01 Validates the sharing to create a bullet window and cancels the exit and does not write to the item.
- Reuse the existing connection dialog, directory browser and host service, without creating workspace tab or Agent to browse through the directory. Connect to the Connect Manager, where the form only holds a draft and saves it to host; Deny late UI after canceling/ switching target. This portal will only be added if existing or new items are successfully saved in a visible selection. Desktop consinouous does not change with a mobile phone.

```text
Create -> Local/Remote -> Connection Manager (Remote) -> File Service Select Directory -> Host.saveProject
                                                            |
                                   Local entry <- Remote save successful --+
```

- Build Group only move if there are undeleted session members; Empty Group, only suspended members, only deleted members do not create items. The member is still in the archives but has not been deleted. (a) The name and the list of valid members are retained; No visible new empty items are affected.
- 0001_projects executed SQL/checksum Keep it immutable, only repairing the conversion branch for the first upgrade. Development data that have been migrated are not deleted by name batch; This machine is to be repaired by checking the sources of the old Group, members and migration backups, which only clean up empty containers that have been confirmed to have been displaced by error and are not mission/movement quoted.

Project directory selection by projectService.readDirectory Press hostId The route to the host, then to the host. fileService/systemService. UI Directory Brownser only fit the contract, desktops and mobile phones; Not dependent desktop-only Source settings also do not parse/create workspace identity. Query non-read-write project database, do not start Agent; The path does not exist/links are disconnected to clearly report the error.

When creating a saved Host connection, suspend the other connection entry and return operation and open it after the connection has been completed or failed, avoiding entering both connection processes.

### Name of Migration ID

Both libraries use four plus zero and an incremental serial number in the library plus `snake_case` Semantic Name()`NNNN_description`) does not mix product versions or schema codes into ID. task-index The first version of the migration is unified to `0001_projects` Follow-up from `0002_...` Incremental; CLI It's... `0001_base_session_store` to `0020_session_soft_delete_outcome` No change, the two libraries are numbered separately.

This time, it's only for the development. `v3_projects` Name, SQL Text, checksum, app_version, execution time and data conversion logic remain unchanged. Formally upgrade new IDs; The developed version of this branch's own machine database is run to check old checksum, backup, and only update in the service schema_migration.id.(b) Not add historical aliases or a second conversion path to the public runner, and not reassign implemented data as a first upgrade; The maintenance of the machine is subject to verification that all business sheet contents remain unchanged.

### Project line shortcut supplement

Project lines and chat boxes share project details on the float, and local and remote items support the over / Focus. The title shows only the item name once and the text does not repeat the "item name". Local project body only displays a "catalogue", press item `roots` The original order shows the complete absolute path item by item; Zero directories displays '-', not creating directories. Remote items retain host's connection status, progress, device name, type of connection and address in the same layout. Long-track line breaks, with floats not exceeding the available view; When the layer is narrower, the labels and values are arranged upwards and downwards to avoid the directory being squeezed into one line. Continues with existing migrations, loss of focus, Escape closures and text reproductions, while touchscreen clicks still perform the original project operation.

2026-11-06 Closure sequence: The project line and chat box items menus are closed as soon as they leave the trigger and detail areas, without waiting for the timer to be closed or for the exit animation. (a) A large number of fast-cleaning projects should not result in late opening or residual stacking; The single 300ms shared by the pointer/ focus at the same entry point opens the task and cancels when you leave. The 4px gap between the trigger area and the details is used as a continuous hit zone, allowing for the transfer to the details selection and copying of text; The constituency does not prevent leaving the closure. Touch screen operations do not release to the task to open.

```text
pointer / focus → an undoable open task → current details
Leave area/out of focus/Escape → cancel task + close immediately
Trigger area ↔ 4px continuous hit area ↔ Details (selectable, copy)
```

Details are read only for existing projects and host projectors; Hoover does not search directories, does not build connections, does not create workspaces. Desktops share components with mobile phones, and the same presentation rules are followed for deep themes and in Chinese and English.

```text
project name/roots → generic details: title + directory listing
Optional Remote Host → append connection status, progress, device, type and address
```

More drop-downs and right-clicks are defined in the same group of operations, the menus are non-modern and the shortcut buttons do not trigger line folding. View files to reuse existing WorkspaceFileTree: single root to open directly, multiple root selected by file button menu; Zero root retains the disabled button and does not create directories or jobs. The remote end of the line is still allowed only to remove the in-house entrance and not to use the in-house file service to read the remote path.

Shows "See the file. Absolute path" in the right-hand view entry of the item line, and is complete when there is only one workspace `rootPath`; Do not abbreviate as directory name or `~`. The multi-director file menu repeats the same file file, and the line file buttons still show only action tips. The project file menu is limited to the width available on the float, with long paths to be rowed away to avoid narrow screens. Both desktops and cell phones narrow screens and deep themes follow the shared menu style.

The file tree displays the target to the sidebar UI, with the item folding status at the Host + project ID to the permanent sidebar, and then back to the list when you look at the file. (a) Remote connection/coupling to an existing connection manager; Only a visible view of the file requests a binding of the work area, and the cell phone is trusted. shared-host switchWorkspace. Late old open requests should not cover new selections, attributions and continuous/replayable The semantics remain unchanged.

```text
Click/right-click on the project row -> Same operation definition -> Select root
  Local -> existing file tree (path)
  Desktop remote -> Existing Host connection and workspace binding -> File tree (path + identity + sessionId)
  Mobile phone -> shared-host switch -> bound file tree
```

### List of project editor source folders (2026-09-11 user correction)

- Zero root display block "Add" PixCode Readable and editable folders"Switches to the same list with borders after root is in place, and the last line is FolderPlus + "Add Folders", without continuing to show empty large cards. Each root line displays folder icons, upper directory names (full path to Title), a " main " mark or " main " button on the right, and removes the button.
- "Set as main" only to modify the draft editor and save it as it is. saveProject(primaryRoot) Write to the host; Cancel not written. The first directory defaults to the main, select the first remaining entry after removing the main directory, and remove all without the main. New assignment through prepareSession Use the latest major directory, and the current task cwd is unchanged.
- When editing an existing item, restore the deletion item button on the left side of the bottom; Creates without delete buttons. Continue deleteProject soft delete semantics, without deleting files or tasks and without adding a confirmation layer; It has to be passed on to the far end. hostId, failed to stop the bullet window and show errors, and no down-cost machine was removed. Save/delete the common submission mutually exclusive status, successfully refresh and close.
- Draft form belongs to ProjectEditor, Last projectService, reset existing directory browsers and API; Do not add schema, migration or sync queues. Desktops are the same as cell phones UI/Service path, continuous/replayable The borders remain unchanged. The theme, long path and 390px layout need to be verified.

```text
Set as primary/remove root -> Editor Draft -> Save -> Owned by Host.saveProject
                                                 -> New task prepareSession takes the main directory
                                                 -> old task cwd kept
Delete project -> Host.deleteProject -> Refresh -> Close editor
```

### Old product experience retention (2026-09-11 final confirmation by user)

#### 2026-09-14 Reconstruction of sidebars

- Delete sequence stability (2026-10-15): The project menu, editor deletion and offline entry removal only update authoritative directories by existing commands. Commands to return to between directory updates and keep the item in its original position; New directories disappear directly upon arrival and the relative order of other items remains unchanged. Deletes the control-side sorting key without advance cleaning, otherwise items in the old directory will be added as unsorted entries at the end. (b) Retain the old catalogue and sequence of the failure to follow the rule of preference for keeping temporarily invisible items; No additional copies of deletions, timers or animated compensations. Keep your desktop and cell phones in the directory. hostId Route.

```text
Delete/remove entry->Official service command->Refresh authoritative directory->The project disappears from its original location
Control Side Sorting Preferences ----------------------------------> Keep other items in relative order
```

- "Stamped" restored `text-ui-base font-medium text-foreground-subtlest`; Consistent with the left edge of the project/task partition title (approximately 18px). The top job resumes the outer layer 8px lateral white. Partition title adds 8px outer layer white, without supersing to the item line.
- The list of sessions of the Task partitions is shared with the item sessions in the 8px left-hand white, with the whole line suspenseing the background, text, empty state and page break entry with indentation; The dark theme is consistent with 390 px layout (2026-10-14 correction).
- Item List Restore dnd-kit Vertically sorted and transitioned, supporting the pointer and keyboard. (a) Allows the trans-host exchange in the condensed top partition; Writes only the current control sidebar preferences, without changing the remote position. Task drag items to continue with original moveTask, does not trigger the sorting of items. Click, Menu, New & File Entry without bugging, Escape cancels without writing.
- Host is the only person who has submitted the order of the project; UI transform, pass. reorderProjects Submit and refresh. Failed to keep the authoritative tree and hint. Desktop continuous, mobile shared-host/replayable The borders remain unchanged.
- Empty list of jobs with an open item, online Host shows internationalization `taskList.noTasks`(In Chinese, "no task", indented in the old task text; The empty top area does not show a title or an empty state, and the offline/loading state does not forge a "no task at hand".
- System `~/.pixcode/workspace/default` The project was first built because of the old settings missing/miswritten process. Add one-time `0006_default_workspace_tasks` No change in release 0005 SQL/checksum: Auto-items created only when correcting old migrations, single root as system default, unnamed/edited; The task project_id was emptied and the container was emptied by mistake. Keeps the default, handmade/renamed/multi root items under the normal path. Just Write Host tasks/projects Mission cwd, CLI Mirror, top/archive/not read, time/time running snapshots unchanged. The migration is backed up by a table and the transaction has failed to roll back, and the non-renewal attribution is repeated.

```text
Drag -> UI displacement -> Same as Host reorderProjects -> Host order -> readTree
Old migration default project -> 0006 transaction -> tasks.project_id=NULL -> original task area
                               -> projects.deleted=1 -> Do not display mistakenly built projects
```

Receiving and Inspection: VP31(ids/indents/empty-states, guidelines sorting animation, keyboard cancellation/ordering, refreshing order, clear and dark with 390 px); VP28 Updates the mislabeled system default upgrade and job retention. The storage sheet is covered by LEDger, first upgrade, Windows path, archive/top/unread with other forms, hand-held projects and thorium, etc. Actual cell phone/SSH/WSL If not implemented, separate limits are placed.

This section covers simplified sequencing and presentation rules during implementation. Old Group and its colours, the manual sorting of members, and the non-restoration of the toplines; Click on the item to fold/display, without entering the draft directory. The previously clearly hidden time lines, archives and independent access points were not restored. The rest follows the old product experience:

- The item and the uncategorized list defaults 5 articles, adding 5 articles each; Saves the topmost title with the default of 20 to show all and less. Page breaks do not refresh the reset with the equivalent.
- Project and top task running/prewarming First priority, run layer press CLI Creation time down, taskId (a) Decline; The ordinary layer is sorted by the creation/updating time preference and the second key at another time, taskId Decline. Re-use Source Comparator, prohibiting the modification of Host tissue time or Date.now Write sorting; CLI Factual sources and UI sort of strategy are two boundaries.
- Select to place the item title right at the creation/update time, with a clear distinction between the sorting of the project container; The old task time prefers to continue reading. Project container sorting mode and Host+projectId Collapse preferences in the browser for sustainability; Local single root history project initial readable original workspace fold preference, visible new preference preference, not read old Group status.
- Current job highlight must match Shell both workspaceKey With the workspace activeTaskId. Desktop reuse existing remote-controlled subscriptions, press full workspaceKey+taskId Displays the cell phone access tag, without changing the contact contact connection.
- When the item is collected and there are unarchived unread members, the blue dot on the right side of the project name is shown; Includes topline tasks that still belong to the project, excluding other host projects. Unread by taskline after expansion; Click to expand without clearing unread. Not Read From Host readTree (b) By-product, no new tabulation or synchronization; The fact that there is no mission on the offline does not forge unread.
- Archiving successfully cleans up the corresponding task UI state, details of the current task exit, consistent with Header; Could not close temporary folder:%s (a) Toping/cancelling tops to show intent in transit, fail to undo and prompt; Authority still comes from Host. Limiting the task to the top of the path by the full task address and not covering the new tree by late response. Continue Unread expectedUnreadAt CAS.
- The right file tree button is not provided for the normal task line; (b) Reconstructing the file entrance for the top zone (2026-10-12); Item rows keep a view of the file entry. Time job/ Plugin buttons restore the selected status.
- Recovering the remote project Skills/MCP/Plugins Sync shortcut menu and original platform application (desktop online) SSH/WSL, the cell phone does not add a synchronous capability; Synchronise the existing dialogs, workspaces services and refreshing processes. Remotely operating with a single fixed directory, prohibiting adding or combining other root configurations; Not ready. Not available. RPC.
- Linking lines repeat existing reconnect log displays and failed details/copying; Connect progress to the Connect Manager, UI does not build a separate Connection Status. List error separated from specific connection error.

Layer: project-sidebar is the UI module, with pure selection only derived data; A preference for a book only to manage the display preferences; The task is to interact with the UI's intent only for the current task. Remote operating components only fit the existing interface/synchronous interface. Host Service, not in UI ' s new Repository, de facto cache or order queue, remains in business attribution, command verification and landing. The existing TaskList only adds the necessary optional display parameters/file backshows to keep other calls compatible.

```text
Host readTree + CLI activity -> pure selector -> sort/collapse unread display
Shell active workspace + task UI -> selected state; mobileViewState -> mobile phone mark
User pin -> UI in-transit intent -> Existing Host command -> Authoritative refresh -> Release intent
                          Failure -> Revoke Intent + Prompt
User archive -> Existing Host command successful -> Cleanup task UI + refresh
Remote menu -> existing workspace attachment -> original synchronization dialog / service
```

No change this time schema/migration Or the machine database. Returns include local/distant complete identity segregation, refreshing/failure/late to results, 390px and dark themes; Real phone/SSH/WSL When not actually implemented, a separate restriction must be placed.

Supplements to the implementation of connection diagnosis: remote-projects.readDirectory Access manager from the same assembly port status/error, restore online is to clear old errors and do not write SQLite. Re-use existing AsyncLocalStorage for progress of project connections requestId Log chain, connections. hostId+membershipId; UI displays only the log of the current member and removes/re-adds the log of the old member. Do not create a new connection or retry mechanism.

Connect log port to continue `TransportContext.onLog`: HOT assembly injects a uniform callback, and management services only transmit a callback to existing manager confect; Do not add a new connection status owner. Project File Tree Maintains Current root/Host Routes and credibility shared-host attachment; Closes or selects new files to invalidate the late target.

(a) Toping intent life cycle: covers only the period during which the Host command and this authority are in transit; Releases are when refreshed (or failed) and are not conditional on a search value equal to an expectation. Another client may change the pin again during this period and must display the latest Most fact and prohibit keeping the completed intention as a second state.

### Project folding effect and task entry correction (2026-09-11)

(a) Project roll-out/recycling re-enactment of the old WorkspaceSidebarItem Collapsible, CollapsibleTrigger, CollapsibleContent:300ms height transition and fading of content, before unloading the task list after the acoustics have been collected; Quick-reverse click is driven by the same controlled open value without adding a timer or another folding state. Collapse preferences are still in place. useProjectSidebarPreferences, unguided, unreadable, offline.

File tree buttons do not appear on items, uncategorized and timeline lines. Revert the top job to the right view file entry: return to the TaskRowActionButton and ListTree icons in hover/focus/touch, which is displayed; Click not to select a task, do not modify unread, open a solid task workspacePath, instead of the current master directory of the item. Local tasks do not depend on open tabs; The remote task will only provide access to the session, which corresponds to the presence of the office, and will not allow the return of this document for reading. Mobile phones are reused to a credible working area; The item opens/closes a request serial number with the task file, and the late switch does not override the new selection or close. Keeps the item line to view the file, archive/top and original right-click actions. Desktop and cell phone use the same rendering portal without modification Host/CLI, workspaceIdentity or continuous/replayable Link, no. schema/migration Change.

```text
Click on the project -> original collapse preference owner -> Collapsible.open
                             -> Height/transparency animation -> Collapse completed uninstallation content
Quick reverse click ----------------> Same open value updates (no extra timeout)
```

Sharing Collapsible Transparency Animations must be from the current center data-state Directly in their uterus, not using the same name group selection as any of their ancestors; The outer layer is kept open when the embedded project node within the project area does not cover the fading of the inner layer. The height is still driven by the current center itself, without additional animation.

### 2026-09-11 Supplement: Input box item selector with sidebar source

- The desktop item menu is completely off-taken by drag. When the menu is expanded upwards and overlaps with the title bar, the search box can still click on focus, input and filter; Keeps drag and drag on the title bar outside the menu. Web follows the same search as his cell phone.
- The project selectioner lists the full undeleted virtual items of the sidebar, containing unopened directories, zero root, custom names and remote accesses that are kept by this machine; Do not read workspace tabs again, do not interrupt to the first five. (b) Reordering the project sidebar preference; The top items are placed ahead of the normal items and the order within the area remains unchanged. The search file is "Search Items"/ "Search Projects" and search by project name and roots.
- `project-sidebar` Window Level Provider Separate possession of project tree reading and preferences; The sidebar is the same as the reader reading the same projection. Host remains the sole authority for projects, roots, remote entrances, UI does not write libraries and does not create a second project cache. Read the error display, do not return tabs. Remote offline/undecommended entry is visible but not optional.
- Selected State Draft `projectId` Separated from the workspace's host identity, from the cwd project. No item attributions are shown as "choice items". Select items to call only existing ones `onCreateTask({projectId, hostId})`by Root/Host It's... `prepareSession` Prepares the main directory (zero root automatically completed) and then enters the draft; Do not infer attribution by directory, do not pull up display items Agent. The cwd that has been submitted to the session remains unchanged from the attribution.
- Maintaining the original menu appearance, search, remote connection and absence from work/entry; Long list scrolls inside the menu. The renaming, removal and change in sequence of projects are reflected in two places.
- 2026-10-13: Replace "Open Folder" at the bottom with "Create Project" / "Create Project" (reused) `project.create`). Close menu after selection, mount the same sidebar `ProjectCreation`, following the device/name/roots, directory trust confirmation, saving and refreshing process. The default device is also aligned to the sidebar: a remote session is available for the device, the rest is defaulted locally. Save or cancel not opening the workspace, not creating sessions, and not changing the current item/draft; Saves and then selects new items from the shared list visible. Mobile phones also use project services without being restricted by the ability to open a folder; The additional remote equipment remains within the original capacity limits. Query a new remote connection after completion, press [#21](../../issues/remote-connection-ux/21-chat-settings-round-trip.md) (a) Access to the required directory process; The above default device is usually created independently and does not inherit the connection result.

- 2026-10-13: Composer head displays the Plus shortcut button after branch selection (office mode is plugin entry), prompting and barrier-free names to "Edit project" / "Edit project". button only shows the currently selected editable items; No belonging, deleted, offline or old version of read-only items are not shown. The current item is still pressed by the same menu projectId +Host parsing, not extrapolated by cwd. Click to open the same sidebar directly `ProjectEditor`, can be renamed and managed to follow the original deletion and remote limit. Save/delete through the original project service and update the shared directory; Cancel not writing, edit does not trigger task creation or directory navigation, text drafts are retained. The old editor is disabled when the chat/draft identity changes and may not be resurrected after cutting back. This shortcut is only enabled by chat shell layers, and the automating, etc., reuse selector does not add buttons.

```text
Host readTree + retained remote entries -> ProjectDirectoryProvider -> sidebar / composer
composer create / sidebar + -> ProjectCreation -> ProjectEditor -> Directory confirmation -> Host saveProject -> refresh
                         ->Cancel/Save completed ->Current session and draft remain
composer + -> current projectId + Host -> ProjectEditor -> Host saveProject / deleteProject -> refresh
           -> Cancel -> Current session and draft remain
user selects {hostId, projectId} -> existing Root createTask -> Host prepareSession -> draft
 desktop: existing continuous navigation
 mobile: existing shared-host attachment -> replayable navigation
```

(a) Step-by-step reading of a request serial number and a remote membership validation; No new stream, owner, experienced queue or protracted migration. Cell phone is only re-used online. shared-host admission, do not create another runtime.

### Current task metadata and auto-archive close (2026-09-11)

- Details metadata are already available workspace-scoped `PixCodeTaskService.getTaskMeta` Read Host Index(s)CLI Fact Mirror + Host Organisation, no longer read CLI It's an active runtime. `readSession`, and does not depend on whether the old list/query Cache contains the current task. Archived history opens the title directly and can still be readable. Only existing optimistic metadata are used when the index is not available, and no new fact-writers are added.
- Details read from existing active-task hook owns; Listen to current workspace list changes, already taskListVersion And projects reread. Request service/attachment + workspaceKey + taskId Segregation; The latter requests priority, and toggle or unmount the late delivery result. Failed log, cannot fill the current task with the previous task title or restore the title CLI.
- Auto-archived, seven days retroactive and unread CAS No change. Host + only when new results are accepted by the project tree workspaceKey + taskId From `archived=false` Turn into `true` Mission, call in already. `removeTaskState` Clears the selected state/details of this window; The same effect is maintained for manual, automatic, and other filings. (a) Not treat first reading of archived records, offline absence, removal of project entry or failure response as an archive event; It is clear that the history of the archives is still available. Read while in transit, if a navigational submission opens the task (same) workspaceKey + taskId) is based on the subsequent navigation and this round is not cleaned: the project tree reads single-flight, the new changes during reading are queuing only to the next round, so the accepted snapshots may have expired (e.g. filing, cancellation, opening in a single reading sequence), clean-up cannot be withdrawn, and the updated navigation (2026-11-06) cannot be replaced with expired snapshots, PLM-EXT-P3C Run-time evidence.
- Quits the current details to the original working-space draft when the automated archive occurs and does not automatically select the next task with the same name. Navigation and drafts are still owned by the current session UI store; The project reads the book compared to only two snapshots that are accepted, without perpetuating the second arcchived or adding a new sync timer.
- CLI/Host schema, migration, owner/lease The news-flow agreement remains the same. Remote metadata pass existing scoped service/attachment Desktops remain continuous, cell phones remain. shared-host + replayable; Archive cleanup does not send stop/delete CLI Command.

```text
CLI facts -> Host tasks-index <- Host archive command / automatic archiving
                 |                              |
         getTaskMeta + change event readTree has accepted the result
                 |                              |
           Current task details title false -> true -> removeTaskState
Text: desktop continuous / mobile replayable, each restored along with the original V4 subscribe
```

Receiving and Inspection: AMT01 Read real titles before the cold history body is restored, rename and sync; AMT02(2026-09-14 rewrite) an old read with the same name + an old unread one, read seven days after opening the archive, changed the scan and left the list; (a) Click on the unread one, keep it open and in the column, and the other one remains unchanged; AMT03 Archival history visible open for reading, absence of lines/de-link/late queries should not misclear the current selection; AMT04 A remote idity, switch jobs, and unstrung return unstrung titles/archives. Single time series and isolation for coverage; pending E2E Overwrite Real Host/SQLite/renderer, desktop and cell phone/distant execution evidence are reported separately.

### Automatic archive trigger point detached from UI action (2026-09-14, maintainer)

User decision: The task of conformity should have disappeared from the list and the decision whether to archive cannot be triggered by a "click on a session". Before the trigger point was hung on the project tree query `readTree` Top: click on old unread tasks CAS Clear Unread Zoom Sidebar Press taskListVersion Refresh readTree Do it as you please. archiveInactive The task just opened is archived and exited within 1 second, and the user senses it "can't open" (`sess_aa1fce05…`,2026-09-14 CDP Rewinding).

- The trigger point should read Host Time Scanner `packages/services/src/project/autoArchiveScheduler.ts`): once the service assembly is completed and every 5 minutes thereafter (2026-09-15 reduced per hour); `taskAutoArchiveEnabled` / `taskAutoArchiveOlderThanDays` Sweeping as soon as change. Scanning of serials and ongoing duplicate requests for scanning combined into one clean-up; desktop-attached-remote Don't start, far-end Host scans its own library.
- `readTree` / `readProjects` Read-only, project services no longer held `autoArchive` / `beforeRead` (b) Entry points; Click, refresh, switch jobs without changing any arcchived.
- (a) The sentence remains unchanged; Still not exempt from the "work accomplished" (continues the 2026-09-11 decision): when a time-scanning hit the current details, the existing clean-up details of the tree false true exited as usual.
- Delete without launcher `workspace_task_list_changed.reason` Take Values `auto_archive` / `realtime_sync`.

```text
Setting changes──┐
Start the first round ──┼─► scheduler.scan() ─► archiveInactive(cutoff, activeTasks) ─► publishProjectChange ─► project tree false→true ─► removeTaskState
Every 5 minutes ─┘
Click on the task ─► setTaskUnread(CAS) ─► V4 subscribe (no longer enter the left link)
```

Receiving and Inspection: AMT02 To read: "Scanning and leaving the list with the settings changed; Clicking on old unread tasks is only unread, and the tasks are open and in the column "; The first round/spacing/set-up/string merge/dispose is covered by a single test.

### Auto-archiving criteria changed to purely time-based (2026-09-15, maintainer)

User saw 31 days ago. `error` The task is still on the list, and the ruling is "just on time, without prejudice to the ceiling". Current data: expired, read, unarchived CLI As a result, article 346, the old judgement (only used) allowed them to remain on the list forever; It is no longer a condition of protection.

- `archiveInactive` According to the judgement: `archived=0 ∧ pinned=0 ∧ deleted=0 ∧ cli_deleted=0 ∧ cli_updated_at < now − N sky ∧ host_id = Book Host` And then you're off the hook. `activeTasks`(syncer observed non-final session as a security pocket). `cli_updated_at` Yes. NULL No factual retention line is not satisfactory, it is not archived.
- The archive is unread. CLI The facts; The unreading tasks that are archived are still unread in the archive management.
- Scan interval of 1 hour 5 minutes; The trigger point is still the start of the first wheel, the timing, the setting change patch, and no UI action.
- Sets the page text file to "Auto-archivate jobs whose final active time exceeds the retention period; The top and running tasks are not affected."

Receiving and Inspection: AMT02 Replace the text with the following: "Set all read and unread tasks before the start of the 7-day archive and keep the old and the 6-day task behind it; "It is not clear that the unread tasks of 6 days ago were not read and were kept open."Repository Monopoly Overrided Excepted with Unread / Error / NULL Archive.

### Re-opening after restoration of automated archive (2026-10-14)

Users may have turned on the switch when the old version of the automated archive is not effective. (a) The restoration should not be based solely on old values in order to archive historical sessions in the first round of the upgrade scan; It has to be reopened by the user in the new edition.

- Set up the migration to add internal tags `taskAutoArchiveResetVersion: 1`. When the original settings lack the tag, the one-time mark will be `taskAutoArchiveEnabled` Placed as `false` , and write the tags, keep the `taskAutoArchiveOlderThanDays` and other settings. Could not close temporary folder:%s
- Reuses the full set of schema migration portals with the SettingService writing queue, file locks, rereading inside the lock and writing atoms. `get()` (b) To return after the long-term relocation has been completed; Scanning failed when writing failed, and the old opening value is not read to continue archiving. and read to not overwrite the new selection just saved by the user.
- (a) Following the re-opening of the user from the archive management, the settings are used to scan the submission event immediately; Reset, read and upgrade user selections for subsequent restarts. The migration tag is only for the migration setup, the scanners are still only consuming switches and days to hold, and UI has no new status or confirmation window.
- Each Host's SettingService only migrates its configuration; The remote task is performed by the remote Host. desktop-attached-remote Do not move remote settings for this machine. Desktop continuous and cell phone shared-host/replayable The borders remain unchanged.
- No changes to session data, no restoration of previously archived sessions, and no adjustments to filing, periodicity or retention days.

```text
Host first round/scheduled scan → SettingService.get → reread the old configuration in the lock
                                          ├─ No mark: Turn off the switch and write the mark
                                          └─ Marked: keep current selection
                                      → Persistence is successful → Return strategy → Decide whether to archive
User restarts → SettingService.update submission → Set event → Scan now
```

Receiving and Inspection AMT05: old configuration opened, there was an extended session cold start switch closed, number of days reserved, session still in place; Manually open old session archive; Once again, the cold starts thumping the switch and keeps it on. Single-checking of new configurations, old switches, duplicated migration, read-and-write, stand-alone host settings and migration of drop-downs failed; E2E Reuse AMT02 The isolation history, keeping pending.

Authentication: macOS Electron `desktop-e2e-20261014095631138-p83694-9cfbd531c2af7be8` 2/2 By covering old configuration cold start-up shut-down, real SQLite archive after manual start-up, second cold start-up reservation open, and existing title/top/unreadable path. The screenshot and the Post log confirm that only two extended sessions are archived after they are manually opened. Root increment single measure 1432 file / 16280 passed, 6 jumped, root/E2E typecheck, lint, architecture and fixure check passed. Real phone pairs. SSH/WSL and Windows/Linux GUI (a) Not known; The stand-alone Host configuration is covered by a single service test, which maintains the example of a pending.

## Sidebar search and view switching (2026-09-15)SBV01–SBV06)

This section covers the previous rules on "Timeline hidden entry, right-click sorting of items/tasks, reading old time preferences".

- Separate the navigation area (new task, automation, plugin market) from the list, using 1 px between the two sectors border-border/50 (a) Separating line, long-width extension over the 4px width area to the right of the sidebar, decorating not to receive a pointer event, without changing drag and drag size and interaction; Toggle the line hidden along the task list while changing the file view; Lists the head distance of 12 px and the bottom of the head to the scroll space of 8 px in the list. The list area has a stand-alone fixed head, which is not part of the navigation component and does not enter the list rolling and gradual packagings; The project/mission partition is independently rolling under the head. Header display title and search, filter icon rows: the overall title on the left shows the " Job list " (the partition title remains unchanged), and on the right, in the order of Search, ListFilter. Both icon buttons icon-sm(24px), icon 14px, button space 4px; General title used text-ui-lg(Default 16px) and secondary text colour text-foreground-subtle, partition title maintained text-ui-base(Default 14px) and text-foreground-subtlest. Search entry international. aria-label , click still to call the original Shell global search, do not show input frames or text with a permanent shortcut, and do not add a new search status or shortcut listening. The same layout is used for the theme of the bright and dark, desktop and mobile phones.
- Filter menus are only two entries, "by item / recently updated ", with the Folder / Clock icon shown on the left side, and the current view ticked on the right; Removes two sets of sorting options in the right button of the item partition, and the remaining items/tasks remain.
- By item: keep top, project, task partition, without showing Host grouping; (a) The project is manually sorted according to the current control-end complex identity preference; Tasks running/prewarming Prefer, run layer creation time backwards and taskId Winner, regular layer update time backwards. Item/not classified 5/+5, top 20/all/less.
- Recent update: remove all unarchived tasks from the same projectTree, including the history of topsing, uncategorizing and removing items from trees; Do not show items or host groups, restore today, yesterday, 2/3 days ago, this week, last week, this month, last month, earlier date titles, no stand-alone top zone, only once per line. Strict updatedAt Rewind, again. createdAt, taskId Rewind to complete. Host/workspaceKey/taskId (a) A stable final victory; Runs the state without changing the order. First screen 20, 20, 20, no number reset; Reenter the view from the front screen.
- Recent updates of the existing timeline double-line job style: first line status and title, top name (not virtual project name) of the job directory on the left side of the second line, relative update time and original meta information. No status jobs do not show dots, keep icon slots to align headings; Unread/ Error/run/top/cell activation follows the shared line rules. Line by line of line.
- The date title is shown only before the first entry of the adjacent date paragraph, which is sorted and divided by page, and does not include page breaks, does not duplicate the creation of task groups, and does not change the full task key. Date calculated by client 's local calendar and language (en-US Sunday's Sunday. zh-CN Monday week) is determined by calendar date to avoid summer error; Resumes when refreshing/rendering. The additional page does not repeat the same paragraph title, time changes can be repeated across the paragraphs and the line in operation is maintained by the full task identity.
- Selector and rendering layer visible receiver presentation mode to avoid re-routing the rendering layer to run priority. Sorting time only from CLI Mirror, do not modify the time from Host Organisation or Date.now (b) Derivatives; Pin does not affect the time order, archive exits both views after success.
- The only preference of the owner is in Project DirectoryProvider useProjectSidebarPreferences. Yes, I do. pixcode-project-sidebar-preferences New view = projectstimeline, default/unlawful values down projects; Continue saving expanted. old sort and pixcode-sidebar-task-preferences.sortBy Do not read, old fold save, Host position only for first torrents, the order of the item displays is saved on the control end order=[]hostId, projectId].localStorage The current window can still be switched if it is not available, and desktops/cell phones have a preference for each.
- View switching without changing the attribution of tasks, current tasks and items folding; The coposer project selector continues to share the directory and displays it manually in the order of the item, and does not respond to the sidebar view switch. None Host/CLI/RPC/SQLite Change.
- Local/remote task sources follow the original project tree visibility and do not create new connections or task caches for the list; Identity remains Host + (workspaceIdentity.trim() || workspacePath) + taskId. Desktop desktop-continuous And the phone. web-remote-replayable Keep it the same. shared-host Navigation and transmission boundary.

```text
User selection -> shared preference owner -> current client localStorage
                    |
Host readTree + CLI time mirror -> pure selector -> project list / recent update list
Search click / original shortcut key -> Shell -> existing global search
Task operation -> Existing Host command -> Authoritative tree refresh -> Current view re-derived
```

Impact: provision/ option-source / persistence. Navigation, ProjectTaskRows, View Selector, shared directory preferences must be checked; The project menu is a shared order consumer, and archive management returns only to line assembly boundaries. The code chart query failed twice because of an index error of unsolved_refs, this time following a true reference; The old WorkspaceSidebarItem / Group / Pinned / line projection seeds have been updated to the current sidebar entry. No new step owner, queue or sync strategy.

### Accepted and accepted

| Case  | Setup → Action → Assertion                                                                                                                      | Non-UI Evidence                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| SBV01 | Plugin Market Navigation Zoom Click to search icons/original shortcuts Zoom Search for the same global menu with only two correct platform caps | Shell callback / Keyboard Test                           |
| SBV02 | Expand/receive items and open tasks Switch View / Refresh Current Task and Collapse Reservations, View Restore                                  | localStorage Navigation stock                            |
| SBV03 | Items/not classified/deleted, top/run/archived, cross-host and routing tasks Recent update Pure time, non-duplicate, non-archiving              | Pure Selector fixture / Host Tree                        |
| SBV04 | Old created/updated Prefer and manual position load Ignore old sorting, coposer and sidebar items                                               | localStorage, number of times read in the same directory |
| SBV05 | More than 20 jobs More/ refresh/ time update/pin/archive Continuous break, rearrange, pin not moving, archive remove                            | fixture mirror and command results                       |
| SBV06 | Desktop and real phone shared-host Search/toggle/reopen Same Job Identity, Desktop tab/Host No increase in numbers                              | Host Process, Navigator Store, Identity                  |

Use the example first. manual-review/pending Re-enact quarantine. HOME, case-local fixture; Adds a non-model request to the pure list. The dark theme, 390px screenshot, is not a substitute for real cell phone authentication. (a) A confirmed cut: the global search range extension, the old sorting options, archive mixing, remote connectivity policy, model/provider combinations are not included in this change; No product issues to be determined.

### SBV Validation records

Desktop authentication:`desktop-e2e-20260915131918480-p99856-ceccb6286a056017`Adopted by 8/8; Ham SBV01–05, old project interactive and 1200/390px clear and dark thematic cut-off. Article 7 of the Single Test Document was adopted;`pnpm typecheck`,`pnpm lint`(47 already warning, 0 error) and desktop E2E Type checked through. Relative HEAD (b) Structure check 0 violations; Default relative origin/staging It still exists before work starts. `packages/ui/src/root/resolveConversationWorkspaceTarget.ts` The module attribution is not changed this time because of an error in the unsupervised document.

Cell phone authentication:`desktop-e2e-20260915133055419-p10183-be1302f33f03e81a`1/1 Adopted; Chrome for Testing at 390 x 844, hasTouch/isMobile Web, real. relay/shared-host Finish search, double view and refresh, reopen and continuously switch to keep the current task, desktop tag and Host/tab The claims were adopted. Use of isolation as an example HOME With an existing synthetic programme; The new entry is touch tap, and the next operation continues after the menu is closed. Take the host evidence and turn off the resource manager to avoid continuous sampling interference by the inspector to be activated CLI. Pass. `PIXCODE_E2E_BROWSER_NO_PROXY=1` and `PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE` Select to test browser straight-link, not closed TLS Verify.

Range description: Mobile phone evidence is real in browser touchscreen simulation shared-host (a) Link, not physical mobile phones; Windows/Linux Shortcuts are covered by a single test, not running on the corresponding operating system GUI. Cross Host Same Path/Same taskId Sorting identity is covered by single detection, not added SSH/WSL True validation. The default status architecture baseline issue is recorded separately and is not recorded as passing this increment.

## View file sidebar toggle effect

Click on the item "See the file" to move the item 's navigation to the left and the file tree to the right; Returns a reverse slide. Continue 200 ms ease-out . Transform action, two panels are kept during the switch DOM, the off-site panel prohibits interaction and hides assistive technology. Respects the dynamic effect reduction settings. The logical opening state is false at the time of closing, and the last file target is reserved only for the browser exit animation completion; Unmount the file tree after completion, release the directory watcher, cancel the job to refresh and discard the late result. Unmount immediately when the dynamic effects are reduced or no actual animation is performed, without the need to determine the life cycle of the operation by fixed timeout. Reopening the old unloading during exit will cancel the target to follow the workspace clean-up of the data layer; Late cataloguing remains abandoned by the original request serial number. Desktops and mobile phones share the same behaviour without changing the directory identity, theme or language.

## Task List Scrolling Edge

The project view and the time line are co-rolled in a rolling container, reusing the 24px mask of ScrollFadeViewport. There are no masks when the contents are not spilled; The top is fading, the middle is fading, and the bottom is fading. Recalculates after changes in the size of the contents or packaging, and the navigation bar and base account area do not participate in the mask. Keeps the list of original spacing, vertical scrolling, drag borders, desktops and mobile phones, and transparency of sharing deep themes, without adding colour or business status.

MR!2897 Mobile Phone File Navigator: authoritative session mapping and actual servicees registrations prove valid, and no session is required to save fields again. Workspace. `workspace-bridge-open` Use `fileTreeTaskId` and `taskHostId` Positioning credible missions cwd, cannot carry the selected tasks simultaneously `taskId` or draft project. Host Retrieving task directory preparation, no settings `initialTaskId`; The new Root cell phone opens the file tree initially, does not select the task, does not clear the unread. The old Root 's pending return request is still clean-up following the original submission. Close the file tree and clear the shell-bed-consuming opening request and remount the sidebar to the old entrance again.

## 2026-10-26 fork attribution to remote historical emptiness restoration

CLI fork submission with Host belongs to two individual submissions. Host received successfully or duplicated fork ACK Then, following the same workspace parent mission succession project and solidisation of the execution directory, the library will be closed successfully and the project will be completed. ACK returns the interface. Item ID does not enter CLI Agreement.sessions-index (a) The first intake uses the same father ' s job evidence and cannot be based solely on a catalogue fork project; Notification earlier than ACK and ACK Replay should not overwrite the user ' s modified attribution.

```text
CLI submits the fork → Host inherits the parent task organization state → returns ACK → UI opens
      └─ sessions-index → ​​The first intake inherits the same parent task (the order can be exchanged)
Restart → Host migration completed → CLI persistence parent chain → Cold subscription history text
```

A long-range mandatory project constraint, historical remote owner NULL Lines are incomplete handovers. The new version data migration only restores proven attribution: priority is given to parent tasks like owner, workspace, root; No parent quoted a stand-alone task can only match the only single undeleted root item. Zero or more matches, external parent assignments, no guesses, no automatic creation of items. Move only writing tasks.project_id With the first decision, the text mirrors, time, roofing, filing, unreading and executing directories are maintained. Follow-up CLI Factual intake can complete late arrival of paternity/project evidence.

Locally legal NULL, there are already non-empty belongings and cross-owner lines that cannot be redistributed by the current Host. Repeat start/ingestion, etc. Moves to the existing runner and watch backup, the old migration checksum remains unchanged.

Consolidation of compatible borders: `0010_remote_task_ownership` Retention 3.17.2 The act of relocation that has been issued does not modify checksum or rerun the move. Current Factual Ingestion and Fork ACK The first determination position follows: only the same owner remote records that have not yet completed attribution can be completed late to the evidence, and the attribution has been determined (including NULL The replay will not result in the re-enactment of the parent project. Create a reply query with the fork attribution reservation, each submitted along its own lines, without adding a second attribution status.
