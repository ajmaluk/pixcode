# Current-model determination chain for new Tasks

> New-draft, model and permission defaults, and unclassified task directory lifecycle follow the [unified design](../ui/project-task-draft-lifecycle.md): isolated by client, target host, and project ID; after first-send admission the unclassified pending-send directory is consumed. This document's other organization-state and execution-directory constraints continue to apply.

Updated: 2026-07-16

In V4, a "new task" first appears as a draft pane with no bound session. Model facts come from the renderer draft intent and
last-selected configuration seeds; only after the first send does the CLI session projection become authoritative. The old
`createTaskWithSessionControl` and legacy `runtimeModel` first-send paths are no longer the UI main path.

## Draft configuration sources

Draft configuration is maintained by `useDraftConfigControl`:

1. Mode reads from the renderer's draft mode preference and does not treat the workspace catalog as a persistent fact.
2. Model and thought preferentially read the global last-selected configuration tuple under that workspace identity.
3. The workspace `configOptions` provides the selectable catalog and validates selections; when the catalog is not loaded,
   `prepareWorkspaceWithPixCodeSessionService` handles hydration.
4. The user's explicit selection this time writes to the reactive draft intent, taking priority over initial seeds and asynchronous catalog replies.
5. `followupMode` comes from app settings and is passed with the create config.

Last-selected's model and thought form an inseparable tuple:

- Thought must be filtered by that model's capabilities; a globally independent thought cannot be applied to another model;
- Cross-model intent first clears thought, and the target runtime decides the actual default/compatible level;
- When an external custom provider's last model is still usable, the PixCode/account provider family's connection memory cannot overwrite it;
- When the last model belongs to the current family, Coding/Team Plan constrains only providers and usable models within that family;
- When the current Plan provider is temporarily unavailable, it does not fall back to an old connection in the same family.

All workspace-level isolation uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`; file and command
execution still use `workspacePath`.

## Explicit selection and preference confirmation

A draft switch first updates intent; with a prewarm session it then sends a V4 CAS to the explicit `targetSessionId`. Preference writes follow:

```text
draft intent: { model: B, thought: null }
  -> switchModelConfig(target prewarm session)
  -> accepted/noop: last-selected = { B, null }
  -> state.updated: last-selected = { B, actualThought }

synthetic empty thought ----------------X
failed/stale/superseded ----------------X
historical session snapshot ------------X
```

Pending intent binds to the initiating session; late ACKs or projections cannot overwrite newer user selections. When the user explicitly selects a non-empty thought,
accepted/noop commits the complete `{ model, thoughtLevel }`. Automatic fallback, opening historical sessions, app restarts, and
background selected-key migrations do not constitute user selection.

Model Settings family connection switches also do not equal chat-toolbar model selection: when the current draft uses a still-usable model outside the family,
the original draft session is kept; only when the draft belongs to the changing family, or the current model can no longer be recognized, is the unused deferred
session closed and rebuilt per the target connection. Specific models still usable within the target Plan continue to be kept.

## Prewarm path

The draft pane creates a purely in-memory, deferred draft session in the background:

```text
draft pane mount
  -> createSession { workspaceId, config: initialDraftConfig }
  -> CLI creates a deferred session (not persisted to SQLite, not in sessions-index)
  -> conversation snapshot arrives
  -> if draft intent updated, align config again with CAS
  -> first sendText
  -> promote; the pane binds sessionId in place
```

When switching away with an unused prewarm session, `deleteSession` cleans it up. While creation is still in flight, after the ACK arrives only a
`deferred` session may be conditionally cleaned; once the first send has promoted it to `immediate`, late cleanup must not delete it. Before submitting prepare results, the
pane/session binding is also re-checked, avoiding old workspace replies overwriting a created task.

## First-send path

The first send executes by the following priority:

1. With a prewarm session: wait for the configuration barrier, then `sendText` to the prewarm session; after accepted, promote and bind.
2. Without prewarm and without attachments: execute
   `createSession { workspaceId, config, firstInput: { text } }`; configuration must apply before firstInput.
3. Without prewarm and with attachments ready: first create an empty session, then submit attachment references with `sendText`; clicking send does not start uploads.
4. Draft slash commands needing a session, such as `/goal`: reuse the prewarm session or create an empty session, then dispatch the command.

`buildDraftCreateConfigPayload` merges current intent, app follow-up settings, and synchronously readable initial configuration. User-explicitly written
draft values take priority, avoiding fallback to the builtin model when catalog hydration is later than an immediate first send. The first send passes the same config barrier and
cannot overtake the latest model/mode/thought commands.

## CLI creation semantics

After `commands/handlers/session-mgmt.ts` creates a deferred session, before the first input it calls
`applyRequestedSessionConfig`:

- Request config overrides runtime defaults;
- Across models, it installs/resolves the provider client and adopts the actual thought the target model supports;
- Mode accepts only `build | edit | plan | yolo`;
- Non-default follow-up modes write to the runtime;
- Events such as `ModelSelected` / `SessionModeChanged` make the projection cold-recoverable.

When configuration application fails, the create ACK can still succeed, with the session keeping runtime defaults and logging a warn. The UI's prewarm and first-send
barriers must therefore still check configuration ACKs and the final projection, not trust the local selector alone.

If the last-selected tuple is no longer resolvable in the current registry, the renderer does not write a separate fallback by menu first item.
`createSession` uses available runtime defaults; when the registry changes after session creation, the Agent executes the same fallback set at an idle/next-turn
safe boundary and calibrates the draft projection with a `ModelSelected` carrying the target model's actual thought.

## Multi-end boundaries

Desktop and mobile attach to the same shared-host/CLI session facts. The difference is only topic delivery: desktop is continuous,
mobile remote control is replayable recovery. Relay/main create no second draft runtime and store no draft models or session
queues. The remote path must run through `workspaceIdentity` and `remoteSessionId`.

## Current code entry points

- `packages/ui/src/v4/composer/useDraftConfigControl.ts`
- `packages/ui/src/v4/composer/useDraftSessionPrewarm.ts`
- `packages/ui/src/v4/composer/draftGlobalModelSeed.ts`
- `packages/ui/src/v4/composer/modelConfigPreferenceConfirmation.ts`
- `packages/ui/src/hooks/workspacePrepareModelPreference.ts`
- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/lib/pixcodeModelPreference.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/session-mgmt.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/model-config.ts`
