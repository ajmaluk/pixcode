# Current Resolution Chain for Manual Model Switching

Updated: 2026-08-24

> **Historical chain audit, superseded by the Provider Refactor.** The workspace catalog, App Registry
> sync, and `runtimeModel` recovery in this document are no longer the current implementation. Current candidates come from the target Environment's Model Selection View,
> and after switching, the same Environment's Registry/ModelFactory creates the Active Model. See the current design in
> `docs/working-memory/provider-refactor/design/`.

This document describes the current implementation in the V4 conversation main path. The old `ChatInputToolbar`, `useToolbarModelChange`,
`session/setModel`, and task stream paths are deleted and no longer implementation references.

## Authority boundaries

- Bound sessions' toolbar display values come from `ConversationSnapshot.config`, with model catalogs from workspace
  `configOptions`. Desktop toolbar, model-switch toast, and chat-area marker model copy rules: PixCode /
  account provider built-in providers show only model names, avoiding repeated product built-in connection names; other providers (including custom
  providers) show `provider.name/modelId` in wide composers, preserving provider identity. Toolbar triggers
  clip uniformly by composer container width: ultra-narrow shows only the icon, medium shows only `modelId`, wide shows the full identity;
  model menus still group by provider, and toast, marker, and model identity comparison are unaffected by this display clipping.
- User selections write to CLI sessions through V4 `switchModelConfig`; the renderer never directly modifies conversation facts.
- The next real request uses the CLI runtime's current configuration; snapshots only project authoritative results back to the UI.
- The renderer's last-selected `{ model, thoughtLevel }` tuple only seeds later drafts, never overriding existing sessions.
- Workspace `setDefault*` remains compatibility-only, not a second selection authority for V4 drafts or bound sessions.

## Turn atomic execution context

Started Turns fix both the execution model and stable context prefix. Updating a session's model, language, or
outputStyle mid-run updates only the next Turn's configuration; the current Turn keeps its start-time model/context combination. Assistant,
tool result, steering, and runtime reminders produced inside a Turn may still append to the dynamic message tail through existing flows, outside the stable
context prefix.

```text
Turn N entry
  └─ capture model + stable context configuration A
       ├─ current request / tool follow-up / Compact retry -> A + context A
       └─ mid-run config update -> future config B, without rewriting context A

Turn N+1 entry
  └─ detect context configuration A != B
       └─ rebuild context B, then issue the first request with model B
```

No separate pending flags exist for model, language, and outputStyle; the runtime keeps one configuration snapshot corresponding to the currently materialized
context, deciding at the next Turn whether rebuild is needed. Manual Compact and ordinary Turns share the same
lifecycle boundary.

## Switching within a conversation

```text
V4ComposerToolbar
  -> SessionPane.handleSelectModel
  -> configCommandBarrier (serialized with sendText by user-operation order)
  -> switchModelConfig { provider, model, thought, baseRevision }
  -> CLI commands/handlers/model-config.ts
  -> session model-config serial critical section
  -> app.setModel / app.setThoughtLevel
  -> ModelSelected { modelRef, supportedThoughtLevels, contextWindow, origin? }
  -> ConversationSnapshot.config + usage.contextWindow.maxTokens
  -> toolbar and preference seeds settle
```

Key rules:

1. Both `provider` and `model` must have values; empty values never dispatch.
2. Cross-model switches do not inherit the source model's thought. The CLI lets the target model pick a compatible tier, then publishes the final actual value.
3. Only when provider/model are unchanged does `thought` mean an explicit thinking-depth switch; stale toolbar frames must not write old models'
   thought onto new models.
4. Same-value switches return `noop / config.unchanged`, never fabricating an accepted change.
5. Config commands carry snapshot revisions; when stale, `SessionPane` retries finitely by `revisionAtDecision`,
   never replaying infinitely.
6. Model and thought use a latest-wins scheduler sharing the send barrier with mode commands; on "switch model → send",
   `sendText` never overtakes unsettled configuration.
7. Performance hints show only when bound sessions explicitly switch `provider + model` identity; draft states show no
   model-switch toast. Bound sessions skip hints only when provider/model tuples are fully identical; toast identity comparison
   always uses full provider/model tuples, displaying only modelId for account providers' built-in providers and
   `provider.name/modelId` for other providers. Agent auto-fallback uses the same changed + warning copy,
   but shows only when the bound session's currently focused pane first observes an authoritative A→B transition with fallback origin through a realtime `online` frame; draft prewarm, initial/recovery, historical snapshots, duplicate deltas, and background
   panes never prompt. Model-change markers are still generated only by the CLI in authoritative projections of existing
   sessions' later turns, with the UI never inserting timeline rows itself. Markers already carry start/end
   provider/model IDs; the renderer uses the same display rules, falling back to
   `providerId/modelId` when other providers' configuration
   is missing;
   markers must subscribe to provider snapshots, refreshing names in place when catalogs hydrate later or providers rename.
8. create/resume/fork, legacy compatibility, registry fallback, and provider runtime refresh must also pass through the same
   session critical section; runtimeModel is only a provider/header-derived cache, and model or thought inconsistent with the current runtime must
   not override user switches.
9. The Service rebuilds the runtimeModel cache by target only after this `accepted/noop`; `duplicate` does not mean the old command remains the current
   configuration and must not write the cache. Concurrent ACK cache rebuilds commit in Agent decision order, with earlier requests discarded even when finishing last.
10. `contextWindow` is part of applied runtime model capability and must publish atomically with `modelRef`, actual thought, and
    `supportedThoughtLevels` through one `ModelSelected`. After historical sessions switch models, projection keeps existing
    `usedTokens` and immediately switches `usage.contextWindow.maxTokens` to the target model; never waiting for the next `ModelComplete`,
    nor letting the renderer re-derive a denominator from the workspace catalog.
11. Running sessions' model commands must not replace the whole adapter registry to prepare provider clients. When the target model is already in the
    current session overlay, only the next turn's session selection updates; the latest workspace overlay applies at ready boundaries.
    When the target exists only in a not-yet-applied new catalog, commands explicitly return `provider.notInRegistry`, never forcing success at the cost of disposing in-flight
    signers; retry after the current turn ends. Request-level runtime headers do not follow this config-command semantics.

## Two-phase confirmation of user preferences

ACKs usually precede `state.updated`. To keep new drafts from inheriting source models or source thought between them, explicit model selections commit in two phases
through the same last-selected tuple:

```text
User selects model B
  -> pending intent (bound to targetSessionId)
  -> accepted/noop ACK
       -> save { model: B, thoughtLevel: null }
  -> B's authoritative projection
       -> save { model: B, thoughtLevel: actualThought }

Historical session projection --------------------X no explicit intent, no preference write
Model A's late ACK/projection --------X cannot override newer model B/C intents
Empty thought from controlled Select --------X synthetic change, never entering the scheduler
```

- Pending intents must bind to the initiating session, never confirmed by another historical session that happens to share the model.
- When projection precedes ACK, authoritative writes complete first and pending clears; late ACKs must not downgrade actual thought back to `null`.
- When users explicitly select non-empty thought, accepted/noop directly commits the full target-model-and-thought tuple.
- `failed`, `stale`, and `superseded` never update user preferences. Auto-fallback never writes renderer
  preferences directly from the Agent; the currently focused pane promotes actual model tuples by compare-and-set only in the projection store callback applying the same realtime `online` fallback event,
  with no explicit model intent in flight. Ordinary snapshot differences,
  initial/recovery/historical projections, and complete online snapshots establishing subscriptions' first applied base must never write preferences.

## Provider registry auto-recovery

When the target provider is absent from the CLI workspace registry, the first command returns `provider.notInRegistry`.
`SessionPane.switchModelConfigWithRecovery` recovers only once:

```text
failed(provider.notInRegistry)
  -> sync provider registry by workspaceIdentity / remoteSessionId
  -> pixcodeSessionService.resolveRuntimeModelForV4(...)
  -> retry once with runtimeModel and the latest revision
  -> success settles; still failing stops without looping
```

Remote workspaces must carry `workspaceIdentity` and `remoteSessionId` throughout. This recovery only completes the provider client
overlay, without changing desktop continuous and mobile replayable delivery boundaries.

## Draft-state switching

Draft states first synchronously write reactive draft intent; cross-model switches immediately clear thought. Drafts have not yet formed real conversations,
so ordinary selections, custom provider recovery, and Agent prewarm fallback show no model-switch toast. Then flow splits by
prewarm state:

- When `configOptions` fails, true custom providers take restart/force-prepare re-recovery, updating only draft
  selection and runtime preparation state without performance hints.
- With an existing prewarm session: execute V4 CAS against that explicit `targetSessionId`;
- Without a prewarm session yet: intent stays for later `createSession.config`;
- When prewarm projections arrive: backfill only still-inconsistent fields, never covering new intent with old snapshots;
- Before first send: `ensureDraftPrewarmConfigBeforeSend` waits for the latest config barrier.

```text
Old: compare modelId                  New: compare providerId + modelId
    A/glm-5.2 → B/glm-5.2            A/glm-5.2 → B/glm-5.2
              └─ no hint                        └─ draft states still do not hint

catalog / draft intent / projection
              -> Toolbar effectiveConfig (visible identity at user click)
              -> onSelectModel(sourceModel, targetModel)
                   └─ CAS keeps using SessionPane's latest snapshot revision
```

The Target Host's ModelSelectionView provides only selectable provider/model/reasoning display projections. Last-selected tuples update only after explicit operations receive
ACK/projection confirmation; opening historical tasks, catalog hydration, and background connection migration never rewrite them in reverse.

Chat-area marker display chains share the toast's identity format without changing marker generation timing:

```text
Turn N actually uses provider-A/glm-5.2
  -> ModelSelected(provider-B/glm-5.2)
  -> Turn N+1 started
  -> CLI marker { fromProvider: A, fromModel: glm-5.2,
                  toProvider: B,   toModel: glm-5.2 }
  -> renderer subscribes to provider snapshot
  -> Built-in PixCode/account provider: "Model switched glm-5.2 → ..."
     Other providers: "Model switched B name/glm-5.2 → ..."
```

Bug cause: protocol and CLI projection already preserved full provider/model tuples, but the chat-area renderer consumed only
`fromModel/toModel`, once making custom providers' same-named models indistinguishable. The renderer still subscribes to the existing provider
snapshot and retains provider names for other providers; account providers' built-in providers actively omit
fixed entry names per product copy rules. When catalogs are initially missing, other providers first fall back to provider IDs, re-rendering in place after catalog hydration or renames.
Ordinary A→B markers' full start/end identity and projection timing stay unchanged, as do desktop continuous and mobile
replayable delivery semantics; the next section only adds the explicit `∅→X` model boundary's jointly-absent-source branch.

### Subagent first actual model

Ordinary Main sessions' first selections still only establish model baselines without markers. Fresh Subagent children are the sole exception:
after child runtimes finally resolve inherited, `lite`, or explicit profile overrides, they write the actual
`childModelRef` to both realtime events and persistent timelines.

```text
resolveEffectiveSubagentModelRef -> childModelRef X
  |-- ModelSelected(previousModelRef=null, modelRef=X) -> live projection
  `-- model_change(fromModel=undefined, toModel=X) -> transcript

first TurnStarted
  -> modelChange { fromProvider/fromModel absent, toProvider/toModel=X }
  -> renderer: no switch icon + "Using X"

cold hydration
  -> source-less model_change synthesizes previousModelRef=null
  -> first TurnStarted rebuilds the same marker exactly once
```

- Missing `previousModelRef` only updates current config without changing turn model baselines; explicit `null`
  means the `∅→X` boundary. Public projection consumes only the boundary without recognizing Subagent identity; fresh children are merely that boundary's
  current sole realtime producer.
- Turn model baselines have three states: ordinary Main first-turn silent, explicit source-less, and previous-turn known model.
  Multiple selections never overwrite the previous turn's actual model: `A→B→C` shows `A→C` next turn, and `∅→X→Y`
  shows `Using Y` in the first turn.
- V4 `modelChange` keeps the existing destination tuple. Its source provider and
  model are jointly present for A→B switches or jointly absent for Subagent
  initial usage; half-present source tuples are invalid.
- Source-less markers use the same provider/model display formatter as the
  destination side of normal switches. account providers omit the fixed provider
  name; other providers retain `provider.name/modelId` and fall back to the
  provider ID until catalog hydration. They omit the switch icon and the redundant
  trailing “model”; normal A→B markers keep the existing switch icon and wording.
- Only fresh child sessions persist this initial timeline fact. `resumeFromStore`
  does not write it again, and histories created before this contract are not
  inferred or backfilled.
- The marker remains child-owned and is not mirrored into the parent Agent card
  or parent conversation timeline. It does not update last-selected preferences
  and does not produce a model-change toast.

## Agent fallback for unavailable models

UI-visible catalogs are affected by entitlement hydration, filtering, and menu ordering and must not rewrite sessions. After the latest workspace provider
registry takes effect, the Agent is auto-fallback's sole decision-maker:

```text
Registry deletes the current model
  -> active turn: keep in-flight requests, wait for safe boundaries
  -> idle / next-turn admission
  -> pick an available model by default → last-used → catalog first
  -> app.setModel (resolve the target's actual thought)
  -> ModelSelected { modelRef, supportedThoughtLevels, contextWindow,
                     origin: "registryFallback" }
  -> ConversationSnapshot.config + usage.contextWindow.maxTokens
  -> toolbar read-only display
  -> currently focused pane first observes the event in a realtime online frame
  -> reuse manual switching's changed + warning toast
```

Concurrency with explicit switches linearizes by Agent critical-section entry order; whoever enters first, the later executor re-reads the current runtime:

```text
fallback C enters first -> user B enters later -> final B
user B enters first     -> fallback re-reads and finds B available -> no-op, final B
old runtime A arrives late -> mismatches current B / thought -> discarded, no event published
```

The renderer no longer dispatches "automatic" `switchModelConfig` from the menu's first item, so catalog loading/reordering cannot override users'
in-progress explicit selections. With no available model, the Agent keeps the current value and lets later admission expose unavailability errors; "available" here
means only registry/catalog resolvability, excluding real provider network liveness checks. Auto-fallback never writes
last-selected user preferences directly from the Agent; the currently focused pane may promote actual configuration by
compare-and-set when consuming the same realtime authoritative transition with no explicit model intent in flight.

Auto-hints never guess origins from arbitrary `config` A→B differences. The CLI marks `origin` only on registry fallback
`ModelSelected`, V4 projection retains stable event IDs and start/end provider/model, and the renderer store
deduplicates by event ID after successfully applying realtime `online` frames, notifying the currently focused pane. `initial`, `recovery`, historical snapshots,
and duplicate/gap frames only update observed baselines without triggering toasts; if initial is lost, later complete `online`
snapshots merely establish that subscription's first applied base and can only seed observed baselines. Only new `online`
transitions after base establishment trigger both the current pane's toast and preference CAS, so reopening historical tasks, mobile reconnects, or relay recovery never replay
old hints or rewrite selections. Desktop and mobile still consume the same Agent model facts, deciding display locally only within their existing delivery chains.

`online` transitions are non-replayable one-time events. `SessionPane` must synchronously install the transition listener in the same effect
acquiring the session lease, before allowing subscribe activation to release initial/online frames; never first
`setLease` and waiting for the next effect to register. Keep-warm store re-entry follows the same order. Listener gaps must not be compensated by reading or replaying
`snapshot.modelTransition`, or initial/recovery/historical transitions would be mistaken for realtime events.

## Not-yet-implemented product capabilities

V4 currently has no guard for "when the target model's context window is smaller than used context, stop/compact before switching". Current code allows
running sessions to switch models. Pending semantics follow
`docs/superpowers/specs/2026-06-10-model-switch-context-window-guard-design.md`, with catalog
N05 and N09–N14 still marked planned; old legacy implementation plans do not count as current coverage.

## Current code entries

- `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`
- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/v4/configCommandBarrier.ts`
- `packages/ui/src/v4/composer/modelConfigPreferenceConfirmation.ts`
- `packages/ui/src/v4/composer/useDraftConfigControl.ts`
- `packages/ui/src/lib/pixcodeModelPreference.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/model-config.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/transcript-hydration.ts`
- `packages/shared/src/pixcode-protocol-v4/rows.ts`
- `packages/shared/src/pixcode-protocol-v4/command.ts`
