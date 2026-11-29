# 25: Create and enter without matching items

Status: done

**Parent:** [#21 — You must choose a remote folder and enter the item after the chat connection](21-chat-settings-round-trip.md)

**What to build:** Users who connect from chat to remote and confirm a folder without existing matching items use folder names as default project names, following the existing creation/restoration and directory confirmation processes. (b) A new draft of the tasks to enter the project after retaining the project, registering the entry and preparing the area; If you fail, you can retry or cancel, not create or send locally.

**Blocked by:**

- [#23 — Select the folder and enter the only matching existing item](23-chat-remote-folder-existing-project.md): provide cataloguing recognition, authoritative matching results, effective operational attribution and complete pathways to the target project.

**Spec coverage:** RDUX21-07, RDUX21-17, RDUX21-21; RDUX21-08, RDUX21-10–12, RDUX21-14, RDUX21-16 . The creation/restoration of branches. RDUX21-22–24 Verify with the routing of the promissory notes.

```mermaid
flowchart TD
    A[user confirmed directory; authoritative read is zero existing matches] --> B[default folder name and remote single directory]
    B --> C [Inherit existing recovery selections and directory confirmation]
    C --> D[remote save project]
    D --> E[Register local machine entrance]
    E --> F [Prepare and enter a new draft of the project]
    F --> G[Manually sent by user]
    E -->|Registration failed| H[Keep the created project ID]
    H -->|Retry registration| E
    C -->|Cancel current confirmation| B
```

## Acceptance criteria

- [x] The creation branch only takes place when the user has confirmed the directory and the authoritative items of the target device have been read successfully and the existing undeleted items match zero; Read failure, directory failure or identity change cannot be considered a zero match.
- [x] The default name takes the selected folder name, the target device and the only fixed root from this confirmation; Users are not required to repeat the same directory, not to use their own directory or the newly generated alternative directory.
- [x] Re-use existing shared items to create and catalogue confirmation; Could not close temporary folder:%s Recover or continue the new project with the option of using the original item ID and not returning silently or covering other items.
- [x] Confirms that the equipment, catalogues, names and restoration targets are consistent at the stage of display and preservation. Embedded directory confirmed cancellation/off/Escape returns the current process and retains the selection, does not submit, does not string to chat to send; Top-level cancellation still cancels the entire remote switch and restores the original target.
- [x] (a) After successful storage and registration, delivery of the actual project ID, Host and root, preparation of the target working area and entry into the project ' s new draft task; Adding a sidebar entrance is not complete. For the first time, the remote project was actually sent manually, and the old target did not receive the message.
- [x] Maintain buttons and keyboard dispatch constraints throughout the creation, registration and preparation; Finish not sending messages automatically. Repeat confirmation or double-click cannot create a project, register an entry or initiate a chat.
- [x] When connecting again from the chat and selecting the same directory, an item has been reused by a matching path of #23 without creating a new directory item because of a duplicate connection; Do not re-heavy the common save interface with a global directory.
- [x] (a) The directory does not have permission, is deleted during confirmation, the device is disconnected or failure to save it, displays the original error and retains the retryable option and does not create a substitute directory or ghost portal; Keeps the original chat draft and the shared device connection when you cancel.
- [x] (i) Retain the returned item ID when the remote has returned to the saved successful and this machine has failed; Retry only to register the created results and do not create or repeat a request for confirmation of this completed directory. Items that have been successfully saved are not automatically deleted by closing.
- [x] Late queries, confirmations, preservations and registrations are not navigated, new targets are not overwritten and expired writing is not initiated after the original request has been cancelled, replaced, hidden or unloaded, or after the Host membership has lapsed; Only the resources that are attributed to this exercise are dealt with.
- [x] (a) Display the existing new limit when the old far end only reads the project; Capacity checks cannot be bypassed through the entrance. The contracts for other visible new catalogue entry points, project identification and historical assignments remain unchanged.
- [x] Creates zero matching from real chat portal and starts remotely E2E, test before realization; Covers also shared recovery/dir confirmation, preservation failure and registration retry. Verifys the number of real projects, ID, single root and the attribution of the first message.
- [x] This note completes the creation of a confirmed language, theme, long path, narrow window, focus and keyboard validation; Based on actual platform SSH／WSL/Docker Environmental Recording Results, Maintenance of Web/ Cellular Capability Dock.

## Verification

- Main path resume chat portal E2E (b) Sharing of project catalogue recognition capabilities; Reconciling the project service contract test for soft deletes and read-only compatibility.
- Maintaining successful, registration failed in the existing service port structure, proving that the same project remains after retesting; No new test specifics API Or an unlimited network to try again to bypass the problem.
- Successfully switching to empty drafts; The original text/annex will be retained only if cancellation or failure is verified and will not add a cross-device move to the current vote.
- Type check completed, lint, architecture doorbar, impact single, promissory note E2E and apply shared UI returns, synchronize case with running evidence. Missing clear platform records, old PASS No succession, no candidate automatically gets access to the CI.

## Scope and handoff

- Not dependent on #24 or #26; Reused #23 Public Completion, Sending and Unbound. Shares real project results with multiple matching branches and does not rewrite global project identities by directory.
- No new permanent directory trust, Hook authorization, database migration, distributed directory uniqueness, draft migration or global network retest mechanism.
- Do not modify or close the father Issue; The promissory note records only the operation and validation of the zero matching path for creation/restoration.

## Implementation decisions

- `ChatRemoteFolderSelection` Confirmed Host/(a) Directory and valid request; Zero matches to share `ProjectEditor`. The form fixes this directory and displays the default folder name; Trust confirmation displays the current name, restores the confirmed project name and does not create an owner.
- `ProjectEditor` It is important to maintain the restoration of choice, recognition of trust, mutual rejection and the slowness of the results that have been created. (a) Pre-storage review requests, Host membership, catalogues and remote capabilities; Save after existing history `enterProject` Drafts for registration, preparation and entry. Could not close temporary folder:%s
- Port testing using established project services and remote access services; The real Desktop candidate for authentication of creation and start-up from chat connection entrances, still keeping pending.

## Verification evidence

- UI/service port red light first completed with zero matching, then shared creation; Late query failure and restoration of name display to keep the return of red and green, respectively. `chatRemoteFolderCreation.test.ts` Article 11 covers fixed Host/root, visible trust, restoration or continuation of new ones, failure to preserve, failure of privileges, double confirmation, read-only capability, registration retesting and expired results.
- Root `typecheck`, Desktop `typecheck:e2e` In addition, the following are the most important examples of the adoption of the article: Affected: 608 files, 6852 adopted, and 1 skipped based on the starting point of this task. The #24 catalogue assigns and shares confirmations 4 files 47 are approved.
- Add a new candidate to check through with the program fixure; Candidatures `manual-review/pending`, does not automatically correct or incorporate the CI.
- The first round is real. SSH Run `desktop-e2e-20261014051020488-p50885-83b993467e37b894` Failure to reach the creation branch at the installation update stage because of the existing waiting auxiliary function; The operation does not count for the creation of a red light or the adoption of evidence.

- macOS Desktop → Linux arm64 SSH Create candidate 1/1 By: `desktop-e2e-20261014055401059-p80988-2f9ef70df764ec75`. Check zero matching default folder name, single root, trust Escape not saved, real remote startup Host/project/task/cwd, this message is not available in situ, reconnect to the same item and only one entry is available, and the remote draft is deleted.
- Article 52 of the #24, #26 catalogue assignment, back-office attribution and shared confirmation 4 was adopted and root type checks again. A light 1440 px and a dark Chinese 480 px confidence confirmation screenshot has been reviewed: name, device, long path and button readable, undefined; A narrow desktop window does not count on mobile phone evidence.
- Promissory note not executed Windows/WSL, Docker transmits the creation branch or entity cell phone; Common Web/cellular remote connection capability doors are closed to shell layers and affected UI returns. This time, it's the same. shared-host or continuous/replayable Contract, not to account for unrun platform PASS.
