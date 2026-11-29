# Task-scoped composer drafts

## Background

The non-sent status of the chat input box must be separated from the task, rather than following the example of the current component. After the user enters text, adds attachments, or context chip, cut to B task, then cut back to Atask, and should see A's own draft; It's the same thing as B table.

## Cache Border

- Workspace in isolation `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
- Draft field use `taskId`; New \_Other Organiser `null`, map to `__draft__`.
- Composer datter: Text, common attachment, code submission, web integration context and local review.
- Restart the desktop end first JSON Snapshots, maintain memention / token node; Returns to plain text when old drafts or snapshots are missing.
- Focus, drag, highlight, hinting enhancement UI does not enter the draft cache in a moment.

## Durable rules

- Current renderer RAM press workspace/task Save independently, toggle the task, unmount, hide the page, enter/exit the editor's editing, and start the task program.
- Composer Edit State (Cyber)[Composer Edit State](composer-edit-mode.md) During the period, the original draft (including draft-level model, reassoning, mode, Plan(b) Suspended as stash, the goal of permanence remains stash; Do not edit content localStorage. Recovery after cancellation or submission successfully; Refreshs or restarts to discard the edit and only restores the original draft.
- Enter thermal path only to update Lexical, local ref, body empty and review, not to write parent draft state or localStorage; Windows IME The same boundary is observed in the middle of the situation. The complete draft is entered in a silent window at 350 ms, or toggle task, unmount/hidden, prefill/queued Edit, start-up program, save or clean up the latest text after sending failed/successful border consolidation, and avoid large attachments, long text and multiple drafts scope causing high frequency heavy rendering or simultaneous storage for writing.
- Submission, switching mode/model and life cycle flush must read the current when silent window does not arrive Lexical/ref the most recent text in the text; Sending door-bans, actual messages, Prompt History, `submittedDraftText` The same Lexical snapshot must be returned to the dispatch service, and it cannot be returned to expired in the middle of the command `textRef`. The normal scope key must be verified at the same time as the non-repealable incarnation, A1BA2 after the normal scope return cannot be overridden with the A2 because the key is again identical. The normal delayed callback for the old scope is still from current-scope Guard refuses, only the one-time lifecycle group captured by the scope effect setup can write back to its endurance target and never update the new scope state. Sending services must capture the submission of an incarnation, durability goal and text content while claim; Failed only to return to the original scope when there is no new body after that scope, and release the disk inhibition as soon as it is completed. accepted/duplicate/authoritative Revision is the only way to solve the problem. rejected/failed/discarded (a) To reinstate release, which remains the subject of this submission; Query unknown indicates only that it is not hit and does not close the submission. Only the final text will be published in the parent draft; The candidate stage does not project the text by text, but only updates the submission control raw/trimmed Boolean states, keep the candidate button behavior. task/workspace Toggle, hide or unmount visible life-cycle boundaries must read the current Lexical candidate snapshot directly and save through the persistent target captured by the old scope. React text ref cannot be lost because it has not been updated. Candidate stage allows only the initial input Timing signal without the text, to be maintained `input_first_char_time` Control caliber.
- Restart desktopend localStorage Small JSON Cache; Key must contain workspace key and avoid a remote workspace with a path string.
- Normal attachments can only be used to re-extend references: `localPath` The annex to the document could be restored; No browser to restore path `File` Do not copy to application storage, restart and discard and prompt the user to re-add.
- task removes or sends a successful draft to clean up the corresponding draft to avoid the continued presence of old attachment references in subsequent sessions.

## Submission and referral to inquiries (2026-10-28)

Sending and restoring queries can go hand in hand: Host is still preparing to send, but it is not possible to send them. CLI Query can be returned first `unknown`. It does not prove that the command has failed, does not send a terrorist resolution, does not delete a confirmation record or close a subscription. Record continued by accepted/duplicate, clearly failed, authoritative projection or existing TTL (b) Closure; Do not automatically reissue.

The draft service is... claim/restore/finalize The only state of the owner. Finalize only performs once; The transmission that is late after success cannot be restored to the text that was sent. Composer no longer maintains claimed/resolved/settled Three sets of symbols. ACK (b) The same clearing entrance as the authoritative projection, sending Promise, and so on; The local slash without command successfully continues to use the portal. Spope incarnation, text review and frozen Lexical snapshots continue to protect new inputs. Unmounting the reset body of the remounted body continues to repeat the existing module-level settlement of subscriptions without adding a protracted state or timer. The first accepted navigation must use the handover result of the draft owner: the original scope does not perform expired navigation and does not modify the new draft; Mandates accepted remain as they were ordered.

```text
Submit → claim → wait for command result ── unknown → keep pending confirmation
                         ├─ accepted / authoritative projection → finalize once
                         └─ Explicitly reject → restore + release
Transmission exception → Restore the original text but keep it for confirmation → Late acceptance can still be settled
```

Return CST01–04: Natural single emptiness of Enter and placeholder; Query is successful on first-come, first-served; Continue to enter during dispatch; New drafts are isolated after they are removed during the delivery. Desktops use the same settlement code as mobile phones; Ender Line Break/Button Send, continuous/replayable The syntax of the transmission remains unchanged. ACK Missing and re-staggered continue by R3A-B-07 Scene validation. CST05 Start emptied from placeholder via the actual Web pair to verify the cell phone button and keep Enter line break and deep and shallow themes.

## Enter a response regression (%2)ZCT-2112490732581797888)

Windows Chinese input methods generate multiple updates before a candidate submits. 2 full texts, submissions before and after the sequencing of each update `SessionPane` Draft and read and write the whole copy localStorage It's gonna block the renderer, in the form of words and retreats of about a few hundred milliseconds. Input display by Lexical DOM Direct responsibility; The parent draft only receives final snapshots of the merger.

```text
Character / backspace / IME intermediate → Lexical + text ref + revision
                                      │
                                      ├─ raw/trimmed Boolean → send control status
                                      │
                                      ├─ 350ms silent → current-scope commit
                                      │
                                      └─ scope switch/uninstall → scope-bound lifecycle commit
                                                               │
                                                               ▼
                                                   Write only target scope draft
```

Returns must cover normal characters, dropout, final submission, task/workspace Switches, windows hides/dismounts and sends successfully/failed. Unit doors are disabled from the number of times a parent is submitted and stored for writing, and the time is not associated with the machine; Windows Run with a valid button key-to-paint Distribution, long-term tasks and CPU profile. CLI/session Log does not contain renderer input, React committee or paper, and cannot be used as a separate input for Cardon.
