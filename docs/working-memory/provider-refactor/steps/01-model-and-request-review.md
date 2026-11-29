# M 1 is fully reviewed

> State: history review snapshot; current phase conclusion see [`01-model-and-request.md`](./01-model-and-request.md)
>
> The date of the event is 2026-08-13
>
> The following is the list of countries that have been granted the status of a terrorist organisation: [`01-model-and-request.md`](./01-model-and-request.md)
>
> The target design: [`../design/model/model.md`](../design/model/model.md)
>
> The following is a list of the most commonly used methods of measuring the number of people in a country: [`01-model-and-request-implementation-log.md`](./01-model-and-request-implementation-log.md)
>
> Follow-up ruling: Guide/Instantaneous Loss has been determined to be effective in the current Loop, see [`../design/interaction/interaction.md`](../design/interaction/interaction.md). The official status of the unresolved state of the review was maintained.
>
> The following is the list of the most commonly used names for the 1: `84f12ba306` `staging` `bfc91c54a9`

## The Conclusion

M 1 has established a unified `Model`/`ModelRequest` calling border, and the main Agent, Compact, Subagent, Title, Goal, Memory, model tool, Git, workspace generateText and Repo Wiki production modelrequest have entered this link. The product code is scanned without discovery, but still bypasses the Model, directly calling the business client of OpenAI, Anthropic or other Provider SDKs.

This review has no discovery P 0 issue. P 0 here refers to the problem of not being able to use the main model calls in a wide range of environments, data destruction or loss, credential leakage, security border failure, or the simultaneous failure of major entry points such as Desktop, CLI, Remote. The report also highlights the importance of the new rules for the use of the internet.

The top priority issue is that the production installation of Workflow Child does not carry the official `modelFactory`. It still created Model through Core's compatible factory, breaking the formal working unification of the Model from the Model Factory to achieve the unchanging completion conditions of the Model. This is a domain-specific P 1 closure gap: it may affect the Registry update of Workflow in the same Loop, but it will not make the normal Agent main chain or entire product unusable.

Thus, the more accurate state of M 1 is:

```text
Public Calls to the Border        It's finished.
Production calls for entry point migration    It's finished.
It's normal. Agent lifecycle It's finished.
Production assembly machinery and shutdown    There are still Workflow The gap
History Compatible Entry Point is retired    Not yet finished
```

It is recommended to add a short-cycle M 1.1 closure, not reopen the entire M 1, nor to mix these issues into the M 2 Registry design.

## Scope of review

The review focused on four questions: whether the phase target is fully landed, whether model calls are still sidetracked, whether migration changes existing function semantics, and whether new boundaries actually prevent the spread of the old design continuum.

check covers the build location of the `AgentRuntime`, the `Model` create and call location, the validation of Model Properties and Options, the dynamic Header refresh, the Loop behavior of the Guide, the Usage/Trace attribution, and the migration result of Repo Wiki. The latest CLI changes to `staging` are focused on the desktop presentation context, without changing the Model,Adapter or Workflow assembly conclusions of M 1.

## P 1: Workflow Child has not entered the official Model Factory

The installation chain for normal Runtime is clear:

```text
createPixCodeApp
    |
    v
Runtime Model Factory
    |
    v
AgentRuntime
    |
    v
Loop Holding is unchanging Model
```

Direct Expert Workflow and Script Workflow Child only insert `AgentRuntime` into the new `modelAdapter`:

```text
Father Agent Runtime
    |
    +-- It's normal. Subagent
    |      └─ Succession or formal acquisition Model Factory
    |
    +-- Direct Expert Workflow Child
    |      └─ modelAdapter -> Core Compatibility Model
    |
    └-- Script Workflow Child
           └─ modelAdapter -> Core Compatibility Model
```

The corresponding code is located at:

- `apps/pixcode-cli/packages/bootstrap/src/app/workflow-facade.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/script-workflow-child-runtime.ts`
- `apps/pixcode-cli/packages/core/src/runtime/methods/runtime-model.ts`

The compatible Model still meets the surface interface of the `Model.generateText()` / `streamText()`, so the conventional model call scan does not identify it as a sidebar; the difference occurs in the formation process of the Model. compatiblepath uses a loose default value and requery the variable Registry when calling the Adapter. As long as `providerId/modelId` remains the same, updates to the API Key, Endpoint or Physical Provider object may affect the current Workflow Loop.

This is inconsistent with the lifecycletarget of M 1:

```text
expected
Loop Starting -> create Model A -> All of them. Step Use of A -> Loop End of the day

Workflow Current risks
Loop Starting -> Compatibility Model
          -> Step 1 query Registry A
          -> Registry update
          -> Step 2 query Registry B
```

The two categories of Workflow Child are required to have an official Model Factory. The test should cover the Registry, while the model identity, connection and binding options remain stable when the Child Loop changes during its run; the Child explicit selection creates a new Model from the official factory when the other model does.

## P 1: Property of unknown lithium may be explained as unsupported lithium

M 1 allows the Model to send unified validation images, PDFs, tool calls and structured outputs before a request is made. The boundary itself is established, but the current Catalog mergeresult uses the Bull value to express capability, and some unknown facts will be filled in as `false`. Once this value enters Model Properties, the request is hard-rejected.

```text
Catalog There are no clear facts.
        |
        v
Merger results are filled in false
        |
        v
Model Property = false
        |
        v
request is Adapter Previously rejected
```

The most obvious scenario of risk is a custom model that is not included in the Catalog but actually supports images or PDFs. The old link may send the request to the Provider, and the new link may be based on the missing `false` pre-reject. Structured Output also has the same modeling problem; the Memory Selector for the current actually sending JSON Schema is located in the Semantic Recall branch of the default close, so it is not currently online P 0, but must be processed before the branch is opened in the future.

The default current for Tool Call is `true`, with no similar missing regression; when explicit configuration is `false`, the coding agent requesttool is rejected in accordance with declarationsemantics.

This is not a simple delete unified validation. For each Property, separate fact sources and unknown statepolicy must be confirmed: which capabilities are hard-to-understand for entering the Registry, which can be attempted in the absence of fact, and which require tri-state expression. The new hard validation field should not be added before the completion of this ruling.

## P 2: Modelsemantics in Guide has changed, but productsemantics has not yet been decided

M 1 fixed the Model of Agent Loop. The Guide will connect a user input to the current Loop without opening the new Loop. Session Selection can be updated to B when a user sends Guide pre-selection model B, but the current Loop still holds A:

```text
Turn Starting with binding Model A
        |
        v
The user is Composer selection Model B
        |
        v
Guide In-line current Turn
        |
        +-- current Turn Continue to use A
        |
        └-- Next time, new Turn Use of B
```

This is in line with the M 1 rule for locking a Loop in-model identity, but may not be in line with the product mindset for locking a Guide/Loop in-immediately. If the product finally requests an immediate modification of the Guide, it needs to be defined as the current loop within the Model Switch boundary, while the Selection,Model,Usage and the current update execution have been switched to the model-message. This decision is subject to the Submission/Guide topic; M 1 should not be resolved by restore the Step-by-Step read Session default model.

It is currently a local, expected behavior difference, not a P 0.

## P 2: Dynamic Header refresh will still get back to the full Provider object

Providers like Start Plan need to refresh the Header once before each physical request. The current adapter is refreshed and resets from the Registry resolve to the same `providerId/modelId`, and only the checkmodel identity remains unchanged:

```text
Binding Model A
    |
    v
Refresh once and for all Header
    |
    v
Re-creation resolve providerId/modelId
    |
    +-- The same identity: accepting the new Resolved Model
    └-- The first is the "Blessed One".
```

This allows the existing Plan to be maintained, but the refresh range is larger than the dynamic certified materials of the update-only Plan. The same model's Endpoint, API Key or Provider instances may also be entered into the current Loop with Registry update. It continues the behavior of the old Plan link, not the newly introduced general regression of the M 1; from the perspective of the target architecture, it still weakens Model invariance.

When rebuilding the Builtin Provider/Adapter, the dynamic certification materialsrefresh should be separated from the complete Model/Connection re-parts. The current stage is not suitable for the certification protocol to be changed by hand.

## P 2: Compatibleentry points are still too easy to access

Core current receives `modelFactory` or `modelAdapter` and automatically enters the compatible Model when it is not in Factory. The design ensures that the old test and embedded call continuum run, and makes it impossible for the installation omissions of the production Workflow to be type-systemed or checkdiscovery-initiated.

In addition, a small number of core capabilities are still used to judge whether `modelAdapter` exists as a availability, while `AgentRuntimeDeps` retains migration fields such as `modelConnectionPort`, Runtime limits and Provider Options. Current official Runtime has both the Adapter and Factory, so these residues do not cause main chain functional failure; they will prevent the creation of a Runtime that relies solely on Model sources after the M 2.

M 1.1 should separate production assembly and compatible assembly: production runtime must be provided by a formal Model Factory; real state-only runtime and testcompatible objects use explicitly named construction paths. The compatibility entry point can be set for as long as possible, but cannot be set for the absence of an optional field implicit trigger.

## Confirmed no sidewalk parts formed

Repo Wiki has deleted its own Provider client, using the Model within the CLI through `workspace/generateText`. The restore is still part of the Repo Wiki business policy, and the Model only returns to `finishReason` and Usage. The old app-server, which lacks `finishReason`, detects a clear failure, is a confirmed compatible border, not a regression of the new discovery.

The main agent, the general subagent, the automated/micro/reactive compact, the title, the goal verifier, the project memory, the webfetch, the websearch, the git commit message and the workspace generatetext, all make requests through the model. Provider-specific reasoning parameters are still converted by the Adapter path, without re-exposure to the business caller.

Usage,Trace and message persistence have been attributed to the actual execution of the Model. currentscan does not read Composer or the variable Session default model to record the production path of Usage after the discoveryyrequest is completed.

## P 0 The boundaries of judgement and trust

The P 0 has not yet been confirmed. The problem of discovery has a clear scope: Workflow installation only affects Workflow Child; Property missing the semantic recall of some of the custom multi-module models and defaultclose; Guide only affects current Turn internally input; and Dynamic Header risk only exists in Providers that require pre-request refresh certified materials.

This is not a bug that has proven that there is no P 0 bug. Judging based on static production call scans, constructed chain checks, pre- and post-entry test records of M 1, and incremental review of the latest staging. Current Environment: There were few tests that could not be run again due to insufficient disk space and the existing failures in the warehouse that were not related to the Provider, so the trust needs to be increased through Workflow and customized multi-modal model oriented testing.

If the severity is ranked by current evidence:

| Grade | The Conclusion                                                                     | The impact                                                                                                    |
| ----- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| P0    | Unknown                                                                            | No evidence of data breaches or safety accidents                                                              |
| P1    | Workflow Child not using Factory                                                   | Connection or configuration that may be mixed in the same workflow loop after the update                      |
| P1    | Unknown Property Hardensed to `false`                                              | Can reject actual workable custom images/PDF models                                                           |
| P2    | Guide continue using the current Loop Model                                        | Product semantics unresolved and affecting local interaction                                                  |
| P2    | Dynamic Header refresh to Full Provider                                            | inherited risks affecting the immutability of special plan providers                                          |
| P2    | Compatible entry point with old dependency still available for production assembly | The government has also been criticized for its lack of transparency and increased risk of further migration. |

## The recommended order of closure of the M 1.1

The first step is to repair the formal Model Factory installation of Workflow Child and establish lifecycletest. This is the only structural gap in production capacity that has been confirmed.

Step two defines the unknown statepolicy of the Property, prioritizing veriycustom image/PDFmodel; Semantic Recall remains closed until the policy of Structured Output is test protected.

The third step is to make Runtime a mechanical constraint on the Model Factory's production requirements, so that the compatible factory only serves the obviously compatible scenario. The modelcapability remains in the delete Core with the old Adapter.

Guide and dynamic Plan Header are reserved for Submission and Builtin Provider topics respectively. They need to be clear about product/protocolsemantics, not mixed with workflow terminology.

M 1.1 The following conditions are fulfilled:

- All production of the `AgentRuntime` that will execute the model request have obviously been officially granted the Model Factory.
- Workflow Child continues to use Model Facts and Connections while creating during Registry update.
- The image, PDF and Structured Output of the custom model will not be misjudged as unsupported by the lack of aluminum.
- The entry conditions for the compatible model are clearly visible in the code, and there is a test that proves that the formal installation will not fall into the path.
- Guide and dynamic Header's undecided semanticscontinue retain the corresponding subsequent themes without temporarily changing the behavior.
