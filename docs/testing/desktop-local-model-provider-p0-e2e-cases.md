# Desktop Local Model Provider P0 E2E Cases

## Todo159: Harmonization of connection tests 512 Token

- Current contract: all Provider The connection test is consistent with the target of 512 Token, subject to the maximum output of the model, and fixes Prompt, the lowest open reasoning slot and the wrong boundary.
- C91-04 Formal examples `settings/providers/provider-connectivity-prompt.test.ts`: Model output cap set at 256. True clicks assert that the request for service is made and Chat Wire `max_completion_tokens=256`; No text left is still successful, 400 is still unsuccessful, and the configuration and selection of the saved remains the same. Sixture remains 1 and represents actual consumption, not the budget requested.
- Todo95 Official use `settings/providers/provider-reasoning-fallback.test.ts`: The thin slot configuration still generates a 512 connection test budget and does not entrench the recommended capacity.
- Core test the sole access to the validation budget and assistive call segregation; Category VI API/Account number Adapter fire validates the actual serialized budgets of Anthropic, Chat, Responses. Desktop clicks use Chat to represent a cell phone, a remote end and a real upstream acceptance.

2026-11-02 Linux Review amendment certification: the two above-mentioned articles are formal E2E 2/2 Adopted, product `packages/desktop/.e2e-artifacts/desktop-e2e-20261102-080152-340`, which covers 256 subject to the ceiling and 512 of the normal model, respectively.

## Todo144 Historical validation: Connection test 1 Token, no text successful

Keeps the current budget and pending status as follows; The current example has been corrected and the budget replaced by Todo159.

2026-09-15 Pro Authentication: C91-04 2/2 adopted, run `desktop-e2e-20260915073727784-p67110-e4267aabc5aa16a0`. No text successfully fixure returns explicitly to submission_tokens=1 and avoids mixing with the existing Adapter re-testing scene of "no content and no quantity "; No changes to the official retest strategy.

- Extension C91-04 pending `settings/manual-review/pending/provider-connectivity-prompt.test.ts`: Real model line hits; case-local Loopback returns the unwritten text with zero_reason=length SSE, assert successful feedback, Chat Wire max_complement_tokens=1, original fixed Prompt remains the same; Returns 400 for the second time, claiming failure and no change in configuration/choice.
- Group acceptance: Minimum slotting and budget/microborders are covered by Core Single Test, and three types of protocol budget fields are covered by Adapter Single Measure. E2E (a) With Chat; It does not extend to all brands, themes, remote/cellular machines, and does not pretend to be fully compatible upstream. Still synthetic/fast-text Local isolation, pinding.

## Todo95: Unknown model only assigns a reasoning slot

- Todo147 Extensions: Same pending example to check the recommended window when adding unknown model `1000000` Output ceilings `128000`; Confirm after saving that these two are not written to Personal. The budget for the original connection test continues to be used without expanding actual detection requests as a result of the recommended increase in the ceiling. Three protocols, known model overlays and aliases are covered by the configuration layer test; Do not add UI status or theme layout.
- Pending:`settings/manual-review/pending/provider-reasoning-fallback.test.ts`. Locally Only `desktop-continuous`; This does not mean a mobile phone or remote proof.
- Setup: independence loopback Chat strategies synthetic SSE Service, empty model custom Provider; No personal reasoning, no account number or real amount.
- Action: Real Settings Page Add Unknown `E2E_T95_UNKNOWN`, replace the default Disabled slot only with a high and keep the smart configuration; Click on the line connection test after saving.
- Ascert: Personal only saves values, does not solidise the recommendation Map; The final line format requests four sets of high compatible fields, original model ID, established probe Prompt; I don't want to think about the budget. And then there was one. SC90-01 Validation of fixed configuration/editing back, C91-04 Authenticate default disabled with failure.
- Cuts: three types of Schema / all dedicated Map valid slots and the order of the cover are measured separately from the configuration and the requested layer; This interactive Chat high-end representation does not repeat three UIs. The change of name C is still pending the decision on the security boundary and cannot be accomplished by using the current example of compatibility.
- Fixture Classification: synthetic / fast-text; Fixed White List Prompt cannot insert marker to stand-alone model ID `E2E_T95_UNKNOWN` Identification; Independent local service returns only fixed ok without contact with external models.

This document records P0 related to chat box models under local workspace to the desktop E2E Article-by-article design, validation items and operational conclusions. Scope only includes desktop local, not remote workspace, cell phone `/remote`, replayable recovery or remote headback.

Each case must satisfy:

- Covers only one explicit positive-product syntax and does not mix the adjacent quaue, stop, remote or faault syntax into the same article.
- Independent setup, action, asert; This should not be overridden because a test path has passed through the relevant state.
- Core authentication must contain at least UI visible state, real programr request or capture package, session/store Final one.
- Before it's official, it must be. case-local You're not going to be able to do that, fixure and humans; The case that is already on the official path requires a rerun of fixture check and replay to prove the contract is still valid.

## P0-01: Local default area DeepSeek first smoke

### Case Definition

| Fields           | Contents                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I07`                                                                                                                 |
| Spec             | `packages/desktop/test/e2e/conversation-session/runtime/conversation-session-upstream-workspace-smoke.test.ts`        |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-upstream-workspace-smoke.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-upstream-workspace-smoke.json` |
| Current Status   | Reformed, formal path                                                                                                 |

### Test scene

User starts the desktop and opens the default local working area, DeepSeek customizes projecter by E2E Helper writes in isolation app data. The user opens the list of models in the chat box toolbar, confirms that there is a target model under DeepSeek program, and selects the model to send the first generic text message.

This case only validates the minimum positive link of the Local Default Workspace + configured DeepSeek + Empty Draft Launch. It does not cover queue, stop, model switching, edit/fork, remote workspace or problemr.

### Operational steps

1. Clear and prepare. E2E App data, start the desktop-end local default workspace.
2. Waiting for the default workspace to open and confirm that the main chat view is interactive.
3. Opens a list of chat box models.
4. Finds the target model under the DeepSeek group.
5. Select the target DeepSeek model.
6. Send tape `E2E_UPSTREAM_WORKSPACE_SMOKE` normal text for marker.
7. Waiting for user message, DeepSeek to request a grab package, anastant reply and final idle status.

### Authentication Entry

| Numbering | Authentication Entry                                                       | Statement of validity                                                                                | Current acclaimed Location                                                                  |
| --------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| P0-01-A   | Default local workspace opened and chat main view exists                   | Prove case starts with a real interactive access to the user, not a direct call to the service level | `assertDefaultWorkspaceOpened()` Check workspace itself, chat view, active workspace path   |
| P0-01-B   | Model List button to click on                                              | Prove that chat box model selection entry is available                                               | `assertUpstreamModelListShowsTargetModel()` Wait. `TID_CHAT_MODEL_SELECT_TRIGGER` clickable |
| P0-01-C   | DeepSeek group exists or can be expanded                                   | Prove target model from correct provider grouping, not a nudist model mismatching                    | `provider:${UPSTREAM_PROVIDER_ID}` group test id                                            |
| P0-01-D   | Target models are visible in the model list                                | Proof of the current Environment Model Security View Projected to Chat Box                           | `TID_CHAT_MODEL_SELECT_ITEM` test id, precise support                                       |
| P0-01-E   | Select the current model of the toolbar as the target model                | Proof that user selects action to write to the current chat configuration                            | `assertSelectedUpstreamModel()` Inspection currentValue/text/title                          |
| P0-01-F   | Input box empty after sending, user message visible                        | Prove normal start-up real coposer interactive and user input is not lost                            | `waitForComposerText("")`,`waitForUserMessageContaining(marker)`                            |
| P0-01-G   | Captured DeepSeek main request containing this marker                      | Prove that ansistant's response is not locally forged, real provider request has been sent           | `waitForUpstreamNetworkCapture(marker)`                                                     |
| P0-01-H   | Asks for the prompt of body to match user input                            | Prove that the initial context contains the correct user message                                     | `assertUpstreamRequestCapture({ expectedText: prompt })`                                    |
| P0-01-I   | Request body to use the DeepSeek model                                     | Prove UI selected model 's real impact program                                                       | `assertUpstreamRequestCapture({ model: UPSTREAM_MODEL })`                                   |
| P0-01-J   | If provider declares thought level, the request contains the current level | Prove that the thought depth configuration is synchronized to projecter request                      | `assertUpstreamThoughtLevelCapture(captureRecord, UPSTREAM_THOUGHT_LEVEL)`                  |
| P0-01-K   | Response contains an engagement token                                      | Prove that replay response was properly consumed and rendered by UI                                  | `waitForAssistantMessageContaining(E2E_REPLY_TOKEN)`                                        |
| P0-01-L   | When the first round is finished, session returns to idle and queue=0      | Prove that the first-off link is complete, there's no residual, busy, or missed.                     | `waitForChatState(snapshot.state === "idle" && snapshot.queueCount === 0)`                  |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- The first request is... `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_UPSTREAM_WORKSPACE_SMOKE`, and excludes the title generation and the title creation.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-07-02 Reimplemented:

- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/runtime/conversation-session-upstream-workspace-smoke.test.ts`
  - Result: Adopted.
  - Remarks: `upstream-workspace-smoke-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-upstream-workspace-smoke.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/runtime/conversation-session-upstream-workspace-smoke.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-104055-569/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-01-A Present. P0-01-L They are all covered by official spec claims; Visible in running logs `model_name=e2e-upstream/deepseek-v4-flash`,`model_provider=e2e-upstream`And finally, `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/runtime/conversation-session-upstream-workspace-smoke.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-104133-542/summary.md`.
  - Conclusion: The same set of UI, request, replay, session final authentication under default replay path is still valid.

P0-01 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. This case is already in the official path and does not duplicate the program.

## P0-02: Set page to add a post-custom program to the chat box to select and start

### Case Definition

| Fields           | Contents                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I08`                                                                                                                |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-provider-add-send.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-provider-add-send.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-add-send.json` |
| Current Status   | Reformed, formal path                                                                                                |

### Test scene

User opens settings page in the desktop-end local default workspace, adds a custom program with the only name of this case, fills DeepSeek play endpoint, API Key and target models. Add a model bullet window to all field flattened: context window defaults 1,000,000, maximum output defaults 128,000; Enter type default and lock Text, optional Image/Video, Audio/PDF Not for the time being; Output type is currently fixed Text. Enter the target model to show the catalog query status and automatically fill back the maximum output, and the user selects the Image, overwrite the fill value; program before editing model bullet window cancels Image and changes the maximum output after creating it. Save and then return to the chat box to select the new model and start it.

This case validates "Setting Page Add Programer and Model Metadata Configuration - > Local Configuration Endurance - > Chat Box provider/model Shortest positive link for registry sync - > real provider request. Catalog is not matched, undeclared, query failed and late results are covered by an interactive single test; E2E DeepSeek program is not considered new at startup, nor does it cover remote, queue, stop, fork, problem or multiple session isolation.

### Operational steps

1. Clear and prepare. E2E App data, start the desktop-end local default workspace.
2. Enter the model supplier partition of the set page.
3. Click on the Add a Custom Vendor navigation entry.
4. Fill in the only provider name, DeepSeek replay Base URL, API Key.
5. Confirms that the new model metadata bullet window fields are all flatted, Context = 1M, Max Output = 128K; Enter Text and output Text lock.
6. Enter the target model ID to confirm that the maximum output is editable and disabled during the query; Waits for the real catalog to fill back the maximum output Token and confirms that Context is still 1M.
7. Select Image, overwrite maximum output and submit model draft; Click Add the Vendor, waiting for the model and the value to be written into the local configuration.
8. Reenter the model edit window to confirm that Image echoes the maximum output correctly; Cancel Image, modify the maximum output and submit it, and wait for the configuration to last.
9. Returns the chat box, opens the list of models, and selects the target model under the new program.
10. Send tape `E2E_MODEL_PROVIDER_ADD_SEND` normal text for marker.
11. Waiting for user message, DeepSeek to request a grab package, anastant reply and final idle status.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                                                                   | Statement of validity                                                                               | Current acclaimed Location                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| P0-02-A   | Default local workspace is open and main chat views are interactive                                                                                                    | Proof starts with the local real desktop entry                                                      | `waitForWorkspaceApp(DEFAULT_WORKSPACE)`                                                                  |
| P0-02-B   | Set page model supplier partition accessible                                                                                                                           | Prove users to use real UI configuration program                                                    | `openModelProviderSettings()`                                                                             |
| P0-02-C   | Add a new form to fill in the name, Base URL, API Key                                                                                                                  | Proves that the new page entry is available, without preset configuration                           | `setInputValueByIdDom(...)`                                                                               |
| P0-02-D   | New model windows are not folded " advanced " and fields are flattened; Context=1M, Max Output=128K                                                                    | Prove that the new default and flat message structure is moving real UI                             | `assertFlatMetadataDefaults()`                                                                            |
| P0-02-E   | Enter Text default selected and not canceled. Image/Video Switchable Audio/PDF No display, output only locks, Text                                                     | Proof type selection and current output boundary                                                    | `assertFlatMetadataDefaults()`,`setInputModalitySelected(...)`                                            |
| P0-02-F   | After entering the target ID pending/loading, the maximum output is still editable but disabled; Real catalog back to fill the maximum output, and Context is still 1M | Prove the catalog sequence, user input priority and submission protection                           | `setModelIdAndAssertCatalogPending(...)`,`waitForCatalogMaxOutputTokens(...)`                             |
| P0-02-G   | User selects Image, overwrites backfills and can submit models                                                                                                         | Proof of submission of model metadata atoms                                                         | `addModelThroughMetadataDialog(...)`,`clickModelMetadataSave()`                                           |
| P0-02-H   | New provider Endurance apiKey, endpoint, maximum output, `input=[text,image]`,`output=[text]` And visible source tags                                                  | Proof of a pattern and a genuine end to the permanence of the source                                | `waitForCreatedProvider(...)`                                                                             |
| P0-02-I   | Edits the bullet window parsing echo Image and maximum output; Cancel Image, save after modifying maximum output                                                       | Prove that Edit mode reads and updates existing model metadata                                      | `editModelMetadata(...)`,`clickModelMetadataSave()`                                                       |
| P0-02-J   | Maximum output after editing Token lasts again                                                                                                                         | Prove that the modified value follows the existing provider save link                               | `waitForCreatedProvider(...)`                                                                             |
| P0-02-K   | Chat box model list shows and selects the new programr submodel                                                                                                        | Proves the current Environment Registry after refreshing Model Effective Security View              | `selectUpstreamProviderModelById(...providerId...)`                                                       |
| P0-02-L   | Toolbar currentValue Keep NewProvider id                                                                                                                               | Proves that the same name model will not degrade to a nudity model match                            | `assertSelectedAddedProviderModel(...)`                                                                   |
| P0-02-M   | Input box empty after sending, user message visible                                                                                                                    | Prove normal start-up real coposer interactive                                                      | `waitForComposerText("")`,`waitForUserMessageContaining(marker)`                                          |
| P0-02-N   | Captured DeepSeek main request containing this marker                                                                                                                  | Prove ansistant reply from a real provider request                                                  | `waitForUpstreamNetworkCapture(marker)`                                                                   |
| P0-02-O   | Request body to use target model, current thinking depth and edit maximum output Token                                                                                 | Prove that the advanced configuration of the model is finally entered into the real runtime request | `assertUpstreamRequestCapture`,`assertUpstreamThoughtLevelCapture`,`readRequestNumber(..., "max_tokens")` |
| P0-02-P   | Response contains an engagement token                                                                                                                                  | Prove that replay response is being consumed correctly by UI                                        | `waitForAssistantMessageContaining(E2E_REPLY_TOKEN)`                                                      |
| P0-02-Q   | When the first round is finished, session returns to idle and queue=0                                                                                                  | Proof of full start link for new provider                                                           | `waitForChatState(snapshot.state === "idle" && snapshot.queueCount === 0)`                                |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- The first request is... `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_MODEL_PROVIDER_ADD_SEND`, and excludes the title generation and the title creation.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-07-02 Completed new, program and replay authentication:

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/manual-review/pending/conversation-session-model-provider-add-send.test.ts --reviewed`
  - Result: Dry run passed.
  - Conclusion: protocol moves only the case spec, case cost of living and recognition `E2E_MODEL_PROVIDER_ADD_SEND` marker.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/manual-review/pending/conversation-session-model-provider-add-send.test.ts --reviewed --apply`
  - Result: Adopted.
  - Conclusion: spec has been transferred from pending to formal `conversation-session/` Path.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/manual-review/pending/conversation-session-model-provider-add-send.test.ts`
  - Result: Adopted.
  - Remarks: `model-provider-add-send-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-add-send.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/manual-review/pending/conversation-session-model-provider-add-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-105033-078/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-02-A Present. P0-02-L They are all covered by official spec claims; Visible in running logs `modelCurrent=<New provider id>/deepseek-v4-flash`And finally, `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/manual-review/pending/conversation-session-model-provider-add-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-105059-157/summary.md`.
  - Conclusion: Add new provider, model under the same setup page under default replay path currentValue The final authentication of provider identity, request, reply, session is still valid. Available in Log `model_provider=<New provider id>` Proof that the request was not returned to the preset `e2e-upstream`.

P0-02 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

2026-07-25 Advanced configuration capabilities of extended models and recalibrated and validated:

- No, no, no, no. `--apply` Both passed, spec moved to official `conversation-session/` Path, existing case-local fixture remains unchanged from the maximum.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-add-send.test.ts`
  - Outcome: adopted; Common with I08 case-local Fixture contract is complete.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-add-send.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-add-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260724-180207-567/summary.md`.
  - Conclusions P0-02-A Present. P0-02-Q This post is part of our special coverage Africa. Real provider request `max_tokens=64000`, which corresponds to the edit model value.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-add-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260724-180255-549/summary.md`.
  - Conclusion: Under the default formal fixture synthesis path, the same set of advanced fields remain valid for interaction, durability and request for contracts.
- (a) The current round completes the formal path correction; Docker access was not implemented.

2026-08-21 Validation after the extended plaster mode settings:

- `pnpm --filter @pixcode/desktop typecheck:e2e`: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-add-send.test.ts`: Adopted.
- Visible Load Compmon + I08 case-local fixture runs the official spec: 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260821-034404-305/summary.md`.
  - Conclusion: True UI covered field flat, 1 M/128K Default value, Text lock, Image selection and cancellation, permanence of the modelled source, active update and initial request.
- Hide Audio/PDF And after adjusting the title to " Input type/output type ", the default formal replay goes through: 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260821-051251-156/summary.md`.
  - Conclusion: Real setting of bullet windows only shows Text/Image/Video Enter the type of input and fixed Text output, which is saved, synchronized with the initial request link.
- Visible comon + after removing a generic reminder that has conflicted with Video 's attachment capabilities I08 case-local Once again: 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260821-094323-479/summary.md`.
  - Visual evidence: `packages/desktop/.e2e-artifacts/model-settings-modality-help-removed-zh-dark.png`,`packages/desktop/.e2e-artifacts/model-settings-modality-help-removed-en-light.png`.
  - Conclusion: the true bullet window is no longer a hint line; Chinese dark and English light colours maintain normal input/output type group spacing, button break and dialogue box heights.

## P0-03: Chat Model List Show Only Available provider/model

### Case Definition

| Fields           | Contents                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I09`                                                                                                                      |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-provider-list-filtering.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-list-filtering.json` |
| Current Status   | pending;2026-08-25 Pressed Provider Reconstruct semantic extension, waiting for real play, manual review and project       |

### Test scene

Desktop-end local default workspace startup, E2E Feeds also provide visible provider, hidden provider, with hidden model, disabled/incomplete I'm sorry, provider, and real. `builtin:pixcode/glm-5.3` Same identity as Personal Overlay. When the user opens the list of chat box models, the hidden or unenforceable member should not appear; Built-in When renamed with Personal, Built-in The model should remain optional, implementable and use the Everlay post-Effective Endpoint to complete the real delivery.

This case only covers " Model List Visibility Filter + Visible Models Can Send ". It does not overwrite settings pages by adding provider, provider saving, remote, queue, stop, edit/fork or more session resumes.

Current Registry Provider Hide with `visibility=hidden`, model disabled `ModelConfig.enabled=false`. I09 Model seeds must be written into the latter; Old model.visibility This is not a formal model configuration field and cannot be considered as an optional condition that has been set.

### Operational steps

1. Clear and prepare. E2E App data, start the desktop-end local default workspace.
2. WDIO Seed for this spec injection of DeepSeek projector, alt programr, hidden programr, hidden model visible program, disabled/incomplete I'm sorry, I'm sorry. `builtin:pixcode/glm-5.3` Personal Overlay.
3. Opens a list of chat box models.
4. Checks the existence of a programr grouping and target model item.
5. Check hider programr, missing API Key, endpoint grouping and model items are not available.
6. Expands the visible provider, check that the copanion model exists and hides the model does not exist.
7. Expand `builtin:pixcode` Check. `glm-5.3` Not isolated from his identity, Personal Overlay.
8. Exact Selection `builtin:pixcode/glm-5.3`, Record toolbar to Composite Provider/Model Identity.
9. Send tape `E2E_MODEL_PROVIDER_LIST_FILTER` normal text for marker.
10. Waiting for request grab package, answer asistant and final idle status and confirmation of request `glm-5.3` After and after Overlay case-local Endpoint.

### Authentication Entry

| Numbering | Authentication Entry                                                                       | Statement of validity                                                              | Current acclaimed Location                                          |
| --------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| P0-03-A   | Default local workspace is open and main chat views are interactive                        | Proof starts with the local real desktop entry                                     | `prepareConversationE2E()`,`waitForWorkspaceApp(DEFAULT_WORKSPACE)` |
| P0-03-B   | Available DeepSeek grouping exists                                                         | Prove normal provider was not filtrated.                                           | `assertModelListFiltering()`                                        |
| P0-03-C   | See copanion model in provider exists, hidden model does not exist                         | Proof of a model participation stand-alone menu projection                         | `assertModelListFiltering()`                                        |
| P0-03-D   | Exists with alt grouping                                                                   | Another available provider to prove the same name model retains provider identity  | `assertModelListFiltering()`                                        |
| P0-03-E   | HIDDEN PROVIder                                                                            | Prove independent participation projection                                         | `assertModelListFiltering()`                                        |
| P0-03-F   | Disabled projecter not displayed                                                           | Proof. `enabled=false` Filtered by Menu                                            | `assertModelListFiltering()`                                        |
| P0-03-G   | Missing API Key projecter does not show                                                    | Prove proof to document provider does not enter chat selection when not configured | `assertModelListFiltering()`                                        |
| P0-03-H   | Missing endpoint projecter                                                                 | Prove that no endpoint program is sent without entering chat selection             | `assertModelListFiltering()`                                        |
| P0-03-I   | Built-in/Personal On the same identity `builtin:pixcode/glm-5.3` Show still                | Prove it, Personal Overlay. Built-in Isolation of members                          | `assertModelListFiltering()`                                        |
| P0-03-J   | Select Post Toolbar currentValue Reservations `builtin:pixcode/glm-5.3` Composite Identity | Proves that the selection is not deformed to nudity. modelId                       | `assertSelectedProviderModel()`                                     |
| P0-03-K   | Request for use `glm-5.3` And hit. `/builtin-personal-conflict`                            | Proof. Built-in Effictive Provider config execution                                | `assertUpstreamRequestCapture()` Request URL The assertion.         |
| P0-03-L   | Response contains an agreement token, idle after the first round and queue=0               | Prove the complete end of the visible model delivery chain after filtering         | `waitForAssistantMessageContaining()`,`waitForChatState()`          |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- The first request is... `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_MODEL_PROVIDER_LIST_FILTER` and `/builtin-personal-conflict`, and excludes the title generation and the title creation.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-08-25 Pressed Provider Reconstructed visibility and Overlay symmetrical extension of this case. Fixture check and E2E typecheck passed; Current environment is not available Xvfb/Docker, so the extended reality is not finished, and Case must continue.

2026-07-02 Completed new, program and replay authentication:

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts --reviewed`
  - Result: Dry run passed.
  - Conclusion: protocol moves only the case spec, case cost of living and recognition `E2E_MODEL_PROVIDER_LIST_FILTER` marker.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts --reviewed --apply`
  - Result: Adopted.
  - Conclusion: spec has been transferred from pending to formal `conversation-session/` Path.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts`
  - Result: Adopted.
  - Remarks: `model-provider-list-filtering-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-list-filtering.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-105836-007/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-03-A Present. P0-03-J They are all covered by official spec claims; Negative samples not available for distribution are not leaked to menu, eventually `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-list-filtering.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-110012-665/summary.md`.
  - Conclusion: Final validation of the same model list filters, provider identity, request, replay, session under the default replay path is still valid; Visible in running logs `model_provider=e2e-upstream`, which proves that the visible model transmission link was not destroyed by filter logic.

The results of the 2026-07-02 mentioned above only support the old version case and do not act as green evidence for the assertion of 2026-08-25.

## P0-04: Start using a new model after a blank draft switch model

### Case Definition

| Fields           | Contents                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I10`                                                                                                                      |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-draft-model-switch-first-send.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-draft-model-switch-first-send.json` |
| Current Status   | Reformed, formal path                                                                                                      |

### Test scene

The desktop-end local default workspace has been opened, chat boxes are empty in draft, and there are both the Primary and secondary models in DeepSeek projecter. Users switch the current model from the chat box model list to the secondary model before sending any message, and select the secondary depth of reflection. The user then sends the first normal text message.

This case validates the "draft model selection is the minimum link for future session configuration". It does not cover post-completed models switching, running queue consumption, post-help queue, edit/fork Or remote.

### Operational steps

1. Clear and prepare. E2E App data, start the desktop-end local default workspace.
2. Ensure that DeepSeek projecter contains a secondary model.
3. New empty draft, confirm it is not currently available session/task Tie it up.
4. Select a secondary model in the chat box model list.
5. Select the depth of reflection in the deep-think list in the chat box.
6. Accusations Toolbar currentValue / Presentation file has been set to secondary configuration.
7. Send tape `E2E_DRAFT_MODEL_SWITCH_FIRST_SEND` normal text for marker.
8. Waiting for user message, DeepSeek to request a grab package, anastant reply and final idle status.

### Authentication Entry

| Numbering | Authentication Entry                                                                 | Statement of validity                                                                                  | Current acclaimed Location                                                 |
| --------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| P0-04-A   | Default local workspace is open and main chat views are interactive                  | Proof starts with the local real desktop entry                                                         | `prepareConversationE2E()`,`waitForWorkspaceApp(DEFAULT_WORKSPACE)`        |
| P0-04-B   | DeepSeek model already exists in the programr configuration                          | Proves that the test is not selected as an unconfigured model                                          | `ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL)`                      |
| P0-04-C   | New is empty, no session/task Tie                                                    | Proves that the action occurs before sending the draft                                                 | `waitForChatState(taskId/sessionId === null)`                              |
| P0-04-D   | Select the secondary model after toolbar currentValue Keep provider + model identity | Proves that the model chooses to write to the future configuration of the current draft, not just text | `assertSelectedSecondaryConfig()`                                          |
| P0-04-E   | Select the subdary reflection depth toolbar to show the corresponding configuration  | The depth selection to support the request is updated with the draft configuration                     | `assertSelectedSecondaryConfig()`                                          |
| P0-04-F   | Input box empty after sending, user message visible                                  | Proves that the original sent is real, coposer interactive                                             | `waitForComposerText("")`,`waitForUserMessageContaining(marker)`           |
| P0-04-G   | Captured DeepSeek main request containing this marker                                | Prove ansistant reply from a real provider request                                                     | `waitForUpstreamNetworkCapture(marker)`                                    |
| P0-04-H   | Request body to use secondary models and secondary depth of thinking                 | Proves the draft state transition real impact to start runtime request                                 | `assertUpstreamRequestCapture`,`assertUpstreamThoughtLevelCapture`         |
| P0-04-I   | Response contains an engagement token                                                | Prove that replay response is being consumed correctly by UI                                           | `waitForAssistantMessageContaining(E2E_REPLY_TOKEN)`                       |
| P0-04-J   | When the first round is finished, session returns to idle and queue=0                | Proof of complete initial link to the draft cut-off model                                              | `waitForChatState(snapshot.state === "idle" && snapshot.queueCount === 0)` |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- The first request is... `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_DRAFT_MODEL_SWITCH_FIRST_SEND`, and excludes the title generation and the title creation.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-07-02 Completed new, program and replay authentication:

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts --reviewed`
  - Result: Dry run passed.
  - Conclusion: protocol moves only the case spec, case cost of living and recognition `E2E_DRAFT_MODEL_SWITCH_FIRST_SEND` marker.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts --reviewed --apply`
  - Result: Adopted.
  - Conclusion: spec has been transferred from pending to formal `conversation-session/` Path.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts`
  - Result: Adopted.
  - Remarks: `draft-model-switch-first-send-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-draft-model-switch-first-send.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-110339-709/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-04-A Present. P0-04-J They are all covered by official spec claims; Visible in running logs `model_name=e2e-upstream/deepseek-v4-pro`,`model_provider=e2e-upstream`And finally, `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-draft-model-switch-first-send.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-110404-195/summary.md`.
  - Conclusion: the same set of empty drafts, secondary models under default replay path currentValue The final validation of the post is still valid. Request not returned, Primary. `deepseek-v4-flash`.

P0-04 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-05: New Session to inherit the last model selection

### Case Definition

| Fields           | Contents                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I11`                                                                                                                   |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-new-session-inherits-model.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-new-session-inherits-model.json` |
| Current Status   | Reformed, formal path                                                                                                   |

### Test scene

The user cuts the chat box model to DeepSeek secondary in the local desktop-end default workspace and completes a normal session. Then click on the new task to empty the draft without manually cutting the model and send the next normal text directly.

This case validates 'New Session inherits the last chat box provider/model/thought Select."It does not cover multiple session configuration quarantine, queue, stop, edit/fork Or remote.

### Operational steps

1. Starts the desktopend local default working area and ensures that the DeepSeek model exists.
2. Cut in empty drafts to the secondary model and secondary depth of thinking.
3. Send tape `E2E_NEW_SESSION_INHERITS_MODEL_A` The normal text of the marker is waiting to be completed.
4. Click on the new task to empty the draft.
5. No more manual selection of models, it is asserted that the toolbar is still a secondary configuration.
6. Send tape `E2E_NEW_SESSION_INHERITS_MODEL_B` The normal text of the marker is waiting to be completed.
7. Separately. A/B Both provider requests use the secondary model and secondary depth of thinking, and eventually idle, queue=0.

### Authentication Entry

| Numbering | Authentication Entry                                                                | Statement of validity                                    | Current acclaimed Location                              |
| --------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| P0-05-A   | The secondary model exists and can be selected by the first draft                   | Prove that the inheritance source configuration is real  | `ensureUpstreamModelForE2E`,`selectUpstreamModelById`   |
| P0-05-B   | First sending request uses secondary configuration                                  | Prove that the source of the inheritance is not Toolbar. | `assertSecondaryUpstreamConfig(recordA, promptA)`       |
| P0-05-C   | Empty draft state after new task and the toolbar is still a secondary configuration | Proof that the new draft succeeds the most recent choice | `waitForEmptyDraft()`,`assertSelectedSecondaryConfig()` |
| P0-05-D   | Second Direct Launch Request Use Second Configuration                               | Proofs the real effects of the inheritance configuration | `assertSecondaryUpstreamConfig(recordB, promptB)`       |
| P0-05-E   | Both sent back to idle and queue=0                                                  | Proof of a complete chain of inheritance.                | `waitForIdleQueueEmpty()`                               |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- Two regulars, one together. `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_NEW_SESSION_INHERITS_MODEL`,`maxMatches=2`.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-07-02 Completed new, program and replay authentication:

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts --reviewed`
  - Result: Dry run passed.
  - Conclusion: protocol cost of life case problem fixure and recognize `E2E_NEW_SESSION_INHERITS_MODEL_A/B` marker.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts --reviewed --apply`
  - Result: Adopted.
  - Conclusion: spec has been transferred from pending to formal `conversation-session/` Path.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts`
  - Result: Adopted.
  - Remarks: `new-session-inherits-model-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-new-session-inherits-model.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-110744-702/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-05-A Present. P0-05-E They are all covered by official spec claims; A/B Both requests are used `model_name=e2e-upstream/deepseek-v4-pro`And finally, `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-new-session-inherits-model.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-110810-218/summary.md`.
  - Conclusion: New empty draft under default replay path inherits secondary provider/model/thought The UI and rest claim is still valid.

P0-05 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-06: Many sessions provider/model Configure Segregation

### Case Definition

| Fields           | Contents                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I12`                                                                                                                         |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-provider-session-isolation.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-session-isolation.json` |
| Current Status   | Reformed, formal path                                                                                                         |

### Test scene

Users create two normal sessions in the local workspace on the desktop side default: Session A A round with DeepSeek pirmary models and pirmary depths; Session B Finish the round using DeepSeek secondary models and secondary deep thinking. Then the users cut back separately. A/B and continue to send normal text.

This case validates 's different session in the same local window ' provider/model/thought The configuration is isolated from each other". It does not cover running simultaneous, queue, stop, remote or new draft succession.

### Operational steps

1. Starts the desktopend local default working area and ensures that the DeepSeek model exists.
2. Yes. Session A empty draft selects the plimary model and depth of reflection, sending A the first round and waiting to finish.
3. New Session B, selects the secondary model and depth of reflection, sends B the first round and waits for completion.
4. Cut back. Session A, asserted toolbar restore the Primary configuration, send A follow-up.
5. Cut back. Session B, asserted toolbar restore secondary configuration, send B follow-up.
6. Four sessions of the program were declared to be required to use the corresponding session model and depth of reflection, and eventually idle, queue = 0.

### Authentication Entry

| Numbering | Authentication Entry                                            | Statement of validity                                                            | Current acclaimed Location                       |
| --------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| P0-06-A   | First round of A requests to use the Primary configuration      | The initial session configuration to prove A is actually written to runtime      | `assertUpstreamConfig(recordA, primary)`         |
| P0-06-B   | B requests first round using secondary configuration            | Prove that B configuration is different from A and actually writes runtime       | `assertUpstreamConfig(recordB, secondary)`       |
| P0-06-C   | Resume the Primary Configuration after Clip A                   | Prove UI restores the session dimension instead of the latest global selection   | `assertSelectedUpstreamConfig(primary)`          |
| P0-06-D   | A follow-up Request to continue using the Primary Configuration | Prove that B's secondary selects no contamination A                              | `assertUpstreamConfig(recordAFollow, primary)`   |
| P0-06-E   | Resume secondary configuration of the post-B toolbar            | Proof B's session configuration is still maintained provider/model Identity      | `assertSelectedUpstreamConfig(secondary)`        |
| P0-06-F   | B follow-up Request continued use of secondary configuration    | Proves that A recovery and subsequent delivery are clean.                        | `assertUpstreamConfig(recordBFollow, secondary)` |
| P0-06-G   | idle after each round and queue= 0                              | Prove that there's no remnants of the quarantine link, busy, or missed the team. | `waitForIdleQueueEmpty()`                        |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- A/B/A-follow/B-follow There's one in each of the four regulars. `main` Syndetic fixture, matcher `E2E_MODEL_PROVIDER_SESSION_ISOLATION_*` marker.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

2026-07-02 Completed new, program and replay authentication:

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts --reviewed`
  - Result: Dry run passed.
  - Conclusion: protocol cost of life case problem fixure and recognize A/B/A-follow/B-follow Four markers.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts --reviewed --apply`
  - Result: Adopted.
  - Conclusion: spec has been transferred from pending to formal `conversation-session/` Path.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts`
  - Result: Adopted.
  - Remarks: `model-provider-session-isolation-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-provider-session-isolation.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-111128-713/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-06-A Present. P0-06-G They are all covered by official spec claims; A/A-follow I'm not sure if I'm going to be able to do this. B/B-follow Use secondary, eventually `state=idle`,`queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-provider-session-isolation.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-111200-772/summary.md`.
  - Conclusion: Default replay path in the same group A/B session provider/model/thought The claim of isolation remains valid. One exit. `electron-service:bridge` Contact id timeout log, but the result is passed, without prejudice to product assertions.

P0-06 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-07: Request an alternate model after switching over provider

### Case Definition

| Fields           | Contents                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I13`                                                                                                                     |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-same-model-provider-identity.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-same-model-provider-identity.json` |
| Current Status   | Promotion to official path, completed strict/default replay                                                               |

### Test scene

Desktop Local E2E Seeds are also available for Primary DeepSeek projector and untilnate DeepSeek projecter. Primary exposure `deepseek-v4-flash` Overture exposure `deepseek-v4-pro`. User selects under internate program in chat box `deepseek-v4-pro`, and send the first ordinary text.

This case validates the "cross processor selection changes the request model."Chat Box `data-model-current-value` Precisely assert the identity of the victim, request the seizure of the body `model` It must be. `deepseek-v4-pro`, thus avoiding passing only the same URL And the same model name is weakly proven.

### Operational steps

1. Starts the desktop end local default working area.
2. Opens a list of chat box models, selects under the internate projecter `deepseek-v4-pro`, and select the thought slot that this case should validate.
3. Accusations Toolbar currentValue As Alternate projecter+ `deepseek-v4-pro` It's... provider-backed value.
4. Send tape `E2E_SAME_MODEL_PROVIDER_IDENTITY` normal text for marker.
5. Reassumes that the toolbar still retains the untilnate processer status.
6. Assert provider request body use `deepseek-v4-pro` Instead of the Primary projecter `deepseek-v4-flash`, assant returns normal, eventually idle, queue=0.

### Authentication Entry

| Numbering | Authentication Entry                                                        | Statement of validity                                                                             | Current acclaimed Location                             |
| --------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| P0-07-A   | Under Internate projecter `deepseek-v4-pro` Selectable                      | The proof menu displays a model of an adernate program, not a primary program `deepseek-v4-flash` | `selectUpstreamProviderModelById(...)`                 |
| P0-07-B   | Before sending currentValue Keep internate projecter id + `deepseek-v4-pro` | Prove that provider identity and model are not degraded.                                          | `assertSelectedAlternateProviderModel()`               |
| P0-07-C   | After Sending currentValue Always preserve program id + `deepseek-v4-pro`   | Prove that the configuration after creating the session is not covered by the Primary             | `assertSelectedAlternateProviderModel()`               |
| P0-07-D   | Start request `deepseek-v4-pro` and contains user input                     | Prove cross-provider selection of true effects runtime request model                              | `assertUpstreamRequestCapture`                         |
| P0-07-E   | Alistant replies and returns idle, queue=0                                  | Prove the link is complete.                                                                       | `waitForAssistantMessageContaining`,`waitForChatState` |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- The first request is... `main` I'm sorry, but I'm sorry, but I'm sorry. `E2E_SAME_MODEL_PROVIDER_IDENTITY`; Requesting confirmation. `model=deepseek-v4-pro`.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts --reviewed`
  - Results: dry-run Passing through, pending spec can promotion.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts --reviewed --apply`
  - Result: Formal path has been passed, spec, fixure method, provider fixture.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts`
  - Result: Adopted.
  - Remarks: `same-model-provider-identity-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-same-model-provider-identity.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-125933-021/summary.md`.
  - Conclusion: Strictly load only common + case-local When fixture, alternate projecter currentValue Precise maintenance `e2e-upstream-alt/deepseek-v4-pro`; Run Log Display `model_name=e2e-upstream-alt/deepseek-v4-pro`,`model_provider=e2e-upstream-alt`, requesting body by spec `model=deepseek-v4-pro`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-same-model-provider-identity.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-130000-917/summary.md`.
  - Conclusion: default replay path under provider identity, `deepseek-v4-pro` The request, the reply from the observer and the conclusion of the interview remain valid; Run logs are also displayed `model_name=e2e-upstream-alt/deepseek-v4-pro`,`model_provider=e2e-upstream-alt`.

P0-07 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-08: Running queue pre-consumer cutup model, auto dry using the latest provider configuration

### Case Definition

| Fields           | Contents                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Catalog          | `N02`,`I03`                                                                                                     |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-switch-queue.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json` |
| Current Status   | is the official path and finish the fixture check with the current round top10 strict/default replay            |

### Test scene

Desktop-end local session requests that the first round be kept, and the user continues to enter the second text into the queue status. queue itsem before it is consumed, users cut the chat box to secondary model and secondary thought level. First Round in-flight The request shall not be rewritten; The new request initiated by the session must use the latest model configuration.

### Operational steps

1. Starts the desktop end local default working area.
2. Select the Primary Model and Primary thought level.
3. Send tape `E2E_MODEL_SWITCH_QUEUE_RUNNING` Slow-flowing request, steady into streaming.
4. Enter Belt `E2E_MODEL_SWITCH_QUEUE_AUTO_DRAIN` The second general text, which confirms entry into the queue.
5. Cuts before queue consumption to secondary model and secondary thought level.
6. Waiting for queue auto-drain.
7. The assertion that queued requeasing uses secondial model and secondary thought level, eventually idle, queue = zero.

### Authentication Entry

| Numbering | Authentication Entry                                          | Statement of validity                                                   | Current acclaimed Location                               |
| --------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- |
| P0-08-A   | Running first-round keeping                                   | Stable manufacture of queue pre-consumer cut model window               | `waitForChatState(state === "streaming")`                |
| P0-08-B   | The second text enters queue                                  | Proof that the follow-up request was not sent directly                  | `waitForQueueContaining`,`waitForQueueCount(1)`          |
| P0-08-C   | Cut to secondary model/thought Then queue is consumed         | Prove the cut doesn't jam local queue                                   | `waitForChatState(queueCount === 0)`                     |
| P0-08-D   | Use second-hand mode                                          | Proves that the current session configuration of the session is read    | `assertUpstreamRequestCapture`                           |
| P0-08-E   | Use second-level information, and you can use it as your own. | Proves that provider parameters are more than just updating model names | `assertUpstreamThoughtLevelCapture`                      |
| P0-08-F   | Eventually idle, queue = 0                                    | Prove the link is complete.                                             | `waitForChatState(state === "idle" && queueCount === 0)` |

### Fixture contract

- `upstream-model-switch-queue-running-slow` Yes. controlled-stream synthetic fixure, for stabilizing the running window.
- `upstream-model-switch-queue-auto-drain-secondary` Queued Turn's fixed response, business assertion in request capture model/thought.
- `upstream-model-switch-slow-marker-contract` Only for fixture checker over General Slow Stream marker.

### Practical validation findings

- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`
  - Result: Adopted.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts'`
  - Result: 1 pass / 2 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-111816-458/summary.md`.
  - The blogger says: `running middle queued text Consumption forward model,auto drain should be used secondary Configuration` passed; Use secondal model/thought, eventually idle, queue = zero.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts'`
  - Result: 1 pass / 2 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-112016-248/summary.md`.
  - Conclusion: Default replay path below auto-drain The cut model assertion remains valid.

P0-08 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-09: After stop, help queue cut model immediately send the latest provider configuration

### Case Definition

| Fields           | Contents                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Catalog          | `M07h`,`N02`,`I03`                                                                                              |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-switch-queue.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json` |
| Current Status   | is the official path and finish the fixture check with the current round top10 strict/default replay            |

### Test scene

Desktop-end local session requests that the first round be kept, and the user enters the second text to form queue and clicks stop. Stop after queue itsem is still held in line and should not launch a request in secret. User cuts to secondary Model and secondary thought level, then click " Send Now" at the head of the team. The dot queue itsem must be sent with the latest secondary configuration.

### Operational steps

1. Starts the desktop end local default working area.
2. Select the Primary Model and Primary thought level.
3. Send tape `E2E_MODEL_SWITCH_HELD_RUNNING` Slow-flowing request, steady into streaming.
4. Enter Belt `E2E_MODEL_SWITCH_HELD_SEND_NOW` The second general text, which confirms entry into the queue.
5. Click to stop, confirm exiting and queue still.
6. Short window confirms that help marker is not sent in advance.
7. Cut to secondary model and secondary thought level.
8. Click on the head to send immediately.
9. The assertion. send-now Use second-second Model and second-rate.

### Authentication Entry

| Numbering | Authentication Entry                                   | Statement of validity                                                | Current acclaimed Location                                    |
| --------- | ------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| P0-09-A   | Running first-round keeping                            | Stable manufacturing stop + help queue window                        | `waitForChatState(state === "streaming")`                     |
| P0-09-B   | The second text enters queue                           | Proves that it exists                                                | `waitForQueueContaining`,`waitForQueueCount(1)`               |
| P0-09-C   | stop exiting and queue                                 | Prove stop Queue                                                     | `waitForChatState(state !== "streaming" && queueCount === 1)` |
| P0-09-D   | Help marker stop without advance request               | Proof that consumption must be triggered by "immediate dispatch"     | `expectNoUpstreamRequestForTextWithin`                        |
| P0-09-E   | Team leader immediately sends consumption correct item | Proves it's not a consumer error line.                               | `clickFirstQueueSendNow()` Return the content assertion       |
| P0-09-F   | send-now Use second model/thought                      | Proof instantaneous sending to read the latest session configuration | `assertSecondaryUpstreamConfig`                               |

### Fixture contract

- `upstream-model-switch-held-running-slow` Yes. controlled-stream Syndetic fixure, used to stabilize the stop before queue.
- `upstream-model-switch-held-send-now-secondary` Yes. send-now turn fixed response, business assertion in request capture model/thought.
- Same specs also overwrite P0-08 and P0-09, stict replay has to rely only on common + `conversation-session-model-switch-queue.json`.

### Practical validation findings

- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts`
  - Result: Adopted.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-queue.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts'`
  - Result: 1 pass / 2 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-111816-458/summary.md`.
  - The blogger says: `stop back held queue To cut the model and then send it immediately, you should use secondary Configuration` passed; help marker stop without requesting in advance, click "Send Now" and use secondary model/thought.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-model-switch-queue.test.ts'`
  - Result: 1 pass / 2 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-112016-248/summary.md`.
  - Conclusion: default replay path send-now The cut model assertion remains valid.

P0-09 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-10: I'm not sure if I'm going to be able to do this. edit/fork Follow-up request using the latest provider configuration

### Case Definition

| Fields           | Contents                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `N03`,`N04`                                                                                                                       |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts` |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-model-switch-edit-fork.json`                  |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-edit-fork.json`               |
| Current Status   | Promotion to official path, completed strict/default replay                                                                       |

### Test scene

Desktop-end local session has been programmed, and users cut to secondary mode and second thought level in the same session. This was followed by two high-frequency historical operations:

1. edit old user query and submit to run again.
2. Fork finished ansistant message, dispatching session follow-up.

This case validated historical operations using the "Current session projecter configuration at the time the action occurs" instead of reusing the original message to create the Primary configuration.

### Operational steps

1. Starts the desktop end local default working area.
2. Choose Primary Model and Primary thought level, send `E2E_MODEL_SWITCH_EDIT_SOURCE` Waited for the packaged.
3. Cut to secondary model and secondary thought level.
4. edit old user query `E2E_MODEL_SWITCH_EDIT_RERUN`, the rerun request is confirmed after submission using the secondary configuration.
5. New task, choose the configuration, send `E2E_MODEL_SWITCH_FORK_SOURCE` Waited for the packaged.
6. Cuts to secondary configuration, click fork on an ansistant message.
7. Waiting for birth session idle and queue= 0, send `E2E_MODEL_SWITCH_FORK_FOLLOWUP`.
8. After asserting fork follow-up Request to use secondary configuration.

### Authentication Entry

| Numbering | Authentication Entry                                       | Statement of validity                                                         | Current acclaimed Location                                         |
| --------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| P0-10-A   | Edit source completed with pirmay configuration            | Historical baseline established                                               | source capture + completed state                                   |
| P0-10-B   | Post-completed Toolbar model/thought                       | Prove that the session configuration was updated before the action            | `expectToolbarConfig`                                              |
| P0-10-C   | edit rerun request secondal mode                           | Prove edit does not repeat old turn model snapshots                           | `assertUpstreamRequestCapture`                                     |
| P0-10-D   | edit rerun requested secondal though level                 | Prove provider parameters updated with configuration                          | `assertUpstreamThoughtLevelCapture`                                |
| P0-10-E   | Fork session idle and queue= 0                             | Prove that fork doesn't copy father queue or continue                         | `waitForChatState`                                                 |
| P0-10-F   | Fork birth session toolbar inherit secondary configuration | Prove that fork inherited from the current session configuration              | `expectToolbarConfig`                                              |
| P0-10-G   | fork follow-up Requesting use of secondary model/thought   | Proof of derivative session follow-up request to use succession configuration | `assertUpstreamRequestCapture`,`assertUpstreamThoughtLevelCapture` |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- edit branch includes `edit-source` and `edit-rerun-secondary` Two men fixure.
- Fork branch includes `fork-source` and `fork-followup-secondary` Two men fixure.
- Sixture matcher has to distinguish between different marksters source/rerun/follow-up, avoid seizure or follow-up.

### Practical validation findings

- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts --reviewed`
  - Results: dry-run Passing through, pending spec can promotion.
- `pnpm --filter @pixcode/desktop e2e:promote -- --spec ./test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts --reviewed --apply`
  - Result: Formal path has been passed, spec, fixure method, provider fixture.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts`
  - Result: Adopted.
  - Remarks: `model-switch-edit-fork-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-model-switch-edit-fork.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-112609-771/summary.md`.
  - Conclusions: edit rerun and fork follow-up Use both secondary model/thought; Fork birth session idle and queue = zero.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-112643-403/summary.md`.
  - Conclusion: default replayed post-cutted model under path edit/fork The assertion remains valid.

P0-10 The current objective's requirements for "detailed description, physical validation, promotion correction, recalibration" have been met. Docker access is suspended as agreed in this round.

## P0-11: GLM-5.2 OpenAI-compatible Rethinking slot request field

### Case Definition

| Fields           | Contents                                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I14`                                                                                                                      |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-glm52-reasoning-request-shape.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-glm52-reasoning-request-shape.json` |
| Current Status   | Reformed, formal path                                                                                                      |

### Test scene

User adds a custom to the desktop local default workspace OpenAI-compatible Provider, model ID `GLM-5.2`, Base URL Point to local playserver, API Key Usage E2E dummy key. User goes back to the chat box and selects the program below the model list `GLM-5.2`, choose first `max` Thinking about slots and sending regular text; After the first round is completed, the user cuts the thinker slot to `nothink`, and send the second ordinary text.

This case authentication GLM-5.2 The intensity of the thinking is directly mapped to the top. `reasoning_effort`, of which UI slot `nothink` Map to provider value `none`. It only covers 'UI Selection - > Session Configuration - > delegate providerOptions -> OpenAI-compatible positive body's positive contract, does not validate real online service availability, does not match queue, stop, edit/fork, remote or compact fork-time.

### Operational steps

1. Clear and prepare. E2E app data, start desktop-end local default workspace.
2. Adding a custom program by setting up a page, API Format Selection `openai-chat-completions`, the model is `GLM-5.2`.
3. Return chat box, open the list of models, and select to add a new program `GLM-5.2`.
4. Selection `max` Thinking slots.
5. Send tape `E2E_GLM52_REASONING_MAX` normal text for marker, pending response.
6. Selection `nothink` Thinking slots.
7. Send tape `E2E_GLM52_REASONING_NOTHINK` normal text for marker, pending response.

### Authentication Entry

| Numbering | Authentication Entry                                                                                       | Statement of validity                                                                                                            | Current acclaimed Location                                                                |
| --------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| P0-11-A   | Add programvider to Save as OpenAI-compatible / Chat Rules format, and include `GLM-5.2` Model             | Proof of the fact of fact of the pre-supplier of the case, not the misuse of the default DeepSeek/Anthropic provider             | `createCustomGlm52Provider()` Read provider store validation `apiFormat`, endpoint, model |
| P0-11-B   | Chat box model list can be selected by adding new provider identity `GLM-5.2`                              | Prove model selection from target programr, not nud model name or other provider hit                                             | `selectUpstreamProviderModelById(...providerId...)` + `assertSelectedGlm52Model()`        |
| P0-11-C   | Selection `max` Post Toolbar/Store Current Thinking Profile `max`                                          | Verification that the session configuration has been updated to the target slot before sending                                   | `assertSelectedThoughtLevel("max")`                                                       |
| P0-11-D   | `max` Initial Request Path Use `/chat/completions`, body's in `model=GLM-5.2` and contains the user marker | Proof of request to leave. OpenAI-compatible Chat Rules transport, and prompt.                                                   | `assertUpstreamRequestCapture`,`assertGlm52MaxRequest`                                    |
| P0-11-E   | `max` Initial Request for Writing Top Level `reasoning_effort=max`                                         | Proof. GLM-5.2 Depth slot map correctly provider-visible Fields                                                                  | `assertGlm52MaxRequest`                                                                   |
| P0-11-F   | `max` First round answer visible, after completion `idle && queue=0`                                       | Proves that the replay response was properly consumed by the UI and the link was completely closed.                              | `waitForAssistantMessageContaining`,`waitForChatState`                                    |
| P0-11-G   | Cut `nothink` Post Toolbar/Store Current Thinking Profile `nothink`                                        | Proves that closed thinking is not just visible, but actually written into configuration                                         | `assertSelectedThoughtLevel("nothink")`                                                   |
| P0-11-H   | `nothink` Follow-up requests remain identical provider/model, and body contains the second user marker     | Prove that the same session compromised after thinking only affects the subsequent request, without losing the provider identity | `assertUpstreamRequestCapture`,`assertGlm52NoThinkRequest`                                |
| P0-11-I   | `nothink` Request to write top level `reasoning_effort=none`, and it's not residual `max/high`             | Proof UI to close slotting map to provider canonical `none`                                                                      | `assertGlm52NoThinkRequest`                                                               |
| P0-11-J   | Second round respond visible, after completion `idle && queue=0`                                           | Prove that the request to shut down the thought is complete, unsusy or queue                                                     | `waitForAssistantMessageContaining`,`waitForChatState`                                    |

### Fixture contract

- Title Generation Requesting Use `common` synthetic response, verified by tracker GLM-5.2 Title sidecar writes on top `reasoning_effort=none` and does not contain `extra_body`,`chat_template_kwargs` or `thinking`.
- `max` and `nothink` There's one for each of the two Lords. `main` hythetic fixure, matcher contains `E2E_GLM52_REASONING_MAX` and `E2E_GLM52_REASONING_NOTHINK`.
- Main Response with OpenAI Chat Rules SSE Shapes, Avoid Anthropic Messages SSE Quick response to pollution translation syntax.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

#### Historical validation records (2026-07-02, old wrapper contract)

The following records correspond to the canonical direct-field Toggle prior realizations and retain only historical evidence:

- `pnpm --filter @pixcode/adapters test -- tests/runner-options.test.ts`
  - Results: 40 passed, 540 passed, 2 sskiped.
  - Conclusion: Additional adapter has re-emerged the single test. `openaiCompatible.extra_body` No access. OpenAI-compatible SDK The problem of provider namespace; Proof of restoration GLM-5.2 Request level providerOptions I'll keep it together. `openaiCompatible` and copy to SDK Practically read provider namespace.
- `pnpm --filter @pixcode/adapters build && pnpm --filter @pixcode/cli build`
  - Result: Adopted.
  - Conclusion: Desktop E2E Use `apps/pixcode-cli/packages/cli/dist/pixcode.cjs`, recreate the current adapter behavior after recreatement.
- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts`
  - Result: Adopted.
  - Remarks: `glm52-reasoning-request-shape-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-glm52-reasoning-request-shape.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-142931-535/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-11-A Present. P0-11-J They are all covered by official spec claims; `max` Actual inclusion of the request `extra_body.chat_template_kwargs.reasoning_effort=max`,`nothink` Actual inclusion of the request `extra_body.chat_template_kwargs.enable_thinking=false` And it's not. `reasoning_effort=max/high` Both rounds are finally back. `idle` and `queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-142959-372/summary.md`.
  - Conclusion: Add the same group under the default replay path OpenAI-compatible provider, GLM-5.2 provider identity, `max`/`nothink` The request field, ansistant response and session final authentication is still valid.
- `E2E_SPEC=./test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts pnpm run test:e2e:container`
  - Result: Not completed, Docker build is pulling `docker.io/docker/dockerfile:1.7` Time TLS handshake timeout.
  - Conclusion: this is a Docker Hub problem that is ignored as agreed in this round; Not handled as case failed.

#### Current direct-field Return (2026-07-22)

- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts`
  - Result: Adopted.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-glm52-reasoning-request-shape.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-glm52-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260722-124706-346/summary.md`.
  - Conclusions P0-11-A Present. P0-11-J All covered by the current spec assertion; It's the Lord's request. `max` / `nothink` Generate top layers separately `reasoning_effort=max` / `reasoning_effort=none`, title sidecar generation `reasoning_effort=none`; None of them are. `extra_body` or `chat_template_kwargs` The two main requests are finally returned. `idle && queueCount=0`.

P0-11 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. The case is already on the official path; Access to Docker is affected by network problems and is not implemented.

## P0-12: DeepSeek V4 OpenAI-compatible Rethinking slot request field

### Case Definition

| Fields           | Contents                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I15`                                                                                                                            |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-deepseek-v4-reasoning-request-shape.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-deepseek-v4-reasoning-request-shape.json` |
| Current Status   | Reformed, formal path                                                                                                            |

### Test scene

User adds one to the desktop local default workspace case-local custom DeepSeek OpenAI-compatible Provider, target model is `deepseek-v4-flash`, Base URL Point to local playserver, API Key Usage E2E dummy key. The model records maintained on the form are not carried; The user selects the model under this program from the chat box model list so that Agent Default for resolver `max` Started. When the first round is completed and a session is set up, the user cuts the reflection slot to `high`, and send the second ordinary text.

This case validates DeepSeek V4's mental strength: OpenAI-compatible Parameters for the Chat Comppletions request: depth values written to the top layer `reasoning_effort`, also through the top floor `thinking.type=enabled` Keep thinking about opening up. It doesn't cover. GLM-5.2 It's... `reasoning_effort=none`, do not overwrite Anthropic-compatible It's... `thinking.budget_tokens`, does not verify the availability of the real DeepSeek online service, nor does it relate to queue, stop, edit/fork, remote or compact fork-time.

### Operational steps

1. Clear and prepare. E2E app data, start desktop-end local default workspace.
2. Adding a custom program by setting up a page, API Format Selection `openai-chat-completions`, the model is `deepseek-v4-flash`.
3. Return chat box, open the list of models, and select to add a new program `deepseek-v4-flash`.
4. Send the tape directly. `E2E_UPSTREAM_V4_REASONING_MAX` Normal text for marker, authentication Agent Default for resolver `max`.
5. Waiting for the first round to be completed and the authoritative projection of the session to be established.
6. Selection `high` Thinking slots.
7. Send tape `E2E_UPSTREAM_V4_REASONING_HIGH` normal text for marker, pending response.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                                | Statement of validity                                                                                                            | Current acclaimed Location                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| P0-12-A   | Default local workspace opened and chat main view interactive                                                                       | Proof that no service level is called directly from the real desktop entrance                                                    | `waitForWorkspaceApp(DEFAULT_WORKSPACE)`                                                       |
| P0-12-B   | Add programvider to Save as OpenAI-compatible / Chat Rules format, and include `deepseek-v4-flash` Model                            | Proof of the fact of fact of the pre-supplier of the case, not the misuse of the default Anthropic-compatible DeepSeek provider  | `createCustomUpstreamV4Provider()` Read provider store validation `apiFormat`, endpoint, model |
| P0-12-C   | Chat box model list can be selected by adding new provider identity `deepseek-v4-flash`                                             | Prove the model from target provider, not a nudist model name or other provider hit                                              | `selectUpstreamProviderModelById(...providerId...)` + `assertSelectedUpstreamV4Model()`        |
| P0-12-D   | Initial request path when not injected into form `/chat/completions`, body's in `model=deepseek-v4-flash` and contains `MAX` marker | %1 of the requested target file OpenAI-compatible Transport, and consume. Agent Default for resolver                             | `assertUpstreamRequestCapture`,`assertUpstreamV4Request(..., "max")`                           |
| P0-12-E   | Default Initial Request for Writing Top Level `reasoning_effort=max` and `thinking.type=enabled`                                    | Proof that DeepSeek V4 default slot is correctly mapped provider-visible Fields                                                  | `assertUpstreamV4Request(..., "max")`                                                          |
| P0-12-F   | Default Initial Request Not `extra_body` or `chat_template_kwargs`                                                                  | Prove that case overwrite canonical direct-field Contracts                                                                       | `assertUpstreamV4Request(..., "max")`                                                          |
| P0-12-G   | `max` First round answer visible, after completion `idle && queue=0`                                                                | Proves that the replay response was properly consumed by the UI and the link was completely closed.                              | `waitForAssistantMessageContaining`,`waitForChatState`                                         |
| P0-12-H   | Cut after Session Projection Creates `high`, Toolbar/Store `high`                                                                   | Show visible selection for current session configuration                                                                         | `selectUpstreamThoughtLevelValue("high")` + `assertSelectedThoughtLevel("high")`               |
| P0-12-I   | `high` Follow-up requests remain identical provider/model, and body includes `HIGH` marker                                          | Prove that the same session compromised after thinking only affects the subsequent request, without losing the provider identity | `assertUpstreamRequestCapture`,`assertUpstreamV4Request(..., "high")`                          |
| P0-12-J   | `high` Request to write top level `reasoning_effort=high` and `thinking.type=enabled`                                               | Proof visible high Depth real overwrite default max                                                                              | `assertUpstreamV4Request(..., "high")`                                                         |
| P0-12-K   | `high` Request has no remnants. `reasoning_effort=max` No, I don't. `extra_body` or `chat_template_kwargs`                          | Prove Depth Switches No Serials, does not retreat                                                                                | `assertUpstreamV4Request(..., "high")`                                                         |
| P0-12-L   | Second round respond visible, after completion `idle && queue=0`                                                                    | Prove that high request can be completed in its entirety, unreserved                                                             | `waitForAssistantMessageContaining`,`waitForChatState`                                         |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- `high` and `max` There's one for each of the two Lords. `main` hythetic fixure, matcher contains `E2E_UPSTREAM_V4_REASONING_HIGH` and `E2E_UPSTREAM_V4_REASONING_MAX`.
- Main Response with OpenAI Chat Rules SSE Shapes, Avoid Anthropic Messages SSE Quick response to pollution translation syntax.
- Formal replay has to depend only on `common.json` And this case fixure, cannot rely on legacy `provider-basic.json` The special drive.

### Practical validation findings

#### Historical validation records (2026-07-02, old wrapper contract)

The following records correspond to the canonical direct-field Toggle prior realizations and retain only historical evidence:

- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts`
  - Result: Adopted.
  - Remarks: `upstream-v4-reasoning-request-shape-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-deepseek-v4-reasoning-request-shape.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-143724-458/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-12-A Present. P0-12-M They are all covered by official spec claims; `high` Actual inclusion of the request `reasoning_effort=high` and `extra_body.thinking.type=enabled`,`max` Actual inclusion of the request `reasoning_effort=max` and `extra_body.thinking.type=enabled` Neither of these rounds was miswritten. GLM-5.2 Exclusive `extra_body.chat_template_kwargs`♪ Finally all back ♪ `idle` and `queueCount=0`.
- `pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-143753-439/summary.md`.
  - Conclusion: Add the same group under the default replay path OpenAI-compatible DeepSeek V4 projecter, processer identity, `high`/`max` The request field, ansistant response and session final authentication is still valid.
- `E2E_SPEC=./test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts pnpm run test:e2e:container`
  - Result: Not completed, Docker build is pulling `docker.io/docker/dockerfile:1.7` Time TLS handshake timeout.
  - Conclusion: this is a Docker Hub problem that is ignored as agreed in this round; Not handled as case failed.

#### Current direct-field Return (2026-07-22)

- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts`
  - Result: Adopted.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-deepseek-v4-reasoning-request-shape.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/models/conversation-session-deepseek-v4-reasoning-request-shape.test.ts'`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260722-124800-459/summary.md`.
  - Conclusions P0-12-A Present. P0-12-L All covered by the current spec assertion; Start default with no reporting metadata `max`, the subsequent switch is to `high` Two rounds to generate the top layer. `reasoning_effort=max/high` and `thinking.type=enabled` and does not contain `extra_body` or `chat_template_kwargs`♪ Finally back ♪ `idle && queueCount=0`.

P0-12 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. The case is already on the official path; Access to Docker is affected by network problems and is not implemented.

## P0-13: Claude Anthropic Messages fixed window

### Case Definition

| Fields           | Contents                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Catalog          | `I16`                                                                                                                          |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-claude-anthropic-reasoning-budget.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-claude-anthropic-reasoning-budget.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-claude-anthropic-reasoning-budget.json` |
| Current Status   | Reformed, formal path                                                                                                          |

### Test scene

User adds one to the desktop local default workspace case-local The target model is `claude-sonnet-4`, Base URL Point to this case locally start-up program server, API Key Usage E2E dummy key. User selects the model under this program from the chat box model list, first `low` Thinking about slots and sending regular text; After the first round is completed, the user cuts the thinker slot to `xhigh`, and send the second ordinary text.

This case validated fixed button for Claude's model is the argument for the request of Anthropic Messages: `thinking.type=enabled`,`thinking.budget_tokens` and `output_config.effort` Changes must be made by slot. It doesn't cover. OpenAI-compatible It's... `reasoning_effort`, do not overwrite GLM-5.2 It's... `chat_template_kwargs`, does not verify the availability of real Anthropic online services, nor does it relate to queue, stop, edit/fork, remote or compact fork-time.

### Operational steps

1. Start this case locally Play server and put dummy key, Base URL, capture artifact E2E Environment.
2. Clear and prepare. E2E app data, start desktop-end local default workspace.
3. Adding a custom program by setting up a page, API Format Selection `anthropic-messages`, the model is `claude-sonnet-4`.
4. Return chat box, open the list of models, and select to add a new program `claude-sonnet-4`.
5. Selection `low` Thinking slots.
6. Send tape `E2E_CLAUDE_ANTHROPIC_REASONING_LOW` normal text for marker, pending response.
7. Selection `xhigh` Thinking slots.
8. Send tape `E2E_CLAUDE_ANTHROPIC_REASONING_XHIGH` normal text for marker, pending response.

### Authentication Entry

| Numbering | Authentication Entry                                                                                       | Statement of validity                                                                                                            | Current acclaimed Location                                                                   |
| --------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| P0-13-A   | Adds a new projectr to the Anthropic Messages format and contains `claude-sonnet-4` Model                  | Proof that the pre-supplier of the case is correct, not misused OpenAI-compatible provider                                       | `createCustomClaudeAnthropicProvider()`                                                      |
| P0-13-B   | Chat box model list can be selected by adding new provider identity `claude-sonnet-4`                      | Prove the model from target provider, not a nudist model name or other provider hit                                              | `selectUpstreamProviderModelById(...providerId...)` + `assertSelectedClaudeAnthropicModel()` |
| P0-13-C   | `low` Request for use `/messages`, body's in `model=claude-sonnet-4` and contains the user marker          | Proof of the request to leave Anthropic Messages transport, and prompt.                                                          | `assertUpstreamRequestCapture`,`assertClaudeAnthropicRequest`                                |
| P0-13-D   | `low` Request for writing `thinking.type=enabled`,`thinking.budget_tokens=4000`,`output_config.effort=low` | Prove that the low slot is correctly mapped provider-visible Fields                                                              | `assertClaudeAnthropicRequest("low")`                                                        |
| P0-13-E   | `low` The request is not miswritten. `reasoning_effort`,`extra_body` or `chat_template_kwargs`             | Prove that Anthropic's contract is not being made. OpenAI-compatible Field Contamination                                         | `assertClaudeAnthropicRequest("low")`                                                        |
| P0-13-F   | `xhigh` Request to use the same provider/model, and body contains the second user marker                   | Prove that the same session compromised after thinking only affects the subsequent request, without losing the provider identity | `assertUpstreamRequestCapture`,`assertClaudeAnthropicRequest`                                |
| P0-13-G   | `xhigh` Request for writing `thinking.budget_tokens=32000`,`output_config.effort=xhigh`                    | Prove xheigh depth to cover the last round of low                                                                                | `assertClaudeAnthropicRequest("xhigh")`                                                      |
| P0-13-H   | Two rounds of reply visible, after completion `idle && queue=0`                                            | Prove that replay response was correctly consumed by UI, unreserved busy or queue                                                | `waitForAssistantMessageContaining`,`waitForChatState`                                       |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- `low` and `xhigh` There's one for each of the two Lords. `main` hythetic fixure, matcher contains `E2E_CLAUDE_ANTHROPIC_REASONING_LOW` and `E2E_CLAUDE_ANTHROPIC_REASONING_XHIGH`.
- Main Response With Anthropic Messages SSE Shapes, Avoid OpenAI Chat Rules SSE Quick response to pollution translation syntax.
- Formal replay started by spec itself case-local Replay server, load only `common.json` And this case fixure.

### Practical validation findings

2026-07-02 New and official replay validation completed:

- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-claude-anthropic-reasoning-budget.test.ts`
  - Result: Adopted.
  - Remarks: `claude-anthropic-reasoning-budget-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=./test/e2e/fixtures/upstream/common.json,./test/e2e/fixtures/upstream/conversation-session/conversation-session-claude-anthropic-reasoning-budget.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec ./test/e2e/conversation-session/models/conversation-session-claude-anthropic-reasoning-budget.test.ts`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-150003-655/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-13-A Present. P0-13-H They are all covered by official spec claims; `low` Actual inclusion of the request `thinking.type=enabled`,`thinking.budget_tokens=4000`,`output_config.effort=low`,`xhigh` Actual inclusion of the request `thinking.budget_tokens=32000`,`output_config.effort=xhigh` Neither of these rounds was miswritten. OpenAI-compatible or GLM Exclusive fields, eventually returned `idle` and `queueCount=0`.

P0-13 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. The case is already on the official path; Access to Docker is affected by network problems and is not implemented.

## P0-14: GPT OpenAI-compatible Requesting field

### Case Definition

| Fields           | Contents                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I17`                                                                                                                               |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-gpt-openai-compatible-reasoning-effort.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-gpt-openai-compatible-reasoning-effort.json` |
| Current Status   | Reformed, formal path                                                                                                               |

### Test scene

User adds one to the desktop local default workspace case-local custom OpenAI-compatible Provider, target model is `gpt-5`, Base URL Point to this case locally start-up program server, API Key Usage E2E dummy key. User selects the model under this program from the chat box model list, first `low` Thinking about slots and sending regular text; After the first round is completed, the user cuts the thinker slot to `xhigh`, and send the second ordinary text.

This case authentication GPT The model is in. OpenAI-compatible Chat Commands transport only top layers `reasoning_effort` Expressing the intensity of thinking. It does not cover the top layer of DeepSeek V4 `thinking.type`, GLM-5.2 It's... `reasoning_effort=none` Or Claude's. `thinking/output_config`, does not validate the real OpenAI or compatible supplier online service availability.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                              | Statement of validity                                                                                | Current acclaimed Location                                         |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| P0-14-A   | Add programvider to Save as OpenAI-compatible / Chat Rules format, and include `gpt-5` Model                                      | Proof of the fact that the pre-supplier is correct                                                   | `createCustomGptOpenAiProvider()`                                  |
| P0-14-B   | Chat box model list can be selected by adding new provider identity `gpt-5`                                                       | Prove that model selection is not degraded to nudity.                                                | `selectUpstreamProviderModelById`,`assertSelectedGptOpenAiModel()` |
| P0-14-C   | `low` Request path use `/chat/completions`, body's in `model=gpt-5` and contains the user marker                                  | Proof of request to leave. OpenAI-compatible I don't know, transfer, and I'm not lost.               | `assertUpstreamRequestCapture`,`assertGptOpenAiRequest("low")`     |
| P0-14-D   | `low` Request only written `reasoning_effort=low`, do not write `thinking`,`output_config`,`extra_body` or `chat_template_kwargs` | Proof. GPT The contract is not contaminated by the adjacent provider field                           | `assertGptOpenAiRequest("low")`                                    |
| P0-14-E   | Cut `xhigh` Request for the second round to write `reasoning_effort=xhigh` and still not write to adjacent projecter fields       | Prove that the think slot to actually overwrite the last round low without stringing provider syntax | `assertGptOpenAiRequest("xhigh")`                                  |
| P0-14-F   | Two rounds of reply visible, after completion `idle && queue=0`                                                                   | Prove that replay response was correctly consumed by UI, unreserved busy or queue                    | `waitForAssistantMessageContaining`,`waitForChatState`             |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- `low` and `xhigh` There's one for each of the two Lords. `main` hythetic fixure, matcher contains `E2E_GPT_OPENAI_REASONING_LOW` and `E2E_GPT_OPENAI_REASONING_XHIGH`.
- Main Response with OpenAI Chat Rules SSE Shapes, Avoid Anthropic Messages SSE Quick response to pollution translation syntax.
- Formal replay started by spec itself case-local Replay server, load only `common.json` And this case fixure.

### Practical validation findings

2026-07-02 New and official replay validation completed:

- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts`
  - Result: Adopted.
  - Remarks: `gpt-openai-compatible-reasoning-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=./test/e2e/fixtures/upstream/common.json,./test/e2e/fixtures/upstream/conversation-session/conversation-session-gpt-openai-compatible-reasoning-effort.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec ./test/e2e/conversation-session/models/conversation-session-gpt-openai-compatible-reasoning-effort.test.ts`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-150414-009/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-14-A Present. P0-14-F They are all covered by official spec claims; `low` Actual inclusion of the request `reasoning_effort=low`,`xhigh` Actual inclusion of the request `reasoning_effort=xhigh` There's no mistake about DeepSeek. GLM or Claude-only fields, eventually returned `idle` and `queueCount=0`.

P0-14 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. The case is already on the official path; Access to Docker is affected by network problems and is not implemented.

## P0-15: Opus 4.7 Anthropic Messaging requests requests

### Case Definition

| Fields           | Contents                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I18`                                                                                                                            |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-opus47-anthropic-adaptive-reasoning.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-opus47-anthropic-adaptive-reasoning.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-opus47-anthropic-adaptive-reasoning.json` |
| Current Status   | Reformed, formal path                                                                                                            |

### Test scene

User adds one to the desktop local default workspace case-local The target model is `claude-opus-4-7`, Base URL Point to this case locally start-up program server, API Key Usage E2E dummy key. User selects the model under this program from the chat box model list, first `medium` Thinking about slots and sending regular text; After the first round is completed, the user cuts the thinker slot to `max`, and send the second ordinary text.

This case validates the Opus 4.7 model of this type that does not follow the Sonnet fixed Bridget contract. Anthropic Messages Request should only include `thinking.type=adaptive` and `output_config.effort`, should not generate `thinking.budget_tokens`. It doesn't cover. OpenAI-compatible It's... `reasoning_effort` Top layer of DeepSeek V4 `thinking.type` or GLM-5.2 It's... `reasoning_effort=none`, does not verify the availability of the real Anthropic online service.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                                            | Statement of validity                                                                                                                 | Current acclaimed Location                                               |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| P0-15-A   | Adds a new projectr to the Anthropic Messages format and contains `claude-opus-4-7` Model                                                       | Proof of the fact that the pre-supplier is correct                                                                                    | `createCustomOpus47AnthropicProvider()`                                  |
| P0-15-B   | Chat box model list can be selected by adding new provider identity `claude-opus-4-7`                                                           | Prove that model selection is not degraded to nudity.                                                                                 | `selectUpstreamProviderModelById`,`assertSelectedOpus47AnthropicModel()` |
| P0-15-C   | `medium` Request path use `/messages`, body's in `model=claude-opus-4-7` and contains the user marker                                           | Proof of the request to leave Anthropic Messages transport, and prompt.                                                               | `assertUpstreamRequestCapture`,`assertOpus47AnthropicRequest("medium")`  |
| P0-15-D   | `medium` Request for writing `thinking.type=adaptive`,`output_config.effort=medium` and do not write `thinking.budget_tokens`                   | Proof of medium slot using an adaptive thinking contract                                                                              | `assertOpus47AnthropicRequest("medium")`                                 |
| P0-15-E   | Cut `max` Request for the second round to write `thinking.type=adaptive`,`output_config.effort=max`, still not written `thinking.budget_tokens` | Proves that the reflection slot switch really covers the previous round of medim and does not string up to the sixed Bridget contract | `assertOpus47AnthropicRequest("max")`                                    |
| P0-15-F   | Both rounds of requests are not written. `reasoning_effort`,`extra_body` or `chat_template_kwargs`                                              | Prove that the Anthropic adaptive contract is not contaminated by the adjacent provider field                                         | `assertOpus47AnthropicRequest(...)`                                      |
| P0-15-G   | Two rounds of reply visible, after completion `idle && queue=0`                                                                                 | Prove that replay response was correctly consumed by UI, unreserved busy or queue                                                     | `waitForAssistantMessageContaining`,`waitForChatState`                   |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used only for stabilization headings and does not belong to the semantic of this case product.
- `medium` and `max` There's one for each of the two Lords. `main` hythetic fixure, matcher contains `E2E_OPUS47_ANTHROPIC_REASONING_MEDIUM` and `E2E_OPUS47_ANTHROPIC_REASONING_MAX`.
- Main Response With Anthropic Messages SSE Shapes, Avoid OpenAI Chat Rules SSE Quick response to pollution translation syntax.
- Formal replay started by spec itself case-local Replay server, load only `common.json` And this case fixure.

### Practical validation findings

2026-07-02 New and official replay validation completed:

- `pnpm --filter @pixcode/desktop typecheck:e2e`
  - Result: Adopted.
- `pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/models/conversation-session-opus47-anthropic-adaptive-reasoning.test.ts`
  - Result: Adopted.
  - Remarks: `opus47-anthropic-adaptive-reasoning-title` Nothing. E2E Marker, matching the non-business syntax of the title generation.
- `E2E_PROVIDER_REPLAY_FIXTURE_PATH=./test/e2e/fixtures/upstream/common.json,./test/e2e/fixtures/upstream/conversation-session/conversation-session-opus47-anthropic-adaptive-reasoning.json pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec ./test/e2e/conversation-session/models/conversation-session-opus47-anthropic-adaptive-reasoning.test.ts`
  - Result: 1 pass / 1 case passed.
  - Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260702-150714-538/summary.md`.
  - Conclusion: Strictly load only common + case-local When the fixture is, P0-15-A Present. P0-15-G They are all covered by official spec claims; `medium` Actual inclusion of the request `thinking.type=adaptive`,`output_config.effort=medium`,`max` Actual inclusion of the request `thinking.type=adaptive`,`output_config.effort=max` I didn't write either. `thinking.budget_tokens` And there's no misunderstanding. OpenAI-compatible, DeepSeek or GLM Exclusive fields, eventually returned `idle` and `queueCount=0`.

P0-15 The "detailed description, actual validation, recalibration" requirements of the current objective have been met. The case is already on the official path; Access to Docker is affected by network problems and is not implemented.

## P0-16: The default model of the draft model with the same name does not bounce over the provider identity

### Case Definition

| Fields           | Contents                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I22`                                                                                                                           |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-same-model-draft-provider-identity.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-same-model-draft-provider-identity.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-same-model-draft-provider-identity.json` |
| Current Status   | manual-review Ending case                                                                                                       |

### Test scene

Users are paired in the desktop-end local default workspace `glm-5.2` and `deepseek-v4-flash` Construct primary/alternate Two Custom programr, two different models URL. Each model family finishes a session first with a Primary projecter; Click on the new task to empty the draft, select the same name under the chat box model list and send a normal text.

Case nailed workspace default Backpacking Borders and True Request Routes: draft default model written toolbar `currentValue`, re-opened model menu selection and workspace draft config must retain an alternative model id +; Request for project after sending URL It has to be hit, it has to be hit. URL, can't bounce back to the previous program because there are still active sessions in the same workspace. It doesn't cover queue, stop, edit/fork Remote workspace or real account providers/DeepSeek Availability of services.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                           | Statement of validity                                                                                                                                                        | Current acclaimed Location               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| P0-16-A   | `glm-5.2` and `deepseek-v4-flash` They all have them. primary/alternate Two. case-local program, different from two models URL | Recapitulation modelId Trigger condition for crossing provider, and allow request URL It'll make a difference between suppliers.                                             | `createScenarioProviders()`              |
| P0-16-B   | Each model family finishes the first round and leaves an active session                                                        | Revert workspace state builder sees active session status                                                                                                                    | `runSameModelProviderIdentityScenario()` |
| P0-16-C   | Select a model with the same name after creating a new empty draft                                                             | Overwrite the path of the real chat box model menu selection                                                                                                                 | `selectUpstreamProviderModelById()`      |
| P0-16-D   | toolbar `data-model-current-value` Reservations provider/model Encoding                                                        | Prove it, UI. Not naked. modelId Resume to old provider                                                                                                                      | `assertSelectedProviderModel()`          |
| P0-16-E   | Item is still selected when opening the chat box model menu again                                                              | Directly cover the issue of "model list showing the previous model supplier" in the user screenshot                                                                          | `assertModelMenuSelectedProvider()`      |
| P0-16-F   | Save an empty V4 draft and a model control for the same item provider/model Identity                                           | V4 No more old workspace configOptions; Recent is updated only by anacceded Submission, check the current draft before sending, and check the true request after sending URL | `assertDraftConfigModelValue()`          |
| P0-16-G   | Text after selection, genuine request URL Hit it untildate projecter Base URL                                                  | Proof that UI is not the only one that shows the right, runtime, and the request is cut to the target supplier.                                                              | `assertProviderRequestUrl()`             |

### Fixture contract

- Title Generating Request is `common` synthetic fixture, which is used to stabilize session titles only, does not belong to the semantic of this case product.
- `glm-5.2` and `deepseek-v4-flash` Each has its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, and its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, its own, and, its own, its own, its own, and, its own, its own, its own, its own, and, its own, its own, its own, its own, its `main` hythetic fixure, matcher contains stability. `E2E_*_PRIMARY` / `E2E_*_ALTERNATE` marker.
- The draft of the alternate switch should not in itself give rise to a provider request; Sending requests after switching are authentic routers claiming access, and must be verified `record.url` Hit it untildate projecter Base URL.
- Current spec `manual-review/pending`, the process is corrected after the manual review.

## 2026-07-22 I62 / I64 Planning confirmation

User confirms that following audit priorities, bugfix E2E, and follow the accepted syntax of the product and the cutter. This batch only I62 and I64, case shared OpenAI-compatible/replay Helper, but not a single scenario: the former is modelId Encoding is not variable, the latter being the sequence of the cold starter.

```text
I62: Select OpenRouter modelId(:free)
       -> toolbar currentValue
       -> V4 draft intent
       -> provider request.model(:free)

I64: Personal Config(custom GLM)
       -> Host Process Registry ready
       -> Worker Process Registry ready
       -> V4 createSession(custom GLM)
       -> first prewarm projection / toolbar / request = custom GLM
                                      X no DeepSeek fallback preference write
```

The cuttings are maintained as follows: I62 Run only empty drafts, single custom OpenRouter projecter, single first, not with thought, queue, fork, restart, remote, theme or locale fork; I64 Just go ahead, asktop local `desktop-continuous` Reset drafts in cold preheat without repeating settings to delete/disable (I61, with session restored (I40) or far away shared-host Group. I64 The protocol calls for a primer to be tested with a test certificate for Professory Focused, Desktop E2E I'll get the first visual projection, the toolbar, localStorage And the truth. Provider Request, no renderer mock forgery Host/Worker Time series.

## P0-17: OpenRouter with colons modelId End-to-end integrity

### Case Definition

| Fields           | Contents                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I62`                                                                                                                  |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-openrouter-model-id-colon.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-openrouter-model-id-colon.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-openrouter-model-id-colon.json` |
| Current Status   | manual-review Ending case                                                                                              |

### Test scene

Add a new user to the desktop local default workspace case-local Custodial OpenRouter project, model ID fixed to `nvidia/nemotron-3-ultra-550b-a55b:free`, then select the model from the chat toolbar by provider identity and send the normal text for the first time. `:` is part of the model ID; Just... `$` To express PixCode configOptions varant separator.

### Authentication Entry

| Numbering | Authentication Entry                                                                | Statement of validity                                                                                                                      |
| --------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| P0-17-A   | Set the page saved provider/model Keep Complete `:free`                             | Proof that the pre-directorial was not cut first modelId                                                                                   |
| P0-17-B   | toolbar `data-model-current-value` equals provider + full modelId \_Other Organiser | Prove that user selection and renderer intent are not pressed `:` Split                                                                    |
| P0-17-C   | V4 Draft intent provider/model Target provider + complete modelId                   | Proves that the renderer indent before the configuration command has not been dropped; Start with barrier and rest Agent Power withdrawal. |
| P0-17-D   | Start `/chat/completions` I don't know. `model` Accuracy is complete. modelId       | Proof. runtime/provider Transport eventually received the same model identity                                                              |
| P0-17-E   | Asistant returns visible and pane back to nonstop status                            | Prove that replay response was fully consumed by UI                                                                                        |

### Fixture contract

- Title Request Reuse `common.json`, does not belong to the semantic of this case product.
- Unique `main` Syndetic fixture `E2E_OPENROUTER_MODEL_ID_COLON` Marker Strict Matching, Request Body Must Contain Complete modelId; Responsiveness only for stable return. `upstream-e2e-ok`.
- Saves the spec on `manual-review/pending` It's the only way to get to the bottom of this. `spec` Still pointing at canonical formal target.

### Pending Replay Authentication

2026-07-22 Completed fixture check, E2E TypeScript check and real Electron replay. Final run result is 1 spec / 1 case passed; Artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20260722-133804-806/summary.md`. Actual request and Agent The model name for telemetry is all `nvidia/nemotron-3-ultra-550b-a55b:free`. Waiting for manual review, not yet available.

## P0-18: Draft preheat waiting for process preparation

### Case Definition

| Fields           | Contents                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `I64`                                                                                                                  |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-provider-registry-prewarm.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-provider-registry-prewarm.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-provider-registry-prewarm.json` |
| Current Status   | manual-review Ending case                                                                                              |

### Test scene

Make it available first. Personal Config and Renderer global. last-selected Hold case-local custom GLM-5.2, reset cold again. Desktop/Host/Worker. Host and Worker, respectively, initialize Access Resource; Draft automatic preheated V4 `createSession` We have to wait for Registry to be ready. We can't rely on Host to go down. Provider Snapshot.

### Authentication Entry

| Numbering | Authentication Entry                                                                                                                 | Statement of validity                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| P0-18-A   | PersonalConfig includes custom GLM                                                                                                   | Host and Worker Initialize Registry by the same Environment fact                |
| P0-18-B   | V4 draft config is the first to be observed after cold restart `source=prewarm-projection` and provider/model Exact as Custodial GLM | Proof that preheat is not pre-established with runtime default DeepSeek Session |
| P0-18-C   | toolbar currentValue Keep mustom projecter+ GLM-5.2                                                                                  | Proves that UI authoritative choice did not fallback                            |
| P0-18-D   | Renderer Atom last-selected Charms still remain as Custodial GLM                                                                     | Proof that DeepSeek is not overwhelming the user's global preferences           |
| P0-18-E   | First call hit. case-local provider, request body `model=GLM-5.2`                                                                    | Prove preheating session true runtime provider/model Correct.                   |
| P0-18-F   | Asistant returns visible and pane back to nonstop status                                                                             | Proof of complete link after cold startup                                       |

### Fixture contract

- Title Request Reuse `common.json`, does not belong to the semantic of this case product.
- Unique `main` Syndetic fixture `E2E_PROVIDER_REGISTRY_PREWARM` Marker strictly matches and requests request body to include `GLM-5.2`; Responsiveness only for stable return. `upstream-e2e-ok`.
- (b) The certificate of initialization for the test of Profit Registry Focused; Ben specs does not need UI mock to replace that layer of evidence.
- Saves the spec on `manual-review/pending`, manual confirmation of actual cold-starting behaviour and anticipation before promotion.

### Pending Replay Authentication

2026-07-22 Completed fixture check, E2E TypeScript check and real Electron cold restart replay. Final run result is 1 spec / 1 case passed; Artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20260722-133902-332/summary.md`. The actual model identity in the running log is `e2e-provider-registry-prewarm/GLM-5.2`, both the initial request and the UI closure claim were approved. Waiting for manual review, not yet available.

## P0-19: The normal current response medium-tanger model does not change the attribution of the current request

### Case Definition

| Fields           | Contents                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `N16`                                                                                                                   |
| Spec             | `packages/desktop/test/e2e/conversation-session/models/conversation-session-running-model-switch-usage.test.ts`         |
| Fixture manifest | `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-running-model-switch-usage.json`    |
| Provider fixture | `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-running-model-switch-usage.json` |
| Current Status   | manual-review Sending back case                                                                                         |

### Test scene

Desktop-end local normal dialogue initiates a request using the Primary model. case-local Maintaining a definitive window after the request has been received by the programr; The user does not send a second message by switching the current session to a secondal model at the end of the response. The old request then returns to fixed usage, E2E Press the current session query Agent SQLite's `model_usage`.

Status and time series contracts:

```text
primary request started ── SSE running ─────────────── primary response + usage
                              │                                      │
                              └── session default -> secondary       └── usage.model = primary
```

### Authentication Entry

| Numbering | Authentication Entry                                                                        | Statement of validity                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| P0-19-A   | Before the scissor Capture has appeared the main request and the session is still streading | Proves that it's true. in-flight Provider Window, not UI End Animation                                                                   |
| P0-19-B   | streaming successfully converted model selection to secondary                               | Proves that the session default configuration is indeed updated before the old request is completed                                      |
| P0-19-C   | After finished, projectr capture is still used as a primary                                 | Proof. in-flight Requesting model identity to remain unchanged                                                                           |
| P0-19-D   | Current session `main_turn` We're talking about a fixed value. provider/model Both Primary. | Prove that the actual execution model is bound by a volume of facts, without reading the session default model at the end of the request |

### Cutting and Fixture Contract

- Unique `main` Use synthetic fixture `controlled-stream` This is due to the fact that the speed of the online model is not sufficient to stabilize the construction of the tangerine window.
- Do not send Follow-up request to read semantic from secondary `N02/MQ` Overwrite.
- Compact has a snapshot of each of the idle tasks and does not cross with this regular primary dialogue representative.
- stop/cancel/error No positive view is covered by Focused core tests; remote/mobile Change only delivery/recovery, don't change `usage.model === request.executionModel` No variables.
- Saves the spec on `manual-review/pending`; I'm not gonna let you go. `spec` Point to canonical sustainable target.

### Recover and fix validation

2026-08-05 Implementation of strict pre-repair replay, provider capture attesting to actual use requested `e2e-upstream/deepseek-v4-flash`, but the same session in SQLite `main_turn` usage is recorded as switching `e2e-upstream/deepseek-v4-pro`, stabilizes the memory problem; Artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20260804-165513-717/summary.md`.

Rerun with the same fixture, 1 spec / 1 case passed, usage `e2e-upstream/deepseek-v4-flash`, fixed total token `132`; Artifact `packages/desktop/.e2e-artifacts/desktop-e2e-20260804-170040-645/summary.md`. Still in manual-review Pending, waiting for manual review before proceeding.

## P0-20: Model providers have no model status and new tips

MP-UI-01 Also verify that the two columns are adapted to the layout: DOM Height probes simulate a higher navigation/detail, with a minimum of 36rem, two columns of height, no internal scrolling and roller-driven outer layer main in a narrow window. The probe will verify only CSS Geometric does not represent provider API Data validation, remove and continue the process.

MR!2618 CR-01: MP-UI-06 Successful feedback is stored using a real model, with long navigation/long detail probes, respectively, and at the top/central/bottom of 1280 x 600 x 500 windows, it is asserted that the feedback is fully in the main visual area and in the detail column. (a) The feedback status/timeout remains unchanged; Successfully shares the same location container with failure.

### Case Definition

| Fields           | Contents                                                                      |
| ---------------- | ----------------------------------------------------------------------------- |
| Catalog          | `MP-UI-01`,`MP-UI-02`                                                         |
| Spec             | `packages/desktop/test/e2e/settings/general/settings-ui-polish.test.ts`       |
| Provider fixture | None; Only seed local settings and provider files, do not send model requests |
| Current Status   | Manually evaluated and corrected                                              |

### Test scene

(a) The first paragraph to authenticate the fouter from the new custom supplier entry: the hint and the Info icon are left, the button is right, and there is a semantic split line above the two; Keeps the button disabled when no model is added. Seed 2 Seed a custom supplier with a single model, remove the last model from the real settings page and verify that the editor keeps the empty lines with Add Model Operation. Coding Plan The model is automatically synchronized by the login state, and the settings page cannot be manually deleted, zero-model Connections are determined to be covered by a single test by a searcher, and do not forge non-existent E2E Operation.

### Authentication Entry

| Numbering | Authentication Entry                                              | Statement of validity                                                          |
| --------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| P0-20-A   | Add drafter footer `border-t`, Info icons and alarm files         | Prove new hint to walk the real settings page                                  |
| P0-20-B   | The button is disabled when the button is left and empty          | Proof that layout is consistent with the existing verification status          |
| P0-20-C   | Custom suppliers can delete the last model by real delete buttons | Proof that empty state comes from a real editing link                          |
| P0-20-D   | Dashed empty hint with Add Model Also visible                     | Prove that the user still has a real access point to restore the configuration |

### Cut the branches.

- programvider requests, chats start and last by P0-02 Overwrite, this case does not repeat a request.
- PixCode/account provider, Start/Coding The value of the resolver branch is covered by the unit test; Coding Plan List is synchronized and read-only by the service, and the custom supplier's deletion error is not packaged to the menu.
- They, locale and mobile do not change the connection determination; Semantic token, bilingual script and responsive class is covered by cell tests.

### Actual Authentication

- ID: `desktop-e2e-20260819044246639-p7031-0eaf856fbfb1eeae`
- Formal path result: no settings manual-review All 3 cases passed when switching.
- Official: `packages/desktop/.e2e-artifacts/desktop-e2e-20260819044246639-p7031-0eaf856fbfb1eeae/summary.md`.
- Run ID:`desktop-e2e-20260819042607776-p64629-52e741b6f1da02f5`
- Result: 3 cases are all passed.
- Artifact:`packages/desktop/.e2e-artifacts/desktop-e2e-20260819042607776-p64629-52e741b6f1da02f5/summary.md`.
