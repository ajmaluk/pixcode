# Remove all archive tasks with one key

## Demand and confirmation records

2026-09-07 confirmed by two rounds of graling:

1. Removes all workspace tasks that are covered by the current window archive list, including folding of article 21 and subsequent tasks; Do not scan items removed from the window.
2. The archive toolbar provides a neutral " More " icon between the filter and the off buttons, showing the number of archives in the menu and the red " Remove all archive jobs... "; Empty list is disabled. Both desktops and mobile phones are available. Keep a single line of action.
3. Reads a full archive collection of workspaces after clicking, and pops up again to confirm the exact number of items that can be processed and not accessible. Confirm that the body only indicates that the task will be removed from the task list and the archive list and that no session records or file details will be displayed; Single archive removes the common case, which is synchronized in Chinese and English. Cancels not to write any data.
4. Following the current semantics of deletion: permanent writing of deleted tags, removal of lists and group references; CLI Keeps session records, project files and worktrees. Synchronizes the file to delete the confirmation file.
5. One failure does not block the others; Report successful, skipped, failed and unprocessed items, and keep undeleted jobs for users to operate again. Offline items are not automatically connected and are not automatically deleted after the connection has been restored.
6. The target group is based on the confirmation box when opened; Check Archived again during execution within the Durable Writing Service. Job has been restored or deleted, and the new archive is not entered into this operation.

## Interact and Status

```text
Archive view (window workspace scope)
  -> Toolbar […] -> Menu: Number of archives / Delete all archive tasks…
  -> Select Delete All -> Close the menu -> Query all archives (not affected by UI folding/sorting)
  -> Confirmation box: quantity + inaccessible items + instructions for removal from list
       | Cancel: end
       v Confirm
  -> Press workspaceIdentity + remoteSessionId to route the original source
  -> SQLite transaction: still archived and not deleted?
       | No: Skip
       | Yes: write deleted + clean up group reference -> task_deleted
       | Failure: Keep, continue with other goals
  -> Desktop Controller/list cache refresh; Web list snapshot update; display results
```

(b) Batch entry prohibition during search, confirmation and deletion; Displays processing during deletion. Keeps the result at the top of the archive list, leaving the empty state and disables the entry after all success. All source displays the cause when access is not possible and zeros that can be confirmed are not deleted.

### Batch execution and refreshing borders

Archive batch delete request boundary with workspace:`deleteArchivedTasks({ workspacePath, workspaceIdentity, taskIds })` Only receive fixed target ID at confirmation, return `deletedTaskIds`,`skippedTaskIds`,`failedTaskIds`Each goal falls precisely into one category. Repeat ID to heavy; Empty collection does not write, no events. Single `deleteArchivedTask` Existing contracts remain unchanged.

```text
Old: UI performs RPC on N targets one by one -> each transaction -> each event + Host reread -> UI recheck
New: UI sends RPC once according to workspace -> original source adapter transactions one by one and summarizes them
                              -> workspace task_deleted once when there is a successful item
                              -> Host/UI reads the latest list in batches
```

Batch holding confirmation collections without saving the second task fact or entering a queue.(b) Archive check, tombstone and group clean-up for each service that is still reused in Repo; The failure rolls independently and continues with the follow-up. Last successful update overlay, release without a single bar after batch taskId/taskMeta the workspace level `task_deleted`, rereaded all observers. Only deal with the original attachment.remoteSessionId Write is forbidden when matching or source is offline, and does not automatically reconnect or delete.

Host Resume existing event refresh, final update and single-flight. Organisation RPC The package may arrive sequentially, allowing the constant wheel to be read condensed, but the number of refreshing times per cycle must not increase with the number of targets in this batch. UI only removes successful targets in the package, skips and fails to keep the same treatment; A workspace. RPC Failure does not block other work areas. App service/Controller, no change App-Agent Fire, desktop continuous or mobile capable.

Acceptance and acceptance: the same source when 1/8/72 is deleted, volume RPC One workspace event each with success, and the number of readouts in the Host Division is constant; Overwrite mixed success/jump/fail, total failure, empty batch, repeat ID, different path idity, remote offline and old remoteSessionIdContinue to verify the reservation CLI Sessions and grouping services roll back.

### 2026-09-07 Entry Design Decision: Adopt B "More Menu"

User has selected B. Design prototype and select logs to be kept in `prototype/archived-task-actions` Branch(s)`eeb9244647`, Document `docs/task/archived-task-actions-prototype.md`); The official branch only retains the selected design.

This round belongs to change:`WorkspaceSidebar` Provide Toolbars DOM Slots, desktop archive components and Web archive indexing the menu entry portal to the slot by sharing batch controls; The task group, service interpretation, confirmation and deletion status remains with the original component. Successes/failures are shown in the list and do not constitute an additional line when there is no result. Menu closes do not destroy the step deletion status. Desktop continuous/ cell phone available, workspaceIdentity / remoteSessionId The logic of route and durability remains unchanged.

```text
WorkspaceSidebar Toolbar: [Filter] [Archive Action Slot] [Close]
                                   ^ portal (render position only)
Desktop archived list / Web task index
  -> Shared controls (quantity, busy, confirmation, result) -> Original scoped services
  ->Result status at top of list
```

accepted: The toolbar menus are located, the menus are opened without query/deleted, full volume confirmation after menu selection, cancellation and re-opening, empty disablement, Web-sharing portal, narrow screens and bottom theme representatives validate.pruned: Duplicate validation of all Repo/Controller status, as only the entry is moved this time, the core guard/ route remains unchanged. TSL39 The original example is updated to expand the menu before choosing to delete, keeping the pending status.

## Impact Brief

### Feature Summary

| Fields            | Contents                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| Capability / mode | Archive task batch delete / planning                                                                           |
| Change layer      | presentation, validation, commit-effect, persistence                                                           |
| Primary seeds     | WorkspaceArchivedTasksFlatSection, WebRemoteControlTaskIndex, createControllerRoutedTaskService, TaskIndexRepo |
| Out of scope      | Physicocleaning of sessions, workspace files, CLI Lifecycle, autoreconnection, global disk project scan        |

### UI Surface Matrix

| Sites/ports           | Shared realization                                                | Show Status/Default Source                                       | Verification and submission                    | Authority points                                | Patterns and isolation                                                |
| --------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------- |
| Desktop Archive Tiled | Toolbars with more menus, confirmation boxes, workspaces services | useGlobalTaskList; Default folding of 20 entries                 | Full listArchivedTasks; deleteArchivedTasks    | Host tasks-index                                | All tabs from the current window; local/remote By full identity route |
| Web Archive Index     | Same volume controls and service interfaces                       | desktop workspace-list snapshot; Not affected by display filters | Deals only with current operational workspaces | shared-host / Correspond to Far End tasks-index | Local missions cannot be sent to a remote location. baseServices      |

### Shared And Divergent Behavior

Group reading, validation, workspace batch execution and results reporting shared; AsktopController membership with Web workspace-list Snapshots are refreshed. No draft inherited or run-state default changes. The single deletion maintains the existing conduct and only corrects the text.

### Feature Relationships / State Owners And Commit Sinks

| Level          | Relations                                  | Reason/evidence                                                                                            |
| -------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| must-inspect   | Archived entry--                           | Cross source writing must keep a host route and service archive check                                      |
| must-inspect   | List of members of the board               | CLI session reserved, cannot be replayed by follow-up Summary                                              |
| should-inspect | Delete -> Group Reference & Selected Tasks | Same as single deletion, clean-up after successful                                                         |
| invariant-only | Desktop continuous/ mobile                 | This function does not change stread, snapshot/recover, queue, owner/leaseNo, I don't. main/relay Sediment |
| evidence-only  | TSL20, task-index row authority fixture    | Provides evidence of regression for retention of session and full list                                     |

### Must-Preserve Invariants

- Identity Key is `workspaceIdentity?.trim() || workspacePath`; Actual implementation parameters continue to pass workspacePath.remoteSessionId Select an existing source, which cannot be returned to another same path.
- Checks and deletes for tasks still archived, grouping to clean up SQLite writing; Could not close temporary folder:%s
- Only reuse existing attachment, do not create Agent/Host/Remote connection. Update UIs of successful results saved by task, and cannot remove optimism about failure.
- Deep theme, English/Chinese, keyboard confirmation cancellation, narrow screen accessibility continued DESIGN.md Component specifications.
- `deleteArchivedTask` / `deleteArchivedTasks` Delete interfaces only for App service/Controller; No increase App-Agent Wire command, do not read or rewrite CLI Runtime snapshot, does not change a credible attachment injection clientMode.

### Codegraph Evidence / Graph Drift / Graph Delta

This session cannot be called codegraph, replaced by a file/sign and direct caller reading, with two layers. Two entry points have been checked for Sidebar, Service adapter, Repo, Controller Routes and Tests.(a) The existing chart lacks a batch syntax for archiving; Add user-confirmed capability, two portals and durable edges. New nodes, edges and files seed are verified; Original graph `capability.mcp-oauth-authorization`,`persistence.desktop-user-data-root` Missing references are not modified in this extension.

### Unresolved Questions

None; The user has agreed to all the above borders.

## Use of case planning and handover

The main domain is UI, Endurance, Workspace isolation. The dimensions are 0/1/ > 20, confirmation/cancellation, change in archiving status, success/failure/de-link, and desktop/Web.

| Case          | Setup -> Action                                                                 | Assertions                                                                                                 | Evidence/ Status                      |
| ------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| TSL39         | 25 archive + general task; Click Batch, Cancel, Reconfirm                       | (a) Confirming a number of folding items; Unwritten; Archived All Deleted, Normal Saved, UI Empty Disable  | Real SQLite + desktop pending E2E     |
| TSL39-guard   | Different path; Recovery/additional archiving after confirmation; Repeat Delete | Only confirm the assembly and remain archived; Restored/deleted; Identity isolation                        | Repo/adapter focused tests            |
| TSL39-partial | One source unaccessible, one task failed                                        | (b) Expressly unprocessed items; Other items to continue; Failed to retain, unsuccessful broadcast         | Batch                                 |
| TSL39-web     | Web Archive Entry, printable scope mixed with read-only scope                   | (a) The same act of confirmation/full deletion; successful remove snapshot, unauthorised source not called | Web UI / shared control focused tests |

accepted: above.pruned: provider/Goal/queue/(a) Tools/themes and deletion status are in full order (deleted only to change membersship); Themes/locale uses UI to verify that the sstream borders maintain the existing returns.undefined: None.bug-candidate: Old confirmation box falsely describes clean-up session data, this time corrected.

Catalog Register with coverage matrix TSL39; New E2E Reservations manual-review/pending, do not automatically correct. Use existing tasks-index cold-start (i) Freetime isolation data, no model request, protocol request only common fixture; A timeless model stream or Docker admission change.

## Validation records

### 2026-09-17 Batch cleanup

- Cause baseline is `d1e524b2df`............................................................................................................... Fixes the transfer of batches to the original workspace service and maintains the item-by-service, aggregate results and only once notified.
- 1, 8 and 72 returns from the same real UI /Controller boundary: Both requests are deleted once, and the internal partition of Host is read from 3, 24, 216 times to 3, 3, 3 and 3. The test source uses an observationable kit; True Repo/adapter replaces mixed success/jumping/failure, repeats ID, and sends batches, separation and failure without broadcast.
- 181 related tests passed in batch, including the Web menu, workspace level batch events refreshed tombstone, Controller offline/ old remoteSessionId (b) Refusal to write and failure to update the results submitted;`pnpm typecheck`, `pnpm lint`(52 with warnings, 0 mistakes)`pnpm architecture:check --changed` Pass.
- Desktop pending E2E `desktop-e2e-20260917044517738-p61874-adfc3f6d1db019f0` Adopted, 25 deleted, cancelled, empty, ordinary tasks and CLI The session remains open. Runs against the same use baseline `desktop-e2e-20260917040534711-p42824-ae8a264ab2d3c00d`, delete the header RPC Before 100ms to the executive window after the last 500ms, delete RPC 25 #1, five categories membership query 25 #1, Controller query 26 #2. This service is summarized as requested = 25, deted = 25, sskiped = 0, failed = 0; These counts are not equivalent to time-consuming cross-environment benchmarks.
- There are 10 existing document errors that are consistent with the isolation of the original baseline; There is no expansion of this restoration. The phone's real. shared-hostOverline, offline, Windows/Linux I'm not sure I'm going to make it back. E2E Continue to keep sending.

### 2026-09-07 Initial validation

- 143 related individual measurements: full collection/cancellation phase not written, partial failure, archiving checks, repeated deletions, transaction roll-backs, isolation from routing, Controller route, Web entrance and empty state.
- Desktop pending E2E Adopted: 25 files deleted, unwritten, common tasks deleted and CLI Sessions are kept, successfully empty and access is disabled. Run ID:`desktop-e2e-20260907102609958-p94926-cacb5afb92b7b9fc`.
- Rebuilded the current desktop with CLI; The first launch failed due to the lack of binary in the temporary ChromeDriver cache, returning the cache and running. Test to remove the frame and wait to exit the animation to unload, avoiding the old confirmation button at point; Eventually run back to the same current desktop build.
- `pnpm typecheck`, desktop `typecheck:e2e`,`pnpm lint`I'm sorry, I'm sorry, I'm sorry. Int has 43 original warnings, no new errors.
- Checked the Chinese dark confirmation box and deleted blank screenshots. The phone's real. shared-host Faraway, real. SSH/WSL/Docker Breaking the wire. Windows/Linux And the lightweight UI has not returned yet. The codes are implemented by shared components, identity isolation and existing delivery boundaries, and foreclosures do not equal the physical coverage of these units.

### B. Programme landing validation

- 18 items UI/The schedule is checked: toolbar portal, menu open without query/delete, disabled during confirmation, untrying, results in the list, removal of snapshot jobs after the Web index has been deleted, and retention of disabled entry.
- Current Desktop with CLI Rebuilded. Desktop pending E2E By, running ID:`desktop-e2e-20260907110058327-p25062-fe50e38b20b124f9`; Keyboard Menu Verify:`desktop-e2e-20260907-111050-819`.25 Full recognition, cancellation, actual deletion, ordinary mandate and CLI Sessions are kept, empty are passed.
- A screenshot review found that the elements of CromeDriver will automatically scroll inside the sidebar `overflow-hidden` Packagings moved across 65px. Geometric log display at running time body/viewport They're 1200 px, sidebar is 264 px; Waits for the entrance to open the menu through the keyboard, and all horizontal scrolls offset is 0, complete. E2E Using this keyboard path, the provisional diagnostic output was removed.
- `pnpm typecheck`, desktop `typecheck:e2e`,`pnpm lint`(43 with warnings, 0 errors, review coverage audit and maps) YAML/Updates the export seed check through.
- (a) The screenshot of the machine is in Chinese on the desktop; B 390 x 844 for prototype English dark colour validation retained in the prototype branch. Official phone. shared-host Remote control, Windows/Linux The lightweight machines have not returned and the component tests have not been equated with these coverages.
