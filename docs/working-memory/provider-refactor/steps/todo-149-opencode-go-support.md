# Todo 149: OpenCode Go preset with request configurations support

state: Code completed with offlineverify, for the native interface/online Go test (2026-09-14); unreleased or modified user configuration.

## Target and known issues

OpenCode Go is supported by the existing Provider configuration system, while covering presetcreate and manually filling in the Go addresses of the Provider. Not new Access type, configuration Schema, dedicated Runtime or database migration.

2026-09-14 Air example: `new-provider / glm-5.3` correctly uses `https://opencode.ai/zen/go/v1`, Chat Completions in the connectiontest, but returns HTTP 400, explicitly rejecting `enable_thinking`, `reasoning`. At the time, the cache revision 25 did not have a corresponding GLM Chat/Go site mapping, which resulted in the generated general mapping of `thinking`, `enable_thinking`, `reasoning_effort`, `reasoning` simultaneously. The request ID: `2546e69c-330c-4653-9b70-c57088425cf7`. This evidence only proves that two fields are rejected, and does not prove that the other parameters after deleting are necessarily compatible with the response to the tool call.

## Implementation of the requirements

### 1. Three preset templates

In the other subgroups of Zen-added providers, Zen uses existing OpenCode deep shallow theme icons and create processes:

| Template ID             | Name                    | API types                 | The main series in the official access table |
| ----------------------- | ----------------------- | ------------------------- | -------------------------------------------- |
| `opencode-go-chat`      | OpenCode Go (Chat)      | `openai-chat-completions` | GLM, Kimi, DeepSeek, MiMo, LongCat, Hy       |
| `opencode-go-messages`  | OpenCode Go (Anthropic) | `anthropic-messages`      | MiniMax, Qwen                                |
| `opencode-go-responses` | OpenCode Go (Responses) | `openai-responses`        | GPT, Grok, Muse                              |

- Common Base URL: `https://opencode.ai/zen/go/v1`; Access using `api-key`.
- The API Key is available only at one entry point: `https://opencode.ai/auth`.
- Retain the original Model ID on the service end, without adding client namespace prefixes such as `opencode-go/`.
- The model does not copy Zen's full-size list, and especially does not include Go's MiniMax in the Chat template.
- It does not change existing Zen templates, IDs, keys, personal configurations and history selection of the provider that has been created.

### 2. Unified configuration matching, covering self-build providers

```text
Go Create templates ─────┐
                ├─> Address + API Type of the + Model ID of Built-in rule
Handwritten Go URL ─┘                    |
                                     v
                          Existing personal coverage / Manual mode
                                     |
                                     v
                          Registry -> Model -> request
```

- Go variations are placed in `providerSiteRules`, according to Go's complete Base URL, API type and model range declaration; standardized along existing URLs, cover end-slip, and do not mistakenly match Zen, similar domain names or other paths.
- When the same Provider API is covered by a model, templatecreate and manualcreate should solve for the same execution parameters. Template exclusive rule only assumes the fact that the template is disabled by default, and does not contain protocol-compatible repairs.
- There is a precise public model/API rule directly replicated; Go variations are covered by site rules. Repair must replace the error's reasoning map expression, and cannot simply add a field to the original error map.
- Manual mode after user-person mapping and close intelligent configuration continues to adhere to current priorities; uncovering old coverage. The new configuration can therefore restore the successor to the recommended self-configuration provider, without committing to covering user-fixed error manual configuration.
- Runtime consumes only the analytics result; does not guess the protocol by the Provider name, and does not automatically switch the protocol, model or Zen address after request failure.
- In connectionontest, the exclusion of fields, formal chats and other model consumption entry points must be done using the same configuration rule.

### 3. Modeldirectory and verification of parameters

- Prioritize the GLM-5.3 that has been restored and cover the GLM-5.3-Flash; verify the accurate field-repeated mapping received by Go.
- The model series of buttons × API type of buttons verify the context, maximum output, inputcapability, tool calling, reasoning level and parameter mapping. The Messages parameters of MiniMax/Qwen cannot be directly assumed to be completely consistent with Claude or OpenRouter.
- The model members cross-verify the official Go endpoints and directories when implemented; publicly `/models` only gives the base field, such as ID, and cannot derive capability, account rights or request successfully. Only the models that appear in the directory, protocol/capability cannot be confirmed are temporarily added.
- Initial recommendations for defaultenable have been verified for the main power model; history; experimental model defaultclose; The implementation of the record is based on specific lists and criteria. Muse Contributor, which deals with training data and geographic terms, recommends defaultclose first, not as a default recommended model.
- The Capability of the site, such as the search, image/video bridge, of the WISC Coding Plan, is not transferred to Go.
- The wheel is not re-designed for general logic mapping and is not extended to `none/disabled` standard unification.

### 4. Request head and configuration delivered

- Replicate the public `User-Agent: PixCode/<version>`, version head and native session head; verify actual requests, not disguise other clients. It has been officially stated that Go recognizes PixCode as a native session, and that `x-opencode-session` is not a necessary new item for this round.
- The standard API Key authentication, which does not enter the SIG spectrum, does not add an OAuth/planaccount/quotaquery system.
- Only edit produces Built-in, testconfiguration is generated through `pnpm provider:config:sync-test` sync; Go URLs are the same for both environments. Verify the final configuration with template and site rule according to the existing ruleupdate revision.
- Do not automatically release emoteconfiguration or modify Air user configuration; real-time repairs and tests use explicit authorization of configuration and isolation scenarios.

## The impact of the border

| entry point                                   | Sharing Change                                                        | Keeping the state and submit boundaries intact                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Adding Provider, Modelsettings                | Template list, model configuration recommended                        | Pagedraft through Settings Service save Personal; unobstructed unedited recommendations field                   |
| connectiontest                                | Registry Resolves and Formal Adapter Request Parameters               | Both the prompts, budgets, and the flow of judgments; no modification of the session model selection            |
| It's a great way to get a feel for the world. | Registry Candidates and Model request configuration                   | The default, inheritance, validation, submit and persistence of each entry point are independent of each other. |
| Remote workspace and mobile phones            | The same execution rule as the one with both configurations delivered | No newsync links; continuous desktop replayable with mobile phone boundaries unchanged                          |

Check: Built-in, rule parsing priorities, Settings create and connectiontest, formal request body and request head. Regression concerns: shared model candidates, support calls, Zen and other providers not misjudging, production/test configuration consistency. No changes needed: Provider/Model Schema, persistence format, account identity, session restore, Model in execution, freeze semantics.

Read only the starting points for the impact verification: `ProviderTemplatePicker`, `ProviderSettingsFacade`, `ModelConfigRules.resolve`, `providerSettingsConnectivity`, `AiSdkModelExecution.captureModelSnapshot`, `testModelConnectivity`. The codegraph tool is not available and does not perform a deep 2 call scan; the above is not the same as full test coverage for source and current logs. Chart drift candidate: Part of the Provider is shut down, template grouping is not consistent with current code/recent rulings, and this task is not expanded accordingly. Recommended map addition: Add Go names and site configuration evidence under existing Provider Templates/Registry capability, not newstate owner.

## Execution and Acceptance

First update the configuration specification and test scenario, then complete the test, implement it; verify the protocol/model series, and finally review it. The fact that one model does not block other models is not confirmed, and local connections success is not written into the entire model function.

- [x] Three templates, single key links, icons and accurate member lists complete; recorddefault enabled and capability source.
- [x] Configurationtest: template/manual createresult is consistent, URL specification and negative matching correct, personal coverage/manual mode is maintained.
- [x] The official SDK request assert: the actual URL/API, reasoning mapping, output budget, authentication, version/session header is correct; GLM is no longer sent by the rejection field. Each map covers a public level, not just the minimum.
- [ ] UI E 2 E covers template create, fill in Key, modelist/selection and connection feedback; replicate existing layout and check themes, narrow screen.
- [ ] The test replicates the Air GLM-5.3 self-build provider problem, and then uses three protocols with different logic mapping options to represent modelverifyconnection, chat and tool calls; recordversion, Builtin revision, result and request ID, not record Key.
- [ ] Directly cover the call of the auxiliary model without changing the system pronouns; clearly mark untested/blocked if the service end is limited or without permission.
- [x] Concentrate on performing the relevant single-checks, typecheck, lint, configurationsynccheck and configuration product build; review the cross-end/remote configuration consumption boundaries.
- [x] Code double-directional review: Go rule is entered; Zen, other domain names, user coverage and existing Provider architecture are not returned. The online behavior still needs to be proven.

## The verification of the project and the border stop

Techniques to be verified: the Go series of native maps, capability values, output budget limits, and a specific list of initial defaultenables. This does not prevent GLM from replenishing the known problem with the template base; unknown models do not guess configuration. If the new SDK needs to be adapted, to expand the general map changes or to change user semantics, specify the specific evidence with the new scope, and make an alternative decision.

### This time, the verdict is being implemented.

- `opencode-go` elements are cross-confirmed with models.dev by Go's official endpoint table; the 25 model; the LongCat-2.0 request switch has not been confirmed; and the Muse Contributor does not include additional data terms, which are not pre-set. The old names of the protocols not listed in the directory are not included.
- Chat:GLM-5.3 /Flash/5.2 ∆DeepSeek V 4 series ∆Kimi K 3 ∆Hy uses the Go declaration to use the effort value range with separate `reasoning_effort`; no generic four-set mixed parameters are sent. GLM-5.1, Kimi K 2.6 /K 2.7 Code, MiMo uses a service-side thought pattern (single enabled, empty parameter mapping) without pretending to provide an unconfirmed closeoption.
- Messages: MiniMax M 3 uses adaptive/disabled; M 2.7 / M 2.5 is a thought mode, not injected with Claude effort. Qwen replicates model/API mapping already enabled/disabled, 3.8 also carries output_config.effort, without adding Claude's required but Qwen's optional fixed thinking budget.
- The first is the GPT 5.6 Luna, the Grok 4.6 using reasoning.effort. The Go variation in capacity/modus/level is all set to site rule; undeclared Schema output is not triggered by model name inference.
- The defaultenablecurrent main power: GLM- 5.3 /Flash,Kimi K 3 /K 2.7 Code,DeepSeek V 4.1 Flash/V 4 Pro,MiMo V 2.5 /Pro,MiniMax M 3, Qwen 3.8 Max/FlashGPT ZXIIQQQXZ Luna,Grok 4.6 The rest of the old models are manually enabled with experiment/preview defaultclose. 5.6
- UI E 2 E Accept the scene G 149 - 01: real add menu display three Go templates; each create veriy protocol, address, model member with the only Key entry point, and read back after false Key save. Network protocols and responses are covered by SDK offline tests, not E 2 E with false Key access Go. The connection button interaction continues to be covered by the C 91 - 04, without repeatedly changing its unsubmittest.
- The following is the list of the most commonly used names for the name of the country: Public configuration is not the same as online full model testing, respectively record. [The model is based on the model model.dev model metadata](https://models.dev/api.json) [Compatible Messages Parameters of the original](https://www.alibabacloud.com/help/en/model-studio/anthropic-api-messages)

## The following is a list of the most common types of fraud: 2026-09-14

- Built-in revision 27: Chat 15 ✓ Messages 8 ✓ Responsions 2, all of which are 25 models; 13 is default enabled, and 12 is defaulted on an old model/experimental model. enable members to sync production/test with existing generated scripts before the members line up to stop using them.
- The product is modified in Built-in configuration only. Go compatibility is determined by the existing Resolver of the URL + API + model, with personal coverage still in effect; no new Runtime, Schema, account logic, automatic retry or protocol switching.
- The Header review discoverycurrent baseline has provided Go's `x-opencode-session` via `3b67992023`; this time, the field is preserved and tested to be consistent with the native `x-session-id`, without deleting either capability or repeating the new Header path. The first version is the U.A.A.A. Key and the second version is the U.S.A.A. Key.
- The first red-back green: configuration case initial 13 failure, formal SDK case initial 8 failure; respectively, capturing missing templates, four-group error parameters, error open-value domains, Go capacity differences with MiniMax mixed in with Claude effort.
- 5 individual file ** 56 / 56 ** Passed by; Adapter Go/new model/public Header 3 individual file ** 81 / 81 ** Passed by; configurationbuild and sync script ** 20 / 20 ** Passed by The total 157 items (not repeated cumulative follow-up overrun) Go new 30, SDK parameters are publicly listed at level with the 1 / 4096 Token budget and cover the three protocols for intent/tool decoding. The response is offline synthesis data, not Go's online success.
- `pnpm typecheck` DATAPTER `tsc --noEmit` DATAPTER `pnpm --filter @pixcode/desktop typecheck:e2e` is passed; root `pnpm lint` 0 error/ 42 has already been warned; newfile format check is passed. The new violation of the 0 baseline/ 0 is not allowed.
- The production/test configuration is actually through `stageBuiltinProviderConfig`, respectively, with the revision 27/3 template/25 model, and the product `/tmp/opencode-go-build-kYChiD/pixcode-builtin.json` (last time for test). Environmentselection and actual tsup are embedded in the above 20 buildtest; no desktop installation package is overwritten.
- Semantics differential review: remove the three templates of Go this time, the 25 bar site rule and the 25 bar template member defaulttrule, and after restoring revision, the entire configuration is equal to HEAD depth. There are no Zen modifications, no ordinary API or a universal hybrid base.
- G 149 - 01 has been written `packages/desktop/test/e2e/settings/manual-review/pending/provider-opencode-go.test.ts`, by type check E 2. Current Linux has no DISPLAY, xvfb or Docker, no native Electron case; deep-short theme/narrow screen, Air real-machine connection/chat/tool calls and auxiliary calls are all untested, remote deployed or cover Air configuration.
- This time, the workspace does not include Todo 144, unsubmitted modification, unpushed, unrelease online Built-in; Air will not automatically receive new rules due to local submissions.

## The 2026-09-14 is a research and implementation review.

2026-09-15 pushed the access restrictions added: history Todo 95 Map value test only validation baseline, not to use Go as the new site Map as the new baseline item. Only the exact site matches the rule separation range for Go; its full model members, open level and request parameters continue to be verified by `opencode-go.test.ts` and `opencode-go-wire.test.ts`, without updating the baseline snapshot or changing the product configuration.

- [Go, protocol, client compatible with privacy](https://opencode.ai/docs/go/)
- [Go to the public modeldirectory](https://opencode.ai/zen/go/v1/models)
- Current specification: `docs/working-memory/provider-refactor/design/registry/settings.md`, `docs/working-memory/provider-refactor/design/registry/request-compatibility-and-access-protocols.md`.
