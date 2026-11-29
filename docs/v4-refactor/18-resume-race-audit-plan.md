# V4 Resume / Activation Competing Audit and Test Scheme

> Status: Draft (2026-08-28) range: V4 conversion cold activity, prevention hydration, legacy `session/resume` Compatible entrances, queries/commands timeout, and desktop-continuous / web-remote-replayable The restoration of the border. This is the audit and testing plan and does not change the running time code.

## 1. Objectives and criteria for determination

Not "some Promise may be slow", but the following three types of probative questions:

1. Whether the same session shows two runtime/ two protection owners.
2. After timeout, abort, disconect, deactivate or runtime replace, can the old condition be written into a new state?
3. Whether to read failed or incomplete as empty, idle, unknown or successful ACK.

Rehabilitating the desired boundaries of the chain:

```text
request
  │
  ├─ server request lease (prevent resident pool recycling)
  ├─ readyFlights[sessionId] (cold activation + hydration only)
  │ ├─ ColdSessionResumeCoordinator (runtime activation singleflight)
  │ └─ hydratePublisher（projection hydration singleflight）
  ├─ CommandInbox (command/query only admission authority)
  └─ publisher / durable store (projection and historical facts)

timeout / abort / disconnect / deactivate
  ├─ Old operations must stop writing, or be explicitly discarded as stale generation
  └─ "Unread" cannot be rewritten as "An empty set was read"
```

A distinction must be made between authoritative sources:

| Status / Fact                 | Sources of authority                                   | Similarity of Non-authority                                  |
| ----------------------------- | ------------------------------------------------------ | ------------------------------------------------------------ |
| Runtime activated             | `context.sessions` +Activation Results                 | `readyFlights` Existence, Client RPC Returned                |
| Cold V4 Release query/command | gateway `readyFlights`(Phone at start of call)         | `context.sessions.has(sessionId)`                            |
| command FIFO / Wing           | CLI `CommandInbox` + durable command facts             | renderer optimistic overlay, RPC ACK Time of arrival         |
| PROJECTION WATER              | I don't know. `seq/revision/logEpoch`                  | ACK epoch, network connection time                           |
| Historical body               | Successful reading result for transcript / event store | `loadPersistedEvents` Empty arrays constructed after failure |
| restore semantics             | trusted `clientMode` / `deliveryKind`                  | RPC Whether to return from remote, UI guess project          |

## 2. Problems identified (repeated dynamics)

### R1 - lasting reading failure is silently turned into an empty program (high priority)

Organisation`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts` It's... `performHydration`.

Current code is correct `host.loadPersistedEvents` Use `catch` Report. `v4.hydrate` Back `{ events: [], synthesized: false, sourceEventSeq: 0 }`. So cold subscribe can still return when the disk has failed to read `ack.mode=snapshot`,`revision=0` The success frame.

Minimal Vitest probe (run, currently failed):

```ts
const host = makeHost();
host.sessions.clear();
host.resumeOutcome = "resumed";
host.loadPersistedEventsImpl = async () => {
  throw new Error("persisted read failed");
};
const gateway = makeGateway(host);

await expect(gateway.subscribe(subscribeParams())).rejects.toThrow("persisted read failed");
```

Actual result: Promise result, snapshot empty. It's violated. `docs/v4-refactor/17-cold-resume-runtime-activation.md` § 4 "hydration abnormally preserves original life cycle errors" and `docs/v4-refactor/10-protocol-spec.md` § 7.3 The principle that lasting reading failure cannot be disguised.

Risk: Users see "success without history" and can then give orders on the wrong water level; The mobile replayable may also use this empty snapshot as a recovery baseline.

### R2 - Parallel Legacy `session/resume` Create a duplicate runtime (high priority)

Organisation`apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-operations.ts` It's... `activateSessionForResume`.

Only for now `await waitForDeactivation`No, I don't. per-session activation flight. Both requests are possible. `context.sessions.set(sessionId, record)` Previously Passed `context.sessions.get` Check, and we'll do it on our own. `materializeSessionRecord`, last and later write record overwrite first write record; Both apps may continue. `resume()`, but only one is still in registry.

True Sqlite+ `PixCodeProtocolAgentServer` Probe (run, currently failed):

```ts
await Promise.all([
  requestResult(server, {
    id: "resume-a",
    method: pixcodeProtocolMethods.sessionResume,
    params: { workspace, sessionId },
  }),
  requestResult(server, {
    id: "resume-b",
    method: pixcodeProtocolMethods.sessionResume,
    params: { workspace, sessionId },
  }),
]);
expect(createdAppOptions.filter((o) => o.sessionId === sessionId)).toHaveLength(1);
```

Actual result: same `sessionId` Created 2 apps. Service-end process-level Residency case can only prevent resident Pool recovery, and cannot serialize the two resume of the same session.

Risk: Event sink, model configuration, `record.app.resume()` And eventually. `context.sessions` (b) owner cover each other; A request for return of snapshot may come from a runtime that no longer exists.

## 3. High-risk candidates (not repaired, need to be measured)

### R3 — V4 query timeout contract unconnected (high priority)

`packages/shared/src/pixcode-protocol-v4/core.ts` It's defined. `PROTOCOL_V4_LIMITS.conversationQueryTimeoutMs = 10_000` However, there were no consumption points in the warehouse. `packages/services/src/pixcode-agent/pixcodeAgentService.ts` It's... `commandsQuery`,`conversationUsage`,`rowsRange`,`plans`,`fileChanges`, `fileRewindPreview`, attachment read/preview No call. per-request `timeoutMs`, therefore actually used `PixCodeProtocolClient` The default of three minutes.

Timeout triggers. `PixCodeAgentProcessManager.onRequestTimeout`, except `workspace/cancelGenerateText` We'll take out the whole thing. client/process. Requires validation of:

- Whether query should fail in 10 seconds instead of 180 seconds;
- Long time. `fileChanges` / Attachment reads whether it should share timeout or have an alternative budget;
- Should stand-alone deadline be explicitly used and should not be killed by mistake because of query constant access.

### R4 — `ColdSessionResumeCoordinator.clear()` Do not cancel bottom operation (middle height)

`clear()` Only clear. `flights` Map, cannot interrupt the Promise that has been given to host. Quetta. `cleanupSessionRuntime()` It'll be deleted. `readyFlights` / `hydrationInFlight`; If an event occurs while the activity has not created hydration buffer, the old submission may continue after cleanup `hydratePublisher`.

This is a conditional contest for "the apparent gateway deactivate, connect to the destruction, shut down process" and cannot be ruled out by the unit happy path alone.

### R5 — attachment/begin and READY Borders are easily misinterpreted (C)

`attachmentBegin` Call Only `coldResume.ensureResumed`, don't wait for Gateway READY / projection hydration; `attachmentRead` / `attachmentPreviewSource` Then go. READY + hydration. Current v4 spec explicitly `attachment/begin` Listed as Legacy baseary, not incorporated READY but `docs/runtime-tools/embedded-search-native-build.md` It is still written at all entry points "to enter the same singleflight materialization". This is spec drift, which is to decide:

- Was it only necessary to runtime record; or
- Whether or not to wait for the same entry to use the program immediately after begin READY.

Do not take this as a confirmed bug before making a decision; The border should be protected by time series tests of beginsubscribécommand.

### R6 — activation/hydration Recod entry window after failure (middle)

Spec allows failure after record entry to keep lifecycle state, without undertaking to roll back automatically; Achieved READY It's gonna release the map, and the next entrance will see it. `hasLiveConversation=true`, turn to direct call `hydratePublisher`. It's a first test. READY Failed after record entry, second time subscribe/query/command Whether or not the result is still extenuating and does not create an empty process.

### R7 — Legacy resume / UI restore missing per-session General

`packages/ui/src/lib/pixcodeSessionRestore.ts` It's the "disktop restore." `resumeSession → readSession` Two, independent. RPC;`packages/services/src/pixcode-session/pixcodeSessionService.ts` I'm sure you'll be able to add another one. thought/model Amendment and broadcasting. The earlier snapshot may be late and broadcast to cover a relatively new state when you open, reconnect, and cut the workspace. Requires two calls to verify "Late to the old result cannot be UI/task-index The final facts".

### R8 — `waitForSessionIdle` Double import + fixed 5 seconds (middle)

`session-flow.ts` I'm asking you a question at once. `record.activeAbortController` and `runtime.getActiveForegroundExecutionId()`.(a) The release order of the two is different and one of the parties is an old compatible field; Five seconds to throw. `V4SessionIdleTimeoutError` But no. generation/operation Token explains who still has the power of enforcement after the time has elapsed. To cover the four order orders of stopnew turn, runtime exception id replacement, old controller release late, 5 seconds border.

### R9 - session_entries read failure downgraded to empty (middle low)

`v4-bridge.ts` For target completion `sessionEntries` Failed to return `[]` And Lord Hydration will also continue. This is different from R1: it only affects goal/verification It's a birth state, but it's still possible. pending/paused/complete Miscalculation as non-target. A distinction should be made between "discrepancies in the selection of derivative facts" and "reading the text/time line that must fail".

### R10 — Global usage selects any active client (low)

`getAppUsageStats` Use `activeClientsByWorkspaceKey.values().next().value`. It's a global store-friendly re-entry, but the first intesty may be in the process stale/disposed or provider sync. Requires a certificate return + certificate usage query test to confirm whether it is clear active-client Select/retest rules.

## 4. Entry x state x event matrix

| ID  | Access.                    | Start Status            | Parallel/overtime events                                               | Decision to be maintained                                                                                                                   |
| --- | -------------------------- | ----------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | legacy `session/resume`    | Cold, no record         | with the second session                                                | A runtime owner; Both requests share the same action result                                                                                 |
| C02 | legacy `session/resume`    | cold                    | A setting model, B setting different model                             | Do not allow the staggering of two apps; Eventually, model is clear. last-writer/serialization Rule                                         |
| C03 | V4 subscribe               | cold                    | Activity completed, hydration read failed                              | Back lifecycle/hydration error, do not return empty snapshot                                                                                |
| C04 | V4 subscribe               | cold                    | A activity, B subscribe (desktop + mobile)                             | One. READY; Two separate cases only after ready                                                                                             |
| C05 | V4 subscribe               | cold                    | A situation `disposeSession` / deactivate                              | A. Not to be resurrected after the clean-up. or explicitly request failed and retryable                                                     |
| C06 | rows/plans                 | cold                    | Query starts at the same time as subscribbe                            | Query only waits for those registered at the start of the call READY; Old/empty index not readable                                          |
| C07 | command/query              | cold                    | command/query Before READY Map Registration                            | Either press spec to allow a snapshot to be called or fill the entry level gate; The contract must be fixed and the microtask order tested  |
| C08 | attachment/begin           | cold                    | begin‖subscribe‖command                                                | Verify its "activation / no hydration" boundary without producing a second invisible runtime                                                |
| C09 | attachment/read            | cold                    | Runtime registered but program is not hydrite                          | We have to go. READY +hydration, not just watching `sessionExists`                                                                          |
| C10 | hydration                  | warm publisher          | Failed                                                                 | Failures should not be allowed to be taken away from events; If you keep warm publicsher, you must state whether snapshot is still credible |
| C11 | hydration                  | A long await            | Here you go.                                                           | When combining the sourcecursor with the buffer, without losing the event, without creating a permanent Gap                                 |
| C12 | command sendText           | warm                    | `waitForSessionIdle` Five seconds after the clock. Turn. End of night. | New command cannot be mistaken or wrongly killed                                                                                            |
| C13 | command sendQueuedNow/edit | warm                    | Stop / Foreground export id replacement                                | Old stop can only noop, cannot abort for new execution                                                                                      |
| C14 | projection commit waiter   | raw gap                 | 25 seconds late for missing events after timeout                       | Waiter failed solid, late event cannot apply                                                                                                |
| C15 | physical wire              | I'm on my way.          | 30 seconds assembly timeout after arrival                              | fail-closed Only unlocked by actual recovery, old line piece does not pollute new generations                                               |
| C16 | UI conversation store      | live                    | runtime restart / proxy replace / old subscribe ACK Late.              | \_Other Organiser ACK; New Subscription is correctly followed clientMode/deliveryKind                                                       |
| C17 | UI restore                 | resume→read             | Second time, restore, finish first, first time late.                   | The old snapshot cannot overwrite a new source                                                                                              |
| C18 | provider/model             | cold resume             | registry sync with resume/command Intersect                            | No backsliding.                                                                                                                             |
| C19 | remote workspace           | cold                    | Same path, different workspaceIdentity Side by side                    | session, READY Cache, owner without workspace                                                                                               |
| C20 | usage/query                | More workspace activity | First client dispossess / place                                        | Choose a healthy child; Do not consider salé clint as anathoritative                                                                        |

## 5. Order of implementation of testing

### Phase A: Pre-confirm two confirmed failures

1. Add the R1 probe. `v4-gateway.test.ts` First. `it.fails` Or separate audit fixure from recording the status quo and avoid mistaking "empty" as a normal return.
2. Add the R2 probe. `v4-cold-resume.test.ts`, assert the same as the session `createPixCodeApp` Number and finality; The test should fail before we discuss it. per-session The repair design of the act owner.

### Case B: complete timeout /

Use deferred gate + make timers, without relying on real 10 seconds/25 seconds/30 seconds:

- gateway: READY All staggered rankings of, hydration, deactivate, dissose;
- Services: Accusations of V4 query `timeoutMs`, and whether post-timeout processmanager has been eliminated;
- UI: assembler/recovery Deadline, Runtime General, Replace Later ACK/Old frame.

### Phase C: Limited State Arrangement and Properties Test

For each session, only the following limited dimensions are specified:

```text
runtime = cold | activating | warm | hydrating | disposed | replaced
entry   = resume | subscribe | query | command | attachment
event   = resolve | reject | timeout | abort | disconnect | deactivate | restart
client  = desktop-continuous | web-remote-replayable
```

First, a single session, with a maximum of two simultaneous entrances; Plus remote education and child session. Each row only checks non-variant, not more invisible internal time series. Get these dimensions in, if you need them. `packages/formal-proof` But I don't want to `context.sessions`, READY And CommandInbox merges into an abstract state.

## 6. Non-variant acceptance and acceptance

- The same. `workspaceKey + sessionId` At any given time, at most one runtime owner.
- cold READY Seen before finished READY It's... query/command Do not enter old ComandInbox; READY Failure does not create `unknown` or empty protection.
- The user read error can be distinguished from "doesn't matter"; Logs only diagnose and do not change the wrong semantics.
- timeout/abort/disconnect The old content does not create publicsher, advance review or initial frame.
- `desktop-continuous` Keep direct continuous; `web-remote-replayable` Passes only snapshot/gap/resync Restore.
- Workspace always uses quarantine. `workspaceIdentity?.trim() || workspacePath`, the path is used only for the execution of cwd.
- Every timeout has an owner, budget, cancellation of dissemination and late results processing; You can't rely on the default of three minutes.

## 7. Current validation records

- `node scripts/check-workspace-freshness.mjs`\_: adopted; Current branch relative `origin/main` ahead 31 / behind 3.
- Runn `v4-gateway.test.ts` + `v4-cold-resume.test.ts`: the current baseline has 4 failures (3 of which sendText I'm sorry, I'm sorry. These failures were not introduced, but remote education that was associated with C19 Directly, it needs to be attributed separately.
- Rund R1, R2 deferred/True sqlite probe: all are expected to expose current realization problems; The temporary test has been deleted, and this time no changes to the running time code have been made.

## 8. C01–C20 Implementation results (2026-08-28)

This round is carried out on a limited case matrix and does not claim to be exhaustive in all Promise micro-time sequences. Adding a new probe only temporarily adding a corresponding test file locally and deleting it after running; The existing test files are running in full at the relevant entry level.

| Case | Actual results                                | Evidence/conclusion                                                                                                                                                                                                       |
| ---- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01  | Exposure competition.                         | Two of the same. `sessionId` , the lgacy resume creates two apps. Confirm R2.                                                                                                                                             |
| C02  | Exposure competition.                         | With a different person. `runtimeModel` 2 apps created by the co-issue; Model configuration is not a substitute for action owner.                                                                                         |
| C03  | Exposure semantic error                       | cold hydration reads error but returns a successful snapshot; Confirm R1.                                                                                                                                                 |
| C04  | Pass.                                         | Desktop continuous corresponds to a cell phone that is available and sends subscribe only once to act, the first snapshot.                                                                                                |
| C05  | Exposure competition.                         | Activity not yet completed `disposeSession`, old conversion still creates publicsher and returns snapshot; Confirmed. R4/C05.                                                                                             |
| C06  | Pass.                                         | `rowsRange‖subscribe` and READY Medium command/query Shares existing date, no duplicates of activity.                                                                                                                     |
| C07  | Adopted but required to maintain the contract | I can't believe it. READY Back on registration `proto.sessionNotFound`; This is the current synonym for "start flash" and not for automatic waiting.                                                                      |
| C08  | Pass.                                         | `attachment/begin‖subscribe‖command` (a) A common event; Begin does not wait for the hydration border to be fixed.                                                                                                        |
| C09  | Pass.                                         | `attachment/read` Yes. detached/cold Waiting for the host event + prevention.                                                                                                                                             |
| C10  | Exposure semantic risk                        | The permanent reading failure of warm publicsher was swallowed and returned snapshot while recording `v4.hydrate` Errors; The effect is less when the text is not emptied, but the error/success cannot be distinguished. |
| C11  | Pass.                                         | hydration await window live queue/stream will merge back into the program, seq to keep the monotonous.                                                                                                                    |
| C12  | Pass.                                         | `waitForSessionIdle` Five seconds passed, no re-issuance. The old lock does not miss a new turn.                                                                                                                          |
| C13  | Pass.                                         | stop/foreground Exception id replaces protection case to guard against theft.                                                                                                                                             |
| C14  | Pass.                                         | 25 seconds after time fixes the situation, late for raw event no longer applies.                                                                                                                                          |
| C15  | Pass.                                         | PHYsical fire 30 seconds assembly timeout recovery/fail-closed Example adopted.                                                                                                                                           |
| C16  | Pass.                                         | UI session data player discards old generation after runtime restart / transfer location ACK/frame.                                                                                                                       |
| C17  | Partially passed                              | Restore help returns matching results each of the two transactions; But it's not shared by itself, owner, and can't prove to the top. store/broadcast No old snapshot overwrite.                                          |
| C18  | Pass.                                         | Use examples of the order, model switch caches, and stale model protection.                                                                                                                                               |
| C19  | Partially adopted                             | UI/Service Level Remote `workspaceIdentity` (a) The use of isolation as an example; cold-resume Remote integration+ sendText It's still a failure of the branch.                                                          |
| C20  | The issue of low-risk exposure options        | usage binds any first active client; The client requested failure when it was asked to dissose and did not automatically switch to the second health client.                                                              |

Additional timeout check: `PROTOCOL_V4_LIMITS.conversationQueryTimeoutMs=10_000` There are still no consumption points; `PixCodeProtocolClient` the default request watchdog test confirms the actual default value is 180 seconds. So R3 is static confirmation of contractual gaps that have not yet taken the real 10 seconds to wait for a slow query integration test.

Summary of actual tests for the current round:

- Bootstrap 7 related files: 246 files, 242 passed, 4 failed (3 cold input) sendText One stale retry/file rewind); Add C01/C02/C03/C05/C07/C08/C10 The probe is exposed/passed by the above watch.
- Servicees associated with 4 files: 118 passed.
- UI Related 6 Documents: 172 passed; And... C17 Temporary deferred probe passed.
- shared/client/task-index Related 4 documents: 126 passed.

So for now, we should put R1, R2, R4/C05 Consider it a re-emergence defect. C10, C20 Considers it a risk that requires product semantic decision-making, C19 The remote sendText Failed to separate the attribution from this resume contest.

## 9. R1, R2, R4/C05 Repair design (pre-achievement)

### 9.1 Status owner and boundary

Status does not focus on V4 gateway, nor does it go to renderer. The life cycle and projection recovery at the time of operation are two different sets of machines:

```text
workspaceKey + sessionId
        │
        ▼
┌──────────────────────────────┐
│ SessionActivationRegistry │ CLI/protocol server, shared legacy + V4
│ idle → activating → active    │
│       ↘ failed / cancelled    │
│ flight: promise + generation  │
└──────────────┬───────────────┘
               │ activation result (unique runtime owner)
               ▼
┌──────────────────────────────┐
│ V4 projection gate │ gateway, only responsible for ready/hydration
│ idle → hydrating → ready      │
│       ↘ failed / cancelled    │
│ publisher / raw seq / buffer  │
└──────────────────────────────┘

deactivate / dispose
        │
        └─ invalidate generation + abort
             └─ The old continuation can only noop / reject after checking the token
```

| Status                                 | Authority position                                                                          | Responsibilities not to be undertaken                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Runtime is activated, record/app owner | `context.sessions` + `SessionResidentPool`by `SessionActivationRegistry` Serialized Writing | Quetta. `readyFlights`, UI pending overlay             |
| Co-ordination of activities            | protocol server/bootstrap Shared `activationFlights`♪ And, key ♪ `workspaceKey + sessionId` | Only on V4 Gateway `session/resume` I'll go around.    |
| V4 hydration/READY                     | Quite a lot of work. `readyFlights`, publisher/raw sequence                                 | Reverse to determine whether runtime exists            |
| durable history                        | persisted session/event store                                                               | Use reading failure as an empty array                  |
| command admission/idempotency          | CLI `CommandInbox` + durable command facts                                                  | renderer ACK Or create a second line of self-building. |
| UI Old Request Filter                  | UI Local generation/pending overlay                                                         | As session/runtime The source of the truth             |

`workspaceKey` Must be unified `workspaceIdentity?.trim() || workspacePath`; Remote workspace and cross-cutting `workspaceIdentity` and `remoteSessionId` can't just use a path or naked `sessionId` Do act key.

### 9.2 R1: hydration must fail

Current `performHydration` Take it. `loadPersistedEvents` The anomaly is converted to a successful empty program. This will disguise the reading failure as "history is really empty" and get it to the subscriber. `ack.mode=snapshot, revision=0`.

Recovery contract:

1. `performHydration` Keep original error because, convert to tape session/key @title: pic.twitter. co. wikipedia You can't go back. `events: []` As the wrong end of the loop.
2. Gateway for each key record `idle | hydrating | ready | failed | cancelled` And promotion. **Same flight**, without creating public space, without writing, without advancing; Next request to try again with a new source.
3. The "successful empty result" and "reading failure" of the durable store must be distinguishable in the semantics of type, log and wire. Logs only make diagnostics and cannot rewrite protocol results.
4. If there is a healthy warm publicsher, whether or not to allow the return of the old snapshot must be written into the call contract: the entry that requires a freeable read should still fail; There can be no unconditional misadventure. desktop `continuous` With Mobile `replayable` We're all on the same page. fail-closed Boundary.

### 9.3 R2: Put in action single-flight \_Other Organiser

Current `activateSessionForResume` Yes. `waitForDeactivation` There is no sharing between permanent reading and materialize, two legacy resume to see "no record" at the same time, creating apps, one last time `context.sessions.set` Covered the previous one.

Recovery contract:

1. Add bootstrap/protocol Server Level `SessionActivationRegistry`(or equal sharer), API At least. `ensureActivated(key, hints, signal)` and `invalidate(key, reason)`.
2. `ensureActivated` For the first time. `await` Synchronise Before `get-or-create` flight; Follow-up caller can only await the same promise. Full execution within flight: waiting for description `context.sessions` → load/materialize • Registration record/app → `resume`.legacy `session/resume`, V4 cold gate, attachment/host Bridge must call this entrance.
3. Finely only. identity/generation Check to clean up map, old flash cannot clear the new flash. Failureed project; Allows the next request to be retried with a new flash.
4. Side by side `runtimeModel` hint no more last-writer-wins. The proposal was given as non-binding; No action caller at first determined by the first action caller for subsequent conflict not to rewrite active runtime (add typed if products require visible feedback) `session.activationConflict` fault). The policy is to fill in the protocol spec and test.
5. If an action succeeds and if the activity is found to be invalid, the app cannot be registered as the current owner; Response best-effort close/cleanup New app and return to the waiting party cancelled/stale And not leave an invisible runtime leak.

`readyFlights` Still possible, but it is only a "activation +hydration V4 projection barrier"; Can't be the second runtime owner, or Gateway itself materialize session.

### 9.4 R4/C05 Cancel, intergenerational and late submission

Current `ColdSessionResumeCoordinator.clear()` Only map, without canceling the base Promise; `disposeSession`/`deactivateSession` And there's no way to make it right. activation/hydration , and so the old submission can recreate the publicsher and send the snapshot.

Recovery contract:

1. Activation and hydration flight `{ operationId, generation, AbortController, state }`.`disposeSession`, `deactivateSession` and gateway dispose first call share `invalidate(key)`, delete publisher/buffer Waiting for birth.
2. Check before and after each await with side effects token: at least overload finished, buffer created, `ensurePublisher`, `hydratedSessions`/`rawSequenceStates` Writing, intimate crime flush. Token noncurrent only noop/reject.
3. I can pass it. `AbortSignal` It's... host/store/app API Pass the signal; When a third party Promise cannot cancel, general check remains the necessary security fence.
4. Subscriptions must receive typed when action is incomplete cancelled/disposed Error, cannot successfully return snapshot. If the bottom app is created after the bottom, action owner must close it, and the old finally cannot touch the state of the new generation.
5. `clear()` It's not just about doing it. `flights.clear()`; At least press key to cancel and mark all flashes, and clean-up actions must be matched with flight activity.

### 9.5 Order of achievement and necessary testing

First, the current temporary probe is fixed into permanent tests and then modified to:

- R2: Duplication C01/C02(same/different mode), assert that app creation is determined by 1 and only conflict activity.
- R1: C03/C10 Reading failure must be recaptured and nil frame/revision Writing; New generation can be successfully retried after repairing the store; The history of success remains a normal return.
- R4/C05_Other Organiser activation/hydration Execute every wait window before and after dispose/deactivate/dispose Gateway, claiming no publicsher, no initial frame, no old map writing, no status runtime leak; Overwrite also the order of the old flight finally later than the new flight.
- Return: desktop `desktop-continuous` with web `web-remote-replayable` ♪ We're going to be the first ♪ ♪ We're going to be the first ♪ FIFO Both take the same action owner, without spreading replayable semantics into the main link of the desktop.

This should be done by supplementing the single test/integrated test above and by modifying the time-of-operational code; Run after completion `pnpm typecheck`,`pnpm lint` and affected E2E.
