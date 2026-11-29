# Agent Auto Compact Output Reserve Design

## Background

Agent Runtime will be used before sending a model request `contextWindow - outputReserve` Automatically compresses the budget as an input side. `maxOutputTokens` (a) When the configuration is visible, the auto-compression policy uses the configuration; When not configured, the old logic retreats back to `32_000`.

Anthropic adapter is not receiving. `maxOutputTokens` , the default for the main model is requested `64_000` output tokens. When thinking is started, eventually the Anthropic request is still possible `max_tokens` Adding thinking but, for example, `64_000 + 1_024`.

Therefore, no model configured `limit.output` , the budget for auto-compression and the actual model request is not consistent with the default: click on `32_000` Save output, request side press `64_000` The request is made, resulting in the input side threshold being loose.

There's a lot of them in the model catalogue. `limit.output > 64_000` .................................................................................................. `limit.context`. If the autumn compact threshold directly uses these super-high output ceilings, `effectiveContextWindow` They are withheld to a very small or even zero, resulting in sessions being compressed prematurely or repeatedly when there is sufficient information. Threshold calculations require the use of strategic exit reserve, rather than using the maximum output ceiling declared by provider as a set-up per round.

## Objective

- Unconfigured `maxOutputTokens` , angent auto compact default output use `64_000`.
- Visible Configuration `maxOutputTokens` Continues to override the default, but the output ceiling in the auto compact threshold and in the real model request is the maximum `64_000` Calculating.
- `summaryReserveTokens` Still as a test or policy overlay item, but default and upper limit follow `64_000`.
- In Compact Log `effectiveContextWindow`,`inputBudgetTokens`,`outputReserveTokens` Capped reserve; `maxOutputTokens` Continues to record the true configuration of the model.

## Non-target

- Do not change the user profile format.
- Do not force writing for all custom models `limit.output`.
- Do not change the existing Anthropic default of the daapter `64_000` Behavior.
- No additional input estimate will be achieved for the current change.

## Behaviour

When runningtime config `maxOutputTokens` \_Other Organiser

```text
outputReserveTokens = 64_000
effectiveContextWindow = contextWindow - min(64_000, contextWindow)
autoCompactThreshold = floor(effectiveContextWindow * 90%)
```

When runningtime config `maxOutputTokens` \_Other Organiser

```text
rawOutputReserveTokens = maxOutputTokens
outputReserveTokens = min(rawOutputReserveTokens, 64_000)
effectiveContextWindow = contextWindow - min(outputReserveTokens, contextWindow)
```

Example:`contextWindow = 200_000` No, I didn't. `limit.output`:

- Old logic: `effectiveContextWindow = 168_000`, Less `151_200`
- New logic: `effectiveContextWindow = 136_000`, Less `122_400`

This will enable auto compact to trigger the budget under the Anthropic default output before it is too easy to enter a side budget than a true request.

Example:`contextWindow = 200_000` and `limit.output = 131_072`:

- Old logic: `effectiveContextWindow = 68_928`, Less `62_035`
- New logic: `effectiveContextWindow = 136_000`, Less `122_400`

This avoids super-large output ceilings that cut the input side budget; Model directory can still be maintained `maxOutputTokens = 131_072` As original capability information, but running requests are capped according to the following rules.

The same top is executed when the same model is requested to be sent to provider:

```text
requestMaxOutputTokens = min(configuredMaxOutputTokens, 64_000)
provider max_tokens <= 64_000
```

Anthropic thinking that the request needs to retain the existing thinking button deduction: capped max output first `64_000` And then you'll take off the fixed thinking bug, and you'll avoid AI. SDK Eventually assembled. `max_tokens` More than `64_000`.

## Authentication

- `apps/pixcode-cli/packages/core/tests/compact-policy.test.ts` Overwrite Unconfigured `maxOutputTokens` Default reserves as `64_000`.
- `apps/pixcode-cli/packages/core/tests/compact-policy.test.ts` Overwrite `maxOutputTokens > 64_000` When auto compact reserve `64_000`.
- `apps/pixcode-cli/packages/core/tests/runtime-model-anomaly.test.ts` Override runtime to model adapter `maxOutputTokens` Seal top.
- `apps/pixcode-cli/packages/adapters/tests/runner-options.test.ts` Overwrite AI SDK Requesting options `maxOutputTokens` The top cap, and anthropic thinking that no more than the final request after the deduction `64_000`.
- Return to implementation:
  - `pnpm --dir apps/pixcode-cli/packages/adapters exec vitest run tests/runner-options.test.ts tests/runner.test.ts`
  - `pnpm --dir apps/pixcode-cli/packages/core exec vitest run tests/runtime-model-anomaly.test.ts tests/compact-policy.test.ts`
  - `pnpm typecheck`
  - `pnpm lint`
