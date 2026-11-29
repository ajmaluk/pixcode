# Conversation Session Validation Matrix

Goal: turn conversation-area MVP cases into executable validation tasks. The case catalog describes "how the product should behave"; this document describes "how to prove it really does".

Protocol sources:

- [conversation-protocol-declaration.md](./conversation-protocol-declaration.md)
- [conversation-session-case-catalog.md](./conversation-session-case-catalog.md)

## Validation principles

Each E2E case must have at least one user-visible assertion and one non-UI piece of evidence. The UI is the primary assertion because the product is ultimately defined by user experience; logs, protocol, network, and files are auxiliary evidence for localizing asynchronous, queue, persistence, and cross-session problems.

UI assertions must be engineered and deterministic: locate elements with global `data-testid` and judge results by DOM attributes, input values, normalized text, disabled states, and element counts. Screenshots and recordings serve only as failure-review artifacts, not automated pass conditions. For the conversation-area test id contract, see [conversation-session-ui-testid-contract.md](./conversation-session-ui-testid-contract.md).

Default no-error-banner rule: unless a case explicitly declares in its product expectation that "an error banner should appear", any positive case or non-fault path showing `ChatViewErrorBanner` / `ChatErrorBanner` during testing is judged a failure. Typical counterexamples are error bars popping up on positive paths such as compact, goal, queue, fork, edit, and model switch; even if other UI states ultimately look correct, that case cannot be recorded as passing. Cases allowed to show an error banner must explicitly mark themselves as fault, negative, error recovery, or provider/network failure in the catalog / coverage matrix / spec name or notes, and clearly state the expected error source, whether it is dismissible, and the subsequent button/queue states.

| Evidence layer | What it proves                                                                  | MVP collection method                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI             | The state and operability the user actually sees                                | WDIO `data-testid` locators, DOM attributes, input values, normalized text, disabled states, element counts                                       |
| Runtime/Store  | Whether the renderer-internal projection matches product state                  | Test-only state export recording `sessionId`, `phase`, `queue.length`, `autoDrain`                                                                |
| Protocol       | Whether the real commands between app and agent match expectations              | Capture `session/send`, `session/compact`, `session/goal`, `session/stop`, and `session/fork` requests and responses                              |
| Log            | Whether asynchronous flows hit the correct branches                             | UI logger, service logger, agent log, correlated by `caseId/runId/sessionId/inputId`                                                              |
| Network/SSE    | Whether model streams, errors, and compact retries happen as expected           | The mock provider records requests, SSE events, and event times                                                                                   |
| Files          | Whether session history, configuration, and fork results land on disk correctly | Export session snapshots, configuration snapshots, and relevant file trees at test end                                                            |
| Artifact       | Reviewable after failure                                                        | One directory per case retaining screenshots, recordings, logs, protocol frames, network frames, and snapshots; does not participate in pass/fail |

## Artifact structure

Each case generates one directory, avoiding evidence mixing when multiple sessions run concurrently.

```text
artifacts/conversation-session/<caseId>/<runId>/
  screenshots/
    01-before.png
    02-after-action.png
    03-final.png
  video.mp4
  ui-log.ndjson
  service-log.ndjson
  agent-log.ndjson
  protocol-frames.ndjson
  network-events.ndjson
  session-snapshots/
    before.json
    after-action.json
    final.json
  files/
    workspace-tree-before.txt
    workspace-tree-after.txt
```

Screenshots and recordings are evidence archives, not assertion sources. Automated pass conditions must be written in deterministic layers such as UI / Runtime / Protocol / Network / Files.

All logs and frames must carry these correlation fields:

```text
caseId
runId
workspaceIdentity
workspacePath
sessionId
inputId
queryId
clientMode
```

When a field is absent, write `null` explicitly rather than omitting it, so later mechanical joins work.

## MVP case selection

The first batch selects only the 10 cases that best prove the closed loop, without covering environmental dimensions such as external abnormalities, full disks, 429/503, or mobile replayable.

| MVP ID | Catalog ID  | Why test first                                                                                          |
| ------ | ----------- | ------------------------------------------------------------------------------------------------------- |
| MVP-01 | A01         | Run through the minimal closed loop of first send, session creation, and entering the detail page       |
| MVP-02 | A03         | Ordinary messages enqueue while running, the root node of queue capability                              |
| MVP-03 | A08         | Typed `/compact` enqueues while running, verifying FIFO and prohibiting disguise as an ordinary message |
| MVP-04 | A07/H03/H04 | `/goal` enqueues while running, verifying the difference between commands and ordinary prompts          |
| MVP-05 | B02         | After stop, the queue is retained and not consumed automatically                                        |
| MVP-06 | B06/B08     | The held queue after stopping: continued input enqueues, and only send-now consumes                     |
| MVP-07 | D03         | The queue is retained when editing a historical user query                                              |
| MVP-08 | E07/K08     | Forking a stable assistant does not copy the parent session queue                                       |
| MVP-09 | F03/F08     | Manual compact coexists with a held queue                                                               |
| MVP-10 | G01/G10     | After auto compact succeeds, the pendingAction continues                                                |

## Probe Matrix

### MVP-01 First send enters the detail page

Catalog：A01

| Layer         | Assertion                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UI            | After typing "What project is this" and sending, enter the session detail page; the user message is visible; the composer clears; a generating or prewarming state shows |
| Runtime/Store | A non-empty `sessionId` is produced; `phase` enters `prewarming` or `running`; queue=0                                                                                   |
| Protocol      | Only one first-send-related session creation and send; `content` equals "What project is this"                                                                           |
| Log           | Record workspace prepared, session created, first prompt accepted                                                                                                        |
| Network/SSE   | The mock provider receives one model request and begins outputting SSE                                                                                                   |
| Files         | The session snapshot contains the first user message                                                                                                                     |
| Artifact      | Three screenshots, before, after-send, and first-token, only for failure review                                                                                          |

### MVP-02 Ordinary messages enqueue while Running

Catalog：A03

| Layer         | Assertion                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | While the current turn is streaming, send "Keep explaining"; the queue panel shows 1 pending message; the current assistant keeps generating |
| Runtime/Store | `phase=running`; `queue.length=1`; the queue item content is "Keep explaining"                                                               |
| Protocol      | A second same-session `session/send` must not appear immediately                                                                             |
| Log           | Record the enqueue branch, and must not record queue drain started                                                                           |
| Network/SSE   | The current model request continues; there is no second model request                                                                        |
| Files         | The currently persisted history does not contain a "Keep explaining" user turn unless the queue is later consumed                            |
| Artifact      | A queue panel screenshot and protocol frame excerpt, only for failure review                                                                 |

### MVP-03 `/compact` enqueues while Running

Catalog：A08

| Layer         | Assertion                                                                                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | While streaming, send `/compact`; an "Added to queue" feedback appears; the queue appends a `/compact` maintenance item; at this point there is no compact timeline marker |
| Runtime/Store | `phase` remains `running`; a kind=`compact` item is added at the queue tail; `activeTurnKind` is unchanged                                                                 |
| Protocol      | No new compact model request before the current work completes; compact executes only after queue promotion; `/compact` is not treated as an ordinary `session/send`       |
| Log           | Record compact admission/enqueue; after the ready boundary record typed promotion                                                                                          |
| Network/SSE   | The current model request continues; no new compact model request before it completes                                                                                      |
| Files         | The session snapshot adds no `/compact` user message; a summary/marker is added only after compact truly executes                                                          |
| Artifact      | Queue/toast screenshots and a protocol FIFO order summary; pass determination follows the queue item kind and request timing                                               |

### MVP-04 `/goal` enqueues while Running

Catalog: A07, H03, H04

| Layer         | Assertion                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | While streaming, send `/goal Finish fixing the login flow`; the queue panel adds one goal queue item; the current turn is not interrupted |
| Runtime/Store | The queue adds an item whose type or content retains `/goal` semantics; `phase=running`                                                   |
| Protocol      | No `session/goal` appears at send time; `session/goal` appears only when the current turn completes and the queue is consumed             |
| Log           | Enqueue goal, then drain goal; with an existing goal record update semantics, without a goal record set semantics                         |
| Network/SSE   | No new current model request; whether goal consumption triggers a later model request is decided by the goal result                       |
| Files         | Before goal consumption the session target is unchanged; after consumption the target is set or updated                                   |
| Artifact      | Snapshots before/after enqueueing and the target snapshot after consumption                                                               |

### MVP-05 After Stop the Queue Is Retained and Not Consumed Automatically

Catalog：B02

| Layer         | Assertion                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | With running and queue=1, click stop; the current turn shows a stopped/interrupted result; the queue still shows 1 item; there is no automatic loading of the next turn |
| Runtime/Store | `phase=completed(interrupted)`; `queue.length=1`; `queue.autoDrain=false`                                                                                               |
| Protocol      | `session/stop` appears; after stop, the queue head item's `session/send` does not appear immediately                                                                    |
| Log           | Stop accepted; no queue drain started                                                                                                                                   |
| Network/SSE   | The current SSE is interrupted or ends; there is no new model request                                                                                                   |
| Files         | The session snapshot retains the interrupted assistant state; the queue snapshot retains the original item                                                              |
| Artifact      | Three screenshots, before stop, after stop, and after waiting for stability, only for failure review                                                                    |

### MVP-06 Continued Input and Send-Now under a Held Queue

Catalog: B06, B08

| Layer         | Assertion                                                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| UI            | With `completed(interrupted), queue=1, autoDrain=false`, keep typing "Add more"; the queue becomes 2; after clicking "Send now" on the second item, the second item moves to the queue head and begins consumption |
| Runtime/Store | Continued input only appends to the queue without changing `autoDrain`; after send-now the target item becomes the active input                                                                                    |
| Protocol      | Continued input sends one `sendText` projected by the CLI into a queue item; "Send now" sends `sendQueuedNow`, and consumption must not repeat the admission command                                               |
| Log           | append queue item; send now/promote queue item; queue drain started                                                                                                                                                |
| Network/SSE   | A new model request appears only after send-now                                                                                                                                                                    |
| Files         | Before consumption the session history contains no "Add more" user turn; after consumption the corresponding user turn appears                                                                                     |
| Artifact      | Queue order-change screenshots and protocol frames; pass determination follows queue item id order                                                                                                                 |

### MVP-06b Running Guide Mode Steering Message Retention

Catalog: M06a, M06b, M06c

| Layer         | Assertion                                                                                                                                                                                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | Initial settings are explicitly `pixcodeInteractionBehavior=guide`; with `running, queue=0`, keep sending ordinary text; the steering message displays as a `turn-steer` queue item or projects as a user message; after a short wait it must not disappear from both places |
| Runtime/Store | The selected provider is `glm`, with local queue=0 before sending; the steering item carries `turnSteer.status=submitting/queued`; if a runtime terminal state arrives first, turnSteer must be stripped and fall back to the local queue rather than removing the message   |
| Protocol      | Guide mode still sends `sendText`; the CLI projects it as guide input by `inputRouting`/follow-up mode without creating an independent ordinary turn; when guide conditions are not met the CLI queue closes it out without falling back to the renderer-local queue         |
| Log           | Record agent-side steer queued / drained / rejected / fallback; if events arrive out of order, they should correlate back to the original steering item through pendingInputId/messageId                                                                                     |
| Network/SSE   | A steering message must not generate an independent ordinary model request; if drained, later content belongs to the current turn; if it falls back, a later queue drain sends the ordinary request                                                                          |
| Files         | After draining, the session history contains a guided-marked user turn; when not drained, the queue snapshot retains the original steering text                                                                                                                              |
| Artifact      | Settings snapshot, the post-send queue item `data-kind=turn-steer` / guided user message, and queue/history state after waiting for stability; pass determination uses the marker and queue item id as dual anchors                                                          |

### MVP-06c Running Queue Send-Now Steering Reproduction Matrix

Catalog: M07a, M07b, M07c, M07d, M07e, M07f, M07g, M07h

| Case | Assertion                                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M07a | `running + queue text + click send-now on the head`: the head text becomes the next turn's active input after stop; the message enters user history; no duplicate request                       |
| M07b | `running + queue text + click send-now on a non-head item`: the clicked item is promoted and consumed; unclicked items keep their relative order; the target message is not lost                |
| M07c | `running + queued /goal + click send-now`: the goal item is consumed with goal semantics and updates the target; it must not be sent as ordinary text or swallowed                              |
| M07d | `click send-now while the active turn is in a tool call / approval window`: tool/approval routing still belongs to the old turn; preemption affects only queue drain                            |
| M07e | `click send-now when the stop terminal event is late`: the late terminal event can close out only the old active input; it must not overwrite the new round's messages, queue, or activeInputId |
| M07f | `when activeInputId is missing, the desktop fallback can still stop + drain`: fallback logs are visible; the clicked item still enters the next turn; it is not silently skipped                |
| M07g | `click send-now twice in rapid succession`: send-now is idempotent; the same item is not sent twice; unclicked items are not mistakenly deleted                                                 |
| M07h | `switch model while running, then send-now`: the old in-flight request is unchanged; the clicked queue item's consumption request uses the latest session model/thought depth                   |

### MVP-07 Editing a User Query Retains the Queue

Catalog:D03

| Layer         | Assertion                                                                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | With `completed(interrupted), queue>0`, edit any historical user query and submit; the session begins rerunning; the queue still shows its original content |
| Runtime/Store | After editing, `phase=running`; queue content, order, and `autoDrain=false` are retained                                                                    |
| Protocol      | Rewind/edit-related requests and a subsequent send appear; no queue clear appears                                                                           |
| Log           | rewind accepted; queue preserved                                                                                                                            |
| Network/SSE   | A new model request for the edit rerun appears                                                                                                              |
| Files         | The snapshot's active history switches to the new branch; the queue snapshot is unchanged                                                                   |
| Artifact      | History screenshots before/after editing and a queue snapshot diff; pass determination follows message ids, queue item ids, and the snapshot diff           |

### MVP-08 Forking a Stable Assistant Does Not Copy the Queue

Catalog：E07/K08

| Layer         | Assertion                                                                                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | The fork point is a stable `completed(success)` assistant in the parent session; even if the parent session has a held queue, after forking it enters or creates the fork session; the parent queue is retained; the new session's queue is empty |
| Runtime/Store | The parent queue is unchanged; the fork session has a new `sessionId` with queue.length=0                                                                                                                                                         |
| Protocol      | `session/fork` appears with the target pointing at the assistant message; no queue-copying command appears                                                                                                                                        |
| Log           | Fork accepted, recording parentSessionId, forkedSessionId, and targetMessageId                                                                                                                                                                    |
| Files         | The fork session history contains only content before the fork point; there is no parent-session queued prompt                                                                                                                                    |
| Artifact      | A parent-session queue screenshot and a new-session empty-queue screenshot, only for failure review                                                                                                                                               |

### MVP-09 Manual Compact Coexists with a Held Queue

Catalog: F03, F08

| Layer         | Assertion                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | With `completed, queue>0, autoDrain=false`, manually compact; a compact started timeline appears; after compact succeeds the same timeline updates to success; the queue is still retained and not consumed automatically |
| Runtime/Store | While compacting, `origin=manual`; after completion `phase=completed(success)`; the queue is unchanged; `autoDrain=false`                                                                                                 |
| Protocol      | One `session/compact` appears; no automatic `session/send` for a queue item appears                                                                                                                                       |
| Log           | Manual compact started/completed; no queue drain started                                                                                                                                                                  |
| Network/SSE   | A compact model request appears; no queue-consumption model request appears                                                                                                                                               |
| Files         | The session snapshot has a compact summary or marker; the queue snapshot is unchanged                                                                                                                                     |
| Artifact      | Compact started/success timeline screenshots and a queue-retention screenshot; pass determination follows the compact marker test id and queue item ids                                                                   |

### MVP-10 After Auto Compact Succeeds, the PendingAction Continues

Catalog: G01, G10

| Layer         | Assertion                                                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | When an ordinary send triggers the system to judge auto compact necessary, the auto compact timeline shows first; after compact succeeds, the user message continues to display and generation begins |
| Runtime/Store | After `compacting(origin=auto)` it recovers to the pendingAction's `running`; the pendingAction is neither lost nor duplicated                                                                        |
| Protocol      | Compact-related requests happen first; only after success does the pendingAction's corresponding `session/send` or `session/goal` happen                                                              |
| Log           | auto compact attempt 1 success; continue pendingAction                                                                                                                                                |
| Network/SSE   | The compact SSE ends first; then the pendingAction model request begins                                                                                                                               |
| Files         | In the snapshot, the compact marker precedes the pendingAction's corresponding user turn; there is no duplicate user turn                                                                             |
| Artifact      | Timeline order screenshots and protocol/network timelines; pass determination follows marker/message DOM order and the protocol/network timelines                                                     |

## Test capabilities to add

These are the minimal capabilities needed to run the MVP, not a complete automation platform.

| Capability              | Purpose                                                         | MVP requirement                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stable UI selectors     | WDIO does not guess elements by text, CSS class, or screenshots | Per [conversation-session-ui-testid-contract.md](./conversation-session-ui-testid-contract.md), complete test ids for queue, message, compact marker, fork, edit, toast, model selector, and more |
| Protocol capture        | Verify whether commands were sent and whether order is correct  | Every request/response is written to `protocol-frames.ndjson`                                                                                                                                     |
| Mock provider/SSE       | Make running, stop, compact, and auto compact controllable      | Support delayed tokens, failures, three compact retries, and successful recovery                                                                                                                  |
| Session snapshot export | Verify history, queue, goal, and model configuration            | JSON can be exported at key case stages                                                                                                                                                           |
| Log correlation         | Let UI, service, agent, and protocol join                       | All logs carry `caseId/runId/sessionId/inputId`                                                                                                                                                   |
| Artifact collector      | Reviewable after failure                                        | At test end, uniformly collect screenshots, recordings, logs, protocol frames, network frames, and snapshots; screenshots do not participate in automated determination                           |

## Execution order

1. First manually implement probes for MVP-01 through MVP-03, proving UI + protocol + log + snapshot can be collected completely.
2. Then wire in the queue, stop, edit, fork, and compact cases.
3. Finally wire in auto compact, because it needs the mock provider to support threshold triggering, retries, and timeline order.
4. After the MVP stabilizes, batch-map the remaining accepted cases in the case catalog to the same probe template.

## Todo156 Start follow-up fixes

Acceptance boundaries use the final decisions in [Todo156 SF-01 to SF-19](working-memory/provider-refactor/steps/todo-156-start-plan-followup-final-decisions.md). The `conversation-session-start-plan-independent` case pending manual review adds SF-01/02/08/10/13: under a paid connection, the Start ring, team dropdown selection, plan name, and the close/confirm/no-thanks of the parameterized secondary-screen first item, asserting that actual model requests and the main input box draft are unchanged. Other cache-state combinations are covered by `startPlanRecommendationFreshness`, `providerFamilyConnectionVisibility`, and status-card tests; desktop/mobile viewports and light/dark themes go through separate browser visual cases. This record is not a CI promotion or an E2E coverage claim for all SF.
