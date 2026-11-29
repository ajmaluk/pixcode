# EnterPlanMode / ExitPlanMode

## Target

Provide plan mode provider tools so that the model can actively request to enter the plan mode, submit the plan to the user after completing the read-only exploration, and exit the plan mode after the user approves to start implementation.

The first version of PixCode does not introduce integrated functions such as plan file, auto mode gate, teammate mailbox, and dedicated plan model that are not currently available in the runtime. The plan text is passed in directly through `ExitPlanMode.plan`. If you want to introduce plan artifact/file later, you need to extend this spec separately.

## tool

### EnterPlanMode

- Name: `EnterPlanMode`
- Input: empty object `{}`
- Output: `{ message, previousMode, mode: "plan" }`
- Capability: Directly enter plan mode, which is used for exploration and solution design before starting complex implementation tasks.
- Permission: `EnterPlanMode` does not require user approval. If the call is successful, it will switch to plan mode. Enter plan without relaxing the permissions of any tools:
  plan is only tightened above the original mode, see [Plan Mode Approval Boundary](../../../../../../docs/plan-mode-approval-boundary.md).
- Side effect: `sideEffectScope: "session"`, not read-only.
- Concurrency: Unsafe, must be serial. Mode changes cannot occur concurrently with other session mutations.
- fail:
  - Tool execution fails: tool error is returned and the mode remains unchanged.
  - runtime not injecting session mode port: configuration error.

Model visible instructions need to cover:

- For non-trivial implementation tasks, you should proactively use this tool to obtain user consent for the direction of the solution to avoid rework after directly writing code.
- In addition to simple tasks, the following scenarios enter plan mode first: implementation of new functions, multiple feasible solutions, modification of existing behaviors or structures, architectural decisions, multiple file changes, unclear requirements, and implementation methods are obviously affected by user preferences.
- After entering, you can only use read-only tools such as `Glob`, `Grep`, and `Read` to explore, identify existing patterns and architectures, and design implementation plans.
- Use `AskUserQuestion` when you need to clarify the plan; `ExitPlanMode` must be used for plan approval.
- Single line/small number of obvious fixes, clear small functions, the user has given detailed implementation steps, pure research/exploration tasks should not be abused; pure research/exploration prompts to use `Agent`, do not bind a specific agent type to this sentence.
- Model prompts must include positive and negative examples: authentication, database optimization, dark mode, delete button, and API error handling should enter plan mode; README typo, simple debug log, and query routing files should not enter plan mode.

### ExitPlanMode

- Name: `ExitPlanMode`
- Input:
  - `plan: string`: The plan text displayed for user approval.
  - `allowedPrompts?: { tool: "Bash"; prompt: string }[]`: The first version only retains input/output and UI/permission projection, and does not automatically write permission rules.
- Output: `{ plan, previousMode, mode, approved: true, allowedPrompts? }`
- Ability: Submit final plan in plan mode and request user consent to exit plan mode.
- Permissions: User approval is required by default. After approval, the mode before entering plan mode will be restored; if there is no record, `build` will be restored. If it was `yolo` (bypass permissions) before entering, `ExitPlanMode` will directly restore `yolo` and no longer require approval.
- Side effect: `sideEffectScope: "session"`, not read-only.
- Concurrency: Unsafe, must be serial.
- fail:
  - It is not currently in plan mode: stabilization failed, meaningless approval without escalation.
  - `plan` is empty: schema verification failed.
  - User Denied: Return permission denied tool error, keep plan mode.

Model visible instructions need to cover:

- Only called in plan mode when the implementation plan has been completed and is ready to be submitted to the user for approval.
- The tool must pass in the complete plan via the `plan` parameter; the model should not assume the existence of a plan file, nor should it just send an empty input.
- The `plan` parameter is what the user sees during approval and must be complete, clear, and executable.
- Calling this tool in normal mode will request user approval; when entering plan from `yolo`, this tool will directly exit back to `yolo` without requesting approval.
- Only used for implementation tasks that require writing code; do not call it when doing pure research, searching files, reading files, or understanding the code base.
- If there are still unanswered questions about the requirement or solution, first use `AskUserQuestion` to clarify.
- Do not use `AskUserQuestion` to ask "is the plan OK" or "should I continue"; approval is the responsibility of this tool.
- Once the tool results are approved, the model can begin implementation, with priority updates to todos (if applicable).
- Model prompts need to include positive and negative examples: understand that vim mode implementation should not be called; yank mode implementation should be called after planning is completed; if the authentication method of the authentication function is undetermined, `AskUserQuestion` should be used first, and then `ExitPlanMode`.

### Plan file continuity after approval

The current transition implementation still retains the provider-visible input form of `ExitPlanMode({ plan, allowedPrompts? })`. After the approval is passed, the runtime will write the final approved plan original string to `.pixcode/plans/plan-${sanitizedSessionId}.md` under the workspace root; failure to write will not prevent the approved plan mode from exiting, but will only degrade subsequent compact continuity to no plan file reference.

This file is not a new provider-visible input, nor is it a complete plan-file schema; it is only used for compact/resume continuity. When compact is successful, if the plan file exists and is not empty, the runtime will persist the `plan_file_reference` model-only reminder in the post-compact history:

```text
A plan file exists from plan mode at: ${planFilePath}

Plan contents:

${planContent}

If this plan is relevant to the current work and not already complete, continue working on it.
```

In this way, even if you compact immediately after `ExitPlanMode`, the next round of provider context after recovery can still get the complete approval plan.

Projection role: `plan_file_reference` participates in bubbling like other compaction attachments, and the generation order is maintained between attachments (after file restoration, before runtime_mode). When MCS is supported, it enters the mid-conversation system message at the end of user run and does not stay on the user side; when MCS is not supported, it is a user-side reminder.

The current transitional implementation does not include a new plan file retention cleanup. If you need to clean up the expired `.md` in the plans directory based on the number of retention days, you should perform an independent retention cleanup transformation instead of deleting it immediately during compact/session.

## Planning reminder

The main session complete reminder uses a five-stage process; file writing is still prohibited during planning, and plan file editing exceptions are not granted:

1. Initial Understanding: Keep the Explore exploration guide, first search for reusable implementations, and run up to three exploration tasks in parallel.
2. Design: Based on the exploration results, explain the background, file paths, requirements and constraints, and form a detailed plan. There is currently no dedicated plan
   The agent type is therefore designed by the current agent to not prompt calls to non-existent types.
3. Review: Review key documents identified during exploration, check user intent, and clarify remaining questions with AskUserQuestion.
4. Final Plan: Prepare the complete text as the parameter of `ExitPlanMode.plan`. Use context to illustrate motivations, issues, and expectations
   Results; only recommended solutions are given; keep them readable and executable; list key modification paths, repeat patterns only list representative paths; references can be reused
   functions and tools and paths; includes end-to-end verification methods. The model does not create or edit plan files.
5. Call ExitPlanMode: Use the `plan` parameter to submit the complete text; go to AskUserQuestion for clarification, and go for plan approval
   ExitPlanMode, requests approval without using normal text questions.

The short reminder corresponds to five stages; the complete/short reminder still switches according to the existing five user input intervals and every five announcement cycles. User turns are counted according to ordinary user messages in history: real new prompts, background notifications and agent replies that start a new round, interruption marks, and compact summaries are all counted; mid-way messages (including human steers) inserted in the round are not counted in the interval (mid-way messages are attachments, not user turns).
The prompt of the current round is not counted until the model responds to it: the collection before the first request of the round is not counted, and the collection after the tool batch of the round is counted.
Therefore, in the round with an interval of five times, no reminder will be sent for the first request in the round, and only the requests after the first tool batch will be sent; when there is only a text reply in this round,
The reminder is requested at the beginning of the next prompt round.
Both counts only examine history since the most recent `plan_mode_exit`. User input before exiting the boundary and
Planning reminders do not participate in the counting of the new period of planning mode; a complete reminder will be sent immediately when re-entering, and then restarted from the reminder.
Compute intervals versus full/short periods. The body and permissions behavior of the exit reminder remains unchanged.
Complete, short and exit reminders are persisted as hidden reminders like other dynamic announcements (without writing the top-level source),
`runtimeMessage.source` retains `runtime_mode` or `plan_mode_exit`. Join only after saving successfully
Request the history and consume the exit token; cold recovery reuses the existing hydration, retaining the original position, body and count boundaries,
No additional full reminder will be injected due to restart. When these histories are missing from an old session, the first injection rules from when the reminder was missing are inherited.
The approved plan persistence and compact/resume continuity follow the contract in the previous section.

When a child session (Agent tool derived, `taskType: "subagent_child"`) inherits the Plan status of the parent session, only a simplified reminder is received:
Declares that the Plan is open, can only perform read-only operations, and completely answers the delegated query; when the sub-session is visible `AskUserQuestion`, it is prompted to use it to clarify.
The streamlined reminder does not contain a five-stage process, nor does it require `AskUserQuestion` or `ExitPlanMode` to end the round (sub-sessions do not
`ExitPlanMode`, and no more child agents can be derived). The reminder interval, persistence and recovery rules are the same as those of the main session, and there is no distinction between complete and short; when the reminder is resent after compact
Similarly, select the main text according to the conversation type, and the simplified reminder will be resent in the sub-session.
Reason for repair: The child session that inherited the parent session Plan once received the complete five-stage reminder of the main session and was required to derive Explore, and could only use
`AskUserQuestion` or `ExitPlanMode` ending, but neither of these tool subsessions.

## Runtime and events

Tool handlers do not import bootstrap or UI state directly. core injects mode operations through `SessionModePort`:

- `getMode()`
- `getPrePlanMode()`
- `enterPlanMode({ toolCallId, traceContext })`
- `exitPlanMode({ toolCallId, traceContext })`

The runtime implementation is responsible for saving `prePlanMode`, updating `config.mode`, writing the `SessionModeChanged` event, and setting the one-time `plan_mode_exit` reminder after exit. The event reducer must update `SessionProjection.mode` with this event so that snapshot, resume, debug and PixCode app-server see the same fact.

## UI / PixCode app-server

- permission request still reuses existing `PermissionRequested` / `PermissionResolved` protocols.
- The `plan` of `ExitPlanMode` is left in the tool input / result payload, and the existing plan mode tool panel can parse and display it.
- Both desktop continuous and web remote replayable only consume session events/snapshots; relay and main do not save plan mode business status.

## test

- contracts: input and output schema success/failure, JSON Schema projection.
- core: registry exposes two tools; metadata/permission does not pretend to be read-only.
- Permission: `EnterPlanMode` directly allows; `ExitPlanMode` requests approval under the plan mode entered from non-yolo, and directly allows under the plan mode entered from yolo; both will not be accidentally blocked by the read-only ban.
- Permission: Other tools under plan will first pass through the Plan gate and then be judged according to the original mode. The plan is not wider than the original mode;
  Read-only tools that require approval are handed over to the original mode. Non-read-only MCP asks once under build/edit and the allow rule cannot be skipped.
  See [Plan Mode Approval Boundary](../../../../../../docs/plan-mode-approval-boundary.md) for rules.
- runtime: mode=plan after `EnterPlanMode` is called successfully; previous mode is restored after `ExitPlanMode` is approved; mode remains unchanged after rejection.
- events: `SessionModeChanged` can update projection, and snapshot uses projection mode.
- reminder: `plan_mode_exit` will be injected in the next round after exiting, and only once.
