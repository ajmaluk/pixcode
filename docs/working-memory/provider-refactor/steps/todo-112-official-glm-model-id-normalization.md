# Todo 112: official GLM real Model ID size write unified

> State: Official ID standardization, incremental migration and rollback border verification completed. I'm not sure what I'm saying. Implementation/test evidence, cross-border review and real environment restrictions see [Delivery of the batch](./provider-todos-105-113-delivery-review.md). 2026-09-10

## 1. Target and boundary

Users requested the authentic `modelId` of the official GLM to be unified, not the new display name or just the enhanced UI. The target style is `GLM-5.3`, `GLM-5.3-Flash`, `GLM-5.2`, `GLM-5-Turbo`; new selection, save and actual request using unified IDs.

- Only handle the official template and the official account model source of PixCode/account provider; do not change the third party/cluster entry point, such as OpenRouter, OpenCode, MiniMax, and do not transcribe custom Provider globally by model name.
- This does not include quota cards, balance tips, plan promotional documents and their formatting functions.
- No new display name field, no UI, no Registry, or adding a full-size write conversion to the request adapter.
- The user can't change the Provider ID, Access, Protocol, Base URL, reasoning level or modelcapability. The model add-on is deleted by the corresponding Todo, without the need to write down the size of the deleted model.

## 2. Current facts and the position to be changed

### 2.1 Official Template:List changed with the exact rule

In `config/provider/pixcode-builtin.json`, the current `zai-api`, `account-provider-api` each have a 21 sub-letter GLM member, which corresponds to the combined 42 article GLM `templateModelRules`.

- Modify the `builtinModelIds` of the two templates, while modifying the corresponding `templateModelRules[].modelId`; the latter is strictly matched and cannot be changed only in the list.
- For example, `glm-5.3` → `GLM-5.3`, `glm-5.3-flash` → `GLM-5.3-Flash`, `glm-5-turbo` → `GLM-5-Turbo` is the most common type of.
- Implement a pre-spelling list of all models within range covering the rest of the GLM models and FlashX, Air, Vision and Date Back; cannot be spelled with the overall `toUpperCase()` Guess Specification, cannot be modified version number, cannot be separated structure or can't be removed back.
- Current list and rule are just baseline investigations. The [Todo111](./todo-111-account-coding-plan-api-key-and-standard-api-templates.md) is split into four templates: a list of official common API/Coding Plan APIs updated as final templates with precise rules that do not reintroduce old templates or repeat the name change.

### 2.2 Start: Unified entry point in the official model list

`packages/services/src/model-provider/zaiStartPlanBilling.ts`'s `resolvePixCodeStartPlanBalanceModelIds()` is derived from `capabilities`'s balance, without ever using `show_name`; currently only the size of the write is not related to the overhead, the output retains the original spelling. `model:<id>`

`codingPlanProviderAvailability.ts` will give the result to the account resolution, `packages/provider/src/account-provider-resolution.ts` and then use its static `builtinModelIds` to replace Start. So just change the Built-in JSON to invalid, and you might still see small text after refresh.

```text
Official Start balance response: Keep the original data
    -> The Capability of Extraction model ID
    -> Officials GLM ID Standardization and weighting
    -> Account Provider List of models
    -> Registry / modelselection
    -> Save and real-time requests ID
```

- The official listing borders handle the known GLM's target spelling, with the unknown model remaining the same; the balance response is not changed, nor does the standardization spread to other providers or quota displays.
- Keeping original rights, blank lists, pending and going back to semantics; not being able to map to a service end without a model being assigned.
- Individual/team and default account current static lists have been written in the above large-scale style, check consistency; do not change the binding default Ticket, fixed execution or model identity.

### 2.3 Public consumption chain is unchanged

- `packages/provider/src/config/model-config.ts`'s recommended rule `modelMatch` has been omitted and no general rule needs to be rewritten; the exact rule for the template/provider remains strictly matched.
- `effective-model-selection.ts`, modelvalidation and Registry continue are not included in this official list to allow for the release of all providers.
- Settingslist and Chat/automation/Subagent/Wiki share Registry/Selection View results without adding to the display conversion; their draft, save time and persistence attributes remain the same.
- Adapter current transmits the binding `modelId` to the SDK as it was originally intended to do so; no settings display large-script, request to stealthily change the side of the small-script.

## 3. Compatible boundaries decided

### 3.1 Has a small writing selection and personal coverage

Old subtitles Selection, personal model accurate coverage, personal members/sequences will not be automatically updated due to Built-in. When the new list is strictly matched, these old references may become invalid or non-renewable.

- The Todo 111's non-migration rule is limited to two templates that are not yet in use, and does not automatically extend to the full Start history selection and user personal configuration.
- The user added the ruling: in the selection entry point, the old model ID of the official GLM is clearly written down in the name change table established in this round, improving the migration robustness; not to be matched to third parties, custom providers or public runtime, nor to create a new migration system for this purpose.
- This round does not extend the individual model to include migration that accurately covers/members/sequences, is not to be confused with the old Selection migration, and is no longer listed as a confirmation item.
- In any case, the actual execution model in historyymessage does not rewrite using statisticsrecord under the new name; nor does the execution in operation recover or replace the model.

### 3.2 Official endpoint acceptance

Changing the real ID will change the `model` in the actual request. The user has confirmed that the official endpoint of this round accepts the target size as a prerequisite for implementation, no longer requiring a repeat decision or proving compatible with the Internet as an open/end gateway ban.

- Implementation still requires a verify list, precise rule, migration result and final request ID, without changing to a display name scheme or a runtime typewriter.
- This evidence is user-confirm, not written as a requestverify by the current round of machines; if real evidence to the contrary is implemented, then record specific problems without prior expansion of the third party compatible scope.

## 4 Implementation, testing and completion of standards

Landing Added: The Todo 109 has frozen the database conversion to a migration with checksum, and cannot change the history script. The existing library-level mechanism adds Agent `0021` / App `0003`, modifying only the current `session_entry` `runtime/model_selection.modelSelection.modelId` and `automations.model_selection.modelId`. Only accept the official account ID; do not touch the Personal ID, history message/part, automation_runs, session_input, time ticket, old field or time tab. migration SQL constants are frozen, not dependent on real-time recommended directories. The old non-database Subagent/Bot/Wiki importcontinue has the same known ID standardization in their respective already-migration entry points.

Implement a precise spelling chart (scale-only, no variations, separator and number): `GLM-5.3`, `GLM-5.3-Flash`, `GLM-5V-Turbo`, `GLM-5.2`, `GLM-5.1`, `GLM-5.1-Highspeed`, `GLM-5`, `GLM-5-Turbo`, `GLM-4.7`, `GLM-4.7-FlashX`, `GLM-4.6V-FlashX`, `GLM-4.7-Flash`, `GLM-4.5`, `GLM-4.6`, `GLM-4.5-Air`, `GLM-4.6V`, `GLM-4.6V-Flash`, `GLM-4.1V-Thinking-FlashX`, `GLM-4.1V-Thinking-Flash`, `GLM-4-FlashX-250414`, `GLM-4-Flash-250414`, `GLM-4V-Flash`, `zai-standard-api` / `account-provider-standard-api` uses a raw directory; the plan template `zai-api` / `account-provider-api` only retains two copies of Todo 111 confirm. Non-GLM members remain the same; unknown GLM does not know how to spell.

- [x] Pre-update Specifications, listing the exact name change lists and final template attributes for all GLMs within the scope.
- [x] First, the test is differentiable, then the list/precise rule and Start list entry point changes are implemented; the size of the variable, the repetition of the entry, the unknown model, the empty list and the capability set are not extended.
- [x] The official template members correspond to the exact rule, the original activation, capability, reasoning configuration remains the same; the third party names GLM, custommodel and non-GLM remain the same.
- [x] The verification of public selection remains accurate, with individual coverage and old selection handled by final decision; no historyymessage/use statistics, no introduction of new Selection execution by-paths.
- [x] E 2 E check official settings/model display is the real ID, the actual binding and the wire using the same ID; local and remote replicate the original delivery chain, without changing the desktop continuous/mobile replayable boundaries.
- [x] The entire batch performs the relevant single-test, type check, lint and request ID assert, without repeating the full regression for each model; the official endpoint is the size of the acceptance along user confirm, without the option of Internet acceptance access restrictions.
- [x] Review all renamed to, official range limits and Todo 111 crossover, submit code and evidence, not automatically push.

The declaration is not completed after all the permissions have been implemented, reviewed and verified; the current ruling is not pending and the migration is not being expanded due to the closed discussion.

## 5. The survey record

This time using the feature-boundary-planner's impact-only mode, the configuration listing and precise reference static check yields the above impact range; currently no codegraph tool is available, no test has been performed. The following functional diagrams are recommended to supplement the official Start model list specification for the source link to the Registry; the diagram has not been modified. The survey is not a test for compatibility with the size of the interface.
