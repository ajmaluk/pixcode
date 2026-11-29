# V4 Guide Implementation Plan for the consumer boundary with Goal Queue

> This plan will be implemented by freezing the semantics and certification of products. The task list must be supplemented with testing and recoded during the implementation phase.

**Goal:** Restore the "guide" submission portal for V4 and break the guide and normal queue into two mechanically verifiable consumption paths: guide only injects the current wheel after the full tol result watch has fallen; Normal Que only session ready, and currently goal does not exist or target `complete` , is consumed automatically. verifier fail-open Consider it passed, manually terminated verifier is not considered passed.

**Architecture:** CLI/runtime ♪ Continue to have the only `CommandInbox` With review program facts. Guide is the current turn of the line and normal queue is the future of the future; Both share the input identities and FIFO Admission, but not shared. desktop `continuous` With Mobile `replayable` Change only delivery/restoration and not consumption guard.

**Tech Stack:** TypeScript, PixCode V4 protocol, CLI core/runtime, bootstrap projection, React 19, Vitest, WDIO controlled-stream E2E.

## Feature Summary

| Field                 | Value                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Restore V4 mode submission; Normal queue delay to goal verife pass (inclusive) fail-open) and complete the target updated consumption |
| User-visible surfaces | Settings' "Guidance" preferences, V4 Composer, queued list, Goal status panel                                                         |
| Existing docs         | `docs/chat/interaction-behavior.md`, conversation protocol/state space, case catalog, E2E matrices, V4 protocol spec                  |
| Existing code owners  | `packages/ui/src/v4`, CLI core runtime steering/turn loop, bootstrap V4 bridge, contracts projection                                  |
| Out of scope          | Cross Global FIFO, relay/main Queue, CLI restart Autoreplay, expand attachment scope, redesign Stop/Send Now                          |

## Clarification Log

| Round | Question                                                                                                              | User answer                                                                                                                                        | Boundary fixed                                                                                                                                                                                       | Follow-up needed |
| ----- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1     | fail-open Whether this is equivalent to a manual termination of the verifier; Whether normal queue must wait for pass | fail-open Is the verifier himself passing through after an anomaly; (a) Manual termination is not passing; Other recommended semantic confirmation | fail-open Come on. `passed=true`, cancel/abort Come on. paused/cancelled                                                                                                                             | no               |
| 2     | There are no Tool-Trains Guides, multiple Guides, Stop/paused/budget-limited, mix kind how                            | All recommended options accepted                                                                                                                   | No tool retreat; Up to one guide per batch; Noncomplete goal continues to block all normal queue kind                                                                                                | no               |
| 3     | Parallel tool call, tool file, guide, oligibility fallback, desktop/mobile Shared product terminal                    | All recommended options accepted                                                                                                                   | I'm not sure I'm going to be able to do that. I'm not sure if I'm going to be able to do this. It's not like I'm going to have to go to school, but I'm going to go to school. Shared CLI The facts. | no               |
| 4     | Paragraph Whether to use model/provider limits                                                                        | Not required; This is the general use of runtime model-step continuation                                                                           | Model/provider removed from eligibility; The previous provider part of "Holding Eligibility" was covered by this round decision                                                                      | no               |

## Boundary Decisions

| Boundary               | Decision                                                                                                                 | Includes                                                                     | Excludes / prunes                                     | Source                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------- |
| Guide trigger          | Only once all of the mobile step reports have been submitted, consume a maximum of one paragraph                         | single, parallel tool, successful/failed                                     | text-only Completion, single sibling pre-completed    | user + protocol                              |
| Guide no-tool fallback | Current turn close without a toolbatch, original frame indent for normal Que                                             | Keep original, attachment, client, IDs, admission order                      | Abandon, build a new intent, wait forever after final | user                                         |
| Guide eligibility      | Model/provider is irrelevant; Queue when not applicable                                                                  | Any model/provider, no attachment, no existing Que, no eligible running turn | Expansion of capacity in the current cycle            | current user decision + runtime architecture |
| Ordinary queue trigger | Auto-up only after session ready; ♪ When you're in target ♪ `target.status=complete`                                     | Text, Goal Command, Compact Common FIFO gate                                 | Tol result direct border                              | user                                         |
| Fail-open              | Verifier infrastructure/output/tool misuse unusual return `passed=true`, and then complete target, equal to visible pass | fail-open Record, target complete, normal                                    | Special Drain Branch around target update             | user + code                                  |
| Manual verifier stop   | cancelled/aborted, targetpaused, queue reserved and `autoDrain=false`                                                    | Stop and the existing semantics of independent pause                         | Consider fail-open or pass                            | user                                         |
| Explicit send-now      | Retain the existing explicit exception                                                                                   | reservation, Stop barrier, selected item promotion                           | Normal auto-drain Goal gate bound                     | user + existing protocol                     |
| Transport              | desktop/mobile ♪ Condense to the same CLI facts                                                                          | desktop-continuous, web-remote-replayable live/cold Equivalent               | relay/main New business status, double queue          | architecture docs                            |

## Domain Scope

| Domain                       | Include?            | Why it can change behavior                                                                                                                      | Primary sources                        |
| ---------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| conversation/session runtime | yes                 | Guide Injection and queue process changes the turn border                                                                                       | CLI core turn loop/steering            |
| goal/target                  | yes                 | Quue Gate dependent target terminal status                                                                                                      | target verifier + bootstrap bridge     |
| V4 command/projection        | yes                 | %1%1%2%1%2%1%1%1%1%2%1%1%1%1%2%1%1%1%1%1%1%1%2%1%2%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1%1% live/cold Consistent. | contracts + bootstrap projection       |
| UI/composer                  | yes                 | Current V4 `mode=guide` Disable buttons and Enter                                                                                               | `ConversationComposer` / `SessionPane` |
| tool lifecycle               | yes                 | The only thing that guides is complete.                                                                                                         | runtime tool execution                 |
| remote/replay                | yes, representative | Prove the same. CLI Actually, continuous/replayable Forkless.                                                                                   | architecture + bootstrap tests         |
| relay/main process           | no                  | It's just a rumor, not a possession. queue/goal/stream Business status                                                                          | remote architecture                    |
| workspace identity           | no new behavior     | This function is isolated by session, no new workspace key                                                                                      | architecture constraints               |
| model/provider eligibility   | pruned invariant    | Runtime in model-step Additional unified border user history, not dependent on original product                                                 | current user decision + core runtime   |

## High-Risk Cross-Products

| Cross-product                              | Candidate risk                                                                | Initial handling                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| guide × single/parallel/failed tool result | sibling injection before completion, or failure result never trigger          | Enumeration of single, parallel, failed result                                       |
| guide × text-only/Stop                     | Guide permanently suspended or lost                                           | accepted fallback-to-queue case                                                      |
| queue kind × goal target status            | I'm just gonna have to get out of here. goal/compact Overstepping consumption | Counted FIFO A common gate                                                           |
| verifier result × target update            | competition marker versus target complete                                     | visible pass, fail-open Three representatives.                                       |
| guide × active goal phase                  | Stop target, or verifeer should be treated as a pointer turn                  | output/continuation Can guide; verifier busy fallback queue                          |
| delivery × client profile                  | Desktop produces a different product from a mobile phone                      | Business case not fully organized; Use it. live/cold Projection Proof of Equivalence |

## Concept Map

| Concept                       | Why it matters                                                                            | Source                |
| ----------------------------- | ----------------------------------------------------------------------------------------- | --------------------- |
| `ConversationInputIntent`     | queue/guide (a) Shared input identity; Fallback cannot change ID or order                 | V4 protocol spec      |
| `delivery.admitted`           | Inline definition or figure queue                                                         | V4 protocol spec      |
| `CommandInbox`                | desktop/mobile The only thing that's gonna happen to you is the busy input FIFO authority | protocol declaration  |
| tool result batch             | Guide can enter the current turn only submission boundary                                 | CLI runtime           |
| session ready                 | normal level level                                                                        | conversation behavior |
| `target.status`               | Second level of the total plan                                                            | target contracts      |
| `autoDrain`                   | Normal queue armed                                                                        | queue projection      |
| explicit send-now reservation | The user actively bypasses the waiting visible path for automatic consumption             | protocol declaration  |

## State Owners

| State / fact                     | Authority                                    | Mirrors / caches                                   | Evidence                         |
| -------------------------------- | -------------------------------------------- | -------------------------------------------------- | -------------------------------- |
| queue/guide intent, admissionSeq | CLI CommandInbox/session input ledger        | V4 QueueState, renderer projection                 | command ACK + live/cold snapshot |
| tool batch completion            | CLI core runtime                             | tool rows/timeline                                 | ordered runtime facts            |
| target status                    | CLI target store                             | V4 goal projection, task meta compatibility mirror | target changed event + snapshot  |
| session ready/active controller  | CLI/bootstrap runtime                        | V4 control projection                              | controller lifecycle + snapshot  |
| followup preference              | App setting, open session sync to CLI config | V4 config projection                               | setting + command ACK            |

## Delivery State And Event Order

GUI shares an admission with queue, but immediately after the admission:

```text
sendText while running
  -> CLI admission: stable sourceCommandId + queueItemId + admissionSeq
  -> delivery decision
       |
       +-- guide eligible
       |     -> wait for next complete tool result batch
       |     -> commit every sibling ToolCallResult
       |     -> drain exactly one guide inline
       |     -> persist guided user fact
       |     -> next provider request of the same product turn
       |
       |     no usable tool batch before turn terminal
       |     -> reclassify the same intent to queue
       |
       +-- queue / guide ineligible
             -> ordinary queue
             -> wait for session ready
             -> target absent OR target.status=complete ?
                    no  -> keep FIFO unchanged
                    yes -> promote one head item by original kind
```

The order of submission of Goal verification must be carried forward in a single direction:

```text
explicit verifier pass ─┐
                        ├-> verification passed=true
verifier fail-open ─────┘        -> target.status=complete
                                      -> session ready
                                      -> ordinary queue may drain

manual verifier Stop/abort
  -> verification cancelled/failed
  -> target.status=paused
  -> queue retained, autoDrain=false
  -> no automatic drain
```

## Dimensions

| Dimension          | Values / equivalence classes                           | Source                          | Include?       | Reason                           |
| ------------------ | ------------------------------------------------------ | ------------------------------- | -------------- | -------------------------------- |
| delivery           | queue, guide, guide→queue fallback                     | product setting/protocol        | yes            | Core change                      |
| tool batch         | none, single, parallel, failed-result                  | runtime                         | yes            | guide boundary                   |
| guide count        | one,2+                                                 | user decision                   | yes            | Each batch, FIFO                 |
| goal status        | none, active, paused, budget_limited, complete         | target contracts                | yes            | ordinary queue gate              |
| verifier terminal  | explicit pass, fail-open, fail/continue, manual cancel | verifier runtime                | yes            | pass/cancel Distinction          |
| queue kind         | sendText, sendGoalCommand, compact, mixed              | CommandInbox                    | yes            | gate cannot only overwrite text  |
| queue action       | auto drain, resume, send-now                           | protocol                        | yes            | send-now It's a clear exception. |
| client profile     | desktop-continuous, web-remote-replayable              | remote architecture             | representative | Do not copy business flute Calcq |
| provider/tool name | eligible provider; readonly representative tool        | current eligibility/tool matrix | representative | No expansion of product support  |

## Candidate Combinations

| Candidate ID | State                                            | Event                                 | Target/surface            | Expected guard/effect                                                 | Initial status | Notes                                                    |
| ------------ | ------------------------------------------------ | ------------------------------------- | ------------------------- | --------------------------------------------------------------------- | -------------- | -------------------------------------------------------- |
| GDQ-01       | running + followupMode=guide + eligible          | Composer submit/Enter                 | V4 UI/command             | buttons and Enter can be submitted; accepted until emptied            | bug-candidate  | The current V4 Composer uses the idea as capable         |
| GDQ-02       | eligible guide waits + single tool               | tool result committed                 | current turn              | After reporting, send another line of terms and send the next request | accepted       | Core order represents                                    |
| GDQ-03       | eligible guide waits + parallel tools            | last sibling result committed         | current turn              | All sibling result first set the facts, then up to one figure         | accepted       | Do not press single tool ahead                           |
| GDQ-04       | 2+ guide intents + repeated batches              | each batch completes                  | CommandInbox/current turn | One in each batch, press admission FIFO                               | accepted       | ♪ Not once ♪                                             |
| GDQ-05       | guide admitted + text-only terminal              | turn completes without tool           | queue                     | Same indent fallback queue                                            | accepted       | Reservations IDs/order                                   |
| GDQ-06       | guide requested but ineligible                   | admission/runtime reject              | queue                     | Same incent fallback queue + reason                                   | accepted       | provider/attachment/existing queue/Stop/compact/verifier |
| GDQ-07       | active goal output/continuation + eligible guide | guide submitted, tool batch completes | goal current turn         | inline guide; Oh, no. Stop/pause ♪ taget, wait for verifier pass ♪    | accepted       | verifier request not itself                              |
| GQD-01       | queue>0 + target active/paused/budget_limited    | session becomes otherwise ready       | queue                     | All kind reserved, do not start provider/goal/compact                 | bug-candidate  | Currently ready dry target date                          |
| GQD-02       | queue>0 + explicit verifier pass                 | target becomes complete               | queue                     | Now, press after you're ready FIFO Autoup                             | accepted       | Marker alone is not enough                               |
| GQD-03       | queue>0 + verifier fail-open                     | target becomes complete               | queue                     | Same final as visible pass, same as dry                               | accepted       | No additional special bypass                             |
| GQD-04       | queue>0 + manual verifier cancel                 | target becomes paused                 | queue                     | queue held; Do not automatically draw                                 | accepted       | It's not the same thing, cancel. fail-open               |
| GQD-05       | mixed text/goal/compact queue + active goal      | target complete                       | queue                     | Three kinds of kind share date, then maintain order and semantics     | accepted       | Compact does not generate user row                       |
| GQD-06       | queue>0 + no target                              | session ready                         | queue                     | Press what you already have. ready/autoDrain Regular consumption      | accepted       | No Goal Return                                           |
| GQD-07       | noncomplete target + queued item                 | explicit send-now                     | selected item             | reservation + Stop barrier + promote                                  | accepted       | Clear exception, no. auto-drain                          |
| GQD-08       | queue>0 + autoDrain=false + noncomplete target   | user resumes queue                    | queue                     | Setup Only autoDrain=true; Still waiting for target complete          | accepted       | "Continue" is not visible send-now                       |

## Pruning Decisions

| Decision ID | Pruned combinations                                   | Guard/invariant                 | Product reason                                                                | Representative coverage                                  |
| ----------- | ----------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| P-01        | Each specific tool name                               | guideAfterCompletedToolBatch    | Consumer boundaries depend only on the bat and not on tool operations.        | readonly success + failed result + parallel batch        |
| P-02        | desktop/mobile x All Business State                   | trustedDeliveryBoundary         | Shared CLI Facts, transmission restore dimension independence                 | desktop E2E + bootstrap live/cold equivalence            |
| P-03        | active/paused/budget_limited Separate x each Que kind | incompleteGoalBlocksQueueDrain  | Both. `status !== complete` Same Guard                                        | mixed FIFO + status reducer/unit representatives         |
| P-04        | fail-open Every bottom anomaly.                       | verifierFailOpenCompletesTarget | Misuse sharing of formats/networks/tools `passed=true` contract               | A deterministic type fail-open E2E + contract unit cases |
| P-05        | Each model/provider x guide                           | guideIsModelAgnostic            | Runtime, don't change it. in-flight request; Unified in model-step Add Border | Not GLM Bootstrap returns                                |
| P-06        | relay/main queue state                                | cliOwnsConversationProjection   | We can't go down in business. relay/main                                      | architecture/static review                               |
| P-07        | scope extension to attachment                         | guideModeEligibilityGuard       | No extension of attachment seter capacity for current cycle                   | attachment fallback case                                 |

## Questions For User

| Question ID | Candidate(s) | Need to decide                                        | Options                                               | Impact   |
| ----------- | ------------ | ----------------------------------------------------- | ----------------------------------------------------- | -------- |
| Q-01        | GDQ-05       | Whether to discard/wait/return when no tool           | Decided: return normal queue                          | resolved |
| Q-02        | GDQ-03/04    | parallel/multiple Size of consumption of guide        | Decided: Full watch, one in each batch                | resolved |
| Q-03        | GQD-03/04    | fail-open Whether it is the same as the manual cancel | Decision: Price differential; Just... fail-open Pass. | resolved |

## Accepted Cases

| Case ID | Setup                                                                | Action                                                | Assertions                                                                | Evidence layers                | E2E status       |
| ------- | -------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------ | ---------------- |
| GDQ-01  | eligible running V4 session, setting=guide                           | button/Enter send                                     | command accepted; composer clears after ACK; guide fact appears           | UI + command                   | missing          |
| GDQ-02  | provider step returns one readonly tool call, guide already admitted | commit tool result                                    | `ToolCallResult < TurnSteerDrained < next provider request`               | runtime + protocol + network   | missing          |
| GDQ-03  | provider step returns parallel tool calls                            | complete siblings in varied order                     | every sibling result precedes one drain; No subside frame dry             | runtime + protocol             | missing          |
| GDQ-04  | two guide intents and two tool batches                               | complete both batches                                 | exactly one per batch; source IDs and FIFO preserved                      | runtime + projection           | missing          |
| GDQ-05  | guide admitted, provider returns text-only terminal                  | finish turn                                           | delivery changes to queue in place; later obeys ordinary queue gate       | runtime + live/cold projection | missing          |
| GDQ-06  | attachment/existing queue/verifier busy representative               | submit guide preference                               | accepted as ordinary queue with fallback reason; payload preserved        | command + projection           | partial          |
| GDQ-07  | active goal continuation uses tool                                   | submit guide and complete batch                       | guided row in same turn; target remains active; no Stop                   | UI + runtime + network         | missing          |
| GQD-01  | active target + mixed FIFO queue                                     | current active work settles without target completion | no queue promotion/provider request                                       | runtime + projection + network | missing          |
| GQD-02  | same setup                                                           | verifier explicitly passes                            | target complete precedes FIFO promotion                                   | runtime + protocol + UI        | missing          |
| GQD-03  | same setup + deterministic verifier malformed result                 | trigger fail-open                                     | passed=true; target complete; FIFO promotion                              | runtime + protocol + logs      | missing          |
| GQD-04  | verifier streaming + queue                                           | user Stop                                             | verifier cancelled; target paused; autoDrain=false; no promotion          | UI + runtime + network         | missing          |
| GQD-05  | queue order text→goal→compact                                        | target completes                                      | each item starts by original kind and original order                      | protocol + timeline + network  | missing          |
| GQD-06  | no target + normal queue                                             | session becomes ready                                 | existing FIFO auto-drain unchanged                                        | regression E2E                 | partial          |
| GQD-07  | active target + queued item                                          | click send-now                                        | target/current work stops; selected item starts once; others retain order | UI + runtime                   | covered adjacent |
| GQD-08  | paused queue + paused/active target                                  | click queue resume                                    | autoDrain becomes true but no promotion;♪ I'm not going to let you go ♪   | UI + runtime + projection      | missing          |

## Matrix Backfill

| File                                                                 | Change                                                                                                          |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `docs/conversation-session-case-catalog.md`                          | Expansion H08/H12 and M06a-g Records fail-open/cancel Full watch, each article, V4 control and no tool fallback |
| `docs/testing/conversation-session-e2e-coverage-matrix.md`           | Reduce the old "covered" figure to a real gap, split it. M06a-g; H08/H11/H12 Align New                          |
| `docs/testing/conversation-session-goal-specific-coverage-matrix.md` | G1-10/G1-13/G1-14 Increase pass/fail-open/cancel Restore gap with UI                                            |
| `docs/testing/conversation-session-tool-cross-product-matrix.md`     | Add value x tool-batch Representative Equivalent Class, Not All Tool                                            |
| `docs/conversation-protocol-declaration.md`                          | Add a new taskbatch, fallback education, incomplete goal queue gate                                             |
| `docs/conversation-product-state-space.md`                           | Increase delivery/toolBatch/verifier terminal dimensions and rules                                              |

## Implementation Tasks

### Task 1: Focused Tests First

**Files:**

- Modify: `packages/ui/test/*ConversationComposer*.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/*steer*.test.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/tests/v4-native-queue.test.ts`
- Modify: contracts/projection focused tests

- [ ] Add V4 guide Mode button, Enter, ACK The post-clearance test and confirmation of ongoing failure.
- [ ] Adds a full event sequence test for the last event sequence after the toolbatch.
- [ ] Add a multiple guide for each batch, text-only Fallback, ordinary Queue is not tested in the Tool bombary strip.
- [ ] Add active target text/goal/compact Quue reume armed only, explicit pass/fail-open drain, cancel no-drain Test.

### Task 2: Restore V4 Guide Composer

**Files:**

- Read first: `DESIGN.md`
- Modify: `packages/ui/src/v4/ConversationComposer.tsx`
- Verify: `packages/ui/src/v4/SessionPane.tsx`

- [ ] `inputRouting.mode=guide` Keep it normal. composer/button/Enter Could be submitted without adding the second input box.
- [ ] Reservations Plan-mode And, uh, held queue choice and ACK-before-clear Existing Guards.
- [ ] GUIDE Not applicable CLI returns the queue fallback of the inent, UI does not create the second queue.
- [ ] UI logs for any new uniform use `packages/ui/src/logger.ts`.

### Task 3: Split Inline Guide From Ordinary Queue Drain

**Files:**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/steering.ts`
- Modify: tool execution/model-step runtime methods

- [ ] Delete General round-trip For normal queué's inline dry capacity.
- [ ] Check the head of the unit, with a maximum of one clause, after the complete tool result watch has been lasting/submitted.
- [ ] Ensure that all of the parallel siblings are completed before it's done. Failed tool result with successful result using the same terminal baseary.
- [ ] text-only/Stop/terminal The previously undrained guiide location is reclassidy as ordinary queue.
- [ ] HF tool/steer Order logs only used `debug` The Chinese note explains why old consumption is premature.

### Task 4: Add Durable Guide Fallback Fact

**Files:**

- Modify: contracts turn-steer events/reducer/schema
- Modify: core persistence adapters
- Modify: bootstrap live/cold projection

- [ ] Add explicit priority delivery-changed/fallback fact, do not imply "repeated event" to vote in place.
- [ ] Event carrying `queueItemId/sourceCommandId/requested/admitted/reasonCode`, strict schema verification.
- [ ] update indent, retain admissionSeq, payload, attachments, clientId and FIFO Position.
- [ ] Live protection, cold hydration and session-input Idger constricted to the same result.

### Task 5: Gate Ordinary Queue On Target Completion

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/v4-bridge.ts`
- Reuse: target completion verification/fail-open contracts

- [ ] Will be Normal auto-promotion guard harvests to a single detectable tool: head queued + autoDrain + no active controller + session ready + (`target=null` or `target.status=complete`).
- [ ] All `sendText/sendGoalCommand/compact` It's all through the same Helper, forbidden. kind-specific bypass.
- [ ] The target update and the controller cleanup are reassessed to avoid pass finished without awakening the dry.
- [ ] fail-open No additional special strip; Reuse `passed=true -> target complete`.
- [ ] manual cancel/Stop Keep it sharp, quaue retained, autoDrain=false.
- [ ] `sendQueuedNow` Continues to retain the obvious exception for service + Stop barrier.

### Task 6: Runtime And E2E Proof

- [ ] controlled-stream: V4 Sets the real button/Enter after the frame.
- [ ] controlled-stream: single tool with parallel tool watch order.
- [ ] Goal queue: explicit fail continue pass.
- [ ] goal queue: deterministic fail-open Post target complete/drain.
- [ ] After the day, I'm going to have to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to go to the hospital, and I'm going to get the hospital, and I'm going to go and I'm going to the hospital, and I'll go and I'm going to go and I'm going to the hospital, and I'll and I'll go to the rest of the rest of the paused/no drain.
- [ ] mixed FIFO: text/goal/compact Execute in the original kind order after complete.
- [ ] desktop formal E2E (a) Interactivity of the certificate; bootstrap live/cold Test certificates that mobile capability does not change the business's end.
- [ ] Use runtime debug log/provider Capture certification; Use it. CDP Proves that Composer's disabled state has been restored and that static reading is avoided.

### Task 7: Required Verification And Commit

- [ ] Run Focused unit/integration tests.
- [ ] Run new/affected access E2E; Cannot run remote/mobile Item is presented with a description of the risks.
- [ ] Run `pnpm typecheck`.
- [ ] Run `pnpm lint`.
- [ ] `git diff --check`, the review contains only this functional document.
- [ ] Convergence Committee, for example `feat(conversation): restore guide and gate goal queue drain`.

## E2E Handoff Notes

- Provider fixture: controlled SSE It has to be stable. text-only"and I'm not sure if I'm going to be able to do this, but I'm going to do it again, and I'm going to do it again." fail-open.
- File-system fixture: Use readonly tool case-local Provisional documents; Do not depend on a real extranet or a user directory.
- Timing strategy: Image by Flickr user @un.org ACK And runtime fact and provider request marker is barrier; Do not use fixed sleep guess tool/verify terminal.
- Docker preset: If projector fixure needs to play integration, follow conversion E2E Docker preset; This round does not expand the real mobile network.
- Review risks: Parallel submission order, target complete and active contester cleanup competition, guideque live/cold Protection, existing choice/send-now Come back.
