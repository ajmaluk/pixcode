# Error burying point of the session at the new entry for the project

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. As requested by users, this round is maintained only E2E, business logic is not changed.

- Specifications:[TEL11](../../conversation-session-case-catalog.md).
- Recurring: From the project entrance, it was announced that the project would be launched in the first place. `session_create.create_source` The paragraph should read `project`, actual `session`.
- GEN:`useRootWorkspaceActions.startDraftInWorkspace` Leak `createSource`, store with default `session`.
- Code:[Project entrance](../../../packages/ui/src/root/useRootWorkspaceActions.ts).
- Return:[create-telemetry](../../../packages/desktop/test/e2e/conversation-session/telemetry/manual-review/pending/conversation-session-create-telemetry.test.ts). The reservation fails.
- Evidence:`packages/desktop/.e2e-artifacts/pending-promotion-resume-3-20261016-02001f1247/`.

Receiving and Inspection: fixes the transmission from source with common+ case-local Fixture played back through and retained the assertion that subsequent transmissions did not repeat the report.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-907-pending-20261019` Recapture the project entrance. `session_create.create_source=session` Expected to remain `project`. Keeps the original burial site assertion with pending status.
