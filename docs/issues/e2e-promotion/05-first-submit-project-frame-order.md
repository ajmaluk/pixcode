# Item Start List Lines appear before Details Bind

Status: needs-triage

2026-10-17 Turn back to record. Only user requests are recorded, and business realization or relaxation claims are not modified.

- Specifications:[Initial Visibility FSV05](../../task-first-submit-visibility.md) The list is submitted at the same time as the details and the draft frame is not allowed to appear in advance.
- Return:[first-submit-visibility](../../../packages/desktop/test/e2e/conversation-session/composer/manual-review/pending/conversation-session-first-submit-visibility.test.ts). The testing has amended the global branch to explicitly create drafts from the global portal; The global branch passed and the project branch failed.
- Evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-state-1-2-20261016-02001f1247/FSV05-project-frames.json`.32 frame: 30, 31 frame pane remains draft with 1 new sidebar line; The 32nd frame binds the official session, exists and is selected.
- Conclusion: Visible sequences that do not match current specifications have been reproduced. The list exists and the selection assertion is passed, and the failure items are shown in two frames in advance; No, it's not. Provider Neither returns nor the control's positioning is invalid. Specific business status submissions remain unpositioned and cannot be E2E The post is part of our special coverage Global Voices 2011.

Acceptance and acceptance: the true frame-by-frame sampling is maintained, the first formal frame of detail is in the same line, and the number of new lines added to the previous frame is always zero; The global and project portals are cleared separately.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-908-pending-20261019` The project portal and the global portal failed. Frame-by-Fix `FSV05-global-frames.json` 174 frames, and 172, 173 frames are still draft, but the number of new lines is 1; The frame 174 is only for details. The 31st frame, the 29th and 30th frame display lines, and the 31st frame bind details. The line and the selection status of the first formal frame of detail are correct; Failure remains a two-framework of early appearance.
