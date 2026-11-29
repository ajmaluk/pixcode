# 14 Provider Refactor finally comes back to zero

> State: Finished
>
> The date of the event is 2026-08-25
>
> The following is the list of the most commonly used functions: [`04`](./todo-04-core-model-connection-port-retirement.md) [`08`](./todo-08-legacy-model-catalog-retirement.md) [`12`](./todo-12-model-selection-validation-boundary-cutover.md) [`13`](./todo-13-target-host-model-selection-authority.md)
>
> The following is a list of the most commonly used names in the country of the country of origin: [`../design/model/contract.md`](../design/model/contract.md) [`../design/registry/model-creation.md`](../design/registry/model-creation.md) [`../design/execution/execution.md`](../design/execution/execution.md)

## 0. Tasktarget

delete Provider Refactor has completed the design of mechanical remnants left in current implementation and fixed a clear bug that violates the existing MCS formula. This Todo does not create new abstractions or re-examine product semantics that have already been confirmed.

```text
Model Config / Registry
        |
        v
Minimal RuntimeModelFactoryInput
        |
        v
Active Model
        |
        +--> Provider message projection
        |      `- force || Model property
        |
        `--> Compact / Memory / Title / Child execution

Released legacy provider storage
        |
        v
Importer-private parser/types
        |
        v
Current Provider Config

Unused compatibility files
        `--> delete
```

After completion: Core no longer passes invalid old Config/Capability parameters to ModelFactory; Full Compact uses the same MCS as other requestpaths; the old Provider DTO only exists on the private boundaries of Legacy importer; the reconstructed legacy file of the uncalling party has been confirmed to zero.

## 1. Questions and Resolutions Confirmed

### 1.1 Full Compact Ignore the `force MCS`

The design is already fixed:

```ts
useMidConversationSystem =
  runtime.config.midConversationSystem?.mode === "force" ||
  activeModel.properties.supportsMidConversationSystem;
```

The standard Provider message projection and Microcompact have used this formula, but Full/Active Compact current only reads `compactModel.properties.supportsMidConversationSystem`. When the model property is `false`, the execution parameter is `force`, the selection, token estimate, preserved entries and final compact request of Full Compact use the error-oriented historyymessage form.

Targeted behavior:

- Full/Active Compact uses the same formula as ordinary request, Microcompact, after obtaining `compactModel` this time.
- The bul value is passed on to the compact selection, token estimate, summary request and preserved segment.
- `force` covers only this execution, does not modify Model properties, and does not enter Model Config;
- Automatic Compact continue using the current Loop Active Model; manual Compact continue using its own Submission/Loop semanticscreate Model;
- Provider type, endpoint, base URL or modelId inference are not reintroduced.

This is an already contracted Bugfix, and no new product decision is required.

### 1.2 Is compressed to `RuntimeModelFactoryInput`

The current interface still reveals four old fields that have not been produced by ModelFactory:

| field                       | Current facts                                                             | The ruling |
| --------------------------- | ------------------------------------------------------------------------- | ---------- |
| `contextWindow`             | Registry Model properties provides the full facts                         | delete     |
| `properties`                | The call party cannot cover the full Model facts of the Registry          | delete     |
| `midConversationSystemMode` | MCS override judgement at the Provider message projection site            | delete     |
| `providerOptions`           | Provider parameters by Model Config reasoningMapping                      | delete     |
| `selection`                 | Selection input from ModelFactory                                         | Keeping    |
| `visibleMaxOutputTokens`    | Current is still involved in fixed-thinking                               | Keeping    |
| `reasoningMode`             | Current still expresses intent to execute aids call for disable reasoning | Keeping    |
| `requestDependencies`       | Current still binding request-auth                                        | Keeping    |

The Todo only deletes a valid field that has been shown to be invalid, and has not been re-designed in sequence to perform three valid parameters. All Core call points are deleted and cannot be passed on accordingly; deprecated alias, optional fields or no consumption parameters must be retained for compatibility purposes.

`RuntimeModelFactoryInput` still only expresses the input input from the Registry create for this Model, and cannot be another Sparse Model Config,Capability snapshot or Provider options channel.

### 1.3 Legacy Provider DTO withdraws from Shared Public Contracts

Current production references for `ModelProviderConfig`, `ModelProviderModelConfig`, `ModelProviderModelEntry` and its create/judge helper have been focused on:

- `legacyModelProviderStoreReader.ts`;
- `legacyPersonalProviderConfigImporter.ts`;
- `ProviderConfigRuntime`'s unique Legacy reader is inserted into the border.

These types describe the old Provider store that has been released, not the current Provider Domain. The target boundary is fixed at:

```text
@pixcode/shared public contracts
        `- No more export Legacy Provider store DTO/helper

packages/services/src/model-provider/legacy-*
        |- Private property Legacy serialized types
        |- Private property normalize/parser/helper
        `- One-way conversion to ProviderConfigLayerUpdate
```

Implementing the rule:

- First, list the actual callers of each export of `pnpm dep:refs` with no scope; `model-provider-types.ts`
- Only the minimum type and helper that is actually needed for the Legacy reader/importer is transferred to its private module; the module is not exported from the Services barrel;
- Shared delete does not have the current protocol, UI, Service or Runtime consumer's old Provider Catalog/store type and helper;
- The legacy importer's compatibilitybleread behavior is temporarily retained until the expiration of the release compatible window; this Todo is only privatized without deleting user data migration capability in advance;
- The importer test builds the old serialized fixture directly, and the UI and E 2 E test cannot continue to create a current configuration using the Shared Legacy constructor;
- If a Shared export still has a real current consumer, stopdelete and explicitly attribute, not copy an identical type bypassing the check.

### 1.4 Delete reconstructed legacy file that has been confirmed as unclaimed

Current `knip` has been confirmed by the symbol-scale scan that at least the following files are not produced or tested by the caller:

- `packages/ui/src/lib/pixcodeDraftThoughtLevelSync.ts`: String Model/Thought sync helper for the old Draft Session;
- `packages/ui/src/lib/modelInputPresentation.ts`: still relies on the legacy `ModelProviderModality`'s old display helper;
- `packages/ui/src/settings/OffPeakToolbarSelect.tsx`: Special selection when the 09 is no longer used.

The following steps are taken to implement the `knip`, `rg` and `dep:refs`:

- Direct deletefile and test/exports that serve them only;
- If Todo 13 has previously deleted one of these items, this Todo verifies to zero and does not restore;
- If a new real call is made, the first thing to be done is to determine whether the call is reliant on the old abstract again, not to be confused with the current mechanism of conservation of the call;
- The rest of the existing noise of the `knip` is not included in the Todo.

## 2. Not included in Todo

- Node Config,Host/Agent composition root with the only dispose owner of Todo 11;
- Selection Facade/ModelFactory validation migration of Todo 12; if the same ModelFactory file is modified, it should be coordinated in dependent order;
- The goal host, Environment ID, structured product persistence and temporary app delete of Todo 13;
- Dynamic Request Auth, Runtime Header Refresh, official version security validation or account credentiallifecycle;
- The first is the "Context", "Status", "Observation", and "Telemetry".
- Provider Adapter Coding, Reasoning Mapping, MFJS Tool Schema or new model capability;
- Queue, Goal, Background, Off-Peak scheduling, desktop continuous, mobile replayable or remote workspace statesemantics;
- The end of the Legacy importer compatible window.

## 3. Impact Brief

### 3.1 Feature Summary

| field            | The Conclusion                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| Developer intent | To decompress the new Model/Registry abstract that has been confirmed on the type, execution and migration frontier |
| Capability       | Model capabilities, ModelFactory, Compact, Legacy Provider import                                                   |
| Change layer     | `commit-effect`, `validation`, `persistence boundary`                                                               |
| Operating mode   | implementation-handoff                                                                                              |
| Primary seeds    | `compactActiveConversation`, `RuntimeModelFactoryInput`, `ModelProviderConfig`, three unused UI helper files        |
| Out of scope     | Runtime composition, Selection product semantics, Auth, Telemetry, Queue/Recovery                                   |

### 3.2 UI Surface Matrix

| User scenes                                  | UI entry point      | state owner                    | The book Todo Changes                         | It must be isolated.                                                                                                   |
| -------------------------------------------- | ------------------- | ------------------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Common conversation request                  | Composer/Session    | current Loop Active Model      | No UI changes; MCS formula remains the same   | Draft/Selection Not changed                                                                                            |
| Full/Auto Compact                            | Conversation        | current Compact + Active Model | `force` is consistent with the Common Request | The following is a list of the most commonly used methods of measuring the number of people who have lost their lives. |
| Provider settings                            | Settings            | current Provider Config        | No longer dependent on Legacy Shared DTO      | Current forms and save structures unchanged                                                                            |
| The old configuration migration after launch | No direct UI        | Legacy importer                | Private type single-directional import        | The old configurationcontinue is available                                                                             |
| Off-Peak edit                                | Automation Settings | Off-Peak product draft         | Delete the uncalling old components           | Current scoped Selection View                                                                                          |

### 3.3 Shared And Divergent Behavior

| The focus          | Sharing rules                                            | Keeping the Difference                                                      |
| ------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------- | --------- | -------------------------------------------------------- |
| MCS                | All request projections are using force.                 |                                                                             | property` | Full and Micro Compact keep their compression algorithms |
| Model create       | Static facts only come from the Registry                 | Assistive execution can continue to transmit effective execution parameters |
| Legacy persistence | Only convert one way after the importer reads the border | Do not change the current Config Repository                                 |
| UI                 | The legacy provider DTO is no longer referenced          | The product's Draft, Commit sink and controls remain independent            |

### 3.4 Feature Relationships

| Grade          | From                         | Relationships        | To                            | Why?                                        |
| -------------- | ---------------------------- | -------------------- | ----------------------------- | ------------------------------------------- |
| must-inspect   | Active Model + runtime force | projects-mcs-through | Full Compact                  | The current bug is                          |
| must-inspect   | Core helper calls            | creates-through      | Runtime ModelFactory          | delete invalid parameters for all calls     |
| must-inspect   | Legacy store                 | imports-through      | Personal Provider Config      | Keeping Released Data Compatible            |
| should-inspect | Shared barrels/tests         | exposes/depend-on    | Legacy Provider DTO           | Preventing the spread of the Old Covenant   |
| invariant-only | Conversation/Off-Peak UI     | must-not-change      | Draft/commit semantics        | This is a complete list of all the products |
| invariant-only | local/remote delivery        | must-remain-isolated | continuous/replayable runtime | No protocol or restore changes              |

### 3.5 State Owners And Commit Sinks

| The facts                  | Authorized Owner                       | The boundaries behind Todo                                   |
| -------------------------- | -------------------------------------- | ------------------------------------------------------------ |
| MCS static support         | Active Model.properties                | It's not changing.                                           |
| MCS `force`                | current Agent Runtime execution config | request/Compact Projection Consumption, not entering Factory |
| Model Static Config        | current process Registry               | The call party cannot be covered by Factory input            |
| Legacy serialized provider | Legacy reader/importer Private borders | Instantly projected to current Layer Update                  |
| current Provider Config    | Provider Config Service/Repository     | The legacy sharing DTO is not reliable                       |

### 3.6 Graph Drift Candidates

- Feature Graph The Full Compact has not yet been declared must share the MCS force formula with the Common Request; this Todo supplements the invariant and code seed;
- The Provider Registry node still retains the retired `ModelConnectionPort`, `ModelRef`, `AiSdkModelRegistry` code seed. The implementation of this Todo or final chart audit should be replaced by current Registry/ModelFactory seeds;
- Graph's modelcapability code seed still contains `modelInputPresentation.ts` that has been confirmed unused and must be removed after delete.

## 4. Implemented in order

### Step A: Complete the failures test with Spec accuracy

1. Adding the Full/Auto Compact failure case of `property=false + mode=force` to the Core Compact test;
2. assert selection, token estimate, preserved history and the final Provider request using the same MCS Bul fact;
3. update MCS/Compact current spec, which explains the full compact coverage of the repair;
4. A structural test for legacy importer private boundaries is created to demonstrate the need to withdraw from Shared export and UI/E 2 E dependencies.

### Step B: Repair the Full Compact

1. The uniform formula for calculating the `compactActiveConversationImpl()` after obtaining `compactModel`;
2. Repeat all projections in Compact using the same boolean, without the downstream helper repeating inferences;
3. Keeping the Common Request and Microcompact existing implementations;
4. The `midConversationSystemMode` was deleted and sent to ModelFactory.

### Step C: Close the Runtime Model Factory Contract

1. The following is a list of the most commonly used methods for deleting invalid fields from `RuntimeModelFactoryInput`:
2. delete invalid passing of call points such as Turn, Compact, Memory, Title, Verifier;
3. The following are the results of the study: `visibleMaxOutputTokens` `reasoningMode` `requestDependencies`
4. Coordinate with the Todo 12 with the `ApiProviderModelRuntime` synchronous file changes, ensuring that the final validation precedes Model create;
5. Add static to zero check and prohibit the re-transmission of Sparse properties/providerOptions into Factory.

### Step D: Legacy Provider Contract Privatization

1. The minimum set is determined by scanning the symbols `dep:refs --list-exports` and;
2. The Services Legacy directory is a non-exported serialized DTO/parser/helper.
3. migration Legacy reader, importer, runtime input and special test;
4. From Shared delete to export, helper and verify only the old public type of test;
5. UI/E 2 E fixtures: The current Config fixture is used to directly write the old JSON when veriymigration is required.
6. The conversion result of keeping old data to current Config is completely consistent.

### Step E: Delete dead code and receive it mechanically

1. Reviewing and deleting the unused file that has been confirmed;
2. Cleanup barrel, mock, fixure, comment and Feature Graph stale seed;
3. Running to zero command, special tests and warehouse restrictions;
4. Update Todo state and submit a separate Conventional Commit after the roadmap.

## 5. Accepted Cases

| Case ID | Setup                                                               | Action                               | Assertions                                                                       |
| ------- | ------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------- |
| MZ-01   | Model MCS=false, runtime mode=force                                 | Full Compact                         | The entire chain is estimated and requested by MCS shape selection               |
| MZ-02   | Model MCS=false, runtime mode=auto                                  | Full Compact                         | Keep the legacy user reminder shape                                              |
| MZ-03   | Model MCS=true, runtime mode=auto                                   | Full Compact                         | According to MCS shape request                                                   |
| MZ-04   | Automatic Compact has Active Model A                                | Registry update to B after trigger   | Still using A with current runtime force                                         |
| MZ-05   | The call points for each Core Model Factory                         | Typecheck/ single-check              | No more four ineffective fields.                                                 |
| MZ-06   | The first is the "Fixed-Thinking" and the second is "Request-Auth". | Create and call Model                | Three parameters that remain in effect                                           |
| MZ-07   | Legacy Provider store fixture released                              | Starting the importer                | The result of the conversion is consistent with the migration, Shared No old DTO |
| MZ-08   | current Provider/Model Config                                       | Starting regularly with settingsread | Not in the Legacy parser/type                                                    |
| MZ-09   | Three candidates are dead files                                     | knip + dep:refs + delete             | No production, test, barrel or dynamic entry point remains                       |

This Todo is not a new conversation state combination, and does not require modification of the Formal Proof state machine; MZ-01 to MZ-04 using the Core unit/integration test proof. There is no new UI behavior, so no new Desktop E 2 E, running only the affected existing Provider/Compact regression.

## 6. Mechanical decomposition and veriy

### 6.1 Must be reduced to zero

```text
RuntimeModelFactoryInput.contextWindow             = 0
RuntimeModelFactoryInput.properties                = 0
RuntimeModelFactoryInput.midConversationSystemMode = 0
RuntimeModelFactoryInput.providerOptions            = 0

Core createRuntimeModel() The above field in the call          = 0
Shared Current public exports Legacy Provider store DTO  = 0
UI Current achieving yes ModelProviderModality The dependence          = 0
pixcodeDraftThoughtLevelSync.ts                       = deleted
modelInputPresentation.ts                           = deleted
OffPeakToolbarSelect.tsx                            = deleted
```

Strings such as `ModelProviderConfig` can continue to exist in the private type name of the importer; zero targets are Shared/current business public contracts, not banning Legacy parser for released JSON modeling.

### 6.2 Must be running

- Core MCS, Full Compact, Microcompact and Model lifecycle single measurements;
- Bootstrap Provider Registry Model runtime and request-auth monometer;
- Services Legacy reader/importer is a single test.
- Shared, UI and Desktop Provider fixtures are affected by the test;
- `pnpm dep:refs` is scopelessly reviewing each deleted Shared export;
- `pnpm knip`, only requiring that the Todo targetfile/exports no longer appear, and not disguising the entire stock as a Todo regression;
- `pnpm typecheck`;
- `pnpm lint`;
- `pnpm fmt:check`;
- `pnpm test:unit:affected`.

## 7. Finished definition

1. Full/Auto Compact,Microcompact uses the same MCS force formula as the regular Provider request;
2. `force` does not modify the Model properties, nor does it access the Model Config or ModelFactory;
3. Runtime ModelFactory only receives fields that still have real consumer semantics;
4. Core cannot cover the context,properties or provider options of the Registry through Factory input;
5. Legacy Provider store types and helpers are no longer Shared, Protocol, UI, Runtime or test public contracts;
6. Legacy Provider configuration that has been released can still migrate to current Config single-handedly.
7. All three unused files and their references have been confirmed to zero;
8. Todo 11 13, Dynamic Auth, Telemetry, Queue/Recovery and Remote semantics were not modified sequentially;
9. The special test was approved with mandatory access restrictions and submitted with Conventional Commit.

## 8. Implementing the result

- Full/Auto Compact only calculates the `mode === "force" || model.properties.supportsMidConversationSystem`, selection, estimation, summary request and preserved history together with the Boolean fact once the `compactModel` is obtained; new `property=false + force` regressiontest;
- `RuntimeModelFactoryInput` is reserved for `selection`, `visibleMaxOutputTokens`, `reasoningMode` and `requestDependencies` only. Core all call points have been deleted `contextWindow`, `properties`, `midConversationSystemMode` and `providerOptions` transmissions; test Factory also simulates Registry facts from the Model itself;
- The DTOs, parser and helpers of the old Provider Store have been moved to Services Private `legacyModelProviderSerialized.ts`, Shared Public Exports and the old Public Test types have been deleted; Legacy reader/importer remains unidirectional migration capability;
- `pixcodeDraftThoughtLevelSync.ts`, `modelInputPresentation.ts`, `OffPeakToolbarSelect.tsx` and Todo 13 have been shown to have deleted the old model preferences, Snapshots, Runtime Catalog helper that are not called;
- `ModelConnectionPort`, `ModelRef`, `AiSdkModelRegistry` and the old capability seed in the Feature Graph have been replaced as current Registry/ModelFactory/Active Model entry points.
- `dep:refs` proves that Legacy DTO is only left to importer private consumers; `knip` no longer reports the Todo targetfile, and warehouses with other unused baselines are not included in the Todo extension.

The following are the results of the tests for Core, Bootstrap, Services, Shared, UI and Desktop specifications, TypeScript and warehouse blocked resultrecord submitted by Todo.
