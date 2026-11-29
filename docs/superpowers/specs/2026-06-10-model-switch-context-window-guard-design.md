# Model Switch Context Window Guard Design

## Feature/change summary

V4 Composer Current Direct Execution `switchModelConfig`, the model of lgacy toolbar was not restored to switch to the context guard. Product syntax already exists: When the context exceeds the target model is already used for input side budgets, it cannot be switched directly, and the current model must be compressed and then confirmed as admissible before switching.

Resume this time to also adjust the old semantic: run the task no longer rejects the board. Confirm button shows " Stop and Compress" by CLI Atoms stop the current foreground work, freeze but keep the queue and let this guard compact run ahead of the queue. Normal `/compact` Keep it as it is. FIFO Not affected by this special case.

Current V4 failure to perform the above-mentioned act `bug-candidate`; This paper is a source of pre-fact and does not mean that the code has been completed.

## Clarification log

| Date       | Problem                                                                                         | User award                       | Fixed borders                                                                                                                               |
| ---------- | ----------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-15 | Was the target window insufficient and the task running, refused to switch or waited/take over? | Provide "stop and compress"      | Stop the current foreground work after confirmation by the user without a hidden UI intent waiting for the natural end of the current wheel |
| 2026-07-15 | Que block stop?                                                                                 | Do not stop, click and compress. | Quard compact crosses an existing Que; Que content and relative order do not be deleted, modified                                           |
| 2026-07-15 | Should change normal `/compact`?                                                                | Yes                              | Only the model toggle guard is used in the semantics of robbery; A08/B13 Normal `/compact` FIFO Semantic Reservations                       |
| 2026-07-15 | How will queue recover after success?                                                           | Restore pre-operational status   | I see. `autoDrain=true` The model continues to be consumed when it stabilizes; Turns out it's been taken, then continues it.                |
| 2026-07-15 | What about failure or still overwindows?                                                        | Keep it safe and quiet.          | (a) No cutting of the model; Stopped turn does not recover; Que keep and keep help                                                          |
| 2026-07-15 | What about the autumn compact?                                                                  | Do not repeat compression        | review after having final effect                                                                                                            |

## Goals

- Intercept only the model selection for which an active session is available; The default model selection is unchanged for drazt workspace.
- Let's judge before we really switch. `currentUsedTokens > targetEffectiveContextWindow`.
- (b) Show confirmation of bullet windows when target windows are insufficient; Empty idle recognition buttons are " Compressed " and run in " Immediately Stopped and Compressed ".
- Use of the current model for empty idleness immediately compact; Run the state atom immediately after stopping the current foreground work.
- Guard Compact queue/held choice block, but must keep queue content, sequence and submission-end information.
- Compresses the target model transition only after the target budget has been met.
- After the model switch is successful, only before the board `autoDrain=true` , and then return to queue consumption.
- Keepdisktop continuous and mobile web-remote Replayable shares CLI session/command Status machine.

## Non-goals

- Do not change normal `/compact` It's... FIFO: Running add a tail and hold a line while it is still on hold.
- Do not change the angent autocompact threshold or autocompact value.
- No add value for draft session.
- Do not delete, edit or reset already given itsem.
- Do not automatically restore already stopped ansistant turn, tool work or goal communication.
- Users are not allowed to compel to ignore the inadequacy of the target window to continue switching.
- Do not save guard, queue, compact or model toggle business status in play, desktop Main or remote Bridge.

## Domain scope and high-risk cross-products

| Domain                   | State owner                                                    | This is the responsibility.                                                                                           | High-risk intersections                                                                            |
| ------------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| V4 composer/model config | `packages/ui/src/v4/SessionPane.tsx` + CLI `switchModelConfig` | Parsing user targets, displaying confirmation, consumer authoritative projection, submission of final model switching | Late selection, review CAS, custom/native provider metadata                                        |
| Context usage/compact    | CLI session runtime + V4 projection                            | Performs a current model for the use of the current model, output marker and flash usage                              | compact ACK Not equal to completed, duplicated, failed/ canceled                                   |
| Stop/queue               | CLI command core                                               | Freeze auto-drain, stop working foreground work, keep queue, and make guard compact take over FIFO                    | Stop terminal late, help queue, new input in operation, goal pause                                 |
| Client delivery          | shared host/CLI session                                        | Disktop continuous and mobile capable to observe the same command facts                                               | Reconnection, change the other end of the model, `workspaceIdentity`/`remoteSessionId` Segregation |

## Concept map and current facts

- V4 Model portal: `packages/ui/src/v4/composer/V4ComposerToolbar.tsx` Now hand over the choice directly to `onSelectModel`.
- V4 model written: `packages/ui/src/v4/SessionPane.tsx` Current Passed `switchModelConfigWithRecovery` and review CAS Write session config.
- Usage authoritative field: `packages/shared/src/pixcode-protocol-v4/snapshot.ts` It's... `usage.contextWindow.usedTokens/maxTokens/autoCompactThresholdTokens`.
- Target model metadata: `ModelProviderModelConfig.contextWindow/maxOutputTokens`;`resolveModelProviderContextWindow()` ♪ For fallback and ♪ `[1m]`.
- Normal effect: `commandPayloadSchemas.compact` It's empty; CLI `goal-compact.ts` Yes. busy/held Add it down to FIFO.
- stop: CLI `session-flow.ts` First, use active goal, then abort the current controller; Yes, I do. B02-B04 semantics require queue to be preserved and closed auto-drain.
- projection: command ACK Just prove that admission, guard must wait for finality and follow-up ACK Consider it a condensed success.
- Old `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-switch-auto-compact.test.ts` Only historical evidence cannot be counted as the current V4 formal coverage.

## Budget rule

The target is validly entered into the budget in line with the following:

```text
outputReserve = positive(maxOutputTokens) ?? 64_000
effectiveReserve = min(outputReserve, contextWindow)
targetEffectiveContextWindow = max(0, contextWindow - effectiveReserve)
needsGuard = currentUsedTokens > targetEffectiveContextWindow
```

- native/custom/modelIdByKind It is important that the same target model is analyzed.
- `[1m]` Wait until the model continues to be reused. `resolveModelProviderContextWindow()`.
- Keep legacy when current usage or target metada is missing/ invalid fail-open It's not because of the old metadata card, it's a switch to the chain. The branch is covered by a single test, not extended. E2E Matrix.
- Usage Missing/ Invalid after effect fail-closed: do not switch when it cannot be proved that it can be accommodated.

## Product state and sequence

```text
desktop-continuous / web-remote-replayable renderer
                         |
                  select target model
                         |
             resolve target effective budget
                         |
             +-----------+-----------+
             | used <= budget        | used > budget
             v                       v
       switchModelConfig CAS    confirmation dialog
                                     |
                     +---------------+---------------+
                     | idle/completed                | running/stoppable
                     v                               v
              button: “Compress” button: “Stop and compress now”
                     |                               |
                     +---------------+---------------+
                                     |
                         guard compact command
                                     |
             CLI: snapshot previous autoDrain + set false
                                     |
             CLI: stop foreground work + wait active lock idle
                                     |
             CLI: start compact before every preserved queue item
                                     |
                  compact terminal projection + fresh usage
                                     |
                revalidate session / selection / revision
                         +-----------+-----------+
                         | fits                  | failed/stale/too large
                         v                       v
              switchModelConfig CAS       keep old model
                         |                 keep queue held
              restore autoDrain only
              when it was previously true
```

## Command/protocol design

Cannot send consecutively in renderer `stop` & Normal `compact`: Queue between two command auto-drain/Cross-command inserts a competition, and normal command will end with the current agreement.

Planned `packages/shared/src/pixcode-protocol-v4/index.ts` Add a separate guard command to the exported strict command schema (delivering naming suggestions) `preemptCompact`):

- Must carry `baseRevision`Yes. CLI Start rejecting old confirmation before developing stop.
- commandId is the border of the Qin; The same session already exists manual/guard Compact running or given back `compactOperationLock`.
- CLI In the same decision, in the order in which the original is read, `autoDrain` Settings `false` As used in the Stop Semantic Place goal/abort Foreground controller, wait idle, call the only `startManualCompact` Path.
- Input. FIFO; queue itsem remains as it is.
- Adding new input during run-up of the effect can still enter the queue and cannot interrupt the action.
- Compact Finality marker/usage Projection expression, no new relay/main Status.
- Ender only successful in effect, condition usage qualified, original session/Call when the selection is still valid `switchModelConfigWithRecovery`.
- New view after model switching successfully `setAutoDrain(true)`; Only Guard is true before it starts. Failed, usage unknown, not recovered while still over the window auto-drain.
- If you start a renderer and break up after a campaign, you can't be sure if you can't do it. CLI Maintain old models and help queue; Reconnection allows users to continue from authoritative projection and does not perform ghost model switching.

## UI behavior

- ♪ The window only ♪ `needsGuard=true` Time to show up.
- The empty title follows the term "modes need to be compressed before switching" and confirms the button as "compression".
- running/stoppable The current response will be suspended and the queue will be maintained; Confirms the button as " Stop and compress. "
- Cancels, Esc, masks are not stopped, does not compact, does not switch models.
- Guard is in progress to disable duplicate confirmation of the same action and displays the existing command lifecycle; No extra forgery of user message.
- The old target selection token is invalid while the user selects another model during the waiting period; Starts the compact can be completed, but the old target should not be late to overwrite the new selection.
- Continue to press the original session when user switches to another task CLI The fact is closed, but the model cannot be cut to a new task.
- dsktop, Web, Web, Web reuse the same components and i18n; Compliance `DESIGN.md` The current ConfirrDialog, semantics, compact dimensions, dual themes and responsive rules.

## Dimensions and pruning

| Dimension     | Equivalence classes                                                               | Processing                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Session phase | draft / completed / running / compacting                                          | draft pruned; completed, running accepted; Used auto Compact N14                                                                          |
| Queue         | empty / auto-drain queue / held queue                                             | (a) Three categories of reservations; Number `1/2/3+` Collapse from the " Content and relative order " non-variable, representing value 2 |
| Guard result  | cancel / compact success fits / success still too large / failed or usage unknown | cancel, fits, fail-closed It has to be proven.                                                                                            |
| Client        | desktop continuous / mobile replayable                                            | (a) The syntax of the product is the same, but the projection evidence is separated; Do not spread replay Gap logic to databasetop        |
| Provider      | native / custom / mapped runtime id / metadata unknown                            | A single test by a searcher; E2E Access controllable                                                                                      |
| Active work   | assistant output / tool or goal foreground / independent background work          | Stop foreground no variables; Background work does not extend the stop because of Ben Guard                                               |
| Workspace     | local / SSH-WSL-Docker identity                                                   | (b) Command-separated by session; Remote `workspaceIdentity + remoteSessionId` Focus validation, not full fork multiplier OS/provider     |

Pruning decisions:

- Normal `/compact` x Semantics: `pruned` By command entrance invariant, A08/B13 No change.
- Queue Quantico Cartesque: `pruned`, queue does not delete, does not reset, and the representative value overwrites.
- draft × guard:`pruned`, no active session usage.
- unknown metadata × E2E:`pruned` - To call unit test; Product maintenance fail-open.
- Every programr x desktop/mobile:`pruned`, metadata resolver and delirious documentation.
- Current V4 direct switching of small models: `bug-candidate`, after realization N05/N09-N14 Shut up.

## Accepted cases

| ID  | Setup                                                                             | Action                                                            | Assertions                                                                                                                          | Evidence                                                         |
| --- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| N05 | Completed, queue=0, used to exceed target budget                                  | Select the target and cancel/confirm                              | No change; Confirming old models; Fresh usage before switching                                                                      | dialog, compact request/marker, snapshot usage/config            |
| N09 | Running, queue=0, used overbudget                                                 | Click "Stop now and compress"                                     | foreground turn interrupted;# # Guard compact and then start #Successful post-trip model                                            | stop/compact timeline, provider request model, config projection |
| N10 | running, queue=2, autoDrain=true                                                  | Confirm                                                           | Que content/order unchanged; Compact before queue; Restore after Switch auto-drain, queue consumes with target models               | CLI queue projection, request order, model config                |
| N11 | completed/interrupted, queue=2, autoDrain=false                                   | Confirm                                                           | No, help queue. clear/keep; Commact immediately; queue keep help, model switching does not trigger consumption                      | inputRouting, queue IDs/order, compact/config projection         |
| N12 | Running or Completed, Compact failed/cancelled, usage unknown or still overbudget | Confirm                                                           | (a) No cutting of the model; Stopped turning not to recover; queue kept and helped; Give a clear hint                               | failed marker, usage/config, queue autoDrain                     |
| N13 | Guard confirmed, compact waiting/ running                                         | Same session select model, cut task, or another end update config | The old self-mining token should not be late to the error/task; New selection for latest config/revision Yes.                       | command/revision, session-scoped Program, end of two ends config |
| N14 | Auto Compact is already running and the context of the target model is inadequate | Select Model                                                      | Do not stop, do not send a second compact; Pending review and implementation of the most recent valid option after existing compact | single compact lifecycle, pending selection, config CAS          |

## Error handling

- Revisit status denied: no stop, no contact; Rejuvenation based on the latest snapshot.
- Operation lock: non-repetition; (a) If there is an auto compact, pending its final review; In the case of another manual compact, the same finality is used but does not forge success.
- Stop postcompact startup failed: old model unchanged, queue held and retained interrupted/failed Fact.
- Compact successfully but fresh usage is invalid or still overwind: old models are unchanged, queue help, toast indicates switch cancellation.
- Follow-up model switching failed: following existing model config error, queue not restored auto-drain.
- `setAutoDrain(true)` Recovery failure: the model has been changed to do not roll back; Que keep help and alert the user to continue manually.

## Test and E2E handoff plan

Document sequence must precede test code: update first `docs/conversation-session-case-catalog.md` and `docs/testing/conversation-session-e2e-coverage-matrix.md`, N05/N09-N14 Initial Mark as `planned`, no more legacy MG pending specs may be recorded as overlay.

Unit/integration:

- metadata resolver: native, custom,`modelIdByKind`,`[1m]`,`maxOutputTokens`,64k fallback, unknown fail-open.
- budget/guard: fits, cancel, completed compact, running preempt, failed/unknown/too-large fail-closed.
- (a) Common core: no side effects; queue Reservations/orders remain unchanged; goal pause + controller idle barrier; compact operation lock; Normal command FIFO Come back.
- UI: Press the button to display " Compress " or " Stop and Compress "; Late. selection/task/revision Old targets are not applied.
- Every: desktop continuous and mobile replayable CLI command/projection (b) Closure; Not just press. `workspacePath` Match.

E2E:

- Based on case-local Provider fixture constructs controlable small target subject window and postcompact usage, without relying on online models for luck.
- Prioritize formal coverage N05, N09, N10; N11-N14 First in. manual-review/pending, the evidence is stabilized and then promoted.
- desktop formal E2E Prove UI, provider request order and queue/config Projection; Mobile replayable for focus service/integration Case proves the fact of the same order, recovery of the breakline and isolation.
- No Path Passes running/queue"Almost" setup/action/assert; Each covered case must see the results of stop, compact, usage, switch and queue separately.

## Acceptance criteria

- Completed session selects a small model to confirm the compression and cancels the model without changing.
- The confirmation button for running session is "Stop now and compress" and after confirmation the current foreground work is stopped.
- Whether queue exists or is helped, guard compact immediately crosses the queue, but the content and order of the queue remain unchanged.
- Compact uses pre-toggle models; Fresh usage meets the budget before switching the target model.
- Only restores after success what was previously opened by the guard auto-drain; Help queue is not started without permission.
- Compact failed, usage unknown or still beyond window to keep old models and help queue.
- Normal `/compact` running/held FIFO There is no return.
- Disktop continuous is the same as mobile final observation stop/compact/model/queue No, it's not. relay/main Business status.
