# 21: Select remote folders and enter items after chat connection

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

2026-10-14: Implementation and integration validation completed at #23–26. (a) The record of the previous "Return chat after successful connection, provide only the creation of the project button" is kept as history; The results of this round and the actual scope of the platform are presented below in the latest validation records, old PASS No new contracts are covered.

## Problem Statement

The user clicks on the chat box item menu "New remote connection...", and when the connection is successful you see "Select item" and "Create item on this device". Enter text to send, and eventually create a local non-item chat. Users consider the newly connected device to be the next execution target, and the interface does not clearly state that chats are still local.

This path is consistent with the old contract: the successful addition of equipment only returns the device identity and the original chat target remains unchanged. The problem is therefore that the product flow after the connection has been completed is inconsistent with the user ' s intent and cannot be described as simply a remote sending failure and a retreat. Remote itemless chats are disabled and local itemless chats are still supported.

The folder does not correspond to the item: the same device, the same directory, can belong to multiple items. Could not close temporary folder:%s The registration of the project entry only and not of the target project, and the completion of the user's remote working intent, was not possible.

## Solution

After completing the remote connection from the chat box 'New Remote Connection...', each time the "Select Folder" bullet window of the target device is opened. Use existing directory browsing capabilities, including path input, jump, list of directories and hidden directory displays. Do not automatically open the last item, the only item or the old draft item before user confirmation of the folder.

It applies to the first page without a draft item, to the new draft task for the selected local project, and to the new draft task for the selected remote project. I'm not moving with a meeting status. The equipment additions in the settings and reconnecting with the original items maintain their respective completion rules.

Once the folder is confirmed by the user, the item is determined by the device and precise directory:

| Conditions                                                              | Behave.                                                                                                                                                     |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Right for an existing, undeleted item                                   | Opens the original project 's new draft task, retains the project ID and historical task attribution                                                        |
| Corresponds to multiple existing, undeleted items                       | Show these items so that users clearly choose one and then enter their new draft task                                                                       |
| No matching items                                                       | Use folder name as default item name to create a remote single directory item with this directory, follow created confirmation and enter its new task draft |
| Directory invalid, unauthorized, equipment disconnected or read failure | Show the actual reasons and allow retry or cancellation; Do not create alternative items, do not retreat                                                    |

Folder selection, project identification, necessary creation and registration, and target workspace are ready to be fully completed before sending them. Sends the buttons and the keyboards to comply with the same constraints; Ready to finish not sending any messages automatically.

Cancels or closes the top-level selection process to discard this operation to a remote location, restores the chat target before the connection, and clearly shows the restored device/item state. The original draft was retained by the existing owner. Successfully established equipment connections remain in place and other tasks are not affected. The "unselected items from a remote location" status should not be left behind, nor should an export be provided for the continuation of remote chats after skipping the project.

```mermaid
flowchart TD
    A[Chat new task draft: Create a new remote connection] --> B[Connect or reuse the target device]
    B --> C[Display remote folder selection each time]
    C --> D [User confirms directory and verifies]
    D --> E{Existing projects corresponding to the exact directory on the device}
    E -->|A| F[Use the original project identity]
    E -->|Multiple| G[User explicitly selects items]
    E -->|Zero| H[Default folder name; inherit the creation confirmation]
    H --> I [Save the project and register the entry]
    F --> J[Prepare target project workspace]
    G --> J
    I --> J
    J --> K[Enter the new task draft of the project; allow manual sending]
    B -->|Cancel| L[Restore original chat target]
    C -->|Cancel or close| L
    G -->|Cancel the entire process| L
    D -->|Invalid or failed to read| M[Display error; can retry or cancel]
    J -->|Preparation failed| M
    M -->|Cancel| L
    B -->|Continue in the background| N[Prompt only for background completion]
    N -->|Explicitly continue and the original intention is still valid|C
```

### Load feedback confirmed in directory

Click Select Folder to reuse `ChatRemoteFolderSelection.busy`, display the circle and "opening..." in the original confirmation button. `Opening…`). Retains the contents of the directory and the selected path; button saves space for both file files, the switching status does not change the width of the button or the height of the bullet window, and does not add "loading..." to the bottom of the directory selection. The button that is being implemented retains the main button foreground colour and stops the circle when the dynamic effect is reduced. Failed to follow the original error zone, the button restores the actionability. Fathers continue to take charge. single-flight, cataloguing, project preparation and separation from expired results; The directory browser only receives display status. Multiple items are selected at a selection stage to retain the feedback that is already loaded, while other directory selection portals do not enable this display parameter.

```text
Select directory → confirm / busy=true → verify directory, match and prepare project → navigate successfully or show error
                      └─ DirectoryBrowser confirmation button: Circle + Opening...
```

Acceptance: The directory and path are still visible during the block project reading, only the loading hint is in the button and the confirmation button cannot be submitted repeatedly; The button file is restored after failure, and the error is visible and retryable. Desktops and narrow screens, deep themes and Chinese and English check layout stability.

2026-10-14 Validation: the original test is reproduced as "loading states are not in the button" and the associated UI is restored after repair; Finally affected range is 503 documents/ 5,471, type, E2E Type, Lint (0 error), structure and code change format check passed. macOS Desktop to Independence Linux Arm64 SSH The core scenario of the container is passed (`desktop-e2e-20261014-094915-820`); Create project, multi-project selection and back-office connection adjacent scene pass `desktop-e2e-20261014-095322-224`). The real catalogue component is checked in eight groups of browsers on 1200 px/390 px, CE/Since theme, with stabilization in size and reduced dynamic effects; Cell phone. shared-host, cell phone real and Windows/Linux desktops are not running on this wheel. Can not get folder:%s:%s

## User Stories

1. As a user starting a projectless draft, I want a remote folder picker after connecting, so that my next task runs in the environment I chose.
2. As a user with a local project draft, I want the same remote folder selection flow, so that the entry has a consistent meaning.
3. As a user with a remote project draft, I want to choose a folder on the newly connected device, so that the old project is not mistaken for my new target.
4. As a user reusing an online device through this chat entry, I want the folder picker, so that connection reuse does not bypass my choice.
5. As a user whose device has one project, I want to confirm a folder first, so that uniqueness does not replace my decision.
6. As a user whose device has several projects, I want no automatic recent-project selection, so that a previous task does not determine the new task's location.
7. As a user browsing remote folders, I want the device and current path to be clear, so that I can distinguish remote directories from local ones.
8. As a user who knows a path, I want the existing path input and jump action, so that I can reach it directly.
9. As a user working in hidden folders, I want the existing hidden-directory control, so that those folders remain selectable.
10. As a user selecting an existing project's folder, I want that project's identity reused, so that its history remains accessible.
11. As a user with multiple projects sharing a folder, I want to choose the actual project, so that their identities and tasks remain separate.
12. As a user selecting an unregistered folder, I want a project named after the folder, so that I can continue without a separate naming step.
13. As a user creating a project, I want the existing folder and recovery confirmations retained, so that this entry follows the same creation contract.
14. As a user repeating the same folder selection, I want the existing project reused, so that routine reconnection does not create duplicates.
15. As a user with identical paths on different devices, I want matching limited to the chosen device, so that the wrong project's history is never selected.
16. As a user whose project is still preparing, I want both button and keyboard submission blocked, so that my message cannot run in the old environment.
17. As a user whose project becomes ready, I want to send explicitly, so that readiness does not submit a message on my behalf.
18. As a user choosing an invalid or inaccessible folder, I want the actual error and a retry option, so that I can correct the choice.
19. As a user whose project list cannot be read, I want a loading error, so that a failed read does not create a duplicate project.
20. As a user whose device disconnects during selection or preparation, I want to remain in the unresolved remote flow, so that sending cannot silently switch to local execution.
21. As a user cancelling remote folder selection, I want the original chat target restored visibly, so that I know where a later message will run.
22. As a keyboard user, I want closing and Escape to respect the active dialog layer, so that one action does not accept a folder or submit chat unexpectedly.
23. As a user with another task on the same device, I want cancellation to preserve its connection, so that abandoning this flow does not interrupt that task.
24. As a user retrying after project registration fails, I want the already-created project reused, so that the retry does not create another project.
25. As a user who changes drafts or starts another connection, I want late results ignored, so that an old operation cannot replace my current target.
26. As a user continuing a connection in the background, I want completion to remain a notice, so that it does not interrupt my current page.
27. As a user explicitly resuming a completed background connection, I want the folder picker for that device, so that resumption follows the same selection requirement.
28. As a user managing devices in settings, I want that operation to remain independent of project selection, so that managing a connection does not start a task.
29. As a user working locally without a project, I want local projectless chat to remain available, so that this remote rule does not remove the local capability.
30. As a user of a supported platform, language, or theme, I want readable folder selection and error controls, so that I can complete the flow with the available device capabilities.

## Implementation Decisions

1. ** Entry and completion intent. ** The chat item menu is still used to add, authenticate and install links to the unified device, but it is intended to be completed with the following words: "The remote directory must be selected and the project entered after the connection". Replaces this entry line with the " Device management only is successful and then displays the creation of the project button ", without creating a separate connection wizard. Sets the semantics for additions, adding devices to the list, and reconnecting the original items.
2. ** Glossary and identity. **Source is an identified remote environment and account number; Connexion Profile is the connection to the source; The project is defined by its own Host and project ID; Directory is item root, not project identity. The connection is successful only if the equipment is available and not the selected item.
3. ** Directory source. ** Services such as browsing, routing and cataloguing using the target Host and established path rules, do not use the routing of the in-house file system or the in-house operating system to normalize the far end. Matches a precise match of the same device, the same fixed root, and guesses by the same name without name, path prefix, parent directory or another device.
4. ** Project resolution after confirmation. ** Access to/check authoritative project results and execute a multiple, zero assignment only after user confirmation of directory. The only match to the actual re-use ID; Multiple matching to continue user selection; List of failed readings is not zero. Deleted items are not automatically opened as existing matches; The existing rules for restoring or continuing new entries are followed when new entries are deleted and are not returned silently.
5. ** New scope. ** Zero entries are filled with the default folder name and a single fixed root by this process, which returns to shared creation, directory confirmation, preservation and login of the machine entry, and users are not required to repeat the same directory. The directory resolution of this entry does not modify the common-use items to save as global get-or-create, and no additional constraint "Only one item per directory". The explicit creation of other entry points to another catalogue item maintains the original contract.
6. ** Has created boundaries. ** New construction/restoration is still confirmed by existing catalogue trust; Synchronising folder failed:%s:%s When the old remotes only support reading, there are already items that are optional and cannot be bypassed through this portal by the new capacity limit. (b) Save failure to maintain error; Saved at a remote end and keep the returned item ID if this machine is not registered, retrying to register instead of recreate. A hierarchy of recognitions has been created and the semantic of authority continues.
7. ** Complete delivery. ** The actual Host, project ID and directory must be submitted to the established project selection and workspace preparation links for entry into the project ' s draft new tasks after selection or creation; Only refreshing the list or registration entrance is not sufficient. Retains the historical tasks of the existing project, does not automatically resume an old session and does not relocate its identity.
8. **Send binding. ** When the current forward switch is not completed or cancelled, the sponsor draft cannot be sent to the old target via the button, Enter or other existing submission portal. Target items, attachment and running readiness are used only after the normal dispatch conditions have been successfully used. This post is part of our special coverage Global Voices 2011. The news of the mission already in place remains unchanged from the queue rule. Delays may not be used to lift the dispatch limit.
9. ** Withdrawn from the submission. ** Top-level folder/item selection cancellation, closure and corresponding level Escape cancels this switch, restores the original chat target and focus that is still valid and shows the equipment/item attribution. A "later selection" should not be allowed to be a long-range, project-free export that can be sent. Embedding, restoring or catalog confidence recognition layers are processed in the original semantic and the entire process cannot be sent if it is not completed. Items that have been successfully saved are not automatically deleted by closing; Cancels no new item if it has not been saved.
10. ** Attribution of resources. ** Release only the temporary attachment; Cancels the record of undeleted devices and keeps connecting Source without releasing other project sharing sessions. Repeated identification, repetition and re-registration should not result in new duplicate items or entry points, using existing boundaries such as the result in progress and the so on, and not committing to adding a new global distributed directory uniqueness.
11. ** A walk with a single owner. ** Connecting process holds the sponsors, target equipment, requesting identity and completion intent; A draft already exists for the body and attachments. Each step results repeats the current request, source/host membership, selected directory and item before navigation or writing. Toggle drafts, replace requests, remove, cancel or unload members to invalidate the old results; Do not copy a draft, create additional connection cache or use overtime synchronization.
12. ** Backstage extension. ** Retain existing back-office notifications and visible continuation contracts. The backstage successfully does not click the directory window and does not change the current item; The folder selection is only entered when the user continues with the apparent intent and remains valid. Expiry continues to be repeated, and no longer engages or duplicates. Old connections cannot revive processes that the user has abandoned.
13. ** Scope and compatibility.** SSH／WSL/Docker uses the same completion rule and respects existing platform capabilities. Development of a dedicated Server direct company does not extend. Sharing UIs following design systems, internationalization, deep themes and keyboard rules; Web/CellCellCell Capability Door Ban desktop-continuous／web-remote-replayable Boundary.
14. ** Storage with protocol. ** Re-use project services, directory browsing, remote access and workspace identity deeds; This requirement does not require a new database migration, identity format, task protocol, draft durability model, or second message own. The movement of equipment across the draft and annexes sustains the current behaviour and does not combine relocation and conflict during the current round.

## Testing Decisions

Directory matches the historical path method that the used end preserves: the old end adapter uses a remote platform to produce read-only `directoryMatchPath`, use and `readDirectory` The same normalize rule. It only participates in single directory matching, does not write database or entry caches, does not change original roots, synth project ID, task attribution or prepareSession The cwd. (a) Multiple items that still require visible selection when historical identity norms are translated into the same catalogue; Do not add a realpath or a symbol link equivalent rule.

The visible continuation after completion of the background must resume the front-office visibility simultaneously before searching for Source or membership, with the original chat owner immediately returning the submission doorbar. The existing clean-up rules continue to be used before completion, with no additional second delivery status.

```text
Unlock the ban in the background → Explicitly continue → Foreground visibility notification/Block the original draft → Source/Member verification → Select directory
Historical root → the normalized matching value of the host → directory matching; the original ID/root/task cwd is retained
```

\_Other Organiser E2E Main seams: Launch connections from the Visible Project menu, complete directory selection, project entry and first dispatch, and check the actual assignment attribution and execution directory. Repeated chat devices to and from, add existing remote project candidates, back-office connection candidates and project creation directory confirmation testing capabilities. (a) Only existing UI/service ports should be used to supplement late results, invalid identity and registration failures that are difficult to stabilize; No new product for testing API.

A good test asserts that the number of visible targets, actual Host/Project/Task Identity, catalogues, sending results and permanence is not considered to be correct by local state, number of callbacks, or "passing the page". The draft preheater may already be running and cannot be replaced by "no local runtime" with "no local runtime". Prove that the original non-project path is sent locally wrongly before repairing it. E2E Pass.

The following are the confirmed acceptance and inspection contracts. #23–#26, case catalogue and overlay matrix for realization and testing mapping; The conclusions adopted are only applicable to the documented test stitches and the physical environment and do not mean that all platforms have actually run:

| ID        | Setup → Action                                                                                          | It must be asserted.                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| RDUX21-01 | No local draft item, real connection from chat menu                                                     | Automatically display the destination device folder selection; Neither the pre-confirm button nor the Enter can be submitted locally                 |
| RDUX21-02 | There is only one project at the far end, or there are recent projects; Connect separately              | Show folder selection every time, do not automatically open any items                                                                                |
| RDUX21-03 | Re-use online devices, including repeat links from the same chat portal                                 | Still need to select a visible directory. The device's identity and list are correct.                                                                |
| RDUX21-04 | Local project drafts, remote project drafts, respectively, enter the process                            | Same as no draft item; The original item is not the default target for the new device and the old job identity is not moved                          |
| RDUX21-05 | Only directory matches an existing item to confirm and enter                                            | Using original projects ID, Host, root; (a) Historical mandates; The first message actually reached the target remote.                               |
| RDUX21-06 | Two existing items corresponding to equipment and directory                                             | Re-specified items; Unable to send before not selecting; No history merged and no new duplicate items added after selection                          |
| RDUX21-07 | The directory has no existing items, complete the existing creation confirmation                        | Default folder name, only fixed root; (a) Save/register into new draft projects; The first dispatch is correct.                                      |
| RDUX21-08 | Connect again and confirm the same directory that has been used                                         | Re-use existing projects; Repeat click to confirm that no new duplicate items or entry are added                                                     |
| RDUX21-09 | The two units have the same path; Also have a prefix or parent directory item                           | Only match the target device to the precise directory, without choosing another device or parent directory item                                      |
| RDUX21-10 | Invalid path, non-directorial, non-permissible; The directory expired during confirmation               | Show actual reasons and retry/cancellation; No substitute directory, item or local message                                                           |
| RDUX21-11 | The list of items failed to read; Then try again successfully.                                          | Failure is not created as zero; Retry continuation of original device/director                                                                       |
| RDUX21-12 | Directory selection, project selection or area preparation break-up/failure                             | Not sent, not cut back locally; Not automatically sent after recovery                                                                                |
| RDUX21-13 | Synchronising "%s"                                                                                      | (a) Restoration of the original objective, the original draft and a reasonable focus, with clear target marking; Do not leave a remote itemless chat |
| RDUX21-14 | (a) The multi-project selection is cancelled; Embedded selection/trust confirmation by Escape           | Top layer cancels the whole switch; Embedded only closes the current layer, does not submit wrongly, does not close multiple layers simultaneously   |
| RDUX21-15 | Cancel before or during the connection; Equipment is running on another task                            | No new items were submitted; The original chat can be restored; Already connected records and shared tasks are not affected                          |
| RDUX21-16 | Release of the old result after cancellation, change of draft, change of equipment or lapse of a member | Old connection/director/store/preparation results are not navigable and do not cover new targets; Release shared resources without error             |
| RDUX21-17 | Remote storage successful, retrying after login failed.                                                 | (a) Keep the true project ID; Re-try registration only and do not duplicate creations; Can not send a message until finished                         |
| RDUX21-18 | Users are still chatting after completion of the backstage. Again.                                      | (a) Completion of non-bulleting/distribution focus; Effective continuation of directory selection; Expiry/duplication continues without side effects |
| RDUX21-19 | The original target was no local project, no local project, no remote project, no switch                | Show and restore the original target and retain the current draft; No local items can still be sent properly after a definitive cancellation         |
| RDUX21-20 | Setup device additions, reconnection of original items, existing sessions to follow                     | Retain the original completion rule and reconnect the original project without repeating the directory because this entry requires it                |
| RDUX21-21 | There are no existing items but there are deleted items; The old far end is only read-only.             | Recover/new confirmations; (b) Not to return silently; Read-Left Unable to circumvent the new limit                                                  |
| RDUX21-22 | Chinese, English, Deep Subjects, Long Paths, Windows and Keyboard Operations                            | Device/catalogue/ error readable, ascertainable and cancelled, with a reasonable focus; Enter does not string to chat to send                        |
| RDUX21-23 | SSH／WSL/Docker and corresponding operating system capabilities                                         | The supporting platform follows the same catalog completion rule; Record evidence by physical environment                                            |
| RDUX21-24 | Normal Web/cellular interface and existing remote projects                                              | (a) The capacity door is effective; Do not include browser home directory, additional Host/session or replayable return                              |

- This round of tests directly takes over the confirmed catalogue selection, project matching, removal of return, dispatch restrictions and walk protection, and does not reinterview or extend to draft migration. (a) Successfully sequester the range with empty drafts for cross-equipment switching; The original draft content is used only for cancellation/failure to preserve return.
- After implementation E2E and necessary established port tests, with changes in codes; Sync case directory, overlay matrix and related old assertions. The theme/language is represented and does not have a full volume of calcium with all types of failure.
- Type check completed, Lint, architecture door block, impact single, corresponding to Disktop E2E # and apply shared UI/phone return #(a) Recording the true type of connection and the scope of the operating system; A narrow desktop window is not a substitute for mobile phone evidence.
- Candidates continue to follow established pending, manual clearance and conversion processes; This specification, its completion and its successful operation do not authorize access to the form/CI.

## Out of Scope

- Opens the only item, recent item, default item or original draft item automatically before user confirmation of folders.
- Remote itemless chats, remote multi-folder items, migration of already-existing sessions, consolidation of multiple project identities by directory.
- (a) The draft text is combined with annex trans-equipment, annex resurfacing, conflict resolution or content of the draft objectives; (c) To follow the existing behaviour.
- Rewriting generic rules for setting up equipment management, project creation portals and original project restoration; Only this chat entry uses matching/creation rules after confirmation of directory.
- New connection transfer, authentication, installation, reconnector, independent cell phone connection, identity/database/task protocol migration, global directory uniqueness or new durable trust mechanism.
- Automatically send, backstage auto-jump, expand Web/cellular device management capability, or record unserviced platforms as duplicates.

## Further Notes

- The order of decision-making during the current round has shrunk: the "connection to start projects automatically" has been cancelled; Select folders per visual selection; Implement only/multiple/zero rules upon confirmation of catalogues; Top level cancellation to undo this remote opening and return to the original target; Draft relocation delayed. The words "retain the status of the remote option after cancellation" that had been abandoned during the discussion were no longer used.
- This document is the local Issue and complete spec, and the chat branch of the parent specification is based on this document. #23–26 is done, old success buttons and old E2E The assertion has been updated; The scope of completion will be based on the current round of evidence.
- Areas and identities continue to be based [R3 Master Specification](../../architecture/r3-source-server-remote-architecture.md),[Run-time Boundary](../../agents/runtime-boundaries.md)and[Virtual project specifications](../../superpowers/specs/2026-09-09-virtual-project-design.md). The multi-line project is a supported state and not duplicate data to be cleaned up.
- Reuse [#17 Class Add Devices](17-typed-remote-device-addition.md),[#19 Add an existing remote item](19-add-existing-remote-project.md)and [#22 Backstage connection and visible continuation](22-background-connection-and-explicit-resume.md); New / Restore Conformity[Project Directory Confirmed](../../specs/project-creation-folder-confirmation.md), the selected directory is not considered automatic trust.
- Visualization[Design specifications](../../../DESIGN.md). Receiving and Inspection ID is registered [Case Contents](../../conversation-session-case-catalog.md)and[Overwrite Matrix](../../testing/conversation-session-e2e-coverage-matrix.md); Follow the example. [E2E Workstream](../../testing/conversation-session-e2e-development-workflow.md).

### Implementation and validation during current round: 2026-10-14

Review of fixation:

- Backstage visibility continues to restore the front desk notification and ban pending inquiries by Souce/member. Desktop RED Yes. `desktop-e2e-20261014080117758-p36079-9dfb8d5ab50a47fa`: The button to send after withholding the source query is still available. Final Backstage Candidates `desktop-e2e-20261014081704935-p58111-926b13e33297f1e3` 1/1 Pass, overwrite orientation input boxes Enter/form ban, remote launch, cancellation recovery and SSH／Docker; The waiting period cut-off was reviewed.
- The old end adaptor matches the value by a remote platform source directory, retaining the original ID, root, task cwd and read-only limits. Real adapter/UI Return Overwrite POSIX In addition to the fact that it is not possible for the government to be able to use the Internet, it is not possible to use the Internet as a tool for the development of the Internet. Both copies of the old UIs returned to each other. RED. Chat directory candidate in `desktop-e2e-20261014081447158-p54737-f7abcbb92e9dd5c6` Through, add old-end projector RPC Replay and check the two original projects IDs; A cross-reference to the item selection was reviewed. It's not the old Server binary run.
- `pnpm test:unit:affected --base c81f9736d7ccb83dc77203a43d7b2582b9bbecdd` Select 312/2623 file. First round 311 documents adopted; The old Host test lacks the system information port required to project the new path, and completes the file 18/18. Total 4095 tested, 1 existing skip; Not running full UT. Final blow file 104/104 adopted.
- Root type checks, E2E Type check, Lint (209 with warning, 0 error), architecture door ban (0 video), two candidate fixture check, code format and diff check passed. Fixture members still read the fail mark as non-provider warning.
- The Web Project Directory is in 390px x English x 4 groups of deep-seated themes passed and evidence is available `.tmp/chat-review-fix-mobile`; A detailed thematic cut-off chart has been reviewed. Actual range is macOS Desktop and Independence Linux arm64 SSH／Docker fixture; Not running Windows/Linux Desktop, WSL, old remote binary or physical phone. Candidatures are still set.
- E2E (b) Synchronizes two observation conditions: continuing the link to the bullet window focus "Close" and global Enter will legally release the door, so the keyboard asserts the orientation original input frame; Waits for the exit animation of the original Dialog when you return, and moves out of the identity float before the project menu operates, without adding to the product's timeout or synchronized logic.

- [#23](23-chat-remote-folder-existing-project.md),[#24](24-chat-remote-folder-project-choice.md),[#25](25-chat-remote-folder-create-project.md),[#26](26-chat-remote-folder-background-resume.md) Both. `done`, integrated into `feat/chat-remote-folder-integration`.(a) A single/multiple/zero matching common items entry, dispatch restriction and elimination rule for each visible directory; The original draft was retained by the existing owner.
- The issue of the two-axis review has been repaired and reviewed: the module contract removes the old completed semantics; Membership failure to read bugs/retry/cancellation process, with a continuous ban on the front desk; Delays of acceptance of late results are cancelled while failure to close the window is not allowed. Standards and Spec axis have no remaining finding.
- Roots/E2E Type check, Lint, structure, impact single and fixture check passed. Final integration tree running from task start `pnpm test:unit:affected --base 833e6dcb4b`: 615 files, 6966 tests passed, 1 existing skip. lint retaining 209 existing warnings, structures 0 projects; Not run full single measure.
- Desktop Real SSH The only projects, the multi-project and the creation of the project were adopted separately; Backstage candidate also contains a real Docker connection. Review of the restored malfunction catalogue and background candidate 2/2 by: `desktop-e2e-20261014062429307-p3874-62dc81c125bcbc6d`. Runs the evidence check for actual Host/project/task/cwd/identity, as well as buttons during failure, Enter, form does not submit to the old local target.
- Web Project Directory and Cell Phone after Integration shared-host 2/2 Adopted:`desktop-e2e-20261014060018735-p87993-7a832ba2b1b8d036`. Validation of remote projects, device management portals, directory/trust confirmation, return to local and existing host/tab borders using the local Web page, independent Chrome mobile view/touch context and local playfixure; Deep theme screenshots have been examined. This is a browser cell phone simulation and cannot be recorded as physical.
- The field range is macOS Desktop, Linux arm64 SSH Target and backstage Docker branch. Windows/Linux Desktop, WSL, physical mobile phones and old remote binary runs have not materialized; The old-end read-only and Windows remote path rules are covered by the service/UI contract test and Docker's creation and multi-matching branch does not run independently. All candidates remain in place. `manual-review/pending`, does not change or obtain CI access.

### Historical realization and validation: 2026-10-12, old contract

The following completed records only support the realization of the old " Adding Devices and Returning to the Original Chat and Recreation " and cannot replace independent running evidence of the 2026-10-14 selected folder contract.

2026-10-12: Completed. Chat Item Menu reuse from Root `returnTarget` and settings for category additions; The text, attachments, selection of items continues to be held by the existing owner. Successfully displays only a visible creation operation, using the returned actual Source ID to preselect the same item list. Chat Switch, New Draft or Downer Unmount Rejects old results to continue with old ones, without creating or moving tasks.

- `pnpm typecheck` Adopted;`pnpm lint` \* errors (stories already exist) Structure doors are closed to 0 projects; The selected impact test of the list of documents for this ballot has been passed (Vitest 6481 testes, Node 34 testes). Focus correction is followed by 12 menus UI testing.
- macOS It's real. SSH E2E 1/1 Adopts:`desktop-e2e-20261012111702883-p10383-3368148f2ba7a92f`. Create and select real local project tasks through public history import and then go back and forth from the project draft menu; Cancel, fix and retest after authentication has failed, successfully and visibly continue to verify the host/project/cwd/identity and draft body, attachment, item. Remark the actual source ID in a visible way, opening the form without adding a new item entry.
- CEX Current Deep Subject x 1440/480px:8 Real setting of cancelled focus and draft checks, and 8 successful operations/menu screenshots, for a total of 33 maps; Wide screens, language and theme maps have been reviewed. Screenshots awaiting actual CSS The transition is over, there is no fixed sleep.
- Run-time focus tracks confirm that the return focus of the playout phase is pulled back by the unreleased link window focus lock. Replace with the same cycle passily effect clean-up focus, complete E2E Adopted; No sync timer added. The original location evidence is kept in `desktop-e2e-20261012111543445-p8782-332fe6402e28ae3a`.
- Candidatures maintained `manual-review/pending` Do not claim access. WSL And the real phone stays as requested. TODO; No narrow desktop window was used to replace cell phone authentication. Common Web/cellulars do not manage access capability doors that continue to be provided by the shell and have UI regression coverage.
