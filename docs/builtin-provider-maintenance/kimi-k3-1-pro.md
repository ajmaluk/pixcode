# Kimi K3.1 Pro: entry points and configuration contract

Status: implemented / pending-key-validation

## Scope

Verified 2026-10-26. After merging the latest staging, on top of revision 35 of the original provider-extension branch, the following 8 members are added; production/test sync to revision 36, all enabled by default. All old members, enablement, order, endpoints, capabilities, and shared rules are kept; new members go at the head of each template's enabled group and do not switch existing sessions. Additions use only exact templateId/modelId overrides and do not widen the K3 family regex.

| Template         | New model IDs                          | Existing protocol |
| ---------------- | -------------------------------------- | ----------------- |
| moonshot-kimi    | kimi-k3.1-pro, kimi-k3.1-pro-highspeed | Messages          |
| kimi-code-cn     | k3.1-pro, k3.1-pro-highspeed           | Chat              |
| kimi-code-intl   | k3.1-pro, k3.1-pro-highspeed           | Chat              |
| openrouter       | moonshotai/kimi-k3.1-pro               | Messages          |
| opencode-go-chat | kimi-k3.1-pro                          | Chat              |

The ordinary API and Coding Plan use different model IDs and credentials. OpenRouter and Go have no independent Highspeed IDs, so the vendor catalog is not copied; the public catalogs of Zen, SiliconFlow, and the Bailian plan do not list it yet, so no guessed members are added. No new Provider templates, Adapters, authentication, or SDK changes are needed.

Later revision 37 only adjusts template block positions per the [provider display order](./configuration.md#vendor-display-order); this page's revision 36 model-addition contract and in-template member order are unchanged.

## Parameter and evidence boundaries

- The vendor and Kimi Code support low/high/max, force thinking, and offer no none/disabled. Ordinary API Messages reuses the existing output_config.effort mapping with output field max_tokens; Kimi Code Chat uses reasoning_effort and max_tokens. Messages responses remain the existing thinking/text/tool_use and signature contract.
- Kimi Code's official "omit effort" default is high; the ordinary API Chat official default is max. When PixCode actively selects a new model it picks the last item of the level list (the highest, max) per the existing contract and sends it explicitly; this is not the same as following the provider's omitted-parameter default. This round adds no default-level field, does not reorder levels, and does not modify selection logic.
- The OpenRouter catalog lists low/high/max/none with default max, but the vendor prohibits turning thinking off. The first batch explicitly provides the mutually consistent low/high/max and does not treat the catalog's none directly as a verified capability of that Messages path; disabling thinking awaits that entry point's explicit protocol/real-request evidence. The existing Messages effort mapping is used.
- The Go official catalog and interface table already list kimi-k3.1-pro, and the Chat path is reusable; the first batch follows the existing Go K3 max-level request contract, sending only reasoning_effort=max, and does not infer all aggregator levels from the vendor. Other levels await Go's independent evidence. The original template address continues in use; existing endpoints are not migrated.
- All eight windows are 1,048,576. Kimi Code's actual window and Highspeed permissions depend on the plan. OpenRouter's output limit uses this entry point catalog's 943,718; the rest keep a 131,072 request budget, a conservative configuration budget; the ordinary API Chat maximum 1,048,576 must not be copied to Messages, Coding Plan, or Go.
- All eight declare text/image/video input and tool calling; audio/PDF/native search are not declared; OpenRouter declares structured output per its catalog, and the other entry points do not infer it from Chat capabilities for now. A model supporting media does not mean the client added media upload features.
- Missing real Keys do not block additions and enablement; no claims are made about verified streaming, multi-round tools, permissions, quotas, or capacity boundaries.

## Official basis

- [Kimi ordinary API catalog](https://platform.kimi.com/docs/models): the two ordinary API IDs.
- [K3.1 Pro quickstart](https://platform.kimi.com/docs/guide/kimi-k3-1-pro-quickstart), [reasoning effort](https://platform.kimi.com/docs/guide/use-reasoning-effort), [Messages](https://platform.kimi.com/docs/api/messages): vendor parameters, responses, and request fields; the Messages page already has K3.1 Pro call examples.
- [Kimi Code models and plans](https://www.kimi.com/code/docs/en/kimi-code/models.html): two regions, two new models, permissions, windows, and levels; the official default updated from max in earlier material to high.
- [OpenRouter catalog](https://openrouter.ai/api/v1/models), [model page](https://openrouter.ai/moonshotai/kimi-k3.1-pro): exact ID, capacity, media, and optional parameters; the none-vs-vendor difference is kept pending verification.
- [Go catalog](https://opencode.ai/zen/go/v1/models), [Go official protocol table](https://opencode.ai/v2/docs/console/go/): the new model uses Chat; the [Zen catalog](https://opencode.ai/zen/v1/models) does not list it yet.

## Acceptance and retention boundaries

Both environments verify separately: exact members/enablement, final capabilities, the actual request patch for each optional level, no thinking-off level, old configuration semantics and order unchanged, personal overrides taking priority, and template rules not polluting same-name custom entry points. When maintaining the existing member-list tests, only these eight identities are explicitly added; the old frozen digest is kept, and the revision 35 configuration is frozen separately so that relaxed addition filtering cannot mask existing changes.

Real-Key verification must separately cover ordinary/plan and domestic/international permissions, streaming responses, at least two rounds of tool loops and thinking-history return, media, request budgets, and plan limits. Vendor documentation recommends creating a new session when switching to a new model; this round develops no session migration, automatic reselection, or online distribution.

## This round's verification status

After merging staging `90c8ee76c6`, 382 tests across 33 provider-configuration-related test files pass, including 20 new ones from this spec; typecheck, lint (191 existing warnings, 0 errors), the architecture gate, production/test configuration sync checks, and inventory/digest/this-directory link checks pass. New scenarios first confirmed failure on the old configuration, then verified passes on the new configuration.

Running affected unit tests from the task starting point `dd10b6e7bf` selected 1,922 test files, reporting 1,909 passed, 9 failed, 3 skipped, plus one worker out-of-memory error; the test report shows 21,117 passed, 7 failed, 48 skipped. Full root unit tests were neither run nor converted to. The failures are:

| Check                                                                  | Result and boundary                                                                                                                                                        |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `desktopE2EContainerScript.test.ts`                                    | Docker documentation table format inconsistent with the exact assertion; rerun still fails.                                                                                |
| `e2eRuntimePaths.test.ts`                                              | Six E2E sources contain prohibited system temp paths; rerun still fails.                                                                                                   |
| `r3RemoteSpecInventory.test.ts`                                        | The queue lacks the damaged-release case; rerun still fails.                                                                                                               |
| `reactStableReferences.test.ts`                                        | `SettingsScopeDevice.tsx` has an inline Context object; rerun still fails.                                                                                                 |
| `e2eDesktopBuildCache.test.ts`                                         | The dev-only variable `PIXCODE_REACT_SCAN` is hit by a whole-file scan; the check and variable list are uncoordinated; rerun still fails.                                  |
| `remoteFrontendOssPublish.test.ts`                                     | CI added a desktop-preview include; the test's exact list has not caught up; rerun still fails.                                                                            |
| `projectPrimaryRootUnresponsive.test.ts`                               | Fails in batch runs; passes when rerun alone.                                                                                                                              |
| `storagePreparationProtocol.test.ts`, `dev-cua-plugin-runtime.test.ts` | Missing CLI adapters/contracts build dependencies; when attempting a frozen CLI dependency install, the existing lockfile lacks `@withfig/autocomplete@2.692.3` and fails. |

The tests, sources, and input files corresponding to the above failures are all consistent with staging `90c8ee76c6` and were not modified this round; the lockfile was not changed and the scope was not expanded into unrelated functional fixes. Rerunning the above nine test files in an independent workspace on the latest pure staging `e06710b7bd`, six assertions still fail, two CLI dependencies still cannot load, and directory probing passes; the result is 186 passed, 6 failed, 2 file load failures. That evidence confirms the failures do not depend on this branch's provider changes, and the maintainer has fed this back to the relevant owners.

Clarified 2026-10-26: these baseline failures unrelated to this change do not block the configuration commit/MR. The failure facts are kept, and delivery continues per [verification scope and submission judgment](./validation.md); no claim is made that whole-repository checks are all green. The branch continues to merge `e06710b7bd`, and affected unit tests pushed use that integration baseline; real-Key verification still awaits manual cooperation.

Re-verification after merging the latest staging `e06710b7bd`: 382 tests across 33 provider-related files pass; typecheck, lint (191 warnings, 0 errors), database schema compatibility checks (8 items plus both databases' actual schemas), architecture tests (36 items), and the architecture gate pass. Production/test configuration sync and documentation inventory checks pass.
