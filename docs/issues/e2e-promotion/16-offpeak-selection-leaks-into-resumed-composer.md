# Resume dialogue after idle tasks have been completed, Composer still refers to hidden idle time models

Status: needs-triage

2026-10-17 Turn back to record. This round records only operational issues and does not modify business delivery.

- Specifications:[D23/D33](../../off-peak-task/decisions.md) Request idle-plan (a) Only on the automatic execution wheel and not on the permanent session selection; Users used for manual input after final Provider.
- Example:[Inheritance of idle time proxy models](../../../packages/desktop/test/e2e/conversation-session/automations/manual-review/pending/conversation-session-offpeak-subagent-model-inheritance.test.ts). The front-office agent, the back-office request and the caller model and paper assertions were approved.
- Add read-only evidence in `packages/desktop/.e2e-artifacts/pending-promotion-repair-observed-current-1-4-20261016-02001f1247/`.`offpeak-selection-before-background-wakeup.json` Record real UI selected `e2e-upstream / deepseek-v4-flash / high`;`offpeak-selection-after-reopening-completed-task.json` Reopen the record and then turn it into `account:pixcode-offpeak-idle-plan / GLM-5.3 / max`, the slot available is empty.
- Show 'Select Model ' after restarting, send button after input of normal message is not available, request is not normal Provider. The draft is then permanently empty; The retention of an empty draft of a model only may affect the user's choice, but cannot explain why the restoration value falls to a hidden, artificial choice. Provider. There is also a need to track the sources of writing and recovery selected by the resident.
- No re-selecting of models, increased waiting or skipping of regular news claims to cover up the problem. The acceptance should also prove that the backstage calls to keep the current cycle free, and the final post-interview manual message can be used by the user Providerand idle-plan Do not leak to the resident selection.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-912-pending-20261019` Two. offpeak-selection Diagnosis shows again that before the background call, `e2e-upstream / deepseek-v4-flash / high`, when completed, `account:pixcode-offpeak-idle-plan / GLM-5.3 / max`, the slot available is empty. Normal Message Send button not available, request not normal Provider.
