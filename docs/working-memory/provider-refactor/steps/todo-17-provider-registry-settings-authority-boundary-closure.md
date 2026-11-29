# 17 Provider Registry and Settings Authority border closure

> State: Finished
>
> History: The Host/Repository authority and detail save boundaries established by Todo are still valid; Provider/Model create,delete,source,enable,repeat member interactions with sequencing have been re-judged by [`Todo 21`](./todo-21-pixcode-builtin-config-ownership-and-model-activation-order.md).
>
> The date of the event is 2026-08-25
>
> Source: new Provider to achieve clean review and subsequent completed artificial judgments
>
> The following is the list of the most commonly used functions: [`03`](./todo-03-provider-model-ownership-and-property-totality.md), [`12`](./todo-12-model-selection-validation-boundary-cutover.md), [`13`](./todo-13-target-host-model-selection-authority.md), [`14`](./todo-14-post-refactor-mechanical-zero.md), [`16`](./todo-16-unplanned-model-abstraction-residue-cleanup.md)
>
> The following are the designations: [`configuration.md`](../design/registry/configuration.md), [`settings.md`](../design/registry/settings.md), [`registry.md`](../design/registry/registry.md), [`model-membership-and-enablement.md`](../design/registry/model-membership-and-enablement.md), [`model-creation.md`](../design/registry/model-creation.md)

## 0. Tasktarget

This Todo is not a new Provider product capability, but rather a re-compliance of the already implemented code with the existing design, the deleteenew code, the re-computing, the complete rewrite, the manual field copying and the pre-executing judgments.

The only configuration chain of authority that is complete is:

```text
Provider Config path
====================

PixCode Built-in Provider ConfigThe online configuration
                    +
Account Built-in Provider ConfigJust a little bit. Built-in)
                    |
                    v
Effective Built-in Provider Config
                    +
Personal Provider Config
                    |
                    v
Effective Provider Config


Model Config path
=================

PixCode Built-in Model Config Rules
                    |
                    | The current Effective Provider In the middle providerId/modelId/api.type The analysis
                    v
Effective Built-in Model Config
                    +
Personal Model Config RulesBacking up array
                    |
                    v
Effective Model Config
```

The two-way result is entered into the Registry after a complete check:

```text
Effective Provider / Model Config
                 |
                 v
       Registry Full type of createentry point
            /             \
           /               \
    It's not perfect.issues       FullRegistry Value
           |                   |
           v                   v
       Settings The exhibition       ModelFactory / Implementation
```

Settings read Resolver is a good level, only edit Personal; Registry only consumes the full result; when a `ModelSelection` is actually executed, the target ModelFactory makes the final judgment.

## 1. What exactly is not to be done?

- Remote Settings CRUD, Remote Provisioning, Remote Login, Configurationsync with Remote E 2 E are not designed or implemented.
- The Todo does not change the service routing of existing Workspace/Environment; it only organizes a Provider Service that is already installed.
- The system does not implement the Todo 11 process combination root reconstruction, nor does it address lifecycle problems outside of Todo 11 A.
- It does not change the M 4, Access product semantics, account plan analysis, Reasoning Mapping, model selection persistence or taskqueue.
- It does not add legacy importer, one-time migration or compatible window. This branch is not yet online and the old error internal format is deleted directly.
- Do not allow the Provider Config Service to scan or rewrite Session, Composer, Workspace Recent, Automation or History Turn.
- Not to create a temporary Registry, temporary Provider Config or a second set of Overlay/Integrity algorithms for Settings.

## 2. Fixed design

### 2.1 Resolver is the only calculator with three-layer results.

Resolver must produce the result required by both settings and Registry:

```text
Config Sources
      |
      v
Resolver
├─ Effective Built-in Provider Config
├─ Effective Provider Config
├─ Effective Built-in Model Config
├─ Effective Model Config
├─ Conflicts, membersenabled,visibility With integrity issues
└─ You can get in Registry The whole Provider/Model
      |
      +-----------------------+
      |                       |
      v                       v
Settings Facade          Registry Builder
Only organized and sequentially            Only release complete executable
```

Settings Facade does not re-execut the Overlay. Registry cannot reverse-generate Settings data as Registry has discarded disabled, incomplete, repeat members and suspended Personal conflicts.

Built-in Model Rules must work for the final `Effective Provider Config`. Therefore, the Personal Model of the Personal Provider and the user's new Personal Model will be configured to the Built-in Rule and then to the Built-in default model configuration.

`Effective Built-in Model Config` is just a default Built-in Rules for current model and does not replace the online configuration fact source of `PixCode Built-in Model Config Rules`.

### 2.2 Settings View Returns to the level, renderer only edit Personal

Provider settings returned:

```ts
interface ProviderSettingsProvider {
  readonly effectiveBuiltinConfig?: ProviderConfigObject;
  readonly personalConfig?: ProviderConfigObject;
  readonly effectiveConfig: ProviderConfigObject;
}
```

Personal-only Provider does not have `effectiveBuiltinConfig`. `effectiveConfig` is a service-end authority preview that is used only to display inheritance values, endstates and problems, and is not copied into Personal Draft.

Model settings returned:

```ts
interface ProviderSettingsModel {
  readonly effectiveBuiltinConfig: ModelConfigObject;
  readonly personalExactConfig?: ModelConfigObject;
  readonly effectiveConfig: ModelConfigObject;
}
```

This must be called `personalExactConfig`. Personal Model Config Rules also allow for batch matching rules; single modelsettings pages edit only the exact Rule of the `providerId/modelId`, and cannot disguise the results of all Personal Rules as a configurable edit.

Restore the default value of a field:

```text
delete personalExactConfig The leaves correspond to the leaves
              |
              v
Exactly Rule I'm not sure what to do. Rule
              |
              v
Resolver Restored operation Built-in + All of them. Personal Rules
              |
              v
Back to the New effectiveConfig
```

The value that appears after restore may come from another batch of Personal Rule, which does not guarantee a direct return to the Built-in value.

### 2.3 Provider and Model separate save

The current display collection of the settings page can never serve as a full snapshot of the Personal Repository. Formal write is performed according to the configuration unit that the user is currently operating:

| User operation                                                   | Fields write                                                                     |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Modify the Provider API, Access, Endpoint, Provider enabled      | `savePersonalProvider(providerId, config)`                                       |
| Modify the Model enabled, Properties, Options, Reasoning Mapping | `savePersonalModelConfig(providerId, modelId, config)`                           |
| restore a Model field                                            | Saveelete the exact after the leaf Config;Config for free time delete exact Rule |
| new Personal Model                                               | Atom adds to `provider.modelIds` and save the initial Model Config               |
| delete Personal Model                                            | Atom delete `modelIds` members and their possessions                             |
| Renamed Personal Model                                           | Atomic Mobility `modelIds` Members and their Owners                              |
| Adjusting the Personal Model order                               | The only thing that I can do is to re-order the `provider.modelIds`.             |

The Model enabled button on the Provider page still writes Model Config; the control appears on which page, without changing the configuration property.

You must delete from the normal savepath:

```ts
savePersonalProvider(providerId, providerConfig, allVisibleExactModels);
replaceExactForProvider(providerId, visibleEntries);
```

delete Personal-only Provider can delete its exact Rules in bulk, but the interface must express deletesemantics, such as `deleteExactRulesForProvider(providerId)`, and cannot continue to retain the general save error-prone whole-pack replacement loop operation.

### 2.4 Maintains user order for the same provider's write

The Renderer can continue to use the local Draft, but the same Provider's async write operation must be submitted in the order in which it occurs. The same can be said for the other providers.

```text
The same Provider The operation
Modified Field -> Modified model -> Renamed -> test
    |          |          |         |
    +----------+----------+---------+
                       |
                       v
                 The next step is to execute the next step.
```

The minimum behaviour requirements are:

- The delay response of earlier save cannot cover the newer localinput or display as the latest success.
- rename waiting for the old ID to be saved and then switch to the new ID used in the next operation; the old ID will no longer accept write.
- delete is the termination of the operation; after deleting, save cannot recreate the Provider.
- The connectivity test is a wait-and-save operation for the relevant Provider and Model, followed by the configuration after the test save.
- Switching settings nodes can retain localdraft or continue to complete submittedsave, but cannot allow the response of the old node to cover the new node.
- When external refresh arrives, the editfield can follow the new View; the field being edited maintains localinput.
- After savesuccess, the new View confirm returned; savefailure retains user input and errorstate.

This is just a write sequence within the UI/Service, not a newpersistence revision, CAS, transaction protocol or new domain object.

### 2.5 Registry Full type with the only validated createentry point

`RegistryProviderConfig` and `RegistryModelConfig` express Effective Config as complete, not as another set of configurations.

Current nude asert:

```ts
config as RegistryProviderConfig;
config as RegistryModelConfig;
config.toJSON() as RegistryModelConfigObject;
```

The only time to enter the createentry point is when the gate is closed. The API can take `from()`, `parse()` or equivalent formats, but it must express the result as:

```ts
type RegistryConfigResult<T> =
  | { readonly ok: true; readonly config: T }
  | { readonly ok: false; readonly issues: readonly ConfigValidationIssue[] };
```

The following restrictions:

- createentry point returns to check Registry required field; the only necessary internal type proof that cannot be leaked to the caller.
- Resolver uses this result to generate both Settings issues and Registry values.
- Completeness only answers whether the field is complete; enabled, visibility, member conflict and whether registration is still judged by Resolver.
- The complete type of sequential export returns to the complete static structure without re-exposing the optional field.
- Registry: `requireComplete...` is no longer called, `unknown` is no longer read, and the default value for mandatory capability is no longer added.
- delete other `as RegistryProviderConfig`, `as RegistryModelConfig` and synonym assert in the production code.

### 2.6 Is a small-particle save and then uses Visibility projection.

`visibility` only affects user entry points, not the accurate execution of internal registries:

```text
Full Registry
├─ hidden Provider / Model It's still possible to create precisely from within.
├─ Settings View Filtering is normal hidden The following:
└─ Model Selection Filtering hidden The following:
```

You must delete the entire package Model Rules and write it back, and hide the Settings item, otherwise the invisible configuration will be deleted by the UI save.

When built-in conflicts with Personal Model ID, Settings still have to return to the minimum diagnosis required to resolve Personal conflicts; ordinary hidden items are not re-entering settings or model selection lists. `builtinModelIds`, `modelIds`, Built-in-wins, Model enabled and visibility design remain unchanged.

### 2.7 Provider rename is purely identity mobile

`renamePersonalProvider(oldId, newId)` only does:

```text
Personal ProviderConfigMap key
oldId -> newId
       +
belongs to Provider The exact Model Rules
oldId/* -> newId/*
```

The Provider Config objects are preserved as they were, including `label`, `visibility`, `enabled`, `access`, `api`, `builtinModelIds` and `modelIds`. delete `withoutProviderLabel()` and all synonym logic for reconstructing Config by manually adding fields.

Current navigation node follows the new ID, ensuring user continuity stays on the same edit object. Provider Config Service does not change the composer, session selection, workspace recent, automation or history turn; the old reference is still valid, continue the selection validation process when the actual submittask, build model is processed.

This branch is not yet online, so rename does not take on the history format cleanup, does not add importer or migration.

### 2.8 Connectivity only tests one official Model

The test link is:

```text
The user clicktest
      |
      v
Waiting for the current Provider/Model The Save operation
      |
      v
submit providerId + modelId
      |
      v
target Agent Using current Registry of ModelFactory Create exactly Model
      |
      +--> Createfailure: return the error
      |
      `--> Createsuccess: officially Adapter The smallest real request
```

The UI can control the `executable` buttonstate using the current Settings View, but the Renderer and Host Service no longer have access to the settingslist simulation via the default Provider selectable + Model. Selection that bypasses the UI, concurrency failures or counterfeits are rejected by the target ModelFactory.

Test does not match Endpoint, Header, Reasoning parameters or request bodies, does not create independent Probe Adapter; API Key, Request Auth, accountaccess and Adapter code continue to run the formal Model request chain.

The settings return value is changed to single-result:

```ts
type ModelConnectivityResult =
  | { readonly success: true }
  | {
      readonly success: false;
      readonly error: {
        readonly kind: "auth" | "model_not_found" | "rate_limit" | "network" | "server" | "unknown";
        readonly message: string;
        readonly httpStatus?: number;
      };
    };
```

delete single elements `results[]`, `EndpointConnectivityResult`, `endpointType` to infer and aggregate UI. The test does not change the Composer Draft, Session Selection, Workspace Recent or Active Model.

### 2.9 Delete Preview API that is not in production

referencecheckresult:

- `previewPersonalProvider()` only has Service relay and test, no UI calls produced, and delete.
- `previewPersonalModelConfig()` only has Service relay and test, no UI calls produced, and delete.
- `previewModelConfig(providerId, modelId, apiType)` is used by the new Personal Model page to resolve Built-in/Personal Rules default values, and is retained.

The authority preview unification after save comes from Settings View; no longer retains a set of unsaved Personal Overlay full-page service-side simulation interfaces.

## 3. Current achieving deviation

| The distance           | Current implementation                                                              | target                                                            |
| ---------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Registry integrity     | Resolver validation after nude `as Registry...`                                     | Only validationcreateentry point returns the full type or issues  |
| Settings Levels        | The main return is Personal + Effective.                                            | Resolver/Facade Returns Effective Built-in + Personal + Effective |
| Model settings named   | The single-model precision rule, also known as `personalConfig`, is a model of the. | It's called `personalExactConfig`.                                |
| Provider save          | The entire page is a Model Config.                                                  | Save only Provider Config                                         |
| Model save             | Model Small Page finally turned back to Provider                                    | Save this article directly to the exact Model Config              |
| Save the time sequence | Multiple asyncrequest may be done by mistake                                        | The same provider writes in user-order                            |
| Visibility             | The whole package save is still dependent on the UI current set                     | Save the particles and filter them safely                         |
| Provider rename        | `withoutProviderLabel()` Rebuild the object and leak `visibility`                   | Config and Precise Rules                                          |
| Connectivity gate      | Repeat the judging between the UI and the Host with the Settings list               | The final judgment is given by the target ModelFactory            |
| Connectivity result    | The endpoint array                                                                  | The single success/faileresult                                    |
| Preview                | Two simulated interfaces without production calls                                   | delete, save only the rule resolution of the new Model            |

## 4. Impact Brief

### 4.1 Features and scope

| field                | Content                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent     | delete Provider Settings to Registry in the main chain                                                                                                                     |
| Capability           | Provider Config, Model Config, Settings, Registry, Connectivity                                                                                                            |
| Change layer         | option-source, validation, commit-effect, persistence                                                                                                                      |
| Operating mode       | planning                                                                                                                                                                   |
| Key code entry point | `ProviderConfigResolver`, `ProviderSettingsFacade`, `ProviderConfigService`, `ModelProviderSection`, `InlineEditableProviderCard`,Connectivity Service,target ModelFactory |
| Out of scope         | Remote Settings/Provisioning M 4 Todo 11 Access/Reasoning Product semantics Task and model selection lifecycle                                                             |

### 4.2 UI Surface Matrix

| User scenes                | UI entry point             | Exhibition and Draft                           | default/inheritance             | validation                                                             | submit                       | The fall of authority              | It must be isolated.      |
| -------------------------- | -------------------------- | ---------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------- | ---------------------------- | ---------------------------------- | ------------------------- |
| edit Provider              | Provider details           | Personal Provider Draft; three-tiered View     | Effective Built-in + Effective  | Config issues                                                          | `savePersonalProvider`       | Personal Provider Repository       | Model Rules, Selection    |
| The Model                  | Provider modellist         | Single model accurate Draft; showing Effective | Built-in Rules + Personal Rules | Model issues                                                           | `savePersonalModelConfig`    | Personal Model Rules               | Other Model Rules         |
| edit Model                 | Model small page           | Single model accurate draft                    | Built-in Rules + Personal Rules | Model issues                                                           | Upsert/delete the exact rule | Personal Model Rules               | Provider Other Field      |
| New/ renamed/ delete Model | Modelist and small page    | Personal Members Operations                    | Current member group            | ID/Conflict                                                            | Atomic field operations      | `modelIds` + owned exact Rule      | Built-in members          |
| Renamed Provider           | Provider name edit         | current providerId Draft                       | current ID                      | Not empty/ renamed                                                     | Atomic renaming              | Provider Map + owned exact Rules   | Session/Recent/Automation |
| test Model                 | Model to go to test button | The long-term independence of the draft        | Save the configuration          | The user interface is displayed at gate; ModelFactory final validation | `testModelConnectivity`      | No new persistence; formal request | All Selection states      |

Desktop, Web and Mobile use the same UI/Service agreement. Todo does not have a new remote configurationedit behavior, nor does it accept existing remote routes as targets.

### 4.3 Sharing and Difference

| The focus   | Sharing Facts                                                    | The difference                                                                           |
| ----------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Overlay     | All of this is calculated by Resolver.                           | Settings save the failure candidate; Registry only retains the complete executable items |
| Draft       | They are all expressing personal intentions.                     | Provider Draft, single Model Draft, member atomic operation submitted separately         |
| Visibility  | From Provider/Model Config                                       | Internal Registry kept hidden; user entry point filtered                                 |
| Execution   | The first is the Registry/ModelFactory.                          | Connectivity sends a fixed minimum testrequest                                           |
| Persistence | Personal Repository is the only user configuration landing point | Connectivity does not save execute state or test specific configuration                  |

### 4.4 Relationship, Owner and Evidence

| Rank           | From                          | Relationships   | To                            | Why do we have to look?                           | Current evidence                                          |
| -------------- | ----------------------------- | --------------- | ----------------------------- | ------------------------------------------------- | --------------------------------------------------------- |
| must-inspect   | Built-in + Account Built-in   | overlay         | Effective Built-in            | Settings Requires the real only read the baseline | `packages/provider/src/resolver.ts`                       |
| must-inspect   | Effective Built-in + Personal | overlay/resolve | Effective Config              | UI can't copy the algorithm                       | `packages/provider/src/facades.ts`                        |
| must-inspect   | Effective Config              | completeness    | Registry Config               | delete nude type assert                           | `packages/provider/src/resolver.ts`                       |
| must-inspect   | Provider/Model Draft          | commit          | Personal Repository           | Delete the entire package Rule                    | `providerPersonalSave.ts`, `config-service.ts`            |
| must-inspect   | Model small page              | commit          | exact Model Rule              | Currentterror is back to Provider save            | `InlineEditableProviderCard.tsx`                          |
| must-inspect   | Connectivity Selection        | validate        | Target ModelFactory           | delete Host Repeat Judgment                       | `providerFacadeServices.ts`, `workspace-model-runtime.ts` |
| should-inspect | Visibility                    | filter          | Settings/Selection            | Unseen data cannot be erased                      | `facades.ts`, model selection projection                  |
| invariant-only | Config refresh                | must-not-mutate | Active Model has been created | The update only affected the later model created  | Registry runtime design                                   |
| invariant-only | Settings/Connectivity         | must-not-mutate | Model Selection state         | test and edit do not change model                 | Settings design                                           |

The state attribution is fixed to: the renderer has only input that has not been submitted; the personal repository has user configuration; the resolver has three layers of computation and diagnosis; the registry has a current executable index; the modelfactory has the final buildresult of a specific selection.

### 4.5 Feature Graph and Unresolved Problems

Feature Graph has been declared Built-in -> Account Built-in -> Personal, complete type boundaries, visibility filters and semantics such as ModelFactory final validation. This Todo only corrects the deviation implementation, not the newsemanticsnode. The current Feature Graph is being modified by other works, and Todo does not cover it.

The unresolved issues that will change the scope: No. The entire border has been manually confirmed.

## 5. Implemented in order

Each piece is written as a failure test and then modified to implement. Don't put all the changes into one submission.

### Slice A: First, revising the long-term Spec and test contracts

1. update `configuration.md`, `registry.md`, `settings.md`, `runtime.md` and `model-membership-and-enablement.md`, write this Todo has confirmed the boundaries.
2. Delete Remote Settings in the design, which are part of the task, rename, rewrite current Model Selection, legacy importer, take on cleanup, and settings that use the full package of Provider+Model Draft to express errors.
3. For each subsequent piece, the corresponding failure test is completed; if the existing test establishes an error, it is converted to the target contract.

### Slice B: Registry Full type with Resolver output

1. For the Provider/Model complete create, recurring missing field issues and complete sequencing supplement test.
2. The only validationcreateentry point for achieving a Registry full type.
3. Resolver uses the same result to generate issues or Registry value, delete the full assert type.
4. Resolver explicitly retains the Effective Built-in Provider/Model Config.
5. Verify Personal-only Provider/Model is still compatible with Built-in Model Rules.
6. Registry downstream delete optional/ `unknown` capability adaptation and repeat completeness check.

### Slice C: Settings Three-level View

1. Provider View returns `effectiveBuiltinConfig`, `personalConfig`, `effectiveConfig` and the following is the list of the most commonly used providers.
2. Model View returns `effectiveBuiltinConfig`, `personalExactConfig`, `effectiveConfig` and the following is the list of the models that are included in the Model View.
3. Restore the exact leaf after being recalculated by Resolver, without Effective pushing Personal.
4. Renderer only copies Personal or Personal Exact to Draft; delete while modifying Effective and Personal's dual-write helper.
5. Keep the batch Personal Rules to the impact of the final Effective and cover the result after exact restore.

### Slice D: Separate Provider from Model save

1. `savePersonalProvider()` delete `exactModels` parameters and only update Provider Config.
2. Model smallpage and the Provider list enabled Model operation to change to `savePersonalModelConfig()`.
3. When restore Model field, only delete the exact page in Config; empty Config will delete Rule.
4. Create a member for the new Personal Model + initial precise Rule atomic operation; delete, rename and sort continuous with specified field operations.
5. delete normal path `replaceExactForProvider()`; the batch cleanup required by the delete provider is converted to private deletesemantics.
6. delete `persistModelProvider()` All models and related complete package forms are watered down.

### Slice E:save sequence and Visibility

1. The Operations of the Provider/Model/Member of the same Provider are performed in user order, with no blocking between the different Providers.
2. Save after coverage, rename after save, delete after save, test wait for save, switch page and delay response.
3. External View update only updates the editfield, not covering the Draft in the input.
4. After finite particle saving, the Settings/Selection filtered the ordinary hidden Provider/Model.
5. Keep hidden Built-in and Personal renaming for the minimal diagnosis of Personal conflict.

### Slice F：Provider rename

1. The first add-on contains the `visibility`, `label`, Access, API and member field reservation tests.
2. delete `withoutProviderLabel()`.
3. Rename the original Provider Config and owned exact Model Rules, and keep it in order.
4. Settings page navigation follows the new ID; no Selection, Recent, Automation or History data is changed.
5. delete import/migration plans and tests related to renaming.

### Slice G: Connectivity

1. The test operation waits for the Provider/Model save that has been submitted, and no longer the entire package save the entire Model Config.
2. delete UI helper and Host Service based on the Settings list for repeat Registry access judgments.
3. The execution chain uses the existing Workspace to assign the exact `ModelSelection` to the target Agent; no new remote configuration capability.
4. The target agent is used to validate the current Registry/ModelFactory and is formally requested by the Model/Adapter.
5. Settings result is converted to a single success/failure combined type, deleting `results[]`, `endpointType` and UI aggregation.
6. Verifytest does not modify the Composer, Session, Recent, Active Model or Registry configuration.

### Slice H: Delete without new interfaces and water

1. delete `previewPersonalProvider()`, `previewPersonalModelConfig()` and relay, type and exclusive test.
2. The `previewModelConfig()` is used to maintain the new Model page.
3. `pnpm dep:refs` with precise text search replicates the old preview, whole package save, bare full type assert, `withoutProviderLabel()` and endpoint connectivity types no longer have production reference.
4. Update log; Feature Graph only when the actual symbol/code seed changes.

## 6. Accepted case

| Case ID | Setup                                                                      | Action                                                | Assertions                                                                                          | The evidence layer        |
| ------- | -------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------- |
| PRS-01  | The full Effective Provider/Model                                          | create Registry Config                                | Return to the complete static type; complete sequencing                                             | Provider unit + typecheck |
| PRS-02  | Lack of Endpoint or Model format leaves                                    | create Registry Config                                | Returns accurate issues; not entering the Registry                                                  | Provider unit             |
| PRS-03  | Built-in + Account Built-in + Personal with Provider                       | Get Settings View                                     | The first is the Effective Built-in, the rare Personal, the final Effective.                        | Resolver/Facade unit      |
| PRS-04  | Personal-only Provider/Model matching Built-in Rule                        | Get Settings View                                     | Provider without Built-in layer; Model with Built-in Rule default                                   | Resolver/Facade unit      |
| PRS-05  | Provider has the exact rules for model A, B                                | Save only A                                           | The matching conditions, content and order semantics of B remain unchanged                          | Config Service unit       |
| PRS-06  | Personal exact rule not shown in current UI                                | edit Provider field                                   | Not seen by the rule                                                                                | Service + UI unit         |
| PRS-07  | Commonly known as hidden Provider/Model                                    | Get Settings/Selection; create the internal precision | User entry point not shown; internal create still succeeds                                          | Facade + Registry unit    |
| PRS-08  | hidden Built-in conflicts with Personal and ID                             | Get settings                                          | Only return a conflict-solving diagnosis; built-in is still enforceable                             | Resolver/Facade unit      |
| PRS-09  | Personal Provider with all the field options                               | Renamed Provider                                      | Config Full field and keep order; owned exact Rules migration                                       | Config Service unit       |
| PRS-10  | The same provider, quick continuous edit                                   | Submit two operations in succession                   | The final state is in user order; the old response does not cover the new input                     | UI/Service unit           |
| PRS-11  | disabled/incomplete Model                                                  | UI click or bypass UI call test                       | UI is deactivated; bypassed by target ModelFactory rejected                                         | UI + Agent unit           |
| PRS-12  | After save, you can run Model                                              | testconnection                                        | Formal Model/Adapter Complete the request; return single result; Selection state unchanged          | Service/Core integration  |
| PRS-13  | Save the model, before request, and the Registry update disables the model | testconnection                                        | Target ModelFactory rejected by current Registry, mistrusted by Host                                | Agent integration         |
| PRS-15  | Personal Rule + single model accurate Rule                                 | Restore the exact leaves                              | The final value is recalculated according to all Rules, and may return to the batch Personal value. | Resolver/Facade unit      |
| PRS-16  | The user is editing, external view update                                  | Receiving a new View                                  | dirty field saved; not editedfieldupdate                                                            | UI unit                   |
| PRS-17  | Save is not over yet                                                       | Renamed Provider                                      | The old ID is saved, then the migration identity is completed; the old ID is not reconstructed.     | UI/Service unit           |
| PRS-18  | Save is not over yet                                                       | delete Provider                                       | Save cannot reset the Provider after delete                                                         | UI/Service unit           |
| PRS-19  | Provider/Model to save                                                     | clicktest                                             | Wait for the latest official model after the test save                                              | UI/Service integration    |
| PRS-20  | New Model input matches existing rules                                     | request `previewModelConfig`                          | Returns the default value of the rule; does not produce persistence                                 | Facade/UI unit            |

PRS-05 compares the identity, order, matching conditions and configuration content of the Rule after analysis, without requiring the configuration file to be compressed.

## 7. Pruning and invariant

| Decision | Scope of pruning                                                                               | Why?                                                                | Verify for the                                                                 |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| PD-01    | All of the Provider API/Access Cartons                                                         | Todo does not change the semantics of Access or Adapter products    | API Key and Existingaccount/Request Auth each retain regression                |
| PD-02    | conversation phase, queue, goal                                                                | Settings does not have a task state                                 | Connectivity assert Selection/Active Model Unchanged                           |
| PD-03    | Remote Settings/Provisioning/login/sync                                                        | The Capability of Independent Products                              | Not adding PRS or Remote E 2 E                                                 |
| PD-04    | legacy importer/migration                                                                      | Branch not yet online and not retaining the error format compatible | The current update fixture/schema is                                           |
| PD-05    | The following is a list of all the different types of software available for the user: 11 4 13 | Not in the new watershed                                            | The only way to do this is to replicate the formal borders that already exist. |

It must be maintained:

- The order of the Provider Overlay is PixCode Built-in -> Account Built-in -> Personal.
- Account Built-in is limited to PixCode Built-in Provider; Personal is always last covered.
- Model Rules is PixCode Built-in Rules + Personal Rules, and acts as an Effective Provider.
- Personal Config and Personal exact Rule are always rare and cannot be reversed from Effective.
- The ownership, conflict, order and enabled design of `builtinModelIds` and `modelIds` remain unchanged.
- The configuration update only affects the Model created after; the Active Model created has not been hot-modified.
- hidden is product visibility, not authentication, security boundaries or enforcement capability exemptions.
- Connectivity does not change any user model selection, nor does it save the dedicated Runtime state.
- Settings UI does not directly call Repository, nor does it automatically parse Config Rules.

## 8. Verify and complete the definition

### 8.1 Test order

1. Each piece is then tested by the Provider/Services/UI/Agent and then modified to the production code.
2. The Provider unit covers overlay, full type, sequencing, conflict, visibility, renaming and precise rule mutation.
3. Services unit covers three layers of View, save sequences and Connectivity error projection.
4. UI unit/component covers Provider/Model separation save, Model smallpage, enabled, restore, dirty draft and test button.
5. Agent/Core integration covers ModelFactory final validation and official Adapter request.
6. The replication already has Provider Settings E 2 E covering the user's main path; not the Remote Settings newcase.
7. Finally, the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and the affected test are performed.

### 8.2 Completed conditions

1. Resolver is the only calculator that has Effective Built-in, Personal, Effective and Diagnostic.
2. Settings View returns the three-tiered fact that the renderer only edits Personal/Personal Exact.
3. The full Registry type is only accessible through the only validationentry point; there is no downstream `require`, `unknown` or naked full type assert.
4. Provider is completely separate from Model save; no ordinary operation will replace the other Model Rules.
5. Async operations of the same Provider are kept in user order, rename/delete/test and delayed response behavior are tested.
6. Visibility Filters do not lose hideconfiguration, conflict diagnosis and internal accuracy are maintained correctly.
7. Provider rename does not reconstruct Config, does not do compatiblecleanup, does not cross-domain rewrite Selection.
8. Connectivity is validated by the target ModelFactory and returns single results without retaining the Endpoint polymer water.
9. Two non-production calls for the Personal Preview API and related relays were deleted; the rule preview for the new Model was retained.
10. Long-term Design, logging and necessary code seeds consistent with the final code.
11. All acceptance cases and mandatory validation are approved.
12. Implement the Conventional Commits submit to the chip, not to confuse Todo 11, M 4 or remote configuration product capability.

## 9. Implementing the record (2026-08-25)

- Resolver now only calculates Effective Built-in, Personal and Effective tri-layer results, and generates issues with Registry Value with the only complete type of createentry point; the complete sequencing is no longer done by the rare `toJSON()` assert.
- Settings View has clearly returned Provider's `effectiveBuiltinConfig/personalConfig/effectiveConfig` and Model's `effectiveBuiltinConfig/personalExactConfig/effectiveConfig`; ordinary hidden items are filtered after finite particle writing is completed.
- The Provider and Model save have been completely separated. new Personal Model Atomwrite member and initial precise Rule; delete, rename, sort and restoredefault using precise field operations respectively; normal UI paths no longer cover the entire visible model or replace the entire set of Rules.
- The same Provider's writing operations are serialized by Facade. The success/delete rename has a boundary with the failure identity, the old ID rejects, the external View and the dirty field merge have a test; the connectionontest waits for the queue and then submits the exact Selection to the target environment.
- Provider rename Config and owned exact Rules, other domain states, and Selection.
- Connectivity uses the official Agent ModelFactory/Adapter chain and returns the same result; the Host repeated access judgment, Endpoint aggregation, `endpointType` inference and two non-production Personal Preview APIs have been deleted.
- `pnpm knip` still reports a large number of unused/unlisted baselines that are already in the warehouse; this round is confirmed by the deleted symbol and the complete package saveentry point with no residual production reference with `dep:refs` and precise text search.
