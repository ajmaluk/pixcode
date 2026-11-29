# Synthetic Timeline Dividers

## Background

The chat area has several kinds of non-body timeline dividers: context compaction, session fork, model change, and goal verification targets. These messages explain session state changes and are not part of the assistant body. For the new turn view model see [conversation-turn-view-model.md](./conversation-turn-view-model.md); for the persistent storage specification see [conversation-transcript-storage.md](./conversation-transcript-storage.md).

## Behavior constraints

- A timeline divider must first be classified as worklog or boundary before a ChatView render row is generated.
- Compact is an assistant turn's worklog: a completed auto compact can attach to the following assistant's history prefix and be folded by "worked for xxx"; running / retrying compact must stay visible.
- Goal verification and session fork are boundaries: they must not attach to the previous or next assistant's history prefix / suffix.
- When context compaction starts, after sending `/compact` a `context_compaction` started divider is inserted locally at once, and the user should immediately see the "context is compacting" state; on completion the same divider updates to completed.
- The local optimistic compact divider and the agent lifecycle divider must merge into the same UI message. The agent lifecycle may have no `inputId`; in that case "the newest local running compact divider + a non-local operationId" serves as the fallback match.
- Running `context_compaction` and `goal_verification` timelines are already dedicated progress feedback, and the bottom ChatLoading must hide during the corresponding active work. `session_fork` and `model_change` are only explanatory dividers and do not themselves sustain the main turn's running state.
- Running / retrying compact and goal verification are assistant output boundaries and do not belong to the previous or next assistant's work duration; before entering such a divider, any ordinary assistant still streaming must be frozen. A completed auto compact renders as the following assistant's worklog prefix and is no longer frozen separately as a top-level boundary. `session_fork` and `model_change` do not freeze assistant duration.
- `session_fork` and `goal_verification` come from agent / snapshot synthetic timelines and must be restored with the snapshot.
- Legacy `model_change` is a renderer-local UI timeline marking where a model change occurred; after transcript v2, newly occurring model changes should be written to the agent-side `part.type="timeline"`. It still is not injected into agent context and is not persisted as an agent message.

## Stable identity

- `PixCodePersistedMessage.id` stores the protocol-side original `messageId`. Snapshot restore prefers that id, avoiding different ids for live and restored messages.
- When an old snapshot has no `id`, the UI generates a fallback id from the timeline semantics:
  - `context_compaction`: `operationId`
  - `goal_verification`: `targetId + goalIteration`; `verificationId` only denotes the verifier attempt
  - `session_fork`: `parentSessionId + targetMessageId + targetCheckpointId`
- When aligning a terminal snapshot, timeline deduplication checks both id and semantic identity. This way old data, replayable restore, and desktop continuous terminal snapshots never insert the same divider twice or move it to the wrong position.

## Multi-end boundaries

This specification only adjusts message projection, restore deduplication, and ChatView rendering; it does not change the task realtime path:

- Desktop still uses `desktop-continuous` direct realtime.
- Mobile remote control still uses `web-remote-replayable` snapshot / gap recovery.
- Relay and main process add no task/session business state.

## Model name reading stability (SSV02)

When the same Host's model-selection View re-reads due to a selection change, historical model-change dividers resolve Provider names with the same-owner catalog retained by the existing hook. The full View's effectiveSelection and send validation still consume only the ready state; switching Host/service does not carry over the old catalog. A truly missing or deleted Provider still displays its ID; temporary loading is not treated as the Provider disappearing.

While an existing session's configuration has not yet been restored, the toolbar must not borrow the new-task default model. Model menu display and scroll animation are isolated by workspace/session; on first configuration restore the current name displays directly, without treating the restore as a user model switch that plays an old/new name coexistence animation. Known draft selections may continue to display, and a genuinely empty selection or read failure keeps the existing repair entry point.
