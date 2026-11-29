# Agent Step Message Scope E2E Design

> Status (2026-07-15): The restoration has been implemented and the present document remains historical E2E Design records. Original formal E2E Moved with V4 Test `manual-review/pending`; Current automatically overwrite facts `docs/testing/conversation-session-e2e-coverage-matrix.md` Yes.

## Feature Summary

| Field                 | Value                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Rehabilitation `message_completion` Error to accumulate the entire session history problem and repeat it as a failure E2E Lock Messagescape |
| User-visible surfaces | No new UI behaviour; Authentication `/report` It's... `agent_trace` payload                                                                 |
| Existing docs         | `docs/monitoring/business-monitoring.md`,`docs/monitoring/performance-telemetry-catalog.md`,`docs/conversation-session-case-catalog.md`     |
| Existing code owners  | `packages/ui/src/lib/messageTelemetry.ts`,`packages/ui/src/hooks/usePixCodeChat.ts`,`packages/ui/src/hooks/taskStreamEventHandlers.ts`      |
| Out of scope          | queue/stop, cross-session, replayable cell phone restore protocol, real telemetry service receiver                                          |

## Clarification Log

| Round | Question                                                                                     | User answer                                                                          | Boundary fixed                                                                                        | Follow-up needed |
| ----- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ---------------- |
| 1     | To cover historical cumulative issues (A), or to cover both event tool step unaccepted (A+B) | A                                                                                    | Authentication Only `agent_step_cnt` The message scene                                                | no               |
| 2     | Use log reconciliation, preload mark, or endpoint rewriting                                  | Log reconciliation                                                                   | Prioritize reconciliation of locally visible evidence without relying on external telemetry service   | no               |
| 3     | program leader Disable local logs and unable to read original plan                           | Use Electron `net.fetch` mock call history as equivalent and stronger local evidence | Reconciliation process actual HTTP Transport Participation, not reopening production logs for testing | no               |

## Boundary Decisions

| Boundary                  | Decision                              | Includes                                                   | Excludes / prunes                              | Source                                               |
| ------------------------- | ------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| Client-end links          | `desktop-continuous`                  | Normal session for desktop renderer                        | `web-remote-replayable`, snapshot/gap recovery | user                                                 |
| Session Form              | Same session two consecutive rounds   | The second round must see the first round.                 | Session, fork/edit/compact                     | user                                                 |
| Step Form                 | One average source step per round     | Redentifier plain text                                     | reasoning, tool call, permission/elicitation   | design                                               |
| Reconciliation Master Key | `talkId + messageId`                  | Same command with its step-by-step event                   | Press only talkId Aggregation                  | monitoring spec                                      |
| Evidence                  | Electron main process call parameters | Eventually. HTTP Of body `agent_step`,`message_completion` | External telemetry service library result      | code constraint + user-approved local reconciliation |

## Domain Scope

| Domain                        | Include? | Why it can change behavior                                                                    | Primary sources               |
| ----------------------------- | -------- | --------------------------------------------------------------------------------------------- | ----------------------------- |
| Conversation/session behavior | yes      | We have to prove that both rounds belong to the same session and are completed.               | conversation catalog/workflow |
| Monitoring/telemetry          | yes      | The detected fields and the event-by-incident reconciliations belong to `/report agent_trace` | monitoring specs              |
| Provider replay               | yes      | Two rounds require certainty, untooled text responses.                                        | E2E fixture workflow          |
| Mobile remote/replayable      | no       | message scope does not need to restore the link to repeat the defect                          | user pruning                  |

## Concept Map And State Owners

| Concept                   | State owner                                                                  | Evidence                                                                           |
| ------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Current plant telemetry   | UI `activePromptTelemetryByTask`                                             | Could not initialise Bonobo `messageId`                                            |
| agent step lifecycle      | UI `agentStepTelemetryByTask`                                                | The same `talkId + messageId` It's... `agent_step` payload                         |
| session message history   | Agent runtime/session + UI projection                                        | The first round was completed before the second round was sent; The same. `talkId` |
| telemetry transport input | renderer `reportAppTelemetryEvent` → main `createDesktopTelemetryFetch(net)` | Electron `net.fetch` Last call from mock calls                                     |
| E2E observation boundary  | WDIO Electron service                                                        | `browser.electron.mock("net", "fetch")` Call History                               |

## Production Fix Design

`message_completion` and article by article `agent_step` Must share the same active life cycle:

1. `activatePromptTelemetry()` Initialise the current wheel step and merge from a user message `1` Started. `loop_index`.
2. Each step only `finalizeAgentStep()` (a) A cumulative one time at the time of receipt; And so... `agent_step_cnt` Equals to Current `message_id` Actually, it's for the paper. `agent_step` Numbers.
3. Shut up. `tool_call` Step and cumulative simultaneously `tool_call_total`; Accumulation of failed or time-out tools `tool_call_failed`, and keep the first tool of this round for a failure loop.
4. `finalizePromptTelemetry()` Read only aggregate values in active program, no more scan session full `taskMessages`.
5. Delete `FinalizePromptTelemetryInput.taskMessages` and two historical scans helper, caller no longer reads message store for campaign count.

The above status is by `PromptTelemetryState` Hold on,`AgentStepTelemetryState` Continue only activities Step and `loop_index`. Counts take place at the single step exit, keeping the complication as the actual step-by-step event and avoiding a reverse flow life cycle based on the final message.

### Count no variables

- To Any `talk_id + message_id`,`agent_step_cnt` Equal to actual output `agent_step` Number of bars.
- The same message `loop_index` Continuously from `1` Incremental; Reactivate from the new programpt when activated `1` Start.
- `tool_call_total` Equal to current message `step_type=tool_call` . The number of final step.
- `tool_call_failed` equals one of them. `status=fail/timeout` Number.
- No step or tool from the previous session should enter the next round.

### Compatible borders

- This fix only changes the UI telemetry polymer source without changes to stream, snapshot, queue, owner, relay, host or protocol.
- Disktop continuous and webremote replayable by each of their respective prompt aggregates; Do not spread replayable semantics back to the main desktop link.
- Tool events are still attributed to existing fallback step and mission waiting; Counts only occur when the fallback step finally stops.

## Candidate Combinations And Pruning

| Candidate ID | State                                             | Event                               | Expected effect                                                       | Status   | Reason                                                                       |
| ------------ | ------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------- |
| R01          | Same desktop session, first round completed       | Second round of pure text completed | Second round `agent_step_cnt` Equals the actual step 1 of the message | accepted | The re-emergence of minimum stabilization production defects                 |
| R02          | Same session, second round containing tools       | Second round complete.              | tool/reasoning/generation Full reconciliation                         | pruned   | This is the following step type overwrite, not the smallest border of this A |
| R03          | Two different sessions each.                      | Two rounds complete.                | Individual session Counts                                             | pruned   | Non-historical cumulative conditions                                         |
| R04          | Replayable cell phone sent after history restored | Second round complete.              | Restoring links still count on message                                | ignored  | High-risk cross-linguistic planning                                          |
| R05          | Running stop/error                                | Could not initialise Bonobo         | Interrupt step and reconciliation                                     | ignored  | fault/terminal Lifecycle plan alone                                          |

## Accepted Case

### R01: Same session in second round

Setup:

1. Use `prepareConversationE2E()` Starts the isolation desktop application.
2. Two bands are stable. `E2E_AGENT_STEP_MESSAGE_SCOPE_*` Prompt for marker matches case-local fixture.
3. Sixture returns only one plain text per round, so one is sure to be produced per round `generation` step.

Action:

1. Send first round and wait `idle`.
2. Send the second round and wait `idle`.
3. \_Other Organiser `net.fetch` And back to a successful response; Call history resolver from mock after completion.

Assertions:

1. First and second rounds of command have the same `talkId`Different. `messageId`.
2. Second round same `talkId + messageId` There's one. `agent_step`, type `generation`,`loop_index=1`.
3. Second round `message_completion.agent_step_cnt` I have to. `"1"`.
4. Article 3 of the current defect `"2"`, test to clearly count mismatch failed.

Evidence layers:

- UI/session: Both rounds back `idle`, the second round returns the first round of the session.
- Provider: Two stable marker hits case-local replay.
- Telemetry/transport: Press `talk_id + message_id` Final reconciliation HTTP body of body step with comment.

## E2E Handoff Notes

- Spec:`packages/desktop/test/e2e/conversation-session/presentation/conversation-session-agent-step-message-scope.test.ts`
- Provider fixture:`packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-agent-step-message-scope.json`
- Timing:`fast-text`
- Request classification: both marker requests `main`
- Syndetic: Yes; Stable plain text response for fixed step number per wheel, must be recorded `syntheticReason`
- File-system fixture: None
- Promotion: has been converted from manual review to form case; The state after repair is: `covered`
- Verification: GREEN artifact `desktop-e2e-20260703-090147-683`
- Docker: local case passed locally Docker preset access is still being performed under an independent mission process
- Review risk: telemetry reports that it is an anecdotal, and tests must be done by mock calls, not relying on fixed sleep; mock Replace Electron only `net.fetch`, provider replay independent of an individual HTTP Chain processing
