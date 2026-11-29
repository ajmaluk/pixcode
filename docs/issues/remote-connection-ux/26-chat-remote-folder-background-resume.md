# 26: Remark directory after back-office connection is completed

Status: done

**Parent:** [#21 — You must choose a remote folder and enter the item after the chat connection](21-chat-settings-round-trip.md)

**What to build:** Users initiate remote connections from chats and choose to continue in the background and can remain on other pages. Only hints for connection completion; Displays the folder selection for the same target device when the user continues with the visible intent and the device is still valid, then enters the item and sends it manually. Expiry or repetition continues to prevent navigation, repeated operation or other tasks.

**Blocked by:**

- [#23 — Select the folder and enter the only matching existing item](23-chat-remote-folder-existing-project.md): Provides a reusable chat directory process, original intent validation, dispatch constraints and project entry capability.

**Spec coverage:** RDUX21-18; RDUX21-03, RDUX21-12–13, RDUX21-15–16, RDUX21-19 Backstage branch of 20 continues. RDUX21-22–24 Verify with the routing of the promissory notes.

```mermaid
flowchart TD
    A[Chat initiated connection] --> B[Continue in background]
    B --> C[User stays on current page]
    B --> D[Connection completed; only prompt displayed]
    D -->|Explicitly continue and the original intention is valid|E[Target device folder selection]
    E --> F[Reuse public project entry process]
    D -->|The original intention is invalid or repeated|C
    E -->|Cancel the entire process| G[Restore the original chat target that is still valid]
```

## Acceptance criteria

- [x] Follow completed backstage connection life cycle and sole operation owner. The backstage continues to be interactive only, with equipment cards/unfinished items still showing the progress and status of the same request, without separate connections or independent recovery processes.
- [x] After a user leaves settings or cuts to another chat, the backstage successfully does not click the directory selection, does not switch the device or item, does not change the current draft, and does not impose a global dispatch limit on unrelated chats.
- [x] Visibility continues to check chat intent, requesting identity, actual source and current connection status; Enter #23 directory selection process when valid, and the user must confirm the directory every time, without skipping because of recent/sole items or online reuse.
- [x] (b) The catalogue confirms the rules for the handover of public project results, preparation and delivery of work areas; Proofs that the only existing item is "backstage connection spect directory enters the project starts remotely", not just opening the bullet window as completion.
- [x] When the original draft has been abandoned, the request has been cancelled or replaced, the member has lapsed, it is late and the old page is not revived and the new target is not covered. Repeat to continue to consume only one valid completed action without reconnecting, registering or submitting messages.
- [x] (a) Failed backstage, needing proof/installation confirmation or using the original error and visible processing portal when the source is disconnected before continuing; It's not a disguise for success, it's not an automatic local cut, it's not a mandatory bullet window break.
- [x] Continue, and remove the directory/item selection to reverse this remote switch in accordance with public rules, restore the original objective that remains valid and show attribution. Undoing the background operation while the user is still on another page does not take back the original chat.
- [x] (a) The elimination of the current exclusive temporary resources only; Connected devices and other items to share session to remain available. Neither failure nor repetition can continue to wrongly clean up shared resources.
- [x] The addition of equipment from the set source remains in the equipment management; The return and clarification of the original project back-to-back will retain their respective completion intentions and will not be taken over by the optional catalogue rules of chat.
- [x] Complete the background with a real chat portal E2E, and write tests before they occur; Use an existing UI/service port to fill in the failure, expiry result, repetition of continuation and sharing of resource boundaries without adding a time-bound query or compensating jump.
- [x] Notifications, continued operation and focus of directory selection, keyboards, Chinese/English, deep themes and narrow windows are available; Physical implementation records for each type of connection and platform. Web/phone continues to use the existing Host and replayable borders without adding a new cell phone connection downer.

## Verification

- Re-use backstage to connect candidate and chat devices to the real access point to validate the results on the current page, original draft, real project/task identity and first message target.
- (b) Covering the backstages and remaining in the original draft, cutting to other chats, invalidating the original intent and continuing; The normal backstage is completed only with notification and visible resumption before entering the visible directory process.
- Rechecks the normal entry set to restore the existing behaviour of the same backstage operation and avoids the omission of the entry simply by authenticating the new notification button.
- Type check completed, lint, architecture doorbar, impact single, promissory note E2E and apply shared UI returns; Sync case with overwrite evidence. The environment was not clearly identified and the candidate status was not automatically changed.

## Scope and handoff

- Do not depend on #24 or #25: a carry-over of the promissory note to the Common Catalogue portal and verify the end with #23's existing project path. The other tickets are completed using the same public assignment, without copying the multi-project selector or creating a form.
- [#22 — Backstage connection and visible recovery](22-background-connection-and-explicit-resume.md) is the basis for the completed act and is not a new block item; This note updates only the target of the chat and the evidence of its counterpart.
- (b) The migration of back-office connectors, authentication, installation, task message queues or drafts across the equipment is not altered; Do not modify or close the father Issue.

## Implementation notes

- The life cycle of the connection is still the same. `remote-connection-flow` The only hold. Root returns the connection visibility notification to its owner; Disables the original draft submission limit when the chat closes, and clearly continues to deliver the actual source to the common directory process and re-limits submission. The intention to return the back-up sync mark is being verified, and is not marked until the successful delivery, which was previously passed by the member readDirectory Retest membership; After await, reread the original draft and the tab identity and replace the entry with the old return invalid. The memoryship is sent to the directory process and the removal cannot be registered as the first time in the mount gap.
- Test seams: There are Composer UIs returning port, real connections running hook, and real chats for backstage candidates SSH Catalogue project starts with a chain.

```mermaid
sequenceDiagram
    participant Chat as original chat owner
    participant Root as returns intent owner
    participant Flow as connection owner
    participant Host as original Host member
    Flow->>Root: Collapse the connection layer
    Root->>Chat: onVisibilityChange(false)
    Note over Chat: Unblock original draft submission
    Flow->>Flow: background completion; notification only
    Flow->>Flow: User continues; verify Source online and request generation
    Flow->>Root: actual Source completion result
    Root->>Root: synchronous checking to prevent repeated continuation; delivered after delivery
    Root->>Chat: canFinish(result)
    Chat->>Host: readDirectory, check original membership
    Host-->>Chat: Current authoritative member
    Chat-->>Root: Current intent and members are valid
    Root->>Root: reread tab and original chat identity
    Root->>Chat: Return to the original owner, open the common directory selection
    Note over Chat: Inherit original membership; no posting until catalog/project preparation is complete
```

## Evidence (2026-10-14)

- UI Red and Green: The assertion that the backstage is still banned after closing has failed first; The member ' s claim of eligibility to remove/replace/late drafts fails first. After completion, 21 items were adopted by Composer; Merge #24 with Composer, project selection, connection flow 128 passes. Existing flow port regression continues repeatedly, delays after cancellation/replacement fail, prior source offline, shared attachment is not cancelled.
- Real Desktop E2E:`desktop-e2e-20261014054619416-p77568-1b2f973228b64db0` 1/1 candidate from the background PASS(61 seconds)Overwrite SSH The backstage is closed to release the original draft, complete the notice only, set card and notice only to continue visibly, the mandatory directory, remove the maintenance of the original text attachments and the online source, the abandoned original draft continues to expire, and the sole item is launched; The settings/item forms/existing project directory entry, back-office authentication failed and Docker transport returned.
- `background-remote-first-submission.json` Check the actual Host, project ID, tag, cwd, workspaceIdentity; The local task list has not increased since its launch, the number of remote items has not increased, and only one entry to this machine is available. 7 An amplogram has been checked, including completion tips, directories, 480 px settings in Chinese and English, and Docker completion.
- The first three rounds of the development archive, which has been positioned as this task, have not been consistent, old candidates have not processed new remote presentations, and testing has been repeated to add retained attachments. (a) Amend the pre-test/assertation, not modify the syntax of the connection product, not delete the source or business database; Keep the rounds of evidence of failure. The third round has been launched remotely, and eventually the whole round is set out above. PASS Yes.
- `pnpm typecheck`, Desktop `typecheck:e2e` This post is part of our special coverage Global Voices 2011. `test:unit:affected --base 833e6dcb4b` Official selection 607/2615 Document: First round of 597 Document 10 failed due to the absence of the Electron path for independent worktree; Fills the local dependent path and only repeats the 10 files, 160 tests are passed. Not running full UT.
- Actual range is macOS Desktop and Linux arm64 SSH, Docker transfer; Not running Windows/Linux Desktop, WSL Or a cell phone. Web/cell phone is not added owner, retain existing capacity to block and shared-host/Replayable seams, integrated shared cell phones returned to mother's mission records. Candidates remain pending, do not automatically correct or incorporate CI.

## Review amendment: failure to complete qualification

Membership failure to read separates from unequivocal invalidity: Root retains the same intention to return, resumes its re-testing, and is connected to low until the call is completed. IO failed to follow the actual reasons for the wrong interface, the obvious retry and the cancellation; The front desk request remains banned and cannot be submitted to the original target if the unselected directory is not cancelled. The withdrawal of the ongoing eligibility results, and the backstage remains closed by the already visible notice.

```text
Connection flow complete → Root checking → canFinish
                     │ Successful and in foreground → delivered → folder selection
                     │ IO failure → retain owner → original flow error/retry/cancel
                     │ Collapse while waiting → flow retains background completion → continue explicitly
                     └ Explicit Cancel → Undo Return Reference → Late Result No Right to Navigate
```

- Evaluation TDD: Complete eligibility IO rejects early closure without error; When the rear stage continued to be visible, it was again closed and refused to request the reopening of the bullet window. Both are retained. RED; The final connection to the low 103/103 test is passed, which also covers the late/failed, visible continuation and repetition of the waiting period for cancellation.
- Real failure returns and backstage returns 2/2 PASS:`desktop-e2e-20261014062429307-p3874-62dc81c125bcbc6d`. Through existing RPC The port failed to read the existing Host qualification, checking the original cause to expand, button/Enter/form not submitting to the place of origin, waiting for definitive cancellation to be delayed until the end of the directory, retrying to enter the directory and undoing the original draft; Then check the real remote startup. Original background candidate continues to cover SSH/Docker and settings/projects, etc. `membership-read-failure.png` Reviewed.
- The first round of malfunctions and remote start-up were passed, but the subsequent menu clicks were overshadowed by the existing project identity hover float; Test to interact with Escape to close the float, and eventually the whole wheel to the above. PASS whichever, does not change the product 's hover behaviour.
- Final root type checks, Lint (209 articles have been approved by warning, 0 error), architecture (0 declaration), fixture, format, and diff checks. Full mission starting point `--base 833e6dcb4b` 615 files, 6965 passed/1 existing sskip; Then only the backstage was added to refuse to return and restore the condition, and the affected blow file was finally adopted at 103/103, without repeating the other 614 documents that had already been produced.
