# 23: Select a folder and enter the only matching existing item

Status: done

**Parent:** [#21 — You must choose a remote folder and enter the item after the chat connection](21-chat-settings-round-trip.md)

**What to build:** Users always choose the folder on the target device after connecting to the remote device from the chat draft of the new task. The confirmed catalogue is a new draft of the project and sends the first message at a remote end when it happens to belong to an existing project. The selection and preparation cannot be sent to the original target; Undo the whole switch and restore and clearly show the original chat target.

**Blocked by:** None (can start immediately).

**Spec coverage:** RDUX21-01–05, RDUX21-08–13, RDUX21-15–16, RDUX21-19–20; RDUX21-14 , and then you can see the folders and the embedded layers, RDUX21-21 \* The present document was not edited before being sent to the United Nations translation services RDUX21-22–24 Verify with the routing of the promissory notes.

```mermaid
flowchart TD
    A[Chat new task draft] --> B[Connect or reuse remote device]
    B --> C[Must display folder selection]
    C --> D [User confirms the directory and reads the device's items]
    D -->|Unique Match| E[Inherit the original project identity and prepare the workspace]
    E --> F [Enter a new draft of the project; the user manually sends it]
    C -->|Cancel or close| G[Restore and display the original chat target]
    D -->|Reading or verification failed| H[Display reason; can retry or cancel]
    E -->|Preparation failed| H
    H -->|Cancel| G
```

## Acceptance criteria

- [x] The first page contains no draft items, there are already local drafts and there are remote drafts of items entering the same process from the Real Chat project menu; The original "Return to original chat, show only the creation of items in this device" is no longer a successful endpoint.
- [x] The folder selection is displayed every time the connection is successful or the online device is reused; Equipment is not automatically opened when there is only one item, recent items or items in the original draft. Path input, jump, directory browsing and hidden directory controls follow existing capabilities and target devices and paths are clearly visible.
- [x] Matching existing, undeleted items to the actual source/host with the precise fixed root after confirming the directory; Remote determinations are not replaced by the same name path as the in-house file system, display name, parent directory, path prefix or another device.
- [x] (a) Retain the real project ID, root and historical assignment on the only match, complete the necessary entry registration and the preparation of the target working area for the new draft of the project; You cannot simply refresh a list or automatically open a history session.
- [x] When this front-office switch is not completed or cancelled, the sending button to initiate the draft, Enter and other existing submission portals cannot send messages to the old target. Prepare to complete normal delivery only and not automatically; The actual Host, the project and the implementation directory are all selected remotes that are sent manually for the first time.
- [x] Invalid paths, non-directories, unauthorized, failure to read the item, failure of the directory after confirmation and interruption of the preparation period show the actual cause and allow retry or cancellation; Failures do not match zero, do not create alternative items and do not cut back to local sending.
- [x] The cancellation, closure and Escape of the top-level folder selection undo this remote switch, restore the original target, original draft and reasonable focus that is still valid and clearly indicate the target. (a) Embedded bottom pulls will only close the current layer; The "selection later" does not leave a remote project-free state that can be sent.
- [x] The original target is a local project/local project/maritime project that can be returned correctly when the connection is cancelled before the connection. Local non-item chats continue to be available after the cancellation is expressly cancelled.
- [x] Only this temporary attachment will be released and established equipment connections, equipment records and other project sharing sessions will be maintained. Repeated confirmations or duplicates do not create new duplicate entries.
- [x] Switch drafts, replace connection requests, cancel, remove or unmount late connections, directories, project readings and workspace preparation results cannot reopen old interfaces, cover new targets or release shared resources; Keeps the requested identity with the owner, and does not need to synchronize it over time.
- [x] Sets the equipment addition, reconnects the original project, continues the existing task and maintains the original completion rule; Read only the old remote end and continue to use existing items. Common Web/cell phones do not appear at entry points beyond shell capacity, with the Host and continuous/replayable borders remaining the same.
- [x] From Real Menu E2E and certify that the original non-project path is submitted locally in error before the amendment is effected; Tests to check the actual first message attribution, number of items and historical identity, and cannot only assert button styles or local backshows.
- [x] This note completes the validation of the corresponding Chinese/English, deep subject, long path, narrow window and keyboard; SSH／WSL/Docker and the operating system record the actual support and scope of implementation and do not substitute narrow desktops for mobile phone evidence.

## Verification

- Re-use existing chat device to and from main tailorDesktop E2E, using real remote connection and project data; Successfully switch to empty drafts, and cancel/fail against original drafts with content to verify the reservation.
- Repeats the existing remote project scene to verify that the re-opening is repeated, that it matches different devices with different paths, that it has the same name prefix and that it does not miss the parent directory. Delay control and preparation failure with established UI/service port, no new test-specific product API.
- When the draft preheating may have been created to run, the assertion should have been that "no message of this article was submitted to the original target" and could not have been replaced by "no local runtime".
- Type check completed, lint, architecture doorbar, impact single, promissory note E2E and apply shared UI returns, update scenes and overwhelm evidence. Candidates maintain the existing vetting process; The missing environment is well documented, and the father's vote is not used PASS.

## Scope and handoff

- If the result of the completion is to be handed over, the user path will be fully connected to the current ballot box so that the existing intent is to deliver the actual equipment, catalogues and project results; No new second draft, connection, database migration or broad framework.
- [#24](24-chat-remote-folder-project-choice.md),[#25](25-chat-remote-folder-create-project.md),[#26](26-chat-remote-folder-background-resume.md) Multiple matching, zero matching and backstage continuation, respectively. They are handed over to the same directory for confirmation of results, valid request attribution, dispatch restraint, cancellation and project entry capability; Do not copy another connection/transmittal chain.
- Multiple matching and zero do not count for the completion of promissory notes and must remain non-sendable, re-selection or cancellation during the handover, without automatic selection or ad hoc construction of a follow-up ticket. The completion of the father ' s specifications required four votes.
- The draft/annex, which covers the movement of equipment and conflict management, follows the current practice and is not carried out by the promissory note. Do not modify or close the father Issue; The promissory note only registers its own performance and authentication status.

## Implementation of the agreement

The chat menu holds the current switch intention and directory selection; Root continues to hold connections and workspace readiness. Composer only receives the submission blocking projection for menus, and does not copy drafts. `CreateTaskOptions` Adds the ender internal validity and failure backlink: Root rechecks the initiation intent before preparing and navigating, and can retry after the error returns to the directory process. Device members verify as membersship; The project matches the read destination Host authoritative list, using the precise path of the fixed root, without calling the own path rules.

```text
Chat intent → Connection → Directory confirmation → Authoritative project matching → Registration entrance → Root preparation → New project draft
   │                  │              │               │
   └─Cancel/Change draft────────┴─Old results invalid────┴─Not navigable────────┘
```

### #23 Implementation and validation (2026-10-14)

- Candidates `packages/desktop/test/e2e/conversation-session/remote/navigation/conversation-session-chat-remote-folder.test.ts`: Real chat menu, SSH Connect to online re-entry, un-project/tele-draft cancellation, mandatory directory, button/Enter/form submission ban, invalid long-path error, sole project launch, re-check directory retention and historical task identity, non-repeated entry.
- Update `packages/desktop/test/e2e/conversation-session/remote/navigation/conversation-session-chat-device-return.test.ts`: Local project drafts failed to retest, connection cancelled before and after, body/annex/original task attribution, and directory windows and focus for CEFX deep theme x 1440/480px.
- Real. RED `desktop-e2e-20261014044755117-p28723-fd57f544f073042f`:`old-local-submission.json` Proves that the old process submitted this message to the local non-project task after the connection. GREEN `desktop-e2e-20261014050039448-p42395-acef074fec4b900a`: two candidates 2/2 passed, host/project/task/cwd/identity see `remote-first-submission.json`; An amplogram of the delegates has been reviewed.
- UI/service port returns a different host, parent directory, prefix and deleted item not mismatched; List error and preparation failure do not release the door-bar; Late after cancellation, the old request for Store to submit to React rendering lapses; The failure of attachment to bind members and projects only releases exclusive resources. The old remote read-only directory views continue to go through the remote file service, and the Windows path rules are determined by the remote platform.
- Field range: macOS Client Linux arm64 SSH. Docker, in this round, as exclusive. SSH Sixture, not counting Docker transmission acceptance; WSL/Windows/Linux client and physical mobile phone not implemented. The shared web/cell phone shell capability door is disabled to keep UI back, and after integration shared cell phones return to the mother's mission record.
- Multi-project selection, zero creation/restoration, and back-stage visualization continue to be carried out by #24/#25/#26, respectively. Candidatures are still pending and do not claim manual clearance, formal or CI access.

- Required code check: `pnpm typecheck`,`pnpm lint`(209, warning, zero error)`pnpm architecture:check --changed`(0 video), candidate fixure check, diff and format self-checked. The scope of the impact is 607/2615. Document 606 was first adopted; The new submission/render gap asserted that the file 16/16 was adopted after the amendment failed in the in-transit test of the old component that had been loaded. The result of the merger was 6841 tests passed and 1 existing skip; No full expansion.
