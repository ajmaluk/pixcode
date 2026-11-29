# Anthropic Thinking Max Output Budget

## Background

MiMo Anthropic-compatible Request enabled `thinking.type = "enabled"` Time, AI SDK We'll get the request level. `maxOutputTokens` With fixed `thinking.budgetTokens` Count together the final provider visible `max_tokens`. As a metadata model `maxOutputTokens` Keep supersing the maximum output limit of provider and thinkin' but let's get to the end `max_tokens` More than the range supported by provider.

Request for site failure:

- provider/model: `default-mimo/mimo-v2.5-pro`
- requestId: `d19aedba-9da4-477a-9765-696c9cb5eb00`
- request `maxOutputTokens`: `131072`
- request `thinking.budgetTokens`: `1024`
- \_Other Organiser `max_tokens 132096 is out of supported range (0, 131072]`

## Objective

- Under Anthropic Transport, core selects `maxOutputTokens` Thinking of a total budget shared with visible output, eventually provider `max_tokens` This value may not be exceeded.
- Fixed thinking larger than the total budget, limiting only to thinking buttons in the current request, without modifying shared options.
- Non-Anthropic transport does not change existing behaviour.
- No fixed thinking button enabled to change existing behaviour.

## Programme

Sixed thinking but less than the end. `max_tokens` limit to `min(configuredBudget, max_tokens - 1)`. PixCode Adopt AI SDK Send request, and AI SDK Yes, I will. `maxOutputTokens` Adds to thinking button, so combines two requests at the request stage of the configuration of options:

```text
effectiveThinkingBudget = min(configuredThinkingBudget, requestedMaxOutputTokens - 1)
aiSdkMaxOutputTokens = requestedMaxOutputTokens - effectiveThinkingBudget
```

When the total budget is less than 2 after integration, the texted thinking cannot get at least 1 token at the same time as the visible output. Aadapter must throw before the network requests `InvalidModelRequest`, cannot synthesize zero or negative thinking but also not shut down silently the user configuration thinking. This does not introduce the Anthropic official 1,024 token floor; Budget greater than or equal to 2 continues to project and retain Anthropic-compatible BYOK Endpoint protocol space.

For example, Compact has a total budget of 20,000, fixed thinking of 32,000, which is used in this request `thinking.budgetTokens=19,999` and `maxOutputTokens=1`, AI SDK Final Send `max_tokens=20,000`. The projection must clone the current request Anthropic options, and the subsequent master request still uses the original 32K thinking configuration.

of which `requestedMaxOutputTokens` Continue to follow the existing rules:

- visible request `maxOutputTokens` Priority.
- Continue using the default default for anthropic transport `32000`.
- Not anthropic transit default continues to remain unattended.

Unmodified preflight candidate/baseline Select, do not close Compact thinking, and do not add minum, try again, fallback or side-request Special cases.

## Authentication

- Single-detected Anthropic `generateText` and `streamText` Deduction of budget under fixed thinking button.
- Single check to cover total budget 0.5 and 1 returns before sending request `InvalidModelRequest`, the total budget 2 can still project 1 token thinking with 1 token visible output.
- The single-checked thought is larger than the total budget, and the original options remain unchanged.
- Wire test over Compact scene final sent `max_tokens=20000` and `thinking.budget_tokens=19999`.
- Monometric Overwrite OpenAI-compatible No, no, no, no.
- Implementation `pnpm typecheck` and `pnpm lint`.
