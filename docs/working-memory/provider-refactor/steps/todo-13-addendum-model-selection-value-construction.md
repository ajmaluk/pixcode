# Todo 13 Additional Resolution: ModelSelection values constructed with Option missing semantics

> State: Absorbed and completed
>
> The date of the event is 2026-08-25
>
> The following is the list of the official languages of the Republic of Kazakhstan: [`todo-13-target-host-model-selection-authority.md`](./todo-13-target-host-model-selection-authority.md)

This article independently retains the supplementary ruling after discussing Todo 13; its scarcity-value construction and Select/Submission two-phaseemantics have been absorbed into the Todo 13 official implementation and design.

## 1. Core Conclusions

`ModelSelection` is an unchangeable selection value, not a variable container of the continuous patch Provider, Model and Options on the original object.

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

After the model identity change or Option adjustment is completed, the sender submits a new complete `ModelSelection` value. Registry and ModelFactory consume the value, but are not responsible for converting the old Selection into the new Selection.

The term should be distinguished:

- `ModelSelection`: contains the full selection value of `providerId`, `modelId` and the selectable `options`;
- `ModelSelection.options`: Only save the obvious option within Selection.
- A model selection option for a complete switch without rebuilding a model selection option for a `ModelSelection` switch should be called a rebuilding a switch.

## 2. Model identity switching by the sender reconstruct Selection

Switching from model A to model B does not cover `providerId/modelId` on the old Selection, nor does it require a publicly available set of algorithms for the migration or compatible old options.

```text
Old ModelSelection A
|- providerId: provider-a
|- modelId: model-a
`- options: A The obvious intention

Selectiontarget model of the user B
        |
        v
The switch is reconstructed based on the target candidate and the user's intention.
        |
        v
New ModelSelection B
|- providerId: provider-b
|- modelId: model-b
`- options: Only include this explicitly specified B The value of
```

The following is a list of the most commonly used terms in the English language:

```ts
const nextSelection: ModelSelection = {
  providerId: target.providerId,
  modelId: target.modelId,
};
```

The government has banned the unfolding of old objects as a general switching mechanism:

```ts
const nextSelection = {
  ...previousSelection,
  providerId: target.providerId,
  modelId: target.modelId,
};
```

The latter accidentally brings the source model's explicit options into the target model, making the switching behavior dependent on the shape of the old object. Even if two modelcurrents happen to support the same option, the public cannot infer that the user wants to inherit it; if a specific interaction is to switch the support pair with a certain settings, the interaction should explicitly construct the target selection and leave the product contract alone.

## 3. Option adjustments for the same model still generate new values

The model identity remains the same when the current model's reasoning is changed, but the result is still a new `ModelSelection`:

```ts
const nextSelection: ModelSelection = {
  providerId: current.providerId,
  modelId: current.modelId,
  options: {
    reasoningLevel: "high",
  },
};
```

The Option editor of the same model can consciously retain the remaining visible leaves in the Selection; this is the same selection intent, unlike the automatic migration source model options when cross-model. In any case, the final submission of the new value does not require the Registry, ModelFactory or Session owner to modify the Selection in the original format.

## 4. Options save only explicit intent

`ModelSelection.options` is a rare structure:

- Selection without explicitly designated leaves;
- `options: {}` should be classified as the entire `options` field missing;
- The official Selection does not save `null`; the patch API can be used to express clearance with `null`, but drop the resultdelete corresponding leaves;
- The user specifies selection a value that is exactly equal to the current default value, and still belongs to the explicit pin, and should save;
- The UI only displays current default values, and does not constitute explicit attribution.

```text
New ModelSelectionClearly options)
        |
        | + current Model Config Option Spec default value
        v
Target Worker ModelFactory
        |
        v
Active Model.optionsComplete and unchanging
```

The default values that ModelFactory resolves enter only Active Model, and do not overwrite Draft, App Recent, Session Selection or other product records.

## 5. MaxOutput Tokens current boundaries

`maxOutputTokens` is reasonably part of the `ModelSelection.options` general contract, but the current model selection interface does not intend to assign it a value. The normal behavior of this round is to keep the leaf missing, and ModelFactory uses the default value in Model Config.

This means that current does not need:

- Succession or clean-up policy for the `maxOutputTokens` design to be switched to model;
- To create a complete Selection array, write the default `maxOutputTokens` to Selection.
- Actively fill this field in a UI, RPC or repository that does not currently correspond to explicit interaction.

In the future, if a product actually opens `maxOutputTokens` edit, it will need to clarify the interaction, persistence and inheritance semantics; the caller will then explicitly write the user selectionwrite new Selection without changing the general boundaries of this text.

## 6. Implementation and review of checkpoints

1. The model switching caller reconstructed `ModelSelection` based on the target candidate without opening the old Selection coverage identity;
2. Registry/ModelFactory does not provide cross-model Options migration, blank or guess helper;
3. Current paths to `maxOutputTokens` input without a clear field absence;
4. ModelFactory applies Model Config default values to missing sheets and only fixes the full result to Active Model;
5. Session restore, RPC round-trip, UI display and repository save cannot overwrite Effective Options Selection;
6. The test shows that Selection is new across models, Option edit appears on the same model, and the missing `maxOutputTokens` is not materialised.

## 7. Not a target

- No other set of Selection Builder domain services; ordinary callers can use small pure functions to reduce repetition, but the function has no state or default values;
- The `ModelSelection` is not converted into a variable class;
- The model does not change the Model Config Option Specs, ModelFactory validation or Active Model lifecycle.
- Adding a settingspage or product entry point to the current unopened `maxOutputTokens`;
- The Select phase and the Submission phase are not implemented as two model identities or Options Schema.

## 8. Select and Submission two-phase

All referencemodel products state that they are in two stages according to existing behavior, and are no longer invented by Automation, Repo Wiki, Bot, Off-Peak, Subagent and Sidecar respectively:

```text
Select
|- User preferences, draft or reusable product configuration
|- modelSelection It can be missed.
|- Missing indicates the preferred model for the product from a defined source
`- Can be re-edit, not representing once the work has been submitted
        |
        | Product trigger execution
        | The results of the analysis provider/model
        v
Submission
|- The first is to bring the ModelSelection
|- options Save only the explicit coverage
|- The entrance QueueDo not re-read the preferred model after waiting, remote transmission or retry
`- Finally handed over Target Worker Registry / ModelFactory
        |
        | Model Config The default value is only set when created
        v
Active Model
`- The complete, unchanging fact of the execution
```

Select is the product state stage, not the new domain type called `ModelSelect`. The reference model in Select and Submission uses the same `ModelSelection` Schema; the only difference is whether the external state allows for missing and when the model status is fixed.

### 8.1 Phase change rule

The judgement is not based on the product name, but on what the object current expresses:

- Draft, user preferences and reusable configuration belong to Select;
- A work that has been accepted by the system and will be performed is a Submission;
- When `modelSelection` is missing in Select, the product trigger executes the border parsing model of preference that forms Submission;
- Submission is accepted, and subsequent queues, waits, tickets, remote transmissions, restore and retry use Selection as determined in it.
- During the waiting period, the default default is not silently re-selected even if the Host preferred,Provider Config or model visibility changes; the target worker specifies failure in the actual build model by running Registry validation;
- The Selection string defined by the `providerId/modelId` requires that `ModelSelection.options` is defined, so the Option Spec default value cannot be materialised into.

```text
Select.modelSelection The lack of
        |
        | The source of preference for readtrigger
        v
Submission.modelSelection
|- providerId/modelIdDefined
`- optionsStill scarce
        |
        | Wait for it. / Queue / Retry
        `----------------------> Not re-created Select
```

Selection can be inherited from the source submission by the semantics of the product if a new submission is generated; this is to explicitly construct a new value when creating a new submission, rather than having the old submission readdefault model before execution.

### 8.2 Existing product classification

| Product/scenes   | Select Stage                                                                                                      | The boundaries of Submission                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Regular session  | Composer / Draft                                                                                                  | Users sent and received by the system                         |
| Automation       | Preference for the model of choice in Automation record                                                           | The timing triggers                                           |
| Repo Wiki        | Model selection in the generated page or save configuration                                                       | User clicks generated                                         |
| Bot              | Model preferences in bot configuration                                                                            | Receive a message and create a task                           |
| Subagent         | Selective model override in profile                                                                               | create Child Agent                                            |
| Off-Peak         | Model selection in createpage                                                                                     | User submits and receives the task when the system is updated |
| Title/Memory/Git | There is usually no independent long term Select, which is intended to be used to get context from current calls. | Each time Sidecar calls to form its own executive Submission  |

Automation record is a reusable Select. It keeps the default mode of the Workspace string unsave `modelSelection`; each time the timed trigger reads the host preferred then, it forms the specified Submission. Host preferred Submission has been changed again without affecting the Submission that was formed.

Off-Peak forms Submission when the user confirms the creation task and is accepted by the system, so Selection is fixed at that boundary. Subsequent waiting, receiving and sending only this Submission, not re-read Host preferred.

When the Subagent Profile is not overridden, the boundary of create Child Submission is taken from the Parent Active Model; after the Child Submission is formed, the boundary of create Child Submission is no longer followed by the later model changes at the parent level.

### 8.3 Implementation of Checkpoints

1. Each product specifies its own Select owner and the existing event that forms the Submission, without sharing the variable Select Store;
2. Select may be missing `modelSelection`, Submission does not allow missing a specific provider/model;
3. The parsing of the preferred model occurs only at the boundary of Select and Submission; the scheduler, Queue consumer and Retry runner do not parse again;
4. Submission persistence, protocol and remote transmission complete with the rare structured `ModelSelection`;
5. Registry update can only allow for a default in the ModelFactory where the existing Submission has been specified, without triggering a silent fallback.
6. The test at least covers the preferred model of the submission in two sequences of the submission before the change in the submission and after the change in the submission, proving the fixed boundary is correct.
