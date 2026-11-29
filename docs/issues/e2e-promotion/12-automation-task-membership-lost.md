# Loss of automated attribution for scheduled task execution sessions

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. It's only for this round. E2E, business code not modified.

- Return:[TSL38](../../../packages/desktop/test/e2e/conversation-session/automations/manual-review/pending/conversation-session-automation-run-unread-clear.test.ts). Real Scheduler distribution, model request completed; Provider The transfer is correct.
- Operation evidence:`packages/desktop/.e2e-artifacts/pending-promotion-repair-closeout-final-1-1-20261016-02001f1247/`.`automation_runs.session_id` It's true. `dispatch_status=dispatched`,`error=null`; Task's. `unread_at` It's worth it, but... `cron_automation_id=null`,`meta_json` No, not at all. `cronAutomationId`.
- Impact: no implementation session is available by automatic attribution; The failure to read itself is not missing. This failure cannot be interpreted as the failure of the model to return the data.
- Positioning boundary:[Host distribution](../../../packages/desktop/src/host/index.ts) Already `createTask` Import automationId;[task adapter](../../../packages/services/src/pixcode-agent/pixcodeTaskServiceAdapter.ts) It was also added when it was created. cronAutomationId. There is a need to continue to track where the subsequent index is lost in sync and specific coverage statements have not been identified.
- E2E Use the session ID in the running desk account to continue to verify that the click is not read and to keep the task attribution equal automationId The strict assertion that the result of the job is a normal attribution field.

Receiving and Inspection: Stask retains a regular execution and subsequent index synchronization cronAutomationId; Corresponds to session visible, click UI and index unread simultaneously cleared.

2026-10-17 Rerun `pending-promotion-repair-verified-current-1-4-20261016-02001f1247`: Along `automation_runs.session_id` When the task was found, the UI Task partition still did not have a blue dot, so it did not enter the click clearance step. Database `unread_at` Existence does not equal normal UI projection; The specific reasons for the lack of blue dots are still to be located and cannot be attributed directly to the lack `cronAutomationId`.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-902-pending-20261019` Again failed at the UI Blue Point. Read-only database records at the time of failure show that scheduler has completed, Uror is full, executes task already programmed and unread_at has value; cron_automation_id remains null, Meta_json does not contain that attribution. UI task partition shows "no task at hand". This, at the same time, recognizes the lack of attribution and the list projection anomaly, and it is still not possible to assert the specific causes and consequences of the latter alone.
