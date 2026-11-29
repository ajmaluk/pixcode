# Confirm trust folders before creating items

Status: Achieved, 2026-10-13. Q1–Q3 has been confirmed item by item; User authorization is developed under this programme. (a) To integrate the creation of accesses, the restoration of confirmations and interactive details into the change; For the scope of certification see section 10.

## 1. Feature Summary

| Item                      | Contents                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmed needs           | When a source folder is created, a " creation item" click on the folder must clearly confirm trust before creating it; Create local empty items directly |
| Capability / Change Layer | (a) Project creation directory confirmation; presentation, validation, commit-effect; No new permanence                                                  |
| Working mode              | implemented; First we fill in the failed test and then we get shared creation confirmation.                                                              |
| Source-code baseline      | `842da373332763dd39fec2bebb4f80c817b410af`                                                                                                               |
| Main entrance             | `ProjectCreation` → `ProjectEditor.save` → `IProjectService.saveProject`                                                                                 |
| Scope of implementation   | Create directory access confirmation for process, covering local and remote, and re-use the process desktop, Web/Cellular entrance.                      |
| Do not expand for now     | Hook AutoAuthorization, Endurance Directory Trustable Registry, Migration of Existing Items, Editing New Item Directory, Deep Link, Job Permission Mode  |

For the current project, see[Virtual project specifications](../superpowers/specs/2026-09-09-virtual-project-design.md),[Project rule integration](../superpowers/specs/2026-10-10-session-manage-upstream-integration.md),[Local Directory Selection](../ui/project-local-directory-picker.md). I'll see you at the safe border.[Workspace Hook Trust](workspace-hook-trust-persistent-only.md)and[Project Configure Trust Borders](../security/deep-link-project-trust-boundary.md).

## 2. Clarification Log / Boundary Decisions

| ID  | Decision-making                                                   | Conclusions / Recommendations                                                                                                                  | Status and impact                                                                                         |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Q1  | Whether Trust authorizes automatic configuration at the same time | Only confirmation of this project catalogue visit; Hook still trusts according to the current rules.                                           | User confirmed; Do Not Modify Agent Could not close temporary folder:%s                                   |
| Q2  | Whether or not to duplicate a recreate item in the same directory | Confirm every creation without adding a permanent trust record                                                                                 | User confirmed; Do not add trust storage, move or undo access                                             |
| Q3  | Whether the local zero directory item is bulleted in the window   | Create directly, following the existing default directory rules when first used                                                                | User confirmed; Do not generate default directories earlier at creation                                   |
| Q4  | Reuse remote, create process, Web/Cellular entrance.              | (a) Unanimously confirm the true directory of selected host; Remotely keep the only root                                                       | To be included in this development; A directory for displaying Host, not as a directory for mobile phones |
| Q5  | Restore, edit, add existing remote items                          | The project was also confirmed by the creation of the project. Edit and only add existing remote project portals without adding bullet windows | To be included in this development; The latter two remain current.                                        |

The catalogue recognizes that it serves only the purpose of this creation and does not establish a permanent security mandate. Callers for existing services, CLI, Deep link will not result in a new global directory access mechanism.

## 3. Interactive and state order

1. Users still fill in their names, equipment and source folders; The directory selects to modify only the draft form.
2. Click on "Create Project" to perform the existing table check and restore project selection. Recover the choice to keep the original semantic "recover or continue building" as it is.
3. Local Zero Directory items are saved directly and the existing default directory rules are followed when first used. Freeze on this target when a source folder is available `hostId + roots + primaryRoot + name + restoreProjectId` And then you show the window of trust. The bottom sheet is not operational during the confirmation box opening.
4. This snapshot was submitted after confirmation. Cancels, closes buttons, Escapes, or mask closes back to the original form, keeping names, devices, directories and home directories, and not saving items.
5. Could not close temporary folder:%s Use remote save if the login failed. `created` The result is to re-register and not create or request confirmation of this directory again.

```mermaid
flowchart TD
    A[Edit project draft] --> B[Click to create project]
    B --> C [Verify and existing recovery selection]
    C --> D{Need directory confirmation?}
    D -->|Active folder|E[Show devices and all directories]
    D -->|Local zero directory|G[Submit frozen draft]
    E -->|Cancel/Close| A
    E -->|Clearly click Trust| F[Recheck current draft and request identity]
    F --> G
    G --> H[Necessary remote member registration]
    H --> I[Host saved item]
    I --> J[Local entrance registration and list refresh]
    J --> K[Close form]
    J -->|Registration failed, project results already exist| L[Keep original ID, allow retry registration]
    L --> J
```

Spoken:

- Heading: Single Directory "Does this folder trust?"; Multifolder "Can you trust these folders?"".
- Content: Name of the device and full list of directories; Paths use the same width fonts to select copying, line breaks and scrolling. They cannot only show the last directory name.
- Note: PixCode You can read, edit and run commands in these folders to the extent permitted by the current permission settings. Please continue only when you trust all the folders listed.」
- Main operation: "Trust folders and create them"Use "trust folders and restore" when recovering. Sub-operation: "Cancel."

Use the existing bullet window. Dialog/Button Subjects and size rules, compliance. [DESIGN.md](../../DESIGN.md), the large capsule button in the picture is not engraved. A narrow screen allows the path area to scroll and the area of operation to remain visible; Covers both the Chinese and English languages and the current sub-themes.

The focus initially falls on the cancellation operation, and Tab can reach the trust button. Only trust buttons Enter/Space or click to confirm; Do not use global Enter accept. Undo and focus back to the original creation button. Toggle when the tab hides the parent's form, the bullet window is synchronised and validated as obsolete; Could not continue with the hidden form.

## 4. UI Surface Matrix

| scene / entrance                             | Share realization and draft                                      | Default / Validation                                                                                | Submission and authority point                                         | Patterns and isolation                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Add Sidebar Items                            | `ProjectCreation` → `ProjectEditor` Hold name/host/roots/primary | Following the device default, local 0.5.n and remote 1 root rules; Add confirmation before creation | `onBeforeSave` → `saveProject`; Host Project Library                   | Desktop/Web/Mobile phone sharing; Not affected by other current tab cwd                                        |
| Chat Item Menu "Create Items in This Device" | `ProjectComposerMenu` Yeah, same. `ProjectCreation`              | Preselected remote return devices; The rest is as above                                             | Registration of the same chain of deposit and remote access            | Do not create chats, do not change input box text or attachments                                               |
| New in Remote Project Selector               | `RemoteProjectPicker` → `ProjectEditor(project=null)`            | Use specified host with initialRoots                                                                | Host save and then call back to the registration portal by the old add | It's got to be the same. It can't be just... `ProjectCreation` And a window on the outside.                    |
| Edit Item                                    | `ProjectEditor(project!=null)`                                   | Existing Directory and Edit Verification                                                            | Original `saveProject(id)`                                             | No additional confirmations will be made during this cycle; Shared components need to be clearly distinguished |
| Add an existing remote item                  | `RemoteProjectList`, not a Save branch                           | Original membership and entry identity check                                                        | `addEntry` Do not create remote items                                  | The status quo remains as it is for the current round                                                          |

## 5. Shared And Divergent Behavior

| Watch it.              | Sharing and differences                                                                                                   | This is what it means.                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| UI / Candidate         | Shared editor; Disktop Local System Selector, remote/Web/Host Directory Service                                           | (a) Not modify the directory to select the source; The confirmation list is from the same draft snapshot |
| Default value          | Locally supported empty roots; Remote must have a root                                                                    | Local zero directory is created directly, and a directory still has to be selected remotely              |
| Validation             | A physical check of the Host directory is in place at the time of saving; Trust confirmation is an additional user action | Confirm that no service validation or system privileges are available                                    |
| Commit effect          | Remote preservation of authority project, then registration of the machine entrance                                       | Keep created ID and registered retry branch                                                              |
| Persistence / recovery | The authority of the project remains with the host; UI Provisional confirmation only                                      | Confirmed no new database, localStorage Or resume the agreement.                                         |

## 6. Feature Relationships / State Owners

| Level          | Relationships and evidence                                                               | Reason                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| must-inspect   | `ProjectEditor.save` Validation `ProjectCreation.onBeforeSave` → `saveProject`           | Confirmation of the need to register and write items earlier than remote membership                          |
| must-inspect   | `ProjectCreation.saved` → `remoteService.addEntry`;`ProjectEditor.created`               | Retain semantics completed in two stages and retry the creation without repetition                           |
| must-inspect   | Editor's `epoch` / `alive` / `suspended` ♪ We're going to make sure we get the results ♪ | Old confirmed inability to submit drafts for replacement or exit interface                                   |
| should-inspect | Soft delete to roots project Restore confirmation                                        | Once the recovery target is established, the two confirmations cannot be combined into a default acceptance. |
| invariant-only | Q2 No Permanent Directory Trust Record                                                   | The directory used for other items does not exempt this creation confirmation                                |
| invariant-only | Workspace Hook Trust, Tool Permissions, deep-link Confirmed.                             | This round of directories confirms that they do not write their authorization status                         |
| invariant-only | Cell phone. shared-host / continuous-replayable                                          | No increase Host/Agent, don't change the message to the border                                               |
| evidence-only  | Project creation, directory selection, mobile phone project E2E                          | Override only by actual setup, action, assignment                                                            |

| Status                                  | Draft / Presentation owner                   | Authority own / Submit Droppoint                                                                      |
| --------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Name, Device, Roots, Primary            | `ProjectEditor`                              | `saveProject` ProjectRepository for Host                                                              |
| Target to be confirmed                  | `ProjectEditor` Local snapshots and requests | (a) Not sustainable; Only triggers one submission of a bound snapshot.                                |
| Created result, status to be registered | Existing `created`                           | Remote projects are saved; The remote access to this machine is still managed by RemoteProjectService |
| Hook Trust                              | Existing Hook UI Projection                  | Agent Trust accuracy, keep the status quo                                                             |

## 7. Non-variant to be maintained

- Do not call the creation of the active folder until the user has confirmed `onBeforeSave`,`saveProject` or `addEntry`, do not open workspace, do not start Agent. Processes are still used to select a remote directory connection that has been triggered by the user.
- (b) The presentation of consistent catalogues, submitted catalogues and equipment; The remote directory is not judged by the device ' s name, etc., and is not judged by local path.
- A single operation is prohibited to create again while in transit. Re-use the current request for subrogation and visible state, and repeat it after a step back, without the need for a delay to guess that it is synchronized.
- When the directory is deleted or lost during confirmation, the original Host check-back failed and the draft was retained; No alternative catalogues may be created for this purpose.
- (a) Cancel the non-retention project; A distinction must be made between failure to register remote access and failure to save the project. The program does not add a new automated network to retest, nor is it committed to solving existing ones. RPC The results are unknown.
- Multiple local directories, remote single directories, session cwd unchanged, project organizational status owner, Hook precise authorization and mobile access boundaries to maintain the original contract.

## 8. Codegraph Evidence / Graph Delta

Codegraph returns the current checkout without index; Use this time `rg` Check with source code, no indexing, no claims to have completed the graphic tool depth-2 Impact query. Manually track access, shared editor, host preservation and remote registration of two layers of critical relationships.

| Seed                | Checked Direct Call / Key Path                                                             |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `ProjectEditor`     | `ProjectCreation`, sidebar editing entrance, `RemoteProjectPicker`                         |
| `ProjectCreation`   | New Sidebar, `ProjectComposerMenu`                                                         |
| `saveProject`       | service schema/Catalog verification; Remote Pass `hostId` Route                            |
| `ConfirmDialogHost` | Common confirmation includes window Enter capture; Not directly as a visible trust control |

(a) Graph drift: the original map lacks the capability to create a directory of project creation; This round has been filled with the boundaries of Capability, created bullet windows, confirmed components code seed, and does not rewrite Hook Trust.

(a) confirmed graph delta: the directory confirms only for this creation; Used records are always confirmed, local zero catalogues are created directly, and Hook Trust is independent. Adds a new node's code seeds to the shared creation portal and the realized confirmation component. The development authorization consists of three opening entry and restoration branches; Edits and adds existing items to keep their behaviour.

## 9. Case Planning

Main domain is item UI, workspace/remote (b) Identity, organizational sustainability; Hook permissions as no variable. formal-proof Current focus session turn group, this time do not expand its speakers.

Dimensions: creation/restoration/editing, 0/1/multi-directories, local/remote, trust/cancellation/closure, pending confirmation/store/register retry, Desktop/Web/Cell phone. High-risk combination: Identification of equipment with equipment/draft, concealment of parent forms, double-clicking, retention success and registration failure, equipment with different paths.

| Case ID | Setup → Action                                                               | Guard / Assertions                                                                                       | Status / Evidence                                                                                 |
| ------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| PCFT01  | Two local directories Zoom Click to create Zoom Click Trust                  | Displays all directories; Do not save until confirmation, save the target item                           | Electron E2E Adopted; Real Host Save Back-to-back                                                 |
| PCFT02  | Confirm box open Cancel, X, Escape, mask off                                 | not created; returns the original name, device, roots, Primary; Focus restored.                          | Electron E2E Adopted; Four closures and drafts/focuss                                             |
| PCFT03  | Confirm box open keyboard navigation; Continuous click to create/trust       | Enter does not have global confirmation; One is in the process of submission; No duplicate creation      | (b) Single-directional detection; Desktop Keyboard Interactively See Section 10                   |
| PCFT04  | A remote single directory with a local directory with the same path          | (a) Displaying remote-end devices; Call matching Host, unable to write local items                       | Component and creation of owner single-checking; Real. SSH/WSL/Docker Not implemented             |
| PCFT05  | Confirm to be processed. tab/Unmount/request for replacement                 | Confirm failure, old result cannot save or close new form                                                | (b) Single-directional detection; Hide/unmount in pre-search to overwrite confirmation and remote |
| PCFT06  | The directory after confirmation is not available or remotely delineated     | Error visible, draft retained, no substitute directory generated, no automatic duplicate submission      | (a) Directed single-cover storage refusal; Real breakline/ permission changes not executed        |
| PCFT07  | The remote project returned successfully and the machine failed to register. | Reuse original item ID, only try again, no more                                                          | (b) Single-directional detection; Save once and only try again when registration fails            |
| PCFT08  | (a) A local zero directory; Same directory for another item Create           | Zero catalogues without bullet windows; The catalogue used for other items still needs to be reconfirmed | (b) Single-directional detection; Empty items are not confirmed, existing directory is confirmed  |
| PCFT09  | Create hit-soft-drop item Select to restore trust                            | Reuse original item ID; Untrusted not to restore, not to build.                                          | (b) Single-directional detection; Restore target ID to original value                             |
| PCFT10  | Directory contains untrusted Hook Zoom finished project creation             | The directory confirms that Hook Trust cannot be written or triggered                                    | (b) Source-code border checks; No malicious Hook-to-end scene executed                            |
| PCFT11  | Desktop and cell phone creation portal Cancel/Certify                        | Both saved by the same Host; No Additional Host/Agent; Theme and Long Path Available                     | Cell phone. shared-host E2E Adopted; Touch cancel/confirm, Host/tab Number                        |

Cuts: do not group the subject/language with all the wrong state; is represented by local multiple directories and long long long-range paths. SSH/WSL/Docker The common UI door-bargained section can be used as a repeat example, but evidence of true connection is reported separately. (a) Edit items and add existing remote items for the time being as no-change behaviour; Press Q1/Q2 Excludes permanent directory trust, revokes and configures automatic authorizations.

## 10. Achievement and validation

- `ProjectFolderTrustDialog` Reuse Dialog/Button, separate from the global Enter confirmation box. Confirms that the frame is inside the Real Tree of the DialogContent parent to avoid the delayed external click on the bottom draft of the touch cancellation. The initial focus is on the cancellation button; Paths retain original values, support line breaks and scrolls, and the device name shows the target Host. The existing system is followed by the English-Chinese text and the underlying themes.
- `ProjectEditor` (a) Keep the current draft in closed packages; Synchronize the transit mark to prevent duplicate submission and confirm that the request has been filed. Hidden or unmounted will cancel confirmation, rendering a remote recovery query that has not yet returned invalid. The confirmation is not durable.
- Do not call until confirmation `onBeforeSave`,`saveProject` (b) Registration of entry points; Continue with the old Host Save & & `created` Retry registration. No changes were made to the ProjectService, protocol, database or Hook Trust.
- Create E2E Helper visible clicks on the trust button, not automatically accepted through the generic click tool. Original catalogues are routinely activated with no account number to avoid a false or expired OAuth mask; A narrow screen adjustment is made through Electron BrownserWindow and the sidebar is restored before the authentication list.

Validation executed:

| Inspection                                                             | Results and borders                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root type check, desktop `typecheck:e2e`♪ Lint, architecture changed ♪ | Adopted; Lint is 0 cities / 208 warnings, architecture 0 projects                                                                                                                                                                                                                                                       |
| Single measure of impact                                               | (a) 670 documents / 6521 were first adopted by submitting the opt-in implementation from the point of departure; Only SSH Creates two tests for helper that do not fit the new button, and corrects the corresponding test. Final creation, directory, owner, touch, life cycle and fixture orientation 8 / 101 adopted |
| Desktop Primary Directory E2E                                          | No items written before confirmation are real Host; Cancel/X/Escape/(b) Mask the drafts and focus; Save, refresh/reopen the retention and master directories after confirmation; 1200px English and 390px Chinese, Deep and Light Subjects and Button Hit Check                                                         |
| Cell phone. shared-host E2E                                            | Chrome 390x844 Touching device simulation, local relay/Account folder matching real desktops Host; Reconfirm the draft before it is created; Theme/button hit, Host/tab The number, follow-up tasks and re-opening of claims were adopted. Not a physical cell phone or real external play validation                   |
| Fixture/ Document                                                      | Phones fixure check. Pass, follow the existing ones. metadata/matcher warnings; Specifications 6 are valid for relative references, new feature graph nodes and seeds are valid, and no additional suspenses are added; Competition Review 0 Items                                                                      |

Run product: Desktop and mobile phone run ID are recorded in the overlay matrix. The example is still located `manual-review/pending`, does not automatically correct or incorporate packaging CI. Cross Platform GUI Real. SSH/WSL/Docker With Hook E2E Not in evidence of implementation.
