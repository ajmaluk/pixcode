# M6 Phase 1 — CLI provider/Based on the certificate runtimeModel) Historic Design

> ** Status: Already Provider Refactor replaces it with only the option selection and migration trajectory. ** Current Normal by Target Environment Provider Registry and ModelFactory Create Active Model;`workspace model catalog`,`runtimeModel` ♪ Falling back, `workspace/updateProviderRegistry` And the photo was sent out. The facts are as they stand. `docs/working-memory/provider-refactor/design/`.

Complete the V4 "Cut Model only supports the provider straightness" foundation: let ** cross provider / cut ** really take effect in runtime. Hyeon. `m6-model-selection-parity.md`; Full alignment of user rulings + keep default lids with coding-plan Logical.

## 0. One sentence conclusion (key findings behind survey of both sides)

**app never rubs hands runtimeModel.** Old Toolbar just push "model ref selection", real `runtimeModel` (substantiation/endpoint/Start-Plan JWT Head/Team-Plan projectId+key/Official version of security check header/ thoughtt narrow) by ** surviving service layer**`packages/services/.../pixcodeAgentService.ts` + `modelProviderService.ts`) At each time RPC Sends** a quick inert analysis from app**. The service level is** shared capital, not deleted UI Toolbar, and is not in CLI It's... `pixcode-protocol/` No-go zone**-v4 may be reused as a whole. "Reserve"** coding-plan + Default Pocket" is almost white: repeat service layer resolution/registry snapshot, not rewrite.**

## 1. Current facts (both sides)

### CLI Side (apply original + background)

- v4 handler `pixcode-protocol-v4/commands/handlers/model-config.ts:41` Only `app.setModel(formatModelRef)` — ** Re-selects the model only in the current registry, without changing the provider profile** (Note: 36 self-identification).
- Real change of core original (v4 but not restricted): **`record.app.setModelCatalogOverlay(overlay)`(provider proof proof) `modelAdapter.replaceRegistryConfig`,`app/model-catalog-overlay.ts:69` Again. `app.setModel(...)` + Options `setThoughtLevel`.**
- Overlay by `createModelCatalogOverlay(catalog, env)`(`pixcode-protocol/workspace-model-catalog.ts:1181` From) `context.workspaceModelCatalogs` Build; Catalog by `updateProviderRegistry` Push in.
- ** No Bridge Ban** (`bootstrap/tests/v4-native-boundary.test.ts`): v4 Directory disabled iport any `pixcode-protocol/` Path (includes) server-operations ** With** workspace-model-catalog); But... `record.app.*` / `record.app.runtime.*` Freedom to be reconciled.**binder `v4-bridge.ts` In the old directory, valid iport workspace-model-catalog ** Original Overlay builds take host capacity injection.
- ** To be retained CLI Bottom** (both outside the apply write path, this Phase remains unchanged): `reconcileResumedRuntimeSettings`(`server-operations.ts:3106`:`runtime_model_authoritative`:3136 + `persisted_model_unavailable` Keep current value and warn: 3145, `derivePersistedRuntimeSettings`(:3013),`ensureSessionModelAvailableForNextTurn`(: 2535,** bound to v4 `ensureModelReady` hook**),`DEFAULT_MODEL`/`createModelConfigMissingError`(`model-config.ts:33/47`).

### App/service Side (Desertation) runtimeModel + coding-plan + Bottom)

- ** Two floors**: Toolbar()`modelChangeActions.ts` Three handlers: Push model-ref + decide + push review) service(`pixcodeAgentService.ts`:`const runtimeModel = params.runtimeModel ?? await resolveRuntimeModelConfig({...})`From `modelProviderService.getProviderRegistrySnapshot()` Inert parsing and accompanying RPC I'll be right back.
- **runtimeModel Analysis engine** (service, shared,** repeated without rewrite**): `resolveRuntimeModelConfig`(`pixcodeAgentService.ts:1569`)+ `createRuntimeModelConfig`(:645)+ `modelProviderService.buildProviderRegistrySnapshot`(:803).
- **coding-plan/start-plan/team-plan Injecting all service levels** (reserve): `pickResolvedFamilyProvider`(Connection mode) Start/APIKey/Coding/Team Type of selection: 196), `buildStartPlanRuntimeAuthorizationHeaders`(Start Plan `Authorization: Bearer <jwt>`,:541), `resolveSelectedaccount providerTeamPlanRuntimeApiKey`(Team Plan org/projectId + project key,:559), strip off the official version of the security check-in-one-time, helper (:516), `resolveSupportedRuntimeThoughtLevel`(Target model does not support thought but discards: 615), Team Plan Remove the guard (provider filtered, unviable individual key, 1615/:855).
- **runtimeModel schema**(`shared/pixcode-protocol/index.ts:523` `pixcodeModelRuntimeConfigSchema`): `{revision, generatedAt, model{providerId,modelId,variant?}, provider(providerId,kind,apiFormat?,baseURL?,apiKey?(inline/credential/env),apiKeyRequired?,headers?,providerOptions?,models[]…), thoughtLevel?}`.
- **service contract**: `IPixCodeAgentService.setModel({..., model, runtimeModel?, modelProviderFamilySelectedKeys?})` / `updateRuntimeModelConfig({..., runtimeModel, applyModelSelection?})` / `updateProviderRegistry({..., registry})`.
- ** App background to be retained** (mostly Phase 2, this Phase only needs to return to the part of service resource that you bring): `resolveRuntimeModelConfig` Internal Pocket (history missing undefined to restore angent: 1583; Provider was removed from castaway unviilable: 1615; The default rewrite registry first available: 1678. Toolbar side. `resolveUnavailableModelListFallback` / `resolveLoginProviderFirstModel` / `<synthetic>` / context-window **Phase 2** (Ben Phase does not do, but design cannot block them).

## 2. Core design: 1c mixed (user 2026-07-07 award)

runtimeModel How? CLI, the three options are compared** and 1c mixed**: normal walk 1b(CLI From pushed registry resolution, provider does not fall back 1a (app parsing) at registry (just added/ competitive/ remote) runtimeModel And then I'm going to have to go with it. Word-for-word user 'registry/ 'no use CLI Present value / update sync (re-push)".

| Programme                           | App side                                                                                                              | v4 protocols                                               | CLI Side                                                                                                                             | Evaluation                                                                                                                                         |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1a Every turnover runtimeModel**  | Reuse service resolution runtimeModel Put it in. `switchModelConfig` payload                                          | `switchModelConfig` additive `runtimeModel?`(heavy schema) | Oh, hi, hi. `runtimeModel.provider` Add Catalog + Build overlay + setModel                                                           | Oldest `session/setModel` Constant Belt runtimeModel) Stabilize and support the remote end; But each command is supported by a v4 protocol, schema |
| **1b CLI Resolution from pushback** | Only. `{provider,model}`(Status), ensure registry pushed (when connection/document changes) re-push)                  | Zero changes                                               | ♪ Most Capability from ♪ `context.workspaceModelCatalogs` Build overlay+ setModel                                                    | Best (no agreement, no proof to fly), best v4"CLI "The power."Dependence on registry                                                               |
| **1c Mixed (recommended)**          | Normality 1b (registry authority); No, I'm not. CLI Back 1a while registry (just added/competing/remote) runtimeModel | additive `runtimeModel?`(optional, only returned for use)  | ♪ Most capability: payload runtimeModel For use; Otherwise build overlay from registry; Both unviable and unviable re-push Try again | Right on-site user three-part format:** priority app transmission/ useless CLI Present value / update sync (re-push)**; Return chain complete.     |

** Recommended 1c**: with user mind ("Priority app to cli"); Not returned with cli; Update Synchronization) (verbically aligned and registry normal, runtimeModel Only competitive/reverse. If you want to land quickly, you can do **1b Minimum Closed Circle** (dependent on existing registry push) and then add 1a to the fall.

## 3. Step-by-step realization (1c)

**Layer A — v4 protocol (additive)** `packages/shared/src/pixcode-protocol-v4/command.ts:65`

- `switchModelConfig` Add `runtimeModel?`(optional). schema reuse `@pixcode/shared/pixcode-protocol` It's... `pixcodeModelRuntimeConfigSchema`(reference in shared package, non- CLI Service bridge; v4 miror - for decision-making, see § 5.
- `createSession.config` I also support carrying (starting with correct provider), which is the most popular form of technology in the world. `applyRequestedSessionConfig` Consumption.

**Layer B — CLI binder + handler**

- `commands/types.ts:41` `V4CommandCoreHost` Capacity-building `resolveAndApplyRuntimeModel(sessionId, { model, runtimeModel? }): Promise<{applied:boolean, reason?}>`(Transition hook, dead = configuration v4, with `ensureModelReady` In the same file.
- `v4-bridge.ts:42` coreHost Realization (old directory is legal):
  - Payload runtimeModel(1a retreat) `applyRuntimeModelConfigToWorkspace` Added to datalog;
  - Otherwise from `context.workspaceModelCatalogs.get(workspaceKey)` Take the pushback.
  - `syncAppWorkspaceModelCatalog` → `app.setModelCatalogOverlay(overlay)`; Provider Missing Return `{applied:false, reason:"provider_not_in_registry"}`(No throw, give handler out the structure) ACK Jean app re-push Try again.
- `handlers/model-config.ts:41` `switchModelConfig`:`app.setModel` ** Previously** `host.resolveAndApplyRuntimeModel(...)`;`applied:false` → `failed` ACK(reasonCode `provider.notInRegistry`) to remain silent; Keep the rest. setModel/setThoughtLevel/emitModelSelected.`applyRequestedSessionConfig` Ibid.

**Layer C — renderer/service(app side)**

- 1b Normal: guarantee limitation - follow existing `updateProviderRegistry` (b) Delivery; ** Trigger when connection mode change (P4b)/+provider re-push** (old version aligned) `syncModelProviderRegistryBeforeCustomModelWrite`).
- 1a Return: exposed service result for v4 t--`IPixCodeAgentService` Add `resolveRuntimeModelForV4({model, modelProviderFamilySelectedKeys})`(Stand-covered existing) `resolveRuntimeModelConfig`,**New Zero coding-plan/(a) Underground**; SessionPane `handleSelectModel` Yes. `provider_not_in_registry` Parsing during Reply runtimeModel Redeal.
- Keep toolbar (Phaase 2 subject, but this Phase is not blocked): context-window guard confirmation/compression in session-clan small window model (`modelSwitchContextWindowGuard`, reserve 64k); restart-runtime Decision-making GLM external anent type cut model to start,**GLM No restart**-v4 master GLM It's almost non-triggered.

### 3.1 Case 2 app fallback (2026-07-09)

Phase 2 restores only two old behaviours and does not reconstruct the full old Toolbar status machine:

```text
User selected model
  -> SessionPane sends switchModelConfig(provider, model, thought)
  -> CLI ACK: failed/provider.notInRegistry
  -> app forces syncWorkspaceModelProvidersToAgent(force=true)
  -> app calls service resolver to resolve runtimeModel
  -> SessionPane sends switchModelConfig(provider, model, thought, runtimeModel) again
  -> The second ACK is used as the final result, no more looping
```

Binding:

- `provider.notInRegistry` Recover only once automatically. Saved when failed again ACK and log, by existing error UI/Debug buffer presentation.
- App side only syncs the programr registry and attach to this retry `runtimeModel`; Do not change stream, snapshot, queue or replay syntax.
- Desktop remains `desktop-continuous` Real-time links; Cell phone. `/remote` Still. `web-remote-replayable` Restore the link. Provider registry is a workspace configuration control, does not spell replayable recovery messages onto the desktop continuous, nor does it allow mobile phones to bypass replayable gap/snapshot Boundary.
- Remote/separated pane must `remoteSessionId` I'm going to have to send it to the police. Identity/Segregation Key Unified `workspaceIdentity?.trim() || workspacePath`, the execution path is still in use `workspacePath`.

prepare/configOptions Restore command selection when failure:

```text
workspace configOptionsStatus=error
  -> Users can still click custom provider value in the model menu
  -> app writes last-selected + selectedSupplierKey=custom:<providerId>
  -> app writes workspace default model
  -> app restartWorkspaceProcess(bumpRuntimeEpoch=true)
  -> app force prepare/readWorkspaceState
  -> configOptions backfill, model menu restored
```

This path only serves prepare failed to recover; Do not restore old version `modelSwitchStage` Full UI, context-window Guards, cross-business lock details and old restart decision matrix.

## 4. List to be retained (acceptance and inspection control)

- **coding-plan/Connection** (repeated service record save): Start Plan Authorize Head, account program Team Plan org/projectId+project key, official version of security check one-time head (`applyModelSelection:false` Subent path, edge, first remember TODO), family connection selection, thoughtt narrow, Team Plan Remove the silent prowl.
- ** Default background**: CLI resume `reconcileResumedRuntimeSettings`(two bugfix)+ `ensureModelReady` + `DEFAULT_MODEL`/missing error (retain as it is); service `resolveRuntimeModelConfig` Three-fold bottom (historical loss/removal/stale first available).
- **P4b Synergy**: connection `onConnectionValueChange` = Write `modelProviderFamilySelectedKeys`(AppSettings) re-push(1b normal effective)/ or parse new connection runtimeModel Reissued (1a). **P1 done, P4b added only "write family key + trigger" re-push".**

## 5. Decision points

1. ~~1a/1b/1c~ ** Done: 1 c mixed (2026-07-07 user decision)**. order of achievement: 1b first core closed ring (%1)CLI Parsing from registry, folding 1a back (app parsing) runtimeModel + `provider.notInRegistry` Reissued).
2. v4 Command `runtimeModel` schema:** Prefer to citation sharing `pixcodeModelRuntimeConfigSchema`**(DRY, share package CLI Service Bridge) + Comment trace source; v4miror.
3. Official version of Security Check One Head (Start) Plan I don't know. `applyModelSelection:false`: \*\*Phase Note TODO No (margin scene, subordinate agent secure calibration path).

## Order of achievement (1c) - progress

1. **v4 protocol additive** (`command.ts` runtimeModel♪ Quote shared schema)-committee `c9c67b061`.
2. ✅ **CLI binder host capability** `resolveAndApplyRuntimeModel`(v4-bridge Reuse workspace-model-catalog Overlay Construction, No Bridge Compliance) + types.ts Interface.
3. ✅ **CLI handler**(switchModelConfig/applyRequestedSessionConfig setModel It's not like I'm going to be able to do this. `provider.notInRegistry` Structured ACK).
4. L2 + No Bridge Gate\*\* (4 new case + 6 stock) applyRequestedSessionConfig (b) Relocation of signatures; model-config 18 / v4-commands 13 / shared-schema 8 / baseary green; CLI turbo typecheck 20/20).
5. **app returns (1a) - PHase 2 shut**: normal 1b is enough (workspace push)CLI Catalog fully configured provider `catalog.providers.has` Hit it, twilight it. 1a Overwrite 'provider in app but not pushed CLI\*Desync Edge (just added/competent/remote): SesionPane received `provider.notInRegistry` → `syncWorkspaceModelProvidersToAgent({ force: true })` re-push registry → service `resolveRuntimeModelForV4` Parsing runtimeModel → `switchModelConfig` The tape. runtimeModel Try again. prepare/configOptions Restores only the command selection, workspace default writing, restart + prepare, not the old global status UI.
6. e2e\*\* (surrendered monopolization): election custom-key Provider model projector swaps provider + true-run round -- authenticate 1b normal closed loops.

> **P1 Core (transprovider switch) CLI ) has been completed and is endorsed by L2; 1a edge retreat + e2e to close the item.**

## 6. Testing

- L2(v4 CLI: Cross provider toggle overlay application `getModelRef` Changer; No, provider's not registry. `provider.notInRegistry` ACK; I'm not sure what I'm talking about, but I'm not sure what I'm doing. Resume return return two-round return.
- L1: service resolver thin sealed through. coding-plan/team-plan Quick and quick. Do not return. Use it again. modelProvider It's a test.
- e2e (surrendering exclusive running): selection custom-key Provider Model Projection config for provider+Cuts the connection (P4b after landing).
- Let's finish. `docs/conversation-session-case-catalog.md` + coverage matrix.
