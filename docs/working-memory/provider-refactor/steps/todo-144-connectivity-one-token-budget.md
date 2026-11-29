# Todo 144:connectiontest independently using the 1 Token output budget

state: Implementation and verification completed; 2026-09-15 matched Pro desktop E 2 E; directed single-point measurement and review. 2026-09-12 users have confirmed and authorized implementation.

2026-09-17: Air's OpenCode Go Luna test rejects the 1 Token, requiring at least 16; users have confirmed a unified adjustment of the connectiontest budget to 512, implementing the entry point see [Todo159](todo-159-connectivity-512-token-budget.md). The following is the original implementation with veriyhistory; 512 has been implemented in 2026-11-02 and is subject to modeloutputlimit, with real Air/OpenCode Go acceptance to follow.

## The ruling and the boundaries

- The connectiontest is not content generating and no longer replicates the `auxiliaryModelOptions()` 5,000 Token budget; the core `testModelConnectivity()` independent binding `maxOutputTokens: 1` still takes the first item of the model publicly orderly reasoning level.
- The fixed system `You are PixCode connectivity probe.` and user `hi` remained the same, without changing the prompts, character, model configuration or user save selection.
- The company is currently in the process of buying the full official Model stream. Normal finish (including reaching outputlimit length) is success, allowing no validity, only reasoning; only starting to respond but missing finish, error event, authentication/parameter rejection, timeout etc. still failure. The government has not been able to recover from the budget, and it has not been able to recover from the budget.
- The budget for other support calls, such as Git, headings, etc., remains the same. There is no new configuration, protocol, persistence or migration, no Provider specification.
- Some upstream may reject 1 Token or have a thinking budget constraint, according to the official error boundary report; does not claim to support all providers, nor does it commit to reducing queue/first response time.
- The empty response retry along the official Adapter: unjustified, unreasonable and useless non-stop end may be retry once, the budget is always 1; the general retrypolicy is not amended in this section. The single non-correct success scenario of E 2 E clearly returns completion_tokens = 1, as distinguished from zero-use blank response.

```text
Settings page click -> Both Service/target Worker -> Core create this time Model
  -> The lowest level + 1 Token -> Authentication is the original/Signed/Adapter -> Consumption flow
                                                     |- It's normal. finish -> Success: allowed to be undocumented
                                                     `- The error/No, not at all. finish -> failure
```

The only policy is the Core connectiontestentry point; desktop local, remote worker and mobile shared-host replicate the call chain, without changing the continuous/replayable, owner, workspace identity or the executing Model.

## Acceptance

- Core: Verify the 1 Token fixed after red and green, minimum reasoning level, no stop/length success, flow exception/ lack of finish failure, no change in prompt; keep Git-assisted budget assert.
- Adapter: The final output budget field for all three types of protocols is 1, with both fixed pronouns/identity assert retained.
- E 2 E: extended pending `provider-connectivity-prompt.test.ts`; real model line click, loopback returns unspoken length, UI displaysuccess; 400 still displayfailure; final wire budget is 1, Personal/sessionselection remains unchanged. Just isolate the test, not change the Air data or make an actual account request.
- The batch runs the relevant test, typecheck, lint, architecture check, review and submit; untested upstream compatibility is a true record.

## Implementation and review records

- The branch `connectivity-one-token`. The output is only modified to the Core connectiontestentry point, named the constant 1, with the minimum level maintained; the `auxiliaryModelOptions()`,Prompt,flow end/wrong logic,configuration or protocol is not modified.
- TDD: The old implementation of the budget assert 3 project fails, and the modified Core + Adapter 26 / 26 is approved. Added no stop/length success and Git is still a regression assert for 5,000; the original stream is dropped, error event, and no finish failure assertcontinue is passed.
- Three final fieldverify categories: Anthropic `max_tokens=1`, Chat `max_completion_tokens=1`, and Responsions `max_output_tokens=1`; do not use the SDK parameter name as a common field for all protocols. syncupdate reasoning-fallback E 2 E's old 5,000 asserting
- `pnpm typecheck`, Core typecheck, Desktop `typecheck:e2e`, Formatcheck, `git diff --check` Passed; root lint 0 errors / 42 with warnings; architecture 0 violations;
- The desktop E 2 E uses a new build, the first `desktop-e2e-20260912-175609-167` exit during the create WebDriver session, and the test has not yet been executed. enable local compatible boot and log diagnosis of X 11 /disable GPU is still failure; the isolated directory directly starts the same Electron recover SIGTRAP (exit code 133) has not yet been attributed, nor is it a functional failure, nor is it called E 2 E passed. After Pro SSH certification, the command failed to output 1 and failed to run.
- According to the warehouse interface E 2 E, the request for the post-submitted file is not submitted; pending case is closed after the updated desktop environment runs. No Air configuration modified, no detection was initiated on the real account; the compatibility of the 1 Token with the real provider has not been verified.

## 2026-09-15 Subsidized

- The above desktop environment block has been removed: Pro isolated warehouse rebuild Electron and CLI, two pending specs combined through 2 / 2), run: `desktop-e2e-20260915073727784-p67110-e4267aabc5aa16a0`. The product is in the Pro `/Users/dev/Desktop/projects/Z.AI/todo151-pro.hGJ5yI/repo/packages/desktop/.e2e-artifacts/` corresponding run directory.
- C 91 - 04 verify the actual model line click, unverified and used for length success of 1, 400 failure, fixed Prompt and wire budget, configuration/selection unchanged. Todo 95 verify UI After adding only high level, the official request uses high and the budget is 1.
- First round failures are all located: unnecessary fixture touch discovery with empty response retry; the old Todo 95 case still relies on smart switches/levels in the base area, and unknown models with disabled old default only. Only fix the fixture and real UI operations, without modifying the general retry, product layout or model faultrule.
- Core + Adapter 26 / 26 ✓ Service + UI target routing by 8 / 8 Passed by; root typecheck✓ Core typecheck✓ Desktop typecheck:e 2 e Passed by; lint 0 errors / 42 Both warnings, architecture 0 violations, format and diff check passed by ✓
- Review: Product changes remained the only core detection budget binding; support budgets such as Git remained the same; Prompt, authentication, signature, flow errorsemantics, configuration and persistence remained the same. Mobile/remote untested; the real upstream limitation on the 1 Token untested, not claiming that all providers are compatible.
