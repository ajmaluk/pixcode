# Span, Attribute, Event and Metric Dictionary

> This article defines the text as the Span, Attribute, Event and Metric of Telemetry Schema Version 6. Example of design principles and call [CLI Agent Telemetry Design and Development Code](../cli-agent-telemetry.md).

This document requires manual maintenance. TypeScript can bind Setter parameters, but it cannot replace the description of the meaning of the field, missing semantics, privacy, base figure, query use and inheritance relationship. This document must be updated simultaneously when any Span, Attribute, Event, Metric or compatible aliases are added or modified.

## 1. Naming and type agreement

### 1.1 Span Name

Span Name stable and low base:

```text
agent_turn
agent_step
tool_execution
command_execution
context_compaction
detached_operation
model_call
model_attempt
```

No other building `span_type`. Indexes, models, Provider, the dynamic value of the Tool Name enters only Attribute.

### 1.2 Canonical Attribute

```text
pixcode.<span_name>.<property>
pixcode.execution.<property>
pixcode.telemetry.<property>
pixcode.runtime.<property>
pixcode.device.<property>
```

Span Attribute uses underline Span Name, for example `pixcode.model_attempt.requested_model`. Metric name uses the Otel-style dot subdivisions, e. g. `pixcode.model.attempt.duration`. The two are different, not mechanically interchangeable.

Have agreed:

- Time Attribute specified `_ms` End, in milliseconds;
- The name of Otel Unit for Duration Metric is `s`;
- Count/Index is the integer number;
- Token is not a negative integer;
- Boolean values are written only when the facts are clear;
- No indication of "not observed/not applicable" cannot be explained by false or 0;
- Snake_case;
- Original Provider Model/Finish Reason/Error Code is not artificially folded, but is bound by length and character.

### 1.3 Field source phase

Fields do not need to run Schema Registry. They are written at the stage of arrival of the facts:

| Phase    | Typical sources                    | Typical Fields                                   |
| -------- | ---------------------------------- | ------------------------------------------------ |
| Start    | Span was confirmed when creating   | operation, tool_name, requested_model            |
| Progress | First identified in the life cycle | first_content, permission_decision, HTTP status  |
| Terminal | It's done.                         | outcome, failure_stage, exit_code, finish_reason |
| Resource | Sure when Runtime is created       | version, build, runtime surface                  |

Writer is the field entrance, and the visible Key in Runtme is the output map.

## 2. Resources fields

### 2.1 Trace Resource

| Fields                             | Type    | Meaning and source                                                                     |
| ---------------------------------- | ------- | -------------------------------------------------------------------------------------- |
| `service.name`                     | string  | Default `pixcode-cli-agent` control. OTEL Configure Overwrite                          |
| `service.version`                  | string? | CLI bundle actual built-in version from `apps/pixcode-cli/package.json` Build Infusion |
| `service.instance.id`              | string  | Every one CLI Random instance of process ID                                            |
| `deployment.environment.name`      | string? | Product environment                                                                    |
| `process.runtime.name`             | string  | `nodejs`                                                                               |
| `process.runtime.version`          | string  | Node Version                                                                           |
| `os.type`                          | string  | Node `process.platform`                                                                |
| `host.arch`                        | string  | Normalization CPU Structure                                                            |
| `pixcode.telemetry.schema_owner`   | string  | Fixed `cli`                                                                            |
| `pixcode.telemetry.schema_version` | integer | Current `5`                                                                            |
| `pixcode.product.version`          | string? | Desktop/Product Build Version                                                          |
| `pixcode.build.commit_id`          | string? | Complimentable Build Committee                                                         |
| `pixcode.runtime.surface`          | enum    | `standalone_cli` / `desktop_local_host` / `remote_workspace_host`                      |
| `pixcode.runtime.distribution`     | enum    | `source` / `development_bundle` / `packaged` / `unknown`                               |
| `pixcode.device.installation_id`   | string? | Protracted randomly install a pseudonym, not a hardware ID                             |

### 2.2 Metric Resource

Metric retains service, version, environment, Runtme, platform and build fields, but omits:

```text
service.instance.id
pixcode.device.installation_id
```

The reason is that they enter the Metric Series identity, resulting in a separate time series for each installation and process. Use Metric Exporter DELTA Temporality, fit for a lot of short life cycles. CLI Producers.

## 3. Query Production (implementing associated projection)

The following fields are from unchangeable `AgentTelemetryExecutionContext`, only projection of the key that really needs to be independently retrieved. They're not Span inheritance, they're not substitutes. Parent/Link.

| Fields                                | Type    | Meaning                                                            | Mainly present location                |
| ------------------------------------- | ------- | ------------------------------------------------------------------ | -------------------------------------- |
| `pixcode.execution.session_id`        | string? | Current Session                                                    | Turn, Detached, Call, Attempt          |
| `pixcode.execution.parent_session_id` | string? | Child's father Session                                             | Ibid.                                  |
| `pixcode.execution.turn_id`           | string? | Current Turn                                                       | Yes. Turn All Keys for ContextSpan     |
| `pixcode.execution.parent_turn_id`    | string? | Child's father Turn                                                | Turn, Detached, Call, Attempt          |
| `pixcode.execution.query_id`          | string? | Query ID                                                           | Turn, Detached, Call, Attempt          |
| `pixcode.execution.actor_kind`        | enum?   | `main` / `subagent` / `workflow_child`                             | Turn, Tool, Detached, Call, Attempt    |
| `pixcode.execution.agent_name`        | string? | Controlled Agent Name                                              | Turn                                   |
| `pixcode.execution.identity_state`    | enum?   | `authenticated` / `anonymous` / `unknown`                          | Turn                                   |
| `pixcode.execution.user_subject_id`   | string? | Controlled user subject ID                                         | Turn                                   |
| `pixcode.execution.launch_surface`    | enum?   | `desktop` / `standalone_cli` / `web_remote` / `automation` / `bot` | Span with ExchangeContext              |
| `pixcode.execution.tool_call_id`      | string? | Tool Call Link ID                                                  | Tool, Comand, in the tool Call/Attempt |
| `pixcode.execution.logical_call_id`   | string? | Logical model calls ID                                             | Call, Attempt                          |
| `pixcode.execution.model_operation`   | enum?   | Attempt's father Call Operation                                    | Attempt                                |
| `pixcode.execution.model_role`        | string? | Attempt's father, Call Model Rolle, come on.                       | Attempt                                |

`user_subject_id` is not currently a Hash field; The caller can only inject the ID of the subject identified by the product identification boundary. Installing ID and user subject ID is prohibited as Metric Label.

## 4. Lifecycle Field Succession

Each operation Span uses its own prefix to inherit the same set of life-cycle syntax. For example: `model_attempt` Generate:

```text
pixcode.model_attempt.outcome
pixcode.model_attempt.failure_stage
pixcode.model_attempt.error_category
pixcode.model_attempt.error_type
pixcode.model_attempt.error_code
pixcode.model_attempt.error_message
pixcode.model_attempt.cancel_reason
pixcode.model_attempt.abandon_reason
```

| Property         | Type    | Writing Conditions      | Meaning                                                              |
| ---------------- | ------- | ----------------------- | -------------------------------------------------------------------- |
| `outcome`        | enum    | All terminally span     | Business end                                                         |
| `failure_stage`  | enum    | `failed`                | This Span failed phase                                               |
| `error_category` | enum    | `failed`                | Error category for low base                                          |
| `error_type`     | string? | First-time source error | Error name/ type, controlled character                               |
| `error_code`     | string? | First-time source error | SDK/Run-time error code, clear control character and cut             |
| `error_message`  | string? | First-time source error | Source error information, dissensitized with maximum 2048 characters |
| `cancel_reason`  | enum?   | `cancelled`             | Reason for cancellation                                              |
| `abandon_reason` | enum?   | `abandoned`             | Reasons for irregular reception                                      |

### 4.1 Public enumeration

```text
error_category =
  configuration | authentication | permission | rate_limit | timeout |
  network | provider | parse | cancelled | internal | unknown

cancel_reason =
  user | abort_signal | timeout | shutdown | superseded | unknown

abandon_reason =
  missing_terminal | session_shutdown | process_shutdown
```

The same Error may be along Attempt #Call #Step Turn Bubbles. Error object and its `cause` The chain was first recognized by Span, the closest source; Father, Span still records himself. `outcome/failure_stage/error_category`, but do not copy the wrong text.

## 5. `agent_turn`

Parent: Lord Turn For Root; Front desk, Child. Agent For Tool Child; Backstage Child Agent For the new Root + Link.

| Exclusive Fields                  | Type    | Meaning                                                      |
| --------------------------------- | ------- | ------------------------------------------------------------ |
| `pixcode.agent_turn.turn_number`  | integer | Session Internal Turn Serial number                          |
| `pixcode.agent_turn.input_source` | enum?   | `user` Or controlled Syndetic message source                 |
| `pixcode.agent_turn.result_type`  | enum?   | `assistant_message` / `tool_request` / `no_output` / `other` |

```text
outcome       = completed | failed | cancelled | abandoned
failure_stage = setup | agent_loop | finalize | unhandled
```

Project full Session/Turn/Query, Actor, Agent I don't know. I don't know.

## 6. `agent_step`

Parent:`agent_turn`.

| Exclusive Fields                     | Type    | Meaning                               |
| ------------------------------------ | ------- | ------------------------------------- |
| `pixcode.agent_step.step_id`         | string  | Step Counter Messages/ Execute ID     |
| `pixcode.agent_step.step_index`      | integer | Turn Step Serial Number inline from 0 |
| `pixcode.agent_step.terminal_reason` | enum?   | Reason for normal termination         |

```text
terminal_reason =
  model_completed | tool_requested | turn_completed | compaction_requested

outcome       = completed | discarded | failed | cancelled | abandoned
failure_stage = prepare | model | tool | commit | unhandled
```

## 7. `tool_execution`

Parent: Usually `agent_step`; The internal model of the tool calls and commands are its Child.

| Exclusive Fields                                  | Type     | Meaning                                                       |
| ------------------------------------------------- | -------- | ------------------------------------------------------------- |
| `pixcode.tool_execution.tool_name`                | string   | Controlled name in Tool Registry                              |
| `pixcode.tool_execution.permission_decision`      | enum?    | `granted` / `denied` / `not_required`                         |
| `pixcode.tool_execution.permission_denial_reason` | enum?    | `user_denied` / `policy_denied` / `unavailable` / `unknown`   |
| `pixcode.tool_execution.output_bytes`             | number?  | The size of the result sequenced, excluding text              |
| `pixcode.tool_execution.output_truncated`         | boolean? | Whether or not the output has been cut; Ignored while unknown |

```text
outcome = completed | denied | failed | cancelled | abandoned

failure_stage =
  lookup | validation | permission | pre_hook | handler |
  post_hook | serialize | unhandled
```

Events:

- `permission_requested` One at a time. Tool at most;
- `permission_decided { decision }`: Only when a request has occurred and a decision is ultimately required.

## 8. `command_execution`

Parent:`tool_execution`. Only the actual OS process is created, not applicable Read/Write Like normal Tool.

| Exclusive Fields                            | Type     | Meaning                                                        |
| ------------------------------------------- | -------- | -------------------------------------------------------------- |
| `pixcode.command_execution.safe_name`       | string   | Allowlist orders, e. g. `git.status`, not the original command |
| `pixcode.command_execution.category`        | enum     | Command Category                                               |
| `pixcode.command_execution.command_count`   | integer  | Number of commands in Pipeline                                 |
| `pixcode.command_execution.shell_kind`      | enum?    | `bash` / `zsh` / `sh` / `powershell` / `cmd` / `other`         |
| `pixcode.command_execution.sandboxed`       | boolean  | Whether to execute in Sandbox                                  |
| `pixcode.command_execution.first_output_ms` | number?  | First output time, milliseconds                                |
| `pixcode.command_execution.exit_code`       | integer? | OS process exit code; omission when no exit code was generated |
| `pixcode.command_execution.signal`          | string?  | Termination of Signal's Controlled Marking                     |
| `pixcode.command_execution.output_bytes`    | number?  | Output bytes, excluding text                                   |
| `pixcode.command_execution.timed_out`       | boolean? | Whether or not to specify timeout                              |

```text
category = shell | git | package_manager | build | test | file | network | other
outcome = completed | failed | cancelled | backgrounded | abandoned
failure_stage = prepare | spawn | execute | timeout | collect_output | unhandled
```

Events:

- `first_output`: Up to one;
- `termination_requested { reason }`♪ Reason's ♪ `cancelled/timeout/shutdown`.

Complete commands, parameters, scripts, paths, cwd and environmental variables are prohibited from reporting.

## 9. `context_compaction`

Parent: Current Turn; Usually belonged to Step that trigger. Turn, but not " Error recovery field " for Step. Internal Model Request as Child Call/Attempt.

| Exclusive Fields                                            | Type     | Meaning                                                                       |
| ----------------------------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| `pixcode.context_compaction.trigger`                        | enum     | Among the Contractors `CompactTrigger`                                        |
| `pixcode.context_compaction.phase`                          | enum     | Among the Contractors `CompactPhase`                                          |
| `pixcode.context_compaction.model_mode`                     | enum     | `streaming` / `non_streaming`                                                 |
| `pixcode.context_compaction.outer_attempt`                  | integer? | Recovering the outer layer attempt serial number                              |
| `pixcode.context_compaction.max_attempts`                   | integer? | Maximum number of outside attempts                                            |
| `pixcode.context_compaction.triggering_step_index`          | integer? | Step Serial Numbers Triggered                                                 |
| `pixcode.context_compaction.recovered_from_logical_call_id` | string?  | Restore SourceCallID                                                          |
| `pixcode.context_compaction.input_tokens`                   | number?  | Current at Auto / Reactive trigger compression provider-visible Context Token |
| `pixcode.context_compaction.output_tokens`                  | number?  | Compress output Token                                                         |
| `pixcode.context_compaction.policy_context_window_tokens`   | number?  | Auto / Reactive                                                               |
| `pixcode.context_compaction.threshold_tokens`               | number?  | The trigger threshold used for this decision; Other trigger type omitted      |
| `pixcode.context_compaction.token_source`                   | enum?    | `estimate` / `provider_usage`; Annotations `input_tokens` Source              |

```text
outcome = completed | discarded | failed | cancelled | abandoned
failure_stage = prepare | model | parse | commit | fallback | unhandled
```

Event:`fallback_selected { reason }` And, reason is controlled.

Auto Compact directly reuses existing strategy decisions. Reactive Compact returns the overflow path provider-visible Message: Prioritization of the latest Provider Use local estimates when missing; It's not written. `threshold_tokens`. The Reactive window takes the current turn execution model, Runtime configuration, and Compact default in turn. Manual, Partial, and SessionMemory omitted the three paragraphs above and below. These fields are reported only as Span attributes, not as Metric labels.

## 10. `detached_operation`

For Turn Independent results and time-consuming operations are still required. The front desk will be for Child; Queued/Background Use Root + Link.

| Exclusive Fields                            | Type     | Meaning                                                       |
| ------------------------------------------- | -------- | ------------------------------------------------------------- |
| `pixcode.detached_operation.operation`      | enum     | Section 10.1 Operating Type                                   |
| `pixcode.detached_operation.execution_kind` | enum     | `foreground` / `queued` / `background`                        |
| `pixcode.detached_operation.trigger`        | enum     | `user` / `turn` / `tool` / `scheduler` / `recovery` / `other` |
| `pixcode.detached_operation.target_kind`    | enum?    | `session` / `goal` / `workspace` / `project_memory` / `other` |
| `pixcode.detached_operation.goal_iteration` | integer? | Goal italic serial number                                     |
| `pixcode.detached_operation.chunk_index`    | integer? | Chunk Serial Number                                           |
| `pixcode.detached_operation.chunk_count`    | integer? | Chunk total                                                   |
| `pixcode.detached_operation.result_type`    | enum?    | `text` / `boolean` / `metadata` / `other`                     |

```text
outcome = completed | failed | cancelled | abandoned
failure_stage = schedule | execute | commit | unhandled
```

### 10.1 Operation

| Operation                      | Meaning                             | Type of entry  |
| ------------------------------ | ----------------------------------- | -------------- |
| `goal_completion_verification` | Goal complete authentication        | system-sidecar |
| `goal_title_generation`        | Goal Title Generation               | system-sidecar |
| `project_memory_extract`       | Project Memoory Extract             | system-sidecar |
| `project_memory_dream`         | Project Memory Dream/Collapse       | system-sidecar |
| `project_memory_recall`        | Project Memoory Callback            | system-sidecar |
| `session_title_generation`     | Session Title Generation            | system-sidecar |
| `tool_internal_model_call`     | Unsegregated Tool work              | tool/system    |
| `web_fetch_processing`         | Web Fetch Content Processing        | tool           |
| `web_search`                   | WebSearch Model Request             | tool           |
| `workspace_git_commit_message` | Git Commit Message Generation       | system-sidecar |
| `workspace_generate_text`      | Workspace Universal Text Generation | system-sidecar |

`agent_step` and `context_compaction` And it's part of it. `AgentTelemetryOperation` But there's an exclusive father, Span, not as the director of Detached Start.

"Input categories" help understand only Operation, no. `pixcode.execution.actor_kind`. The latter only describes the operation. Agent Runtime:`main/subagent/workflow_child`.

## 11. `model_call`

Parent:`agent_step`,`context_compaction`,`tool_execution` or `detached_operation`. A logic Call contains one or more physics Attempt.

| Exclusive Fields                                       | Type     | Meaning                                                          |
| ------------------------------------------------------ | -------- | ---------------------------------------------------------------- |
| `pixcode.model_call.operation`                         | enum     | Operational uses of model calls                                  |
| `pixcode.model_call.streaming`                         | boolean  | Logical call requests flow mode                                  |
| `pixcode.model_call.model_role`                        | string?  | Controlled role of master model, fast model, etc.                |
| `pixcode.model_call.requested_provider_id`             | string   | After parsing Provider Configure ID                              |
| `pixcode.model_call.requested_model`                   | string   | User/caller requests Model                                       |
| `pixcode.model_call.call_cause`                        | enum     | `initial` / `continuation` / `fallback_replacement` / `recovery` |
| `pixcode.model_call.previous_logical_call_id`          | string?  | Non-initial presequencing logic ID                               |
| `pixcode.model_call.reasoning_capability`              | enum     | `supported` / `unsupported` / `unknown`                          |
| `pixcode.model_call.reasoning_requested_state`         | enum     | `enabled` / `disabled` / `provider_default` / `unknown`          |
| `pixcode.model_call.reasoning_requested_control`       | enum     | Controls, see below.                                             |
| `pixcode.model_call.reasoning_requested_level`         | string?  | Requested effort/level Original value [v]                        |
| `pixcode.model_call.reasoning_requested_budget_tokens` | integer? | Request for a budget for reflection                              |

```text
reasoning control =
  fixed_level | fixed_budget | adaptive | toggle | provider_default | unknown

outcome = completed | failed | cancelled | abandoned
failure_stage = resolve_target | attempts | fallback | aggregate | unhandled
```

Reasoning, it's crossing. Provider (b) The concept of normativeization; Upstream called Thinking or Reasing is mapd on the Adapter layer by Capability, State, Controll, Level/Budget. Unknown/auto-defined models cannot be extrapolated to disabled.

## 12. `model_attempt`

Parent:`model_call`. SpanKind:`CLIENT`. An Attempt against the truth. Provider API Request.

### 12.1 Request and connection

| Fields                                      | Type    | Meaning                                                                        |
| ------------------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `pixcode.model_attempt.request_id`          | string  | PixCode Physical Request ID                                                    |
| `pixcode.model_attempt.attempt_number`      | integer | Attempt serial number from 1                                                   |
| `pixcode.model_attempt.max_attempts`        | integer | Maximum number of attempts on current strategy                                 |
| `pixcode.model_attempt.attempt_cause`       | enum    | `initial` / `retry` / `fallback`                                               |
| `pixcode.model_attempt.previous_request_id` | string? | Retry/Fallback Pre-request ID                                                  |
| `pixcode.model_attempt.retry_delay_ms`      | number? | Ben Attempt waits for time                                                     |
| `pixcode.model_attempt.transport`           | enum    | The real Transport of Adapter, like `sse` / `json`                             |
| `pixcode.model_attempt.api_operation`       | enum    | `messages` / `chat_completions` / `responses` / `generate_content` / `unknown` |

### 12.2 Provider Endpoint and Model

| Fields                                      | Type    | Meaning                                               |
| ------------------------------------------- | ------- | ----------------------------------------------------- |
| `pixcode.model_attempt.provider_id`         | string  | User Configuration/ Route Example ID                  |
| `pixcode.model_attempt.provider_kind`       | enum    | Type of agreement/producer, e.g. `anthropic`,`openai` |
| `pixcode.model_attempt.provider_origin`     | string? | After cleaning. `scheme://host[:port]`                |
| `pixcode.model_attempt.provider_route`      | string? | Cleaning up of Path, no Query/Fragment                |
| `pixcode.model_attempt.requested_model`     | string  | The Attempt actual request Model                      |
| `pixcode.model_attempt.response_model`      | string? | Provider Reply to Return Model                        |
| `pixcode.model_attempt.provider_request_id` | string? | Provider Return Request ID                            |

`provider_id` and `provider_kind` Different: The same OpenAI compatibility protocol can have multiple user configurations; Origin describes the actual requested service location. Origin missing means Adapter did not provide or Base URL Could not securely resolve, not "Default" Provider".

### 12.3 Reasoning

Attempt repeats Call's request Ressoning for Provider/Model Physical requests for independent inquiries; Effective value after confirmation of response:

```text
pixcode.model_attempt.reasoning_capability
pixcode.model_attempt.reasoning_requested_state
pixcode.model_attempt.reasoning_requested_control
pixcode.model_attempt.reasoning_requested_level
pixcode.model_attempt.reasoning_requested_budget_tokens
pixcode.model_attempt.reasoning_effective_state
pixcode.model_attempt.reasoning_effective_control
pixcode.model_attempt.reasoning_effective_level
pixcode.model_attempt.reasoning_effective_budget_tokens
```

Requestd indicates entry Provider (a) The intent of Adapter; Effective means Adapter/Provider The facts that were finally adopted. The absence of Effective facts is omitted, without guessing from Requested.

### 12.4 Usage, flow and response

| Fields                                                  | Type    | Meaning                                                                                                                                        |
| ------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `pixcode.model_attempt.input_tokens`                    | number? | Provider Usage Input Token                                                                                                                     |
| `pixcode.model_attempt.output_tokens`                   | number? | Provider Usage Output Token                                                                                                                    |
| `pixcode.model_attempt.reasoning_tokens`                | number? | Provider Usage Reasoning Token                                                                                                                 |
| `pixcode.model_attempt.cache_read_tokens`               | number? | Provider Cache Read Token                                                                                                                      |
| `pixcode.model_attempt.cache_write_tokens`              | number? | Provider Cache Write Token.                                                                                                                    |
| `pixcode.model_attempt.finish_reason`                   | string? | Provider There's an original reason for the end of the boundary.                                                                               |
| `pixcode.model_attempt.stream_output_committed`         | boolean | Whether the final current output has been submitted to the business consumer; Current Status Sink Normalizes missing old event values by false |
| `pixcode.model_attempt.time_to_first_provider_event_ms` | number? | First Provider Event Time                                                                                                                      |
| `pixcode.model_attempt.time_to_first_content_ms`        | number? | First active content time-consuming                                                                                                            |
| `pixcode.model_attempt.time_to_first_text_ms`           | number? | First paragraph text timed                                                                                                                     |

Token Setter receives cumulative values, and Metric records only single-modification increments internally; Retaliation values are ignored as compared to the number of hours of recorded value, avoiding double counting. Whether or not to Cache does not create a Boolean summary: Provider Back `cache_read_tokens > 0` This is the first time that a person can express his or her original facts; Could not close temporary folder:%s

### 12.5 HTTP With Error

| Fields                                         | Type     | Meaning                                                                           |
| ---------------------------------------------- | -------- | --------------------------------------------------------------------------------- |
| `pixcode.model_attempt.http_status_code`       | integer? | Provider HTTP (a) State, e.g., 429/500; Currently provided by failed Status Event |
| `pixcode.model_attempt.provider_error_code`    | string?  | Provider Original error code in Response                                          |
| `pixcode.model_attempt.provider_error_message` | string?  | Provider Response raw error information, dissensitization and cut                 |
| `pixcode.model_attempt.retry_after_ms`         | number?  | Provider Retry the instruction waiting                                            |

It's from Lifecycle. `error_code/error_message` Error (current Adapter usually enter original) that terminates the Span Transport/SDK Error; only missing Error objects constructed by the Status fact; `provider_error_*` Organisation Provider Response is structured to the wrong facts. Both may exist simultaneously, and should not be covered or templateed by an error code.

```text
outcome = completed | failed | cancelled | abandoned
failure_stage = configuration | connect | response | stream | parse | validation | unhandled
```

Events:

- `first_provider_event`: Up to one;
- `first_content`: Up to one;
- `first_text`: Up to one;
- `stream_stalled { idle_ms }`: Metric only keeps Count and Max for each obvious pause detected;
- Father. `model_call` It's... `fallback_selected { reason }` Logical Fallback decision-making.

## 13. Compatibility Adapter

Canonical fields are always written first and compatible fields are projected by independent Adapter simultaneously from the same cleaned fact. External standards are semantics When drifting, only Adapter and Tests are modified, and Business Writer is not modified API.

| Canonical, the truth.   | Compatible Fields                    | Convert                                     |
| ----------------------- | ------------------------------------ | ------------------------------------------- |
| Tool Implementation     | `gen_ai.operation.name=execute_tool` | Fixed value                                 |
| Tool Call ID            | `gen_ai.tool.call.id`                | exact                                       |
| Tool Name               | `gen_ai.tool.name`                   | exact                                       |
| Command Exit Code       | `process.exit.code`                  | exact                                       |
| Command Signal          | `process.signal.name`                | exact                                       |
| Provider Kind           | `gen_ai.provider.name`               | exact                                       |
| Requested Model         | `gen_ai.request.model`               | exact                                       |
| Response Model          | `gen_ai.response.model`              | exact                                       |
| Finish Reason           | `gen_ai.response.finish_reasons`     | string Quest                                |
| Input Token             | `gen_ai.usage.input_tokens`          | exact                                       |
| Output Token            | `gen_ai.usage.output_tokens`         | exact                                       |
| HTTP Status             | `http.response.status_code`          | exact                                       |
| Provider Origin Host    | `server.address`                     | Extract hostname from Origin after cleaning |
| Provider Origin Port    | `server.port`                        | Visible port or protocol default port       |
| Lifecycle Error Type    | `error.type`                         | Exact, write when first claiming Error      |
| Lifecycle Error Message | `error.message`                      | Exact, disserted.                           |

Compatible fields do not constitute the second set of internal Schema. Use internal query preference `pixcode.*`.

## 14. Event Contents

| Span                 | Event                   | Attribute  | Go heavy/ceiling                                               |
| -------------------- | ----------------------- | ---------- | -------------------------------------------------------------- |
| `tool_execution`     | `permission_requested`  | —          | First time.                                                    |
| `tool_execution`     | `permission_decided`    | `decision` | One decision.                                                  |
| `command_execution`  | `first_output`          | —          | First time.                                                    |
| `command_execution`  | `termination_requested` | `reason`   | (b) Each specific request; Protected by the Span Event ceiling |
| `context_compaction` | `fallback_selected`     | `reason`   | Every visible decision-making                                  |
| `model_call`         | `fallback_selected`     | `reason`   | Every visible decision-making                                  |
| `model_attempt`      | `first_provider_event`  | —          | First time.                                                    |
| `model_attempt`      | `first_content`         | —          | First time.                                                    |
| `model_attempt`      | `first_text`            | —          | First time.                                                    |
| `model_attempt`      | `stream_stalled`        | `idle_ms`  | Not Chunk; Protected by the Event ceiling                      |

## 15. Metric Contents

All Duration/TTF The Hittogram Unit is a sec; Trace Counterpart `_ms` Attribute is millisecond.

| Instrument                                           | Type      | Meaning                                                 | Allow Label                                                                           |
| ---------------------------------------------------- | --------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `pixcode.agent.turn.duration`                        | Histogram | Turn Final time-consuming/flow                          | outcome, error_category, actor_kind, input_source, launch_surface                     |
| `pixcode.agent.step.duration`                        | Histogram | Step End-of-life time/flow                              | outcome, error_category, actor_kind, terminal_reason                                  |
| `pixcode.tool.execution.duration`                    | Histogram | Tool Final Time/Flow                                    | outcome, error_category, tool_name                                                    |
| `pixcode.command.execution.duration`                 | Histogram | Command Last Time/Flow                                  | outcome, error_category, command_category, command_safe_name                          |
| `pixcode.context.compaction.duration`                | Histogram | Company Final Time / Flow                               | outcome, error_category, trigger, model_mode                                          |
| `pixcode.detached.operation.duration`                | Histogram | Detached Final Time/Flow                                | outcome, error_category, operation, execution_kind                                    |
| `pixcode.model.call.duration`                        | Histogram | Logical Call Final Time/Flow                            | outcome, error_category, model_operation, model_role, call_cause                      |
| `pixcode.model.attempt.duration`                     | Histogram | Provider Attempt Final Time/Flow                        | outcome, error_category, provider_kind, model, transport, model_operation, model_role |
| `pixcode.model.call.attempts`                        | Histogram | Attempt number for each Call                            | Call Label+retry_state                                                                |
| `pixcode.model.attempt.tokens`                       | Counter   | Provider Token increment                                | provider_kind, model, transport, model_operation, model_role, token_type              |
| `pixcode.model.attempt.time_to_first_provider_event` | Histogram | TTF Provider Event                                      | Attempt Label                                                                         |
| `pixcode.model.attempt.time_to_first_content`        | Histogram | TTFC                                                    | Attempt Label                                                                         |
| `pixcode.model.attempt.time_to_first_text`           | Histogram | TTFT                                                    | Attempt Label                                                                         |
| `pixcode.model.attempt.stream_stall.count`           | Counter   | Stream stoppages                                        | Attempt Label                                                                         |
| `pixcode.model.attempt.stream_max_idle`              | Histogram | Maximum pause per Attempt                               | Attempt Label                                                                         |
| `pixcode.command.execution.time_to_first_output`     | Histogram | Command First Output                                    | Command Label                                                                         |
| `pixcode.telemetry.creation_drop.count`              | Counter   | Writer rejected before creation for capacity protection | span_name, drop_reason                                                                |
| `pixcode.telemetry.abandoned.count`                  | Counter   | Irregular closing, Span.                                | span_name, abandon_reason                                                             |

```text
token_type = input | output | reasoning | cache_read | cache_write
retry_state = not_needed | recovered | not_recovered
drop_reason = process_capacity | unknown
```

Prohibit as Metric Label:

```text
User, Installation, Session, Turn, Query, Tool Call, Logical Call, Request ID
Provider ID, Endpoint Origin/Route, Provider Request ID
Error/Provider Error Message
```

Model id is a permissible controlled exception that retains the original value and is protected by the ceiling of the 250 Series base figure for each View.

### 15.1 Histogram Bucket

The current visible View uses the following strb boundary:

| Instrument Pattern                                                                                            | Boundaries                                                                              |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `pixcode.agent.turn.duration`                                                                                 | `0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600`                                               |
| `pixcode.model.*.duration`                                                                                    | `0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120`                                              |
| `pixcode.agent.step.duration` / `pixcode.context.compaction.duration` / `pixcode.detached.operation.duration` | `0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300, 600` |
| `pixcode.tool.execution.duration`                                                                             | `0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 30, 120, 300`                                |
| `pixcode.command.execution.duration`                                                                          | `0.01, 0.05, 0.1, 0.5, 1, 5, 30, 120, 300, 600`                                         |
| `pixcode.*.time_to_first_*`                                                                                   | `0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120`                                              |
| `pixcode.model.call.attempts`                                                                                 | `1, 2, 3, 4, 5, 8, 13`                                                                  |

The upper limit of all View's Series base is 250. Unmatched View Histogram with current Otel SDK Default Aggregation; If add to them SLO, the Bucket must be defined first and the table updated simultaneously.

## 16. ID Dictionary

| ID                    | Scope                | Generator           | Purpose                                     |
| --------------------- | -------------------- | ------------------- | ------------------------------------------- |
| `traceId`             | Trace                | OTel SDK            | The whole chain of execution.               |
| `spanId`              | Span                 | OTel SDK            | Single Nodes                                |
| `service.instance.id` | Process              | Telemetry Bootstrap | Single process diagnosis                    |
| `installation_id`     | Product installation | Telemetry State     | Inter-version install pseudonym association |
| `user_subject_id`     | Login Subject        | Host/Auth           | Controlled user association                 |
| `session_id`          | Session              | Core                | Session Association                         |
| `turn_id`             | Turn                 | Core                | Round of implementation linkages            |
| `query_id`            | Request              | Core                | Request Link                                |
| `tool_call_id`        | Tool Call            | Model/Core          | Tool Life Cycle Link                        |
| `logical_call_id`     | Logical Model Call   | Model Telemetry     | Retry/Fallback Aggregation                  |
| `request_id`          | Physics Attempt      | Model Adapter       | Once. Provider Request                      |
| `provider_request_id` | Provider Request     | Provider            | and Provider Support reconciliations        |

id records only controlled, short, character-bound values; Can't put Prompt, URL or the path is encoded as ID.
