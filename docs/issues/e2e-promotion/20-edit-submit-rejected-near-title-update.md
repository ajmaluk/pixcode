# No rerun initiated by editing close to title update

Status: needs-triage

2026-10-19. Only running time is recorded on-site, the reasons for the rejection have not been confirmed and the business code is not changed.

- Example:`conversation-session-fork.test.ts` The third article, "Asistant fork after rerun of edit, shall only copy the edited activistic brancy".
- (b) Formal isolation back-through; Default Playback `pending-promotion-formal-default-160-20261019` , the initial release was adopted with the first two Fork, and the third edit did not require a model.
- `08:21:13.016`: Lexical reads the full text after editing; `.081`: test click submission; `.091`: Click back successfully.
- `.098`:`sendConversationCommandV4` RPC Return; `.101`: Apply Call `resyncConversationV4`. Always keep a new text in the edit box in the video, without an error hint or running again.
- Synchronising folder `.066` Release `session_title_updated`, Sequence is 21. This is close to the time of submission but does not prove a conflict of views.
- Current log only recorded RPC Success. Do not contain commands. ACK; The UI log is not available to confirm the cause under the current construction.
- E2E Read existing after single edit submission ACK Bridge, output structured when rejected status/reasonCode; No automatic re-issuing, nor waiting for the title to be completed to bypass the competition. The by-product of a back-up cannot close this record.

```mermaid
sequenceDiagram
    participant T as title bypass
    participant UI as edit UI
    participant A as session command
    T->>A: Publish title update sequence 21
    UI->>A: Single edit submission
    A-->>UI: RPC returns, ACK reason to be retrieved
    UI->>A: resync
    Note over UI: Edit box remains, no model request
```

Failed video and log is located in `packages/desktop/.e2e-artifacts/pending-promotion-formal-default-160-20261019/`.

Second independent scene:`conversation-session-edit.test.ts` It's... `pending-promotion-formal-isolated-167-20261019`.(a) No request to run again after the first editing of article 1; Title updated on `08:27:31.504` Release, Sequence is 22, then `.527` Call resync. Article 2 of the same document, "Edit later" was adopted. Article 1 adds the same single submission. ACK To assert that failure is avoided by not modifying the number of hits or model responses.

## Moving 52cd1bc1d3

`pending-resume-52cd-167-pending-20261019` Two editors returned to pass. `pending-resume-52cd-b-160-pending-20261019` Three fork re-entry pass; The old editor refused to re-capture the promissory notes on the basis of which they could not be closed.

This round of Fork has failed at another input phase after the cold recovery and has not yet executed the editorial order and needs to be separated from the promissory note. Read-only diagnostics `composer-input-admission.json` Records:`13:34:14.066` and `.166`, Edit `contenteditable=false`, the model selection is still empty, and the test helper has written the hint through Lexical Bridge. The helper lacks editable status access and independent returns also prove that old drafts will be overridden when the use is continuously disabled. Amendments only E2E Helper, wait for real input to be open for writing; No reordering, no business changes, and no amendment to explain the previous editor ACK Unusual.

Amended `pending-resume-52cd-c-160-pending-20261019` 3 Fork returns pass, and the entry is always empty during the original diagnosis confirming the disablement, and this hint appears after the open editing. Relevant helper single measure 12/12 passed without adding a fixed delay or sending a retry; The original editor of the promissory note refused to confirm it.
