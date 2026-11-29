# Plan Mode E2E Coverage Plan

## Scope

Plan The end-to-end acceptance of Mode is the desktop local `desktop-continuous` User-operated links and provider-visible Quest body, does not target internal realization. Current E2E Use the synthetic DeepSeek fixed model tool to avoid mixing the real model with the semantic assertion that the actual model chooses the tool.

## Existing Coverage

- `conversation-session-tool-cross-product.test.ts` Overwrite `EnterPlanMode` Successfully entered toolbar and non-plan Mode `ExitPlanMode` A simple tool for quick failure to show borders.
- `conversation-session-plan-approval-feedback-user-message.test.ts` Overwrite `ExitPlanMode` When rejected by user input custom feedback, feedback as the real user message enters the next request.
- `conversation-session-plan-file-compact-continuity.test.ts` Overwrite `ExitPlanMode` Plan as it is written after approval `.pixcode/plans`♪ And moving manually `/compact` Passed `plan_file_reference` Back provider-visible context.

## Added Coverage

`conversation-session-plan-mode-capabilities.test.ts` Complete two plan Mode capacity boundaries:

1. `ExitPlanMode` When rejected by the user without feedback, the current turn must stop and should not continue with the tape `ExitPlanMode` (a) A protocol request for tool_result; Common user input is still in plan mode, and in provider-visible Add a plan of motion reminder.
2. Plan Mode Under the same Asistant response, the writing tool must be used when calling the writing tool and then the read-only tool `mode.plan.nonReadOnly` Rejects and does not drop the disc, the follow-up read-only tool must still be executed and the real tool_result returned to the model.

## Out Of Scope

- Cell phone. `web-remote-replayable` It's... snapshot/gap Recovery is not extrapolated from this group.
- Inner trigger for subent `ExitPlanMode` The approval agents were not extrapolated from this group and were classified as subagent. human-in-the-loop Delegate follow-up group.
- Whether the plan file saved failed to block exit plan mode already covered by a single core check; E2E Only normal document continuity after approval by the user is covered.
