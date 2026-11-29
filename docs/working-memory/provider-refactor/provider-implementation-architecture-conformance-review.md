# Provider implementing architectural consistency review

## The document state

- State: Draft discussion
- The following is the list of the most commonly used names for the name of the country: `bcb119437370b74b6460b89975afae2ef5cdea33..6ddf899d6863d7cdede91a47fa6d718541284326`
- Subject: Production achievements submitted by Provider Refactor
- Excluded from this range: previously existing code cleanup, M 4 Model Execution Cutover, currentworkspace unsubmitted changes, remote configurationsync product capability
- Purpose: recordcurrent achieves consistency of relatively established Design, structural bridges and discretionary boundaries; this article does not directly approve the final scheme

Clean clean clean can be understood as code style, file size or subjective cleanliness. This article uses a string of structural consistency checks to ensure that the state attribution, overlay sequences, source/repository, registry, facade and account boundaries have been implemented.

## The split with the old code cleanup review

Current also has another review focusing on the old code-based version of Cleanup. The two review roles are as follows:

```text
Old code cleaning up review
└─ The old implementation, the old entry point and the compatible chain that existed before the baseline

This review
└─ Provider Refactor new code
   ├─ If you want to express your target directly Design
   ├─ The new border is a long-term reasonable Adapter
   └─ Whether to repackage old issues into new bridge layers
```

This review does not list or plan to delete old code before the baseline. If a new code connection is an old system, this review will only judge whether the new connection is a reasonable temporary adapter, whether it leaks into the target area, or whether it has a clear exit from the boundary; the old implementation of the connection itself is a code cleanup review.

The 2,850 line of explicit legacy/transition glue is used only to illustrate the overall composition of new code and to avoid misinterpretation of statistics, and to avoid cost-reviewing old code. Two reviews can be mutually dependent on each other, but cannot repeatedly acknowledge the same cleanuptask.

## Reviewing the target

The review answers the following questions:

1. What are the real targets of the new production code?
2. What are the long-term needs for adapters across processes, sequencing, files and network boundaries?
3. Which code, while located in the formal main link, is essentially a bridge to the abstract that has not been fully realized?
4. What issues are already in direct conflict with the implementation of design, and which still require product or architectural rulings?
5. What should be deleted, what should be rewritten, and what reasonable boundaries should be maintained?

The review does not judge the file name. A file without the `legacy` or `compat` name may also be a reverse-derived state, a repeated-parallel implicit protocol or a cross-layered add-on; an adapter file may also be a formal component of a long-term target architecture.

## Classification of qualities

| Classification               | Definition                                                                                                         | Typical example                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Targeted Core Implementation | Direct expression of already confirmed domain model and state attribution                                          | Config Overlay, Resolver, Registry, Facade, Account Config Projects              |
| The long-term border adapter | The target architecture still needs form transformation                                                            | The RPC sequencing, node file IO, network API adapter                            |
| Structural bridges           | Reverse derivation, re-analysis or maintenance of exceptions due to lack of authoritystates or abstract boundaries | Effective Personal, UI and `accessId`                                            |
| Migration is on the rise     | Temporary compatible with old format or reserved for old calling parties                                           | The legacy importer, the old Provider store reader                               |
| Mechanical samples           | Not from Design, but from Implementation                                                                           | Config Input/Object/Class, Overlay, `toJSON()`, and the full validation template |

## Current number of judgments

The 19,250 line was previously classified as a core design for the implementation of the. After reviewing the semantics link, the provisional estimate is as follows:

| Classification                                       |     New estimates for the year | Explanation                                     |
| ---------------------------------------------------- | -----------------------------: | ----------------------------------------------- |
| The goal is to achieve the goal.                     | The first is the 14,000 15,000 | The new implementation theme is still           |
| The long-term reasonable border adapter              |   The first is the 1,400 1,900 | Not to be deleted to reduce the number of lines |
| Structural bridges caused by abstract incompleteness |   The first is the 2,100 2,800 | This article focuses on                         |
| Mechanical abstract samples                          |       The first is the 600 900 | Optimized but not structural deviation          |

These are semantics estimates, not exact LOCs that can be calculated by path mechanics. The 4,000 line is officially implemented in the affected code area, but the same file usually contains the correct domain logic and bridge logic at the same time; it is expected that structural bridges can be deleted or significantly reduced by redrawing the boundaries to the 2,100 line. 4,800 2,800

The obvious legacy/transition glue is about the 2,850 line, not inside the 19,250 line. After the merger, the broad term migration or structural debt in the production of new code is approximately 5,000 line 5,700.

## Feature Summary

| Field            | Value                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent | Review the formal implementation of the Provider Refactor and establish a list of issues for subsequent rulings                                  |
| Capability       | Provider Config, Account Overlay, Registry, Settings/Selection Facade, Repository                                                                |
| Change layer     | option-source / validation / commit-effect / persistence                                                                                         |
| Operating mode   | impact-only; recorddiscovery and candidate directions only                                                                                       |
| Primary seeds    | `ProviderConfigService`, `projectEffectiveProvidersToPersonalConfig`, `ProviderConfigDocument`, `AccountProviderService`, `ModelSelectionFacade` |
| Out of scope     | M 4, Model lifecycle, remote configurationsync product capability, queue and restoresemantics                                                    |

## Confirmed target structure

The Provider Overlay order maintains the existing ruling:

```text
PixCode Built-in Provider Config
              |
              v
 overlay Account Built-in Provider Config
              |
              v
Effective Built-in Provider Config
              |
              v
 overlay Personal Provider Config
              |
              v
    Effective Provider Config
```

`Effective Built-in Provider Config` shows that the pixcode built-in is a current account built-in that is actually analyzed and bounded by the result. It is a formal concept layer and Settings only read baseline, without requiring newpersistence objects or independent Source; implementation can keep it as a derivative in Resolver/Registry Snapshot.

The two invariants were created simultaneously:

- Account only deals with Built-in declared account Provider, not read or restrict Personal-only Provider.
- Personal is the end-user coverage that comes into effect after the Account.

## Currentdiscovery

### Settings save link from Effective reverse to rebuild Personal 1

State: `must-inspect`, Design conflict candidate, highest priority.

Current links:

```text
Effective Provider Config
          |
          v
Renderer Clone is complete Effective Draft
          |
          v
saveEffectiveProvider()
          |
          v
Relatively Built-in/Official Calculation Personal diff
          |
          +--> The Special Dismissal Account accessId
          `--> Other Account The results could be Personal
```

The evidence:

- `packages/ui/src/lib/providerSettingsFormProjection.ts` is a complete replica of `effectiveConfig` and model `effectiveConfig` as a form state.
- `packages/ui/src/lib/providerPersonalSave.ts` will hand over the entire draft to `saveEffectiveProvider()`.
- `packages/provider/src/config-service.ts` save only read Built-in/Official Source.
- `packages/provider/src/personal-config-projection.ts` can only be excluded manually. `account.accessId`

The risks:

- Built-in model members returned by the account may be consolidated into Personal when the user modifies the unrelated field.
- Subsequent changes to the account model members will be covered by the entire list of Personal.
- Each time an Account adds a dynamic field, it can continue to add fields to the blacklist.
- The save baseline is not compatible with the Overlay baseline that generates Effective Config.

Within Design, there are also conflicting expressions that need to be resolved:

- `registry/configuration.md` requires Personal to be kept sparse and Effective View not to reverse Personal contamination.
- `registry/settings.md` is written as a relative PixCode Built-in baseline calculation Personal.

The candidate direction, not decided directly in this article:

1. save the full Effective Draft, but the `Effective Built-in Provider Config` calculations are Personal for the same revision.
2. The Renderer or Facade directly submits the scant Personal Intent, no longer reversing the diff to the full Effective Draft.
3. Keep current Built-in diff and continue maintaining Account field exceptions; this program will continue structural bridges and is not recommended as a target mode.

#### The following is the full text of the decision: 2026-08-24

The Bill has been decided in the Official Design and no longer retains the following three options:

- Settings Directly perceives `Effective Built-in Provider Config` with the Smaller Personal Config, submits only the user's actual modified Smaller Personal Overlay; the renderer does not push back Personal from the Effective Config;
- The configuration of a single complete user exposed to continuous total substitution, and the untouched inheritance value cannot be materialised by irrelevant save;
- Provider model members no longer use the three-layered co-covered `models[]`, but instead dismantle the Built-in/Account Built-in owned `builtinModelIds` and Personal owned `modelIds`;
- The name change between the two member fields causes a clear conflict between the two members. The old Personal configuration of the conflict model is not executable, and the Settings,modelselection and modeleditors share the display to diagnose and require the user to rename or delete the Personal model;
- Model Config adds `enabled`, Provider page directly provides activation operations. Built-in ID cannot be deleted, users can use the candidate collection in the `enabled` management ordinary model selection machine.

The official facts are [`design/registry/model-membership-and-enablement.md`](./design/registry/model-membership-and-enablement.md) and [`design/registry/configuration.md`](./design/registry/configuration.md).

### F 2. `Config Document` has entered the Provider domain

state: `must-inspect` has been confirmed to be inconsistent with Design.

Design specifies: Config Map, Rules and Effective Config are domain objects; `schemaVersion`, JSON extras, file names and migration are for Source/Repository.

The current implementation is open to the public:

- The `packages/provider/src/config/document.ts` in the `ProviderConfigDocument`;
- The `packages/provider/src/model-selection-config.ts` in the `ModelSelectionConfigDocument`;
- Return the Personal projection function of `ProviderConfigDocument`;
- Node Repository, Official Source and Importer around the Document.

Version migration, JSON validation, backup and atomic writing are long-term persistence capabilities. The problem is not that these codes exist, but that the Repository envelope is shaped as a public object for the Provider Domain.

The candidate target boundaries:

```text
Provider Domain
└─ ProviderConfigMap + ModelConfigRules + Layer Update
                    |
                    v
Repository Boundary
├─ schemaVersion
├─ JSON envelope
├─ migration
├─ backup
└─ atomic write
```

The final form and migration sequence of the public API is the decision-making point, not whether to retain versioned storage.

### F 3. `accessId` is polygonal as a product protocol

State: `must-inspect`, boundary design to be decided.

`accessId`'s stated responsibility is to be a stable, non-sensitive account connection. Current It is also used in multiple contexts:

- Start/Individual/Team Plan;
- Provider Family;
- organization/project;
- Credential key;
- The UI is grouped, tagged and badged.

Current Account Resolver, Request Auth, Team Plan Runtime Key and UI are used to solve `start-plan:`, `coding-plan:`, `team-plan:` and so on. In particular, `packages/ui/src/lib/modelSelectionGroups.ts` decides directly through `accessId.startsWith(...)` to showcase the product.

This makes accessId a transition from opaque identity to a cross-layered string protocol without a centralized type definition.

The candidate's direction:

```text
Provider Config
└─ accessIdStaying Steadyopaque)

Account/Product Facade View
├─ family
├─ planKind
├─ connectionId
├─ organization/project display
└─ presentation label/badge
```

This candidate does not require the plan display field to be added to the Provider Config, nor does it require the creation of a new Registry Source. The issues that need to be discussed are: which existing Service/Facade owns the typed Account/Product projection, and how the request authentication side ensures that only one accessId parser is available.

### F 4. Account last-known-good Using the full atom snapshot ((decided)

Account Built-in Provider Config is an atomic snapshot of the same settings, current accounts, connection selection and rights analysis. Refresh all successes with total release; do not release any new results with any external failure dependence, and continue to retain the entire previous version of the successful Snapshot.

This round is not implemented according to Family or according to Provider local last-known-good. Short-term obsolescence is followed by refreshrestore; dynamic credential is still used by Request Auth and service-end authentication, and cannot bypass authorization because of the display of old Snapshots. The whole snapshot semantics is simpler than mixing multiple parsing iterations, and does not require maintenance of account iterations, selection revision and dependence on fault scope.

The current `unknown + previousProviders`'s individual Provider branch belongs to a semisets of restore mechanisms that overlap with targetemantics; the modification of the Account Resolver by the Todo 07 can be simplified by hand, but without creating a separate task for fault isolation.

### F 5. The View of the Selection Facade is inconsistent with the validation boundary

State: Resolved and entered [`steps/todo-12-model-selection-validation-boundary-cutover.md`](./steps/todo-12-model-selection-validation-boundary-cutover.md).

`ModelSelectionFacade.getView()` filters the hidden Provider, but `validate()` directly commissioned the complete Registry. Therefore, users cannot see hidden providers in the candidate view, and they can still use user's Facade validation.

This is not consistent with the existing design:

- User candidates and user selectionvalidation are marked with the visible candidates of the Selection Facade;
- Internal product capability with full Registry with accurate IDs.

Furthermore, the call review confirms that the normal UI only consumes View, the main production call for the Face `validate()`, and instead sends a hidden Off-Peak. The final decision is not to keep the user Facade validation: delete Facade/Service `validate()`, Off-Peak change to internal Registry narrow precheck; all Selection is validated by the current Agent Registry/ModelFactory when the actual submittask,build Model is completed.

### F 6. Provider Runtime composition

State: Draft [`steps/todo-11-provider-runtime-composition-boundary-cleanup.md`](./steps/todo-11-provider-runtime-composition-boundary-cleanup.md) has entered the decision-making process and cannot be implemented.

The following implementations pack up the config/registry lifecycle in a similar way:

- `packages/provider-node/src/provider-config-runtime.ts`
- `packages/provider-node/src/provider-registry-runtime.ts`
- `packages/services/src/model-provider/providerRuntime.ts`
- `packages/services/src/model-provider/providerConfigRuntime.ts`

The filepath injection, watcher, RPC Facade and Account Source are all reasonable boundaries. The problem is that the Empty Account Source, start/dispose, ready promise and Config/Registry assembly are repeated.

Further code review confirms that the four layers correspond to two different true combination roots: the host is responsible for Settings/Selection, the agent process is responsible for ModelFactory/execution; the two sides each have a Registry that is the correct boundary. The draft records candidate directions for shared Node Config resources plus two explicit combination roots, while retaining alternatives such as the current structure and Unified Runtime, pending a decision on each item.

`dispose()` is also responsible for Model Selection Repository and is in Standalone mode management Credential subscription; Protocol entrypoint calls directly to the inner layer `runtime.dispose()`, bypassing the outer layer Repository cleanup. The draft phase is only recorded and not modified by hand. `startProcessProviderRegistryRuntime()`

### F 7. Physics `official` name is still extended to the domain API

State: Resolved and entered [`steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md`](./steps/todo-10-pixcode-builtin-provider-config-naming-cutover.md).

The current `officialProviders`, `officialSource` and `OfficialProviderConfigSource` are still in existence in large numbers. The field semantics is unified by PixCode Built-in Provider Config.

The domain types, services, Source, facades, variables, physical files, environment variables and SEA assets must be unified in the same switching to `pixcodeBuiltin*` / `pixcode-builtin` semantics. Current branches are not yet online, and no old fields, old paths, alias, fallback or importer are retained.

### F 8. The complete Model Properties are still being distributed as unknowns.

State: `must-inspect`, Design has been defined, to be implemented.

target `ModelProperties` has defined all `support_*` as a required boolean, and the built-in General Model Rule is also responsible for providing the full default. However, Resolver still gave the rare `ModelConfig` type direct release to the Registry after `validateComplete()` success, resulting in a downstream repeated adaptation of a virtually non-existent unknown capability capability capability state:

- Bootstrap Runtime is used to judge and copy field by field with `requireCompleteProperties()` again.
- Selection Protocol `properties` is sent only when the entire field is present, otherwise silently omitted;
- The format of the Protocol is required, but the `PixCodeModelOption.properties` is overall optional;
- Settings Draft is a default replacement for `support_text?? true`, other formats `?? false`;
- The adapter has resolved the model and message conversion continuue to accept the optional `properties/input_format`;
- The old Catalog merge hardcoded true/false when it lacked capability.

```text
Sparse Model Config Rule                    Right
          |
          v
resolve + validateComplete
          |
          +--> continuerelease Sparse ModelConfig  Current root causes
                       |
                       +--> Runtime Revalidation
                       +--> Protocol It can be avoided
                       +--> Settings The default is
                       `--> Adapter optional
```

The target is close to the boundary of the Resolver/Registry release type: Rule and Personal Overlay can be sparse, Effective/Registry Model and Protocol, Active Model, Runtime, Adapter must only see the full boolean. The missing field is configurationerror, not `unknown`; downstream cannot be defaulted or silently omitted.

This does not involve the typeScript `unknown` for open JSON. Legacy importers can still read the old format at once, but only generate the rare Personal Config made up of clear old facts; the missing item inherits the Built-in Rule, and cannot replace the migration default or form a general Runtime fallback. After a compulsory upgrade crosses the compatible window, the unversioned old format importer, parser, catalog dependencies and test are deleted overall. The following is a list of the most commonly used methods of measuring the performance of a computer. [`steps/todo-03-provider-model-ownership-and-property-totality.md`](./steps/todo-03-provider-model-ownership-and-property-totality.md)

## UI Surface Matrix

| User scenario                 | UI entry                            | Display/draft owner                        | Default/inherit source            | Validation/gating                      | Commit action                           | Authority/persistence   | Must remain isolated from                                      |
| ----------------------------- | ----------------------------------- | ------------------------------------------ | --------------------------------- | -------------------------------------- | --------------------------------------- | ----------------------- | -------------------------------------------------------------- |
| edit Provider                 | Provider Settings                   | Renderer - Personal Draft                  | Effective Built-in + Personal     | Facade Preview / Registry completeness | save Personal Overlay                   | Personal Repository     | Account dynamic results cannot be unintentionally consolidated |
| Selection user-visuable model | Model selector                      | The Surface Local Draft                    | Model Selection Facade View       | Selection Facade validate              | Submit your own actions to each Surface | State owners            | Hidden Provider, other Surface state                           |
| Showcase the plan provider    | Model selector / Provider Settings  | Renderer projection                        | Effective Provider + Product data | Account availability                   | No or all product connection actions    | Account/Product Service | UI does not solve the request authentication protocol          |
| Activate the model            | Provider modellist / modeleditor    | Renderer Personal Draft                    | Effective Model Config            | enabled + completeness + conflict      | Save Personal is the most accurate rule | Personal Repository     | No changes to Built-in member or service end authorization     |
| Addressing Model ID conflicts | Provider list / editors / selection | Renderer only displays authority diagnosis | source-aware Model Inventory      | Resolver `id-conflict`                 | Rename or delete Personal items         | Personal Repository     | Do not automatically change the Personal or Selection source   |

## State Owners And Commit Sinks

| State/fact                       | Draft/display owner                                                              | Authoritative owner          | Commit command/service    | Persistence/cache                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------- | ---------------------------- | ------------------------- | ------------------------------------------------------------------------------------ |
| Built-in Provider/Model Config   | Settings View is only for projections                                            | Built-in Config Source       | Product release           | `config/provider/pixcode-builtin.json`                                               |
| Account Built-in Provider Config | The following is a list of the most commonly used terms in the English language: | Account Provider Service     | Account refresh           | process-local last-known-good                                                        |
| Personal Provider/Model Config   | Renderer Draft                                                                   | Personal Config Repository   | Provider Settings Service | current Environment Personal Config                                                  |
| Effective Provider Config        | Facade View                                                                      | Resolver/Registry Snapshot   | Source refresh/rebuild    | The unity of the people                                                              |
| Account request credential       | UI does not have                                                                 | Account Request Auth Service | Each request attempt      | The following is a list of the most commonly used names for the name of the country: |
| User-visited model candidates    | Surface shows                                                                    | Model Selection Facade       | Registry refresh          | The unity of the people                                                              |
| Built-in model members           | Settings View is only for projections                                            | Effective Built-in Config    | Built-in/Account refresh  | `builtinModelIds`                                                                    |
| Personal Model members           | Renderer Personal Draft                                                          | Personal Config Repository   | Provider Settings Service | `modelIds`                                                                           |
| Model ID conflict                | Renderer only read diagnoses                                                     | Resolver/Registry Snapshot   | Source refresh/rebuild    | The unity of the people                                                              |
| Model enabled                    | Renderer Personal Draft                                                          | Effective Model Config       | Personal Rule update      | Personal Model Config Rules                                                          |

## Feature Relationships

| Rank           | From                         | Semantic edge                   | To                         | Why inspect it                                                                                |
| -------------- | ---------------------------- | ------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------- |
| must-inspect   | Provider Settings Draft      | commits-effective-config-to     | Personal Config projection | Current Existence Effective Backlash and Account field leakage risks                          |
| must-inspect   | Account Provider Service     | overlays                        | Built-in Provider Config   | Deciding the Right Baseline for Personal Save                                                 |
| must-inspect   | Account connection identity  | authenticates-through           | Account Request Auth       | AccessId must be stable and centralized                                                       |
| must-inspect   | Account product presentation | projects-to                     | Settings/Selection UI      | UI should not parse authentication identity strings                                           |
| must-inspect   | Selection Facade             | validates-visible-candidate-for | User selection surfaces    | Current validate with full Registry                                                           |
| must-inspect   | Built-in/Personal membership | conflicts-by-same-model-id      | Settings/Selection/Editor  | The same executable identity cannot be silentselectionconfiguration source                    |
| must-inspect   | Personal Model Rule          | controls-enabled-for            | Model Selection Facade     | disabled stayed in Settings but dropped out of the general candidate                          |
| must-inspect   | Complete Model Config        | freezes-properties-for          | Protocol/Model/Runtime     | Rare type leakage leading to multilayer unknown compatible                                    |
| should-inspect | Repository envelope          | serializes                      | Provider Config Layer      | versioning must be maintained but not entered in the domain layer                             |
| should-inspect | Provider Runtime composition | assembles                       | Config/Registry/Facade     | The source of the problem is that it can reduce repetition but not break the source boundary. |

## Must-Preserve Invariants

1. The Provider Overlay sequence is always PixCode Built-in -> Account Built-in -> Personal.
2. Account Built-in only reads PixCode Built-in account Provider, not Personal-only Provider.
3. Personal is end user coverage and remains sparse; unedited account dynamics cannot be accidentally written Personal.
4. Effective Config is not an independent persistence, nor can it be a source of fact for reverse contamination upstream Source.
5. `accessId` is a non-sensitive connection identity, not a model static capability, a service-end authorization result or a UI product protocol.
6. Account requestcredential does not enter Provider Config, Settings View or Persistence Personal Config.
7. Visibility only affects the user Facade; the internal accurate Registry lookup does not introduce the concept of permission or the "receiving" of the user's Facade.
8. JSON envelope, schema version, migration and atomic writing belong to the Repository, not the Provider Domain.
9. Desktop, Web, Mobile and Remote Environment use the Provider Service of their respective target environment; this review does not change the boundaries of existing remotesync products.
10. Model Rule can be sparse; Effective/Registry Model Properties after `resolve + validateComplete` must be complete, and downstream must not maintain capability unknown or complete the default.
11. Legacy importer only migrates to clarify the old fact, not to guess the capability; forcing upgrade across the compatible window deletes the entire unversioned old-formatting import chain, but normal schemaVersion migration continue belongs to the Repository.

## Reasonable Adapter and Prohibited Misrepresenting

The following code cannot be deleted by simply using a watermelon, even if there are more lines:

- Node Repository's file locks, atomic writing, watcher, backup and migration;
- RPC Service projects Config Class as a normal sequentiality object;
- The real business differences between the Account API, Start Plan, Personal Coding Plan, Team Plan;
- Provider Source/Repository interface and process-local Registry;
- The built-in configuration physical materialization under the SEA environment;
- The protocol is run by Schema;
- Config tri-mode overlay and integrity validation.

Config Class, such as `ModelPropertiesConfig`, has a clear mechanical template, but this is the implementation cost of the Declaration Overlay tool, which is not automatically equivalent to architectural deviation.

## Evidence And Limitations

The wheel follows the following pathcheck to the depth of 2:

```text
Provider Settings UI
  -> Provider Settings Service/Facade
  -> ProviderConfigService
  -> Personal projection
  -> Personal Repository

Built-in Config
  -> Account connection resolver
  -> Account Provider Service
  -> Provider Resolver/Registry
  -> Settings/Selection Facade

accessId
  -> Account Config
  -> Request Auth
  -> Product UI presentation
```

The current environment does not provide a codegraph interface that can be called; the direct call party and the state chain use current code, `rg`, target design and test proof verification. Before entering the implementation, a codegraph impact/affected-tests check should be run again, confirming that there are no new calls.

## Graph Drift Candidates

| Candidate                                      | Live-code evidence                                 | Missing/stale graph relation                                                                                         | Proposed follow-up                                                                  |
| ---------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Effective -> Personal Reverse Projection       | Settings Draft and `saveEffectiveProvider`         | Feature graph only records Settings persistence, no record account baseline depends                                  | The following chart is provided by Savesemantics.                                   |
| Account product presentation to solve accessId | The first is the `modelSelectionGroups.ts`.        | The presentation projection is missing between the Provider Registry and Plan Entitlements                           | Confirm Facade owner                                                                |
| Selection Facade hidden validation             | View Filter, validate and assign the full Registry | There is no distinction between visible validation and internal exact validation in the graph.                       | The following graphs are used to confirm API semantics                              |
| Model member ownership / id conflict           | New Design Confirmed                               | The map does not contain any Built-in/Personal members and conflict sides.                                           | Added capability invariant with Settings/Selection edge                             |
| Complete Properties -> Runtime                 | The Registry is still optional/defaultcompatible   | The target edge already exists, but the type boundary for the unclose Sparse Rule to the Complete Model is achieved. | Press the Registry release type and delete the downstream fallback by using TODO 03 |

This article is in the impact-only phase, and does not directly modify the feature graph.

## The decision is to be discussed

### D 1. Personal save authorized input ((decided)

- The Renderer directly submits the rare Personal Overlay resulting from actual modifications;
- Settings View also provides Effective Built-in,Personal and authoritative Effective Config, but Effective is not saveinput;
- The complete exposed configuration item saves the complete substitution value once modified, and the unmodified item is not materialised.

### D 2. save When Account baseline consistency ((Regulated)

Save with Settings View revision; Service applies Personal Overlay on current Effective Built-in, and expired responses cannot cover Update Draft. Account/Built-in model members enter `builtinModelIds`, user members enter `modelIds`, so upstream refresh is no longer required to rebase a shared member list. The renaming is handled by the explicit `id-conflict`.

### D3. Repository envelope API

`ProviderConfigDocument` and `ModelSelectionConfigDocument` need to be confirmed whether they are moving to a private implementation of `provider-node` or retaining a non-domain sequencing helper within the Repository package; neither scheme can continue as a public state of the Provider Domain.

### D 4. Account/Product Typing of the project owner

Selection owner in existing Account Service, Provider Settings Facade or independent product Facade. It is prohibited to encode the semanticscontinue display UI into the accessId, and product UI fields should not be embedded in the Provider Config.

### D 5. Account can restore failure grain ((Regulated)

The first is that the local failure graph is not established. Account Built-in Config successfully generates an atomic release and fails to save an earlier version of the success Snapshot.

### D 6. Selection Facade validate by caller semantics

The decision has been made: user Facade only projects visible candidates and no longer publishes `validate()`. Normaltask is the validation of border authority in ModelFactory build; the accurate validation of Registry directly used by internal products such as Off-Peak, visibility is not a permission or special execution status.

### D 7. Runtime composition

The draft Todo 11 has been created save the status quo, the roots of the two processes, the candidate program and the pending ruling. Current is explicitly deferred; it can be independent of previous semantics rulings, but cannot update the official Design or implement until artificially understood and confirmed.

## Suggested discussion of order

1. D 1 + D 2 is complete; the implementation of the review should be deleted Effective -> Personal Reverse Projection and Sharing of the `models[]` Bridge.
2. D 3: Confirm the sequencing boundary of the field with the Repository.
3. D 4: Confirm Account identity and product projection; D 5 has been decided to be a full atom Snapshot.
4. D 6: Resolved and entered into Todo 12, pending implementation.
5. D 7: The Todo 11 has been saved and is for further restoration discussion, not entering the current implementation sequence.

After each decision, the Provider Design is rewritten, and the test and implementation plan is prepared. This article is responsible for maintaining the review trace and should not replace the final Design.
