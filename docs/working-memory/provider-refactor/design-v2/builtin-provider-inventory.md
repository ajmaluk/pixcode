# List of Builtin Provider history maintained

> This article retains the target list and decision of the original survey time points, and does not represent current configuration or upstream real-time state. 2026-10-14 is up and running, daily maintenance is [Maintaining entry points](../../../builtin-provider-maintenance/README.md), configuration members are disabled and default is [currentstate](../../../builtin-provider-maintenance/current-state.md). The history of the template and the delete sections are different; do not restore or deletemodel directly accordingly.

> historystate: ToDoo 76 / 79 Builtin maintenance base line at the time; subsequent inventory has been moved to the new maintenance directory.
>
> The date of the release is: 2026-09-10 (Todo 105 / 111 / 112 / 113 update)

This article only answers which entry points the PixCode built-in provides, and which model kits each entry point maintains. It is not a copy of Provider Config, and does not describe a reasoning map, capabilityfield, request header or Personal Provider Instance.

Protocolselection follows the uniform principle: when providing or specifically supporting model/endpoint Anthropic Messages, the official template uses Anthropic first; otherwise selection will actually support and verify the entry point for the most complete other API Schema. When different models require different protocols, the split template identity is not disguised as a fixed protocolentry point.

## Maintenance level

```text
Key maintenance: default enabled=trueAs the first and main test subject of the product
General maintenance: default enabled=falseIt is still fully configured and optional capability.
Not maintained: Not entered Builtin TemplateThe problem is that the country is not compatible with migration.
```

The standard maintenance layer is not the Legacy/Compatibility layer, only indicates that there is still actual value at the official entry point, but not current default recommendations.

## List of entry points

Model ID in the table is the product maintenance range. The standard API entry point uses `templateId`; the accountentry point uses the specific `providerId`. `account:pixcode-*` / `account:pixcode-*` in the table is just a summary of the documentation showing the same provider's planentry point merge, and the actual configuration still retains each specific Account Provider ID.

| provider                         | Type of the      | ID                               | Base URL                                                 | Product maintenance model                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ---------------- | -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Z.AI Coding Plan API             | API Template     | `zai-api`                        | `https://api.z.ai/api/anthropic`                         | `GLM-5.3`★, `GLM-5.3-Flash`★                                                                                                                                                                                                                                                                                                                                                                     |
| Z.AI API                         | API Template     | `zai-standard-api`               | `https://api.z.ai/api/paas/v4`                           | `GLM-5.3`★,`GLM-5.3-Flash`★,`GLM-5V-Turbo`★,`GLM-5.1`○,`GLM-5.1-Highspeed`○,`GLM-5`○,`GLM-5-Turbo`○,`GLM-4.7`○,`GLM-4.7-FlashX`○,`GLM-4.7-Flash`○,`GLM-4.6`○,`GLM-4.5-Air`○,`GLM-4.5`○,`GLM-4.6V`○,`GLM-4.6V-Flash`○,`GLM-4.6V-FlashX`○,`GLM-4.1V-Thinking-FlashX`○,`GLM-4.1V-Thinking-Flash`○,`GLM-4-FlashX-250414`○,`GLM-4-Flash-250414`○,`GLM-4V-Flash`○,`codegeex-4`○,`charglm-4`○,`emohaa`○ |
| account provider Coding Plan API | API Template     | `account-provider-api`           | `https://api.anthropic.com/api/anthropic`                | `GLM-5.3`★, `GLM-5.3-Flash`★                                                                                                                                                                                                                                                                                                                                                                     |
| account provider API             | API Template     | `account-provider-standard-api`  | `https://api.anthropic.com/api/paas/v4`                  | `GLM-5.3`★,`GLM-5.3-Flash`★,`GLM-5V-Turbo`★,`GLM-5.1`○,`GLM-5.1-Highspeed`○,`GLM-5`○,`GLM-5-Turbo`○,`GLM-4.7`○,`GLM-4.7-FlashX`○,`GLM-4.7-Flash`○,`GLM-4.6`○,`GLM-4.5-Air`○,`GLM-4.5`○,`GLM-4.6V`○,`GLM-4.6V-Flash`○,`GLM-4.6V-FlashX`○,`GLM-4.1V-Thinking-FlashX`○,`GLM-4.1V-Thinking-Flash`○,`GLM-4-FlashX-250414`○,`GLM-4-Flash-250414`○,`GLM-4V-Flash`○,`codegeex-4`○,`charglm-4`○,`emohaa`○ |
| PixCode                          | Account Provider | `account:pixcode-*`              | Fixed by Planentry Point                                 | Individual/team: `GLM-5.3` ★, `GLM-5.3-Flash` ★; Keep their lists at start/run                                                                                                                                                                                                                                                                                                                   |
| account provider                 | Account Provider | `account:pixcode-*`              | Fixed by Planentry Point                                 | Individual/team: `GLM-5.3` ★, `GLM-5.3-Flash` ★; Keep their lists at start/run                                                                                                                                                                                                                                                                                                                   |
| Kimi                             | API Template     | `moonshot-kimi`                  | `https://api.moonshot.cn/anthropic`                      | `kimi-k3`★, `kimi-k2.7-code`★, `kimi-k2.6`★, `k3`○, `k3-256k`○, `kimi-k2.5`○, `moonshot-v1-8k`○, `moonshot-v1-32k`○, `moons hot-v1-128k`○, `moonshot-v1-8k-vision-preview`○, `moonshot-v1-32k-vision-preview`○, `moonshot-v1-128k-vision-preview`○                                                                                                                                               |
| MiniMax                          | API Template     | `minimax`                        | `https://api.minimaxi.com/anthropic`                     | `MiniMax-M3`★, `MiniMax-M2.7`★, `MiniMax-M2.7-highspeed`★, `MiniMax-M2.5`○, `MiniMax-M2.5-highspeed`○, `MiniMax-M2.1`○, `MiniMax-M2.1-highspeed`○, `MiniMax-M2`○                                                                                                                                                                                                                                 |
| DeepSeek                         | API Template     | `deepseek`                       | `https://api.deepseek.com/anthropic`                     | `deepseek-flash`★, `deepseek-v4-pro`★, `deepseek-v4-flash`○                                                                                                                                                                                                                                                                                                                                      |
| Alibaba Cloud (China)            | API Template     | `qwen-alibaba-model-studio-cn`   | `https://dashscope.aliyuncs.com/apps/anthropic`          | `qwen3.8-max`★, `qwen3.8-flash`★, `qwen3.5-plus`○, `qwen3.5-flash`○, `qwen3-max`○, `qwen-plus`○, `qwen-flash`○, `qwen3-vl-plus`○                                                                                                                                                                                                                                                                 |
| Alibaba Cloud (Global)           | API Template     | `qwen-alibaba-model-studio-intl` | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen3.8-max`★, `qwen3.8-flash`★, `qwen3.5-plus`○, `qwen3.5-flash`○, `qwen3-max`○, `qwen-plus`○, `qwen-flash`○, `qwen3-vl-plus`○                                                                                                                                                                                                                                                                 |
| Xiaomi MiMo                      | API Template     | `xiaomi-mimo`                    | `https://api.xiaomimimo.com/anthropic`                   | `mimo-v2.5-pro`★, `mimo-v2.5`★, `mimo-v2-pro`○, `mimo-v2-omni`○, `mimo-v2-flash`○                                                                                                                                                                                                                                                                                                                |
| OpenAI                           | API Template     | `openai`                         | `https://api.openai.com/v1`                              | `gpt-6-astra`★, `gpt-5.6-sol`★, `gpt-5.6-terra`★, `gpt-5.6-luna`★, `gpt-5.6`○, `gpt-5.3-codex`○                                                                                                                                                                                                                                                                                                  |
| Anthropic                        | API Template     | `anthropic`                      | `https://api.anthropic.com/v1`                           | `claude-fable-5-1`★, `claude-fable-5`★, `claude-opus-5`★, `claude-sonnet-5`★, `claude-haiku-4-5-20251001`★                                                                                                                                                                                                                                                                                       |
| xAI                              | API Template     | `xai`                            | `https://api.x.ai/v1`                                    | `grok-4.6`★,`grok-build-0.1`★,`grok-4.3`○                                                                                                                                                                                                                                                                                                                                                        |

`★` stands for focused maintenance, defaultenable; `○` stands for general maintenance, defaultclose.

### OpenRouter

OpenRouter is a common API template, currently using `templateId=openrouter`. The official template is unified with Anthropic Messages, and the Base URL is `https://openrouter.ai/api`. This round assumes that the maintenance models in the list support the entry point, and that the OpenRouter Chat/Responses template is not rebuilt; the next Todo will only be re-opened when there is clear contradiction in the future.

The model range covers all maintenance models of the common API Templates in this list, and is included as long as OpenRouter current is actually available, rather than just select a few models. Each upstream provider has at least one default-enable model, and other models of the same provider have default-close general maintenance. OpenRouter's own full-volume dynamic directory is not copied into Builtin Config, and models not included in the PixCode maintenance range are still used by users through custom providers.

OpenRouter's model ID is registered according to the actual return value. For example, a current may appear as `openai/gpt-5.6-sol`, which corresponds to the upstream `gpt-5.6-sol`; this is just the naming fact of OpenRouter, not the general format of all pool providers, nor does it require the front-end to be stripped when running. OpenRouter's configuration is maintained independently, with no option configuration or capability from upstream providers.

Currenttarget maintenance list (s) are sorted by upstream provider according to the following: 2026-09-04

List only registers model IDs that can be used directly for ordinary conversations/Agent requests; batch variables such as `:batch` returned by OpenRouter are not registered separately as model members, and variables that affect actual routing or billing, such as `:free`, are only alternatively registered when they require separate configuration.

- OpenAI: `openai/gpt-6-astra`★, `openai/gpt-5.6-sol`★, `openai/gpt-5.6-terra`★, `openai/gpt-5.6-luna`★, `openai/gpt-5.3-codex`○;
- Anthropic: `anthropic/claude-fable-5.1`★, `anthropic/claude-fable-5`★, `anthropic/claude-opus-5`★, `anthropic/claude-sonnet-5`★, `anthropic/claude-haiku-4.5`★, `anthropic/claude-opus-4.8`○, `anthropic/claude-opus-4.7`○, `anthropic/claude-opus-4.6`○, `anthropic/claude-opus-4.5`○, `anthropic/claude-sonnet-4.6`○, `anthropic/claude-sonnet-4.5`○;
- DeepSeek: `deepseek/deepseek-v4-pro`★, `deepseek/deepseek-v4-flash`★;
- Moonshot: `moonshotai/kimi-k3`★, `moonshotai/kimi-k2.7-code`○, `moonshotai/kimi-k2.6`○, `moonshotai/kimi-k2.5`○;
- Z.AI: `z-ai/glm-5.3`★, `z-ai/glm-5.3-flash`★, `z-ai/glm-5.2`○, `z-ai/glm-5.1`○, `z-ai/glm-5v-turbo`○, `z-ai/glm-5`○, `z-ai/glm-5-turbo`○, `z-ai/glm-4.7`○, `z-ai/glm-4.7-flash`○, `z-ai/glm-4.6`○, `z-ai/glm-4.6v`○, `z-ai/glm-4.5-air`○, `z-ai/glm-4.5`○;
- Qwen: `qwen/qwen3.8-max`★, `qwen/qwen3.8-flash`★, `qwen/qwen3.7-max`○, `qwen/qwen3.7-plus`○, `qwen/qwen3.7-flash`○, `qwen/qwen3.6-plus`○, `qwen/qwen3.6-flash`○, `qwen/qwen3.5-plus-20260420`○;
- MiniMax: `minimax/minimax-m3`★, `minimax/minimax-m2.7`○, `minimax/minimax-m2.5`○;
- Xiaomi MiMo: `xiaomi/mimo-v2.5-pro`★, `xiaomi/mimo-v2.5`★;
- xAI: `x-ai/grok-4.6`★, `x-ai/grok-build-0.1`○, `x-ai/grok-4.3`○.

### OpenCode Zen

OpenCode is the OpenCode Zen API, not the OpenCode Agent runtime. Zen uses the same site `https://opencode.ai/zen/v1`, but the model is divided into three templates according to the official Endpoint/Schema:

- `opencode-zen-responses`: GPT 5.6 Sol,Terra,Luna, and other GPT Responses models;
- `opencode-zen-messages`: Claude, Qwen and others Anthropic Messages model;
- `opencode-zen-chat`: Free Chat models for Kimi, DeepSeek, MiniMax, GLM and Zen

OpenCode Zen's maintenance coverage covers all models that are still valid in the official model list, not bypassing other brands because there is already a brand's core model. Each upstream brand entered the list has at least one default-enable model, and other official models of the same brand are generally maintained, defaultclose. The current target list is open by protocol:

- Responses: `gpt-6-astra`★, `gpt-5.6-sol`★, `gpt-5.6-terra`★, `gpt-5.6-luna`★, `gpt-5.5`○, `gpt-5.5-pro`○, `gpt-5.4`○, `gpt-5.4-pro`○, `gpt-5.4-mini`○, `gpt-5.4-nano`○, `gpt-5.3-codex`○, `gpt-5.3-codex-spark`○, `gpt-5.2`○, `gpt-5.1`○;
- Anthropic Messages: `claude-fable-5-1`★, `claude-fable-5`★, `claude-opus-5`★, `claude-sonnet-5`★, `claude-haiku-4-5`○, `claude-opus-4-8`○, `claude-opus-4-7`○, `claude-opus-4-6`○, `claude-opus-4-5`○, `claude-sonnet-4-6`○, `claude-sonnet-4-5`○; Qwen: `qwen3.7-max`★, `qwen3.7-plus`○, `qwen3.6-plus`○, `qwen3.5-plus`○;
- OpenAI-compatible Chat: `kimi-k3`★, `minimax-m3`★, `minimax-m2.7`○, `deepseek-v4-pro`★, `deepseek-v4-flash`○, `glm-5.2`★, `glm-5.1`○, `big-pickle`★, `mimo-v2.5-free`★, `hy3-free`○, `ling-3.0-flash-fin-free`○, `nemotron-3-ultra-free`○, `nemotron-3.5-lightning-free`○, `muse-spark-1.2-contributor-free`○.

The following is a list of PixCode maintenance, not Zen's full-volume dynamic directory; the final threshold is the official `/zen/v1/models` return value and the protocolverifyresult before official writing.

PixCode, account provider, Kimi, MiniMax and Qwen's codes generally maintain the codes model with the official available model list at the time of implementation of their respective API entry points; if an ID is no longer accepted by that entry point, it is deleted from the table and the corresponding template. The service provider's website does not maintain the history of the service.

## Delete the scope

- Account providers Individual/Team Account and Manual Coding Plan Templates preset only `GLM-5.3`, `GLM-5.3-Flash`; do not delete other model rules or user-saved selections.
- The Common Account Providers API template retains other official GLM models in maintenance, non-focused member defaultclose; do not confuse it with the Coding Plan API as an entry point.
- Kimi delete `moonshot-v1-*`; K 2.5 / K 2.6 is generally maintained as long as the official API supports it, not deleted directly due to older versions.
- MiniMax delete M 2.1 and earlier models; M 2.7 / M 2.5 is still listed in the official release document as a general maintenance candidate reserve.
- MiMo delete `mimo-v2-pro`, `mimo-v2-omni`, `mimo-v2-flash`; the old models have been officially announced for retirement from 2026-06-30, with the migration target being the V 2.5 series.
- Anthropic delete has been retired Claude 3.x, Sonnet 4, Opus 4 and Opus 4.1; Opus 4.8 / 4.7, Sonnet 4.6 and others are still in general maintenance.

## The border of this round

- This round modifies the Template Members and Model Rules of the existing Builtin Provider and incorporates two common API entry points for OpenRouter, OpenCode Zen, and the following table.
- Azure, Volcano Ark, AWS Bedrock are still handled separately by Todo 22, without writing the entry point table for this round.
- Google Gemini continue is independent of the native API Schema and is not included in this table.
- Providermodel does not appear in the table, does not enter the Builtin Template; users can still fill in the custom Provider by themselves.

### List quality of OpenRouter / OpenCode

- OpenRouter is a dynamic aggregation directory that does not copy its full-length directory to Builtin Config; nor does it do a narrow selection covering only a few brands. The maintenance set is a cross between the upstream model set that has been maintained in the tabletop and the model that is actually provided by OpenRouter current: all of the maintenance models are included as long as they are provided by OpenRouter; each model has at least one selection of default faultenable, while the rest of the models are generally maintained, defaultclose. The common API Template provider in this table is the one that is not counting the same account provider over and over again. Save the original ID of the backpack containing `/`, `:free`, etc.
- The model list of OpenRouter is registered according to the model ID it actually returns; in the current example, upstream `gpt-5.6-sol` corresponds to `openai/gpt-5.6-sol`, but this is just the fact that OpenRouter is named, not the general format of all pooling providers, nor does it require ID stripping when running. Model Rule and Model+API Rule can be used to express known variables in a front-back mode, while Template Model, Provider Model and Site Rule do not use this model conjugation. Model sets are a closed maintenance range of slow-updates, which adds a clear `modelMatch` rule when new or renamed.
- The official model of OpenCode Zen uses the same site, but different models are actually distributed in the three Endpoint/Schema categories of Responses, Anthropic Messages, OpenAI-compatible Chat. The current `ProviderTemplate`'s `api.type` is single-valued, so the list is first registered as three templates according to `responses`, `messages`, `chat`; when implemented, the model of the different Schema is not disguised as a fixed template, nor is a temporary field extended before type design.
- The model list for OpenCode is based on Zen's official `/zen/v1/models` and documentation; the table ⁇ /0 only expresses the defaultenable policy for PixCode, not Zen's billing or recommendation ranking.
- The maintenance set of OpenCode Zen covers models that are still valid in its official model list, without omitting other brands because one brand already has a focused model; each upstream brand with a model entering the list has at least one default model, while the rest of the official models generally maintain, defaultclose.

## Based on data

- [Z.AI Models](https://docs.z.ai/guides/overview/overview)
- [Kimi Code Models](https://www.kimi.com/code/docs/en/kimi-code/models.html)
- [DeepSeek Models](https://api-docs.deepseek.com/quick_start/pricing/)
- [Alibaba Model Studio Models](https://help.aliyun.com/en/model-studio/models)
- [Xiaomi MiMo API Models](https://mimo.mi.com/docs/en-US/quick-start/model)
- [OpenAI Models](https://platform.openai.com/docs/models/gpt-4-turbo-and-gpt-4)
- [Anthropic Model Deprecations](https://docs.anthropic.com/en/docs/about-claude/model-deprecations)
- [MiniMax Model Releases](https://platform.minimaxi.com/docs/release-notes/models)
- [xAI Grok 4.6](https://docs.x.ai/developers/grok-4-6)
- [OpenRouter Models](https://openrouter.ai/docs/guides/overview/models)
- [OpenRouter Models API](https://openrouter.ai/docs/api/api-reference/models/get-models)
- [OpenCode Zen](https://dev.opencode.ai/docs/zen)
