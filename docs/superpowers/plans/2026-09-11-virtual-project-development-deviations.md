# Virtual project re-engineering: development bias records

Associated design:[Virtual project design](../specs/2026-09-09-virtual-project-design.md). Association progress:[Implementation records](2026-09-10-virtual-project-implementation.md).

The present document records separately instances of underdevelopment that are not consistent with the design, original understanding or first achievement expectations and are added on an ongoing basis. ** "Amended" means only that the issue has been specifically achieved and validated and does not mean that the entire re-engineering has been completed. ** Not implemented GUI, real remote and cross-platform validation is not accepted.

## Differences identified and processed

### D01: inconsistent with the first attribution rule in the same design

- Original expectation: The first-time subordination rule for non-attribution sessions is consistent with spec and skill.
- Actual: " Multiple matches according to main directory priority" appears in the old design body "not classified only as time line visible"; Section 3 Final decisions require only a single match to be assigned to the mission area and others to be entered. session-management It's... I17 There is also a "time line only" remaining.
- Processing: Amending the design body to indicate the applicable boundary of the old skill text in the execution record, as determined by the final decision of the user-designated spec. Use of attribution to distinguish "lawful" position NULL"and "not yet judged" to prevent subsequent start-up automatically moving sessions.
- Validation: Project storage compacts test cover zero/one/many matches, duplicate migration and visible NULL; GUI The scene is pending.

### D02: task index did not edit the migration book, CLI The plan number has been occupied.

- As expected: Both libraries can add this schema to the existing migration sequence.
- Actual: app `tasks-index.sqlite` Only the form/supplementation logic and no migration of the account book; CLI Existing `0019_dwf_journal`, the number cannot be used as in the old plan.
- Processing: extraction runner from two libraries; App Add `schema_migration` and `0001_projects`(original name of the development period) `v3_projects` I'll see you later. D98); CLI Use `0020_session_soft_delete_outcome`, No History Modified SQL/checksum.
- Validation: Real SQLite migration, duplicate running, check-and-check, failed roll-back test pass; Upgrade old version to write and upgrade GUI Acceptance and inspection are still pending.

### D03: The external key will affect the unbacked body table when the table backup is restored

- Expected: implementation of backup forms DELETE/INSERT It can be restored.
- Actual: CLI `message`/`part` Cascade external keys to delete `session` (b) The risk of emptying the text; Close again within the service cannot be used as protection.
- Processing: before recovery closes the external key, then restores the backup column within the service and checks the number of rows, Hash and external keys; Only clean up the corresponding migration records for this recovery and keep a new schema.
- Validation: The temporary SQLite fixture actually executes the project restoration order, the paternity restoration, the retention of the child watch, and the migration log return. No restoration of the user's real database was implemented.

### D04: The impact table for each relocation declaration may not be complete

- Expected: completion of historical migration `touchedTables` After that, the declaration can cover all actual writings.
- Actual: Table Hashi test findings `0019_dwf_journal` It's written again. `dwf_actor` The first statement missed it.
- Processing: impact statement only, no historical migration SQL;\* The following table appears on the page of this table:
- Certification: 20 CLI (b) Border testing is approved; There are also apps to migrate the full table Hash testing.

### D05: Node built-in SQLite changed to a third-party module name after a real packup

- Expected: Source code and single-scale measurement `node:sqlite` Directly for Node bookle.
- Actual: tsup default removal `node:` The product becomes... `sqlite`; This is not a Node built-in module, the true bookle import failed.
- Process: Relevant Node Build Configuration Settings `removeNodeProtocol: false`, keep the internal module identifier.
- Validation: 3 test files, 22 tests related to the real bookle pass; This problem is not identified by static type inspections alone.

### D06: Workspace identity in remote libraries does not amount to stable physical host identity

- Prespect: from the library workspace education can be derived directly from the host of the project.
- Actual: Source Server still has the possibility of preserving history SSH/WSL Canonical route, multiple old connection addresses of the same Server are miscalculated as different host.
- Processing: stabilization of the launch entrance by a credible Server `host_id`; Keeps history workspace key, real cwd and configuration Hash, with no batch rewriting of the workspace identity.
- Validation: Two historical connections of the same Server can be grouped into the same host project, which passes through the transfer and creation of a directory resolution test. Real cross-link to be accepted.

### D07: Server Core's original start-up order bypasses the migration barrier

- It was anticipated that the relocation of the reused project warehouse would be sufficient to ensure long-range upgrades and services.
- Actual: Server Core will first create business services and then determine the source identity; Operational capability may be opened until relocation/identity is ready for completion.
- Process: Stable Source identity will be analyzed and service creation and opening will not be completed until the app library has been migrated RPC; Failed to keep off.
- Validation: the walk-through barrier, the failure to move and the actual ESM bundle test passed (2 file of the cycle, 8 test).

### D08: The attribution of the new session cannot be completed after the first fact has arrived

- It is anticipated that: CLI It is sufficient to write the project ' s attribution once it has been created successfully.
- Actual: First entry or sessions-index The fact may come first and trigger the default first-time return; Retesting may also cover the attribution to which the user has moved.
- Processing: Host prefixing stable session ID by command identity, in the process of distribution CLI (a) The former atoms are written into attribution; None `cli_created_at` (b) The invisibility of the reservation; Repetition of pre-existing attributions.
- Validation: Precarnation, factual ingestion, co-organization operations and re-testing of unrecovered warehouse/service tests passed. All other openings still need full access. See U03.

### D09: Leave the first fact of the line too broad for initialisation and will overwhelm the display configuration

- Expected: none `cli_created_at` . All lines can be used to initialize the baseline with the first facts.
- Actual: First-time realization will reset the displays of existing lines with default values for models, models, etc.
- Processing: only non-existent lines or clear blank lines (not yet available) CLI Time and old state_at is 0) initialization; (c) The roofing, archiving, unreading and title intent that occurs during the retention period.
- Validation: the problem is task-index (a) Re-entry test exposure; Synchronization and retention of rows are passed when the conditions are narrowed.

### D10: Project top carrying the whole roots will overwrite and edit

- Expected: There is no effect on the current UI roots being returned when saving the project.
- Actual: Another window edits roots and the top operation of this window may return to the old roots.
- Processing:`saveProject.roots` was replaced by the omissionable; The top is only submitted to id and pinned, keeping the current roots and name ownership in the service.
- Authentication: First edits roots and then passes the contract test with the old view.

### D11: CLI The final result cannot be rebuilt from the cut turn headers

- It is anticipated that: sessions-index The result can be extrapolated from the last turn of the current projection.
- Actual: a projection may be made when history is cut or frozen draft/The lack of the old turn leads to the loss of lasting results.
- Processing: CLI It's a story. `last_outcome` As the only source, the cold resumes the read lasting value, and the terminal event updates the programmatic meta-info after the cone lasts.
- Validation: Post-crop projection retains the test of the old error results; Relevant CLI Projection, original orders, migration back through.

### D12: Universal whole line writes a second fact entry after deleting old stream

- Expected: deleted `applyAgentPatch`, Host extrapolation status and flow events have been written, and de facto ownership has been seized.
- Actual: `syncTaskMeta` Still being restored, imported, created and automation tags called; The whole metadata parameter allows the fact to be confused with the organizational state again. There's only backup. JSON . The Claude import path can be created independently.
- Processing: Delete `syncTaskMeta` & Unremote API; Write Subtract CLI Factes, organizational state, display cache. Claude Import must create real first CLI session, JSON Just do the backup. Remove old auto archive/workspace batch archive without a production caller API.
- Authentication: latest syncor, daapter, task-facts, Claude import 4 files totalling 162 tested. Test kit in the repository changed to visible separate settings CLI Factual and organizational behaviour, not retaining test-specific production, Writer.

### D13 This is the first time that a new column has been used to display metadata. SQL Sorting and searching is still reading old columns

- It is anticipated that: `rowToMeta` Use `cli_*` completes the V1 reading path migration.
- Actual: List SQL Still with the old ones. `updated_at` Sorting, searching for old bitle; The list is wrong even if the mirror is correct after the old column and the meta_json are contaminated by humans.
- Processing: Listing, Searching, Sorting Sessions To CLI Mirrors; The old fact column is used only for migration and downgrading, retaining the rule of lawful display of the Host title override; No long-term fact set-aside lines do not enter the search results.
- Validation: The new regression test will be repeated in a sorting reverse, then the query will be modified, and the targeted warehouse test will be passed.

### D14: the old test took the deleted act as a precondition for the assertion

- Original: Reconstructing old tests requires only a small number of import adjustments.
- Actual: Partial tests rely on Post Enduring Running, empty drafts for indexing, Group structure and old Sidebar source segment; Other mocks are missing what is needed now. CLI Reconcile Method. These assertions cannot be satisfied by restoring the old code.
- Dealing with: Distinguishing the product from the old realization claim. Keep reordering, sorting, unreading CAS Effective coverage, remote-control queues, model restoration, etc.; Updates the folder to be visible CLI The facts; Deleted Group test exits with old functionality.
- Validation: the first impact single full measure was executed as 1711, of which 16 failed; The round has been amended item by item and the final full acceptance has not yet been completed again. The failure of this round cannot be attributed entirely to outdated tests.

### D15: request reconciliation may be late to newer current facts

- Expected: request results from CLI, you can safely cover local mirrors.
- Actual: newer current facts may be available before reconciliation requests are awaited; The old response will still cover the new title or result. The new test is repeated twice.
- Dealing with: the fact that the entry is reserved only for intergenerational requests; New frames, deletions, or more recent requests to withdraw the old response from the library eligibility, request to be cleared as soon as it is completed, and no new session status caches are added.
- Validation: Late response test and synchronizer, repository re-entry pass (3 file of the wheel, 78 test).

### D16 Desktop E2E Prebuild Build Found CLI A new migration subpath is missing from the list of lias

- As expected: Shared reports have stated that the migration module is not the only one that has been removed. CLI Construction should also be able to solve.
- Actual: First desktop E2E After an app build, CLI Bundle build failed: manual arias will `@pixcode/shared/sqlite-migrations` Spell it. `src/index.ts/sqlite-migrations`. The wheel is not in GUI, does not count as an interface test failed or passed.
- Processing: removes the list of manually maintained sharet subpaths, produces precisions directly from shared package reports, and places the general access points at the end; Completing the construction contract test for the full reports.
- Validation: 11 tests for the construction contract passed; Full pre-build pass, follow-up actual desktop E2E Two cases passed. See. D18.

### D17: Cold project tree still marked unknown result as numbered

- Expected: The cold list no longer speculates on the outcome of the session after the old state is removed.
- Actual: Project tree projection is nil `last_outcome` The first migration also uses history running as used as inputted; The acts ingestion also has compatible branches with real-time phosphate supplementation.
- Processing: Migration only maps a clear historical end, while the rest is NULL; New facts only accept. CLI It's... `lastOutcome`, the cold projection remains unknown. And the old ones are banned. JSON This function overwrites the line key identity.
- Validation: new examples of failure to amend; Project migration/ warehouse, facts, synchronisation and related UI total 6 files, 95 tested.

### D18: Old E2E Ready condition relies on the deleted workspace sidebar node

- Expected: continuation `waitForWorkspaceApp` Could not close temporary folder:%s
- Actual: Electron is normally open and is running correctly activeWorkspacePath , and visible session pane, no page error, but helper still waits for the old workspace tree node, resulting in two cases of overtime.
- Processing: the new structure is determined by the actual tab store target cwd and visible pane; Keeps an existing check of the old page. Creates an example of an operation waiting to operate button without relying on a cwd that has been replaced by the previous example.
- Authentication: Real Electron E2E Two cases passed: Create a new cwd independent/NULL (a) Attribution; Empty roots items create new, change name, soft delete, restore with roots and no change in ID. The product run ID is `desktop-e2e-20260910181124116-p44201-cdce8d980fbeec75`. Do not cover multiple roots, real remotes or mobile phones.

### D19 Project repository can be designated by the caller as another Host

- Original expectation: Project services naturally operate only their own authoritative database.
- Actual: First time allowed `saveProject.hostId` Directly assigns a remote host, and tree queries return to their own old shadow line; This would combine "cachel" with "mixed authority projects".
- Processing: Repository read-write limited storeer owner; Transhost Request Visible by Service Level hostId Offline with existing connection manager router failed. Read a remote tree re-enactment of workspace registration map; Do Not Create source-settings Cell phone attachment or independent runtime.
- Validation: relocation, warehouse, entry 3 document 20 test passed; All project routings bound to condition 5 test passed; Structure doors are closed 0 baseline / 0 new. Far UI/The real connection is still pending.

### D20: Old native creation entry and ID protection to stop attribution

- Original: V4 access is reserved, and all new constructions use the same attribution entrance.
- Actual: Old `session/create` (b) Not reserved; CLI It will also fail to allow only the import of specified IDs, which directly create a pass-on ID for normal native. Original import specified id by external Hash, or may overwrite records that have been deleted or continue the dialogue.
- Processing: Host 's native/V4 Created by default (undefined default) NULL); CLI All create shared ID occupancy checks, reject durable, memory and common ID, walk ahead, enter, and release. Visible Import Distribution New CLI Identity, old Hash only for historical backup restoration.
- Validation: V4 whole file 49 Test passed; Targeted tests passed; CLI Creates/ co-fers the pass. CLI For the first time, the entire protocol was passed, and another failed. ProviderConfigMap.toJSON Old assertions after the change from object to rules array; Changed to verify target configuration through a publicly available get interface, recycle 112/112.

### D21: Time/time definition is cwd only, creating presets will read the current roots

- It was expected that the existing distribution chain would naturally follow the directory of creation with the addition of the project fields by Schema.
- Actual: Repo, Scheduler main Host messages and task attachments need to be attached; V4 Creates a directory of callers that would have been overridden with the current project resolution. When the old cwd or soft removes the item, the normal creation of the check will also reject the next defined operation.
- Processing: Defines the creation of a project, owner, cwd and directory snapshot by Post parsing and saving; Parsing failed before drawing number. Sends/resume to pass the save value, making it clear that the empty array does not return. (a) The attribution of the snapshots is reserved for the continuation of the current items for validation of Host, but the current roots are not re-reading; General creations keep the original check, project concepts are not entered CLI.
- Validation: 5 service/storage failed and 3 fax failed after the new test was repeated; The service/storage, dispatch message and adapter total 5 files 197 tested after correction of the non-sustainable V4Mock plugin. Tables are simply logical examples of consolidation with cwd items and are then adopted as item IDs; GUI Selecting and submitting empty roots items has been approved: the actual SQLite belongs correctly, the default cwd has been created, the list added is []; The complete long-range movement is still pending.

### D22: New Sidebar sends React click events into the navigational automationId

- Expected: no arguments in the sidebar to open the callback can be used directly as a button onClick.
- Actual: Real Electron capture `TypeError: e?.trim is not a function`. The optional reference for navigation is: automationId, the direct transfer function makes React MouseEvent as an ID, and the page is not opened after clicking Automations.
- Processing: button event boundary visible unincorporated callbacks; Do not add a type of guessback to the navigation.
- Validation: Both of the actual operations were passed in the first two instances, and new Automations were used to fail. The second time, an abnormal stack and page text have been kept. Actual desktop three instances after amendment, run ID `desktop-e2e-20260910190747339-p59006-eb792156746a45ba`. Last menu click encountered WDIO Coordinate intercept, follow the already automated examples. DOM Finish by clicking on helper; Do not impersonate it as a mobile phone/distant acceptance.

### D23: Manual cold recovery will read the current item after automatically sending a solid catalogue

- Expected: to scheduler/create/resume Sending a fixed directory is enough to satisfy H1.
- Actual: no scheduling request parameters were provided when the user later opened the automatically generated session from the history list; Normal directory resolution reads the current roots. If you press it again, automationId Check for definition, define the physical removal and still throw the configuration.
- Processing: Unchangeable initial attribution prefixing of a session `tasks.execution_directories`; Three cold-recovered entrances are read together. Normal session is NULL, preserve dynamic project resolution; Neither retry nor delete the definition changes the initialization snapshot. The old definition moves to a clear [], not the new item roots to expand the old permission.
- Validation: new manual recovery/deleting definition/repeated preset testing failed first, amended and project warehouse/service/relocation 3 document 20 passed; Two-pool schema check to pass and update the auditable baseline, unreformed CLI migration.

### D24: History shadow has taken up the connection, empty changes repeat the broadcast

- Expected: non-local lines in hostos represent stored remote connections, which can be updated and then broadcast directly driven UI read back.
- Actual: old task shadow migration produces target_json=NULL (a) Positioning; They will be shown as ghost connections and squeezed into 20 places. Another test shows that the same cache is broadcast, and access is automatically refreshed to form a readback cycle.
- Processing: Only records of the connection target will be kept as a connection; Change the position to a connection and recheck the capacity. Same Cache Consumption CAS The version was used to refuse to respond late, but no change in the broadcast of the project was issued.
- Validation: two additional tests failed first, amended and 8/8 passed; Connection log integration with Source Directory remains U01.

### D25: existing startup reconnect will phase out seven-day unconnected storage connections

- Original: Designed for "host to start auto-connect saved" can directly re-elect existing candidate lists.
- Actual: old candidate API By default, filtered over the last seven days, long unused equipment will never be involved and the project will not be able to be updated.
- Processing: Removes the age filter and useless parameters of the physical source connection, and continues to rank according to recent activity, and maintains the global closing of switches, silent certificates and co-location boundaries of the existing connection manager. Logical workspace recovery strategy does not blend into physical connection count.
- Validation: the old time stamp candidate test failed first; Amended Source Directory and Start Door Ban 2 file 42 Test passed. A new candidate test, "Handshake never successfully after saving", was then added to repeat another omission and added to the same path.

### D26 Address identity merges without intergenerational membership and old settings re-launch removed connections

- Expected: The existing connection manager and the new entrance table will be sufficient to match the source ID.
- Actual: Only before the first connection SSH/WSL/Docker Address; handshake before stability; Removes/re-adds the old response to the new member during the connection. The old source directory will also single out the records in the old settlings.
- Process: First migration imported saved Profile/Source and merge address aliases; Enduring membership_id. Existing ConneactionManager to obtain membership before probe and release online; Starts and automatically restores only members, and the Host candidate crosses the SQLite membership list. The change of identity was confirmed by adding a new independent source and the old project entrance was maintained.
- Validation: three new cases of connection manager failed first and the corrected whole file 37 test passed; Member admission and entry services 2 Document 15 passed; Saves the connection migration before the entry returns in 17 cases. The real distant handshake/remove the race is still pending. E2E, cannot be replaced by a single test.

### D27: Long-range global task assignment still shared

- Expected: new to global project.prepareSession After that, it's a long-term extension.
- Actual: Source management services are still on call fileService.ensureConversationWorkspace, returns the same default directory; It bypassed new project services.
- Processing: Reroute the current online source connection to a remote projectService.prepareSession; Every single time, cwd, projectId=NULL. Keeps the old return protocol and the source path log, and does not runtime.
- Validation: Two successive new tests for distribution directory failed first, and six files 112 of file 112 was passed after revision of the source management, connection, Directory, portal, migration. Delete later the branch of Renderer that activates existing conversation tab; Create an independent logical session with new parameterized returns to pass (distant protocol/workspace/)HTTP A total of 4 documents 89). The real remote end to the end is still to be verified.

### D28: Multiple old directory entries resolve the same multi-directory item to hit the only limit

- Original: Old entry type entered remote_project_id to complete the connection and resolve it.
- Actual: The second update triggers (host_id, remote_project_id) when a multi-catalogue item corresponds to multiple old workspace portals.
- Processing: through intestry ID/Version CAS , then keep the parsed entry and delete the current repeat entry on the same service. The old cwd corresponds to multiple items with a choice and does not assume attribution. The sidebar uses the Host + item ID for aggregation, selection and sorting.
- Validation: New SQLite to re-use the example and cross-host aggregation failed first; Amended 2 Document 17 Passed. Next, the list of additions is ambiguous and UI reader is late to remove the test, the latest 3 file 9 is passed.

### D29: The sidebar initially reads only its own tree, and the remote cache does not operate offline

- Expected: Project services can be followed by a Host route, and the sidebar can be used directly to reset the same node.
- Actual: non-reader of the machine entrance table in the sidebar; After accessing the cache, the old node displays a roll-up, new and edit button, and the operation is not taped hostId. The real Electron failed to use the first offline example (the remaining three cases).
- Processing: a remote assembly of access table controls, with an online homeer providing only its projects/tasks; Offline only basic caches, removing access without touching remote data. (a) Read the members ' intergenerational review before submitting; Node Operator Fax hostId, the offline only removes the machine. Connect status change returns with a broadcast notification already available.
- Validation: component and reader stand alone; 4 desktop examples after complete serial reconstruction, run ID `desktop-e2e-20260910195101440-p67448-3e05911527984db6`, including offline caches, not open/new/editing, removal of the machine 's entrance, reloading of non-restoration, host retention. Remote Visibility Add, New Task Navigator, Mobile Phone shared-host And real online operations remain incomplete.

### D30: same typecheck over E2E Host bookle, leading to the start-up process exit

- Expected: Type check and complete build/GUI Certification is independent of each other and can be implemented in parallel.
- Actual: packages/desktop/tsconfig.host.json outDir And tsup both. out/host. After packing, typecheck. index.js Overwrites the source import version. After Electron Host FORk about 126 ms exited as code 1, page only root-startup-loading. Check the products and isolate them. HOME Run, repeat ERR_MODULE_NOT_FOUND(@pixcode/rpc/src/foundation.js).
- Process: This validation line executes typecheck and complete construction E2EFollow-up E2E Disables type check/ build that will be rewrited out during run-time. Unused extension UI waiting to hide Host start failed.
- Authentication: Run desktop-e2e-20260910194608389-p65882-0bfd4916e3bf8f3b (a) For start-up failure, it cannot be used for operational acceptance; Serial typecheck completed forced reconstruction, run `desktop-e2e-20260910195101440-p67448-3e05911527984db6` Four cases were passed.

### D31: Catalogue resolves only check approvals and projects, not current holder Host

- It is anticipated that: row.host_id and project.hostId Consistency ensures that the catalogue is correctly attributed.
- Actual: The old remote shadow line is still in this hangar, which searches for a remote project directory, even if the tree is read and created as a limited owner.
- Processing: cataloguing comparison with first reading row.host_id returns the initialised directory with the warehouse owner; Creates the same path for retrying.
- Validation: after the plugin has been completed with the Host external key, the target test has not been rejected; Amended warehouse whole file 11 test passed. CLI The facts are not rewritten with the existing canonical workspacelias.

### D32: owner-only The client does not have a Controller entry table, and aggregate reading fails the whole tree.

- It is anticipated that: remote-projects Only this Controller can use, remote owner all reject it.
- Actual: UI, which is directly connected to the remote owner, still needs to read the authority tree of the owner; When you look at the portal table first, controller-only Unusuals will cut off the whole tree.
- Processing: Controller is banned from writing by a reliable assembly parameter at the same service plant; owner-only readDirectory Returns an empty directory without accessing the database. projectService Continues to read the current owner authoritative tree, without adding a copy of the Controller data.
- Authentication: Add owner-only Query testing failed first, corrected and the entry service whole file was passed; The editor replaces the current owner to resume the test, avoiding the emulation of local host. Multiple-end UI links with remote forward links are still not accepted.

### D33: workspace double-transmits missing new project channels, proxy objects cannot prove remote support

- Expected: remote accessor projectService is that the function is connected.
- Actual: Host manually assembled workspace service collections without registered project channels; The client will still generate an unknown channel agent and cannot judge the old Server capability accordingly.
- Processing: Server handshake declaration optional virtualProjects Capability, new host, forward accordingly. project/remote-projects; Do not change v1 required channel collection. The old Server single root fit has not yet been achieved and cannot be equated to complete G1.
- Validation: The three new assertions of forwarding, capability schema, remote dialogue catalogue failed first, and the 4 file 89 test passed.

### D34: Far prepareSession Back to the directory, but lost the stable identity required for navigation.

- Original expectations: inbound projectId . You can reuse your own process to create a new process.
- Actual: Old New Hook Ignored hostId Send the remote physical path to the machine. addTab; Remote directory resolve only returns cwd, without carrying antachment information.
- Process: Host's integration mixer prepareSession Register and return workspaceIdentity; Root Visible Press hostId Route, remote binding of logical attachment by existing connector before writing the draft under identity, forbidden path-only Get back on this plane. Cell phones are only available. shared-host Switcher, no callable connect.
- Validation: Services and Root ' s new assertion failed first, amended and 2 files were filed in 11 instances; Re-use, separate from cwd by cross-source, failure to recover only 3 new cases of attachment. The scene of the new cwd cell phone that has not yet appeared on the desktop workspace list is still in place.

### D35: workspace Activating drafts pre-heated without project attribution

- Expected: remote workspace binding completed, draft settings set projectId.
- Actual: Existing onWorkspaceActivated Reconcile is in the bind. startDraft, an empty attribution preheat may be activated during the subsequent waiting list update.
- Processing: open-project Intended to carry optional draftProjectId, the same return settings that bind activated; Avoids to start the error roots case first and then overwrite it. CLI Create still consumes only the host parsing directory and does not receive the item ID.
- Status: Code is in contact, service/Root is singled; A real remote message validation is required, not recorded as end-to-end.

### D36: Project Editor E2E Click to be intercepted by root elements during the exit of the bullet window

- Practical evidence: Run `desktop-e2e-20260910201812675-p72179-d846d2e013673374` Medium VP08/VP05 html root elements are blocked by editing, editing, and subsequent creation; Elements exist and are visible.
- Queries: add jsdom life-cycle test for menu editing (adopted); E2E Collect body after confirming dialog exit pointerEvents / Dialog / menu number. Follow-up `desktop-e2e-20260910202050479-p73151-d269934d33e60ab1` Output `auto / 0 / 0` 4 All passages.
- Processing and new evidence: test explicitly pending exit of bullet window before next interaction, without adding a fixed sleep or bypassing DOM Click. run `desktop-e2e-20260910204013338-p98809-9f9638cd48e4d620` Again, no doubt. `bodyPointerEvents=none / dialogs=0 / menus=0`, the next example cannot be clicked. Global pointer lock residue has been identified. Adds animated staggered tests to stabilize recurrences: bullet windows close first, menu exit animation ends, body remains none. The menu of items was changed to non-modern, and the only mode restriction was to edit the bullet window; The test is changed from failure to pass. Real run `desktop-e2e-20260910204902586-p1481-2c14bfd9e5025eaf` Four cases were passed. The mid run 15 style setter diagnosis failed because Chromium did not provide the decriptor and could not be used as a business validation and the diagnosis was removed.

### D37: Remote task not open tab not available workspace-scoped List Operations

- Expected: Project tree displays can be followed by a copy of the original project service from TaskList.
- Actual: Not opened tab remoteSessionId; The old Controller also asked to check its own list to have a source line, and to leave "no source matching the task address".
- Processing: reuse Windows Contractors mutateTask; First query the only source owner to verify the address, then call the original name service, add the name intended to be forwarded CLI. Physical access list scope may not hold a roucal attachment, but must have source ID and workspaceIdentity; No fake. remoteSessionId, don't switch to tab. Removes only for old Group getGroupedTaskFacts Interface. The task is actually opened to call the existing connection/link; Cell phone line. shared-host switcher.
- Validation: Unopened/not checked list/ different new test rejected by source failed first, repaired later Controller/Projection 22 passes; UI task command to verify full address, unread CAS, not a switchboard rename. It's a long way to go. GUI And the phone returned.

### D38: The old list aggregates and the entire component remains in the warehouse after the new sidebar is replaced

- Actual: knip found unused partitions; dep: refs Yeah, Timeline, Pinned, useWorkspaceTaskLists returns 0 production static references, Sortable only by itself displayName. Directed search also found the WorldspaceSidebarItem/ Drag module, which was quoted only on a reciprocal basis, as well as the test of the assertion of these old components only.
- Deal: Delete old Timeline/Pinned/Archived, Sortable/WorkspaceSidebarItem, workspace Tasks Aggregation Hook, Old workspace/group Sorts/ folds helper and exclusive tests. Keep the workbench, search, public task line and Controller, without deleting the global search capability of the producer consumer. New test covers Controller channel limits, Host selection, clear NULL Attribution, unreadable CAS, remote attachment and quote stabilization.
- Validation: The pre-cleaning full volume of 1708 failed with the / 11 file, 21 failed with the old UI assertion; This number does not represent clearance passed. New items citing stabilization and navigational retrend stability tests failed first, re-enacting existing ones taskListItemStabilization and keep the event function identity to avoid redrawing all job lines when the whole tree is refreshed. Round 3 full volume has been passed: 1709 file / 14873 test,2 file / 14 test skipped. Add a new function to verify it separately.

### D39: lack of uniform ownership checks between the submission of a walker member and the socket release

- Actual: return of the capture object directly after the member has submitted the re-entry connection; Visible break-up meeting is overlined. New socket is not released when directory writing fails, and may continue to be posted while you are writing. Another new test confirms that the late admission error after the Profile removes will recreate failed rows.
- Processing: canceling and physical downer after each admission waiting; All connections are unpublished and finally released before being handed over to Map. Close callback affects only actually owned online objects and does not issue a direct refusal to shut down; The error after removal does not recreate the status.
- Validation: the first three returns failed and the whole file of the connection manager was repaired and then passed; The fourth case of lateness after removal also failed. Amended connection manager 41 cases, with 3 files of members and startup adapter 49 cases passed. Real remote testing is still not complete.

### D40: Old draftSessionId No production written, keep remote service and close branch

- Actual: Only the stock declaration/realization and test writing was found in the full-time search; V4 preheat ID exists only in pane. App's always doing this. NULL , the skill/plugin/books lapse is still injected into the session service and maintains the old branch that is directly close.
- Process: Delete fields, matter, scoped session service that is no longer needed for the old shut-down logic and configuration interface. Keep by workspaceIdentity (a) Inactive versions of isolation, with V4 pane monopolizing the preheating life cycle; The side panel has been formally attached activeTaskId/Draft is empty semantic.
- Validation: Valid behavioural tests rewrited before deletion passed; After deletion, 7 files, 104 copies of the list of files, skills, browser plugins, books, remote plugins, and suggested tips were adopted. New projects/changes of skills do not copy running-state IDs. Real start barrier/global new E2E Adopted; Completion of skills editing GUI The return remains to be supplemented.

### D42: old start resume all conversion directories as the same canonical cwd

- Actual: The new model will allocate independent cwd in succession, while the old restorer replaces the saved conversion path with default and restores the default tab. Adds a new test to confirm that the active directory is incorrectly replaced.
- Processing: only new editions will be pressed lastActiveWorkspace Restoration, retaining cwd already allocated; The old canonical clean-up is used only for old settings that are not moved. Mayan also read new fields, delete from recentProjects Three extras. Agent The logic of the preheating target.
- Validation: Main and Renderer new returns failed first, amended and passed; Real run `desktop-e2e-20260910213246795-p10401-c6c90180f685d4a0` Validate two successive global new, save active cwd, reload the same cwd/NULL Attribution.

### D41: settings file lock only protects final writing, multiple Hosts still overwrite each other

- Original expectation: single example updateQueue and atomicWriteText . The file lock is sufficient to save the serialization settings.
- Actual: the configuration reads and merges outside the file lock; Different Host assembled whole parts based on old values JSON, even if renamed in a string, the late writer will erase the previous patch. The F5 entrance must also be located within this read-write border to avoid the old entrance writing back.
- Processing: two separate SettingService tests first reproduce the locale being covered; The file lock extends to the full read-and-write and deletes the duplicate rename queue. The project is assembled from the same SQLite snapshot, Renderer only writes a catalogue of activities.
- Validation: 36 cases of set-up services and 176 cases of related documents; Real run `desktop-e2e-20260910213246795-p10401-c6c90180f685d4a0` The old settings entries disappear after the removal of the entry is verified in five cases. There is no reverse synchronization between the remote entry cache and the organizational state.

### D43: The old Server's directory history is not enough to restore the Controller retained entry

- Actual: old remote workspace opens records to store at the Controller Source directory; Far setting.json No corresponding directory. Only querying remote settings will prevent the single root item that this machine still keeps from being parsed, adding a new Post test to the empty result.
- Processing: old Server adapter still maintains the portal through read-only port receivers roots/Old cwd, as old API (b) Address information; Removes the entrance without rebuilding from the old history. Upgrade to Original ID/Version CAS Parsing the real project ID, multiple projects with root remain unsolved. The project edit/ drag to UI disabled, and the task command is still remote owner.
- Authentication: Single root/Host/Access. CAS/UI A total of 21 cases were passed, type checks and structural doors were blocked. Rotation during the old partition query led to the failure of re-entry of repeat lines and was repaired with a single query. Real old Server binary and far away GUI Not yet certified, not all of G1 completed.

### D44: URL Server bypasses SourceManager and shares address identity with stable identity

- Actual: URL Connected by WindowsRemoteConnectRegistry, not entered SourceManager; New project connection/Query Only SourceManager, Unable to connect saved URL Host. Unknown serverId It's... URL Use also remote: server Prefixes, in which the first handshake is refused if the status is stable only by prefixation.
- Processing: Re-Use Registry to add a connection/read-in portal without creating a workspace, using members CAS And CrystalService; First handshake solidified serverId, upgraded to a stable identity constraint. Can not create folder lock on%s:%s
- Authentication: Registry/Certificate/entry CAS/Real. HTTP+WebSocket/A total of 73 door-bans were activated, and type checks were passed. (a) The non-tab connection of accession/release and the late response of members are asserted; Desktop URL Metadata GUI Adopted D46/D49). First round of architecture doors disabled hints contract test and service files are too long, pressed URL Test splits the verification function with parameters, and no changes to baseline.

### D45: schema Door Dismiss Auto UNIQUE, CHECK Case and Fontwork

- Actual: automatic index in sqlite_schema NULL, the original door is forbidden to skip; PRAGMA table_info do not return CHECK. Index SQL You'll swallow the whole thing. WHERE Case changes in the string value. All three new tests failed first.
- Processing: comparison of old tables CHECK And auto UNIQUE column order/collation/Direction; SQL Token preserves the string more closely. The new constraints on the old table were also rejected, avoiding the downgrading of the writing limits.
- Validation: 8 binding tests passed, `pnpm db:schema:check` Yeah. app/CLI Actual migration products and baselines are adopted; History checksum unmodified.

### D46: GUI The assertion wrongly treats the tab instance ID as a duplicated directory identity

- Actual: URL GUI run `desktop-e2e-20260910221055895-p38398-c86a3a77954c832f` Connections, visible additions, remote SQLite renames and machine removal have been completed, but after reloading the tab ID update, the old assertion was misreported; The remaining five cases were passed.
- Disposition: the assertion should read workspaceIdentity/workspacePath Stable directory identity to maintain physical connection/remote writing/non-replicating organizational assertions. This is a revision of the test assumptions and does not modify the production tab life cycle.
- Authentication: Run again `desktop-e2e-20260910221338304-p39472-6fe360a12a99df8d` (a) Six cases; Real. URL There are assertions about connections, renames of SQLite at the far end, copies of incompetent projects and non-renewal after removal.

### D47: Real-time subscription to new item tree still covers only local scope

- Actual: useProjectTree Only hostId= local construction sessions-index scope, a remote project that shows a long-term process without running/waiting; This condition is also excluded when you connect directly to a remote owner.
- Processing: Re-use existing snapshots of WindowsController TaskListRegistry, read online only; \_Other Organiser cwd/roots Pass original listTaskList Observe path registration and return to the project tree. Direct owner without Controller continues with its own sessions-index.
- Validation: Pure superstition/sharing of observers, 9 cases, one example of a hook is passed, which includes no serialing of the same path, no addition of an unknown tsk, no title/ sorting/attribution unchanged, no tab scope access and no recycle. Full interactive regression to run.
- Incremental verification: relevant nine documents 48, root typecheck 42 adopted; GUI run `desktop-e2e-20260910222201616-p41037-1e080f212e2ed73b` Six cases were passed. It's... GUI There's no real generation of the remotes, please. Don't write it as a remote. running/permission Interactive completion.

### D48: General HTTP Development portal is not yet aligned for ServerCore item owner identity

- Actual: ServerCore has projectStorageHostId Stable, normal packages/server/src/entry-http.ts It's still starting with the local. http.ts I didn't say anything. virtualProjects Capability. URL Real. GUI Validation is used by ServerCore, which cannot be used to claim ordinary HTTP The entrance has been completed.
- Processed: harmonized createServerHostServices (b) Embedding, storing owners, handshakes and workspace identity mapping; 6 Document 83 adopted. Real. URL Agent Implementation remains to be validated.

### D49: Remote project change events not connected to the portal to read links

- Actual: the remote project will be modified by this machine and refresh will take the initiative, but no notification will be given to the other client when the change is made; Workspace collection using local broadcast cannot be received as such state: projects.
- Processing: SourceManager and URL Registry's physical connection holds remote project broadcast subscriptions and forwards only re-read notifications; Discards the late event by condition owner, releases it when it is disconnected/updated, and does not save the additional item status.
- Validation: new notification/release tests failed first, and SoursManager 42 passed after repair; URL GUI run `desktop-e2e-20260910222620788-p42289-56623f89164f78e0` Six cases were passed, including an external renaming of the homeer, which automatically updates the machine. Root typecheck 43 through. Hook Test Direct Import RPC Emitter is blocked by the architecture door and has been changed to test local event port without adding UI Z RPC Dependence.

## Unsolved or not validated

### U01: The border between the old remote shadow data and the remote authority library

- Discovery: This is the history of this machine, name index, which may contain remote shadow lines/manual Group, and which led to the creation of a remote host project on this machine for the first time (now amended, see D19). The design requires a remote organizational state to exist only in a remote repository, which only keeps access and base caches.
- Status: Migration only creates the current owner 's authoritative project, and the old far-end shadow and Group members retain the original table as evidence. Entry removal/addition/CAS Refresh, connect members to F5 settings already connected; URL Metadata and Local Phones shared-host GUI Adopted. Old Server Real Binary, SSH/WSL Evidence of acceptance is still missing for the execution of the real remote telephones and the entire long-range migration cannot be declared complete.
- (a) Acceptance and inspection: the remote authority project is read after connection; Removes the in-house entry without deleting remote data; Late for refreshment and re-launching cannot re-establish the entrance.

### U02: Migration barrier in disktop Main CLI Droppoint between startup

- Found: The app library has been upgraded before the main construction service/window; CLI Queries CLI Upgrade on startup. Design text requires " two libraries ahead of windows". The time lines are not identical.
- Processing: Main reuse existing executable resolution storage-migrate, CLI The same. Store/runner Responsible for upgrading and closing the database; Strict JSON and zero exit before release. Failed to repeat retry/backup/exit interactively. Sub-processor adapter, five cases. CLI Three cases of the order (including the fact that the process has failed to define the path/thirt, etc./checksum) have been adopted; Real run `desktop-e2e-20260910210656230-p6013-8e20a30e8015402d` In five cases, the front window has been read in two libraries, the barrier in the Main log was completed earlier than the window was built. CLI The path continues with the existing storage.sessionDbPath / PIXCODE_SESSION_DB_PATH (a) Parsing; PIXCODE_DATA_BASE_DIR No, it's not. CLI Alternatives to the history library path, not migrating old documents.

### U03: product entry realization and acceptance progress

- Found: Sidebar project path started using new service, but global/session new, old API, automation/free time/Bots, settings and coposer, remote and mobile phone aggregations and unconnected parts.
- Current status: global/native/V4 Creates, binds local items on a time/time basis, binds the Bot project to the Host route, sets the roots directory, Company quotes and multiple roots file candidates, desktops and mobile project navigation are all connected. Old Group, draft session ID, Botmain Bridge and two unreadable remote list caches have been deleted. Time/free time can only be created locally, and there are no pages set on the cell phone, which is a product limitation. D72/D76) cannot be confused with "the inability to create projects at a remote end". Round 49 URL Real Far Agent Create / Append root/Reopening of tasks and double-pooling, resumption of the 42nd round of local multi-directorization processes and independent old source code upgrade/old writing/reupgrad certification; 52/53 Round URL Far Agent (a) cold recovery passage; The final single-measure, typecheck, lint, architecture and change format door-bars are passed. The latest cell phone is back. D91 Environmental constraints.

### U04: GUI Boundaries with real remote verification of evidence

- found: added manual-review/pending Examples used, but not yet fully run desktop/cellular project interactive, genuine SSH/WSL, upgrade downgraded combination.
- Current status: Round 27 desktop portfolio 11 passed (8) GUI, 3 Bot synthetic) URL Metadata, settings unopen root, Bot authorizations; Round 33: Two instances: root Composer 1; The 390px draft mobile phone for the 34th round of actual relay reload, submit, cut and reopen was adopted in 1 instance. All of them. manual-review/pending. Follow-up 49th round URL Real Far Agent Implementation, 42 Reactivation of local multi-director integrity process and upgrade of the four-stage independent source code to complete the original version. Real Far End Bot, Old Server Binary, SSH/WSL (b) Remote execution of mobile phones is still pending; These acceptances are not replaced by a single test.

### U05: Environmental evidence has boundaries

- Baseline freshness: first remote setch returns HTTP 504, only local. `--no-fetch` Adopted; Final re-execution of normal inspections passed (`/tmp/pixcode-project-freshness-final.log`) No branches, upstream, behind origin/main 6 submissions, below the threshold of 50.
- Impact: CodeGraph without workspace index, using targeted search and dep: refs; Can not get folder:%s:%s
- CLI Test: Part Bootstream refers to the construction product of an adapter, which must be recreated before changing the source code, and the results of the old dist cannot be considered as evidence of new realization.
- Workspace: pre-existing untracked `packages/remote-desktop/` Not part of the current mandate and not included in the current reprogramming.

## Follow-up record format

The new entry continues to record expectations, actual circumstances, reasons, processing, certification and state changes using Dxx (identified issues) or Uxx (unsolved/unverified). The new design decision is updated and then linked here; The "not achieved" is not written as an accepted design change.

### D50: Set the service to dynamically read in a walk HOME Test cleanup triggers cross-border writing

- Event: Server Host Integration Test exited and restored HOME After that, the background settings projector continues to write and the log appears as a real user setting.json; I'll report the temporary cataloguing. ENOTEMPTY.
- Reason: SettingService every time IO reroutes from the current process environment; The end of the life cycle does not mean that all external calls are silent. The segregation of test-level environmental variables is not sufficient to limit the range of backstage tasks.
- Impact and rehabilitation: verified recentProjects/lastWorkspaceSession is replaced by a test directory. Save the affected files for temporary backup to this machine and restore the two fields according to the latest application log (2026-09-10:17:11); Keep Current lastActiveWorkspace with other settings, and recalculate the activity index. The log is not a complete pre-test snapshot and cannot claim that all historical lists are word for word before the test. The subsequent application of the example fixes the path in isolation from the subprocess and does not need to be delayed to guess backstage.
- Validation: two temporary HOME Cross-examples return, SettingService completes 37 cases; Server sub-process validated. Recovery does not involve session/Text database.

### D51: New URL Server work directory is not an acceptable initial entry

- Evidence: Independent Host subprocess successfully completed the project migration/create I don't know.resolveWorkspace Throw to Historyless Directory legacyRouteHint required; Repository only accepted SSH/WSL/Docker hint, URL The server hint was also rejected.
- Processing: Server assembly to provide self-stability for absent hint; New lias accept legal service route, already alias/The historical key has the same priority. URL Project metadata GUI It's not equal to a far end. Agent The first creation was passed.
- Authentication: Add URL Route has no history of running red before returning to the independent Host sub-process.

D48/D51 Validationback: Unified Host assembly, normal HTTP Capacity statement, first time URL A total of 6 documents and 83 documents were adopted for the actions of canonical and original arias. Real. URL Agent Implementation is still pending E2E, did not pass according to metadata test.

### D52: Configuration is still determined by open tab, no tab remote configuration missing identity

- Evidence: Plugins/Hooks/Subagents Each candidate is selected from a number of connected tabs, and Plugins replaces an active workspace tab; The item does not appear when adding root but without opening tab. Command scope leaves only the old tab to be used to test the call for a function.
- Processing: Add a new handle workspace-config-catalog, use readProjects Keeps the entry with this machine, heavy by real directory/completeness, and closes tab without removing root; Remove unproduced call getCommandWorkspaceTabs. The configuration target is the address type, not built tab/session. Remote configuration reuses attachment and binding by existing workspace contracts canonical key.
- Competition: Directory read before and after membership/(b) Entry points; The bound return is only effective when the original directory is used. Cell phones remain valid without access to source settings shared-host Workspace border.
- Validation: Catalog 3 cases, Real Reacting 2 cases (red to green), Source attachment returned to the original set-up form; VP11 GUI It's written in the pending, in the process of implementation. The navigation of the cell phone that did not open root is not declared to have been achieved.

### D53: The new schedule definition for the downgrade period has missed the first migration

- Evidence: v3 migration is only added at first run automations/off_peak_tasks; Every time you start reconcileLegacy Just handle the questions. New column after the new definition in the old version NULL, re-upgrading will not execute v3, definition missing owner/First-time project attribution.
- Handled: host_id IS each time the transaction is initiated NULL , the only root match determines only once, and the additional directory maintains the old version[]; Processed NULL Project, saved snapshots and cwd/canonical Key both maintained.
- Validation: Add the old column to write to upgrade project roots changes and start again, and the remote holder owner three cases, run red before you realize it.

### D54: start of menu animation getElementText Return empty text, GUI It's too early to read.

- Evidence: VP11 \_Other Organiser Hooks menu found 4 radio items, but within the same milliseconds getElementText returns an empty string, with an asserted 0 matches. run `desktop-e2e-20260910230329344-p70290-54b2a0a4f04adf9d` is 6 pass/ 1 fail.
- Processing: an assertion that the target root text is visible and that it is just one more check; Do not add a fixed sleep, do not modify the production status or menu animation. Reruning validation.

D52/D54 GUI Back: Run `desktop-e2e-20260910230731227-p71459-4419b0f2ce0a071f` All seven cases were adopted; Hooks waits for the visible text to confirm that two roots have only one directory each, which is optional without opening tab. D53: project-storage A total of 21 cases were passed with Server Host, and the two libraries of Schema were verified and typecheck 51 were passed.

### D55: Bot candidate relies on old Tab history, reading context rewrite cwd

- Evidence: listWorkspaceRefs From lastWorkspaceSession Build and cache 5 seconds; readContext Update based on latest candidate workspacePath/workspaceIdentity. Create only API Add projectId Not enough to satisfy H1.
- Direction: The candidate catalogue contract, Bot Repo only keeps the execution snapshot; The old contact is only handed over once. Keep cwd, keep the difference. NULL. Delete the old candidate cache and normal cwd rewriting, as detailed in spec 6.0.1.
- Status: Retrogression completed, ongoing.

Validation of the return: the affected round 5 was 1717 and the document was passed and failed; 14,904 passed, 2 failed, 14 skipped. Both failures are the lack of an export due to the fact that the Hooks Trust test is still mock old hook; Change to mock configuration directory to two cases after open boundaries. This orientation cannot be recorded through full-scale passage.

### D56: Bot state whole writing will be lost and bound

- Evidence correction: The first round returned using the same authorized user and the second Bot was denied the right of attorney, and the result could not prove that it was not updated. Change to a different legitimate user and assert that twice /status has succeeded; Isolation restores the control running of the old Writer `/tmp/pixcode-bot-state-race-confirmed-red.log` Just stay. webhook-2 Make sure the whole snapshot is lost. webhook-1. This comparison was followed by a return to new achievements. The old memory test stake share object references mask the competition.
- Processing: Repo single file locks over a single context for reading and writing; Initialize CAS, command update and program cursor share this entry, and the command does not cover independent cursor fields. Delete or not write back the entire state.
- State: Return failed first, repairing validation.

D56 Validation of boundary: a round of single group measurements OOM, cannot be recorded as passing; The same. messageFlow File reruns alone 85 cases passed. Follow-up would require a re-profiling exercise, and failure of resources could not be attributed directly to product deficiencies.

D55/D56 Validation of the return: 15 cases of a combination test for project candidate, binding, attribution of tasks and actual repo sent together with 149 cases; typecheck 55, artchitecure 49 (baseline 0, add 0) was adopted. Previously Groupworker OOM Not again. Remote Bot Bridge with VP12 GUI Not yet completed.

### D57: Bot GUI Back to hard-coded Chinese remote control entrance.

- Evidence: Run `desktop-e2e-20260910233907955-p99005-70d98236032233d7` It's... VP12 Created project successfully, but no Chinese found aria-label; Seven other cases were adopted. Test Environment localePreference=system, it cannot be assumed that the interface must be Chinese.
- Processing: Portal and project model options to identify existing in Chinese and English; Do not change the language status of the product or increase fixed waiting.
- Authentication: Run `desktop-e2e-20260910234135216-p700-9ed05502a4283931` Eight cases, real Bot. JSON Contains two different items of ID, not merged with cwd, not created tab. Still pending, regardless of cell phone or real Bot network execution coverage.

### D58: Botmain Bridge remains linked to old history by logical workspace

- Evidence: Old Bridge from lastWorkspaceSession Restore RemoteTarget, maintain connection/runtime caches, three request tables and timeout; Main create logical session and give it to Bot a MessagePort, Renderer to fill back in tab/history. This is the only connection to the project Host that conflicts with the owner.
- Processing: Change to window Host inject existing source connection, visible connectHost, membership/Physical intergenerational accreditation; Delete old Bridge, runtime port adapter, special IPC and UI backfill, do not move owner/lease CommandInbox or mobile phone shared-host attachment.
- Validation: 5 documents after the deletion of the old link 104 passed, typecheck 57 adopted; New route structure check baseline 0, add 0. Real remote Bot execution pending subsequent validation.

### D59: Bot legacy stable unmistakable Host, bound to compare only the item ID

- Evidence: Three new returns failed: SSH Canonical mispossession host, hand-over item NULL; Remove old prepare after re-entry is still written in context; The solidled legacy education cannot be followed by a host route after leaving the entrance. See /tmp/pixcode-bot-legacy-admission-red.log.
- Processing: first-time loan access analysis stable hostId, Retain canonical/cwd; Follow-up transmission solidified hostId, no longer relying on the entrance back. Stabilize service intensity with hostId The conflict refused. Both before and after binding. membershipId With the entrance ID.
- Status: Redacted and repaired, verified.

D59 Checkback: Tie and route pass 13 times. Then Bot, in 149 cases, 146 were passed, and three failed were old precision arguments claiming that there was no new. hostId The updated assertion is that the contract is consistent and awaiting rerun.

### D60: Missing the current item while replacing the item sidebar workspaceIdentity

- Proof: Shell real rendering returns to the same cwd, two remote identity, with undefined, impact IDs captured in the sidebar; The old sidebar used to infer from tab that the hidden path disappeared after replacement.
- Processing: Shell ProjectSidebar Footer Visible Transfer of Current Entry, remote access reuse of existing scope; No longer according to cwd inverted.
- Status: Return failed, restoration is in progress; The remote-to-end verification of the mobile phone cannot be declared to have been done on a single test.

D58–D60 Could not close temporary folder: Bot/The sidebar/fouter 14 document 193 cases were adopted; Adopted by typecheck 59, architecure 53 (baseline 0, add 0); Lint 21 is 60 warnings/ 0 errors. Electron run `desktop-e2e-20260911000411622-p5101-6894ef9b748866aa` 11 All adopted (projects) GUI 8, Bot synthetic 3); Do not include a real remote Bot network or a new directory link for mobile phones.

### D61: The new directory for mobile phone items is not in the old Bridge list and the draft is missing when Root replaces it

- Proof: Root, cell phone branch only switchWorkspace(identity), Main Bridge only matches the workspace of the current window; The new distribution of cwd was refused when it was not available. Web Replace Root Only taskId/navigationIntent, no draft of the project has been circulated; The old Root continues to write drafts after the await switch. Here's the code path evidence, and there's no claim of a real phone re-emerging.
- Process boundary: spec 6.0.3 first define Host unified prepare + online connection admission; My phone is still available. It's new. project-workspace-navigation Three cases and Registry/Bot A total of 55 cases were adopted, covering non-tab online source, off-line prohibition connector, scope roll-back desktop owner, and entry/physical intergenerational changes.
- Status: Host/main/Web/Root Accessed; Local cell phone VP13 Actual playback match, project/global draft and desktop tab/Host Quantified (%1)`desktop-e2e-20260911004852556-p11949-7e2838ab53de5f5b` Real remote execution remains to be completed. The first round of an arpt failed to create an empty directory because it failed to create it; Apply the test first-round module to be missing, and registry uses examples of new behaviour before passing.

### D62: Navigator request moved prematurely after the Host returns directory

- Evidence: New main returning, directory returned but for the first time Provider The configuration synchronization is not yet complete; Closes the window and returns the successfully configured response, and the navigation returns the access. `/tmp/pixcode-mobile-project-window-close-red.log` is 38 pass/ 1 fail. Previously, the example of Host's withdrawal had been adopted and could not be used as evidence of failure on this issue.
- Processing: request to be kept intact admission/(a) The completion of the initial configuration synchronized; Close the window, cancel, Host exit, shutdown. Late results can only be delivered to a caller who still holds the same request as scope, without creating a second task.
- Status: Red and then repaired. main/Registry/Apply module/ protocol 132 tests passed (`/tmp/pixcode-mobile-project-admission-green.log`). Follow-up bridge/Agreement 94 tests, Root draft 14 tests passed; Host, Main, Web, Root, access, real phone. E2E Implementation is still pending.

### D63: Old phone Bridge has no intention of weighting the project with navigation

- Evidence: Additional protocol and main test first appeared 5 fail / 89 pass()`/tmp/pixcode-mobile-project-manager-red.log`); Root Handover 2 fail / 5 pass()`/tmp/pixcode-mobile-project-draft-red.log` The old protocol strips the project field, Root prepares drafts in the original scope.
- Processing: Strict project intent only projectId/hostId; The same Bridge transfer capability reuses the entire admission program, the new navigation invalidates the old request and cancels the hit-to-kill match requestId. New Root Initialization Project/provider/Enter and release Bootstream; The old Peer lacked access when it was clearly rejected, and another runtime could not be built in secret.
- Authentication: main/Protocol 94 pass, Root with Navigation 14. Pass. Full typecheck first round found. currentWorkspaceKey & Empty randomUUID The default parameter extrapolates two narrow types of errors, which have been contractually amended and are to be run back; Cell phone. GUI Not yet completed.

### D64: actual home home still mounts the old workspace head page

- Proof: WbRemoteControll MobileShell mounted by the narrow screen branch of WorldShelllLayout, which directly portrays WebRemoteControlMobileTaskHome; The new ProjectSidebar's single-phone survey only validates individual components and does not verify the real narrow screen entrance. The old front page still has grouping/ sorting/mode and list requests, and the previous results cannot be covered as a cell phone-wide project.
- Processing: Spec 6.0.3, narrow screens shared with desktop side column rendering entrance; Cell phone, shell. Only possession. home/chat Navigation and bomb layers, delete the old front page and the spin-off logic for its use only. Static reference scan before deletion.
- Status: Actual narrow screen Shell mount failed before passing; Shell/Shared sidebar 44 test passed (`/tmp/pixcode-mobile-project-home-green.log`) The old phone home page, mobile and the old model test have been deleted. Round 28 VP13 Draft GUI Adopted; The expansion of the existing mandate is still pending. D67/D68.

### D65: dep: refs There's been an understatement of this year's consumption.

- Evidence: Before deletion `pnpm dep:refs packages/ui/src/WebRemoteControlMobileTaskHome.tsx:WebRemoteControlMobileTaskHome` returns 0 references, but `rg` Finds out exactly where MobileShell is. `@/WebRemoteControlMobileTaskHome.js` Import with JSX Consumption.
- Treatment: 0 is not considered to be deprecable; ♪ With the whole barn ♪ import/Symbol scanned to complete the caller, first moving Shell and navigation tests and then deleting them. dep: refs The problem of the tool itself is not fixed in this remodelling, and subsequent deletions still require cross-checking.

### D66_Other Organiser

- Evidence: Main path to cell phone E2E After the adoption, the cross-cutting life cycle continues to be checked, resulting in 3 new returns to all failed (in the case of a new one). `/tmp/pixcode-mobile-project-join-red.log`,3 fail / 97 pass: the second navigator bypasses the first time in advance Provider Sync, desktop using a mobile scope default connection successfully, old Bridge return returned invalid description.
- Processing: join shares the same configuration barrier with pending owner verification; Desktop follows the original renderer-ready Submission; Can't overwhelm existing Bridge invalidation.
- Status: 100 main returned through after repair `/tmp/pixcode-mobile-project-join-green.log`). Source Lifecycle, evidence from this team's independent test, cannot be used as evidence. VP13 The main path is replaced.

Current round of certifications: complete typecheck 67th round passes; Combining single measurements 234 pass, D66 Add a new retrogressive main single measure of 100 pass; 57th round base 0/new 0; Int Round 22 exit 0, still uncleaned Warnings. VP13 Local cell phone GUI 1 pass, using current repository Web: 5173, actual external play, isolation HOME, no user messages sent, no real remote or schedule execution coverage declared.

### D67: Cell phone opens with a task and relies on the old workspace list

- Evidence: Shared project tree will show tasks without tab directory, butmain getAvailableWorkspaces Only synthesized by the Renderer workspace list with the current Bridge; Normal bridge-open Targets are still required to appear. New item admission completed and historical tasks opened unconnected. This is static evidence of the path, which has not yet been referred to as the re-emergence of a real phone.
- Process: Expand the same Host directory admission to read and verify existing task addresses, along resolveSessionDirectories Revert binding directory, prohibited prepareSession (a) Allocation catalogue; I'm not sure I'm going to be able to do this.
- Status: New application layer and protocol failed to pass after return, associated with 110 tests and complete typecheck round 70. Round 31 VP13 Extension GUI Pass`desktop-e2e-20260911012737140-p19784-1fbf5aa543752f59`: actual play, 390px cell, case-local Fixed Reply Creates Real Endurance Tasks, to a global new directory before opening the original taskId/cwd/Reply, Desktop tab/Host The number does not increase. No, it's not. CLI Cold process or real remote end validation.

### D68: VP13 Extension returns timed out in relay pairing

- Evidence: Round 29 running `desktop-e2e-20260911010438954-p14956-f84ac66c1ea4d4d2` In 120 seconds timeout. Desktop into waiting_terminal, Web console `External relay terminal socket error`, did not enter the project navigation. The previous 28th round of the same real play draft was navigated.
- Processing: additional phase tags and dissensitized WebSocket origin/open/close (a) Rerun after diagnosis; I can't judge on that. D67 Neither right nor wrong can be attributed directly to product realization.
- Status: Round 30 confirms that timeout occurs in mobile play assignment, and the loopback receiver cleans the original mask anomaly. Independent Chromium shakes hands for both relays origin, which cannot be classified as unusable. Clean-up amend and add CDP After 31st round goes straight through, shake hands origin is `wss://pixcode.uthakkan.in`. The root causes of the failure of the first two sets were not determined and the network/development services were not eliminated once by claiming to be intermittent.

### D69: Composer still follows old workspace/sessions-index Candidate link.

- Evidence: sessionsMentionProvider Through Tab with remoteSession STONE ELECTIVE WORKspace, sessions-index (b) To decide on the candidates; fileMentionProvider Read-only workspacePath and relativePath Build key. The project task cannot be mentioned without opening the directory, other roots files are absent, and simple threads multiple root will overwrite the same name file.
- Processing: pre-spec 6.0.4; Reuse the current ProjectService public contract for Host to delete the old tab count and sessions-index Lines to group the path. The document is still from the same Host fileService Read, absolute path to repeat and display root name separated.
- Status: 8 new providers returned to the first wheel 7 fail / 1 pass; Could not close temporary folder:%s After accessing 6 files 84 tests were passed, including real workspace searcher selection for remote attachment and zero requests. Full typecheck 73, artchitecure 59 (baseline 0/new0) adopted. VP14 Round 33 GUI Pass`desktop-e2e-20260911013146831-p21568-5a8a51dea879dad3`), root display, relative/absolute link, Chip ID and cross-catalogue item title/task; Still pending, local coverage cannot replace mobile phones and real remote references.

### D70: VP14 Use original clear not confirmed Lexical emptied

- Evidence: The relative link to two root candidates and successful selection of A has been shown for round 32; Here we go, WebDriver. elementClear/sendKeys, click B and read Achip. The test did not confirm that the editor 's state had been replaced and that the assertion could not be attributed directly to the root map. Existing warehouse setInputValueByTestIdDom It's been dealt with in a clear way. DOM Clear does not match Lexical state.
- Processing: reuse existing Lexical E2E Bridge writes and confirms the body state, continues to retain B 's absolute link to the Chip identity claim and does not modify the product map logic.
- Status: Only the 33rd round after the test driver has been corrected, A/B The links and identity claims were retained. No product document map was modified accordingly.

### D71 Root Reconstructs no restoration of the unsubmitted drafts of the items

- Evidence: openProjectDraft First time render carries initialTaskDraftbut recoverVisibleSession/bootstrapPairedSession Later on, render does not carry; useRootPlatformEffects You'll call the no-item parameters. startDraft, will draftProjectId Clear. The full page reload memory store also does not have the field, and the existing composer is only used to save the text and the model.
- Processing: pre-spec 6.0.3; Yes, I do. workspaceKey Draft scope saves optional item attributions, mobile phone is restored before prewarm. Reuse Original promotion/Cleaning up, no. main/relay Increased operational status.
- Status: Determination and Root reconstruction failed first; program cannot copy tissue to Session The return of the draft also failed. After repairing 8 files 85 tests, typecheck 75, architecure 60 passed. VP13 Round 34 Real Page Reload + Submit + Reopen through `desktop-e2e-20260911013709698-p23351-af24792bba497b51` 14.3 seconds), body, projectId, cwd, eventually taskId All of them.

### D72: Previously listed as mandatory for remote timing/free time, without checking existing product limitations

- Evidence:`docs/off-peak-task/spec.md` Multi-end Entry and `docs/ui/scheduled-tasks-main-view.md` Clearly stated Scheduled/Idle-time New locally restricted projects, old remote tasks continued to be managed and mobile phones hidden the portal; The Virtual Project H1 decided only to bind the Virtual Project and to fix the catalogue, without explicitly abolishing the remote restrictions. The previous implementation records had identified the new open remote end as a gap and were not sufficiently substantiated.
- Processing: a step-by-step confirmation to users that the scope is extended; Continue to relocate projects under the existing local new border until confirmation, without expanding the scope of the source settings to Agent/Schedule channel.
- Status: The user asks if "the remote cannot create a new item" and has made it clear that the limit is only for the creation objective of the scheduled/time-in-time task, and that the remote item is not affected by the normal dialogue. The current schedule scope continues to be maintained, so that this restriction is not recorded as a new introduction or as a functional omission without the addition of a remote schedule.

### D73: clean-up audits still found no old empty creation chains for consumers

- Evidence: ScratchWorkspaceDialog is no longer available JSX/import Consumption, only ChatEmptystate re-export two helper for old tests; Root's createScratchWorkspace Callback continues via App to Shell, but Shell does not use. dep: refs For the first time, a file name was used instead of a physical report, which was rechecked after reading an export and cross-checked with a full-port RG. There are three other stocks that have been tested only setup, which is not conclusive and cannot contribute to effective coverage.
- Processing: Remove old bullet windows, helper tests and empty loops and remove unused import/parameters remaining from this change; Retain independence fileService Public IO Method, this item is not borrowed UI to assert the old client RPC It doesn't exist.
- Status: Old bullet windows and switch chains have been removed, 6 files have been adopted, 102 cases have been adopted, typecheck 78 has been adopted; Full-impact round 6 in progress.

### D74: two remote Renderer list caches still only unread

- Evidence: Full-time search remotePinnedTaskStore / remoteTimelineTaskStore, only connect to the production caller refresh and Header rename/pin/archive It's... upsert/remove, no components subscribe to or read items. The connection is still waiting for these two caches to be read, and Hyader maintains an additional optimistic/roll-back copy; The new ProjectSidebar does not consume them with the global Controller query.
- Process: First add a spec, remove caches and refresh port/writing calls. The reservation was actually made Header/The global search for consumption involves not expanding this clean-up to change the H4 global search syntax.
- Status: Two caches, links waiting with Header optimistic/rolling copies have been deleted. First cleanup of missing line calls, checked out by typecheck 77; After completion, confirm that there is no UI quote, typecheck 78 passed. Failed to connect the time series back first, deleting the old refresh port and 4 files with Header, option, 67 cases passed; attachment/Identity/owner route reserved.

### D75: Time/time items choose to still read the whole task tree

- Evidence: useAutomationProjectOptions Use only projects, but call readTree, additionally read the task and enter the automatic archive path. Read-only directories readProjects Exists.
- Process: New candidate for readback failed first, changed to readProjects; The new range is temporarily maintained on the existing product document to confirm that failure to respond is not considered as authorizing the addition of a remote dispatch capability.
- Status: Read-only directory returned failed first, changed to readProjects After 4 files with remote cache cleanup 67 passed, typecheck 78 passed.

### D76: H2 Cellular Setup Directory is mislisted as interactive

- Evidence:`docs/ui/settings-sidebar-layout.md` Make it clear on the phone. `/remote` No page entry is currently set; The existing source settings configuration is also a desktop configuration face, and returned to a cell to access the desktop configuration connection. The "cell phone set-up option unopened root" was previously identified as a gap, also crossing existing product lines.
- Processing: H2 maintained already desktop/web Sets the list of candidates for the item roots directory; Cell phones only verify existing tasks/drafts and replayable borders without adding new settings or expanding source settings.
- Status: The acceptance and inspection coverage has been corrected; The real remote multiple root configuration is still a desktop settings validation.

### D77: grouping sending default fixture parameters

- Evidence: Round 35 before start-up E2E The blogger adds: manual-review Default Capture, use replay must be visiblely assigned fixture; No application was made and the product was not recorded as failing.
- Processing: using existing common, VP13 and VP14 case-local fixtures, keep the full rerunable command.
- Validation: Round 36 passed, `desktop-e2e-20260911020045948-p49055-2d26d5dab6dde052`,5 file 13 cases (10 cases) GUI, 3 Bot synthetic, including clean desktop items, double root Composer, 390px drafts reload/Submitted/reopened. Still pending, no promotion.

### D78: Job line allows copy only, browser rejecting the drop of the move item

- Evidence: Round 37 true original drag does not show a confirmation box; DOM Event recorded as dragstart allowed=copy target ragover effect= move Dragend effect=none, no drop. The old task line only sets permissions for the workbech copy, the new project target requires movement, and the browser rejects the incompatible operation.
- Process: Add D2 spec, task line allowed copyMove; The projects move, workbench copy each retain semantics. Returns the cancellation of root missing items without changing attribution/roots, reconfirming atomic movement, maintaining session CD.
- Status: 38th round passed, `desktop-e2e-20260911020808906-p52221-4f812704888105ce` One pass, 10 seconds; Both drags show drop, cancel and confirm the true SQLite attribution/roots/cwd The assertion is adopted. A total of 4 files were passed and typecheck 79 were passed. Then fill in and open the text's assertion, to be next. GUI.

### D79: Cold restart test helper mandatory waiting for default directories that should no longer be opened

- Evidence: VP16 39th round of actual model requests proved CREATE/LIVE A+B, read-only AGENTS; Helper waits for PixCodeProject after the complete process is restarted. The newspaper "Main interface does not reach the workspace". F5/F13 Reactivate only the last active A and no additional default tab should be created. The target parameter for the helper is already A, the prefix waiting to write the dead default directory.
- Process: Both reboots helper only await their express request workspacePath, reuse process exits with profile brush barrier; Do not initiate behavioral change for testing.
- Validation: two parameterizations returned first failed and 2 files were amended and 3 cases were passed; Round 42 full cooling process resumed. See D81.

### D80: Test starter for the independent old checkout does not have tsx command entry

- Evidence: The cross-prosecution was activated twice before the old checkout was started. `pnpm exec tsx` No, no, no, no, no. `apps/pixcode-cli/node_modules/.bin/tsx` Existence and failure, without entering the warehouse to write logic.
- Processing: Actively load scripts using currently installed tsx loaders, while the business module is still fully excavated from old/ new checkout resolution; Old CLI Contracts compile independently in the old checkout without giving the old code to the new workspace package. Three data path environment variables fixed to the same isolation before the process starts HOME Scripts have catalogue prefixes and environmental consistency assertions.
- Validation: Enduring Script `scripts/verify-project-upgrade.mts` Phase 5 was fully adopted; Old Writer actually changed name, deleted, created new, new facts owner injected real CLI Store confirms and clears, body/outline/history checksum/Attribution is retained. This does not declare that the old Server binary and stdio transfer are overwritten.

### D81: Full cold recovered follow-up The combination is not enough to explain the cause of the match.

- Evidence: Round 40 CREATE/LIVE (a) The capacity assertion is passed and the historical mission that has entered A is fully restarted; COLD Requesting Return `Missing DeepSeek e2e fixture for POST /anthropic/v1/messages`, no expected response. Grouping shared capture files is then reset by other case, without complete matching evidence for failed requests. The remaining 13 cases were passed and the cold recovery could not be counted as passed.
- Processing: to rerun the case separately and to save the model request and pageshot before cleaning the data; Confirms the match/run-time facts without expanding the tracker or changing the product logic to eliminate the failure.
- Root cause: request for deposit and request for deposit under round 41 CLI The blog confirms that: manual-review Default Injection 240-token contextWindow / 80 output, triggers an automatic compact that is not covered by this example. It's the tape that doesn't match. `CRITICAL: Respond with TEXT ONLY` Requests for maintenance of abstracts not yet regular COLD Responses; This request already contains A+C capability with only A AGENTS. The summary request cannot be swallowed by a loose response machine.
- Processing adjustments: continuation WDIO Existing case-level cutting conditions, using the normal 128k window for example, avoid mixing auto compact into multiple directory life cycle acceptances. Additional independent network products are retained. Round 42 `desktop-e2e-20260911022115498-p80539-9be2fa2abb7679cb` Adopted (1 instance, 13.4 seconds); CREATE/LIVE The normal model is requested as A+B. COLD A+C. AGENTS Always only A, same. taskId/cwd.

### D82: complete impact test and GUI In parallel, two existing Web transports waits for timeout

- Evidence: Round 7 1723, document adopted, document failed; webRemoteControlTransport Two cases. waitUntil Timeout, no type/agreement asserting difference. This round runs the complete Electron build with GUI; The document contains 500 ms/2s The real socket waits, before the 6th round is fully passed.
- Processing: Rerun the document independently and then execute the full set of impacts in a series of phases; Do not change the length of the waiting period or modify the transport accordingly. The load-related is only a current assumption and cannot be addressed by writing the root causes.
- Independent comparison: the current first round is in another round ACK The deadline is used for timeout; Then the current version was passed with the old independent checkout in 27 cases. The transport source code and the test have not been modified and the cause of the delay cannot yet be determined. The complete impact set of the 8th cycle is passed by: 1724 file / 14937 test,2 file / 14 test skips with configuration, 303.55 seconds. Could not close temporary folder:%s

### D83: URL The metadata test server is not open Provider Initial Sync Channel

- Evidence: Round 43 VP17 New remote task failed before workspace attachment. Desktop log is: Provider Provisioning failed for the first sync, independent Server log as `Unknown channel: provider-provisioning-target`; The original 7 cases were adopted. Before URL Use example to access only project metadata, not gone Provider admission.
- Roots: Test fixture unsigned `providerProvisioningTargetEnabled: true`, and the production of ServerCore has been spread. Not a Project Directory or Agent Implementation failed.
- Processing: fixture by producing ServerCore Open Channel, delete manual copying Provider Profile, with original sync; Server log/network/stopchart continues to authenticate when retention fails.

### D84: the authority cwd of a remote project is selected again by normal directory

- Evidence: Round 44 Provider Synced, Host will `/tmp/.../repo` We'll retie it. `/private/tmp/.../repo`; Renderer immediately cancels the logical attachment, eventually blank. Click on the original CD, normal open-project Branch again canonicalize, and the project navigation accuracy check failed.
- Root: existing Host directory/identity is used as undefended user path, with the cwd being determined in each of the two phases.
- Modify Border: Draft Project and History open-project/Host bind, skip the renderer second path resolution; Normal folders choose to keep canonical folders. Has a name, a name, a name, a name, a name. continuous/mobile Replayable. The path aliases return first, then they are repaired and continue with the real remote use.

D84 Reply: Path aliases returned to failure (57 pass / 1 fail), fix back-end remote navigation/Controller/History 5 69 adopted; typecheck 83, architecture 65(baseline 0/new 0), lint 28(48 warnings/0 By the way. Continue with the 45th round of real remote execution.

### D85: URL Actual implementation was successful, but project attribution and additional catalogues were missing

- Evidence: Round 45 is at a remote cwd and received actual Agent Responses; Capture model request does not attach root to skill, test the project_id for the pre-cleanup query remote task line NULL. The double-pool attribution/reopening of acceptances has not yet been achieved.
- Positioning: Supplement to Source Receive createSession Parameters and the observation of the Renderer draft owner first distinguish between loss before dispatch and loss of service route. Normal RPC The method log is not sufficient to locate the field. The clean-up will remove the isolation chamber after failure, and evidence must be stored in the library before clearance, as is the case; Unable to read and error path or SQLite damage with cleanup.

D85 Position results: Round 47 Renderer draft correct projectId/cwd/identity, 46/47 Round createSession None. projectId. Static Position to `ReplaceableConversationTransport.sendCommand` still only old single-parameter signatures, discarding new contact; The local/cell phone used directly without the agent was not found in the original test. Complements the transfer return of proxy-moderns, then cross-penetrates the original parameters and does not add new extrapolations or service-end compensation for writing.

### D86: Unconditional cancellation of incoming attachment with old branches of re-used tab

- Discovery: along VP17 The second half of the "Scrap-Scrap-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Screen-Spec-Spec-Spec-Screen-Stock-Screen-Screen-Screen-Stock-Stock-St-Stock-Stock-Stock-Stock-St `selectRemoteWorkspaceProjectFromDialog` Unconditional after re-use tab sessionId), does not distinguish between temporary attachment and tab current owner. Project Navigator Reuses Current sessionId, the old logic would therefore undo the connection still in use.
- Process: Pre-parametric validation "Additional temporary connection should be cancelled/ Current owner should not be cancelled" and only fills the equivalent judgement of the owner; Actual mandate recommenced VP17 Follow-up validation, not before implementation GUI Overwrite.

D85/D86 Monometrically: Both problems have failed to return, amended V4 runtime/proxy, long-end history and project navigation 3 documents 72 passages. Round 47 retained independently of Renderer Draft, Source createSession Participation and mission facts JSON, where the loss of attribution is in transit; Full remote execution and reopening is still to be confirmed in Round 48.

### D87: Far E2E Select unpublished preheating rows from the original tabs

- Proof: 48 Round Remote Model Request contains attachments createSession Correct. projectId Two bankers say yes; The mission was reopened and another one was searched. taskId. The fact that I'm not the only one who's not the only one who's not. JSON Show, SQL `WHERE project_id=?` Preheating rows to the front (cli_last_outcome =NULL The actual completion of the mandate is the latter line. The interface does not display unpublished reservation lines by contract.
- Processing: same `cli_last_outcome=completed` Conditions wait and read the actual tasks performed before the UI is reopened; Do not allow UI to display reserved lines to match the tests.

D83～D87 GUI Reply: Round 49 `desktop-e2e-20260911025248939-p13972-1d10009d9a508916` The original 8 cases were all adopted. Remote actual creation request carry projectId, the context of the model has additional skill, source task/project/host/cwd/The text is persistent, the Controller has no copy of the Host task, cuts to re-open the original text, and removes the entry without deleting the text. 48th round 5 other documents passed (cold recovery, quotation/traw, mobile phone, Bot synthetic); Add VP18 Far CLI Cold recovery has yet to run.

VP18 Test facility description: Runtime Lifecycle is optional on a public interface for the first time E2E Type check refused direct call; After a clear-cut assertion of capacity, typecheck: e2e and case-local fixture check through. This assertion limits only the observation conditions for cold recovery cases and does not change the product interface to a mandatory capability.

### D88: Click on the unenabled sending button as soon as the cold recovery test sees the cache body

- Evidence: Round 50 Source finished roots BC writing, old Agent Dissose, new runtime presence; After the historical body has been restored, the sent button that the test clicks still has disabled properties, WebDriver newspaper click inserted. Not issued COLD User requests cannot be processed as model capacity failed.
- Processing: to follow the interface to actually send the status barrier and wait for the button to click after it is available; Do not change the time order of the product or add a fixed sleep.

### D89: Late to cross runtime ACK The error was omitted from the existing recovery classification after it was rejected

- Evidence: Round 51 has been changed, Renderer receives intergenerational transmission ACK Postrecords `fault.subscription.runtimeRestarted`, the interface is then fixed to the wrong page (VP17-final.png), send buttons disappear. D88 Waiting for an amendment to the environment reveals a real recovery failure that can no longer be attributed to the timing of the click.
- Root: Transport correctly rejects generations ACK; The ProjectionStore aviable event did not repeat the subscriptions on the way, but then the known runtime recycling classification of the Catch did not contain the error and therefore did not enter the existing resubscribe process.
- Amendment of borders: retention of old ACK Discard, own and original Just the exact ones. runtimeRestarted Errors are placed in the original recovery process, no new timer/ queue is created and no replays command. Use real first lifecycle/restart + In transit ACK Combination test recurrence. The definitive return failed before it was passed, and 37 related items were adopted; Round 52 VP17/18 It's a real long-range execution, reopening and cold recovery passage.

### D90: Hooks Directory E2E Just wait for the last option text during the animation

- Evidence: 52nd wheel long end VP17/18 It's not like we're going to have to go through this. VP11 The number of failures on A is 0. WebDriver has 5 menuitemradio, but it's all over. getText The first four are empty, the last one has text; The original waiting condition only checks B, exits immediately, does not wait for all roots displayed.
- Processing: the existing 10 seconds waiting condition is still used, pending A/B Once both texts are available, each claim is strictly one; Keeps the original menu UI, directory owner and deletes it, without increasing the product's delay.
- Certification: Round 52 is evidence of failure; The 53rd round of the same true cross-references was adopted, with the complete master document 8/8 adopted.

### D91: Cell phone returned to externally replayed TLS Certificate Validation denied

- Evidence: Round 52 CDP Yes. `wss://pixcode.uthakkan.in` Handshake, copy. `net::ERR_CERT_AUTHORITY_INVALID`, VP13 Stop at mobile play admission; The screenshot is "unable to connect to the transit service" and has not yet entered the project or session navigation. and D68 The earlier record of failure to match unknown reasons.
- Disposition: reservations TLS Validation, without modification of product connection/restoration behaviour; The independent verification of the certificate connection and the reruning of the mobile phone represent an example, and this round may not be declared complete until passed. curl HTTPS Success, Independence HTTPS returns 200, the certificate is issued by Proxyman CA; No changes to user agent, certificate trust or TLS Verify. HTTPS Success doesn't mean before. WSS The certificate anomaly has been eliminated.

- D91 Repeat: 54 The wheel phone is still running on its own TLS The handshake failed; Unmatched by an independent Crome WSS The probe did not succeed in establishing an application handshake and could not be returned to pass as a mobile phone. The 48th round has a full interactive record-keeping of mobile phones, and the last two rounds of failure must not be covered or rewritten to pass.

Final single Amendment: Full impact test for 9th cycle passed, 1724 file / 14942 test (2 file / 14 test skipped by configuration), 341.12 seconds; Organization D84～D89s. D91 The outside replay certificate is still recorded according to the environmental verification limit and does not need to be tested separately for cross-checking with alternative mobile phones.

Finally, the door is closed: typecheck 87 passed; Lint 32 is 48 warnings / 0 error; Arditucure 69 is the organization 0/baseline 0/ new 0; Change the file format with guit diff-check passed.

### D92 User acceptance finding UI and creation process deviation from old version

Creates a local/distant selection missing, a partition folding/ drag and an overtime operation lost, a line-based ellipsis number, and a connection entry at the bottom. By user screenshot and z-code-2 Resume interaction, retain the host data as abstract; Timelines hide only the entrance.

### D93 Empty Group moved backwards to an empty item

migrateGroups Yes. hosts.length = = 0 visible creation of empty items, contrary to "no session does not migrate". (a) The initial relocation only deals with members who have not been removed; This container checks the source by backup and does not remove hand-held blank items by Group name. SQL/checksum No change.

D93 This machine is repaired: 19 hand-held Groups corresponded in the same order with 19 over-named migration projects, 11 of which were zero members and zero root. Check current line unchanged and taskless/move/Bot/After the remote entry reference, backup and remove the 11 misgenerated containers from the service. Backup: `~/.pixcode/backup/empty-group-repair-20260911-gq2grh`.4101 mandates retained, remaining 15 tables kept; 41 useful items retained, quick_check and external key check passed.

### D94 Addressing the test issue of regression and linking life cycles

The 55th round of tests. WDIO Text Selector Miswrite As Composite CSS and only Chinese; Amend to be a legitimate, bilingual selector. Round 56 local UI/Directory selection is passed, the offline fixure first reload is not ready for work area, and the later remote selection is mischecked for first offline Host, resulting in a failed string; Add running time DOM/The layout diagnoses and selects the target Host to retain the original business assertion. Creates a wizard to complement the connection to complete the callback and temporary release of attachment, and avoids the session/director binding process when using the old connection window.

### D95 The cross border selected in the project directory

The first version of the Re-useSettings attachment can only be called on the desktop, and the cell phone does not have this interface. The closing list is: projectService.readDirectory(hostId) Route, Host assembly layer reuse fileService/systemService, UI DirectoryBrowser no longer guesses by current tab or platform; Do not read and write project libraries, do not create workspace/Agent. Round 57 8/9 passed (deffixional readiness missing); The offline item passed in the 58th round, and the new type of card check failed to open the animation without waiting for the opening, and the visibility was turned on and the business assertion was not relaxed.

D95 Structure entry: a project public service with an additional 1 directory search intent was found to be exposed to public control as well as 4 internal ports of the old read-only adaptor. dep: refs Confirming that it is only by legacy-single-root Use, move back to private realization; The IO injection port also remains in assembly realization, while the public service retains nine methods without raising the threshold of the door-bar.

### D96 Replaying cell phone check-up. TLS Limits

Round 59 master desktop file 9/9 adopted. Finally reconstructed round 60 running 6 files, with 14/15 approved, covering desktop creation/ editing, remote creation/dir selection/implementation/reopening/restoration, multiple root references and Bot; Cell phone. VP13 Copy that in mobile play admission `net::ERR_CERT_AUTHORITY_INVALID`, 120 seconds for example to overtime, has not yet reached the new cell phone creation and directory selection assertion. Do Not Close TLS Verify, do not use the desktop simulation narrow screenshot as a mobile phone shared-host Function passed. Evidence:`desktop-e2e-20260911041509471-p81756-b19a03b8965c1300/summary.md`.

### D97 Response screenshot must restore the real theme and sidebar status

When adding 390 px screenshots to the 61st round, triggers the automatic closing of the existing Worldspace ShellLayout sidebar; Clears the view override does not automatically expand, with subsequent clicks on the 4px width closed area. Toggle only the dark class is not enough to switch PixCode theme variable, the screenshot of the marked light is still dark. The test is changed to the existing one. setTheme Test entrance, wait. theme-pixcode-light/dark Take effect, and expand through a real sidebar button after restoring the width of the window; Do not change product-responsive strategies.

The final review also found that the Host connection was saved and could still be clicked " Add Connection ", which would go into the second process. Adding sending Promise first failed, then using existing connecting status to disable the entry without adding a new status or queue.

This UI correction final validation: Round 62 re-constructed, `desktop-e2e-20260911042339326-p86585-46199afefdcc6fd0` Desktop 9/9 Passed with actual remote creation and directory selection, task execution/reopen/CLI (b) cold recovery; 1200/390px, PixCode The creation type/editor layout of the dark theme is confirmed by manual cross-checking of the screenshot. Single 29 documents / 129 adopted; Root typecheck 5 adopted; Lint 3 is 48 warnings/ 0 error; "Architecure 6 is base 0 / new 0 / internationals 0; 39 file change formats with guit diff-check passed. Phones in the 60th round of 6 complete files TLS Failures remain unresolved and cannot be replaced by round 62 desktops.

Structural impact: project-sidebar UI status, project service, Host intention route, project-storage Responsible for the first conversion of old data; Directory IO repeats the Post assembly file service, which connects to the established connection manager. (b) Save and then add an entry and unturn the machine; Do not include a copy or queue of the task, desktop continuous/ mobile replayable link.

This code (includes single measurements/E2E Add 1487 rows, delete 463, net 1024 rows; Add a new form step-by-step and directory appropriate for reuse UI/Connecting mechanisms. The new document is being saved and then re-examining it. baseline/new/violations Still zero.

### D98 Migration ID should be followed CLI Numbering rules

User indicates `v3_projects` Mixing the schema code into migration ID. CLI This post is part of our special coverage Syria Protests 2011. task-index There was no version of the book, so the first one should read `0001_projects`, the two libraries are each increasing. Only the expectations in the renaming and initiation/upgrading tests; SQL Text (including v3 comment in checksum input) remains as it is and adds a fixed checksum assertion. Do not add aliases or a second migration logic to a public runner for a temporary name for the development period.

Backup, change name in copy and call the current projectStorage.migrate, confirm application=[] all business tables Hashi remain unchanged and only update in real-world services schema_migration.id. Checksum, app_version and application_at 4102 missions, 41 projects and all 15 business sheets remain the same. quick_check/Check through with external keys. Backup and reporting: `~/.pixcode/backup/migration-id-20260911-cppLK7/`. The first copy asserts that it returned because of Node SQLite null-prototype Row failed unlike the normal object prototype, before the real-world modification; When comparing, the line objects are unified and then passed without easing the field assertion.

D98 Validation: 5 file / 34 individual approvals (including first upgrades, repeated start-up, downgrade and public runner); ♪ Root typecheck pass, Lint is 48 Warnings / 0 officers, architecure baseline/new/violations Both 0, format and diff check passed. Round 63 `desktop-e2e-20260911044122173-p94329-bf236dca664095c7` Rebuilding Desktop 9/9 E2E Pass, front window confirmed app `0001_projects` and CLI `0020_session_soft_delete_outcome` Achieved. Impact module is: project-storage (a) a declaration of relocation; The schema_migration is still the exclusive preserve of the public runner, and the sequence of start-up is the same as the desktop/cell phone sequence. Code contains 15 new lines for testing, delete 8 lines, and add 7 lines.

### D99 Item lines repeat missing icon status and shortcut buttons

User is more clear: Old WorkspaceSidebarItem does not have a stand-alone arrow, but rather Folder/FolderOpen;♪ Over must be kept ♪ Ellipsis/ListTree/MessageCirclePlus Three shortcut buttons, right buttons just add. The right-key menu was used as an alternative to the current operation and the file tree was not returned. This time, check the old row icon/operating area directly, using the same operational definition for more drop-down and right-key uses, and the file tree resets existing components and host binding; Single root opens directly, multiple root selection, zero root disabled. The component returns with 5 failed first; TooltipProvider is a real application outer layer, and the test is the same. Provider , then validate the menu pointer life cycle without changing the tooltip production.

### D100 Returning from a file tree will lose the item folding status

Actual E2E `desktop-e2e-20260911044927627-p7359-cb8e4a4e218a1954` Read and read right through more edits, two root files, but finally found items aria-expanded Turn back true from false. The root is the list of tree replacements that will unmount ProjectNode, inside useState (a) Reset on return; Not a new button event bubble. Hand over the folding value of the Host + project ID to the permanent sidebar, and the line will only render the controlled value and send the switch command and keep the single UI owner. The test also replaces the actual navigation of the default project to avoid new examples ending the contamination after the new root.

Second round `desktop-e2e-20260911045203103-p11417-ebd0e1c6d11d98d5` 9/10 Pass: Project Line Full Interactive, Multi root file tree, unopened remote root actual file reading, remote task and cold recovery. The only failure is the old offline fixture refreshed and entered API Key, welcome page. oauth/login test id, no access to the offline project assertion. Reuse Existing loginWithApiKey Test preparation, implemented only when a welcome page does appear, without modifying the log-in logic of the product and without weakening the offline cache assertion.

Round three. `desktop-e2e-20260911045528228-p14085-79b286cd69402942` Main file 10/10 passed, containing offline cache loads, new line full operation, multiple root/Remote file reading and task cold recovery; Manual check `VP20-project-row-hover.png` to the icon and three buttons. 19/ 54 adopted; root typecheck and eventually E2E Passes non-output type check, Lint is 48 Warnings / 0 errors, architecure baseline/new/violations Both zeroes. Cell phone. shared-host The branch has a path check, and the current round has not completed the authentic phone file tree validation, both of which D91/D96 Environmental restrictions are not rewritten to be adopted.

This time own shut-down: project-sidebar Holds folding and file target, menu shared action definition; View the remote file reuse already bound to workspace. No new task queue, database copy, protocol or migration, desktop common / mobile replayable boundary remains unchanged.

Code contains single measurements/E2E Add 685 lines, delete 123 lines, net increase of 562 lines; The new code is mainly intended to restore the file navigation and the corresponding regression. 18 This task file format check and diff check passed and the structure door remains closed after the temporary storage of the new file baseline/new/violations All 0s.

### D101 Editor missing existing directory list form and deletion entry

The user screenshot reveals that the first root is added to display a large empty card, and the directory is presented in a full path and original single box; Edit the bullet window without deleting the button. Static tracking confirmed. primaryRoot Saved by editor, Host Endurance, by prepareSession cwd, major directory capacity exists but access is not achieved by reference. This time, fill in the list of directories, with main/set as main and bottom soft deletions, following the original service and ownership and without a separate catalogue/task to delete logic; I'm going to have to complete the check and the check. E2E.

D101 Return: All of the 6 new components failed before restoration, 19 documents/ 63 individual measurements were passed after restoration. First Wheel Desktop VP22 Major directory saver, restart, remove, new task to B and editor deleted, but the last test database asserts that the true column project_id is miswritten as field field id, report no such column: id; Fix the read-only claim with the existing schema, without changing the product. Evidence:`desktop-e2e-20260911051307158-p24991-fd711d370419e0ee`.

D101 Final validation: second round `desktop-e2e-20260911051449253-p26668-5ffc16408305af4f` (a) The main desktop file 11/11 was adopted; 1200/390px with PixCode The dark theme screenshot is manually checked and can be found on the list of directories, main status, end-line additions and left-hand deletions. The main B database save, the editor reopen, the removal of the unset, the new task cwd=B, the soft deleted original directory file and the roots reservation are all actually asserted. 63 single measurements, root typecheck, E2E Non-output type check, fixture check passed; lint 48 warnings / 0 errors, architecture baseline/new/violations All 0s. The actual remote-controlled check-ups were not completed during the current round, and no new ones were added protocol/Host/CLI/Database changes.

Structure scope is project-sidebar(ProjectEditor draft/submission status, Host persistent unchanged) and i18n; Reuse getPathLeaf And the original. saveProject/deleteProject/prepareSession. Code contains new 371 rows, deleted 44 rows, net 327 rows. 11 This task file format and diff check passed.

### 2026-09-11 Product Experience Retention Return

- Original expectations: Virtual project remodelling of data replacement models, retaining old interactions that were not explicitly cancelled. The review found ranking priorities/preferences, page breaks, folding memories, selecting highlights, filing exits, top feedback, file tree and mobile phone tags, remote menus/diagnostics and top selection defaults; The unreading points were also missed.
- User ruling: Old Group does not resume and initiates projects do not enter the draft catalogue; The rest of the old experience is preserved and the item name is restored by folding unread points on the right. Write back on spec and VP23–VP27 And then it's done. Another editor roots amendment has been made to the current working area to retain the change and not to mix it with the current result.
- Boundary: CLI/Host Data attribution, migration checksum, continuous/replayable No change; Resumes the UI feedback in transit without restoring the old double-written fact cache. Follow-up practical tests and anomalies are written back.

- Additional check: ProjectTaskRows pinnedTasks, while the TaskList is only rendering tasks, leading to the top area not only missing titles, but also missing lines. Adds the real TaskList assembly back. The remote diagnostic omission also includes the host assembly with only a projection state and discards the current error; Connects the original owner to read-only projection and log, not in the UI cache connection truth.

- Additional contact retrace found: the cell phone task file tree cannot directly change the display path and must wait until already available shared-host Attachment switch; The lateness after closing is discarded. Management services connectProfile Not carried TransportContext.onLog This leads to a lack of reality in the reconnection of the project probe/upload Progress; The connection is still the only one left by the host injected into the original progress echo.
- Test deviation is recorded separately: the first Electron WebDriver created session timeout, not yet in use; Rerun succeeded. The new example of the initial death of the author in Chinese and the failure of the English-language environment was replaced by the existing bilingual case. Unconditional toggle sidebar after the cut-off of the old master file, and the internal layer asside fixed width is misappropriated as the width of the contact panel, effectively closing the panel to 4px; Change to read Shell's actual panel width after condition. The adaptation tests were not carried out by modifying product behaviour.
- Implemented: 16 documents / 72 related individual approvals; Overwrite running/prewarming Stable Sorting, Double Time Preferences, Page Breaks, Unread Host Segregation, Highlighting across Workspace, Failed to Archive, pin ACK/Querying for two sequential and failed rollbacks, late results of the cell phone file tree, the remote sync entry threshold and the isolation of the connection logs of members. Structure door block baseline/new/violations All 0; Root typecheck and E2E typecheck passed; Lint 48 Warnings / 0 officers (old warning, no new warning for this document).
- Desktop Master File `desktop-e2e-20260911054217420-p41656-43031825c9424f42` 11/11 Adopted, including new VP25 The real remote tasks are de-lighted, re-opened, the archive exits the body, the archive only writes the remote tasks-index; CLI The text is retained. New List File `desktop-e2e-20260911053640514-p37956-70e68e684c250479` 3/3 Passed (VP23/24 and VP25/26 , remove top, navigator selection, 1200/390px and dark theme). It's updated. session-management Skill does not rank variables, avoid continuing to place 'CLI Time sources are misinterpreted as "only updates are allowed".

- Eventually, the review found that in transit pin if ACK And the query value equals the desired value" releases, and the other end immediately follows by removing the roof, which would allow the intention to permanently obscure the latest facts. Add a new cross-reference after red, remove the defined tag and equivalent effect, and order release upon completion of the current refresh; Synchronising folder failed:%s:%s
- This is my mobile. VP13 `desktop-e2e-20260911054347850-p42852-87fc8addca4cc9d8` Matching started with current Web:5173, but pageshot display `AUTH_FAILED / Mobile connection has expired`, not on the front page of the item (this round is not earlier) TLS Wrong. New/file tree/access signs for real mobile phones are still not accepted and desktop narrow screens or component tests are not counted as mobile phone link passage; No change or circumvention shared-host Boundary.

Final review: Simplified pin, all 16 / 73 of the documents are adopted and root typecheck is again adopted. Rebuilded List E2E `desktop-e2e-20260911054637517-p44337-88f4615fa4853a48` 3/3 Adopted with 1200/390 dark theme screenshots containing uncaptured, folded unread, preference for reloading and updates. A total of 14 examples of desktop adoption in conjunction with the main document 11/11; Cell phone. AUTH_FAILED And the truth. SSH/WSL Synchronization of unaccepted restrictions retained.

Structure entry: change the module to project-sidebar(UI), remote-projects(adapter contract and read-only projection) with existing host assembly. CLI/Host (a) Maintaining original monographs; UI has only preferences, goals and intentions in the process. Command path follows windowController/pixcodeTaskService, archive UI clean-up and remote synchronous dialogs, desktop continuous/ mobile replayable. Final door-barrel. baseline/new/violations All 0; This round of TypeScript contains new row 2085, delete line 391, and a net increase of 1694. 44 This task file format and temporary diff check passed; The original project Node space change is not included in this submission.

### D103 The order of items that were lost in the first move

Users expect the previous projects to remain old after the upgrade setting.json list. Old UI From lastWorkspaceSession Resume order, but first move first without sorting tabs DISTINCT Query in Map and add settings; Map does not change the order of insertions for already key set, leading to the history directory crowding ahead. ♪ Fixing only ♪ project-storage , and then stabilize the addition of a history directory and valid group; projects.position Continues to be the only fact of the host order, UI does not add a second sorting state. recentProjects is not the source of the sidebar order. The library of the existing ledger does not remove or overwhelm user drag sequences. SQL/checksum No change.

Validation: Add regression first, local and Server owner both of which repeat the order error; 4/ 24 storage tests were passed after repair, including the saving of empty items, duplicate directories, exclusion, grouping behind and restarting the reservation manual sorting. Add Real Cold Start VP28 Yes. `desktop-e2e-20260911060959726-p55732-d1c9097e6416a7e4` 1/1 Adopted, DOM/SQLite The order and updating of the statements are confirmed and the cross-graphs are manually checked; root typecheck, E2E typecheck, fixure check, Lint (48 already warnings / 0 officers) passed. Verify desktop upgrades locally only; For the sole purpose of measuring the evidence, the validation was not counted as a cell phone match or as a combination of remote acceptances.

Development deviation: new assertion in place contract.test Then over the structure 300 row caps, removed to the module migration-order/contract.test.ts, the threshold is not raised. Try to compare when split readTree Full object, old fixture missing traceId The result is a different provisional generation value, which is a direct comparison of long-term movements before and after migration, without relaxing the assertion of long-term sustainability. First time E2E Reused construction lacks testing Bridge; Rebuild and then create session timeout in WebDriver, but no example has yet been used; Then use independence. HOME Rerun passes without adjusting business assertions or adding time to the product.

Structure: Production changes only project-storage/adapters, the only serial author is the Host repository, which reads the old settlings only occur within an existing migration; The border between failed roll-backs and re-starting of the thorium continues to runner. The path to the protocol and UI behavior remains the same. Save Backdoor Ban baseline/new/violations All 0, 12 file formats pass with diff check. Run code adds 12 rows, delete 8 rows, net 4 rows; Includes test TypeScript add 199 new rows, delete 8 lines, net 191 lines.

### D104 This machine needs to re-engineer the first migration of the user after the old input is restored

Read-only audit confirmed that the current position is still the result of the old migration, the former being default, DEMO, PixCodeProject; Reserved in the historic setup of 10 September test-2, z-m, ios-demo, pixcode-v4-ios In the current library, it is numbered 22, 29, 18 and 30. Current setting.json It has been created in the wrong order in reverse and cannot be entered as an upgrade. Users explicitly request that no manual reordering be made and accept the return part of the recent data instead of self-starting the receipt and inspection once the old backup is restored.

Full snapshot as `~/.pixcode/backup/session-projects-20260909-141705/`: old job index has 4078 lines, no projects, no schema_migration; The first five items of the old setup are: z-m, ios-demo, test-2, pixcode-v4-ios, ios-demo-2. The index before withdrawal is 4111 rows (add 33 and no missing old lines), with 1 heading, 1518 archive tags and 17 unread values in the common task. The original copy integrity and external key check pass. The existing two tabs_index auto-table backups are zero lines and cannot be used to restore the machine.

CLI The old snapshot is extra. `0019_dwf_journal` Checksum is different from the current library and contains another branch `0020_dwf_run_result`; This time, only rescale app projects and migrate, so keep the current CLI The collection, don't back its schema, don't change checksum. Current CLI There were 5076 sessions, 5054 old snapshots; The text is not covered this time.

Confirm that application/database has no holdup process before execution, save the current SQLite matching snapshot and settings, and replace task indexes with complete old backup files setting.json; Original document and WAL/SHM Keep, unchanged, project_id or migrationLedger. Backup and audit: `~/.pixcode/backup/project-migration-retest-20260911-Siq1ag/manifest.json`. Revert File SHA-256 It's the same as the old backup. quick_check/External key check passed, current library 4078 rows, projects/ledger None of them exist; CLI Main file and WAL Hash is the same.

Status: Backstopped, pending start-up by current user code; The migration was not implemented in advance and the resumption of the inspection could not be considered as a manual upgrade for acceptance. September 9th was set earlier than September 10th, and the original sequence of the items should be as of September 9th of this set setting.json Receiving and Inspection. Only in-house data operations and document updates, with no changes in production codes.

### Project folding action and task line tree entry correction

The user indicates that the file tree button is not needed on the right side of the session. The old line controls the height and fades out by sharing Collapsible, and the new line is mounted/unmounted directly using the expanded condition, resulting in the sharing of animations and exit processes being bypassed. Reuse original components and original folding preferences; Removes the switch link that only serves the task file button, and the item line keeps the file. Update spec, component assertions and real animation first. E2E And then it's done.

(a) Review of dynamic evidence: first round 4/4 E2E Adopted, but starting with the first collection of frame records, starting with 31.9 px (full height 188 px), indicates that the extended frame containing the previous example cannot be independently recognized as having been removed. The test is changed to wait for the target's own and transparency layers before clicking/sampling and pre-maintaining the closing track; No changes to the product timing logic.

Second round starts with stabilization of 188 px, with a continuous drop to 0, but transparency is only 1 unmounted 0, inner layer animationName Always at closed is enter. The root is the same name grouper that shares Collapsible and matches the open of the outer project partition, covering the current project. Change to the current contact data-state Directly selects its substrates. Evidence of failure: `desktop-e2e-20260911063306405-p72094-97c1a6aba044b6f0/project-collapse-close.json`. The second failure was to keep the project closed after the previous failure without finding a job line and without changing the product base.

Final validation: after correction of embedded selection `desktop-e2e-20260911063454327-p73583-868e8aab51e45e6a` 4/4 adopted. Closes from stable 188px to 0, with transparency between exit and 35 frames; Expands from 0 to 188 px, also with transparency in the 35 frame; Reverts the full height, tasks and navigation after clicking in reverse. Revert ID to VP29(Run report old ID is) VP28) avoid renumbering the existing promotion order. Relevant single file 28 / 101, root typecheck, E2E typecheck, fixture check passed; Lint 48 has a warnings / 0 errors, architecture base 0 / new 0. knip has an unused baseline that is not recorded as adopted; Combine the whole warehouse rag with the task task solver before deleting the task task solver dep: refs Confirms the reference, type check confirms the call chain is cleared.

Scope: modification only project-sidebar No change with shared ui displays, folding preferences and reqest owner of file tree; No timeout, queue, persistent copy, schema or migration. (a) Disktop continuous and mobile replayable route unmodified; The narrow screen/observed test uses shared renderer, regardless of real cell phone matching, remote host or other platform acceptance.

Structure portal: project-sidebar/ui And share ui components, baseline/new/violations 0 per cent; New row 199, delete row 368, net decrease of line 169. Format with diff check passed and no changes submitted to other tasks in the reserved working area.

### Input box item selection player missing (2026-09-11)

The user screenshot found that the sidebar did not match the candidate for the project. Run-time CDP Read confirmation sidebar 44 and old ChatEmptyWorkspacePreviewMenu only received opened z-m tab; The old filter also stops five items before you are given cwd and displays the name of the directory. The reason for this is to re-establish the access. Share project directories/ sorting according to spec, with the menu changed to project identity, name and roots search; The search file has been changed to "search items". There is no need to modify the database or migrate.

When the menu is fully displayed, the desktop screenshot exposes the original fixed menu height to the bottom entrance: change to a stand-alone roll-out list, and the footer does not shrink. Validating WebDriver clearValue (a) Not trigger reality input, to empty the search with a real keyboard; The original right-click coordinates after the layout Emulation are unstable and the layout check is placed after normal interactive validation. Eventually. VP30 E2E 1/1, single 54 and structure/type/lint adopted, as detailed in covermatrix. `pnpm knip` A large number of unused items were still reported as being fully scanned and the irrelevant codes were not removed.

### Missing unreading and detailed titles for the same historical task (2026-09-11, read-only)

User Report `sess_c9fe3101-8917-4968-9bcc-62452a655837` Unread count uncleared, list as `1111` The details are "New Tasks". Read only SQLite, Renderer React props and the day logs get:

- CLI session.title And Host tasks.cli_title Both. `1111`, the title is not lost. Renderer, the actual opening is another one of the same directories. `sess_92389c86-7b37-4966-9114-1a38617bbb0a`Other `resolvedActiveTaskMeta=null`;15:01:49.795 `pixcode-session.readSession` Report! `Session is not active`, and then 15:01:50.945 V4 conversion success. The head still depends on the old. workspace/query-cache Metadata, new projection of unconsumed project trees; The lightweight snapshot failed to catch the nudity, and the text subscription success will not trigger this title again and will eventually show the default title.
- Sets to automatically archive open and retain 7 days. Current Opened `sess_92389…` Already. `unread_at=NULL, archived=1`;`sess_c9fe…` This post is part of our special coverage Syria Protests 2011. Log 15:01:19–49 Opens multiple different ids for historical tasks, each time setTaskUnread Success. Unvisible archiveTask Call. Item Provider The memory lines are consistent with the above values in the database and exclude this is old JSON Unread residue or interface cache is not refreshed.
- The link is: Click on an old task - > CAS Clear Unread - > Project Tree Refresh - > readTree Implementation archiveInactive - >Only read 28 days ago, the pre-completed task meets the 7-day filing condition - >In the same name, add the unread task. Host's activeTaskRefs Only non-final tasks are included, and not "completed tasks in view". Therefore, the user senses that the original position of the blue dot has not disappeared and that the right side is still on the archived task; Whether to protect the current viewing task would need to be identified in the automated archiving of the interactive contract, which could not be resolved by restoring the old unread cache.

Position file: `packages/services/src/project/index.ts` It's... readTree/autoArchive,`packages/services/src/pixcode-agent/pixcodeTaskIndexSyncer.ts` It's... activeTaskRefs,`packages/ui/src/hooks/useWorkspaceActiveTaskState.ts` and `useActiveTaskSnapshotMeta.ts`. No changes were made to the realized or user database during this cycle.

### Archiving management implementation records

The settings layer with WorkspaceShellLayout is the bronco node. The former Project DirectoryProvider only covers the sidebar/compoper, and the other setup will result in two readings perner at a time. This time up to common RootWorkspaceContent and allow nesting Provider Reused, independent shell layer still mounted. Two reports, no such. table: Unresolved_refs, restricted source check replacement, unrefined tool index. TaskService deleteTask The interface 's old comment claims only to be hidden, and currently realizes the commission CLI mutateSessionFacts(delete); Make it possible to follow the current CLI Soft delete facts and do not add the current tombstone.

First round of Electron 1/3: Archiving and Deleting the Repository was passed, followed by misperceptions browser.refresh The setup page is restored and therefore does not wait for the archived page. Operational log confirmation of application back to work area; The test was changed to re-open the settings and assert that the deleted task will not be revived. This amendment does not modify the application of navigation. Users then specify that the middle dropdown is sorted, the task type classification has been removed, and only the update/create time is retained.

Validation: 12 related single files / 67 passed; Eventually, Electron. `desktop-e2e-20260911073549408-p8673-2d528e9e7a8486a5` 3/3 By including real creation/renewal inverse sorting, virtual project filtering, unarchived return, deleted confirmation cancellation, CLI Time_deleted with Host cli_deleted, re-opened durable results, search range batch deletions, grouping unfiled, and 1200/390px clear and secret screenshots and spill checks.root typecheck, E2E typecheck, fixure check, Lint (48 already warnings / 0 errors) and architecture doors (baseline 0/ new 0) passed. Real cell phone pairs/distant end Host/Windows/Linux Not running, cannot be replaced by a narrow screenshot.

Add a syntax to archivesurface, share directories owner and task attachment relations; YAML No duplicate ID, new teds files/signs exist. Four suspended references and HEAD Exactly the same, no new additions were made at this time; The codegraph scan is still not available due to index error and the static check was not written into a chart call analysis.

Structure shut-down: Archive achieved at managed project-sidebar/ui, set up with Root to assemble only the entrance, share the directory to read the owner and single router. New line 617, delete line 42, net increase of 575 rows; The new documents have been incorporated into the modules without additional inter-library synchronization or migration.

### Current mission title and automatic archiving restoration (2026-09-11)

User confirms that the current seven-day retroactive rule will be followed after repair, without adding the exception "Current Viewer Avoids Archive ": Host tree accepts a clear unarchilized re-use when archived changes are made removeTaskState, the list exits with current details; First reading of archived history still allows for visible viewing, and offline lines cannot be archived. Unread CAS This time, there are no flaws and the original logic is preserved.

Delete old details useActiveTaskSnapshotMeta and old list/query-cache Collapse, change to existing workspace-scoped getTaskMeta Reads the Host index. CLI Still the sole author of the title, Host just mirrors; Text V4 Restores the decoupling with title reading, none schema/migration Change. The project tree is still the only list to read the owner, and the comparison of the two received snapshots is not a new archive status storage.

Additional found in development: service object only + workspaceKey + taskId The title is qualified to cover the case of reconstruction but reuse service. We'll make up for failure. Then we'll... remoteSessionId (b) Joining in the reading of identity; The clean-up of the tasks is covered by the clean-up of the tasks.

Evidence of operation: first isolation E2E Done at 15:35:09.849 getTaskMeta(0.6 ms), 15:35:12.339 to complete V4 subscribbe (2484.8 ms), real history text and E2E_AMT_COLD_TITLE Normal display; No Title readSession Request. The second failure was the use of non-existent tests. sidebar-settings ID, read Public TID_TASK_SETTINGS_BUTTON , and then both of the desktops are passed. All fixture writing pixcode-active-task-e2e-:: Separation HOME, no changes to the user database. Final validation and outcome. AMT coverage matrix.

### User Additional Request Restore CLI Source library (2026-09-11)

User explicitly requests after reverting to app index/set cli/db/db.sqlite Also restores to the same 14:17 backup on September 9th. No application using the database has been confirmed, first keeping a consistent snapshot and then offline replacement complete CLI Documentation; Original Document and WAL/SHM Retained, text not removed by table, migration not modified ID/checksum. Backup and audit: `~/.pixcode/backup/cli-migration-retest-20260911-EQXKVM/`. Revert session/message/part 5076/71350/239427 and 5054/71269/239180; Restore File SHA-256 Same as the old backup, quick_check and foreign_key_check passed. app job index and set up Hash to stay the same.

Common migration between old and restored libraries still exists `0019_dwf_journal` Checksum difference. The old library contains another branch. `0020_dwf_run_result`; Retains a true old input as required by the user, without modifying the account book to circumvent verification. Application or implementation of migration is not started, pending manual testing by the user; Reverting is not an old one. CLI . The version is validated for upgrade.

### Reset task index with CLI(2026-09-11)

User again requests to restore two libraries. `session-projects-20260909-141705` Full snapshot, and reset the old one. setting.json. After offline backup, tasks-index.sqlite Recovery from line 4092 to line 4078 without projects tables; CLI It was restored to 5054 sessions, 71269 sessions, 239180 parts (same number as in the previous reduction). Two-pool restoration files and sources SHA-256 Unanimously, quick_check/Passes through external key checks; CLI Phase confirms that the app file that has just been restored remains unchanged. Current snapshots, original files and ancillary files are stored in each of the following files: `~/.pixcode/backup/project-migration-retest-20260911-ZeaZCj/` and `~/.pixcode/backup/cli-migration-retest-20260911-PBjmXq/`, README This audit was recorded with the police. No changes were made to the migration account book or manual order, no applications or implementation of the migration was started and left to the user for testing.

### Auto-archive trigger point detached from the project tree query (2026-09-14)

User Report `sess_aa1fce05-2987-4915-86f7-69a5fd18f669` Can't open. Two bank lines, projects, catalogues are normal; CDP Recapturing in dev applications: 22:08:04.86 setTaskUnread Clear unread 22:08:05.10 V4 Subscriptions start 22:08:05.34 sidebar refreshed readTree Trigger archiveInactive 22:08:06.28 Tree falsetrue call removeTaskState, details are returned to the draft. The session was completed on July 24, and the user opened the automatic archive for seven days, after it was exempted from filing only because it was not read; Four other meetings with the same name opened around 2200 hours on the same day were also archived. User decision: The task for conformity should no longer be on the list and the filing determination cannot be triggered by clicking on the session.

Processing: add a Host Time Scanner `packages/services/src/project/autoArchiveScheduler.ts`(First round after service assembly + hourly + `taskAutoArchiveEnabled` / `taskAutoArchiveOlderThanDays` After the change, we're going to sweep, we're going to merge, we're going to clean, we're going to clean, we're going to clean, we're going to clean, we're going to clean, we're going to clean. desktop-attached-remote I don't want you to start. `readTree` Get rid of it. `autoArchive` Side effects; And delete the uninjected ones. `beforeRead` Entry and non-launchers `workspace_task_list_changed.reason` Take Values `auto_archive` / `realtime_sync`. Do not add the exception "Current View Without Archive" and follow the 09-11 ruling. AMT02 Reword: Old jobs are read after seven days of archiving, with the settings changed to scan the archive and leave the list, and the old unread jobs are only unread and kept open.

Validation: Scanner singles of 5 items (first round/spacing/dispose, closure strategy and broadcast only when there is a change, combined cleaning, continuation of the interval after failure, key setting determination) + Project Services/Baseroom/UI archive clean-up associated with 4 files 27 passed; Singular measure of impact 1772 / 15405 adopted, only failed `taskIndexRepoWorkspaceIdentity.test.ts` \_Other Organiser `0006_default_workspace_tasks`(fd0061d734, introduced, not related to this). Desktop E2E `desktop-e2e-20260914-143027-962` AMT01/AMT02 2/2 Adopted, AMT-facts: read old task = 1, unread_at =NULL And, arcchived=0, activeTask Still for the task. root typecheck, desktop typecheck: e2e@salms: #Feb14 pic.twitter.com/w0 — @smcmc #smc — @smcmc (@smc) November 9, 2014 The only new violation against the architecture door is the branch. `packages/ui/src/root/resolveConversationWorkspaceTarget.ts` Unattended documents, not relevant for this time. Real phone remote control with SSH/WSL (a) Long-range Host unrecovered; The remote Host is the same assembly code as the one on the machine. attached-remote Do not start the scanner.

### For automatic filing certificate read pure time (2026-09-15)

After restarting to a new Host, the old tasks opened by the user point are normally opened and are no longer cleared (11:18 subscribe OK, no "archived clean"), but in the screenshot 31 days ago `113413423` Still on the list. Chaku: These lines `cli_last_outcome='error'`; This machine has been read over time in unarchived tasks, error 324, CLI No result 346 (art. CLI The side is the same. NULL, non-film missing, completed only 6 and all just read on the same day. The old verdicts were only archived, and the tasks never left the list. User ruling: purely time-bound filing without prejudice to the ceiling.

Processing:`archiveInactive` Get rid of it. `unread_at IS NULL` and `cli_last_outcome='completed'`, retaining filtered / deleted / cli_deleted / host `activeTasks` (a) Running the bottom; Scan interval of 1 hour 5 minutes; Sets the English text file of the page to read: "Final activity is archived beyond the retention period and no impact on the roof and running". AMT02 Rewrite as 28 days read/ not read/ top + 6 days unread.

Validation: warehouse/scanner/project services/UI archive clean-up 5 files 38 single items cleared; Desktop E2E `desktop-e2e-20260915-035508-416` AMT01/AMT02 2/2 Adopted, AMT-facts: 28 days ago archived = 1 (unread-reserved \_at), top of old task = 0/penned = 1, 6 days ago when unread \_at =NULL And, arcchived=0, activeTask Still for the task. root typecheck, desktop typecheck: e2e, lint (48 already warnings / 0 errors) passed. Another session is invalidating the main directory in the same working area at the time of submission, and this time only this session is submitted to hunk on a temporary basis, without being involved in its modification.
