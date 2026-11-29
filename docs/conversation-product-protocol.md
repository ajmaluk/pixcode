# Conversation Session Product Protocol (Current Spec)

Updated: 2026-07-15

This document is the current product protocol for V4 conversation. The schema follows `packages/shared/src/pixcode-protocol-v4/`, CLI adjudication and projection follow `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`, and UI consumption follows `packages/ui/src/v4/`. The old `@pixcode/protocol`, legacy task stream, and renderer conversation reducer exist only in historical documents or the compatibility layer and must not override the semantics in this document.

Goal: define conversation session product behavior as a stable protocol so product, development, QA, and E2E discuss state, actions, adjudication, side effects, and evidence in the same language. This document defines only the protocol layer; it does not expand the full rule table or declare automation coverage complete.

This document preferentially integrates the common semantics in existing documents; where existing documents already conflict, it does not silently choose a side but places the issue in "Boundaries to Confirm". After confirmation, the rule table, case catalog, and coverage matrix are written back.

## Source Documents

| Document                                                                                                                   | Current responsibility                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------ |
| [conversation-protocol-declaration.md](./conversation-protocol-declaration.md)                                             | Pre-V4 terminology and adjudication history; not a current implementation basis on conflict              |
| [conversation-product-state-space.md](./conversation-product-state-space.md)                                               | State-space and guard-pruning method; specific fields follow the V4 schema                               |
| [conversation-session-case-catalog.md](./conversation-session-case-catalog.md)                                             | Existing natural-language case catalog, containing current accepted, undefined, and extended cases       |
| [testing/conversation-session-e2e-coverage-matrix.md](./testing/conversation-session-e2e-coverage-matrix.md)               | Automation coverage matrix; states evidence status only and is not the first source of product semantics |
| [testing/conversation-session-compact-decision-worksheet.md](./testing/conversation-session-compact-decision-worksheet.md) | Decision worksheet for compact faults and pendingAction                                                  |
| [testing/conversation-session-fork-cross-product-matrix.md](./testing/conversation-session-fork-cross-product-matrix.md)   | Fork-specific matrix converging fork eligibility, history boundaries, and future state inheritance       |
| `packages/shared/src/validationAppSettings.ts`                                                                             | app setting `pixcodeInteractionBehavior = queue                                                          | guide` validation and defaults |
| `packages/shared/src/pixcode-protocol-v4/`                                                                                 | Current schema for command, snapshot, delta, topic, and ACK                                              |
| `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`                                                             | Current source of truth for command inbox, guard, projection, topic publishing, and recovery             |
| `packages/ui/src/v4/ConversationComposer.tsx`, `conversationStatusPanelModel.ts`, `SessionPane.tsx`                        | Composer controls, stop/status panel, command dispatch, and projection consumption logic                 |
| `packages/formal-proof/src/model.ts`                                                                                       | Current formal enumerator prototype, as a protocol executability reference                               |

## Protocol Shape

The conversation session behavior protocol is defined by the following adjudication function:

```text
ProductContext x InputEvent x TargetObject -> Guard -> Decision -> Effect -> Evidence
```

Meaning:

- `ProductContext`: the product context observable in the session before the user action occurs.
- `InputEvent`: a user action or system asynchronous event.
- `TargetObject`: the object an action applies to, such as composer, queue item, assistant turn, or user query.
- `Guard`: the product rule or pruning condition matched by the current combination.
- `Decision`: the product adjudication result.
- `Effect`: state transitions, data changes, UI feedback, and forbidden side effects.
- `Evidence`: UI, store, protocol, network, file, or log signals proving the adjudication correct.

The protocol is not a linear flowchart. The user's next GUI step is unpredictable, so candidate combinations are enumerated first and then adjudicated by guards. The case catalog and E2E can be derived only from confirmed guards/effects and cannot replace the product protocol in reverse.

## State Ownership and Product Projection

The conversation's core product state is now governed by the backend source of truth: the CLI / agent runtime maintains the canonical transcript, runtime work, command inbox, and conversation product projection; the UI retains only local interaction state that cannot be backend-owned or must respond immediately.

The projection here is not a "virtual GUI" or DOM state. It is the conversation product view the CLI/runtime provides to renderer/web after normalizing the transcript, runtime facts, and product guards. It answers "what is this turn, where does the timeline go, which actions are available, has the session ended, how should input be routed", not "which panel is expanded, where is the scrollbar, what is the mouse hovering".

```text
CLI / agent runtime
|-- canonical transcript
|   |-- messages[]
|   `-- parts[]
|-- runtime facts
|   |-- activeWorks[]
|   |-- backgroundWorks[]
|   |-- pending permissions / elicitations
|   `-- active turn / compact / goal / fork facts
|-- command inbox
|   |-- accepted commands
|   |-- running commands
|   `-- failed / rejected / duplicate commands
`-- conversation product projection
    |-- turns[]
    |-- rows[]
    |-- timeline events
    |-- action availability
    |-- input routing
    `-- session control
          |
          | @pixcode/shared/pixcode-protocol-v4 semantics
          v
Host / service
|-- trusted connection context
|-- owned-subscription routing
|-- owner / lease / stale-run routing
|-- continuous / replayable recovery facade
|-- latest projection cache (soft state)
`-- no new conversation semantics
          |
          | @pixcode/rpc transport
          v
Renderer / Web UI
|-- render projection
|-- send user intents as commands
|-- optimistic overlay before ACK
`-- local-only UI state
```

The current conversation schema lives in the `pixcode-protocol-v4` module of `@pixcode/shared`. The old `packages/shared/src/pixcode-protocol/index.ts` still serves non-V4 compatibility surfaces but is not an entry point for new V4 conversation product semantics. `@pixcode/rpc` is responsible only for channels, call/listen, request/response, connections, logging, and telemetry, and owns no conversation product semantics. `productTurnId`, phase, actions, inputRouting, revision, seq, and command ACK belong to the V4 protocol/projection, not RPC.

| Layer               | Content it should own                                                                                                 | Content it should not own                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| CLI / agent runtime | transcript, turn/runtime identity, active/background work, command guard, conversation projection                     | DOM, scrolling, hover, panel expansion                                             |
| Host / service      | Trusted connection context, owned subscription routing, owner/lease, continuous/replayable recovery, projection cache | Adding or modifying conversation product adjudication, a second conversation queue |
| Renderer / Web UI   | draft, cursor, scroll, hover, focus, panel open, optimistic pending/stopping overlay                                  | Turn grouping facts, timeline ownership, session endedness, action availability    |

### Projection Shape

The Conversation Product Projection is already the UI's authoritative input. New product semantics must land in the projection first, rather than being inferred in the renderer from message array positions and local flags.

```ts
interface ConversationProductProjection {
  projectionVersion: number;
  revision: number;
  eventSeq: number;
  generatedAt: number;
  session: ConversationSessionProjection;
  turns: ConversationTurnProjection[];
  rows: ConversationRowProjection[];
  activeWorks: ConversationActiveWork[];
  backgroundWorks: ConversationBackgroundWork[];
  queue: ConversationQueueProjection;
  pendingCommands: ConversationCommandState[];
  actionAvailability: ConversationActionAvailability;
  inputRouting: ConversationInputRouting;
}
```

`rows[]` is the product-layer index solving turn loss and timeline misalignment. The UI should render conversation by rows rather than re-guessing user/assistant/timeline boundaries from flat `messages[]`. When old data lacks strong anchors, the compatibility layer may generate fallback rows, but fallbacks are only for historical recovery and cannot serve as the new data protocol.

Pagination metadata likewise describes only the current active branch: `totalCount` is the active branch's total ordered row count, and `firstRowId` is the active branch's first row in total order, not the smallest `rowId` this session ever allocated. `rowId` allocation stays monotonic and may leave gaps after rewind; when `row.removed(fromRowId)` trims from `firstRowId` or earlier and thus trims the whole active branch, the reduction result must zero `totalCount` and clear `firstRowId`, and the new branch's first `row.appended` later establishes a new `firstRowId`. The UI's "load earlier" may indicate only that the active branch truly has an unloaded prefix; interpreting old branches or rowId gaps in append-only storage as pageable history is forbidden.

```text
projection.rows
|-- turn:t1/input:user-msg-1
|-- turn:t1/assistant:msg-2
|-- turn:t1/worklog:compact-op-1
|-- turn:t1/post:goal-target-a-iteration-1
`-- turn:t2/assistant:msg-9              # background model-only wake forms its own turn, with no visible user trigger row
```

### Persistent Authority, Canonical Facts, and Addressable Identity

The conversation's persistent authority is fixed as `message`, `part`, session metadata, and goal state; projection rows, renderer stores, in-memory eventStore, `rowId`, and DOM order are not second authorities for those facts. Live events and cold hydration must first normalize into the same set of canonical facts, then a single resolver/materializer generates turns, rows, actions, and command targets:

```text
live SessionEvent --------------------\
                                       +-> CanonicalFact[] -> resolver -> projection
cold message/part/session/goal facts -/
```

- Persisted body text, timeline, session metadata, and goals follow persisted facts; live supplements only in-flight/ephemeral facts not yet persisted, deduplicated by persisted entity keys.
- `rowId` is used only for display, virtual scrolling, and diff within one projection/materialization; it may change after refresh, cold restore, fork, or rewind and must not serve as the business target for edit/retry/fork.
- An actionable row must carry both a stable `entityId` and `productTurnId`; command payloads address by stable entity identity, and the CLI atomically generates `row.actions` and command targets at the same revision.
- Live/cold equivalence compares not only visible text but also canonical entities, turn ownership, action availability, command targets, goal intent, and final session metadata.
- Model-request cancellation caused by user stop belongs to `completed(interrupted)`, not `TurnError`. Even if the underlying assistant message persisted an `error` to retain provider debugging information, its typed cancellation code/result must normalize to `TurnComplete(cancelled)` during cold hydration; standard cancellation errors generated by PixCode itself in historical data need compatibility recovery. Rebuilding cancellation as `phase=error` or filling `control.lastError` solely because `assistant.info.error` exists is forbidden.
- Desktop `continuous` and mobile `replayable` may have different intermediate frames; after both ends converge, canonical facts and terminal projections are field-identical. That delivery difference does not expand into repeated terminal permutations for every product case.

### Command and ACK Model

Session actions initiated by Renderer/Web should be expressed as command intent rather than directly modifying local conversation facts. The CLI/runtime adjudicates by current projection revision, guard, and idempotency key, returns an ACK, and closes out the UI through subsequent projections/events. The host may route commands by owner/lease but cannot build another accepted input queue outside the CLI.

```text
UI local intent
  -> command(commandId, clientId, baseRevision, type, payload)
  -> transport by @pixcode/rpc
  -> host attachment injects {connectionId, trusted clientMode}
  -> guard / dedupe / enqueue / execute in CLI CommandInbox
  <- ACK accepted | rejected | stale | duplicate | failed
  -> projection revision increases
  -> UI reconciles optimistic overlay with projection
```

| ACK         | Meaning                                                                                                       | UI result                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `accepted`  | The command has entered the authoritative command inbox or executed immediately                               | Retain the optimistic display and wait for projection confirmation                                |
| `rejected`  | The current guard explicitly rejects the command                                                              | Remove the optimistic display and show the reason given by the protocol                           |
| `stale`     | The command is based on an outdated projection and must refresh before retrying or asking the user to confirm | Fetch the latest projection; do not silently replay non-idempotent actions                        |
| `duplicate` | The same `commandId` has already been processed                                                               | Use the existing processing result, avoiding duplicate messages or duplicate stops from resending |
| `failed`    | The command was accepted but execution failed                                                                 | Show the error per the fault catalog and retain recoverable state                                 |

Every command that changes conversation must have an idempotent identity: `commandId`, `clientId`, `sessionId`, optional `baseRevision`, and a business target. `clientMode` is trusted-injected by the host attachment; the UI must not choose it itself. Under second-level Web paths, UI staleness is allowed; not every renderer local state must sync in real time. The correctness boundary is that `revision + eventSeq + snapshot/projection` can close the UI back out to the authoritative state.

### Connection, Subscription, and Recovery Boundaries

Desktop windows (including SSH/WSL/Docker) always use `desktop-continuous`; mobile `/remote` and Web remote always use `web-remote-replayable`. Both may subscribe to the same session, but each attachment has a host-assigned independent `connectionId` and independent subscription registry, and UI-facing subscribe cannot overwrite the profile.

```text
Desktop attachment A (continuous) ── sub-a ──┐
                                             ├─> CLI's single projection/event log
Mobile attachment B (replayable) ── sub-b ──┘

frame(subscriptionId=sub-a) -> only port A
frame(subscriptionId=sub-b) -> only port B
port B saturated/resync      -> does not affect A
```

Downstream frames must be delivered only to the owner port by `subscriptionId`; workspace broadcast followed by clients discarding others' frames is forbidden. A snapshot replaces wholesale; late frames with `toSeq <= localSeq` are silently discarded; a gap triggers only one in-flight resync, and resume breaking again escalates to a forced snapshot. After attachment rebuild or a CLI runtime epoch change, resubscription is automatic. Relay/main only pass through RPC payloads and connection-level `saturated/drained` signals and hold no conversation business state such as sessions, streams, queues, or snapshots.

Cold-restore session identity comes only from the host-trusted-injected `workspace`: `conversation/subscribe`, read-only queries that cold-restore when the runtime is not in memory (`rowsRange`, `plans`, `fileChanges`, `fileRewindPreview`, attachment reads and upload start, workflow run read surfaces), and command envelopes all carry an optional `workspace` that the renderer does not pass. The CLI cannot rebuild identity from the stored cwd: a managed worktree session's key is the project and its cwd is the worktree (`docs/git/worktree.md` §9.3). The host injects only for local workspaces.

On ACK loss or reconnect, the UI reconciles through `commands/query` (at most 64 `{sessionId, commandId}` per call). The CLI looks up in fixed order "in-memory LRU -> transcript/message anchor -> timeline marker -> fork child metadata -> discarded input ledger -> unknown"; queries and execution for the same key share single-flight, avoiding the query window inducing duplicate execution.

When the same `commandId` is already executing, both duplicate requests and `commands/query` wait for that in-flight command's same final-result promise; returning an admission ACK lacking `result` early is forbidden. Whether the outcome is accepted, failed, or noop, that session's admission FIFO is released only after the promise settles, and exception paths must also release it to avoid deadlocking later commands.

```text
first request ── execute once ──> final ACK(result=child-X) ──> release session FIFO
duplicate    ── await same promise ─────────────────────────> duplicate(result=child-X)
commands/query ─ await same promise ────────────────────────> accepted(result=child-X)
```

## Product Context

### Session Phase

| Value                    | Meaning                                                                                                                                                                                         |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft`                  | No formal session has been created yet; the user is still typing the first query                                                                                                                |
| `prewarming`             | The first submission has been made; the session is preparing or the first round has not entered stable running                                                                                  |
| `running`                | The current session has an active foreground turn or completion-blocking active work executing, including assistant/tool/foreground subagent/compact/goal verifier/goal continuation/turn-steer |
| `completed(success)`     | All completion-blocking active work of the current session has closed out normally and the next action can be accepted; background work may still be pending                                    |
| `completed(interrupted)` | User stop or an equivalent interruption has terminated completion-blocking active work and the next action can be accepted; background work may still be pending                                |
| `error`                  | The session is in an error state; specific recovery semantics are defined by the fault catalog                                                                                                  |

`compacting` and `goalVerifying` are not top-level phases on par with `running`; they are active work kinds inside `running`. Where this document needs those contexts later, it uses `activeWork.kind=compact` and `activeWork.kind=goalVerifier`.

There is no independent `paused` product state. After generation is stopped, the current session's completion-blocking active work must terminate before entering `completed(interrupted)`; if the queue has messages, the queue is retained with `autoDrain=false`. Background-only cancel is not a session stop.

### Active Work and Completion Gate

Whether a session is complete cannot be judged only by whether the assistant stream ended, but by whether the session-owned completion-blocking active work set is empty. In this document, `activeWork` by default means foreground work that blocks `sessionEnded`; background bash and background subagents are session-owned background work and do not block session completion.

A conversation session can be understood as the folder below. Every item under `foreground-work/` belongs to the current session's completion gate; only after that directory empties can `sessionEnded` be `true`. `background-work/` still belongs to the current session but does not lock the session in running.

```text
session/
|-- identity-and-config/
|   |-- sessionId
|   |-- workspace identity
|   |-- provider/model/thought config
|
|-- queue/
|   |-- deferred sendText
|   |-- deferred sendGoalCommand
|   `-- other future input allowed by guards
|
|-- foreground-work/                  # decides sessionEnded
|   |-- primary-turn/
|   |   |-- assistant/model stream
|   |   |-- tool calls and blocking requests
|   |   `-- tool results
|   |
|   |-- subagents/
|   |   `-- foreground subagent
|   |
|   |-- compact/
|   |   |-- manual compact
|   |   `-- auto compact pendingAction
|   |
|   |-- goal/
|   |   |-- goal verifier
|   |   `-- goal continuation
|   |
|   `-- turn-steer/
|       `-- guide-mode follow-up not yet drained
|
|-- background-work/                  # does not decide sessionEnded
|   |-- background bash
|   `-- background subagent
|
|-- continuation-inbox/
|   `-- backgroundResult -> synthetic user input for a future foreground run
|
`-- lifecycle/
    |-- draft
    |-- busy: prewarming/running while foreground-work/ is not empty
    `-- completed(success/interrupted) once foreground-work/ is empty
```

| Completion-blocking Active Work | Meaning                                                                                                          | Completion gate                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `primaryTurn`                   | The main assistant turn, model stream, tool calls, or blocking requests triggered by the current user input      | Receives normal completion, failure close-out, or stop-interruption close-out          |
| `foregroundSubagent`            | Subagents and child requests spawned by the main turn that must be summarized within the current assistant round | Foreground subagent completes, fails, or is terminated by stop                         |
| `compact`                       | Manual compact or auto compact compression requests and pendingAction pre-maintenance                            | Compact completes, noops, fails, or is terminated by stop                              |
| `goalVerifier`                  | Goal target achievement verification requests                                                                    | Verifier returns pass/notSatisfied, fails, or is terminated by stop                    |
| `goalContinuation`              | The next execution path automatically continued after an unmet goal                                              | Continuation completes, enters the next round of active work, or is terminated by stop |
| `turnSteer`                     | Follow-up guidance submitted to the runtime in guide mode but not yet confirmed drained                          | Confirmed by the runtime, rejected, fallen back to queue, or closed out by stop        |

| Background Work                | Meaning                                                                          | Product close-out                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `backgroundBash`               | Bash/process work spawned by the main turn but declared to run in the background | Does not block `sessionEnded`; produces a background result on completion                |
| `backgroundSubagent`           | Subagents spawned by the main turn but declared to run in the background         | Does not block `sessionEnded`; produces a background result on completion                |
| `backgroundResultContinuation` | Follow-up input triggered after a background result returns to the main session  | Enters `continuation-inbox`; may start a new foreground run or queue in busy/held states |

`BackgroundTaskStarted/Updated/Completed` must carry the runtime-adjudicated `taskKind: "bash" | "subagent"`; `toolName` retains only tool-source and legacy-event compatibility uses and is no longer the product-classification authority for new projections. When compatibilizing old events, historical aliases such as `Agent`, `Task`, and `subagent` must be recognized through the same legacy resolver; reducers, services, and UI are forbidden from each maintaining their own string judgments. `backgroundWorks[].kind`, cancellation capability, and UI icons all materialize from this canonical fact, ensuring the terminal classification is consistent between desktop continuous and web replayable snapshots.

Both `completed(success)` and `completed(interrupted)` require completion-blocking `activeWork=empty`. If a foreground subagent, compact, goal verifier, goal continuation, or unclosed turn-steer remains when `assistantComplete` arrives, the session is still busy, cannot enter completed, and cannot open completed-only operations. Background bash/subagents do not participate in this completion gate; they still belong to the parent session but are exposed only through `hasBackgroundWork`, the background drawer, or the continuation inbox.

After a background result returns to main, the provider perspective may use `role=user` as the next round's input, but the product/protocol layer must retain equivalent information such as `origin=backgroundResult`, `backgroundSource=bash|subagent`, and `humanAuthored=false`. It is not a user-handwritten query and cannot automatically inherit the entry semantics of edit user query or ordinary retry; if it has already materialized into visible transcript before the fork point, it participates in fork as ordinary stable history, otherwise a pending background result is not copied to the fork child.

Ordinary retry must first lock the latest `assistantText` across the whole timeline, then check whether the same product turn has canonical user input with `origin=realUser`. Model-only/synthetic turns such as background results, goal continuations, and mailbox turns do not show ordinary retry even when they become the latest assistant; at that point an earlier assistant triggered by a real user also cannot regain retry. Only after the next real user input completes a new assistant turn does retry transfer to that new latest turn.

```text
Real user Q1 -> assistant A1 [retry]
                       |
                       +-- background completes -> synthetic wake -> assistant B1
                                                     |             |
                                                     |             +-- no retry
                                                     +-- A1 no retry (not revived by fallback)

Real user Q2 -> assistant A2 [retry]  # A2 becomes the new latest assistant across the whole timeline, and has a realUser cause
```

When a background result triggers main to continue running, the UI's "how long has it worked" drawer uses a new foreground work interval and does not merge background waiting time into the previous assistant interval. The product feel may be "the session suddenly started again", but state-wise it is a new foreground run triggered by the background result.

In this document, `sessionBusy` means `prewarming`, `running`, or any context with completion-blocking `activeWork!=empty`. When only `backgroundWork!=empty`, `sessionBusy=false`, and completed-only operations may open according to their own guards.

### Session Endedness and Input Routing

`sessionEnded` is a product-state derived value that answers only one question: whether the current composer input can immediately become the next active turn. It does not redefine agent/runtime hook trigger timing, nor treat any hook as a product completion gate. It must come from CLI/agent runtime facts or a host/service normalized projection of those facts; the UI cannot judge it solely from the assistant text stream, timeline bars, or local `streaming` state.

| Determination        | Condition                                                                                                                        | Product meaning                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `sessionEnded=false` | `prewarming`, `running`, or any completion-blocking `activeWork!=empty`                                                          | The current session has not ended; new composer input is future intent and cannot directly start a second active turn               |
| `sessionEnded=true`  | `completed(success)` or `completed(interrupted)`, with completion-blocking `activeWork=empty`; `backgroundWork` may be non-empty | The current session has ended; completed-only operations open, and ordinary input can start the next round according to queue state |

When `sessionEnded=false`, ordinary `sendText` enters the queue by default; if in `running + followupInput.mode=guide` and the turn-steer conditions are met, it is submitted to the runtime under the guide rules, otherwise it falls back to the queue. `sendGoalCommand` likewise enters the queue and only sets or updates the goal when consumed.

`/compact`, fork, edit, and `sendQueuedNow` do not automatically enqueue because `sessionEnded=false`. They must hit their own guards: for example, `/compact` during busy still rejects; `sendQueuedNow` may stop first and then drain only in contexts that explicitly allow preemptive consumption; fork is adjudicated by whether the target assistant turn is stable, not blanket-rejected because the parent session is ordinarily running. `activeWork.kind=compact` maintains an operation lock; `activeWork.kind=goalVerifier` is not an independent operation lock, message-class inputs enqueue as usual, and stop can interrupt the verifier.

### Runtime Facts and Control Projection

Session lifecycle state has three layers. The first is CLI/agent runtime facts and the product projection; the second is host/service transport, owner routing, cache, and replayable recovery; the third is UI rendering and optimistic overlay.

```text
CLI / agent runtime facts + product projection
  |-- activeWorks[]                  # completion-blocking foreground work
  |-- backgroundWorks[]              # background bash/subagent, does not block sessionEnded
  |-- backgroundResult facts
  |-- activeTurnKind
  |-- activeInputId / runId
  |-- compact timeline fact
  |-- goal target / verifier / continuation fact
  |-- foreground subagent fact
  |-- background bash/subagent fact
  |-- pending requests / permissions / tool calls
  |-- sessionEnded
  |-- hasBackgroundWork
  |-- canStop
  |-- stopState: idle | stoppable | stopping
  |-- stopTargetKind
  `-- inputRouting: startNow | enqueue | guide | reject

Host / service transport and recovery layer
  |-- expose latest projection over RPC
  |-- route owner commands
  |-- preserve replayable watermarks / snapshots
  `-- cache but do not invent conversation semantics

UI
  |-- render stable stop button from canStop/stopState
  |-- route composer submit from inputRouting/sessionEnded
  |-- show detail text from stopTargetKind, not from local guessing
  `-- keep local-only draft / scroll / focus / optimistic overlay
```

The fact layer must be produced by the CLI/agent runtime. Host/service may normalize, cache, and forward projections from CLI snapshots, event streams, and replayable gap recovery, but cannot independently define new conversation product adjudication. The UI may show a brief optimistic `stopping` display but cannot declare the session ended; true ended must wait for completion-blocking `activeWorks=[]` or an equivalent `sessionEnded=true` projection. `backgroundWorks[]` can affect only the background drawer, continuation inbox, and background cancellation entry; it cannot by itself change `sessionEnded` back to `false`.

The product control layer lets the UI keep a coarse-grained, stable interaction shell without losing internal detail:

| Field               | Value                                                                                              | Meaning                                                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessionEnded`      | `true` / `false`                                                                                   | Whether composer input is allowed to immediately become the next active turn                                                                                    |
| `hasBackgroundWork` | `true` / `false`                                                                                   | Whether the current session still has background bash/subagents pending; does not decide the main stop button                                                   |
| `canStop`           | `true` / `false`                                                                                   | Whether the current session has completion-blocking active work that user stop can terminate                                                                    |
| `stopState`         | `idle`, `stoppable`, `stopping`                                                                    | The stop button's stable display state; after a click it may optimistically enter `stopping` until the authoritative projection closes out                      |
| `stopTargetKind`    | `assistant`, `tool`, `subagent`, `compact`, `goalVerifier`, `goalContinuation`, `mixed`, `unknown` | Which type of work the current stop will mainly act on; affects only tooltip, logs, analytics, and detail copy, and does not decide whether the button flickers |
| `inputRouting`      | `startNow`, `enqueue`, `guide`, `reject`                                                           | Product adjudication summary for the current composer input; must be traceable to a rule table guard                                                            |

The stop button should not flicker during active-work handoffs such as `assistant -> compact -> goalVerifier -> goalContinuation`. As long as `canStop=true` or `stopState=stopping`, the UI retains the same stop button; `stopTargetKind` changes may update only the tooltip/auxiliary explanation and cannot make the button disappear and then reappear.

`stop` itself remains a session-level user action. After stop is clicked, the CLI/agent runtime executes precisely according to the current completion-blocking active work: assistant output aborts assistant/tool/foreground subagents, compact aborts compact, goal verifier aborts the verifier, and goal continuation aborts the continuation. When only background work is pending, the session's main stop button should no longer display; background bash/subagent cancellation goes through background task control and does not change `sessionEnded`. If the goal target is `active`, any foreground stop must set the target to a non-active paused state; afterward only an explicit resume can reactivate it.

### Stop Priority

`stop` is the highest-priority user action within a session. As long as the current session is not completed, `stop` takes priority over queue drain, guide injection, auto goal continuation, compact pendingAction, and late runtime terminal events.

| Scenario                                        | Protocol                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `running + stop`                                | Terminate the primary turn, tool/blocking requests, all running foreground subagents, goal continuation, goal verifier, and unconfirmed turn-steer                                                                                                                                                                        |
| `running + activeWork.kind=compact + stop`      | Terminate the current compact; manual/auto compact cannot continue writing a success result, and auto compact's pendingAction cannot auto-execute after stop                                                                                                                                                              |
| `running + activeWork.kind=goalVerifier + stop` | Terminate the current verifier; this verifier is classified as `failed(cancelled)` and cannot trigger subsequent pass/notSatisfied actions                                                                                                                                                                                |
| `running + sendQueuedNow`                       | Equivalent to first executing the highest-priority `stop`, waiting for completion-blocking active work to clear, then consuming the clicked queue item; `activeWork.kind=compact + sendQueuedNow` still rejects under the operation lock; `activeWork.kind=goalVerifier + sendQueuedNow` may drain after the stop barrier |
| `stop requested + late terminal event`          | Late foreground subagent/compact/verifier/assistant completion events can only close out the stopped old work; they cannot set the session back to success or overwrite a new round's active input                                                                                                                        |
| `backgroundWork only + stop`                    | The main stop button is unavailable; if the user cancels from the background drawer, it goes through background task cancel and is not equivalent to session stop                                                                                                                                                         |

`stop` is not an ordinary queue item and cannot queue waiting. An implementation may have a brief `stopRequested` marker or UI "stopping" display, but it is not an independent product phase; the final outcome is only `completed(interrupted)` after completion-blocking active work clears, `error` after explicit failure, or a new active turn restarted later.

### Queue

| Dimension         | Value               | Meaning                                                                            |
| ----------------- | ------------------- | ---------------------------------------------------------------------------------- |
| `queue.length`    | `0`, `1`, `2`, `3+` | Length equivalence classes for GUI display and case convergence                    |
| `queue.autoDrain` | `true`, `false`     | Whether the queue head is automatically consumed after the current round completes |

The queue represents future user intent, not completed history. All inputs from desktop or mobile that have been submitted and cannot start immediately during busy/running enter the authoritative FIFO through the same CLI/runtime `CommandInbox` in serial admission order; the desktop renderer-local queue and the mobile host runtime command queue are not V4 second sources of truth. The UI retains only unsubmitted drafts and brief optimistic overlays.

Each queue item must be a self-contained `ConversationInputIntent`, preserving at minimum `sourceCommandId`, `queueItemId`, `clientId`, input kind, original text, attachments, delivery/fallback, admission order, and steer/dispatch state. The queue item, drain/guided event, user row, and transcript message anchor use the same original `sourceCommandId`; edit, promotion, or send-now must not replace it with the operation command's new id.

For example: `running + sendText` may enqueue as deferred `sendText`; `running + sendGoalCommand` may enqueue as deferred `sendGoalCommand`; `running + sendCompactCommand/clickCompact` must reject and cannot enter the queue just because `/compact` is also a slash command. When adding future commands, the rule table must first declare whether each state is `allow`, `enqueue`, or `reject`; `/goal` enqueue semantics cannot be inherited automatically.

Edit, compact, and fork should not rewrite queue content; a fork's new session does not copy the parent queue. Only when the queue is actually consumed does it execute according to the session's latest context, model, and thinking depth at consumption time.

`editQueueItem` modifies the authoritative item's text, attachments, and model/mode/Plan configuration in place, retaining ID, position, kind, client, and source command, and releases the edit lock. During editing, `lockQueueItemEdit` freezes the item (`queueItem.editLock`), and automatic promotion to a frozen queue head pauses; a frozen item rejects send-now/delete/reorder, and `releaseQueueItemEdit` may be released by any end (see [Composer Edit State](ui/composer-edit-mode.md)). `sendQueuedNow` uses `reserve -> stop barrier -> start/promote -> remove`: it removes only after start succeeds; timeout or failure releases the reservation and the original item remains in place; repeated clicks or cross-end competition can have only one reservation owner.

The queue guarantees reliability only within the current CLI process. After a CLI runtime restart, inputs admitted by the previous process but not yet in the transcript enter the discarded ledger, and `commands/query` returns `fault.command.inputDiscardedOnRestart` plus persistent `delivery`. The UI's 24-hour pending-command registry covers only the delivery-unknown window (sensitive interactions store a digest only): a queue/guided projection clears the pending record as soon as it arrives; a restart query's `queue/guide` silently clears the pending record; an `unknown` without an authoritative conclusion retains pending-confirmation clues until an explicit result, authoritative projection, or the existing TTL, and shows no UI error; only a `startNow` that never entered the transcript prompts the user to confirm resending, and automatic recovery or automatic replay is forbidden.

If a background result returns during foreground busy, compact, goal verifier, or held-queue stages, it must first enter `continuation-inbox` or an equivalent deferred queue item. It may appear as `role=user` in subsequent provider requests, but the queue/event must retain `origin=backgroundResult` to avoid being mistaken for a user-handwritten query, mistakenly opening edit, or being copied by a fork child as pending future input.

When a background result truly triggers a model-only wake, both live and cold must create an independent `productTurnId`. That round has no visible user trigger row and displays only its own assistant/work rows; it must not merge into the previous real user round because of runtime-turn reuse, arrival order, or refresh recovery.

### Follow-up Input Mode

`followupInput.mode` defines how ordinary follow-up content the user continues entering from the composer is handled while the same session is `running`. It is not a queue item type, but the routing policy for running follow-ups.

| Value   | Default | Meaning                                                                                                                                                            |
| ------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `queue` | Yes     | Subsequent ordinary text enters the CLI authoritative queue, waiting for the current active turn to complete or the user to explicitly `sendQueuedNow`             |
| `guide` | No      | Eligible subsequent ordinary text enters agent-side turn steering as follow-up guidance for the current active turn; if ineligible, it falls back to the CLI queue |

`guide` mode does not mean an in-flight request already sent to the provider can be rewritten. It only allows submitting the complete input intent to the runtime's turn-steer mechanism and waiting for the runtime to confirm injection, reject, or fall back. When guide is not applicable, attachments are present, compact/verifier is busy, or the runtime rejects steer, it must fall back to the CLI queue with the original fields. Empty, over-limit, or admission/runtime reject must return explicit `rejected/failed` so the UI retains text and attachments. Whether `queue` or `guide`, user input must be retained: it cannot disappear from the composer or temporary state and then be neither in queue/guided row/transcript nor have an explicit `rejected/failed/discarded` result.

After the runtime confirms injection of a guide, the product round is unchanged, but the CLI must close the previous visual work segment in `turnHeader.workSegments` and open a new segment with the guided user's stable entity ID. Multiple guides taken out at the same time (with no main model step between two) open only one segment from the first, and subsequent guides merge into that segment; when a model step exists between two guides, even if that step has no visible row, the latter opens a new segment. The CLI determines boundaries by model step: live closes the current takeout through main model stream events and the main round's `ModelComplete`, cold hydration synthesizes the same stream-start event for each assistant message, and both sides get the same segment. The UI splits visual work segments only by `workSegments[].triggerEntityId` and does not itself judge whether they came from the same takeout; old snapshots lacking a turn header or `workSegments` fall back to "merge when the previous row is already a guided user". The UI displays and collapses "Worked/Working" independently for each segment; this is only a workspace boundary and does not change the final assistant's fork/retry/action ownership.

`followupInput.mode` decides only whether ordinary text in the ordinary assistant running state queues or attempts guide. For contexts such as `activeWork.kind=compact` and `activeWork.kind=goalVerifier` where `sessionEnded=false` but steering is not possible, guide does not take effect; ordinary text and `/goal` both enter the queue as deferred input.

Currently confirmed boundaries:

| Scenario                                                           | Protocol                                                                                                                                                              |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `running + followupInput.mode=queue + sendText`                    | Enqueue as deferred `sendText`, without interrupting the current active turn                                                                                          |
| `running + followupInput.mode=queue + sendGoalCommand`             | Enqueue as deferred `sendGoalCommand`, setting or updating the goal when consumed                                                                                     |
| `running + followupInput.mode=guide + sendText + guide eligible`   | Enter the turn-steer submitting/queued state, or be projected as a guided user message after runtime confirmation                                                     |
| `running + followupInput.mode=guide + sendText + guide ineligible` | Fall back to a deferred `sendText` queue item                                                                                                                         |
| `running + followupInput.mode=guide + sendGoalCommand`             | Still handled under `sendGoalCommand` state rules; current semantics enqueue as deferred `sendGoalCommand` unless a later rule table explicitly accepts goal steering |
| `activeWork.kind=compact/goalVerifier + sendText/sendGoalCommand`  | Enqueue as deferred input, without starting a new turn or interrupting current active work                                                                            |
| `running + sendCompactCommand/clickCompact`                        | Unaffected by follow-up mode, always reject; does not enqueue, is not an ordinary message, and does not start compact                                                 |
| `sendQueuedNow`                                                    | Is an explicit queue preemption-consumption action; the Chinese UI may call it "Guide now"; it is not equivalent to `followupInput.mode=guide`                        |

### Compact

| Dimension                 | Value                                                        | Meaning                                                                              |
| ------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `compact.origin`          | `manual`, `auto`                                             | Triggered proactively by the user or by system pre-maintenance                       |
| `compact.memory`          | `never`, `compactable`, `justCompacted`, `notNeeded`         | Whether continuing the current context needs or allows compact                       |
| `compact.canCompactAgain` | `true`, `false`                                              | Whether compacting again right after compact may still produce effective compression |
| `compact.pendingAction`   | Ordinary sends, queue items, queued goals, edit reruns, etc. | Action that should continue executing after auto compact succeeds                    |

Auto compact is a system-inserted pre-maintenance step and does not occupy the user queue. It runs around a `pendingAction`; after success it continues the `pendingAction`. After auto compact is stopped, the `pendingAction` cannot continue executing; whether the `pendingAction` returns to the held queue, is retained pending user confirmation, or is discarded is still confirmed by the compact decision worksheet.

### Goal

| Value          | Meaning                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `none`         | The current session has no goal target                                                                                                                   |
| `active`       | The current session has an unfinished target                                                                                                             |
| `verifying`    | The verifier is judging whether the target has been achieved                                                                                             |
| `verified`     | The verifier has judged it achieved                                                                                                                      |
| `notSatisfied` | The verifier completed normally but judged the current target not yet achieved                                                                           |
| `failed`       | The verifier was cancelled midway, the API failed, it timed out, or an internal exception occurred, so it could not produce a valid achievement judgment |

`notSatisfied` and `failed` must be separated. `notSatisfied` is a valid verification conclusion meaning the goal is not yet complete; afterward it may continue auto continuation, wait for user input, or handle the queue under goal rules. `failed` is a verification-process failure meaning this verifier has no reliable conclusion and cannot be treated as the business judgment "goal not complete".

`/goal xxx` means setting or updating the session goal. With no goal it sets one; with an existing goal it updates it. A `/goal` during running is future intent and should enter the queue, setting or updating the goal when consumed.

The `goalSet` lifecycle/state fact only updates goal state and does not separately generate a timeline marker/row; it and the user-submitted goal input are two different facts. Each admitted and materialized user goal input must generate a canonical, visible real-user row and use the unified `editUserQuery` action/target like an ordinary text query. Only the latest real-user input on the current active branch is editable; when it is a goal input, the stable `entityId/productTurnId` must reverse-lookup the original `ConversationInputIntent(kind=goal)`, and resending still routes as `sendGoalCommand` and cannot degrade to ordinary `sendText`. Goal-state cold recovery uses persisted goal facts as authority and cannot be inferred only from visible `/goal` text.

### Fork

Fork derives a child session from a stable assistant turn of the parent session. It is not copying the current window state, nor copying the parent session's future action queue or live background work. The parent session may be executing a new foreground turn or background work; as long as the fork target itself is stable assistant history, fork is allowed.

| Dimension               | Protocol                                                                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fork.sourceSession`    | Parent session triggering the fork                                                                                                                                                                                                                                                    |
| `fork.target`           | Must be the final completed assistant segment of a `completedSuccess` product turn; current streaming/interrupted/failed partials and intermediate assistant segments are not fork targets                                                                                            |
| `fork.historyBoundary`  | The CLI's sole resolver fixedly returns turnId, ordered messageIds, and boundaryMessageId; the child inherits only stable visible transcript at and before the boundary                                                                                                               |
| `fork.configSnapshot`   | The child inherits the provider, model, and thinking-depth configuration persisted at the fork point and does not read the parent session's subsequent configuration at fork time                                                                                                     |
| `fork.goalSnapshot`     | The child inherits the goal target, iteration, and verifier timeline before the fork point                                                                                                                                                                                            |
| `fork.queuePolicy`      | The parent queue is retained; the child queue is empty                                                                                                                                                                                                                                |
| `fork.backgroundPolicy` | The parent session's live background bash/subagents, pending background results, and continuation inbox are not copied to the child; only background results materialized into stable transcript before the fork point are copied with history                                        |
| `fork.workspacePolicy`  | A running fork copies only the conversation and does not rewind the shared workspace; existing completed/idle checkpoint behavior is not expanded in this round                                                                                                                       |
| `fork.timeline`         | The fork notice is a turn boundary; it does not enter assistant work history and is not collapsed by "Worked"                                                                                                                                                                         |
| `fork.failure`          | Desktop and mobile, upon receiving a non-accepted/duplicate ACK or transport failure, show a localized failure notice, retain the current task, and do not auto-retry; the failure reason enters the diagnostic log                                                                   |
| `fork.targetCwd`        | Optional `{ cwd, childSessionId, worktreeCreation }`. When omitted, the child is in the parent cwd; when included, the child remains in the parent workspace, cwd changes to the managed worktree, the ID uses the Host-preallocated value, and it still copies only the conversation |

`forkAssistant.targetCwd` (used by the managed worktree's "Fork in new worktree", see `docs/git/worktree.md` §8.2, §9.3):

- The payload schema is strict `{ cwd: string; childSessionId: string; worktreeCreation: { path, sha, ref, output } }`, and App and CLI share the same schema in `@pixcode/protocol`. Additional directories are not in the payload and are delivered by the Host at child create/resume/subscribe.
- The child remains in the parent session's workspace (key and process unchanged), `directory`/`path` are `cwd`, and `projectID` is derived by mapping cwd back to the source repository path; the parent session's session-level `allow` rules do not enter the child, while `deny`/`ask`/`mode` are retained. It does not fall back to or restore any directory's checkpoint. The child timeline shows a `worktreeCreated` marker after the fork separator marker.
- The idempotency key remains the fork command's `commandId`: a retry with the same commandId returns the same child.
- The first version supports local workspaces only; when the parent session is in a remote workspace it returns `guard.worktreeCwdLocalOnly`.
- The Host must first confirm `runtime/capabilities.worktreeCwd === true` before sending this field. An old CLI silently discards unknown fields and forks to the parent directory.
- For a fork without `targetCwd` executed in a worktree session, the child's `directory` inherits the parent session's worktree; when the Host first writes the child task row it inherits `root_path` and `worktree_root` from the parent row (`docs/git/worktree.md` §3.6).

Fork allowability is adjudicated by "whether the history is stable":

| Precondition                                                                                       | Target                                      | Decision                             | Explanation                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `completed(success)` or `completed(interrupted)`                                                   | assistant message/turn                      | `allow`                              | Create a child session, inheriting history before the fork point and configuration persisted at the fork point                                                                            |
| `running + activeWork.kind=primaryTurn/foregroundSubagent/goalContinuation/turnSteer`              | Stable historical assistant message/turn    | `allow`                              | The parent session running does not mean the fork target is unstable; the child inherits only history before the fork point and does not copy current active work                         |
| `backgroundWork!=empty`, regardless of whether the parent session is completed                     | Stable assistant message/turn               | `allow`                              | Background bash/subagents do not block fork; live background handles and pending results still belong only to the parent session                                                          |
| `prewarming` with no stable assistant target                                                       | Any assistant message/turn                  | `reject`                             | No stable assistant history yet that can serve as a fork boundary                                                                                                                         |
| `activeWork.kind=compact`                                                                          | Any assistant message/turn                  | `reject`                             | Compact is rewriting/maintaining the context boundary and cannot create a child at the same time                                                                                          |
| `activeWork.kind=goalVerifier`                                                                     | Stable assistant message/turn               | `allow`                              | The verifier running does not mean the historical target is unstable; the child inherits only stable history before the fork point and does not copy the verifier or subsequent goal loop |
| Any state                                                                                          | Current streaming assistant partial         | `reject`                             | A partial is not yet a stable transcript boundary and cannot serve as a fork point                                                                                                        |
| `error` or failed/error partial that has not formed a `completed(interrupted)` product final state | assistant partial                           | `reject`                             | Partial history is unstable and cannot serve as a fork point                                                                                                                              |
| Any state                                                                                          | user message, tool message, timeline marker | `reject` or the entry does not exist | The fork point is defined only on assistant messages/turns                                                                                                                                |

The parent session afterward continues according to its own queue, goal, config, foreground/background work, and running state, unaffected by the child session. A running fork does not go through the legacy bridge that requires idle, nor does it restore, roll back, or copy shared workspace checkpoints; the child receives only the stable transcript, configuration persisted at the fork point, and goal state before the fork point. The child session's subsequent requests use the fork-point configuration snapshot and then evolve according to the child's own configuration changes. If the parent session's background bash/subagents return after the fork, they can wake only the parent session; they cannot call back into the child or generate synthetic user input in the child.

New data uses the persisted turn anchor as authority; an old transcript allows fallback only when the logical turn boundary is unambiguous, otherwise it returns `guard.forkTargetAmbiguous`. A turn containing tool calls copies tool blocks, tool results, the final assistant, and file facts already produced by that turn according to the logical boundary; it cannot truncate only by the last raw assistant. A retry with the same `sourceCommandId` must return the same child.

Creating a stable fork is an atomic persistence operation: child session metadata, copied message/parts, goal snapshot/verifier entries, fork provenance, anchors needed by the child projection, child initial input admission, and the parent accepted command fact must all succeed in the same transaction before the child is registered/started. This bundle serves explicit fork only; compact-covered edit commits a branch cut in the original session and does not create a hidden child. All child-local message/part/tool/timeline/compact/goal references must be rewritten to child entities through the same mapping table; only explicit `originRef`/provenance may continue pointing to the parent. Any child-local reference that cannot be resolved or remapped fails the fork and publishes no half-finished child; renderer fallback cannot repair it. If synchronous child runtime startup fails after transaction commit, the parent's edit ACK and `commands/query` still remain accepted/pointing to the same child; the child initial input must persistently become `failed(fault.command.childStartFailed)` and produce a recoverable `TurnError` in the child projection, and restart must not rewrite that failed terminal state into discarded.

`ForkIdentityMap` preallocates session/message/part/tool-call/turn/product-turn/goal-target/verifier-entry/verification identities once before the transaction; stable fork serves explicit `forkAssistant` only and must not be implicitly reused by edit/retry. Message parents, `MessageInfo.anchor`, timeline/compact refs, goal/verifier refs, and fork notices may consume only this map. A legacy workspace fork may retain its original checkpoint strategy, but the V4 entry must not call child-only metadata create or compatibility paths that copy item-by-item and backfill goal/facts.

This atomicity does not expand workspace rewind semantics: a running stable fork is conversation-only and does not restore shared workspace checkpoints; existing completed/idle fork checkpoint behavior is unchanged in this round.

### Edit and Retry

- Unified `editUserQuery` allows only the last `humanAuthored=true` real-user input on the current active branch; it may be an ordinary text query or a user-submitted goal input. Earlier real-user inputs, synthetic/model-only/background results, assistant, tool, and timeline entries provide no edit.
- Whether or not the latest real-user input has been covered by a compact summary, it rewinds in the original session through an append-only branch cut to that intent, then reruns with the edited complete intent; text still goes through `sendText`, goal still through `sendGoalCommand`. Old message/parts are not physically deleted but no longer belong to the active projection, model context, or cold-restore branch; explicit `forkAssistant` is the only entry that creates a child.
- The branch cut must apply before compact scope: first obtain `kept prefix + new messages after branch cut`, then select the last compact boundary within that active branch to build model history. Crossed compact summaries and full/microcompact derived state all become invalid; the nearest compact before the target that remains in the active branch is retained.
- Conversation rewind does not append a provider-visible `rewind_notice`; the model sees only the retained prefix and the replaced canonical intent. The persistence layer uses `branchCutAfterMessageID + branchGeneration` to identify the new branch and remains compatible with old `createdMessageID` data.
- `editUserQuery.workspaceMode=preserve|rewind` distinguishes "reset conversation only" from "conversation + file reset". Combined mode re-prechecks within the same command and restores checkpoints in reverse order; any unsafe, ignored shell, unsupported, or missing safe checkpoint returns structured blocked, leaving files, conversation, and provider request all unchanged.
- While a primary turn, goal continuation, or goal verifier is running, a latest real-user input edit (including a latest goal input) first enters a stop barrier; only after all old completion-blocking work reaches terminal close-out does original-session rewind execute. If the barrier fails, it must not rewind or start a new text/goal intent; it must retain the old active work, original input, and current branch, and must not send the edited provider request.
- `activeWork.kind=compact` is the operation lock for unified edit, fork, retry, and sendQueuedNow; all these actions reject, and must not stop compact, enqueue, or produce half-finished side effects on command targets.
- Retry must restore the complete original `ConversationInputIntent` from the target product turn's canonical cause (kind, text, attachments, goal intent, delivery/fallback, and source cause) and cannot reassemble a request from visible user text; the new command identity produced by the retry command must not overwrite the original intent's cause/provenance. Retry-of-retry must reuse the original `provenance.sourceCommandId/queueItemId/clientId` and cannot overwrite it with an intermediate retry's queue/client.
- Row action is the handler's sole eligibility source: under ordinary running, edit may pass through a stop barrier and stable-history fork is available; retry and file rewind are unavailable during any completion-blocking active work; compact active work fully locks edit/fork/retry/file rewind. Handlers are forbidden from making a second adjudication based on `activeAbortController`.
- `startNow` command admission must hold the same session's CommandInbox gate until canonical `TurnStarted` is persisted, continuously drained from the raw reorder buffer, projection-applied, and revision, active work, and row actions advanced in the same materialization, before returning ACK. The input facade seeing a runtime event means only "notified" and cannot serve as projection-commit evidence; the command layer must wait by `{sessionId,eventId}` on a connection-independent gateway commit waiter. Thus even if a delta has not yet reached or been applied to the UI, retry/file rewind with an old `baseRevision` can only return stale; conversation/workspace rewind must not execute first in the window where the runtime controller is active but the projection is still idle.
- Failure before `TurnStarted` must first clear the runtime active lock, then end the command as failed and cancel durable input admission; it must not return accepted and leave a ghost input with no canonical user fact. If the commit barrier still has not produced `TurnStarted` after 25 seconds, it must fail-closed abort, clear the lock, and return an explicit timeout failure.
- When the renderer encounters a transport error after uplinking `sendText`, it can judge only that the command result is unknown; it cannot equate that with "definitely not admitted" and automatically resend with a new command/session. It must retain recovery clues for the original commandId and close out through `commands/query` or a queue/guide/transcript projection carrying the same `sourceCommandId`; before the authoritative result is determined, one user submission can produce at most one Agent admission.
- Once the `TurnStarted` commit barrier times out and puts the command into a failed/cancelled terminal state, the corresponding eventId and sourceCommandId must enter a non-committable terminal state. Even if the raw reorder gap is filled later, that `TurnStarted` must not be applied to the canonical projection; otherwise the renderer would roll back and resend per the failed ACK while the original turn appears late, breaking the conservation constraint that "one user submission has only one authoritative input result".
- The projection event commit waiter must satisfy: an already-applied eventId succeeds immediately; a raw gap pending does not succeed; it succeeds only after the missing seq arrives and continuously drains/applies; projection apply error, rehydrate, session/gateway dispose, abort, or 25-second timeout all explicitly reject and clean up timer/listener/waiter. The timeout's point of no return is determined by actual projection commit and cannot be mislabeled committed because the runtime sink has seen the event.
- When a row command or file changes/preview query encounters a stale revision, stale epoch, or stale entity target, the client must trigger projection recovery/resync for the same subscription; the action may be resubmitted only under the new revision/epoch/entity authority, and reusing the old projection target is forbidden.
- A fork ACK's `accepted` and a `duplicate` carrying an existing child result navigate equivalently; an edit ACK is always bound to the current session and does not navigate to a child. Failed/rejected/stale must not navigate; a file blocked outcome retains the inline draft and allows downgrading to `workspaceMode=preserve` with a new commandId.
- The UI consumes only CLI `visibility/origin/marker/actions`. It must not hide actions/rows by array position, `lastFlowRow`, or raw `/compact` text; when old history lacks canonical fields, CLI hydration normalizes it.

### Target Object

| Value                 | Meaning                                                                              |
| --------------------- | ------------------------------------------------------------------------------------ |
| `composer`            | Content submitted from the current input box                                         |
| `queueItem`           | An item in the queue panel                                                           |
| `latestUserQuery`     | Latest real-user input; may be an ordinary text query or a user-submitted goal input |
| `oldUserQuery`        | Non-latest historical real-user input (text/goal)                                    |
| `latestAssistantTurn` | Latest assistant turn                                                                |
| `oldAssistantTurn`    | Historical assistant turn                                                            |
| `toolMessage`         | Tool block or tool result                                                            |
| `timelineMarker`      | Timeline markers such as compact, fork, goal verification, and model change          |

The fork target is defined only on assistant messages/turns. The edit target is defined only on user queries. Tool messages and timeline markers provide no fork/edit entry unless a later protocol defines otherwise.

## Input Events

### User Events

| Event ID               | Surface                                          | Payload                                                                                             | Common target                    |
| ---------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------------------- |
| `sendText`             | composer                                         | Ordinary text                                                                                       | `composer`                       |
| `sendGoalCommand`      | Composer or goal control                         | `/goal xxx` or goal text                                                                            | `composer`                       |
| `sendCompactCommand`   | composer                                         | `/compact`                                                                                          | `composer`                       |
| `clickCompact`         | Toolbar or action menu                           | compact intent                                                                                      | current session                  |
| `stop`                 | toolbar                                          | stop current session activity                                                                       | current session active work      |
| `forkAssistant`        | turn actions                                     | fork intent                                                                                         | latest/old assistant turn        |
| `retryTurn`            | Protocol compatibility entry (product UI hidden) | retry intent                                                                                        | latest assistant turn            |
| `editUserQuery`        | Composer edit state                              | Edited text/goal text + attachments + modelSelection/mode/planEnabled; retains original intent kind | latest real-user input           |
| `sendQueuedNow`        | queue actions                                    | queue item id                                                                                       | `queueItem`                      |
| `lockQueueItemEdit`    | queue actions                                    | queue item id + editorId                                                                            | `queueItem`                      |
| `editQueueItem`        | Composer edit state                              | edited text + attachments + modelSelection/mode/planEnabled + editorId                              | `queueItem` (must hold the lock) |
| `releaseQueueItemEdit` | Composer cancel / queue "Release"                | queue item id                                                                                       | `queueItem`                      |
| `reorderQueueItem`     | queue actions                                    | new order                                                                                           | `queueItem`                      |
| `deleteQueueItem`      | queue actions                                    | queue item id                                                                                       | `queueItem`                      |
| `switchModelConfig`    | toolbar/model selector                           | provider/model/thought config                                                                       | current session                  |

### System Events

| Event ID                     | Source               | Applicable context                                                                               |
| ---------------------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| `assistantComplete`          | runtime/model stream | `running`                                                                                        |
| `assistantFailed`            | runtime/model stream | `running`                                                                                        |
| `compactStarted`             | runtime              | auto/manual compact                                                                              |
| `compactComplete`            | runtime              | `activeWork.kind=compact`                                                                        |
| `compactNoop`                | runtime              | `activeWork.kind=compact` or compacting again after completed                                    |
| `compactFailed`              | runtime              | `activeWork.kind=compact`                                                                        |
| `goalVerifyStart`            | goal runtime         | Goal active, then entering verifier                                                              |
| `goalVerifyPass`             | goal runtime         | `activeWork.kind=goalVerifier`                                                                   |
| `goalVerifyNotSatisfied`     | goal runtime         | `activeWork.kind=goalVerifier`, verifier normally returns "goal not yet achieved"                |
| `goalVerifyFailed`           | goal runtime         | `activeWork.kind=goalVerifier`, verifier cancelled, API failed, timed out, or internal exception |
| `foregroundSubagentStarted`  | runtime/tool         | `running`, primary turn spawns a foreground subagent                                             |
| `foregroundSubagentComplete` | runtime/tool         | `running`, corresponding foreground subagent active work closes out                              |
| `foregroundSubagentFailed`   | runtime/tool         | `running`, corresponding foreground subagent active work fails or is terminated by stop          |
| `backgroundWorkStarted`      | runtime/tool         | Background bash/subagent starts; does not block `sessionEnded`                                   |
| `backgroundWorkComplete`     | runtime/tool         | Background bash/subagent completes; produces a background result or no-op                        |
| `backgroundWorkFailed`       | runtime/tool         | Background bash/subagent fails or is background-cancelled                                        |
| `backgroundResultQueued`     | runtime/tool         | Background result has entered the continuation inbox or deferred queue                           |
| `sessionRestored`            | restore/snapshot     | App reload, session switch, remote replayable                                                    |

## Decision Types

| Decision            | Meaning                                                          | Must state                                                              |
| ------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `allow`             | The action takes effect immediately                              | Next state, protocol request produced, or local state change            |
| `reject`            | The action is explicitly rejected                                | User feedback, forbidden side effects, and unchanged-state parts        |
| `enqueue`           | The action does not execute immediately and enters the queue     | Deferred input event, payload, order, and whether autoDrain             |
| `noop`              | The action may trigger but does not change business state        | User feedback and why no action is needed                               |
| `system-transition` | A system event advances state                                    | Event ownership, next state, and whether it triggers subsequent actions |
| `undefined`         | Product semantics undefined                                      | Questions needing confirmation and candidate interpretations            |
| `bug-candidate`     | Current implementation suspected of violating confirmed protocol | Confirmed protocol, observed conflict, and evidence entry               |

`reject` is not a catch-all error. Each reject must declare feedback and forbidden side effects, for example "does not enqueue, is not an ordinary user message, does not send a compact request".

`undefined` cannot have stable E2E. It must enter a decision worksheet or backlog and can be written back to the rule table and case catalog only after confirmation.

## Global Invariants

These invariants take priority over individual cases. If any rule's effect violates an invariant, it should be marked `bug-candidate` or `undefined` and cannot be treated as an ordinary accepted case.

| Invariant ID                                  | Explanation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Current state |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `sameSessionActiveTurnExclusive`              | The same session cannot run two active turns simultaneously; subsequent input in the same session must be handled through queue, turn-steer, or explicit stop/drain rules                                                                                                                                                                                                                                                                                                                                        | accepted      |
| `sessionCompletionRequiresNoForegroundWork`   | `completed(success/interrupted)` must require the primary turn, foreground subagents, compact, goal verifier, goal continuation, and turn-steer all closed out; background work does not participate in the completion gate                                                                                                                                                                                                                                                                                      | accepted      |
| `foregroundSubagentKeepsSessionBusy`          | After the assistant stream or main turn partially completes, as long as a foreground subagent owned by the current session is still running, the session cannot enter completed                                                                                                                                                                                                                                                                                                                                  | accepted      |
| `backgroundWorkDoesNotBlockSessionEnd`        | While background bash/subagents run, the session can still enter completed after foreground work clears and open completed-only operations                                                                                                                                                                                                                                                                                                                                                                       | accepted      |
| `sessionEndedDrivesImmediateStart`            | Only a completed context with `sessionEnded=true` lets ordinary composer input immediately become the next active turn; when `sessionEnded=false`, it must hit a queue, guide, reject, or stop/drain guard                                                                                                                                                                                                                                                                                                       | accepted      |
| `runtimeFactsAreAuthoritative`                | `sessionEnded`, `canStop`, `stopState`, and `stopTargetKind` must come from CLI/runtime facts or host/service normalized projections; the UI cannot guess from local message stream, timeline, or `streaming` state alone                                                                                                                                                                                                                                                                                        | accepted      |
| `persistentConversationFactsAreAuthoritative` | Message, part, session metadata, and goal are the persistent authority; live/cold must first normalize into the same canonical facts, then generate the projection                                                                                                                                                                                                                                                                                                                                               | accepted      |
| `rowIdentityIsDisplayOnly`                    | `rowId` is for display only; edit/retry/fork actions and command targets must bind `entityId/productTurnId`                                                                                                                                                                                                                                                                                                                                                                                                      | accepted      |
| `trustedDeliveryBoundary`                     | Desktop (including SSH/WSL/Docker) is fixed continuous, mobile/Web remote fixed replayable; the profile is trusted-injected by the host attachment and the UI cannot choose it                                                                                                                                                                                                                                                                                                                                   | accepted      |
| `subscriptionOwnedByConnection`               | Each connection has an independent subscription registry; frames go only to the owning port, and one slow subscriber must not pollute other connections                                                                                                                                                                                                                                                                                                                                                          | accepted      |
| `acceptedInputHasSingleAuthority`             | Busy/running inputs submitted from all ends enter the same FIFO in CLI admission order; host/runtime/UI retain no second authoritative queue                                                                                                                                                                                                                                                                                                                                                                     | accepted      |
| `acceptedInputAlwaysAccountedFor`             | Each submitted input must be in exactly one of queue, guided row, transcript, or explicit rejected/failed/discarded                                                                                                                                                                                                                                                                                                                                                                                              | accepted      |
| `sourceCommandIdEndToEnd`                     | Queue items, drain/guided events, user rows, message anchors, markers, and fork child metadata retain the original sourceCommandId                                                                                                                                                                                                                                                                                                                                                                               | accepted      |
| `restartDiscardRespectsDeliveryLifetime`      | After CLI restart, unfinished admitted input is explicitly discarded; the old runtime's `queue/guide` settles silently; an `unknown` without authoritative conclusion retains pending-confirmation clues and shows no UI error, and only a `startNow` that never entered the transcript prompts confirmation to resend; automatic replay is forbidden                                                                                                                                                            | accepted      |
| `stopButtonStableAcrossActiveWork`            | During active-work handoffs among assistant, compact, goal verifier, goal continuation, and foreground subagents, as long as the session remains stoppable, the UI stop button must stay stable and not flicker due to internal stage switches                                                                                                                                                                                                                                                                   | accepted      |
| `stopPausesActiveGoalTarget`                  | When the goal target is active, user stop—whether acting on assistant, compact, goal verifier, or goal continuation—must set the target to a non-active paused state                                                                                                                                                                                                                                                                                                                                             | accepted      |
| `cancelledTurnColdHydrationParity`            | Typed/legacy PixCode cancellation produced by user stop must reduce to `TurnComplete(cancelled)` after both live and cold hydration; it must not produce `TurnError`, `phase=error`, or `control.lastError`                                                                                                                                                                                                                                                                                                      | accepted      |
| `followupInputModeExplicit`                   | Subsequent ordinary input during running must be adjudicated by `queue` or `guide` mode; the default is `queue`                                                                                                                                                                                                                                                                                                                                                                                                  | accepted      |
| `runningPromptQueues`                         | When `running` and follow-up mode is `queue`, ordinary text enters the queue without interrupting the current in-flight request                                                                                                                                                                                                                                                                                                                                                                                  | accepted      |
| `unfinishedSessionPromptQueues`               | When `sessionEnded=false` and guide allow is not hit, ordinary text enters the queue without starting a second active turn                                                                                                                                                                                                                                                                                                                                                                                       | accepted      |
| `unfinishedSessionGoalQueues`                 | When `sessionEnded=false`, `/goal xxx` enters the queue and sets or updates the goal when consumed; this is `/goal`'s own rule and does not mean all commands can enqueue                                                                                                                                                                                                                                                                                                                                        | accepted      |
| `guideModeEligibilityGuard`                   | `guide` mode takes effect only when turn-steer conditions are met; otherwise it must fall back to the queue                                                                                                                                                                                                                                                                                                                                                                                                      | accepted      |
| `guideModePreservesMessage`                   | In `guide` mode, subsequent text must be retained in turn-steer/guided history or the fallback queue and cannot be lost                                                                                                                                                                                                                                                                                                                                                                                          | accepted      |
| `runningCompactQueues`                        | During `running`, `/compact` enters the unified FIFO as a typed maintenance intent; it cannot be an ordinary message or start compact concurrently                                                                                                                                                                                                                                                                                                                                                               | accepted      |
| `runningStableAssistantForkAllowed`           | During `running`, an earlier `completedSuccess` turn's final completed assistant segment can be forked; the current streaming/interrupted/failed partial and intermediate assistant segments cannot fork                                                                                                                                                                                                                                                                                                         | accepted      |
| `latestQueryEditPreemptsActiveTurn`           | Only the last real-user input (text or goal) can be edited; submitting edit during running is equivalent to stopping current active work first, then rerunning from that input while retaining the original intent kind                                                                                                                                                                                                                                                                                          | accepted      |
| `compactCoveredLatestEditRewindsInPlace`      | When the latest real-user input has been covered by a stable compact summary, the original session performs an append-only branch cut, resets crossed compact derived state, and replays by original kind; it creates no child and appends no rewind reminder                                                                                                                                                                                                                                                    | accepted      |
| `latestAssistantRetryOnly`                    | The underlying capability first locks the last `assistantText` row across the whole timeline in the current projection, then requires the same product turn to have canonical user input with `origin=realUser`; synthetic turns such as background result/goal continuation/mailbox and earlier real-user rounds must not obtain the capability. The product UI uniformly hides the ordinary assistant retry entry on desktop, Web, and mobile; `canRetry` / `retryTurn` remain only for protocol compatibility | accepted      |
| `retryPreservesFullIntent`                    | Retry restores input kind, text, attachments, goal intent, delivery/fallback, and source cause from the canonical cause; rebuilding from visible text alone is forbidden                                                                                                                                                                                                                                                                                                                                         | accepted      |
| `goalInputUsesUnifiedEditTarget`              | The `goalSet` lifecycle produces no marker; user goal input produces a canonical visible real-user row and shares the `editUserQuery` target with text queries; resending remains `sendGoalCommand`                                                                                                                                                                                                                                                                                                              | accepted      |
| `stopHighestPriorityCancelsForegroundWork`    | Stop has highest priority; it must terminate the current session's primary turn, foreground subagents, compact, goal verifier, goal continuation, and unconfirmed turn-steer                                                                                                                                                                                                                                                                                                                                     | accepted      |
| `stopEndsAsInterruptedCompleted`              | After stop terminates all completion-blocking active work, it enters `completed(interrupted)`; there is no paused product state                                                                                                                                                                                                                                                                                                                                                                                  | accepted      |
| `stopKeepsQueueAndDisablesAutoDrain`          | After stop, the queue is retained with `autoDrain=false`                                                                                                                                                                                                                                                                                                                                                                                                                                                         | accepted      |
| `lateTerminalEventsAfterStopDoNotRevive`      | Late assistant/foreground subagent/compact/verifier terminal states after stop cannot change old work back to success or overwrite a new round's active input                                                                                                                                                                                                                                                                                                                                                    | accepted      |
| `heldQueueInputRequiresChoice`                | Under `completed` with a held queue (queue>0 + autoDrain=false), new composer input does not silently enqueue: the user chooses "Clear queue then send" or "Keep queue and send now" (re-adjudicated 2026-07-05, replacing the original heldQueueCapturesNewInput)                                                                                                                                                                                                                                               | accepted      |
| `queueContentIndependence`                    | The queue is future intent and is not bound to a completed history segment; edit, compact, and fork do not rewrite the queue                                                                                                                                                                                                                                                                                                                                                                                     | accepted      |
| `forkAssistantOnly`                           | Only assistant messages can fork; user/tool/timeline provide no fork                                                                                                                                                                                                                                                                                                                                                                                                                                             | accepted      |
| `forkDoesNotCopyQueue`                        | A fork's new session does not copy the parent queue; the parent queue is retained                                                                                                                                                                                                                                                                                                                                                                                                                                | accepted      |
| `forkStableHistoryOnly`                       | The child inherits only the final completed assistant segment of a `completedSuccess` turn and stable history before it; the parent session running does not automatically forbid fork, but the current partial, intermediate assistant segments, and compact operation lock cannot serve as stable fork boundaries                                                                                                                                                                                              | accepted      |
| `runningForkDoesNotRewindWorkspace`           | A running fork is conversation-only; it does not restore shared workspace checkpoints and the parent session keeps running; existing completed/idle workspace behavior is not expanded                                                                                                                                                                                                                                                                                                                           | accepted      |
| `forkDoesNotCopyBackgroundWork`               | Fork does not copy the parent session's live background bash/subagents, pending background results, or continuation inbox; it copies only background results already in transcript before the fork point                                                                                                                                                                                                                                                                                                         | accepted      |
| `forkInheritsSessionFutureState`              | The child inherits provider/model/thinking depth persisted at the fork point and goal state before the fork point, but not the parent session's subsequent config or queue                                                                                                                                                                                                                                                                                                                                       | accepted      |
| `forkTimelineIsBoundary`                      | The fork notice is a turn boundary and does not enter assistant work-history folding                                                                                                                                                                                                                                                                                                                                                                                                                             | accepted      |
| `editUserOnly`                                | Only the latest real-user input (text query or user goal input) can be edited; assistant/tool/timeline provide no edit                                                                                                                                                                                                                                                                                                                                                                                           | accepted      |
| `editKeepsQueue`                              | Editing the latest real-user input reruns the branch by original intent kind, but the queue remains as-is                                                                                                                                                                                                                                                                                                                                                                                                        | accepted      |
| `sessionConfigScoped`                         | Model, provider, and thinking depth are session-level future configuration and cannot cross sessions                                                                                                                                                                                                                                                                                                                                                                                                             | accepted      |
| `queuedSubmissionPreservesSelection`          | The queue saves the complete Submission; when consumed it continues using the Provider, Model, and thinking depth fixed at enqueue time, while Provider configuration reads the latest facts when the Model is created                                                                                                                                                                                                                                                                                           | accepted      |
| `crossSessionUnlimitedConcurrency`            | Different sessions can truly run concurrently; queue/model/sidebar are isolated from each other                                                                                                                                                                                                                                                                                                                                                                                                                  | accepted      |
| `autoCompactIsSystemTurnPrefix`               | Auto compact is a pendingAction pre-maintenance step and continues the pendingAction after success                                                                                                                                                                                                                                                                                                                                                                                                               | accepted      |
| `goalVerificationOutcomeSeparation`           | A verifier normally judging not achieved must be marked `notSatisfied`; only cancellation, API failure, timeout, or internal exception is marked `failed`                                                                                                                                                                                                                                                                                                                                                        | accepted      |
| `compactActiveWorkOperationLock`              | `activeWork.kind=compact` is a maintenance state inside running; ordinary text and `/goal` enqueue, while compact, fork, edit, retry, and sendQueuedNow must reject                                                                                                                                                                                                                                                                                                                                              | accepted      |
| `goalVerifierBusyRouting`                     | `activeWork.kind=goalVerifier` is a verification state inside running; ordinary text, `/goal`, and `/compact` all enqueue as future intent, stop can interrupt the verifier; latest user query edit reruns after a stop barrier, stable-history fork is allowed, and sendQueuedNow drains after a stop barrier                                                                                                                                                                                                   | accepted      |
| `backgroundWakeStartsIndependentProductTurn`  | An idle background model-only wake creates an independent product turn in both live and cold; it has no visible user trigger row and must not merge into the previous real-user turn. In-round notifications already persisted as `task_notification_steer` / `subagent_reply_steer` are not wakes and still belong to the original product turn                                                                                                                                                                 | accepted      |
| `stableForkIsAtomicAndFullyRemapped`          | A stable fork publishes only after child metadata, history, goal/provenance, and all child-local references are atomically written and remapped; failure leaves no half-finished child                                                                                                                                                                                                                                                                                                                           | accepted      |

## Known Stable Guards

These guards have stable consensus in existing documents and can serve as the first batch of sources for the subsequent rule table.

| Guard ID                                  | Match                                                                                                                         | Decision            | Core effect                                                                                                                                                                                                                                            |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `firstSend`                               | `draft + sendText`                                                                                                            | `allow`             | Create the session, enter the detail page, and the first user message is visible                                                                                                                                                                       |
| `runningPromptQueues`                     | `running + followupInput.mode=queue + sendText`                                                                               | `enqueue`           | Deferred `sendText` grows in FIFO order without sending a second active turn in the same session                                                                                                                                                       |
| `guideModeTurnSteer`                      | `running + followupInput.mode=guide + sendText + guide eligible`                                                              | `allow`             | Subsequent text enters turn-steer or a guided user message without triggering an ordinary new turn                                                                                                                                                     |
| `guideModeFallbackPreservesMessage`       | `running + followupInput.mode=guide + sendText + guide ineligible`                                                            | `enqueue`           | Falls back to deferred `sendText` without losing user input                                                                                                                                                                                            |
| `unfinishedSessionPromptQueues`           | `sessionEnded=false + sendText + guide ineligible/not applicable`                                                             | `enqueue`           | Deferred `sendText` grows in FIFO order without starting a second active turn                                                                                                                                                                          |
| `unfinishedSessionGoalQueues`             | `sessionEnded=false + sendGoalCommand`                                                                                        | `enqueue`           | Deferred `sendGoalCommand` retains goal intent and sets/updates the goal when consumed                                                                                                                                                                 |
| `runningCompactQueues`                    | `running + sendCompactCommand/clickCompact`                                                                                   | `enqueue`           | Append a queue item with kind=`compact`; not an ordinary user message; executes strictly in FIFO order after current work ends                                                                                                                         |
| `runningStableAssistantForkAllowed`       | `running + forkAssistant + stable historical assistant target`                                                                | `allow`             | Create the child; the parent session's current active work, queue, and background work remain in the parent session                                                                                                                                    |
| `latestQueryEditPreemptsActiveTurn`       | `running + editUserQuery + latest real-user input(text/goal)`                                                                 | `allow`             | Execute the stop barrier first; after old work clears, rewind and rerun by original kind; barrier failure retains old work/input/branch and does not start text/goal                                                                                   |
| `compactCoveredLatestEditRewindsInPlace`  | `editUserQuery + latest real-user input + coveredByStableCompact`                                                             | `allow`             | Original-session append-only branch cut; reset crossed compact/microcompact state and replay by original kind, without creating or navigating to a child                                                                                               |
| `goalInputUsesUnifiedEditTarget`          | `editUserQuery + latest real-user input(kind=goal)`                                                                           | `allow`             | Rewind by stable entity target; resend the `sendGoalCommand` intent, keep the goal input row visible, and generate no `goalSet` marker                                                                                                                 |
| `latestQueryEditOnly`                     | `editUserQuery + non-latest real-user input`                                                                                  | `reject`            | Historical text/goal inputs provide no edit, avoiding active-branch rollback to old context                                                                                                                                                            |
| `latestAssistantRetryOnly`                | `retryTurn + non-latest assistantText row`, or the latest assistant's turn has no canonical user input with `origin=realUser` | `reject`            | Historical assistant replies and background/synthetic result rounds obtain no retry capability; skipping the latest synthetic assistant to fall back to old context is forbidden. No ordinary assistant retry capability renders as a product UI entry |
| `activeWorkBlocksCompletion`              | `assistantComplete + activeWork!=empty`                                                                                       | `system-transition` | Close out completed work, but the session remains busy and completed-only operations do not open                                                                                                                                                       |
| `controlProjectionKeepsStopVisible`       | `canStop=true OR stopState=stopping`                                                                                          | `system-transition` | The UI retains the same stop button; `stopTargetKind` changes update only detail copy                                                                                                                                                                  |
| `stopBusySessionCancelsForegroundWork`    | `prewarming/running/activeWork!=empty + stop`                                                                                 | `allow`             | Terminate the current session's completion-blocking active work; after clearing, enter `completed(interrupted)`, retain the queue, and set `autoDrain=false`                                                                                           |
| `sendQueuedNowStopsBeforeDrain`           | `running + queue>0 + sendQueuedNow`                                                                                           | `allow`             | Reserve the target item and execute the stop barrier; remove only after start succeeds, release the reservation on failure, and retain it in place                                                                                                     |
| `compactActiveWorkOperationLock`          | `activeWork.kind=compact + sendCompactCommand/clickCompact/forkAssistant/editUserQuery/retryTurn/sendQueuedNow`               | `reject`            | Compacting; cannot start a second compact, cannot fork/edit/retry, and cannot preemptively drain the queue                                                                                                                                             |
| `goalVerifierBusyRouting`                 | `activeWork.kind=goalVerifier + sendText/sendGoalCommand/sendCompactCommand`                                                  | `enqueue`           | Verifying the goal; user input and maintenance intent are both saved as typed queue items, without starting a second active turn or interrupting the verifier                                                                                          |
| `goalVerifierStopBarrierDrain`            | `activeWork.kind=goalVerifier + sendQueuedNow`                                                                                | `allow`             | First stop the verifier (marker failed/cancelled, goal paused), then drain the target item under the explicit queue-consumption rules                                                                                                                  |
| `completedCanStartNextTurn`               | `completed + sendText + queue=0`                                                                                              | `allow`             | Start the next round immediately                                                                                                                                                                                                                       |
| `backgroundOnlyCompletedCanForkOrCompact` | `completed + backgroundWork!=empty + forkAssistant/clickCompact`                                                              | `allow`             | Background work does not block completed-only operations; fork/compact still act only on stable transcript                                                                                                                                             |
| `heldQueueInputRequiresChoice`            | `completed + queue>0 + autoDrain=false + sendText/sendGoalCommand`                                                            | `choice`            | The client presents a choice: `clearQueueAndSend` (clear the queue, then send) or `keepQueueAndSend` (keep the queue and send now); command replay carries the selected disposition                                                                    |
| `manualCompact`                           | `completed + clickCompact/sendCompactCommand`                                                                                 | `allow`             | Enter `running + activeWork.kind=compact` and insert the compact timeline                                                                                                                                                                              |
| `forkAssistantOnly`                       | `stable assistant target + forkAssistant`                                                                                     | `allow/reject`      | Assistant may fork; user/tool/timeline are forbidden                                                                                                                                                                                                   |
| `editUserOnly`                            | `editUserQuery`                                                                                                               | `allow/reject`      | The latest real-user input (text/goal) may be edited; non-last real-user inputs and assistant/tool/timeline are forbidden                                                                                                                              |
| `forkDoesNotCopyQueue`                    | `forkAssistant`                                                                                                               | `allow`             | The child inherits stable history and fork-point configuration and does not copy the parent queue                                                                                                                                                      |
| `forkDoesNotCopyBackgroundWork`           | `forkAssistant`                                                                                                               | `allow`             | The child does not copy the parent session's live background work or pending background results                                                                                                                                                        |
| `queueContentIndependence`                | `editQueueItem/reorderQueueItem/deleteQueueItem`                                                                              | `allow`             | Change only the queue; do not trigger consumption                                                                                                                                                                                                      |
| `queuedEditFreezesItemInPlace`            | `lockQueueItemEdit/editQueueItem/releaseQueueItemEdit`                                                                        | `allow/reject`      | Only `queued` and unlocked items may be locked; a frozen item rejects send-now/delete/reorder, automatic promotion pauses at a frozen queue head; an `editQueueItem` lock mismatch returns `guard.queueEditLockLost`                                   |

## Pending Product Boundaries

All four boundaries were adjudicated on 2026-07-05 (v4 refactor M0 decision close-out), and this section retains the adjudication record; for detailed sub-question conclusions see [decision-answers](./testing/conversation-session-decision-answers.md) and the compact decision worksheet.

| Boundary ID              | Adjudication conclusion                                                                                                                                                                                                                                                                                                                                            | Source                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| `PB-COMP-FAIL-F09`       | Remain completed (return to the original pre-compact state) + failed marker (with retry entry); the queue is retained without automatic consumption and autoDrain is unchanged; all operations recover                                                                                                                                                             | compact worksheet F09.1–F09.4 |
| `PB-AUTO-COMP-FAIL-G11`  | Continue executing pendingAction without compression (remain running; the 4th request is the main model request); retrying history and the failed marker are retained but do not block; the circuit breaker takes effect and resets its count after a successful manual compact                                                                                    | compact worksheet G11.1–G11.4 |
| `PB-AUTO-COMP-STOP-G12`  | Fully consistent with ordinary stop: pendingAction is retained as the current round's interrupted user message (editable/retryable in the timeline, not copied back to the queue and not discarded); the session is `completed(interrupted)`; the compact marker becomes cancelled; explicitly appended queue items are all retained without automatic consumption | compact worksheet G12.1–G12.4 |
| `PB-AUTO-COMP-MODEL-N06` | Switching is allowed: it does not interrupt the already-sent compact, and config takes effect immediately; the race boundary is reading the latest config snapshot at the instant pendingAction is consumed (v4 switchModelConfig uses revision CAS)                                                                                                               | case catalog N06              |

## Evidence Contract

Each subsequent rule or case must declare at least one user-visible evidence item and one non-UI evidence item.

| Layer         | Purpose                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI            | Messages, queue, disabled buttons, toasts, and timeline markers the user actually sees                                                                  |
| Runtime/Store | `sessionId`, phase, queue, target, activeInputId, activeWork, backgroundWork, sessionEnded, canStop, stopState, stopTargetKind, autoDrain, model config |
| Protocol      | App/agent commands such as send, compact, goal, fork, stop, activity terminal events, runtime facts snapshots, and product control projections          |
| Network/SSE   | Provider requests, compact requests, stream timing, and retry                                                                                           |
| Files         | session snapshot, task index, compact summary, fork history                                                                                             |
| Logs          | UI logger, service logger, and agent log, which must carry case/session/input ownership                                                                 |

For reject-class rules, evidence must also prove that forbidden side effects do not occur. For example, a `/compact` running reject must not only show a toast, but also prove the queue is unchanged, there is no ordinary user message, and there is no compact request.

For completed-class rules, evidence must prove that the session-owned completion-blocking active work has cleared. For example, it is not enough to assert that an assistant message reached a completed state; it must also prove there is no still-running foreground subagent, goal verifier, compact, unclosed goal continuation, or turn-steer. Background bash/subagents must be proven separately through `backgroundWork` or background drawer facts; they may remain pending but cannot set `sessionEnded` back to `false`.

For control-projection-class rules, evidence must prove the chain from CLI/runtime facts to host/service projection to UI is consistent. For example, while `canStop=true` or `stopState=stopping`, the stop button must not briefly disappear because of internal stage switches such as `assistant -> compact -> goalVerifier`; `stopTargetKind` changes may change only the tooltip, logs, or auxiliary copy.

For `sessionEnded=false` enqueue-class rules, evidence must prove user input was saved as a queue item and no second active turn was started. If the current state is `activeWork.kind=compact` or `activeWork.kind=goalVerifier`, it must also prove the existing compact/verifier active work was not interrupted and the queue drains only at a later consumption-allowed time.

For fork-class rules, evidence must prove the fork target is the stable transcript boundary of the final completed assistant segment of a `completedSuccess` product turn, and prove the child did not copy the parent session's queue, live background bash/subagents, pending background results, or continuation inbox. If the parent session is still running at fork time, evidence must also prove the parent session's active work remains owned by the parent session, the shared workspace was not rewound, and the child received only stable history before the fork point.

For user-stop-class rules, evidence must prove the stop command acted on all completion-blocking active work, especially foreground subagents; when the goal target is active, it must also prove the target was set to a paused state; and late assistant/foreground subagent/compact/verifier terminal states after stop did not revive the session to success, trigger pendingAction, or overwrite a new round's active input. Background-only cancel goes through background task control and is not session-stop evidence.

## Next Step

If `docs/conversation-session-rule-table.md` is added later, expand only this document's `accepted` invariants and stable guards into the rule table. That file has not yet been created; `needs-decision` boundaries first enter small-batch confirmation and do not enter accepted rules.
