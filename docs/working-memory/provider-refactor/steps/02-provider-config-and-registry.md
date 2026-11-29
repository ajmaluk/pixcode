# M 2: Provider configuration and Registry implemented

> state: implement, withdraw cleanup and final branch veriy completed; wait for the update
>
> Recently updated: 2026-08-21

The target design is [`../design/registry/registry.md`](../design/registry/registry.md). This is the implementation target and snippet of the M record 2. The main production line of the regular long-term Provider with the retired cleanup has been completed; cleanupresult, retained narrow compatible boundaries and finalverify see [`02-provider-config-and-registry-cleanup.md`](./02-provider-config-and-registry-cleanup.md), new code size and transition boundary review see [`02-provider-config-and-registry-review.md`](./02-provider-config-and-registry-review.md). Merge Request static review and proof of repair save at [`02-provider-config-and-registry-mr-review.md`](./02-provider-config-and-registry-mr-review.md); the line blocking items have been closed in full.

## Principles of Highest Priority Migration

The official, personal and account three-tier Provider Config is the only source of fact for the Provider Registry. The static facts expressed in the existing Catalog/Preset branch, the Builtin hardcode, the Provider Family resolver, and the static facts repeated in the old CLI Provider Config and Runtime Snapshot must be migrated to these three layers or deleted.

```text
The old static facts still apply
└─ Moving in Official / Personal Config

The old account and plan judgments are still valid
└─ The crown is Account ProviderConfigMap

The old dynamic credential logic is still valid
└─ Authentication to request period Service

The old branch is still needed and cannot be proven
└─ delete
```

The migration period does not create the long-term compatible layer of the old Snapshot + new Registry file. A character migration is allowed at the physical storage boundary, but the post-migration running link can only read the new only source of fact. This principle is prioritized to be compatible with the old module boundaries, and the M 2 should allow the production path to start consuming the official Config and Access Source as soon as possible.

## Implementing the targets

M 2 UnifiedModel How the current environment of the Provider actually generates a puzzle. Prior to the launch of the M 2, the Host Provider Service, Worker Workspace Catalog, CLI Config Parser and Runtime Overlay respectively explained the Provider static information, leading to the model of Host selection being consistent with the model of Worker's actual execution, which would need to be maintained on full snapshots and compatible overlay.

The target links are:

```text
ProviderConfigService
├─ Official ProviderConfigMap
├─ Personal ProviderConfigMap
└─ Official / Personal ModelConfigRules ──┐
                                            ├─> Registry input aggregation
AccountProviderService                      │
└─ Account ProviderConfigMap ───────────────┘
                             |
                             v
            ProviderRegistryService
                     ├─ Provider[] / { modelId, config: ModelConfig }[]
                     └─ createModel(selection)
                                  |
                                  v
                             ModelFactory
                                  |
                                  v
                                Model
```

Host,Core Worker,Prompt CLI and TUI implement the same Config and Registry fields, each with instances in the process.

## Design preparation completed

Current has confirmed:

- Config uses unified ConfigOverlay semantics, rare edition and end result using the same type; key is ordered, the cover retains its position when the key is already there, and new key is added in the back-order.
- ProviderConfig and ModelConfigRules have both official and personal sets of ordered inputs.
- Account Source directly generates the third layer of rare `ProviderConfigMap`, which is the same overlay as the Official, Personal overlay. The `accessId` and the current `models` of the Account Provider are both kind-specific Config fields; the Registry does not verify additional account rights, requestauthentication is ultimately decided by the Account Service. The decision was made in the context of the [`02-provider-config-and-registry-human-in-the-loop.md`](./02-provider-config-and-registry-human-in-the-loop.md#1-account-access-reuse-the-provider-config-overlay).
- Registry is divided into two rounds, forming ProviderConfig and ModelConfig.
- Providers are in order with the model externally, and internal indexsupportquery, Selection validation and Model create.
- settingspage and modelselectionpage use their respective Facade, not Renderer copy parsing logic.
- settingspage only pulls Personal-only Provider and Personal Provider in-model; save by rearranging Personal Overlay in Effective order, without creating a separate sort Preference.
- Each process has a separate Registry instance; after the Registry is enabled, the Host Snapshot no longer participates in the members, attributes, execution or display of the regular long-term Provider.
- The timeout task is from the process-level Registry selection Official Builtin Provider; the execution period only adds Request Auth and Ticket, and does not establish a static fact source for the temporary Provider.

The specific design is from [`../design/registry/registry.md`](../design/registry/registry.md) layer by layer drill down.

## The first border to be cut

The first batch of code in M 2 first created a domain link that did not depend on the file, network, react, electron, services or provider SDK:

```text
It's normal. Object / RPC Data from the
          |
          v
Config Schema + ConfigOverlay
          |
          v
ProviderConfigResolver
├─ Settings Full Results and Problems
└─ Registry Release Effective Provider View
          |
          v
Inner memory ProviderRegistry
├─ Orderly View
├─ provider/model index
├─ ModelSelection validation
└─ Notice of change
```

The film is based on the new pure-field pack `@pixcode/provider`. The subsequent snippets have allowed Host, Worker, Prompt CLI and TUI to replicate the code; file listening, remote management configuration and account interface continuum are the responsibility of their respective Source Service.

This section only records the first area that crossed the boundary at the time, not representing the final delivery range of the M 2. Subsequent snippets have been accessed by the Host, Worker, Settings pages, model selection and model execution; Adapter reasoning mapping still maintains the original execution semantics.

The impact side and test contract save when the first cut is started in [`02-provider-config-and-registry-impact.md`](./02-provider-config-and-registry-impact.md); it is the history implementation proof, not describing the current completion state.

## Implementation of the cut and result

```text
M2.1  @pixcode/provider Package                                      [Completed]
      + ConfigOverlay,ProviderConfig,ModelConfigRules with the analysis test

M2.2  ProviderConfigResolver
      + Two rounds of analysis, sequence, three layers Provider Config Overlay And the complete curfew
      + No, not at all. IO memory ProviderRegistryindexSelection Validation and notification of changes [Completed]
      + Selection Unified validation Provider/Model,reasoningLevel and maxOutputTokens;
        Configured Default with Facade Reuse the same set Option rule [Completed]

M2.2b ProviderRegistryService
      + Injected Official,Personal with Account Config Source
      + revision The first is the "Currency Refresh" and the "Currency Refresh" last-known-good The Failure Borders [Completed]

M2.3a Provider Settings / Model Selection The project
      + Settings See also Personal / Effective / Issues
      + Selection Just a projection. Registry Model of choice [Completed]

M2.3b ProviderConfigService with Personal The boundaries of persistence
      + Injected Official Source with Personal Repository of ProviderConfigService
      + Personal Provider / Model Save and sort [Completed]

M2.3c Production Official / Personal Config Source                         [Completed]
      + The development stage has established the belt schemaVersion Independence provider-config.json With Physics Repository
        [Finished; final path decision replaces independent file name]
      + ModelConfigRules support apiFormatMatch With no state reasoningMapping [Completed]
      + Read only, single file to be injected OfficialProviderConfigSource [Completed]
      + The first API / Account Provider Writing with Model Static Facts config/provider/official.json [Completed]
      + From the Old config.json Single-import scarcity Personal ConfigAnd the original path is backed up, the migration is replaced with the atom.
        [Completed]
      + The old file is just on Personal Config First import when not present; expired Provider Store
        No more reverse sync of the entire list Personal ConfigOfficially Schema The path version is tested by
        [Completed]
      + Provider Config schemaVersion 4 The next version of the game [Unreleased development history, completed]
      + I'm going to `access.type` The way access is expressed is `api.type` Publicly API;Model Config Use of
        `apiMatch + reasoningMapping` Expression of the model/API Combined behaviour [Completed]
      + Personal Config Use of existing `~/.pixcode/v2/config.json` Path; full backup of the original file before migration
        The backup failure is not covered, and the atoms change the same path after conversion success [Completed]
      + Finally complete Schema The first release of the album `schemaVersion: 1`Unreleased development period
        v1–v5 The migration branch is not in the long-term compatible link [Completed]
      + OpenAI-compatible Always request Usage,Config No more close switches [Completed]
      + Settings page newmodel passed Settings Facade Preview Official / Personal ModelConfigRules,
        delete Renderer Catalog Query, off Catalog Provider New entry point and old public Catalog API [Completed]
      + Old Provider Store Read and Migration are no longer in the same order Model ID Injected Catalog metadatadelete old Catalog
        LoaderWarehouse JSON with Electron The problem is that the model is not available to the public. ModelConfigRules Provided [Completed]
      + Old Builtin Preset First Migration to retain users only API Key with modified Model coveragePreset Produced
        label,endpointThe modelist and account state are no longer consolidated into Personal Config [Completed]
      + Settings pageShared Factory, old Store Explained with the protocol projection stop `[1m]` Model rear wheel; general 200K
        The lack of `[1m]` of 1M context Changed by Official ModelConfigRules Provided [Completed]
      + The deletesettings page is down. Endpoint Recommendations and Endpoint Model Interface DetectionAdd Provider
        Edit only explicitly Provider ConfigNo more `client/configs` The new configuration candidate is introduced [Completed]
      + delete Renderer With the Old Store of Start Plan Free model white list and ranking Provider;Official
        Config declaration static modelAccount Overlay Decides to cut the network bottom of current accounts to members and no longer fake
        Account Provider [Completed]
      + Settings page model connectivity test only Model Config In the middle reasoningMapping,
        Retire by GLM Model name is Filling thinking / effort The old hard code [Completed]
      + The first is to transfer the existing valid static facts into formal ConfigProduction Registry No more Catalog,Preset Or old
        Provider Store Additionally Provider/Model The facts [Completed]
      + delete old without consumers Preset Builder, remote Config Drawing and Store Stable sync; old Store Just keep it
        Personal/Account The single-sequence physical migration and history-fixing rule are both implemented for the private migrationfile. [Completed]
      + delete Workspace Snapshot The Repeat `modelCatalog`Old Provider Classification of project and non-production callers
        App Config→Protocol Provider The model state is unified by `settings.model` Expression [Completed]
      + delete App of Workspace Provider/Model Overlay Write, state and monitor; only reserved
        execution-scoped Turn Overlay [Completed]

M2.3d Account Provider Config Source                             [Completed]
      + Existing login and plan judging projections are scarce Account ProviderConfigMap
      + Official,Personal,Account Using the same Provider Config Overlay [Completed]
      + Each of them Access Entry Carrying Model Unsensitive fixed at create accessId
        [Types of fieldsHost/Worker migration Source with Official Account Config It's finished.]
      + Account Model of Properties,Option Specs with reasoning Maping with new Registry [Completed]
      + Account Model Fixed accessIdAnd every request attempt The message Host [Completed]
      + Host Request Auth Service Fixed accessId The analysis Start / Personal / Team credential [Completed]
      + Account Request Auth From the Old ModelProviderService Internally Resolver The contract for narrow service is upgraded
        Local Host The process holdsAgent with Off-Peak The only thing that matters is the contract. Host Before the Road Decision
        Not through the general public RPC Exposure [Completed]
      + Local Host In the composition root Independent assembly Account Request AuthOld
        ModelProviderService No more creating or exposing Resolver;Personal Coding Plan Key The one-time
        Old Store Read is a narrow migration function [Completed]
      + Team Plan Request period Key The organization/projectvalidation, create and Secret Copying the Independence Movement Account Runtime
        Modules; new Request Auth With the Old Snapshot Compatible call sharing implementation, no longer used by old Provider Service Definition [Completed]
      + Account Model No need for old Workspace Secret It's a new way of thinking. Registry create [Completed]
      + Account The right to vote is out of date ModelProviderConfigThe narrowing of the providerIdThe first is the authentication input and the second is the authentication input.
        Account The context [Completed]
      + No, not at all. IO AccountProviderService management Config Dependingready barrierRefresh notifications and
        last-known-good Account ProviderConfigMap [Completed]
      + local Host With account connection Setting Updates and manifestations Account Facts Eventtriggerrefresh, withdrawal
        Old Provider Registry Total number of change event [Completed]
      + Account Connection Result Unified analysis available / unavailable / unknownby Provider
        Keeping the known result and forming accessId/models Overlay [Completed]
      + Services Current accountsFamily Connection modePersonal/Team Selection and
        Start/Coding The result of the rights and unity Account Connection Result [Completed]
      + Start Plan From the same time billing/balance The right to access the remote model collection
        Following the Presence Connection Result The entrance Account Config [Completed]
      + local Host Use of AccountProviderService with Connection Resolver Directly generating the third layer
        Account ConfigThe old complete Registry Snapshot No longer participating in the local account Provider The analysis [Completed]
      + Personal Coding Plan Key by accessId Immigration Credential Service,Connection Resolver
        with Request Auth The same readentry point, old Provider Key Only one-off migration is allowed [Completed]
      + OAuth logout delete Account Credential Store In the middle Personal Coding Plan KeyAnd refresh
        Account SourceRetiring from the Old Provider Store The derivative Key cleanup [Completed]
      + Old `refreshCodingPlanApiKey` / `clearCodingPlanApiKey` Public API with Store Change the link to exit
        Start/Coding The ReasonTeam Project The first is the use of the term "errorsemantics" in the context of the Availability Test protection [Completed]
      + local Host → Worker Registry delete Account Secret Projections [Completed]
      + delete by the road Account Access/allowedModelIdsDirectly Overlay accessId/models [Completed]
      + Host The process is independent of the protocol sync. Account ProviderConfigMap,Worker No more
        workspace/updateProviderRegistry Full snapshot retrieved in reverse Account Config [Completed]
      + desktop-attached remote Not to build a cross Host Auth RoutingRemote Environment Using your own
        Config,Credential,Account Source with Registry [Target has decided to implement M2.8]
      + In the existing accessId Upgrade account identity semantics on the delivery chainPersonal,Start with Team accessId
        Identify the specific account connection; stable with the account refreshcredential and change when the account is switched [Completed]
      + Request Auth Verification accessId Current credential accounts, reject old Model Identity and new account credential
        CombinedTeam Checking accounts at the same timeorganization with project [Completed]
      + Account Credential Store Change the account level accessIdcurrent provider Stability of the level key Not yet released
        Immigration is in the middle key;Personal/Team Key Directly re-acquired as new [Completed]
      + Usage Source Account level used with cache accessId;Team Request for completion accessIdContinue to carry
        organization/project In the context above, do not add parallels accountCacheIdentity [Completed]

M2.4  Host Settings / Selection Facade Use the only Registry
      + ProviderRuntime The assembly ConfigInjected Account Source,Registry with Facade [Completed]
      + ProviderRuntime The support is explicitly injected into the precreate Config RuntimeFor the Account Source
        Depending on the same Config Service Establishing a formal order of assembly [Completed]
      + Host RPC The channel and Client The agent [Completed]
      + Facade Shared Runtime ready barrierEliminated Host Async starts the bidding mode [Completed]
      + Lord, please. Composer The common API Provider Selection is cut ModelSelectionView [Completed]
      + Account Provider Model candidates and currentconnection are changed by ModelSelectionView Direct expression
        Renderer Only based on fixed accessId The exhibition Start/Individual/Team The flag [Completed]
      + Settings page API Provider Statically showing the facts ProviderSettingsView [Completed]
      + Settings page Account Provider Name of the nameEndpointThe model properties and Option Specs Cutting
        ProviderSettingsViewPermanent settings projections no longer carry the old operating credential or statefield [Completed]
      + Settings page connectivity test passed Provider Settings RPC Submit current unsavedraftHost Using the latest
        Settings View Identifying Account ProviderThe application period is valid for the application period and the application period is valid for the application period.
        Provider Snapshot [Completed]
      + New Settings Service When installedcold start Wait for it. ProviderSettingsViewHand-refresh
        Direct refresh Account Source with RegistryNo subscription, read or refresh Provider Snapshot [Completed]
      + Provider The display order and Personal-only Drag and write to cut Personal Overlay [Completed]
      + Page order comes from Effective Provider ViewNo more reading and writing display-order Preference [Completed]
      + Personal Provider In-model sequence and dragwrite cut to Personal Overlay [Completed]
      + Personal-only Provider delete to cut Personal Overlay First write [Completed]
      + Personal-only API Provider create/edit cut to Personal Overlay First write [Completed]
      + Welcome API Key Login only Official API Provider of the scarcity Personal Override [Completed]
      + Welcome API Key Login is new Host From above Settings View confirm ProviderAnd then save it from the
        Selection View Selection default model; no longer write old Provider The mirror [Completed]
      + Provider Settings Service Become all production Entry The essential servicesAPI Key Read, write and
        Management URL Only used Settings ViewFailure is not getting old ModelProviderService [Completed]
      + Custom Model Restore priority use Registry Selection View [Completed]
      + Draft initiation of the access ban priority use Model Selection Service [Completed]
      + V4 Draft Starting the Deleted Access Provider Registry Snapshot fallbackOnly used
        Model Selection View As a Facts of Optional Model [Completed]
      + PixCode Agent The most recent selection/current packaging Provider Availability decision re-read Model Selection View,
        Don't read old ModelProviderConfig The whole picture [Completed]
      + OAuth After login and restore Family Selection delete the uninvolved in the ruling
        ModelProviderConfig Read, use only rightsTeam Products Current Selection State [Completed]
      + delete Settings Sync The old Provider Snapshot The refresh;current is not yet available Provider import
        Future imports must be explicitly written Personal Config [Completed]
      + Production Root The launch Provider Availability and Login restrictions read only Model Selection Viewdelete
        Renderer Old Provider Snapshot State, subscription and refresh modules [Completed]
      + OAuth login, sessionrestore and refresh after logging in at accountselectionstate Account Source with
        RegistryI'm not here anymore. Renderer by Provider Calling the Old Ones refreshCodingPlanApiKey [Completed]
      + Model switching tips, timelines and sending points are only available from Model Selection View read Provider
        label/baseURLNo more using the old one Provider The bottom of the snapshot [Completed]
      + Workspace The model prefers to decide on direct consumption Model Selection ViewDelete not PixCode Agent
        Branch to Old ModelProviderConfig Snapshot The selection judgement [Completed]
      + Workspace reload delete more old Agent Provider Configuration decision maker; history provider Identification at the Border
        The only one that is current PixCode AgentModel re-reading only prepare Package backApp Recent with
        Model Selection ViewNo more reading workspace The Old Down GLM Provider Config [Completed]
      + V4 custom provider Restoredelete old ModelProviderConfig fallbackI'm just going to
        Model Selection View Selection first model [Completed]
      + local Host of Bot `/model` Provider/Model Candidate reads Model Selection Service;
        workspace runtime configOptions cache Keeping IndependentBot Service No longer accepting the old
        ModelProviderService As a candidate fact source [Completed]
      + Bot `/status` The custom Provider label Changing the reading Environment of Model Selection Service,
        It's not the same as before. ModelProviderConfig Getting the facts out [Completed]
      + Bot Starting Migration using Environment of Model Selection View of Provider/Model index
        And stop the old Provider Config Cache preheating and persistent menu fallback [Completed]
      + Provider Family Domain The first wave of migration from Model Selection View The Conclusion
        Current is the only option FamilyIt's not the same as before. Provider Config Re-evaluating availability [Completed]
      + Root Login and settings page Plan Read when the operation occurs Model Selection View,
        Only by choice API Provider Judging whether to keep current Family Domain [Completed]
      + Composer,Automation,Subagent with Repo Wiki The model thinking level is changed
        Model Selection View In the middle ModelConfig Option SpecsProduction Entry It's not the same as before. Provider
        metadata Or GLM Name rule added Registry Static facts [Completed]
      + The model menu is Model Selection View Only projections after release Registry Candidates; by Registry
        The old filter Provider No more press ID Added gaps, confirmed empty View And never back down. [Completed]
      + Subagent Delete the settings page useModelProviders subscription and forever empty Legacy Provider The parameters
        Model candidates, loadingstate and none Workspace The time reasoning Option Specs Use only process levels
        Model Selection View [Completed]
      + Repo Wiki Generate settings delete forever empty Legacy Provider Parameters; model menu only projections
        Model Selection View,reasoning In the View Unreleased, unknown, untitled by model [Completed]
      + Composer Model menuProvider The existencelabel with API Provider Restore is only used
        Model Selection View;View Unreleased and unsubscription old Provider Snapshot [Completed]
      + Composer draft reasoning The default is read only Model Selection View;View Unreleased or model unreleased
        Option Spec Unknown and no longer used Provider metadata with GLM Name rule [Completed]
      + UI Unity reasoning helper delete old ModelProviderConfig The analyzer and GLM Hardcoded name
        Public Input is now being narrowed down to Model Selection View [Completed]
      + Settings page is on Provider Settings View Only projections after release View In the middle ProviderThe old snapshot is not working.
        Account Run the field and add new fact sources unrecorded Provider [Completed]
      + Coding Plan entitlement Hook Changed Account Overlay of accessId Judging Connection and Build Refresh Identity
        Renderer No more reading API Key The decision to declare the planned availability and the disblemodelentry points is still in place. Account Access [Completed]
      + Session Submits Plan Identity Snapshot Changed Account Overlay of accessIdThe identity of the plan
        Entitlement Cache Submit remote viewing with subscription old Provider Snapshot or read API Key [Completed]
      + Settings page Usage plan source, query access and cache Account Overlay of accessId;
        SettingsPage No more Usage Subscription old Provider listUsage panel consumes only the final source [Completed]
      + The side column Usage The first is the connection block, cache identity and Team Products Detecting and changing Account Overlay;
        Public balance/Upgradestate is only accepted providerId/labelNo more dependence ModelProviderConfig [Completed]
      + Composer Context Usage The first is the personal plan candidate, the loadingstate and the Team Products The ban was changed
        Account OverlayThe model menu is also consumed Model Selection View [Completed]
      + Automation In the Model Selection View Direct projection after release Registry Menus and read Registry
        Provider labelNo more old ones. Provider Re-created entitlement Filter or cover static display [Completed]
      + Automation edit the form delete ModelProviderConfig input;model label with reasoning Option Specs
        Just read. Model Selection View,View Unreleased, never re-released metadata [Completed]
      + Automation Page deleted old Provider with Entitlement Subscription; model menu is in Registry View
        Keep empty when unreleased, create/Running the telemetry from Provider Settings View read Personal API Static field [Completed]
      + The first time the task was to be done was to get the task started. Provider Settings View of Account accessId Judging the current
        Start/Coding PlanIt's not the same as before. Provider enabled,systemDisabledReason Or Team ID Reverse push [Completed]
      + Settings page Coding/Start/Team Plan Connectionstate, login, wait and automatically sync
        Changed Account Overlay accessIdProduction UI No more unassembled Provider Settings Service
        The old time Provider API Key Branch of [Completed]
      + The whole world Coding Plan The purchase is expected to be completed Account Source with Registry refresh
        delete old Provider Hook subscriptionSnapshot Refresh and refreshCodingPlanApiKey Branch [Completed]
      + Root StartingOAuth restore/login/The Provider Family Refreshment entry point of migration
        New Host Direct refresh Provider Settings / Account Source / RegistryNo more preheating Snapshot [Completed]
      + local Host It must be assembled Provider Runtime;Official / Personal / Account Source Becoming a Starting Fact
        There is no old Preset compatible preheating branch [Completed]
      + delete old ModelProviderService Public serviceRPC RegisteredHost Agents and Old Preset SyncAncient physics
        Store It's only for once. Personal/Account migrationread, no longer forming a running service or refresh source of facts [Completed]
      + Settings page explicit connectivity test from Host Registry Get static model facts and pass the request period authentication boundary
        Get dynamic credential; unsaved static editdraft with this time Settings RPC submitStart Plan It's just
        Renderer Additional security validation for this interaction HeaderBoth Probe Internet detection for a while
        No more analysis Provider The facts or Account Identity [Completed]
      + Settings Connectivity test improves single network detection after authentication to narrow dependence and no longer backslide old
        ModelProviderService or by `requestAuthResolved` Bypassing the old Snapshot Logic [Completed]
      + delete old ModelProviderService The public `testModelConnectivity`The connectivity test covers migration to
        Independence Probe Test, old Service With remote Host No longer maintained the compatible entry point [Completed]
      + delete old ModelProviderService of `getProviderRegistrySnapshot`Snapshot cache and exclusive testing
        Repo Wiki It is also used directly Model Selection View Unity Model [Completed]
      + cleanup UI Deleted from test Snapshot API of mockInitiation and assertPersonal Config First Migration
        Read the old physics directly StoreIt's not the same as old. ModelProviderService View [Completed]
      + The rest Selection The consumer and Settings Configuration read and write switch [Completed]
      + Settings The data is stored in the data center. Effective Provider/Model Config;Facade
        Relative to Official Config The scarcity of computation Personal OverlayAnd then we're going to replace the write with an atom.
        Personal Config.Renderer Use the private form state and no longer share the old Store Type of the [Completed]
      + Renderer Edit mode directly `ProviderConfigObject` with `ModelConfigObject`Save only extra
        `providerId/modelId` and Registry The projected state. delete the old one Store of endpoints,kind,
        modalities,ProviderOptionsPatch The draft is still being made by the time the time comes. Renderer Hold and savecontinue call
        `saveEffectiveProvider()` The scarcity of computation Personal Overlay [Completed]

M2.5  API Provider of Worker Registry with ModelFactory Official assembly
      + M2.5a New Registry -> AI SDK Projecting and ModelFactory The border [Completed]
      + M2.5b Sharing Node Config The borderWorker Start and hold process Registry [Completed]
      + M2.5c Each of them App The installation Model RuntimeChanging the normal API Provider Production calls
              Sync switching final Personal migration/Write and delete according to old facts read [Completed]
              - New Settings Entry point only Personal Configdelete old Store The mirror is written and
                Old Store -> Personal Config The steady state reverse sync [Completed]
              - Expert Workflow with Script Workflow My son Runtime Recycling process Registry of
                ModelFactoryIt's not going back to the old days. ModelAdapter / Catalog Execution of the chain [Completed]
              - Core Compatible configuration required to run context,outputThe media's capability and reasoning The parameters
                The entry Registry of Provider The Unification of the Registry Model Config Projections; old
                Catalog Only the first migration and current Turn The temporary execution of the input boundary [Completed]
              - Initial action and `setModel` Following Provider The level of migrationRegistry It has
                Provider The lack of Model Direct reporting, no longer from the old Runtime Overlay The wording
                Session Restore still maintains history SelectionThe stateread is not borrowing old. Catalog Explanation has been deleted
                ModelClear report not available until execution [Completed]
              - Bootstrap Activities Registry Selection The Registry `validateSelection()`
                Validation is general OptionsNo more just Provider/Model indexcreate running selection [Completed]

M2.6  Prompt CLI / TUI Changing to Sharing Provider The field of implementation                 [Completed]
      + Injected Official / Personal Start a process level on path Registry
      + Prompt CLI In a single App borrowing and releasing within the lifecycle Registry
      + TUI The cross /new,resume Repeat the same RegistryI'm just Entry Released at the End
      + Prompt CLI / TUI create App When used explicitly registry-onlyAfter the old configuration import is completed, no longer installed
        Workspace Legacy Compatibility Source [Completed]
      + CLI/TUI Package Official Config The positioning and Personal Path assembly [Completed]
      + Old CLI Exposure in user files Provider Single sex differences [Completed]
      + Standalone Selection View with Session Models switched and read Registry [Completed]
      + The new version is independent. Environment Configured Default storage [Completed]
      + New Session of Configured Default / Registry Fallback Retiring from the Old Runtime Model Config [Completed]
      + There are Session Priority Restore Session Selection [Completed]

M2.7  existing Account Provider Unified access with the task execution model ModelFactory [Completed]
      + Account Provider Unified with the task model M1 ModelFactory [Completed]
      + The taskkit is only available from execution-scoped `allowedModelConfigs` read
        reasoning Level, get out of here. Renderer by GLM Model name filled with static facts [Completed]

M2.8  Retired Host -> Worker Full Registry Snapshot and old Provider The Facts [Completed]
      + local Worker of ModelFactory Retired Workspace Compatibility SourceOld Snapshot
        No more participating Worker Model create [Completed]
      + Local Host Stop on Session,Workspace Read,Generate with V4 Full release from entry point Snapshot;
        These entry points are only built Account Config Order barrier [Completed]
      + After settingssave runtime sync target Only collect the connection remote workspacelocal tab No more.
        trigger workspace/updateProviderRegistry [Completed]
      + local Bot Changing custom model Submit only modelRefNo more. apply Provider Or the old whole.
        Registry Snapshot;desktop-attached remote Keep compatiblesync temporarily [Completed]
      + Repo Wiki Direct consumption Environment of ModelSelectionViewOld
        PixCodeProviderRegistrySnapshot The projectors, reverse analyzers and readiness resolver It's been deleted. [Completed]
      + When the task plan is judged and credential resolved, it is outdated. Provider list and complete Registry Snapshot;
        Account Overlay Providing fixed accessId/baseURLThe request is Account Request Auth Resolver
        Get current dynamic credential [Completed]
      + local Host The launch of the lockdown changes ModelSelectionViewIt's normal. Session create/resume/set/send
        Submit only ModelSelectionIt's not the same as before. Snapshot The derivatives runtimeModel Coverage Worker Registry;
        Clearly execution-scoped runtimeModel Continue as a single executable input [Completed]
      + V4 Localmodel switching receives provider.notInRegistry Directly reserved Worker Registry The rejectresult
        No more postponing Snapshot Or carrying Host runtimeModel Retry; remote adheres to the same rule [Completed]
      + V4 Local and Remote Draft preheaters carry only initial ModelSelection/OptionsNo more Host The analysis
        runtimeModel [Completed]
      + Start Plan Before request Runtime Header From Provider Settings View read
        apiFormat/baseURL Static facts; official version security validation judges no old Provider Snapshot fallback [Completed]
      + The official version of the security validationmaterials is available from the request-scoped Header Preparation delete old Registry Snapshot The Covenant Depends
        Dynamic materials, request level HeaderRetry and retrieval are still responsible for the authentication link when it is running [Completed]
      + delete old `setProviderRuntimeHeaders` The world is changing Header with UI The following is a list of the most commonly used names for the name of the country: Header
        Only through request/response Enter the corresponding model request, static Registry The one-time deprivation of history Header [Completed]
      + Services replayable/Bot Local and remote V4 createSession All submitted ModelSelection [Completed]
      + Automation Local and remote V4 switchModelConfig All submitted ModelSelection/Options [Completed]
      + delete Host `session/updateRuntimeModelConfig` The first is the hot sync protocol; the cold restore is the Worker Registry
        create ModelThe request level credential and Header by Adapter Available on request [Completed]
      + Remote Workspace Host of Bot Injected Remote Model Selection Service;Bot Model menu
        State display with old statemigration no longer read Desktop Local Host of Provider The facts [Completed]
      + Remote Host of ProviderRuntime The first is Remote Worker The only long term Model The source
        desktop-attached remote No longer disable yourself Registry [Completed]
      + Remotemodel ready, settings and selectionread Remote Settings / Selection ViewNo more reading
        Desktop base Host The Model Facts [Completed]
      + delete Desktop -> Remote of workspace/updateProviderRegistry,runtimeModel,
        Account Config with Secret Snapshot Insert the main link [Completed]
      + Remote Account Request Auth Read it. Remote Credential StoreNot built Renderer
        Auth Turn it off or Local Host -> Remote Host Auth Broker [Completed]
      + Session model preflight In the process Registry Models only use Registry-backed
        `app.listModels()` Judging members and selection back-to-back; unassembled Process Registry The old days are still here
        Workspace Model PreferencesSave interactions with Permanent Selection
      + Registry App createWorkspace State,V4 Model switching and cold restore usage It's all gone. Workspace
        Catalog ProviderThe unborn child bootstrap configsync overlay/limitsMixed Provider View Or
        release old providerRevisionThe current model attribute is derived from App Runtime It is fixed. Registry Model [Completed]
      + Registry The process is getting old Host `runtimeModel` No more writing Workspace Provider State; long term model
        It is still Registry The analysisexecution-scoped Temporary model is independent Turn Source [Completed]
      + `workspace/readState` The only way to get the results is to delete the text. `runtimeModel` input and Active Session
        thought The first is the draft. Repo Wiki No more `preferredRuntimeModel` entry point [Completed]
      + `workspace/setDefaultModel` Save only ModelSelectionprotocolServices with Worker delete
        `runtimeModel` input, no longer used Workspace Preferred write add Provider [Completed]
      + V4 create/switch Command delete common `runtimeModel` Back, just by Worker Registry validation
        ModelSelection;Repo Snapshot The road is no longer open. Workspace State Guess what? Provider [Completed]
      + Old Session create/resume/send/compact/setModel/setThoughtLevel The protocol is deleted.
        `runtimeModel` With derivatives revisionIt's normal. Session Just passing it on. Selection,Worker No more caching or app
        Host Runtime Snapshot [Completed]
      + Independence afterwards Provisioning Sync Get the local Config/Credential write Remote StoreIt doesn't participate
        Registry Build or request execution. This step only retains the border access and does not enable the sync function [Subsequent topics]
      + More follow-up permits App The Remote Settings / OAuth Service Operating remote configuration and login [Subsequent topics]
```

Account Config within the same Environment is first removed from Workspace Snapshot. Host readcurrent third layer overlay from its own Account Provider Source, sends ordinary objects through `provider/updateAccountConfig`; Worker in Provider field parses the boundary to `ProviderConfigMap`, replaces the process level Account Source and refresh Registry. The protocol does not carry JWT, API Key, single-use security validationmaterials or request header, nor does it bind any Workspace.

```text
Host Account Provider Source
        |
        | revision + Account ProviderConfigMap JSON
        v
provider/updateAccountConfig
        |
        v
Worker MutableAccountProviderConfigSource
        |
        v
ProviderRegistryService.refresh()
```

Account Config was originally removed from the old full Snapshot, and then M 2.8 was removed from the Workspace Snapshot by execution, display and remote sources respectively. Current `provider/updateAccountConfig` is the narrow sync boundary that is still retained.

`provider/updateAccountConfig` is not used by Environment. Remote Host creates Account Config from its own account state and syncs it to its management Remote Worker. Desktop Local Host does not send this overlay to Remote Host or Remote Worker.

The local and remote production worker have three levels of Registry: Official, Personal, Account. Registry of the process to which the ModelFactory query belongs; protocol Entry must be installed Process Registry, and will initiate direct failure in the absence of an Official or Personal Config path, and will no longer return to the Workspace Provider Catalog.

Local Host judges by its own `ModelSelectionView` that there is at least one selectable model and wakes up the Worker waiting to start when the empty Registry becomes available. This view does not carry execution credentials and is not used to construct a normal `runtimeModel`. Localentry points such as session create/resume/set/send are only sent to `providerId/modelId/reasoningLevel`; the worker uses its latest Registry create Model. Worker's Official and Personal are from its own Config Source, and the Account is from independent process protocols. The execution-scoped `runtimeModel` that is still retained in the implementation of M 2 is the migration period compatible input, which serves only the temporary task, and the latest ruling requires that it be shortened to ModelSelection + Request Auth + Ticket, deleting the Provider and Model static configuration. It never expresses the long-term Provider of Workspace or any other Environment.

Desktop-attached remote no longer establishes dynamic authentication across Host routes. Remote Worker's request only reached Remote Host, and was read by Remote Account Request Auth read Remote Credential Store. The continuous sync function from local to remote can update Remote Config and Credential Store, but the Registry is reconstructed by Remote Source after the sync is complete, and the request is resolved by Remote Request Auth. It does not restore Desktop Snapshots or cross-Host requestauthentication.

```text
Local Host ModelSelectionView
        |
        +-- Starting the lockdown / modelselection
        |
        +-- Submission(ModelSelection)
                    |
                    v
             Local Core Worker
                    |
                    v
          Process Provider Registry
                    |
                    v
                  Model

The migration period execution-scoped runtimeModel
        |
        v
Taskcompatible input when running
```

## M 2.8 source order of withdrawal

M 2.8 is completed and the Worker retains the following two Model sources: This chart record is a migration state that has been delivered, not the final design:

```text
One time Agent Loop create Model
        |
        v
Turn Execution Source
├─ Current execution only exists
├─ Current for the task-compatible runtimeModel
└─ Coverage of the same name in life Registry model
        |
        | Uninjured
        v
Process Provider Registry
├─ Official ProviderConfigMap
├─ Personal ProviderConfigMap
├─ Account ProviderConfigMap
└─ The normal long term Provider The only source of facts
```

Turn Source and Process Registry are separate to determine the target they own. The two cannot claim to be able to create Model by judging from another member even if they contain the same `providerId/modelId`. M 2.8 has removed the main production path from the Workspace Compatibility Source; offline cleanup subsequently deletes its Bootstrap fallback and old protocol types. The next M 4 deletes the Turn Source Provider static configuration: the time-to-turn task is changed from the Process Registry selection Builtin Model, with only the turn-scoped Request Auth and Ticket remaining.

The chip numbering is used for current planning and can be adjusted depending on the code. The update of this article was not implemented to create a new parallel architecture.

## The next phase of the border

Config, Registry, major production assembly and old fact source retirement have been completed and are continuously protected by the M 2 cleanup ban. The next phase continues on the current boundary:

- M 3 packs model selection with the Prompt atom as Submission and unifies Session, Draft, Recent and Loop to switch semantics.
- M 4 delete the general execution-scoped Provider; temporarily change the task to Registry ModelSelection, and only carry the Request Auth and Ticket of the Turn.
- M 6 continue to organize the internal structure of Account Provider identity, rights, credential refresh and request period authentication.
- M 7 implemented Provisioning Sync with Remote Settings in Remote Environment; the remote Registry always readremote its own source of fact.

The old Store Reader delete was designed with one-time Personal Config and Account Key migrationstopsupport in mind and no longer involved in any running.

The current evidence for this is [`../research/m2-registry-aggregation-and-refresh.md`](../research/m2-registry-aggregation-and-refresh.md). The implementation of autonomous decisions beyond the original plan is [`02-provider-config-and-registry-implementation-log.md`](./02-provider-config-and-registry-implementation-log.md).

## The report also highlights the importance of the

This article maintains the current state of the M 2 snippet. Autonomous decisions beyond the original plan during implementation are made in chronological order save at [`02-provider-config-and-registry-implementation-log.md`](./02-provider-config-and-registry-implementation-log.md); architecture, product and public contract issues that require human judgment save at [`02-provider-config-and-registry-human-in-the-loop.md`](./02-provider-config-and-registry-human-in-the-loop.md). Historyrecord may be subsequently decided or implemented, and current facts are set out in this article, Design and M 2 Cleanup.

```text
Questions Design Has Answered
└─ Directly designed

Implementing the details without changing the boundaries
└─ Self-determination and record

The problem of changing the target boundaries
└─ I'm going back. design Discussion
```

## Completed conditions

- The Official/Personal/Account ProviderConfigMap has only one set of Overlay logic, and the Official/Personal ModelConfigRules have only one set of parsing logic.
- Catalog, Preset, Builttin hardcode, Family resolver and old Runtime Snapshot are no longer used as additional Provider/Model fact sources.
- Host, Core Worker, Prompt CLI and TUI are implemented using the same Provider domain.
- Registry maintains current order Provider View, queryindex and Selection validation.
- Submission for a typical API Provider only carries ModelSelection, and Worker uses its own Registry create Model.
- Settings and selection Facade uses Registry, renderer does not explain the source of configuration.
- The official provider order is stable, and the personal-only provider and its model drag result are expressed in the personal config order itself.
- Registry update only affects the new Model, current Agent Loop stability.
- Release invalidation is only possible when the official/personal config source changes content revision; the personal process itself is not re-notified by the file watcher, and external editing is still effective immediately.
- The migration period compatible logic has been de-incarnated and the remaining interfaces, types and fallbacks are deleted according to [`02-provider-config-and-registry-cleanup.md`](./02-provider-config-and-registry-cleanup.md).

The M 2 is marked as complete after all of the above conditions and the retirement ban on the M 2 Cleanup have been met. M 2 has established a unified boundary between Provider/Model Config, account level accessId, Usage/Entitlement fact source, request authenticationaccount verification and Credential isolation. It does not redefine the product rights rule, do not re-design the Token refresh protocol, Use API behavior and time-to-taskstate; M 4 and M 6, and treat execution-scoped execution semantics and more complete Account Provider statemodel respectively.
