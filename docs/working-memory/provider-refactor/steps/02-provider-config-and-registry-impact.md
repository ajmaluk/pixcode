# M2 Provider Config / Registry Impact Brief

> State: History of the implementation of the contract
>
> Scope: M 2 Impact, boundaries and test connections when the first pure field cut is started
>
> This document retains the planning evidence at the time, so the current state of the 2 is not represented by the [`02-provider-config-and-registry.md`](./02-provider-config-and-registry.md) currentstate. Current implementation state see [`02-provider-config-and-registry-cleanup.md`](./02-provider-config-and-registry-cleanup.md), remaining retired items see [`../design/registry/registry.md`](../design/registry/registry.md), current design see.

## Feature Summary

| Field            | Value                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Build a host, worker, prompt CLI and TUI replicable Provider configuration resolution and Registry core area                            |
| Capability       | Provider registry, model capabilities, model selection option source                                                                    |
| Change layer     | option-source, validation, persistence boundary                                                                                         |
| Operating mode   | planning                                                                                                                                |
| Primary seeds    | `IModelProviderService`, `ModelProviderConfig`, `ModelConfigSelect`, Workspace Model Catalog, M1 `Model` contract                       |
| Out of scope     | The user interface changes, physical configuration storage, watcher, account network requests, submission, adapter, remotesyncmigration |

## UI Surface Matrix

The user interface is not accessible. The following table records the consumption limits that must be maintained when access is continued.

| User scenario       | UI entry                                          | Shared implementation                                    | Display/draft owner             | Default/inherit source                            | Validation/gating                    | Commit action                             | Authority/persistence                  | Mode boundary                       | Must remain isolated from               |
| ------------------- | ------------------------------------------------- | -------------------------------------------------------- | ------------------------------- | ------------------------------------------------- | ------------------------------------ | ----------------------------------------- | -------------------------------------- | ----------------------------------- | --------------------------------------- |
| edit Provider       | Model Provider Settings                           | ProviderConfigResolver; future settings facade           | settings page draft             | Official + Personal + draft overlay               | Resolver issues                      | Config Service save in the future         | Personal Provider Config               | Host and Environment                | The first is the "Agent Loop".          |
| selectionmodel      | Conversation/Automation/Subagent/Repo Wiki picker | Registry View; each Surface organizes its own candidates | Each of the Surface's own draft | Each Surface has its own default/inheritance rule | Registry only offers optional models | The Surface has original submission links | Selection Owners                       | Local/remote Registry independently | Other Surface's draft and commit sink   |
| The execution model | Core Worker / Prompt CLI / TUI                    | Registry lookup; followed by ModelFactory                | Agent Loop                      | Submission/Session ModelSelection                 | Registry Selection validation        | create Model                              | The Environment Registry of the Worker | Worker is not relying on Renderer   | Host draft,App Recent,settingspagestate |

## Shared And Divergent Behavior

| Concern              | Shared across surfaces                            | Deliberately different                                                                    | Why it matters for this change                                   |
| -------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Option source        | ProviderConfigResolver and Registry View          | The settings page also requires invalid and explicit Personal values                      | Registry can't keep the grey unusable model for settings page    |
| Validation           | Schema, three-layer overlay and full validation   | AccessId authentication, quota, network error are still processed by executing links      | Registry does not accept account permission judgement            |
| Commit effect        | No, not at all.                                   | Settingssave, model selection, Agent execute each to keep the original owner              | Shared analytics can't unify the semantics of different products |
| Persistence/recovery | Config type and ordinary object sequencing format | The physical files, remote services, caches and watcher are determined by Source Service. | The purely domain packs do not have IO                           |

## Feature Relationships

| Rank           | From                     | Semantic edge           | To                           | Condition                                 | Why inspect it                                             | Evidence                                                               |
| -------------- | ------------------------ | ----------------------- | ---------------------------- | ----------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| must-inspect   | Provider Config          | resolves-through        | ProviderConfigResolver       | All entry points                          | Avoid using a host/worker overlay/filter                   | Working Memory registry design; `packages/services/src/model-provider` |
| must-inspect   | ProviderConfigResolver   | publishes-valid-view-to | ProviderRegistry             | Static facts complete and allow selection | Registry only contains binding candidates                  | `design/registry/registry.md`                                          |
| should-inspect | ProviderRegistry         | options-from            | Selection of models Surface  | Subsequent UI access                      | Share candidate sources but not share draft/commit         | feature graph `capability.model-selection`                             |
| conditional    | ProviderRegistry         | creates-model-through   | ModelFactory                 | M 2.4 is up.                              | This batch does not create the execution model             | `design/registry/model-creation.md`                                    |
| invariant-only | Registry update          | must-not-mutate         | Created Model/Activity Loop  | All the processes                         | The new configuration only affects the later model created | `design/registry/runtime.md`                                           |
| invariant-only | Provider domain packages | must-not-own            | file/network/account runtime | All the patterns                          | Keeping the core of the field IO-free, independent test    | The user confirms the M 2 boundary                                     |

## State Owners And Commit Sinks

| State/fact                      | Draft/display owner     | Authoritative owner                                    | Commit command/service   | Persistence/cache                                     | Evidence                          |
| ------------------------------- | ----------------------- | ------------------------------------------------------ | ------------------------ | ----------------------------------------------------- | --------------------------------- |
| Official/Personal Config Object | Source Service          | Config Source for the Environment                      | Config Service followed. | Current v 2 config / management services; M 5 refined | M2 design                         |
| Account Provider Access         | Account Service         | The following is a list of the countries of the world: | Link to account refresh  | Source has a cache of its own                         | M2 design; plan entitlement graph |
| Effective Provider resolution   | Resolver returns value  | Can reconstruct derivative facts                       | No, not at all.          | The lack of persistence                               | M2 design                         |
| Registry View / index           | Registry in the process | Current Registry examples                              | `replace()`              | Just memory                                           | M2 runtime design                 |
| Surface draft / Selection       | Surface products        | State owners                                           | The command/service      | The same thing happened in the past.                  | feature graph surface edges       |

## Must-Preserve Invariants

| Invariant                                                                                                                 | Surfaces/modes               | Proof needed                                   | Evidence                                            |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| Official key to keep official order; Personal-only key to add personal order                                              | Config, Settings, Registry   | Overlay single measurements                    | configuration design                                |
| ConfigOverlay is recursive, the normal field is replaced overall, the input is unmodified                                 | All the consumers            | Unit test                                      | configuration design                                |
| Account Source only generates the third layer ProviderConfig for the account type; API Provider does not have that layer. | Host/Worker/CLI/TUI          | Resolver single-use testing                    | registry design                                     |
| Registry only release complete, enabled, statically available model                                                       | Modelselection and execution | Resolver/Registry single test                  | Confirmed product conclusions                       |
| Registry Replace View without changing the old View/Model that the caller already has                                     | Loop of activities           | The only way to do this is to take a snapshot. | runtime design                                      |
| This batch of code does not read, write, or make network requests, and does not rely on UI/Services/SDK.                  | All the processes            | The reviews                                    | The user confirms the boundaries of the pure domain |

## Codegraph Evidence

Current environment has no codegraph tool that can be called, and seeds of the skill-defined return function diagram declaration are verified by the `rg` direct call, with depth limits to 2.

| Seed                                           | Query                     | Direct callers / key path                            | Depth | Interpretation                                                                                                             |
| ---------------------------------------------- | ------------------------- | ---------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------- |
| `IModelProviderService`                        | declarations / callers    | Settings,modelselection hook,Host registry snapshot  | 2     | Current service mix configuration, Registry and runtime projection, followed by step-by-step access to new domain packages |
| `ModelProviderConfig`                          | references                | shared schema, services storage, protocol projection | 2     | The current full copy structure is the migration input, not directly the new overlay type                                  |
| `ModelConfigSelect` / `buildModelSelectGroups` | graph seeds + references  | Conversation, Automation, Subagent, Repo Wiki        | 2     | The candidate sources are shared, and the draft/commit must be separated                                                   |
| M1 `Model`                                     | declarations / references | Core, Bootstrap, Adapter wrapper                     | 2     | M 2 - A does not change the execution contract; M 2.4 is the ModelFactory                                                  |

## Graph Drift Candidates

| Candidate                       | Live-code evidence                  | Missing/stale graph relation                          | Proposed follow-up                                                                      |
| ------------------------------- | ----------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Purely Provider domain packages | This is the new `packages/provider` | `capability.provider-registry` is not yet a code seed | After the code is landed, add the package seed to the existing capability/service node. |

## Graph Delta

| Status    | Node/edge                                                                  | Semantic reason                                                                | Evidence                             | Action                                            |
| --------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------- |
| confirmed | `capability.provider-registry` Added `packages/provider/src/index.ts` seed | The new package carries the core of the shared Config/Resolver/Registry domain | User confirmation and implementation | After updating graph seed, no new product surface |

## Unresolved Questions

| Question                               | Candidate answers                                                                       | Scope difference                                                                                      | Owner                            |
| -------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------- |
| `reasoningMapping` Final static scheme | Continued current compatible architecture / Adapter theme after formal structure change | Do not block Properties, Option Specs, Resolver and Registry; block full access to M 2.4 ModelFactory | The following Adapter design     |
| Source failure release policy          | Save the last-known-good / release part result                                          | It is a source and a registry service assembly, not a registry.                                       | M 2 Implementation and Follow-up |

## Planning Handoff

| Item             | Destination                          | Status     |
| ---------------- | ------------------------------------ | ---------- |
| Spec update      | `02-provider-config-and-registry.md` | complete   |
| Case catalog     | The following accepted cases         | complete   |
| Coverage matrix  | Purely field packaging               | complete   |
| Decision backlog | M 2 step Unresolved                  | complete   |
| E2E handoff      | No UI/protocol behavior changes      | not-needed |

## Clarification Log

| Round | Question                  | User answer                                                             | Boundary fixed                            | Follow-up needed |
| ----- | ------------------------- | ----------------------------------------------------------------------- | ----------------------------------------- | ---------------- |
| 1     | Where to Share Code       | Newly built purely field packages                                       | Host/Worker/CLI/TUI shared implementation | no               |
| 2     | JSON and Runtime Form     | JSON/RPC Normal Object; ConfigOverlay Class + Ordered Map after parsing | Sequencing and running time boundaries    | no               |
| 3     | Account Personal override | Settings page expected does not provide partial interaction             | Resolver is easy to code UI policy        | no               |
| 4     | Registry without IO       | Yes; Source Service is responsible for IO, Registry and Memory View     | Ownership of IO                           | no               |

## Boundary Decisions

| Boundary              | Decision                                         | Includes                                             | Excludes / prunes                                                               | Source      |
| --------------------- | ------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------- | ----------- |
| M2-A                  | Config + Resolver + Memory Registry              | schema, overlay, order, filter, issues, index, event | storage, watcher, account request, UI, ModelFactory                             | user/design |
| Registry availability | Only models with full configuration and enabled  | Complete, enabled, three-tier Provider Config        | AccessId, whether it can be authenticated, network health, quota, instant token | user/design |
| View ownership        | Registry Atomic substitution is not changed View | New query with new view                              | Modify the old View/Activity Model                                              | user/design |

## Accepted Cases

| Case ID          | Setup                                                                      | Action                 | Assertions                                                                              | Evidence layers  | E2E status |
| ---------------- | -------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------- | ---------------- | ---------- |
| M2A-OVERLAY-01   | Official `[A,B,C]`, Personal `[Y,C',X,A']`                                 | overlay                | The result is `[A',B,C',Y,X]`; input is unchanged                                       | unit             | not-needed |
| M2A-OVERLAY-02   | The following is a list of the most common types of data.                  | overlay                | Config by field inheritance; array/record overall replacement                           | unit             | not-needed |
| M2A-MODEL-01     | Official/Personal Multiple Regex Rule                                      | resolve model          | Full-series matches; after-hit rule covers the front rule                               | unit             | not-needed |
| M2A-ACCESS-01    | API and Account Provider exist simultaneously                              | overlay Account Config | Only the access id/models of the Account Provider are matched; API is unchanged         | unit             | not-needed |
| M2A-VALID-01     | Incomplete, disable, complete Provider/model                               | resolve                | Registry View contains only full enabled items; issues are reserved for Resolver result | unit             | not-needed |
| M2A-REGISTRY-01  | Registry has held v 1                                                      | replace v2             | revision/event update; the old v 1 snapshot remains unchanged                           | unit             | not-needed |
| M2A-SELECTION-01 | Provider/model present or missing                                          | validate               | Returned to stable success/errorresult                                                  | unit             | not-needed |
| M2B-SOURCE-01    | Config/Account Source has a current snapshot                               | service start          | Read;release a full Registry Snapshot after subscription                                | unit             | not-needed |
| M2B-REFRESH-01   | Source update for the read v 1 during the 2                                | source invalidation    | The release of the game is now available on the 2.                                      | unit             | not-needed |
| M2B-REFRESH-02   | Both Source revisions remain unchanged                                     | Repeated invalidation  | No rebuilding of View, no adding Registry revision                                      | unit             | not-needed |
| M2B-FAILURE-01   | The next time I see this, I'm going to see the next source readfailure. 1  | source invalidation    | v 1 remains available; reportrefresherror; subsequent success can be restored to v 2    | unit             | not-needed |
| M2C-SETTINGS-01  | Official, Personal, invalid and Account filters                            | project settings       | Returns Personal, Effective, Problem and Markup                                         | unit             | not-needed |
| M2C-SELECTION-01 | Settings still contains unrelease items                                    | project selection      | Selection View only includes Registry-released Provider/Model                           | unit             | not-needed |
| M2D-CONFIG-01    | Official or Personal Source update                                         | config source event    | Config Service notifies Registry read two routes to the latest snapshot                 | unit             | not-needed |
| M2D-CONFIG-02    | Settings save, delete or rearrange Personal configuration                  | repository update      | Only modify the Personal layer within the atomic boundaries of the Repository           | unit             | not-needed |
| M2D-CONFIG-03    | Save the exact Provider/Model ID with the normal metric                    | settings model save    | Accurate rule translations; unintentional matching of other IDs                         | unit             | not-needed |
| M2E-MIGRATE-01   | The new Personal Config file is missing, the old configuration is missing. | repository read        | Import, validation and atomwritecurrent schemaVersion file                              | unit/integration | not-needed |
| M2E-MIGRATE-02   | Personal Config is an old schema version supported by the                  | repository read        | The next version is a step-by-step migration and rewriting the latest version.          | unit             | not-needed |
| M2E-MIGRATE-03   | Fileversion is higher than current program support                         | repository read        | Reporting and not covering the original file                                            | unit             | not-needed |
| M2E-MIGRATE-04   | Old configuration conversion or new file atom write failure                | repository read        | Retrieved and retained old files; not released half-migration Snapshot                  | integration      | not-needed |

## E2E Handoff Notes

- Provider fixture: not-needed
- File-system fixture: not-needed
- Timing strategy: synchronous pure-domain unit tests
- Docker preset: not-needed
- Review risks: current production link is not yet accessed; subsequent access must be rescaned to Host/Worker/remote impact scan
