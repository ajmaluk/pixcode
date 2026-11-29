# 00 Model abstract unified cleanup route map

> State: Finished
>
> The date of the event is 2026-08-25
>
> The following is the list of the most popular websites in the world: [`../research/model-abstraction-unification-cleanup-audit.md`](../research/model-abstraction-unification-cleanup-audit.md)
>
> The target design: [`../design/design.md`](../design/design.md)

## 0. Finished the result

The whole 01 10 has been fully implemented. The main product chain only retains `ModelSelection -> Provider Registry -> ModelFactory -> Model`: Core no longer query Connection or Adapter Registry, modelcapability and requestcompatible only come from the full Model Config; accountconnectionselection, Off-Peak and PixCode Built-in Config are also cut into the same structured fact chain.

The new Todo 11 only save Provider Runtime for further review of the boundaries of the combined, current as draft/no implementation of the pipeline. Todo 12 14 is complete: user selection Facade and execution validation separation; target Host, workspaceKey, scarce structured product Selection and Local-only Subagent Settings closed; MCS, Factory Contract, Legacy DTO and dead code mechanical residue also zeroed. These follow-up works do not change the conclusion of the Todo 01 10.

The 2026-08-27 is still different from the current code after completion of reverse review discovery: Todo `accessId` / 07 / 12 14 / `ForkModelRef` / 21 partial completion declaration of the 05 is still different from the current code, including public 20, 23, Selection string, Model edittransaction and inheritance UI. Todo 24 has closed the Selection and Settings transaction gap; Todo 25 has withdrawn the entry point for ZAPI products at the same time as the final decision to replace its Access chips, deletecreate accountbinding and close the request period of authentication and signature. The current roadmap's mechanical zero-sum conclusions have covered these reverse review gaps.

The old field is only preserved within the clear historyread boundaries: Session Store codec and CLI Personal Config importer. They convert only the released data to current structures, without exposing the old type to Registry, Runtime or new writepath. The script for restore old session has been changed to write currentmessage directly, and no longer generates new legacy data.

## 1. Planning the target

Provider Refactor has established the `ModelSelection -> Provider Registry -> ModelFactory -> Model` main chain, and M 4 has also added special executions such as the time-to-work, compact and subagent to the chain. The next step is to complete the roadmap: Physical Delete can still express, install or execute the old abstract model, leaving the system with only a set of business modelsemantics.

The following routing map and the corresponding 4 code for the are used:

```text
New code compliance review
`- Check out the new Config / Registry / ModelFactory Whether the Confirmed Design is correct

This is a cleanup map.
`- delete old execution interfaces, old query interfaces and hybrid identity types that are still alive after the new link is created
```

The final structure is:

```text
persistence / Protocol
    ModelSelection
          |
          v
Effective Provider Config + Effective Model Config Rules
          |
          v
  Business Provider Registry
          |
          v
      ModelFactory
          |
          | One time to analyze and freeze Provider / Model Static facts
          v
      Active Model
      |- providerId / modelId
      |- properties / optionSpecs / options
      `- generateText / streamText
          |
          v
 Adapter Internally AI SDK Implementation of the implementation
 |- Provider API Codeing
 |- execution-provided by attempt The analysis
 |- proxy / CA / endpoint routing / signing
 |- retry / stream recovery / error normalization
 `- status / telemetryThe wheel remains as it is
          |
          v
      Provider API
```

## 2. Parallel abstract to disappear

```text
Todo 02/03 The remainder of the work completed

Core ------------------> ModelConnectionPort
  |
  +--> ModelFactory --> Model --> Adapter Private enforcement of lockdown --> AI SDK
  `--> ModelRef The same thing happened. identity / result / event The following is a list of semantics.

target

Core --> ModelFactory --> Model --> Adapter Private enforcement of lockdown --> AI SDK
  |
  +--> Future selection only ModelSelection
  `--> Current execution only Model
```

What needs to be retired is not the network capability of the Adapter, but the second set of model assemblies and querysemantics that it exposes to the business world.

## 3. The border has been confirmed

### 3.1 Is the only business abstract

- `ModelSelection` expresses what model to create in the future, which can be transmitted persistently and across processes;
- `ModelFactory` is the only entry point for the business layer to create the root execution Model; there is already a `Model` that can be identified by the derivative identity of `Model.bind()`, the same static fact and the same binding Model as the Executor;
- `Model` is the only model object currently used for execution, and Core does not directly recognize the Adapter or Connection;
- Adapter only converts the resolved static facts and requests to the Provider API.

### 3.2 Does not create a new middle business state

This wheel does not introduce `ExecutionModelBinding`, `ExecutionModelConfig`, `ModelIdentity` or any other Execution Registry. The adapter can use private parameters, closures and caches, but they are not business model states for selection, query, persistence or sync.

### 3.3 Lifecycle

```text
Registry revision N ----> create Model A ----> A Fixed revision N The static facts

Registry revision N+1 --> create Model B ----> B Use of revision N+1

Request period Request Auth ----> Each of them attempt Analyzing dynamic accessmaterials
                         `- Not to be changed A/B of endpoint,api.type Or properties
```

Config update only affects the later created Model. Model has been created without hot-switching through the Adapter Registry, Endpoint, API type, Provider Options or modelcapability. Dynamic authentication can still be refreshed in every request attempt of the current Model.

### 3.4 Telemetry

The Telemetry Current design has other problems, but this round is not clearly rebuilt:

- The new Telemetry Context or Observation DTO is not available.
- The `ModelIdentity` is not built with cleanup `ModelRef`;
- The following is a list of the products that are used in the manufacturer's product:
- The type of migration needed to maintain existing event behavior limits.

## 4. The whole thing is a little bit of a mess.

State uses only three stability values: `Draft` indicates that a discussion is still needed, not directly implemented; `To be executed` indicates that the decision is clear, can be implemented or is being implemented but has not yet been accepted; `It's finished.` indicates that implementation, testing, documentation and submission are all completed.

| Todo                                                                         | state          | task                                                        | target                                                                                                                         | Mainly dependent                                                      |
| ---------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| [`01`](./todo-01-core-model-adapter-boundary-cleanup.md)                     | It's finished. | Core Model Adapter border cleanup                           | delete Core `modelAdapter`, Compatibility Model, old ModelPort and Adapter to directly execute the entry point                 | M 4 is completed                                                      |
| [`02`](./todo-02-ai-sdk-execution-registry-retirement.md)                    | It's finished. | The AI SDK executes Registry Retired                        | delete Adapter's variable Provider Registry and reverse query area, and convert it to create Model once installed              | It is a full-featured version of the game. 03                         |
| [`03`](./todo-03-provider-model-ownership-and-property-totality.md)          | It's finished. | Provider/Model New compliance closure                       | Complete member ownership, enabled/visibility and Properties completeness                                                      | It is a full-featured version of the game. 02                         |
| [`04`](./todo-04-core-model-connection-port-retirement.md)                   | It's finished. | Core Model Connection Port retired                          | Active Model.properties, Connection is left in the private implementation of the Adapter                                       | The first is the "Todo 02, 03"                                        |
| [`05`](./todo-05-model-ref-retirement.md)                                    | It's finished. | ModelRef retired                                            | Selection uses ModelSelection, executes with Model, and deletes redundant identity field by consumer                           | Todo 01 is finished                                                   |
| [`06`](./todo-06-config-storage-envelope-repository-privatization.md)        | It's finished. | Config storage shell privatization                          | Document, version and migration Exit from the Provider Domain                                                                  | The first is the "Todo 03", which is the "05".                        |
| [`07`](./todo-07-account-connection-selection-and-access-context-cutover.md) | It's finished. | Account Connection Closing                                  | Structured connection selection, Account Access, Request Auth, Off-Peak and MCP using the same fact chain                      | The first is the "Todo 03" full-type border.                          |
| [`08`](./todo-08-legacy-model-catalog-retirement.md)                         | It's finished. | Legacy Model Catalog is retired                             | delete Catalog/override,Reasoning State and project with Config driven MFJS Tool Schema                                        | The first is the "Todo 02, 03"                                        |
| [`09`](./todo-09-off-peak-model-selection-legacy-projection-retirement.md)   | It's finished. | Off-Peak: Old model project retired                         | hide Provider with scoped Selection View Unified Candidate, Reasoning and Double Validation                                    | Todo 03, 08                                                           |
| [`10`](./todo-10-pixcode-builtin-provider-config-naming-cutover.md)          | It's finished. | PixCode Built-in Config Name change                         | The `official` domain, code and physical naming atoms of Provider Config are withdrawn, leaving the compatible                 | Can be executed independently                                         |
| [`11`](./todo-11-provider-runtime-composition-boundary-cleanup.md)           | Draft          | Provider Runtime combines border cleanup                    | Review Node Config resources, Host/Agent combination root and only lifecycle owner                                             | The decision on the individual workers                                |
| [`12`](./todo-12-model-selection-validation-boundary-cutover.md)             | It's finished. | The model selection validation border closure               | Facade only offers user candidates, Registry/ModelFactory takes over the authority to perform validation                       | Can be executed independently                                         |
| [`13`](./todo-13-target-host-model-selection-authority.md)                   | It's finished. | Target Host Modelselection Authority Closed                 | Local/remote readtarget Host, delete temporary App/string selection and isolate state by workspaceKey                          | It is recommended after Todo 12                                       |
| [`14`](./todo-14-post-refactor-mechanical-zero.md)                           | It's finished. | Provider Refactor finally comes back to zero                | Repair Full Compact MCS, tighten Factory, privatize Legacy DTO and delete dead code                                            | The following is the list of the best video games in the world. 12 13 |
| [`23`](./todo-23-provider-refactor-decision-gap-closure.md)                  | It's finished. | The gap between decision making and settlement transactions | Delete public connection ID/symbol ModelRef, close the selection with Model edittransaction                                    | Todo 24 replaces the Access details                                   |
| `24` (document only the official version is preserved)                       | It's finished. | Access and Request Security Validation contracts are closed | Narrow Account Overlay, by currentconnectionauthentication, Access Type and security validation, to zero access to the machine | The first is the Todo 23 Access.                                      |
| [`25`](./todo-25-zapi-product-entry-retirement.md)                           | It's finished. | ZAPI product entry point retired                            | deletecurrent product identity, exclusive Gate, UI entry point and Legacy migration examples                                   | Independent product decision                                          |

The number represents the stable status of the cleanup list. Confirm, implement, and progress on a case-by-case basis during implementation; the chain of dependence is finally closed:

```text
Todo 01 Completed and Accepted
        |
        v
Todo 02–10 The decision and implementation of each case
        |
        v
Mechanical zero, full verification and final audit
```

Todo 02 / 03 establishes complete Model Properties and unique Registry type boundaries; Todo 04 / 05 then deletes the Core Connection query and hybrid model status; Todo 06 receives the storage shell; Todo 07 establishes a structured Account Connection; Todo 08 shell 10 finally deletes the Catalog, Off-Peak the Official name of old projections and errors. Todo 11 is the independent combined boundary draft of the above work-finished discovery, not included in the existing completed chain, and cannot be implemented before a manual decision; Todo 12 is an independent final-finished validation boundary cleanup; Todo 13 is closed on the final validation boundary of Todo 12 by the Host user selection facts, Workspace default and product persistence; and Todo 14 completes only the final mechanical reset of the confirmed contract. Telemetry Total weight is not included in this route map.

## 5. Impact Brief

### The 5.1 features summary

| field            | The Conclusion                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | delete old model abstract, unify Provider/Model installation and execution boundaries                                                   |
| Capability       | Provider Registry, Model create, model execute                                                                                          |
| Change layer     | `commit-effect`, `validation`, `persistence contract`                                                                                   |
| Operating mode   | incremental cleanup                                                                                                                     |
| Primary seeds    | `AgentRuntime`, `ApiProviderModelRuntime`, `ModelConnectionPort`, `ModelRef`                                                            |
| Out of scope     | Telemetry reconstructing, account authentication product design, model selection product semantics, queue/recovery, remote provisioning |

### 5.2 UI Surface Matrix

The rest of Todo does not plan to modify the UI, except for the Todo 03's specified Provider model of disabling, visibility, member source and conflict interaction. The following entry points share candidate facts, but the respective states and submit landings remain independent:

| User scenes                   | UI entry point                  | Source of authority                                                                                            | This round of demands      | It must be isolated.               |
| ----------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------- |
| Common model selection        | Composer model control          | Model Selection Facade / Session Selection                                                                     | Filter disabled/hidden     | Active Model not hot-changed by UI |
| Provider settings             | Provider Settings               | Settings Facade / Personal Config                                                                              | Show and save enabled      | Not exposed by hidden provider     |
| Automation/Subagent/Repo Wiki | Models controlled by individual | The following is a list of the most common types of personal information that you can access from the website: | Option source is unchanged | Unity in each commit sink          |

### 5.3 Classification Effects

| Grade          | Relationships                             | Why do you have to check?                                                            | Evidence                                                   |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| must-inspect   | Core Runtime -> ModelFactory/Model        | delete old Adapter and Connection entry point                                        | `apps/pixcode-cli/packages/core/src/runtime`               |
| completed      | Bootstrap -> Provider Registry -> Adapter | The second variable AI SDK Registry has been deleted, installed once in Model create | `provider-registry-model-runtime.ts`                       |
| must-inspect   | Adapter runner -> AI SDK                  | Keep all Provider IO behavior while reducing installation interfaces                 | `adapters/src/model/runner.ts`, `model-execution.ts`       |
| must-inspect   | Contracts -> ModelRef/Result/Event        | `ModelRef` Mixed identity, selection and variant                                     | `contracts/src/model/index.ts`, `events/session.events.ts` |
| should-inspect | Compact/Memory/Subagent/Title/Tools       | Multi-model execution branches must consume only Active Model                        | Core call points and Todo 01 test                          |
| conditional    | Protocol/session persistence              | Access only when Todo 05 delete or migrationfield                                    | Session events, timeline/message persistence               |
| invariant-only | Off-Peak/Goal/Background                  | Continue using the Common Selection/Factory/Active Model                             | M4 execution spec                                          |
| invariant-only | desktop/mobile/remote                     | The following is a list of the most commonly used names for the name of the company: | Provider Environment design                                |
| completed      | Adapter and old Registry tests            | Registry querysemantics is no longer maintained                                      | The first is the `adapters/tests/registry.test.ts`.        |

### 5.4 State owner and submit point

| State/ Facts                                             | Authorized Owner                                     | The result of this round                                                       |
| -------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| Provider/Model Static Facts                              | Business Provider Registry                           | Adapter is no longer copied to the variable query registry                     |
| Future model selection                                   | Model Selection in the product state                 | No ModelRef or Adapter default Provider is used                                |
| current execution model                                  | Active Model of Agent Loop                           | Core capability and execution unified read it                                  |
| Provider networking resources                            | Adapter Private execution of closed/process services | Not a business Registry View                                                   |
| The following is a list of the most commonly used names: | Model request dependency                             | Each attempt is resolved without entering Config/Selection/Persistence         |
| Session event/history                                    | The first is the session contract/persistence.       | Todo 05 by field to decide whether to keep Selection, level identity or delete |

### 5.5 Must remain invariant

1. All production models are called Model by ModelFactory create;
2. A Loop/Step uses a defined Active Model, and the Config update does not change it.
3. Automatic Compact uses the current Active Model, and Subagent create its own Model;
4. hidden Provider is still a regular full Registry member and is not visible only on the user's Facade;
5. execution-provided Missing prior network failure and covering only dynamic accessmaterials;
6. Provider SDK encoding, proxy, CA, Endpoint Routing, signature, Retry, Stream Recovery and error integration are not lost;
7. The following are the main features of the application:
8. Do not extend replayable restoresemantics to desktop continuous, nor change the workspace identity;
9. Do not know the second set of capability, identity, connection or execution config DTO;
10. Telemetry behaviour maintains its status, not by expanding the payload or introducing new context due to cleanup.

### 5.6 Code facts and diagrams drift

- `AiSdkModelRegistry`, configuration heat update and Bootstrap full-volume sync have been reset to zero in Todo 02;
- `ModelConnectionPort` was expanded to Core Runtime, Tool, WebSearch, MCS and Embedded Search via barrel export;
- `ModelRef` current is still present in a non-test production file of about 50;
- The `dep:refs` default glob in the warehouse does not contain `apps/pixcode-cli/packages/*`, and must be accompanied by `--scope apps/pixcode-cli/packages`; barrel importing will underestimate the result of the symbols in some interfaces, so delete acceptance must also be combined with `rg`, TypeScript and package tests;
- The feature map has Provider Registry, Model capabilities and Off-Peak execution node, and the program adds abstract cleanup seeds with an invariant, unnew UI surface.

## 6. Case planning and pruning

### 6.1 Main dimensions

| Dimension               | Representative value                                      | Treatment                        |
| ----------------------- | --------------------------------------------------------- | -------------------------------- |
| modellifecycle          | Create before Config update / create after update         | It must be tested                |
| Access                  | api-key / account / execution-provided                    | It must be tested                |
| request form            | generate / stream / retry                                 | It must be tested                |
| The source of execution | main / compact / subagent / off-peak                      | Representative coverage          |
| Provider API            | Anthropic / OpenAI Responses / OpenAI-compatible          | The project                      |
| Client/remote mode      | desktop continuous / mobile replayable / remote workspace | Invariable regression, not state |
| Telemetry               | status / trace / usage                                    | Regression, not new state design |

### 6.2 Pruning decision

- No UI surface × Provider API: This round does not modify UI or candidate generation;
- No Queue/Recovery × Adapter implementation: no state or protocolsemantics changes, only main chain regression;
- Capability comes from Config, and no modelId hardcode is allowed.
- Do not migrate each old single sample sample from the Adapter Registry; reorganize the behavior test according to the retained network responsibilities;
- No case catalog was created for Telemetry; only veriyexistingevent did not lose key fields due to type migration.

### 6.3 Stable receiving case

| Case ID | Setup                                | Action                                     | Assertions                                                                           |
| ------- | ------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| MAU-01  | Registry revision N create Model A   | Continue to request A after update to N+ 1 | API/Endpoint/Properties of A is unchanged                                            |
| MAU-02  | Registry has been updated to N+ 1    | create Model B                             | B uses N+ 1                                                                          |
| MAU-03  | execution-provided Model             | Source without request                     | Type-based failures before the network                                               |
| MAU-04  | execution-provided Model             | Refresh auth when retry                    | The only thing that is still is the fact that the auth is still the fact.            |
| MAU-05  | Main/Compact/Subagent                | Each request is executed                   | Core only with Model, no Adapter/Connection fallback                                 |
| MAU-06  | Image/PDF/Video capability           | Allow/reject request                       | Read Model.properties only, Adapter code restrictions remain in effect               |
| MAU-07  | legacy ModelRef persistence          | Restore history data                       | Only on the border to currentsemantics, the domain does not continue saving ModelRef |
| MAU-08  | desktop/mobile/remote representative | Execute the model request                  | Selection, queue and restoresemantics are the same.                                  |

These are the stable case IDs across Todo. The Todo, E 2 E only covers true cross-process or already existing main-chain regression, not for pure TypeScript abstract deleteenew large-scale UI E 2 E.

## 7. Unified implementation of rule for each Todo

1. overlapping files in parallel work trees waiting or avoiding work before starting;
2. First update the spec/Todo correspondence and then write the failuretest;
3. First, the Migration Production Installation and Test Helper, and then the Delete Interface;
4. Extension of old abstract without deprecated alias, `any` or compatible fallback;
5. Each Todo is certified with `rg` / `dep:refs` with zero condition, affected unit measurement, `pnpm typecheck`, `pnpm lint` and `pnpm fmt:check`;
6. Todo is essentially independent review; it can merge into a Conventional Commit when there is the same chain of fact and atomic switching dependencies.
7. If the discovery must change the product state, protocol restore or Telemetry semantics, stop the Todo and the dictate alone, without extending the scope.

## 8. Subsequent issues not currently numbered

The following issues are known to exist, but have not yet been discussed on a project-by-project basis, and are not included in the above Todo:

- Long-term attribution of Account Provider dynamic credential and runtime header refresh;
- The whole weight structure of Telemetry, Status, Context and Observation.

The following items are discussed in detail. The dead code of the caller can be deleted in Todo before the decision is made, but it cannot be used to invent new long-term abstractions or to change product semantics.
