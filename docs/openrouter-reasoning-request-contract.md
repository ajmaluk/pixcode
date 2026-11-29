# OpenRouter Messages Reasoning Parameter Fix

## Scope and Basis

2026-09-14: Air's GLM-5.3 connection test sent `thinking.type=enabled` without
`thinking.budget_tokens` and was rejected by OpenRouter's Messages request validation (400).
With the same prompt, Key, and model changed to `adaptive + output_config.effort=low`, it returned 200 and completed fully.

- [OpenRouter Messages API](https://openrouter.ai/docs/api/api-reference/anthropic-messages/create-a-message):
  `enabled` must carry an integer `budget_tokens`; `adaptive` does not require a budget.
- [OpenRouter Claude 4.6 migration notes](https://openrouter.ai/docs/cookbook/evaluate-and-optimize/model-migrations/claude-4-6):
  adaptive and budget modes are different mechanisms; enabled without a budget cannot substitute for adaptive.

## Decision

- Fix only the same kind of mapping for GLM, DeepSeek, Kimi K2, Qwen, and MiMo on OpenRouter Messages.
  These models' vendor-compatible Maps produce enabled without a budget; they cannot be applied directly to OpenRouter.
- Use site-specific rules: the off tier sends `thinking.type=disabled`; other tiers use adaptive,
  effort is passed through unchanged, and the boolean on tier `enabled` maps to `high`. Do not add any arbitrary fixed budget.
- Retain existing tier value domains, output limits, model members, enable/disable state, and other capabilities; existing dedicated mappings for GPT, Claude, Kimi K3, etc.
  are unchanged. This pass does not redesign the old Claude budget policy.
- Rules match only `https://openrouter.ai/api`, optional `/v1`, and a trailing slash, and the API must be
  `anthropic-messages`. Self-built Providers also take effect and do not depend on Provider ID/template ID.
- Do not change other sites, Chat/Responses, personal Maps, or fixed manual configuration, and do not perform data migration.
  Do not add model-name branches in Runtime. Desktop/remote reuse the same configuration resolution chain, with no new state or protocol.
- Fable already uses adaptive; the local 403 explicitly comes from regional restriction and is not bypassed by changing the Map.

## Acceptance

- Parse the complete effective configuration from release JSON and enumerate all OpenRouter template models and legal tiers:
  enabled without a legal budget is not allowed; off does not become on.
- Explicitly assert adaptive + effort for affected models; check that other sites/APIs and Personal overrides remain unchanged.
- Retain wire verification of the Map after real SDK serialization and the low output-limit (1 token) compatibility assertion.
- Do not write regionally restricted models as real-call passes, automatically publish remote configuration, or modify user configuration.

## Verification Record (2026-09-14)

- New configuration tests: 12 failed and 2 passed before the change; all 14 passed after the fix.
- 133 tests across 7 files related to configuration, catalog, historical Map, typography, and release structure passed.
- 88 real SDK new-model wire and second-batch catalog wire tests passed; 8 new OpenRouter
  cases cover five model categories and the off tier. Only network interception is used; a mock 200 does not prove server support.
- Typecheck, formatting, and architecture checks passed; Lint had 0 errors and 42 existing warnings.
- Air connected directly to OpenRouter using the request shape resolved from the above release configuration and the original connection-test prompt,
  with `low` and `max_tokens=1000`; both returned HTTP 200, `end_turn`, and `message_stop`:

| Model                        | Verification result       |
| ---------------------------- | ------------------------- |
| z-ai/glm-5.3-flash           | HTTP 200, completed fully |
| deepseek/deepseek-v4.1-flash | HTTP 200, completed fully |

The earlier GLM-5.3 adaptive control also succeeded completely.
Other models were not requested online one by one; Fable regional restriction remains. No new package was installed, Air's personal configuration was not modified, and online configuration was not published.
