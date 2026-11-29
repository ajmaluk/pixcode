# Todo 105: Simplify the list of individual/team account providers presetmodel

> state: implementing, configuring/registry verify and completing the reviews on a case by case basis. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## Requirements Confirmed

- List of Preset models of individual and team Account Providers remove `GLM-5-Turbo`, `GLM-5.2`.
- The scope covers both the account provider and the individual/team account provider at PixCode.

## The boundaries of scope

- This item only adjusts the preset members of the above Provider, and does not extend to delete the general modelcapabilityrule.
- The list of API Key Providers is not adjusted in order of Start Plan, Off-Peak or Common API Key Provider.
- Model Selection that is not saved by the user without changing the history session, task etc.

## To be executed

- [x] Locate the source of the Provider's preset list and remove the two models.
- [x] Update list test, check the rest of the preset model and out of scope Provider are not affected.
- [x] Results of the review settings page and model selection list; verify and close this item once it's done.

## Implementation of the evidence

- Only four individuals/teams were changed `builtinModelIds`, without deleting any modelcapability/cover rule or modifying the Start/Off-Peak template list.
- `account-model-membership.test.ts` simplifies the four Provider verifypresets while explicitly adding Personal to 5.2 /Turbo still enters the Registry. Repair of previous list assertfailure, after repair; Builtin integrity 14 article passed.
- The document maintains the list sync. history/task/ user configuration has no write or migration; settings share a list of resolutions with the selector, no new UI filtering.
