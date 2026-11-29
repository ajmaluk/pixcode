# 18: Direct creation of items and selection of existing devices

Status: done

**Parent:** [#15 — Project creation separated from remote connection management](15-project-device-selection-and-connection-management.md)

**What to build:** The user clicks "Project +" to fill in the name, select the device and source folder and complete the project creation. Remote devices are available to browse directly over directories online, offline with a user visible launch connection, and continue to select directories after the necessary confirmations are completed within the project process.

**Blocked by:** [#16 — Independent connection completed in settings](16-settings-connection-completion.md). The promissory note repeats the connection process in which it intends to continue the project operation and no longer maintains another competitive set of connection completion paths.

**Spec coverage:** Q1, Q3, Q4, Q6, Q7; RDUX15-01, RDUX15-02, RDUX15-03, RDUX15-06, RDUX15-07, RDUX15-08, RDUX15-09, RDUX15-17; RDUX15-18 20/21 Covering the link to the promissory note is awaiting cancellation. RDUX15-23 24/25 Cover shared project forms.

```mermaid
flowchart TD
    A[project plus sign] --> B[name, device, source folder]
    B --> C[Select an existing device and do not initiate a connection]
    C -- Online --> D [Add folder]
    C -- Offline --> E [Connect and select folder]
    E --> F [Connection and necessary confirmation within the original process]
    F --> D
    D --> G[Directory selection only updates draft]
    G --> H[Explicitly create project]
```

## Acceptance criteria

- [x] Remove the local/teletype frontscreen and 'Next' for the new item. The first screen contains the project name, the device, the source folder and the creation operation; Local and existing remote items can be saved from this portal.
- [x] Default device to host the current task when it is opened; Use locally when no current task is available. The current task equipment remains offline and is selected and displayed; Follow-up snapshots do not cover the choices already made by users.
- [x] The device drops down to show "this computer", all added devices and state. Contains the identified equipment that is offline and never opened on this machine, does not rely on the open set, does not mix the found candidate and unrecognized Profile. Device identity is not guessed by name or address.
- [x] Select that the device itself is not connected, does not create an item or task. The online device "add folder" to reuse the device's directory capability. The offline device displays the "Connect and Select Folder" before clicking to create the connection.
- [x] (a) The connection progress of existing equipment, supporting documentation, necessary installation/upgrading confirmations and errors are processed in the project process without setting up the new window; The directory view of the selected device was successfully opened, the draft item was not kept and retry was allowed.
- [x] A draft empty catalogue can be replaced directly with equipment; (a) Confirmation of the existing catalogue, acceptance of the catalogue and change of equipment, and retention of name; The device and directory will remain the same after the rejection. The confirmation and the walkback directory shall not result in a partial modification.
- [x] The old device ' s catalogue reading or system directory selection response is not allowed to write in a new draft, reopen the old interface or trigger saving after the device has been switched, cancelled or the draft has failed.
- [x] Local support for zero or more directories continues; Remotes must and can only select a fixed root, and edits that already exists for remote items cannot replace their root. The directory is not available or failed to save the form, and no ghost items are added.
- [x] Select to change the directory only to draft and save items only if you create them in a visible way. Closing this connection does not mean abandoning the original project draft, does not remove the saved equipment, and does not affect the connection to other items shared.
- [x] The shared form retains the catalogue capacity of the Platform; The web/cell phone does not use the browser device as an accessible in-house file system and does not open access to non-existent devices to manage access or create a new independent remote session.
- [x] Form, device drop-down, switch confirmation and directory selection are consistent with the design system, covering keyboards, focus, long device name/path, Chinese/English, current underlying themes and narrow windows.
- [x] Update and implement cross-testing of promissory notes before it is realized, and keep unmoved entry available; The additional equipment to and from the follow-up note and the secondary entry to the existing project are not counted as having been delivered as promissory notes upon completion of the receipt and inspection.

## Verification

- Validation of default values, candidate ranges, on-line/offline device selection, switch confirmation and local/movable project preservation from the sidebar real plus entry; Verify that an "identified but never opened item" device actually creates the item, and not just check that the list is visible.
- Validation of off-line visible connections with real remote links, supporting certificates/select directories after installation; Validate drafts for quarantine and cancellation using the existing UI port delayed directory response.
- Links the promissory slot to the existing project input box, local directory selection and remote project contract testing, covering local zero/multi-directories, remote list directories and invalid paths. Only external behaviour is asserted and the internal state structure of the component is not fixed.
- Implementation of type checks to be completed, Lint, architecture door barriers, impact measurement, corresponding to Desktop E2E And share UI apps for web/cell phone return; Separate records of operational systems, subject matter and remote type of evidence.

## Scope and handoff

- The promissory note only consumes the added equipment and can be associated with [#17](17-typed-remote-device-addition.md) Parallel advance.
- [#19](19-add-existing-remote-project.md) (b) Access to new forms with existing remote project capabilities; Do not remove an existing item entry that is currently available to the user before it is completed.
- Add new devices to settings and return drafts by [#20](20-project-draft-settings-round-trip.md) Completed; Keeps the existing additional connection capability available during the migration without leaving an empty operation button.
- Reuse single project drafts and existing connection processes and do not create new cross-relaunch drafts storage, project database or connection owner.

## Implementation notes

- When Web/cell phone does not have the power of the source, the device is only projected. `remoteProjectService` Host; The absence of management capability cannot be interpreted as the absence of equipment and the consequent opening of equipment to additional privileges. Desktop still uses the recognized Source Fullset.
- The remote directory page of the project process shares the first continuous running hint with the old connecting directory page and displays it before writing it in the original file `remoteBoundaryOnboardingVersion`, failed to show, read and delayed results are not read.
- `ProjectEditor` is the only draft of the name, device and catalogue. `ProjectCreation` Only members of this machine are registered on hand-over. The default device is sampled when the form is first opened.
- Device candidate identified Source Fullset, directory reading and writing follows the selected Host service. Only visible creation is a source registered member of a non-project member; Members have reviewed intergenerationally. Retry the original project ID after a successful remote creation and failure to register the entry.
- The results of the catalogue are inter-generationally verified as drafts. Connecting to fill up, install and upgrade confirmation of existing processes; Temporary release does not affect shared projects.
- #22 Access to unified backstage continues before owner, project connection is used `SSHDialog.allowBackground=false`. This is a power barrier to avoid the old outer layer being removed; #22 Open when it's done, it can't be considered as the backstage scene has gained experience.
- Old VP08 Direct URL fixture does not belong to the Source Selector and is replaced by a dedicated project metadata service to prepare the portal; Follow-up project UI/Deep End execution of regression reservation. It doesn't prove the new Source pull-down.
- TODO(User confirmed hold): True WSL(c) Remotely controlled mobile phone verification; I can't. macOS SSH or share a component unit measurement alternative.

## Verification result — 2026-10-12

- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm architecture:check --changed` Pass.`pnpm lint` Passes (208 already warning, 0 error).
- Based on `26778bf6b4` It's... `pnpm test:unit:affected --base` Adopted: 692 affected documents; Normal Vitast 688 files, 6516 cases, isolation of Vitast 1 files, 1 examples; Node Test Team passed. Add a new candidate for exclusion test `--files packages/ui/test/projectCreation.test.ts` Adopted (11 cases used).
- Desktop Native E2E `conversation-session-project-device-selection.test.ts` 2/2 Adopted, runId `desktop-e2e-20261012104747134-p27975-f98ece7e94e167c8`. Overwrite real sidebars, keyboards, taskless/local/online remote task/offline remote task default device, snapshot refresher, unknown component contract excluded from Profile, local zero/multi-director, invalid directory, identified but no project member SSH Equipment, visible reconnection, equipment replacement confirmation and late cataloguing response.
- Two languages, deep themes, 1440 px/480 px screenshots by actual CSS (a) Sampling after the transition; Creates a button to keep visible. The evidence is stored in the integrated workspace. `packages/desktop/.e2e-artifacts/<runId>/`.
- Remote run product reuse #16 verified and Git tree identical CLI/shared/services/server/rpc/provider/client/CUA release; The promissory UI is constructed from the current source code, followed by a run-by-run check of the five core UIs with the same source map.
- The additional default device prefixes the creation of a real task through public history import and does not send a model request; ScopedServicePort, not adding local service port workspaceIdentity As a remote command.
- Unverified: The user has clearly suspended the true WSL And mobile phone remote control; Other history of migration E2E Not implemented on a case-by-case basis, without adoption. #22 Continue to be responsible for unifying backstage completion/restoration and eventual cross-return; The promissory notes do not have the capacity to receive and receive follow-up tickets in advance.

## Review regression verification — 2026-10-12

- The directory of existing devices and the existing project connection continue to be the only root blow; `connect-device` returns the intention to keep the original item page signer only `add-device` The round-trip settings. The delay snapshot continues wrongly in the background. `entryEpoch` Discarding expired results; The valid entrance still displays errors.
- Project forms and existing list of items are showing errors in border translation equipment removal and connection not available; Keeps internal error codes and other service errors. The component returns to cover the visible text in Chinese, the delay following the cancellation/replacement of the entry and the error of the valid entry.
- Based on `08b88d058f` It's... `pnpm test:unit:affected --base` Adopted: 658 Vitast documents, 6410 examples; 4 Node files, 34 examples. `pnpm typecheck`, Desktop E2E Type check, Lint (208 already warning, 0 error), format check, architecture door ban and two changes E2E the fixture check passed.
- `conversation-session-project-device-selection.test.ts` 2/2 Adopted, runId `desktop-e2e-20261012-115251-590`.(b) The assertion that the directory and active page signage with both intents of the existing item are maintained during the real offline connection and that the settings are not shown; Includes English, Chinese, deep-seated topics, and broad/ narrow window screenshots.
- `conversation-session-project-settings-return.test.ts`,`conversation-session-chat-device-return.test.ts`,`conversation-session-background-connection.test.ts` 1/1 adopted, runId `desktop-e2e-20261012-114912-766`. Covers the new equipment to and from settings, original drafts retained, and SSH/Docker backstage continues and cancels. The two examples of this instalment, the use of which failed to test the status of the English language, were all adopted after amending the language assertion; Early batches are not considered green.
- Evidence copied to integrated workspace. `packages/desktop/.e2e-artifacts/<runId>/`. Eventually. E2E Rebuild Desktop after type check; 5 Key UI sourcemap corresponds verbatim to the current source code and 10 remote packages of Git tree are consistent with the reused validated run product.
- Two Offices of the initial impact test with an example of independent worktree extralinking WASM Failed to be rejected by Vite The correction of local reliance on placements resulted in the passing of the orientation 15/15 and the complete affected runback, without modification of the product or assertion of circumvention. Real. WSL Keep your mobile phones on the user's decision. TODO Not to be remembered as passing.
- Review and correction of the present round: `conversation-session-r3-boundary-ack.test.ts` Yes. macOS Native Desktop + Independent Linux SSH Containers 1/1 PASS; The first item directory browsing shows a hint of no advance consumption when equipment is completed, and the closing, second item and application restarts do not duplicate. Evidence `packages/desktop/.e2e-artifacts/r3-server-review-20261012-boundary/`, the directory tip is checked.
- Share Cellular Host Returning in macOS Desktop + Chrome Mobile Portal 1/1 PASSEvidence. `packages/desktop/.e2e-artifacts/r3-server-review-20261012-mobile-r3/`. The offline equipment registered is available for selection under restricted channels, the project entry is maintained without additional equipment entry and the original project creation/mission durability/reloading is still approved. Account and External Relay Use Existing Loopback Fixture, Main/ Host/WebSocket/Application RPC (a) Maintaining the truth; It doesn't mean that there's a relay or a live phone on the line. The first two instances of the return type error of the client scenes, which locates an account without a door-to-door barrier and a fixture, are only pre-tests, and the product door is not changed.
