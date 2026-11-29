# 15 — Separation of project creation from remote connection management

Status: ready-for-agent

2026-10-12: Product decision-making Q1–Q12 The entry point with the test has been confirmed; The execution and validation of the sub-tickets is based on its completion record. 2026-10-14: Chat access contract updated with new confirmations, as detailed [#21: Select remote folders and enter items when connected](21-chat-settings-round-trip.md).#21 remarked ready-for-agent; The evidence of the old chat does not mean that the new act has been achieved.

## Problem Statement

Retain the following background to the item 2026-10-12; 2026-10-14 Implementation of objectives after chat connection is unclear and the scope of the revision is #21.

Users want to create or add items on a device, but now need to select local or remote access to an existing connection list and enter another connection wizard containing the saved device and the found candidate. The selection of the device is spread over multiple pages with project creation, making it difficult to judge whether the device is currently being added, connected or created.

The interface entry for the sidebar, chat box item menu and settings page also has different paths for completion: select a remote item or new item after the sidebar is connected; Continues to select a directory after you have a chat box and set a new entry connection. Users wishing to add equipment will also enter the project process. The interface does not clearly express the difference between a list of links that already exist and the source of the candidate found, when the previous list is empty and the latter list has many targets.

Access to device management from the creation of projects or chats also requires retention of the original draft and return location. Otherwise, the user must refill the item after the connection has been completed or lose the chat input; The automatic drop-out of pages when completed in the back-office would also interrupt follow-up.

## Solution

The project operation is separated from equipment management. SSH, WSL, Docker shares the same set of entrances and completion rules.

- Project + opens the creation form that contains the project name, device and source folders, without local/remote selection and " next step ".
- Device defaults to remove the device in which the current task is being performed when the form is opened; Select this computer if you do not have the current task. The offline device still retains the default option and cannot cut back to the local area.
- The device drop-down menu shows only "this computer", all added devices and their state, and "add remote devices...". Could not close temporary folder:%s
- SSH config Host, WSL The results of the distribution and Docker containers are placed in the added window set. Window Press SSH／WSL/Docker Classification, Default SSH, each type retains detection and manual filling capability and existing platform limitations.
- All new connections enter the "Setting remote devices" and open the add window, with the main operation being " Add and Connect ". Set the source to complete the equipment management; Chat the new task draft source continues to select a remote folder every time a connection is successfully made, and does not allow skipping to send items after #21 to determine the item.
- Select the existing device not to start the connection. The "Add Folder" of the online device opens the directory selection directly. Offline devices are explicitly connected by connecting and selecting folders, with progress, supporting documentation and necessary installation confirmation to remain in the current project process.
- The remote list maintains the secondary entry "Add an existing item on this device..." to avoid misusing the new list item as a restoration item and task.

```mermaid
flowchart TD
    P[Sidebar: Project Plus Sign] --> F[Create Project: Name, Device, Source Folder]
    F --> S[Select an existing device and do not initiate a connection]
    S --> D[Add folder; connect explicitly first when offline]
    D --> C [Confirm to create project]
    S --> E [Add existing projects on this device]
    E --> L [Connect if necessary, and then read the existing project list]
    L --> A[Register the local entrance of the original project]
    F -- Add remote device --> M[Settings: Remote Device]
    H[Chat menu: New remote connection] --> M
    M --> N[Add window: SSH/WSL/Docker]
    N --> R [Add and connect: inheritance authentication and installation confirmation]
    R --> O[Complete or return according to the starting position]
```

Completing and revoking the rules:

| Launch Location    | Add and connect successfully                                                                                                                                                                                                  | Cancel uncompleted additions                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Create Item        | Returns the original project draft and selects the new equipment; Confirm switch on Q7 when a folder is already available, then retain the original device and directory when rejecting it, and the new device is still added | Return to original project draft, maintain name, device and directory                                                                         |
| Chat Box Item Menu | Select the device folder for each bullet; Can not create folder lock on%s:%s New draft of project ready for completion                                                                                                        | Cancel this remote switch, restore and clearly display the original chat target and retain the original draft; Connected devices are running. |
| Set Page           | Leave the remote device page and locate the corresponding device                                                                                                                                                              | Leave the remote device page without continuing the project process                                                                           |

Continue in the backstage and close the current connection interactively, with the installed device card or incomplete connection to complete the progress. The backstage success only indicates completion and provides a continuation of access and does not force the jump page. Failed to retain configuration and reason, retrying; Closes, cancels or connects the interactive layer Esc to cancels this incomplete process. The equipment has been connected and the interface has been closed and the equipment has been kept open.

## User Stories

1. As a desktop user, I want the project add button to open the project form directly, so that I can start with the project I intend to create.
2. As a desktop user, I want the project name, device, and source folder in one form, so that I can review the complete target before creating a project.
3. As a user working on a remote task, I want its device selected by default, so that I do not repeatedly choose the same environment.
4. As a user working locally, I want this computer selected by default, so that local project creation remains direct.
5. As a user without a current task, I want a local default, so that the form has a predictable starting point.
6. As a user whose task device is offline, I want that device to remain selected with a visible status, so that I do not accidentally create a local project.
7. As a user with saved devices, I want both online and offline devices in the selector, so that disconnection does not hide my targets.
8. As a user choosing a device, I want its name and connection status to be readable, so that I can distinguish devices without relying on color.
9. As a user choosing a project device, I want discovery candidates kept out of the saved-device list, so that I know which devices I have already added.
10. As a user adding a device, I want every add-connection entry to open the same settings section and dialog, so that the process is consistent.
11. As an SSH user, I want SSH selected initially in the add dialog, so that I can enter its settings immediately.
12. As an SSH user, I want to select a host from my existing configuration or enter it manually, so that I can use either setup method.
13. As an SSH user, I want existing authentication and advanced settings retained, so that the simplified entry still supports my connection.
14. As a Windows user, I want supported WSL distributions and a manual entry in the WSL section, so that I can add my development environment.
15. As a Docker user, I want discovered containers and manual configuration in the Docker section, so that I can select a suitable target.
16. As a user on an unsupported platform, I want controls to respect available capabilities, so that I do not enter a workflow the platform cannot complete.
17. As a user encountering discovery failure, I want a clear explanation and the available manual entry, so that discovery does not block other supported ways to connect.
18. As a user browsing discovery candidates, I want selection to prepare the configuration before I submit it, so that connection starts only after an explicit action.
19. As a user adding a device, I want an Add and connect action, so that I can tell whether the device is usable before selecting a project on it.
20. As a user managing devices, I want connection completion to finish the device operation, so that I am not forced to choose a folder or create a project.
21. As a user choosing an existing device, I want selection alone to avoid connecting, so that browsing the selector has no connection side effect.
22. As a user choosing an online device, I want Add folder to open its directory browser, so that I can proceed directly to the project location.
23. As a user choosing an offline device, I want Connect and choose folder to start the connection, so that the required network operation is explicit.
24. As a user connecting an existing device for a project, I want progress and required confirmations in that project flow, so that I retain the project context.
25. As a user whose connection needs credentials or installation, I want the existing prompts and details, so that the new navigation does not bypass required decisions.
26. As a user switching devices before selecting folders, I want the switch to be immediate, so that an empty form stays easy to change.
27. As a user switching devices after selecting folders, I want confirmation before clearing them, so that I do not lose my selection by mistake.
28. As a user confirming a device switch, I want my project name retained, so that only the device-specific folder selection changes.
29. As a user cancelling a device switch, I want the original device and folders retained, so that cancellation has no partial effect.
30. As a local project user, I want existing empty-project and multiple-folder support retained, so that the remote UI change does not reduce local capabilities.
31. As a remote project user, I want one required fixed root directory, so that project creation follows the existing remote project contract.
32. As a user with an existing remote project, I want to add that project to this computer, so that I can continue accessing its original tasks.
33. As a user with multiple remote projects using the same directory, I want to select the actual project, so that directory similarity does not merge their identities.
34. As a user returning from the existing-project list, I want my new-project draft retained, so that inspecting existing projects does not discard my work.
35. As a user with an older remote environment that only supports reading projects, I want to retain the existing-project entry, so that I can use its supported capability.
36. As a user adding a device from a project draft, I want to return to that draft after success, so that I can continue creating the project.
37. As a user whose project draft already has folders, I want returning with a new device to use the same switch confirmation, so that a settings round trip cannot bypass it.
38. As a user cancelling device addition from a project, I want the original draft restored unchanged, so that the cancelled prerequisite does not discard the project.
39. As a user adding a connection from a chat draft, I want to choose a remote folder after every successful connection, so that my next task runs on the device I chose.
40. As a user confirming a remote folder, I want to enter its selected or newly created project before sending, so that the message cannot run in a local projectless chat.
41. As a user adding a device directly in settings, I want its card located after success, so that I can inspect and manage the result.
42. As a user encountering a connection error, I want the configuration and reason retained with a retry action, so that I can correct the problem without starting over.
43. As a user cancelling an unfinished connection, I want the original project or chat draft preserved, so that cancellation affects only that connection attempt.
44. As a user with saved connection records, I want cancellation to keep those records, so that cancelling an attempt is not mistaken for deleting a device.
45. As a user with other projects on the same device, I want cancellation to leave their connections intact, so that one abandoned flow does not disrupt ongoing work.
46. As a user waiting for a connection, I want to continue in the background and inspect progress in settings, so that I can keep working elsewhere.
47. As a user whose background connection finishes, I want a completion notice and a continuation action, so that success does not unexpectedly change my page.
48. As a user closing an interface after connection success, I want the device to remain connected, so that dismissing a dialog does not undo completed work.
49. As a keyboard user, I want accessible device selection, confirmations, and focus restoration, so that I can complete the same workflow without a pointer.
50. As a user of either theme or supported language, I want readable and complete controls in narrow windows, so that state and actions remain understandable.
51. As a Web or mobile user, I want shared project UI to respect existing Host capabilities, so that the desktop redesign does not imply access to my browser device's filesystem or create a separate remote session.
52. As a user who has moved to another workflow, I want late results from a cancelled or superseded flow ignored, so that old requests do not reopen dialogs or overwrite new drafts.

## Implementation Decisions

### Recognized product decision-making

| Decision-making | Implementation of contracts                                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1              | Project entrances are responsible for equipment, catalogues and project selection; (a) All new connection access settings; Device Add with Independent Completion Point                                                    |
| Q2              | SSH, WSL, Docker together, keep their respective capabilities and platform limitations                                                                                                                                     |
| Q3              | New task device for the current task; Use locally when no current task is available; Offline does not automatically replace the default device                                                                             |
| Q4              | (a) The selection of devices only for added equipment, including offline equipment; Found candidate to stay in the add window                                                                                              |
| Q5              | Add window by type organization, default SSH, each category of reservations found and manually filled                                                                                                                      |
| Q6              | Select the existing device not to be connected; Offline device is initiated by Connect and Select Folder to process waiting and error in project process                                                                   |
| Q7              | (a) Confirmation of switch-over equipment when catalogues are available; Clear the catalogue and retain the name after confirmation; Cancel to keep all original values                                                    |
| Q8              | The main operation is "Add and Connect ". This post is part of our special coverage Global Voices 2011. Cannot recognize configuration in set-up uncompleted connection                                                    |
| Q9              | Remote project form provides for the addition of an existing project entry, displaying a list in the same bullet window and returning to maintain the new draft                                                            |
| Q10             | Adding equipment from the project and successfully returning drafts and selecting new equipment from the front desk; Existing catalogues still need to be confirmed; Undo original draft                                   |
| Q11             | A remote folder must be selected after each connection to a new draft of the chat, and the item will be determined and entered by #21; (b) Top level de-restoration of the original target; Set source remains in settings |
| Q12             | Failed to retain and retry; Close/cancell/Esc cancel the uncompleted process; The backstage continues to be uncancelled and the backstage completes no navigation; Closing after connected does not mean disconnecting     |

### Modules & Connect

1. Modify the project creation and project editing modules to integrate the original type selection, the Host list and the project form into a direct creation form; Reuses the existing directory selector and a remote item selector.
2. Modify the sidebar entry, chat item menu, set navigation and remote device management module. The chat entry file uses "New remote connection...". Sets a new interface for entering the same category.
3. Reuse existing connectivity forms, connecting processes, equipment demonstration models, authentication and installation recognition capabilities. Harmonizes the sidebar and application levels to connect interactive lines and avoid holding two competing connecting guides, respectively.
4. The existing UI navigation and connection completes the seams to express the launch location and completion intent: only the equipment management is completed, the catalogue continues to be selected, the existing items continue to be selected and the original project is restored. When the connection is successful, it is assigned with that intent and can no longer fall into the directory selection.
5. Existing processes have supported successful connectivity, which is taken over by the caller. (b) Prioritize reuse of the seam; Do not create a new authentication, installation or connection for skipping the directory screen, and do not add a new manager to save only Profile API.
6. The connection operation in the settings is completed within the scope of the equipment management; The purpose of the project remains the clear project operation on the equipment card. Projects have been reconnected and cannot be taken over by the new forms in the current round.

### Data and status attribution

7. Source indicates the recognized remote environment and account number; Connection Profile indicates the connection to the source. A source can have multiple items of equipment, and the device list cannot be created by connecting address or by showing name.
8. The list of candidates for the added equipment is derived from the management of the existing equipment and is not related to whether the equipment has been opened by the aircraft. Identification of candidates, unidentified Profile, and separation of identified equipment; Reuses the same source connection cannot generate duplicate devices.
9. The name of the project, the equipment selected and the source folder are held by a single owner of the draft project; Initializes the default device when it is opened, and the subsequent state is refreshed without overwhelming the user selection. Sets to keep the same draft on a round-trip basis and not to copy the drafts separately in the sidebar, setting and chat.
10. Connecting processes hold the attribution of the request, the launching location and the completion intent. The back-office card and bullet window projection is the same operation; True connection status, log, and proof still belong to the host service, UI does not create a separate connection cache.
11. The connection configuration follows the existing submission boundary. Failure, cancellation or re-entry of online connection, which cannot be stored unconditionally or overwhelm already documented; Adding failed to keep a modified form does not amount to a claim that this authentication information has been permanently saved.
12. (a) The draft project is restored to cover only the current interactive page-to-page traffic; Can not get folder:%s:%s Returns the intent not to save a password or a private key password and does not change the storage rules for a documented service.
13. Do not add new databases to move or rewrite source, file, project and workspace identity formats. The interface layer returns with the intent not to enter the task protocol and not to become a new task, connection or message owner.

### Step away, cancel with the directory boundary

14. Toggle device confirmation must be pre-empted by cataloguing and target switching; The denial does not result in a partial modification. When a walk directory selects or reads a return, the verification of drafts, equipment and requests remains valid and the results of old equipment cannot be included in the new draft.
15. Select, connect completed and browse the device without adding new items or chats. Chat source by #21 parsing existing items after user confirmation of directory, using default names when matching zero and following shared creation confirmation; Other entrances must still be created or added visibly. Invalid directory, unauthorized, read or save failed without adding a ghost portal, and failure cannot be considered a zero match.
16. Local projects continue to allow zero or more roots; A remote project must happen to be a fixed root. The fixed directories, project identities and historical assignment attributions of existing remote items do not change with the new form.
17. Adding existing remote items to the original project identity; A generic new homogeneity project could still produce another project. The confirmation directory action for chat sources is done by #21 to resolve the exact device directory: the only match to duplicate, multiple match re-select, do not merge items, and do not reset the global saving to a directory. The old remote read-only project capability continues to be available.
18. Cancel only the pending interactive request and the temporary resources held by it, without deleting the record of maintained connections, with the equipment connection being kept on a continuous basis with other items shared, and without the successfully completed additions. Closing the connection window is a different operation from the explicit waiver of the original project form and cannot be associated with empty draft sponsors.
19. Late connections, certificates, installation confirmations and directory results after closure or cancellation shall not reopen interfaces, create items or overwhelm new drafts. Re-use the existing mechanism for requesting identity and failure, without the need to synchronize the status of late jump, timers or round-trip compensation.
20. The front desk successfully returned to its original process intent to consume only those that were still valid; The old page is not revived when the original task, draft or target has lapsed. Backstage completion only provides notification and visible access, and does not capture the focus even if the user has left the setting; Backstage failure and the need to process the same detail to keep accessible.
21. Esc follows the top-level closure rules for shared components when the drop-down menu or confirmation layer is open; Only when you go to the connecting interactive layer will you cancel this connection and avoid pressing keys to close multiple levels at the same time.

### Platform and visualization

22. (a) The character, colour, hierarchy, round angle, dimensions, components and state models of the reused design system; Connection type and state of connection express their own meaning, not only in colour, offline, failure or need to be processed.
23. Verifyes the current light and dark themes, Chinese and English, narrow windows, keyboard operations and focus return. Long device name, path, error and translation shall not block the main operation.
24. Remote equipment management remains constrained by the established capacity of the Desktop platform; WSL Docker ' s non-availability can be distinguished from the non-candidature provided only on a supported platform. Failures are detected without blocking other sources or available manual access.
25. The common form follows the capability of a web/cell phone to provide an additional access point to an unexistent set-up page. This computer follows a local file system that already controls the host syntax and does not mean the browser's device. Phone continues to attach to desktops. Host does not create independence SSH, WSL Or Docker session.
26. Desktop continuous with cell phones replayable, original project reconnection and start-up recovery, task owner, Provider (a) The release of workspace isolation to continue with existing contracts; This round will only reorganize user accesses and interactive completion movements.

## Testing Decisions

2026-10-12 User confirmed test entry point: application with existing desktop E2E (a) Validation of the complete process from the sidebar, chat box and setting of three real entry points, in the main; Only UI integration tests for late and unstable control results, cancellation, recovery of drafts; Authentication, installation using existing real remote testing chains and no new test-specific business interfaces.

### Test principles and established entry points

- ** The main entry point is the application of external conduct. ** Acclaims the visible page, button, focus, original draft, project identity, assignment attribution and physical connectivity through a real access operation. An internal method cannot be verified to call or allow an example to skip the to-be navigation manually.
- ** Time series controlled with existing seams. ** UI Integrated Test Mount real project/connection components with delayed return, injection failure or release results at existing platforms and service ports; Assert external side effects such as visible results and project writing, without locking in the book name, private status field or DOM Layers.
- ** Tested module. ** Project creation/editing, equipment candidate, existing project selection, sidebars and chat portals, navigation and equipment management, connection process completion assignment and draft life cycle. Host Connection and Project Services retained existing contract tests to supplement assertions only at the affected boundary.
- ** Precedents available. ** Three-screen connection test already available SSH Config, offline targets, closing, failure and closure; The project input box tests evidence of existing sidebar co-sources, project selection and cross layout; The original project hand-over test is real. SSH The results of the delay in removing the barriers and entrances of Host; Connection process UI testing has been delayed, installation confirmed and cancelled to resume. These organizational approaches and the environment are repeated without replicating the three-screen navigation assertions that have been replaced by this specification.
- ** Independent record of true environmental evidence.** SSH, WSL The real links to Docker are verified. Windows. WSL We can't use examples. SSH Or mock. PASS Replace. A narrow desktop window screenshot does not equal a real cell phone shared-host Validation; The original directory box can follow the system for the return of the replacement, but the boundary of the replacement is to be marked.
- ** Tested and realized. ** The following table is first mapped into the existing case catalogue and overlay matrix to complement the interactive testing that proves that the old behaviour does not satisfy the new contract and then changes the code. Yes, I do. E2E , and then the user selects the type, the general directory close and the sidebar closes the card, and updates it with the assertion.

### Accept the scene and the evidence.

The following ID is the acceptance list for this round and does not mean that the test has existed or passed. (a) Each item must retain the setup, the operation, the assertion and the proof of operation; Covering themes, languages and platforms uses representative and high-risk combinations, with full-scale Cartesian volume implemented without distinction.

| ID        | Initial conditions and operations                                                                                                                          | Observable assertion                                                                                                                                                                                                             | Main evidence                                   |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| RDUX15-01 | Click on item plus from local task, remote task, no current task                                                                                           | Show the complete form directly, with the default device being local, corresponding to the remote end, local; No type prescreen                                                                                                  | Desktop E2E                                     |
| RDUX15-02 | (b) Offline current mission equipment; Open the form and wait for the status update                                                                        | The default device is retained, readable; Do not automatically cut local, do not create connections                                                                                                                              | Desktop E2E +UI Time Order                      |
| RDUX15-03 | Equipment has online, offline, unopened project records, and other candidates and unrecognized items are identified                                        | Draws contain all identified equipment and do not mix detected candidates with incomplete connections; Discard devices without using the item open set                                                                           | UI Integration + Desktop E2E                    |
| RDUX15-04 | Click to add a new connection from the item, chat menu, settings                                                                                           | Enter the same partition and category addition window and do not select existing devices that have crossed the type again                                                                                                        | Third entrance E2E                              |
| RDUX15-05 | Add Window Switch SSH／WSL/ Docker, select the candidate for detection or manual input; Simulation Discovery Failed                                        | Default SSH; Type fields and capabilities are correct; Candidates are selected without dialing, and only when they are submitted in a visible manner;                                                                            |
| RDUX15-06 | Select online devices and add folders to the list                                                                                                          | Select the device without the connecting side effects, and the directory browsing to reuse the device; Select Folder not to Create Item                                                                                          | Desktop E2E                                     |
| RDUX15-07 | Item sheet selects offline devices, click to connect and select folders                                                                                    | Do not connect before clicking; Progress and necessary confirmation within project process, successfully access directory browsing, no jump device settings                                                                      | Real RemoteDesktop E2E                          |
| RDUX15-08 | The form already has a name and folder to switch the device; Separate confirmation and cancellation                                                        | Confirm that only cataloguing and cutting equipment is done and that the name is retained; (a) Unstain all original values; Empty draft directory does not need to be confirmed                                                  | Desktop E2E                                     |
| RDUX15-09 | Directory selection/readout for device A has not been completed, cancellation or cut to device B, and release A response                                   | A results are not written in draft B, old directory pages are not reopened, items are not saved                                                                                                                                  | UI Integration                                  |
| RDUX15-10 | Adding and successfully connecting devices directly from settings; Check also normal connection operations for existing devices                            | Device management operation independently completes and locates the device, does not pop up the directory page, does not add new items or chats                                                                                  | Real RemoteDesktop E2E                          |
| RDUX15-11 | Adding equipment from named draft items and successfully running the front desk                                                                            | Returns the same draft, retains the name and selects the new device; No change in the number of items before unvisible creation                                                                                                  | Desktop E2E                                     |
| RDUX15-12 | The original draft has a folder and the new device is returned after success; Receiving and refusing to change equipment, respectively                     | The return must still be confirmed by Q7; Refusal to keep the original device and directory, new device is still added to the list                                                                                               | Desktop E2E                                     |
| RDUX15-13 | Adding new equipment from the draft item and canceling it on the form, connection, and waiting for confirmation                                            | Return to the original draft project; No new items have been added; Saved connection records and other shared items are not deleted or disconnected                                                                              | Desktop E2E +UI Time Order                      |
| RDUX15-14 | New devices for chatting on new drafts; Successfully selected directory and entered the project. Unrecovered target.                                       | Details of the new contract RDUX21-01–24; Sending restrictions, project identification, cancellation and stifling are subject to retesting; Draft equipment migration delayed, old PASS Do Not Overwrite                         | Desktop E2E + Required UI/service time series   |
| RDUX15-15 | Remote equipment has original projects and tasks and selects the project from a secondary entrance; Test also the creation draft before returning the list | Add the original project entry and keep the original task identity; Do not create new items in the same directory; Returns the draft; Repeat Add Do Not Repeat Entry                                                             | Desktop E2E + Project service contracts         |
| RDUX15-16 | There are different items with equipment and catalogues; Also execute additions with read-only remotes                                                     | The original items are selected separately; Not merged by path; Read-only remotes to add existing items and not to create them illegally                                                                                         | Existing service/UI contract + E2E              |
| RDUX15-17 | Create empty and multiple directories locally, create single directories at a remote end, and select directories not available                             | (b) The retention of local capacity; (a) The remote catalogue contract is valid; Reading or saving failed without adding a ghost item                                                                                            | Desktop E2E + Project service contracts         |
| RDUX15-18 | Additional certificates, authentication failed, installation/upgrading confirmed, amended and retried                                                      | The original completion intention is not lost, the configuration and the understanding of the wrong reservation; The required confirmation is not skipped; Unused new certificates do not overwrite existing values              | Real Remote E2E + Existing documented contract  |
| RDUX15-19 | Click backstage to continue the connection and then leave the settings manually; Make connection successful, fail or wait for processing                   | Sets the item to receive the same progress; The front desk is not looted; Success continues with access and failure/to be processed with access to details; No duplicate operation                                               | Desktop E2E +UI Time Order                      |
| RDUX15-20 | Release old certificates, installation or connection after the connection has been closed, cancelled or the sponsor has failed                             | Old results do not revive bullet windows, do not jump pages, do not add new items and do not cover new drafts; Clean up only the temporary resources in this case.                                                               | UI Integration + Original Item Intersection E2E |
| RDUX15-21 | Connecting to existing items, adding a new reuse connection or canceling another request                                                                   | Still the same equipment; (a) The original project could continue to be used; Add new proofs that do not participate in the authentication that do not cover the old values; Turning off the successful interface keeps opening. | Real Remote E2E + Host Contract                 |
| RDUX15-22 | Remote projects are offline, clicking on the original project and experience filling/installation; Run another start and recover.                          | Successfully enter the original item and directory without mistakenly entering the new form; Resume directory not requested                                                                                                      | Original project reconnection E2E               |
| RDUX15-23 | (a) Only keyboard operations to pull down, add, switch confirmation and close the device; Overwrite Long Name & Error                                      | Esc, effective on top level interactive syntax, with focus visible and reasonably returned; (a) The status is texted; No operation reduced                                                                                       | Desktop E2E + Accessibility assertion           |
| RDUX15-24 | Light/dark, Chinese/English, normal/ narrow windows; macOS/Windows/Linux Response                                                                          | Use of existing design systems; The correct layout, choice of system catalogue and type of capability; WSL Only on support platforms                                                                                             | Visual evidence + corresponding platform E2E    |
| RDUX15-25 | Web/cellular use of the existing Host project interface and restoration of existing remote workspaces                                                      | Capability doors are disabled, there are no non-existent settings, no browser home directory is misused, no independent remote session is available; Share Host and replayable                                                   | Web/ Cellular Return + Existing Host Contract   |

### Implementation completion threshold

- Code implementation requires type check, Lint, architecture door-bar, task-affected single and corresponding Disktop E2E; Share UIs with remote borders to do the right Web/phone return.
- The record is true. SSH, WSL In this case, the number of people who have been killed has been reduced to 60%. Environmental obstruction must list unverified scenes and cannot be replaced by components testing or old versions of records.
- New E2E A manual review of candidates based on established work streams; Successfully running does not amount to formal/CI access, with a formal promotion and a separate process.
- This delivery is for documents only, checking document structure, references, rule consistency, format and open source constraints; Unexecuted functionality tests are not written as passed.

## Out of Scope

- Rewrite SSH, WSL, Docker's transmission, authentication, installation, upgrade or reconnection; Add ssh-agent, default key, etc., do not confirm capability.
- Introduces a " save but not connect " mode, or uses an unrecognized connection configuration as an added device for the project selection.
- Remote multi-directories, remote project-free missions, modification of fixed directories of built-up remote projects, consolidation of projects by path or migration of historical tasks.
- Redo all visual, sidebar sorting and grouping of the device card, or a screening system for adding a list of large devices.
- Adds a new draft of the item/connect to restart, or inserts the password on the page to return the intent.
- Expand the remote device management capability of mobile phones or common Web, create independent remote cellular connections, or change continuous/replayable borders.
- Redo development of the Server direct entrance, Provider Release, task protocol, workspace identity and storage migration.

## Further Notes

- This release only delivers specifications and does not modify functional codes or perform functional tests; Follow-up implementation is targeted to this paper and will not ready-for-agent Consider it achieved or validated.
- Current round Q1–Q12 The entry point with the test has been confirmed; The chat portal revisions and cancellations for 2026-10-14 have also been confirmed. Before this happens, start with the acceptance of Ben Issue and #21 without revisiting the confirmed decision-making; The draft/annexes do not move equipment across #21.
- [Local Issue engagement](../../agents/issue-tracker.md)Medium ready-for-agent By the text of this article; This document also serves as a complete spec, does not copy another text, nor does it publish remote Issue.
- [Remote Connect UX Index](01-remote-connection-ux-optimization.md) Record the relationship between promissory notes and completed batches. 2026-10-14 Reopen only #21 to implement the new chat portal contract, other sub-vote status and historical evidence retention, without advancing pending ssh-agent Evaluation.
- This post is part of our special coverage Syria Protests 2011.[Connect UX Specifications](../../architecture/remote-device-connection-ux-spec.md) The three-screen generic entry points, the list of mixed discoveries, the directory of success, the location of progress in the sidebar and the relevant statements for closing all drafts are replaced by the corresponding contract here. The original contract continues to be maintained for the five-state, erroneous classification, log, installation confirmation, preservation of the certificate and equipment identity.
- This post is part of our special coverage Syria Protests 2011.[Project navigation specifications](../../remote/project-first-remote-navigation-spec.md)(b) The harmonized catalogue rules for adding entry numbers and manually connecting items without directories, which are distinguished according to the project/equipment management intent of this paper; The reconnection of existing projects, initiation recovery, identity isolation and historical data rules continue to be valid. The achievement marking of the old document and the evidence of the old test do not represent the completion of the promissory note.
- The boundary continues to be based on [R3 Master Specification](../../architecture/r3-source-server-remote-architecture.md)and[Run-time Boundary](../../agents/runtime-boundaries.md); UI Basis[Design specifications](../../../DESIGN.md), local directory selection follows[Existing contracts](../../ui/project-local-directory-picker.md).
- Link accepted scenes to implementation[Case Contents](../../conversation-session-case-catalog.md)and[Overwrite Matrix](../../testing/conversation-session-e2e-coverage-matrix.md), by[E2E Workstream](../../testing/conversation-session-e2e-development-workflow.md) Maintenance of evidence. It's only for receiving and inspection targets. It's not forgery or forgery. PASS.
