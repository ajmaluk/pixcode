# Data Synchronization: Push the in-house configuration to remote devices

Status: ready-for-agent

This specification is based on the draft design(s)`design/data-sync-demo` Static Demo with branch `docs/remote-sync-static-demo.md` and 2026-10-16 programme evaluation. The draft is a UI static preview; This specification achieves only those parts of it that are relevant to equipment synchronization and narrows down according to evaluation findings. The reasons for all the trade-offs other than the drafts are stated in "realization of decision-making".

## Problem Statement

Users are equipped with skills, skills and skills. MCP Servers, plugins, sub-intelligence bodies, commands and hooks. Connection SSH, WSL or Docker remote device, remote Agent Read your own remote only `~/.pixcode`, this configuration is not effective at the remote end. The current situation is as follows:

- It's just skills. MCP, three types of plugin can be manually synchronized. The entrance is spread over six places, corresponding to three different windows.
- The existing sync can only be added. With the same name skips, the user is unable to update the existing items at the remote end and does not see whether the two ends are consistent and which ones are relatively new.
- Sub-intellectual bodies, commands, hooks are not synchronized. This is a well-written configuration, which can only be copied manually at a remote end.
- No overview of the "how different is the machine from the far end" is shown by the device, nor is the time and result of the last sync visible.
- The Spope menu that sets the page is in a remote scenario, and the User-level attribution rules are inconsistent: sub-intelligence fixners, commands, hooks, skills, MCP Follow the current workspace. The user does not see which device is being modified.
- Model configuration is automatically distributed by Provisioning. If the connection fails after the connection is established, there is no feedback on the interface and the user cannot retry.

## Solution

Add the "Sync data" page under "Setting data and statistics". The page lists the remote devices that are known to this machine. Users point "Sync" on the device line, opening the device's data-sync bullet window.

The left side of the bullet window is classified navigation. The "overview" compares the quantity and differences of each type of data in the machine and at the far end. Each classification page lists the entries on this machine and indicates the status of each relative far end:

- Only on this machine: push.
- Newer version: Update.
- Far end newer or different content: difference.
- Same end: synchronized.

The user ticks and pushes to a remote end. Pushes to never delete entries unique to the remote end. A remote, newer or variable item is not selected by default, and the user can select and overwhelm.

Model provider category read-only: it shows the automatically-deactivated state and provides a retest if it fails. The original 6 synchronous entrances are kept and this bullet window is opened uniformly. The Spope menu for each set page should be grouped by device and the name of the device should be visible. This post is part of our special coverage Global Development 2011.

```text
Settings → Data & Statistics → Data Sync (Desktop only)
 ├─ [Migration] ─────────────▶ The first step of the migration wizard (import from other AI tools to this machine)
 └─ Device List (SSH/WSL/Docker)
      └─ [Sync] ─────────▶ Data synchronization pop-up window (local → remote)
            ├─ Overview
            ├─ Model provider (read only)
            ├─ Subagent · Plugin · MCP Server · Skill · Command · Hook
            └─ (Conversation, memory: hidden in this issue)
```

## User Stories

### Device List

1. As a desktop user, I would like to find a sync feature in "Setting data to statistical data to synchronize ", so that there is a fixed location to manage the configuration of multiple devices.
2. As a desktop user, I want the device list to list what is known on this machine. SSH, WSL, Docker device so that you do not need to open a remote item first for synchronization.
3. As the end-user of the desktop, I would like each device to show its status points, name, mode of transmission, target address and previous synchronization in order to quickly determine which device needs to be synchronized.
4. As a desktop user, I want to see "Today 10:42 sync" "not synchronized" or "the last sync failed" to know the results of the last sync.
5. As a desktop end user, I want unconnected devices to display the Connect button, click on the Connection Wizard, successfully connect back to the DataSync page and turn the button into the Sync Configuration so that you can select the sync content after connecting.
6. As a desktop end user, I want the last sync failed device to show "tries again" and click to open the device's synced bullet window to reprocess the failed item.
7. As a desktop end user, I would like to see an empty state and a "connect to a remote device" button when there is no remote device, so that the connection can be added from here.
8. As a desktop end user, I hope that the equipment that is not installed and all the devices that have been decommissioned for connections do not appear in the list so that only the devices that can be synchronized are included in the list.

### Blast windows and overview

9. As a user, I would like to synchronize the window to follow the look of the migration wizard: the left class navigation, the right content, the bottom fixed operating column, so as to be consistent with the existing migration experience.
10. As a user, I would like to see the status point, name, mode of transmission and target address of the target device on the top of the bullet window in order to confirm the delivery target.
11. As a user, I would like to see an overview of the window opening so as to understand the overall differences before processing them by category.
12. As users, I would like to provide an overview of each line showing the classification name, the number of machines, the number of remotes and the "N-line changes" or "consistent" to determine which classifications need to be addressed.
13. As a user, I would like to click on a line of the overview to enter the classification details, while the check box before the line does not jump, so that selection and browsing do not interfere with each other.
14. As users, I would like to see a full, partially selected, unselected three states in the overview, and synchronized with the ticking of the classification page, so that the range of "pushing all" can be controlled in bulk.
15. As a user, I would like to click on "Send All" to simply push the selected item category so that multiple types of synchronization can be completed at a time.
16. As a user, I would like to see "All synchronizing..." on the whole period button and "all synchronizing" on completion so that we can understand the overall progress.
17. As users, I would like the overview to show the load status by line, rather than the entire window, during the loading of the disaggregated data, so that we can see the classified classification first.
18. As a narrow window user, I would like the classification navigation to become a top horizontal scrollable label so that it can also be used under a small window.

### Entry status and selection

19. As a user, I would like to show green "push" only for entries that exist on this machine, and to check by default, so that there is no one key to complete.
20. As a user, I would like this version to show the newer entries "v5 v6" and "update" in blue, and to check by default to upgrade the remote to this version.
21. As a user, I want the remote version to show "older version" and "discrepancies" in yellow, as newer entries, and to default on ticking so that it does not inadvertently downgrade the remote.
22. As a user, I would like to have no version number and different entries showing "contents different" and "discrepancies" in yellow, and to default on ticking so that I can decide whether to cover them.
23. As a user, I would like to take the initiative to tick the yellow "discrepancies" to explicitly cover the far end with the content of the machine.
24. As a user, I would like to see grey " synchronized" entries with identical content on both ends, and not tickable, so as to reduce the number of invalid operations.
25. As a user, I want the list to be sorted by "Send Zoom Update Zoom Zoom Sync " to see the items that need to be processed first.
26. As users, I hope that the remote unique entries will not appear in the push list and will never be deleted so that the remote configuration is secure.
27. As users, I hope that entries that cannot be synchronized will be shown as non-optional and that the reasons (e.g. above the maximum size, target soft chain, source deleted) will be explained in the line so as to know why they cannot be sent.
28. As a user, I would like to see "Sync N items" at the bottom of the classification page, and "no contents selected" when no entries are selected and the button is not available to confirm the range to be sent.
29. As a user, I would like to see "all" and "no choice" on the classification pages in order to adjust the selection quickly.

### Push to Execute

30. As a user, I want to show "Sync..." by clicking on the "Classify {}" button, and "Sync again" when it's done, in order to know the current state.
31. As a user, I would like to see the completed list automatically refreshed, and the entries that have just been sent become "Synced" to confirm the results.
32. As users, I hope that when some entries fail, the cause of the failure is shown in the line, the number of failures is aggregated at the bottom, and the remaining successful items are properly completed so that only the failure items are processed.
33. As users, I would like the list to load the back end if it is modified, and not overwhelm the change when pushing it, but rather to suggest that "the far end has changed, refresh and try again" so that no new changes to the far end are lost.
34. As users, I would like to check that remote directories can be written before being pushed, and give clear errors directly when there is no permission to write, so that there is no half of the push.
35. As a user, I would like to see the synchronized bullet window minimized to the lower right corner of the window and pushed to continue; The same bullet window can be restored after leaving the settings page to see progress and results. No closure or global cancellation is possible during the push so that the result of the push is not discarded.
36. As a user, I would like to see the current classification mark fail when the device is disconnected, and the bullet window displays the device offline and disables the operation to know that the transfer is not complete.
37. As a user, I want a new to the remote entry to be enabled/disabled, while keeping the remote enabler when an existing entry is updated so that the remote switch selection is not overwritten.
38. As a user, I'd like to push back skills, commands, MCP, the list of plugins is immediately effective so that it can be used immediately in remote sessions.

### Classifications

39. As a user, I want skills synchronized to include `~/.pixcode/skills` and compatible directories `~/.agents/skills` User skills at the bottom and integrated into the remote end `~/.pixcode/skills`, so that both sources can synchronize.
40. As a user, I would like to see a real version of the change from the skills installed in the skills store to determine whether it needs to be updated.
41. As a user, I hope. MCP Automatically rewrite the home path to a remote home path when the server syncs, so that the fieldsystem class can be changed to a remote home path MCP It's available at the far end.
42. As a user, I hope. MCP Synchronize the environment variables and request headers in the configuration so that they are remote MCP Directly available; I understand that they will be written into the remote profile.
43. As a user, I hope that the marktplace plugin will be re-installed at the remote end on the same source, and that the local directory source of the Personal Source will mirror to the remote end so that the same plugin can be obtained at the remote end.
44. As a user, I would like to see the marketplace plugin "stop" by line during the addition or installation of a remote plugin in order to abort a single lengthy plugin.
45. As a user, I hope that only the latest version of the remote source will be "updated" by the latest version of this machine, so that the results can be updated and seen in the same way.
46. As a user, I want Builtin Plugin Do not appear in the list so that you do not repeat a remote synchronised plugin.
47. As a user, I wish Plugin(The source has been deleted) is shown to be unsynchronous and to explain the reasons for this in order to understand why it cannot be sent.
48. As a user, I want sub-intellectual bodies aligned by name and sent by original file so that all fields, such as models, tools, skills, etc., are kept as they are.
49. As a user, I hope the sub-intelligence quotes MCP Or when the skills do not exist at a remote end, the missing items are indicated within the line so that I can decide whether to push dependency together.
50. As a user, I want this machine to give the built-in smart body. general-purpose, Explore) models can also be pushed to the remote end and see current models at the remote end at different times of content so that the inner body of the remote end uses the same model.
51. As a user, I want the command synchronized to include `~/.pixcode/commands` and compatible directories `~/.agents/commands` Commands given and integrated into the remote `~/.pixcode/commands`, so that both sources can synchronize.
52. As a user, I want the order to follow a relative path (e.g., `/git/commit`) Align and push the original document so that the subdirectorial structure remains unchanged.
53. As a user, I would like each hook to be defined as a separate synchronised line showing events, matcher and complete commands in order to be clear about what will be implemented at a remote end.
54. As a user, I would like only to merge the selected definition when pushing hooks, while other hooks and other configurations already exist at the remote end remain unchanged so that they do not undermine the remote configuration.
55. As a user, I would like the model provider to classify the provider of the machine (see table 2). API Key mask displays) and shows the time and result of the last automatic sync to confirm that the remote model configuration is up to date.
56. As users, when I want automatic synchronisation to fail, the model provider class shows the reason for failure and the "try again" button so that it can be repaired without waiting for the next automatic trigger.
57. As a user, I hope that when there are no open items on the device, the model provider classifier will "sync automatically when the items on the device are opened" to know when the model configuration is sent out.
58. As a user, I hope that the model provider will not be involved in the selection and "send the whole" so that the model configuration will always be distributed as a whole.

### Common entrance.

59. As a user, I want to connect the wizard, Header more menus, sidebar remote project menus, and skills, MCP, the original sync entry in the plugin settings page opens the same data synchronised bullet window and locates the corresponding equipment and classification so that there is only one set of interfaces and behaviours for the same sync.
60. As a user, I would like to enter from the connection wizard or project menu. MCP The workspace path is also mapped to the current project so that the project path is relevant MCP It's available at the far end.
61. As a Docker remote user, I hope that Docker remote projects will also show these synchronized portals to connect with SSH, WSL The remote project is consistent.

### Spope Menu Group by Device

62. As users, I would like to group the page 's Spope menu by device: "The machine" for the following out-of-user and in-house items, and each on-line remote device for the following out-of-scope items and items of the device, so as to be clear as to which of the devices it is modifying. The project is placed in the item sub-menu of the equipment so that it can also switch the equipment directly when there are many items.
63. As a user, I want the Scope trigger to show the "Equip-User" or "Equip-Project" (also with the device name, e. g. "Pilot-User") so that the current target can still be seen after closing the menu.
64. As a user, I want the "user" of the device in which the current workspace is located to be selected by default when opening the settings, so that the device in use can be changed directly.
65. As a user, I hope to edit the user-level configuration of the remote device without opening the remote item so that it can be maintained directly. `~/.pixcode`.
66. As a user, I hope that the offline device will not appear in the Spope menu so that an unreadable target is not selected.
67. As a user, I want all configuration settings (plugins, etc.) that use the Spope menu MCP, skills, sub-intellectual bodies, commands, hooks) follow the same rule so that there are no more inconsistencies in the attribution of pages.

### Migration entrance

68. As a user, I would like to go directly to the migration wizard's first step "sessions" when synchronizing the data page point "move the data" in order to import data from other AI tools.
69. As a user, I would like to set up a sidebar that no longer has a separate Onboarding portal so that it can focus on the data sync page.
70. As a user, I want the button for the first step of the migration wizard to "cancell" and close the bullet window directly so that it does not pass through the welcome page.
71. As a new user, I would like to go directly to the "session" of the first step of the migration wizard when the removable content is detected for the first time, so that it does not pass through the welcome page.

### Platform and quality

72. As a remote-controlled user of a mobile phone, I should not have seen the data sync page, nor could the end of a mobile phone have been able to use the sync to write an interface so that the remote-controlled phone would not change the device configuration.
73. As a Windows user, I want to synchronise to Linux remotes and rewrite the path to the style of the target system so that it can be configured across the system.
74. As a user, I would like all status labels under both light and dark themes to be clearly readable so that they can be used under both themes.
75. As a user of the English interface, I would like to see all texts translated into English so that they can also be used in the English environment.

## Implementation Decisions

### Scope

- Synchronization only User level configuration: current `~/.pixcode` Push it to the far end. `~/.pixcode`. Project-level configuration is already in the remote project directory and does not participate in synchronization.
- Just do a push (this machine is far away). The pull direction will not be done during this period, but all interfaces and bullet windows will be maintained. `direction` Concept, two-end service is symmetrical and no change in the shape of the service is required for subsequent recharge. The "Push to a Remote / Pull to the Machine" segment control of the draft is hidden during this period.
- The session and memory classification is hidden during the current period and the overview does not show either line.
- Device range: Ource Server, known to this machine, is SSH, WSL, Docker. Equipment `installState` Must have been installed and at least one has not been decommissioned (`lifecycleState` No, it's not. `retired` This post is part of our special coverage Syria Protests 2011. dev-only is not included in the list.
- Data Synchronization Pages are shown only at the desktop end. Web and cell phones are far away from showing.

### Service attribution and data flows

Do not create a new host, connect or Agent. Base services; It's on the far end. source-settings Attachment, don't need to open workspace tab. Synchronization data only passes between services RPC Transfer. The comparative logic is the pure function in the Renderer.

```text
DataSyncDialog(Renderer)
   source = native base services
   target = device source-settings attachment services
         │
         ├─ list(category) ─────────▶ Native Host ──▶ Entry + Version + Lightweight Signature
         ├─ list(category) ─────────▶ Remote Host ──▶ Entry + Version + Lightweight Signature
         ├─ contentHashes(keys) ────▶ Parallel at both ends (only for items with the same signature on both ends)
         ▼
   compare(source, target) ──▶ Row status + default checked
         ▼ User clicks to push
   source.export(keys)
     → target.checkWriteAccess(category)
     → target.import(payload, each item mode, expectedTargetHash)
     → Each result: created / updated / skipped / conflict / failed
         ▼
   Device synchronization status is written to the local machine (lastSyncAt / lastResult)──▶ Read device list
```

- Moves to a line-by-class, which is imported at the end of the target category.
- During the synchronization of any classification, the overview, the classification pages and the model provider pages show classifications that are currently being synchronized (e.g. "sync plugins..."). Progress classified from existing `push` (a) State derivatives; The common "Sync..." is displayed when no activity classification exists during the transfer. All push buttons show the Chinese case and the rotation icon by synchronizing the whole batch; The current classification has failed or is completed without showing "sync again" in advance. Removes the progress hint after the whole batch, and failed entries are kept and synchronized again. Show only the change without adding a second sync, not letting go and sending.
- Post-renovation (renewing the operational state of the open item on the device) is not a push per se. After the cataloguing has been completed, you refresh the refreshing queues into the bullet window and execute them in the order in which they were sent. The results of the classification, the synchronisation of the device, and the next push are not awaiting updating. Refreshing failed to record logs only, and does not change the delivery result. Reason: The original push was to wait until the end of the refreshment; When refreshing does not return, the push cannot end, the device is not written in sync, and the subsequent push is silently ignored.
- `expectedTargetHash` Hashi to recalculate the target item before the target-end import, return if it is inconsistent with the list `conflict`, don't write.
- A single connection (generation) of a device is bound by a bullet window. When the connection is disconnected, the late results are discarded. When the device is offline, the bullet window does not automatically close, but displays the offline state and disables the operation; Re-list after re-linking.
- The upper right corner of the bullet window offers "minimised" and does not cancel delivery. Window Level `DataSyncDialogProvider` Holds current window requests and expands/minimizes; Sets the page and the old entrance to only open the command without holding an example of a push. Minimise the lower right state bar to show the device and the synchronized state, and click back; Synchronizes the end of the status bar and does not automatically take back the focus. Toggles the grouping, closes the settings page, or switches the task without unloading the sync instance. When the current bullet window is not closed, the synchronous entry is again opened to restore the current bullet window, without replacing the target or restarting the delivery.
- In the course of the push, it is prohibited to close the bullet window, as well as the Esc and click mask; Minimise is a stand-alone display, unchanged. `useDataSyncDialog` The results of the project are presented in the following paragraphs: Breakout lines continue to fail under the previous rules, and the status strip can be returned to view. This feature is available only at the existing desktop sync entry, and Web does not add any new sync access to your mobile phone. The bullet window didn't cancel the whole place. Marketplace Plugin Line Show 'stop' during remote add / install to reuse existing `cancelPluginOperation`; Stops only for that line.
- There is only one source to refresh the page after the delivery: window level Provider Writes an incremental version of the results after the device is synchronized. Data Synchronization Pages and Skills, MCP, the plugin set-up page to subscribe to the version and reread each page that is mounted at the end of the delivery; Newly mounted pages are self-mounted and not refreshed. The entrance to the opening of the bullet window is not bound by refreshment. Reason: The original set page is bound by a refreshing backslash on the page that opens the bullet window; Minimises when the page is unmounted and remounted, or when the bullet window is restored from the DataSync page, status bar, the drop-out ends only with an invalid old echo, and the set-up list stops before the drop.

```text
Settings / Old entrance → Window-level pop-up request → useDataSyncDialog (only push owner)
                    ├─ Expand ↔ Minimize (only switch display)
                    ├─ Page switching: reserved instances, categories, selections and in-flight requests
                    └─ End of push: Record device result → Result version +1
                                   └─ The mounted data synchronization page/settings page will be refreshed once each
The device is disconnected → the original generation is invalid → failed; the display is restored without retrying and the second push is not sent.
```

### Consistency of built-in smarts (2026-11-05 forensics)

- Desktop `3.17.2` Build `e5862abe` Organisation `09a44a38e14` (b) The built-in smart body model overlays the sync; Official Tags `v3.17.2`(`a2d1ba73e18`) Does not contain the submission. Model Override Usage `builtInModelOverrides` fields, normal file entries are still in use `items`.
- Archival Hashi prefix for running directory on-site `1d9891753718`. From Release CDN Download and verify Hashi's Linux ARM64 `3.17.2` Archive SHA-256 Yes. `1d9891753718f711051c9ec3ca54f29b9f8ffb1e43851bf0bbcd3371360af4bf` 90,042,292 bytes. of which `createSubagentDataSyncMethods` Still Read Only `payload.items`, there is no import branch covered by the model.
- Replay two inline smart body requests with the real import function of the release package, both returned `subagent is missing from the sync payload`; The import of data in the same shape is successful with the current. The file transfer failed not to try again to fix it.
- Connection doorbar `evaluateSourceServerCompatibility` Only the product version is compared with the lowest compatible version. Same as `3.17.2` , which can be connected and updated without hinting, and does not recognize differences in the capacity of the same number to build. This is the case of a relatively new desktop build-up with older, official remote-end packages, which cannot be asserted to be consistent with the same version number alone.
- Process boundaries: The additional synchronized items need to be made available for a build that matches the remote end of the desktop or are open only after consultation with a separate design capability. Redownload Same CDN Archive does not add support. This time only amends the synchronized progress display and does not modify the release of assets, version doors or remote installation.
- Recapturing and archiving evidence in `packages/desktop/.e2e-artifacts/sync-stall-diagnosis/`:`overseas-release.json`,`published-server-core.js`,`published-import-replay.mjs`,`published-import-results.json`,`compatibility-gate.json`.

### Line Status and Default Selection

| Conditions (deportation mode)                                 | Status Label       | Note Lines                        | Default Check | Checkable                                                  |
| ------------------------------------------------------------- | ------------------ | --------------------------------- | ------------- | ---------------------------------------------------------- |
| Only exists on this plane.                                    | Send (Green)       | Entry metadata                    | Yes.          | Yes.                                                       |
| There's a version number on both ends. It's new.              | Update (Blue)      | `remote version → native version` | Yes.          | Yes (marketplace plugins have other conditions, see below) |
| Both ends have a version number. It's newer at the far end.   | Variance (yellow)  | It's an older version.            | Yes           | Yes (markplace plugin not tickable)                        |
| Version number is the same or missing, with different content | Variance (yellow)  | It's different.                   | Yes           | Yes.                                                       |
| Same content (marketplace plugin is the same version)         | Synchronized (ash) | Entry metadata                    | —             | Yes                                                        |
| \_Other Organiser                                             | No Label           | Tell me why.                      | —             | Yes                                                        |
| Only exists at a remote level                                 | Do Not Display     | —                                 | —             | Never Delete                                               |

- Sorting: Sending Update Difference Synchronizes Can not sync.
- The classification tickbox for the overview is based on the draft: Check to indicate that all tickable options for the classification are selected, including the yellow "discrepancies" item; Partially selected display semi-select; This does not mean that the classification is not involved in "pushing all".
- An overview of the "discrepancies" column shows "N-changes" when the number of tickable options is greater than 0; It is 0 and displays "consistent" when both ends are equal.
- Version numbers are compared only at both ends, by semantic version; This post is part of our special coverage Syria Protests 2011.

### Comparative basis and performance

- Do not store Hash, do not build synchronized baselines, do not use mtime. Reason: Imports will reset mtime to sync time; Two machine clocks may be different; Let checkout and editor also change mtime.
- Consistency judgement: Hashi is calculated at each end on-site. Catalogue class is calculated by " relative path + bytes "; JSON The entry first sorts the key then calculates and excludes the active status field.
- Source: Plugin is Plugin Manifest version, marktplace plugin takes versions from both ends overview; The skills are only available in a version of the skills installed at the store (equipment of metadata). MCP, sub-intellectual body, command, hook not available.
- Performance measures (using: 137 skills, approximately 111 MB, full serial volume Hashion 0.4-0.8 seconds, number of files + byte pre-screening approximately 0.1 seconds):
  1. Hashi is counted for both ends of the spectrum.
  2. Compare first the number of files and the total number of bytes, which is different from the content directly; At the same time, the full volume of Hashi is calculated.
  3. Items exceeding the maximum size (skill 20MB, plugin 50MB) are directly marked as not synchronized and do not count Hashi.
  4. Computes at both ends, and the overview shows load status by row.
  5. The result of the cache during the opening of the bullet window is then recalculated only for the affected items.
- Only Hash strings and metadata are transmitted on the network, and the content of the file is not transmitted.
- Overrided `expectedTargetHash`: Hashi is calculated as the baseline for loading the list for items that have both ends of the target end and can be synchronized; The source ends only when the signature is the same and the version does not determine the result. All items that cannot be synchronized are not counted at either end.
- This post is part of our special coverage Syria Protests 2011. The object item (including conflict, failure item) involved in the delivery is not valid after the delivery, and the target cache is cleared after the reconnection.
- Export, import (no more than 20MB per batch of skills) in a single classification by bytes of source, and batch series. The skills of the father and the son are placed in the same group (see "Skills") at the same time. When an export or import is dropped, only the batch(s) are recorded as failure (for reasons written in the line) and the rest are forwarded as usual; The results are aggregated at the end of the delivery and the list of objectives is updated as usual. Could not close temporary folder:%s

### Unified Sync Service Shape

Each classification achieves the same set of capabilities at both ends. Renderer is called by a classed adaptation layer:

- `list(category)`: Returns the User level entry at this end. Each includes alignment key, display name, description metadata, optional versions, light signatures (number of files, total bytes), active status, ability to synchronize and cause. JSON Hashi is cheap and can return directly.
- `contentHashes(category, keys)`: returns the content of the specified entry, Hashi. Take the target when the source ends call `list` Return home path (`targetHomeDir`); Category to rewrite path(s)MCP) Rewrites the target end path before calculating, and the other categories ignore the parameter.
- `checkWriteAccess(category)`: Repeat the existing write permission precheck (writing and deleting a tag file) and over 15 seconds.
- `export(category, keys)`: Catalogue class returns archive bytes, JSON Class returns the entry data with the source home path.
- `import(category, payload, items)`:`items` Specify for each key `createOnly` or `overwrite`and `expectedTargetHash`; returns each result.

Landing:

- Skills, MCP, the plugin follows the existing three service channels and expands to the above shape. The old "Listing the far end" method is the target end `list` Replace with the deletion of old bullet windows.
- `list` The result can be classified. `importBlockedReason`: The whole class cannot be imported when this end is targeted, all lines are marked as not synchronized when compared, and no Hash is counted at either end (MCP Remote Usage `~/.agents` compatible configuration).
- Common method name to `listSyncItems`,`getSyncContentHashes`,`checkSyncWriteAccess`,`exportSyncItems`,`importSyncItems` Interface `IDataSyncCategoryService<TPayload>`(`packages/services/src/data-sync/contract.ts`). Share type in `packages/shared/src/remote-sync.ts`.
- The 15-second timeout for writing permission prechecks is achieved in Renderer; Skills classification and pre-screening. `~/.pixcode/skills` and `~/.pixcode/cli`(New Disabled Item to Write) `config.json`).
- Adds a service channel for sub-intellectual bodies, commands, hooks, distinguished by the size, registered at both ends. New Channel Add Remote Workspace RPC Contract, source-settings Service assembly and far-end bookle deployment inspection marker. R3 Compatibility doors require identical versions at both ends, so there is no need for capacity consultation.
  - Channels `user-config-sync` Interface `IUserConfigSyncService`(accessor `userConfigSyncService`). Methodology and `IDataSyncCategoryService` Same. One more for each method. `category` Parameters (%2)`UserConfigSyncCategory`), unknown case is reported directly wrong. The Renderer Fitting Layer binds it to a single classification service.
- marketplace plugin dependent Agent Add / install / update RPC, does not include document-based services and maintains a separate organization logic; The structure logic is also based on the parameters of source / target and does not write the direction of death.
- MCP Imported path parameter renamed `sourceHomeDir`,`sourceWorkspacePath`,`targetWorkspacePath` And avoid any ambiguity in the direction.
- Workspace map: `getSyncContentHashes` and `exportSyncItems` Optional Parameters `workspace`(`DataSyncWorkspaceMapping`:`sourceWorkspacePath` Path to the current project, `targetWorkspacePath` A remote project path. The window only passes it to the source; MCP Calculating the source Hashi to rewrite the workspace and then rewrite the home, and export it to payload and rewrite the target when importing. The parameter is ignored in other classifications. Only home rewrite when a bullet window opens without a map.

### General rules to cover (update)

- Catalogue type entries (skill, inline plugin): Unpressed to the target end of a temporary directory of the same disk The original directory is renamed Backup The new directory name is in place The backup is successfully deleted and the failure is restored.
- File class entries (sub-intelligent bodies, commands): Copy bytes of files as they are, atom replacement. Do not pass the existing form save interface, as it recreates the file and discards the unknown field.
- JSON Class entry (%1)MCP, hook: Reread the target file before writing, only modify the selected entry, other fields remain as they are, and atoms write.
- Enabled state: When new, take the active state of the source and configure it with absolute paths to the target end; Keeps the target end enabled when you update.
- The following objectives are not covered and are not synchronized:
  - The target is a soft chain;
  - Target is located in `~/.agents` Compatible catalogues;
  - The target directory for inline plugins is not remote `~/.pixcode/plugins` Down.
- Other entries at the end of the directory, such as embedded skills, are not covered within the directory of targets for directory categories (skills, inline plugins) `parent/child`, or a plugin registered in another inline plugin directory. The whole directory replacement removes these separate entries or recasts them in the source version. List phase does not pre-mark; This check is done when importing, and then the content Hash check, which failed for reasons that indicate the path of the entries that are included.

### Classification rules

** Skills**

- Source: `~/.pixcode/skills` and `~/.agents/skills`, weight the current rules, and the results are integrated into the remote end `~/.pixcode/skills`.
- Align: a unified skill name (to empty, to lower case). Catalogue name indicates location only; The actual path to the target end is the same name for different directories.
- SKILL.md When no frontmatter name, name takes the last part of the skills directory (e. g. `group/plain` Remove `plain`).(a) The same rules for both scans and target-end imports; Validates the name at import to be consistent with the key and the item fails.
- Skill catalogues cannot be synchronized when they contain a soft chain (existing limitations).
- Enabled state: New item written to target end by source state `config.json` It's... `skills`(Keys targeting end) SKILL.md Path. Write when Source Disable `{ enable: false }`;(a) The source enabled, but the key was removed when the object end of the same path was disabled (open the unset disk); Source enabled and does not write when there are no residues `config.json`. Only new entries that need to be written when writing failed (deleted, failed) will be rolled back.
- Embedded skills (additional skills in the skills inventory, e.g. `parent` and `parent/child`):
  - When only father skills are selected, the child skills files are written along with the father ' s directory (existing behaviour).
  - When the father and the son are checked, the child's skills are written along with the father's skills. `list` For skills. `parentKey`(The same end cataloguing contains its most recent skill). ♪ When the window goes down ♪ `parentKey` The chain finds the top-selected superiors (the middle of the chain not ticked also passes), the same group is placed in the same group, and the superiors are in the front; The group counts batches by bytes at the top of the hierarchy (the parent bytes are already included in the subdirectories).
  - Export: The directory of the selected item is not individually packaged when it is located in the directory of another selected item; Payload still lists all selected items.
  - Imports (services are boundaries and do not depend on the order of the bullet window): they are processed at the source directory level first and then lower. When the lower level is in the upper end of the written (new or updated) stage, the document is written with the superior, where it is the target end path plus the relative path: the target end was "new" when it did not have the skills, and then it was functional as usual; The target end originally had the skills in other directories and the item failed because it was written with superiors, the same name at the other end of the target had the skills and did not cover it. When the superior does not write (failure or conflict), the subordinate is imported independently of the ordinary rules.
  - When parent skills are covered, other skills within the target parent directory still fail (see " General Rules for Overriding (updated) ").
- Resume the list of remote skills and invalidate the draft session (following the current refreshing logic).

**MCP Servers**

- Source: Inner Users. MCP"(`~/.pixcode/cli/config.json` It's... `mcp.servers`; Back for free time `~/.agents/mcp.json`).
- Alignment key: server name, lowercase when comparing, and retention of original case when writing: New to write by source name; Overwrites to follow the existing name of the target end and replaces only the configuration of the server.
- Change the source configuration to the target end path before comparing, and then standardize after excluding the active status JSON(key sorting, excluding) `enabled` And the legacy of history. `enable`). MCP Entries are not signed, are not entered in the bullet window, and are recalculated every time they are loaded.
- Path rewrite: Open from any entrance, do home rewrite. Home rewrite scope remains as it is: rewrite only filesystem type stdio MCP It's... `args`\_Other Organiser MCP The args, env, cwd. Workspace rewrites when you open an entry with a workspace context (Connect Wizard, Header, sidebar item menu). Only home rewrites when opening the settings page. MCP Sets the page entry without workingspace rewrites.
- env, headers as they are, write remote profiles, file privileges 0600. MCP Own token is not synchronized and requires a re-authorization at the far end.
- If it works at the far end, MCP From `~/.agents/mcp.json`(i.e., far away) `.pixcode` There are no servicers in this category, and this group cannot be sent as a whole because it says that "the remote use of ~/.agents compatible configuration will render it invalid".

** Plugin**

- Only handles scope for user plugins. Builtin Plugin Do not list.
- Inline plugins:
  - Source `~/.pixcode/cli/config.json` Medium `plugins.dirs` Registered Directory (services) `pluginSyncService`, see the Unified Sync Service Shape).
  - Alignment Key As `name@inline`(Turn lower case, name take) Plugin Manifest); The directory name only indicates the location. Comparison Plugin Manifest version and directory content. Same as id when double-registering CLI Run as always.
  - Excludes the top layer of the plugin directory when exporting `data/` Neither the signature nor the Hashi are counted; Save target end for overwhelming `data/`, enabled status and options. CLI Run Data Directory `~/.pixcode/cli/plugins/data/<id>` Not in the plugin directory, sync without touching.
  - Single cap of 50MB, by the original byte of the directory (excluding `data/`(i) Calculations; Not exceeding 50MB per batch for export, import or import. Write permission precheck `~/.pixcode/plugins` and `~/.pixcode/cli`.
  - New: Write to Remote `~/.pixcode/plugins/<Source directory name>`, with a short Hash suffix when the catalog is taken; Write again `config.json` It's... `plugins.dirs`, Enable Status ()`plugins.enabledPlugins`) and options `plugins.options`). Write `config.json` Deletes the directory of this writing when it fails, and this item fails.
  - Update: The original directory is changed to the same disk backup, in the backup `data/` Move to a new directory and replace it; Revert when it fails. `config.json` Don't change.
  - Far `plugins.dirs` The plugin with the same name is not remote `~/.pixcode/plugins` Below (e. g. checkout under development) cannot be updated for writing that "The remote same name plugin is in ~/. pixcode/plugins A directory other than that (e.g. checkout under development) cannot be updated."
  - Options for creating a new synchronous security subset only: configured, non-sensitive, non-path class(s)`file` / `directory`), the type matches the value of a remote schema. Press the machine before the source export `userConfig` Sift once (Sensitivity does not leave the machine) and the target end is pre-written by pressing the newly written manifest one more time, merged with the existing id options at the remote end.
  - Plug-in for re-opened items on this device: skills, slash companies, MCP, and reissue the plugin management notice.
- marketplace plugin:
  - Data source: Plugin management services are called on at each end (Plugin management services)`pluginManagementService` Both ends. source-settings ♪ In the service pool ♪ `getPluginsOverview` / `listPlugins` parameters `configScope: "user"`,`workspacePath` Home for this host()`systemService.info().homedir`) without workspace education. As well as setting the page remote workspacePath) The caliber is the same and the item is not needed when opening from the settings page.
  - Candidature: Overview `installedPlugins` Plugin for the middle scope as user; `listPlugins` of which source is `official` Plugin (Builtin) Plugin and the official resource package) not listed.
  - Alignment Key As `name@marketplace`(Turn in lower case, `pluginId` Retain case; Only compares overview versions on both ends, not counting Hash. Version string is the same, i.e. "Synced".
  - New: Follow existing processes. (a) Prepare the source when the plugin is not available at the target end of the computer: web source (github / git / url) at a remote end add; The source of the local directory category (file /directory / settings) of Personal Source first image the marketplace list and the source mirror of the current marketplace plugin installed to a remote end, then mirror the mirror path; Official marktplace both ends default exists, no add. Then install it at a remote end. `installPlugin`, scope user), set enabled status, sync security options (same rules as inline plugins, combined with id options as they already exist at the remote end).
  - Update: Only the latest version of the remote source (the version of the plugin in the remote datalog) can be ticked if it is the same as this version, otherwise it cannot be synchronized, because it says "the latest version of the remote source is not consistent with this machine". Update `installPlugin` Reinstall from remote catalog (and Agent , keep remote enablers and options; When it is complete, restore the remote previously enabled status and then check the remote version, which fails if it is inconsistent with this machine (where it is also active, it is not enabled by default for re-installation).
  - Show yellow "discrepancies" when farer and newer, and not tickable, because RPC The specified version or downgrade is not supported.
  - Orphaned Installed Plugin(The source of this machine has been deleted and there is no marketplace in the overview) cannot be synchronized for the reason that the "source has been deleted".
  - The local directory source mirror does not support cross-marketplace dependency: list by source `pluginSyncService.inspectMarketplaceSourceMirror` Check to rely on closed packages, with plugins that cross marktplace cannot synchronize and explain the reasons. Other source types (e.g. npm) cannot be synchronized for the reason that "source types do not support synchronization".
  - This line shows "stop" and reuses during the remote add / install `cancelPluginOperation`. Stopped only for that line: the item immediately ended and was recorded as a failure (showing " stopped"), while the rest continued; The operation already initiated at the remote end may still be completed.
  - Write permission prechecks are the same as inline plugins (`~/.pixcode/plugins` and `~/.pixcode/cli`); Every single success or failure.
- Plugin site: Each plugin (inline and marktplace) reports one after the target-end import `plugin_lifecycle`(action with trigger) `sync`), the result is mapd by target-end import results as a result of access / safety / cancelled (" stopped ")/ noop, time-consuming; Inline plugins are imported on a batch basis and are time-consuming for the batch. See you at the contract. [Plugin life cycle operational sites](../monitoring/plugin-lifecycle-telemetry.md).

** Sub-Intelligence**

- The source and the target are analyzed by their own stored root directory, which may vary from one end to the other.
- Align key: name to lowercase. Synchronize the original document bytes; Hash calculates after making the markdown migration at this end.
- Read-only user-gents root base level `.md` / `.markdown` (a) The file (in line with the range found at the time of operation); Take the first in the path sort when more than one file resolves the same key at the same end. One document, Hashi, is cheap. `list` Go straight back. `contentHash`.
- Writes the filename of the source to the target root when new; Failed when the path has been occupied (e. g. another file by name). Updates with the directory temporary file + name, replaces the actual file with the name of the target end, and retains its file name and permission slot.
- Disable exists `<storage root>/v2/agents-state.json` It's... `disabledAgentIds`, keys `user:user:<name lower case>`, path conversion is not required. New entry only writes a status file if the source state is not consistent with the target ' s current state: the source is disabled and the source is enabled to delete the ID (e.g. left by previously deleted sub-intelligence). Deletes this newly created file and labels it as a failure when writing to a failure (e.g., state file is corrupted). When the status file is corrupted, read it on a fully enabled basis, so the new entry enabled by the source does not write the status file and is created as usual.
- Disables by using the general rules of active status.
- Model coverage of built-in smarts (2026-11-02 increase, vote) [20](../issues/data-sync/20-builtin-subagent-model-overrides.md)\_Other Organiser `builtInModelSelectionOverrides`, in this category and in the same list as the user sub-intelligence, without grouping. Model overwrite of plugin smarts ()`pluginAgentModelSelectionOverrides`) belongs to the current state, not synchronized.
  - Each enclosed built-in smart body counts as one item. The built-in smart body that is not overwritten (inheritance default) is not an entry, so this machine does not list the line when inheriting the default, and the remote cover remains the same (pushing never removes the unique entry from the far end). To restore the default to the remote, select this device from the Spope menu on the settings page to change it.
  - Alignment is the status ID of the built-in smart body. `built-in:built-in:<name lower case>`, with `createAgentStateId` Same) with name `general-purpose` / `Explore`. Key with prefixes, which are not the same as the key of the user's sub-intelligence.
  - The content of Hashi has been standardized. Model Selection(`providerId`,`modelId` I don't know what I'm talking about. `list` Go straight back. Each individual check at the time of reading is the same as the settings page, running-time reading rules; When the status file is missing or damaged, it is processed without covering.
  - Line status follows the general rule: only "send" is covered on this machine, "sync" on both ends and "discrepare" on both ends.
  - Description row display "Inlined. Model" `<modelId>` • Logic slots `<gear>` The last half was omitted when there was no slot. The Difference line below the description shows the current model at the remote end. `<modelId>` • Logic slots `<gear>`". Show Only `modelId`: Far source-settings No model directory, no model display names and Provider Name.
  - Import: Move and reread the target-state file and then cross-check. `createOnly` The target end is now covered, `overwrite` ♪ Time targets Hash ♪ `expectedTargetHash` Inconsistencies, all return. `conflict`. Write Only `builtInModelSelectionOverrides` , the other fields remain as they are, and the atoms are written. No items are checked (e.g., all conflicts) without a document. If the status file is corrupted, these items fail and are not written.
  - Do not check if there's a match at the remote end Provider, model and reasoning slots, and the user sub-intelligence frontmatter `model` Same. Call this built-in smart report when it's out of reach. `provider-not-found` or `reasoning-level-missing`, do not retreat to the parent session model. Provider By Provisioning itself.
  - The time of entry into force is the same as that of the user's sub-intelligence: the remote Host listening status file, the next parent rotation is effective, and the same is true for the previously existing task.
- Post-push, and after setting the page to change the remote "user" sub-intelligence, refresh the sub-intelligence on the device that has opened the item slash (/) proposal: by each registered item. Items for which services are not available skip and do not retreat. Reason: It is recommended that the cache be divided by the client of the project, pushed and used by the remote "user" source-settings The service does not refresh these caches.
- Dependence on hints: sub-intelligence references MCP , or if the skills exist in this machine's category list and do not exist in the target list, indicate in the row that "the remote is missing" MCP This post is part of our special coverage Global Voices 2011. Just hint, don't stop the push. Reliance information from the same bullet window MCP and a list of the two ends of the skills classification.
  - In-house skills, skills provided by plugins / MCP Not in the user-level list, no hint (this bullet window is not able to push them).
  - Dependency from frontmatter `mcpServers` and `skills`, only run-time string names are recognized; `mcpServers` The object form is an inline configuration and does not depend on it. Sub-Intellectual Body `list` Belt `dependencies`.
  - Match the alignment rules by two categories (trim later lowercase), no new RPC. The type of dependency is not judged when the current or target-end list of a category is not loaded or loaded.
  - Multiple missing items merged into one line, e.g., "Demote Missing" MCP: a, b; Long-range lack of skills: c, used `warning-surface-foreground` Text colour appears below the description. Line status and default ticks remain unchanged.
  - MCP or the skills are pushed to reload the classification, to suggest that it is recalculated on the latest target-end list and that it automatically disappears when relying on the push.

** Command**

- Source: `~/.pixcode/commands` and `~/.agents/commands` Merge, reverse scan. Merge rules and CLI Run-time consistency: When two directories have commands with the same name, `.pixcode` Priority.
- Target: Results are integrated into the remote end `~/.pixcode/commands`. The target-end list also merges two directories according to the same rule.
- Key: Remove `.md` , e.g. `/git/commit`. Key to lowercase (%1)CLI Runs with the lowercase command name to be weighed) and displays the name to keep the case. Synchronizes bytes of the original document.
- Scan Skip `.` opening entry, not entering the soft chain directory; One document, Hashi, is cheap. `list` Go straight back. `contentHash`.
- Write to the target on a new one relative to the source path `~/.pixcode/commands`, the sub-director structure remains unchanged; The path failed when it was occupied. Updates with the directory temporary file + name, replaces the actual file that corresponds to the key end of the target, and retains its file name and permission level.
- Remotely Same Command is located in `~/.agents/commands` , mark it as not synchronized by the common rule of the overwritten (`compat-directory`); The same cannot be synchronized when the remote same name command is a soft chain. `target-symlink`). Only this item is affected, and this classification is not completely disabled.
- Enables overwritten keys to be absolute file paths (`config.json` It's... `command`, converts it to the target end path and takes it to the source state when it is new; Writing failed (e. g.) `config.json` Delete this newly created file and mark it as a failure. Keeps the target end state on the update.
- Move to refresh the opened item on this device with slash commands (sync commands followed by plugins).

**A hook**

- Synchronization only `~/.pixcode/cli/config.json` Medium `hooks`.`~/.agents/settings.json`,`~/.claude/settings.json` . Read-only sources are not listed.
- Each hook is defined as one item. Alignment key is the "incident + matcher + type + command" with args, command type plus shell. Change orders is a new one.
- The rest of the fields (overtime, async, status file, televised fields) are involved in Hashi, and the difference shows "different content."
- For each article defined `enabled` Handled by the general rules of active status: not participating in Hashi, poor `enabled` The two definitions are "synced". Bring the source when you're new. `enabled`, replace the rest of the field with the source, and keep the target end `enabled`.
- Only merge to write `events[event]` , other hooks and other configurations remain as they are. Read strictly and read again before writing `config.json`, atom replacement; Document corrupted or damaged `hooks` The whole batch fails when the structure is not valid, not written. Save interface without setting a page (it will be rebuilt as a whole) `events`).
- Alignment is the regularization of the above-mentioned fields at the service level; `list` returns the content of Hashi directly, without signature.
- Do not synchronize the working area trust records.
- The preheating session (same as the setting page saving hook) on the device is invalidated by pushing the preheating session: the session reads the hook only when creating, and the new task page that is opened before pushing is recreated before the preheating session. The hook set page is reloaded every time it enters. No additional refreshing is required.
- Root `enabled`: The target is only opened when the source is open, and the target is never changed from open to closed.
- Shows the full command in the line description. The draft does not show warning boxes and this specification is not shown.

** Model provider (read-only)**

- Follow R3 § 8.2 Route A: This is Provider Configures the only editor, Provisioning auto-packaged down. This classification does not provide a tick, nor does it participate in "pushing the whole".
- The list shows the provider in the machine Personal Layer: name, endpoint, model. Data Sync pages do not appear API Key Explicit: The front end is shown with a mask, without adding a mask view to the host side.
- Provisioning is performed only when the device has a light. lane is registered on this machine when opening the item on the device; This function does not add a non-item-free downlink.
- When the device has a light, a description of the top of the classification shows the time and result of the latest production. Results from Main 's Provisioning Concorder, which maintains the latest results in the light of the light memory and presses sourceServerId Host; No new permanence.
- When the device is not lane, the top of the classification shows "AutoSync after opening the item on the device" and does not show the results and does not provide a retry.
- The device has a light and last failed to show the reason for the failure and the "try again" button. Retry the existing reuse co-ordinates single-flight lane does not add a second synchronous link to synchronise with tails. This is the only exception to R3 "Synthetic access without user-activated configuration": it only occurs when it fails.
- The description should read: "The model configuration is based on the machine and is automatically synchronized to the remote end after storage; API Key and login status synchronized with configuration."The "unsynchronous OAuth Token" in the draft is not consistent with the status quo: the remote end is unable to complete the browser login itself, relying on the lower login.
- Check boxes for this line are not available in the overview. When the last failed, the "discrepancies" column showed "sync failure". Other cases show "AutoSync". The number of machines in this line is the number of providers listed, and the number at the remote end is shown as "-".
- Achieved: Host Service `IProviderProvisioningStatusService`♪ Channels ♪ `provider-provisioning-status`)) `getStatus({ sourceServerId, waitForIdle? })` and `retry({ sourceServerId })`, by Post Main `provider-provisioning-lane-request` / `-result` Message reading and writing coordination (R3 § 8.3.6). It only registers with the desktop owner in the same state as the device. It does not enter a remote workspace RPC Contract, source-settings Service collections and white list of mobile phones. Back `{ lane: "none" }` or `{ lane: "present", running, lastResult?: { at, outcome, errorCode? } }`.
- Read it once when it is open; Under implementation `waitForIdle` When this implementation is completed, Retry to wait for the results of the intergenerational implementation of this advance to be returned. When the first synchronisation is being tried again, the first synchronisation (with the release of the barrier or not) will be completed as soon as the first failure is under way, then the first synchronisation (with the release of the barrier or not) will be tried again on the same lane and the result will be returned. The reason for the failure is the localised script by a fixed stage code.

### Synchronization of device list with device state

- On the first page, a "clear list" layout is used: on the right side of the title is a low-emphasis "migration data" entry, and the next line is "Sync this machine is configured to a remote end.". The post-description information button can open the Synchronization Rules float by clicking on a keyboard, with " only new or updated, leaving a remote unique content ".".
- Device rows retain their original order, divided into three columns: the name and address of the device, the state of connection and the simultaneous recording, and the operation. A narrow window places the name and address in the first line and the status and operation in the second line. The address allows a line break and the status is no longer adjoined at the end of the address.
- Connect status and sync results are shown separately: the online device always shows green "connected" and below it shows the existing sync time, not yet synchronized or red "failed last sync". Connection status cannot be used to indicate that the configuration is synchronized.
- Connection uses outline buttons and plug-in icons; Sync Configuration uses the Primary button and upload icons. Use disabled outline buttons and rotate load icons for connections; Synchronising failed to keep the "Retry"outline button, using the retry mark.
- Source of equipment: In-house Source Server management snapshots, including equipment records, Connexion Profile and connection status. Do not add the actual source of the device.
- Filter: Show only `installState` It is for a device that has been installed and at least one that has not been decommissioned. dev-only The Server Company does not show.
- The transfer method and the target address are taken from Contact Profile. When a device is multiple, follow `getRemoteDevicePresentationInput` the selection rules.
- Status map:

| Device Status                                                                                                   | Connect Status                        | Synchronise Records    | button                                        |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ---------------------- | --------------------------------------------- |
| Online, last sync successful                                                                                    | Green Point Connected                 | "{time} Synchronized"  | Sync Configuration                            |
| Online, never synchronized                                                                                      | Green Point Connected                 | Not synced yet         | Sync Configuration                            |
| Online, last sync failed or partially failed                                                                    | Green Point Connected                 | Last sync failed (red) | Retry (outline style), open the bullet window |
| Connecting                                                                                                      | Progress status point "Contiguous..." | Do Not Show            | Connecting... not.                            |
| Offline, connection failed or pending (to be installed / upgraded / pending identification / missing documents) | Grey Point "Unconnected"              | Do Not Show            | Connection                                    |

The display adjustment on the first page does not change the connection, sync, or move process, does not add a new connection status or automatically push:

```text
Connection → Original Connection Wizard → Manage Snapshot Updates → Return to the Data Synchronization Page
                                              ↓ The user clicks "Synchronize Configuration"
                                      Original synchronization pop-up window → Select content → User push
                                                                      ↓
                                                     Device synchronization status service → synchronization record
```

- Connect opens an existing connection wizard, executes a device level connection, and does not open any items. Installations, upgrades, identification and documented input are processed by the Connect Wizard.
- Connect Wizard `returnTarget` Add `data-sync`. Enter it when you open the DataSync page and return to the DataSync page when the connection is successful.
  - "Connect" by `getRemoteDevicePresentationInput` The selected Profile opens the wizard in device management mode (`completion: "device-management"`,`preferredProfileId`). After success Root returns the settings tab at startup, without jumping the Remote Device page; Returns the target only if the data sync page is still mounted and the result of the delay or cancellation after the page is unmounted is discarded and the page is not changed.
- The connection status of the equipment line is taken only from the management snapshot. Page does not save connection status.
- Device Synchronization: Host Add a small status file, press sourceServerId Records `lastSyncAt` and `lastResult`(`success` / `partial` / `failed`). Writing is the only data source for the equipment line status at the end of each push (single classification or all of them). Do Not Write `setting.json`, do not modify the source device's recording of schema, and do not synchronize to a remote end.
- Status file is as `<appConfigDir>/data-sync-state.json`(Default `~/.pixcode/v2/data-sync-state.json` It's a service. `IDeviceSyncStateService`♪ Channels ♪ `device-sync-state`) Only register with Host, not with remote workspace RPC Contract, source-settings Service collections and white list of mobile phones.
- (b) Only once after all of the push; Results aggregated by entry: no failed result `success`, all failed by `failed`, the rest is `partial`. Dropping the device failed to write.
- The empty "Connect remote device" button opens the existing connection wizard and completes the connection in a device management mode. `returnTarget` Same thing. `data-sync`.

### Old entrance.

- Retain 6 entrances:
  1. One-key sync down to connect the wizard;
  2. More menus for Header;
  3. Synchronization button for skill setting pages;
  4. MCP Sets the sync button for the page;
  5. Plugin sets the sync button for the page;
  6. Sidebar remote item menus.
- (a) The entry point should be changed to open the data synchronised bullet window and bring in the device and the initial classification; There is a workspace entry to the context and also a workspace map.
  - Connector Wizard: newly connected equipment; When a directory is selected and the project path of the machine is available, it is shown as "the selected directory of the project path of the machine". Unselected directories open as well, only home rewrite.
  - Header: The device in which the current workspace is located; When tab has its own project path, the map is "The current workspace path of the machine project".
  - Sidebar remote-end project menu: the equipment in which the project is located; This window contains the project's tab and maps the project's path to the root directory of the project. The item is not required to open a session.
  - Skills, MCP, Plugin Settings Page: Current Target Device, no map.
- Show conditions for connection to three entrances of the Wizard, Header, sidebar item menu SSH, WSL Docker's three remote tabs.
- Access from the workspace analysis of tab sourceServerId. Old format remote tab unresolved sourceServerId , does not show the entrance. Direct URL Server does not belong to the Source management domain, and does not show the entry.
- Access is available only when the device is online: the online judgement is consistent with the data sync page and is taken from the management snapshot (the menu item and button are disabled when the device is offline and the sidebar only lists the sync items for the online host). Shows no connection to the entry; When you open the window, you pass the device. source-settings Attachment reads and writes.
- Only if you can apply. source-settings A platform (desktop) display entrance for attachment; Web and cell phones are far away from showing.
- The bullet windows open at the entrance are the same as the data sync pages and write to the device at the end of each push. After writing, the skills that were mounted, MCP, the plugin sets a page to refresh the list of pages, regardless of the entry from which the bullet window is opened.
- Remove old skills, MCP, three synchronized bullet windows and their specific assistive logic. Reusable parts (write pre-checks, refresh logic, marktplace layout) are moved to new bullet windows and suitable layers.
- Post-push MCP Refresh Only Reload Global MCP The current item to which you are pointing does not switch to the current item (the complete refreshing chain of the plugin is also adhered to). Reason: MCP Store is a single global example where each open item call to this device cuts it to the last item.
- Sets the conditions for displaying the three sync buttons in the page to read: The Spope menu selects the "user" of an online remote device.

### Spope Menu Group by Device

- Menu structure follows the draft:
  - The portals for "user" and "project" are under the heading "this machine".
  - Each on-line remote device is named under the heading of the device and below is the "user" and "project" entry for the device;
  - The Project portal opens the sub-menu of the device and lists all items of the device; First floor unpaved projects, length related only to number of equipment ([Number 19.](../issues/data-sync/19-scope-menu-project-submenu.md)(b) Reason: the equipment will have to roll long distances before it can be seen;
  - On the right side of the "Project" entrance, the number of items is shown. When an item of the device is selected, it is changed to show the project name and cross-reference;
  - Submenu items more than eight times display a search box at the top, filtering by project name and path; The item with the same name in the same device displays the top directory name on the right and the suspension shows the full path;
  - The equipment is separated by a separation line and the offline equipment is not listed;
  - This post is part of our special coverage Syria Protests 2011.
  - Desktop, Web, and mobile phones use the same structure and do not change components by breakpoint.
- Data source: Configure directory table of contents (list all items and their online status by Host), by hostId Grouping; The name of the device is taken from the record of the source source equipment.
- The "user" of the remote device passed through the device. source-settings Attachment reading and writing, without opening items; The remote-end project follows the existing configuration of dedicated services.
- Default to select the "User" of the device in which the current workspace is located: Local tab is the "Pilot user" and remote tab is the "Pilot user".
- The trigger displays "Equipment user" or "Equipment item" and the name of the device is in front. This machine also carries the name of the device, e.g. "The machine user".
- All configuration settings for use of shared Spope menus: plugins, MCP, skill, sub-intellectual body, command, hook. The special rules of the sub-intelligence page User fixer are cancelled.
- The memory viewing page remains unchanged during this period: the memory catalogue of the machine is still only read and is not grouped by device.
- Once the selected target device is offline, both the reading and writing of the page fail and prompt (see box). fail-closed Don't back off the plane.
- Acquire (modules) `packages/ui/src/settings-scope/` See what's going on. `CONTRACT.md`):
  - Scope key:`"user"` It's a "user" of the site. `source-user:<sourceServerId>` For remote device "user", the rest is item key.
  - The online judgement is consistent with the data sync page and is taken only from the management snapshot. When the device is offline, even the old attachment is not used in the registration form; Page displays only the offline hint and does not show the old list. Show "connecting" when the directory is not ready.
  - Remote "User" with home of the device `systemService.info().homedir`(i) Paths as interface anchors; The current "user" uses one of its own items as anchor, and when it does not have one, home. Late home results belong only to the generation that initiated the request.
  - Spope selects a group of bindings: equipment access, anchor path, workspace information and the service of the target. MCP, commands, etc., are used only in this group for single cases of reading, requesting key in transit, late determination and writing, and do not extrapolate path, service or service from the current tab. Distinguished from two "user" remote ends of home. It's our target. MCP Still following the path of the machine platform and keeping the old common MCP (b) Migration; Remote targets do not read and write when they are not bound and do not return to their stations.
  - The Spope menu in the edit form lists only the " User " and " Item " submenu of the current device on the current page. The structure is the same as the page menu and the device cannot be changed in the form.
  - The form belongs to the device that opened it. (a) The form is hidden but kept while the device is offline or connected; Following the restoration of the same equipment, the form was re-showed and the equipment was still saved and written back. Closes the form when you cut the list page to another device and does not bring it to the new device. Toggle between the "user " and the item within the same device without closing the form.
  - When the user selects the item to close or disconnect, back to the "user" of the same device and hint; Press the device when offline fail-closed Deal.
  - Plugin shop entrance ("Browsing" "Add") is active for the current workspace host, so it is shown only when the "user" of the current workspace device is selected.
  - Web and cell phones can't apply. source-settings Attachment: the remote device lists only items and there is no "user"; Select the current remote item by default under remote tab.

### Migration entrance

- The DataSync page title has only a low-emphasis Migration Data button on the right. "Export Local / Import Locally" is not done during this period because the draft does not define a file format.
- The Migration Data opens the existing Migration Wizard and goes straight to the first step of the Session.
- Deletes the welcome page for the Onboarding entry and migration wizard that sets the sidebar.
- All portals that open the migration wizard go directly to the first step of "sessions": the Data Synchronization page 's Migration Data' button, and the opening after the transportable content is automatically detected at the first start.
- The button at the bottom left of the first step is "Close" and click off the bullet window.
- The migration can also be completed when the project is not opened (data sync pages do not require the project; Set the page at this time to show separately that the migration wizard is also mounted: the import target is the skills of the user directory, MCP, the order is imported as usual; The item that is required (the import target or source is the item) is not imported and is counted as a failure. The completion page states that "N items need to be imported into the item. Please open the item before moving them". Do not skip silently and show finished.
- The "open guide" of the "general" page remains as it is, and it still opens up career guidance. The career guidance process, which was initiated for the first time, remains unchanged.

### Write Security Reinforcement

- Write `~/.pixcode/cli/config.json` Unique reuse of written parties `updateJsonObjectFile`: Errors reported in case of document damage, not written; Reread before writing, change only your field and replace atoms. Reason: If you fail to read as an empty object, write back, you will flush the entire document.
- Writing by:
  - Orders, hooks, skill setting services;
  - Migration import (%1)`packages/services/src/settings-sync/settingsSyncService.ts`, Write MCP and `plugins.dirs`). The import failed when the file was corrupted, and the result of the migration follows the existing failure display. The plugin directory is deleted when it is already in place, so that you can try again after you have your configuration fixed.
  - Main Process MCP Set Page(s)`packages/desktop/src/main/mcpUserDirectory/index.ts`: Add / Modify / Delete, Enable Switches, History Overwrite Cleanup, History `enable` Relocation. (a) When the file is damaged or the root node is not an object, the writing is refused and the bytes remain unchanged; Write permission 0600. Enables switches and historical overwhelming without writing a file when there is no corresponding server or overwhelm.
  - MCP Data Sync Import (%1)`packages/services/src/data-sync/mcpDataSync.ts`). Failed to mark all items in this instalment when the file is corrupted.
- Do not add a cross-process lock. `config.json` The multiple writers each do "Reread before writing + Change only their own fields + Replace atoms".
- Known restrictions: This only prevents semi-stop files and "damaged objects " and does not prevent simultaneous writings from covering each other. There is no lock between reading and replacement, and when both writing parties perform simultaneously, the subsequent replacement party will overwhelm the field just written by the previous party (e.g. a skill switch or MCP Synchronising "%s"The same applies to simultaneous calls within the same process. Writer distributed in the main desktop process (MCP Set pages, Host (commands, hooks, skills, migration import, data synchronized import) and CLI Self(s)`apps/pixcode-cli/packages/adapters/src/config/file-config.adapter.ts`) So only `updateJsonObjectFile` The inner lock cannot overwhelm all writing parties. Root needs App with CLI Share one. `config.json` Lock protocol, build another issue. Each window written is of a millisecond level and requires almost simultaneous execution by two writing parties to trigger it. This contest exists before this function, and the additional data synchronised import writer for this function increases the trigger slightly.

### Cell phone border with Web

- The end of the cell phone is not synchronized UI; Not enough to hide on the UI floor. Import method is in RPC Layers are still accessible. The white list is here. `packages/desktop/src/host/windowHostAttachmentRpcPolicy.ts`.
- Cell phone remote control from Attachment RPC White List removes skills, plugin sync channels. The new HotSync channel does not add a white list of cell phones. Mobile phones are called using the existing time-out error of the undiscovered route and do not change the overall mechanism.
- MCP Synchronization channels are kept on the white list of mobile phones, but are released according to method. Reason: Cell phones are mixed up in this tunnel. MCP Sets the configuration that the page is using. The cell phone's only free. `loadMcpFromUserDirectory`,`saveMcpToUserDirectory`,`listWorkspaceMcpServerStatuses`. Other methods (including subsequent additions) return `feature_disabled` Error.
- Desktop `desktop-continuous` Attachment can call all three channels.
- No change. `desktop-continuous` and `web-remote-replayable` The stream, snapshot, queue and identity borders.

### Visual, thematic, international, multi-platform

- Visual token, spacing, circular angles, label colours to follow the draft and `DESIGN.md`;"Update" label with blue `bg-progress-surface text-progress-surface-foreground`: for the designer `blue-500/15` + `dark:` Reliance on system dark media queries and switch to apply themes without following; Four sets of themes guarantee a contrast of 4.5:1.
- The new file is available in both Chinese and English, and key names follow the draft. `remoteSync.*` Namespace; The script will not be moved to the Monk only file.
- Path rewrite and enable the conversion of the overlay key by target path style (POSIX / Windows) handle.

## Testing Decisions

A good test only validates external behaviour: what the target ends eventually write, what is retained, what the user sees, what can be done. Do not assert an internal function calling order or private status.

### Seam 1: Service pair (Major Seam)

- Create two examples of the same HotSync service, each pointing to two temporarys HOME On the other hand, it is not possible to use the word "intellectual" or "extremely". Quick, open the door. contentHashes → export → checkWriteAccess Import, confirm the target. HOME on the file and configuration. I'm not going through. RPC.
- Coverage:
  - Alignment of the categories with the five comparison results;
  - (b) Version comparison;
  - (b) Light pre-checking of signatures;
  - Overstretching, soft chains, compatible catalogues, unsynchronized judgements of external catalogues;
  - If the target directory that is covered by the directory fails to embed other entries at the target end, the embedded entries remain as they are;
  - Parental skills are the same: both import sequences are written in two; (a) The sub-skills fails and is not covered when it already exists at the other end of the target; (b) Independent importation by superiors when they do not write; `parentKey` (b) To acquire the most recent skills at the supervisory level;
  - The skills embedded without frontmatter name are aligned to the last paragraph of the directory;
  - createOnly With overwrite;
  - Atom replacement and failure reduction;
  - `expectedTargetHash` Conflict;
  - (a) Enable universal rules of status;
  - MCP Path rewriting, and POSIX / Windows Two Target Paths;
  - MCP home rewrite only for filesystem type stdio MCP It's... `args`;
  - The hook merges by field, root `enabled` It's open only;
  - bytes of the document to be kept in the original form of the command and sub-intelligence body;
  - Command Source Merge `.pixcode` and `.agents` Two directories on the same name `.pixcode` Priority; Remotely Same Entries `.agents` cannot be synchronized;
  - `config.json` The writing was refused when the damage occurred.
- Precedents: available skills, MCP, single measurement of the plugin sync service (Temporary Directory + Real File System).

### Seam 2: Data Synchronization Blast Window

- Rendering equipment lists and bullet windows, injected into two sets of false services (this machine/ far end), asserting that:
  - Five states and buttons for the device line, and the pending device is shown as "unconnected + connection";
  - Device filter: Not installed, Profile All retired, dev-only The equipment of the direct company is not shown;
  - Connect to `returnTarget: 'data-sync'` Open a connection wizard;
  - (a) The number of overviews, the text of discrepancies and the sorting of triads;
  - Line status labels, sorting and default ticking;
  - (a) The parent ' s skills are accompanied by approvals and the superior ' s (including the middle is not ticked);
  - The yellow "discrepancies" can be manually ticked.
  - Could not close temporary folder:%s
  - This is the condition for the "update" of the marketplace plugin.
  - (b) Sending only selected classifications and not model providers;
  - Partially failed displays are synchronized with device writing;
  - (b) When the rearmament is never returned, the normal end of the transfer and writing of the equipment in a synchronized state will be followed by the next roll-back; (b) The multiple categories are updated individually in the order in which they are carried out, without prejudice to subsequent updates;
  - (b) The ban on closing in the push is not fully lifted; The blacktplace plugin line can be "stopped".
  - Disables the operation after the device has been offline and discards the delayed result;
  - The session and memory classification hides, the segment controls hide;
  - The model provider will read only. API Key mask display; There is light and retry if it fails; If you do not have a light, show "sync automatically after opening the item on the device" and do not try again.
  - The old entrance is shown in Docker remote tab; A remote tab in the old format does not show the entrance;
  - It's all in Chinese.
- Precedents: available skills, plugins, MCP Synchronizes the UI single detector of the bullet window.

### Seam 3: Desktop E2E

- Target: On the developers ' own machines, the data are synchronized with real Linux remote packages and real Linux containers. Without relying on a dedicated Linux server, VPN or a true account number; Only a group of examples of "dispatch content for remote sessions" needs a model to be replayed (see the last item of the coverage below). The developer could be macOS Or Linux; Current main developers are Apple Silicon Mac, Docker packagings linux/arm64.
- Operational steps:
  1. **Playing Linux remote package**: `PIXCODE_ENV=test pnpm prepare:remote-assets:linux`, only build `linux-x64` and `linux-arm64`, write to the current version mock-cdn Publishs the directory. It has to be used. `test`, with E2E Desktop-end `PIXCODE_ENV=test` Unanimously:`PIXCODE_ENV` Compile a remote servicer at construction, with different back-ends, remotes when the two ends are inconsistent E2E Test hooks are also closed.
  2. ** New Linux container simulation remote machine**: reuse of existing remoteharness SSH Target mirror (sshd +) `dev` User), Port bound only `127.0.0.1`, each time you run a new one and set a random password.
  3. **E2E Physical verification on containers**: Electron operates locally at the developers, via `PIXCODE_E2E_SSH_*` Contract for environmental variables SSH Connecting containers; Install the Linux package of the corresponding structure in the container on the first connection, at a real remote end pixcode-server (b) Expulsion; Far-end assertion to read containers with docker exec `~/.pixcode`.
- This is it. E2E A Linux package is only needed, does not trigger a platform-wide remote resource build, nor is it wrong to use a development package.

```text
Development machine (native machine)
 ├─ ① PIXCODE_ENV=test pnpm prepare:remote-assets:linux ──▶ mock-cdn/releases/<version>/（linux-x64, linux-arm64）
 ├─ ② docker: Create a new Linux container (sshd + dev user, 127.0.0.1:<port>)
 └─ ③ wdio + Electron (PIXCODE_ENV=test)
        ├─ SSH ──▶ Container: Install Linux package → Start remote pixcode-server → Data synchronization push
        └─ Assertion ── docker exec ──▶ In the container /home/dev/.pixcode
```

- Coverage:
  - Set up data sync device push skills, MCP Plugin, sub-intellectual body, command, hook, in packaging `~/.pixcode` (a) To assert what is actually written;
  - The existing content in the remote field is not covered by default and will only be overridden by manually ticking;
  - (b) Parental and child skills are being pushed to the distance and both skills are being written;
  - 6 New bullet windows were opened at the old entrances and the correct equipment and classification was located;
  - The "connection" process for offline devices: the device is returned offline by runner and returned to the DataSync page when the connection is completed in the connection wizard;
  - Model providers fail and try again: first open the item on the device and then use docker exec to make the target directory in the container read-only and make it fail;
  - When the Spope menu selects the "user" of the remote device, edit to write to the remote;
  - When the remote "user" sub-intelligence edit form opens, the device is offline and then cut to "this user": no old form is shown and this machine is not written;
  - After pushing the sub-intelligence, enter / see the new sub-intelligence in an open remote item;
  - The Migration Data button goes straight into the first step of the wizard.
  - Import user-level skills from Migration Data when not opening items, completion page displays imported, file written to the machine `~/.pixcode/skills`.
  - Whether or not to actually use the delivery content for the post-extend remote session (see also below). DSYNC-17: Model request SSH Reverse tunnel back to playback (with WPL-011 Same) with model requests to judge the remote end Agent What do you see? Call again. MCP Tools, `Skill`,`Agent`, check the results of the tool; The hooks write tag files at a remote end. There are three timing logs: pre-plug-in table, pre-plug-on new task page, and post-plug-in new task page. Sub-intelligent bodies are asserted to be available at all three times and actually call in already available tab `Agent`; A new task page opened by the hook alone prior to the delivery was sent, asserting that the first message of the page had been implemented.
- Press E2E Workstream file register case ID, synchronizes the case directory with the overwhelm matrix. Submit first as pending, correct by process.
- Precedent: Plugin Remote Visible Synchronization Example WPL-011, SSH P0 with example, and remote naturals target mirrors and environmental variables injected.

### Host Monometric

- Cellular remote control attachment does not have access to skills, plug-in synchronous channels; MCP Channels can only call three configurations. Synchronize returns `feature_disabled`. Desktop attachment is all available. Precedent: Existing attachment RPC White List Test.
- New Synchronization Channel Adds Remote Workspace RPC Contracts and source-settings Service collection. Precedents: existing RPC Contract validation test.
- The Provisioning Concordator returns the last result by device and retrys with the same strip; The device does not have a lane return "no lane" and cannot be retried. Precedents: Existing co-ordinaters are individually measured.
- Migration import writing `config.json` when the file is damaged, the writing is refused, and the other fields are kept as they are. Precedents: existing settings-sync Service singles.

## Out of Scope

- Pull the direction (at the far end of this machine) and the "Push to the far end" sub-control.
- Session Synchronization: New CLI Export/ import protocols, and handle ID remaps, absolute paths, attachments, checkpoints and sub-meetings, as otherwise designed.
- Memory Synchronization: The key algorithms for the two-end memory catalogues are different and need to be addressed first and designed separately.
- Export Local / Import Locally: The draft does not define a file format.
- Project level configuration synchronized.
- Builtin Plugin, marktplace cache, plugin `data/`, sensitive or path class plugins, options, MCP OAuth token, Bot-supported sync.
- Model providers are manually synchronized with remote editing (maintaining route A).
- Other than the draft Agent Runs a switch that is not a data sync. Memory Switches By[Set working area memory by device](memory-settings.md)(a) Independent configuration; `toolSearchMode` Summarized `~/.pixcode/AGENTS.md` And build another issue.
- Timed tasks, idle tasks, highspeed questions in remote scenes, create another issue.
- Sync baseline, old and new judgements based on mtime, automatic / timing sync.
- There is no model configuration down on the device when the item has been opened.
- Memory viewing pages are viewed by device grouping and remote memory.

## Further Notes

- Decision-making basis:
  - Model providers read only because the draft (2026-08 late) predates the board (2026-09-07) of route A of R3 § 8.2 and is executed as follows.
  - The conclusions of the 2026-10-16 evaluation are the result of only pushovers, hiding sessions and memories, not exporting imports, and not creating synchronized baselines.
  - Device filtering, display of equipment to be processed, connection to a connected wizard, reliance on light, consolidation of command sources, stop-by-line marketplace plugins, old access covers Docker, memory viewer pages remain unchanged, and migration portals reach the first step, all of which are conclusions confirmed with users after 2026-10-16 reviews.
  - E2E Changed to use the Linux remote package on the developer, using its own Docker Linux container to simulate the long end, which is equally the conclusion of 2026-10-16. The existing harness remote is a co-container, with a dedicated Linux server providing only Xvfb, batch queues and real account numbers VPN, this function is not needed. Linux server batches are still used for full remote return, but are not a prerequisite for acceptance of this function.
- Known limits:
  - The marktplace plugin cannot lock the version or downgrade it.
  - Malketplace plugins are unoptimistic and validate: when a bullet window is added to the list and the same plugin is added to the end of the table, the delivery will be re-installed according to the new process, possibly rewriting the remote version, enabler status and options. Repair needs Agent Provides "to install when it does not exist" RPC.
  - It works at a remote level. MCP From `~/.agents/mcp.json` I don't think so. MCP Can't push.
  - Remotely Same Command is located in `~/.agents/commands` The order cannot be postponed at that time.
  - The hook root. `enabled` The remote master switch will be opened only if there is a writing entry in this delivery; When all hooks are defined in a consistent manner, the bullet window cannot open the remote general switch and needs to set the remote hook page to open directly.
  - When there are no open items on the device, the model is not configured and cannot be retried.
  - List of commands for setting the service (%1)`commandsService.list` It is still read in accordance with the back rule: `~/.pixcode/commands` Do not read when ordered `~/.agents/commands`; CLI Run-time with this bullet window read in accordance with the merge rule. After sending the command, the list of commands on the remote setting page may no longer be shown at the remote level `~/.agents/commands` , the command is still available when running.
  - When the Spope menu selects the remote device "User", the sub-intelligent body form model can only choose "Inherit Default": source-settings Service set does not include model-selection(R3 §8.2). The page does not read the model directory, nor does it show the "Model List Failed to Load". Sub-intelligent body with a visible model retains the original model/ reasoning slot, and the reasoning control shows that "the reasoning slot is not available for now" and does not show loading.
  - Internal smart body model cover: Once this machine removes the cover (inheritance default), the push will not remove the remote cover. Two Ends `modelId` Same, Provider At the same time, the difference line shows the same two model names. Plugin smart body model overlays are not synchronized.
  - Far `agents-state.json` There are two writing parties: the sub-intelligence service that sets the page (writing queues only in a single service instance) and the import of this bullet window. There are no Queues for both and fields may be covered by each other at the same time. 2026-11-02 decided not to enter into force this time (with a wide range of changes).
  - An entry without a version number does not determine which end is new, but shows " different content ".
  - `~/.pixcode/cli/config.json` There are no locks between multiple writing parties and, at the same time, there is a possibility of covering each other 's fields ' when writing. See " Write security enhancements ".
  - The list still shows tickable entries that are embedded in the target directory of the skill or inline plugin, and the item failed when the transfer is made.
  - Docker. E2E It is a simultaneous simulation that does not cover a real cross-line network; Windows developer is not within the support of this machine runner.
  - Move content to a remote session when it takes effect. DSYNC-17 I don't know. Far Agent One process per project, each session only read skills once at creation, MCP, plugins and hooks: - Posted to create new tasks on the project, all six types of content are usable and do not need to be restarted at a remote end Agent. - Sub-Intelligent Body: Remote Host listens to remote files, each round of sub-intelligence configuration is provided to Agent, the pre-plug-in task sheet and the pre-plug-in new task sheet are available in the next round, consistent with the machine; The listening configuration is the same as that of this machine (files are released in 1 second, and this machine is measured to take effect in about 1 to 1.5 seconds after writing). See `docs/subagent-runtime-refresh.md`"Wireworkspace". - We can't get a new list of skills before we push them. MCP Tools, plugins and hooks. Commands every message to be read again, and the existing tab is also available; Skills are not on the list, but the model calls by name `Skill` Tools can still be loaded. - New task page (preheat session) opened before push: the transfer of skills, plugs or hooks will allow it to be rebuilt and the first message sent on that page will be used; Send MCP No, there's nothing new on that page. MCP Tools (this machine sets pages) MCP It's the same thing. - Against the machine. DSYNC-18 Actual: sub-intellectual body, MCP, plugins, skill lists, hooks. A different: - Command: Enter a box after this setup page is saved `/` The menu is not refreshed, the push is refreshed; Sending can be expanded at both ends.
  - E2E test package and development package(s)`pnpm dev:desktop` Complement `pnpm prepare:remote-assets:linux` ) is written in the same published directory. Run away. E2E Then you need to replay the project package before you can debug it.
- Documents that need to be synchronized when they are achieved:
  - R3 Main specification § 8: Data Synchronization portal, Provising failed to retry, Spope menu grouping;
  - Provider Provisioning specification: failure to try again;
  - Skills, MCP, three old synchronous specs: label the parts that have been replaced by this specification;
  - SSH Skills / set page attribution tables in remote state authoritative boundary documents MCP /Plugins / Hooks / Subagents;
  - Sub-Intelligent Setup Page Specification: User scope rules;
  - Remote primary link reading portal: registration of this specification.
- Questions identified in the review and created for follow-up:
  - The Dynamic Workflow user mode is invalid with the R3 standalone mode;
  - Agent Operating switches does not automatically synchronize to a remote end; Memory has provided a stand-alone device selection portal (see[Memory Settings](memory-settings.md) The remaining switches are still pending;
  - The timed task management page of the remote tab reads the remote table;
  - Notification of the silent cessation of tasks while the remote tab is active;
  - Highspeed channel is not forwarded to a remote end;
  - Browser records uploading without connection under R3.
