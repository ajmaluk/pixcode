# Current-model determination chain when sending a message

Updated: 2026-07-15

> **Historical chain audit, superseded by the Provider Refactor.** The workspace Provider Registry push, `runtimeModel` fallback, and App/CLI dual catalogs in this document are no longer the current implementation. The current model is resolved by the target Environment's Model Selection, Registry, and ModelFactory. For the current design, see `docs/working-memory/provider-refactor/design/`.

V4 `sendText` carries no second UI decision of "which model this send uses". The model belongs to the session config; sending enters the same CLI session only after configuration commands. The toolbar, queue, and runtime thus do not each save model values that overwrite one another.

## Overall chain

```text
toolbar config action ─┐
                      ├─> configCommandBarrier (linearizes user operations)
composer sendText ─────┘
  -> V4 command ACK/admission
  -> the current session runtime config
  -> prompt turn
  -> ModelSelected/rows/snapshot projection
```

## Existing sessions

When sending in an existing session:

1. `SessionPane.dispatchSendText` places the send action into `configCommandBarrier`.
2. Model, thought, mode, and follow-up commands enqueued before it must complete first.
3. The `sendText` payload carries only the text, ready attachment references, and the held queue's explicit disposition.
4. The CLI rules by the current `inputRouting` whether to start immediately, guide, enqueue, or require a choice; the model still comes from the session runtime's current config.
5. ACK proves only the admission result; the final UI closes out on the conversation projection.

"Switch model → send" therefore uses the new model; "send → switch model" cannot retroactively rewrite an already-admitted turn. What is guaranteed here is the same renderer's operation order; desktop continuous and web remote replayable are not merged into a global client FIFO.

## Draft first send

A draft has no formal session, so the model must be established with creation:

- A prewarmed session already exists: before the first send, `draftConfigRef` is realigned to the prewarmed runtime, then `sendText` runs.
- No prewarming: `createSession.config` carries provider/model/thought/mode/followupMode; without attachments it can commit atomically with `firstInput`.
- After a successful first send, the draft pane binds in place to the returned sessionId; afterwards it reads only the snapshot config.

For details, see `docs/chat/new-task-model-resolution-chain.md`.

## Busy and queue

The V4 queue is ruled inside the CLI command core; the legacy renderer-local conversation queue no longer exists:

- With `inputRouting.mode=enqueue`, accepted input enters the session's authoritative queue; the command does not copy the model.
- With `inputRouting.mode=choice`, ordinary input must carry `heldQueueDisposition`, or the UI requires confirmation.
- When queued input actually executes, it uses the runtime config already linearized and written into the session at that time.
- The product semantics of stop/held/auto-drain are decided by the snapshot and CLI queue handler; relay/main save no queue.

Switching the model can therefore affect queue items that have not yet started. The product currently has no semantics of "each queued prompt fixed to the model at enqueue time", and documentation and tests must not assume it.

## Provider recovery and failure

If a model configuration command returns `provider.notInRegistry`, the UI first synchronizes that workspace's provider registry, then resolves `runtimeModel` and retries only once. If recovery still fails, it does not continue sending a prompt that appears to use the new model; the send barrier exposes the failure to the caller. A configuration noop may continue, because the runtime is already at the target value.

## Current code entry points

- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/v4/configCommandBarrier.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/session-flow.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/queue.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/prompt-turn.ts`
