# M6 Model-Selection Parity - Enter Box "Select Model" Logical Completion Planning

> ** Status: Implemented, this document retains the M6 migration trajectory.** Current entrance is `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`,`useDraftConfigControl.ts` With V4 `commands/handlers/model-config.ts`; Old below `ChatInputToolbar` Paths represent only the reconciliation baseline.

Boundary principles continue `m5-composer-parity.md`: ** Shell old core new** — presentation old `ModelConfigSelect` / `ChatInputToolbar` pure components; State Organization and Writing Paths All v4 (Read Projection) `snapshot.config`, write v4 commands, no bridges, no new ones.

Reference baseline: z-code-2(Old online version)`packages/ui/src/chat-input-toolbar/*`,`packages/ui/src/lib/*`, `packages/ui/src/ChatInputToolbar.tsx`,`apps/pixcode-cli/packages/*`. Current status vehicle:`packages/ui/src/v4/composer/V4ComposerToolbar.tsx`,`SessionPane.tsx`, `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/handlers/model-config.ts`.

> M5 Composer was right to return with the "old shell" but only the "what's the Chooser look + value read from the projection" was aligned, ** the selection logic around the Chooser (persistent / under/inputment door control / connection / cross profile) **. This document system is reconciled and the implementation plan is implemented. `m5-composer-parity.md §six` registered usage breakdown/ cache-hit / Use a quantum panel to merge Phase 4c without repeat rowing.

## User decision (2026-07-07)

1. ** Range = Full Alignment** with Phaase 1()CLI Provider based on the certificate) + Chase 4b (toggle by connection). Don't do this floor. coding-plan The list of "no change" and any other provider models are set up.
2. ** "Remember last selection" = restore old global syntax**: PixCode-Agent Model over workspace global remember, per-workspace; Includes legacy key migration.
3. ** Segregation**: in independent worktree `z-code-m6-model`(Subdivisions) `m6-model-selection` based on feature/v4-vertical-slice 52 fb19e61) Re-submit + + +, with the main directory co-distributed to session, turn back cherry-pick/merge.

## I. List of gaps (capability x old version achieved x v4)

### A. Remember the last choice - the real gap.

| Capacity                                                                                                         | Old Source                                     | v4 Status                                                                                        |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| last-model Endurance (global keys) `pixcode-last-agent-model`, PixCode-Agent `__global__`, custom per-workspace) | `lib/pixcodeModelPreference.ts:15,50,230,289`  | Only workspace-default(per-workspace)`useDraftConfigControl.ts:221`                              |
| Legacy key migration workspace-scoped / path-only → global)                                                      | `pixcodeModelPreference.ts:246-286`            | ✗                                                                                                |
| thought-level Endurance + GLM-5.2 default-max                                                                    | `pixcodeModelPreference.ts:16,327,505-553,571` | ✗                                                                                                |
| Start as Feed + Revalidate Directory                                                                             | `chat-input-toolbar/modelSelection.ts:609-660` | PART: DRAFT RELIEF workspace-default `V4ComposerToolbar.tsx:146-150` No global feed/revalidation |

### B. Wallback / Automatic Positioning - Real Gap

| Capacity                                                 | Old Source                                                                                                         | v4 Status                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| The current model is not available in the optional group | `modelSelection.ts:678` + Status machine `ChatInputToolbar.tsx:1937-2085` + `setTaskVisibleModelListFallback:1923` | ♪ Can't stop ♪ ♪ It doesn't work ♪                                              |
| Automatically select the home model after login          | `modelSelection.ts:755`(`resolveLoginProviderFirstModel`)+ `:733`                                                  | ✗                                                                               |
| `<synthetic>` Position.                                  | `modelSelection.ts:350-414`                                                                                        | synthetic                                                                       |
| Delayed positioning in hydrate                           | `modelSelection.ts:690-697,785`                                                                                    | ✗                                                                               |
| Empty config downgrade                                   | —                                                                                                                  | Yes: `SessionPane.tsx:792-801` + `modelMenuVisible` `V4ComposerToolbar.tsx:338` |

### C. Coding-plan List Correctness - Partial Gaps

| Capacity                                                     | Old Source                                                                                         | v4 Status                                                                                                                               |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Group + coding-plan Grouping/budge                           | `lib/modelSelectionGroups.ts:810,76,537`                                                           | ✅ `buildModelSelectGroups` `V4ComposerToolbar.tsx:215-227`                                                                             |
| **intition Visibility Gate** (unauthorized, start-up-coding) | `modelSelection.ts:830-884` Apply `ChatInputToolbar.tsx:1123-1170`                                 | ♪ Twirl, just pass ♪ `shouldIncludeModelProviderInSelection`;`entitlements` Feed only the start balance `V4ComposerToolbar.tsx:129-184` |
| **Contact**Start/Individual/Team/API Key)                    | `ModelConfigSelect.tsx:365` + `onConnectionValueChange`; Options `modelSelectionGroups.ts:371-498` | Unsigned `onConnectionValueChange` `V4ComposerToolbar.tsx:375-391`                                                                      |
| coding-plan Use measure panel                                | `chat-input-toolbar/CodingPlanContextUsage.tsx` + `ChatInputToolbar` ~150 Rows                     | ✗(`m5-composer-parity §six` Part II)                                                                                                    |
| context-usage breakdown + cache-hit                          | `chat-input-toolbar/contextUsage.tsx`                                                              | ✗ `SessionUsageState` Missing Fields `m5-composer-parity §six` Part I)                                                                  |

### D. CLI Write Path / Parsing (Base of C) - Real Gap

| Capacity                                                              | Old Source                                                                                  | v4 Status                                                                                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Toggle solver profiler certificate + certificate + connect to runtime | `chat-input-toolbar/modelChangeActions.ts:462,647,982` + `useToolbarRecoveryModelChange.ts` | ✗ `handlers/model-config.ts:36-37`"Only provider is supported by the lack of proof..."Only `app.setModel` `:64` |

### E. Polish

- `showManageModelsAction={false}`(`V4ComposerToolbar.tsx:379`);`isItemLocked={()=>false}`(`:331`); Debug Log `[v4-toolbar]/[v4-draft-config]/[v4-pane]`; Compressed guards maintain the death period (if further discussed).

## Phased implementation plan

Dependency: **4b Dependency 1**; 2-CLI Benefit from side 1; 3/4a/4c Basic independence. Order of recommendations: **4a + 4c 1 4b 2 3 5**.

- **Phase 1(D)**: CLI `switchModelConfig` Add provider/(b) Evidence/connection resolution (authority, no back-end resolution); `command.ts` payload additive `connection?`; Structured with missing evidence ACK;`applyRequestedSessionConfig` Synchronize. L2 + e2e.
- **Phase 2(B)**: CLI Resume Valid Self-healing + Client `useV4ModelAutoPosition` Hook (transplant) `modelSelection.ts` Pure function: synthetic/Log-in mimol/hydrate delay/failure distribution switchModelConfig). L1 + e2e.
- **Phase 3 (A)**: transplant `pixcodeModelPreference` Global level (key domain/migration/thought/GLM-5.2 default-max);`useDraftConfigControl` Draft seeds; workspace-default Reservations per-workspace Layer. L1 + e2e (cut workspace after still last global selection).
- **Phase 4(C)**: 4a entitlement door control (lightest, data available); 4b Connect (dependent 1); 4c Quantification Panel + breakdown/cache-hit Alignment `m5-composer-parity §six`). The belts. L1/e2e.
- **Phase 5(E)**: manage-models, running locks, log cleaning; Compressed guards stay the decision.

## III. ACCOUNT AND ACCOUNT THOSE

- Every Phase Belt L1/L2 + e2e, add first `docs/conversation-session-case-catalog.md` and `docs/testing/conversation-session-e2e-coverage-matrix.md` Write more case.
- Discipline: `pixcode-protocol-v4/` No bridge; New, old-fashioned agreements; Protocol additive + Sync `10-protocol-spec.md`; The old path mark dies and can be deleted.
- Run e2e before: `node scripts/build-desktop-agent-cli.mjs` Reconstruction CLI bundle;`unset ELECTRON_RUN_AS_NODE`.

### Model trigger identity consistency (2026-07-13)

- The model's identity is... `provider + model id`, the transition cannot be judged by a model name alone.
- Menu items must be shared with triggers after closure `modelSelectGroups + normalizedValue` This is the source of the fact that the trigger is the exact hit menu item by full code value and shows the item's entry `name`. Disable from reconfiguring from provider `model.name` Retakes the display name because the historical configuration may leave an old aliases that do not match the actual model id.
- The trigger after collection always shows only the menu item model name, and provider is used only for menu grouping, precise selection and command identity, and cannot appear in the trigger text case; Even if the same name model crosses multiple providers, it does not show " Model name ". provider."The mobile phone Web remote control continues to use the existing tight cut-off rules.
- Continues to follow the synthetic/ invalid model of Phase 2 position logic when the current encoded value is not an optional group and does not expose the internal value directly to the user.

Status link:

```text
User clicks on provider A/glm-5.2
          |
          v
onValueChange(encoded(provider A, glm-5.2))
          |
          v
CLI switchModelConfig -> snapshot.config(provider A, glm-5.2)
          |
          v
rawModelValue = encoded(provider A, glm-5.2)
          |
          v
modelSelectGroups hits the same menu item exactly
          |
          `--> The trigger always only displays: glm-5.2
```

### Cross-model thought compatibility and command detectability (2026-07-14)

- `switchModelConfig` It's... `thought` The current value of the source model is in the model menu transition, which does not represent the selection of the same name for the same thought slot for the user's objective model at the same time. (b) Cross-models/providers should not be used as mandatory slots for target models; The target model is runtime to select compatible slots based on global preferences and abilities. `ModelSelected` You must release the runtime final real value.
- provider/model I don't know if it's changing. `thought` I'm just saying that it means a dramatic thinkover. Unsupported values continue to fail and cannot be disguised as successful in silence.
- `createSession.config` Probably carried the last model left behind. Only target after applying target model `listThoughtLevels()` Overwrite explicitly when supporting, otherwise the target model default slot cannot be preheated because `Unsupported reasoning effort` Leaves a semi-completed state of "runtime has been switched, projecting is still the old model".
- ACK, event projection and runtime must be identical: once a model identity is switched to succeed, it needs to be published using actual thought `ModelSelected`; It is prohibited to fail the entire order after the model has been changed because of the incompatibility of the thought.

Status link:

```text
Source snapshot: GLM-5-Turbo / enabled
              |
              | User only selects DeepSeek-V4-Flash
              v
switchModelConfig(provider=deepseek, model=deepseek-v4-flash, thought=enabled)
              |
              v
runtime.setModel(deepseek/deepseek-v4-flash)
              |
              +--> enabled is regarded as a value attached to the source model and is not forced to be written to the target model
              |
              v
runtime actual thought (target model compatible value, such as max)
              |
              v
ModelSelected(deepseek/deepseek-v4-flash, max) -> accepted ACK -> snapshot/UI

Same model only thought:
snapshot model identity remains unchanged -> setThoughtLevel (user explicit value) -> successfully published / if not supported, fails and the model remains unchanged
```

## IV. Progress in implementation

- [x] **Phase 4a - entry gate control**`5c14a3927`):`filterModelProvidersByEntitlement` Pure function + V4 ComposerToolbar Group Access +7 Monometric.
- [x] **Phase 3 — Global last-model Endurance**: `seedDraftOptionsFromGlobalPreference`(draft catalogue feed, recheck directory)+ `useDraftConfigControl` Write global/start a Consistency Feed+ `SessionPane` The session also writes the global +4 single measure in mid-trip.
- [~] **Phase 2 — Bottom/ Autoposition (slice1+2)**: slice1 trigger display `<synthetic>`/ No model can be used to return to the position "select the model". `resolveModelSelectTriggerDisplay`); Slice2 session failure model self-healing first available (`resolveV4ModelAutoFallback` Pure function 8 Single + toolbar effect, entitlement hydrate exclusion + guard shake resistance). **slice3 login automatically selects the premiere** (v4 missing login event signal)`resolveLoginProviderFirstModel` Ready, to be picked up on login face v4).
- [ ] Phase 4c — usage breakdown/cache-hit + Use a measure panel
- [~] **Phase 1 — CLI provider/We are not going to be able to do anything about it. `c9c67b061`)**: 1 c mixed, CLI overlay host capability(setModelCatalogOverlay→setModel, no bridge) to enable cross-provider switching; 4 New L2 + No Bridge Gate No Green. ** Closing item**: 1a app side re-push/resend + e2e (see `m6-p1-runtime-model-resolution.md §7`).
- [ ] Chase 4b - Connection Switch (dependent on P1)
- [~] **Phase 5 — polish**: manage-models, the running lock is complete; Model trigger identity/Shows that the homogeneity fix has been completed, and the other poliish is to be finished.

### Legacy/to be tracked

- Phase 3 covered: draft selection/session mid-trip global; A new draft seed playback (cross the workspace). **e2e To be completed** (after cutting workspace) PixCode-Agent Model is still the last global selection) with the addition of case catalog + coverage matrix.
- Photo 4a team-plan Dependency on immunity `useSettings` It's... `modelProviderFamilySelectedKeys`(survival configuration); Connect to switch to Phase 4b itself.
