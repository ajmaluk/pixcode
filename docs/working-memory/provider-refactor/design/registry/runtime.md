# Registry running the border

Provider Registry maintains the Provider View of the Environment in a process. The caller can read the current view at any time; the new view, which has been created by the Registry release, remains unchanged after the change in the PixCode Built-in, Account Built-in or Personal Provider Config.

```text
Config / Account Sources
          |
          | change
          v
       Registry
       ├─ rebuild View
       ├─ replace indexes
       └─ notify consumers
          |
          v
The new query and Model Create with new View
Old Model Continue configuration when using create
```

## Registry View

Registry View is an ordered Provider set:

```ts
interface Provider {
  config: RegistryProviderConfig;
  models: readonly {
    modelId: ModelId;
    config: RegistryModelConfig;
  }[];
}
```

This is a Registry View that can be run, and contains only a complete and enabled model, including a model under the hidden Provider and a Built-in Model that continues to be effective when Personal is renamed. disabled and incomplete members remain in Settings Resolution; repeat members are saved in the Inventory stage by clicking on the first time, Built-in-wins is defined, and do not mix the optional Config or `status` into the Registry. The sequencing return value of the complete type must also be kept complete, and the optional field of the rare base class cannot be re-exposed to the protocol consumer.

Settings and model selection are displayed in the order of the array. The Registry also creates a lightweight queryindex:

```text
Provider[]
├─ Orderly outside View
└─ providerById
   └─ modelById
      ├─ lookup
      └─ validate selection
```

`RegistryProviderConfig` and `RegistryModelConfig` in indexreference View do not duplicate a set of new configuration facts. Registry does not include HTTP Client, Connection Pool, Dynamic Credential or Provider SDK in the state run View.

When ModelFactory creates Active Model, the entire `properties` prototype of the Effective Model Config is frozen to `Model.properties`. Core,Compact,Memory,Child Agent and Adapter read directly the `input_format` / `output_format` in it; Runtime Config,Turn and Adapter Registry do not maintain a parallel capability map. When the async boundary cannot pass Active Model, only the unchanging Properties snapshot of the same structure can be passed. The first is the [`../model/input-output-format.md`](../model/input-output-format.md).

Registry does not create Model. ModelFactory first looks up/validates Registry and then gives the full Provider/Model Config as a private input to Adapter create Active Model; public Model does not expose either Registry Config.

## Active Model in the execution steps

`ModelSelection` only expresses the Session or Submission's selection intent for which Model to create next time. It can persist, but it cannot be used to reverse a model step that has already begun to be executed. Each model step is created by ModelFactory to create an unchangeable Active Model and pass on the same Model to all the execution consumers of the step:

```text
Session / Submission ModelSelection
                 |
                 v
             ModelFactory
                 |
                 v
        immutable Active Model
          |        |        |
          v        v        v
       Context    Tools    Adapter request
```

Context Source only saves the environment facts like work directory, platform, shell, git, instructions, and not the execution models snapshot. Model description, model-related tool Projection and request Options must be generated from the Active Model at the start of the model step; Builder receives the Model directly, no longer through the `envInfo.currentModel` field; Core does not maintain the sync mechanism for replicating and refreshing Session Selection to Context.

- Normal Submission creates an Active Model at the time of admission, then uses it to initialize Context, run the SessionStart Hook and make requests.
- Off-Peak execution-scoped using its own Active Model, but not rewrite Session Selection;
- Guide creates a new Model at the next model-step boundary of legality and uses it to replace the request Context with the subsequent request;
- When Subagent inherited the parent model, Child Selection, Context and ModelFactory were derived from the parent Active Model that actually entered;
- Session Selection or Registry changes that occur during the activity steps only affect the later created Model and cannot contaminate the current steps.

The first is the [`../../steps/todo-68-active-model-context-single-source.md`](../../steps/todo-68-active-model-context-single-source.md).

## Release New View

After the PixCode Built-in,Account or Personal ProviderConfigMap changes, the Registry resumes the two-round process of Provider and Model:

```text
Old View v1
      |
Source change
      |
      v
Construct and validate View v2
      |
      v
One-time replacement View with index
      |
      v
onDidChange(revision)
```

Consumers can only see a complete view at any given time. The middle state in the build does not allow for external release. ProviderConfig, ModelConfig and Options are available when Model referencecreate is available, so the View replacement will not silently change the Agent Loop activity.

When a single Source reads, resolves or refresh failure, the Registry maintains a complete view of the success and reports the specific Source and error; it will not release the missing part of the View of the Source. Source success returns delete, disable, empty Config Map or account failure, which are new facts that are identified and should remain in normal buildconcurrency mode.

For the first time, use a layered restore instead of making all inputs an equal ready barrier:

```text
Bundled Ineffective ------------------------------> Starting Failure
Active/LKG Invalid or unwritable --------------------> I'm going to throw it away./Bypassing and using Bundled
Personal Ineffective ------------------------------> Restore backup and use empty Personal Overlay
Account First time solving failure ------------------------> account Provider access.entitled=false
Configured Default Ineffective --------------------> The first is the use of the word "preference". Registry fallback
Resolver/Registry The internal integrity of the invariant is destroyed ----> Starting Failure
```

Therefore, only when a reliable built-in baseline or code integrity cannot be established can Provider Runtime block the startup. Disposable cache, user preferences, personal overlay or dynamic account Facts that are local to fail must be downgraded and reported, and cannot be enlarged as a whole application or Agent cannot be used.

## Query and change notification

Long-term survivors use the following:

```text
Consumer start-up
    |
    +--> registry.list...() read View v1
    |
    `--> registry.onDidChange
                    |
                    v
              Re-read View v2
```

The change notice states that the old View is no longer valid. The complete data is still provided by the query interface, avoiding the event payload and queryresult forming two authority sources. Events can include revision, cause, or effect; the final particle is determined at the implementation stage based on the refresh needs of the settings page and model selection.

## Each process has its own instances

In the same Environment, the processes that require Provider capability have Registry examples:

```text
The same Environment of Provider Facts
               |
       +-------+--------+
       |                |
       v                v
 Host Registry     Worker Registry
       |                |
       v                v
 settings,modelselection       create ModelImplementation

Prompt CLI / TUI
└─ The same in its own process Registry The implementation
```

Registry objects and memory View are process-free sharing; Config, Account and Registry areas are shared. When the host selection model reads its own Registry, Submission carries only ModelSelection; the Core Worker uses its own Environment Registry to create the Model.

The assembly objects for each process are called `ProviderRuntime`. It does not add new facts or statemodels, only connects the components required by the process:

```text
ProviderRuntime
├─ ProviderConfigRuntime
│  ├─ PixCode Built-in Config Source
│  └─ Personal Config Repository
├─ injected Account Built-in Config Source
├─ ProviderRegistryService
├─ ProviderSettingsFacade
└─ ModelSelectionFacade
```

Account Built-in Config is entered by the Source Entry. While the entry of the Account Provider is not yet available, the Open Source can be used, and the normal API Provider can still run fully; the Built-in Provider that requires further account constraints is set to `access.entitled=false` by the initial fail-closed Overlay. This shortcoming only expresses current Entry, no account rights, and no return to the old Snapshot.

Fileread, atomwrite, file lock, built-in watcher and Personal revision polling are part of the Node.js running environment, not the pure domain package. They are concentrated in `@pixcode/provider-node`:

```text
@pixcode/provider
└─ Config / Resolver / Registry / Facade

@pixcode/provider-node
├─ PixCode Built-in file source
├─ Personal file repository
├─ Config runtime
└─ process registry runtime
```

Entry is responsible for locating the physical file and explicitly injecting the path; `@pixcode/provider-node` does not assume the installation directory of Desktop, Worker, CLI or TUI. The host and worker read the same environment files, registry objects and view transfers across different processes.

The remotesync of PixCode Built-in is owned by Environment Co-Owned Roots. Local Host, Remote Host, Standalone Server and Prompt CLI/TUI without Host each create a sync owner for their Environment; the normal Core Worker only reads and listens to the same `active.json` that the Host is input to, without independent request `/client/configs`:

```text
Bundled Release ──┐
Active/LKG ───────┼─> selection max revision ─> active.json ─> Host Registry
Remote Release ───┘                              └──────> Worker Registry
```

The local valid candidate is ready, remoterefresh is performed in the background. Multiple processes are implemented via `refresh-control.json`, file locks and short-term lease mergerequest alongside Active; Active and refresh control are physically isolated from PixCode controls, with endpoint success using hourly TTL, failure increasingly retracing, and endpoint changes not inheriting the old TTL. The explicit refresh can exceed TTL, but cannot exceed the valid lease. The remote only accepts `/api/v1/client/configs.data.configs.pixcodeBuiltin`, resolves the success and revision at higher levels, replaces Active with the existing Source change chain trigger Account and Registry refresh. The old response to changes in the Endpoint during the request period, as well as the response that arrived after disposal, cannot be written to a disc or released.

Registry update only affects later created models; Active Model that has already been created keeps the fact frozen while creating. Other Client Config, Consumer, Session, Queue, Continuous/Replayable and Remote Provisioning are not included in this sync chain.

There is only one App running Prompt CLI at a time, so the Registry is co-existing with the Entry. TUI can replace the App with `/new`, resume and fork; these apps all borrow the same process Registry to avoid the re-createfile observation loop every time the Session switches. Close an App does not release Registry, and TUI Entry only releases Unified when it ends.

Host exposes Facade through two independent channels: `provider-settings` is responsible for viewing and modifying Personal Config, and `model-selection` is responsible for candidate model View and Selection validation. The channel only transmits ordinary sequentiality objects; Config Class, Source and Registry instances remain in the Host process.

Selection validation covers the full general selectionsemantics: Provider and Model must exist; explicit `reasoningLevel` must belong to the Option Spec of the model; explicit `maxOutputTokens` must be a positive integer and not exceed the limit of the model declaration. validation only reporterror, not modifying or interrupting the value of the call submitted. Configured Default and Facade call for the same set of Option validation to avoid different conclusions from initializing settings pages and executing entry points.

The `ProviderRuntime` was launched as a shared ready barrier for the two Facades. The host can register the RPC channel first and asynchronize to runtime, but `getView`, preview, write and Selection validation must wait for the first Config / Account Source resolution to be completed. Multiple concurrency calls share the same Registry boot link, and Renderer retry has not yet booted the internal initialization state.

The combinations of the host first create Config Runtime, then use its Config Service to create Account Provider Service, and finally install Config Service and Account Source into the Registry. `ProviderRuntime` accepts already created Config Runtime, and does not build a second internal hide. Account Source only constitutes the static boundary of the account provider with PixCode Built-in Provider Config, and is constrained by account facts; it does not read or absorb Personal Provider Config, and Personal is always covered after the account.

```text
ProviderConfigRuntime
└─ ProviderConfigService ─────┬──────────────> ProviderRegistry
                              │                         ^
                              v                         │
                 AccountProviderService                │
                 └─ Account Built-in ProviderConfigMap ─┘
```

The client has established independent agents for both channels, and `IServiceAccessor` shares the latter's declaration as a necessary capability. Local Host,Remote Workspace Service Collection and Web home-only combination roots must provide explicit implementation; Web home-only uses empty View services to express the current without attached Environment layer, and does not use `undefined` as a capability consultation. The cross-version remote should use explicit protocolcapability if it is necessary to judge the capability.

The history implementation was pushed to the full Registry Snapshot by Host to Worker and then by Worker to maintain the Workspace Catalog. M 2 has officially withdrawn the fact link between Entry and Harness and has forced the installation of the Process Registry. The old subscription and cross-process refresh are saved in [`../../research/m2-registry-aggregation-and-refresh.md`](../../research/m2-registry-aggregation-and-refresh.md).

Account Built-in Provider Config uses independent process-level sync boundaries. Host and Worker each own Registry; Host only passes the Account Built-in Config Source that forms the accountstate to Worker, not the entire Registry View:

```text
Host Account Built-in Provider Source
        |
        | revision + ProviderConfigMap JSON
        v
provider/updateAccountConfig
        |
        v
Worker Account Built-in Provider Source
        |
        v
Worker Registry
```

This protocol only connects the host and the worker in the same environment. Desktop Local Host and desktop-attached Remote Host are two environments, and cannot share Account Built-in Config via this protocol. Remote Host must generate Account Built-in Provider Config from its own Config, Credential and Account Source, and then sync it to the Remote Worker that manages it.

```text
Desktop Environment                  Remote Environment
Local Host -> Local Worker           Remote Host -> Remote Worker
     account config                       account config

Two of them. Environment between Provisioning Sync
└─ Just write. Remote Config / Credential Store
   Not directly called provider/updateAccountConfig
```

The above chart only defines the boundaries of ownership of Environment. Remote Provisioning, Remote Settings Operations, Login and Configurationsync are independent product capabilities that are not implemented by Provider Refactor or M 4.

The Provider Config in the message is a normal sequentiality object that is defined by the same Schema validation analysis as `@pixcode/provider` after reaching Worker. Account Source only accepts `builtinModelIds` and only allows `account` Access to cover `entitled`; the top layer of the Provider `enabled`, Access Identity, API Key, Secret and request period authenticationmaterials cannot enter the Registry through this entry point. The same revision does not repeat release, the new process must first have current Account Built-in Config before the start of the model.

The dynamic credential for Off-Peak Provider is injected only in Model request attempt and is not part of Account Built-in Config sync. In the absence of Request Auth, the Model returns a clear lack of credentialerror before a network request is issued; the Registry does not save temporary Secret for it.

`AccountProviderService` is also the account source of the Registry in the Host. It reads the PixCode Built-in Provider Config of Config Service current, and resolves the account, plan and team connection to Account Built-in Provider Config. Account's responsibility is to further restrict the account-related Provider in the Built-in and not to participate in Personal Overlay. The remoterequest is done with an injected Account Resolver, and the Service in `@pixcode/provider` itself is not dependent on the network, file system or OAuth implementation.

Account Source records `basedOnPixCodeBuiltinRevision` for each release. Registry receives a Built-in change, continuing to keep a complete Registry before the corresponding Account refresh is completed, and cannot release a combination of the new Built-in and the old Account; even if the Overlay content remains unchanged, the source revision changes must form a new Account Snapshot. Personal change does not trigger this wait.

```text
PixCode Built-in Provider Config
          |
          | Account Resolver Account restrictions
          v
Account Built-in ProviderConfigMap
```

The first `read()` is the first attempt to solve an account fact; subsequent Config changes or accountvent call `refresh()`. After refreshsuccess, the atom replaces the Account Snapshot and notifies the Registry. The refresh-failure keeps a success snapshot and reports an error; the first refresh-failure snapshot, based on the same PixCode Built-in revision release, reveals the fail-closed account overlay of `access.entitled=false`, enabling the normal API Provider and Personal Provider to continue to boot. The downgrade does not falsify the account availability, model members or Access, and subsequent refreshsuccess replaces the atomic ones.

## Source refresh boundaries

The Registry receives only the uniform signal that the Source has changed:

```text
settingssave ───────────────┐
Changes in external configuration ────────────┤
PixCode Built-in Config update ┼─> Source invalidate ─> Registry rebuild
Account Built-in Config update ─┘
```

Account Connection Resolver on the Services side is responsible for translating existing product states into domain-level Connection Results. It reads the current account domain, the connection patterns of each Provider Family, the selected Individual/Team connection, the current account identity and the privilege queryresult; the complete output of the Provider result set when successful, which provides the Provider with a set of available states and options models. The original Settings selectionstate does not enter the Provider Config; the `entitled` of the account Provider is still independently analyzed by the account product when the non-current account domain is accessed; the entire round of the failure is analyzed when the network or remote service fails, and the Account Provider Service keeps the previous version of the success Snapshot intact, without releasing any part of the result.

```text
Account Settings + Credential Port + Plan API
                    |
                    v
      Account Connection Resolver
                    |
                    | status + models?
                    v
        AccountProviderService
                    |
                    v
        Account Built-in ProviderConfigMap
```

Individual,Team,Start is a separate Built-in Provider of fixed type, and is expressly expressed by Built-in Access as `mode` and `family` respectively. Resolver only projects `access.entitled` and Start account model members; account identity, Team scope, Token, Runtime Key and Header remain in Account Connection/Request Auth. The model member is provided along the current Built-in Config by the domain analyzer when there is no exclusive remote result; the authorized model set should be provided alongside the Connection Result when it can be obtained from the privilege interface.

The production combination root of local Host directly creates `AccountProviderService`. Config changes are made by Service itself subscription; accountconnectionsettings and account fact are made by narroweventtrigger using the same `refresh()` link:

```text
ObservableSettingService.onDidUpdate
└─ providerFamilyDomain / providerFamilyConnectionSelections / endpoint origin
                                                        │
ModelProviderServiceRuntime.onDidInvalidateAccountFacts │
└─ Login pre-set, planentry pointCoding Plan Key Changes in availability ─────┤
                                                        v
                                      AccountProviderService.refresh()
```

The normal Provider save, delete and runtime header update will not trigger account refresh. The old `onDidChangeProviderRegistry` no longer carries local account invalidation; refresh content is always recalculated by Connection Resolver based on Config, account settings, credential ports and privilege interfaces.

`desktop-attached-remote`'s history Snapshot compatible links have been deferred to the birth path. The output entry must be installed with the Process Registry; the missing Registry is a combination root error and no longer fallback restore when running through the old protocol type. The Provider data ownership of Remote Environment is always in the remote itself.

File watcher, Personal revision polling, mtime, remote plan, interface, cache and currency are all implementations of the Source or configuration service. Registry calls are not aware of these mechanisms.

Current implementation has been actively notified. Source file observation and revision are re-evaluated: settingswrite awaits Repository completion, then Registry `refresh()` as a submitbarrier; Other process changes in Personal Repository are automatically performed by low frequency async revision polling, with the same revision not repeating release View. Connectiontest is looking for the Provider/Model's pre-apparent refreshcurrent Worker Registry, so don't wait for the next round of inquiries, nor create Model from the Host Snapshot sidewalk. The usual query caller is not responsible for manual check mtime.
