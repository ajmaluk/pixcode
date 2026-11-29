# Model path current audit

Updated: 2026-07-17

> **Historical audit, superseded by the Provider Refactor.** This document records the pre-migration App Provider Snapshot,
> `runtimeModel` fallback, and workspace catalog paths, not the current implementation. Current model facts are produced jointly by the target Environment's
> Effective Provider Config, Model Config Rules, Provider Registry, and ModelFactory;
> for the current design see `docs/working-memory/provider-refactor/design/`.

This document summarizes the following four current paths and records the complexity and gaps that remain:

- `docs/chat/task-switch-model-resolution-chain.md`
- `docs/chat/new-task-model-resolution-chain.md`
- `docs/chat/manual-model-switch-resolution-chain.md`
- `docs/chat/send-prompt-model-resolution-chain.md`

## Audit conclusion

V4 has deleted the old main path where "UI task config, task meta, workspace defaults, session snapshot, and runtimeModel cache jointly decided
the current model across multiple levels". The current boundary can be summarized in three layers:

```text
Draft preference / workspace provider registry
  -> createSession.config or prewarmed session CAS
  -> CLI session runtime config (sole write authority)
  -> ModelSelected (shared by user switches and registry fallback)
  -> ConversationSnapshot.config (read-only projection)
  -> V4 toolbar
```

For existing sessions, model authority lies in the CLI runtime; draft preferences decide only new-session initial values; the UI catalog decides only what is selectable. Sending
no longer carries an independent model, and configuration and sending are ordered through the same barrier.

## Complexity that must currently be kept

| Complexity                           | Reason to keep                                                                        | Boundary                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| workspace provider registry          | Custom provider credentials and model metadata live on the app/service side           | Synced by workspace identity and remote session                                                                                                   |
| `runtimeModel` one-time fallback     | Installs a client overlay when the CLI registry has not yet seen the new provider     | Retries once only after `provider.notInRegistry`                                                                                                  |
| service `runtimeModel` derived cache | Provider header/capability hot refresh needs the model runtime configuration          | Rebuilt in decision order after accepted/noop; duplicates do not write; the Agent validates model+thought and must not let it carry switch intent |
| draft prewarm                        | Avoids temporarily creating a session on first send and slow workspace-default writes | Deferred, in-memory, cleaned up if not promoted                                                                                                   |
| draft global seed                    | New drafts continue the user's last selection                                         | Cannot override this draft's explicit selection                                                                                                   |
| Agent registry fallback              | Historical sessions can keep chatting after their model is removed from the registry  | The Agent decides by default, last-used, catalog first and publishes the projection; the UI does not write                                        |
| config command barrier               | Prevents "switch model → send immediately" from going out of order                    | Linearizes only this renderer's admission; does not promise cross-end global FIFO                                                                 |

## Deleted old sources of truth

The following concepts may still appear in 2026-06 historical plans, test migration records, or compatibility adapters, but no longer decide the V4 conversation's
current model:

- The active-task branch of `ChatInputToolbar` / `useToolbarModelChange`;
- The resume hint parsing of `usePixCodeChatSendPrompt`;
- `taskConfigOptionsByTaskId` as conversation config authority;
- The renderer-local busy prompt queue;
- `session/setModel` and `workspace/setDefaultModel` as V4 session write entry points;
- Deriving the toolbar's current value from the message's last model or task meta.

`pixcodeSessionStore` still serves the workspace shell, task list, unread state, compatibility service projections, and the draft catalog; that does not mean it still owns the V4
conversation transcript or session config.

## Verified invariants

1. A bound session's toolbar value can be confirmed only by snapshot config.
2. A draft's explicit selection takes priority over the asynchronously hydrated global seed.
3. `createSession.config` applies before `firstInput`; a prewarmed session realigns before its first send.
4. Across models, the source model's thought is not force-written to the target model.
5. Same-value configuration is a noop; stale revisions retry boundedly; provider registry recovery retries only once.
6. `sendText` carries no second model selection, and queued input does not fix the model at enqueue time.
7. Desktop continuous and mobile replayable share session facts but keep different delivery/recovery mechanisms.
8. Relay and desktop main store no conversation business state such as models, queues, or snapshots.
9. Automatic fallback after provider registry invalidation is decided only by the Agent; the UI model menu is a catalog projection and does not write back to the session by menu first item.
10. Automatic fallback and manual switching share `setModel → actual thought → ModelSelected`; model, thought, and capability catalog cannot be published separately.
11. Create/resume/fork, legacy writes, V4 writes, registry fallback, and runtime refresh share the same session
    model-config critical section; an old runtimeModel inconsistent with the current model/thought can only be ignored, never written back into selection.

## Current gaps

- The context window switch guard has not yet moved back to V4; running sessions currently allow direct model switching.
- `createSession.config` application failure uses "session creation succeeds, configuration degrades to runtime defaults" semantics; it needs to rely on UI barriers, logs, and
  later snapshots to expose deviations, and an accepted create cannot be simplified into "the specified model definitely applied successfully".
- Multiple clients configuring the same session simultaneously rely only on revision/CAS closure; there is no product semantics of "one client permanently owns model selection".

## Audit entry points

- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/v4/composer/useDraftConfigControl.ts`
- `packages/ui/src/v4/composer/useDraftSessionPrewarm.ts`
- `packages/shared/src/pixcode-protocol-v4/command.ts`
- `packages/shared/src/pixcode-protocol-v4/snapshot.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/model-config.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/session-mgmt.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
