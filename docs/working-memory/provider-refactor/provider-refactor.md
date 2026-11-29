# Provider reconfigures working memory

> State: Subject to Closure and Enter Verify
>
> Recently updated: 2026-09-09
>
> Current stage: Core architecture and settings boundaries are landed; arrange Design V 2 with overlineverify

This directorysave provider re-constructed target design, phased implementation and current code research. It is a continuing memory of this macrowork.

## Document entry point

- [Internal Provider Templates and Models Daily maintenance](../../builtin-provider-maintenance/README.md): 2026-10-14 is organized and includes scope, principles, formal/test configuration, current inventory, official data tracking, artificial key verification and delivery processes. Restore history remains in this directory, and real-time maintenance starts from the new entry point.

```text
provider-refactor/
├─ provider-refactor.md
│  └─ currentstate and total entry point
│
├─ design/
│  └─ design.md
│     └─ The evolution of the tree of layered design
│
├─ design-v2/
│  ├─ design.md
│  │  └─ Current Core Design is the only entry point
│  └─ evidence-and-contradictions.md
│     └─ History contradicts evidence and judgments
│
├─ steps/
│  └─ steps.md
│     └─ migration routes, implementation of targets, results and problems
│
├─ plan/
│  └─ plan.md
│     └─ merge, automation, authentic verification and ultimately complete online general plan
│
├─ research/
│  └─ research.md
│     └─ Special research on current code and protocol
```

- [`design-v2/design.md`](./design-v2/design.md) is the only entry point to the current core design.
- [`design-v2/evidence-and-contradictions.md`](./design-v2/evidence-and-contradictions.md) explains how old materials are replaced, current facts and unfinished things.
- [`design/design.md`](./design/design.md) maintains a leveling design in the evolutionary process, and no longer covers Design V 2 in the event of conflict.
- [`steps/steps.md`](./steps/steps.md) introduces the Migration Roadmap, M 1 - M 3 Implementation records and the design and implementation results of the M 4 phase.
- [`plan/plan.md`](./plan/plan.md) Fixed Provider reconfigures to the four stages of the release candidate before the release candidate.
- [`research/research.md`](./research/research.md) introduces specialised research into current code and protocols and references each fact documentation.

## Current stage

- [Todo 156: Start Independent Provider Follow-up Repair and Final Page Decision](./steps/todo-156-start-plan-followup-final-decisions.md):** Implemented and self-assessed, user requested submit push; retained baseline failurerecord\*\*** This article maintains the final range of the Start permanence, state reuse, connection dependence, repair, process retrieval, team pull, plan tag, sub-screen headline recommendations, and balance sharing/refresh on demand/60 second validity recommendations; team data construction governance extension, multi-example quota card maintenance, implementation and veriy evidence; see § 14.

- [Todo 155: Start connection depends on the cleanup and model switching plan](./steps/todo-155-start-plan-selection-dependency-cleanup.md): The first edition of the survey was archived, and the final decision was made later by [Todo156](./steps/todo-156-start-plan-followup-final-decisions.md).

- [Todo 138: the model draft with the model layer](./steps/todo-138-reasoning-level-ui-and-api-defaults.md): Finished; empty UI draft not pre-filled level, Model General Base disabled/enabled, three API General Map will be enabled to be converted to high; retain level and special rule. Source revision 23, merged version is 24;verify see the original and mergerecord.

- [The first is the video of the video game, which was released in the United States on December 15, 2011. 137 5.3](./steps/todo-137-start-plan-glm53-vision-badge.md): Re-regression has been implemented and displayed; only extended shared display scope, retaining image capability and Flash IDs.

M 1 has unified the boundaries of all production model calls `Model` / `ModelRequest`. M 2 has been the source of the common long-term model:

```text
ProviderConfigService
├─ PixCode Built-in Provider Config
├─ Account Provider Config
└─ Personal Provider Config ────────────────┐
                                            ├─> Effective Provider Config
PixCode Built-in Model Config Rules ──────────┤
Personal Model Config Rules ────────────────┘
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
                                  |
                                  v
                           ModelRequest
```

Config Overlay, Registry View, Settings/Selection Facade, ModelFactory and Account Provider request period authentication have entered the production line. Account Config uses independent process protocol sync to local Worker, no longer retrieved from Workspace Registry Snapshot; the old Provider Store only takes on a one-time Personal/Account migrationinput.

M 3 has completed model selection, atom Submission, Guide/Instant, Provider settings page and Model inputoutput format intersections, and deletes the replaced ModelRef, shared variable Runtime modelstate, media capability map and connectivity sidebar.

M 4 has been implemented as designed: the hidden provider is still the complete provider in the Registry, visible only through the default settings page and model selection; the smart account provider uses the `account + family + mode` declaration static access mode and receives dynamic authentication during the request period; the default task uses the same Registry,ModelFactory and Model, without modifying or restoring Session Selection. The phase process is [`steps/04-model-execution-cutover.md`](./steps/04-model-execution-cutover.md); the term phase `request-auth` has been replaced by Todo 26, with the current contract for Design V 2.

## Current progress

| Stage              | Subjects                                                      | state                                                        |
| ------------------ | ------------------------------------------------------------- | ------------------------------------------------------------ |
| M0                 | Macrostatic architecture and maps                             | The first round is completed                                 |
| M1                 | Model and ModelRequest                                        | 2006 has entered the staging                                 |
| M2                 | Provider configuration, Registry and Model create             | Finished as the base cut of the M 3                          |
| M3                 | Provider architecture switching and Model format intersection | It's finished.                                               |
| M4                 | Model execution chain, time-to-work with Subagent             | It's finished.                                               |
| Follow-up closure  | Config release, boundaries between accounts and settings      | Subject has been implemented; remaining items see Design V 2 |
| Independent topics | Environment configuration and Provisioning                    | Not included in this Provider Refactor                       |

## The next step

[Todo 154: Start Independent Provider with Submit Experience Plan recommended](./steps/todo-154-start-plan-independent-provider.md):** has been implemented and review, Pro E 2 E has been approved\*\*** Keeping two IDs, a unified name and brand icon, Start free connection and coexisting with the paid plan; no migration selection data, adding submit/create quota recommendations to the same model and thinking compatible, and the unified persistence tab no longer suggests a hint. It has been specified that Subagent includes immediate run/Bot/background execution exclusion and payment default notification boundaries; see § 8; prior to implementation, the facts are research, and the final behavior has been synced to the official Start specification, not to start Todo 101.

[Todo117](./steps/todo-117-preserve-account-domain-on-provider-save.md) / [Todo118](./steps/todo-118-preserve-legacy-provider-enabled.md): The latest ruling has been confirmed and is pending. In-house account Provider canceldisablecapability, account false not reproduced, old account disable not moved in; manual Key Provider keeps activated. Public connection, rights, credential and model executability judgments remain unchanged and no longer await a decision from the built-in disable source.

[Todo 132: modeloption color feedback with provider nameedit Repair](./steps/todo-132-model-option-feedback-and-provider-name-edit.md):** To be executed, the program has been confirmed\*\*** The square option only reinforces the selected bottom color, the text/icon and the boundary coverage are unchanged; name input is timeless save, enter/defocusconfirm,esc is discarded, and other fieldsave cannot be used to carry unconfirm names. The local border is listed with veriy, and the wheel is just on the board.

[Todo 131:modelsettings page Smart configuration location with the restore button](./steps/todo-131-model-settings-smart-config-placement-and-restore.md):** To be executed, the program has been confirmed\*\*** Smart configuration is moved to the right side of the model ID container, with the bottom left side adding a restore plug; only after drafting, save, and empty ID is available and only saving disable. The Todo 125 / 130 is associated with a responsive layout, async protection and R 121 verify, which is only available on the disc.

[Todo 130: Smart configuration switches and manual configurationfield boundaries fixed](./steps/todo-130-manual-model-config-editable-field-boundary.md):** To be executed, the program has been confirmed\*\*** Switch only in save is disable; manually only the editfield can be fixed, and internal mapping/capabilitycontinue is resolved by current system rules, modified schema, synthesized and saved backwards. The unofficial release process is expected to be compatible with the lightweight; the wheel is only disc-based without the addition of a hydfield editor.

[Todo 129: Provider burial site to match with Team plan identification](./steps/todo-129-provider-telemetry-compatibility-and-team-classification.md):** pending execution, direction has been confirmed\*\*** Reporting is still, burying point efforts are made to restore the old ID; the old version verifies by event, can be determined direct implementation, and a few cannot restore the item without blocking the whole. Repair two Team identifiers, blocking the first page, account provider, funnel and success tags; not moving the real Provider identity, request, storage or old parser, this wheel is just locked.

[Todo 128: Provider to start a contract with the right to refresh at the time of purchase](./steps/todo-128-provider-start-contract-and-offpeak-eligibility.md):** To be executed, the program has been confirmed\*\*** Unified startup is just waiting for ready, explicit readcurrents snapshot; notification after the eligibility update is completed, manual refresh and disorderly order coverage. Includes Air proof, all return value consumption points and verification requirements; no Todo 11 exterior reconstruction, no Composer, and only the wheel discs.

[Todo 127: Built-in configuration online release and update link repair](./steps/todo-127-builtin-online-release.md):** To be executed, details of the program have been confirmed\*\*** 20 MB/10 MB, check the expiration time every minute with the normal downloads every hour, coordinate the account with the same checkentry point drive restore, and implement the order and test. The investigation evidence was independently archived and the round did not implement the product code.

[Todo 113: Recently published new modeldirectory and smart configuration update](./steps/todo-113-new-model-catalog-refresh.md):** Second round to be executed\*\*** The template directory and configuration changes, downline cleanup and aggregation support have been specified; the identified model still needs to be studied in depth, with uncertain details verified at execution. The first historyresults are preserved, not mixed with the current round of acceptance.

[Todo 126: GLM visual display, Flash PDF and Coding Plan API Turbo default configuration](./steps/todo-126-glm-flash-pdf-and-coding-plan-turbo-defaults.md): Confirmed and unloaded, pending implementation. Adjusting the general PDF declaration for Flash and the Turbo default for two plan API templates; adding the settings page and model selection menu to hide the Coding Plan GLM-5.3 visual symbols, with the exception of displaying the bridge image capability with the Flash visual symbols.

[Todo 125: Modelsettings page with a question and answer form](./steps/todo-125-model-settings-help-copy.md): Product decision and placement are complete and pending implementation. Fixed Chinese text, subject question marks interacting with cross-exits; no coloring, extension of hints or change of configuration behavior.

[Todo114](./steps/todo-114-account-status-sync-and-key-retry.md) (upstream Todo 105): Merged and reconfigured Account cause sync, unified PixCode/account provider, missing Key classification, retry to retry the personal plan to get the failure operation. Upstream 280 article directed test with four-component browser passed; the complete App/Mobile link remainsverify to Todo 102, for specific evidence see Todo 114.

Prior to the Schema Special Resolution see [Todo104](./steps/todo-104-pre-release-schema-review.md) (m 2 original Todo 99): Core program and defaultselection merge remain; Session new model selection and retain the old value, Off-Peak / Wiki save local repair to be implemented. 6.19 has been tightened and approved for the supporting content of the 13 to be modified as Todo. The original field migration for Subagent Markdown is a readability replacement for the Todo 97, which has not been reopened in this Todo. 2026-09-10 users have authorization to implement the state to complete the account implementation.

M 2 / M 3 has allowed the configuration, display, selection and execution of the common Provider to be unified using Built-in → Account → Personal three-tier Config, Built-in + Personal Model Rules and Process-level Registry. The [`steps/02-provider-config-and-registry-cleanup.md`](./steps/02-provider-config-and-registry-cleanup.md) and [`steps/03-provider-architecture-cutover-implementation-log.md`](./steps/03-provider-architecture-cutover-implementation-log.md) are completed.

The core architecture and follow-up have been completed. Todo has formed the current overhead gateway; the Todo 32 has completed the Team/Individual settings page and the Effective Provider border gateway. Todo 11, 11 A, 15, 19, 22 etc. The baseline and draft issues are united with the [`design-v2/design.md`](./design-v2/design.md#11 - work that has not yet been completed but does not change the design), and no longer infer currentstate from the old phase numbering.

The transmission line is not extended to Remote Provisioning, model selection lifecycle, ordinary Queue, `modelContextBudget.strategy` or account product rebuilding.

## Principles of maintenance

```text
design-v2 How the End Systems Work and How History Judges Contradictions
design    History Leveling Design and Theme Details
steps     How migration and what actually happened
plan      The subject has been made aware of how to enter the releasestate
research  Current code and protocol facts
```

Stable conclusions enter design-v 2; implementation processes and deviations enter steps; evidence of fact enters research. The old materials are no longer silently rewritten as a final design, and the conflict is unified in the test documentation of Design V 2.

During the evolution of the Provider architecture, the design, implementation, record, research and historymaterials were unified in this Working Memory without being copied to the official `docs` document in advance. After the implementation, verification and stable fact formation are completed at the appropriate stage, the formal documentation from Working Memory refinement to long-term maintenance is presented; the formal documentation describes the system that has been installed, and the Working Memory maintains the evolutionary process and decision-making basis.
