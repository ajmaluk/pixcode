# Mission Wait Telemetry Design

## Summary of changes

Restore `message_completion.waiting_ms` Qualifications are waiting to be counted, and for existing `agent_step` Increases in calibre `waiting_ms`. The authority awaits the authority to trigger it. `tool_call`, do not add `permission_wait` Step, don't change `agent_step_cnt` and `loop_index` Semantics.

## Indicator calibre

### `message_completion`

- `duration_ms = max(finishedAt - sendTime, 0)`.
- `duration_ms` It's a round of message wall clock that is time-consuming and contains models, tools and user authorization waiting.
- `waiting_ms` is the cumulative value between the waiting areas for all privileges in this round.
- There's more than one in the same round. `tool_call` When authorization is required, paragraph by paragraph:

```text
message_completion.waiting_ms = Σ permissionWaitDuration
```

### `agent_step`

- Retain existing `reasoning`,`tool_call`,`generation` Three step.
- All step reports `waiting_ms`non `tool_call` Fixed to `"0"`.
- `tool_call.duration_ms` Maintains a wall clock that is time-consuming from the beginning of the tool to the end of the tool, with permission to wait.
- `tool_call.waiting_ms` Only the rights that accrue to the current tool are waiting:

```text
tool_call.waiting_ms = Σ max(permissionWaitEndAt - permissionRequestedAt, 0)
```

- Never. `duration_ms` Less `waiting_ms`. When pure execution time is required, it is calculated by the consumption end:

```text
execution_ms = max(duration_ms - waiting_ms, 0)
```

## Status Model

`messageTelemetry` Continues as the only status owner of the UI telemetry life cycle.

- Active prompt save press `requestId` The index is available in the waiting slot.
- At least every compartment contains `requestedAt` And belonging. `toolCallId`.
- Active `tool_call` Step Save Your Cumulative `waitingMs`.
- Ported but not yet visible for tool step, press `toolCallId` Suspended `waitingMs` and `earliestRequestedAt`, waits for follow-up tool events to be filled in.
- prompt save round cumulative `waitingMs`, for `message_completion`.

`toolCallId` Prefer to original payload; Use protocol currently if not available `requestId` Backtracking matches. Wait to count if active tool cannot be matched `message_completion`, but do not fall into the other tool step.

## Event Handling

### Request for competence

Copy that. `permission_request` \_Other Organiser

1. Registers only when the current programpt is activated.
2. Press `requestId` (a) Arguments, etc.; Repeat stream/replay Do Not Reset `requestedAt`.
3. Record Counterpoint `toolCallId`, for step attribution.

### Permission Response

The following two entrances are allowed and depend on them. `requestId` I'm sorry, I'm sorry.

- Current client successfully submits permissions response;
- -Stream, copy that. `permission_response`, including responses completed by another client.

After closing, add time to the area to the prompt. If it's true `tool_call` Existing, added to step; Write to press if tool step does not appear `toolCallId` A consolidated pending attachment, then delete the `requestId` Open spaces. This preserves the rest of the value of the value, and does not cause the loss of the tool in a disorderly manner.

### The tool or task is terminated.

- Correspond `tool_call` When closing, the waiting area that remains open and belongs to the tool will be closed by the end of the tool.
- Final `tool_call_update` Missing prefix `tool_call` When, fallback step must absorb the end of the tool and the reasons for waiting to be opened; Other `startedAt` No later than the earliest request for authority, subject to assurances `duration_ms >= waiting_ms`.
- `task_complete`,`task_error` And when the message arrives, the user stops, and all the waiting areas that are still open are closed by the end of the message.
- This is why the user stopped the task without authorization. `permission_request → finishedAt` Still included `tool_call.waiting_ms` and `message_completion.waiting_ms`.

## Multi-end and repeat incident boundary

- Desktop `desktop-continuous` And the phone. `web-remote-replayable` Use the same telemetry aggregator without changing their respective message recovery protocols.
- Replayable replays, back-to-back taps and repeats the same request or response without reseting the starting point or cumulatively.
- Once the cell phone has been authorized, desktop observer received `permission_response` It's normal to shut down.
- This change does not change PixCode Operational responsibilities of Protocol.

## Validation and testing

Unit testing shall cover:

| Case | scene                                                    | The assertion.                                                                                         |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| PW01 | Individual tool requests and one authorization completed | Tool and Complement `waiting_ms` Same; Two levels `duration_ms` \_Other Organiser                      |
| PW02 | Multiple tools in the cycle await authorization          | Comppletion equals each tool `waiting_ms` The sum of the two.                                          |
| PW03 | The same tool has repeatedly requested authorization.    | Tool and command add all sections                                                                      |
| PW04 | Permissions not responded to by user stop/termination    | Open space until end time.                                                                             |
| PW05 | request/response Repeat delivery                         | No starting point reset, waiting to accumulate without repetition                                      |
| PW06 | Another client response permissions                      | ♪ Stream wait ♪                                                                                        |
| PW07 | Permission does not match active tool                    | Complement count waiting, other tol step not contaminated                                              |
| PW08 | reasoning/generation step                                | `waiting_ms="0"`                                                                                       |
| PW09 | Mission review report, lack of pre-set call              | Fallback tool step back and fill in already waiting, and `duration_ms >= waiting_ms`                   |
| PW10 | Mission request technical update, pre-set call           | Open Waiting at terminal closing and classified as fallback tool step, and `duration_ms >= waiting_ms` |

`duration_ms` The return assertion:

- `message_completion.duration_ms` Always equals `max(finishedAt - sendTime, 0)`;
- `agent_step.duration_ms` Always equals `max(stepFinishedAt - stepStartedAt, 0)`;
- Increase `waiting_ms` Do not change these two formulas.

Upon completion, implement the relevant module tests and the mandatory requirements of the warehouse:

```bash
pnpm typecheck
pnpm lint
```

## Non-target

- Do Not Add `permission_wait` agent step.
- No change. `agent_step_cnt`,`loop_index` or an existing step type.
- Do not include / AsskUserQuestion `waiting_ms`.
- Do not change the service-end telemetry storage structure or external panel calculation.
