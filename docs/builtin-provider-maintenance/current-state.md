# Current Configuration and Maintenance State

The current Git configuration is revision 44; the OpenAI official template adds and enables `gpt-6.1-terra` by default, with the Luna configuration unchanged; both gain separate pending regression checklists, and the real API was not tested this round — see the [Terra maintenance specification](./openai-terra.md). Revision 43 clarifies TokenHub as the Guangzhou / Singapore APIs under a China-site account; revision 42 disables video for the standard GLM-5.3 at Coding Plan and acceleration-card entry points, keeping image and Flash; earlier, `doubao-seed-evolving` was added and enabled by default. The Ark ordinary API's Pro/Lite/Turbo three members disable video input by default because the current Messages entry point rejects video content blocks; other capabilities are unchanged. Confirmed 2026-10-27: OpenCode Go Chat's native JSON Schema declaration is uniformly disabled, with template members and same-site self-built providers following that strategy and other capabilities and entry points unchanged. On 2026-10-26, four entry-point members for MiniMax M3.1 Flash were added and enabled by default; the original M2.7 two items and the plan Preview are disabled by default, and three members the original vendor explicitly discontinued (M2/M2.1) were deleted — see the [M3.1 Flash specification](./minimax-m31-flash.md) for exact differences and evidence. Revision 37 tidied the template brand order; revision 36 added eight Kimi K3.1 Pro/Highspeed entries — see the [K3.1 Pro specification](./kimi-k3-1-pro.md). For the earlier mainstream vendor and plan expansion, see the [implementation specification](./expansion-2026-10-15.md). Account configuration and shared model rules are unchanged; the below is Git state and does not mean anything is live or that all real calls pass.

## Historical issue disposition (2026-10-27)

The conclusions below correspond to the 2026-10-27 batch; they do not cover the newly added Terra and do not mean all capabilities and service stability are verified.

| Item                                   | Current evidence and disposition                                                                                                                                                                                                               | Blocks this round's default configuration        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Ark ordinary API permissions and video | All four activated models can be called; Messages video uniformly returns 400. The three built-in date models and Evolving disable video, and the other applicable cases pass                                                                  | No; declarations narrowed per actual entry point |
| GLM-5.3 video                          | Confirmed that the Coding Plan standard edition does not support video, and built-in site declarations are disabled; image and Flash keep their original values                                                                                | No; closed out per confirmed capability          |
| StepFun 3.7 Flash medium               | A new single retest succeeded, with the raw stream and product counts agreeing: 10,567 characters of thinking, 2,603 characters of answer, about 86.5 seconds total. The three tiers are kept; the old empty-answer root cause is undetermined | No; tiers are not deleted over the old failure   |
| Go Chat native JSON Schema             | Confirmed uniformly disabled declaration; not expanded into "all models completely lack JSON support"                                                                                                                                          | No                                               |
| GLM MCS, image, and Go Flash PDF       | Passed after fixing the test path or product measurement; the unfounded adaptation-fault judgments are withdrawn                                                                                                                               | No                                               |
| Kimi capacity issue                    | Per the confirmed scope, not investigated further for now, and not used as a basis to delete models or change capability declarations                                                                                                          | No                                               |
| Seed Evolving                          | Added to the ordinary API built-in catalog and enabled by default, with video disabled; passes the other applicable cases and does not replace existing date models                                                                            | No                                               |

Externally reported issues resume investigation only when new evidence appears or a product-side adjustment is needed. One success can rule out most static adaptation problems but cannot prove an earlier fault's root cause or long-term stability. Regression tooling code's engineering checks and commit wrap-up are recorded independently; existing unrelated test failures are not explained away as vendor unavailability, nor hidden or claimed as full verification passing.

## Baseline and conventions

- Check date: 2026-11-04. The maintenance baseline is staging `7f3165500d`, product source version 3.17.1; the below is this round's working-branch configuration and does not mean that version has been released.
- Production/test are both schemaVersion 1, revision 44; the test file is generated from the production file.
- 34 ordinary API/plan templates, 10 fixed-account Providers; 315 template members in total, 128 enabled by default, including cross-template duplicate models. Relative to the original revision 33, 13 templates and 72 members were cumulatively added (Preview among them has moved to general maintenance); 22 cumulative default-disable changes, and 3 members the original vendor discontinued were deleted.
- 83 Model rules, 73 Model+API rules, 58 production Site rules, 70 test Site rules, 317 template exact rules, 30 fixed Provider exact rules.
- Production file SHA-256: `2af7b0cac658e9507413f5b1f5f9754e17c18fd29745522592d8b6ae699030ab`.
- Test file SHA-256: `5a2ba4d7bf05eef50b479196a198cbe493c908a75fbc80d3db6d2acd80e459df`. Hashes are over Git content (LF); local CRLF checkouts need comparison after repository line-ending normalization.

The lists are extracted directly from the [production JSON](../../config/provider/pixcode-builtin.json). The enable/disable below comes from template exact rules and excludes user overrides and actual Keys/entitlements; presence in a list does not mean that entry point was really verified this round.

## Template summary

| templateId                       | Protocol                  | Members | Enabled by default |
| -------------------------------- | ------------------------- | ------- | ------------------ |
| `zai-api`                        | `anthropic-messages`      | 2       | 2                  |
| `zai-standard-api`               | `openai-chat-completions` | 25      | 3                  |
| `account-provider-api`           | `anthropic-messages`      | 2       | 2                  |
| `account-provider-standard-api`  | `openai-chat-completions` | 24      | 2                  |
| `moonshot-kimi`                  | `anthropic-messages`      | 8       | 5                  |
| `kimi-code-cn`                   | `openai-chat-completions` | 6       | 6                  |
| `kimi-code-intl`                 | `openai-chat-completions` | 6       | 6                  |
| `minimax`                        | `anthropic-messages`      | 6       | 2                  |
| `minimax-m-plan-cn`              | `anthropic-messages`      | 2       | 1                  |
| `deepseek`                       | `anthropic-messages`      | 2       | 2                  |
| `qwen-alibaba-model-studio-cn`   | `anthropic-messages`      | 13      | 2                  |
| `qwen-alibaba-model-studio-intl` | `openai-chat-completions` | 14      | 2                  |
| `qwen-coding-plan-cn`            | `openai-chat-completions` | 1       | 1                  |
| `qwen-token-plan-team-cn`        | `openai-chat-completions` | 2       | 2                  |
| `xiaomi-mimo`                    | `anthropic-messages`      | 4       | 2                  |
| `xiaomi-mimo-token-plan`         | `anthropic-messages`      | 2       | 2                  |
| `tencent-tokenhub-cn`            | `openai-chat-completions` | 2       | 2                  |
| `tencent-tokenhub-intl`          | `openai-chat-completions` | 2       | 2                  |
| `volcengine-ark`                 | `anthropic-messages`      | 4       | 4                  |
| `volcengine-coding-plan`         | `anthropic-messages`      | 2       | 2                  |
| `volcengine-agent-plan`          | `anthropic-messages`      | 2       | 2                  |
| `stepfun`                        | `anthropic-messages`      | 2       | 2                  |
| `stepfun-step-plan`              | `anthropic-messages`      | 2       | 2                  |
| `openai`                         | `openai-responses`        | 13      | 5                  |
| `anthropic`                      | `anthropic-messages`      | 8       | 4                  |
| `xai`                            | `openai-responses`        | 4       | 2                  |
| `siliconflow-cn`                 | `openai-chat-completions` | 3       | 3                  |
| `openrouter`                     | `anthropic-messages`      | 70      | 18                 |
| `opencode-go-responses`          | `openai-responses`        | 4       | 2                  |
| `opencode-go-messages`           | `anthropic-messages`      | 9       | 4                  |
| `opencode-go-chat`               | `openai-chat-completions` | 19      | 10                 |
| `opencode-zen-responses`         | `openai-responses`        | 17      | 4                  |
| `opencode-zen-messages`          | `anthropic-messages`      | 18      | 7                  |
| `opencode-zen-chat`              | `openai-chat-completions` | 15      | 11                 |

## Complete membership and default enable/disable

The lists are generated directly from the production configuration. Complete capabilities and parameters resolve per the [configuration specification](./configuration.md); no second rule set is maintained on this page.

### zai-api

- Base URL: `https://api.z.ai/api/anthropic`; Access: `account-coding-plan-api-key`.
- Enabled by default: `GLM-5.3`, `GLM-5.3-Flash`.
- Disabled by default: none.

### zai-standard-api

- Base URL: `https://api.z.ai/api/paas/v4`; Access: `api-key`.
- Enabled by default: `GLM-5.3`, `GLM-5.3-Flash`, `glm-5.3-flashx`.
- Disabled by default: `GLM-5V-Turbo`, `GLM-5.1`, `GLM-5.1-Highspeed`, `GLM-5`, `GLM-5-Turbo`, `GLM-4.7`, `GLM-4.7-FlashX`, `GLM-4.7-Flash`, `GLM-4.6`, `GLM-4.5-Air`, `GLM-4.5`, `GLM-4.6V`, `GLM-4.6V-Flash`, `GLM-4.6V-FlashX`, `GLM-4.1V-Thinking-FlashX`, `GLM-4.1V-Thinking-Flash`, `GLM-4-FlashX-250414`, `GLM-4-Flash-250414`, `GLM-4V-Flash`, `codegeex-4`, `charglm-4`, `emohaa`.

### account-provider-api

- Base URL: `https://api.anthropic.com/api/anthropic`; Access: `account-coding-plan-api-key`.
- Enabled by default: `GLM-5.3`, `GLM-5.3-Flash`.
- Disabled by default: none.

### account-provider-standard-api

- Base URL: `https://api.anthropic.com/api/paas/v4`; Access: `api-key`.
- Enabled by default: `GLM-5.3`, `GLM-5.3-Flash`.
- Disabled by default: `GLM-5V-Turbo`, `GLM-5.1`, `GLM-5.1-Highspeed`, `GLM-5`, `GLM-5-Turbo`, `GLM-4.7`, `GLM-4.7-FlashX`, `GLM-4.7-Flash`, `GLM-4.6`, `GLM-4.5-Air`, `GLM-4.5`, `GLM-4.6V`, `GLM-4.6V-Flash`, `GLM-4.6V-FlashX`, `GLM-4.1V-Thinking-FlashX`, `GLM-4.1V-Thinking-Flash`, `GLM-4-FlashX-250414`, `GLM-4-Flash-250414`, `GLM-4V-Flash`, `codegeex-4`, `charglm-4`, `emohaa`.

### moonshot-kimi

- Base URL: `https://api.moonshot.cn/anthropic`; Access: `api-key`.
- Enabled by default: `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, `kimi-k3`, `kimi-k2.7-code`, `kimi-k2.6`.
- Disabled by default: `kimi-k2.7-code-highspeed`, `k3`, `k3-256k`.

### minimax

- Base URL: `https://api.minimaxi.com/anthropic`; Access: `api-key`.
- Enabled by default: `MiniMax-M3.1-Flash`, `MiniMax-M3`.
- Disabled by default: `MiniMax-M2.7`, `MiniMax-M2.7-highspeed`, `MiniMax-M2.5`, `MiniMax-M2.5-highspeed`.

### deepseek

- Base URL: `https://api.deepseek.com/anthropic`; Access: `api-key`.
- Enabled by default: `deepseek-flash`, `deepseek-v4-pro`.
- Disabled by default: none.

### qwen-alibaba-model-studio-cn

- Base URL: `https://dashscope.aliyuncs.com/apps/anthropic`; Access: `api-key`.
- Enabled by default: `qwen3.8-max`, `qwen3.8-flash`.
- Disabled by default: `qwen3.7-max`, `qwen3.7-plus`, `qwen3.7-flash`, `qwen3.6-plus`, `qwen3.6-flash`, `qwen3.5-plus`, `qwen3.5-flash`, `qwen3-max`, `qwen-plus`, `qwen-flash`, `qwen3-vl-plus`.

### qwen-alibaba-model-studio-intl

- Base URL: `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`; Access: `api-key`.
- Enabled by default: `qwen3.8-max`, `qwen3.8-flash`.
- Disabled by default: `qwen3.8-omni-flash`, `qwen3.7-max`, `qwen3.7-plus`, `qwen3.7-flash`, `qwen3.6-plus`, `qwen3.6-flash`, `qwen3.5-plus`, `qwen3.5-flash`, `qwen3-max`, `qwen-plus`, `qwen-flash`, `qwen3-vl-plus`.

### xiaomi-mimo

- Base URL: `https://api.xiaomimimo.com/anthropic`; Access: `api-key`.
- Enabled by default: `mimo-v2.6-pro`, `mimo-v2.6-flash`.
- Disabled by default: `mimo-v2.5-pro`, `mimo-v2.5`.

### xiaomi-mimo-token-plan

- Base URL: `https://token-plan-cn.xiaomimimo.com/anthropic`; Access: `api-key`.
- Enabled by default: `mimo-v2.6-pro`, `mimo-v2.6-flash`.
- Disabled by default: none.

### openai

- Base URL: `https://api.openai.com/v1`; Access: `api-key`.
- Enabled by default: `gpt-6-astra`, `gpt-5.6-terra`, `gpt-6.1-sol`, `gpt-6.1-terra`, `gpt-6-luna`.
- Disabled by default: `gpt-5.6-sol`, `gpt-5.6-luna`, `gpt-5.6`, `gpt-5.4`, `gpt-5.4-pro`, `gpt-5.4-mini`, `gpt-5.4-nano`, `gpt-5.3-codex`.

### anthropic

- Base URL: `https://api.anthropic.com/v1`; Access: `api-key`.
- Enabled by default: `claude-fable-5-1`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`.
- Disabled by default: `claude-fable-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-haiku-4-5-20251001`.

### xai

- Base URL: `https://api.x.ai/v1`; Access: `api-key`.
- Enabled by default: `grok-build-0.1`, `grok-4.7`.
- Disabled by default: `grok-4.6`, `grok-4.3`.

### openrouter

- Base URL: `https://openrouter.ai/api`; Access: `api-key`.
- Enabled by default: `minimax/minimax-m3.1-flash`, `moonshotai/kimi-k3.1-pro`, `anthropic/claude-fable-5.1`, `openai/gpt-6-astra`, `deepseek/deepseek-v4-pro`, `moonshotai/kimi-k3`, `z-ai/glm-5.3`, `qwen/qwen3.8-max`, `minimax/minimax-m3`, `openai/gpt-6.1-sol`, `openai/gpt-6-luna`, `anthropic/claude-opus-5.5`, `anthropic/claude-sonnet-5.5`, `anthropic/claude-haiku-5.5`, `x-ai/grok-4.7`, `z-ai/glm-5.3-flashx`, `xiaomi/mimo-v2.6-pro`, `xiaomi/mimo-v2.6-flash`.
- Disabled by default: `openai/gpt-5.6-sol`, `anthropic/claude-opus-5`, `xiaomi/mimo-v2.5-pro`, `x-ai/grok-4.6`, `deepseek/deepseek-v4.1-flash`, `qwen/qwen3.8-max-0902`, `openai/gpt-5.6-terra`, `openai/gpt-5.6-luna`, `openai/gpt-5.6`, `openai/gpt-5.4`, `openai/gpt-5.4-pro`, `openai/gpt-5.4-mini`, `openai/gpt-5.4-nano`, `openai/gpt-5.3-codex`, `anthropic/claude-sonnet-5`, `anthropic/claude-haiku-4.5`, `anthropic/claude-opus-4.8`, `anthropic/claude-opus-4.7`, `anthropic/claude-opus-4.6`, `anthropic/claude-opus-4.5`, `anthropic/claude-sonnet-4.6`, `anthropic/claude-sonnet-4.5`, `deepseek/deepseek-v4-flash`, `moonshotai/kimi-k2.7-code`, `moonshotai/kimi-k2.6`, `moonshotai/kimi-k2.5`, `z-ai/glm-5.3-flash`, `z-ai/glm-5.2`, `z-ai/glm-5.1`, `z-ai/glm-5v-turbo`, `z-ai/glm-5`, `z-ai/glm-5-turbo`, `z-ai/glm-4.7`, `z-ai/glm-4.7-flash`, `z-ai/glm-4.6`, `z-ai/glm-4.6v`, `z-ai/glm-4.5-air`, `z-ai/glm-4.5`, `qwen/qwen3.8-flash`, `qwen/qwen3.7-max`, `qwen/qwen3.7-plus`, `qwen/qwen3.7-flash`, `qwen/qwen3.6-plus`, `qwen/qwen3.6-flash`, `qwen/qwen3.5-plus-20260420`, `qwen/qwen3-vl-plus`, `qwen/qwen3-vl-flash`, `minimax/minimax-m2.7`, `minimax/minimax-m2.5`, `xiaomi/mimo-v2.5`, `x-ai/grok-build-0.1`, `x-ai/grok-4.3`.

### opencode-go-chat

- Base URL: `https://opencode.ai/zen/go/v1`; Access: `api-key`.
- Enabled by default: `minimax-m3.1-flash`, `kimi-k3.1-pro`, `glm-5.3-flash`, `glm-5.3`, `kimi-k3`, `kimi-k2.7-code`, `deepseek-v4.1-flash`, `deepseek-v4-pro`, `mimo-v2.6-pro`, `mimo-v2.6-flash`.
- Disabled by default: `mimo-v2.5`, `mimo-v2.5-pro`, `glm-5.2`, `glm-5.1`, `kimi-k2.6`, `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp`, `hy4-preview`, `hy3`.

### opencode-go-messages

- Base URL: `https://opencode.ai/zen/go/v1`; Access: `api-key`.
- Enabled by default: `minimax-m3`, `qwen3.8-max`, `qwen3.8-flash`, `claude-haiku-5-5`.
- Disabled by default: `minimax-m2.7`, `minimax-m2.5`, `qwen3.7-max`, `qwen3.7-plus`, `qwen3.6-plus`.

### opencode-go-responses

- Base URL: `https://opencode.ai/zen/go/v1`; Access: `api-key`.
- Enabled by default: `gpt-6-luna`, `grok-4.7`.
- Disabled by default: `gpt-5.6-luna`, `grok-4.6`.

### opencode-zen-responses

- Base URL: `https://opencode.ai/zen/v1`; Access: `api-key`.
- Enabled by default: `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-luna`, `grok-4.7`.
- Disabled by default: `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`, `gpt-5.5`, `gpt-5.5-pro`, `gpt-5.4`, `gpt-5.4-pro`, `gpt-5.4-mini`, `gpt-5.4-nano`, `gpt-5.3-codex`, `gpt-5.3-codex-spark`, `gpt-5.2`, `gpt-5.1`.

### opencode-zen-messages

- Base URL: `https://opencode.ai/zen/v1`; Access: `api-key`.
- Enabled by default: `claude-fable-5-1`, `qwen3.7-max`, `qwen3.6-plus`, `qwen3.5-plus`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`.
- Disabled by default: `claude-fable-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-haiku-4-5`, `claude-opus-4-8`, `claude-opus-4-7`, `claude-opus-4-6`, `claude-opus-4-5`, `claude-sonnet-4-6`, `claude-sonnet-4-5`, `qwen3.7-plus`.

### opencode-zen-chat

- Base URL: `https://opencode.ai/zen/v1`; Access: `api-key`.
- Enabled by default: `kimi-k3`, `minimax-m3`, `deepseek-v4-pro`, `glm-5.2`, `big-pickle`, `mimo-v2.5-free`, `hy3-free`, `ling-3.0-flash-fin-free`, `nemotron-3-ultra-free`, `muse-spark-1.2-contributor-free`, `mimo-v2.6-flash-free`.
- Disabled by default: `minimax-m2.7`, `deepseek-v4-flash`, `glm-5.1`, `nemotron-3.5-lightning-free`.

### tencent-tokenhub-cn

- Base URL: `https://tokenhub.tencentmaas.com/v1`; Access: `api-key`.
- Enabled by default: `hy3`, `hy4-preview`.
- Disabled by default: none.

### tencent-tokenhub-intl

- Base URL: `https://tokenhub-intl.tencentmaas.com/v1`; Access: `api-key`.
- Enabled by default: `hy3`, `hy4-preview`.
- Disabled by default: none.

### volcengine-ark

- Base URL: `https://ark.cn-beijing.volces.com/api/compatible`; Access: `api-key`.
- Enabled by default: `doubao-seed-evolving`, `doubao-seed-2-1-pro-260915`, `doubao-seed-2-1-lite-260915`, `doubao-seed-2-1-turbo-260628`.
- Disabled by default: none.

### volcengine-coding-plan

- Base URL: `https://ark.cn-beijing.volces.com/api/coding`; Access: `api-key`.
- Enabled by default: `doubao-seed-2.1-pro`, `doubao-seed-2.1-lite`.
- Disabled by default: none.

### volcengine-agent-plan

- Base URL: `https://ark.cn-beijing.volces.com/api/plan`; Access: `api-key`.
- Enabled by default: `doubao-seed-2.1-pro`, `doubao-seed-2.1-lite`.
- Disabled by default: none.

### stepfun

- Base URL: `https://api.stepfun.com`; Access: `api-key`.
- Enabled by default: `step-5-preview`, `step-3.7-flash`.
- Disabled by default: none.

### stepfun-step-plan

- Base URL: `https://api.stepfun.com/step_plan`; Access: `api-key`.
- Enabled by default: `step-5-preview`, `step-3.7-flash`.
- Disabled by default: none.

### siliconflow-cn

- Base URL: `https://api.siliconflow.cn/v1`; Access: `api-key`.
- Enabled by default: `zai-org/GLM-5.3`, `deepseek-ai/DeepSeek-V4-Flash`, `moonshotai/Kimi-K2.7-Code`.
- Disabled by default: none.

### qwen-coding-plan-cn

- Base URL: `https://coding.dashscope.aliyuncs.com/v1`; Access: `api-key`.
- Enabled by default: `qwen3.7-plus`.
- Disabled by default: none.

### qwen-token-plan-team-cn

- Base URL: `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`; Access: `api-key`.
- Enabled by default: `qwen3.8-max`, `qwen3.8-flash`.
- Disabled by default: none.

### kimi-code-cn

- Base URL: `https://api.kimi.com/coding/v1`; Access: `api-key`.
- Enabled by default: `k3.1-pro`, `k3.1-pro-highspeed`, `k3`, `k3-256k`, `kimi-for-coding`, `kimi-for-coding-highspeed`.
- Disabled by default: none.

### kimi-code-intl

- Base URL: `https://api.kimi.ai/coding/v1`; Access: `api-key`.
- Enabled by default: `k3.1-pro`, `k3.1-pro-highspeed`, `k3`, `k3-256k`, `kimi-for-coding`, `kimi-for-coding-highspeed`.
- Disabled by default: none.

### minimax-m-plan-cn

- Base URL: `https://api.minimax.cn/anthropic`; Access: `api-key`.
- Enabled by default: `MiniMax-M3.1-Flash`.
- Disabled by default: `MiniMax-M3.1-Flash-Preview`.

## Adjacent fixed-account configuration

This round's maintenance theme is ordinary templates; fixed-account Providers share the Release and model rules with them, so they are counted here without copying the account-system documentation. The two account brands each have personal, team, Start, off-peak, and acceleration-card variants, 10 fixed Providers in total. The test generator covers the production endpoint mappings involved in these five product paths.

## Known differences and follow-ups

| Item                                  | Confirmed facts                                                                                                                                                                                                                  | Handling boundary                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default baseline simplification       | Revision 32 implemented the million-token window / 128000 max-output baseline, simplified matching, and the two rule deletions                                                                                                   | Trade-offs and compatibility boundaries are in [Matching and simplification](./configuration.md#matching-and-simplification); no longer a pending implementation item                          |
| List drift                            | Parts of the old maintenance list differ from this section in models and default enable/disable; for example, GLM-5V-Turbo in the ordinary GLM template is currently disabled by default                                         | Do not auto-change configuration from historical asterisks; enable/disable changes go in a separate behavior MR                                                                                |
| Rules detached from static membership | zai-api/account-provider-api each have a GLM-5-Turbo default-disable rule but it is not a current template member; the four personal/team Providers each have GLM-5.2 and GLM-5-Turbo exact rules beyond their static membership | First check personal same-ID models, dynamic membership, and historical uses; do not directly judge them orphans for deletion                                                                  |
| Historical removal intent             | The original vendor's three M2/M2.1 items were removed per the discontinuation list; M2.5/M2.7 grace periods and Preview forwarding are recorded separately                                                                      | Remove only within the original vendor's confirmed scope; aggregation legacy members are unaffected                                                                                            |
| MiMo dual product entry points        | Revision 33 included the `xiaomi-mimo` ordinary API and `xiaomi-mimo-token-plan` plan templates; in revision 35 both enable V2.6 Pro/Flash by default; the ordinary API's V2.5 is disabled by default                            | Merged into staging; this round verifies against code and tests, which does not mean real-Key calls for either product or live adoption are verified                                           |
| New vendors/cloud entry points        | TokenHub, Ark, StepFun, SiliconFlow, and plans are in configuration; Google native and Mistral adaptation are deferred; Azure/Bedrock await concrete resource identities                                                         | Additions within scope and existing capabilities can proceed directly; Google direct connection is deferred, protocol/auth gaps are discussed separately, and candidates do not equal verified |
| Official catalog changes              | 70 members cumulatively added, with Preview among them now disabled by default; remaining models, regions, and plans continue to be verified per entry point                                                                     | See the [research record](./research.md); new configuration and unverified boundaries are in this round's implementation specification                                                         |
| Live state                            | On 2026-10-26 the test control plane issued revision 36, and 3.16.2 Preview's Active state and logs confirmed successful adoption; revisions 37–43 are not yet confirmed released                                                | The production environment has not released this ordering; later delivery verifies both environments' revision/hash separately                                                                 |

## Verification state

2026-10-28 revision 43: TokenHub region naming first triggered 4 failures from the old configuration; after the fix, 86 configuration-specific checks passed, and affected unit tests passed across 78 files and 1444 cases. G149-01 completed creation, complete membership reconciliation, and fake-Key saving for the three Go protocols in Linux Electron, and also fixed an outdated capitalization assertion for the English Get-Key button. Root types, E2E types, Lint, architecture, formatting, and two-environment generation sync checks passed. All 17 Logo keys in both configurations have local assets, following the existing rule of using light assets when a dark default is missing; the retired Logo unit-test file was not restored. No billed models were called and no configuration was released.

Revision 37 ordering checks: production/test sync checks passed; 7 files and 156 tests related to vendor configuration, ordering, legacy content protection, and personal configuration passed. A complete structural comparison against revision 36 confirmed only template-block order and the revision changed. Type checking, Lint (191 existing warnings, 0 errors), and architecture checks passed. No UI E2E was run and revision 37 was not released; live observation corresponds only to revision 36.

Revision 38's test and verification results are in the [M3.1 Flash specification](./minimax-m31-flash.md#verification-and-delivery). Full-content protection continues from the revision 37 baseline, allowing only this round's four additions, three deletions, and three enable/disable changes; historical behavior tests are kept.

Earlier expansions' structure, complete membership lists, and two-environment derivation were reconciled against the configuration of the time. Specific tests cover the final capabilities and per-tier Maps of the 58 cumulatively added members, template instances, personal overrides, and plan isolation; the old configuration summary allows only explicit additions, the approved 19 default-disables, and stable grouping of affected members. Actual command results and unverified items are recorded uniformly in [this round's implementation specification](./expansion-2026-10-15.md#verification result).

The early expansion obtained no Keys. This round observed a successful real request on the Kimi open platform standard edition followed by upstream overload; complete Agent, tier, media, and desktop/mobile acceptance per entry point is not yet done, and a single success cannot be generalized into all entry points passing real measurement. The ordering change re-verifies configuration only and adds no model requests. Follow-ups complete credential, product-permission, streaming, tool-return, per-tier reasoning, and media evidence per the [validation specification](./validation.md).

## Re-check list

Run the read-only commands below from the repository root to print current membership and the corresponding exact rules, and check production/test derivation at the same time, without treating old documents as a configuration source:

```bash
node --input-type=module - <<'JS'
import { readFile } from 'node:fs/promises';
const release = JSON.parse(await readFile('config/provider/pixcode-builtin.json', 'utf8'));
const rules = release.config.modelConfigRules.templateModelRules;
for (const template of release.config.providerConfigRules.templateRules) {
  console.log(template.templateId, template.config.api);
  for (const modelId of template.config.builtinModelIds) {
    console.log(modelId, rules.filter(rule =>
      rule.templateId === template.templateId && rule.modelId === modelId));
  }
}
JS
pnpm provider:config:check-test
```
