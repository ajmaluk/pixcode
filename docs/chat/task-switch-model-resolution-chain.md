# Current-model determination chain after a Task switch

Updated: 2026-07-17

In V4, a task/session switch is a pane binding and topic subscription switch. The current model is no longer guessed by the renderer in stages from task meta, message history, and workspace defaults; `ConversationSnapshot.config` is the sole display authority for a bound session.

## Switching and subscription

```text
sidebar sessions-index summary
  -> pane binds sessionId
  -> subscribe conversation/<sessionId>
  -> initial snapshot (or replayable recovery snapshot)
  -> ConversationProjectionStore atomic replacement
  -> SessionPane / V4ComposerToolbar read snapshot.config
```

- `sessions-index` provides only list summaries, phase, lightweight interaction counts, and the like; it does not provide the complete conversation config.
- The conversation snapshot contains rows, phase, config, inputRouting, actions, and control; the UI does not assemble a new session's first frame from the old session's store cache.
- Snapshots are validated by subscription/generation/seq. A gap triggers recovery; during recovery, a late online frame cannot overwrite the new snapshot.
- Desktop uses online continuous frames and phone remote uses replayable recovery; the terminal snapshot is the same for both.

## Model display and recovery

Before the snapshot arrives, the toolbar is in a not-ready state and does not pass off the workspace default model as a historical session model. After it arrives:

1. `snapshot.config.provider/model/thought` decides the current display.
2. The workspace `configOptions` provides only the selectable catalog and provider metadata.
3. The UI does not write back to the session based on whether the model is "still visible"; entitlement loading, menu filtering, and ordering affect only catalog display.
4. If the current model has been deleted by the Agent workspace registry, the Agent selects a fallback by `default → last-used → catalog first` at a safe boundary (idle or the next turn admission) and atomically projects the model, actual thought, and thoughtLevels with `ModelSelected`.
5. Neither before nor after the snapshot arrives may the renderer send the menu's first item as an automatic switch; an explicit user selection goes through `switchModelConfig` once, closed out by revision/CAS and the Agent projection.

On cold recovery, the CLI rebuilds the projection and runtime config from persistent message/part/session facts. `rowId`, the renderer store, and the sessions-index summary are none of them the model persistence authority.

## Workspace and session isolation

- Existing session: the model comes from that session's runtime/projection.
- Draft pane: the model comes from the draft seed and workspace default, until createSession establishes session authority.
- Switching sessions does not write the draft workspace default into a historical session.
- Workspace identity uses `workspaceIdentity?.trim() || workspacePath`; remote recovery must also retain `remoteSessionId`, and subscriptions, caches, or provider registries must not be reused by path alone.

## Differences on reopening

Reopening may hit the local projection store's UI cache and thus display faster, but the subscription must still be calibrated with an initial/recovery snapshot. Whether the CLI record is still in memory affects only recovery cost, not the model source; after a runtime epoch change, resubscription is required and the old projection cannot continue to be treated as authority for sending.

## Current code entry points

- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/v4/conversationProjectionStore.ts`
- `packages/ui/src/v4/agentConversationTransport.ts`
- `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/conversation-topic-publisher.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
