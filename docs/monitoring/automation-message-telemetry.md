# Time job / Time job message buried

> Status: Timing source attributable MVP Accessed; Task V1 for free time. Use the same message event link. See the contract. `docs/monitoring/off-peak-task-telemetry-v1.md`. The content of the "Future Free Time Tasks" and telemetry outbox in this paper is a history evolution program. In conflict with V1, the contract prevails and V1 is not achieved outbox/retry/restart replay.

## Objective

1. The timing and the rest of the future are real. Agent Enter the rotation, the normal conversation should be repeated `message_completion` and `agent_step`, to harmonize time frames, tool use, token and success rates.

Adds only the smallest source dimension and does not transfer the text, file path or tool input/output. Time job creation wheel and follow-up operation use

2. Use existing time job tool when creating `automationId` Make agent_step.tool_name=croncreate and message_complement; If you're not allowed to pass the original on the link, UUID, which is passed on to stabilize Hash, but no new field ID is added.

```text
Ordinary chat
UI commandId/inputId
        |
        +-- SessionPane ACK -> UI telemetry seed
        |
        +-- message_completion / agent_step -> /event/report

Scheduled tasks (implemented)
automation_runs.runId -> Host traceId -> inputId/sourceCommandId
        |                         |
        +-- trigger: schedule/manual
        +-- automationId (rule-level stable association key; execution context of this round)
                                  |
                                  +-- CLI TurnStarted to create trusted telemetry seed

Free time tasks (not implemented)
Spec: offPeakTaskId -> Future Host sendPrompt -> inputId/sourceCommandId
```

## 1. General message incident calibration

Public Associated Fields:

| Fields                          | Meaning                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `talk_id`                       | task / session ID.                                                                                                         |
| `message_id`                    | Current input wheel ID; V4 Counterpart `sourceCommandId` / `inputId`. The same round of command and step must be the same. |
| `model_name` / `model_provider` | This round of actual models with provider.                                                                                 |

### `message_completion`

Round Agent Final summary entered; Every one `talk_id + message_id` Up to one.

| Field Groups                              | Fields                                                                                                            | Meaning                                                                                                                                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organisation                              | `request_time`,`duration_ms`,`time_to_first_token`,`waiting_ms`                                                   | Send time, end-to-end time, first token time, permissions, etc. to aggregate.                                                                                                                                                                |
| Usage                                     | `input_tokens`,`output_tokens`,`reasoning_tokens`,`cached_input_tokens`,`cache_write_input_tokens`,`total_tokens` | Master of this cycle Agent Use the amount.                                                                                                                                                                                                   |
| Steps and tools                           | `agent_step_cnt`,`tool_call_total`,`tool_call_failed`                                                             | The number of step and the tool to call statistics for the current round.                                                                                                                                                                    |
| Result                                    | `status`,`error_type`,`error_msg`                                                                                 | `success` / `fail` / `user_interrupt`; Failed to use `error_type`,`error_msg` The original text of the original text should read `[redacted]`, empty string stays empty.                                                                     |
| Snippet identity field                    | `plan_status`,`plan_product_id`                                                                                   | \_Other Organiser `coding_plan` / `start_plan` / `no_plan` / `unknown`; Back-end stabilization of the current package ID.                                                                                                                    |
| Source and Association (New)              | `message_source`,`task_trigger`,`automation_id` / `off_peak_task_id`                                              | Writing `event_extra_detail`; Identify the source, time/immediate operation and link the time job creation wheel to the subsequent operation.                                                                                                |
| Time-run sequence (add, only timed tasks) | `scheduled_at`,`schedule_lag_ms`                                                                                  | Writing `event_extra_detail`; Unix milliseconds of time stamp triggered by this program, and Host accepts the execution time minus `scheduled_at`. Only `task_trigger=schedule` (b) Value; Manually run empty, without copying to each step. |
| Compatible indicators                     | `file_change_cnt`,`generated_code_lines`,`ask_mode`,`retry_cnt`                                                   | Existing statement compatible fields; Part of it follows the historical caliber.                                                                                                                                                             |

### `agent_step`

(b) The steps taken to implement the commitments made during the round; `message_completion.agent_step_cnt` It must be equal to the number of articles actually reported as successful in the round.

| Field Groups                 | Fields                                                                  | Meaning                                                                                                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Orders and Types             | `step_id`,`loop_index`,`step_type`,`is_tool_call`                       | `step_id` It's the same. `message_id` The only sign of stability that has been received is the rest of the page. `loop_index` is the serial number of the cycle; Type is `reasoning` / `generation` / `tool_call`. |
| Tools                        | `tool_name`,`tool_call_id`                                              | Tool step name and call ID; Non-tools are empty.                                                                                                                                                                   |
| Times and Results            | `duration_ms`,`waiting_ms`,`generation_tail_finalize_ms`,`status`       | Step length, permission waiting, end-of-text frame closing time and success/failure/overtime.                                                                                                                      |
| Usage and error              | `input_tokens`,`output_tokens`,`cached_tokens`,`error_type`,`error_msg` | Current caliber step size; Failed to use `error_type`,`error_msg` The original text of the original text should read `[redacted]`, empty string stays empty.                                                       |
| Source and Association (New) | `message_source`,`task_trigger`,`automation_id` / `off_peak_task_id`    | Normal input is the same `message_completion` (a) Consistency; The source for the breakdown of the individual profile called for by the independent context subagent.                                              |

`send_btn` It is a user click/submission event and should not be forged by a back-office automatic task; Auto-tasks only return to file and step.

`step_id` More than just the report field: the same input wheel can legally generate more than one `agent_step`, try again or Host restart the same shut-down step must remain the same `step_id`. Therefore, the event instance identity for step/ Logical key for Outlook/only binding is `message_id + agent_step + step_id`; We can't just use it. `message_id + event_type`.

## 2. Minimum source distinction

Retain source fields for both events:

```ts
message_source: "chat" | "background_subagent" | "background_task" | "scheduled_task" | "off_peak_task";
task_trigger: "schedule" | "manual" | "";
automation_id?: string; // Scheduled tasks: directly use the existing automationId
off_peak_task_id?: string; // Free time task: use the existing offPeakTaskId directly in the future
```

Only `message_completion` Yes. `message_source=scheduled_task` The following additional information will be provided:

```ts
scheduled_at?: number; // automation_runs.scheduledAt, Unix milliseconds; empty when manual
schedule_lag_ms?: number; // The time when Host accepts this input - scheduled_at; empty when manual
```

These two fields describe a run at once, not a single one. Agent Step, so don't write `agent_step`; All steps running the same time can be used through the existing `message_id=runId` Link back to this article.

- Normal input: `chat` + Empty `task_trigger`.
- Scheduler to dot run: `scheduled_task` + `schedule`.
- Time job "run now": `scheduled_task` + `manual`.
- Future idle tasks: `off_peak_task` + Empty `task_trigger`; If there is a synonym for "immediate execution" in the future, a separate extension triggers the count.

`message_source` (a) is a silo-scanning field; `task_trigger` Only the mode of commencement of a time-bound task is added. Common input, time job and idle task source identified and frozen to this point at the prompt appointment `inputId`. Background non-fiction mine `agent_step` Maintain existing `background_task` \_Other Organiser Only when the result is clearly consumed and the source is clearly subagent, the final result is the result. `message_completion` It's the only way to break it down. `background_subagent`, keep if specific sources cannot be identified `background_task`.

The independent cause of the main continues to be the same. `message_source` Field breakdown: `background_subagent` (i) A call for a decision clearly identified as subagent by an admission metadata; Keep when specific source cannot be identified `background_task`. During User Query active-loop At the time of the results, the current cycle would remain. `message_source=chat`, not recast as the result of consumption. Display when multiple fundamental notification merges into a round `originMeta` The representative ' s mandate may be retained; Cause and effect sources are frozen only when members are of the same origin, mixed or missing sources are retained uniformly `background_task` is not affected by the order of arrival of the notice.

> ** The source cannot be judged by the ID alone.** `talk_id` and `message_id` "Whose round of execution is this?"Source judgement reading `event_extra_detail.message_source`, the time job trigger is read `event_extra_detail.task_trigger`.

```text
Trusted Host calculation source (rather than inference by session)
    |
    +-- UI normal input -> chat
    +-- automation_runs.runId    -> scheduled_task + schedule/manual
    +-- future offPeakTaskId     -> off_peak_task
    |
    v
Agent_step + message_completion of the same inputId reuses the same source
```

### Time job ID, create and run wheel

Timed tasks and future idle tasks should generate standards `talk_id` and `message_id`. The current scheduled task has passed. CLI `TurnStarted` Generates trust. `prompt.accepted` telemetry fact, create seed for run-wheel and send standard command / step events. Creates a rule that is different from the next one, not shared `message_id`; They're through. `automationId` Association.

There are only two core IDs in the time field:

```text
automationId = a scheduled timing rule that has been placed
       |
       +-- runId #1 = once to the point execution
       +-- runId #2 = Execute next time
       +-- runId #3 = User clicks "Run Now"

Relationship: automationId 1 : N runId
```

This is the same time-bound implementation. `runId` It'll be reused as it is. Agent , and telemetry's input identifier; They're not different IDs:

```text
automation_runs.runId
  = Host sendPrompt.traceId
  = V4 commandId
  = Agent inputId
  = telemetry sourceCommandId
  = /event/report message_id
```

This equation is also valid for the "repeated bound session" and the "new unbound task created manually for UI" distribution paths. `createTask` Self-generated session track only describes a session operation, which cannot continue as the first entry process `traceId/inputId`; Otherwise... CLI Could not recognize from input ID `manual` / `schedule`, renderer would not have created the telemetry seed for the executive wheel, and eventually the whole wheel was missing. `agent_step` and `message_completion`. Sending prompt after new session must be visible and overwrite this time `runId`.

`talk_id` It's another axis: it means, "Where is this operation going?" session/task Implementation in progress". Reuse the rules for binding sessions `targetTaskId`; Create a new task without binding rules. So a complete burial can be read:

```text
talk_id = which session to execute
message_id = which time in this session is scheduled to run (runId)
```

| Fields             | Scope and method of generation                                                                          | Purpose                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `automationId`     | A time rule, one for each schedule/manual run, remains unchanged.                                       | Create a wheel and all executive wheels `event_extra_detail.automation_id`;** Not ** `message_id`.                                                                                                                       |
| `runId`            | Run one at a time: `automationId:scheduledAt` or `automationId:manual:uuid`.                            | Host `traceId`, remembracing the executive wheel `inputId/sourceCommandId/message_id`; It's the namespace of the current round of burial sites, etc. Completion with which to distinguish, step must also add `step_id`. |
| `scheduledAt`      | `automation_runs` The current theoretical trigger time (Unix ms); Manual run is empty.                  | Writing this Session `message_completion.event_extra_detail.scheduled_at` and calculation of delays in movement control; ** Not a rule ** cron expression.                                                               |
| `talk_id`          | This is where we're going. session/task ID; The binding rules are reused, no binding rules are created. | Integrate the current round of command and step into the executive session; ** Not ** Time rule ID.                                                                                                                      |
| `cronAutomationId` | dialogue meta belongs to the tag.                                                                       | UI grouping/tool segregation only; Can't do a source or create-run a connection.                                                                                                                                         |

```text
Create wheel: normal chat
talk_id = T0
message_id = M0
agent_step { tool_name=CronCreate, status=success, automation_id=A }
                                      |
                                      | multiple references to A after automation_runs
                                      v
Nth execution round: scheduled task
talk_id = T0 (bound session) or new task
message_id = runId=R1
message_completion / agent_step {
  message_source=scheduled_task,
  task_trigger=schedule|manual,
  automation_id=A
}
```

Count through. `automation_id=A` Create `CronCreate` Step and follow-up multiple times; Create Wheels `M0` With the executive wheel. `R1` Keeps the difference so that the multiple running of a rule is not incorrectly merged into the same message.

Reuse future idle tasks directly `offPeakTaskId`: Implementation `message_id` Use its single execution ID (run ID if there is another RUID) and cross-cycle id `off_peak_task_id=offPeakTaskId`. The current idle task is not achieved. `CronCreate` Indicator erroneously referred to as "number of users for task configuration during idle hours".

### Query number of users to create a timed task (%1)MVP)

Do Not Add `task_configuration_created` event. As Existing Agent Tol step as a successful creation fact:

```text
element_name = agent_step
event_extra_detail.tool_name = CronCreate
event_extra_detail.status = success
event_extra_detail.automation_id = A (not empty)
```

After the condition is filtered, `count(distinct user_id)`,** "Users successfully configured through dialogue"**. `automation_id` To use to create step and subsequent execution data join, not for user weight.

For the time being MVP Do not include a timed task created manually, nor a idle task: a idle task has not been achieved and is currently Spec a direct service creation without natural origin `CronCreate` agent step. You can't fake a mission if you keep the entrance in the future while you're busy. `agent_step`; A separate definition of the operational site where it was created to succeed was needed. If product is changed to by Agent tool creation, use independent `tool_name=OffPeakCreate` and `off_peak_task_id`, can't be reused `CronCreate`.

Current event calibration is not independent `agent_id` As message attachment key. `talk_id + message_id` Sufficiently linked to one execution; If relevant Agent/provider Go ahead. `agent`,`model_provider`,`model_name` Don't put `automationId` or `runId` Concealed as `agent_id`.

### Availability of existing fields

| Existing Fields                 | Conclusions                                                      | Reason                                                                                                                                                                                |
| ------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Time job `runId`                | Namespaces for message IDs and chalk etc. of the executing wheel | Current `runId -> Host traceId -> inputId/sourceCommandId`; Every time you run the only one. `message_completion` Weight with it. Multiple. `agent_step` More. `step_id` Distinction. |
| Time job `trigger`              | Yes, you can. `task_trigger` Source                              | Enduring As `schedule` / `manual`.                                                                                                                                                    |
| Time job `automationId`         | Create a link key for the wheel and the running wheel            | Writing `event_extra_detail.automation_id`; It is also currently being used for the isolation of the current instrument.                                                              |
| `cronAutomationId`(task meta)   | Can not open message                                             | This is the task class; The regular user message of the follow-up to the session may also be brought with it.                                                                         |
| `inputId` / `sourceCommandId`   | It can only be associated, not classified.                       | All inputs have the ID.                                                                                                                                                               |
| `clientMode=desktop-continuous` | Can not classify                                                 | Normal desktop char and timed tasks are the same.                                                                                                                                     |
| `querySource`                   | Unused                                                           | It is an internal source of model requests, not a product-level source.                                                                                                               |
| `offPeakTaskId`                 | Intraconnective Keys for the Future                              | The idle task is currently only Spec and does not yet runtime, repo, scheduler or UI.                                                                                                 |

## 3. Current MVP Run links and borders

Normal V4 entered in renderer `SessionPane` Copyed ACK , create later; Then live facts as `agent_step` and `message_completion`.

Time job called by Scheduler Host `dispatchCronRun -> sendPrompt`Take it. `runId` It's called `traceId/inputId`. CLI Release non-text-free on trusted mission `prompt.accepted` fact, desktop substantive workspace subvisor creates a lifecycle accordingly, reuses the existing UI `/event/report` Syndication and reporting.

```text
scheduler / Run now
  -> Host sendPrompt(runId, automationId)
  -> CLI TurnStarted (trusted admission fact)
  -> prompt.accepted telemetry fact (no text)
  -> desktop-continuous workspace supervisor
  -> agent_step* + message_completion
```

It's... MVP Reuse Desktops Only `desktop-continuous` Live telemetry attachment, not on Web `web-remote-replayable` snapshot/gap Restore the link. Renderer does not exist or may be omitted if the condition is not in place; Host telemetry outbox should be achieved if no one is required to maintain a reliable delivery, and cannot sink to main or relay.

## 4. Programme achieved and follow-up evolution

### Quantification of Tasks

The product target can be summed up as two things: a repeat message point for scheduled/free missions; \_Other Organiser `CronCreate` Creates a step that can be associated with subsequent scheduled running. The project realization proposal is to be broken down into three parts, with a clearer boundary:

```text
Task 1: Execute source and ID transparent transmission
  scheduled: runId -> traceId/inputId/sourceCommandId/message_id
  off-peak: future offPeakTaskId (or its runId) -> same input link
  Comes with message_source, task_trigger, automation_id/off_peak_task_id
  The completion of schedule run is also attached with scheduled_at, schedule_lag_ms
  runId is an idempotent namespace for events: completion uses runId, step uses runId + step_id

Task 2: Execute message buried point wiring
  scheduler / future off-peak Host dispatch
    -> Create telemetry seed or Host reporter
    -> Standard message_completion + agent_step

Task 3: CronCreate has been used to create step and add related fields.
  CronCreate repo commit success
    -> agent_step { tool_name=CronCreate, status=success, automation_id }
    -> Can be joined with subsequent runs of task 2 by automation_id
```

Mission 1 Resolves "Where does this round come from, how do I have coherence"? Task 2 Resolve "Unpassed UI can still report"Task 3 Resolves " how to create a connection between action and subsequent operation, how to statistically dialogue the creation of a timed task".

All three options need to be complemented by the same linkage link: `CronCreate` The tool finality will only be V4 if it is written successfully. `tool.lifecycle` telemetry fact attachment `automationId`(with ID only, without prompt or tools output); Subvisor map it into this article `agent_step.event_extra_detail.automation_id`. Then, when Host sends running, put the same `automationId` Freeze to the running command with each step. The current fact schema is state. This field requires a visible statement in the shared planetry protocol. It cannot be assumed by UI on an ad hoc basis or pushed back from the task meta.

```text
CronCreate repo commit
  -> terminal tool.lifecycle { toolName=CronCreate, automationId=A }
  -> agent_step { tool_name=CronCreate, status=success, automation_id=A }

dispatchCronRun { runId=R, automationId=A }
  -> message_completion / agent_step { message_id=R, automation_id=A }
```

### Scheme A: Host adds a trust to the existing renderer subvisor MVP Achieved)

Host's here. `sendPrompt` accepted post release without text `automation prompt accepted` Facts, including `sessionId`,`inputId/runId`,`message_source`,`task_trigger` and `automation_id`; Schedule run still contains `scheduled_at`,`schedule_lag_ms`. Renderer subvisor uses it to create the same lifecycle as UI, to consume existing live facts.

- Advantages: Minimum changes, direct reuse of current `messageTelemetry` Aggregation and `/event/report` Report.
- Limit: Renderer reload, window does not exist or may still be omitted if the window is not ready.
- Application: Validation of time-bound task scale and field calibres first MVP.

### Scheme B: Host Direct Re-use `/event/report` The life cycle of the news

Puts the current UI source-neutral The polymer logic draws into a module that can be called by Host. Host against automation/ off-peak Enter the standard to report at accepted, step closing, triminal `agent_step` / `message_completion`, and freeze the source and `automation_id` / `off_peak_task_id`; Could not close temporary folder:%s `scheduled_at`, `schedule_lag_ms`; UI keeps only regular reports for chat.

- Advantages: Without relying on renderer, timed tasks and future idle tasks can be accessed.
- Limit: Need to specify reporter owner, avoid UI versus Host `inputId` Double-report.
- Minimal rule: `chat` Reported by UI; `scheduled_task` / `off_peak_task` Only report by Host.

### Option C: Scheme B + Host temetry outbox (recommended to be officially online)

Add light-weight outbox: accessible, step-by-step, and triminal `message_completion` Each of them is to be recorded. Record Carrying `runId`,`automationId` and the incidence level `outbox_event_id`; The tag is completed after the batch was successfully sent from the backstage.

`automationId` For cross-cycle association only, this cannot be a distinguishing condition for a single outbox record. `runId` Equals the current round `inputId`, but there can be more than one in the same operation `agent_step`, so the key must contain the event case identity:

```text
accepted seed:       runId + ":accepted"
agent_step:          runId + ":agent_step:" + step_id
message_completion:  runId + ":message_completion"
```

of which terminal no additional generation of second `/event/report` (a) Final events; It's the only one that shuts down. `message_completion`. If the attainment layer needs to be permanently originalised, it must also use a separate fact ID for it, not with `agent_step` Shared `event_type` Level key, etc.

```text
accepted / finalized step / terminal
        -> SQLite telemetry outbox (event instance level outbox_event_id)
        |      |- runId:accepted
        | |- runId:agent_step:step_id # One entry for each closed step
        |      `- runId:message_completion
        -> Batch /event/report
        -> Mark delivered after success; retry asynchronously on failure
```

- Advantages: Do not block scheduler or model flow; Host restart and re-try after network failure. It can cover no one for execution.
- Cost: Add a new logic of durability and delivery clearance.
- Boundaries: not a flow-based chunk library; Only accepted, each final step, once-completion, log HF details `debug`. Same when retrying or rebooting Host `outbox_event_id` (b) Do not repeat the delivery; Different. `step_id` Must be delivered separately.

## 5. Order of recommendations and acceptances

1. Added in shared policy context/ live fact `message_source`,`task_trigger` and `automation_id` / `off_peak_task_id`; Add a new page for schemule run `scheduled_at`, `schedule_lag_ms`. Normal Chat Default `chat`, and keep old calls compatible.
2. Time job running already enabled `runId` As executing message ID, `automationId` (b) Cross-cycle linkages; Tasks for Future Busy Time `offPeakTaskId` Take the same interface.
3. Current program A validates field and event payload; Option C is used if no one is required to maintain reliable statistics.
4. Compliments the following assertion:
   - `CronCreate` Only after successful writing of automoment repo will be `agent_step(tool_name=CronCreate, status=success)`, and carry non-empty `automation_id`; Failure, cancellation or repetition cannot be counted as successful creation;
   - schedule run: same `inputId` Complement and all step `scheduled_task/schedule`, and carry corresponding `automation_id`; Could not initialise Bonobo `scheduled_at` It's equal to that. `automation_runs` records, and `schedule_lag_ms >= 0`;
   - Run Now: Yes `scheduled_task/manual`, still using the same `automation_id` Different. `message_id=runId`; `scheduled_at` and `schedule_lag_ms` They are empty;
   - Create Wheels `CronCreate` Step is the same as every subsequent operation `automation_id` join; Do not turn the creation wheel inputId Reuse in operating wheels;
   - Follow-up manual message from the same cron session: still `chat`, and do not carry this attachment executed `automation_id`;
   - A run that includes researching, two tool calls and generation, which lasts four different `runId:agent_step:step_id` , the step record; Four step after sending failed, Host restarts or repeats the terminus, are exactly as reported once, and complete `agent_step_cnt=4`;
   - Host/renderer Reconnect or repeat: for example of the same event `outbox_event_id` (b) Not repeat the report; You can't just press it. `inputId + event type` (b) Heavy weight;
   - When the free time task is accomplished: `off_peak_task`, and does not rely on the source of extrapolation, session ID or workspace path.
