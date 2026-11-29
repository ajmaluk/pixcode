# Conversation Timeline Resolver Design

> ** Status: By [16-timeline-authority-plan.md](./16-timeline-authority-plan.md) Award and enforcement. ** Retains the root causes analysis, alternative structure and migration proposal; Current landings are made by current act nonmalizers, persistent anchor, `entityId/productTurnId` Address, `session_input` ledger and bound timeline placement, not all of this paper is used graph/resolver Scenario is achieved as it is. The current facts are based on the state of implementation of 16, current specifications and codes of 02/07.

## Status

- Objective: To explain that the re-engineering of v4 conversions is still accompanied by misinformation, misinformation, the root causes of the instability of the Timeline position, and to give an authoritative sequence structure design that can be landed.
- Scope: Visibility of review sessions: description, Quue dry, practice timeline, Goalvelly timeline, model change timeline, fork timeline, multiple sections assistant, Background Bash/subagent completion wake.
- Non-target: This paper does not directly modify to achieve, does not define the final UI style, does not replace E2E case catalog. The accepted semantics still need to be written back to case catalog and covermatrix before they can be followed up.

## Background and issues

One of the objectives of the re-engineering v4 is to reduce the status of the conversion to CLI Virtual projection, so UI no longer speculates about runtime status. But the current projection is still more like the "Hrow" line generator than the full timeline resulter. The result is that UI is close to brainless rendering, but the rows that are taken are mixed into the wrong attribution and the wrong order.

The four orders that are the easiest to mix at this time:

```text
eventSeq
  Event arrival/persistence order

runtimeTurnId
  runtime loop, trace, provider roundtrip ownership

productTurnId
  User-visible logical rounds, queue drain, model-only continuation, and background wake may all create new rounds.

visualPlacement
  The position where it should appear on the UI timeline, such as inside assistant work, turn tail boundary, light boundary before the next round
```

Here, four sequences can't be shared. `turnId`,`rowId` Or an append order. `event.turnId` is a runtime fact which does not equal UI turn container; `row.appended` It's a transmission optimization, not the same as a visual sorting authority.

## Existing semantic evidence

Currently docs has a number of key decisions that state that timeline can no longer be handled by a fixed turn template:

- Syndetic user message. `role=user` Only for provider/store Physical role, does not mean UI user input. fork, rewind, goal-continuation, goal_state_change, Background_task, subagent, compact history, etc. have to be classified by the definition policy.
- Fork can only target stabilization message; Child copy fork stable transfer and session configuration without copying parent bash/subagent I don't know what you're talking about, pending background result or continuation inbox.
- The same logic turns into more than one piece of analysis textrow; fork/retry Action allows only the last completed state to appear in the final paragraph.
- `context_compaction` It's "assistant activity" that can be found inside ansistant work; `session_fork`,`goal_verification` Model change is turning baseary, disastant history.
- Background Agent/Bash You can get your father to turn first. Completed. `<task-notification>` Wake the Main delegate to continue processing. - This is... - Yeah. model-only Trigger, do not show as a user bubble.

Together, these decisions point to a structure that requires the creation of a typed security entity and the calculation of a process turn and a visual placement by a resolver.

## Why "swallow the news"?

Most "swallowing news" is not a fact that really does not exist at the bottom, but an error in grouping, covering or concealing UIrows after the projection.

```text
Case A: queue drain still falls on the same runtime turn

T1 user Q1
T1 assistant A1
T1 drained user Q2
T1 assistant A2

If the UI only treats the last assistant in the same turn as the text, A1 will be folded into history.
The user feels that the last round of assistant was not rendered.
```

```text
Case B: The queue item is removed, but there is no stable userInput entity to take over

Q[Q2] -> remove queue item
No userInput(sourceCommandId=Q2)

The user sees the queue disappear, but neither does the transcript.
```

```text
Case C: boundary marker has no anchor/placement

assistant A1 final
goalVerify started event is late or trace turnId is not equal to A1 turnId

If you can only append to the end, the marker will fall behind the wrong round.
```

```text
Case D: Multiple assistant segments are treated as one latest assistant template

assistant A1.1 before tool
tool result
assistant A1.2 final

If the projection only retains the latest, or the fork target is bound to the early raw assistant,
The final reply, tool results, or file references will be lost.
```

Root is not UI missing if, but CLI The projection did not begin with semantic stratification and authority sequencing.

## Design objectives

1. UI only consumes analyzed authority timeline, no longer based on `turnId + latestAssistantTextRow` Infer structure.
2. Every visible user input, anticipant security, company lifecycle, Goalvery lifecycle, fork marker, Background make-up has a stable business identity.
3. `eventSeq` Enter order only as fact, not as an authority for visual sorting.
4. `runtimeTurnId` Only runtime track belongs, not directly determines the process turn.
5. All non-tail placement by CLI Resolver processing; append-only delta sends snapshot resync when it does not express.
6. Disktop continuous shares the same authority snapshot syntax with web remote replayable, but deviability affects only the middle frame and does not change the final timeline.

## Layering principle

Timeline layer follows three points:

1. ** The authoritative order is aggregate sequence** in the session and is not a timestamp, row append order or UI array position.
2. **Input life cycle independent of model execution**. Now, let's get this straight, and then we'll get this straight. Que does not rely on the renderer memory to prove that he existed.
3. **DB Field Fact, No UI Layout**. Transcript protection is the field fact, not the UI schema of the "first bubble/ which card/ which swimming lane".

Press id to merge message/part The compatibility layer belongs only to the legacy clit merge, not the sorting authority. PixCode Adopt `event_sequence + input ledger + domain projection` And instead of keeping UIrows as a source of fact.

## Overall structure

```text
Raw Event Journal / Persisted Facts
  SessionEvent, message, part, target entry, task notification
        |
        v
Event Normalizer
  Normalize provider/runtime/legacy data into semantic events
        |
        v
Semantic Ledger
  Maintain typed entities and do not directly output UI rows
        |
        v
Timeline Constraint Graph
  Use cause / anchor / lifecycle / copy / wake to build edges
        |
        v
Timeline Resolver
  Calculate productTurnId, lane, placement, orderKey, visibility
        |
        v
Materializer
  Generate ResolvedTimelineSnapshot, which can be downgraded to rows.window during the compatibility period
        |
        v
UI
  Brainless rendering of resolved snapshot, no more guessing about turn tail or hidden message
```

## Minimum physics fields and field syntax

This post is being followed by the following: `sourceCommandId`,`anchorMessageId`,`lifecycleKey`,`visibility` Wait, does not mean that a physical column must be added. The more recommended form of durability is a small number of stable physical fields plus typed JSON refs:

```text
session_event / message / part
  id
  session_id
  sequence
  kind/type
  data JSON
```

`data JSON` Clear field syntax:

```json
{
  "refs": {
    "parentMessageId": "msg_user_1",
    "sourceCommandId": "cmd_queue_2",
    "anchorMessageId": "msg_assistant_1",
    "originSessionId": "sess_parent",
    "originMessageId": "msg_parent_assistant"
  },
  "lifecycle": {
    "state": "promoted"
  },
  "visibility": {
    "ui": "visible",
    "provider": "hidden"
  }
}
```

You can't compress these semantics into one. `pid`.`pid` Only tree-like paternity can be expressed, but conversion timeline at least has the following positive relationships:

```text
id
  who I am

sequence
  My authoritative order in the current session's fact stream

parent / response-to
  Which user message does the assistant respond to?

cause
  Which command / queue item / background wake am I triggered by

anchor
  Which message or turn should be anchored to on the marker display?

lifecycle
  Is command admitted, promoted, completed or failed?

origin
  Which original session/original message comes from after fork/copy?

visibility
  Is the UI visible, only the provider visible, or only affects the state?
```

If you force one to be used again, `pid` fields will be separated in different settings `response-to`,`display-after`,`caused-by`,`fork-from`,`compact-before`. Fields are small, but semantics are contaminated and resolver can still only guess.

## Core entity model

Semantic Ledger is not centred on UIrow, but on operational entities.

```ts
interface TimelineEntityBase {
  entityId: string;
  kind: TimelineEntityKind;
  lifecycleKey?: string;
  cause?: TimelineCause;
  anchor?: TimelineAnchor;
  visibility: "visible" | "modelOnly" | "stateOnly";
  lane: TimelineLane;
  productTurnId?: string;
  orderKey?: TimelineOrderKey;
  sourceCommandId?: string;
  copyPolicy: CopyPolicy;
}
```

Suggested type of entity:

| Entity             | Annotations                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `UserIntent`       | Real user input, user input after Que drain, model-only continuation, background notification wake |
| `ProductTurn`      | User visible or model-only .........                                                               |
| `AssistantSegment` | A piece of assistant roll output. There are several examples of a project turn                     |
| `WorkActivity`     | Activities within the Tool, Reasing, Subagent, Compact and others                                  |
| `TimelineBoundary` | goalVerify, fork, modelChange Waiting Subborder                                                    |
| `QueueItem`        | Future user intent, not transcript                                                                 |
| `BackgroundWork`   | detached Bash/subagent Runtime work, belong to Father session, no queue                            |

## Lane and Placement

Timeline is no longer only a "user message" and "assist message". Okay, we'll get you a new one, we'll get you a new one.

```text
queue
  QueueItem, only displayed in queue UI, does not enter transcript

trigger
  visible UserIntent or modelOnly UserIntent, create product turn

assistantWork
  assistant text / reasoning / tool / subagent / compact activity

turnTailBoundary
  goalVerify / fork, anchor the end of a logical turn

lightBoundary
  modelChange, as a lightweight round boundary

detachedState
  BackgroundWork state, usually displayed by summary/control surface

stateOnly
  Only affects status, does not enter timeline rows
```

Typical rake:

```text
0 lightBoundaryBeforeTurn
1 trigger
2 assistantWork
3 turnTailBoundary
4 detachedState
5 stateOnly
```

`stateOnly` You can't get in. `rows.window`. If a marker decides not to render, it should not be used as a hiiddenrow affecting virtual scrolling, turn grouping or history folding.

## Authority Sorting

Resolver Generates certainty `orderKey`:

```ts
interface TimelineOrderKey {
  branchEpoch: number;
  productTurnOrdinal: number;
  laneRank: number;
  entityOrdinal: number;
  lifecycleOrdinal: number;
}
```

Sorting sources are not timestamp, or row append, but binding maps:

```text
cause edge
  queue item -> drained UserIntent
  background work completed -> background wake UserIntent

anchor edge
  AssistantSegment A1 -> goalVerify(targetId, iteration)
  AssistantSegment A1 -> forkCreated/forkNotice

lifecycle edge
  compact started -> compact completed/failed/interrupted
  goalVerify started -> goalVerify completed/cancelled

turn edge
  ProductTurn trigger -> AssistantSegment / WorkActivity

copy edge
  fork source assistant -> child copied graph
```

Resolver uses the constraint map to make the data available. Reuse entity with the same location `entityOrdinal` Stable sort, cannot rely on DB id dictionary sequences.

## Key semantic rules

### Queue Drain

Que is the future user's intent, not binding the current runtime turn. After you have to create a new project turn.

```text
T1
  user Q1
  assistant A1 final

Q[Q2]

T2
  user Q2
  assistant A2
```

If runtime is still the same activeTurn Internally completed roundtrip, projection must also remove new `productTurnId`.`runtimeTurnId` Can't just be UI turn.

### Multiple Assistant

A project turn can contain multiple items:

```text
T1
  trigger: user Q1
  assistantWork:
    AssistantSegment A1.1
    ToolCall Bash
    ToolResult
    AssistantSegment A1.2 final
```

All security must be retained. UI can fold the early part, but resolver can't cover. fork/retry/action target hangs only on final stable completion.

### Compact

Compact is an important activity, not a user bubble, or a forced return base.

```text
T1
  user Q1
  assistantWork:
    assistant before compact
    compact running
    compact success
    assistant after compact
```

Manual `/compact` The command is the command entry and is not shown as normal user query. If there is no follow-up ansistant, compact can be shown as an independent weak timeline, but it is not an empty user turn.

### Goal Verify

Goalvery is turning tail baseary. Status as `targetId + goalIteration` Lord, `verificationId` Only as a single occurrence.

```text
T1
  user Q1
  assistant A1 final

BM goalVerify(target-1, iteration-1) running -> notSatisfied

T2
  trigger: modelOnly goal continuation
  assistant A2 final

BM goalVerify(target-1, iteration-2) running -> pass
```

Goalvery has to have anchory:

```text
anchor = anchorAssistantMessageId || anchorTurnId || explicit fallback placement
```

If anchor points to a turn that is already in the middle of the window and the current delta can only use an append, it is not possible to get a hard append to the end and should send snapshot resync.

### Model Change

Model change is light bombary, not antist work. Users only switch draft models without contamination transcript; Only next time accypted turn actually uses a new model to generate baseary.

```text
T1 assistant A1

BM modelChange(old -> new)

T2 user Q2
T2 assistant A2 using new model
```

The first round of a model does not constitute a model change. If the product decides modelChange Not visible in transcript, it should read `stateOnly` Or alone Banner state, not to enter. `rows.window`.

### Fork

fork should be graph cut, not DOM Row or current last observer.

```text
parent:
T1 user Q1
T1 assistant A1 final  <-- fork source
BM goalVerify #1
Q[pending]
BG[background running]
T2 active running

child:
copy graph <= A1 final
copy session config
copy eligible goal state / verifier entries
do not copy queue
do not copy background work
do not copy continuation inbox
do not copy active run fields
```

Father session adds:

```text
BM forkCreated(childSessionId, anchor=A1)
```

Child session adds:

```text
BM forkNotice(parentSessionId, anchor=A1-copy)
```

Goal fork state needs to copy the target and verifier timeline before the fork point, and rewritten by copied verifier `anchorAssistantMessageId` To Child message id. Not here. bootstrap/protocol Layer `setTarget` Recreate an empty target.

Fork's core is not just a copy, but **copy by value + policy**:

```text
parent session S1
  seq 1  U1
  seq 2  A1
  seq 3  U2
  seq 4  A2  <-- fork point

child session S2
  seq 1  fork.created {
           originSessionId: S1,
           originMessageId: A2,
           originSequence: 4
         }
  seq 2  U1' { originMessageId: U1 }
  seq 3  A1' { originMessageId: A1 }
  seq 4  U2' { originMessageId: U2 }
  seq 5  A2' { originMessageId: A2 }
```

So each of the later fork's articles had two identities:

```text
local identity
  New id / new sequence in child session
  Used for sorting, rendering, continuing conversations, and anchor parsing

origin provenance
  parent session / parent message / parent sequence
  Only used for tracing sources, displaying sources, and debugging, and does not participate in child UI placement.
```

All local quotes copied must be remap to the local id:

```text
parent:
  S1.A2.parentMessageId = S1.U2

child:
  S2.A2'.parentMessageId = S2.U2'
  S2.A2'.originMessageId = S1.A2

mistake:
  S2.A2'.parentMessageId = S1.U2
```

The same rule applies. `anchorMessageId`,`sourceCommandId`, goal verifier anchor, compact anchor. If the reference object is not copied, it cannot continue as child local anchor, but only downgraded to `originRef` Or diagnostics fallback.

### Background Bash / Subagent

Background work is detached runtime work, not quee and not normal usr message.

```text
T1
  user Q1
  assistantWork:
    Agent(run_in_background=true)
    tool result: backgrounded
    assistant A1 final
  completed

BackgroundWork BG1 running

BG1 completed
  -> BackgroundWakeCommand

T2
  trigger: modelOnly backgroundNotification(BG1)
  visible user bubble: none
  assistantWork:
    assistant A2 handles <task-notification>
```

User ruling: Background notification does not need to be shown as a user bubble. This article modeles it as `visibility=modelOnly` It's... `UserIntent`, you can create a program turn, but you do not generate a video user row. Whether to add a lightweight system baseary is not in the current design; Default does not enter transcriptrows.

Still consumption via runtime commonQue, do not add a session `executeTurn`. If active loop is still legal roundtrip, notification can co-operate; idle passes by model-only Wake line continues.

## Snapshot Contract

Ultimately, UI would ideally consume structured snapshot, not flat rows:

```ts
interface ResolvedTimelineSnapshot {
  revision: number;
  branchEpoch: number;
  nodes: TimelineNode[];
  queue: QueueState;
  backgroundWorks: BackgroundWorkSummary[];
  controls: SessionActionAvailability;
}

type TimelineNode = ResolvedTurnNode | ResolvedBoundaryNode | ResolvedMaintenanceNode;

interface ResolvedTurnNode {
  productTurnId: string;
  trigger?: ResolvedTrigger;
  assistantSegments: ResolvedAssistantSegment[];
  workActivities: ResolvedWorkActivity[];
  tailBoundaries: ResolvedBoundaryNode[];
}
```

Compatibility period can continue materialize `rows.window`, but the rows have to bring the result:

```text
entityId
productTurnId
lane
placement
anchor
orderKey
visibility
lifecycleKey
sourceCommandId
```

UI can temporarily follow the existing components, but no longer use them. `turnId + latestAssistantTextRow` Infer logical structure.

## Delta and Resync

Existing append-only delta can keep it, but the semantics must be tightened:

```text
New at the end
  row.appended

Lifecycle status updates
  row.upserted

Branch deletion
  row.removed

text increment
  row.delta

Non-tail insertion / rearrangement / late placement correction
  snapshot.resync
```

Don't let clients use it `row.upserted` Simulate moving because there is only an application to press rowId replace, do not change location. As long as the restolver finds a visible entity `orderKey` In the middle of the sent window, send snapshot resonc or enter a new snapshot epoch.

## Staying the constant.

Resolver must run constant checks after each generation of snapshot. Do not send a bad snapshot to UI if it fails, record an error and expose the diagnosis in the development environment.

```text
Input conservation
  Each visible inputId must be in either QueueItem or UserIntent row.
  You can't have both sides, you can't have both sides.

assistant conservation
  Each assistantMessageId must correspond to an AssistantSegment.
  Later assistants cannot overwrite the previous assistant.

compact conservation
  Each compact operationId/inputId corresponds to a WorkActivity.
  started/success/failed/interrupted updates the same entity.

goal verify conservation
  There is only one boundary entity for the same targetId + iteration.
  verificationId is an alias, not the UI primary identity.

fork conservation
  The fork source must be a stable assistant segment.
  child cannot contain parent queue, live background work, pending background result, continuation inbox, active run fields.

background conservation
  Each completed background notification is either pending wake or has generated a modelOnly wake turn.
  No visible user bubble is generated.

Rendering conservation
  The visible entity must have a renderer.
  stateOnly entities must not enter timeline rows.
  hidden/modelOnly trigger must not affect visible user turn count.
```

## Real and lasting structures

2026-07-07 Read only the real and lasting data on the machine, confirming that the data related to conversion is not a single database fact source, but a three-layer:

```text
UI v4 virtual projection
  <- pixcode protocol snapshot/live
    <- CLI transcript store: ~/.pixcode/cli/db/db.sqlite
       - session
       - message(id, session_id, time_created, time_updated, data JSON, sequence)
       - part(id, message_id, session_id, time_created, time_updated, data JSON, sequence)
       - session_entry(...)

App metadata store: ~/Library/Application Support/ai.z.pixcode/pixcode.db
  - sessions / workspaces / follow_up_queue / session_notifications
  - The complete transcript is not saved

Task list/search index: ~/.pixcode/v2/tasks-index.sqlite
  - tasks / task_groups / searchable_text
  - Only services list, grouping, and search, and should not be used as a message sequence truth source
```

Real. CLI DB is the repository of the body of the session. The scale of this check:

| Store                 | Count / Schema fact                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `session`             | 2,989 rows                                                                                       |
| `message`             | 26,942 rows,`data` Yes. JSON, the physics column already exists `sequence`                       |
| `part`                | 96,112 rows,`data` Yes. JSON, the physics column already exists `sequence`                       |
| `session_entry`       | 1,402rows, mainly `target_completion_verification` and `runtime/bash_shell_selection`            |
| app `follow_up_queue` | Current 0rows, structured as `session_id + position + payload`, not a transcript sequence source |

`message` / `part` \_Other Organiser

```text
message:
  order by sequence is null, sequence, time_created, rowid

part:
  order by message_id, sequence is null, sequence, time_created, id
```

That means the code is already in place. `sequence` Sort fields as new data master, for missing `sequence` , the data is kept in fallback.

## Risk of real data exposure

It is not that the database has no sorted fields at all, but that the sorted fields and semantic anchors are not reliable enough.

```text
0014_message_part_sequence migration
  applied at 2026-06-29 06:50:36 EDT

NULL sequence rows observed after migration
  message.sequence null: 1,690 rows
  part.sequence null:    5,933 rows
  affected sessions:       331
  range: 2026-06-29 07:50:30 EDT -> 2026-07-07 09:01:35 EDT
```

And so... NULL `sequence` It's not just an old data bag. There are still writing, importing, repairing scripts, raws in the current or near future SQL Or other unpositioned bypasses. `saveMessage` / `savePart` It's written in the old language. SQL Write directly. verified fork main path `persistMessage` / `persistPart` / session-store Repository, no longer be considered NULL (a) Default suspicion of security; Follow-up should continue to use logs and DB invariant to find the real bypass.

Semantic fields are also clearly undercovered:

| Field / fact                 |        Count |
| ---------------------------- | -----------: |
| `message.data.semantics`     | 569 / 26,942 |
| `message.data.anchor`        | 432 / 26,942 |
| `message.data.anchor.turnId` | 425 / 26,942 |
| `part.type = timeline`       |  45 / 96,112 |
| timeline `anchorMessageId`   |      21 / 45 |
| timeline `anchorTurnId`      |      10 / 45 |

Timeline type distribution:

| `timelineType`       | Count |
| -------------------- | ----: |
| `model_change`       |    24 |
| `goal_verification`  |    10 |
| `session_fork`       |     6 |
| `context_compaction` |     5 |

This explains why they are so easy to float: there are plenty of marker in real data that doesn't have enough anchords, resolver can be misled after the cold recovers, late event, fork copy, queue dry if it's based only on append position, timestamp or current turn.

## Enduring field and database relations

This does not require that all resolver fields be directly transformed into database columns. The correct hierarchy should be:

1. `~/.pixcode/cli/db/db.sqlite` It's... `session/message/part/session_entry` It's the authoritative source of fact for the transformation of the process.
2. app `pixcode.db` Save only app metadata, notifications, renderer-local Que, not as a transcript sequence source.
3. `tasks-index.sqlite` Saves only tasklists, searches, grouping, not as a transcript sequence source.
4. New writing `message` / `part` It must be unified, promise. `sequence` Non-empty and same session/ message stable monotonous.
5. New timeline part must record ancher and security fields, for example `anchorMessageId`,`anchorTurnId`,`lifecycleKey`,`visibility`,`timelineType`.
6. Keep new user intent, queue dry, Background make `sourceCommandId` / `cause` / `origin` / `turnId` Otherwise UI cannot distinguish between real user input, queue consumption, model-only wake.
7. CLI Cold resume must be re-fed to the same resolver from papered facts, instead of writing a different hydration logic.
8. Materialized snapshot `entityId/productTurnId/orderKey` But the cache is not a source of fact.

Whether a physical column is needed in the database and is to be treated on a risk-based basis:

```text
Must be repaired first
  All future message / part writes are sequenced.
  Historical/exception data without sequence must be deducible when read and must not be discarded.

It is recommended to add new or equivalent implementations
  session_command / session_input ledger.
  express at least command/input admitted -> promoted -> cancelled/failed of durable life cycle.
  It can be an independent table or command.* events in session_event;
  But it cannot only exist in the renderer-local queue or runtime memory.

It is recommended to enhance the JSON contract
  semantics/anchor/sourceCommandId/cause/visibility/lifecycleKey.
  These fields are resolver semantic anchors, suitable for incremental writing of JSON and maintaining compatibility with old data.

Adding physical columns is not a priority yet.
  productTurnId/orderKey/lane/placement.
  These are resolver outputs, not raw facts. Can be cached, but should not be the only fact.
```

The recommended minimum lasting boundary:

```text
event_sequence or session_sequence
  session_id
  next_sequence

session_command / session_input
  id
  session_id
  kind
  delivery_kind
  client_mode
  payload_json
  admitted_sequence
  promoted_sequence
  promoted_message_id
  status
  time_created
  time_updated

message / part
  sequence is not empty
  data JSON with typed refs / semantics
```

If there is a uniform allocator that ensures that all transcript facts use the same set of single-tangible sessions, you can not add `session_sequence` Tables; Otherwise, you should add or equalize an allocator to avoid creating uncomparable sequences of message, part, session_entry, and company.

Roots are not simple " database with one less sorted field ". The real question is: `sequence` Existing but incomplete coverage and low coverage of semantic anchors; Therefore, protection snapshot must be authoritative, not let UI or hydration from row order, role, turnId Inverted.

## Test and acceptance layer

First. L1/L2 Hold on. Resolver, pick representation. E2E. Old E2E No one-time green, but each accepted case must be clear setup/action/assert.

```text
L1: Semantic Ledger / Resolver golden
  Input event sequence -> typed entities -> resolved orderKey/nodes

L2: Materializer / profile convergence
  continuous/replayable final snapshot consistent
  late placement triggers resync

L3: UI render unit
  The UI is only rendered according to resolved nodes, without re-guessing turn tail

L4: E2E representative
  Queue drain is visible in both rounds of assistant
  compact does not generate user bubbles and does not fragment assistant work
  goal verify press anchor turn turn tail
  modelChange does not pollute first round and draft switching
  fork graph cut does not copy queue/background
  merged assistant fork only allows the last stable segment
  background completion model-only wake does not display user bubbles
```

## Migration proposal

1. Adjudication and freezing in docs `eventSeq/runtimeTurn/productTurn/visualPlacement` Four layers of boundary.
2. Audit all first. `message` / `part` Write Paths, Disable Surrounding session-store repository; Add DB invariant after repair, avoid moving and continue manufacturing NULL `sequence`.
3. Existing NULL `sequence` Do compatibility backfill or read-time stabilization. Read-time extrapolation does not change historical facts, but must ensure that the same session multiple times hydrate is given the same order.
4. New or equivalent realization `session_command` / `session_input` Queued prompt, Background make, resume input admitted/promoted Life cycle sustainability.
5. Complete v4 facts for new writing `semantics`,`anchor`,`sourceCommandId`,`cause`,`origin`,`visibility`,`lifecycleKey`. When old data fields are missing, it is extrapolated by a resolver without a destructive migration.
6. Generate child local id/ local security for fork supported message, and remap child internal recs; Private id only enters `origin*` provenance.
7. For v4 row/snapshot Increase `entityId/productTurnId/lane/placement/anchor/visibility/lifecycleKey/orderKey`.
8. Add Semantic Ledger and Timeline Researcher, with only queue, ansistant security, compact, goalVerify, fork, modelChange, background wake.
9. Materializer continues to export old rows, but rows come from resolved graph; Anything that can't come back to the group. message/part We must enter the diagnostics fallback row and do not allow for silent abandonment.
10. UI render numbers to consumption result, phase out `turnId + latest assistant` The inference logic.
11. Cold resume, desktoop continuous, web remote capable of all going the same resolver.
12. Logs and development-style diagnostics against constant failure to snapshot silently enter UI.

## Issues requiring follow-up of separate decisions

1. Background nonfiction needs lightweight system baseary. Current decision: does not show as a user bubble, defaults do not enter transcript rows.
2. modelChange Finally, timeline row, or... SessionPane/banner state. Either way, you can't pollute in the form of hiidden row. rows.window.
3. Goal Verifing continues compact/fork The lock. The current case catalog expresses no independent lock, but formal-proof And partial realization remains the old semantic and requires a separate response.
4. append-only Whether delta expands `row.inserted/row.moved`. This paper does not recommend expansion, and non-tail changes are uniform snapshot resync, reducing the client error face.

## Conclusions

We can't continue with the sequence and the ingestion of information. CLI Projection as "row append reducer". CLI Need to become real timeline order:

```text
Unification of facts
  raw events -> typed semantic entities

Order normalization
  constraint graph -> productTurnId / lane / orderKey

Display normalization
  resolved snapshot -> UI brainless rendering

Conservation and normalization
  Input, assistant, compact, goal, fork, background all have invariant
```

It's only by doing this level that the UI can really not guess, make up, don't swallow.
