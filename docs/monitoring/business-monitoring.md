# Operational quality control

> **2026-09-11 Current Supplement (Todo129)**: V4 ConservationTelemetrySupervisor consumes real requests fact and reports step/completion. Provider Reconstructed official identity only restores old statistical IDs in the event field construction; Individual/Team Shared Plan Drums, Start is independent, two families share old drums when they're busy. UUID Model name code, usage, attribution, weight and historical data are not extrapolated from unknown identities. Detailed mapping and acceptance. [Todo129](../working-memory/provider-refactor/steps/todo-129-impact-and-cases.md). The following description of "V4 has not yet been received" only represents the state of history.

> ** Status**: Indicator design/historic calibre. V4 `SessionPane` +Projection main link is not yet returned to this article `message_completion` / `agent_step` Aggregation; Old `usePixCodeChat`,`taskStreamEventHandlers` The entry has been deleted. The following fields shall not be considered as currently stable data collection until V4 telemetry is connected and validated.

## Scope (to be added)

<! - Product behavior, session/mission quality, burial event, local statistical display, etc. - >

## Border with non-operational controls

| Attribution to the present document | Not in this document (see [performance-monitoring.md](./performance-monitoring.md)) |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| To be completed                     | Page Performance, JS Error, Crash, RUM, Profiling                                   |

## Reporting and storage (to be completed)

<! -- e.g. /report, angent-observable library, settings page display, etc. -- calibrations and fields are defined by demand -- >

## List of indicators and events (to be added)

### `send_btn`

\_Other Organiser Reads the current logged-in ID screenshot at the time of sending and freezes the results to the current round propt telemetry; Follow-up round `message_completion` The same field must be reused and the account status must not be read again upon completion.

| Fields            | Type   | Whether to add | Annotations                                            | caliber/ Example                                                                                                                                                                                                                           |
| ----------------- | ------ | -------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `plan_status`     | string | Yes.           | \_Other Organiser                                      | `coding_plan` / `start_plan` / `no_plan` / `unknown`                                                                                                                                                                                       |
| `plan_product_id` | string | Yes.           | Backend stability commodity for the current package id | Coding Plan Use Subscriptions `productId`; Start Plan Use the balance interface `plans[]` Activated package for middle-service priority ranking `plan_id`(i.e. entitlement) `subscription.details[0]`); Empty string for no active package |

Set priority is fixed. `Coding Plan > Start Plan > No Plan > Unknown`. Failed to request, still load, protocol not configured or snapshot exceeded TTL We have to report it now. `unknown` I can't be mistaken. `no_plan`. Z. AI Cross-referenced identity field by `providerFamilyDomain` (b) Decisions; This field is used only to select Coding under the current identity field Plan / Start Plan Quick, not as a business field, not following. `message_completion.model_provider` Switch.

Multiple activity stat Plan caliber: `subscription.details` Now carry all active packages and keep service-level priorities, `plan_product_id` Remove `details[0]`(service-order first inactivated package). (a) The service-end adjustment of the package or of the dimension will follow the reverse, which is an explicit calibre rather than an identity jump; This rule is applied when comparing funnels/retentions to this dimension.

### Interface Mode `ui_mode`(2026-10-23)

`app_launch`,`app_daily_active`,`send_btn`,`message_completion`,`agent_step` It's... `event_extra_detail` Carry Strings `ui_mode`:`work`(Offices)`code`(programming)`unknown` (No attribute interface snapshots). Internal `interfaceMode` It's... `office/coding` The border map of the UI burial point only. This means the interface mode at the launch, without extrapolation of the task, without substitution. `ask_mode`, do not change onboarding the syntax of choice.

- Start/daytime using the latest synchronized renderer mode at the time of reporting; The initial context must wait for UI store to be synchronised. The interface switch and cross-window broadcast only updates the existing Main context; The sync link does not generate business events, does not add new rounds of inquiry or changes the daily weight/heart. The switchup for the visible user entry is shown in the following section `ui_mode_switch`.
- Messages are read and fixed from UI store when sent off-limits to telemetry seed; Queue confirmation. ACK Delays, promotion, execution transition mode do not change the snapshot. Complemente with the same value as all step of this message.
- Front/backstage Agent It's not like you can't have a parent's message. No parent's photo (including before father) ACK arrived child) `unknown`, the current window cannot be read as an impostor. The same thing for backstage auto/backstage awakening without interactive seed `unknown`.
- `ui_mode` Missing old calls and invalid values down to `unknown`. Both models were used on the same day, instead of using a single start/live snapshot as part of the day.
- Desktop continuous and mobile phones are closed down for owner, isolation and reporter doors; No new mobile phone is reported for export, no historical/recovery patching mode or news event.

```text
UI store (the only owner of the current mode)
  ├─ Initialization / mode change → platform.syncTelemetryContext → existing Main context → launch / daily
  └─ Send gate pass → seed.ui_mode (fixed) → send_btn → message_completion / agent_step
                                                └─ Associated child step inheritance
```

`ask_mode` It's independent. Agent Executes/authorizes mode, burys a fax session configuration string. The current menu value is `build`(Query before change)`guarded`(self-execution, risk when asked), `plan`(Planning)`yolo`(full visits); `edit`(Auto-editing) Keep history compatible, old agreement accepted `auto`. The configuration is empty and historical data cannot be assumed to be closed.

Acceptance and acceptance: three types of news events sent from both interfaces are of equal value; The new message is used after the change and the old message is the same. Queue confirmation/repeat ACK (a) Not to be restated; Link child inheritance to unknown; Start and use the most recent context and live again and again; No new web request for a mobile phone path; Missing and illicit values are downgraded.

### Interface Mode Switch `ui_mode_switch`(2026-10-28)

The statistical users applied the modal changes at the following three entry points\*\*, not representing the interface from all sources to the total. Organisation `element_name=ui_mode_switch`,`event_type=ck`, reset existing position `event_region`:

| User portal      | `event_region`   | I'll report it.                                                                                                                     |
| ---------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| User Header Menu | `app.profile`    | Select a different mode and apply it to the UI store                                                                                |
| Settings General | `app.setting`    | Select a different mode and apply it to the UI store                                                                                |
| Onboarding       | `app.onboarding` | (b) After submitting the guidance, practical application of the selected model; The cards are only in drafts. They're not reported. |

`event_extra_detail.previous_ui_mode` It's a pre-application model. `ui_mode` is the applied pattern, which is a string. Continue `work`(internal office), `code`(internal coding), only if it is not possible to read the attributable mode `unknown`. For example, the headset menu goes from programming to office:

```json
{
  "element_name": "ui_mode_switch",
  "event_region": "app.profile",
  "event_type": "ck",
  "event_extra_detail": { "previous_ui_mode": "code", "ui_mode": "work" }
}
```

```text
Three user entrances → Read the old value of UI store during operation → Original setInterfaceMode command → Read the actual new value
  ├─ Different from old and new → Existing platform reporting channel → ui_mode_switch
  └─ Same as old and new → Not reported
Initialization / shortcut keys / broadcast / refresh recovery → original store path → do not generate ui_mode_switch
```

- UI store continues to be the only state owner, buried without changing preferences for durability, broadcasting or Agent It's... `ask_mode`. The old value is read while operating, and the closed value of the previous round of render cannot be used. The actual application of each of the different models is reported once.
- Initialize, refresh, re-elect and receive broadcasts across windows. Shortcut switch (including shortcuts in the guide) This round is clearly not within the statistical range of the three entry points; It will actually change the pattern, but it will not report and will not be followed by a similar model. The event could not therefore be used to calculate the total number of switches at all entry points. If the shortcut is subsequently extended, the source calibre must be defined.
- Onboarding closes or simply changes the draft card to not report; It's not a good idea to turn the page. The mode should be saved prior to the heterowise preference, the subsequent saving failure does not reverse the transition that has occurred, and the same value is not restated. Jumping out of date to follow the original product behaviour: reporting only in different modes of practical application. Yes, I do. `onboarding_end` The answer and the way out are still recorded independently.
- Reuse the platform reporter and privacy processing without adding a new round of queries, event playbacks or mobile phone reporting channels. The cell phone Web is still restricted by the original white list of events and does not send the event; Desktop consinouous/ mobile resumes semantics.

Acceptance and acceptance: the origin, type of ck and the back and forth values of the three entry points are correct; Two-way switching using old values in real time; Re-selection, initialization and non-reporting; Onboarding Draft/Closing Unreported, Practical Application Report once; Shortcut keys are not reported outside or inside the guide, and then the same value is saved without supplement, and the next menu switches the actual old value after the change with the shortcut. Interwindows do not repeat and fail to try again. Current Automation Coverage and Unvalidated[Interface Mode Validation](../testing/general-coding-mode-verification.md#interface-mode-switch-site-acceptance-2026-10-28).

### Edit Remittal and Back: `send_type`,`conversation_rewind`(2026-11-17)

There is no separate "session back" command on the desktop side: a return is re-transmit after editing the last user message. `editUserQuery`), `workspaceMode=preserve` I have no idea what I'm talking about. `rewind` (a) With the change in the documentation for the round; The "revocation of document changes" in the summary of the cycle document is another order. `applyFileRewind`, do not interrupt the dialogue.

**Recovered**: editor re-offer did not carry telemetry seed, re-offer did not `send_btn`,`message_completion`, `agent_step`. Now submit to the editor for seed `editUserQuery`, this round is reported as usual; Local TTFT Observation `localTtft`) Maintain the original calibre not included in the editing wheel. When dialogue + file conflicts ACK For accepted, but no new round: not created seed, send a funnel `send_result` Directly set. `blocked`(Submitted by an earlier editor) `send_click` It's been a long time. Configure automatic redeals after reading failed (`handleRetryConfigRead` It's not submitted by the user, it's still not reported.

`send_btn`,`message_completion`,`agent_step` Add `send_type`:`normal`(composer regular send)/ `edit`(editorial reissue). Following the seend freeze, same `message_id` The three categories of events are of equal value; Backstage tasks, scheduled / idle tasks, sweep-of-the-discretion side events do not leave the field, the old client is also missing, and the data side is being processed as a normal dispatch.

`conversation_rewind`(`event_type=result`,`event_region=chat` In the command ACK Later on, it was reported:

| Fields                   | Annotations                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `talk_id` / `message_id` | sessionId / This `editUserQuery`,`applyFileRewind` It's... commandId(New round when re-issuing edit) `message_id`)     |
| `action`                 | `edit_resend` / `file_only`                                                                                            |
| `workspace_mode`         | Edit Redeal: `preserve` / `rewind`; Undo files only                                                                    |
| `result`                 | `accepted` / `blocked`(document conflicting or not actually withdrawn)/ `rejected`(ACK Not accepted/duplicate)         |
| `ack_status`             | ACK Status White List, the rest is `other`                                                                             |
| `blocked_reason`         | `unsafe_files` / `ignored_files` / `unavailable` / `apply_conflict` / `not_applied` / `other`                          |
| `target_message_id`      | Back to the round. turnHeader It's... `sourceCommandId`, link to the previous one `message_completion`                 |
| `target_turn_state`      | The status before the order was issued: `running` / `completedSuccess` / `completedInterrupted` / `failed` / `unknown` |
| `target_turn_files`      | Round turnHeader Number of changes recorded; No record is empty                                                        |
| `discarded_turns`        | Edit re-issue: number of rounds of the target and subsequent intercepted; Undo files only                              |
| `restored_files`         | Undo files only and `applied=true` is the number of documents actually withdrawn; The rest is empty                    |

Target wheel information read from line window before command is issued (ACK This post is part of our special coverage Syria Protests 2011. Only count, count and command ID are reported, without text, path or error. Achieved:`packages/shared/src/conversation-telemetry/conversationRewindTelemetry.ts`, Call Point `packages/ui/src/v4/SessionPane.tsx` It's... `handleEdit`,`handleApplyFileRewind`. Targeted return: `pnpm exec vitest run --config packages/shared/vitest.config.ts`.

### The result of the bullet window is authorized: `permission_prompt_result`(2026-11-17)

The choice on the window was previously authorized. `/event/report`.`permission.lifecycle` fact `decision` It's the only thing that counts. `waiting_ms`; ARMS Clicking on the file is mostly empty, without a tool name and without a keyboard operation. This event record** user selection on desktop bullet windows**: `V4InteractionDialogs` It's... `resolveInteraction` Report once after return (when response to order failed) `ack=failed`, the user will repeat the test; Statistical user selection only `ack=accepted`). Same entry once `ack=accepted` If you're going to be able to do that, you're not going to be able to report any more: the window will not disappear until the snapshot is updated, and the double-clicking / link will be sent another response during this period. CLI Still returns accepted. `failed` / `noop` Not counting the portal (noop from the inbox or gateway board, cannot prove that the response has been delivered), the subsequent response is reported as usual. Hook Response, Rules Direct / Refuse, Timeout, and Web Remotely Controled Answers do not pass here, and are not statistically available.

| Fields                       | Annotations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `talk_id` / `message_id`     | sessionId / The anchor line of the bullet window `sourceCommandId`(with this round) `send_btn`,`agent_step` It's... `message_id` Unanimously; Unable to remove time                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `option`                     | `allow_once` / `allow_project`(This item is always allowed)/ `allow_session` / `allow_full_access` / `allow_switch_guarded` / `deny` / `workflow_refine`; Unknown optionId Press kind to group `allow_always_other` / `other`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `has_feedback`               | Whether non-empty grounds were written when rejecting or Refine (`1` / `0`); No justifications are available. The feedback will be ignored at the time of approval. `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tool_name` / `tool_call_id` | and `agent_step` (a) The same marking; If you do not comply (excessive, spaces, etc.) `other` / Empty                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `from_subagent`              | Request from son angent, answer in the father's speech window `1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ask_mode`                   | Permission mode for session when replying                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `mode_switch`                | The model of the window to switch entrances: `choose` / `fullAccessOnly` / Empty                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `wait_ms`                    | The bullet window appears for the first time in this window to the number of milliseconds answered by the user. Start Press interactionId (a) Toggle sessions, re-mount panels without reset, and try to re-start the original starting point; Use the rendering clock, no. CLI It's... `createdAt`, avoids a remote working area clock deviation. This window has never been shown (e.g., on another task) from the first time. (a) A starting list of up to 256 bullet windows that are closed at the other end, Hook or overtime only for recovery at the upper limit (not cleaned up by the current pending list, tables shared between sessions); The earliest windows still hanging in extreme circumstances will be recalculated from the next show. |
| `ack`                        | `accepted`(includes) `duplicate`)/ `noop`(Ordinance inbox or gateway to determine that nothing is going to happen)/ `failed`. When the other end (cell phone, Hook, timeout) stopped first, it was the first time that the Internet was closed down. CLI Still returning successfully by e.g., e.g., undifferentiated client, and this late response is also recorded as `accepted`; It only happens when both ends respond almost simultaneously. We have to distinguish between what we need. CLI Whether or not it was hit in the result.                                                                                                                                                                                                                |

Achieved:`packages/shared/src/conversation-telemetry/permissionPromptTelemetry.ts`, Call Point `packages/ui/src/v4/V4InteractionDialogs.tsx` Permissioned Boiling Window `onRespond`.

### Reason for tool failure: `agent_step.error_code`(2026-11-17)

Tool failed `agent_step.error_type` I've been writing about death. `TOOL_EXEC_ERROR`(Online failure is about 97% of the value), there's no reason for failure. CLI It's... `tool.lifecycle` Final fact `errorCode`(`ErrorPayload.code ?? type` Already on the state fire, new App with old CLI Also available), the rendering used only the wrong original. Now. `agent_step` Add `error_code`:`errorCode` I'm sorry. `toToolLifecycleEvent` → `PixCodeToolCallUpdate.errorCode` Tool step stop, write to the local white list after it has been merged and the original is not available. `error_type` The calibre remains unchanged.

| Take Values                                                                                                         | Meaning                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty string                                                                                                        | Not a failed tool step (success, resoning, promotion); The old client doesn't have this key.                                                                                                            |
| 27 values for CoreErrorType (lowcase)                                                                               | Naming error codes, such as: `tool_execution_failed`,`invalid_input`,`tool_timeout`,`tool_cancelled`,`tool_not_found`,`permission_denied`,`model_error`,`configuration_error`                           |
| `agent_subagent_unavailable` / `agent_background_unavailable` / `agent_unknown_type` / `agent_child_runtime_failed` | Agent Toolpackage failed, agent error itself revealed as Argentina ErrorCode did not have code                                                                                                          |
| `user_interrupt`                                                                                                    | Backstage agent stopped by user: child session `turn.terminal` It's... `USER_INTERRUPT`(CLI The dead code in the fact that it's only there. Agent Summary step                                          |
| `h<1–4 digits>`                                                                                                     | Tool handler's own digital code (e. g. Edit) `8`♪ I can't find the original ♪ `h8`), or the number code returned by provider. The different tools will be renumbered. `tool_name` And read it together. |
| `other`                                                                                                             | Yes, but not on the white list (e.g. negative numbers, `Error` This is an unusual name.                                                                                                                 |
| `unknown`                                                                                                           | failed without toollevel code: tool that was shut down when the whole wheel failed or interrupted step, failed without code in the old stream                                                           |

- Only `step_type=tool_call` and `status=fail` The step has value. Backstage agent. Agent Summarize step take-out session `turn.terminal` It's... `errorCode`.
- Integer Functions `normalizeToolErrorCode`(`packages/shared/src/telemetry.ts`); Before you go out. `sanitizeTelemetryEventDetail` Yeah. `agent_step.error_code` We'll do it again on the same white list, not on the white list. `other`.
- Known limits (App for first issue only):
  - Handler package `ToolExecutionFailed` When, if Handler goes, `throw createCoreError(..., { context: { code } })` Not back. `ToolHandlerFailure` It's all that's left of it. `TOOL_EXECUTION_FAILED`,`context.code`(if `read_file_not_found`,`write_file_stale` WebFetch. `webFetchCode` Can't get to the rendering end.
  - The schema verification of the tool parameter failed CLI So is Lee. `ToolExecutionFailed`(`validation.ts` It's... `createInputValidationError`), remember `tool_execution_failed`,`invalid_input` Very rarely.
  - Do not send tools denied or denied by Hook `ToolCallError`, step is recorded at the end of the round as a result of a lack of access. `permission_denied`.
  - `conversationTelemetryEngine.ts` It's... `isToolTimeout` In lowercase `tool_timeout` Compared to, uppercase CoreError code does not match.
  - WebFech returns HTTP 4xx/5xx, MCP `isError` And Bash didn't quit this kind of soft failure, step was supposed to be access.
  - Leave the above to the second phase (CLI Side cause code.

Targeted return: `pnpm exec vitest run --config packages/shared/vitest.config.ts`; Desktop E2E `conversation-session-tool-input-validation-provider-content`(schema verify failed tool step belt `error_code=tool_execution_failed`).

### Workflow run: `workflow_run_result`(2026-11-18)

The end of the run-off was gone. `/event/report`:`workflow.lifecycle(run-settled)` fact `status` and `stopReason`, the rendering ends only one summary for each sub-agent `agent_step` We're gonna hit it. `status === "completed"` (a) Judgment, cease and desist from error; There's no sub-agent run that doesn't report. Now. `conversationTelemetryEngine` It's... run-settled One for the branch. `workflow_run_result`(Not dependent on sub-agents) The original sub-agents aggregate is the same.

| Fields                   | Annotations                                                                                                                                                                                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `talk_id` / `message_id` | Start Run-Father/ Start Run-Fact `sourceCommandId`i.e. CLI It's... `launchInputId`), with the round `send_btn`,`agent_step` It's... `message_id` (a) Consistency; Run-only synthesis when the hub is activated id, no `message_completion`                                                             |
| `workflow_run_id`        | runId; Empty string for non-compliance (overlong, spaces, etc.)                                                                                                                                                                                                                                        |
| `status`                 | `completed` / `stopped` / `errored`; I don't know. `other`                                                                                                                                                                                                                                             |
| `stop_reason`            | Only `stopped` Time value: `user` / `model` / `provider` / `interrupted` / `superseded`(with dwf engine) `RunStopReason` Symphony, single-scale synchronisation by source code; Stopped without a reason or a memory. `other`; The rest of the state is empty                                          |
| `actor_count`            | This window is the number of sub-agents seen for this run (in the case of the current window)`actor-spawned` It's... agentId (a) To remove heavy, cumulative recovery; The maximum of 256 runes is tracked. App will count less when opening in the run-off or restarting between the two settlements. |

- ** Every settlement is reported**: sideboard restoration is the same as ResumeWorkflowRun runId, once restored and then cleared; `launchInputId` From the first article of journal `run-launched` Read it back, back and forth. Statistics Run Finals Press `workflow_run_id` Take the last one. Without "first settlement": render count zero after App restart and process exits (`interrupted` The recovery is the main recovery scene; Number of settlements by data side runId Numbers. The same fact re-invested by engine eventId Go stop it.
- AmendWorkflow Change script: Old Run Note `stopped` + `superseded` New Run another one. runId Start anchoring the old run, `message_id` Same.
- `errorMessage` The original is not reported and there is no error code (not in fact). No single agent's success or failure: engine only. actor-created No sub-agents.
- Run without fact: Run started before upgrade (no) `launchInputId`) Runs that have failed at the start-up stage, and runs that have been suppressed only after the process has collapsed.

Achieved:`packages/shared/src/conversation-telemetry/workflowRunTelemetry.ts`, Call Point `conversationTelemetryEngine.ts` It's... `handleWorkflowLifecycle`. Targeted return: `pnpm exec vitest run --config packages/shared/vitest.config.ts`; Desktop E2E `conversation-session-dynamic-workflow-gray-always-on-stop`(Zero agent run stopped by user) `conversation-session-dynamic-workflow-gray-always-on-amend`(Replaced old run with run-out new run-off under the same launch wheel)

### # A little bit of step to the wheel #`assistant_message_feedback.source_message_id`(2026-11-18)

`assistant_message_feedback` It's... `message_id` is evaluated asistant rows entityId and `send_btn` / `message_completion` / `agent_step` I used it. `message_id` The command to launch the wheel is not a set. The data side can only press. `talk_id` The time is close to matching, and it's impossible to step on a model, version, tool failure. Now. `eventExtraDetail` Increase `source_message_id`:

| Fields              | Annotations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source_message_id` | The wheel of the wheel to which the evaluation returns `sourceCommandId`(CLI Remove `intent.sourceCommandId ?? inputId`). Normal send is sent command ID, edit redeal is new command ID ()`send_type=edit` The round. E2E Actual: average round and average round `send_btn`,`message_completion` Tools `agent_step` (a) The same value; Edit the fixture of the re-dealer. Only text. `send_btn`,`message_completion`. Tools `agent_step` Not covered. Wheels sent immediately after / time / free time / queue, `inputId` It is not assumed that there will necessarily be a correlation between the two. When the wheel has no command to attribute it, it's empty. |

- The feedback button appears only in the end of the wheel line (one in each wheel) and takes the lead input from the wheel instead of the wheel: the guide does not start on another wheel, and the wheel 's command is also attached to the wheel command.
- `message_id`,`reaction`(`like` / `dislike` / `none`(c) No change; Cancel feedback `none` The same thing. `source_message_id`.
- The consumer separates the "fields are not empty" from "associated hits" (dp): `feedback.source_empty_share`,`feedback.linked_share`) Check the final payload before extending the guarantee.
- Cell phones are far away from the reporter, and the event is still only sent from the desktop.

Achieved:`ConversationTurnGroup.tsx` Take it. `unit.header?.sourceCommandId` Pass it. `ConversationAssistantTextActions`Yes. `ConversationRowView.tsx` It's... `handleFeedback` Report. Desktop E2E:`conversation-session-v4-rewind-files` PV4-21(Original: English) `source_message_id` It's also a regular dispatcher. `send_btn`,`message_completion` Two tools with Read, Write `agent_step`(Pressed) `tool_call_id` Checking); Edit re-issuing a new reply with a compliment or cancellation, which is equal to editing the re-issuing wheel. `send_btn` / `message_completion`).

### `message_completion`

Agent One-wheel message completes the historical design of the event by the UI side `finalizePromptTelemetry()` When we're all together, we're through. `reportAppTelemetryEvent()` Check in. `/event/report`; The main V4 link is currently not called.

| Fields                 | Type          | Whether to add | Annotations                                                | caliber/ Example                                                                                                          |
| ---------------------- | ------------- | -------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `time_to_first_token`  | string(float) | Yes            | Time from sending token to start, milliseconds             | `firstTokenAt - sendTime`                                                                                                 |
| `waiting_ms`           | string(float) | Yes            | Permissions to wait until user waits, milliseconds         | This round is tool permission request response/Cumulative value of termination                                            |
| `duration_ms`          | string(float) | Yes            | This wall is always time-consuming, including `waiting_ms` | `finishedAt - sendTime`                                                                                                   |
| `request_time`         | string(float) | Yes            | Timetamps sent by users                                    | `sendTime`                                                                                                                |
| `input_tokens`         | string(float) | Yes            | Enter number of tokens                                     | Success has been reported in the age-based Times                                                                          |
| `output_tokens`        | string(float) | Yes            | Output number of token                                     | Success has been reported in the age-based Times                                                                          |
| `reasoning_tokens`     | string(float) | Yes            | Quit counting.                                             | When no value is `0`                                                                                                      |
| `cached_input_tokens`  | string(float) | Yes            | Input tokens for caches in hits                            | When no value is `0`                                                                                                      |
| `total_tokens`         | string(float) | Yes            | Total token                                                | Success has been reported in the age-based Times                                                                          |
| `agent_step_cnt`       | string(int)   | Yes            | Agent Number of steps                                      | The current message is actually captured and reported in the life cycle. `agent_step` Number                              |
| `file_change_cnt`      | string(int)   | Yes            | Number of documents changed                                | Press current cycle fileChanges To heavy path                                                                             |
| `generated_code_lines` | string(int)   | Yes            | Add number of code lines                                   | Based on before/after diff statistics                                                                                     |
| `ask_mode`             | string        | Yes            | Agent Modalities for execution/authorization               | `build` / `guarded` / `plan` / `yolo` Compatibility `edit` / `auto` / Empty String                                        |
| `retry_cnt`            | string(int)   | Yes.           | Current round model/API Number of retries                  | Current connection does not stabilize retry event, default first `0`                                                      |
| `tool_call_total`      | string(int)   | Yes.           | Total number of calls for current round of tools           | Actual exit in current message `tool_call` Step Number                                                                    |
| `tool_call_failed`     | string(int)   | Yes.           | Number of calls for the current round failed tool          | Current message status as fail/timeout Or there is an error `tool_call` step                                              |
| `error_type`           | string        | Yes.           | Failed to group                                            | Success is empty; There's a tool for failure `TOOL_CALL_FAILED`; Other Failures `UNKNOWN`                                 |
| `error_msg`            | string        | Yes.           | Failed hint                                                | Success is empty; Original failed is not empty `[redacted]`, the original text is empty; Use of attributions `error_type` |
| `plan_status`          | string        | Yes.           | \_Other Organiser                                          | Re-use same wheel `send_btn` Freezing value, not recalculated when a decision occurs                                      |
| `plan_product_id`      | string        | Yes.           | Backend stability commodity for the current package id     | Re-use same wheel `send_btn` Freezing value; Unable to confirm empty string                                               |
| `workspace_kind`       | string        | Yes.           | Workspace type for the current round                       | `local` / `remote` by workspace attachment                                                                                |
| `remote_kind`          | string        | Yes.           | Remote workspace type                                      | `ssh` / `wsl` / `docker` / `server`; Empty string when local or unable to resolve                                         |
| `send_type`            | string        | Yes.           | User mode of delivery (2026-11-17)                         | `normal` / `edit`; Non-composer source and old client missing                                                             |

Achieved position:

- Field aggregation: `packages/ui/src/lib/messageTelemetry.ts`
- Complete reporting: Old entrance deleted, V4 to be connected
- UI Report cover: `packages/ui/src/lib/appTelemetry.ts`

### `agent_step`

Agent Step execution event. It's particle size ratio. `message_completion` Less: One `message_completion` Complete completion of one user message and multiple messages can be generated in one user message `agent_step`.

Current only `reasoning` / `tool_call` / `generation` Three step, no new mission step; Tool permissions awaiting pass `tool_call.waiting_ms` Separately, no user questions are posted.

| Fields                        | Type        | Whether to add | Annotations                                                               | caliber/ Example                                                                                                                                                                                                    |
| ----------------------------- | ----------- | -------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `talk_id`                     | string      | Yes            | Session / task id                                                         | By reporting payload `talkId` Map                                                                                                                                                                                   |
| `message_id`                  | string      | Yes            | Current User Message id                                                   | By reporting payload `messageId` Map                                                                                                                                                                                |
| `step_id`                     | string      | Yes.           | This time. Agent The only global id of step                               | `uuid`                                                                                                                                                                                                              |
| `is_tftt_cached`              | string(int) | Yes.           | First token Cache                                                         | There's no sign of stability. Hold it. `0`                                                                                                                                                                          |
| `loop_index`                  | string(int) | Yes.           | Current step in order in this message                                     | From `1` Start Incremental                                                                                                                                                                                          |
| `step_type`                   | string      | Yes.           | Type of current step                                                      | `reasoning` / `tool_call` / `generation`                                                                                                                                                                            |
| `is_tool_call`                | string(int) | Yes.           | Whether or not to call the tool                                           | `tool_call` Yes. `1`, other `0`                                                                                                                                                                                     |
| `tool_name`                   | string      | Yes.           | Tool Name                                                                 | `read_file` / `bash`; Non-tool is empty                                                                                                                                                                             |
| `tool_call_id`                | string      | Yes.           | Tool Call id                                                              | Only `tool_call` Step writing, which is used to relate to the tool's final performance event; Non-tool is empty                                                                                                     |
| `agent_id`                    | string      | Yes.           | Subagent Link id                                                          | Father. `Agent` Step write to the same value as its mirror Child tool; Other step omission                                                                                                                          |
| `duration_ms`                 | string(int) | Yes.           | Current step wall clock time-consuming, including `waiting_ms`            | Step Shutdown - Step Start                                                                                                                                                                                          |
| `waiting_ms`                  | string(int) | Yes.           | Permissions in the current step await cumulative value                    | `tool_call` Press request to response/(a) Termination of accumulation; Other step is `0`                                                                                                                            |
| `generation_tail_finalize_ms` | string(int) | Yes.           | The last package of the text to the end of the mission is time-consuming. | Desktop only `desktop-continuous` General agent `generation` By `task_complete` / `task_error` (a) Writing at the time of the closing; Other step, replayable cell phone recovery, interrupted by tool/debrillation |
| `status`                      | string      | Yes.           | Current step final state                                                  | `success` / `fail` / `timeout`                                                                                                                                                                                      |
| `model_request_id`            | string      | Yes.           | Token 's Model Request                                                    | Current step does not hold current view view                                                                                                                                                                        |
| `model_request_count`         | string(int) | Yes.           | Current Step Composed Real Model Request Number                           | Lord Agent and reQuest is `1`; Front desk child can have a life cycle greater than `1`; No usage is `0`                                                                                                             |
| `token_usage_scope`           | string      | Yes.           | Token caliber                                                             | Lord Agent Request is `model_request`; Front desk child as `subagent_requests`; Otherwise, it's empty.                                                                                                              |
| `input_tokens`                | string(int) | Yes.           | Single Request Input Token                                                | Provider request usage; The same request belongs to only one step                                                                                                                                                   |
| `output_tokens`               | string(int) | Yes.           | Single Request Output Token                                               | Provider request usage; The same request belongs to only one step                                                                                                                                                   |
| `reasoning_tokens`            | string(int) | Yes.           | Single request                                                            | Provider Not returned `0`                                                                                                                                                                                           |
| `cached_tokens`               | string(int) | Yes.           | One request for cache token                                               | Corresponds to the provider Cache read; Not returned `0`                                                                                                                                                            |
| `cache_write_input_tokens`    | string(int) | Yes.           | Single Request Cache Writing token                                        | Provider Not returned `0`                                                                                                                                                                                           |
| `total_tokens`                | string(int) | Yes.           | Single request total token                                                | Provider Visible total, calculate with uniform usage rules when missing                                                                                                                                             |
| `error_type`                  | string      | Yes.           | Failed to group                                                           | Tools failed as `TOOL_EXEC_ERROR`; No, I'm sorry. I'm sorry. Success is empty                                                                                                                                       |
| `error_msg`                   | string      | Yes.           | Failed hint                                                               | Original text is not empty `[redacted]`, the original text is empty; Success is empty, attributable to use `error_type`                                                                                             |
| `error_code`                  | string      | Yes.           | Reasons for tool failure (2026-11-17)                                     | Only value on failed tool step, the rest is empty; White list, please see the 'cause the tool failed'.                                                                                                              |
| `workspace_kind`              | string      | Yes.           | This step workspace type                                                  | Same as `talk_id + message_id` It's... `message_completion` (a) Coherence; `local` / `remote`                                                                                                                       |
| `remote_kind`                 | string      | Yes.           | Remote workspace type                                                     | `ssh` / `wsl` / `docker` / `server`; Empty string when local or unable to resolve                                                                                                                                   |
| `send_type`                   | string      | Yes.           | User mode of delivery (2026-11-17)                                        | Same as `message_id` It's... `send_btn`,`message_completion` Same value: `normal` / `edit`; Non-composer source and old client missing                                                                              |

`step_type` Declared caliber:

- `agent_thought_chunk` Action! `reasoning` step.
- Yes, I did. `tool_call` / Normal `agent_message_chunk` / `task_complete` / `task_error` TimeClose Current `reasoning`.
- `tool_call` Action! `tool_call` step;`tool_call_update` Present. `completed` / `failed` / `denied` Shut up.
- No, I don't. `pixcodeTimeline` And not. `parentToolUseId` Lord anent `agent_message_chunk` Action! `generation` step; Follow-up `tool_call` / `agent_thought_chunk` / `task_complete` / `task_error` Shut up.
- `generation_tail_finalize_ms` Answers only the desktop continuous main link text wraps between the end of the task and the end of the task; Replayable from a mobile phone, or chunk belt if you continue to call the tool after the text and enter a new reference `parentToolUseId` is a tool sub-output, the field is an empty string, avoiding a delay in mixing the next stage of time-consuming, restarting the processing time or sub angent output.
- `agent_message_chunk` For systems timeline (e.g., context control), not included `generation`.
- Model field is real from the current time when step is created `model_request_started` Freeze, cannot last request from prompt to overwrite history step. Provider Provide only the rest level usage, so the complete version of the request is only written until the end of the request for the last model output step, other stages are maintained `0`For more details [Agent Step Real Model and Token](./agent-step-model-token-attribution.md).
- The front desk of Subagent has passed `childSessionId + parentToolCallId` Add to parent message `Agent` Tools step; The backstage Subagent's walk-through message life cycle is not within the current calibre.

Counted fields:

- `activatePromptTelemetry()` When the new message is activated, `loop_index` From `1` Start over.
- Every one `agent_step` Synchronizes the current message's goal at the end of the portal.
- The same. `talk_id + message_id` I don't know. `message_completion.agent_step_cnt` Must be the same as the actual report. `agent_step` Number of articles; The history of the session cannot be scanned or accumulated.

Achieved position:

- Status machines and fields aggregate: `packages/ui/src/lib/messageTelemetry.ts`
- Streaming event access and reporting: old entrance removed, V4 to be connected
- UI Report cover: `packages/ui/src/lib/appTelemetry.ts`

## Multiple Ends and clientMode

Remote workspace and mobile phones Web Remote Control's usage is as high as possible. [Remote scene usage site V1](./remote-usage-telemetry-v1.md); Remote workspace logical session numbering, disconnecting causes and long-term observational connection [Remote Workspace Connection ARMS Custom Event](./remote-usage-arms-telemetry.md).

Remotely controlled burial sites observe only the end of the life cycle and do not change the syntax of the transmission: desktop maintenance `desktop-continuous`Keep your cell phone on. `web-remote-replayable`; Relay No Parsing `rpc-frame`, Web bookle does not add a new independent reporter. The cell phone is actually used with the desktop shared-host ATTachment was successfully created according to which the Bridge was created.

## Achievement of index (code facts, non-standard)

The requirements are finalized with reference only to location, which is based on the code:

- Business site reports: `packages/services/src/telemetry/telemetryCore.ts`(`https://pixcode.uthakkan.in/api/v1/event/report`)
- UI side envelope: `packages/ui/src/lib/appTelemetry.ts`,`packages/ui/src/lib/messageTelemetry.ts`
- Agent Discharged by volume: `apps/pixcode-cli/docs/design/v2/usage-observability.md`(CLI Design spec, not a directory document)
- App Usage Aggregation: `docs/superpowers/specs/2026-06-02-app-usage-db-migration-design.md`(Function spec, non-this directory document)

## Follow-up (2026-09-14): Workstream agent entry `agent_step` / `agent_composition`

spec:`apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md`「Token telemetry for subagents」. Increase in the caliber of fields:

| Fields                                                                      | Change                                                                                                                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `agent_step.agent_role`                                                     | New Value `workflow subagent`(As is already in existence.) `foreground subagent` / `background subagent` No change)                                    |
| `agent_step.agent_id`                                                       | Workstream Agent as `siteId@ordinal`                                                                                                                   |
| `agent_step.workflow_run_id` / `child_session_id` / `workflow_tool_call_id` | Add, only present on the step of the working fluid agent                                                                                               |
| `agent_step.tool_call_id`                                                   | Workstream agent: tool step `tool_workflow_<agentId>_<childToolCallId>`, summary step `tool_workflow_<agentId>_<runId>`                                |
| `agent_step.message_id`                                                     | Workstream agent hangs up on the run-off. inputId (a) Under; Center directly starts a run-only synthesis UUID V7, the message no. `message_completion` |
| `message_completion.agent_composition`                                      | Add `main_plus_wf` / `main_plus_fg_wf` / `main_plus_bg_wf` / `main_plus_fg_bg_wf`: Run notification is slotted when talking about a consumption round  |
| `message_completion.message_source`                                         | Independent rotations inspired by workflow notifications `background_workflow`                                                                         |
