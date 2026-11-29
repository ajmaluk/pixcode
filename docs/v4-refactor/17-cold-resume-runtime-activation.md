# V4 cold recovery: Runtme activates the decoupling with Legacy Snapshot

> Status: 2026-07-24 accepted; 2026-08-13 Additional mono-materialization; 2026-10-09 Update history readiness and runtime readiness. Scope: V4 subscription for the first time; Do Not Delete Legacy `session/resume` protocol, and do not move Bot subscriptions in real time.

## 1. Problems

Before the change, CLI Opens a persistent session for the first time after cold startup, V4 subscribes to indirect re-entry `resumeSession`:

```text
v4/conversation/subscribe
  -> legacy cold-resume adapter
  -> legacy resumeSession
       ├─ Create record / runtime
       ├─Restore workspace, model, thought, mode, restoreWarning
       ├─ app.resume() and event wiring
       └─ Build a complete PixCodeSessionStateSnapshot ──> The return value is discarded by V4
  -> V4 durable transcript hydration
  -> getSessionUsageSeed
       └─ legacy readSession/full snapshot ──> only read runtime.contextUsage
  -> V4 initial snapshot
```

There are two kinds of responsibilities:

1. **runtime activation**: V4 follow-up command and config seed must be relied upon;
2. **legacy means layering**: old only `session/resume` Response services.

V4 has been made available through digital transit, session entry, memory event and `ProductProjection` Generate your own authority snapshot. Continue to build legacy snapshot without increasing resilience, just keeping the clock running. messages/parts The scale is growing repeatedly.

## 2. Target boundary

```text
                         ┌─ legacy session/resume
persisted session        │    -> activateSessionForResume
        │                │    -> build legacy snapshot -> legacy caller
        v                │
activateSessionForResume ┤
  ├─ persisted metadata  │
  ├─ workspace identity  └─ V4 cold subscribe
  ├─ record + event sink      -> activateSessionForResume
  ├─ model/thought/mode       -> V4 durable hydration
  ├─ restoreWarning           -> narrow context-usage seed
  └─ app.resume()             -> V4 initial snapshot
```

`activateSessionForResume` No, it's not.

- Not repeat when it already exists. `app.resume()` or an event connection; Visible `runtimeModel` It's still being updated in the old language.
- Keep the record intact when it does not exist `resumeSession` Yes. `snapshot(...)` All previous acts;
- There is no session, models are not available, and mistakes like runtime failure are consistent with the old path.
- It's not. `desktop-continuous` / `web-remote-replayable` Branch. The two are diverted only after activation; historyFirst The increment is defined in § 4.1.

legacy `resumeSession` Continue as compatible packaging layer:

```text
resumeSession = activateSessionForResume + snapshot
```

So the old protocol caller, Bot has not moved the legacy status reading and testing semantics remain unchanged; This time only make V4 a cold subscription to call activation-only primitive.

## Non-lossible functions

| No Variables                  | Constraints                                                                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| historyReadyBeforeRuntime     | Support historyFirst The connection begins with a permanent history; Open execution and read runtime after completion config/usage seed                   |
| historicalConfigPreserved     | History Model, thoughtt, Mode session-local Priority recovery                                                                                             |
| restoreWarningPreserved       | History models are still allowed to read history when they are not available, but follow-up `sendText` Rejected by the same restore warning gate          |
| workspaceIdentityPreserved    | Long-range restoration continues to be used for durability `workspaceID`; I'm sorry, I'm sorry, but I don't think I'm gonna let you down. `workspacePath` |
| eventWiringPreserved          | `createRecord` Create an event sink, personsis, MCP/runtime The connection's the same.                                                                    |
| timestampsAndParentPreserved  | `createdAt`,`updatedAt`,`parentSessionId` Continue filling back from a long session                                                                       |
| v4HistoryAuthorityUnchanged   | Rows, researching, tool, plan, goal, queue and interation are still recovered by V4 capable materialization + memory tail                                 |
| deliveryBoundaryUnchanged     | Keep your mind on it. mobile/Web maintain remote available gap/snapshot Restore                                                                           |
| restartDiscardUnchanged       | The last runtime unfinal input still pressed; Do not automatically replay because it removes lgacy snapshot                                               |
| legacyResumeResponseUnchanged | `session/resume` Still returns the full, schema equivalent of legacy snapshot                                                                             |
| v4ColdReadySingleOwner        | V4 Gateway has historical and runtime readiness; Same session, same initialization solo.                                                                  |
| hydrationBoundaryUnchanged    | `hydratePublisher` Still responsible only for the prevention of the pre-conditions of the runtime activity at the various entry points                    |
| registryIsNotV4Readiness      | `context.sessions` register only; V4 cold operation cannot be released until completed query/command                                                      |

pending permission/elicitation And the current runtime Queue is not the fact that the old process can be unconditionally revived. They are not added, deleted or rewritten at this time; The new runtime V4 memory event tail remains online.

## 4. Usage narrow projection

V4. The cold recovery is not for `runtime.contextUsage` Call again. `readSession`. A narrow projection must be repeated with the same calculator currently used for legacy snapshot:

```text
runtime projection contextUsed/contextWindow
  + active-branch persisted context usage/cache
  + latest matching main-turn ModelComplete breakdown
  -> PixCodeSessionContextUsage
  -> SessionUsageSeed
```

The following details must be kept:

- runtime `contextUsed` Non-zero-time priority; Otherwise, active lanch recent assistent tokens or company baseary, see `docs/context-window-usage-state.md`;
- Cache collects statistical non-statistical messages; I don't want to hear it.
- ♪ Blackdown only accept ♪ main-turn And... `used/contextWindow` Update with meter `ModelComplete`;
- Inactive used/window Back `null`, maintain the synonym "no single model round trip";
- Do not read/map masses, settings, todos, goal, slash companies or model avilability.

### 4.1 History first (2026-10-09)

```text
subscribe → durable messages M0 → the same V4 publisher → the first frame enters the transport outbox
                                                          ├─ UI history is readable and draft text is editable
                                                          └─ runtime activation(M0)
                                                               ├─ ready → Align projection, open for execution
                                                               └─ failed → Keep history and retry manually
```

- Capability name `historyFirst`Go on, go on. hello/clientHello and credible transmission; Undeclared subscriptions are still awaiting full recovery.
- Historical phase ACK Records `historyReadyMs`, the old path is reserved `cliSessionRestoreMs`; Full activation of the existing resume life cycle log log, not mixed as the first screen time.
- snapshot/state Patch Add Optional `runtimeInitialization`:`initializing | ready | failed` Take it `attemptId`; Failed attached structured `reasonCode/message`. Absence indicates the full meaning of the old protocol and does not add run case.
- Subscribe Available `retryInitialization`(Observations of failure) attemptId); Only the current failed attempt can start the next one, repeat the request for consolidation. Normal reconnect not running failed, no new RPC.
- First history depends only on durableisation, re-enacting active brancy, goal/plan With existing reducer, no call runtime, no fake model enforceable. Details, attachments, workflow catalogues and App interactively with App ready.
- Regularly restore the full reading of parent messages once, M0 only shared in this call house; Runtime fixes interrupted command before you are allowed to read M1. Try again to read the enduring facts. No new database schema, global cache or TTL.
- First frame into existing post-response Outbox before scheduling, not using fixed sleep or just Promise.all Covers the sync plugin scan. History failed to load and the subscription failed. No false history can be shown.
- When the old title/deletion is intended to migrate first, the same two stages open reading history and start runtime; The order is still waiting for the full ready before writing the enduring facts. I arrived later. historyFirst Subscriptions to re-enactment of the historical frame without waiting for the activation barrier of the migration command; Old capacity subscription is still waiting for ready. and send a subscription, move command to read M0 only once, execute a resume only once, and do not create another publisher or runtime.
- gateway is the only one in two stages; context.sessions Books are not ready. The new enforcement order was expressly refused during the initialization period and did not enter the applicable input queue; Existing query/dedupe Retain semantics.
- Initialization event and final hydration using the same publicsher; I'm not going to be able to get back to my office until I get back to work. UI does not keep the second transcript.
- Fairure clean-up is only semi-initialised record, event sink and app, preserve history publisher. Retry the full re-enforcement of resumme (including SsessionStart hook) with no commitment to rollback the external side effects of the hound.
- (b) To remove the existing life cycle without forcing it to do so at the beginning of initialization; The late arrival after closing/replacement cannot update the new publisher. Initialised record cannot be stored for recycling.
- warm/live/detached Child reuse process, do not create a second runtime, do not change task time, taskType or the default global model.
- Together with mobile recovery share owner, maintain each other gap/snapshot, workspaceIdentity/remoteSessionId with the subscriber water level boundary.

2026-11-09 Return to ordinary history (HF01/HF02) Intersect with old title ()HF04♪ I'm going to be alone ♪ HOME; Examples of headers are used to wait for the migration start-up hook-up, to subscribe to history and to check the final title, turn-over, single resume and extension. A folder barrier is used to subscribe to a directory event before checking the release file to ensure that the subsequent restart does not wait for release already taking place. I'll see you at the running evidence. [Overwrite Matrix](../testing/conversation-session-e2e-coverage-matrix.md).

### 4.2 Command catalogue and movement boundaries on the historical front

Enter the box when it's cold. `workspace/readPresentation` You will find a plugin and generate a slash command directory. It was occupied. NDJSON Normal request queue to follow up `provider/refreshRegistry` Queuing; Host also waits for this refreshment before conversion subscribe, and the historical front screen therefore indirectly waits for the command catalogue.

```text
Pre-order ordinary requests (including configuration updates) completed
  ├─ workspace/readPresentation → Plug-in discovery and command directory → Independent response
  └─ Provider update → Registry refresh ACK → conversation subscribe → first frame in history
```

- Only `workspace/readPresentation` (a) Use this to read branches: capture the pre-sequent general request barrier upon receipt of the request, and enter the handler when it is completed; Do not add completedPromise to the normal requested queue.
- Provider Updates and updates will continue to be carried out in the order in which they were normally requested; Host's line delivery queue, review and pre-subscription refreshing barriers remain unchanged. Caches, skipping refreshing or fixed delay cannot replace consistency constraints.
- The directory reads the configuration syntax that starts with the handler; Plugin material validation, change failure and seed writing locks remain in their original homeer, without adding another directory cache. Follow-up configuration operations can go hand in hand with directory discovery, and the query failure rule continues to work.
- NDJSON Connection holds a directory in transit to read, only to close empty. EOF Waiting for normal requests and accepted directories EOF (b) Discarding cap limits; The end of the rear queuing shall not start and the late result shall not be written or submitted outbox.
- I'm not sure if you're going to be able to do this, but you're going to be able to do it. workspace/remote Ideas, requests, sessions, ACK/initial The order and ownership of subscriptions remain unchanged.
- Revert controllable Promise to block the pre-sequencing configuration, Provider Update and directory reading, verify pre-ordering, follow-up Provider FIFO, update the zero history subscription, and return history when the directory is still up, and EOF/Unusual/termination of borders. Cold-opening to confirm target. CLI Click on history after not running DOM A caliber, lined up with a handler execution time-consuming.

2026-11-04 macOS Arm64 developed an interlocking measurement of two workspaces 16 times. 8 times after the change returns history before the directory is read out; In all samples, the Account update was completed before the Registry refreshing started. Both versions of the survey contain a separate Bash registration form and an on-demand load experiment for TS compilers; The experiment was not retained in the final change, and therefore only the above-mentioned sequenced evidence was retained and the entire preceding paragraph was not used as a final version of the performance conclusion. The machine is not segregated and the start-up phase is highly volatile; No other platforms were covered.

### 4.3 UI and Impact

- SessionPane/ConversationComposer: History snapshot controls text, runtimeInitialization (a) Control of implementation; Initializes without a hint bar, only displays errors and retrys at the top of the input box if you fail. Hides the bug hint after retrying, keeps the draft with the scroll.
- Workflow journal, model operation, attachments and App: search/interact after ready, cannot start runtime before the initial subscription.
- Gateway/bridge/resume It must be revised, and responsible for enduring history, single-flying, failed clean-up and end-state alignment. Host/transport Only new capacity and subscription intent are communicated through the public domain.
- sessions-index and the strategy for its presence, legacy/Bot, Global Plugin/Skills Cache: Back to Validation only, without expanding behavior.
- Spectrum Supplement history-readable and runtime-ready (a) the difference in dependency; The original figure lacks workflow queries earlier than the time line for subscription, and should be updated accordingly.

## 5. Validation matrix after cutting

Do not count all clients x all sessions. Activity occurs before the separation of a sample, selects the sample by no variable:

| Representative sample               | Validation focus                                                                                                                    | Evidence level                         |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Completed Local History             | History rows/tool/reasoning Reproduction, snapshot, etc., no legacy snapshot                                                        | Bootstrap Integration                  |
| Completed Remote History            | Workspace activity, program renewal, re-emergence                                                                                   | Already V4. cold-resume Integration    |
| Historical model/thought/mode       | session-local Configure & Think Hint Priority                                                                                       | Yes, I do. I63 / Bootstrap Integration |
| Model not available                 | restoreWarning Read & Write Boundaries                                                                                              | Existing Bootstrap Integration         |
| completed child                     | Child cold navigation, read-only navigation                                                                                         | SAT09 There's evidence.                |
| mobile replayable                   | This is the first complete final equivalent with the desktop; gap/resync The semantics remain unchanged.                            | PV4-06/25 There's protocol evidence.   |
| legacy `session/resume`             | Complete snapshot and context usage maintained                                                                                      | Legacy Protocol Monometric             |
| General Assembly PERF03             | Operation does not build legacy snapshot; Regular cold subscription to only one full reading of parent messages; Recording trends   | Performance                            |
| Parallel V4 subscribe/query/command | The first frame of history was completed earlier than the initialization; Zero execution during initialization, page break readable | Bootstream module/integrator           |
| READY Failed                        | (a) Preservation of historical and structural errors; Cleanup semi-initialized record; Visible Retry Single Flight                  | Gateway Unit                           |

## 6. Non-targets and follow-up

This time, we don't deal with the following neighbors. over-fetch, avoid expanding the return:

- V4 `createSession` /Fork reconstruction constructs legacy snapshot;
- Legacy substantive subscribe for Bot, attachments sent and status query;
- Delete Legacy `session/resume`,`readSession` Or snapshot schema;
- Optimizing Plugin/Skills/MCP Scanning, replacing the watch reviewer, wre formation orrows window protocols.

These paths should be moved by the caller alone and leave their own functional matrix, which cannot be used for this one. cold-resume Optimization and deletion.

## 7. 2026-07-24 Measurements

Environment: Apple Silicon, Local Protection `app-server` Every sample starts brand new. CLI Process; The same workspace, the same session, the same `desktop-continuous` subscribe. Control Group Before Change HEAD `e3efe9006ad7489b83d1efca917b3c0df32add69` , and avoid using old installation packages or different source code comparisons. The file preheats and then runs three times each.

fixture `sess_perf_large_20260724034221_af2e36b8`:

- 2,000 messageages / 6,671 parts (approximately 1,000 turns)
- 2,000 tool parts,334 reasoning,200 patch,60 todos
- Both groups are 143,690 bytes

| Achieved                                                              | - Three times, three times. |    Medium |
| --------------------------------------------------------------------- | --------------------------- | --------: |
| Before changing: V4 action build legacy snapshot, usage `readSession` | 3352.1 / 3169.5 / 3070.2 ms | 3169.5 ms |
| With the following changes: activation-only + usage narrow projection | 2704.8 / 2701.5 / 2607.6 ms | 2701.5 ms |

The median number of concurrent aircraft decreased **468.0 ms (14.8 per cent)**. One time before fixture `readSession` Log 281–288 ms; Two full snapshots are removed with the same level of end-to-end margin. This number is used only as evidence of the return of the machine. It does not constitute a cross-machine. SLA.

Finally recreated as Agent Ready to run three times as a starting point:

| Boundary                                                                                                                                                                                                             | Three times.                |    Medium |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --------: |
| And then, after that, you know, after that, you know, you know, you're gonna have to be a little more than a little bit more than a little bit more than a little bit more than a little bit more than a little bit. | 2040.1 / 1998.0 / 1936.5 ms | 1998.0 ms |

Full `v4/conversation/frame` NDJSON All references (including line breaks) are empty. Prior to this, about 2.7 seconds of procécs initial rame included about 0.69 seconds of process start-up/ready phase, so both calibres were identical and the full waiting time could not be counted to runtime operation or legacy snapshot.

The single-stage probe for the same fixture shows that persistent messageages read/ decoded about 56.8 ms, transcript synth about 49.9 ms, `ProductProjection` hydrate about 679.9 ms, currently narrow read again active-branch Messages about 60.0 ms. The probe is from a diagnostic run and does not force peace with the above table; It represents only the 2,000-messenger fixture and cannot be extrapolated to a worksheet shape above 10,000-messesage.

2026-08-12 Usage PERF03-E 10,622 sessions / 35,811 parts fixation, normal cold subscriptions complete the parent message 5 times; The median number of single readings is 385.1 ms, and the direct cost of reading four times is about 1540.6 ms. Implementation of section 4.1 operation-scoped Photo from the Facebook page of @Assad.com fresh-process The The median number of subscribe initial frame has been reduced from 3991.9 ms to 2681.6 ms, a decrease of 1310.3 ms (32.8 per cent). Two groups are maintained: 158038-byte frame, 29950rows, 60-row window, `toSeq=74164` With 0 running subagents. Full measurements and environment. [`v4-conversation-cold-hydration.md`](../performance/v4-conversation-cold-hydration.md#v4-conversation-cold-hydration-performance).

## 8. Historical first show acceptance and inspection (2026-10-09)

Enables the use of the gateway this time to restore the share M0, the old activity coordonator to keep runtime solo. Persistence metadata/target/entries Still reading the latest values with memory tail, usage saw to match after completing the live Buffer; Instead of proliferation to child. Normal core and legacy resume do not inject M0, maintain the original entry syntax. Normal initialization/failure to try again to match through state check, only real historical structural changes (e. g. compact fixation) will use snapshot borders to avoid tail-window snapshots discarding UI-readable lines.

### 8.1 Evidence of operation and regression

- After deleting the initialised hint, Composer returns **17/17**, pending HF01/HF02 **2/2** Adopted; run:`desktop-e2e-20261009124509259-p39833-e0ca33f5fc0a7314`. Confirms that no initialized hints are available during the barrier, that drafts are editable and sent disabled; Failed to display error and retry, the hint in the retest is hidden, and the button is available until sent.
- macOS Electron: Rebuild this branch CLI Following Desktop, pending HF01/HF02 **2/2 Adopted.** Finally run: `desktop-e2e-20261009122057441-p88058-2c6e51fda3f594c9`, the product retains initialization and failed retesting. HF01 (a) Validate body text readable, draft editable, sent off disabled and released for subsequent release using a real SsessionStart file event barrier; HF02 Damaged branch field of the isolation when M0 has been displayed, verified error bars, history/draft/rolling retention, double-click to retry the persistent data only once again.
- Gateway/publisher/cold-resume/cold-event-merge: **117 out of 120 claims failed through **,3 old models/thoughts; Before Change `23819deddc` The same failure was made with the independent extraction source. Another one already exists. Gateway. stale-vs-executionFailed The assertion is also re-emerging from the baseline and has not been extended during the current round.
- UI/Host **77/77**, status strip **17/17**; The root directory related 14,036 failed to pass, and the one source code asserted failure, following an update of the ready door. `test:unit:affected` The above related operation was used to validate changes in the workspace because it was only possible to compare the submission range at the non-submission stage.
- Root Directory typecheck/lint, CLI 30 bags typecheck, achecture check, fixture check and change file opening word check. CLI lint incomplete green: 20 of Bootstream max-lines Errors also exist in the baseline and other unpackaged and there are excessive documents.
- Add E2E Still in pending, without artificial promotion or membership in Docker Gate. Unrealized physical phones/SSH/Windows/Linux; continuous/replayable, workspace identity, compact/rewind, warm/child The evidence comes from protocol/integrated return, which is not presented as complete remote network acceptance. Super-historic actual UI performance is not measured.

### 8.2 Compared to the frame of condition

Apple Silicon / Node 24; SQLite fixture (2 messagees) CLI Processes and HOME, alternately running three times; Configure Effective Personal Provider, and assert that the ready frame retains the model selection for fixture. Baseline from `23819deddc` The Bootstream is built independently of the sared source code, with the same other dependencies; Two. CLI Using the same resource directory, the log confirmed that 15 plugins and 11 enabled per round were found. From `runtime/capabilities` The response sends a subscribe start timer, real sessionStart hook fixed occupancy for 2 seconds. This is a controlled sample of the validation waiting link, not a percentage of the natural cold startup, nor is it a UI screen survey for user sessions.

| Boundary                                      | Before changes (ms) | modified (ms)      | Medium before%1%1 |
| --------------------------------------------- | ------------------- | ------------------ | ----------------- |
| subscribe → CLI History Caption               | 3349 / 3094 / 2834  | 12 / 37 / 17       | 3094 → 17         |
| It's the same thing as the rest of the world. | 3349 / 3094 / 2834  | 3541 / 3305 / 3583 | 3094 → 3541       |

The initial frame is no longer waiting for runtime; The complete initialization of the current round has not improved. Plugin in the log finds phase is pre-modification 607-992 ms, modified 1020-1236 ms, this fresh-HOME The main fluctuations in the sample are found in the original plugin process; This round is not optimizing this phase, nor is it explaining a small sample of a single machine as a cross-machine. SLA. The early control was not comparable because the interim baseline did not find the embedded plugin, and it was abandoned. The event barrier (not the 2-second timer mentioned above) is used for the HOOK of Desktop, which is time-consuming and consists of a test check and manual release barrier, which is not compatible with CLI Sampling.
