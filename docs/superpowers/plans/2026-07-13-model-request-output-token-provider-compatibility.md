# Model request output budget is compatible with provider implementation plan

> Status: The product boundary has been confirmed and can be executed according to this article. This article only deals with the model output budget and standard request fields, and does not change the completion status, error status or retry semantics of the model return results.

**Goal:** Unify model output budget calculation and verified provider compatibility logic, while maintaining PixCode's current default request limit of 64,000: `limit.output` in user provider config represents the model capability limit and takes precedence over catalog; normal model requests are tailored according to independent global request limit, and send their respective standard fields to OpenAI Compatible, OpenAI Responses and Anthropic through AI SDK; request limit is omitted for verified combinations, and in Snowflake Cortex finally requests boundary override field names.

**Architecture:** The `modelProviderService` on the App side is responsible for ensuring that user configuration takes priority and the catalog only fills in the missing; the core uses the internal `maxOutputTokensSource` to distinguish the normal model capacity budget and the internally derived budget of Compact; the adapter centrally calculates the effective output budget of normal requests and applies small-scale provider compatibility rules before AI SDK serialization; the AI ​​SDK is responsible for mapping the reserved general `maxOutputTokens` to the final fields of different protocols.

**Tech Stack:** TypeScript, Vitest, Vercel AI SDK, pnpm, turbo.

## Background and current issues

The current implementation has two problems at the same time:

1. Both core and adapter will pre-truncate the model output capacity to 64,000; OpenAI Compatible's `runtime-default` will be omitted in the adapter, so the custom gateway may fall back to the supplier's small default value.
2. When the App reads `~/.pixcode/v2/config.json`, the `maxOutputTokens` of the catalog can overwrite the `model.limit.output` already configured by the user, which is contrary to the confirmed configuration priority.

The request budget logic is:

```ts
effectiveMaxOutputTokens = Math.min(
  model.limit.output ?? globalOutputTokenMax,
  globalOutputTokenMax,
);
```

To reduce behavioral changes, PixCode continues to use the existing 64K as the default and provides independent environment variable overrides.

## Confirmed boundary

### Included in this fix

- User provider config's `model.limit.output` takes precedence; catalog/models.dev only fills in missing capability facts.
- Added independent global request upper limit `PIXCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX`, which only accepts positive integers and defaults to 64,000 when not configured or illegal.
- The effective budget for a normal request is `min(modelLimit ?? globalCap, globalCap)`.
- Both the main round and Target Completion Verification are normal model requests and use the same budget strategy.
- OpenAI Compatible, OpenAI Responses, and Anthropic all enter the AI ​​SDK through the universal `maxOutputTokens` and verify the final request body field.
- OpenAI Compatible sends `max_tokens` by default; only for GPT models whose provider id contains `github-copilot`, it is omitted at the adapter request parameter boundary.
- When the provider id is exactly `openai`, `maxOutputTokens` is omitted before AI SDK serialization; other custom providers using the Responses protocol keep sending the standard `max_output_tokens`.
- `snowflake-cortex` renames `max_tokens` to `max_completion_tokens` at the boundary of the final JSON request body; the body is not rewritten when the field does not exist.
- Anthropic fixed thinking continues to use the existing conversion of "first deducting the thinking budget from the visible output budget, and then forming the protocol request by the SDK". This is a protocol adaptation difference retained by PixCode.

### Not included in this fix

- Does not change empty text, `finishReason=length`, completion state, error state, queue or auto-retry behavior.
- Do not modify Compact's window, 20K summary budget, thinking configuration or current sending strategy; `runtime-default` continues to use independent fixed 64K protection and is not affected by the universal global cap.
- Do not modify the merge, expand or overwrite rules for `extra_body`.
- Do not add or replace hard-coded capability facts for specific models such as GLM, DeepSeek, etc.
- No runtime detection, failure retry, or automatic learning of compatibility rules for unknown providers.
- No settings page or other UI configuration entry will be added.
- Does not modify desktop continuous, mobile replayable, remote workspace or app-agent external protocols.

## Behavior Contract

### Configure priority

```text
model.limit.output of user provider config
  > Ability values ​​already exist in catalog/models.dev
  > Unknown model
```

The catalog only fills in missing values ​​and does not overwrite values ​​that have been explicitly configured by the user; the existing completion and persistence process of missing metadata remains unchanged.

### Request a budget

```ts
const globalCap = positiveInteger(adapterEnv.PIXCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX) ?? 64_000;
const modelLimit = positiveInteger(model.maxOutputTokens);
const effectiveMaxOutputTokens = Math.min(modelLimit ?? globalCap, globalCap);
```

| Model `limit.output` | Global upper limit | Normal request budget |
| -------------------: | -----------------: | --------------------: |
|               32,768 |             64,000 |                32,768 |
|              131,072 |             64,000 |                64,000 |
|              131,072 |            131,072 |               131,072 |
|       Not configured |             64,000 |                64,000 |

### Final agreement fields

| Provider kind        | Final request fields    | Normal request default behavior                          |
| -------------------- | ----------------------- | -------------------------------------------------------- |
| `openai-compatible`  | `max_tokens`            | Sent by default; an authenticated combination is omitted |
| `openai` (Responses) | `max_output_tokens`     | Omitted when provider id is `openai`                     |
| `anthropic`          | `max_tokens`            | Send explicitly; retain fixed thinking scaling           |
| `snowflake-cortex`   | `max_completion_tokens` | Exactly renamed from final `max_tokens`                  |

`gateway` / `custom` are no longer uniformly omitted depending on provider kind; they accept the AI ​​SDK's general `maxOutputTokens`, and the specific protocol projection is still the responsibility of the respective provider implementation.

Compatibility rules only use the verified combination of provider id and model id and do not change the default sending behavior of other providers.
Field omission is done before AI SDK serialization; Snowflake Cortex field renaming is done at the final JSON request body boundary.

---

### Task 1: First update the output budget and provider config spec

**Files:**

- Modify: `docs/model-request-output-tokens.md`
- Modify: `docs/model-provider-config-overrides.md`
- Modify: `docs/model-provider-json-schema.md`

- [x] Indicate the default 64K, environment variable override, `min(modelLimit ?? globalCap, globalCap)` formula, three standard protocol fields and Anthropic thinking differences in `model-request-output-tokens.md`.
- [x] In `model-provider-config-overrides.md`, delete the old rule that catalog overrides user `maxOutputTokens`, and change it to catalog only filling in the missing rules.
- [x] Fix old description of "`maxOutputTokens` does not automatically enter OpenAI Compatible requests" in `model-provider-json-schema.md`; do not adjust other provider options design.
- [x] Check that there are no conflicting statements such as "known models are passed directly and are not subject to global cap", "Responses continue to be omitted" or "catalog overrides user values" between the three documents.

### Task 2: Fix the priority of App provider config

**Files:**

- Modify: `packages/services/src/model-provider/modelProviderServiceStorage.ts`
- Test: `packages/services/test/modelProviderService.test.ts`

- [x] First modify the existing config to read the test: the `limit.output` configured by the user must remain unchanged in the service return value and persistence file.
- [x] Added missing value use case: when the user model is not configured with `limit.output`, the catalog can still supplement `maxOutputTokens`.
- [x] Run target test and confirm modification before failure:

```bash
pnpm exec vitest run packages/services/test/modelProviderService.test.ts
```

- [x] Remove `maxOutputTokens` catalog override whitelist from `readPixCodeConfigProviders`; remove types, constants and conditional branches that only serve this override behavior, making `applyCatalogModelMetadata` revert to fill-only for this field.
- [x] Keep the old `model-providers.json` migration path and other metadata filling logic unchanged.
- [x] Rerun the target service test and confirm that it passes.

### Task 3: Implement budget formula and request source boundary

**Files:**

- Modify: `apps/pixcode-cli/packages/contracts/src/model/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-model-step.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/model.ts`
- Delete: `apps/pixcode-cli/packages/core/src/runtime/methods/model-output-tokens.ts`
- Add: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-output-tokens.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/target-completion-verification.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/model-request-output-tokens.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/runner-options.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-model-anomaly.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-tool-loop.test.ts`

- [x] First add a budget truth table test for the adapter, and generate/stream share the same set of expectations:
  - model 32,768 + default global 64,000 → 32,768;
  - model 131,072 + default global 64,000 → 64,000;
  - model 131,072 + environment variables 131,072 → 131,072;
  - Model not configured + default global 64,000 → 64,000;
  - When the environment variable is `0`, negative, non-numeric or non-integer → fallback to 64,000.
- [x] Extend the internal source type to `"runtime-default" | "model-capability"` to synchronize TypeScript types and JSON schema; this field still only belongs to the core→adapter internal model request and does not modify the external PixCode Protocol.
- [x] Main round settings `maxOutputTokensSource: "model-capability"`.
- [x] Target Completion Verification instead passes the original model capability value and sets `maxOutputTokensSource: "model-capability"`, and no longer pre-truncates to 64K in core.
- [x] `model.ts` no longer calls core's fixed 64K precap for `model-capability`, allowing the adapter to calculate it uniformly; other unmarked calls remain as they are.
- [x] Narrow the original fixed cap to the Compact-specific 64K protection in `compact-output-tokens.ts`; this constant is no longer reused for ordinary requests.
- [x] Centrally parse `PIXCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX` in the adapter and calculate the normal request budget according to the behavioral contract; do not omit the normal budget of `openai`, `openai-compatible`, `gateway` or `custom` based on `providerKind`.
- [x] Anthropic continues existing fixed thinking budget deductions after effective budget calculation is complete; existing 64K behavior unchanged in default environment.
- [x] `compact-active.ts` only calls the Compact-specific clipping function instead, and uses the compact test to confirm that the summary budget is still 20,000 and the source is still `runtime-default`.
- [x] Use core testing to confirm that the source of both the main round and Target Completion Verification is `model-capability`, and confirm that the existing model exception handling assertions have not changed.

Target test:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- runner-options
pnpm --dir apps/pixcode-cli --filter @pixcode/core test -- runtime-model-anomaly runtime-tool-loop runtime-compact
```

### Task 4: Verify the final request body of the three protocols

**Files:**

- Add: `apps/pixcode-cli/packages/adapters/tests/model-output-tokens-wire.test.ts`
- Modify only if reusable setup is needed: existing adapter test helpers

- [x] Use local fake fetch to capture the AI ​​SDK final JSON request body, not just assert the `runner-options` intermediate object.
- [x] OpenAI Compatible: Effective budget 64,000 ended up being `max_tokens: 64000`.
- [x] OpenAI Responses: Effective budget 64,000 ended up being `max_output_tokens: 64000`.
- [x] Anthropic: The default budget is finally `max_tokens: 64000`; add a fixed thinking use case to verify that the existing thinking conversion will not push the final total budget beyond the global cap.
- [x] Add a wire case in which the environment variable is increased to 131,072, proving that the global cap can be increased explicitly instead of being permanently hard truncated to 64K.
- [x] Do not add model empty reply, retry, UI or Compact behavior assertions in this test.

Run:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- model-output-tokens-wire
```

### Task 4.1: Add authenticated provider exceptions

**Files:**

- Add: `apps/pixcode-cli/packages/adapters/src/model/model-request-output-token-compat.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/runner-options.ts`
- Add: `apps/pixcode-cli/packages/adapters/tests/model-output-token-provider-compat.test.ts`

- [x] Add precise behavioral use cases for provider/model family.
- [x] generate/stream applies rules within the same adapter compatible function:
  - provider id contains `github-copilot` + model id contains `gpt` → omitted;
  - Other OpenAI Compatible → Reserved.
- [x] Rerun porting tests, adapter full tests and CLI typecheck.

### Task 4.2: Complete OpenAI and Snowflake Cortex request compatibility

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/model/model-request-output-token-compat.ts`
- Add: `apps/pixcode-cli/packages/adapters/src/model/model-request-body-compat.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/registry.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/model-output-token-provider-compat.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/model-output-tokens-wire.test.ts`

- [x] Omit `maxOutputTokens` when provider id is exactly `openai`; similar but not equal provider ids keep sending.
- [x] `snowflake-cortex` is renamed to `max_completion_tokens` only if `max_tokens` exists in the final JSON body.
- [x] Leave the original request unchanged when body is not a JSON string or `max_tokens` does not exist.
- [x] Added final request body assertions for Chat Compatible, Responses, Anthropic, Snowflake Cortex.
- [x] Gemini, Bedrock and native runtime currently do not have corresponding adapter/provider implementations, and unused SDKs are not introduced for testing; they are registered as independent providers to access actions.

Target test:

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test -- model-output-token-provider-compat
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test
pnpm --dir apps/pixcode-cli typecheck
```

### Task 5: Full verification and submission

- [x] Run affected tests:

```bash
pnpm exec vitest run packages/services/test/modelProviderService.test.ts
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters test
pnpm --dir apps/pixcode-cli --filter @pixcode/core test
pnpm --dir apps/pixcode-cli --filter @pixcode/contracts test
```

- [x] Perform mechanical checks of two workspaces:

```bash
pnpm typecheck
pnpm lint
pnpm --dir apps/pixcode-cli typecheck
pnpm --dir apps/pixcode-cli lint
```

- [x] The final diff check must satisfy:
  - No `finishReason=length` or empty reply status changes;
  - No `extra_body` implementation changes;
  - No GLM/DeepSeek model capabilities hard-coded;
  - `compact-active.ts` only switches to Compact-specific 64K cropping, without modifying the window, summary budget, thinking or sending strategy;
  - provider config priorities, budget truth tables and three-protocol wire tests are covered.
- [ ] When the user explicitly requests a commit, only commit files within the scope of this plan and use Conventional Commit; other existing changes in the workspace will not be included.

Execution results: 20 typecheck tasks of root workspace typecheck, lint, and CLI workspace have passed; root lint has 75 warnings / 0 errors. CLI full lint is still blocked by baseline errors such as max-lines that existed before execution. This time the adapter request code directed lint is 0 warning / 0 error. The total number of Adapter independent files is 47 files passed, 657 tests passed, and 2 skipped; the bootstrap `model-config` is 16 tests passed; the provider service is 105 tests passed; the total number of contracts is 147 tests passed; all 186 affected core tests passed. The full CLI test has been executed in continue mode, and there are still baseline failures outside the scope of the core boundary guard, bootstrap session, CLI SEA resources, and concurrency timeout.

## Acceptance criteria

- When the user configures `limit.output = 131072`, the App will no longer rewrite it to catalog's 64000.
- Under the default global upper limit, a normal request with a model capacity of 131072 sends 64000; after setting `PIXCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=131072`, 131072 is sent.
- When no model capability is provided, normal requests send a default value of 64000.
- The correct standard fields appear in the final request bodies of OpenAI Compatible, OpenAI Responses, and Anthropic.
- Authenticated OpenAI Compatible provider/model combinations and requests with provider id `openai` omit the output cap; generic OpenAI Compatible and custom Responses providers keep sending.
- Snowflake Cortex eventually sends `max_completion_tokens` without retaining `max_tokens` at the same time.
- Anthropic fixed thinking behavior remains compatible.
- No changes to Compact's budget, window and thinking behavior.
- No behavior change for empty reply state, `extra_body`, model facts and UI.
