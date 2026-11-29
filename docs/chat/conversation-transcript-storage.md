# Conversation Transcript Storage

> **Implementation status: landed.** `0014_message_part_sequence` / `0015_message_part_sequence_backfill_and_guard`
> provide stable ordering, contracts declare `MessageSemantics` / `TimelinePart`, and V4 hydration consumes timeline parts.
> Phases 1–5 below remain as the implementation trail and no longer represent pending work.

## Background

The chat transcript's core model remains:

```text
session -> message -> part
```

This main line must not be split further by `session_entry`, renderer stores, text metadata, or a separate timeline table.
A timeline is a structured fragment in the chat content flow, so it should be a kind of `part`:

```text
message.parts[] includes { type: "timeline", ... }
```

But `timeline` cannot be arbitrary JSON. It must be declared by contracts and protocol schemas,
with runtime writes, snapshot recovery, and UI rendering all consuming only this strong structure.

## Design principles

| Principle                               | Description                                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Timeline is a part                      | compact, fork, goal verification, and model change all write as `part.type="timeline"`.                                                   |
| JSON is not a catch-all bag             | Timeline fields still live in `part.data` JSON, but are constrained by TypeScript types and Zod protocol schemas.                         |
| Role and product semantics are separate | `message.role` means only the provider role; real users, model-only reminders, commands, and timelines are declared by explicit fields.   |
| Ordering is explicit                    | Message and part render order must not depend on id lexicographic order.                                                                  |
| Old data remains readable               | New versions must recover from legacy compaction parts, fork text metadata, goal session_entry, and renderer-only model_change semantics. |

## Database structure

The existing `message` / `part` tables remain, with core data still stored in `data` JSON.
This change adds only what ordering and query stability require.

### message.sequence

```sql
alter table message add column sequence integer;

create index if not exists message_session_sequence_idx
  on message(session_id, sequence, time_created, id);
```

Semantics:

- `sequence` is a message's stable render order within a session.
- New message writes allocate it in-transaction as that session's `max(sequence) + 1`.
- Updating the same message keeps its original sequence.
- Old-data backfill solidifies the existing order: `time_created, rowid`.
- Read-path fallback: `sequence is null, sequence, time_created, rowid`.

### part.sequence

```sql
alter table part add column sequence integer;

create index if not exists part_message_sequence_idx
  on part(message_id, sequence, time_created, id);
create index if not exists part_session_sequence_idx
  on part(session_id, message_id, sequence);
```

Semantics:

- `sequence` is a part's stable order within a message.
- New part writes allocate it in-transaction as that message's `max(sequence) + 1`.
- Updating the same part keeps its original sequence.
- Old-data backfill solidifies the old order: `message_id, time_created, rowid/id`.
- Read-path fallback: `sequence is null, sequence, time_created, id`.

## Message semantics

`UserMessageInfo` and `AssistantMessageInfo` gain an optional `semantics` field. The field is stored in
`message.data`, not an extra table, because it describes the message itself and needs no cross-message queries.

```ts
interface MessageSemantics {
  origin: "real_user" | "agent_runtime" | "system" | "migration";
  kind:
    | "user_prompt"
    | "slash_command"
    | "system_reminder"
    | "background_notification"
    | "subagent_notification"
    | "todo_reminder"
    | "rewind_notice"
    | "fork_notice"
    | "timeline_event"
    | "compact_summary"
    | "assistant_response";
  source?: string;
  commandName?: string;
  uiVisibility: "visible" | "hidden" | "debug";
  providerVisibility: "visible" | "hidden";
  transcriptVisibility: "visible" | "hidden";
}
```

During the compatibility period, old fields remain:

- `synthetic`
- `source`
- `visibility`
- `source` / `visibility` / `runtimeMessage` in text part metadata

New writes must also write `semantics`; old fields serve only legacy fallback and downgrade compatibility.

Core mapping:

| Data                         | origin        | kind                    | uiVisibility | providerVisibility |
| ---------------------------- | ------------- | ----------------------- | ------------ | ------------------ |
| Ordinary user input          | real_user     | user_prompt             | visible      | visible            |
| Visible `/goal xxx` command  | real_user     | slash_command           | visible      | visible            |
| `/compact` operation         | real_user     | slash_command           | hidden       | hidden             |
| goal continuation            | agent_runtime | system_reminder         | hidden       | visible            |
| background task notification | agent_runtime | background_notification | hidden       | visible            |
| subagent notification        | agent_runtime | subagent_notification   | hidden       | visible            |
| todo reminder                | agent_runtime | todo_reminder           | hidden       | visible            |
| timeline carrier             | system        | timeline_event          | visible      | hidden             |
| compact summary context      | agent_runtime | compact_summary         | hidden       | visible            |
| assistant body text          | agent_runtime | assistant_response      | visible      | visible            |

## Timeline Part

Add a `MessagePart` type:

```ts
type TimelinePart =
  | ContextCompactionTimelinePart
  | GoalVerificationTimelinePart
  | SessionForkTimelinePart
  | ModelChangeTimelinePart;

interface TimelinePartBase {
  id: PartId;
  sessionID: SessionId;
  messageID: MessageId;
  type: "timeline";
  timelineType: "context_compaction" | "goal_verification" | "session_fork" | "model_change";
  display: "separator" | "worklog";
  status?: string;
  anchorMessageId?: MessageId;
  anchorTurnId?: TurnId;
  time?: {
    start?: number;
    end?: number;
  };
}
```

### ContextCompactionTimelinePart

```ts
interface ContextCompactionTimelinePart extends TimelinePartBase {
  timelineType: "context_compaction";
  operationId: string;
  trigger: "manual" | "auto" | "reactive" | "partial" | "session_memory";
  phase?: "standalone_turn" | "pre_request" | "mid_turn" | "reactive";
  compactReason?: string;
  boundaryId?: string;
  summaryMessageId?: MessageId;
  preCompactTokenCount?: number;
  postCompactTokenCount?: number;
  truePostCompactTokenCount?: number;
  attempt?: number;
  maxAttempts?: number;
  reason?: string;
}
```

### GoalVerificationTimelinePart

```ts
interface GoalVerificationTimelinePart extends TimelinePartBase {
  timelineType: "goal_verification";
  targetId: string;
  verificationId: string;
  goalIteration?: number;
  verification?: {
    passed: boolean;
    reason: string;
    nextAction?: string | null;
  };
}
```

### SessionForkTimelinePart

```ts
interface SessionForkTimelinePart extends TimelinePartBase {
  timelineType: "session_fork";
  parentSessionId: SessionId;
  targetMessageId: MessageId;
  targetCheckpointId?: string;
  restoredFileCount?: number;
}
```

### ModelChangeTimelinePart

```ts
interface ModelChangeTimelinePart extends TimelinePartBase {
  timelineType: "model_change";
  fromModel?: {
    providerId: string;
    modelId: string;
    variant?: string;
    label?: string;
  };
  toModel: {
    providerId: string;
    modelId: string;
    variant?: string;
    label: string;
  };
}
```

## Write rules

Every timeline must attach to a message.

| Scenario       | message                                                                                                 | part                          |
| -------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------- |
| manual compact | synthetic assistant carrier                                                                             | `timeline/context_compaction` |
| auto compact   | Current or synthetic assistant carrier, per existing worklog semantics                                  | `timeline/context_compaction` |
| fork notice    | Synthetic user or assistant carrier in the fork child, keeping the old fork notice during compatibility | `timeline/session_fork`       |
| goal verifier  | Synthetic assistant carrier anchored to the verified assistant                                          | `timeline/goal_verification`  |
| model change   | Insert a synthetic assistant carrier before the next accepted user input                                | `timeline/model_change`       |

Update rules:

- started -> completed/failed/interrupted updates the same timeline part.
- `part.id` is identity and `part.sequence` is position; updates must not change sequence.
- The same semantic timeline needs a stable identity:
  - compact: `operationId`
  - goal verification: `targetId + goalIteration`, or `verificationId` without an iteration
  - fork: `parentSessionId + targetMessageId + targetCheckpointId`
  - model change: `task/session + createdAt + requestId`

## Compatibility strategy

### New versions reading old data

New versions perform legacy canonicalization when reading sessions:

1. If message/part sequence is missing, fall back to the old order and optionally backfill in the background.
2. If message semantics are missing, derive them from old fields:
   `synthetic/source/visibility/part.metadata/runtimeMessage`.
3. Legacy compaction parts remain recognized and project as `timeline/context_compaction`.
4. Legacy fork text metadata remains recognized and projects as `timeline/session_fork`.
5. Legacy goal verifier `session_entry` remains recognized and projects as `timeline/goal_verification`.
6. Legacy model changes existed only in renderer memory and get no historical recovery.

Legacy fallback exists only on the read side; new writes must write `timeline` parts.

### Downgrade compatibility

If users must open data with an old version after upgrading without crashing, a compatibility window is needed:

- During compatibility, compact keeps dual-writing the old `compaction` part.
- During compatibility, fork keeps dual-writing old synthetic notice metadata.
- During compatibility, goal verifier keeps writing `session_entry`.
- Old versions not recognizing `part.type="timeline"` may not fully display new timelines; that is downgrade display loss and must not affect new-version reads.

If old versions must never encounter unknown part types, first release a transition version where
"old versions tolerate unknown parts", then start writing `timeline` parts. Otherwise only new versions reading old data can be guaranteed, not unlimited binary downgrade.

## Current implementation boundary: solidify the CLI and data structures first

Phase one does not change UI rendering behavior. The goal is for agent/CLI-written data itself to be complete,
ordered, and recoverable, with the UI later consuming only a stable transcript.

This phase includes:

1. session-store migration, sequence backfill, and read/write ordering.
2. contracts and the PixCode protocol adding `timeline` parts and message semantics schemas.
3. CLI runtime writing compact, fork, goal verification, and model change timelines.
4. CLI snapshot / protocol mapper reading and writing timeline parts.
5. Legacy data canonicalization on CLI/shared read paths, keeping old data readable.

This phase excludes:

1. Rewriting `packages/ui` timeline projection.
2. Deleting existing renderer fallbacks.
3. Changing current chat-list and divider visuals.
4. Forcibly removing legacy compaction parts, fork text metadata, or goal `session_entry`.

After phase one, the UI can keep rendering through old paths; new snapshots already carry canonical
`part.type="timeline"`, preparing the phase-two UI consumption-source switch.

## Read path

New snapshot construction:

1. Read from `message` by `sequence`.
2. Read from `part` by `message_id, sequence`.
3. `mapMessagePart` recognizes `type="timeline"` and maps it directly to the protocol.
4. Phase one keeps existing UI fallbacks without requiring immediate UI timeline-part consumption.
5. Phase two then has UI projection prefer generating render rows from timeline parts.

Legacy compaction/session_entry/text metadata fallbacks remain until the UI switch completes and validates.

## Code locations

| Layer                     | Files                                                                                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| migration                 | `apps/pixcode-cli/packages/adapters/src/storage/session-store/migrations.ts`                                                                          |
| rows/repositories         | `apps/pixcode-cli/packages/adapters/src/storage/session-store/rows.ts`, `repositories/messages.ts`                                                    |
| contracts                 | `apps/pixcode-cli/packages/contracts/src/interfaces/session-store.port.ts`                                                                            |
| runtime writes            | `apps/pixcode-cli/packages/core/src/runtime/methods/message-persistence.ts`, `compact-persistence.ts`, `session-fork.ts`, `events.ts`, model set path |
| protocol                  | `packages/shared/src/pixcode-protocol/index.ts`, `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/message-mapper.ts`                         |
| shared read compatibility | `packages/shared/src/pixcode-session-visible-content.ts`, `packages/shared/src/pixcodePersistedMessageMerge.ts`                                       |
| V4 transcript hydration   | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`, `product-projection.ts`                                        |
| UI projection             | `packages/ui/src/v4/conversationProjectionStore.ts`, `packages/ui/src/v4/sessionDataLayer.ts`                                                         |

## CLI / data-layer implementation trail

### Phase 1: stable ordering without changing business semantics

- Add `message.sequence` and `part.sequence` migrations.
- Backfill old-data order.
- Repository writes allocate sequence for new messages/parts and keep sequence when updating existing rows.
- Repository reads prefer sequence, falling back to the old order when missing.
- Add session-store unit tests covering stable order for same-millisecond messages/parts.

### Phase 2: extend the transcript schema

- Add `MessageSemantics` and `TimelinePart` types in contracts.
- Add the `part.type="timeline"` schema in the protocol.
- Message mapper supports timeline part pass-through.
- Readers stay compatible with unknown legacy fields, avoiding old-data failures from missing fields.

### Phase 3: unify CLI timeline write helpers

- Add timeline write/upsert helpers in the runtime persistence layer.
- Helpers create synthetic carrier messages, allocate part identities, and set sequence.
- started -> completed/failed/interrupted updates only the same timeline part's data/status.
- All timeline payloads are created through contracts types; business paths must not hand-write scattered JSON.

### Phase 4: migrate core business writes

- compact: write `timeline/context_compaction`, still writing the old `compaction` part during compatibility.
- fork: fork child sessions write `timeline/session_fork`, still writing old fork notice metadata during compatibility.
- goal verification: write/upsert `timeline/goal_verification`, still writing `session_entry` during compatibility.
- model change: record pending model changes first, writing before the next accepted user input
  `timeline/model_change`; if the user only switches without sending, the transcript stays unpolluted.
- synthetic system reminder / command: write `message.semantics`, still keeping old
  `synthetic/source/visibility` fields during compatibility.

### Phase 5: CLI snapshot and recovery validation

- Session snapshots output canonical timeline parts.
- Compact recovery recognizes both new timeline parts and legacy compaction parts.
- Goal verification cold starts prefer timeline parts, falling back to `session_entry` when missing.
- Confirm desktop continuous and web remote replayable both recover from the same session snapshot,
  without sinking business timeline state into relay/main.

### Phase 6: phase-two UI switch preparation

- After the CLI/data phase completes, switch UI projection separately.
- The UI switch changes only the consumption source: timeline parts first, legacy fallback as backstop.
- Removing legacy writes needs another compatibility-window decision.

## Testing requirements

Must cover:

- Old DBs without sequence: order unchanged after startup.
- Old same-millisecond messages: sequence/fallback solidifies the old `rowid` order.
- Old same-millisecond parts: part order stable.
- Legacy compact parts: CLI/shared read paths recognize them without breaking snapshots.
- Legacy fork notices: CLI/shared read paths recognize them without breaking snapshots.
- Legacy goal verifier session_entry: CLI/shared read paths recognize it without breaking snapshots.
- New compact/fork/goal/model timeline writes: all appear in snapshots as `part.type="timeline"`.
- Desktop continuous and web remote replayable recover only from agent/session snapshots, without sinking timeline state into relay/main.

## Open questions

- Whether full binary downgrade compatibility is needed. If so, old versions must first tolerate unknown part types.
- Whether model-change persistence timing is fixed as "before the next accepted user input". Changing to "persist immediately on successful switch" would let mere model trial-selection pollute historical timelines.
- Whether compact worklog/boundary classification affects only UI projection or also needs persistence. The current design persists `display`, avoiding UI inference.
