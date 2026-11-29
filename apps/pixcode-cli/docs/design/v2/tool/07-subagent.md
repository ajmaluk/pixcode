# Subagent Tool

The model visible tool name is `Agent`, and the historical alias is `Task`. This design document is called `Subagent`, but the implementation needs to retain `Agent` as the model visible tool name, consistent with the agent configuration, transcript and SDK events in the compatible Claude Code plug-in ecosystem.

## position

`Agent` is not an ordinary function call, but a small agent runtime entry. It selects an execution form based on input:

| Form | Trigger condition | Description |
| ------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| fresh subagent | Specify `subagent_type`, or omit `subagent_type` when fork is not enabled | Create a new independent agent dialogue, and only get this `prompt` and the agent's own system prompt |
| fork subagent | fork gate is enabled and `subagent_type` is omitted | The child agent inherits the parent session history, system prompt and precise tool pool for prompt cache sharing |
| background subagent | `run_in_background`, agent definition `background: true`, coordinator, assistant mode, fork gate or proactive force; the Agent tool is always in the background when the PixCode switch is on (default) | Return the task reference immediately, and re-enter the main session with a notification after completion |
| worktree subagent | `isolation: "worktree"` or agent definition comes with worktree isolation | Run in temporary git worktree. After completion, no changes will be automatically cleaned up, and changes will retain the path and branch |
| remote agent | `isolation: "remote"` | Remote environment execution; PixCode currently does not support |
| teammate spawn | `team_name` and `name` exist at the same time | This is an agent team/swarm, not an ordinary subagent, and should be handled as an independent tool or independent mode |

Key boundary: Ordinary subagent is not an OS sub-process. Instead, it creates a new sub-execution context within the same process and then runs a new query loop. External processes, tmux, in-process teammate and remote agent belong to the agent team or remote task branch and should not be confused with ordinary subagent.

## Enter contract

Visible basic inputs to the model:

| Field | Type | Required | Description |
| ------------------- | --------- | ---- | ------------------------------------------------------------------------------------------ |
| `description` | `string` | Yes | A short description of 3 to 5 words, used for UI, task state, activity copywriting |
| `prompt` | `string` | Yes | Task text for the child agent |
| `subagent_type` | `string` | No | The agent type to use. If omitted when the fork gate is closed, it will default to `general-purpose`. If omitted when it is opened, fork will be triggered |
| `run_in_background` | `boolean` | No | Request to run in the background. The schema will hide this field when background tasks are disabled or fork gate is enabled. PixCode does not expose this field when the "Agent always runs in the background" switch is turned on (default), see "PixCode Current Implementation" |

Visible inputs to the `Agent` model do not contain invocation-level `model` overrides. Old transcripts can retain history
`model` field, but the current input schema will ignore this field; the child runtime only consumes Settings or Markdown
Define the parsed Agent profile model.

Extended input:

| Field | Type | Scope | Description |
| ----------- | ------------------------ | ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `name` | `string` | background subagent or teammate | Give the spawned agent an addressable name. The background subagent can be continued via `SendMessage({ to: name })` |
| `team_name` | `string` | agent team | Used with `name` to trigger teammate spawn. If omitted, the current team context will be used |
| `mode` | permission mode | agent team | Mainly used for spawned teammate, such as `plan` mode. A normal subagent should not treat it as a subagent permission override |
| `isolation` | `"worktree" \| "remote"` | subagent | `worktree` Create a temporary git worktree. `remote` is not currently supported |
| `cwd` | `string` | gated | Let the child agent run in the specified cwd. Requires absolute path and is mutually exclusive with `isolation: "worktree"` |

PixCode needs to make schema gating the result of capability negotiation instead of scattering feature flags in the tool. The absolute path of `cwd` and the mutually exclusive relationship with worktree should also be entered into `validateInput`, not just in the prompt description.

## Output contract

There are two main types of public output schema:

| `status` | Fields | Description |
| ---------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `completed` | `prompt` plus `agentToolResultSchema` | Synchronization completed, return sub-agent final text, usage, tool use number, time consumption and `agentId` |
| `async_launched` | `agentId`, `description`, `prompt`, `outputFile`, `canReadOutputFile` | The background is started successfully, and the result is returned later through task notification |

There are two internal branches:

| `status` | Description |
| ------------------ | ------------------------------------------------------------ |
| `teammate_spawned` | team/swarm branch, returns teammate id, name, team, pane and other information |
| `remote_launched` | remote branch, returns remote task id, session URL and output file |

`agentToolResultSchema`:

| Field | Type | Description |
| ------------------- | ---------------------------------- | -------------------------------------------------------------- |
| `agentId` | `string` | Sub-agent ID, also the associated key of transcript/task/output |
| `agentType` | `string?` | The agent type. For one-shot built-in agent to skip continuation trailer |
| `content` | `{ type: "text"; text: string }[]` | sub-agent final text block |
| `totalToolUseCount` | `number` | The total number of tool uses within the subagent |
| `totalDurationMs` | `number` | Total time spent |
| `totalTokens` | `number` | The number of tokens summarized by the last assistant usage |
| `usage` | provider usage object | input, output, cache, server tool use, service tier, etc. |

Model-visible serialization is not as-is JSON:

- When synchronization is completed, transfer `content` directly to the parent agent, and then append `agentId` and `<usage>` trailer. `agentId` line:
  `(use SendMessage with to: '<id>', summary: '<5-10 word recap>' to continue this agent)`. The `subagent_tokens` line is not output when usage is missing.
- `Explore` can be continued with SendMessage, so the synchronization result also contains `agentId` and usage trailer.
- Synchronous report: first output the `[Subagent hand-back]` description section (the report is model output and does not represent user authorization), and then output the report; the report first unifies `\r\n`, `\r`, `\u2028` and other newline variants into `\n`, and then indents two spaces line by line, so that the fake frame lines in the top box of the report can be identified. The report takes the text of the last model step run by the subagent this time; when the last step text is empty, the last non-empty step in this run is taken in reverse order (reports are often written in the step with tool calls, and the last step only returns empty text, or returns empty after Stop hook or guide continues running). Only the text is taken, and reasoning is not taken. step only refers to the model request of the subagent's own main loop (`ModelComplete` of `querySource: "subagent"`); sidecar requests such as compression, goal verification, title generation, etc. also write `ModelComplete`, but it is not counted as step, so the summary of compression in the round will not be regarded as a report, and the report written before compression can still be obtained. Use "(Subagent completed but returned no output.)" when all steps have no text, and the same framework is used. The same report is used for foreground results and background notifications. The frame is only determined by the return path: when the background run (including the foreground timeout and the background transfer) is completed, the `<result>` of task-notification is the original report, without a frame or indentation; whether the default is the foreground or the background does not affect this rule. This text is only for the model: the Agent card in the parent conversation has only a single-line summary and is not expanded. The process and output are viewed from the right tab/mobile drawer by child session, so the frame prefix does not appear on the interface.
- Synchronization failure: When the subagent has started running and the runner has recorded the task as failed and then reports an error, the Agent tool call still fails, the card still displays "Execution failed", and `error.message`, `code`, `detail` and hover still only have the original text of the provider. Only for the error text of the model, add three paragraphs on a blank line after the original text:
  1. When there is text in this run, first write the truncation description `Everything below is PARTIAL output recovered from the agent before it was cut off. The agent did NOT finish its task — treat these results as incomplete.`, and then write a partial report. Some reports follow the rules of "Synchronous Reports" and take the most recent non-empty text in reverse order from the `ModelComplete` of `querySource: "subagent"` in this run. The `[Subagent hand-back]` frame is also applied; when it exceeds 10,000 characters, only the head and tail are retained. This paragraph will not be written if there is no text for this run.
  2. With the same `agentId` line as the sync is done, the parent model can use SendMessage to continue this child agent.
  3. `<usage>` trailer: `subagent_tokens` has the same caliber as synchronization completion. It accumulates the usage of `ModelComplete` and billed failed requests (`model_request_failed`) in this run, and does not output when there are none; `tool_uses` is the sum of the number of tool calls for each step request in this run; `duration_ms` is the time taken until failure. Only the events of this child session are recognized, other session events forwarded by the event sink are not counted.

  Whether to append has nothing to do with the error type: the tool call status remains failed, and the original text is still on the first line, so it is not filtered by current limiting, overload, etc. types. If the subagent fails before starting (child session is not ready, task has been revoked) or is stopped (killed), it will not be appended; when writing the failure product or issuing `SubagentStopped` itself makes an error, the I/O error will be thrown, and it will not be appended; when the parent turn is canceled, the executor's own cancellation result will take effect first, and it will not be appended either. The handover data is directly added to the original error as a non-enumerable attribute, the error is not copied, and the error identity and stack remain unchanged. Some reports do not enter the wrong `context`, so they are not written into the log; this text is persisted with the tool part's `metadata.modelContent` and is replayed as it is after cold recovery. The bootstrap `message-mapper` will strip it off before sending it to the App and will not appear on the interface. The identity and sub-session entry of the failed line during cold loading come from the structured identity on the part, see "Transcript and Resume" below. When the background operation (including foreground to background, SendMessage continuation) fails, the `<result>` of the failure notification will be partially reported according to the same rules, see "Background Final Status Notification" below.

- Background startup copy: The first line contains "(This tool result is internal metadata — never quote or paste any part of it, including the agentId below, into a user-facing reply.)", the third line states that no reporting or guessing is allowed before the result arrives; when there is no output file, it ends with "In your own words, briefly tell the user what you launched — do not echo this tool result. …". When there is an output file, `output_file` and a no-read prompt are given; the prompt does not mention transcript, because the output file is the subagent output text, not JSONL transcript. Prompt for output file only if the parent agent has `Read` or `Bash`. The app is launched in the background according to the "Async agent launched successfully." prefix and other four fragments, and the new copy is still satisfied.
- Compacted task status: compaction replaces the running agent and the agent that has been completed for less than 30 seconds (regardless of the front and backend). The text does not include the output file path. For rules, see "Background Task Status" in [rewind-compact](../rewind-compact.md).
- Background final status notification (`<task-notification>`): Each field is on a separate line, in order: `task-id`, `tool-use-id`, `output-file`, `status`, `summary`, `note`, `result`, `usage`. Only escape `& < >`, leaving quotes and apostrophes intact.
  - `status` has only three values: `completed`, `failed`, and `killed`.
  - summary: completed is `Agent "<description>" finished`; failed is `Agent "<description>" failed: <reason>`, writing `Unknown error` if the reason is empty or whitespace only (structured error is identical); killed is distinguished by initiator: model stopping via TaskStop is `Agent "<description>" was stopped by PixCode`, user stopping in the App is `… was stopped by user`, system stopping (rewind, idle cleanup, etc.) is `… was stopped`.
  - `<note>` Every entry has fixed text: `A task-notification fires each time this agent stops with no live background children of its own. The user can send it another message and resume it, so the same task-id may notify more than once.` The child will seal its own background notification when it ends and will not restore itself, so this sentence is also used when completed and there are background subtasks.
  - `<result>`: original report when completed. When failed, it is a partial report of this run: according to the "synchronization report" rules, take the most recent non-empty step text of this run, and take the same section as if the synchronization failed, but without a frame or truncation description; if there is no text in this run, do not include `<result>`. killed without `<result>`. `task-id` is the agentId, based on which the parent model can use SendMessage to continue the failed child agent.
  - `<usage>` only appears when completed: `<usage><subagent_tokens>N</subagent_tokens><tool_uses>N</tool_uses><duration_ms>N</duration_ms></usage>`, missing fields are not output.
  - No longer output `<error>`. The final status and failure reason are delivered in a structured manner by the `originMeta.subagentResult` (`{ status, error? }`, error only appears when failed, and is the same string as the reason in the summary; if it exceeds 2000 characters, it is truncated to 2000 characters and ends with `…`, summary is not truncated), and is persisted with the metadata of the notification message. App reads status and failure reasons based on it, and does not parse summary; old sessions do not have it, read `<status>` / `<error>`. When multiple notifications are merged into one round, the synthesized originMeta only retains the base field without subagentResult, and the failure details are returned to the entire summary of the task itself. The app parses the tags in each read-only block one by one according to `<task-notification>` blocks, and updates the corresponding rows according to their respective `tool-use-id`; `originMeta.subagentResult` is used when there is only one block. Cross-block reading will regard the `<result>` of the next notification as the cause of the previous failed task, and subsequent tasks will not get the final state. For failed blocks with `<note>` (only local agent notifications with `<note>`), App discards `<result>` when parsing: it is only a partial report to the model; the merge wheel does not have structured errors, and the failure reasons of the App will be returned to `result` in turn. When not discarded, the card output and failure hover display half of the text instead of the failure reason in the summary. The workflow failure notification does not have a `<note>`, and its `<result>` is read as usual.
  - The entire notification will be truncated when it exceeds 120,000 characters (to prevent a single notification from being too long).
- When remote starts, it prompts the parent agent to briefly inform the user that it has started, and then ends the round.
- The results of the child agent are not automatically displayed to the end user, the parent agent must be responsible for summarizing or continuing execution.

### Capsule single item stop

The foreground and background running items of the parent session capsule share the `stopSubagent` command, which does not change the Agent visible to the model or
TaskStop tool schema. When the runner publishes the startup event after the child has been persisted, it carries the real task that can be stopped.
Identity and newly created `executionId` for each execution; V4 `subagents.running.stopControl` is only available in the current runtime
`{ taskId, executionId }` is provided for single stop capability, and is removed at cold recovery, failure, and end. App does not follow
`agentId` or `backgroundWorks` guessing ability. The command verifies the ownership, running state and execution instance in the parent runtime.
And verify again before stopping the submission to prevent a late Stop from stopping the new execution of the same agentId resumed by SendMessage.
Inability, no goals, mismatched status or terminated are expressly rejected.

Stop by task and cancel the original controller, and first determine the only final state: the front desk only returns to stop after calling the original Agent tool.
As a result, it does not enter the background notification queue and does not overwrite stopped as failed; the background continues to send killed notifications and
SubagentStopped(stopped). Natural completion and cessation of competition can only take effect by the party that submits first; other parallel children
and parent execution are unaffected. The desktop continuous shares the same V4 capability projection and parent runtime access as the mobile replayable.

### Background Agent no progress reminder

Principle: The runtime is only responsible for "discovery and reporting". Whether to stop or continue to wait is decided by the main agent. There is no one-size-fits-all timeout. The main agent ends the turn,
When idle and waiting for notification, otherwise there will be no channel to detect that the background Agent is stuck.

- Progress: child's new model request or reply, tool call start or end, approval end. Bash `ToolCallProgress` per second
  Heartbeats are not counted (the stuck command is also sending heartbeats), and streaming tokens are not counted separately (model streams have their own idle timeout).
  No reminder will be given while waiting for user approval (while waiting for someone, it will be visible on the interface). Approvals are calculated based on tool calls: When multiple approvals in a parallel tool group are pending at the same time,
  The timing is not resumed until everything has ended (approved, rejected, or the tool call ended with a result/error). Approval requests may be posted later than timeout,
  Ending event after cancellation: The completed approval (by requestId) or tool call (by toolCallId) receives a late
  No longer hangs when calling `PermissionRequested`. The child event belongs to the execution (`executionId`): SendMessage is restored to new
  After execution, late events from the old execution do not overwrite the active snapshot of the new execution.
- Status: Progress facts are only written on the local_agent snapshot of `RuntimeTaskRegistry` (`activity`: last progress time,
  In-transit tools and a one-line summary, tool calls waiting for approval, `waitingForPermission` is derived from it), by the child of the parent runtime
  event sink writes. stagnation clock
  (`subagent/background-stall.ts`) only holds the number of reminders for each Agent, the rest are derived from snapshots, when the registry changes
  Align the only timer.
- Cadence: 15 minutes first reminder with no progress; when the master agent does not stop it (i.e. "keep waiting"), the next interval is doubled: 30 minutes,
  60 minutes...maximum 4 hours. The count is reset to 15 minutes after new progress is made. No more reminders after the Agent ends or the session is closed.
  `RuntimeConfig.subagents.backgroundStallNotifyMs` / `backgroundStallMaxIntervalMs` can be overridden.
- Environment variable `PIXCODE_SUBAGENT_STALL_NOTIFY_MS` for development acceptance (read by bootstrap, only change the first threshold, milliseconds):
  - Lower priority than `runtimeConfig.subagents.backgroundStallNotifyMs`;
  - It will not take effect if it is not a pure number or ≤ 0, and the default value is 15 minutes;
  - If it is less than 10 seconds, press 10 seconds: Each reminder will start a round of model calls when the parent session is idle. It will take dozens of rounds to double the interval from the minimum value.
    Minute level, misconfiguration will generate a large number of model requests in a short period of time;
  - Large values ​​(for example, if you want to "turn off" the reminder) will still work. `setTimeout` can only wait up to 2^31-1 ms (about 24.8 days),
    When it expires, Node will change to 1 ms; the stagnation clock can wait up to this long for each segment. When the time is reached, it will be judged whether it really expires. If it is not reached, the next segment will be queued.
    It won't become a busy loop. The value passed in `runtimeConfig` also applies;
  - The effective value is recorded in `subagentStallNotifyMs` in the runtime configuration log.
- Delivery: the same background notification queue as the final notification (`enqueueBackgroundTaskNotification`): open one when the parent session is idle
  model-only new round, inserted in the round when busy. `originMeta` is `backgroundSource=subagent`, `workId=agentId`,
  The title "<description> — no progress for N min" does not contain `subagentResult`, so the Agent card status is not changed; new
  The `subagentStall` key is only used by the CLI to exclude reminders from the "consumed background Agent results" buried point, the App schema will strip it:
  - The `backgroundSource` of the round (the App records `message_source` accordingly) only looks at the real results in the batch; the round with only reminders does not
    Source, not recorded as `background_subagent`;
  - When there are final notifications from other Agents in the same batch, `<task-notification>` is ranked in front of the reminder: App and V4 only input the entire paragraph before
    `<task-notification>` starts by parsing the final state one by one and updating the tool line. The title of this round is the same as the representative task (`workId`).
    Take it in order, with the Agent whose title is listed first;
  - When leaving the queue, the reminder is discarded if it is no longer established: the Agent has ended, there has been new progress since the reminder was generated, it is waiting for approval, or it has been SendMessage
    Resume to new execution (`subagentStall` with `lastProgressAt` and `executionId` when generated, compared when dequeuing). parent session
    When you are busy, you are reminded to queue until the end of the round. The situation may have changed during this period; the model will not read the outdated "no progress".
    Discarded reminders (and discarded background Bash notifications in sealed subsessions) are settled in the session input ledger as
    `discarded`, wait until the account is written before settling; otherwise, the remaining `admitted` will make the session resident pool always think that there is unprocessed input.
    Block automatic reloading of plugins when idle.
  - The reconciliation of the previous generation during recovery (next section) only recognizes the task-id in the `<task-notification>` block: the reminder was received and then followed the process
    The crashed Agent still reports an interruption.
- The text (description, tool name and summary are all escaped according to XML in XML blocks and descriptions; the description is single line and limited to 200 words, and the title is the same;
  A maximum of 5 tools in transit can be listed, and only the number of others will be given; the entire message is truncated according to the standard notification upper limit): system notification banner + `<background-agent-stall>` block (task-id, description, running and no progress duration, last progress
  Time, tools in transit and summary, next report time) + description. Deliberately not using `<task-notification>`: App takes the lead
  The tag of tool-use-id reads Agent final status, and the unknown status will be "Completed". The explanation starts with "This is a status report.
  It's not a failure; testing, building, simulation, and polling with sleep often take longer." Let's talk about "do nothing and end the round if it meets expectations."
  The last thing is "Use TaskStop only when there is concrete evidence that it is stuck."
- Main agent means: `TaskStop` stops (existing); `TaskOutput` (`block=false`) is additional for running local_agent
  Return `activity` (the same fact as the reminder, the tool name and summary are escaped according to XML), no longer just give empty output; do not add the "continue waiting" tool, continue to wait without stopping.
  `SendMessage` will not take effect until the child's next tool wheel, and will not be used as a method when stuck in the tool.

| | Foreground activity watchdog | Background no progress reminder |
| --- | --- | --- |
| Activity | Any child event (including Bash heartbeat) | Model request/reply, tool start/end, approval end |
| Actions | Quiesce a model stream idle window before aborting (`ToolTimeout`) | Only reported to the parent session, as determined by the master agent |
| Reason | The parent round is blocked by the foreground Agent and must be fully clarified | The parent session is not blocked and is left to the model for judgment |

### Agent left over from the previous generation runtime

The parent session of the same workspace and all children run in the same runtime process. The process exits unexpectedly (e.g. the system can commit
When the memory is exhausted and the Windows exit code is `0xE0000008`), the child will end, but it will not write `SubagentStopped` or
Send task-notification; the `RuntimeTaskRegistry` of the new process is empty, and the persistent background startup record is the same as the one stopped at running
The Agent part will not be rewritten either. The old behavior therefore permanently projects these children as running (capsule timing keeps running, stops and cannot be found)
target) and the model doesn't know they are gone.

The background startup record refers to the Agent part where `part.metadata.background` is `true`, and the identity and output files are also from the same part.
To read structured fields, see "Transcript and Resume"; when there are these fields, the reconciliation will not parse the startup receipt text. Old part without these fields (written before upgrade)
Reconciliation according to the original logic is exactly the same as before: the startup receipt prefix `Async agent launched successfully.` means background startup, and the agentId is
`agentId:` line, `metadata.json` first looks for the directory of the `output_file:` line, and then looks for the directory calculated based on the runtime configuration.
(`readLegacySubagentRunMetadata`), the child session takes the `childSessionId` written down on the part, if not, it is named according to the runner
`sess_subagent_<agentId>`. The criteria for old and new parts share the core's `hasStructuredSubagentFacts` (`agentId`,
`childSessionId` and `outputFile` are both new parts): the same part will not be pressed as new or old in the interface projection and reminder to the model.
Reason for repair (2026-11-11): When reconciliation only recognizes structured fields, old parts are skipped. v3.18.0 In the session left after the crash and opened after the upgrade, the sub-session
The directory displays this Agent as terminated according to the old logic, but the model does not receive the "interrupted" reminder and will wait for its report.

Criteria (only facts that can be proven by this process, no timeout guessing):

- The start time of the Agent (the time of the spawn event of this process takes precedence, otherwise the start time of the Agent part is used) is earlier than the start time of this process.
  Time `performance.timeOrigin`;
- This process does not have its live facts: there is no task in the registry, no child live projection, no spawn/stop event of this process,
  Not in the active tool call of the parent projection;
- The child session is not updated after this process is started (it will continue to be dropped while another process is still running it, and will not be regarded as legacy).

```text
Old process crashes ── New process starts (timeOrigin)── Parent session resumes ─────────── Next round of requests
   │                                      │                         │
   └ child last placement < timeOrigin ├ sessions query: legacy → ended/lost (capsule cleared)
                                          └ Reconciliation: No notification and no final status → Temporary storage reminder ─────┘ task_status reminder for order delivery
```

- Projection: `projectSessionSubagents` no longer counts legacy Agents as running. The final states are taken in the following order, and the previous ones are not replaced by the later ones.
  Rewritten: background final state, child projection, tool error, `SubagentStopped` (only available in this process), legacy Agent's
  `metadata.json` final state (`completed`→success, `failed`→failed, `stopped`→cancelled, the end time is chosen among them
  `completedAt`); neither child nor the last result time stamp `lost`, the end time is the last placement of the child.
  `metadata.json` used by the asynchronous layer (`listSessionSubagents` for V4 cold recovery, TUI observation)
  `loadPreviousRuntimeRunMetadata` Pre-read, read-only candidates for background startup earlier than the start of this process, the directory is taken from the part
  `outputFile`; The new part and the reconciliation during recovery share the core's `readSubagentRunMetadata`, and both sides see the same fact. no longer press current
  The storage configuration calculation output directory: `outputFile` is the path set at startup. If the user changes the storage configuration later, it will not be affected. without structured fields
  The old part is found according to the original logic, and the same function is used for reconciliation: first use the `output_file:` line of the startup receipt. If it cannot be read, then calculate based on the current storage configuration.
  `<outputRootDir>/<parent session>/<agentId>`(`readLegacySubagentRunMetadata`).
- Background launch (`part.metadata.background`; old part is the launch receipt prefix) is synonymous with the structured `async_launched` output: completed of the parent tool part
  It only means "started". The final state depends on the final result of child. If not, it means `lost`. Reason for repair: child has failed in the previous cold query
  The background Agent is shown as success.
- The persistence fact that distinguishes "interrupted by a crash" from "has a final state, but the notification has not been delivered" is the `metadata.json` in the Agent output directory:
  When starting and resuming SendMessage, write `running`, and when completing, failing, or stopping, write `completed` / `failed` / `stopped`.
  When the runtime is shut down normally, the owner will unify the stopTask and write `stopped`, and the notification will be discarded due to shutdown; it will only stop when the process exits unexpectedly.
  `running`. Events such as `SubagentStopped` are only in the event store of the process memory and cannot be read by new processes and cannot be used as criteria.
- Model: When the parent session is restored, for the above legacy, there is no `task-id` notification for this run in the transcript, and `metadata.json` is not the final state
  (If it cannot be read, press child to judge), and child has no final state (the last assistant has an error, or does not contain a tool call and has been completed;
  The background Agent of stream recovery (the invalidated half-reply does not count) generates the standard local_agent.
  Notification (`status=failed`, the failure reason is fixed to
  `the PixCode runtime process exited before it finished`), the previous paragraph explains that "the previous generation runtime exited unexpectedly,
  These background agents will no longer report, check the changes they have made before redistributing." The recovery itself does not open a new round: opening the old session does not consume tokens, nor does it immediately when the memory is still tight.
  Redistribute; the reminder will be placed as `task_status` before the first request in the next round. The hidden reminder will be placed and entered into the context. The subsequent recovery button
  The `task-id` in the `<task-notification>` block in transcript is deduplicated (no progress reminder also contains task-id, which does not count). Go to "Last Run" again: SendMessage resumes using the same agentId, and
  `metadata.json` Make a note of `resumedAt`; only notifications later than it are considered to have been notified for this run, and completion notifications for the previous run cannot
  Block out interruptions in post-recovery operations.
- A child that has a final state (completed, failed, stopped, including unified stop during normal shutdown) but the notification has not been delivered is not within the scope of this section: it does not
  If interrupted by a crash, the "process unexpectedly exited" reminder will not be issued, and the real stopper and error cause will not be rewritten. Report this kind of final state to the model truthfully,
  The original problem of "discarding final state notifications during shutdown" will be dealt with separately.
- There is no cross-process lease when two processes open the same session (such as desktop and terminal TUI) at the same time; the condition that the child is still being placed avoids leaving the other
  A child whose process is running is considered legacy. Known limitations: When child executes a tool that does not drop for a long time, this criterion cannot block it;
  To strictly distinguish session leases that require cross-process, or note the process running it in `metadata.json` and check for survival.

## Agent definition contract

PixCode's user/project custom Markdown only loads direct files from the respective `agents` root directory
(`.md` / `.markdown`, case rules remain unchanged), does not scan subdirectories; independent CLI, Host and Settings
Use the same scope. Plug-in agents continue to follow existing plug-in discovery rules. See the root directory `docs/subagent-runtime-refresh.md` for details.

There are three types of sources for agent definition:

| Source | Description |
| -------- | ------------------------------------------------------------- |
| built-in | Code built-in, system prompt dynamically generated |
| custom | markdown or JSON agent in user, project, policy, flag settings |
| plugin | The agent provided by plugin, the agent type will have plugin namespace |

Core fields of agent definition:

| Field | Description |
| --- | --- |
| `agentType` | The stable name used when the model calls `subagent_type` |
| `whenToUse` | Write selection description for Agent tool prompt |
| `getSystemPrompt` | sub-agent system prompt |
| `tools` | Allow tool spec. Omitted or `["*"]` means that all available sets are allowed after filtering |
| `disallowedTools` | Eliminate again on the allowed set |
| `model` | agent default model, `inherit` means inheriting the parent model |
| `effort` | Reasoning effort coverage |
| `permissionMode` | agent internal tool permission mode. When PixCode is omitted, the session mode and Plan state of the parent are inherited (the same as the built-in Explore); when the parent is guarded, yolo (including `bypassPermissions`, `dontAsk`) will all be tightened to guarded. User-level profiles take effect as declared, project-level profiles are ignored, and plug-in profiles can only be tightened. See "PixCode Current Implementation" |
| `maxTurns` | The maximum number of rounds of the agent’s internal query loop |
| `skills` | prompt skill preloaded at startup |
| `mcpServers` | child visible parent MCP server range; designed to support reference or inline config, PixCode currently only accepts parent server name list |
| `requiredMcpServers` | Agent availability precondition, there must be a matching server and tools |
| `hooks` | session scoped hooks registered during the agent life cycle |
| `background` | agent always runs in the background |
| `initialPrompt` | agent initial prompt extension |
| `memory` | user/project/local agent memory |
| `isolation` | agent default isolation mode |
| `injectAgentsMd` | Whether to inject AGENTS.md into the child; the read-only built-in agent is not injected by default to save tokens, see below |

The loading priority is built-in, plugin, user, project, flag, and managed, which are covered group by group. The source behind the agent with the same name will overwrite the previous source. Markdown that fails to parse only goes into `failedFiles` if it looks like an agent file.

### PixCode AGENTS.md injection contract

PixCode's custom agent Markdown additionally supports the optional frontmatter field `injectAgentsMd: boolean`. It only controls whether the child request injects the parsed AGENTS.md of the parent runtime and does not change the agent system prompt:

| Profile | `injectAgentsMd` Default Behavior |
| ---------------------- | ----------------------------- |
| built-in `general-purpose` | injection |
| Built-in `Explore` | No injection |
| custom | Injection; turned off when explicitly set to `false` |

The child runtime only receives the snapshot of the parent runtime `contextSourceSnapshot.userInstructions`; it does not inject when the parent does not have a snapshot, nor does it re-read the file or construct a fallback in the child. The location of provider-visible is the same as Main, and Request User Context formatter of Main is reused:

```text
Parent runtime Resolved userInstructions
              |
              v
child initial system (product prefix; dedicated prompt + initiator message segment + Notes)
MCS open: user [context_prefix, child task] -> system [environment, model, skills, date]
MCS level: user [environment, model, skills, context_prefix, date, child task]
```

context_prefix only appears when injection is allowed and AGENTS.md is non-empty. child task is started by coordinator with
`coordinator_input` submits (the first round of tasks and the new task of restoring the final state child), the projection position is the same as the real user of Main
prompt: The announcement before the request is queued before it, and the user text immediately before it ends with a newline. Its identity is still not that of the real user.

AGENTS.md must not contain agent-specific prompts, common Notes, or environment announcements; nor does child inherit Main's Project Context or Project Memory. The user custom agent form of Settings displays this field with a single-line "Inject AGENTS.md" switch below the system prompt editor. The copy is vertically centered with the Switch, and no auxiliary instructions are displayed. The modification will take effect the next time the runtime/profile is loaded, and no hot refresh link will be added.
The instruction body shares the same formatter with Main and is rendered once based on whether the aggregate request-user-context is non-empty.
The environment and the current execution model share `buildEnvironmentSections`, which are distributed through the dynamic announcement history of their respective sessions.
The child initial system is no longer placed; the special body of the ordinary custom child does not trigger the custom-system skip rule of Main.
The child does not inherit the Main Project Memory, so the actual judgment in the child link is still equivalent to whether the parent snapshot contains non-empty information.
AGENTS.md; Explore, custom agents that explicitly turn off injection, and parent snapshots without AGENTS.md are not rendered.

The child's initial context snapshot only consists of the configuration passed down by the parent (envInfo, date, instruction snapshot), and is not called during initialization.
`resolveContextSources`, does not re-find the project root, nor detect the Project Context. child still holds the parent's
`ContextSourcePort` is only used for the first environment announcement after cwd changes in the child and after cold recovery of the child.
`resolveEnvironment` (see `meta-user-context.md`).

## Tool Pool

Child agents do not simply inherit the parent tool. Common subagent uses:

1. Generate worker permission context using agent’s `permissionMode`. When PixCode is omitted, it inherits the parent session mode. For rules by source, see "PixCode Current Implementation".
2. Assemble candidate tools based on worker permission context and current MCP tools.
3. Apply agent’s `tools`, `disallowedTools` and global subagent filtering (distinguish between synchronization and background agents).
4. After the agent-specific MCP server is initialized, its MCP tools and resolved tools are merged and deduplicated by name.

Global filtering rules:

- MCP tools are available to all agents.
- `ExitPlanMode` is only specifically allowed in the plan-mode agent.
- `TaskOutput`, `ExitPlanMode`, `EnterPlanMode`, `AskUserQuestion`, `TaskStop`, etc. are prohibited for subagent by default.
- Disable subagent from calling `Agent` again to avoid recursion.
- Custom agents inherit the same batch of disallowed tools.
- async agent can only use the background agent allowed tool set, including read/search/web fetch/shell/edit/write/notebook/skill/tool ​​search/worktree enter-exit, etc.
- in-process teammate has additional enabled task tools and `SendMessage` for team collaboration.

The `Agent(...)` tool spec has a special meaning: the main thread can carry a list of allowed agent types, limiting which `subagent_type` can be selected by the model. Within the subagent, this spec only retains metadata and does not actually parse out the `Agent` tool.

Exception for fork paths: the fork child uses the exact tool array of the parent agent, while inheriting the parent's thinking config and non-interactive settings. This is to keep the system prompt, tools, model, messages, and thinking config byte-identical, thus hitting the prompt cache.

## Execution process

Ordinary fresh subagent:

1. Verify agent team permissions and nested teammate restrictions.
2. Parse `effectiveType`: explicit `subagent_type` takes precedence. If omitted, fork or `general-purpose` will be selected according to the fork gate.
3. Filter agents by MCP requirement and permission deny rule.
4. If the required MCP server is still pending, wait up to 30 seconds and poll every 500ms.
5. Parse the model and record the agent selection event.
6. Get the agent system prompt and add environment details and available tool information.
7. Construct a single user message with content as `prompt`.
8. Assemble the worker tool pool.
9. If necessary, create a worktree and let subsequent executions run under this cwd.
10. Create a child execution context and run the child query loop.
11. The outer runner must also listen to the parent abort signal and maintain the foreground child activity watchdog.
    watchdog reuses the model stream idle timeout window by default and resets it on the child session event; if the child
    A promise that remains unresponsive after a silent window should end with `ToolTimeout` and write `SubagentStopped`. if parent
    The child promise does not settle after abort and should end with `ToolCancelled` to avoid long-term foreground `Agent`
    Stop at running. When going to the background, the watchdog is permanently released: the child still holds `reportActivity`, the old implementation of the next child
    The event will be suspended again, and the background Agent will be killed as a failure after being silent for a window. There is no progress in the background and only reporting, see
    "Backend Agent no progress reminder".
    When the child is stopped, times out, or fails to start before it is ready (startup phase), the child agent events of the parent session must also be paired, and the Agent results will be the same as those after the child is ready.
    The same, all are subject to the registry: Initiate `SubagentSpawned` to read before writing to the registry, the task executed this time has been removed, has been replaced, or
    Do not write Spawned when it is in the final state. When the stop entry (`stopTask`: capsule single item stop, owner close) has closed this execution as killed,
    This record is retained during the startup phase, written by `stopTask` as `SubagentStopped(stopped)`, and the Agent result is `ToolCancelled`
    (`Subagent was stopped by user`), do not write `failed`. Remove the record in other cases (do not touch the record when it already belongs to another execution); when Spawned has started writing, wait until it is finished writing to add one.
    `SubagentStopped` (`failed`, error text is the same as foreground failure). The order is guaranteed by the sequential dependence of writing, not by timing.
    Reason for repair (2026-10-29): When the startup phase is stopped, the persistence of the child is still completed, and then the
    `SubagentSpawned` but not `SubagentStopped`; the V4 projection therefore always shows a running subagent,
    And there is no stopping entrance. Reason for repair (2026-11-12): `stopTask` needs to wait until `SubagentStopped(stopped)` is written before canceling the foreground child.
    During this period, the child is ready and will still write Spawned after the final state; the killed record is removed during the startup phase, and `stopTask` is used when the owner closes
    If the record cannot be read, the final state will not be written; the result of a single stop has become a normal failure.
    Known limitations in the startup phase (2026-11-12 review record, to be processed together):
    - The `SubagentStopped(failed)` added during the startup phase does not write the failure product, and `metadata.json` stops at `running`, which is the same as the original startup failure.
      The path is the same. Errors in the startup phase do not have agentId, and the parent model will not SendMessage to it; cold recovery is first judged by the error of the Agent part.
      This metadata will not be read at this time.
    - During the writing of startup metadata (before the abort controller of the task is registered), the stop entry (such as owner close) cannot be canceled after being submitted as killed:
      The runner starts the child as usual, and the child is rejected in `onSessionReady` after being persisted. This time when the metadata writing fails, the record (including killed) is still removed.
      Agent result is a write error, not `ToolCancelled`.
    - After the startup phase is stopped, the child's persistent session is not cleaned up and remains in the store (orphan child session).
    - `onSessionReady` restored by background startup (`start()`) and SendMessage still directly writes Spawned, and does not read the registry before initiating writing.
      There is similar competition.
12. Collect sub-agent messages and forward tool progress, bash/powershell progress, and token metrics.
13. At the end, extract the total number of last assistant text, usage and tool use.
14. If the auto mode classifier is turned on, perform a security review on the subagent handoff.
15. Clean up foreground tasks, hooks, skills, dump state, and worktree.

fork subagent:

1. Omit `subagent_type` and enable fork gate.
2. First use `querySource` and the fork boilerplate tag in the message to prevent fork child and then fork.
3. Use a synthetic fork agent definition whose `agentType` is `fork`, `model` is `inherit`, `permissionMode` is `bubble`, and `tools` is `["*"]`.
4. The child agent uses the system prompt that has been rendered by the parent session. Recalculate if unavailable, but this may destroy cache.
5. Clone all tool_use/thinking/text blocks of the parent assistant message, fill in the same placeholder tool_result for each tool_use, and then add the per-child directive.
6. fork child is forced to run in the background, and finally returns to the main loop through task notification.
7. Add worktree notice when fork + worktree, reminding that the path comes from the parent cwd, you need to convert to worktree and reread the files that may be expired.

background subagent:

1. Create `agentId` in advance and register `LocalAgentTask`.
2. The task output path is written to `output.txt` and `task.output`; the messages/parts of the sub-agent and the session state required for recovery are persisted by the session store (default SQLite).
3. Return `async_launched`, and the parent agent continues to handle other work or ends this round.
4. The background lifecycle consumes the child message stream and continuously updates progress.
5. After completion, mark the task as completed to prevent the output reader from being stuck by classifier or worktree cleanup.
6. Re-send the status, summary, output file, usage, and worktree information to the main session through `<task-notification>`.
7. Stopped tasks are marked killed, notifications include the initiator (`SubagentStopOptions.initiator`: TaskStop passes `model`, App stop passes `user`, system paths pass nothing); other exceptions are marked failed. Failed notifications must extract the raw message closest to the provider from the exception cause chain: summary writes `Agent "<description>" failed: <raw>`, without translation or error code mapping, and failure reasons are not written into `<result>`; `<result>` for failed notifications only holds partial reports of this run (see background final status notifications above).
8. The initial `completed` of the parent Agent tool only indicates that the background task has been successfully started; only the failed notification matching `tool-use-id` can override the launch ACK. Both live event and snapshot/restore must be overwritten with the failed status and failure reason of the notification to ensure that the existing "execution failed" status copy and hover error details are not lost after switching tasks. The failure reason is taken from `originMeta.subagentResult.error` (the old session reads `<error>`); the round hover of a single notification only displays the original text, without the `Agent "…" failed:` prefix; when multiple notifications are merged into one round, there is no structured reason, and the hover displays the entire summary of the task itself (see the background final notification above). V4 projections (desktop, web, mobile) show both `killed` and `stopped` of old sessions as stopped; legacy snapshot paths (`getTaskSnapshot`, `pixcodeSessionProjection` of bots) only overwrite launch ACK with failed, and killed still shows as completed.

sync to background:

- The synchronization agent also registers the foreground task at the beginning.
- UI can show background hint after more than 2 seconds.
- After the user or automatic background is triggered, the current iterator is cleaned up with `return()` first, and then the child is re-run in the background with the same task id.
- The result returned to the parent agent is changed to `async_launched`.
- The background start event is only written once and is not ranked after the final state (2026-10-30): the executor's tracker reads the registry synchronously before initiating `BackgroundTaskStarted` to write, and the local Agent task is already in the final state (runner ends or `stopTask` has submitted the final state, `BackgroundTaskCompleted` is written by the submitter) and Started is not written, and subsequent tracking and closing are the same. All paths into the background are applicable: the child of `run_in_background` will end soon, `autoBackgroundMs` will go to the background regularly, and the child will be sent to the background immediately. Reason for repair: When the child ends before the tracker starts tracking, Started(running) is ranked after Completed, and the event that arrives after the projection is pressed will always display it as running. The runner ends the registry change and initiates the Completed write, and the tracker reads the registry and initiates the Started write. Each is in a synchronization code. The event store assigns a sequence number when initiating the write, so the two events will not be in reverse order; `stopTask` writes Completed only after writing the product. When the tracker reads the final state, Completed may not be written yet, but Started will no longer be written.
- PixCode trigger entry: `subagents.autoBackgroundMs` timer, and immediate sending preemption (2026-10-29). The parent Agent's abort reason during preemption is `InputPreemptionAbortReason`; the runner registers the judgment function via the `SubagentRunOptions.inputPreemption` passed in by the caller, and the executor and runner are processed according to the same result. Only when the foreground is waiting (the runner is waiting for the child to complete or transfer the request to the background) can it be claimed: call `registry.requestBackground`, the child will not be canceled if successful, and the runner will immediately return `async_launched`; the startup phase, the closing phase (the child has completed, failed or idle timeout, the runner is writing the result file and completion event), `modelOverride.background: "deny"`, the caller who does not pass in the takeover point, the task has ended and the parent abort for other reasons Cancel as usual.
- No matter which exit the front-end wait ends from (including child failure or idle timeout), the claim is closed first, then the registry is read, and then the branch is selected. When the front-end waits for the transfer to the background and the completion or failure of the child occurs almost at the same time, the registry shall prevail: if the registry is marked as background, the background branch will be taken, and the result will be sent back (completed or failed) through task-notification. For the rules, see [turn-steering front-end sub-agent to back-end](../loop/turn-steering.md#front-desk-sub-agent-transferred-to-back-office-2026-10-29).

## Subcontext isolation

Child execution contexts isolate all mutable state by default:

| Status | Default Behavior |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| read file state | clone from parent, end with clear |
| abort controller | New child controller. The synchronization agent can explicitly share the parent controller, and the background agent uses an independent controller |
| app state reading | The default mark is to avoid permission pop-ups and prevent background agents from popping up interactive permissions |
| app state writing | Default no-op. When task registration and kill are required, only write the root store through the task dedicated entrance |
| response length | Optional sharing to allow child agents to be included in parent response metrics |
| memory/skill/dynamic triggers | fresh Set                                                                                      |
| content replacement state | clone parent, fork is used to keep cache replacement decisions consistent |
| query tracking | New chain id, depth plus one based on parent |

The child runtime also:

- Create or use the passed `agentId`.
- Filter incomplete tool calls for forks to avoid orphaned tool use breaking API requests.
- Load user/system context, read-only built-in agent can omit some context.
- Execute `SubagentStart` hooks and add hook additional context as attachment message to the initial message.
- Register agent frontmatter hooks, Stop hook will be converted to `SubagentStop`.
- Preload prompt skills specified in agent frontmatter.
- Initialize agent-specific MCP servers and clean them up when finished.
- Write the output artifact and metadata; no additional `transcript.jsonl` is written, and the sub-agent history is stored in the session store (default SQLite).
- Clean up MCP, session hooks, prompt cache tracking, read cache, todos, background shell/monitor tasks in finally.

## Transcript and Resume

PixCode no longer writes a separate `transcript.jsonl` file. Subagent messages/parts and session state required for recovery
Persisted by session store (default SQLite); session event store is responsible for runtime event sorting, live sink and
In-process event playback. The task artifact directory only holds `output.txt`, `task.output` and `metadata.json`.

metadata is saved at least:

| Field | Description |
| -------------- | ----------------------------------------------------------- |
| `agentType` | Restore the original agent type when resume. fork resume needs to know that it is `fork` |
| `worktreePath` | Resume cwd when worktree agent resumes |
| `description` | notification with original description |

The Agent tool part in the parent transcript stores child agent facts structured on `part.metadata`:

| Field             | When will there be                                                                          | source                                                                |
| ---------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `agentId` | After the child session is ready (synchronization completed, synchronization failed, background start) | runner reports at the same moment when the child session is ready and `SubagentSpawned` is issued |
| `childSessionId` | Same as above | Same as above |
| `outputFile` | Same as above | Same as above; the output file set by the runner for this run, `metadata.json` is in the same directory |
| `background` | launch returns `async_launched` (explicit background, profile background, foreground to background), the value is `true` | launch return value, which is the same object as the launch receipt visible to the model |

- Log: runner reports `agentId`, `childSessionId`, via launch option `onChildSessionReady` when child session is ready
  `outputFile`; Agent tool records the execution context (`recordSubagent`). When launch returns `async_launched`, the Agent tool will remember
  Once, bring `background`. The executor attaches the last record to the tool result (both success and failure), and writes it into part during settlement;
  Running parts do not have these fields. The child session failed before it was ready (profile does not exist, metadata writing failed, etc.) There is no child and no writing is done.
  It is enough to write it only during settlement: the model can only get the agentId from the tool results after settlement (synchronization results, startup receipts, subsequent notifications), and it can be used
  These fields already exist on the agent and part that SendMessage continues.
- The reading side reads these fields first. If there are fields, the visible text of the model is not parsed, and the output directory is not calculated according to the current storage configuration: cold loading rebuilds the Agent row and sub-session directory.
  The query takes the sub-session entry by identity; the sub-session directory query and crash reconciliation during recovery are judged by `background` as "completed only means it has been started";
  In these two places and SendMessage cold recovery, press `outputFile` to find `metadata.json` in the same directory (see "Agent left over from the previous generation runtime"
  and "SendMessage current scope").
- Old part (session before upgrade) that had these fields written before: `part.metadata` does not have this set of structured fields (`agentId`, `childSessionId`,
  When `outputFile` is written together with settlement), cold loading, subsession directory query and crash reconciliation during recovery follow the original logic, which is exactly the same as before the introduction of these fields:
  The agentId gets the `agentId:` line in the receipt text. When starting the background, look at the receipt prefix `Async agent launched successfully.`, and get the output directory.
  `output_file:` line, if not, it will be calculated based on the current storage configuration. Cold loading follows the original reading order (read the structured `agentId` first, then read the receipt text if it is not available);
  Subsession directory query and crash reconciliation are both read in the new part. The criterion is core's `hasStructuredSubagentFacts`, which is shared by both places.
  Reason for repair (2026-11-11, !3624 review CR-01): When only structured fields are read, the pre-upgrade Agent rows have no sub-session entries after cold loading.
  They are no longer listed in the sub-session directory; crash reconciliation skips old parts, and background Agents left behind by the crash before the upgrade do not receive "interrupted" reminders (reconciliation reminders follow
  v3.18.0 released). Compatible with the old part that is read-only and only recognizes missing fields, the new part still only has the source of structure.
- One incompatibility with the old part (known limitation): SendMessage cold recovery only searches according to the index built by the structured `outputFile`, and the old part cannot be found.
  (This is a new feature and cannot be continued before upgrading).
- Known limitation: `outputFile` is an absolute path set at startup. The contents of the storage directory have been moved, the home directory has been renamed, or it is on another machine.
  After restoring the backup, the path noted no longer exists and `metadata.json` cannot be read. Processing: child session directory query and crash reconciliation. Return to child.
  Session judgment, SendMessage cold recovery returns not found (`no_metadata`). When judging by child session, the child session directory displays this Agent as
  `lost` is not its true final state; if it is stopped normally, no notification is delivered, and the child has no final result, the crash reconciliation will mistakenly send a message.
  "Process was interrupted when exiting" reminder. Only when manually moving CLI data will you encounter: App's data storage path setting does not move CLI data
  (See `docs/settings-storage-management.md` §1.2). When the original reading method cannot be read, the directory calculated based on the current configuration will be tried again;
  When there is `outputFile`, this cover is not added. The path has only one source, otherwise there will be two sources each reading one copy.
- Reason for fix (2026-11-10): It turns out that these facts are only in the visible text of the model (`agentId:`, `output_file:` lines and startup receipt prefix),
  The reading side can only be found from the text using regular expressions. The part that failed to synchronize is in error status, and the `agentId:` line is only in `metadata.modelContent`
  , the cold load cannot be read, the failed line identity returns tool call id, and there is no sub-session entry. After cold recovery, SendMessage starts a new line when continuing;
  When the parent agent does not have `Read` / `Bash`, the startup receipt does not contain the `output_file:` line. The output directory can only be guessed based on the current storage configuration. The user has changed the storage.
  The configuration cannot be found.

`SendMessage` can continue a spawned subagent:

- `to` can be a registered name or raw `agentId`.
- When a running task receives a message, it only puts the text into `pendingMessages` and drains it at the next tool round boundary.
- Stopped tasks will be automatically resumed via `resumeAgentBackground()`.
- When the task is not in the registry (after cold recovery), find `metadata.json` according to the output file recorded by the Agent part in the parent transcript, and retrieve the target. See "SendMessage current scope".
- resume will read messages/parts and session entries in the session store, filter unpaired tool use, rebuild content replacement state, restore worktree cwd, and append the new prompt as user message.
- fork resume must rebuild the parent system prompt, and will not pass in the original fork parent context slice repeatedly to avoid duplication of tool_use id.

The current persistence boundaries are: session store (default SQLite) is responsible for child history and session state; session event store
Responsible for runtime event sequencing, live delivery and in-process replay. resume reads from the session store and no longer maintains the second copy.
transcript sidecar.

## Permissions and Side Effects

If the read-only declaration of `Agent` is fixed to `true` (the reason is that it is only responsible for orchestration, and the actual side effects are checked by the underlying tool called by the sub-agent), it is convenient for the tool framework, but the audit semantics of PixCode are not detailed enough.

PixCode recommends splitting the declaration into two levels:

| Dimensions | Suggestions |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `orchestrationReadOnly` | `true`, spawn itself does not directly write files, run commands or connect to the Internet |
| `effectiveReadOnly` | Dynamic, depends on agent tool pool, permission mode, prompt intent, isolation and background |
| `sideEffectScope` | Union of `session`, `workspace`, `git`, `network`, `system`, `userInteraction` |
| `concurrencySafe` | spawn orchestration can be concurrent, but writers in the same worktree/cwd still need to be protected by underlying tools and file locks |
| `destructive` | If the agent is available with write, shell, git, or network tools, it should be promoted to potentially destructive |

Permission rules:

- `Agent(...)` permission deny can ban an agent type.
- Directly allow in auto mode.
- A child agent should not automatically inherit the parent agent's tool restrictions; it is reassembled with its own tool pool and permission mode.
- When the parent permission mode is `bypassPermissions`, `acceptEdits` or `auto`, the child agent will inherit the capability boundary and will not allow the agent definition to overwrite lower permissions. This is a high risk point.
- The current rule of PixCode is different from the previous one: the sub-session mode is determined by the profile source, and the plug-in declaration can only be tightened, see "PixCode Current Implementation".
- async agent avoids permission prompts by default unless permission mode is `bubble` or prompts are explicitly allowed to be displayed.
- `AskUserQuestion` is not available by default within the subagent to prevent the subagent from directly initiating interactions with the user.

PixCode's permission system should generate a `SubagentPolicy` snapshot before spawning, recording agent type, allowed tools, permission mode, side effect scopes, whether background is allowed, whether resume is allowed, whether worktree is allowed, and whether user prompt is allowed.

## Hooks, MCP, Skills

### Official Computer Use sub-Agent boundary

When the child Agent borrows the parent MCP port, the official `pixcode-cua` cannot be inherited through wildcard. Core uses frozen
official server authority remove it from child snapshot, tool allowlist and SkillPort; profile
When the official CUA server, tool, selector or Skill is explicitly declared, it is returned before the child's first model request.
`SUBAGENT_COMPUTER_USE_UNAVAILABLE`. This rule applies to Explore, general-purpose, custom,
background and resume.

This filtering only changes the child view, not the parent snapshot, MCP lifecycle, or the master Agent's official CUA tool.
The Producer still needs to reject all CUA tool calls when `runtime_scope=subagent`, as they cannot be bypassed by the tool surface
Execution period backstop. See `docs/cua/2026-08-18-subagent-computer-use-unavailable-spec.md` for the complete contract.

The subagent not only runs models and tools, but also triggers the extension system:

- `SubagentStart` hooks input contains `agent_id` and `agent_type`, which can return additional context.
- Agent frontmatter hooks are registered as session scoped hooks and cleaned up at the end of the agent lifecycle.
- agent Stop hooks will be executed with `SubagentStop` event.
- agent frontmatter `mcpServers` is designed to be additively merged on the basis of parent MCP clients, inline MCP client
  Cleanup at the end; PixCode's current child only borrows the parent-owned MCP connection and does not create an inline client.
- Under plugin-only policy, user-controllable frontmatter MCP and hooks will be skipped or restricted.
- `skills` will be parsed and preloaded as meta user message when the agent starts; plugin skills can be parsed by bare name, plugin prefix or suffix match.

PixCode should be hook/MCP/skill are considered external I/O or extend the boundary, must bring trace, permissions,timeout,cleanup and source trust.

## Failure path

Critical failure path:

- Agent teams are not enabled but pass `team_name`.
- teammate attempts to spawn teammate again.
- in-process teammate attempt spawn background subagent, or selected agent definition `background: true`.
- fork child triggers fork again.
- `subagent_type` does not exist.
- `subagent_type` exists but is prohibited by `Agent(agentType)` deny rule.
- required MCP server pending timed out, failed, not authenticated, or has no tool.
- remote agent eligibility is not met, and bundle or session creation fails (remote is not currently supported).
- Failed to obtain agent system prompt, fallback to default agent prompt.
- agent-specific MCP Initialization failed.
- There is no assistant message after the child operation is completed, and an error is reported during the final stage.
- sync agent AbortError.
- Exception after sync agent starts running: The tool call still fails. Attach a partial report to the error text of the model (if there is text), `agentId` line and `<usage>`. For the rules, see "Synchronization Failure" above. Runtime task error (TaskOutput reads it), `error` of `metadata.json`, `output.txt` / `task.output` and `SubagentStopped.payload.error` are the same as the background, writing the original message of the provider obtained from the cause chain; the outer layer `Turn execution failed` cannot overwrite it.
- async agent AbortError, marked killed; the notification does not contain `<result>` (killed does not contain some reports for the time being, see the background final state notification above).
- Async agent ordinary exception, marked failed; when there is text in this run, the notification `<result>` has a partial report, and the App does not display it.
- The provider original message of async agent common exception must enter task notification summary, runtime task error and `SubagentStopped.payload.error` at the same time; the outer layer `Turn execution failed` can only be retained as detail and cannot override the failure reason seen by the parent model or Agent card.
- If worktree cleanup fails or worktree has been deleted externally, it will fall back to parent cwd when resume.
- If the classifier is unavailable or the handoff is judged to be dangerous, you need to insert the warning into the visible result of the parent agent.
- The child history in the session store is missing and the resume fails.
- If there is no target in the registry (the app restarts, the process crashes, the session is closed and then opened after being idle), `SendMessage` reads `metadata.json` according to the output file recorded in the parent transcript to retrieve the target; if there is no target in the transcript, the file cannot be found, it does not belong to this session, or the child session or profile is missing, a structured failure is returned. For the rules, see "SendMessage Current Scope" below.

## PixCode Explore MVP (historical baseline)

This section documents the narrowed scope of the original Explore MVP, which no longer represents the current full capabilities:

- The model visible tool is named `Agent` and the input consists of `description`, `prompt`, optional `subagent_type` and optional `run_in_background`.
- At that time, the first version only supported `subagent_type: "Explore"`, and it defaulted to `Explore` when omitted.
- `Explore` supports synchronized one-shot and `run_in_background: true` background running; after the background is completed, it will enter the next round of model request through the parent session notification.
- The first version at that time did not support resume, fork, worktree, team, MCP, hooks, agent skills or `SendMessage`.
- The child runtime uses an independent session id, but inherits the parent `traceId`, `SubagentSpawned` / `SubagentStopped` events are written to the parent session, and child tool/model/turn events are written to the child session.
- child `tool_call_scheduled` / `tool_call_started` / `tool_call_progress` / `tool_call_result` /
  `tool_call_error` events must be mirrored to the live event sink of the parent runtime for compatible consumers, runtime diagnostics and telemetry observation
  Explore the tools running inside. Mirror events use parent session id, parent turn id and namespaced toolCallId,
  payload reserved `source: "subagent"`, `parentToolCallId`, `childSessionId`, `childToolCallId`,
  `agentId`, `agentType` and `description`. Mirrored events are not written to the parent event store; the source of fact is still the child
  The original events that have been persisted in the session avoid mistaking the child tool as a model visible tool call of the parent agent.
- PixCode Protocol V4 puts Agent/Task details in the child session. Parent ProductProjection in materialize
  The mirrored lifecycle of `source: "subagent"` must be discarded before tool row, and the parent `ToolCallRow` and plan cannot be generated.
  Or file summary; child topic still generates complete tool lines based on original events. The waiting state of the foreground child is determined by the parent Agent tool
  And main turn phase is expressed, background child is expressed by subagent manifest/background work; permissions, questions, etc.
  Blocking interactions continue by subagent origin proxy to the parent session. Desktop continuous uses the same projection bounds as mobile replayable.
- The model of the child runtime only comes from the parsed Agent profile; when the profile does not configure a model, it inherits the `modelRef` and `modelProviderOptions` of the parent runtime at that time. `Agent` tool input does not provide invocation-level model coverage to prevent historical tool call parameters from overwriting the current configuration of Settings or Markdown profile.
- The main runtime currently uses the embedded search branch by default; the main model requests and
  Explore child requests hide direct `Glob/Grep` and are handled through Bash `find` / `grep` function
  broad file/code search. When Windows CMD or legacy shell fallback cannot inject Bash function,
  Just returned to the non-embedded/direct branch and exposed `Glob/Grep`.
- child tool pool switches by embedded search branch: default is `Bash`, `Read`, `WebFetch`, `WebSearch`, `TodoWrite`; direct fallback branch additionally includes `Glob`, `Grep`. It always explicitly excludes recursive, writing, or user interaction capabilities such as `Agent`, `Write`, `Edit`, `ApplyPatch`, `Skill`, `AskUserQuestion`, etc.
- `Agent` declares itself as orchestration layer read-only, `sideEffectScope: session`, and does not require approval; the actual file reading is still performed by the child's read-only tool with its own schema, permissions and trace. `Bash` is the only entry in the child tool pool that may have side effects; its read-only constraints are borne by the permission layer (inheriting the parent session mode and Plan state, shell AST determines read-only, see next article), the read-only ban of the Explore system prompt, and the missing file writing tool.
- The child runtime inherits the permission mode, Plan status and permission services (allowedTools, disallowedTools, in-session authorization) of the parent session, and is equipped with a dedicated Explore system prompt. Whether Bash is read-only is determined by shell AST: read-only commands are allowed; non-read-only commands request approval under the parent session build/edit (proxy returns to the parent session), are rejected under Plan, and are released under yolo; when dangerous command rules are hit under guarded, they are confirmed once and the rest are released; WebFetch is also determined according to the parent session mode. Reason for repair: Explore was fixed to run as yolo and an independent permission service, and only relied on prompt to constrain read-only. After prompt injection, the model can execute any Bash without approval through `Agent(Explore)` in the build or Plan parent session. Business code is scheduled through `SubagentPort` and does not directly rely on the internal implementation of runtime.

The original design source of the background subagent can be found in [Background Subagent first version implementation plan (history)](./07-subagent-background-plan.md). This document is intended to explain the first version of lifecycle trade-offs and does not cover this section and the current contract of `RespondToCoordinator`.

At this stage, when planning to add new agent types in the future, you must first add:

- `AgentDefinitionRegistry` or equivalent contract, declares agent type, description, system prompt source, tool pool, permission boundary, whether background/resume/worktree/user prompt is allowed.
- `ToolPoolResolver`, parses agent declarations into model-visible tool contracts, and uses tests to prove that recursive agents, user interaction and writing tools are not accidentally leaked.
- Sub-agent session history/task state storage contract supports resume, kill, progress, notification and event replay.
- Capability, permissions, timeout, cleanup, trace declarations for extended boundaries of hooks, MCP, skills, remote agents, etc.

## PixCode current implementation

The current implementation has been extended from the original Explore MVP to a profile-backed local agent:

- The tool name visible to the model is still `Agent`; when `subagent_type` is omitted, it defaults to `general-purpose`, and the explicit value is resolved through the agent profile loaded by the current runtime.
- "Agent always runs in the background" switch (2026-11-18, `AgentRuntimeConfig.subagents.alwaysBackground`, enabled by default). Fixed when creating runtime: CLI parameters `--agent-always-background on|off` (prompt, target, TUI, only valid for this startup); App settings "sub-agent always runs in the background" (`agentAlwaysBackgroundEnabled`, enabled by default), which is issued by the Host with the session running preference, read once during creation or cold recovery, hot runtime retains the original value, fork and bypass sessions inherit the parent record, the old Host If this field is not included, it will be processed by turning it on. Session control (CreateSession) New root session: Created by Host in the App, read the current settings; in the independent CLI, it only borrows the infrastructure and reconstructs the runtime configuration, does not inherit this startup parameters, and is enabled by default (same as `--total-tokens-reminder`). Both tool registration entries (first assembly and branch refresh) are passed through `resolveRuntimeAgentAlwaysBackground`, and the Agent is switched together with the schema, description and handler of the Task alias.
  - Enabled: Model-visible input lacks `run_in_background`, and the background line in the description is `- Subagents run in the background; you'll be notified when one completes. Never fabricate …`, launching in the background on every call, returning `async_launched`, with results returned in subsequent turns via completion notifications. When model or plugin instructions still pass `run_in_background` (any value), runtime schema parsing discards this field without reporting an error or affecting execution form; only when the same input contains other errors will the error list include it as a redundant parameter. Profile `background` does not alter the result. Design rationale: parent turn is not blocked by subagents, allowing users to assign other tasks while the subagent runs.
  - When enabled, disable the background for this execution (`modelOverride.background: "deny"`): Agent will silently run in the foreground without reporting an error. Reason: When it is turned on, every call requests the background. Using the error reported when it is turned off will cause every Agent call to fail in the execution of the background.
  - Off: Same as before the switch appeared. The input is optional `run_in_background` (ranked last, the tools section bytes are the same as before), if omitted, it will run in the foreground; if `true` or profile `background: true` is specified, it will run in the background; when the background is requested and the background is disabled, `Idle-time tasks do not support background agents. Run this agent in the foreground.` will be thrown.
  - The workflow child session (`taskType: "workflow_child"`, such as the node of `/expert`) does not look at the switch, and is fixed to close and run, determined by `resolveRuntimeAgentAlwaysBackground` according to taskType. Reason: The node result only takes the reply of one round of the sub-session, and there is no reader in the subsequent completion notification round; the results of the sub-agent started in the background will be lost. Explicit `run_in_background: true` or profile `background: true` will still run in the background here, and the results will also be lost. This is a limitation that existed before the switch appeared.
  - Background tasks continue to use `RuntimeTaskRegistry`, child session, completion notification and runtime command queue, and do not establish a second set of task states.
- When the front-end agent is running and the user sends it immediately, the agent is transferred to the background (same agentId, same set of background lifecycle), and the parent-side result is `async_launched`; the agent in the startup phase, the closing phase (child has completed or failed) and the execution of the prohibited background are still canceled; other stops such as Stop still cancel the foreground agent. When the switch is turned on, the foreground only disables background execution. This transfer path to the background and `autoBackgroundMs` are only triggered when the switch is turned off.
- When creating the child runtime, note whether it is started by the foreground Agent (`subagents.startedInForeground`), and do not change it afterwards; this value will not be updated when switching from the foreground to the background. The child restored by SendMessage runs in the background (it was registered as background before restoration), and the value is false. When the switch is turned on, only the value of disabling background execution is true. The child's background Bash selects the background copy according to this value (synchronize the sub-agent's "no more notification after final reply" sentence, see [04-bash.md](04-bash.md) "Model result mapping rules").
- The runtime registers the model Visible `SendMessage` only when `SubagentPort.sendMessage` is available; the current profile-backed child has the subagent capability turned off and does not inject the port, so `SendMessage` will not be registered. If the child provides this port in the future, tool allowlist/disallowlist will still continue to filter the model's visible tools.
- The built-in agent includes the default `general-purpose` and `Explore` for read-only search; project/user profile can override system prompt, tool policy, model, skills and background settings. See the next item for permission mode. Profile's `tools: ["*"]` still needs to be converged by the global child tool filter, profile `disallowedTools` and runtime allow/disallow rules.
- Child session permission mode: When the profile omits `permissionMode`, it inherits the parent session mode and Plan state, which is the same as the built-in Explore; when the parent is guarded, yolo from any source (including `bypassPermissions`, `dontAsk`) is tightened to guarded. User-level profiles take effect according to declaration; declarations of project-level profiles are stripped during parsing; plug-in profiles (the same rules for official and third-party) only take effect when stricter than the parent session mode. The strictness from strict to loose is plan, build, edit, guarded, yolo. `auto` is not implemented and is handled as inheritance. For rules and threat boundaries, see [Project Configuration Trust Boundary](../../../../../../docs/security/deep-link-project-trust-boundary.md).
- When using `SendMessage` to resume an ended child session, the child session mode is recalculated based on the **current** mode and Plan status of the parent session (the rules are the same as above), overwriting the execution state of the child session when it is dropped. Reason for repair: The recovery path used to follow the mode of child session downloading. The child session restored after the parent session was changed from yolo to build still runs in yolo. The Explore and plug-in bypass child sessions that were downloaded to yolo before the upgrade are not subject to the above rules. The child session restored after the parent session turns on Plan is also not in Plan.
- Both `Agent` and `SendMessage` are declared as read-only (`readOnly: true`) and can be called when the parent session opens Plan; the sub-agent's tools are determined according to the child session mode calculated above. Sending a message to a running subagent only delivers the message and does not recalculate its mode. Reason for repair: `SendMessage` was declared as non-read-only and was rejected by the Plan gate. The parent session cannot wake up the ended sub-agent reissue report under Plan, and the previous Plan recovery path cannot be reached from the model side.
- provider-visible `TaskStop` can stop the `local_agent` / `local_bash` that has been backgrounded in the current runtime; the result `command` of `local_agent` uses a short `description` and must not fall back to the full `prompt`.

### Built-in Explore Identity Boundaries

- `AgentProfile.source` is the identity fact written by the loader and cannot be overridden by frontmatter. project/user profile can be used
  `Explore` with the same name overrides the built-in definition, but retains its own source after overwriting.
- Only `name === "Explore" && source === "built-in"` will use the built-in read-only prompt and dynamic Explore
  tool pool, `explore` toolset, dedicated permission service and yolo when permission mode is not explicitly set.
- The customized Explore with the same name is consistent with other customized profiles, using its own prompts, tools, and according to its own
  `mcpServers` limits the visible scope of the parent MCP; uses the `main` toolset and inherits the permission semantics of ordinary custom agents.

### Child MCP Ownership and Launch Snapshot

- The connection and shutdown life cycle of the MCP adapter belongs to the parent runtime. child just waits and reuses parent
  The startup snapshot saved by `mcpStartupPromise` does not call parent `status()` or `listTools()` again when it is created.
- `mcpServers` only accepts a list of parent server name strings; omitting or empty list means no additional restrictions. Non-empty list by
  descriptor original `serverName` precisely qualified snapshot, only descriptors with connected state at startup are visible.
- The wildcard/inherited toolset and explicit MCP tool verification use the same scoped snapshot; the explicit tool uses the full model visible name
  Matches, does not split back the server from `mcp__<server>__<tool>`.
- child holds snapshot-backed borrowed port: `status()` / `listTools()` only plays back fixed snapshot,
  `callTool()` delegates to parent; connect, reconnect, and disconnect are all rejected, and child close is not propagated to parent.
- This is a fixed startup snapshot semantics: a new descriptor that appears through OAuth or reconnection after parent startup will not appear until parent runtime
  The subagent candidate tool set will be entered after rebuilding.

```text
Parent startup -> MCP snapshot -> parent registry
                         |
Child spawn     -> scoped fixed snapshot -> provider tools -> parent.callTool
                         |
Child finish    -> no parent MCP cleanup
```

### SendMessage current scope

- `to` must be the task/agent id of `local_agent` started by this session. Name alias is not currently supported. Messages are only delivered to tasks in the registry of this process and are not forwarded to subagents running in another process; if they are not in the registry, follow the "Retrieve target after cold recovery" below to retrieve the ended subagent from `metadata.json` and restore it in this process.
- provider-visible description and field description only cover the local-agent subset; teammate mailbox, shutdown,
  Team protocols that are not supported by PixCode, such as plan approval, are not included in the tool description.
- Input schema (cross-session messages are not supported): `required` is `["to","message"]`; `summary` is optional,
  Described as `A 5-10 word summary shown as a one-line preview in the UI. Defaults to the first line of a plain-text message; longer summaries are truncated to 200 characters rather than rejected.`,
  The provider schema declares `maxLength: 200`, which will not be rejected if it is too long during runtime: when it exceeds 200 UTF-16 code elements, the first 199 code elements will be retained.
  (Remove it when there is a high-level agent at the end without cutting it off. emoji Wait for the agent pair) and add `…`;`message` Description keep `Plain text message content`.
  Only messages are delivered to the child (with or without summary; summary is only used for preview). Only blank messages are judged as input errors before PreToolUse hook and permissions. The model receives `<tool_use_error>message must not be empty</tool_use_error>` and PostToolUseFailure is not triggered; the original task description is used when the child resumes the final state, and the summary does not change the description; the App's SendMessage card title uses message to the first non-blank line (consistent with "Defaults to the first line" in the description). The description and length limit of `to` remain unchanged; name, teammate and `"main"` are not supported.
- When the running agent has an active message sink, it is directly delivered to the current turn and returns `steered` or `queued`; when there is no sink or the sink fails to deliver, it enters the pending message queue of the task.
- When the terminal agent still retains the profile and child session id, `SendMessage` reuses the original child session and restores it in the background; returns a structured failure when the target, profile or child session metadata is missing.
- Retrieve the target after cold recovery: the registry is only in the process memory. If the app is restarted, the process crashes, or the session is idle and closed by the resident pool (no subscription for 10 minutes, more than 16 resident sessions) and then reopened, there will be no previous child agent in the registry, but the parent model can still get the agentId from the transcript. When there is no `to` in the registry, press the `outputFile` recorded in the agent part of the agent in the parent transcript, read `metadata.json` in the same directory, reconstruct a final task snapshot (`agentId`, `parentSessionId` must be consistent with this time, and must have `childSessionId` and `profileId`), and then follow the same recovery path as above; the snapshot is only written to the registry during recovery. The index of `agentId → outputFile` is built from all the messages that have been read when the parent session resumes. It is only in memory and does not require more than one IO: all messages are used instead of the active branch. Agents that were rewinded before compact are also in the index, which is consistent with the in-process registry not filtering by branches; resume is completed before the first round, and SendMessage will not be executed before the index. The path only comes from transcript and is not calculated based on the current storage configuration: the user can also find it if he changes the storage configuration later. The reconstructed snapshot brings this `outputFile`, and the recovery operation writes `output.txt` and `metadata.json` in the same directory. The next cold recovery will read the latest status in the same path. If the agentId does not exist in the transcript (the old transcript and `to` were written incorrectly), it will return not found. The status is according to the metadata: `completed`, `failed` are used as usual, `stopped` is recorded as `killed`; `running` means that the final state is not written in that run. Only the child session will no longer write before the start of this process (the same writing time is used to judge the interruption reconciliation during recovery). Otherwise, there may be other processes running it and it will not be recovered; reconciliation also requires that the child has no final state, which is not required here: the child session still has the final result. `failed` is restored, and the continuation is not affected. Just write `stopped (failed)` in the success text. The child session will not be restored if it does not exist. Failure to recover returns the same structured failure as target not found. When another SendMessage during file reading has restored the same target, the one in the registry will prevail and the second runtime will not be started. Write an info log for each retrieval (`event: subagent.send_message.cold_restore`): `outcome` is `snapshot_rebuilt` (the snapshot has been rebuilt, with the status in metadata and the status for recovery; subsequent recovery may still fail, for example, the profile is no longer available), or the reason for not recovering `not_in_transcript`, `no_metadata`, `metadata_mismatch` (`parentSessionId` is inconsistent, or `childSessionId` / `profileId` is missing; the `mismatch` field lists the field names that do not match), `child_session_missing`, `may_be_running_elsewhere`. Reason for repair (2026-11-10): It turns out that if it is not found in the registry, it will directly return that it cannot be found. The parent model cannot continue even if it holds the agentId in the transcript. Known limitations: `running` is only judged by the last write time of the child session. When another process is running this subagent, and it is executing a tool that does not write to the disk for a long time, and the last write is started earlier than this process, it will be regarded as interrupted. When this process is resumed, the two runtimes will interleave writing to the same child session. To strictly distinguish, you need to record the process running it in `metadata.json` and check whether it is alive. This is not done currently (same restriction as "Agent left over from the previous generation runtime"). Another situation with the same limitation: two processes open the same parent session at the same time, neither registry has a target, and call SendMessage on the same ended agent almost at the same time. Both sides read the final state before the other writes `running`, and each rebuilds the snapshot and restores the same child session ("subject to the registry" only coordinates calls within this process). The current product does not support two processes opening the same session at the same time: the desktop is a single instance, and there is only one CLI process in the same workspace; there is no official product for independent CLI/TUI, and simultaneous use with the desktop is prohibited. The same applies to using Preview and the production version at the same time. So no cross-process lock is added. In the future, when multiple processes open the same session at the same time, the parent session itself will also be written concurrently by both parties. Cross-process session ownership should be introduced as a whole, and separate locks should not be restored to the child agent (!3624 review CR-01, 2026-11-11).
- When the previous execution (`runExploreAgent`) has not ended, do not resume, returning structured failure `Cannot resume local agent <agentId>: its previous run is still stopping. Wait a moment, then send the message again. If this keeps failing, start a new Agent instead.`, leaving the terminal state in the registry unchanged. A task having a terminal state does not mean execution has ended: upon watchdog timeout, TaskStop, or App stop, runner first submits failed / killed while the child runtime is still cleaning up after receiving abort (may never settle after abort); starting another runtime on the same child session at this time causes the two runs to interleave writes to this child session. Completion is determined solely by the execution promise: runner records it by child session when invoking `runExploreAgent`, removing it after settling without adding a timeout; while the old execution has not settled, continue refusing, with the final sentence offering the alternative to start a new Agent. When refusing, emit an info log (`event: subagent.send_message.resume_refused`, `reason: previous_run_stopping`). The cancellation path requires waiting for child runtime shutdown before execution settles; normal completion with standing work returns early while the runtime retires in the background, which is outside this rule.
- The visible success copy of queued and terminal resume models are respectively fixed to:
  `Message queued for delivery to ${to} at its next tool round.`;
  `Agent "${to}" was stopped (${status}); resumed it in the background with your message. You'll be notified when it finishes. Output: ${outputFile}`.
  `steered` is an active-turn extension of PixCode that maintains existing independent copy.
- When the target is not found (either in the registry or cold recovery, or the target is not a local agent), a structured failure is returned, and the model receives plain text without `is_error`:
  `No agent named '${to}' is reachable.\nUse the agentId returned in the Agent result to message a local agent.`
  (2026-11-14, turned out to be `No active local_agent task found for target ${to}.`). PixCode has no tools to list contactable people.
  So the second line points to the agentId in the Agent result.
- terminal resume continues to publish only `SubagentSpawned(background=true, resumed=true)`; V4 in the same projection
  Reuse the original `agentId` / `childSessionId` to restore running row and cancelable background work, and retain the original
  The `parentToolCallId` of `Agent` tool call serves as the row display anchor. It must not be overwritten with this `SendMessage` call id.
  It is also not allowed to reissue `BackgroundTaskStarted` for the same resume; Stop continues to follow the existing runtime task abort path.
- `status: "success"` only means that the message has been `queued`, `steered` or accepted through `resumed_background`, but does not mean that the target agent has read, accepted the task or replied.
- lowercase `send_message` is an independent session mailbox tool and does not reuse the local-agent routing, output or display semantics of `SendMessage`.
- There is currently no standalone universal resume tool, nor does fork, worktree, team or cross-session mailbox capabilities implicitly fall under `SendMessage`.

### RespondToCoordinator current scope

- `SendMessage` remains parent/main-only. The legal round boundary receiving band of the running child after the end of the current tool batch
  The steer input identified by `Message from coordinator:` does not interrupt the execution of a single tool or parallel batch.
- coordinator response port is configured, `taskType === "subagent_child"` and is not global
  `toolDisallowlist` When disabled,child Just exposed child-only `RespondToCoordinator`.Explore runtime will be in the end
  The child control tool will be replenished after allowlist is exchanged; Plan mode is released through explicit capability, and the session is not
  Mutation disguises itself as read-only.
- `RespondToCoordinator` only queues the reply into the parent runtime command queue and does not end the child's current task; enqueue
  Success does not mean that the parent has been read, persisted, or replied to.
- After the response command is drained by the parent, the complete `<summary>` / `<message>` carrier is sourced
  `subagent_message`, visibility `model-only` are written to parent model history and session store. it does not enter the user
  Visible message, session title or read results of `ReadSession`, but raw session export, diagnostics, storage budget and compact
  Must be treated as if it may contain this content.
- synthetic user message source `subagent_message` is not `SessionEventType.SubagentMessage`
  lifecycle/progress event, nor child transcript mirror. See the complete contract
  [Subagent RespondToCoordinator](../../../../../../docs/subagent-respond-to-coordinator.md).

### SendMessage and TaskStop display projection

- Tool output and model content maintain their respective provider-visible contracts; the display layer data is generated through an independent `ToolResultDisplayPayload`, and the visible results of the model must not be reversely modified.
- `local_agent_message` only contains business `status`, optional `error` and optional `message`; `error`, `message` are each subject to a 4 KiB UTF-8 budget.
- `task_stop` contains `taskId`, `taskType`, optional `command`, `message` and optional `truncated`; `command`, `message` are each subject to a 16 KiB UTF-8 budget.
- display is generated from the original output of the handler, delivered through live `tool_call_result.result.display`, and written into the versioned metadata of the completed tool part. It cannot be mixed into hook additional context.
- See `docs/ui/tool-display-rendering.md` for the Desktop/Web display specification; the suspension adaptation and acceptance conditions of CLI TUI are recorded in `TODO(TUI display parity)` of [Tool Change Chain](./00-tool-change-chain.md).

## PixCode design conclusion

The first version does not recommend writing `SubagentTool` directly into a giant tool. It should be split into a set of stable interfaces:

- `SubagentTool`: model visible schema, permission entry, result serialization.
- `AgentDefinitionRegistry`: Load built-in/project/user/plugin/policy agents to do coverage, parsing failure reporting and capability filtering.
- `ToolPoolResolver`: parse available tools by agent policy, permission mode, async/fork/team.
- `SubagentContextFactory`: Creates an isolated `ExecutionContext`, responsible for trace, abort, read cache, content replacement, app state proxy.
- `AgentRuntime`: Execute query loop, consume message stream, trigger hooks, skills, MCP cleanup.
- `SubagentTaskService`: manages foreground/background status, progress, kill, auto-background, notification.
- `SessionStorePort`: session messages/parts, session entries, resume hydration.
- `SubagentMessageRouter`: delivers messages by agentId/name, supports pending queue and stopped resume.
- `WorktreeIsolationPort`: Create, detect changes, clean and restore worktrees.
- `RemoteAgentPort`: remote agent eligibility, bundle, launch, status, notification.

Minimum test set:

- Omit `subagent_type` and select `general-purpose` when fork off, and fork when fork on.
- unknown agent type and denied agent type return differently structured errors.
- It can be successful after required MCP pending, failed or no tool will report an operational error.
- agent tool pool correctly excludes `AskUserQuestion`, `TaskOutput`, recursive `Agent`, etc.
- async agent returns `async_launched` and generates task notification after completion.
- The running agent's `SendMessage` enters the pending queue, and the stopped agent can resume from the persistent session history.
- The worktree is automatically cleaned if there are no changes, and the path and branch are retained if there are changes.
- The fork child agent inherits the parent system prompt, tool pool, and thinking config, and recursive forks are prohibited.
- The sync agent can be backgrounded and continue to complete with the same task id.
- abort, silent timeout, exception, no assistant message, and missing session history all have stable errors; among them, abort
  When it is necessary to override the child runner/model promise to never settle, the outer `Agent` can still stop waiting and silently timeout
  Need to cover the scenario where the child does not have any session events and the promise never settles.
- All spawn, tool call, hook, MCP, task state, notification, and resume events carry the same `traceId` and record the parent session/turn/toolCall/span relationship.
