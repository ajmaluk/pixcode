# Todo 140: Modellist and visual/searchcapability update

state: Completed, batch verified and review completed ((2026-09-12); Built-in revision 25, unreleased online configuration ⁇

2026-09-12 Implementation of the link: Only modify the Built-in two default member tables, respectively accurateenablerule and default site search, revision 24 → 25; by using the real Resolver→Registry→ default selection View verifydefaultdirectory and final capability, duplicate the existing send/Ticket test, without expanding UI interaction.

## Confirmed scope

The `account:pixcode-offpeak-idle-plan` and `account:pixcode-offpeak-idle-plan` are also being adjusted:

| project                                            | target                                                                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Internal modelist                                  | Only `GLM-5.3`, `GLM-5.3-Flash`, which are both defaultenable; remove `GLM-5.2`, `GLM-5-Turbo`                                                                  |
| The GLM-5.3 vision is the same as the GLM- vision. | It does not support image/video input, true capability configuration according to the normal API, and does not use the Coding Plan bridge capabilitydeclaration |
| GLM-5.3 - Flash vision                             | Maintain the existing image/video/PDF capability of the normal API                                                                                              |
| Internal search                                    | Both models close to `supportsNativeWebSearch`                                                                                                                  |

This is an adjustment to the capability configuration itself, not an additional front end hide instance.

## Current situation and direction of implementation

- Current `builtinModelIds` are both Flash, 5.2, Turbo, and each has a corresponding enabled rule, missing 5.3. The list must be closed with the supporting rule.
- GLM-5.3 general rule has closed images/video, Flash's special rule opens images/video/PDF; prioritize copying existing rules, not copying the entire normal API configuration, and unnecessarily new equivalent coverage.
- The current `https://pixcode.uthakkan.in/api/v1/off-peak/anthropic` current is open simultaneously with MCS; only closeesearch, retaining MCS.
- The main modification of `config/provider/pixcode-builtin.json` is to add revision to the latest baseline as implemented, avoiding the coverage of parallel configuration updates. Sync configuration spec and test.

## The boundaries that remain

- Continue to use `anthropic-messages` and existing endpoints, parameters mapping, MCS, account authentication, ticket binding, retry and scheduling mechanisms unchanged.
- The MCS API has been withdrawn, and the Todo does not change the MCS of the Common API.
- The modelist or capability of the standard API, individual/team coding plan, start plan, and 5.2/Turbo global modelrule are not deleted, and may still be used by other providers.
- Do not silently map the old model ID to a new model, or change the historyymessage, statistics, user personal configuration or task being performed. When implementing the test, check whether the default time sent is dependent on the old hard code/permanent selection, and whether the existing rule cannot be dealt with in a previous record, without the need for new data migration.
- No release of online configuration, no modification of actual user data.

## Execution and Acceptance

- [x] The real Built-in parsing test covers the exact model list, default state and new and old models, and then changes the configuration.
- [x] verify final parsing result: 5.3 without images/video; Flash with images/video/PDF; both without built-in search and retaining MCS; Anthropic parameter mapping; context/output/logical levelrule.
- [x] Regression Neighbor Provider: The original configuration of the Common API, Coding Plan, Start is unaffected, especially the MCS and plansearch of the Common API are not corrected.
- [x] Check the consumption link with the old model in the test, veriy newtask can use the new list; keep the Ticket,credential and already binding execution boundaries, not just veriy JSON can be parsed.
- [x] The batch runs the relevant configuration/sendtest, type check, lint and architecture check; after completion, review and record the actual verification range, limit and submit. If the discovery must change the UI interaction, then the corresponding case is replaced, not to re-create the UI for this configuration.

## Implementation and review of the 2026-09-12

Real Built-in→Resolver→Registry→Real View with adjacent MCS configurationtest is passed, both sending/authentication/retryregression is passed; new model service is provided when the unconnectedverify line is up.

For the evidence of the batch, both the failure classification and the multi-end limitation see [This round of review records](../research/todos-136-139-140-review-20260912.md). Do not write the unmetered range as pass; do not push automatically.
