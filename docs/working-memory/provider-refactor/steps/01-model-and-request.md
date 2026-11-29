# M 1: Model and ModelRequest implemented

> State: Completed and staged
>
> The following is the list of the official languages of the Republic of Kazakhstan. 2026-08-12
>
> MR:!2006

The target design is [`../design/model/model.md`](../design/model/model.md). This article only records the scope, actual results and legacy issues of the implementation of M 1.

## Implementing the targets

M 1 How is the Unified Model Called Z? Previously, the main Agent, Compact, Repo Wiki and other auxiliary tasks read Runtime model ref, capability, provider options, API Key or Adapter Registry, model identity, request parameters and Usage attributions respectively from different states.

The goal of the phase is to get all production model requests across the same public boundary:

```text
existing Config / Registry / Runtime / Plan input
                    |
                    | The only compatible entry point installed
                    v
                  Model
                    |
                    v
              ModelRequest
                    |
                    v
            existing Provider Adapter
```

M 1 does not reconstruct the final Provider Registry. Old inputs allow continuous existence in the only compatible entry point; business calls behind the model do not understand the old Runtime and Registry.

## Planned slices

```text
M1.1  Public typeModel Adapter Wrapper with unit test
M1.2  Lord, please. Agent Loop,Automatic Compact,Usage with Trace
M1.3  Child Agent,Title,Goal verifier with Project Memory
M1.4 Git, workspace/generateText, WebFetch / WebSearch
M1.5  Repo Wiki
M1.6  delete the old call ModelPort,Runtime with Registry read
```

The phase is completed according to the entire M 1 calculation. The implementation can be subdivided into batches, but cannot maintain a parallel modelclient for a long time because some of the callers have migrated.

## The real result

M 1 has combined all known production models with calls to `Model.generateText()` or `Model.streamText()`, including the original independent Provider request chain from Repo Wiki.

Agent Loop acquired the Model at the start and maintained its reference throughout its continuous execution. The normal Step, Automatic Compact and Child Agent will no longer be able to determine the model status of the subsequent request through variable Runtime. Usage, Trace and message are attributed to the actual Model.

ModelRequest is no longer available with model, provider connection or any provider options. Properties, Option Specs and Options are handled at a single entry point; Provider-specific reasoning conversion is still assumed by the existing Adapter path.

M 1 maintains `ModelDescriptor` as the input structure at the time. The new Registry design will provide static viewing data with ProviderConfig and ModelConfig without changing the call boundaries of the completed Model.

For full implementation of facts and independent decision-making see [`01-model-and-request-implementation-log.md`](./01-model-and-request-implementation-log.md).

## Expanded scope of implementation

When Repo Wiki migration confirms its interrupted restore to the Wiki business policy, it should continue to be maintained on the Unified Model. The smallest Model Adapter injected into the old app-server also retains a clear compatible boundary.

The responsibility for the output budget is further clarified in implementation: Model strict validation call party input; Compact,Memory etc. Tasks that require smaller budgets are calculated by the task itself, not by the Model silent clamp.

These decisions did not change the M 1 target, but went beyond the details of the original type definition and were recorded in the implementation log.

## Reviewed after the merger

The main boundary between the Confirm Model and ModelRequest has been established, while the following closures are in Discovery: 0

- Workflow Child has not yet been officially used by Model Factory.
- Some of the unknown states of Property may be hardened to non-supported states.
- The model switching behavior of Guide has not yet been decided at the time of review, and has since been determined to be effective from the next Model Step in the current Loop.
- Dynamic Header refresh will still get the full Provider object back.
- The compatible entry point is still easier to use than the final target.

For more details on evidence and priorities see [`01-model-and-request-review.md`](./01-model-and-request-review.md). The issue of Model Source was addressed by the Registry and ModelFactory design continuum of M 2.

The guide/target timeline for the instant hit of the game is [`../design/interaction/interaction.md`](../design/interaction/interaction.md); the undecided hit in the review is reserved for the historical facts of the time.

## The Judgment

M 1 has been completed. The stable boundaries it delivers are:

```text
Business model calls
└─ Model.generateText() / streamText()

Single call input
└─ ModelRequest

Continuous execution as a model
└─ Agent Loop The possession is unchanging Model
```

M 2 replaces the Model's creative source, not returning to this public call chain.
