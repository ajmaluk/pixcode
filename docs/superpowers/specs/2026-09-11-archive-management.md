# Settings: Archive management

User request: Set up data and statistical archive management. Layout reference screenshot "archived chats ": title/total deletion, search, sorting and project selection, item group title/number/more, task title/time/deleted/cancelled in card. Project candidates and clusters must use virtual projects instead of cwd.

## Conduct and boundaries

- The page name and the top page title are " Archiving Management ", which is before the automatic archiving settings; The list is entitled " Archived Sessions ". Show Host only readTree The arcchived line; CLI Delete mirror excluded deleted task, not from sessions-index Lines.
- Automatic archiving settings are placed at the top of the Archiving Management, before the archived chat list: " Autoarch old sessions " and " Archive retention time " are kept in the same settings, and both are removed from the general pages. Continues the existing settings and 3/7/14/30 day options. 2026-10-19 cases of default closure, 30 days; Days are not covered. Selecting and saving the duration is also allowed on closure, and only configurations are saved and archives are not executed during closure; Starts and executes by saving time. Use settings change patches for change while opening, and archived sessions do not automatically resume with change of time. From 2026-10-14, the old configuration was put in one-time position, closed, reserved for days, and only after the user was re-opened; See you on the relocation contract. virtual-project-design , "Re-opening after restoration of the automatic archive". The Chinese, Chinese, dark and narrow screen layout follows the public settings line.
- (a) The "sessions" are used in a single fixed text on the page, covering automatically archived labels/descriptions, list titles, searches, quantities, loads/empty/failure tips and confirmations; English corresponds to session. The user custom session title and the item name are displayed as they appear. Synchronising "%s" archives.nav, list still used archives.title; Shows only adjustments, does not change the status owner, command, protracted or failed semantics, does not migrate.
- Default update time/all items, search headings (without case-sensitive); The user specifies that the middle dropdown is " sorted ", which provides only the time of update, creation, and is in reverse. Search and project filtering for access.
- Reuse public select: the trigger box shows only the current option and lower arrows; The Sorting Method labels are placed on the left side of the sorting box, and do not show sorting or project decoration icons. Sort labels externally associated with Select, keep keyboard operations and accessable names; A narrow screen break, a middle English and a dark theme remain available. Only adjusts the display, and the screening status continues to be held by Archive ManagementContent, without adding a component or a status synchronized path.
- Grouping and Selecting to Host + projectId To key; Host does not merge with directories of multiple items, different from the same name. Displays the item name, which is attached to the host name at a remote end. None projectId Show " Not classified "; The container has been deleted from its name and " removed " marking, and the project is not resumed or changed. Candidates come from the same tree and contain deleted containers and unclassified ones that are still archived.
- Time Displays the currently selected sorting CLI updatedAt/createdAt, the descending order is stable, the title is single-line omitted, complete textable; The first 50 bars in the group show an increase of 50. The quantity matches the batch operation with all the items, without limiting the rendering page.
- All archive groups (including uncategorized, removed items) are by default closed and display folded arrows on the right side of the name; The name shares with the arrow the expandable keyboard button, and the number and more menus are kept independently. Reuse public Collapsible, chat cards, line buttons and Show More are only constructed/mounted when expanded and immediately unmounted. Each Host+projectId The corresponding ArchiveGroupCard owns the page open independently and maintains the grouping in the result while sorting/screening; New or re-enter page grouping is by default closed, and search is not automatically started. The number of articles loaded follows the number of words in this page group; Quantity, search results and batch operations do not depend on folding or DOM , do not add a durability preference.
- Cancel/delete files in each line; More menus for group cancellation/deleting; All top right deletes for the current search/screening result. Both deletions need to be confirmed, and a clear number and operation cannot be revoked from UI; Do Not Change CLI There are soft delete semantics. The regular candidate status during the confirmation period does not allow for the inclusion of subsequent additional matching items.
- Only one operating batch at the same time on the same page is disabled by the button. (a) The order is given on a case-by-case basis and the UI status is successfully cleared and eventually updated; Partial failure reports of success/failures remain in the authoritative tree and cannot be misadventured, roll back or falsify all success. Cancel confirmation without an order. Expiry/cancelled archive/deleted target is no longer included in execution.
- Local and online remote sharing of pages, offline without forging session caches or opening for read-only Agent; Offline items are identifiable but non-operational offline indexes. Loading/empty/no search result/reading failure is presented separately and failure is retried. A step refreshs the original request serial number and does not add a synchronized timer.
- DESIGN.md the semantic colour, text-ui (a) The word and component reuse; Darken, keyboard operation, medium English, narrow screen available, narrow screen filtering line breaks. The cell phone has been used to create a runtime for the archive page.

## Archiving linked to a time job

When a session is newly archived, suspend all active time jobs that are directly tied to the session under the original source, full working area identity. Manual, bulk, backstage automatic archiving and consistency of existing tools, remote control of access; Maintaining access to existing archives and candidate ranges, without retroactive historical archived sessions.

Unfile does not restore a timed task. Users can manually start a time job while the session is still archived; Repeat filing requests, back-office scans or applications restarts without suspending it again. (a) The rounds identified, queued and under implementation remain enforceable; The suspension only prevents subsequent recognition.

Common list of connections, boundary submissions, state flow and acceptances[Pause binding tasks while the session is archived](../../automation-edit-status.md#pausing-bound-tasks-when-a-session-is-archived). This section does not change the deletion rules for sessions as they already exist below, nor does it add a new notification or management interface.

## Structure decision-making

Archive UI belongs to the existing managed project-sidebar/ui Module, open through index Archive Management; Sets the navigation to register only the entry. Project DirectoryProvider is upgraded to RootWorkspaceContent, sidebar, coposer, settings; Embedded Provider Re-use already owner, independent shell is still in use and cannot be executed many times useProjectTree. Host pipe projects/roots/archived; CLI Manage existentiality/title/time. UI search, filter, fold, page break, confirmation of snapshots and in transit batches only.

```text
Host readTree -> single ProjectDirectoryProvider -> sidebar/composer/archive settings
User filtering -> pure derived grouping (Host+projectId; task address is still workspaceKey+taskId)
Confirm fixed candidates -> existing Controller.mutateTask / TaskService
             -> Host archive=false or CLI delete -> Index event -> Same tree refresh
Desktop: continuous original link; mobile phone: shared-host + replayable original link
```

(a) Job-operating address/routing reuse of a module in which the profile adage is shared with the archive page; remoteSessionId I'm not sure if I'm going to be able to do this. sourceServerId Take it from the unified education parser, not by road. No new agreements, schema, migration, persistent caches or accypt queue.

Auto-archiving cards are combined by SettingsPage in archives partition, setting values and echoes continue to be held by SettingsPage, and SettingsService remains a lasting authority; project-sidebar . The query/list component does not take over the status. Save successfully to update the page and fail to follow the original settings operation feedback. Host scan schedule, remote configuration domain, desktop continuous and mobile phones shared-host/replayable (b) The boundary remains unchanged; Cell phone does not add a new settings entry.

```text
Archive management settings card → SettingsPage original callback → SettingService.update
                                      ├→Original Host scanning schedule: exit if closed, scan based on the number of days saved if enabled.
                                      └→ Saved successfully → SettingsPage updates display value
```

## Impact analysis and testing decision-making

| Item                     | Conclusions                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Level/Model              | presentation, option-source, validation, commit-effect; planning→implementation                                                                                                                                                |
| Check the entrance.      | SettingsPage/navigation/config; RootWorkspaceContent/WorkspaceShellLayout; ProjectDirectoryProvider; Tasks archive/delete Command                                                                                              |
| Co-sources/discrepancies | Three directories of the same source; The archive page only contains the deleted container; Sidebar does not show archive, coposer does not show deleted containers                                                            |
| UI Surface Matrix        | Sets the filter: Draft page tree pure projection; Lines/groups/All Actions: Confirming existing commands and en route Host/CLI; Sidebar: Same event refreshed, navigation unchanged                                            |
| Owner/Drop Point         | Query and Preferences Provider; Archive by Host tasks-index; Delete By CLI mutateSessionFacts(b) Mirror images; No new destination.                                                                                            |
| No Variables             | workspaceIdentity Segregation, Host+projectId Grouping, old cwd unchanged, no change of time/title, no writing of counterparty library, continuous/replayable Separation                                                       |
| Codegraph                | explore SettingsPage/createSettingsPageConfig/useProjectTree/mutateTask, planned depth 2; returns twice table: Unresolved_refs, index not available, instead of restricted source code/rg. No call analysis claimed successful |
| Flowing                  | Old surface.project-task-list Still point to deleted grouped/workspace Node as a historical drift record; This time only the new archive entry and the existing authoritative port will be registered                          |
| Relationship hierarchy   | must-inspect: Sets the entrance/sharing tree/command; should-inspect: Sidebar/composer; invariant-only Two libraries and stream; evidence-only: fixture                                                                        |
| Do Not Expand            | provider/Tools/messages/queuing do not change archive management; Do not do full-time Carttime, and do not add runtime requests                                                                                                |
| Optional Clarifications  | Users specify the middle dropdown as sorted, updating only the time/time of creation; Remove all ranges using current filter results, confirmation box clearly displayed number                                                |

| Case  | Setup action confirmation.                                                                                                                                                                                                       | Status/evidence                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ARM01 | Set up data and statistical portals, multiple virtual projects shared cwd, long headings, uncategorized, deleted search/time sorting/screening of project clusters/number/candidatures only for virtual items                    | accepted; unit + pending E2E                                                |
| ARM02 | Archive line cancels archive indexing Archived=false, page disappearance, sidebar recurrence; Delete Unaltered, after confirmation CLI Time_deleted and mirrored deleted, refreshed and not resurrected                          | accepted; unit + pending E2E                                                |
| ARM03 | Search/project filtering group/full batch action only handles confirmation matches; Repeat click to execute only once, fail to keep and report and remain outside                                                                | accepted; unit + pending E2E                                                |
| ARM04 | The same projectId/Tasks ID/The real path is different. Host's route is complete. identity/source/attachment Reservations; Local and remote isolation                                                                            | accepted; unit; Real remote/cellular GUI Pending                            |
| ARM05 | Long title, 50+ list, Chinese English, 390px, dark search/more/button/roll available                                                                                                                                             | accepted; unit + E2E Share renderer, do not pretend to be a cell phone pair |
| ARM06 | By default, all mouse/key drives are expanded and all sets are mounted only on spread groups; The number of folding groups and mass actions remain fully valid                                                                   | accepted; unit + pending E2E                                                |
| ARM07 | General pages with no automatic archive item archive management default close/30 days close to switch and save the length of the time, and use the saved time after refreshing the window open; Could still change after closing | accepted; pending E2E; Reuse ARM05 Layout Overwrite                         |

E2E Fire! manual-review/pending, fixure is quarantined HOME/Creation of workspaces; No model for historical data only, provider policy=none. (a) The function and mass synonym are determined by the user ' s request and by the existing order; I don't know what to do with it. formal-proof Message status group clippings. No promotion formal/Docker, wait for manual review.

### 2026-10-19: Default 30 days, preset time at close

The default settings, SettingsPage Initial/Default Values and Host Scan Default Values are unified to 30 days, without moving the number of days. Removes the disabled binding of long drop-and-drop frames and switches; Continues to save through the original SettingService, scans out on close, opens up and reads the already available values, without adding a new status or synchronized path.

Start with the new default asserted, and the old realization of the schema and setting service returns 7 days; Old desktop built ARM07 Unable to use the "Close Down Box" assertion failed. Run after change `desktop-e2e-20261019062710421-p61805-cfee647173bf3a00`, ARM07, ARM08, ARM01/05/06 A total of 3/3 passes: by default close/30 days, 7 days on closure and refreshing, 7 days on opening, 14 days on opening, 30 days after re-closing, no existing archives restored; c English x Darkness x 1200/390px layout validates and checks the screenshot. Use example to keep pending, with narrow screens different from real mobile phones/remote host authentication. Additional to the old build ARM02/ARM03 The elimination of the archive examples has failed, and these actions have not been modified and are not included in the range of adoptions.

Authentication: root/E2E Typecheck, fixure check, format check, structural check (0 violations) passed; lint 0 errors / 188 warnings. Run a single impact measurement from the start of the task, select 1432/2496 file, 16152 passes for the first time, 2 failed, 6 skips; ♪ Losing all the way ♪ subagentsService Tests, both. afterEach Clean up timeout and subsequent temporary files ENOENT, the file is fully rerun 29/29 through. No changes were made to the example or to ease the time lapse, and the first batch was not recorded as fully adopted.

## Validation Results

Validation: 12 related single files / 67 passed; Eventually, Electron. `desktop-e2e-20260911073549408-p8673-2d528e9e7a8486a5` 3/3 By including real creation/renewal inverse sorting, virtual project filtering, unarchived return, deleted confirmation cancellation, CLI Time_deleted with Host cli_deleted, re-opened durable results, search range batch deletions, grouping unfiled, and 1200/390px clear and secret screenshots and spill checks.root typecheck, E2E typecheck, fixure check, Lint (48 already warnings / 0 errors) and architecture doors (baseline 0/ new 0) passed. Real cell phone pairs/distant end Host/Windows/Linux Not running, cannot be replaced by a narrow screenshot.

Add a syntax to archivesurface, share directories owner and task attachment relations; YAML No duplicate ID, new teds files/signs exist. Four suspended references and HEAD Exactly the same, no new additions were made at this time; The codegraph scan is still not available due to index error and the static check was not written into a chart call analysis.

### 2026-09-15: Simplified screening controls

Two lowers were returned to public, Select, and this is only adjusted. project-sidebar/ui , removes the icon and sorting label from the trigger box. Filter status, command and desktop consinouous/ cell phone remain unaltered.

The real Electron operation, which was achieved, was intercepted by adding a new "Sorting Box Shows Current Values Only" assertion; modified `desktop-e2e-20260915045116820-p26982-f2a50b4911fb90b8` 3/3 The assertion is made by 8 screenshots and frame/chart positions containing keyboard sorting, project filtering, archive/deleting regressions, and Chinese x plain and dark x 1200/390px. Relevant Single & 2 Files / 8, root typecheck, E2E typecheck, fixure check, Lint (48 already warnings / 0 officers) passed.

This relative HEAD (b) Structure check 0 violations; Default relative origin/staging The inspection is still reported to the branch. `packages/ui/src/root/resolveConversationWorkspaceTarget.ts` Unregistered managed module, consistent with start-up baseline. Real cell phone pairs, remote end. Windows/Linux Not running; The narrow screen evidence only comes from shared renderer.

### 2026-09-15: Removal of decorative icons and expansion of Carton positioning

Removes the icon before the sort label and before the item selector, following the user 's subsequent request, and maintains the sorting text and the public Select drop-down arrow. Synchronize Update E2E, the filter bar keeps only the search icon and two arrows. A net decrease of 4 lines in display codes; No changes to the public Select or list rendering policy.

Real Development Window (CDP (9229) Capable recording of Carton: 42 archived project groups cumulatively mounted 1,142 lines, approximately 17 million DOM Node.`ArchiveGroupCard` The 50 restrictions only work on each project, and the number of people who are not allowed to work in the country is not limited to the number of people in the country. `ArchiveManagementContent` Still render all groups at once, so there is no limit to the size of the entire page. Radix Select expands with a scroll lock style and changes the body `pointer-events`; Timelines show wide range `UpdateLayoutTree` Styles are recalculated, and call anchors are located in the Select Positioning and Scrolling Position. The icon can still be stable after it has been removed.

No, I'm not. CPU Three repeat measurements for profiler (pointdown next frame):

| Current Filter | Mount Archive Line | Sort Menu (2 Options) | Item Menu (43 options) | Recalculating Styles Time-Screen |
| -------------- | -----------------: | --------------------: | ---------------------: | -------------------------------: |
| All items      |              1,142 |             406–416ms |              461–487ms |                        384–405ms |
| Single items   |                 18 |               59–62ms |              106–107ms |                          47–52ms |

To select only the list nodes from existing items against keeping the same menu options; All the projects were resumed after the survey. The main bottleneck is that the size of the list magnifies the cost of changing global styles. Follow-up should assess the entire page of virtual scrolls and limit the actual mounted off-screen entries; Only icon modifications and reason positioning are completed during this cycle, and no unauthorized changes to the rendering policy are made. These figures are derived from the current development construction and do not represent production packages or other equipment benchmarks.

```text
Click Select → Scroll Lock / External Click Lock → Mass Archive DOM Style Recalculation → Measure Menu Position → First Frame Display
```

Authentication: Electron `desktop-e2e-20260915045706636-p29422-d491265af9e775d1` 3/3, relevant single measurements 8/8, typecheck, E2E typecheck, fixure check, Lint (48 established warnings / 0 officers), relative HEAD Structure check passed. Existing branch structure registration problems and real cell/phones Windows/Linux The boundary was not verified as in the previous round.

### 2026-09-15: Archive group default folding

By user decision, the default folding, mounted at the time of roll-out is used. ArchiveGroupCard reverts to public Collapsible, with the right-named arrows expressing the state, which is held only by the example of the group; Chat card and line elements are constructed in an open branch and are immediately unloaded. Titles, numbers and more menus remain available, and group pages keep progress on this page. Shows a net increase of 27 rows, no new durability, protocol, operational state or remote link.

```text
Enter the archive page → all groups open=false → only mount group title/number/more
Click the name or arrow → current group open=true → mount the group paging chat
Click again → current group open=false → uninstall the group chat
Batch commands → original matching data → existing Host/CLI commands (not dependent on mount status)
```

Check three times under the same real development window, same 42 project group, the default mount archive line dropped from 1,142 to 0, while the menu was open DOM About 2,800-2,900. Sequencing from 406-416ms to 66-74ms, project Select from 461-487ms to 90-124ms; Styles are recalculated to 58-64 ms. Manually expanded groups are mounted as required, and the results represent only the current development window measurements.

Validation: the prewritten default does not mount a single test to fail when old track 50 returns; Modified Single Test 8/8, Electron `desktop-e2e-20260915060232956-p48402-9950aaaf3bc92911` 3/3 Adopted. Override independent roll-up, and no action after keyboards are closed DOM, more menus are not expanded, new filtered groups are defaulted to collect/reserve group status, folding group batch deletions and cancel the archive real repository, and the Chinese English x 1200/390px x collect/ expand a total of 16 screenshots. Screenshot and group-by-group click to wait for the real animation to be completed, without a fixed delay. root/E2E typecheck, fixure check, lint (48 already warnings / 0 errors); Relative HEAD Structure 0 violation. The default branch still exists. unmanaged-file Problem. Real phone pairs, remote end. Windows/Linux Not known.

### 2026-09-15: Autoarchy Settings for Migration to Archive Management

Moves the whole setup from GeneralSectionContent to the top of the Archives partition of SettingsPage TaskAuto ArchiveSettings with the original ArchiveManage. The cards have no internal status and the settings for reading and saving still go from SettingsPage; Reuses the narrow screen stacking of public settings and the original Chinese-English script to fill the control with access to the name. ui module display changes only, product code net 22 rows, unchanged project-sidebar Contract, Host Schedule, Endurance Key or Protocol.

Add first ARM07 This was followed by an old operation, which failed because of the fact that "conventional" cases were still automatically archived. Modified Electron `desktop-e2e-20260915071025117-p90265-99d42137cf736fb1` 4/4 By: general removal, display of top of the archive page, opening and refreshing of 14 days, disablement and length of time, and existing archive list operation and medium English/black/black/dark/390/px layout. Electron after the original auto-archive scan takes the example of synchronizing access `desktop-e2e-20260915071146456-p91125-9eaca16185a5fcc7` Pass, verify old job archiving, top protection and recent job retention.

Relevant monometry 4/34, root typecheck, desktop typecheck: e2e Two fixture check, Lint (48 existing) warnings/0 (b) By the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, and the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the Republic of the Republic of Macedonia, and the President of the Republic, the President of the Republic, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Congo, the Congo, and the Republic of the Congo, HEAD Incremental architecture 0 is not in compliance. The default branch-wide check is still available before work starts `packages/ui/src/root/resolveConversationWorkspaceTarget.ts` unmanaged-new-file Block. Real phone. shared-host, Fear Host and Windows/Linux GUI (a) Not known; A narrow screen only represents a shared renderer layout. Keep using examples.

### 2026-09-15: Title of the archive page

Restores the public setting header, using Archive Management, and the list maintains a separate " Archived Sessions " title. This will result in the exclusive hiding of the Archives header, where the title of the page will be mapped as a list header and the automatically archived card will be moved to the top without a page header. Remove these two exceptions and reuse the public page; The archive exclusive English-language file is unified into a session/session without replacing user content. ARM08 Covers the title by setting above the auto-archiving, fixing the text and deleting confirmation; Reuse ARM05 , the Chinese, the bright and the dark, and 1200/390px layout validation.

Validation: developing windows CDP 9229 Reconfirmation of page with Chinese text. Electron `desktop-e2e-20260915-122925-103` 5/5 Adopts, covering the header position, search/quantity/no result/deletion confirmation, setting the landing disk and existing archiving operations, and the Chinese English × plain and dark x 1200/390px x folding/expanding a total of 16 screenshots; Autoarchy Scan AMT02 Yes. `desktop-e2e-20260915-123058-715` 1/1 Adopted. Relevant single measurement 3 documents/21, root/E2E Typecheck, two fixure check, Lint (47) warnings/0 (b) By the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, and the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the President of the Republic, the Republic of the Republic of Macedonia, and the President of the Republic, the President of the Republic, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Republic of Macedonia, the Congo, the Congo, and the Republic of the Congo, HEAD Incremental architecture 0 is not in compliance. Product changes are limited to 4 files on the ui display floor, net of 0 rows; Status owner, sequence of events, desktop continuous and mobile phone maintain the original contract. Default that the entire branch structure is still pre-construction resolveConversationWorkspaceTarget.ts (b) Unsupervised documentation; Real phone. shared-host Host, Windows/Linux Not known. Keep using examples.

## 2026-11-04: Archive session permanently deleted

This section replaces the soft-drop semantics of the previous archive management for individual entries, grouping and the current selection results. To achieve the use of pre-screening, secondary confirmation and physical clean-up. Archiving cancelled, general session deleted, project management and sharing management maintained the same semantics. For the scope of the certification, see the end of the text.

### Requirements and clarification records

| Decision-making | Confirmed conduct                                                                                                                                                                                          | Source                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| PD-D1           | Archiving management, where existing, is harmonized with "Remove" and actually removes session data without leaving a soft-deleted entry                                                                   | User confirmation                                            |
| PD-D2           | (a) To retain the independent fork created by the user at his own initiative; Confirm that the box clearly reminds them that they still have their own dialogue elements                                   | User confirmation                                            |
| PD-D3           | (a) Prevent deletion of the item if the root or ancillary session is still active and the user stops the task; Do not automatically stop or kill the process                                               | User confirmation                                            |
| PD-D4           | Annexes that are still quoted in other dialogues may be retained, with each reminder given in advance; The whole original conversation cannot be kept and the user is not required to remove the reference | User Correct                                                 |
| PD-D5           | Share-sharing independent management has been published and this operation does not call for shared queries, disables or delete interfaces                                                                 | Final user decision, covering previous association proposals |
| PD-D6           | (b) Reconfirm that the elements that can be deleted, retained and could not be deleted are listed; The reason for the anomaly is itemized and the user confirms the actual scope accordingly               | User confirmation                                            |

### Data coverage and commitments

"Permanent delete" means physical removal of the current PixCode The records stored in the session and the exclusive files that can be deleted do not provide for revocation or recycling. It's not just about writing. `time_deleted`.(a) Not to commit to a level of forensic removal on disks; The functionality is not extended to complete equipment privacy, backup management or sharing management.

| Object                                                                          | Processing                                                 | Boundary                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Target Root Session                                                             | Delete                                                     | Title, message body, tool logs, editing/backward branch of a session, input history, queue, todo, usage, session/workflow storage etc. cleared by actual attribution                                                                       |
| Subsidiary Session                                                              | Remove with Root                                           | Retitle: side question and answer, subagent, workflow sub-session and session_task_link; Not along all parent_id                                                                                                                           |
| A stand-alone fork created by the user on its own initiative                    | Reservations                                               | Delete cascades not by pointing to the target; It still has a copy of it that it keeps.                                                                                                                                                    |
| No external references to session attachments and tool products                 | Delete                                                     | Handle Only CLI Manage session storage ranges, not delete according to any file path in the message                                                                                                                                        |
| Attachment/Protect that is still retained as quoted in session                  | Keep the required documents and index required for reading | Listing the names of the documents, the reasons for their retention, the number of references; The session is quoted in the access column. The original session body is still deleted, and the entire session is not kept as an attachment |
| CLI Session exclusive execution document and model-io                           | Delete                                                     | Reuse cli/{exec, agents, sessions}/<sid>, debug/rollout Next Session model-io Controlled clearance range of files                                                                                                                          |
| Host Job Index and Client Cache                                                 | Clear target content and references                        | Includes title, searchable_text, Meta_json, group members, selection, draft, history and preview caches; The list cannot be hidden only                                                                                                    |
| Project, Workspace documentation, Git/worktree, cataloguing points and memories | Reservations                                               | (a) The session deletes the title to the directory without deduced; Discretion protocol not accepted                                                                                                                                       |
| Published share                                                                 | Reservations                                               | A fixed statement that "a shared share has been released and the shared link continues to be valid"; Do not query the number of shares, do not create cloud to remove dependency                                                           |
| Export copy, backup and mix application logs                                    | No connection.                                             | (b) A fixed scope description; No user files are scanned, no historical migration backup is changed. Manually restore the vault backup may bring back content, so no channel can be claimed to be unrecoverable                            |
| Delete evidence needed to prevent duplication of execution                      | Minimum metadata can be preserved                          | Only identity, operation ID, phase/version, etc.; No title, body, annex or original snapshot may be retained. By CLI Session_prorge and Host task_prorge save                                                                              |

Retention of annexes is an exception explicitly identified by the user. The successful result must be written "The session has been permanently deleted and the X annexes still cited" and "All relevant data have been emptied". Deleting database lines does not mean that database files are immediately downsized and no session-by-sessions are added VACUUM, and the database logic subtotal is not used for this release disk space.

Sessions that have historically been softly deleted and that are not visible on the current archive page are not automatically included and are not cleared in bulk at upgrades.

### Second confirmation of bullet windows.

Re-use public confirmation of bullet windows versus DESIGN.md , the semantic colour, the font, the keyboard, and the responsive rules. No new page-wide data management interface; The normal individual path is kept short, with a detailed list displayed when exceptions are made.

1. Click on a single item, group or all entry points to freeze the current matching full identity collection. (a) Collapse of groups, with no limit on the number of break-ups; Search after button Use "Remainly delete filter results..." and "Permanently delete all archived sessions..." when there is no search. The bullet windows show the exact scope and number.
2. Opens a second confirmation window and then searchs inside the bullet window for a pre-deletation check for the actual owner. Show completed/total during the check, permanently remove buttons to disable and unallocated; Unread, failed or offline cannot be considered as empty records or as zero references.
3. The bullet window is in three parts. All abnormal defaults are visible, long lists rolling independently; While a large number of normal projects can be folded, the totals and anomalies cannot be hidden in the fold.

| Regional               | Presentation                                                                                                                                                               | User Meaning                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| \_Other Organiser      | Number of enforceable root sessions and associated items/equipment, ancillary sessions; Messages/internal history, deletable attachments and exclusive file categories     | Confirm that only this fixed assembly is authorized.                                                 |
| \_Other Organiser      | (a) Fork of independence; The name of the annex and the reasons for the reference; Fixed scope description of workspace files/dirty level data, sharing, export and backup | It can continue, but it is clear that these elements will not be deleted                             |
| This cannot be deleted | Session title, item/equipment, cause: running, offline, no permission, old version not supported, cancelled archive, list check failed, etc.                               | This shall not enter the implementation pool; Do not provide "ignoble protection to compel deletion" |

Button text file is "Remain delete N Sessions" and N only calculates the enforceable root session, without mixing internal sub-meetings or preventing entries. Confirmation is prohibited at N=0. Partly enforceable states explicitly that "other M sessions are not dealt with this time". The default focus is canceled, Enter should not be missubmitted by opening a bullet window. Use the existing double confirmation without adding input passwords or multiple layers of continuous confirmation.

Icon (numbers and filenames are examples only):

```text
Permanently delete 3 archived sessions?
These sessions will be permanently deleted from the current PixCode store and cannot be undone.

will be permanently deleted
  Messages, internal history for 3 sessions, and 2 subsidiary sessions
  8 attachments that are no longer referenced, session-specific execution records

will be retained
  diagram.png — still referenced by "Project Fork"
  1 independent fork - copied content in the fork remains
  Workspace files, directory-level memory and checkpoints
  Published share — the share link remains active
  Export copies, backups and application logs - not included in this cleanup

Cannot be deleted this time
  "Build Verification" / Sample Project - The side task is still running, please stop it first
  "Remote Research" / Sample Device - Device Offline

[Cancel] [Permanently delete 3 conversations]
```

Successes, retentions, skippings, unfinished results reported as itemized. The absence of failure entries also suggests the number of shared attachments actually retained. The failure details are left in the archive management for retesting, and cannot be only instantous. Page close does not undo the authoritatively accepted deletion.

#### 2026-11-06: Pre-inspection conducted in bullet windows

The site logs confirm that the pre-testing took several minutes. CPU The sample is down. CLI , and the SQLite Reference Scan; The confirmation box will be opened until the whole batch pre-check has been completed, the page is disabled and the user cannot see the progress or cancel. The full number of individual articles, groups and filters shall be shared as follows:

```mermaid
stateDiagram-v2
    [*] --> Checking: Click Delete to display the pop-up window first
    Checking --> Checking: Update the checked quantity
    Checking --> Waiting for confirmation: All results arrive, three lists are displayed
    Checking --> Canceled: Cancel, Escape, Mask or Page Unload
    Waiting for confirmation --> Canceled: Cancel or unload the page
    Waiting for confirmation --> Deleting: the executable quantity is greater than zero and the user explicitly confirms
    Canceled --> [*]: No longer check next item, discard late results
```

Confirms that the bullet window stock has the cancellation signal and display life cycle of this inspection; Archive hook has fixed targets and pre-check results. Battery window submission DOM Then the check is started without a fixed delay. Unleashing immediate release of page operation without waiting for release-only reading RPC Return; The result is only effective for the same request that remains open and cannot be covered by the subsequent bullet window or trigger for deletion. (a) The component unmounting cancels the unrecognized request; The deletions that have been confirmed and accepted are still completed under the existing contracts.

(a) Expiry of the current boundary: stop pre-screening of follow-up sessions and discarding of the outcome in transit; Existing Single CLI The synchronization of the SQLite scan did not cancel the agreement, and one of its launches will still be completed, and the scan will be stopped immediately without the declaration of closure of the bullet window. The check failed to list item by item and cannot be deleted; Partial results cannot be confirmed until they have been completed. Performance issues are separated from security confirmation, and a window response does not represent an optimization of full-scope scanning.

Return to the controlled pre-check stop point, verify DOM Showed, confirmed, cancelled, immediately effective, the next unspat, and late do not contaminate re-opened windows and cover desktop and mobile phone paths; No fixed sleep shall be used in lieu of stopovers.

#### 2026-11-19: Pre-screening one scan per batch

On site: Permanently delete 259 archived sessions with bullet windows parked for long periods of time at "0/259 in the process of being checked..." and other sessions were marked during the examination. Quote: UI pre-screens each line. CLI Every one of them is right. part/message/Enter/workstream journal and other 13 tables done once `instr(body,'pixcode-artifact://')` Full-table scan, and full-table reading fork and runtime access; The implementation phase and the writing lock check are then re-cleaned. Sync SQLite scan block Agent Event cycle, total of approximately NX13x3 full table scans.

Reform (persons in charge confirmed):

```text
UI (20 items per batch)
  └─ previewArchivedTaskDeletions(addresses[]) ← Update "Checked X/N" after each batch returns
      └─ Host: Grouped by the original source, the archive judgment is consistent with the single item
          └─ V4 storage/sessionData/deletionPreviewBatch { items[] } → { results[] } (in the order of parameters)
              └─ CLI: Each batch of roots shares one fork scan and one runtime presence read, up to two rounds:
                      In the first round, the owned tree is obtained based on the no-product check, and then a batch of 13 referenced SQLs are run on the roots with products;
                      Hits are attributed to their respective roots by the referenced session.
```

- Outcomes are independent: `{ preview }` or `{ error: { code } }`. Failure of individual items (unidentity, illegal IDD, etc.) does not affect the other items of the same instalment; UI still includes failure in "This cannot be deleted". Whole RPC In the event of failure, each of the batches was treated as a failure of inspection.
- The term "outside the tree" is still judged by the individual root view: the reference is not in the quoted root of the session, is external, and the same root is also a reference. Batch results are fully consistent with pre-testing for the same data (in thousands of years)sessionIds The blog, forks, references and their sorting, revision.
- ♪ The unmade thing skips ♪ ♪ some of the downed tree in ♪ CLI This root does not scanned references when there are no files in the storage and no attachments are left in the certificate. The reference may only point to the existence of the product; The product files have been lost and there are still in the vault. `pixcode-artifact://` When the text is deleted, it will not be listed as " Retain Annex ". Pre-checking, execution and writing lock check uses the same determination, consistent with revision.
- Single old method `deletionPreview` (a) The agreement with the enforcement is unchanged; Execute the same number as revisiting, running the state and reference, with a locking. Known boundaries: The root of the unproduced does not re-examine references in the writing locks. If the tree happens to be a new product and is quoted in another session after the file is listed in the execution phase, it cannot be found in the writing lock. Archive sessions are subject to a busy and runtime review, do not produce new products in this window, and therefore accept the boundary. Version deviation back: Old CLI Do not know batch method (%2)JSON-RPC At 32001, servicees called the old method to the group; The old Source does not know the mass method (`Method not found`) At the time of this group, Host calls the individual pre-checks; When the old Host does not know, UI calls the individual precheck.
- A single failure does not affect the same batch: the whole batch of the memory layer is re-checked for error (e.g., the deletion of the certificate damage) and only the root of the failure is recorded as a single error.
- (a) The removal of the boundary from the status quo ante: the cancellation does not result in the issuance of a shipment and the abandonment of the outcome in transit; Issued CLI Synchronized scan will still be completed. The number of simultaneous scans has been reduced from 13 to up to 13 per batch. No change in table structure, no indexing.

### Authority, time series and co-design

| Status                                                              | One owner                                                    | Other levels of responsibility                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Archive tags, items/host belonging                                  | Host task/project Storage                                    | UI display; Host Recheck and string with unarchived while executing                                             |
| Session Existence, Internal Session Tree, Text, File Delete Results | CLI Session Storage and Existing session-data Implementation | Host issues commands, mirror results. Direct writing is forbidden. CLI Library                                  |
| Session execution/writing access                                    | CLI Runtime, request count and SQLite runtime presence       | Implementation after pre-screening still needs to be re-validated and not as free as this process is not loaded |
| Screening, confirmation list, current operation presentation        | Archive UI                                                   | Provisional draft; Delete Queue without upholding second authority                                              |
| Sharing and cataloguing data                                        | Back home, owner.                                            | This operation does not call its delete interface                                                               |

```mermaid
sequenceDiagram
    participant U as user/archive management
    participant H as original session Host
    participant C as CLI session owner
    participant S as session library and file
    U->>H: Preflight fixed set of target identities
    H->>H: Verify archive, permissions and device capabilities
    H->>C: Query internal subsession, running state and attachment references
    C-->>U: Return to delete/keep/block list via Host
    U->>H: Confirm executable set and manifest version
    H->>H: Serial recheck with unarchive
    H->>C: same target, same operation ID submission
    C->>C: Recheck idle and references to prevent subsequent new writes
    alt The list has changed substantially or the task has been run
        C-->>U: This item is not executed, explain the reason and request re-checking
    else this item is executable
        C->>S: Clear deletable files and keep confirmed shared attachments
        C->>S: Transaction deletes root and subsidiary session records
        C-->>H: authoritative deletion result
        H->>H: Clear content index and references, publish status changes
        H-->>U: Clean draft/cache/selected state, display item-by-item results
    end
```

Implementing rules:

- Use of Identity Host/source + workspaceKey + sessionId Carry the current trusted attachment/remoteSessionId; workspacePath Do only the execution path. It is forbidden to cross the same path Host back, pre-screening and execution cannot change equipment.
- Pre-screening is an illustrative material and is not a substitute for the implementation of the mandate. Host reconfirms that it is still filed at the submission site; CLI Writes the access border in the same session Rechecks the entire owned tree without execution, interaction and start-up. Close access before freeing up an empty presence and avoid entering new commands when await file is IO.
- (a) Possessing a specific post-stop state of suspended queues or active goals, as judged by the existing Stop contract; Can't just look at the top level. If it is still possible to start automatically, the deletion is prevented and the reasons are specified, and the delay cannot be used to wait or to be idle from UI.
- The freeze is the target of the user and the exception. Additional archives will not be added after confirmation; Synchronising folder failed:%s:%s When new references, sub-conferences or changes in the owner result in inconsistencies between the list and confirmation, the item does not start destructive actions, and the tag " needs to be re-checked"; Other stand-alone items may continue.
- Several objectives are implemented individually: each of the sessions (including the other roots of the same batch) that remain outside the tree are treated as quotationors and the annexes are retained in a conservative manner. (b) The latter requirement is reconfirmed when the first subparagraph deletes the reference list for the latter; It cannot be assumed that all items in the same instalment will be deleted.
- The project deletes the existing default contract "as quoted and the tree as a whole remains unchanged". Archive permanently removes the new explicit reservation reference policy, reuses file port, owned tree, SQL Cascades and projection clean-up, without a second set of file path rules.
- Only protect the documents and necessary reading metadata required for reference; By Annex URI/File connection recognition, not just checking fork.parent_id. Overwrites the historical branch, input/queue and workflow references in the reserved session. This item is not deleted if the scan fails, and the guess is not quoted as zero.
- Save attachments after deleting the original session URI It is important to continue to be readable, and permissions remain subject to a credible context in which the session is read; The body of the original session cannot be retained or allowed to be read by any path for the purposes of readability. Can not delete folder:%s: No such folder
- No background attachments GC, duplicate migration, shared connection or backup rewrite are added during the period. Documents retained for sharing allow for continued occupancy of space, and the final reference to automatic recovery after disappearance is an independent follow-up requirement; The confirmation box and the results must be presented in a factual manner.
- Starts the model for each entry without loading thousands of messages/annex body into the memory in batches and line by line by source. Every time the authoritative change is issued and the source is updated, the UI batch is then updated uniformly; Do not start session runtime or model.

### Failure, re-test and recovery

```text
Not started──reexamination rejected──> not deleted (data as it is)
   │ Accept and block writes
   v
Deleting ──File/Database/Host cleanup failure──> Cleanup is not completed (recovery to executable session is prohibited)
   │ │ Continue cleaning with the same operation
   └──────────────Retry convergence────────────┘
   v
Deleted (results of "Keep Shared Attachments" can be attached)
```

- The file system and SQLite cannot constitute an atomic matter. The current file clean-up may fail by deleting a part of the file and not describing all the failed results as "data retention". A distinction must be made between failure to commence and partial completion.
- One failure does not roll back the other success; Part deletion shall not provide for restoration buttons. The minimum retry record saves only the identity required to complete the clean-up and does not back up a text to do " Undo to delete". CLI The session_proge and Host task_proge have minimal proof of durability and failure has been inserted to verify the path of the deletion.
- Timeout/backpackage loss means that the result is unknown, first try again on an operation ID query or a thiomer etc. You can't. RPC The anomaly is described as "unexposed" and cannot blindly re-select the target, hide the list and report success.
- Hardly deleted, late snapshot, index events, create/upsert Replaying an old order cannot recreate the same session. \_Other Organiser CLI Hold the facts, Host only the mirror; A soft deletion line with text cannot be reserved for the prevention of rebirth.
- Success is shown only if the session library, deleteable files, and the Host content index are cleared accordingly; Client clears the scope cache after reading the authoritative deleted result, and currently opens the session to exit into empty state. Controller clears the listening registration/resynchronization and source refreshs the cleaning signals from the minimum proofs in Host and removes drafts left over from the offline; Real-time notification alone cannot be relied upon.
- Devices are offline before submission: do not execute, do not line up to be deleted. The authority has accepted the hiatus: restoring the results of the operation is not the same as creating a new offline delete intention. The remote end of the inability to support this capability clearly indicates that it is not supported and is not in any way degraded to soft deletion.

### Impact Brief

| Item           | Conclusions                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Feature / mode | Archive session permanently deleted / immunisation; Scope and exceptions implemented in accordance with recognized product decisions |
| Change layers  | presentation, validation, commit-effect, persistence, recovery                                                                       |
| Domain         | Session Existence, Attachment Storage, List/Cache, Run-State Segregation                                                             |
| Outside range  | Share deletion, project/catalogue level clean-up, full scan, historical soft remove migration, backstage GC, forensic clean-up       |

#### UI Surface Matrix

| Access.                                  | Share Achieved / Showner                         | Default and Candidates                                                     | Verify with committee                 | Authority and isolation                                       |
| ---------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------- |
| Archiving Lines                          | ArchiveManagement / useArchiveManagement         | Current Archive Root                                                       | precheck, confirm, permanently delete | Original Host + CLI, complete                                 |
| Archive Group                            | Ibid.                                            | All matches of this group in the current filter, including unmounted lines | Same layout, fixed ID collection      | Host+projectId Grouping does not change session cwd           |
| Archive All/Filter Results               | Ibid.                                            | Full matching set for the current filter                                   | Same organization, item by result     | More source separate routes, partial failure is not complete. |
| Cell phone archive entry/observation end | Re-use of service contracts and former contracts | Keep the existing entrance range and do not create a new entrance          | Same man, lack of capacity.           | web-remote-replayable; No independence runtime                |
| Sidebar, Search, Current Dialogue        | There's a projection and... removeTaskState      | Consumption authority results only                                         | Cache/Close deleted session           | desktop-continuous Separated from mobile replayable           |

Shares target resolution, pre-screening, deletion and results, not item deletion range or ordinary deleteSession is the soft delete semantic. The new operation should have a clear permanent deletion line and internal reuse of existing session-data Cleaning up; Cannot Replace Global deleteSession.

#### Relationships, evidence and mapping

| Level          | Relations                                                   | Current evidence/gaps                                                                                                                            |
| -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| must-inspect   | Archive Action task-mutation → task service → task facts    | Independence preview/execute Agreements; Host service check archive, CLI Blocked for writing after access                                        |
| must-inspect   | CLI session-data → sessions repository → session-data-files | Archive the reference file and delete the original tree; The old project clean-up can still keep the whole tree.                                 |
| must-inspect   | Runtime owner poach access SQL/Document writer              | (a) Registration of the + SQLite process presence for process request/initiation/operational check; Multiple Connections and Late Writing Return |
| must-inspect   | CLI Remove Host Index Client Draft/ Cache                   | Task Line searchable_text/meta_json, the content must be cleared, not just deleted                                                               |
| should-inspect | Fork, workflow, input queue URI                             | Scan messages by line, part, input/historical, revert and workflow journal; Only the referenced controlled file is retained                      |
| conditional    | Online remote poaching the same power on original source    | Existing client execution for the original source; Disconnect or do not support a stop, do not return to the station                             |
| invariant-only | Sharing, project, worktree, directory memory                | Do not create delete side effects                                                                                                                |
| evidence-only  | ARM02/03, TSL39, PJM07, CLI session-data tests              | Existing soft-deleted/item deleted evidence cannot be considered to be covered by new functionality                                              |

Sources: `useArchiveManagement`,`mutateProjectTask`,`createPixCodeTaskServiceAdapter`, `purgeSessionDataWith`,`listOwnedSessionTrees`,`listArtifactReferrers`,`purgeSessions`, `createNodeSessionDataFiles`,`ProjectRepository.purgeTasks`,`removeTaskState`. (c) Codegraph has tried; There is no index in this independent workspace and no index is created. Check the two main links with a direct source code, store the owner extension; No completion of codegraph analysis claimed.

Graph Drift: History delete-all The document/chart still describes earlier "Delet list members only" and the archive is gone before implementation CLI (b) Soft deletion; TSL39 The subsequent playback description has been updated. The differences are registered here and do not change current behaviour according to the old figure. Graph delta: Register confirmed permanent deletion of capability, archive entrance and special CLI (a) Implementation; Existing general delete side reserved.

### Use of examples in planning and sequencing of implementation

Dimensions: individual/grouping/screening full, idle/run/suspensed but still active, independent fork/Auxiliary sessions, exclusive/shared attachments, local/online remote/offline, desktop continuous/mobile Replayable, pre-implementation change/partial failure/backpack loss/cold starter. Do not expand the model/provider complete; Clean-up of model requests. The screens are clear and dark, in Chinese and English, and wide/ narrow screens represent the layout.

accepted case as APD01–APD12 See definition. [case catalog](../../conversation-session-case-catalog.md#archive-permanent-deletion-apd). Override status. [coverage matrix](../../testing/conversation-session-e2e-coverage-matrix.md#archive-permanent-deletion-apd). combinations are not counted as approved.

Cuts: Runs with strong deletions, lined off, automatically deleted fork, shared connection, clean-up of project files, clean-up of history, automatic attachment GC does not enter. Normal content clean-up coverage does not duplicate each projectr; The failure and cross-owner combination is covered separately.

Implementation order:

1. Maintenance first ARM02/03, TSL39 and the permanent deletion of the claim and APD Build isolation. E2E Plugins; Keeps the normal soft delete test.
2. CLI The existing clean-up implementation will be expanded by first referring to the re-entry test, which is in operation, denial of simultaneous access and failure. If you need a schema, follow the plus-movement, touchedTables/Hash and downgrading rules; Check if the old writer can bypass the deletion protection first.
3. Already. service/Controller Access pre-check and execution, restricted to archive scope; Three additional checklists are identified and the results are itemized.
4. Receiving and inspection database/file/index actually disappears, attachment readable, failure continues to clean, cross-end and restart and then local committee.

E2E Intersection: use of isolation HOME, real SQLite, shared/exclusive attachments and non-target control documents. No model is requested for ordinary scenes; Run the middle scene for control provider/Tool barrier, competitive by a visible stop, without fixing sleep. Overwrite macOS/Windows/Linux Differences in document handles and real remote/cell phones; A narrow screenshot is not a substitute for a mobile phone. Press first. e2e-case-lifecycle Enter manual clearance, do not automatically correct or expand Docker suit. Do not add an App business monometer.

Outstanding project items: multi-process exclusion at borders, retention of all reference sources in annexes, compact of minimum remote capacity, minimum durable retest evidence. These need to be measured through pre-achievement source code and failure certification, not new product functions; If there is a need to change the process structure or data format compatibility commitments, submit specific options for discussion.

### Planning validation for current round

- Baseline `20f5ac3c74cad9f8488e5b36d08690e71aec2704`, stand-alone workspace freshness through.
- Directly read existing archive soft delete, project physical delete, SQL Cascades, file paths, attachment references, Host index and draft clean-up were achieved.
- Execute the current in the temporary directory `createNodeSessionDataFiles`: 6 proprietary files totalling 42 bytes, with 0 deleted; Repeat delete returns 0; Symbolic links to external control files retained; Invalid session ID rejected. Temporary directory cleared.
- This only supports the above-mentioned behaviour of the existing file, which does not represent new functionality, database clean-up, failure recovery or cross-platform E2E Pass.
- The above-mentioned records are in the planning phase; Implementation and validation findings are presented in the following section.

### Fulfill details and validate borders

- CLI (a) Regulation 0025 Add minimum deletion of certificate and process presence registers; Host migration 007 Add a task to delete the certificate. The old session does not move or delete in bulk.
- CLI Access check owned tree, active input/target, runtime and external references, database triggers prevent re-creation, birth and late writing. Do not scroll back into a run-off session when the file is deleted.
- Quoted scans are line-by-line; Separate fork and shared file retention, URI File resolution does not depend on the original session text. The file operation does not follow a symbol link.
- Client cleanup includes V4/Old input drafts, task selection and navigation, projection and side panel. Controller replaces the deletion certificate with the original source and does not reset the notification or recreate the runtime.
- Conservatively prevents deletion of cross-processes registered for the current version; The unupgraded external process does not have a new registration capacity and does not claim to cover all historical versions.
- Harmonized running evidence with unverified portfolio maintained in [Overwrite Matrix](../../testing/conversation-session-e2e-coverage-matrix.md#archive-permanent-deletion-apd), local realization doesn't mean Windows/Linux, real remote or mobile hardware is accepted.

Achieving acceptance and acceptance: ARM 7/7 (including drafts for cell phone pairing and reloading)TSL39 Batch deletion 1/1; CLI The relevant regressions were 87, the affected engineering tests 20 and the structural engineering tests 61 were passed. Type, lint, schema, architecture, fixture, coverage adit and change format are checked. Detailed artifact, covered claims and undetected combinations can be found in the overlay matrix.
