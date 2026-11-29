# Select a remote workspace after smoothing the project 's navigation and connection

2026-10-12 Targets have been identified for the next round:[Project creation separated from remote connection management](../issues/remote-connection-ux/15-project-device-selection-and-connection-management.md) (ready-for-agent Not yet implemented). In implementing the ticket, the uniform closing and cross-page draft rules for the project plus entry, manual uncatalogue connection are implemented according to target specifications; The existing projects in this paper are reconnected, initiated recovery, identity isolation and historical data boundaries remain valid. Marks and running evidence are achieved below only in the original batch.

## Status and scope

- Status: Achieved (2026-09-16); A Prototype confirmed; Local validation passed. See § 9 for real remote/cellular connection verification range.
- Source: Current round grill-me / Grilling discussion, Q1-Q7 confirmed.
- Scope: Sidebar "Projects" tab, remote project opening process, remote non-item chat UI disabled.
- Overwrite SSH / WSL / Docker / Direct Server; The equipment, circuits, identity and connection management model continues to follow the current structure.
- This specification is the current project navigation contract. Grouping of equipment with old specifications connect-and-chat UI Paragraph is replaced by this specification; Equipment, circuits, Host and data compatible models continue to be effective.
- Non-target: Remove historical chat data, move telechat costs to chat, rewrite connection/authentication/installation/upgrading protocols, expand the list of items to the device file system or to all historical directories.

## 1. Recognized product decision-making

| Decision-making                  | Contracts                                                                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 Project Presentation          | "Project" tab removes the device layer. Local and remote projects are flattened in the same "project" group. Remote items retain light device identification information, using confirmed A compact device labels and state colours.                                |
| Q2 Open Item                     | Select a remote directory when no item has been specified that the manual device is successfully connected; Click on an existing item to open the item directly; Starts recovery and disconnect reconnection projects without re-electing directories.              |
| Q3 Disable Remote Unprojected UI | All new and historical access points are disabled, historical data are maintained and no longer automatically restored; Do not move, do not delete remote tasks, index, chat files or backing workspace.                                                            |
| Q4 Operating Entry               | (b) To set up a page and remote connection to the bullet window to continue to manage the equipment; The sidebar maintains the global " Open remote items " entry, using the " Item " group heading plus menu. There are items that are opened/connected from line. |
| Q5 Sort                          | Local, remote project sharing of global sequences, allowing drag across devices and remembering sequences; Changes in connectivity status do not change location; The offline item line continues to display.                                                       |
| Q6 Cancel and close              | Uncheck the directory to choose to return to the original page, release the temporary session of this unbound item, keep the device online and do not add new items or chats without affecting other items; \_Other Organiser                                       |
| Q7 Remove Item Operations        | Remote project input box hides the project labels x and "do not work in the project" and retains the ability to switch items; Local behaviour remains the same.                                                                                                     |

```text
Project tab
├─ Project
│ ├─ Local Project A
│ ├─ Item B for remote device 1
│ └─ Item C for remote device 2 (retained when offline)
└─ Task
   └─ Local project-less session
```

Locally untie items, press full `workspaceKey = workspaceIdentity?.trim() || workspacePath` Match current tab; A long line of the path tab does not shield local projects or local conversion tabs. Local conversion tab is now directly reused; The release of bindings continues to be prohibited for remote projects.

Click on a local task by the sidebar as well. `workspaceKey` Activate tab: Non-active only hits local tab, and line up ahead with the path tab is not activated either. RPN-25). Header uses the same rule when reading the current tab. Only the first tab is taken by path before the restoration: the task is written into the local workspace, and the main area still shows the remote workspace original task; Header will also display remote equipment tags for local missions (2026-11-09 repaired).

Items with the same name, same path, different equipment remain different entries. The name of the device is used only for displays and cannot be involved in identity determination, etc., sorting key or permanent isolation.

## 2. Entry and connection order

```mermaid
flowchart TD
    A[Open remote project/manually connect device] --> B{Project directory specified?}
    B -- No --> C [Connect or reuse device]
    C --> D[Select remote directory]
    D -- Confirm --> E [Bind project and open]
    D -- Cancel --> F [Return to the original page, the device remains online]
    D -- Collapse --> G[Keep connection and selection progress]
    G --> D
    B -- Yes --> H [Connect or reuse device, retain target directory]
    H --> E
    I[Startup recovery/disconnection recovery] --> J[Restore existing projects, do not require reselection]
```

- (a) A single entry to the directory with no clear directory; Do not create or activate a remote itemless chat draft.
- Existing items and the most recent directory entry must retain the original project intent; If documentation, installation or upgrading is required, continue the project after completion in the wizard.
- Sets the "recent item" of the page device development area to interpret the original item from its own saved entry by using the Source Identity and Directory to connect to the pre-fixed entry ID; Both online clicks and offline reconnects reuse existing project restoration links, without entering project creators and without adding new items. It is not possible to reduce the opening intent to the creation intent by simply uploading the directory; The lack of access or multiple entry points in the same directory does not allow for the sole possibility of reporting that the original item cannot be identified, that the current page is maintained and that the item is not selected. The connection is still subject to the original entry and host membership and is removed and not revived.
- The original project resumes the valid project that corresponds to the project's tree parsing portal after the connection is made to the project in Host projectId Initializing and updating the scope of the draft for visible input; The original project identity cannot be replaced when the local draft cache is missing or still points to other items in the directory. (a) The only matching rule for the old access directory homeer; Stops restoring items when they are missing, deleted or directories do not match. Continues to keep the session selection only when existing sessions are resumed.
- Saved items do not require the presence of Renderer tab. The desktop menu is assigned by Root and unloaded items are sorted from the members ' directory; Only equipment was restored on a full-time basis. Interactiveally carry precise Profile and original project entry to process the direct binding of the original directory and not enter the new project editor. (b) The continued presence of certified members prior to handover and completion; Profile is not intended to be connected with Sourse's "connected and selected directory" at the same time.
- Saved items with no tab loaded, the operating line follows the default Profile selection rules for Host; The failure of other lines only involves the display of the device and cannot replace the default line or prevent its connection. The interface only uses the state and error of the operating line.
- Original project completion intent fixed entryId with host membershipId.(a) Revert the member ' s directory and then submit the connection history and navigation after a different step, such as catalog binding; The entry removes or replaces the member with the original intention of canceling, not returning to the new directory selection, and not releasing other items for reuse.
- Project Navigator for the same device shares a link in transit when there is no session in the target directory: Host reuses an unspecified directory connection by device to the same logical session and Renderer also by device (hostId) Merge on-the-way connections without re-launching. Navigation replaced by subsequent clicks only exits and does not release connections that are still held by other navigations; The first navigation, which verified and began to bind the directory through the current character, took over the connection, and the rest of the waiters were subsequently replaced. When all the waiters give up and no one takes over, the last waiter releases the connection.
- Add/activate items only after directory binding has been successful. Invalid path, unauthorized or bind failure shall not result in the addition of a ghost entry; Use existing error display and directory correction capabilities.
- A new global, shortcut and history-activated path cannot be bypassed remotely without UI through the old active workspace.
- Open local projects, new tasks within existing projects, within-project job recovery, cluster management itself to remain semantic.

### 2.1a Sidebar, Details and Device Menu (Performance)RDUX-12)

- Shows a five-state icon, project name, width device name in a single line (online, offline default, desktop hidden preferences) RDUX-HIDE-DEVICE). State text after name when offline: display model to be processed (`pending`) displays its short state (need to be updated, need to be installed, need to identify new equipment, need to have additional passwords) and uses warning colours; Connections (including automatic recovery, equipment online but not yet ready) show their short state of "connecting/updating ", failure to show " Connection failure "; Other offline displays " offline "; Show " Select Item" on remote online but without project resolution. Do not show additional error icons, diagnostic icons, repeat circles and permanent reconnect buttons; Connection progress and reasons for failure are shown only in suspended details (see "Connect progress details") and end-of-line operations occur only when suspension/keyboard focus occurs, and touchscreens remain accessible.
- Opens the read-only identity details after project line hovering 300 ms or keyboard focus, anchors the right boundary of the whole line and avoids blocking the end of the line. Click to follow the project line operation without locking in the details; Escape, mouse out of the trigger zone and on the float, keyboard out.
- **RDUX-HIDE-DEVICE(2026-10-24)**: Desktop " Set up remote devices" page bottom "Connect preferences" changed to "Preferred settings", adding the "Hide project line device name" switch to "Hide remote device name in the task list line and remain available for viewing. "Default closes, missing old preferences equals closure. (a) The name of the device, including the same name, roofing, on-line, off-line, connected, pending and failed items, to be hidden from all remote project lines once it is opened; Close immediately and resume. The "retention of the device name" above is the default action, and the switch is the only exception to the desktop line. Hides only inside-line labels without changing the project name, connecting identity, sorting, icon, status text, unread blue dot, operation or suspension details. Drag to follow the display of the original project line.
  - The preferences are only held by the control-end UI store, the reuser UI preferences persist and `state:` (b) Broadcasting; All desktop windows are synchronized immediately and are restarted. Receives broadcast via the same matter application, does not replay, does not add to the rotation or overtime sync. It does not write to remote devices, projects or AppSettings.
  - The remote control of mobile phones and other Web portals always display the device name; The chat box item menu (which contains a search for the name of the device), the head of the session, the device setting and the suspension details remain as shown. Desktop narrow screens also comply with desktop switches and do not judge the platform by window width.

  ```text
  Desktop settings switch → Native UI store → Native preference persistence
                         ├─ Instant projection of the current desktop item row
                         └─ state: broadcast → the same setter for other desktop windows (no playback)
  Mobile/Web item row → always show device name; do not consume this hidden preference
  ```

- (a) Detailed heading with the same project display name, right alignment, and short demonstration model status (in line with project line, no more generic `need to process '); When a connection is in progress or fails, the link progress or cause of the failure is shown below the heading (see "Connect progress details") and the item, the complete device name, the type of connection, the address and the complete remote path are listed; The area is not shown online and pending. Details are not connected, disconnected or edited; These operations continue to be provided by the project menu and the device setting portal.
- Exceptions to be addressed (2026-10-14, Option C): Presentation of the model as `pending` On the desktop end, add a line of entry " < Show Model Operatorname" (e.g. "update desktop end" "install and connect" "use" as a new device) to the bottom line of the details. Operation name read the same connection manager state as the settings page device: Project Host projector follows `lastConnectionStatus` Bring it out together. `upgradeTarget`, desktop-end version is old (`upgradeTarget: controller`) Displays the " Update Desktop Side ", which cannot be returned to the " Update Remote ". Click to close the details, open the Setup remote device and locate the device (expand and highlight the device line) and actually process it from the settings page; Details themselves do not implement updates, installation or identification. The Webend does not have a remote device set page, which does not show the entry. The paper is not divided by scene.
- Remote project menu portal (2026-10-16): More desktop-end remote items (online, offline, to be processed) and right-key menus provide the Remote Device Settings, which are located after the synchronisation/connection operation and before editing the items. Click to share the same navigation with the entry for details to be processed: open the Setup remote device and locate the device belonging to the project: empty search, expand only the device line, scroll and remain high until the user clicks on another line, closes the line or leaves the page (see[Device List Positioning](../architecture/remote-device-connection-ux-spec.md#settings-device-list-and-update-prompts-rdux-13)); The menu itself does not execute connections, disconnects or updates. Local items and webends are not shown.
- (a) "Project + open remote project" to launch all stored equipment from a device management snapshot, not related to the opened project; Reconnect online to enter the selected directory, connect to the selected directory first and then select the directory. Last entry "New remote connection..." enters the existing wizard.
- Session header resident status icon and device name; Suspended item name corresponds to the full path and sidebar. Enter the box item transition menu to display project name, device name and non-line status in the same line; The name of the device is maintained online and offline, and the search matches the project name, directory and equipment name. The characters and colours of the device labels are shared in the task line view.

```text
Project row hover/focus → read-only identity floating layer → 300ms open → Escape/leave area/keyboard move out to close
Pending details entry/Project menu "Remote Device Settings" → setPendingSettingsSectionIntent(remoteDevices, sourceServerId) → Expand the settings page and highlight the device row
Project menu connection → Existing Root project connection entry → Original directory attachment
Menu Device → Existing Unique Wizard → Connect or Reuse → Select Directory
Manage devices → Set navigation intent at one time → SettingsPage → Expand, focus and highlight the corresponding device row
```

These states belong only to UI navigation and float; The connection is still from the Host management snapshot, and the project identity is still in use workspaceIdentity. Desktop continuous and mobile retain their existing recovery links.

### 2.1b New empty item subscription status

Before the remote project tree returns, `bindRemoteProjectIdentities` All items roots and tasks cwd must be identified and re-engineered by the existing resolver. (b) The participation of empty projects; Can't just extrapolate the range of preparation with already available tabs. Prepares to fail to report to the caller and prohibits early subscription after the unprepared tree is released. The process does not open tab, does not start Agent, without adding new entry points, the rules for cataloguing and repeating items remain unchanged.

```text
Host readTree → roots + task cwd deduplication → existing identity resolver completed
                                         → Publishing tree → Controller workspace/sessions-index Subscription
```

Reason: Dynamic listenings created in advance are fixed to unmapped emiter; The map will only be registered for the first time later, and the old wiretaps will not be automatically retaped. Refurbishment at the tree release boundary, ready to proceed. desktop-continuous / Mobile replayable each original subscription resumes with the same remote owner and does not add a map or retry mechanism. Returning to the empty project to display permissions in real time, to the existing task directory, to share root to heavy and to prepare for failure.

Identity is prepared to connect physically to intergenerational weight (2026-10-21):

- Rule: Within the same physical connection, the same path is registered only once at a remote end. readTree,`resolveSessionDirectories` and `prepareSession` Share the results. The same registration is shared with the same request. The registration failed without the result being retained, and the next call was made for re-registration.
- Generation: Physically connected objects (Registry Handle) with Host `physicalOwner()` Manager Connected `services`) Distinction. Registry's logical handle remained unchanged after reconnection and could not be used as intergenerational.
- Source: Register to write a stable canonical map in the Server Core process. The table survives with the process and is only added or deleted. Core's restart is bound to break the connection. Host therefore gets a new physical connection object, and the old result is automatically dead. Do not use timeout.
- No impact: the directory check and identity check for the open working area does not use this to remove weight and press it when it is opened [R3 §9.2](../architecture/r3-source-server-remote-architecture.md) Inert to merge the changes written by the older version of the client. After weighting, the sidebar reading no longer triggers such a merger; The merger takes place the next time the working area is opened or the next connection is made.

```text
Physical connection G1: readTree / resolveSessionDirectories ── Path first time ──SSH──▶ Core resolveWorkspace → Mapping table registration
                                                └─ Registered ──▶ Directly return to stable identity (0 round trips)
Core restart → connection disconnected → physical connection G2: mapping table is empty, re-register according to path
```

### 2.1 Three-screen selection and closing. RDUX-10)

Open Remote Project fixed entry from searchable uniform list, source and platform door disabled [UX Specifications](../architecture/remote-device-connection-ux-spec.md#three-screen-wizard-and-unified-selection-2026-09-28-rdux-10). The device line connects to the selected directory; Recent directories are opened when Chip (including offline devices) is connected. The new form on the front screen does not add a step to the progress.

The top of the project area has reserved the location of the sole wizard for collection: two rows of card display equipment, phase ratio and current phase; Could not close temporary folder:%s The card is rendered directly by the wizard session and the sidebar is available only DOM Packaging, without a copy of the request, log or status. Close drafts, unconnect and enter history to keep. Reactivation of the card to its original intent; The new visible entry uses a stand-alone intent sign, free or failed process to divert and cancel old epoch and confirmation waiting, re-consuming the latest Profile/Targets and directories; The process that is really in progress or has yet to be bound is not looted. The entry state is still held by the sole wizard owner.

### 2.2 Break-through experience reconnected with in situ (in-situ)RDUX-08)

- The sidebar reconnection button, offline line, details card and set page shared connection intent: restore the original item when carrying the directory; Connects the selected directory when you do not have a directory. The selection directory provides a "later selection", closes the wizard, releases temporary attachment for unbound items, keeps the equipment online and does not add new items.
- The Root existing reconnected circuits are followed first and the project demonstration model is showing connections based on full-time proof. Could not close temporary folder:%s When proof, installation, upgrade or identification is required, the only wizard directly enters the corresponding waiting point for the connecting step and retains the catalogue intent.
- Manual project connection. `source-server-upgrade-required` Follow the main specification § 6.3: read the host latest snapshot and confirm that the object of the upgrade is automatically executed after a remote end `force:false` Update, and continue with the original directory. Operational task guards still require clear confirmation; It's old, it's only a hint to update it. The cancellation or switching is intended to invalidate the old stagger results and to collect/restore without repeating updates; The update failed or is not compatible with retaining the visible retry entry and does not automatically circulate. Restoring backstage for start-up and disconnection continues to wait for user action.
- Before an upgrade, when a host snapshot fails, both the normal connection and the original project interface display actual reading error and provide a " try again ", without retaining the " Update Far " button, which does not update the target, or with an automatic update of the old snapshot. Visible re-testing of original lines and directories, reconnection and upgrading; Reading anomalies that arrive late after cancellation shall not overwhelm the cancellation.
- Compatibility failed to carry Host actually used this time `profileId`♪ By the way ♪ Main/Keeps the interface between the Platform connection result and the failure of the original project to the wizard. (a) The wizard verify the line and upgrade status of the latest snapshot by the ID and this failed normative target, so that the actual connecting parameters at the time of the failure continue with the original intent; WSL The default release, the default user by Main, can no longer re-establish the line identity with unsolved parameters, nor can omitted users be matched as random users. (a) The old caller that lacks ID keeps the precise target match; Specifies that the ID is retried when the status of the upgrade is removed or not executed, without choosing other lines and without leaving an empty operation update button. It's old and still only hints to update it.
- Upgrade restores the target identity of this failure, which cannot be matched with the latest ID file overwrite. Original project step-by-step retention non-sensitivity `failedTarget`; Opens a wizard and does not read a new line certificate if the Profile has been re-located. WSL You can also carry the upgrade failed. `resolvedWslTarget`; Stop automatically updating and retry if no actual distribution/user is available. Relocation, removal or decommissioning of the latest circuit stop the old recovery, do not update or reconnect the new target, and retain the original catalogue intent.
- The wizard automatically updates, visible updates and mandatory updates following the confirmation of running tasks are submitted as non-sensitive `expectedTarget`. Host verifys the identity at the update entry, interprets and fixes the target from the same Profile that has been read; Post-fast-check re-location must be refused, and post-admission re-location must not allow implementation targets to drift. Only name changes do not change target identity. Follow the original. requestId/entryEpoch, do not add a durable revision or restore the owner.
- WSL First installation waiting also saves host `profileId`, and carry only actual distributions and users `resolvedWslTarget`. The wizard displays the installation preview, waiting for confirmation and continuation of the original directory with this actual target; The preview snapshot failure affects only additional information and does not drop installation waiting and target. The default release or user of the change in the system before confirmation is made must not change the installation target that has been awaited. The installation cannot be resumed after cancellation, closure or change of entrance, after late arrival of snapshots and old confirmations.
- WSL The form is synchronized with the distribution and user when the connection target is accepted and the default field is emptied; The current target is edited without using input from the previous line. The four combinations of default distributions/express distributions and default users/visible users retain the corresponding intent; Host parsed installation/upgrading awaits the actual parameters.
- (b) Reasons for the failure of the normal reconnection to keep the line and grouping; Click again to enter the wizard connection step and start the failure log, without automatically dialling again. A new request is initiated with a clear click on the retest.
- New reconnect failure must save a non-empty string error number: preserve an abnormally valid code; Unanimously save missing, blank or non-string numbers `remote-connection-unknown` It can't be considered an old record again. This code is an ordinary failure, and the second click on the open wizard to see the failure and log without automatically dialling. (a) The waiting point remains the original; This rule is maintained by existing reconnect failed writing points without modifying old records or mobile phones RPC unusual returns semantics (CR-01).
- Failed to load tab to save file and error code at the same time. `lastConnectionErrorCode`, with `lastConnectionError` It's the same. The waiting points (requirement for installation, upgrade, confirmation of new equipment, supporting documentation) are also recorded as failures under an automatic recovery contract, with no distinction between the two types of case. When the line has been identified, the transfer follows the equipment ' s status and the record. (b) When the line is not recognized (old tab moving device has not been bound): the recorder carries a normal failure code, press the previous one to open the wizard and take it out, without dialling; Record is a waiting point, or no error code (old record from 3.16.2), reconnected first, with Host giving the results of the current band and the actual operating lines. `profileId`(2026-10-22, ZCT-2112984371086536704).
- Sessions Keep page banners, content positions and existing drafts when they are not ready, Disable sending, do not create offline queues, and do not automatically send after recovery. Only what is still held by an existing session owns can be diluted by reading-only displays without adding content caches.
- Timelines, grouping, roofing, archiving each keep a line of connections to offline items and hide expired tasks. Search for and send competitive error using readable remote-connected file files.

```text
Project entrance → Root reconnection owner → Host connection / attachment admission
             ├─ Success → The original project is ready; the current page will not be changed
             ├─ Pending → Unique wizard takes over original directory intent → User processing → attachment admission
             └─ Failure → Project line reason → User view → Wizard connection steps and logs
Service failure → Existing hanging access control is closed → Banner + placeholder + draft (submission prohibited)
desktop-continuous / web-remote-replayable → respective existing recovery boundaries → same remote task owner
```

### 2.3 Re-link sessions and cold start-up into drafts (RDUX-09)

- Restoring target continues to be attributed to the existing page sign-up permanence: TabStore / `lastWorkspaceSession` / `lastActiveTabIndex` Save item and active position, both of Layout `usePaneSessionPersistence` Save this workspaceKey \_Other Organiser Both save only the navigation selection, do not save the remote content and do not add a new restorer.
- The main window starts coldly to restore the last active project (including the remote project) and the session area enters the project draft and does not automatically select the original task. Read remote results after the user opens the original task from the task list; It's with... TSL The cold start-up rules are consistent (2026-10-19 user confirmed). Visible opening items, new windows and new tasks continue to follow the original navigational intent. Backstage completion of tabs or source recovery focus; The device separates the device from the path.
- Most Local Preheat still selects only local workspace. Renderer activates remote pagemarks does not mean Host can preheat by remote path; They are no longer forced to choose the same item.
- Pursuant to [Renderer, hang up the door.](./desktop-remote-session-renderer-reattach.md), Source online has to finish workspace bind, servicees registration and ready ACK; You can only show connections in place before you return for the first time, without subscription or rendering remote sessions. When the final state is unconnected or failed, stop to display the existing banner on the original page and do not automatically jump locally.
- During the same run-off, the session will be successfully hung back and the original session selection will be maintained without calling a new task action; Keeps the draft after cold startup and does not automatically open a historical task even if it is not connected at the time of startup and is then manually connected. There is a choice only for authority. `getTaskMeta` (a) Confirm that the session is cleared when it does not exist; Normal New Task ACK Before the index drops, do not participate in the missing decision. RPC Failure is not the deletion of the session. Toggle items, sessions, new drafts or servicees before discarding old query results.
- Disconnected content already loaded and still held by an existing session owner, continue RDUX-08 the only-read-reserve rule. There are no changes to any source automatic connection, life cycle, retry or identity rules.
- Desktop only `desktop-continuous` Consuming start-up navigation restoration; Cell phone. `web-remote-replayable` Unread/ write desktop pane selection, still restored by the original attachment / snapshot / Gap process.

```mermaid
sequenceDiagram
    participant P as tab and pane persistence (navigation owner)
    participant R as Renderer hang back access control
    participant S as Source / Host
    participant T as remote task owner
    P->>P: Cold start recovery project, enter draft; reconnect in place to retain T
    P->>R: The original tab shows the connection placeholder
    S-->>R: Source online
    R->>S: workspace bind / services registration / ready ACK
    alt hangback failed or not connected
        R-->>P: Keep tabs and targets, display banner
    else hang back completed
        P->>R: For cold start, the user clicks on the original task T; for reconnection in place, T is used.
        R->>T: Query T by workspaceIdentity
        T-->>P: Return to history and remote terminal status
    end
    Note over R,T: Do not read or render remote content before hanging back; late results must not overwrite new navigation intent
```

Read-and-receipt page-marking, pane resumes and hangs back to the test boundary; Real. SSH Example for cold startup `SSH-P0-LIFE-01` Verifys the original activation project, the cold starter draft, the hangback, the manual opening of the history and the same run-in reconnect retention option. The mobile phone is now available for single and joint detection as a constant border return.

### 2.4 Remote project catalogue deleted externally

- Host confirms that the directory can be readable, run through and then prepare an identity map through the current remote File Service in a working area that is first opened, visible bound and cut-off. \_Other Organiser `readdir` RPC Read `workspacePath + "/."`; Keep End `/.`, allows remote file systems to verify the pass-through permissions of the target directory at the same time. The directories themselves. `stat` Success does not justify access rights; Do not rely on remote Server upgrades and do not check remote paths using the control local file system.
- Only check directory access and do not require permission to write; Read-only but readable, walk-through directories can still be opened. Check only root directories and not re-scan them; Identity and durability continue to use the original path, which must not be transformed into a new workspace environment.
- If directory does not exist, path is not a directory or permission is insufficient, return `remote-workspace-directory-unavailable` Only the project has failed to resume. Equipment is maintained online and recovery continues with other items of equipment; Even if it was initiated by an invalid project. SSH Reconnection cannot prevent other items by using cataloguing errors as evidence.
- Opened items remain on the sidebar and persistent open set to show failures and directories not available for hints; Do not mark listed, do not automatically delete the task history, and do not recreate the user-deleted directory. Could not close temporary folder:%s The newly selected invalid directory cannot add new items.
- Catalog to verify the use of the existing Host scope and cancel signals; Lateness after cancellation may not continue to bind identities or record openings. Desktop continuous shares the host border with a mobile phone, without adding a connection or task owner.
- This is the verification when it is opened/recovered and no new online directory monitors are added; The file operation to remove the directory after binding has been completed remains as it was. I/O Error management.
- There is a 30-second deadline (2026-10-21, R8). Remote to directory file system calls may not return permanently, e.g. macOS This post is part of our special coverage Global Voices 2011. The waiting period was open in the past and the connection stopped at the "start and check compatibility". Timeout Back `remote-workspace-directory-unresponsive`(may be retried), only failure of the project, equipment maintained online and consistent with other items of equipment. Launched by No Response Project SSH Group reconnecting is not the same as directory: the error arises only after the device is on line. Description SSH Evidence must be available before other items of the same equipment are released and the failure of the project (2026-10-22). Only end of the Desktop waiting period, and that call at the far end will not end; At the end of the period, Host must have the signal of this appointment, and the late reading of the directory results must not continue to register identity (2026-10-22: the failure branch of the bind path does not call the caller signal, leaving only waiting to fail until the end of the period and still registering the identity when it returns later at a remote point). Users try again after handling remote causes.
- Unreturned directories on the same path may not be re-launched (2026-10-24, ZCT-2113660144497782784). The remote call cannot be cancelled and has been a libuv thread (Node default 4); The user sends it again every time it retests, and the four after-step pool is full, working with all the files of the device (inclusive) `readdir("/")`, reading settings, project trees) do not return, handshakes and heartbeats do not go through the loop pool, and the equipment is still on-line. Rules:
  - Host repeats the unreturned admission by physical connection and path; Each appointment is counted to 30 seconds, check the abort signal and return. `remote-workspace-directory-unresponsive`.
  - Remote File Service has not returned for more than 30 seconds on the same path (same as the no response determination above) `readdir`, revert to the call and no longer occupy a new line; Overwrite Desktop restarts, reconnects the device to the phone end again. In 30 seconds, reading will be done on its own, and the health catalogue will not be read for long, and the results will be the same as in the past.
  - Recall only ongoing calls and remove the records immediately upon return, without slowing down the results; Next admission read again.
  - When the cause is lifted (authorization passed, reset on the disk), the call that is hung back returns and then retrys to proceed on a normal basis. When the old call never returned, the project remained unresponsive until the old call returned or the remote service was restarted; Other items of equipment were not affected.
- Host Report in the context of the connection request `[source-server:workspace]` Stage log: at the start of the info, failed or timed out error. The Connection Wizard thus shows the "Open Project Directory" step. See[Connect UX](../architecture/remote-device-connection-ux-spec.md).
- Main's bind deadline is the bottom of a host that should not answer at all, taking Host's deadline plus 10 seconds (40 seconds). It must be 30 seconds later than Host, otherwise the user can only see "Stuffing Canceled" and cannot see the card reading directory. bind failed error code returned from preload as a structured result to be restored on the ender side; Error-spreading in preload contextBridge It'll be lost. `code`.

```text
Source Manager: Device online
  -> Host workspace admission: remote readdir(directory/.) (shares 30 second deadline with identity mapping)
       -> Readable and Traversable: Identity Mapping -> Original attachment/Controller -> Project is connected
       -> Invalid directory: project failed -> Keep historical entries; other projects continue with admission
       -> No return after 30 seconds: project failed (unresponsive, can be retried) -> The device remains online; other projects continue admission
            Retry: There are still unreturned reads on the same path -> reuse it and no longer occupy the remote thread (Host presses connection; remote press ≥30 seconds)
```

## 3. Disable coverage and historical data

Based on remote workspace identity and `workspacePurpose=conversation` Determines that there are no project sessions remotely and that they are not filtered by " long-range tasks " or pathnames; Normal tasks in remote projects continue to be visible and available.

Disable face includes at least:

1. The sidebar is a remote "task +", a device card is a "chat on this device" and a page setup device is a "new job".
2. Manual connection successfully opened branch of conversion by default.
3. Enter the box remote item label x/ "Do not work in the project".
4. "Group," tops, searches, time lines, archives, and other historical entry points for long-range projectless sessions.
5. Starts the recovery, Renderer reset, old conversions on-line recovery.
6. Creates new global, shortcuts and permanently active workspace recovery sidewalks.
7. (a) The historical entry point of the remote control of the mobile phone; Keeps desktop local itemless chats and remote items jobs.

Historical task data, original session content and remote backing directory are maintained. Filtering UI open membership is a different operation than deleting remote data, and this change cannot be used to perform remote data cleansing. (a) Whether the bottom-up capability is relied upon by other callers to be verified at the time of implementation; This specification does not authorize non-service removal or storage migration.

## 4. State ownership and multiple-end boundaries

| Status                              | Authority own / boundary                                                                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Equipment, lines and online/offline | Existence / Host coordination manager; Removes the display layer is not the same as deleting the device model.                           |
| Project identity                    | `workspaceIdentity?.trim() \|\| workspacePath`; Cross-equipment cannot be merged with the path, which is used for display and execution. |
| Item List & Order                   | Continue existing workspace/open-set , do not include the second order of access by device.                                              |
| Draft directory selection           | (a) The only remote link to the bullet window; Cancel, close, and confirm the use of existing life-cycle routes.                         |
| Tasks and Messages                  | Original CLI/runtime owner, do not move to sidebar, Main or relay.                                                                       |

```text
desktop-continuous → existing direct real-time link ─────────────┐
                                                    ├→ Existing Host / CLI state owner
web-remote-replayable → shared-host attachment → recovery boundary ┘
```

- Cell phone. `/remote` Continue attachment to desktop already Host, do not create independence Agent, SSH/WSL/Docker Session or local host.
- Retain all links of remote paths `workspaceIdentity` and `remoteSessionId`; No change. owner/lease Routes and stale-run Protect.
- Cellular end-user management/new connection capability is not extended by the layout prototype, and UI follows the existing platform capacity.
- Reactivate non-relocation items for equipment on-line, off-line and attachment; The sorting fact is updated only after the user has manually sorted it.
- Light/dark, desktop/ narrowscreen, Chinese/English all need to be validated, not by the only device identification method.

## 5. Presentation rules

The line, details and devices menu is based on §2.1a; Colors, icons and status priorities are cited only [UX Five Form](../architecture/remote-device-connection-ux-spec.md#unified-display-contract-2026-09-27-rdux-03). Old A/B/C Prototype discussions and green/Blue/Orange/Red 4 have been withdrawn and are not the basis for current visual acceptance.

## 6. Examples of acceptances

The following is a receipt and inspection list of confirmed contracts. Tests before achievement; Executed Single Measure with Local Electron E2E See § 9 for the real environment that has not yet been validated.

| ID     | scene / operation                                                                             | The assertion.                                                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RPN-01 | Open items locally and both remote devices                                                    | A single "project" group, without a layer of equipment, with a stand-alone remote project identity.                                                                            |
| RPN-02 | The item name of the two devices is the same as the path                                      | You can identify your device and click into your workspace.                                                                                                                    |
| RPN-03 | Drag and restart across devices                                                               | Keep the order and do not rearrange the device.                                                                                                                                |
| RPN-04 | Click on the original item after offline                                                      | Lines continue to exist, connect to open the original directory and do not create a new long-range draft without items.                                                        |
| RPN-05 | Manual connections for remote types, no directory specified                                   | Select directory after success; Do not add items or chat remotely before confirming.                                                                                           |
| RPN-06 | Original project connection requirements for replacement/installation/upgradation             | The connection completes the continuation of the original project and the error is retried without a silent death route.                                                       |
| RPN-07 | Unselect directory after successful connection                                                | The original page is maintained, the device is online, other items are not affected and the number of items/chats remains the same.                                            |
| RPN-08 | Catalogue steps collected and recovered                                                       | Progress and selection keep, without unconnecting.                                                                                                                             |
| RPN-09 | Start & Breakline Resuscitation                                                               | (a) Restore the original project, without cataloguing the selection; Old remote conversion does not resume.                                                                    |
| RPN-10 | Index of historical remote itemless sessions in groups/tops/archives                          | All UI portals hidden, data maintained; Remote project tasks are normal.                                                                                                       |
| RPN-11 | Remote input box, global new and shortcut keys                                                | x / "Not working in the project" is not visible; Can not get message:%s%s                                                                                                      |
| RPN-12 | Local project to non-project session                                                          | New construction, cancellation of projects, and non-return of historical visits.                                                                                               |
| RPN-13 | Desktop access to the same remote items as cell phone                                         | shared-host Separated from identity, continuous/replayable is not mixed.                                                                                                       |
| RPN-14 | Deep theme, Chinese English, narrow screen, keyboard                                          | Devices are visible, not just color, menus are not tailored, and focus is visible.                                                                                             |
| RPN-15 | Invalid directory or binding failed                                                           | Error leaving the selection process without adding new items and not switching implementation devices.                                                                         |
| RPN-16 | One of the three remote items was deleted externally and reconnected                          | Equipment online, recovery of remaining projects; Deleting items but showing failures and not rebuilding directories; Resumes the directory and you can try again.             |
| RPN-17 | Desktop-end remote items with more menus/right-click menus                                    | (b) "Remote Device Settings" to open the settings page, expand only the associated device rows and keep them high; Local projects and Web have no such item.                   |
| RPN-18 | Click consecutively on tasks under the device during the first configuration sync             | Only one connection, no connection error hint is initiated; The last click opens the task and the connection is not released by the old click.                                 |
| RPN-19 | Click on a task for the same item during reconnection of items after restoration of equipment | Reconnection, such as navigation, is completed and reused and no additional connection is built; No error hint, task open (§7).                                                |
| RPN-20 | Sourse can resume clicking on the item during the breakup                                     | Do not initiate equipment connections during recovery; Open the task when it is restored, without a hint of error; When recovery fails, it is handled by ordinary clicks (§7). |
| RPN-21 | Project reconnection only begins after the self-construction of the navigation has started    | Two directories attached to the owner arbitration, only one of which was first written in tab; The task and file tree continues to be readable (§7).                           |
| RPN-22 | Source restore replacement delivery failed                                                    | The old session received the termination of the connection and the "connecting" ended; Click on the task to build and open the connection without waiting (§7).                |
| RPN-23 | Change session registered, but ready before timeout                                           | Window releases invalid session; The first click on the task is to build and open the connection and see the file without reading the invalid connection (§7).                 |
| RPN-24 | Read files during reconnection or start-up and another item                                   | Old view does not connect to the device, does not take over the connection, does not switch to tab, no error hint; The latter item opens the file tree (§7).                   |
| RPN-25 | Remote tab Local Tasks with Paths at Forward Point                                            | Open local task, activate local tab, Header without device tags; Remote tab remains unchanged and the remote task is still opened (§1).                                        |

## 7. Manual connection and automatic recovery

### Manually connected and automatically restored mutually exclusive borders

Root's current connection is intended to keep the target. tabId(The window has an identification, not a new workspace identity). (b) During the guidance activity or collection, only other items will be processed for on-line recovery of equipment; The catalog binding of this tab is done by the wizard. tabId The re-show will remain the same with legacy, and therefore will not lose each other by changing the key. Release the door after completion/cancellation of the wizard and restore it to the existing open membership; Unenhanced intent and no automatic re-trying of failed connections when bullet windows are restored.

```text
Source online
  ├─ The tabId currently held by the wizard → The wizard completes the original directory binding
  └─ Other open projects → Existing automatic attachment recovery
Wizard complete/cancel → release temporary access control; collapse → keep intent and error
```

This boundary does not add accypted Queue, Host owner or connection cache, but only allows UI to submit to the same visible user intent with two entry points. RPN-04, RPN-08 The single test proved the repetition and unplanned re-testing of the recovery after closing.

### Navigator encounters a link in transit (RPN-19, RPN-20, RPN-24)

Workspace key in Root during reconnection (start recovery, device uplink, project menu connection) with Source recoverable (renewal, updating, retrying) `reconnectingRemoteWorkspaceKeys` Medium; The same fact is also read in the sidebar Connecting. This fact is observed when sidebar tasks, items are opened and " View Files " enter a remote directory:

- Key waits for it to leave while it's in the assembly and continues with the then owner: Tab already has an online owner to re-enter; There are no ordinary clicks to build a connection (e.g. failure to restore, failure to reconnect). Do not add a new state, timeout or retry.
- Waiting before initiating device connection: Navigator cannot be called first during recovery `connectHost`, otherwise the same recovery would be ahead of expansion. `connectHost` This is followed by another observation before the self-built connection, as the equipment may trigger a project reconnection as soon as it is online.
- When the user cuts to another task, draft or directory during the waiting period, the old navigation is cancelled silently after waking up, following the existing one `isCurrent` Semantics.
- "See the file" is based on the most recent view: other directories were viewed during the waiting period, or the sidebar was unloaded, and the old request became invalid. Old request is calling. `connectHost`, take over to connect to the device in transit and leave before writing tab, without switching to tab, without creating new drafts and without warning errors; If it is the last waiting person to be connected to the equipment in transit, the connection is released. The pre-rehabilitation file tree only stops the file panel at the end, and the old request will still connect and bind the directory and cut the current tab back to the old directory; It's gonna take over the connection first when it's in the first line of equipment, so it can get an update on the paper. `project.navigation-cancelled`(2026-11-03 fixation, RPN-24).
- Source must receive a replacement event or terminate one of the breakups after the breakup can be restored. Host restores success but Main turns the replacement session over to the window, Main recovers the session and issues the end of the old session link; Otherwise, tab keeps old id, key doesn't leave, the navigation waits, and the reconnected entrance skips (2026-11-03 repair) because the id still exists.
- Delivery failure also includes ready timeout: Renderer may process port later than time, registered to replace session, but Main has recovered it. Navigation search session by directory. This invalid session is found: Click on the Job Report "No Remote Workspace session found" to see the file to read the closed connection. Renderer's late after registration. ACK Let Main notify window release this registration (see [Renderer Retire](./desktop-remote-session-renderer-reattach.md)) and then the navigation is built on an ordinary click (2026-11-03 repair).
- Key is only removed by each owner. Closes tab only once: resubscribe to tab store starting with the current serial number and cannot redo presubscribe user-close; Otherwise, the "connection in the re-opening of the directory" will be removed, reconnection will be cancelled and remote history will be deleted (2026-11-02 restored).

```text
Reconnecting in progress: Reconnecting ──────────── Write tab=S1, key leaves
            Click on the task → Wait ─────────────────────┘→ Reuse S1 → Open the task (only one connection)
Restoration in progress: tab retains the old id, key is in the collection → restore and replace tab=S2, key leaves
            Click on the task → wait (without adjusting connectHost)─────┘→ reuse S2 → open the task
```

Navigator has started reconnecting after self-connection (the window is narrow) and two connections are still arbitrated according to the directory owner rule:

- The catalog owns the tab `remoteSessionId`, and the session is still in the window session store. Write a connection to the tab first.
- The entry that comes later is reviewed before writing to tab owner: cede when online owner is available, recycle this connection, without tab.
- Navigation is still successful when out: keep opening the task (desktop on tab owner open), no reporting `project.workspace-identity-mismatch`. Only if the directory does not reach any session (Host binding to other connections) will the error be reported and the connection recovered.

```text
Reconnect first and write: reconnect → tab=S1 │ Navigation bind discovery owner=S1 → recycle S2 → open task (S1)
Navigate to write first: Navigate → tab=S2 → Open task │ Discover owner=S2 before reconnecting and writing → Recycle S1
In both orders, there is only one logical session left, and the tab and identity index point to the same owner.
```

## 9. Validation of records and limitations

### Page Recent Item Restoration (2026-10-16)

Root skips the original project recovery branch because Root does not receive saved entry ID because it sets the entry to pass only Profile and directory. Fixing the reused sidebar directory owner and, when clicking, fixes the unique entry ID with the source and directory; The connection completes the continuation of the previous member's check-and-navigation and does not add a status cache or retry.

Additional repairs assessed on the same day: still untransmitted after entry check projectId, the draft will follow the local cache, be uncategorized when missing and point to other items when it expires. Resumes the active project currently from the host parsing project, handing over the project ID to the Root draft owner, while updating the memory and permanence range; A draft of the visible project is mutually exclusive of the option of resuming the old session.

- Returns first confirm the failure of the cache's missing and the error cache, then verify the correct cache, the endurance range and the reconnection of the backstage with the tab; And finally... `1d187f8f691a9e9e5cf27156ef2826d435d87ec9` Forty-three affected test files / 535 were selected for the starting point, and the directional regression also covered the old entrance resolution and member failure. typecheck, Lint (0 error), architecture and code change format check passed.
- Final source code. macOS Desktop + New Linux SSH Containers E2E run `desktop-e2e-20261016141425114-p13665-2cfa998be7b5adba` PASS Online lack of draft caches and other offline project caches restore the original project and correct the long-lasting range, the portal collection remains unchanged and no bullet windows are created. Deep theme and third-level width screenshot to follow. RDUX-13-03; No model request sent.
- First Round Run `desktop-e2e-20261016140536472-p84812-8785189417c54ffb` (a) The presence of a newer attachment at the time of the first opening of the project was not ready and the subsequent delay did not enter the new cache assertion; The reason for this failure is open and records are kept and not counted as functionally passed. Reconstructed second round and final round adopted. Not running. Windows/Linux Desktop, WSL I don't know what you're talking about. Sets the device management portal open only to desktops, candidate E2E Still being pending.

- Modify first RDUX-13-01 E2E Before the repairs. macOS Desktop + New Linux SSH Confirming failure to create a bullet window in the container (run) `desktop-e2e-20261016134122289-p3441-1b5b8c7e11c117a8`).
- Complete after repair E2E run `desktop-e2e-20261016134749964-p14872-919a9a258f3e5144` PASS: New Independence via Inner Docker SSH Packagings complete real installation, connections, online and offline clicks; The original workspace identity, project ID and the in-house assembly remained unchanged and no bullet windows were created. Deep theme x 1440/9000/480px screenshots are kept at the artifact. No model request sent.
- Operation after the first restoration has been asserted through the most recent project and the subsequent collapse of the old historical connection check has failed because backstage processes are still in place; The test is changed to validate the default fold after closing the failed process and retain the original assertion. Another reuse building failed at the Host start and did not enter the business scene; Reconstruct the complete operation described above to pass without counting the startup failure as a function.
- `pnpm typecheck`, Desktop E2E Type check, Lint (0 errors), architecture door block, code change format check passed; From the start `38c8129a54edc615c7c41950ea929e7a539427e7` The selection of 478 affected single files / 5108 passed. Targeted tests cover cross-source isolation, no tab, old entrance, entry/host missing and ambiguous; There has been a resumption of the handover to continue to cover the lapses of members.
- It's not running. Windows/Linux Desktop, WSL I'm not sure what I'm talking about, I'm not sure what I'm talking about. The device management page is open only on the desktop. shared-host, continuous/replayable, Host and CLI \_Other Organiser Candidates E2E Keep pending, without artificial correction or joining CI.

### Connections are intended to isolate returns (2026-09-16)

When an existing item enters the wizard, the external preference only initializes the current connection intent once; Follow-up certificates, installation, upgrades and re-testing to read guides `pendingCompletionIntentRef`. Cancel old project directories and Root holdings when the device page explicitly selects "New Connection" or another line `preferredWorkspaceTabId` Resumes the mutual rebuff, and you must enter the directory selection when the unspecified directory connection is successful.

The forms are based only on current objectives. Automatically fill in another device (including the Profile file return configuration after missing) and must clear the last password, private key password and Server token; The missing documents cannot be converted into evidence of the reuse of another equipment. \_Other Organiser SSH Keep the target while it is in place. `assetInstallMode`, only the new line is downloaded by default. The same intention was to collect/restore the draft without re-consumption of external preferences.

```text
Existing project preferences → Wizard current intent → Supplement credentials / Install / Retry → Original project directory
                      └→ Clarify new/reselected routes → Clear old credentials and project intentions → Select new directory
Root only holds the resume mutex for the current item; it is released immediately when the item's intent is cancelled.
```

Back to back. RPN-05/06/08: Real form component testing to cover two target entry points, password/private key password/Server token separation, new connections and re-routing, retesting and downloading; Local Electron uses examples to overwrite the project entry, form backfill and new switch. Fixes only the UI intended boundary without changing Host, protocol, task data or desktoop continuous/ mobile replayable link.

Fix validation: `sshDialogConnectionIntent.test.ts` 12 real single scenes passed (10 failed before repair, 2 passed), 32 test documents and 221 examples. Electron run `desktop-e2e-20260916065031134-p97183-32bff41d1e35e7a9` Yes, sir. `rpn-connection-intent-isolation.png`; A B clears the password, has a line to keep a remote download, and has created a new default to restore the download. It's... E2E Do not send prompt, dial; Directory recall and installation retest after successful connection is validated by the component boundary test, real remote installation/upgradation and mobile phone shared-host It is still not known.

2026-09-16:

- Targeted/relevant single measurements: 96 documents, 673 examples adopted. Cover project use filters, isolation from path, expansion and sequencing, restoration of data retention, manual/backstage restoration of retraces, post-connected directory selection, original directory cross-up retention, door-to-door prohibition, no retry after closing, dissensitisation of moving-end historical projection and connection address.
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e` Adopted;`pnpm lint` 0 Error, 57 stock warning, no new warning.
- `pnpm architecture:check --changed`:0 Violation. The only feature graph node with a zero-suspending edge; There are 4 identical baseline hanging edges in the whole figure, and no non-spectrum data are processed in this round.
- Global `audit:conversation-session-coverage` Not adopted: 37 established problems (27 old pending fixture metadata, old matrix statistics/references and generation of documents). Enter and use in the audit HEAD A uniform prototype worktree contrasting, 37 identical items, adding 0 questions; No non-baseline data were rewritten.
- Add local Electron E2E:`packages/desktop/test/e2e/conversation-session/projects/conversation-session-rpn-project-navigation.test.ts` It's passed.
- E2E run:`desktop-e2e-20260916060143354-p74119-7eab82eb8a75775c`. Segregation HOME A path offline project with two devices preset and a historical remote conversion; Confirms layouts, single items/task groups, equipment detail isolation, no connection side effects for viewing details, Escape does not reopen tooltip, old conversion does not resume, canonical data retention, project name clicks into the only connection wizard. Screenshot `rpn-project-sidebar.png` Saves under this runaway.
- E2E No prompt, no real remote connection; Reuse unmodified build CLI(`PIXCODE_E2E_SKIP_AGENT_BUILD=1`), Desktop/UI Rebuilds from the current working tree.
- SSH Helper's normal connection process has requested to enter the directory step and no longer uses the wizard shut-down as a success in creating a new remote non-item chat.

New E2E Still in manual-review/pending, the current round does not undergo manual correction or Docker access. Old Device Group Header/connect-and-chat (a) Dedicated pending is used as an alternative UI contract, not as a new functional acceptance; Formal E2E No direct references were found to these de-entry points.

Not fully implemented for real SSH / WSL / Docker / Direct Server connection, installation, upgrade and breakwire restoration, and cell phone authenticity shared-host Connect. (a) Complete return/restoration of door-to-door coverage through components and status sheets; You can't describe these tests as real remotes or mobile phones. E2E Pass.

Roll-back allows for the overall withdrawal of the present submission. No remote session, task file, or canonical review map deleted, no protocol changed, owner/lease, continuous/replayable Or physical connection management.

## Details of connection progress (2026-10-15)

Returning to Background: 10-10 Merge Lost Host Linked to Project `onLog` Injection. Main never registered. `project-connection:*` requestId, sidebar (i) Diagnosis Tooltip has been empty; The line-state text that is also connected falls into the " offline " branch. Fix the rear wall and don't go. requestId Text log, reread the structured operation log of the connection management service, and delete the original channel and diagnostic icon.

For users rather than developers: no original log line, time stamp or grade is displayed. Use confirmed prototype D (light semantic block + segment progress):

```text
┌ Project name ────────────────────── Connecting ┐
│ ┌──────────────────────────────────┐ │
│ │ ⟳ Install PixCode Server 43% │ │ Current stage + % when uploading/downloading only
│ │ ▬▬▬▬ ▬▬▬▬ ▬▬────── │ │ 4 segments: Completely filled, currently in progress, empty before starting
│ │ Step 3/4 · 32 seconds elapsed · Auto-recovery 2/3 │ │
│ └──────────────────────────────────┘ │
│ Project/Device/Connection/Connection Address/Directory │
└──────────────────────────────────────┘
```

- Phase and Connection Wizard ()RDUX-11) Share the same phase of projection: connect equipment / identify equipment / install PixCode Server / start and check compatibility; There's only one rule for the original case merge. The skipping phase (e.g. installation phase at the time of installation) is shown as complete together with the subsequent phase. No log to show step 1 yet.
- Percentage from current upload/download logs only `progress`; For the rest of the period, the entire period is breathing.
- Time has been spent starting with the first log time of this operation; New operation (includes each attempt to restore automatically) replaces the old log and resets the time. The timer is only refreshed every second during the time the details are opened, is only displayed and does not participate in overtime determinations.
- Host's most recent log retains the word "recent operation", not necessarily the word "ongoing operation". The last one is the end of success. `ready`) or failed ()`error` At the end of the period, the operation was completed: this was the case before and between the first re-testing after the unexpected break. At this time, display by 'No Log yet '(step 1, do not show time-consuming), only "Recover automatically" n/m"; Following the next attempt, the Host replacement log appears.
- Autorecover `n/m` From the equipment in the status register `recoveryAttempt/Limit`; Project rows continue to show only " connecting ".
- Failed (show model as `failed`, or offline with error) displays a light red floor block: displays readable causes by error classification and " Connection failed " when it is not possible to classify; Attach the Copy Error Details button to copy the original connection error (Host projector) from the original diagnostic entry `lastConnectionError` or old workspace error), the original is not displayed directly; The word "replicated" is used only in the original language that should be copied, and the error is restored to the word "copying error details".
- Data-only: `host.id` → `sourceServerId`(with Host side) `resolveProjectHostService` Same Resolution) Status Registration Form Input (%2)`profileId` Number of recoverys, error codes) `getRecentOperationLogs(profileId)`. Do not subscribe to logs when details are closed; URL Server Straight Company (and not yet available) `sourceServerId` .......................................................................................................... The areas of failure are unaffected.
- Cellular Web Remote Control does not have hold, only gets the line text correction.

```text
Host connection pipeline → SourceServerOperationLogs (unique log owner)
      │ onDidAppendOperationLog (only for invalidation notification)
      ▼
Open details → useSourceServerOperationLogs([profileId]) → Stage projection (shared with wizard) → Progress area
Status registry (sourceServerId) → Recovery times/error codes ──────────────────┘
```

Validation (2026-10-15): macOS Desktop + Independent Linux SSH Containers `retry-budget` E2E `hovercard-retry-20261015-r3` PASS.(a) The line after the offline shows " connecting " with no diagnostic icon; The details are kept open "Auto-recovered 1/3, 2/3 and 3/3" with real-time increments, with the same float to be converted to failure areas after depletion (readable cause + copying error details); After the release, the quiet recovery and the hand-held takeover will remain separate and distinct. Before `displayedAttempts=[]` Known Failures remote-e2e-stability #20) can be found in more detail.

## Remote identity suspension details (2026-10-13)

The chat box item menu and sidebar line share a read-only float, which also applies to local items (see common rules)[Virtual project specifications](../superpowers/specs/2026-09-09-virtual-project-design.md#Project line quick entry supplement)). The project name is shown only once at the top and the project name field is not repeated; The local body only lists the complete directories of all roots. (a) The additional display of the full name of the device, the type of connection, the address and the existing five-states for the remote project; The item with the same name is distinguished by the Host + project ID, the name is from an existing source name project, the address and status is from the corresponding host and cannot be replaced by the current active device. Offline items are still visible, and selection and navigation privileges remain unchanged. Sidebar session line (inline, top area and most recent update) does not show details of the project identity when running over or focus; They display taskcards (task catalogues, recent activities, branches, statistical changes, extra device displays for remote tasks) and do not show address, connection type, status details or settings entry. The original session operation is maintained.

This post is part of our special coverage Libya Protests 2011. Floats do not close fork and click lock; The mouse closes automatically after leaving the trigger area and float, and the keyboard moves out of focus or closes by Escape. Detailed text can be selected and copied, but the constituency does not lock on the float; When you select a text, you move it out, return the trigger area and then move it out or the keyboard. (a) The 4px gap between the trigger area and the detailed area remains in continuous hit; Close immediately after leaving the two sectors, without retaining the closing delay or exit animation, and the opening tasks in line are cancelled at the same time. Move to the float to read the full text without blocking the start, selection, drag and task operation of the original item. The touch screen retains the name of the visible device and the details do not change the semantic of the original selection. Both Chinese and English, long names/pathways, deep themes, desktop and mobile phone shared views apply.

The details in the chat box item menu are used at the floating level of the menu and cannot be cut or covered by the menu. The details are based on the outer edge of the menu as a horizontal anchor, which is harmonized at 4px, with a scrollbar, search filter and left- and right-dip; The available right-and-right concessions are used when space is insufficient and shrinks to the extent that it is actually available. The details do not overlap with the menu, and the menu options are still operational. The menu takes the focus back to the container when the mouse leaves the item, which does not mean leaving the details and cannot close the transferred details; The real exit from the trigger area and details, the keyboard switch or Escape remain closed according to the established rules. Both online and offline projects are applicable; Acceptance is subject to examination of actual hit elements at the edge of the details, which cannot be examined only DOM Existence or text content.

```text
Existing Host directory + Source name projection → Project identity → Sidebar project row/chat project menu share a read-only floating layer
Sidebar conversation line hover/focus → task card (task cwd/activity/branch, remote only device logo), no project identity details mounted
Mouse entry/Keyboard focus → Show → Leave area/Move focus/Escape → Close
```

Historical validation (including old job details contracts): remote sidebars and real tasks E2E 3/3 PASS(`r3-server-ui-identity-20261013-r6` Cell phone. shared-host With Item Menu PASS(`r3-server-ui-identity-20261013-r5`); Checked in Chinese and English, deep themes, online/offline and narrow layouts. The running environment and historical failures are recorded in Case Catalog 's 2026-10-13 Restoration Festival.

2026-10-14 Session Over Range Adjustment: Removes the session line identity float and maintains the line and chat item menu. The component returns with three session view shell layers reproduced and then validated hover/focus No more displays. macOS Desktop + Independent Linux SSH Containers E2E `task-hover-20261014-r2` 2/2 PASS, the authentication project details are still open, session over without details. First round test factor DOM The mouse does not leave the project and no new entry events occur after the task is selected, and the test action is modified and passed; No changes were made to the time series of the product's float. This round does not run again. Windows/Linux Desktop or cell phone shared-host, candidate remains pending.

2026-11-10 Session Line Job Card: The Session Line resumes the suspension card, but the content is changed to the mission ' s own cwd, recent activity, branch and change statistics; Remote tasks show only the device logo and do not show the address, the type of connection, the status details or the setting entry. Details of the project identity are still carried only by the project line and chat items menu. Use remote home abbreviation path when a remote is connected and ask for a remote HEAD; Do not send without connection `system.info` or Git request, display the original path and hide the branch; Web remote, touchscreen and group drag unmounted. The example of the guards. `conversation-session-project-device-selection.test.ts` Replace by an affirmation that a remote session line appears `task-row-details`, do not appear `remote-identity-details`. See behavioral specifications. [Session Line Suspended Card](../ui/task-row-hover-details.md).
