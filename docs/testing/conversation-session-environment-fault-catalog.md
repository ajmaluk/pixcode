# Conversation Session Environment Fault Catalog

Goal: Separately list the state space of the session area when the external environment is abnormal, and avoid mixing 429, 503, network disconnection, disk full, app closing and other faults into the `A-J` session main path. This article only enumerates and verifies the design; unless it is clearly confirmed by the product agreement, the results will not be marked as accepted without authorization.

Related documents:

- Main path catalog: [conversation-session-case-catalog.md](../conversation-session-case-catalog.md)
- Main path coverage matrix: [conversation-session-e2e-coverage-matrix.md](./conversation-session-e2e-coverage-matrix.md)
- Fault coverage matrix: [conversation-session-fault-e2e-coverage-matrix.md](./conversation-session-fault-e2e-coverage-matrix.md)
- SSE recording and playback protocol: [e2e-sse-capture-replay.md](./e2e-sse-capture-replay.md)
- FS fault injection protocol: [e2e-fs-fault-injection.md](./e2e-fs-fault-injection.md)

## Enumeration boundaries

Infinite spaces continue to converge using equivalence classes:

| Dimensions        | Equivalence classes                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| session.phase     | `prewarming`, `running`, `compacting(manual)`, `compacting(auto)`, `completed(success)`, `completed(interrupted)`                                                                           |
| queue.length      | `0`, `1`, `2`, `3+`                                                                                                                                                                         |
| active visibility | The current session is visible, the current session is invisible but running in the background                                                                                              |
| network phase     | The request has not been sent, has been sent but no response header, has response header but no SSE event, has some SSE events, compact streaming main leg, compact non-stream fallback leg |
| retry count       | `0`, `1`, `2`, `3+`                                                                                                                                                                         |
| storage target    | workspace files, session history, model provider settings, logs/artifact                                                                                                                    |
| app lifecycle     | Switch to other apps, close windows, exit app, renderer reload/crash, host/agent crash, system sleep recovery                                                                               |

Review status:

| Status            | Meaning                                                                                  |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `decision-needed` | Product expectations are not confirmed and stable pass/fail assertions cannot be written |
| `accepted`        | Product expectations have been confirmed and automation can be written                   |
| `infra`           | Test infrastructure behavior, not product case                                           |
| `invalid`         | The combination is pruned by the preceding rule                                          |
| `ignored`         | Not covered by the current version                                                       |

## Global default acceptance signal

These are not rules that replace product definitions, but layers of evidence that must be collected for every fault case:

| Evidence layer | Must-see signals                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| UI             | `data-state`, `data-runtime-status`, `data-queue-count`, error bar/toast, button disabled state of `TID_CHAT_VIEW`                 |
| Runtime/Store  | Whether `activeInputId` is cleaned, whether queue is lost, whether stopRequested/autoDrain is as expected                          |
| Network/SSE    | Request status code, SSE event sequence, whether to interrupt the stream, whether to retry, and whether to repeat the main request |
| Protocol       | Whether `session/send`, `session/compact`, `session/goal`, `session/stop` appear as expected or not                                |
| Log            | UI/service/agent Whether there are error and recovery records for the same `sessionId/inputId`                                     |
| Files          | Whether session snapshot, provider settings, and workspace files are saved or retained                                             |

## N. Model/API request failure

| ID  | Pre-state                     | Fault injection                                      | Product expectations that need to be confirmed                                                                                                                                                                           | Suggested verification                                | Review          |
| --- | ----------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------- |
| N01 | `running`, queue is arbitrary | The main model request returns 401/403               | Whether to enter `error`, whether to prompt to reconfigure the API Key, whether to retain the queue                                                                                                                      | UI error + network status + session snapshot          | decision-needed |
| N02 | `draft` or `completed`        | provider is not configured / API Key is missing      | Whether to prevent sending or enter the setup guide; whether user input is retained                                                                                                                                      | UI disabled/error + modelless request                 | decision-needed |
| N03 | `running`, queue is arbitrary | The main model request returns 429                   | Whether to automatically retry; whether to continue joining the queue during the retry; how to handle the queue after the final failure                                                                                  | network retry timeline + queue snapshot               | decision-needed |
| N04 | `running`, queue is arbitrary | The main model request returns 502/503               | Whether to automatically retry; whether failure is possible retry/edit/fork                                                                                                                                              | network status + UI runtime + action buttons          | decision-needed |
| N05 | `running`, queue is arbitrary | The main model request returns 500 JSON error        | Enter `error`; the received queue is retained as is and automatic consumption is suspended (`autoDrain=false`); the user clicks "Continue" and presses FIFO to recover, not silently cleared due to this round of errors | UI error + network body + snapshot + recovery request | accepted        |
| N06 | `prewarming`                  | DNS/connection refused, response header not obtained | Whether to keep user message; whether to continue sending messages; how to handle queue                                                                                                                                  | network error + UI phase + files                      | decision-needed |
| N07 | `prewarming` or `running`     | Request timeout, no response header for a long time  | Timeout threshold, whether stop is allowed, whether to fail automatically                                                                                                                                                | timer-controlled fixture + stop action                | decision-needed |
| N08 | `running`                     | 200 but the response is not a legal model JSON/SSE   | According to model error handling or protocol error; whether it can be retry                                                                                                                                             | malformed fixture + UI error                          | decision-needed |
| N09 | Main round successful         | title/sidecar request failed                         | Whether the main session is not affected at all; whether the log warns                                                                                                                                                   | Main message completed + title request failure record | decision-needed |

## S. SSE streaming failure

| ID  | Pre-state    | Fault injection                                                                        | Product expectations that need to be confirmed                                                    | Suggested verification                    | Review          |
| --- | ------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------- |
| S01 | `prewarming` | The response header has been returned, but there is no SSE event and then disconnected | Is it equivalent to a model error; whether the user message is retained                           | responseEvents is empty + UI error        | decision-needed |
| S02 | `running`    | Disconnect after `message_start`                                                       | Whether to generate interrupted/error assistant; whether the queue is automatically drained       | partial assistant + queue snapshot        | decision-needed |
| S03 | `running`    | Disconnect after several text deltas                                                   | Whether part of the text is retained; whether fork/edit is allowed; whether the queue is retained | assistant text + action buttons + files   | decision-needed |
| S04 | `running`    | SSE event JSON malformed                                                               | Terminate by protocol error or ignore bad event                                                   | malformed event + log + UI error          | decision-needed |
| S05 | `running`    | provider sends error event in SSE                                                      | Whether to display provider error; whether it can be retried                                      | error event + normalized UI error         | decision-needed |
| S06 | `running`    | stream stall, no new events for a long time                                            | stall timeout threshold; whether to display "retry/stop"                                          | delayed events + runtime status           | decision-needed |
| S07 | After stop   | provider continues to send late SSE event                                              | Whether late event must be ignored and cannot pollute the new round                               | stop inputId + late event + message order | decision-needed |

### Confirmed S02/S06 recovery subboundary

| ID     | Prerequisites and faults                                                                                                                                                                                    | Confirmed product conclusion                                                                                                                                                                                                                                                                                                                                                                                                                      | Evidence                                                             | Status   |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------- |
| S02-R1 | `running`, no text and `tool_call` yet; retryable disconnection or idle timeout occurs after several `reasoning_delta` has been displayed in real time, and the core recovery budget has not been exhausted | Keep the current turn `running`; discard the unfinished reasoning tail of the failed attempt and do not send it to the provider history; automatically initiate SSE recovery with the new assistant message id from the previous provider-safe anchor. The delivery boundaries of queue, Stop, desktop continuous and mobile replayable remain unchanged; user cancellation, non-retry error and budget exhaustion do not enter this sub-use case | Core request/history + stream recovery events + protocol retry state | accepted |

`S02-R1` is a bounded recovery branch of the existing S02/S06. It does not add a new top-level fault row, nor does it replace S02/S06's pending issues on final failure, queue and action buttons.

## C. Compact failure

These are directly related to the main path `F/G`. The result definition is subject to the main catalog and will not be repeated here. This group has completed the ruling on the Suiyuan case on 2026-07-05.

| ID  | Source | Fault Injection                                                                      | Product Expectations Needing Confirmation                                                                                                                                                                                                                  | Review   |
| --- | ------ | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| C01 | F09    | Both the streaming main leg and the non-stream fallback leg of manual compact failed | Ruling (2026-07-05): Keep the completed + failed marker (with retry entry); the queue is retained and is not automatically consumed; all operations are restored                                                                                           | accepted |
| C02 | G11    | Automatic compact failed 3 times in a row                                            | Ruling (2026-07-05): Continue to execute pendingAction without compression (keep running); failed marker does not block; circuit breaker takes effect, manual compact resets successfully                                                                  | accepted |
| C03 | G12    | Automatic compact is stopped                                                         | Ruling (2026-07-05): Aligned with ordinary stop - pendingAction is retained as interrupted user message (does not return queue); `completed(interrupted)`; marker is set to cancelled; explicit append queue is retained and is not automatically consumed | accepted |

## D. File system/storage failure

| ID  | Pre-state                                   | Fault injection                      | Product expectations that need to be confirmed                                              | Suggested verification                  | Review          |
| --- | ------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------- | --------------------------------------- | --------------- |
| D01 | The main wheel has completed disk placement | session history is written to ENOSPC | whether the UI alarms; whether the memory state is retained; how to recover after restart   | injected fs error + snapshot + relaunch | decision-needed |
| D02 | The tool is writing the workspace file      | The workspace disk is full           | How to display the tool error; whether the assistant will continue to summarize the failure | tool block status + file tree           | decision-needed |
| D03 | Setting page save provider                  | app data directory permission denied | Whether to prevent saving and retain input; whether to write logs                           | settings UI error + provider file       | decision-needed |
| D04 | Start recovery session                      | Session snapshot file is corrupted   | Whether to skip bad sessions, display recovery errors, or prevent entry to workspace        | corrupt fixture + task list             | decision-needed |
| D05 | Long-term streaming log                     | Log/artifact writing failure         | Whether the product process continues; log failure only warn                                | log sink fault + main turn completed    | decision-needed |

## L. App life cycle/process failure

| ID  | Pre-state    | User/system events                               | Product expectations that need confirmation                                                          | Suggested verification            | Review          |
| --- | ------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------- | --------------- |
| L01 | `running`    | The user switches to other apps/minimizes        | Whether the session continues to run; whether the UI catches up with the latest flow after returning | background + foreground snapshot  | decision-needed |
| L02 | `running`    | Close the current window without exiting the app | Whether host/agent should continue; how to recover after reopening the window                        | window close/open + logs          | decision-needed |
| L03 | `running`    | Exit the app and reopen it                       | Whether the current round is continued, resumed, or marked interrupted                               | relaunch + snapshot + network     | decision-needed |
| L04 | `running`    | renderer reload/crash                            | continuous Whether the link is reconnected; whether it is lost queue                                 | renderer reload + store rehydrate | decision-needed |
| L05 | `running`    | host process crash/restart                       | Whether to rebuild the host; how to restore the session state                                        | kill host + service logs          | decision-needed |
| L06 | `running`    | agent process crash/exit                         | Whether the UI enters error; whether the queue is retained; whether it can be retry                  | kill agent + UI error             | decision-needed |
| L07 | `running`    | System sleep/wake                                | What to do after SSE is disconnected; whether to automatically recover                               | sleep simulation / network stall  | decision-needed |
| L08 | `compacting` | app close/exit                                   | whether compact marker is running, interrupted, failed or unknown after restart                      | relaunch + marker snapshot        | decision-needed |

## W. Workspace / Tool external changes

| ID  | Pre-state                  | Fault injection                            | Product expectations that need to be confirmed                                           | Suggested verification         | Review          |
| --- | -------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------ | --------------- |
| W01 | session open               | workspace directory was deleted or renamed | Whether to lock input, prompt for reselection, or retain read-only history               | fs mutation + UI state         | decision-needed |
| W02 | tool read/write            | The file was modified/deleted externally   | Is the tool error displayed accurately? Is the subsequent assistant aware of the failure | tool block + file snapshot     | decision-needed |
| W03 | git related capabilities   | repo does not exist or dirty state changes | whether to downgrade to a normal file workspace                                          | tool/log + UI capability state | decision-needed |
| W04 | remote workspace           | SSH/WSL/Docker connection disconnection    | How to recover mobile replayable and desktop continuous                                  | remote disconnect + clientMode | decision-needed |
| W05 | permission request pending | User closes/switches session               | Whether pending request is retained, expired, or automatically rejected                  | permission UI + protocol       | decision-needed |

## X. Cross-session fault isolation

| ID  | Pre-state               | Fault injection             | Product expectations that need to be confirmed                            | Suggested verification       | Review          |
| --- | ----------------------- | --------------------------- | ------------------------------------------------------------------------- | ---------------------------- | --------------- |
| X01 | A `running`,B active    | A Main model request failed | B The main view cannot be A error coverage;A How list status is displayed | active DOM + task item state | decision-needed |
| X02 | A `compacting`,B active | A compact fail              | B toolbar/sidebar Not subject to A compact marker Influence               | active DOM + A snapshot      | decision-needed |
| X03 | A error, B active       | Switch back to A            | How A's error, queue, and actionable buttons are restored and displayed   | switch session + UI state    | decision-needed |

## T. Test infrastructure failure

These are not product cases, but they must be included in engineering testing capabilities, otherwise fault E2E can easily be misjudged.

| ID  | Failure                                                          | Expectation                                                               | Review |
| --- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- | ------ |
| T01 | replay fixture missing                                           | Test should fail with infra error and cannot be disguised as product 500  | infra  |
| T02 | Fixture matching sequence error                                  | artifact must be able to see the matching fixture id and request sequence | infra  |
| T03 | capture artifact contains secret                                 | headers/body secret must be redacted                                      | infra  |
| T04 | `replay-isolated` container unexpectedly goes out of the network | The test must fail; CI can only rely on fixtures                          | infra  |

## Current statistics

| Scope                                     | Quantity |
| ----------------------------------------- | -------: |
| product fault rows                        |       40 |
| of which new external-fault product cases |       37 |
| of which main-path undefined aliases      |        3 |
| test infrastructure cases                 |        4 |
| accepted                                  |        4 |
| decision-needed                           |       36 |
| infra                                     |        4 |

`C01-C03` is the environmental fault perspective alias of `F09/G11/G12`, which does not increase the total number of cases in the A-J main path. `C01-C03` has been accepted with the source case ruling on 2026-07-05. The queue diameter of N05 is the common recovery invariant of all common main turn final states `TurnError`: an error only ends the current turn, and does not cancel subsequent input that has been accepted; error projection sets the queue to a paused state to avoid automatic draining after an error beyond user confirmation. The number of retries of 429/503, partial text display of SSE interruption, etc. are still determined independently by the respective fault rows.

After merging and deduplicating, the current decision-making gaps for different products are: 36 new external faults.

## Next step confirmation sequence

In order to turn the fault case into E2E as soon as possible, it is recommended to confirm these P0 semantics first:

1. `N03/N04`: whether to retry 429 and 503; queue and button status after final failure.
2. `S02/S03`: After SSE is disconnected midway, whether part of the assistant text remains interrupted or enters error.
3. `D01`: When writing session history to ENOSPC, do users have to see errors and how to recover after restarting.
4. `L03/L06`: Recovery/interruption semantics of running turn when exiting app or agent crash.
5. ~~`C01/C02/C03`~~ has been adjudicated (2026-07-05) and transferred to E2E to be written.

## E2E Spec mapping draft

These specs are first used as implementation boundaries and do not mean that product expectations have been confirmed. Only when the corresponding case changes from `decision-needed` to `accepted` can the assertion be hard-coded.

| Proposed spec                                      | Coverage | Existing infrastructure                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | What's missing                                                                                                                                                                         |
| -------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session-network-fault.test.ts`       | N01-N08  | DeepSeek replay has supported statusCode, body, delayMs                                                                                                                                                                                                                                                                                                                                                                                                                                      | Product confirmation is required for the UI and queue semantics of 401/429/503/timeout                                                                                                 |
| `conversation-session-sidecar-fault.test.ts`       | N09      | replay can request body matching by title and fails                                                                                                                                                                                                                                                                                                                                                                                                                                          | Need to confirm whether title failure does not affect the main turn at all                                                                                                             |
| `conversation-session-sse-fault.test.ts`           | S01-S07  | replay has supported SSE events, offsetMs, `closeMode=destroy` abnormal disconnection; `upstreamReplayServer.test.ts` has solidified the artifact difference between normal EOF / abnormal disconnection                                                                                                                                                                                                                                                                                     | Need to confirm the product status after various SSE disconnections                                                                                                                    |
| `conversation-session-compact-failure.test.ts`     | C01-C03  | compact transport legs and auto retry fixture already exist                                                                                                                                                                                                                                                                                                                                                                                                                                  | ~~Product Semantics~~ Ruled (2026-07-05), stable assertions can be written by conclusion; assertions are counted separately from logical compact attempt and physical provider request |
| `conversation-session-storage-fault.test.ts`       | D01-D05  | Existing fs fault injection protocol and helper single test, support returning `ENOSPC`, `EACCES` and other Node style errors by path / operation; provider `config.json`, `setting.json`, provider display order, SQLite session DB open/write, parent directory creation/non-atomic write of workspace tool / Delete, tool artifact write, CLI JSONL log write, desktop main log append are connected; the default atomic temp/rename path of the workspace is not connected to fault hook | You need to confirm the product expectations and decide whether to change the failure to create the log directory during startup to swallowing errors                                  |
| `conversation-session-lifecycle-fault.test.ts`     | L01-L08  | WDIO controllable window, Electron process, relaunch                                                                                                                                                                                                                                                                                                                                                                                                                                         | Need to define the recovery semantics of running/compact after relaunch                                                                                                                |
| `conversation-session-workspace-fault.test.ts`     | W01-W05  | WDIO modifiable workspace file tree                                                                                                                                                                                                                                                                                                                                                                                                                                                          | remote disconnect and pending permission require additional harness                                                                                                                    |
| `conversation-session-cross-session-fault.test.ts` | X01-X03  | Already have many session helper and replay fixture                                                                                                                                                                                                                                                                                                                                                                                                                                          | Need to confirm the order first session fault target state, then verify the isolation                                                                                                  |

## Fixture / Harness Capability Gap

| Capability                | Goal case    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP status fixture       | N01, N03-N05 | Supported; fixture directly returns 401/429/503/500 JSON body                                                                                                                                                                                                                                                                                                                                                                                                                   |
| response delay fixture    | N07, S06     | Already supported `delayMs` / SSE `offsetMs`; need to unify the timeout threshold                                                                                                                                                                                                                                                                                                                                                                                               |
| partial SSE fixture       | S01-S05      | Ending after writing limited events is supported, and `closeMode=destroy` is also supported to simulate abnormal disconnection; single test covers two artifacts: `complete/end` and `error/destroy`                                                                                                                                                                                                                                                                            |
| late SSE after stop       | S07          | Fixture is required to continue writing events after stop, and use inputId to prove that the UI ignores stale events                                                                                                                                                                                                                                                                                                                                                            |
| fs fault injection        | D01-D05      | The `PIXCODE_E2E_FS_FAULTS` protocol and helper have been solidified, provider/config, settings, provider display order, SQLite session DB open/write, workspace tool's parent directory creation/non-atomic write/deletion, tool artifact write, CLI JSONL log write, desktop main log append are connected; the workspace default atomic temp/rename path is not connected to fault hook; the next step is to confirm the product semantics and write specific e2e assertions |
| process lifecycle control | L03-L08      | Requires WDIO helper standardization quit/relaunch, kill host, kill agent, renderer reload                                                                                                                                                                                                                                                                                                                                                                                      |
| remote disconnect harness | W04          | Disconnect simulation required for SSH/WSL/Docker remote host                                                                                                                                                                                                                                                                                                                                                                                                                   |
