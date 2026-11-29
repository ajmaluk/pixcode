# Conversation Product State Space

Goal: combine the conversation product's compact, fork, goal, message queue, query editing, and other features into an executable product state-space model. The model first enumerates the next steps a user may take in the GUI, then prunes with product rules, and finally outputs trace cases that can be manually reviewed and converted to E2E.

For the foundational concepts of the protocol declaration, see [Conversation Behavior Protocol Declaration](./conversation-protocol-declaration.md). This document first defines node types, input events, decisions, rules, invariants, and case review semantics; the visualization page is only one view of this protocol expanded.

## Why not an ordinary flowchart

The conversation GUI is not a single-line flow. At every moment the user may keep typing, trigger `/compact`, set a goal, fork a turn, edit a query, or click a historical turn, while the system simultaneously completes a run, completes compact, enters goal verification, or returns an asynchronous error.

Therefore the model's basic shape is:

```text
Product context × user action × target object × system stage -> guard -> effect -> next product context
```

Auxiliary conversation parameter commands are parent-scoped creation actions, not ordinary parent inputs:

```text
parent composer `/btw <text>`
  -> App command parser (text-only, CLI same-name wins)
  -> createSelectionSideSession(parent, firstInput=<text>)
  -> child registration + child startNow
  -> open child tab
  -> parent active turn/queue unchanged
```

This is not a pure mathematical Cartesian product. The Cartesian product only exposes candidate combinations; guard and effect are the product requirements themselves.

## First-version modeling scope

State dimensions. `compacting` and `goalVerifying` are no longer top-level phases; they are inside `running`
completion-blocking active work:

| Dimension         | Values                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| runPhase          | draft, prewarming, running, completed(success/interrupted), error                               |
| activeWork        | none, primaryTurn, foregroundSubagent, compact, goalVerifier, goalContinuation, turnSteer       |
| queue             | empty, text, goal, compact, mixed                                                               |
| queueAutoDrain    | true, false                                                                                     |
| queueAuthority    | cliCommandInbox (shared by desktop/mobile; other values are pruned as invalid)                  |
| followupDelivery  | queue, guide, guideFallbackQueue                                                                |
| deliveryProfile   | desktopContinuous, mobileReplayable                                                             |
| forkTarget        | completedSuccessFinalAssistant, middleAssistant, streamingPartial, failedPartial, nonAssistant  |
| compactMemory     | never, compactable, justCompacted, notNeeded                                                    |
| canCompactAgain   | true, false                                                                                     |
| goal              | none, active, paused, budgetLimited, complete                                                   |
| verifierTerminal  | none, explicitPass, failOpenPass, failedContinue, manualCancel                                  |
| selectedTurn      | latest, old                                                                                     |
| toolShape         | none, singleReadonlyTool, parallelTools, activeTool, completedTool, failedTool, interactionTool |
| toolResultBatch   | none, pending, committed                                                                        |
| modelConfig       | native, customProvider, sameModelDifferentProvider                                              |
| modelMarkerSource | adjacentTurnSwitch, explicitSourceLessBoundary, none                                            |
| collaborationMode | build, edit, plan, yolo                                                                         |

User actions:

| Action        | Target                                     |
| ------------- | ------------------------------------------ |
| sendText      | The current input box                      |
| slashCompact  | Typing `/compact` in the current input box |
| setGoal       | The goal control or prompt                 |
| compact       | The compact button/command                 |
| fork          | latest turn、old turn                      |
| editQuery     | latest turn, old turn                      |
| sendQueuedNow | queue item                                 |

System events:

| Event              | Applicable stage                        |
| ------------------ | --------------------------------------- |
| assistantComplete  | running                                 |
| compactComplete    | activeWork=compact                      |
| compactNoop        | activeWork=compact                      |
| goalVerifyPass     | activeWork=goalVerifier                 |
| goalVerifyFail     | activeWork=goalVerifier                 |
| goalVerifyFailOpen | activeWork=goalVerifier                 |
| goalVerifyCancel   | activeWork=goalVerifier                 |
| toolBatchComplete  | activeWork=primaryTurn/goalContinuation |

## First batch of product rules

These rules come from current product expectations. In the model they are not comments but executable guards.

| Scenario                                                              | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| running + sendText                                                    | Enter the message queue                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| running + `/compact`                                                  | Enter the CLI FIFO with compact maintenance intent, without interrupting the current active work                                                                                                                                                                                                                                                                                                                                                        |
| running + setGoal                                                     | Enter the message queue                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| running + fork completedSuccessFinalAssistant                         | allow, conversation-only fork; the parent keeps running and the shared workspace is not rewound                                                                                                                                                                                                                                                                                                                                                         |
| running + fork middle/streaming/failed/nonAssistant                   | reject, the target is not a stable logical turn boundary                                                                                                                                                                                                                                                                                                                                                                                                |
| running + edit latest query                                           | allow, first stop the current active work, then rerun from the last turn's query                                                                                                                                                                                                                                                                                                                                                                        |
| running + edit old query                                              | reject, only the last real user query edit is allowed                                                                                                                                                                                                                                                                                                                                                                                                   |
| completed + fork                                                      | allow                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| completed + compact                                                   | allow, enter compacting                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| completed + compact after fork                                        | allow                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| activeWork=goalVerifier + compact                                     | enqueue; execute in FIFO order only after the whole goal completion chain ends                                                                                                                                                                                                                                                                                                                                                                          |
| activeWork=goalVerifier + fork stable                                 | allow, earlier stable history may be forked; the verifier is not copied                                                                                                                                                                                                                                                                                                                                                                                 |
| activeWork=compact + compact                                          | reject, already compacting                                                                                                                                                                                                                                                                                                                                                                                                                              |
| activeWork=compact + sendText/setGoal                                 | enqueue into the CLI FIFO, without interrupting compact                                                                                                                                                                                                                                                                                                                                                                                                 |
| activeWork=compact + fork                                             | reject, compact operation lock                                                                                                                                                                                                                                                                                                                                                                                                                          |
| justCompacted + compact + canCompactAgain                             | allow, enter compacting                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| justCompacted + compact + !canCompactAgain                            | reject, prompt that it just compacted and compaction is not needed                                                                                                                                                                                                                                                                                                                                                                                      |
| completedTool + compact                                               | allow, tool history participates in the compaction context as an ordinary completed assistant turn                                                                                                                                                                                                                                                                                                                                                      |
| completedTool + fork                                                  | allow, the fork point should include the tool call blocks and tool result projection                                                                                                                                                                                                                                                                                                                                                                    |
| completedTool + setGoal                                               | allow, a goal update does not rewrite existing tool history                                                                                                                                                                                                                                                                                                                                                                                             |
| activeTool + sendText/setGoal                                         | enqueue, the current tool call belongs to the original active turn                                                                                                                                                                                                                                                                                                                                                                                      |
| sameModelDifferentProvider + session switch                           | allow, restore provider + model identity by session and do not echo back by model name alone                                                                                                                                                                                                                                                                                                                                                            |
| running + apiRetry                                                    | Consume `control.apiRetry` only at the bottom of the current live turn; `attempt<=2` counts as ordinary loading, and only `attempt>=3` shows the retry count replacing loading; effective progress/terminal states clear it, and CLI cold start does not restore it                                                                                                                                                                                     |
| modelMarkerSource=explicitSourceLessBoundary                          | An explicit `∅→X` generates a source-less `modelChange`; a fresh child persists that boundary, while an ordinary Main first turn and old children do not generate it                                                                                                                                                                                                                                                                                    |
| desktop/mobile busy + accepted input                                  | Enter the same FIFO in CLI serial admission order; there is no dual-queue race                                                                                                                                                                                                                                                                                                                                                                          |
| guide ineligible/attachment/compact/verifier                          | Keep the complete Submission (including ModelSelection) and fall back to the CLI queue; compact does not enter a guided row; model/provider do not participate in eligibility                                                                                                                                                                                                                                                                           |
| guide + ordinary queue nonempty                                       | The guide enters the current active turn; the ordinary queue keeps future-turn FIFO and does not constitute a guide eligibility guard                                                                                                                                                                                                                                                                                                                   |
| guide + toolResultBatch=committed                                     | All sibling tool results land as facts first, then all waiting guides are consumed inline at once in FIFO order; the same product turn continues, and Session Selection and the next model step's Active Model switch to the last Submission's Selection                                                                                                                                                                                                |
| accepted guide + current visual work segment                          | Close the previous segment and open a new segment in the same product turn with a guided user entity; adjacent guides consumed together share one segment; each segment's duration and folding are independent                                                                                                                                                                                                                                          |
| guide + parallelTools + toolResultBatch=pending                       | Do not consume; a single sibling finishing first cannot constitute a guide boundary                                                                                                                                                                                                                                                                                                                                                                     |
| guide + turn terminal + toolResultBatch=none                          | The same intent falls back to the queue in place; IDs, payload, and admission order are kept                                                                                                                                                                                                                                                                                                                                                            |
| ordinary queue + session ready + goal=none/complete + autoDrain       | Promote one queue head in FIFO order and execute it by its original text/goal/compact kind                                                                                                                                                                                                                                                                                                                                                              |
| ordinary queue + goal=active/paused/budgetLimited                     | Keep the complete FIFO; neither a verification marker nor an assistant terminal may consume early                                                                                                                                                                                                                                                                                                                                                       |
| verifierTerminal=explicitPass/failOpenPass                            | First target→complete, then re-evaluate the ordinary queue guard                                                                                                                                                                                                                                                                                                                                                                                        |
| verifierTerminal=manualCancel                                         | target→paused, autoDrain=false; the queue is not consumed automatically                                                                                                                                                                                                                                                                                                                                                                                 |
| activeWork=goalVerifier + stop                                        | Cancel the same goal execution by the `foregroundExecutionId` carried in the projection; a verifier→continuation stage switch does not change the execution identity; when it has already switched to an unrelated new execution it is a noop                                                                                                                                                                                                           |
| CLI restart + admitted nonterminal input                              | Explicitly discarded; `queue/guide` settle silently, and only `startNow`/`unknown` that never entered the transcript prompt for confirmed resend; no automatic replay                                                                                                                                                                                                                                                                                   |
| `sendText`/`editUserQuery` accepted input ACK + projection silent     | After the grace period, single-flight resync the current owned subscription; close out once the authoritative queue/user row arrives; even when an edit has committed a branch cut, do not fabricate UI facts, restore the old branch, or resend automatically                                                                                                                                                                                          |
| edit/retry preflight passed + branch cut committed + Registry changed | Core does not re-run mutable catalog admission; when model creation fails, along the ordinary turn lifecycle first land the replacement `TurnStarted`/user row, then land `TurnError(model_creation)`; a persistence failure still reports the original creation error, Stop is `completed(cancelled)`, hook interception is handled as an ordinary turn; guide falls back to queue; workspace rewind may be kept, but the replacement must not be lost |
| `/compact` + Registry changed                                         | Do not publish `TurnStarted` and do not land a `/compact` user row; directly publish `TurnError(model_creation)`                                                                                                                                                                                                                                                                                                                                        |
| sendQueuedNow                                                         | reserve -> stop barrier -> promote; remove only on success, keep in place on failure                                                                                                                                                                                                                                                                                                                                                                    |
| collaborationMode=plan + goal command                                 | UI admission reject; toast; keep the composer's original text; do not create a session or send a command                                                                                                                                                                                                                                                                                                                                                |

The transport dimension is not a free variable of product guards. The host injects a profile trustworthily by attachment and routes by connection-owned
subscription:

```text
desktop attachment / continuous ── sub-a ──┐
                                            ├─> same terminal projection
mobile attachment  / replayable ── sub-b ──┘

slow/gapped sub-b -> resync sub-b only -> sub-a unchanged
```

The final invariant is: every submitted input must land in exactly one of `queue / guided row / transcript /
explicit rejected|failed|discarded`, and retain its original `sourceCommandId` along the whole pipeline.

The state hierarchy of guide and ordinary queue cannot be collapsed into one generic round-trip drain:

```text
Guide inline path
  admitted -> wait complete tool batch -> drain waiting guides (turn-steering.md "Drain boundary") -> same product turn
       \-> no batch before terminal -> same intent becomes ordinary queue

Ordinary queue path
  queued -> autoDrain -> session ready -> target absent/complete -> future turn
                                      \-> target noncomplete -> stay queued
```

`deliveryProfile` affects only how facts reach the client. Desktop continuous and mobile replayable no longer form a business full permutation with
`followupDelivery × toolResultBatch × goal`; live/cold equivalence tests of the same CLI terminal projection
represent that dimension.

Model/provider do not participate in guide eligibility, and no model-name allowlist or provider cross product is built. ModelSelection belongs to the
Submission: after a guide is accepted, the runtime appends user history at the model-step boundary, updates Session Selection, and for the
next ordinary provider request creates the corresponding Model; requests already sent before acceptance keep their original Model.

Combinations not covered by rules must enter `undefined`, for a human to judge whether they are a new requirement, an invalid state, an ignorable path, or a bug.

## Review output

Each leaf case contains at least:

- The initial context.
- The user action or system event.
- The guard hit.
- Effect: allow, reject, enqueue, system-transition, undefined.
- The next context.
- Suggested E2E assertions.

Manual review states:

| State     | Meaning                                                     |
| --------- | ----------------------------------------------------------- |
| accepted  | The product expectation is correct and can become a test    |
| undefined | Product definition needs to be added                        |
| invalid   | This combination should be pruned from product entry points |
| ignored   | The combination exists but is not covered for now           |
| bug       | The current implementation does not match the expectation   |

## Vite visualization

Run:

```sh
pnpm --filter @pixcode/formal-proof dev
```

Open:

```text
http://127.0.0.1:4176/
```

The page uses a large-canvas-first layout: a fixed left panel carries parameter enumeration, semantic statistics, and rule hits; all remaining space on the right is used for the state-space graph and its toolbar. Node details occupy no separate column; clicking a node shows them as an overlay on the canvas, avoiding compression of the graph's visible area.

The visualization no longer uses an ordinary mind map, but a layered state-space DAG:

- Horizontally it expands as `State -> Action -> Guard -> Effect -> Case/Next State`, and the next enumeration round continues appending the same semantic columns to the right.
- `State`, `Guard`, and `Effect` nodes merge by equivalent semantics, and the `×N` on a node means N traces hit the same semantic node.
- User actions and system events both appear in the `Action` layer, and system events use the same protocol entry point, avoiding hiding asynchronous long tasks in comments.
- The `Guard` layer embodies product-rule pruning, the `Effect` layer embodies side effects or state transitions, and the `Case` layer keeps leaves needing manual review or convertible to E2E.
- `Reject`, `Undefined`, `Queue`, `Allow`, and `System` can still be filtered by rule and result, highlighting protocol paths rather than layout branches.
