# M 2 Retired Cleanup

> State: Complete with final branch verify and access to online review
>
> Recent review: 2026-08-21

This round of cleanup completes the final goal of M 2: the configuration, display, selection and execution of the regular long-term Provider return to the same fact link.

```text
Official Provider Config
        +
Personal Provider Config
        +
Account Provider Config
        |
        v
Process Provider Registry
        |
        v
Model
```

The physical migration module can still read the old file, while the temporary task can still provide single execution input via `turnRuntimeModel`; both are located within clear boundaries and do not participate in the stable fact of the regular long-term Provider.

The `RuntimeConfigPatch` has also withdrawn from the old modelfield. `provider`, `model` and `modelCatalog` in the old CLI files are read only by explicitly named migration projections; ordinary file configuration, environment variable configuration and Config Merger do not reproduce, merge or public model facts. The old `PIXCODE_MODEL` / `PIXCODE_BASE_URL` therefore does not form a hidden running configuration path.

The configuration schema for running normal CLI files is also missing from the declarations `provider`, `model`, `modelCatalog` or `small_model`. These fields will not allow formal configuration of the file, such as MCP, permissions, networks, to have overall loading failure even if they remain or formatting errors; only a single-time Personal Importer used Legacy Schema read and strict validation will do them.

## The cleanup is complete

### Repo Wiki

Repo Wiki directly consumes `ModelSelectionView` and makes a request through unified `Model`. The `PixCodeProviderRegistrySnapshot` projector, reverse analyzer, old readiness resolver and its test have been deleted.

### Settings Connectivity and security validation

Connectivity test receives the official Provider/Model Config draft. The security validation link reads the API format and address in the official Provider Settings View. The two paths no longer reinterpret the old endpoint/defaultKind structure.

### Modelselection and support code

The model menu, Bot selection, Workspace Prepare, plan display and model ordering have deleted the old helper of the consumer, packaging modules, re-export and special test; the files still in use retain only half of the new Registry/View requirements.

### Old Service Provider storagedraft

The entire warehouse reference audit further deleted five old files that no longer have consumers: planentry pointstatefilecache, GLM workspace provider configuration warehouse, atomic filedraft that did not access the official repository, and old provider settings JSONC analyzer. They used to carry the old Planavailability, Workspace Provider configuration and another set of physical Config read; continuous retention would make the code look like it could still be bypassed by the Official, Personal, and Account Source.

At the same time, the Header constant of the old model that was not read by any entry point is deleted. It is an isolated file, with no requested input, protocol or configuration consumers; retaining it would imply that there is still another model covering the entry point.

Services now has a structured test fix, and these files have been removed. The ban will not prohibit the subsequent new General IO tool, but old file names and responsibilities cannot be restored without a new architecture ruling.

### Process Registry

The output protocol entry must now successfully start the process-level Registry. The lack of an Official or Personal Config path will directly expose installation errors, and no longer silently create a second set of Provider facts.

```text
Protocol Entry
    |
    | required
    v
Process Provider Registry
    |
    +-- create / resume / switch
    +-- workspace model view
    +-- context window
    +-- model fallback
    +-- execution
```

`hasProcessProviderRegistry` fork and Workspace Provider Catalog fallback have been withdrawn. The test Harness also has a Registry installed, so the test will not continue to cover up production dependence.

### Workspace modelstate

The original `workspaceModelCatalogs` was shortened and renamed `workspaceModelPreferences`. It only saves interactions with persistentselection:

```text
Workspace Model Preferences
├─ defaultMode
├─ defaultModel
├─ defaultThoughtLevel
├─ lastUsedModel
└─ revision
```

Provider lists, model properties, option specs, credential and provider revision are provided by the process registry. Workspace state no longer has the responsibility of Provider Catalog.

The `workspaceModelMirror` queue left in Renderer has also been deleted. It has brought the model selectionasync mirror back to the old `setWorkspacePreferredModel` entry point, but all consumers have migrated to the Session-aware Selection control link; the continue retaining uncalled queue would suggest that Workspace still has another model to match.

The final shutdown deleted the `workspace/readState.modelCatalog`, `PixCodeWorkspaceModelCatalogState`, Worker-side Provider projections and the App Config→Protocol Provider conversion of the caller that was no longer in production. The modelist and currentselection are back from `settings.model`; the workspace `state.updated` also sends the same Settings shape, and the old `{ modelCatalog }` Patch no longer exists. The first transmission of the `settings.model.current` is directly inherited by the `settings.model.available` verifyselection and remains valid with the same verifyselection.

Workspace Overlay write has also been deleted. `setModelCatalogOverlay`, Workspace Overlay state and monitor without a caller, can still blend the full Provider/Model snapshot into the model list and the old Adapter Registry; keeping it will allow the old Host Snapshot to be re-used as a second source of fact at any time. The `setTurnModelCatalogOverlay` continue, which only serves execution-scoped temporary models, is removed after completion.

### Normal and provisional execution

The normal Session command only carries `ModelSelection`, and the Worker uses the Registry create Model of the Environment. The usual `runtimeModel`, old revision CAS and Workspace Provider replicas from Host have been removed.

`createModelAdapter()` also accepts only explicit AI SDK Registry containers, and no longer publicly uses the branch of the old `RuntimeModelConfig` create Registry. The official Provider Runtime is the container that manages the App after launch; the old Runtime Config conversion is only used within the Turn Execution Source.

`turnRuntimeModel` of the time-to-drive task is temporarily reserved. It only forms the temporary Model Overlay of current Turn, does not write Registry, nor modify Workspace Preferences; its official Provider and request period authentication design belongs to M 4.

### Model and request authentication

The static execution configuration of the Provider is fixed when Model create. The account API Key or Header refresh only covers the dynamic authenticationmaterials of the currentrequest attempt, and no longer allows the created Model to return to the current Adapter Registry to reset the full Provider:

```text
Model create
└─ Fixed Provider Static execution of configuration

request attempt
├─ Read the latest dynamic authenticationmaterials
└─ Covered in fixed configuration API Key / Header
```

Registry hot updates therefore only affect the Model that is created afterwards; current Loop will not silently switch Endpoint, API Format, Provider Factory, Provider Options or static Header when requestretry or one-time security validation Header refresh. The physical routing, proxy and request security validation are still managed by the request facility management of the Adapter, not as the Provider static fact write Model.

The bootstrap was originally used to modify Active Session capacity after the Registry Hot Update, and the ModelSelected deadline has been deleted. Active Session has its own Model; new Properties and Option Specs only enter the Model created later.

The account is logged in to OAuth mainsession before the cleanup captures the account identity and deletes the corresponding Personal Coding Plan Key in the account domain; the old non-domain Key is deleted in the compatible window. The new login requires the use of the new OAuth Token to be accessed again and cover the Key. Account Provider disappears from Registry, requestauthentication fails and derivative credential cleanup follows the same account lifecycle.

## Settingspage's boundary chart

settingspage retains a Renderer private editsessionstate. It uses the formal Config type directly in its configurationfield:

```text
ProviderSettingsView
        |
        v
ProviderSettingsFormProvider
├─ config: ProviderConfigObject
└─ models[].config: ModelConfigObject
        |
        | saveEffectiveProvider()
        v
Personal Config Overlay
```

This layer of projection is only responsible for form edit and save:

- The Provider file is not read;
- Not to build a Registry;
- The model is not selected;
- The first is the "Create Model".
- The government has not been able to implement the facts.

The settings page needs to decide whether a Provider is available, using the `selectable` from the Registry release directly in the Settings View. Save returns the new Settings View after the refresh of the write, so the Provider Family correction and Plan sync compensation after the save also use the same latest Registry conclusion; the Renderer no longer copies a set of startup availability algorithms based on API Key, Endpoint and modelfield.

The planconnectionstate only reads the `accessId` of the Account Overlay release. The old API Key, Endpoint and Modellist in the Provider form will not reset the Coding/Start/Team Plan as already connected when there is no Account Access; the Navigation State Point will use Registry `selectable` directly. The settings page therefore no longer retains the default mode of returning the old form form to the default mode when the new service is not installed.

Editsession is no longer reproducing the endpoints, kind, modalities, ProviderOptionsPatch and timefields of the old Store. Renderer only adds `providerId/modelId`, Registry projection state and Personal source tags outside of official Config; unseen Model Config fields are saved in edit mode. The old `ModelProviderConfig` was only left in a one-time physical migration read. Settings Experience can continue to adjust controls in the future, but will not change the official Config,Registry or execute the fact.

The API type is also only for Provider Config. The settings page uses the `ProviderApiType` edit Provider connection; there is no model-level API kind, Endpoint Path or multi-protocolselection path. Repo Wiki and Connection Detection also directly consume the formal type, no longer reversing the current Config into the old Provider Store type.

The Direct Seed and WDIO Global Provider kits for Desktop E 2 E have both been removed from the old physical store and CLI Provider Config. DeepSeek,Output Budget,Repo Wiki,Context Window and Provider filters only write versioned Personal Config; Environment defaultmodelwrite independent `model-selection.json`. CLI Config only retains non-Provider Harness settings such as `modelStream` timeout, and no longer copies Provider,Model or default Selection. The Coding Plan toolbox is no longer writing copies of the Builtin Provider, and continues to be built by Official and Account Source.

Restart E 2 E uses the same boundary: Replay Provider writes Personal Config only, Cold Start default model Environment writes versioned Model Selection Config only. Test is no longer a replica of the Provider or reasoning parameters using Project/CLI Config, nor is it a man-made creation of Host Snapshots that are out of sync with the Worker CLI Catalog.

Team Plan Usage E 2 E also writes Personal Config only; Personal/Team account identity is provided by the Account Source in the scene, and the test forms the available Provider through the formal Overlay sequence, no longer writing the old CLI Provider Config or the old Provider Store.

Reasoning manual-review E 2 E replay endpoint discovery has also been removed from each case's old private Store/CLI Config. They use explicit replay runtime information or unified Personal Config test projections; the old physical format only remains on the boundary of centralized migration.

Settingsdetails to the Account Access domain of the reset service is also closed: Renderer only passes non-sensitive `accessId` in Registry View, no re-reading of API Key; Personal/Team and Provider requests are still dynamic authentication by connection.

The general `RuntimeModelOverlayManager` inside Bootstrap has also been removed. The only remaining Overlay object is explicitly named `TurnModelOverlayState`, and carries only the execution-scoped temporary model of current Turn; no longer provides a duplicate API implying Workspace,Session or the ordinary Runtime Provider layer.

## The border of Legacy is secure

The following compatible code still has a single deleteable function:

- First Import of Personal Config: The new Personal Config is not yet created.
- Account Key One-time migration: Move the old Personal Coding Plan Key to the Account Credential Store;
- Renderer editsessionstate: directly carrying the official Config and isolating the draft from the Registry running state;
- `turnRuntimeModel`: The time-to-run task is the execution-scoped input before the M 4.

They are not called by Registry Steady Path reverse.

The finish boundary of the M 2 is protected by cross-package structure test mechanics. In the production source code, the old `ModelProviderConfig` was only allowed to appear in the Shared history DTO definition, Personal first import, Account Key, one-time migration and their installation entry points; the old `model-providers.json` was only allowed to be read by `legacyModelProviderStoreReader`. The old full Registry Snapshot, `workspace/updateProviderRegistry`, General Runtime Overlay and old settings projection names must be kept at zero in the production source code. The newcompatible point needs to update this article and specify the exit conditions and cannot be bypassed by changing the file name.

The test path for the naked `createPixCodeApp()` with the internal tool for the old model installation has been withdrawn. The official Prompt CLI, TUI and Protocol Entry use the same required Registry dependencies. Bootstrap Session Persistence, MCP, Hook and Workflow test are built to run the Model; Compact/Memory E 2 E and the Prompt Trajectory tool are also explicitly creating their own test Registry using the Registry-backed Harness. `PixCodeAppOptions.providerRegistry` has been converted to mandatory, which exposes installation errors immediately when missing. The old `bootstrapModelConfig`, `includeLegacyProviderModels` and the Registry-free App Factory fork have been deleted.

Further audits also deleted the old Runtime Model Config branch of Adapter Factory: `createModelAdapter()` must be explicitly received by the caller's AI SDK Registry container management. Prompt Trajectory and WebSearch Probe were changed to explicitly provide the execution model; the model selectionwrite port for the old CLI Config has been deleted. The old Config Parser is only stored in Personal First Import and non-Provider Harness settings, and cannot provide a stable model execution. Turn's execution-scoped Runtime Model Config is only converted inside `TurnExecutionModelSource` and no longer enters the public Adapter Factory.

General `RuntimeConfig` and `ConfigPort` were subsequently deleted with `model`, `modelCatalog` and the corresponding Config Key. The compatible resolution of the old file and `PIXCODE_MODEL` is currently reserved for the abandoned migration input, but Config Factory will no longer project these fields to running configuration; the `hasModel` source metadata has also been deleted. Formal App Initiation can only be obtained from the Process Registry and the Expressive Session/Submission Selection.

## Verify

The round is completed:

- root directory `pnpm typecheck`;
- root directory `pnpm lint`, 0 error;
- After rebase, Services/UI and the new MCP/Usage feature targeting test: 15 file, 258 article passed;
- Bootstrap targeting test: 6 file, 219 article passed;
- Bootstrap has been approved for independent typecheck.
- `git diff --check` is approved.

After the Workspace Snapshot was finally closed, a new round of Shared,Services,Bootstrap and UI-targetedverify passed 299; the root typecheck and lint were passed again, and the lint kept 0 error.

Bootstrap Full Volume Test also exposes existing debts not related to this round: Session Persistence test mock, lack of new methods, Native Boundary cross-domain import, and several history timeout. They do not constitute a cost-cycle regression failure, nor can they be misreported as fully passed; the overhead veriy should continue to retain this statement. Currentverify uses Node 22, while the warehouse declaration Node 24, the official flow line still needs to be checked when running standard.

The final branch has been re-baseed to `staging` of `cf009a3b19`. The bootstrap regression after Workspace Overlay delete is 51; the root directory TypeScript, Bootstrap independent TypeScript and lint is passed again, and the lint is 0 error, 36 bar baseline warning. Human in the Loop Review has not confirmed any verdict. The current branch is relatively new `staging` behind 0.

After the closure of the naked App Factory, the Bootstrap Registry, Runtime Config, Session, MCP, Hook, Workflow, Telemetry and Overlay-specific regression 12 file, 160 section was passed; the PixCode Protocol special 109 section was passed. The root directory typecheck, Bootstrap, independent typecheck, Prompt Trajectory typecheck and the root lint are passed, and the lint is still a 0 error, 36 bar baseline warning. Compact E 2 E dry-run and Memory evidence test passed; current Node 22 cannot directly load the latest staging in the bootstrap build of the reference root `@pixcode/shared` source code, the actual Compact fake suite is left to the warehouse declaration to verify when Node 24 / CI is running.

In full bootstrap run, the related Runtime Config and Telemetry Harness failure have been fixed; the remaining failure is in both the `v4-native-boundary`, oversize V 4 Gateway sequence and Session Resident Pool case. The game does not end with the Provider modifying these independent semantics.

The final round of cleanup before the launch was completed, which included the completion of the Knip audit of the Desktop E 2 E Provider Seed/read border migration, the Provider and Provider Node, and the addition of the Account Access quota reset domain. Root `pnpm typecheck` is passed again; Root `pnpm lint` maintains 0 error; 35 line warning that is not related to M 2; Coding Plan and Model Selection oriented test 205 are passed; Desktop E 2 E TypeScript and Modified File Lint are passed. The Human in the Loop's 16 decision is fully confirmed, with the branch still behind the relatively latest `origin/staging`. 0

Turn Overlay narrowed down and again executed the roots `pnpm typecheck` and `pnpm lint`: TypeScript passed, Lint for 0 error, 33 bar current `staging` baseline warning, Turn Overlay, Runtime Model Factory, Session Facade access to the M 2 structure passed the 16 bar test, Bootstrap independent typecheck passed the `origin/staging` bar. The branch is still behind 0, with no unsubmitted content from Working Memory and code workspace.

The Provider Diagnosis for Desktop E 2 E has also been removed from the old Store and read back to the old CLI Config. Normal E 2 E uses only versioned Personal Config; history physical format is only used by the one-time migration and its special testread, and can no longer help normal scenario error pass.

Finally, the branch verified again by rooting `pnpm typecheck` with `pnpm lint`; the link for `staging` error, 33 current `origin/staging` baseline warning. Provider Node and M 2 structure access 19 file, 96 bar test pass; Shared Protocol and old physical migration boundary 3 file, 53 bar test pass; The old Store Schema withdrew from the PixCode Protocol and re-exported the migration function simultaneously, and was only retained in the Shared Provider migration type and Services one-time Reader. The branch is relatively new 0 behind 0.

The old Provider Store was eventually converted to a pure read adapter and renamed `legacyModelProviderStoreReader`. The output calls are left with only Personal First Import and Account Key one-time migration; the old path is no longer rewriting `config.json`; no longer restorebackup, and no longer retains the old format reverse sequencing with atomic writing code. The three groups of migration tests were 7, the root typecheck and lint were passed; the lint was 0 error, the 33 current staging baseline warning.

The final round of E 2 E infrastructure audits changed the normal WDIO seed to write directly to the official Personal Config and replaced the old Store top layer DTO with a clear `E2EModelProviderSnapshot` observation result. Desktop E 2 E Structure Access is re-scaned to scan all test source code, preventing the re-introduction of the `ModelProviderConfig`. Provider Node Services migration boundaries and Desktop Config boundaries are 24 file, 114 bar test passes; root `pnpm typecheck` passes, root `pnpm lint` is 0 error, 33 bar current `staging` baseline warning, and file change to 0 warning. The current branch is the `origin/staging` relative to 0 behind.

Non-migrationtest filters also subsequently withdrew from the old Provider top layer DTO, and the M 2 structural access began to simultaneously restrict production source and test source codes. Usage, Repo Wiki, Bots and Provider Runtime Directed Regression 6 file, 135 bar passed; Provider and Provider Node were fully quantified for 14 file, 89 bar and 2 bar respectively. The root `pnpm typecheck` and `pnpm lint` are passed again, and the Lint is for `staging` error, 33 bar current `origin/staging` baseline warning. The final counter-certification audit confirmed that the remaining old top-level DTOs only belonged to one-time physical migration, while the old model DTOs only served the execution-scoped input prior to the M 4. The branch is based on `6b4f6fc636f5` 13, with the base line being 0 behind. 0

Request level audit then delete Session Settings and the Provider revision field that has been disabled in the request period authentication callback. After the complete Snapshot revision CAS was withdrawn, these fields did not produce any write or behavioural consumers; now the protocols, Bootstrap Session Mapper, Core Invocation Context and Adapter Request Auth share only the actual valid requestauthenticationmaterials. Core source code has also been added to the M 2 cross-package access, preventing the old revision name from reappearing from the inner layer.

The final Entry coverage audit included `@pixcode/provider`, `@pixcode/provider-node`, Prompt CLI and TUI in the same structure. Expanded scanconfirm these entry points do not have an old Provider Snapshot, Workspace Catalog or Runtime Overlay back. The implementation terminology for Workspace interaction states is unified into Model Preferences; the legacy reasoning migration function of a zero-caller has also been deleted. M 2 access restrictions, Runtime Model Metadata and directional regression to PixCode Protocol are all through the 151 section, and bootstrap independent typecheck and root typecheck are through.

The last installment of the settings page ordering, the Builtin Provider ID hard code, has also been deleted. The initial and final order of the Provider comes only from the orderly Effective View; the user drags Continuue to write Personal Overlay. The `updatedAt` empty and Shared DTO of the old Display Order Preference have been removed, with the UI retaining only the `ProviderOrderView` projected by current View.

Provider migration/Registry support types and functions that were used only within the file in Bootstrap and Prompt CLI are no longer exported. The official cross-module entry point remains unchanged; after Knip review, the Provider, Model, Registry-related non-caller export in both packets is zero.

In Services, the two zero-caller helpers that were originally disabled by the old `enabled/systemDisabledReason` inferred that Coding Plan disable had been deleted, and the file implementation of the module, such as Account/Request Auth/Connectivity, was no longer used as a public expansion point export. Account Source current is formed by an account overlay with only available/unavailable/unknown results.

The Services path module has also been exported to the external Agent configuration isolation directory helper for internal replication only; the external Agent's skills, plugins and statepath behavior remain unchanged.

The final counter-certification before uploading was that the M 2 had been completed. 21 is a critical testfile, 181 bar test and root typecheck are passed; root lint is 0 error, 33 bar current staging baseline warning. The branch is related to `origin/staging` behind 0, without returning the deleted history of the submission before staging is returned.

After the public Adapter Factory and settings table DTO is closed, the Provider Full Volume `origin/staging` file, 110 bar test, Provider Node Full Volume 2 file, 13 bar test, Services Registry/Config/Request Auth directed to 4 file, 19 bar test, and Bootstrap Registry Runtime directed to 4 file, 45 bar passes; M `6b4f6fc636` QKKZ cross-package access to 37 bar passes. Root typecheck was passed, and the root lint was 0 error, 33 bar staging, baseline warning. The branch is the 14 2 behind 0.

## Finished Conclusions

The official Entry and Internal Harness of the M 2 have a single fact source and mandatory Registry installation. Renderer editsession directly carries the official Config type; the one-time Legacy import and the time-to-use overlay are located within clear boundaries, not involved in normal production Registry. Share the old Store DTO with a born-again UI. The only known withdrawal items after the M 2 upload remained the one-time physical migration, the execution-scoped taskemantics of the M 4, and the account and planstate settings within the M 6.

The last round of type audits before the launch further fixed the permissible location of the old `RuntimeModelConfig`: it could only serve the single import of the old CLI file, and the execution-scoped Turn Overlay that had not been reconstructed by the M 4. The cross-package structure test lists these files, commonly known as Session, Registry, Settings, Selection and ModelFactory, and once the type is re-referenced, it will fail directly. The old `PIXCODE_MODEL`, `PIXCODE_BASE_URL` and `PIXCODE_API_KEY` will not be included in the normal Runtime Config; the remaining readings of the `PIXCODE_API_KEY` are only one-time imports from the old CLI Provider.

The execution-scoped Turn Overlay has execution priority when the same `providerId/modelId` appears as the process Registry. ModelFactory, Session Facade model metadata and transient model switching must be in this order; Registry continue is responsible for the normal long-term model, and Overlay does not enter settings, selection lists or persistence.
