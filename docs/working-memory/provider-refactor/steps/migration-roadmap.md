# Provider reconstructed migration routes

> State: Work planning
>
> Recently updated: 2026-08-24
>
> Current phase: M 4 with known cleanup Todo completed; Provider Refactor is running the final full verification

## Migrationpolicy

The migration along the model calls the main chain gradually converges upwards: first the model unifies the execution interface, then the Registry and Provider source, and then the convergence of Submission,configuration and Environment ownership.

Each phase can be broken down into multiple mergeable code chunks, but parallel business semantics cannot be retained at the end of the phase. The old system only allowed access to new abstractions through a clear compatible entry point.

## Stage overview

| Stage              | Subjects                                                      | state                                                           | Completed signage                                                                                                                                                   |
| ------------------ | ------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0                 | Macrostatic architecture and maps                             | The first round is completed                                    | Worktarget and main history fork are down                                                                                                                           |
| M1                 | Model and ModelRequest                                        | It's finished.                                                  | All production models are called to use the Unified Model                                                                                                           |
| M2                 | Provider configuration, Registry and Model create             | Completed as the basic snippet of the current M 3 Merge Request | Three-layer configuration with regular Model create has entered the Unified Link; old Snapshot, Workspace Provider Catalog fallback and dead code have been removed |
| M3                 | Provider architecture switching and Model format intersection | It's finished.                                                  | The Config/Registry, Atom Submission, Model Selection, Settings pages and input output formats form the only production link                                        |
| M4                 | Model execution chain, time-to-work with Subagent             | It's finished.                                                  | When the task is running, it uses the full hidden Provider, the same Registry/ModelFactory as the request authentication, without changing Session Selection        |
| M5                 | Config storage boundaries and built-in assembly               | Provider Refactor is complete                                   | The storage shell has been privatized; Built-in/Personal/Selection is installed only through the official Source/Repository installation                            |
| M6                 | Account Provider                                              | Provider Refactor is complete                                   | Structured selection, Account Overlay, complete Access and request period authentication form the only link                                                         |
| Independent topics | Environment configuration and Provisioning                    | Not included in this Provider Refactor                          | Remote settings, logins, configurations sync and target environment product capability                                                                              |

The order of the phases can be tailored to the realities. Adjust this route and Working Memory to keep the number, not to create temporary code.

## M 0: Macrostatic architecture and maps of current status

M 0 has created a currentwork language:

```text
Source of facts
    -> Provider Construction
    -> Registry The gathering
    -> Model
    -> ModelRequest
```

The first round of surveys using Runtime, Registry, Provider Options, Reasoning, Plan, Time-Taking, Subagent and the surrounding model were also completed.

M 0's follow-up only adds new factual evidence and no longer carries details for implementation.

## M 1: Model and Model Request

> The `staging` was completed in 2026-08-12 and has been integrated into 2006 via MR!.

M 1 puts all production model calls under one final public boundary. The phase target is how the Unified Model is called a hash, without requiring the final Registry and Provider source reconfiguration to be completed simultaneously:

```text
Model
├─ Properties
├─ Option Specs
├─ Options
├─ bind()
├─ generateText()
└─ streamText()
```

The main pieces:

1. M 1.1: Fixed type (including ModelResult / ModelEvent), build Model Adapter Wrapper and unit test.
2. M 1.2: Migration master Agent Loop, Automatic Compact, Usage and Trace
3. M 1.3: migration Child Agent, Title, Goal verifier and Project Memory
4. M 1.4: migration Git, workspace generateText, WebFetch and WebSearch
5. M 1.5: migration Repo Wiki.
6. M 1.6: delete business calls read from Runtime model state, Provider options, ModelPort and independent Provider client.

The existing Runtime, Registry, Plan and Temporary Model Input are entered into the new link through the only compatible Model Factory. M 1 does not require simultaneous reconfiguration of Registry Service, Builtin Provider, settings pages, atom Submission or configurationrefresh, but the new Model must be able to handle these existing inputs.

M 1 When completed, all production model calls used `Model.generateText()` or `Model.streamText()`. The phase-in allows for batch mergers and the phase-in ends without retaining the parallel business modelclient.

## M 2: Provider configuration,Registry and Model create

The implementation plan for the M 2 is as follows: The three-tier Config, Registry, Model create and main production assembly of the regular long-term Provider have been completed and retired result see [`02-provider-config-and-registry-cleanup.md`](./02-provider-config-and-registry-cleanup.md). These changes serve as the basic snippet of the M 3 implementation of the branch, and complete all the conversions together with the Submission, Selectionstate and Settings pages. [`02-provider-config-and-registry.md`](./02-provider-config-and-registry.md) [`../design/registry/registry.md`](../design/registry/registry.md)

Registry aggregation, notification and research on cross-process refresh links at the start of M 2 see [`../research/m2-registry-aggregation-and-refresh.md`](../research/m2-registry-aggregation-and-refresh.md).

M 2 has closed the first phase of the compatible assembly into the official Registry:

```text
ProviderConfigService
├─ PixCode Built-in Provider Config
├─ Account Provider Config
├─ Personal Provider Config
├─ PixCode Built-in Model Config Rules
└─ Personal Model Config Rules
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

The main questions:

- The ordering of ProviderConfig and ModelConfigRules covers semantics by field.
- Account Source generates Account Provider Config and then adds the account-like `accessId` and `models` to the account before the Built-in Personal.
- The Provider/ModelConfig View of the Registry, queryindex, changes in notification and object lifecycle.
- Settings Facade and model selection Facade's exclusive view.
- ModelFactory, Adapter and dynamic authentication depend on it.
- Settingswrite, refresh links for external file modifications and official updates.
- Runtime Model transition to runtime task Reuse the resolution with ModelFactory and limit the lifecycle to single execution.

After completing the M 2, Agent Loop obtained the current Model from the Process Level Registry; updatecreate new objects, and the old Loop continue to hold the old Model.

M 2 only establishes the boundaries of access to the Unified ModelFactory for the Account Provider and the time-to-task transition chain, and maintains the behavior at that time. Reconstruct the identity, rights, dynamic credential and refreshstate of the Account Provider in M 6; cross time tasks with Submit and lifecyclesemantics from Subagent in M 4, and delete this transition Runtime Model chain.

## M 3: Provider architecture switching

For full implementation plans see [`03-provider-architecture-cutover.md`](./03-provider-architecture-cutover.md), and targetemantics see [`../design/interaction/interaction.md`](../design/interaction/interaction.md) and [`../design/registry/settings.md`](../design/registry/settings.md).

M 3 combines the completed Config/Registry base of M 2 with the Submission, Modelselectionstate, Provider settings page and Model inputoutput format of the atom into a complete switch. The implementation of the regional organization is concentrated in the same component branch of the set, with the internal responsibilities of clear submission and review.

The main interaction chain cuts the current string before the model and then sends the text string to an atomic Submission:

```text
Submission
├─ prompt
├─ attachments
├─ mode
└─ modelSelection
```

You also need to combine Composer Draft, App Recent, Session Selection, Queue, Guide/Instantaneous Plug, Edit, Retry, Prompt CLI and TUI's modelsemantics, complete the settings page automatically save, sort and formally model connectivity test, and delete ModelRef, share the variable Runtime modelstate and independent Connectivity Probe.

Session is only persistence Selection. Submission starts the new Agent Loop by getting Model and bind Options from the Registry.

M 3 was completed with a single large MR. The phase was reviewed by Config/Registry, Submission, CLI admission, ModelRef, Retirement, Settings Service, Settings UI, Connectivity, Model Format and Cleanuptest; no partition was eventually closed separately with long-term binary semantics.

## M 4: model execution chain, time-to-work with Subagent

For the formal design phase see [`04-model-execution-cutover.md`](./04-model-execution-cutover.md), and for long-term targetemantics see [`../design/execution/execution.md`](../design/execution/execution.md).

M 4 does not new special Model types, but instead cuts the task in the time-lapse to the normal model execution chain:

- `builtin:offpeak-idle-plan` is the complete Built-in Provider of `visibility: "hidden"`; hidden only affecting settings pages and model selectors.
- Provider uses `access.type = "request-auth"`, dynamic authentication is injected with each request, and failure before network request when missing.
- Submission is a standard Model Selection and narrow execution context, created by the same Registry/ModelFactory.
- When running, no App Recent, Configured Default, Session Selection or ordinary Queue are written, so there is no restore step.
- After permission is approved or rejected, the same automatic loop continues to use the Provider when the Provider is used, without Provider handoff.
- The Child Agent used the default context selection and access to create the Model by itself; the Child Agent was explicitly rejected.
- The Subagent override, Goal, Background, Guide and Compact retain their own Selection ownership.

M 4 delete unreleased `executionOnly`, Runtime Provider Overlay and temporary `setModel`; no special Model create interface, second modelbinding or second Registry is created.

## M 5: Config storage boundaries and Built-in assembly

Provider Refactor has completed a single Environment internal configuration of physical storage boundaries and built-in assembly:

- Persistence of personal configuration and external modification of listening.
- PixCode Built-in configuration allows installation to be accessed through the only releasefile, node source, watch/revision and desktop/cli installed in the registry.
- Host,Prompt CLI and TUI use the same configuration read and write implementation in their respective target environments.
- Migration and cleanup of the old CLI Config and current Environment Config.

The old configuration compatible is concentrated in the Storage read boundary, not entering Registry and Model create.

The environment provisioning, local to remote sync configuration, remote edit and remote login are independent product themes, not the M 5 or the current Provider Refactor.

## M6：Account Provider

The boundary between static and dynamic is [`../design/environment/environment.md`](../design/environment/environment.md) and [`../design/registry/model-creation.md`](../design/registry/model-creation.md).

The restatement has completed the Start Plan, Individual Coding Plan and Team Plan as well as the execution state chain:

- Settings save structured connection selection;
- Account Resolver generates an Account Overlay according to the Built-in Provider declaration `family + planKind`;
- Registry/Active Model Fixed Full Account Access;
- Request Auth parses dynamic materials for each request, and validationcurrentaccount remains matched to Access;
- Off-Peak uses the same account access as Official MCP and no longer parses the old string key;
- The model members returned to the Account API are limited to the corresponding Account Provider and are not independent Model Config fact sources.

The logics of products such as planpurchase, quota, remote service final authorization remain with their original services, not the static fact of the Provider.

## Independent follow-up: Environment configuration and Provisioning

This topic is not part of the current Provider Refactor, nor is it a condition for completing the M 4 or the entire Provider Refactor.

The first is the "targetsemantics" of the [`../design/environment/environment.md`](../design/environment/environment.md).

Local, SSH and Cloud Environment eventually save and execute the Provider configuration:

```text
Entry
  |
  v
Target Environment
├─ Provider facts
├─ Registry Service
└─ Agent execution
```

configurationsync is an explicit operation, not an online dependency of modelrequest. Management Service release Catalog and management information, Environment is still running offline with configuration.

## Inter-phase restrictions

- The new abstract uses final semantics, not long-term transition types.
- Compatible logic is concentrated on the side of migration that is not yet done.
- The new caller cannot read the new Model and the old Runtime/Registry state simultaneously.
- Usage, Trace and error of each Model Request must be attributed to the actual Model.
- When the shared command protocol changes, only the representative regressionconfirm Desktop continuous,Mobile replayable and Remote Workspace identity are not affected; these delivery and restore mechanisms are not themselves part of the Provider Refactor.
- Each piece is designed and tested before the update phase and then the code is implemented.
- The updated phase is completed and the corresponding phase document, roadmap and working memory total entry point.
