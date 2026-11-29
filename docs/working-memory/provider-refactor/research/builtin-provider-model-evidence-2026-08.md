# Built-in Provider Promotes model and Capability Evidence (2026 - 08)

> state: Initial revision 4 release proof; 2026-09-01 has added Kimi multi-mode correction
>
> Designed by: [`pixcode-builtin-provider-config.md`](../design/registry/pixcode-builtin-provider-config.md)

## 1. The evidence rule

This report is used only by recordreleaseers to maintain the basis of Built-in Config, and does not add evidence, confidence or provenance fields to Config when running. The facts were decided in the following order:

```text
PixCode Confirmed contract for products or services
          |
          v
Models API Real-time success response (if suppliers provide)
          |
          v
current official model/API Documentation
          |
          v
Conservative inference of third-party compatible scenarios
```

- The context, max output, input format and protocolcapability of the declaration can be entered into the corresponding Model/API/Endpoint Rule.
- Additional capability provided by the PixCode plan link is provided by the Provider-scoped Rule, which cannot reverse-write the original model fact.
- Models API documentation examples only demonstrate the response shape, not the real-time directory with current accessmaterials.
- The candidate model not listed on the official website can retain the rule for third-party compatible services; the target official Endpoint is not defaultenable until confirmed.
- The request to accept a field, ignore a content or not report, is not the same as the model consuming the input, nor is it a proof of capability.
- The JSON Output string or JSON Object is not the same as the strict JSON Schema; the current field `supportsJsonSchemaOutput` is only enabled on lines that have been proven to be strict Schema; the field renaming has been completed by Todo 74, which is taken over by Todo 39.

## 2. Manufacturers conclude the matrix

| Manufacturers           | The wheel is a unique model                            | Key official facts                                                                                                                                  | This wheel is defaultenable                                                                         | Major conservation items                                                                                                    |
| ----------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| GLM / account providers | `glm-5.3`, `glm-5.3-flash`, `glm-5v-turbo`             | 5.3 is the flagship of the text; 5.3 Flash native Text/Image/Video; 1 M context, 128 K output                                                       | The three of them.                                                                                  | 5.3 is not declared in the normal account API; old 5.x/ 4.x defaultclose                                                    |
| Coding Plan             | `GLM-5.3`, `GLM-5.3-Flash`, `GLM-5.2`, `GLM-5-Turbo`   | Individual/Team Static Members; Plan service provides members with Image/Video transcripts                                                          | The Four                                                                                            | No deduction Audio/PDF;Start is still restricted by account returns                                                         |
| Kimi                    | `kimi-k3`, `kimi-k2.7-code`, `kimi-k2.6`               | K 3 1 M and support Image/Video; K 2.7 Code 256 K and support Image/Video; K 2.6 256 K and support Text/Image/Video                                 | The three of them. `k3-256k` only support Image; alias with the old K 2.x/Moonshot V 1 defaultclose |
| MiniMax                 | `MiniMax-M3`, `MiniMax-M2.7`, `MiniMax-M2.7-highspeed` | M 3 is the current flagship, 1 M,Text/Image/Video, and explicitly supports the China region Anthropic/OpenAI Endpoint; real-time member directories |
| DeepSeek                | `deepseek-v4-flash`, `deepseek-v4-pro`                 | 1 M context ✓ 384 K output ✓ Text ✓ Tools ✓ Anthropic/ChatCompletions support; new version Pro/Flash support low/high/max                           | Both of them.                                                                                       | JSON Output is not distributed as Strict Schema; Strict Schema of Responses is handled separately by API/Endpoint           |
| Qwen                    | `qwen3.8-max`, `qwen3.8-flash`                         | 1 M context, 131072 output, Text/Image/Video, Tool; both support strict JSON Schema                                                                 | Both of them.                                                                                       | The old 3.5 / 3.x is retained but defaultclose; native search is not the same as application-side automaticenablesearchtool |
| MiMo                    | `mimo-v2.5-pro`, `mimo-v2.5`                           | Both 1 M/ 128 K; Pro for text; v 2.5 support Image/Video/Audio; the old v 2 series has been retired.                                                | Both of them.                                                                                       | Structured output is maintained by the current protocol; audio only enters static facts, not new round encoding entry point |
| OpenAI                  | `gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`         | 1.05 M/ 128 K, Text/Image,Tools, strict output; `gpt-5.6` is a Sol alias                                                                            | Three real IDs                                                                                      | alias with the old Codex defaultclose to avoid repeat entry points                                                          |
| Anthropic               | Fable 5, Opus 5, Sonnet 5, Haiku 4.5                   | All Text/Image/Tool; the first three are 1 M/ 128 K, Haiku 200 K/ 64 K                                                                              | Four unique levels                                                                                  | PDF is a Messages API document capability that preserves current facts; does not disseminate Video/Audio                    |
| xAI                     | `grok-4.6`,`grok-build-0.1`                            | 4.6 for Text/Image, 500 K, Tool, strict output; Build for 256 K coding file                                                                         | Both of them.                                                                                       | `grok-4.3` defaultclose                                                                                                     |

## 3. Account and Plan Visual boundaries

The standard account API must be separate from the coding plan:

```text
It's normal. Account API + glm-5.3
└─ The original Text;Image/Video=false

It's normal. Account API + glm-5.3-flash
└─ The original Text/Image/Video

Start / Individual / Team Plan
└─ Provider Services for its members Image/Video Transcribed
```

The normal Account API receives requests for images but does not report them, only indicating that the server endorses or ignores the content, and cannot prove that `glm-5.3` has vision. The wheel therefore retains its original visual capability as `false`. Plan's visual capability comes from the PixCode product line, and is a fact of service provider independence.

## 4. This round Provider members with initial order

The physical order of `builtinModelIds` follows the default enabled in the front, default disabled in the back. This is just the initial order of the releasefile, the new sorting system is not running, and the Personal `modelOrder` is still the user order after the user has dragged it.

- GLM API: 5.3, 5.3 Flash, 5 V Turbo in front and the rest of the history members in the back.
- Individual/Team: 5.3, 5.3 Flash, 5.2, 5-Turbo.
- The first is the KZQQAAQXZ, the KZQBBQXZ Code, the KZQCCQXZ is in front. 3 2.7 2.6
- MiniMax:M 3 is the first;M 2.7,M 2.7 Highspeed as the speeds that are still in normal service; the three are then defaultenable.
- Qwen: China and International Providers are starting with 3.8 Max, 3.8 Flash.
- MiMo: 2.5 Pro, 2.5 is in front.
- OpenAI: Sol, Terra, Luna in the front, alias and old models in the back.
- Anthropic: Four unique price/speed ranges are all enabled.
- XAI: 4.6 ⁇ Build in the front, 4.3 in the back.

## 5. Official media

- GLM: [Model overview](https://docs.anthropic.com/cn/guide/start/model-overview)
- Kimi: [API modelselection](https://www.kimi.ai/help/kimi-api/api-model-selection), [K 3 release description](https://www.kimi.com/news/kimi-k3), [K 2.7 Code model description](https://www.kimi.ai/resources/kimi-k2-7-code), [The Kimi Code model table](https://www.kimi.com/code/docs/en/kimi-code/models.html)
- MiniMax: [Model call](https://platform.minimaxi.com/docs/guides/text-generation), [Anthropic Models API](https://platform.minimaxi.com/docs/api-reference/models/anthropic/list-models), [OpenAI Models API](https://platform.minimaxi.com/docs/api-reference/models/openai/list-models)
- DeepSeek: [Model and price](https://api-docs.deepseek.com/quick_start/pricing/), [updatelog](https://api-docs.deepseek.com/updates/), [Responses API](https://api-docs.deepseek.com/api/create-response/)
- Qwen:[Qwen3.8 Max](https://help.aliyun.com/en/model-studio/qwen3-8-max),[Qwen3.8 Flash](https://help.aliyun.com/en/model-studio/qwen3-8-flash),[Structured Output](https://help.aliyun.com/en/model-studio/qwen-structured-output)
- MiMo: [Model overview](https://mimo.mi.com/docs/en-US/quick-start/model), [Audio Understanding](https://mimo.mi.com/docs/en-US/usage-guide/multimodal-understanding/audio-understanding)
- OpenAI: [Models](https://developers.openai.com/api/docs/models)
- Anthropic: [Models Overview](https://platform.claude.com/docs/en/models/overview)
- xAI:[Grok 4.6](https://docs.x.ai/developers/models/grok-4.6),[Structured Outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs)

## 6. It's not perfect with the next round of veriy

The goal of this round is to form a more credible release baseline than revision 3, without claiming to have completed Endpoint testing with real accessmaterials. The modelveriy API should be prioritized by calling the Models API of the manufacturer, and then verify the capability that the interface does not provide:

1. The modelist, alias and optional capability elements of each real Endpoint and current accessmaterials;
2. The three API Schema are Tool, Reasoning, MCS and Strict JSON Schema.
3. Image/Video/Audio/PDF is actually consumed, not just accepted or ignored;
4. Max output, default reasoning level and service end limits;
5. Automatic reporting of the official document and account product interface when the product is drifting.

The OpenAI-compatible Models API usually returns only as a basic; the Anthropic official Models API current also returns token limit, Image/PDF, Thinking, Effort and Structured Outputs capabilities. Third-party compatible services may only implement subset, and analysis and evidence acquisition must be done in the actual field and cannot be completed by protocol names.

## 7. 2026-09-01 Kimi proof corrected

This round of review of the discovery revision 4 refresh made the error of not recording the abstract of the file as a non-supporting file, and subsequent configuration continued this error. The current official data is clear:

- Kimi API model selection page declaration `kimi-k3` has native visual understanding; K 3 release information further clarifies native architecture understanding of text, images and video;
- The official FAQ of the Kimi K 2.7 Code is clear declaration Text,Image,Video input;
- The Kimi Code model table declaration `k3` supports Image/Video, while `k3-256k` only supports Image.

The revision 7 therefore corrects these three facts. When the capacity is reduced from the `true` released to `false`, there must be clear negative evidence or reproducible requestresult, and no further data absence can be used as a basis.
