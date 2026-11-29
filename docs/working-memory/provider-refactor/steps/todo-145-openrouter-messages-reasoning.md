# Todo 145: OpenRouter Messages Reasoning Parameters Repaired

state: Reviewed and implemented, added; code submitted `2d622900ce`.

## Causes and scope

GLM-5.3 on Air sent `thinking.type=enabled` to OpenRouter Messages, but without `budget_tokens`, in violation of the service end protocol. For full decision-making and evidence see [OpenRouter request agreement](../../../openrouter-reasoning-request-contract.md).

- [x] GLM, DeepSeek, Kimi K 2, Qwen, MiMo are used in OpenRouter Messages to use adaptive + effort.
- [x] Closelevel remains disabled; no fixed budget is added, and no other provider or API format is modified.
- [x] Keeping personal coverage and the existing Claude, GPT, Kimi K 3 exclusive rule.
- [x] The release configuration resolution, the real SDK wire, the 221 test, the type, the Lint, the format, the architecture check, all passed.
- [x] The adaptive request for GLM-5.3, GLM-5.3 - Flash, DeepSeek 4.1 Flash on Air has been successful.

Fable's failure is a region-bounded, not logical, problem; not bypassing regional boundaries, not extending the fix. The model is not called online, and the releaseemote configuration is not available.
