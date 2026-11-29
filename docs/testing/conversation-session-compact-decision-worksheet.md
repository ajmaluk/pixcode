# Conversation Session Compact Decision Worksheet

## Manual compression of fixed submission model (2026-10-20)

User confirmation: Use A for sessions, `/compact` directly after selecting B in the menu, and B must be used for summaries.
This time the ruling of the original N08 "Inherit Session A" is overwritten. Modify the level to commit side effects and queue recovery,
Model candidates, layouts, automatic compression, tools, modes and permissions remain unchanged.

### Status and timing

```mermaid
sequenceDiagram
  participant UI as Composer draft
  participant CLI as CLI CommandInbox / QueueItem
  participant Core as Core ModelFactory
  UI->>UI: Select B
  UI->>CLI: compact(modelSelection=B), fixed commandId and admission sequence number
  UI->>UI: You can choose C later
  CLI->>CLI: execute immediately when idle; retain FIFO when busy or held
  CLI->>Core: Create a model using B in the original intent
  Core-->>UI: compact timeline final state
```

Both desktop continuous and mobile replayable submit the same command to the same CLI owner;
Reconnecting only restores the command and its original parameters, and does not rebuild B from the Composer at the time of restoration.
workspaceIdentity, sessionId, commandId and admissionSeq continue to use the original isolation and deduplication contracts.

### Entrance and implementation plan

| Entrance/Layer                            | Current Status and Modifications                                                                                            | Authoritative Attribution and Boundaries                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Input box `/compact`                      | Use Submission.modelSelection that has been captured before sending                                                         | Composer only holds uncommitted drafts; does not come with schema, plan or acceleration credentials                                      |
| Contextual usage panel compression button | Captures selection via existing Composer builder when clicked; does not issue empty command when valid selection is missing | Shared with input box dispatchSlashCommand                                                                                               |
| V4 compact schema                         | Add optional modelSelection and reuse strict model selection schema                                                         | When the old sender has no fields, fix the current session selection at the CLI receiving boundary                                       |
| compact handler                           | First construct the canonical intent containing the selection, and then execute or enqueue it immediately                   | Use the existing inputIntentMetadata and resolveSubmittedExecutionState, and only take the modelSelection                                |
| queue promotion                           | Restore the intent from the original QueueItem and pass in startManualCompact                                               | Shared by automatic consumption and sendQueuedNow; do not overwrite other queued items                                                   |
| Core                                      | Reuse the existing intent.modelSelection → Active Model path                                                                | The currently started A remains unchanged; old sequence number compression must not overwrite the continuation selection of newer inputs |

Must check: two UI entries, schema, compact handler, queue promotion, persistent queue recovery.
Adjacent regression: stopping, repeated compaction, model unavailability, cold recovery readiness check, sparse reasoning selection.
Only constants remain: automatic compact, Goal, Subagent, automation model, cross-workspace selection.
There is no codegraph tool available in this environment; check the two layers based on the direct calling relationship of the above files.
Don't treat test reachability as a product dependency. Feature diagrams supplement model selection to manual compression submissions.

### Accepted verification scenarios

| number       | prefix/operation                                                               | assertion                                                                                                | evidence                                                                                   |
| ------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| N08          | A history, menu selection B, immediate `/compact`                              | Actual summary request model=B, selected options are passed with the request, stream-first is maintained | UI single test, bootstrap single test, existing model switching compact E2E packet capture |
| N08-panel    | Same preset, click on the context panel to compress                            | Carry the same selection as `/compact`; no command is issued when the selection is invalid               | desktop/mobile parameterized component testing                                             |
| N08-queue    | A is busy or held, select B to submit compact, and then select C               | B is held for both enqueueing and promotion, A remains unchanged, and C draft is not consumed            | bootstrap enqueuing/promotion test, runtime selection test, held queue E2E                 |
| N08-recovery | The persistent queue item has B, and the session selection after recovery is C | Execute with the original B, do not rebuild the intention with C                                         | Improvement test of the restored QueueItem                                                 |
| N08-legacy   | Old client without selection, session changes during readiness check           | Fixed model unchanged on receive                                                                         | bootstrap deferred gate test                                                               |
| N08-invalid  | Model fields are illegal or B cannot be created                                | Schema rejection or original model creation error; do not fall back silently A                           | Schema and Core creation failure regression                                                |

Pruning: Do not do Cartesian product for each provider, language, theme and operating system, because this time the UI presentation and
File I/O or provider adapter; select cross-model representation. Verify command payload separately on desktop/mobile phone;
Real Electron E2E verification summary request, cannot replace the entire link with component testing.
There are no new product issues to be confirmed: reuse existing rules according to user-confirmed B semantics, queue order and recovery.

Implementation sequence: update N08, coverage matrix and function diagram first; write failure regression first; connect protocol/CLI/UI;
Then run focused single test, CLI check, root typecheck/lint/architecture, affected test and corresponding E2E.
E2E reuses existing case-local synthetic fixtures, and the real App/CLI generates requests and captures packets.
No new model caches, sync barriers, queues, or database migrations are created.

### Evidence of this verification

- The first run fails and returns: the protocol schema is lost, and the desktop/mobile entrance does not carry B; after being connected, 134 focused App items and 77 CLI items passed.
- Affected root single tests: 525 files, 7111 passed, 5 skipped. Actual ModelFactory requests that override the CLI runtime prove that the old B does not override the newer C.
- Electron immediate compression: `desktop-e2e-20261020-031645-300`, 1/1 passed, the actual request includes B, selected thinking gear, historical content and SSE.
- Electron held queue: `desktop-e2e-20261020-031840-277`, 1/1 passed, changed to A after joining the queue, B is still requested for promotion, and other queue items remain held.
- Root type check, lint, architecture check passed; two existing E2E fixture checks passed. CLI full type checking (32 Turbo tasks) and lint passed.
- Environment record: The first concurrency type check was terminated by the 8 GiB container memory limit, and the serial rerun passed; Electron changed to the container startup parameters and passed after rebuilding the product. The diagnostic wrapper only adds DOM/screenshot collection on failure and does not modify the assertion.
- Boundary: real mobile phone remote control, Windows/macOS has not been implemented; the mobile phone sharing submission path is verified by parameterized component testing, and the transmission, persistence and operating system adaptation have not been changed.

## `/compact` Queue ruling (2026-07-13)

The user confirms that `/compact` cannot be discarded during the running output process and must be entered into the queue; then confirm the goal verifier
Ordinary messages in the process must also enter the same future queue. The implementation is closed according to the following boundaries:

| Boundaries                                                               | Adjudication                                                                                                                     | Classification |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| running primary/tool/foreground subagent/goal continuation/goal verifier | `/compact` as the third type `kind=compact` intends to append the CLI FIFO without interrupting active work                      | accepted       |
| completed + held queue                                                   | compact appends to the end of the queue, keeping `autoDrain=false`; does not bypass existing future intent                       | accepted       |
| active or queued compact already exists                                  | subsequent compact explicitly `failed(compactOperationLock)` and toast, without repeated queuing                                 | accepted       |
| queue operation                                                          | can be deleted, rearranged, and executed immediately; compact cannot be edited into ordinary text                                | accepted       |
| auto compact has just been completed                                     | queued manual compact is still executed, allowing the runtime to produce noop; silent consumption is prohibited                  | accepted       |
| queued compact fails/Stop                                                | The subsequent queue remains held and does not exceed the failure/cancel automatic consumption                                   | accepted       |
| desktop/mobile                                                           | Both ends share the Host/CLI CommandInbox; retain their respective `deliveryKind`, and do not build a second queue in relay/main | accepted       |
| goal verifier                                                            | text/goal/compact are all future intents; a single verifier terminal does not trigger drain and waits for target complete        | accepted       |

```text
desktop-continuous ─┐
                    ├─> shared Host / CLI FIFO: [text, compact, goal]
web-remote-replayable ┘                    │
                                          └─> Distribute by kind, compact only writes timeline
```

The state owner is CLI runtime `CommandInbox` and session queue; UI only renders projection, relay/main
Only pass through. The core evidence layer is command ACK, queue snapshot kind/order, compact lifecycle marker, provider
request sequence and goal target terminal status.

Goal: Turn the three compact undefined cases of `F09/G11/G12` into a product contract that can be confirmed, written back, and automated. This article does not make decisions for products, but only breaks down the forks that must be confirmed to be specific enough.

Related documents:

- Main path catalog: [conversation-session-case-catalog.md](../conversation-session-case-catalog.md)
- Coverage matrix: [conversation-session-e2e-coverage-matrix.md](./conversation-session-e2e-coverage-matrix.md)
- Decision backlog: [conversation-session-decision-backlog.md](./conversation-session-decision-backlog.md)
- compact playback use case: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-compact*.test.ts`

## Current gap

Cleared. `F09 / G11 / G12` (including fault alias `C01-C03`) were all adjudicated and written back (catalog accepted, coverage missing, roadmap ready-to-write) on 2026-07-05, and this work order was converted into an archive; the itemized conclusions of the 12 agreement questions are shown in the "Judgment Archive" below.

## Current statistics

| Indicators                 | Quantity |
| -------------------------- | -------: |
| Compact cases              |        0 |
| Compact protocol questions |        0 |
| answered                   |        0 |
| unanswered                 |        0 |

> The statistical standard is "issues still to be dealt with in the audit". The batches that have been adjudicated have been retired and all are reset to zero. Ruling record: 2026-07-05 Users confirmed item by item (v4 reconstruction M0 decision clearing); the impact of the protocol that prompted this round of ruling can be found in `docs/v4-refactor/10-protocol-spec.md` (compact marker final state enumeration, switchModelConfig CAS).

## Ruling Archives (2026-07-05)

> Add the ✅ prefix to the number to avoid being counted as a pending protocol issue again by the audited script.

| Title    | Product Conclusion                                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| ✅ F09.1 | Keep completed (return to original state before compact) + failed marker; no error, no interrupted                                        |
| ✅ F09.2 | Keep the original queue and do not consume it automatically; do not change autoDrain and do not clear it                                  |
| ✅ F09.3 | All operations restored (text / `/goal` / fork / edit / compact again), no button lock                                                    |
| ✅ F09.4 | failed marker displays the failure result + retry compact entry (click = re-initiate manual compact)                                      |
| ✅ G11.1 | Continue executing pendingAction without compression (the 4th request is the main model request; consistent with the status quo)          |
| ✅ G11.2 | Continue running (enter normal main request flow)                                                                                         |
| ✅ G11.3 | Keep retrying history and final failed marker, without blocking subsequent output                                                         |
| ✅ G11.4 | circuit breaker takes effect (skipping after a period of time after the threshold); reset the count after manual compaction is successful |
| ✅ G12.1 | remain current round interrupted user message(Timeline can be edit/retry), do not copy back queue, do not discard                         |
| ✅ G12.2 | completed(interrupted), exactly the same as ordinary stop                                                                                 |
| ✅ G12.3 | marker set canceled (v4 enumeration reuse; equivalent to the old expression interrupted)                                                  |
| ✅ G12.4 | Explicitly added queues are all retained and not automatically consumed (held queue, autoDrain=false)                                     |

## P0 protocol question index

All the agreement questions in this batch have been adjudicated and retired (see "Judgment Archiving" above), and the audit script will no longer count. Historically, this table was the minimum protocol surface for audit scripts to read: `Status=unanswered` means that the catalog cannot be written back yet; after the product is confirmed, the product conclusion is written first, changed to `answered`, then written back to the source catalog / fault catalog / coverage matrix, and finally retired from the audit surface.

Write back the rules after confirmation:

1. Update the expected results and Review of `F09/G11/G12` in `docs/conversation-session-case-catalog.md`.
2. Update the Review of `C01/C02/C03` in `docs/testing/conversation-session-environment-fault-catalog.md`.
3. Update `docs/testing/conversation-session-e2e-coverage-matrix.md`: first change from `undefined` to `missing`, and then change it to `covered` after E2E has independent assertions.
4. Remove the corresponding lines to be confirmed from `docs/testing/conversation-session-decision-backlog.md`.
5. Write the corresponding WDIO spec and let `pnpm audit:conversation-session-coverage` pass again.

## Already have facts

These are the boundaries given by the current code and confirmed product rules, and do not represent unconfirmed product conclusions.

| Fact                                                                           | Meaning                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manual compact does not automatically retry                                    | If manual compact fails, only one logical compact attempt occurs; this attempt can contain the streaming main leg and the non-stream fallback leg, and automatic second logical attempt should not be expected |
| Automatic compact retries up to 3 times                                        | G08/G09/G10 has covered the first and second logical attempts, retry after failure, and continue pendingAction after the third success; the number of physical provider requests is not fixed                  |
| Normal text and `/goal` are allowed to be queued in compacting                 | `F04/F05/G05/G06` has been confirmed, so whether the queue is retained after failure/stop must be defined                                                                                                      |
| Duplicate `/compact` in compacting rejected                                    | Confirmed `F06/G07`, failed/stop use case must assert that no additional logic will be generated compact attempt                                                                                               |
| Cannot fork during compacting                                                  | Confirmed `E06/CA`, when to resume fork after failure/stop ability must be defined                                                                                                                             |
| After stop, the queue is retained by default and is not automatically consumed | `B02-B04/F07` has been confirmed, but whether the pendingAction of auto compact stop is counted as queue still needs to be confirmed                                                                           |

## F09: Manual Compact failed

Precondition: `compacting(origin=manual)`.

Event: Compact streaming enters non-stream fallback after the main leg fails, and the fallback still fails.

Current code observation: runtime writes `CompactFailed` timeline payload, UI projection can generate failed bars and retry entries; `executeManualCompact` will still throw `Compact failed`.

### Must confirm

| Decision Point                  | Options                                                                                                                                                                    | Impact                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| F09.1 Final task/session status | A. `completed(success)` + failed marker; B. `completed(interrupted)` + failed marker; C. `error/failed` + failed marker; D. Others                                         | Determine the input box, toolbar, list status, error banner and subsequent sending behavior |
| F09.2 queue processing          | A. Keep the original queue, `autoDrain=false`; B. Clear the queue; C. Keep and allow manual immediate sending; D. Others                                                   | Decide whether to reuse the held queue assertion                                            |
| F09.3 Operation recovery        | A. Allow to continue sending normal text/`/goal`/fork/edit/ compact again; B. Only retry compact is allowed; C. Enter error state, only repair/retry is allowed; D. Others | Decision button disabled and subsequent action case                                         |
| F09.4 failed marker interaction | A. Display retry compact; B. Display only failure results; C. Display log/details entry; D. Others                                                                         | Determine UI test-id and click assertion                                                    |

### E2E Assertion Draft

| Layer       | Signal should be collected                                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI          | compact marker changes from `running` to `failed`; the input box/button status conforms to F09.1-F09.4                                                                                         |
| Network     | Only 1 manual compact logical attempt occurs; the physical request includes SSE/HTTP legs and their respective adapter retry, the number is not hard-coded; no main model request is generated |
| Queue       | Whether the existing queue before compact should be retained according to F09.2                                                                                                                |
| Runtime/Log | task runtime status, compact failure trace, activeInputId cleanup                                                                                                                              |
| Files       | retain compact started and failed markers in session timeline                                                                                                                                  |

Recommended spec: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-compact-failure.test.ts`.

## G11: Auto Compact failed three times

Pre-state: `compacting(origin=auto)`, there is a pendingAction that triggers auto compact.

Event: auto compact failed for the 1st, 2nd and 3rd times.

Current code observation: if retryable compact fails, a `retrying` bar will be written; if the third failure occurs, a `failed` bar will be written. The current implementation will swallow non-cancellation errors and continue to execute the original pendingAction without compression; the consecutive failure count increases, and subsequent auto compacts may be skipped by the circuit breaker after reaching the threshold.

### Must confirm

| Decision Point                         | Options                                                                                                                                                                                                              | Impact                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| G11.1 pendingAction processing         | A. Continue execution without compression; B. Return to held queue and not consume automatically; C. Discard and prompt; D. Enter error state and wait for user decision; E. Others                                  | Decide whether the 4th request should be the main model request |
| G11.2 task/session status              | A. If pendingAction continues, enter `running`; B. If queue is retained, return to `completed/interrupted`; C. Enter `error/failed`; D. Others                                                                       | Determine toolbar, composer and list status                     |
| G11.3 marker display                   | A. Keep the failed marker while continuing the original request; B. The failed marker blocks subsequent requests; C. Only displays the retrying history, and ultimately does not display failed; D. Others           | Determine timeline UI assertion                                 |
| G11.4 Subsequent auto compact strategy | A. Circuit breaker takes effect, and auto compact will be skipped for a period of time; B. You can continue to try in the next round; C. Users are required to manually reset after successful compaction; D. Others | Determine the cross-wheel status and subsequent e2e             |

### E2E Assertion Draft

| Layer       | Signal should be collected                                                                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI          | The retrying/failed expression of auto compact marker attempt=1/2/3; the final state complies with G11.2                                                          |
| Network     | Exactly 3 logical compact attempts; the number of physical SSE/HTTP requests is not hard-coded; whether there are subsequent main model requests depends on G11.1 |
| Queue       | Whether pendingAction disappears, returns to the queue, or is executed                                                                                            |
| Runtime/Log | retry count, circuit breaker, activeTurnKind clean or switch                                                                                                      |
| Files       | Whether the timeline marker and the user message that triggered pendingAction are persisted                                                                       |

Recommended spec: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-compact-auto-failure.test.ts`.

## G12: Automatic Compact is Stopped

Pre-state: `compacting(origin=auto)`, there is a pendingAction that triggers auto compact; the user clicks stop when the compact request is not completed.

Event: stop/abort auto compact.

Current code observation: auto compact occurs before the main request of the current user turn; the current user message has entered runtime history/persistence. stop will cause `autoCompactIfNeeded` to re-throw cancellation, and the main model request will not continue; turn will press canceled to close. The pending steer inputs inside the runtime will be discarded, but whether the UI visible queue is retained is not a fact of the protocol.

### Must confirm

| Decision Point                 | Options                                                                                                                                                                                                                            | Impact                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| G12.1 pendingAction processing | A. Return to the held queue, `autoDrain=false`; B. Keep it as the current round of interrupted user message and no longer enter the queue; C. Discard and prompt; D. Keep to be executed but not automatically consumed; E. Others | Whether the user can see and edit this input to be executed after deciding to stop |
| G12.2 task/session status      | A. `completed(interrupted)`; B. `completed(success)` + interrupted marker; C. `error/failed`; D. Others                                                                                                                            | Determine the consistency with ordinary stop                                       |
| G12.3 compact marker status    | A. `interrupted`; B. `failed`; C. Remove running marker; D. Others                                                                                                                                                                 | Determine timeline display                                                         |
| Add queue during G12.4 compact | A. Keep all and not consume automatically; B. Only keep the items explicitly added by the user, not the original pendingAction; C. Empty after stop; D. Others                                                                     | Determine queue count and sequence assertion                                       |

### E2E Assertion Draft

| Layer       | Signal should be collected                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| UI          | Click stop to exit streaming/compacting; marker status conforms to G12.3; input boxes and buttons return to conform to G12.2 |
| Network     | auto compact request aborted; pendingAction main model request will not be initiated                                         |
| Queue       | Additional items during the original pendingAction and compact periods are processed according to G12.1/G12.4                |
| Runtime/Log | activeInputId cleanup; stopRequested and autoDrain status conform to normal stop or new definition                           |
| Files       | Whether interrupted marker, user message, queue snapshot are persistent                                                      |

Recommended spec: `packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-compact-auto-stop.test.ts`.

## Answer template

When confirming the product, you only need to answer in the following format:

```text
F09:
- F09.1 = A/B/C/D, supplement:
- F09.2 = A/B/C/D, supplement:
- F09.3 = A/B/C/D, supplement:
- F09.4 = A/B/C/D, supplement:

G11:
- G11.1 = A/B/C/D/E, supplement:
- G11.2 = A/B/C/D, supplement:
- G11.3 = A/B/C/D, supplement:
- G11.4 = A/B/C/D, supplement:

G12:
- G12.1 = A/B/C/D/E, supplement:
- G12.2 = A/B/C/D, supplement:
- G12.3 = A/B/C/D, supplement:
- G12.4 = A/B/C/D, supplement:
```

## Confirmed landing order

1. Only process `F09` first, because it does not involve pendingAction and is the smallest closed loop.
2. Process `G11` again, which determines whether to continue the original request if auto compact fails.
3. Finally process `G12`, which involves stop, pendingAction, queue and marker at the same time.
4. After each item is completed, first change the catalog from `undefined` to `accepted`, and the coverage from `undefined` to `missing`.
5. After writing WDIO, change coverage to `covered` and run `pnpm audit:conversation-session-coverage`.
