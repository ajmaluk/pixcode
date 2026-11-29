# Todo 159: Connectiontestoutput budget is uniquely adjusted to 512 Token

State: The local warehouseverify has been implemented and completed. 2026-11-02 users once again confirm unification as 512 and create MR. This round modifies the warehouse code, not the Air version or personal configuration.

## Problems and evidence

The PixCode 3.12 on MacBook Air. 2 fails when the `gpt-5.6-luna` on the Settings page test OpenCode Go(Responses). 2026-09-17 18:00:03, 18: 00: Both requests from 06 (Asia/Shanghai) returned HTTP to 400; the request contained `reasoning.effort: "none"` and `max_output_tokens: 1`.

- The original key, address, prompt and request parameters are returned using Air, and the server end error is `[integer_below_min_value] Invalid 'max_output_tokens': integer below minimum value. Expected a value >= 16, but got 1 instead.`.
- The control request only changes `max_output_tokens` to `16`, returning HTTP 200, normal text with `response.completed`. The evidence shows that the current connection failure was triggered by the output budget threshold; 512 has not been detected and cannot be considered as a 512 acceptance by 16.
- The original failure record is in Air's `~/.pixcode/cli/log/pixcode-2026-09-17.jsonl` and `~/.pixcode/cli/rollout/model-io-sess_8c93aadb-89ce-4f3e-bee9-8aaa0de12488.jsonl`. The document does not save Key.
- Before the change, [Core connectiontestentry point](../../../../apps/pixcode-cli/packages/core/src/runtime/methods/workspace-generate-text.ts) fixed the `CONNECTIVITY_PROBE_MAX_OUTPUT_TOKENS` to `1`; [error is unified](../../../../apps/pixcode-cli/packages/adapters/src/model/failure-classifier.ts) made the 400 display a common `Provider rejected the model request.`. Error text optimization is not included in this item.

## Confirmed target and boundary

1. The independent output budget unification of Core `testModelConnectivity()` was changed from `1` to `512`, which is restricted to the modeloutputlimit, and is applicable to all providers' connectiontest, without adding Luna/OpenCode specifications, and without increasing the budget dynamically in failure. `min(512, maxOutputTokens.max)`
2. The model is still open to the level first; the text of system `You are PixCode connectivity probe.`, user `hi`, the roles and order of the system remain consistent, not mixed with history or tool.
3. Keep the formal flow and the error handling: normal finish (including length) is successful, no validity is allowed; error, lack of finish, timeout, authentication and parameter rejection still failure. Retry using the existing empty response retry, retry using the same model limited budget.
4. The only thing that changed was the connection test budget. The configuration and selection of user saving remain unchanged; there is no new configuration, protocol, persistence or migration.
5. The budget policy is still solely held by the Core connectiontestentry point, with desktop, remote worker and mobile shared-host replicating existing links, retaining workspaceIdentity, owner and continuous/replayable boundaries.

This item replaces the [Todo144](todo-144-connectivity-one-token-budget.md)'s fixed 1 Token token test; the remaining contracts and historyverifyrecord are reserved. 512 is the target value that was determined and does not represent that all upstream compatibility has been verified.

## Implementation and Acceptance

- [x] The connection test budget in [Settings connectiontest specification](../design/registry/settings.md), [The table connectiontestcase is illustrated](../../../testing/desktop-local-model-provider-p0-e2e-cases.md) was described as 512. [OpenRouter request agreement](../../../openrouter-reasoning-request-contract.md)'s 1 Token is an independent Adapter compatible assert, retaining the original value.
- [x] First update [Core test](../../../../apps/pixcode-cli/packages/core/tests/workspace-generate-text-streaming.test.ts), prove that the old implementation does not meet 512, and then modify the production constant. Continueverify minimum logical level, fixed Prompt, no official stop/length success, flowexception/lacking finish failure, and Git support budget is still 5,000.
- [x] update [Adapter wire test](../../../../apps/pixcode-cli/packages/adapters/tests/connectivity-probe-wire.test.ts): The actual sequencing of the Anthropic `max_tokens`, Chat `max_completion_tokens`, Reponses `max_output_tokens` is 512; the protocol mapping, Prompt and identity assert are retained.
- [x] The [connectiontest E 2 E](../../../../packages/desktop/test/e2e/settings/providers/provider-connectivity-prompt.test.ts) and [Reasoning fallback E2E](../../../../packages/desktop/test/e2e/settings/providers/provider-reasoning-fallback.test.ts) are updated. The real model line clickverify small capacity model budget for 256, the normal model for 512, normal finish success, 400 still failure, Personal/session selection unchanged. The three protocols use the Adapter wire test to cover desktop interactions represented by Chat; this round does not extend the UI path.
- True Air/OpenCode Go acceptance is not part of this warehouse test round; no App acceptance of 16 is replaced by history 512 Token control.
- [x] Perform the relevant test, typecheck, lint, architecture check and affected E 2 E by root and CLI sub-rule; specify the record unverify when covering the affected desktop/mobile path, remote or mobile environment blockage. Verify the need to verify the diff and submit after self-checking.

## The first edition veriy ((2026-11-02, before the review and correction)

- Core test was changed to 512: the old implementation of 2 budget assertfailure, 14 was passed; the constant modification of the Core 16 and the Adapter wire 6 were all passed. The minimum logical level, fixed Prompt, no formal endings, error flow, and support request budget are still 5,000.
- This round is only adjusting the connectiontestpolicy, not interpreting this as having been proven to fix all connection timeout. Real Air, mobile phones and remote environment are not re-located, and the three protocols are actually sequentialised by local Adapter testverify.
- Linux desktop E 2 E 2 / 2 Passed, the product `packages/desktop/.e2e-artifacts/desktop-e2e-20261102-073003-102`: the budget of the real model line click is 512, with no literal length success, 400 failure, configuration and selection remain unchanged; the connectiontest after the unknown model save is also 512. The first round was passed after the existing version was specified and the main version was specified.
- Root with CLI typecheck, desktop typecheck: e 2 e Root with CLI lint, architecture check, modified file format check passed; Root lint 218 bar, CLI lint 71 bar has been warned, no error. The following are the engineering testselection 0 items, CLI-oriented tests and desktop E 2 E:

## Review and correction: Respect for the modeloutputlimit

Fixed binding 512 will make the limit smaller than the valid model of 512 in real Model.bind range validation failure, and has not yet sent a network request. Budget takes the target value and the smaller value of the modellimit before Core binding; no modification to modelcapability or save configuration. Core regression covers limit 1, 256, 512, 1024; C 91 - 04 uses the real Model verifyrequest of limit 256 to reach the local service, and Todo 95 continueverify the normal model using 512.

verify: Two Core assertfailure of 1, 256, which modified the previous limit `packages/desktop/.e2e-artifacts/desktop-e2e-20261102-080152-340`, were passed by 17; the corrected Core 19 and Adapter wire 6 were passed by 2. The Linux desktop has two official E 2 E 2 / 256, with the small capacitymodel real request budget being 512, while the standard model is still 400; success, 2 failure and configuration isolation assert are passed. Root and CLI type/lint, desktop E 0 E type, architecture, format, document check passed; affected engineering testselection item. The real Air, mobile phones and remote sensors are not reinstalled.
