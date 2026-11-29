# Overlimit image upload hint to expose internal error code

Status: needs-triage

2026-10-17 Turning back and release confirmation. Only operational deficiencies were recorded and no changes were made to the operations to achieve them.

- Example:`packages/desktop/test/e2e/conversation-session/attachments/manual-review/pending/conversation-session-oversized-inline-image-attachment.test.ts` It's... T04.
- Recurring: Paste 21 MiB in the draft with an unchannel path PNG File.
- Actual: attachment entry `failed`, both the accessable tip and the retry button header are " Upload failed: oversized-inline-image-attachment, does not indicate the size, size or filename of the picture.
- It is anticipated that: T04 Requires to show the picture before sending with too much error, to keep the text and attachments and not to create user messages, and not to send model requests.
- GEN:`chatAttachmentErrors.ts` Construct using internal error code `OversizedInlineImageAttachmentError`;`v4/composer/useComposerAttachments.ts` The upload failed branch puts the error message directly in `uploadError`, there is no localized hint converted to attachment size.
- Operation evidence:`pending-promotion-repair-upload-final-1-1-20261016-02001f1247` It's... `E2E_OVERSIZED_ATTACHMENT_STATE` Keep Truth DOM, fail state and hint text. Same document T05 Passed, real big picture home path sent off-link base 64.
- Specifications:[Annex Boundary T04/T05](../../conversation-session-case-catalog.md). Retains the original hyphenation and asserts that internal codes are not accepted as user-oriented tips.

Acceptance and acceptance: the same paste shows an understandable image overstretched hint; Sending to keep disabled, text and attachments, Provider No increase in requests.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-913-pending-20261019` It's... T04 I'm not sure I'm going to be able to do it. `E2E_OVERSIZED_ATTACHMENT_STATE` Show attachments as failed, anert and retry buttons still display "Upload failed: oversized-inline-image-attachment". T05 This machine's path is sent through.
