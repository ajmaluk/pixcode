# Agent Step Real Model and Token

## Scope

This period only amends the message life cycle `agent_step`:

- Step Use actual request model/provider/hostname, the shared field after the last request for the message is not used.
- Provider ..........................................................................................................................
- Subagent usage to the corresponding parent `Agent` Tools step.
- Foreground Subagent child `thought/text` Do not directly generate step; Relevant step from parent session Agent/tool mirror lifecycle.
- I'm not sure if I'm going to be able to do this, but I'm going to do it. Another one in the child finals. `Agent` step, load the cumulative usage of the completed model request, reuse the field builder foreground. No consumption Child `thought/text` Generate reasoning/generation.
- No new background child independent `message_completion`.
- main `message_completion` Increase `agent_composition`:`main_only` The results of this round have not been consumed by any sub-agents. `main_plus_fg` It's just foreground results. `main_plus_bg` It's just the result. `main_plus_fg_bg` That means both.

```text
User message M1
  |
  +-- Main request R1(model=A)
  |     +-- reasoning step   model=A, tokens=0
  |     `-- generation step  model=A, tokens=usage(R1)
  |
  +-- Agent tool step         model=B, tokens=sum(child requests), agent_id=child
  |     |
  |     +-- child request C1  model=B
  |     `-- mirrored WebFetch model=B, tokens=0, agent_id=child
  |
  `-- Main request R2(model=A)
        `-- generation step  model=A, tokens=usage(R2)

background child B
  +-- child thought/text -> does not directly generate agent_step
  +-- child tool lifecycle   -> tool_call step, model=B, tokens=0, agent_id=child
  `-- first terminal/stopped -> Agent step, tokens=sum (child requests received), default 0 when no usage

main wake round from background notification
  `-- main message_completion -> agent_composition=main_plus_bg
```

## Rule of attribution

1. Each step of the same request freezes the true model identity of the request.
2. Full request usage only writes the last model output step at the end of the request.
3. Keep token as `0`.
4. The front-office Child model and cumulative usage write to the parent with the increase of current fact `Agent` step; You can't wait. `SubagentStopped` It's the first time I've filled it out.
5. Mirror Child tool to remain independent `tool_call_id` And token `0`; It's with Father. `Agent` Step Use Same `agent_id`, and model to take the true request model of the child.
6. It belongs to its own, its own, its own. `Agent` step, do not fill back the completed parent wheel's command. child tool keep token `0`, Agent Step Add to First Child Technical or SubagentStopped, use child-local Next loop*index. Agent Tool_call_id for step `tool_subagent*<agentId>\_<parentToolCallId>`; Old in the parent session Agent The launch step still only describes the startup action. Accumulated usage is not the end of every tool so-far Quickshot. Active child, even without usage, upon receipt of any of the above Agent Status, error and known model of step; token/request Count follows the default foreground `0` It's not fake. requestId Or usage scope. Alignment of known usage snapshots at abnormal closing times, not to repeat, not to retrace incoming usages.
7. I don't know what you're talking about. tool/permission fact must be carried `background=true`, filter before entering the plain plant telemetry to avoid double counting of the mine by the same child tool or permission wait.
8. Use parent session, `sourceCommandId`,`parentToolCallId` and `childSessionId` (a) Establishing belonging; The absence of the necessary attribution fields does not give rise to speculation.
9. `message_completion.agent_composition` Only describe the current results of the consumption: foreground child at the end of the result; Background non-fiction in independent making dequee, or active-loop The legal borders are effectively co-opted. Failure, elimination of the fact that consumption is still retained; Not because of Child spawned/stopped Place yourself.

## The link between facts and attribution

```text
model_request_started/completed + ModelComplete(usage)
          |
          v
normalizer: requestId + model identity + usage
          |
          +-- main session ------> current model-output step
          |
          `-- child session ------> childSessionId cumulative
                                      |
SubagentSpawned(childSessionId, parentToolCallId, agentId)
                                      |
                                      +--> parent Agent step
                                      `--> mirrored child tool
```

Authorised field source:

| Fields           | Factual sources                                                            |
| ---------------- | -------------------------------------------------------------------------- |
| `model_name`     | `ModelNetworkStatus.modelId`Go ahead. `<provider>/<model>` Report Encoding |
| `model_provider` | `ModelNetworkStatus.providerId`                                            |
| `provider_name`  | `ModelNetworkStatus.baseURL` Crop after hostname                           |
| token usage      | Next to the Completed request `ModelComplete.usage`                        |
| Child            | `SubagentSpawned.childSessionId + parentToolCallId + agentId`              |

`ModelComplete` No independence. requestId, so normalizer is just the same session, the same `querySource` recently completed reQest; Unconnectable can still be used for the message total, but cannot forge the step model attribution.

## `agent_step` Fields

Retain existing fields and complete them:

| Fields                     | caliber                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `model_request_id`         | Real model request for usage; Not token own step                                                                                                 |
| `model_request_count`      | The current number of real requests aggregated by step; General Lord Agent and reQuest is `1`, subagent Agent Step can be greater than `1`       |
| `token_usage_scope`        | Lord Agent Request is `model_request`; Front/backstage child life cycle aggregate to `subagent_requests`; Otherwise, it's empty.                 |
| `input_tokens`             | request usage input                                                                                                                              |
| `output_tokens`            | request usage output                                                                                                                             |
| `reasoning_tokens`         | request usage reasoning                                                                                                                          |
| `cached_tokens`            | Remember old field name                                                                                                                          |
| `cache_write_input_tokens` | request usage cache write                                                                                                                        |
| `total_tokens`             | request usage total                                                                                                                              |
| `agent_id`                 | Subagent's stability angent identification; Father. `Agent` Step, Foreground Mirror tool and Background Child tool to take their own child value |
| `agent_role`               | Subagent step source role: `foreground subagent` or `background subagent`; No, please, please, please, please.                                   |
| `tool_call_id`             | Foreground Mirror uses Runtme generated scoped ID; Use Background Child `tool_subagent_<agentId>_<childToolCallId>`                              |

## `message_completion.agent_composition`

This field represents the current plain turn Agent Composition:

| Value             | Meaning                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `main_only`       | No result foreground or background subcontent                                                   |
| `main_plus_fg`    | Only foreground Subagent                                                                        |
| `main_plus_bg`    | Only the result of the background subcontent, and notification has entered the currentmain turn |
| `main_plus_fg_bg` | Foreground, and background, both.                                                               |

The field is empty in its own right. Synthesis is dequeued and initiates independent Main turn, or currently active-loop After actual consumption, the corresponding rotation is included. The Bash notification does not count as the result of Subagent.

Todo103 repeats the retention of the current flat request model fact with the ModelSelect execution boundary; Statistics do not read Provider Configures to guess models and does not call for a valid choice to resolve secondary replacements for an implemented model. Submitted by sources E2E Artificial is just historical evidence, not to say that the integration branch has already passed.

All value fields continue to use the string encoding. No real usage step has to be written `0` I can't estimate.

## Time series and anomalies

- Press on status, usage fact and step `eventId/requestId` Weighting, replaying, cannot be cumulative.
- Model identity frozen when step is created, follow-up Agent or Child request cannot overwrite history step.
- Main model returns directly `tool_use` Add a zero-duration step receiver when there is no text; Do not mix the main model usage into the subsequent tool step.

```text
child request started(B) -> child usage -> parent Agent failed -> SubagentStopped
          |                    |
          `-------- Incremental backfill parent Agent(model=B, usage=child) -------->
```

- Foreground Runner's success, failure timeout, unified with abort `SubagentStopped`; Outer `Agent` Tools have other timeout. The two true finalists who arrive first with currently known Child usage can no longer add their own Grace timer. Father. `turn.terminal` You have to report the rest after arrival. `agent_step` I'll report it. `message_completion`.

```text
SubagentStopped ─┐
                 ├─ first terminal wins -> Agent step -> remaining normal steps -> message_completion
Agent timeout ───┘
```

- `sendQueuedNow` Will terminate the current turn and then start with the queue item `sourceCommandId` Starts the next turn. If the previous message is waiting for the front desk Subagent to close, the last message `turn.started` This post is part of our special coverage Global Voices 2011. Previous message finished `agent_step -> message_completion` , and then you can activate the latter message. The barrier exists only in a real, deferred neminal window and cannot be extended to a general message stringer.

```text
message A turn.terminal -> wait SubagentStopped -> A agent_step -> A message_completion
                                 |
message B turn.started/facts ----+---- buffer ----------> activate/replay B
```

- Child, as long as it's real. `model_request_started` Father. Agent Tool step uses Child Model; Even a request without usage cannot be returned to the parent message model. Failed or cancelled to keep only the user-completed request before it is final, not estimated.
- `SubagentStopped` , and then keep the child associated to the father's message portal to handle the late mirror tool.
- renderer reload/recovery We don't repair historical sites, we keep them. live-only Boundary.
- You can't just tell me what you're talking about. Existing product rules still allow only credible consumption of workspace telemetry and resume re-playing without restatement.
- Background Child. `model.request.status(started)` Modeling of freezing tools; `usage.delta` Press requestId Go and re-cumulate. `turn.terminal` / `SubagentStopped` One-time sharing Agent Summarize the settlement and retrieve the user's receipt at the first stop; Report without usage, token default `0`. Stopping does not mean that child has withdrawn, so stopped only keeps the tools that have been started and their powers waiting, so that the late instrument can be reported article by article; All tools The portal or child installation is cleared after arrival, and no longer requires modeling/usage to guess whether the cleanup time is available.
- Only consumes existing Runtme event: notmalizer keep existing `SubagentStopped.error` Yes. `errorMessage`. No new Runtme events, no changes in execution, cancellation, notification, Main make or foreground behaviour; No add timer, no complement child submission. The lateness after the unusual exit is not taken into account in the summary that has been issued and does not commit to complete tail consumption.

## Main turn ID

common user turn and separate reference make UUID v7 generator. Each make watch generates its own new `inputId` Go on, go on. `TurnStarted.inputId -> sourceCommandId -> message_id` Report, same round step/completion Shares the value and does not repeat the original user wheel ID. Endurance synthetic `msg_*` ID maintains its original use, and cannot be used as a tool for normalizer any more inputId.active-loop Consumption does not create new wheels or new telemetry IDs.

## Authentication

Backstage life cycle E2E Each new draft must be fully accessed (yolo) by a visible choice before submission; The initial setting of the suit cannot replace the following draft. BG13 The run log has proved that default build will cause the Child Bash to pass, and that permissions cannot be miscalculated or statistically lost; This does not change the logic of product approval.

Coverage of at least:

1. Requesting only one request: two Steps are asking for a real model, only once.
2. The main model A, the front-office Subagent, B, the main model A, the three-part step model and the token do not cover each other.
3. The same request usage double-arrival: cumulative only once.
4. Backstage Subagent: Child thought/text Do not generate step; Child tool form creates the same format as foreground Mirror `0`. After Child Technical, Agent Step Accumulated Usage, also child `agent_id` and `agent_role`; Eventually. HTTP Report the total and order of the request count, token.
5. Only postname, not leak. URL path/query/credentials.
6. Child Canceled `Agent` Step failed first: still keep the completed child usage and the real model.
7. Mirror WebFech: With Father `Agent` Step's `agent_id` Same, model is child model, token is `0`.
8. A successful/failed/ canceled terminal or stopped creates a zero token when active background child does not have usage Agent step; Distinguishing from receipt of zero count/scope. Covers only stopped, with or without usage, two final sequences, repeat final and postped late tools; The summary is only reported once, the original text is incorrectly retained, and does not create independence `message_completion`, do not follow up late to usage or the end of the tool that has begun as a result of the loss of clean-up.
9. Background child, multiple tol step `loop_index` Incremental within child, parallel child independently from `1` Start.
10. Normal reading, promotion, tool_call and front desk `Agent` Step saves all of the messages on the same page. `agent_step_cnt` This is in line with actual reporting.
11. `message_completion.duration_ms` Keep user visible wall clock caliber, i.e. `turn terminal - sendTime`, nature covers the owner of this wheel Agent, front desk Subagent, tool waiting and final generation.
12. `message_completion.agent_composition` Calculates only when generating a Main Complement, without change `agent_step` Quantity or background child is reported independently.
13. First message while waiting for front desk Subagent closing click Queue 'Right now ': the previous message uses its own `request_time`, real wall clocks run and step count first, and then the message is original `sourceCommandId` Independently report step and comment.

## Recovery (2026-09-14): third source - Dynamic Workstream Agent

See the rules. `apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md`「Token telemetry for subagents」. The difference with the first two sources is only three points:

- It's not a fact of registration. `subagent.lifecycle`, instead of having a father talk `DynamicWorkflowRunProgress` It's raw. `workflow.lifecycle`(`actor-spawned` / `run-settled`); The attribution key is... `runId + childSessionId`, `message_id` It's run-off. `run-launched.inputId` Not once. `Agent` tool to call).
- The end is **run settlement ** instead of talking to the children themselves `turn.terminal`: a sub-agent session can be taken over several times ask, each ask is a turn; Summarize step only `run-settled` One for each sub-agent of the run.
- `agent_role = "workflow subagent"` And take another one. `workflow_run_id` / `child_session_id` / `workflow_tool_call_id`;`token_usage_scope` Reused `subagent_requests`.

The rest of the rules (tools step token) `0`, requestId Retrieve, and then do not make amends. live-only, no usage is also reported as a zero summary)
