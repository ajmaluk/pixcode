# Provider Refactor Testing and Contradiction Audit

> State: Continuous maintenance: explaining where existing designs come from, recording the inconsistencies between old materials and current facts; this article is not a secondary design.

## 1. Audit methods

This exam is a simultaneous check:

- The current branch is the difference between the submit and file of `origin/staging` relative to;
- `docs/working-memory/provider-refactor` under `design`, `steps`, `plan`, `research`, Bugfix and Implementation record;
- Current `@pixcode/provider`, `@pixcode/provider-node`, Services, UI, CLI Bootstrap, Adapter and Built-in Config;
- Tests directly related to the core behavior of the Provider;
- Todo 32 is designed, submitted and veriyrecorded.

The difference in time:

| category                 | Questions Answered                                                            |
| ------------------------ | ----------------------------------------------------------------------------- |
| Target facts             | The latest ruling asks how the system will work                               |
| The reality              | How current code and test work now                                            |
| The historical evidence  | Why a design is created and when it is replaced                               |
| The work to be completed | Work that has been decided but not yet completed or is still under discussion |

It is not possible to give it greater authority because of the details of the old document, nor to upgrade it as a design because of the existence of a random branch of the current code.

## 2. Branches and differences facts

The following is a list of the most commonly used methods for implementing the `e01862000f` baseline:

- The current HEAD and `origin/staging` merge-base is `65fb4532d347194095cca8848e768f0fdbb28939`;
- The implementation baseline relative staging has a 238 unique submit, staging has a 236 unique submit;
- `origin/staging...HEAD` total storage difference is about a 1,271 file, containing a large number of parallel product developments, and cannot be equated to the total diff as Provider Refactor;
- The core of the provider is the new `packages/provider`, `packages/provider-node` and `config/provider/pixcode-builtin.json`, staging still mainly using the old Model Provider Service that has been retired by the branch;
- The current Built-in content layer is `schemaVersion + revision + config`, the content layer has 21 Provider, 120 Article Model Rule;
- Todo 32 has been completed by Submit `e01862000f`, and the relevant UI, i 18 n, test and Design result have been included in this audit.

Therefore, staging exclusive submissions must be individual to extract product invariant, not mechanical cherry-pick old implementation.

### 2.1 Staging exclusive provider Fixed judgments

| staging submit                                                                       | It proves the problem                                                                                                       | The decision on the V 2                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1ccf6f906e fix(model-provider): honor selected Start Plan runtime`                  | When the same Family has both Start and Coding Plan, the user explicit selection must be entered into the actual execution. | Product invariant is valid; the old `modelProviderService` modification cannot be moved. The new architecture should be set to unavailable by Account Connection Resolver, and only Enable by Account Overlay. |
| `b89263389e fix(model-provider): decouple start plan selection`                      | Planselection, Family Navigation and Model Candidate should not be mistaken for each other                                  | Problems are solved; insert Account Connection,Settings View and independent plan projections, not restore old family runtime filter                                                                           |
| `198a013a95 fix(model-provider): avoid boundary token budget in connectivity probes` | Connectivity detection with very small token limit values can cause a false failure                                         | Connectiontest product behavior is valid, but the old connectivity helper has been deleted; should be independently verified in the formal ModelFactory/Adapter test chain, not restored to the old service    |
| `08862385c3 fix(ui): clarify pending start plan entitlements`                        | pending,unknown,unavailable Not to be confused with unallocated                                                             | statesemantics is valid; the Todo 32 further states that planstate cannot determine whether the Effective Provider/model configuration zone exists.                                                            |

Current `AccountProviderConnectionResolver` has been selected by Family's explicit selection to only parse the selected model as available; `resolveAccountProviderConfigs` then projects it as `access.entitled`, and Start Plan simultaneously projects the account model set. This drop-off point replaces the old Registry delivery screening.

## 3. Current major code evidence of fact

| Design Facts                                                             | The main achievement of evidence                                                  | Key test evidence                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Provider Schema and Access combined                                      | `packages/provider/src/config/provider-config.ts`、`config/schema.ts`             | `packages/provider/test/provider-config-kinds.test.ts`             |
| Model Schema, nested format and Rule order                               | `packages/provider/src/config/model-config.ts`                                    | `model-config-rules.test.ts`、`todo21-source-contracts.test.ts`    |
| Built-in -> Account -> Personal                                          | `packages/provider/src/resolver.ts`                                               | `resolver.test.ts`, `todo21-resolution.test.ts`                    |
| Settings Candidates and Registry can be executed as synchronized sources | `resolver.ts`、`facades.ts`                                                       | `facades.test.ts`、`registry.test.ts`                              |
| Account project entitlement only with Start models                       | `account-provider-resolution.ts`、Services `accountProviderConnectionResolver.ts` | `account-provider-resolution.test.ts` Services Response Test       |
| Built-in / Account revision Atomic mating                                | `registry-service.ts`、`account-provider-service.ts`                              | `registry-service.test.ts`、`account-provider-service.test.ts`     |
| Personal persistence, remote Built-in with LKG                           | `packages/provider-node/src/*`                                                    | `provider-node-runtime.test.ts`、`pixcode-builtin-release.test.ts` |
| ModelFactory Fixed Full Execution Facts                                  | `apps/pixcode-cli/packages/bootstrap/src/app/provider-registry-model-runtime.ts`  | The first step is to create a new user interface.                  |
| Active Model uses similar structural properties                          | CLI Contracts Model and the Adapter/Core Consumption Chain                        | Model input/output, media, Compact/Subagent oriented test          |
| Settings page by Facade                                                  | `packages/provider/src/facades.ts`, UI `useProviderSettingsView.ts`               | Provider settings / coding plan UI tests                           |
| Built-in official content                                                | `config/provider/pixcode-builtin.json`                                            | `packages/provider-node/test/pixcode-builtin-integrity.test.ts`    |

## 4. Contradictory statements and judgments

### C 01. `Official Config` and `PixCode Built-in Config`

**History Description**:M 2 /M 3 Early materials and log implementation used `Official Config` extensively. ** Subsequent ruling**: Todo 10 makes clear that a one-time name change will be made, without reserving any other name. **current fact**: Both the type and file are used `pixcodeBuiltin*` / `pixcode-builtin.json`. **Registration**: Currently only `PixCode Built-in Provider Config` and `PixCode Built-in Model Config Rules` are known as. The old name was used only as a historical reference.

### C 02. `Config Document` is not a field concept

**History description**: Early Provider Domain exposed `ProviderConfigDocument`, `ModelSelectionConfigDocument`. ** Subsequent ruling**: User explicitly requested the delete document concept in design; Todo 06 will retrieve version overlay and migration from Repository. **current fact**: The domain only handles Config/Rules/Snapshot; `schemaVersion/revision` is a codec, repository or remote release extension. **Registration**: There is no middle mode in the Config Document field. Physical files can still have storage shelves.

### C 03. Provider overlay order

**history conflict**: Early diagrams rewrite the Personal and Account sequences, or the Account as the final cover. ** Clear decision**: `PixCode Built-in -> Account -> Personal`, Personal final. **current fact**: `ProviderConfigResolver` is first given `effectiveBuiltinProviders`, then Overlay Personal. **Ruling**: The current order is fixed; the Account's responsibility is to restrict the Built-in account Provider from using it further.

### C 04. Model Rules are either overlapping or spelling

**history conflict**: Some materials have replaced Personal Model Config as a single item. **Clear Decision**: Built-in and Personal are array columns, Personal is after. **current fact**: `composeEffective()` keeps the Built-in order and finally puts the Personal precise rule. **Ruling**: Orderly Overlay;Personal only allows accurate `providerId + modelId`, with the highest priority.

### C 05. Account Config is owned by `accessId/productId/team scope`

Research, Todo 07, Todo 20 and early architectural reviews have used `accessId` as a Config or Model fixed field and discussed the scope of the commodity/team. ** Subsequent ruling**: ToDoo 24 delete `accessId`, ToDoo 26 and also delete static `planKind` and pseudo-general protocolfield. **current fact**: Account Provider Config Schema only allows `access.entitled` and `builtinModelIds`. The account protocol, Subscription, Usage, Request Auth still has `planKind/productId/organizationId/projectId` in its file. **Registration**: These fields can be in the context of an account/plan/request, but cannot be retrofitted to Provider Config,Registry Model, Static Facts or Selection.

### C 06. Account should affect Config

**history swing**: Once the discussion tends to cover all accounts, the facts should not be confusing with Config. After multi-party confirmation, the Start Plan model is clear and will vary by account, and the account provider's interests must also be involved in the final analysis. **current fact**: The account is an official third layer Provider Overlay; only the `access.entitled` and the `builtinModelIds` that explicitly returns the account interface are projected. **Ruling**: The account must affect the Effective Provider, but cannot be the source of static Model Properties, Endpoints or dynamic credential.

### C 07. Do you want to return the model set only to Start Plan?

**History Question**: Early assumptions were that all account plans could either return to the model, or revert to the Model ID with `show_name`. **current fact**: Account Resolver only uses the `models` that the user account interface clearly returns; it uses Built-in when there is no dynamic member collection. The individual/team/start plan qualification is unifiedwrite `access.entitled`, without modifying the top layer `enabled`. Start Plan resolution only accepts upstream explicit model facts and should not allow document display to become Registry identity. **Ruling**: The account model subset is a special case of Start Plan, and is not promoted as a general dynamic member protocol for all Account Providers.

### Access type: `request-auth`, `execution-provided` or account specific type 08

**History evolution**: M 4 uses `request-auth`; Todo 24 is changed to General `execution-provided` and adds a request protocol field; users subsequently consider it to be over-generalized. The Todo 26 is the explicit replacement for the Todo 24. **current fact**: Official Access is only available for `api-key` and `account`; Off-Peak is `account + mode=off-peak`. **Registration**: Both the old Access and `challenge/requestSigning/executionProtocol` are now out of middle design.

### C09. `family member`, `plan kind`, `group`, `mode`

**history conflict**: attempted to retain family member at the same time as plan kind, or to redirect access using the Provider group. **current facts**: `group` is responsible for static product grouping; `account.family` is responsible for PixCode/account provider; `mode` is responsible for API Key, Start, Individual, Team, Off-Peak. **Ruling**: The three parties are in a transaction and cannot be derived from each other; the account running protocol can continue to use its own `planKind` name.

### C 10. Provider and Model have visibility

**History Description**:Todo 03 once decided that the Provider/Model symmetry had visibility; the old `registry.md` also retains the Provider/Model Visibility formula. ** Subsequent ruling**: ToDo 21 explicitly deletes Model visibility, and users confirm again. **current fact**: Schema is only for Provider `visibility`; `selectable` of the Model is calculated by execution qualification and Provider visibility. **Ruling**: Model has no independent visibility. The old symmetry design has failed.

### C 11. `executionOnly` with receiving and executing valves

**History statement**: M used 4 to simultaneously express the hidden, internal execution and integrity exemptions, and discuss trusted lookup. ** Clear ruling**: User requests are for general visibility only, not for cable binding; the Provider Config layer is not responsible for limiting user access via other interfaces. **current fact**: `visibility=hidden` only affects ordinary View; Registry accurate search is still possible, but integrity requirements are not relaxed. **Registration**: Delete `executionOnly` and trusted concepts; internal product entry points with fixed Provider ID accurate selection. `executionOnly`

### C 12. Enabled, Complete, Executable, Selectable

**history confusion**: Old services often use a `enabled` or availability while assuming full configuration, account availability, selection visibility and execution eligibility. **current fact**: Resolver split save `enabled`, issues, `executable`, `selectable`; Settings keep incomplete items, and the Registry only receives executable items. The four facts are coming together. Configuration incomplete can be saved but not available; accountplanstate cannot delete Provider configuration from the settings page.

### C 13. Built-in and renamed Personal model

**History Expression**: Once a model of addictive conflict is written, all the characters are isolated. ** Clear ruling**: Built-in is still running when users request Built-in to be renamed to Custom. **current fact**: Resolver rebuilds the Built-in and then discards the Personal members with the Built-in name. **Ruling**: Built-in wins; conflicts do not drag the Provider, nor do they allow Personal Identity to cover the Built-in.

### C 14. Reasoning Compatibility with specific model hardcoding

**History statement**: `magic_name`, ox-alpha, GLM specific cases, `adapterCompatibility`, `reasoningReplay`, etc. have been or are proposed to be configured. ** Clear ruling**: All the models with the same model-identification reasoning with the same intensity of production are out of code; `reasoningReplay` and Compatibility are completely deleted. **current fact**: Logical level is projected directly by the Option itself's restricted CEL `map(value)` field to the final original Request Body; formal Schema rejects the old `reasoningMapping` field. **Registration**: Write the specific model difference as a declaration Model Rule; Runtime/Adapter does not patch the Model ID. `optionSpecs.reasoningLevel`

### C 15. Input and output format

`modalities: { input: string[], output: string[] }`, followed by the flat `supportsImages/Pdf/Video`, ultimately ruled to be nested snake_case property. **current fact**: Config, Registry, Protocol and Model Unified using `properties.input_format/output_format`; PDF/Audio entering static fact, PDF continue running gating, Audio not yet encoding entry point. **Registration**: The old field can only appear in a one-time importer/historytestinput, not a formal fact.

### C 16. Model Intermediate mode: ModelRef, ConnectionPort, Capability DTO

**History Description**: The old CLI design and trajectory documents still describe a lot of `ModelRef`, `ModelConnectionPort`, Catalog capabilities. ** Subsequent ruling**: Toodo 01, 02, 04, 05, 08, 14, 16, completed retirement from the military. **current fact**: Public execution objects are not changed Model, Factory from the official Registry create; media and optionread Model structure itself. **Registration**: The old CLI design/trajectory only describes history and cannot be used as the basis for the existing Provider Refactor interface.

### C 17. `Document`, Snapshot, Envelope whether to delete

**history misconception**: The concept of delete document is sometimes extended to include no snapshots or version files. **current fact**: The domain only needs to read Config Snapshot and Registry Snapshot to guarantee atomic release; Repository/remotesync needs version overlay. They are not re-editable Config DTO. **Registration**: Delete is the intermediate state of the surplus domain, not the immutable snapshot and physical version information required by atomic nature.

### C 18. Registry refresh whether revision handshake is needed

**history scheme**: After submitting a Host save, send the revision to the Agent and wait for the observed revision. Users see this as too abstract and tend to test the host directly. **current implementation**: Source/Registry self-readconfiguration of various Environment; connectionontest running official Host Registry/ModelFactory; Worker watcher with failure self-healing; Built-in and Account revision in Registry Service matching atoms. **Registration**: No Registry Snapshot or general revision handshake is introduced across the process. The entry point must wait for the official refreshresult of this Environment.

### C 19. settings page whether to read Account Overlay

**History Description**: Some UI designs have Account Overlay, Plancard and Provider configuration written directly into the Renderer, or even have entitlement state control model areas. ** Clear decision**: settings page reads only the final Provider Settings View; planstate independent projection. ** Implementation Results**: The Todo 32 has been completed in `e01862000f`. Team/Individual details are resolved accurately from Provider Settings View by `providerId`; planstate no longer controls the configuration zone and whether the modelist exists; `not-allocated` and `credential-unavailable` become explicit pagestates. **Registration**: This boundary has entered into the current reality; plan projections can no longer reverse as Provider configuration authority.

### C 20. Endpoint/API Schema whether displayed on the Account page

**history conflict**: General settings design requires Built-in Endpoint/Schema to be seen but read only; the latest decision of the Todo 32 states that Individual/Team Coding Plan pages should be pagehide to them. **Ruling**: General Built-in still shows only read connection facts; Individual/Team is the exception to show product. The field has never been used from Effective Config delete, Runtime continue.

### C 21. settings Feedback location

**history conflict**: The old `settings.md` once was written as the bottom of the page/viewport toast; subsequent feedback explicitly required the bottom of the Provider details column on the right, using banner style, to replace the old state with a new state. **current fact**: Recent Bugfix/Todo has been closed for feedback by details. **Ruling**: The core design uses the banner at the bottom of the Provider details column; this is only interactive projection, without changing configuration authority.

### C 22. `modelContextBudget.strategy` with the so-called Official Runtime Config

**History discussion**: All fields in remote `/client/configs` have been attempted to be included in the Provider Config, or the newly created Official Runtime Config. ** Clear decision**: The field belongs to the Agent parameter/product gradual rollout, is not related to model static configuration, the wheel is stationary, nor does it create a new configuration domain. **Ruling**: Not included in Provider Refactor.

### C23. Remote Provisioning

**History program**: Some closing programs list local to remotesync, remote edit and login as unfinished items in the Provider reconfiguration. ** Clear ruling**: Remote Provisioning is an independent product capability, not part of this restructuring. **Ruling**: Provider only specifies that each Environment execute has its own source of facts, and does not define how configuration is distributed across the Environment.

### C 24. Built-in integrity by who is responsible

**history dispute**:Todo 18 / 19 discussed the fact that the client has a lot of static integrity blocks, which users think are difficult to maintain, and that the releaseers may be responsible. ** Clear decision**: Not extended validation of completeness; the history discussion of the Todo 19 has been abandoned, and a new release blocking task is needed in the future. **current fact**: Schema,Resolver and existing Built-in integrity test Protect current to execute contracts; no newemoterelease workflow. **Registration**: Existing running integrity continue to be retained; stronger release restrictions must not be written into existing designs before they are discussed.

### Start Independent Provider with existing single connectionsemantics 25

** Old expression of conflict**: Start/Individual/Team shared only current, Start selection mapped with currentplan. The discussion also included virtual single entry points, cross-brand mapping, full selection migration, upgradeconnections snapshot, multiple providers' overall default notifications and additional authentication and competitive validation. These candidates cannot be the final contract.

** Subsequent user decision ((2026-09-16))**: Keep the two Start IDs, the Unified Name and their brand logo, and leave the existing spectrum group; details only remove the connection/disconnect. Keep current, allowing Start to coexist with current payment connections; Start to be strictly parsed as origin, keeping the pay interval mapped; JWT to reuse login, account betting mode along the status quo. The user explicitly refuses to migrate, adding an optimization bar: a quota-compatible and thought-compatible model Start is recommended only when user submits/createsaves; Subagent explicit modelsave is included, and the immediate run is ultimately excluded. Preferred cross-entry point, restart and become effective with the Host phone, not account cloud sync. In the event of a failure, the quota is retained and the national connection notification is only processed for payment plans.

** Implementation of previous code/test facts**: current, public account mapping and Start requestauthentication have previous connection constraints, settings navigation has connection side effects. The normal session rewrites this selection when the submit starts and the draft rewrites after the accepted; thus, the old session long-term rest Start window is invalid. Automation is a fixed run only, apparently Subagent does not change long-term configuration; no migration is not the same as the old valid behavior. I 27 /MP-R 03 The actual injection is Recent, assert back to Configured Default, and cannot use the old Start→Team matrix to describe the need for migration in normal Session. The first is the [Research](../research/todo154-start-plan-independence-impact.md).

** Final ruling**: Target enters Design V 2 § 4.5, with the full implementation boundary to [Todo154](../steps/todo-154-start-plan-independent-provider.md). Preserving existing data and analyzing it according to new semantics; not new migration mechanisms, not rewriting history, not cancelling maps; not stealth selection paid model. The Commission has also announced the withdrawal of the above expansion plans. The user then executes Todo 154 and complete review following [Start specifications](../../../zai-start-plan-provider.md) authorization; the rest of the content of the 101 continues to be deferred. The official behavior sync to 2026-09-16.

**owner and completion conditions**: ToDo 154 is responsible for the implementation of state/authentication/mode selection/navigation, submit recommendations, preferences and failures feedback with desktop/mobile/worker regression. The 17 test prior to implementation was only historical evidence. The independent current/JWT, Start, accurate identity analysis, independent navigation and four-entry point submission recommendations have been implemented; no data migration has been added. Directional single measurement, Pro admin SSH Electron, real run and review result unified record in Todo 154 § 8, not identifying narrow-screen simulation with physical phonesverify.

### C 26. full access approval box whether to modify the permissions that have already been received

** Old expression**: [Todo71](../steps/todo-71-persistent-composer-draft-and-submission-state.md) and [Todo151](../steps/todo-151-independent-plan-state-draft.md) requested Submission to retain the original configuration after enlistment, not for draft or approval of the result rewrite.

** Subsequent ruling: 2026-09-17) **: The user specifies that only the new permissionapproval box contains the full access to the synccurrenttask,Composer and all queuemessage to be executed as `mode=yolo`; the respective `planEnabled` and other fields remain. The regular Composer menu is still draft-only.

**current fact**: The instant switching command is still used by Bot,automation and compatiblepath; `app.setMode()` also writes the project permission preference, only passes yolo to close Plan, and no updatequeue or response has been approved. The Plan close of the shared unification function has been performed by the minimum iteration, and the approval of the new behavior has not been achieved.

** Final ruling**: Added approval exclusive explicit permissionupdate exception, not overturned model selection freeze, Plan independent, ordinary queue consumption or draft owner. The client-oriented sync response draft is coordinated by Agent with taskpermission, full targetqueue and current responses; does not inherit the side effects of projectdefaultwrite, does not comprehensively modify the old request into unified semantics.

** Completed state**: Fulfilled by decision, acceptance has not yet been fully received, owner is [Todo158](../steps/todo-158-permission-dialog-full-access-and-queued-mode.md). SQLite,Runtime,broker,V 4 with Composer regression evidence and baseline failure see section 9; the entire link shared-host of the mobile phone is still unverified and will not be considered pending case as official access.

## 5. Grade of use of old materials

### 5.1 Can be used as evidence of existing design

- The two-way structure and core principles of the `design/design.md`, which have not been modified by this table;
- Currentfield contracts of `design/registry/configuration.md`;
- `design/model/input-output-format.md`;
- `design/registry/model-membership-and-enablement.md`;
- The final decision of the Todo 21, 23, 26, 28, 29, 32 was given by the General Court of the United States.
- The current Schema, Resolver, Registry, ModelFactory and test.

### 5.2 Can only be used as evidence of history

- M 1 4 Implementation logs and documentation for the implementation of the project;
- Todos 00–10, 12–14, 16–18, 20, 24, 25, 27, 30, 31;
- Bugfix 01–06;
- Provider MR review, architecture conformance review;
- Research and dogfood records.

These documents can explain why delete an abstract, but the phased Schema in which it is found cannot cover subsequent rulings.

### 5.3 Is clearly replaced by key materials

- Model visibility in Todo 03: replaced by Todo 21;
- The 4: replaced by the Todo 24 / 26; `request-auth/accessId` 02 07 14 15
- The `execution-provided + executionProtocol` of Todo 24: replaced by Todo 26;
- `Official Config`, old flat paving capability and `accessId` draft: designed in Todo 10, input output format and replaced by Todo 24 / 26;
- The old CLI v 2 ModelRef/Capability document: replaced by the actual cleanup of the Todo 00 with the 16;
- Settings Global Toast: Substitute by the subsequent virtual interaction decision.

### 5.4 Is not yet in the realm of reality

- The old candidate for Todo 154: Virtual Provider, cross-brand mapping, full migration and new authentication barrier has been withdrawn; current implementation and veriy are set to Todo 154 § 8;
- Todo 11: Draft;
- Todo 11 A: to be executed;
- Todo 15: Abandoned and no longer as a standalone execution item;
- Todo 19: Abandoned and no longer as a standalone execution item;
- Todo 22: Draft;
- The fact that the research report has not yet implemented a built-in model is expanded;
- Project that has not been completed in E 2 E, real account, official package and cross-platform verification.

## 6. Completion of the evidence and the remaining audit

### 6.1 Todo 32 The proof is complete

Todo 32 has already submitted to `e01862000f` and has completed the filestate update for. The report shows that the government has not yet implemented the measures.

- planstate no longer controls the existence of the Provider/model configuration area;
- The team/individual model is from Provider Settings View;
- Team modelcontinuesupport has both sort, turn on and personal model config edit;
- Endpoint/API Schema only hides the product UI and the configuration remains the same when running.
- loading, not explicitly assigned, credential unavailability and requestfailure are no longer being pushed back and forth by showing the documentation.

The veriyresult of its record was to pass the Provider UI-directed test 220, the full-unit testfile 1470 and the 12480 testbar, and the root `typecheck`, `lint`, the modified file format check and `git diff --check`. The evidence shows that implementation has already occurred; the real Team account and formal package experience remained releaseverify, without reversing the design state.

### 6.2 Staging is finally integrated

The current and staging are very different. Finally, before merge, the product should be buttoned invariantmigration string instead of stacking out the old code to keep the string review staging.

1. Start/Individual/Team/API Key explicit selection into Account Overlay and real Model create;
2. The connectiontest will not fail due to the very small output token budget.
3. pending/unknown Rights shall not be misreported as not being distributed;
4. The new business/UI features of staging do not reintroduce the old Provider Service, family runtime filter, capability DTO or specific model hardcode.

### 6.3 Releaseverify

Existingautomation has proven to be a major area of agreement, but the following are still on-lineverify rather than design gaps:

- The real API key, Start, Individual, Team, Off-Peak request;
- Built-in path in desktop/CLI official products;
- The following is a list of the most commonly used personal config importers for macOS, Windows, Linux, and history.
- Config update, restart and cold start;
- Delayed man-made E 2 E with container environment banned.

### 6.4 Is a field similar to non-provider config

The entire warehouse is still searchable for the names `planKind`, `productId`, `modalities`, `supportsImages`, `ModelRef` and so on. The first is that the regression cannot be determined by a string:

- The `planKind/productId` in the account, Subscription, Usage protocol is the legitimate business field.
- `modalities` in the legacy importer/test fixture is a compatible input;
- The `supportsImages` in the Adapter Local Conversion Helper can be a function parameter, but must not be a second Active Model capability authority;
- `ModelRef` in the CLI history design/trajectory is a document remnant, not a current production interface.

The mechanism of zeroing must limit the formal Provider Config, Registry, Model and Runtime authority paths to avoid misrepresenting the legitimate concepts in other areas.

## 7. Follow-up maintenance format

The new contradiction is to add a `Cxx`, which at least says:

1. The old expression of conflict;
2. The following clear decisions;
3. The current code/test facts;
4. The final decision;
5. If not completed, mark the owner Todo and verify conditions.

The history documentation is not, in principle, a rewrite of the addiction as if it knew the final answer. The original trace, preserved in this text, is preserved to meet the existing design clarity and historical audit reliability.
