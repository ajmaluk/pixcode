# 13 Target Host model selection authority with old preparation chain retired

> State: Finished
>
> The date of the event is 2026-08-25
>
> The first is the "Forecast" task. [`todo-12-model-selection-validation-boundary-cutover.md`](./todo-12-model-selection-validation-boundary-cutover.md)
>
> The following is a list of the most commonly used names in the country of the country of origin: [`../design/interaction/selection-state.md`](../design/interaction/selection-state.md) [`../design/environment/environment.md`](../design/environment/environment.md) [`../design/registry/registry.md`](../design/registry/registry.md)

## 0. Tasktarget

The user candidates for model selection, model Option Specs, Configured Default and the new Session Initial Selection, are unified from the host\*\* of the target environment: local workspace using Local Host, remote workspace using Remote Host. Renderer is no longer a reverse derivative of the model selection facts from Base Host's global snapshot, Temporary Agent App, Session Runtime Catalog or `configOptions`.

The official link is fixed at:

```text
                         Target Workspace
                                |
                  +-------------+-------------+
                  |                           |
             Local Workspace            Remote Workspace
                  |                           |
                  v                           v
       Local Host ModelSelection    Remote Host ModelSelection
                  |                           |
                  +-------------+-------------+
                                |
                                v
                     Entry Draft / App Recent
                                |
                                v
                Sparse Structured ModelSelection
                                |
                                v
                  Target Worker Registry
                                |
                                v
                         Active Model
```

Host is responsible for selection facts and gives `preferredSelection` after the same view Configured Default/Fallback; Renderer only overlaps Composer/Draft with workspace App Recent. The Worker Registry / ModelFactory continue is responsible for the final execution of validation and Model create. Host is not the second Registry executor, nor does the renderer get permission to build or guess a Model by obtaining Host View.

## 1. The verdict has been confirmed

### 1.1 Modelselectionreadtarget Host

- Local Workspace model candidate read Local Host `IModelSelectionService`;
- The model candidate for SSH, WSL, Docker and Server Workspace read corresponds to Remote Host `IModelSelectionService`;
- `remote-waiting`, keep loading/unavailable when disconnected or target host is not available, and never return to Base/Local Host;
- Remote Host returns its Provider/Model View, and the Desktop does not inject the local Registry Snapshot into the remote;
- The Worker still uses the Registry/ModelFactory of the Environment when executing the Restore validation Selection, the Host selectionresult cannot bypass the final fail-closed.

### 1.2 Workspace Key and App Recent

App Recent's isolation range is fixed at:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
App Recent scope = App x workspaceKey
```

- The new `environmentId` is not new to this round, nor is it a new host identity repository;
- Remote Workspace must pass through existing `workspaceIdentity`, while local Workspace allows fallback to `workspacePath`;
- `remoteSessionId` is still used for remote connection/session routing, but not as a replacement for stable Workspace identity;
- The remote workspace for different `workspacePath` is the same as the `workspaceIdentity` but cannot be linked to Recent;
- `workspacePath` continue only supports file, command, Git and path display semantics.

App Recent save is structured and rare `ModelSelection`, only updated when the App accepts regular user Submissions. The menu is browsing, modelclick, Goal automatically resumes, Background, Off-Peak and Subagent does not write App Recent.

### 1.3 Host View Atom returns candidate with preferred selection

- Configured Default continue belongs to the target workspace;
- The desktop/web renderer does not directly read `.pixcode/v2/model-selection.json`;
- The target host read Workspace's own Configured Default, and the View Atom parse preference Selection is visible to current users.
- Prompt CLI and TUI do not require the launch of Host/RPC, but must use the same provider-domain preferred resolver and Workspace repository;
- Fallback does not participate in the current Host View using only the model visible, enabled, and selectable, and the hidden Provider/Model;
- Fallback only initializes this Draft/Session, and does not cover permanent Configured Default.

The host does not know the independent `resolveInitialSelection()` RPC, but returns the candidates, Option Specs and `preferredSelection` in the same `ModelSelectionView`. `preferredSelection` has completed the resolution of Host Configured Default and Fallback; Renderer only overlays its own Composer/Draft and workspace App Recent:

```text
App New Session

There are Composer / Draft
  > current View The following is a list of the top 10 workspace App Recent
  > Host preferredSelection

Prompt CLI / TUI New Session

Clearly Draft / The parameters
  > domain preferredSelection
```

Restore the existing Session Unread Configured Default, continue with the permanent Session Selection set.

### 1.4 Formal selection and persistence unification using the rare, structured `ModelSelection`

The following official state, protocol and persistence no longer use `model` strings and independent `thoughtLevel` spelling selection:

- Composer Draft, App Recent and Session Selection;
- Automation record;
- Repo Wiki generation settings;
- Bot model preference/config;
- Off-Peak task selection;
- Custom,Workspace and Built-in Subagent model override;
- Other products will be created in future model configuration.

The target structure is only for:

```ts
interface ModelSelection {
  providerId: ProviderId;
  modelId: ModelId;
  options?: {
    reasoningLevel?: string;
    maxOutputTokens?: number;
  };
}
```

- `ModelSelection.options` only save the option explicitly specified by the user or caller; not copy the Option Spec default value when not explicitly specified;
- `options` and each leaf is missing; `options: {}` is unified into field missing; the official Selection does not save option `null`;
- The patch/update API can be used to express `null` by removing the patch covering the patch, and the repository must delete the corresponding sheets instead of the persistence `null`;
- The user explicitly selects an option that is exactly equal to the current default value, but is clearly pined, and must save; only the default value of the filter is used to delete the sheet;
- `inherit` is expressed using an external field missing or explicit product union, not as a pseudo-model string;
- The picker can use a string key/value within the component, but the `onSelect` boundary is immediately restored to `ModelSelection`;
- CLI parameters and legacy importers can parse strings, and formal Domain, RPC, Registry, Runtime and newwrite can no longer save string selection.
- `modelSelectionSchema` is the only strict Schema for structured objects. UI,Services,Provider Node and Bootstrap do not copy parser respectively;
- The unreleased durable format is compatible if required, only in one direction at the corresponding repository/importer boundary; the unreleased format does not retain dual-reading, dual-write or so-called v 1 /v 2 compatible within the branch.

ModelFactory is the default value for the boundary:

```text
Products Draft / Config / Record
        |
        | modelSelection?Product model fixed
        v
ModelSelection
|- providerId + modelId
`- optionsOnly explicit coverage
        |
        | + current Model Config Option Spec default value
        v
Target Worker ModelFactory
        |
        v
Active Model.optionsThe complete, unchanging execution of facts
```

The default value of the resolution cannot be rewritten as Composer, Session, App Recent or Product record. The Config default changes were only affected after the new Model, based on the rare Selection create, was not changed to Active Model. If the actual option is to be proven, the history audit should save Active Model/execution facts, rather than later reinterpret the old Selection with a new default value.

### 1.5 Subagent configuration belongs to the respective Environment, and this round of UI is only managementlocal

Each Environment has its own Subagent configuration:

```text
Local Environment
|- Local user Subagent config
|- Local workspace Subagent config
`- Local built-in overrides

Remote Environment
|- Remote user Subagent config
|- Remote workspace Subagent config
`- Remote built-in overrides
```

The boundaries of the Settings UI are fixed as:

- The only way to do this is to use the Local Host `ISubagentsService` management Local Environment configuration.
- The candidate model and Option Specs read only Local Host Model Selection View;
- Not listing Remote Workspace as Subagent configurationedit scope;
- When activating Remote Workspace, users should not be mistaken for the remote edit Subagent; entry points must maintain clear local configuration semantics, or temporarily not support remote management in remote context;
- The local subagent markdown/state write remote environment is not available via desktop;
- Remote Agent executes the Subagent configuration that already exists in the Remote Environment, and uses Remote Registry/ModelFactory validation and create child Model;
- Remote Subagent configuration browsing, editing, syncing and conflict resolution are the next independent product capability, not designed in Todo.

### The validation boundary of 1.6 and Todo 12

This is a complete list of all the different types of software available in the world. `IModelSelectionService.validate()`

```text
Host User selection page
|- getView()
`- onDidChange()
        |
        `- The same View Back to the drawing board visible/selectable candidates,Option Specs with preferredSelection

The execution page
ModelSelection
    |
    v
Target Worker Registry
    |
    v
ModelFactory The final validation is complete
```

- Conversation will structure Selection submit to Worker, and the final failure will be ModelFactory report;
- Renderer can display unavailable based on Host View, but not copy an authoritative option validator set;
- Automation,Repo Wiki,Bot,Off-Peak and Subagent perform the necessary narrow pre-check of the save/send boundaries of their respective Host product Services to prevent obviously ineffective configuration or waste of product resources.
- The product does not advance check into the public user Facade, nor does it replace Worker's final validation;
- hidden Off-Peak continue using the Registry/scoped View inside the Host, not the common user View.

### Relationship of 1.7 with the existing phase-sexual documentation

The Todo record is a new judgment that has been confirmed in the following documents:

- The Todo 09 template does not change the Task database format, but only limits the implementation of the Todo 09 at the time. The Todo has confirmed that the official product persistence unification uses structured `ModelSelection`, so the Off-Peak repository/API migrates with the Todo and no longer retains the `model + thoughtLevel` projection for the long term;
- The expression of account model candidates and reasoning in `docs/subagents-built-in-model-overrides.md` through the `workspace/readState` Runtime Catalogue is an old reality. When implementing Todo, it must be changed to: Settings read Local Host View, Remote Subagent performs read Remote Environment's own Registry;
- The final validation boundary of Todo 12 is valid. This Todo only adds the target host routing and the host view preferred parsing, and does not restore the general `IModelSelectionService.validate()`.

These coverage relationships are only for model selection sources, persistence forms and validation boundaries, do not include modifying Todo 09's Ticket/scheduling semantics, nor do they design remote Subagent configurationmanagement.

## 2. Current issue

### 2.1 Global Base Host View Pollution Remote Selection

Current Root connects `modelSelectionService` only once, and ordinary sessions, Automation, Subagent and Repo Wiki read the same snapshot through the global `useModelSelectionView()`. The readiness gate of `SessionPane` is also explicitly binding to `baseWorkspaceServices.modelSelectionService`.

This will form:

```text
Desktop Base Host Registry
        |
        v
Remote Workspace picker
        |
        v
Remote Worker Registry / execution
```

The two-way configuration may show a missing model, miss the remote model, or be rejected by the Remote Worker when sent.

### 2.2 Temporary App is considered as a Session Model Projector

`workspace/readState` creates a full temporary `PixCodeApp` during a non-activity Session, injects a state-only false adapter, and then generates a `model + thought + configOptions` through `mapSessionSettings()`. Conversation The first message is the most common entry point; the same link is also used by Automation preview, Repo Wiki, Subagent reconciliation, Bot, Off-Peak user model and Git Commit sidecar.

Host View already contains Model Config and Option Specs, and should not start Agent App/Session again to querymodel statically.

### 2.3 Default value is in the repeat owner

Current is simultaneously:

- Renderer has a global `localStorage` model with thought preference.
- Agent Server `workspaceModelPreferences.defaultModel/lastUsedModel/defaultThoughtLevel`;
- Environment `.pixcode/v2/model-selection.json` Configured Default;
- Active/temporary App current model projection

These states simulate App Recent, Configured Default and Session Selection respectively, which makes initialization prioritization, remote isolation and restoresemantics unable to be mechanically proven.

### 2.4 String Selection and Repeat Schema are still spreading

`provider/model$reasoning` cannot round-trip `maxOutputTokens`, and UI,Services,Provider Node,Contracts and Bootstrap have a repeated format/parse/Schema. Even if the current normal transmission has been structured using Selection, product configuration, preview and compatible mutation, the entire Selection will be re-shaped after the disassembly.

### 2.5 Effective Option is rewritten as an explicit Selection

Current ModelFactory can already use Model Config default when the option is not provided in Selection, but some restore and switch links will first parse Effective Option and then write the result back to Selection. For example, Session restore will log `maxOutputTokens` in Selection, which will turn the default value string into a fixed value string.

```text
error

Sparse Selection
    |
    | + Model Config Default
    v
Effective Option
    |
    `--------------------> Rewrite Selection

Right

Sparse Selection --------------------------> Keep it that way
    |
    | + Model Config Default
    v
Active Model.options ----------------------> This time, the whole truth is being implemented.
```

The same risk must be checked for Session restore, Model switch, Automation/Off-Peak dispatch, Compact/Memory/Subagent, CLI parameters, RPC round-trip and Draft persistence. The UI displays current default values that are not equal to user explicit selection; only real edit actions can produce option override.

### 2.6 Is not the same type of product owner

The Unified `ModelSelection` is unified in how to refer to the future Model Kit, and cannot state each product as a shared Selection Store:

| Product state     | `modelSelection` meaning of missing                                                                    | Time to analyze/owner                    |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Composer / Draft  | Get the initial value by initialization priority                                                       | Renderer Draft                           |
| Session           | New Session can be saved before the first session; after the execution it must save Selection accepted | Session Store/Core                       |
| Automation        | Create a table to parse the target Host preferred and consolidate the Selection                        | Automation record/service                |
| Repo Wiki         | Target Workspace is preferred when not specified                                                       | The boundaries of each generation submit |
| Bot               | Defaultrule products in Workspace using Bot context when not specified                                 | Bot config/task submission               |
| Subagent override | Succeeds Parent Active Model and does not re-query Workspace default                                   | Parent/child execution boundary          |
| Off-Peak          | Create your own provider/model selection when creating a creator task                                  | Off-Peak record/dispatcher               |

`modelSelection` overall missing and `modelSelection.options` missing are two different states: the former indicates that the product has no fixed model, and the latter indicates that the model identity has been fixed but option follows Model Config default. The implementation must not be confused with the same blank string, `inherit` fake ID or universal fallback helper.

Automation UI does not retain the default mode of the Workspace mouse or the default model mouse. Create forms, delete old records of Selection and switch to target Workspace, use the target Host `preferredSelection` to initialize the specific provider/model, and solve the specific reasoning by target model Option Spec; save and always write the complete `modelSelection`. Subsequent Workspace preferred changes do not affect Automation that has already been saved.

## 3. Impact Brief

### 3.1 Feature Summary

| field            | The Conclusion                                                                                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Modelselectionreadtarget Host, unified narrow structured intent, delete Base Host, global candidate, temporary App directory and string selection bypass |
| Capability       | Model Selection, Provider Registry, Environment, Conversation, Automation, Repo Wiki, Bot, Off-Peak, Subagent                                            |
| Change layer     | `option-source`, `draft-default`, `validation`, `persistence`, `recovery`                                                                                |
| Operating mode   | planning / implementation-handoff                                                                                                                        |
| Primary seeds    | `IModelSelectionService`, `useModelSelectionView`, `workspace/readState`, `ModelConfigSelect`                                                            |
| Out of scope     | Provider Provisioning, Access/Auth, model request coding, Queue/Goal state machine, remote Subagent configuration management                             |

### 3.2 UI Surface Matrix

| User scenes                  | The source of the candidate/default           | draft owner           | Commit sink                | The ultimate authority                       | The result of the book                                       |
| ---------------------------- | --------------------------------------------- | --------------------- | -------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| Conversation local           | Local Host View/preferred                     | Composer Draft        | Submission command         | Local Worker Registry/ModelFactory           | delete the temporary app directory                           |
| Conversation From a distance | Remote Host View/preferred                    | Composer Draft        | Remote Submission command  | Remote Worker Registry/ModelFactory          | Local fallback is prohibited                                 |
| Automation                   | Target Host for Workspace from the form       | Automation form       | Automation Service/record  | The Environment Model Factory is implemented | Structured persistence; cancel without changing Conversation |
| Repo Wiki                    | currentprojecttarget Host                     | generation settings   | Repo Wiki Service          | target Environment ModelFactory              | delete deferred Session preview                              |
| Bot                          | Bot context to target host                    | Bot command draft     | Bot config/Task submission | target Environment ModelFactory              | delete workspace state model project                         |
| Off-Peak                     | Local Host scoped hidden View                 | Off-Peak form         | Off-Peak Service/record    | Local Worker ModelFactory                    | Keeping local product boundaries; structured persistence     |
| Subagent Settings            | Local Host View                               | Subagent form         | Local `ISubagentsService`  | Local Environment config                     | Unmanagement Remote config                                   |
| Remote Subagent execution    | No wheel UI                                   | Remote profile/config | Agent tool                 | Remote Worker ModelFactory                   | Readremote self-configuration                                |
| Git Commit sidecar           | requesttarget Host initial/explicit selection | Single request        | text generation service    | target Environment ModelFactory              | No more reading temporary App                                |

### 3.3 State Owners And Commit Sinks

| State/ Facts         | Authorized Owner                                 | The mirror/cache                               | writeevent                              |
| -------------------- | ------------------------------------------------ | ---------------------------------------------- | --------------------------------------- |
| Model Selection View | target Host Provider Registry Facade             | The UI Snapshot by Host service instance cache | Registry revision Changes               |
| Composer Draft       | Entry/Renderer                                   | Draft persistence                              | Edit by user                            |
| App Recent           | App x workspaceKey                               | Renderer memory/local persistence              | App to receive regular Submission       |
| Configured Default   | target Workspace repository                      | Host View parsing preferredSelection           | Configurationwriting                    |
| Session Selection    | Session Store/Core                               | UI projection                                  | Submission to Loop / Guide              |
| Active Model         | Agent Loop                                       | The lack of persistence                        | ModelFactory create                     |
| Product selection    | Service/Repo for each product                    | Drafting of each form                          | Save or create a product                |
| Subagent Config      | The Subagent repository for various environments | Settings This round is only for Local          | Local UI save or Environment self-write |

### 3.4 Feature Relationships

| Grade          | Relationships                                      | Requirements                                                               |
| -------------- | -------------------------------------------------- | -------------------------------------------------------------------------- |
| must-inspect   | Workspace target -> Host service resolution        | Local/remote, accurate routing, and no back-and-forth                      |
| must-inspect   | Host View -> Conversation/Automation/Repo Wiki/Bot | Candidates with Option Specs no longer read temporary App                  |
| must-inspect   | App Recent -> workspaceKey                         | Remote identity Isolated, not used by path or session sequence             |
| must-inspect   | Product persistence -> ModelSelection Schema       | NewWrite only retains explicit options, no strings spelled                 |
| must-inspect   | Selection -> ModelFactory defaults                 | The default value is only entered into Active Model, not rewrite Selection |
| must-inspect   | Subagent UI -> Local Host                          | UI does not read or cover Remote Environment configuration                 |
| must-inspect   | Submission -> Worker ModelFactory                  | Host selection does not replace final validation                           |
| should-inspect | Configured Default -> Host resolver                | invalid default to fallback, not overwrite file                            |
| invariant-only | Queue/Guide/Edit/Retry                             | Keep current structured Selection and admission order                      |
| invariant-only | desktop continuous/mobile replayable               | No new runtime, queue or restore owner                                     |
| invariant-only | Provider Provisioning                              | Configuration/credentialsync is not implemented by selection routing       |

### 3.5 Graph Drift

Current Feature Graph still brings some of the model candidate side connections to the old `useModelProviders` /app-global metadata, and describes Workspace Subagent reasoning as the `workspace/readState` Runtime Catalog. The confirmsemantics of Todo are: the general product candidates are from the target host; the Subagent Settings are from the Local Host only. When updating these code seeds and old conditions, do not disguise the unimplemented symbols as current code facts.

## 4. Host Contract target

### 4.1 User view

`ModelSelectionView` provides at least:

```ts
interface ModelSelectionView {
  revision: number;
  providers: readonly ModelSelectionProviderView[];
  preferredSelection?: ModelSelection;
}
```

The complete Model Config in Model View includes `properties` and `optionSpecs`. The UI directly reads these facts showing input format, reasoning and max output option, without creating Session to get the same facts. `preferredSelection` must be a visible, enabled, selectable view of the same revision; missing is allowed in empty views.

### 4.2 Initial selection resolution

Host Service does not add a second resolver RPC:

```ts
interface IModelSelectionService {
  readonly onDidChange: Event<ModelSelectionView>;
  getView(): Promise<ModelSelectionView>;
}
```

When the host constructed View, the atomic parsing Configured Default with fallback, obtained `preferredSelection`. Entry's own workspace App Recent does not upload to Host:Renderer, but only checks if it is still in current View; valid or priority, invalid or nonexistent, using `view.preferredSelection`. This candidate matching only serves initial display, does not solve hidden, perform selection accurately, and is not an alternative validator to ModelFactory.

### 4.3 Target-scoped UI Hook

The target UI entry point is unified by workspace target

```text
workspacePath + workspaceIdentity + remoteSessionId + remoteTarget
        |
        v
useWorkspaceServicesResolution
        |
        +-- local-ready  -> Local Host IModelSelectionService
        +-- remote-ready -> Remote Host IModelSelectionService
        `-- remote-waiting/disconnected -> unavailableNot backing down.
```

Snapshot/cache is isolated from `workspaceKey` by target service instance. When switching to target, cancel the old subscription and drop the delayed View; different hosts cannot overlap even if the same revision numbers are used.

## 5. Delete and change the scope

### 5.1 UI and Services

- delete Root single cases `modelSelectionSnapshot` and `useRootModelSelectionSnapshot`;
- The `useModelSelectionView()` is a target-scoped read.
- `SessionPane` readiness gate uses the target host of the current pane, not `baseWorkspaceServices`;
- `ModelConfigSelect` internal value is separated from the business `ModelSelection`, and the caller is no longer decoding repeatedly;
- Automation switches the Host View when the workspace is switched on, and the result cannot be rewritten until the result is reached.
- Repo Wiki uses currentproject Host View; delete deferred draft Session reasoning preview;
- The bot uses the target host in the context of the bot; fails-closed when remote connection is missing;
- Git Commit sidecar is provided by Target Host Initial/Express Selection with selection, unread workspace App projections;
- Subagent Settings is fixed to the Local Host Model Selection/Subagents Service and removes remote scope.

### 5.2 Agent Protocol and Temporary App

- `workspace/readState` will no longer return or assume Model Selection/Model Option Specs;
- delete `workspaceModelPreferences.defaultModel/lastUsedModel/defaultThoughtLevel`;
- delete `workspace/setDefaultModel`, `workspace/setDefaultThoughtLevel` and its RPCs, adapters, mocks and tests;
- Keep the non-model mode/slash command requirements, but read through their own minimal interface;
- After deleting `createWorkspaceStateOnlyModelAdapter()` without any other consumers and only creating a path for readstate temporary `PixCodeApp`;
- Session active projection continuereport This Session is actual Selection, no longer compatible with the Workspace default directory.

### 5.3 Structured persistence

- App Recent uses `workspaceKey -> ModelSelection`;
- Automation,Repo Wiki,Bot,Off-Peak and shared types,strict schema,RPC and repository of Subagent using `ModelSelection`;
- The official repository only save the explicit option; the empty `options` and the empty leaves after clearing must be unified;
- delete any restore, preview or save helper that rewrites the default value of Selection that is resolved by ModelFactory/Option Spec;
- Custom Subagent Markdown frontmatter with built-in override state uses a structured Selection field, delete model/thought dual map;
- Old storage that has been released is converted to repository/importer read borders only, and rewriting only creates new structure.
- `formatModelSelection()` retains only the explicit variables required by the CLI/picker/legacy boundary; normal code round-trip cannot be induced by the business barrel continue;
- delete repeated `modelSelectionSchema`, `parseModelSelectionValue` and business-level local parser.

### 5.4 Will ensure that you stay

- The main chain of execution of the Provider Registry, ModelFactory, Active Model and Adapter;
- Session Submission, Queue, Guide, Edit, Retry current structured intent;
- The scoped view of the hidden Off-Peak Provider and the narrow check before sending;
- App Recent, Configured Default, Session Selection, Active Model and different write times.
- Prompt CLI/TUI's in-process entry, not requiring them to start the Host RPC.

## 6. Implemented in order

### Step A: First sync the official Design, Feature Graph and Failuretest

1. update `selection-state.md`, `environment.md`, `interaction.md` and the related Subagent/Automation/Repo Wiki spec;
2. To execute Todo 12 or coordinate with its atoms, first ensure that the General Facade `validate()` is not reintroduced;
3. In the update Feature Graph, the target host, workspace key, local-only Subagent management and product persistence relationships are included.
4. Pre-write Host View preferred, remote target routing, App Recent isolation, scant options and structured repository failure tests.

### Step B: Host View Selection

1. Input the Configured Default repository into the Host Model Selection Service;
2. In the same revision, the `ModelSelectionView` returns the candidate, the Option Specs and the `preferredSelection`;
3. Renderer uses `workspaceKey` read App Recent and then decides if it covers the Host preferred after matching it in current view;
4. Prompt CLI/TUI replicates the same purely domain preferred resolver;
5. Verify hidden/disabled, invalid options, empty view and changes to Registry revision;
6. There is no mechanical proof of new `environmentId` or independent `resolveInitialSelection()` RPC.

### Step C: Target-scoped View infrastructure

1. The purpose of this is to provide a hook/store for the target services subscription.
2. Local connection Local Host, remote connection Remote Host;
3. Remove old Snapshots when switching to Environment, and discard late events by connection generation;
4. remote-waiting/disconnected not returning;
5. The first is to delete the root snapshot.

### Step D: Conversation with App Recent

1. Composer, Toolbar, readiness gate to target host;
2. Draft initialization using workspace-scoped Recent + Host View preferredSelection;
3. The App receives a regular Submission and writes a structured Smaller Selection.
4. Registry update is retained and shown unavailable when Draft fails;
5. Verify the first message and the following message using the same target host/worker combination.

### Step E: Selection Smaller Option Semantics

1. Add missing pages, partial options, unification of empty objects, patch `null` test to the Schema/repository;
2. Demonstrate that ModelFactory uses the current Model Config default for each missing leaf and freezes full options in Active Model;
3. delete Session restore and rewrite the logic of Selection in the Effective Option in the Model switch;
4. UI separates the default display value from the default selection value; selection leaves the default selection value from the default value and still save the same value;
5. The model options are not brain inherited when switching provider/model; the new model only receives values for it explicitly confirmed by the user and via Option Specs;
6. The execution history requires actual option when read/save Active Model facts, not material Selection default value.

### Step F: Automation, Repo Wiki, Bot, Off-Peak and sidecar

1. Host View is switched to target;
2. The reasoning/output options directly read View Model Config;
3. delete Automation/Repo Wiki deferred Session preview;
4. The product is being changed to Service/Repo and structured to Selection.
5. Automation forms parse the target Host preferred into specific Selection; no preferred cannot be submitted explicitly, and no `inherit`, blank string or default model ID are entered.
6. Keeping the product's owners unchanged: Draft, cancel, save, schedule and execute.

### Step G: Subagent local configuration boundaries

1. Settings only inject Local Host Model Selection and Subagents Service;
2. Remove Remote Workspace from the scope list, add localconfiguration/remotely unsupported display;
3. Local user/workspace/built-in configuration structured drop-down;
4. Remote runtime continuereadremote has been configured and not new Desktop sync;
5. delete Subagent `workspace/readState` catalog reconciliation.

### Step H: The old preparation chain and string are zero

1. delete model/thought workspace defaults and related RPCs;
2. Delete mode, slash commands from `workspace/readState` to the minimum non-model interface;
3. delete temporary App/state-only Adapter;
4. The following is a list of the most commonly used methods of calculating the value of a product. `configOptions`
5. The following is a list of the most commonly used methods of deleting a Schema/parser/format helper.
6. `rg`, `dep:refs`, Knip and TypeScript confirm that there are no production residues.

### Step I: Verify, rewritten and submit

1. Performing the affected Provider, Services, Shared, UI, Bootstrap, Desktop and Web single measurements;
2. execute local/remote, workpaceIdentity with different paths, reconnect, first/follow up and product form represent E 2 E;
3. The following steps are used to perform the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and `pnpm knip`;
4. Rewrite the Todo state, achieve the result, delete the list and uncovered risks;
5. The report was submitted by the Conventional Commit.

## 7. Case and pruning accepted

| Case ID | Setup                                                                            | Action                                       | Assertions                                                                                   |
| ------- | -------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------- |
| HMS-01  | Local Workspace, Local Host with Model A                                         | Open the new draft                           | Candidates and Initial Selection from Local Host                                             |
| HMS-02  | Remote Host only model B, Local Host only model A                                | Open remote draft                            | Only display B; no display or fallback to A                                                  |
| HMS-03  | Remote Host waiting/disconnected                                                 | Open model menu/send                         | Loading/unavailable; not calling Local Host                                                  |
| HMS-04  | The two remote workspace paths are the same but workspaceIdentity is different   | Submission by Submission                     | App Recent Separated by workspaceKey                                                         |
| HMS-05  | App Recent in Target Host View has been deleted, preferred valid                 | create a new draft                           | Host preferred, not Recent/Default                                                           |
| HMS-06  | Recent Failed and Host View unpreferred                                          | create a new draft                           | Remain unavailable; renderer does not automatically select first item                        |
| HMS-07  | After draft create Registry delete currentmodel                                  | continueedit                                 | Save the original Selection and display unavailable, silently change the headings            |
| HMS-08  | Session Selection has been deleted                                               | Restore/ next time                           | Keep Session intent; ModelFactory clarifies failure, does not read Default                   |
| HMS-09  | Queue/Guide/Edit/Retry with some obvious options                                 | Admission/ Execution                         | Selection does not lose clear leaves, or add missing leaves                                  |
| HMS-10  | Automation switching between local and remote projects                           | Select a target, select a model, cancel/save | View Switch with Host; cancel without changing Conversation; save structured Selection       |
| HMS-11  | Repo Wiki selection reasoning model                                              | Open/Generate                                | Option Specs from target host; not create preview Session                                    |
| HMS-12  | Settings in the remote Workspace context open Subagent                           | See / editentry point                        | Express only local configuration or remote not support; do not read and write Remote config  |
| HMS-13  | Remote Agent has its own Subagent configuration                                  | trigger child                                | Read Remote config, created by Remote ModelFactory                                           |
| HMS-14  | Product old storage with model + thought                                         | Repository read and save                     | One-way conversion to ModelSelection, newwrite no longer separates the field                 |
| HMS-15  | Desktop continuous and Mobile replayable control the same remote task            | Selectionconcurrency sent                    | Using the same Remote Host; no change in queue/snapshot/replay owner                         |
| HMS-16  | Selection Only fixed provider/model, Model Config has default option             | create Model                                 | Active Model has a full default value; Selection remains unoptional                          |
| HMS-17  | The reasoning for the user explicit selection is the same as the current default | Save and reload                              | The visible leaves remain; subsequent default changes do not change the pin                  |
| HMS-18  | patch removed the last obvious option                                            | Save and reload                              | The following is the list of the most common types of non-permanent `null` or `options: {}`: |
| HMS-19  | Session restore: Max Output Tokens are missing                                   | Restore and create Model                     | The default value is only entered into the Active Model, not rewritten Session Selection     |
| HMS-20  | The model A to Option Specs varies from model B to model B.                      | selection B                                  | Not inheriting the option A; save only the explicit selection for B                          |
| HMS-21  | Automation New forms created, target host existing preferredSelection            | Not manually selected template save directly | Save specific provider/model/reasoning; button can be submitted                              |
| HMS-22  | Automation has saved specific model selection                                    | Modify Host preferred and send               | Continue to save with Selection, not to move with Workspace preferred                        |

Pruning is clear:

- Provider API type combinations are not developed; Todo does not change the Adapter code;
- Not to be able to remotely process Subagent Settings CRUD, sync or conflict resolution;
- The Off-Peak hidden view is not merged into the normal view.
- Do not change the Queue, Goal, Compact, Background, Permission or Restorestate machine;
- The process of not launching additional Host for Prompt CLI/TUI;
- Not to create a compatible version matrix for unreleased branch in-formats.

## 8. Test plan

### 8.1 Unit / Service

- workspaceKey fallback, separating the same path and remote identity;
- The preferred/default/fallback/unavailable priority and revision consistency of the same Host View;
- The following are the changes to the list of visible/hidden, enabled/disabled, invalid options and revision changes:
- Target services local/remote/remote-waiting routes;
- Old subscription delays, same revision, quick switch between host and target;
- App Recent structured round-trip with workspaceKey;
- Selection partial options, unification of empty objects, patch `null`, clearance and explicit default-value pin;
- ModelFactory missing option parsing, Active Model freezing, and restore/switch not rewriting Selection;
- Automation/Repo Wiki/Bot/Off-Peak/Subagent repository Structured round-trip;
- Automation preferred initialization, specific Selection save, display and forward consistency;
- legacy importer only reads conversions and newwrite zero string selection;
- Subagent Settings Local-only scope.

### 8.2 Integration / E2E

- The difference between Local Host A/Remote Host B and the actual initial request;
- After remote reconnection, workspaceIdentity,Recent,View and Selection remain;
- The workspace key does not share Recent;
- The first message and the subsequent message of the Session are created by the target Worker create Model;
- Automation,Repo Wiki,Bot and Git Commit use the requesttarget environment;
- Subagent local CRUD is isolated from Remote runtime by its own configuration;
- The path is represented by Desktop continuous and Web/Mobile replayable.

### 8.3 Machinery is banned

Once implemented, the following production concepts must be reduced to zero or only clear compatible boundaries:

```text
modelSelectionSnapshot
useRootModelSelectionSnapshot
GLOBAL_AGENT_MODEL_STORAGE_SCOPE
workspaceModelPreferences.defaultModel
workspaceModelPreferences.lastUsedModel
workspaceModelPreferences.defaultThoughtLevel
workspace/setDefaultModel
workspace/setDefaultThoughtLevel
createWorkspaceStateOnlyModelAdapter
previewAutomationThoughtLevelOption
prepareRepoWikiThoughtCatalog
useSubagentWorkspaceCatalogReconciliation
```

`formatModelSelection`, `parseModelSelection`, `model` + `thoughtLevel` cannot be simply named as a global zero; CLI parameters, history importer, non-model business fields may be legitimate. The consumer must confirm whether it represents the future Model selection, and only formal selection will force migration.

## 9. Finished definition

1. All common model candidates and Option Specs come from the target host;
2. Remote Workspace's UI, default values and product entry points are no longer read by the Local/Base Host Registry;
3. App Recent Separate and save the Smaller Structured Selection according to `workspaceKey`, not new `environmentId`;
4. Configured Default and fallback are resolved by the target host and returned to `preferredSelection` with the same view without adding a second resolver RPC; Prompt CLI/TUI repeats the same pure domain resolution;
5. Conversation,Automation,Repo Wiki,Bot,Off-Peak and Subagent's official selection uses structured `ModelSelection`, and only persistence explicit option;
6. The Subagent configuration is set up by the different Environment, and the Settings round is managed by the Local Environment only.
7. `workspace/readState`, Temporary App and `configOptions` no longer accept model directory, modelcapability or model default values;
8. The ModelFactory final validation boundary of Todo 12 remains in place and does not restore the general user Facade validator;
9. Local/remote, reconnection and cross-workspace key cache does not exist Local fallback or identity stringing;
10. Desktop continuous, Mobile replayable, Queue, Goal, Session restore and Provider Provisioning remain the same.
11. The relevant Design, Feature Graph, test, log and delete audits have been rewritten;
12. `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and related tests were all passed and the Conventional Commit was completed.

## 10. Not a target

- The Commission shall adopt the following measures:
- Not to enable remote Subagent configuration UI, sync or conflict merge;
- Do not change Account Access, Request Auth or final authorization of the server;
- The system does not change the Adapter request encoding, Retry, Stream Recovery or Telemetry.
- The model is not modified, the provider is not enabled/visibility semantics;
- Do not use Host View, workspaceKey or remoteSessionId to write Session Selection;
- No new Model Catalog, Runtime capability DTO, Execution Registry or ModelIdentity are created.

## 11. Implementing the result

The final decision of the Todo has been reached, and the Select/Submission two-phase in the supplementary decision document has been absorbed into the implementation:

- `ModelSelectionView` is nominated by the target Local/Remote Host, with Option Specs and `preferredSelection`; Remote unavailable and not returning to Local Host;
- Conversation In `SessionPane` only parse the fact once in the target Host View, Composer, line display and submit; App Recent is saved by `workspaceKey` Smaller Selection, and only updated after the normal user Submission is accepted;
- Workspace presentation only retains mode with slash commands, delete temporary Session/App model preparation, Runtime Catalog accounts and second set of default values on the Renderer side;
- Automation,Repo Wiki,Bot,Off-Peak and Subagent's formal configuration, protocol and repository have been moved to structured `ModelSelection`. The old strings are only read in-one direction by the importer in their respective released durable format;
- Automation record is still missing from the Select model; each `automation_runs` row is fixed at the atom of the first sending Submission Selection, so that the scheduling retry can only read back that value and will not read Host preferred again;
- Subagent Settings Local Host only connection; Child Submission inherits the Parent Active Model without override, and override explicitly through Worker ModelFactory to create and freeze its own Model;
- `modelSelectionSchema` is defined only in Shared; Provider Node, Contracts, Protocol and Product Schema use it;
- The same modeledit retains the option sheets that have not been shown but have been clearly saved; the cross-model switch reconfigures Selection, not inheriting the old options;
- The boundaries of Todo 12 remain unchanged: user Facade does not assume general execution validation, and the Target Worker Registry/ModelFactory is ultimately fail-closed.

The deleted old production entry points include Root global Snapshot, Workspace model preferences, Draft Global Seed, Repo Wiki Runtime Thought Catalog, Subagent Workspace Catalog reconciliation, and the corresponding helper, tests and exports. Feature Graph and Official Design have been synced to target Host, workspaceKey, Smaller Selection and Select/Submission owner.

verify evidence includes the target host of the Provider/Services/UI/Desktop, App Recent, Automation retry, product repository, Subagent inheritance and explicit override, CLI Contracts/Bootstrap/Core structured analysis and execution tests; the final disabled resultrecord is in the Todo submission.
