# Todo 133: thinkinglevel Naming and request to build boundaries

> State:**Draft, record only discussion, not authorized implementation; naming scheme not yet decided. ** The world is changing
>
> 2026-09-12 users requested to write down the draft and look at other questions. This item is not a previously delivered 19 item, does not automatically restore the Goal, nor does it modify the configuration, migration or SDK.
>
> The following is a list of the most commonly used names for the name of the country: [The next step is to create a new platform for the next generation of users. 95](./todo-95-builtin-reasoning-map-simplification-and-fallback.md) [Todo 113 second round directory and configuration](./todo-113-round2-research.md)

## Background and verified facts

- Users are concerned about whether the new and old models use the same naming standards, not just whether the same model is renamed.
- Todo 95 submit `2c1addd3d8` changed the `off` rule to `nothink`; the `none` rule to `disabled` was retained for the original GPT-5.6. Current Old value conversion entry point only deals with the source-limited `off/nothink`. 24 1
- Todo 113 submit `262c42e592` to GPT-5.4 /Mini/Nano,Qwen 3.8 Omni new contains a special value domain for `none`. Previously, these models lacked a dedicated configuration, and may have fallen to the general base of only the `disabled`.
- Thus, there is a shortage of older models using backward `disabled`, and new models using a mix of native `none` aluminum; the uncovered above unified submission will change and restore the native `none`. Mixing is in line with the then-permitted exception of the native `none`, but whether to continue with the exception is up for debate.
- The currentrequest main chain is validationlevel legality, and after the SDK builds the request object, `model-option-map-fetch.ts` only applies the Reasoning Map to the final JSON. The verified autorecorded master chain did not discover a branch that packed with `reasoningLevel === "none"` selectionmessage; this does not prove that all SDKs do not have relevant branches or that there is a confirmed SDK failure.

```text
Selection level → Validation of the domain → Keeping Map input
                                 |
SDK Creating a message/Request body               |
          |                      |
          +----→ Applications Reasoning Map → Send a request

If you SDK The first is that the product is not a product of the customer's choice. JSON Patch The report also states that the government is not able to cover the actions at this stage.
```

## Concerns of Users

The closes may be expressed by `thinking.type`, Bull switches, field omissions or requested construction branches. Unified names or copied original factories alone cannot replace semantics verification.

## The direction to be discussed (and not the implementation of the ruling)

1. ** Unified internal close identifier**: built-in configuration unified `disabled`, native parameters expressed by Map; revoked native `none` exception. The impact of selection and personal map should be assessed.
2. ** Priority original plant name**: native level is used; only the Bull switch, no native close name, is fixed for stable name. The new model can be adopted by a standard that is not always provisional.
3. **Request phase boundary**: First verify whether a specific SDK/interface needs to be consumed by the thinkingstate before packing; if any, specify its correct location. It cannot be solved by changing the string name, nor can it be created by a new state or a transform layer when there is no evidence.

## Scope of follow-up and acceptance

- [ ] Check the existing model/API/site rule, list the close value, actual requestfield, and the difference between default/close/low intensity thinking; specifically check the model that has no official close listing.
- [ ] The real-world build process of the SDK is tracked, with a differentiated request captured to verify whether there are issues with the late application of the Map; the targetfield can only be verified in the final JSON.
- [ ] Specify the rules that select names, UI text cases, and request parameters follow, and decide whether to modify the configuration or adapt the code.
- [ ] If renamed, evaluate the selection of `none` and the original `disabled` that have been saved, personal value domains and Map; specify the limited conversion range, not the full-scale replacement history data.
- [ ] The program is updated spec, completed failures test, and implemented; verified by the actual impact organization, and started a major regression without a draft.

## The border

- `minimal/low` is not considered to be close automatically; omitted parameters are not automatically close; models that do not support close cannot be named with unified newclosecapability.
- Do not allow General Runtime to decentralize its behavior by speculating on the vendor level string; current Map is only responsible for the request body changes it can express, and cannot claim to cover all packing phase differences.
- The user's custom values are not changed, the user's custom values are not changed, the user's history is not changed, the user's performance record is not changed, the Model is running; the new and old selection processors must be specified after the official decision in this section.
- Current only record issues with candidate programs, no discovery of new request failure, no implementation of Kimi Code plan access or other extension functions.
