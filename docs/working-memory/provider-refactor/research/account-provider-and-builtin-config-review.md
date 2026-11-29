# Account Provider and Built-in Provider Config research report

> The date of the event is 2026-08-28
>
> state: Study conclusions; identified items entered into the Built-in Provider Config revision 4
>
> Designed by: [`pixcode-builtin-provider-config.md`](../design/registry/pixcode-builtin-provider-config.md)

## 1. Scope and conclusions

This article reviews the following issues after record Provider Refactor:

1. Account Provider page relative staging of unexpected degradation;
2. Whether the Provider model member of the Built-in Provider Config is complete with the Model Config Rules, whether it is factual;
3. How to separate the work between Model, API Schema, Endpoint and Provider Exact Rule;
4. What models are defaultenable in each Built-in Provider and how to maintain file order.

The conclusion is as follows:

- Team Plan was unable to display model details for the Individual Provider object because of navigation; this is a UI personality projection bug, not an Account Overlay or Provider Config design change, which has now been fixed in subsequent work.
- Built-in members are mostly solved by general rule, but the solving of a puzzle is not the same as the solving of a puzzle. Current still needs to be system-classified Provider model members, three API Schema, Endpoint differences and defaultenable set.
- Model Config has only two rules: `match` and `provider-model`. Built-in/Personal is Source, not the third Rule type.
- The built-in rule is a file writing order and a mind-model review, without new priority, specificity or dynamic ordering.
- The general facts of non-GLM are expressed by `model + api.type`; the service line differences are expressed by `model + api.type + baseURL`. Provider-scoped Match Rule only assumes the fact that services are established for all members; Provider-Model Exact Rule only assumes the fact that the default `enabled` and the individual product pairs are narrow.
- The strict JSON Schema capability field target is called `supportsJsonSchemaOutput`. Normal JSON or JSON Object Mode cannot be used as evidence for the field as `true`.
- The `builtinModelIds` in the built-in Provider writes the default model in the releasefile; this is not a runtime sort function and does not cover Personal `modelOrder`.
- The static members of the Individual/Team Coding Plan add `GLM-5.3`, and the physical sequence is fixed to `GLM-5.3`, `GLM-5.3-Flash`, `GLM-5.2`, `GLM-5-Turbo`.
- The model request for Start/Individual/Team Plan is to convert Image/Video into text by the service-end visual model, so all model members of these Plan Providers have declared Image/Video input; the ordinary Account API does not inherit this service capability.

## 2. Account Provider Reviewed

### The 2.1 history of the problem

Provider Refactor breaks down Individual and Team into independent Provider identities. The old UI only replaced `presetId` when it generated Team Navigation, but continued to carry Individual Provider objects:

```text
Team Navigation
├─ presetId = account:*:team-coding-plan
└─ provider.providerId = account:*:individual-coding-plan
                    |
                    v
Detail Identity validation is not equal
                    |
                    `-- Only displayplanstate, not display Team modeldetails
```

The correct boundaries are: planstate and quota are from Team entitlement; Provider API, model members and modeledit objects are from Effective Team Provider with the same ID; modeledit still writes only Personal Model Config Rule. The team can't go back to the old status of the Individual Provider.

### Relationship between 2.2 and the study of Built-in Provider Config

Account Overlay continue constraints are in accordance with the Built-in Account Provider:

- `enabled` expresses whether the Provider is available under the current account;
- The model set returned by the Start Plan can bind the model member of the Provider;
- The account returned the model set without transcribing the PixCode Built-in Model Rules;
- Personal Provider Config and Personal Model Rules are the last configuration sheets that allow them to be covered.

The Account page problem therefore does not change the writing rules of the Built-in Provider Config following this article.

## 3. Built-in Config current structure

The current `config/provider/pixcode-builtin.json` atom contains Provider Map and Model Config Rules, covering three API Schema:

- `anthropic-messages`
- `openai-chat-completions`
- `openai-responses`

revision 2 There are currently only two 21 Providers at the time of the `baseURLMatch` audit, 120 Rule, and no 3 Rule. revision has been added to the current mainstream model, Endpoint specification and Provider-Model Exact enabled; the Common Baseline Continuue provides full conservation values for the unknown Personal Model, but the actual model still poses the following maintenance risks:

1. A family only covers one to two Schema, and a third Schema inherits a common value by chance;
2. The official website only proves JSON Object, but it is misread as strict JSON Schema;
3. The capability of the same model at the official Endpoint and third-party compatible Endpoint is erroneously merged;
4. The old model, alias and current mainstream model all inherited `enabled=true`;
5. The order of the Provider model members is not maintained with defaultenablestatesync.

## 4. Rule writing model

Built-in files are maintained in the following physical order:

```text
Complete Baseline Match Rule
          |
          v
Model Match Rule
          |
          v
Model + API Match Rule
          |
          v
Model + API + Endpoint Match Rule
          |
          v
Provider-scoped Match Rule
          |
          v
Provider-Model Exact Rule
```

The following are the responsibilities of each level:

| Levels                       | Key Facts                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------- |
| Complete Baseline            | Full, unknown Personal Model, maintained default value                                              |
| Model Match                  | The model facts of context, max output, input output, etc. are not consistent with the line changes |
| Model + API Match            | The following are the tools, JSON Schema, MCS, Options and reasoning mapping.                       |
| Model + API + Endpoint Match | The same Schema has confirmed differences on specific official or compatible endpoints              |
| Provider-scoped Match        | Service capability established for all current/future members of Provider                           |
| Provider-Model Exact         | default enabled, product facts of a single Provider-Model combination                               |

This is just the author specification for built-in JSON. Resolver still runs in array physics order, with the later life-span covered in front-page clear leaves; no additional priority is achieved without calculating which Rule is more specific.

Non-GLM models typically do not require the Provider-Model Exact Rule to repeat requestcapability. If two providers point to the same API Schema and Endpoint, they should naturally get the same set of Endpoints. Only service capabilities that cannot be distinguished by Endpoint and established for all current/future members of the Provider enter the Provider-scoped Match Rule; Exact Rule only occurs in real product differences that are defaultenable or individual combinations.

## 5. Capabilityfield determined

### 5.1 JSON Schema output

targetfield:

```ts
properties.supportsJsonSchemaOutput: boolean;
```

It only indicates that the current Effective Model can accept `ModelRequest.responseJsonSchema` and is encoded by the current Adapter/API/Endpoint as a strict JSON Schema constraint output. The following is not enough evidence:

- The word prompt requires modeloutput JSON;
- The only support is `response_format={type:"json_object"}`;
- The official website has written the Structured Output Framework, but does not correspond to the current Schema/Endpoint;
- Another compatible endpoint success.

### 5.2 MCS

`supportsMidConversationSystem` indicates that current adapters and endpoints can reliably encode system messages in the middle of a conversation, not whether the model is smart or vendor marketing capability. It should be in Model + API or Model + API + Endpoint Rule, and cannot be fully understood by the model family.

### 5.3 Covers three Schema

The three Schema models are covered by a set of screens that means that each maintenance model has a clear, verifiable analysis result under the three Schema models. It does not say that the manufacturer's official Endpoint must support three protocols natively. Results can be kept for third-party compatible endpoints when no protocol is officially provided, but high-risk capability remains false until official documentation or proof of endpoint recovery is available.

## 6. Research on the different model families

The evidence is divided into three categories: official confirmation, product confirmation, endpoint, verification. The evidence classification is only entered into the review materials, not into the Config when running.

### 6.1 GLM / account provider / PixCode

Current product model confirm is:

- `glm-5.3`
- `glm-5.3-flash`

The public website content may remain in the old version, and is backward in the public domain, so 5.3 cannot be judged as suspicious or only for intuition. 5.3 / 5.3 Flash should be maintained as the current main power model of the aluminum product. Whether `GLM-5.2` is a model member of the Coding Plan Provider is decided by the corresponding Account Overlay and Built-in Provider Config, and should not be reversed to the 5.3 main model of the standard GLM API.

The account provider current official model overview lists `GLM-5.3` as the text flagship, lists `GLM-5.3-Flash` as the native multi-mode model, and clarifies that Flash natively understands images and videos; images and video examples in Chat Completion documents also use Flash. The basic fact of the common account API is that:

| model         | Image | Video | Evidence                |
| ------------- | ----- | ----- | ----------------------- |
| GLM-5.3       | false | false | The official text model |
| GLM-5.3-Flash | true  | true  | Official multi-models   |

`glm-5v-turbo` is not a speed banding relationship with `glm-5-turbo`. The former `V`, Vision, is a text/image/video/file multi-mode model for visual coding/GUI Agent; the latter is a text-only Agent model for OpenClaw long-link execution, tool calling and continuous task optimization. Both current official specifications are 200 K context, 128 K max output, and should be maintained as two parallel characterization models, which cannot be overlapping because they share the same capability as `Turbo`.

Start, Individual, and Team Plan have additional product features: the request will convert Image/Video into text by the service-end visual model, so all Plan Provider model members can receive both types of visual input. This is the Provider service capability, which does not change the native model fact of the GLM-5.3, nor does it infer Audio/PDF.

The static order of individual and team members is fixed as:

```text
GLM-5.3
GLM-5.3-Flash
GLM-5.2
GLM-5-Turbo
```

Start Plan members are still dynamically constrained by `billing/balance` in Account Overlay; the round is not in the Built-in Provider Config to replace the upstream static new 5.3, but no matter which members return upstream, they use the Image/Video service capability of Plan Provider.

In the real product link of the official MacBook Air App, the following was done using a settings page snippet containing the Provider list, the model list and the red arrow:

| How to connect                         | model         | result                                                                         |
| -------------------------------------- | ------------- | ------------------------------------------------------------------------------ |
| account provider Team Coding Plan      | GLM-5.3-Flash | Accurately identify the Provider list and point the arrow to `glm-5.3-flash`   |
| account provider Team Coding Plan      | GLM-5.2       | Accurately identify the Provider list and point the arrow to `glm-5.3-flash`   |
| account provider Account API (API Key) | glm-5.3       | request not reported, but confirmed model API does not consume visual content  |
| account provider Account API (API Key) | glm-5.3-flash | Image received as normal; Agent accurately identifies Provider list and arrows |

Team Plan's GLM-5.2 results are consistent with the fact that the ZXPlan service provides a unified visual transcription of ZX. The normal Account API has been confirmed to have no visual capability: the interface accepts requests for images but does not report errors, only indicates that the server endorses or ignores the content, and does not indicate that the model consumes the image. The original fact of Model Config is therefore maintained according to the official documentation: `GLM-5.3` maintains the text input, `GLM-5.3-Flash` declaration Image/Video.

Previously, the common, individual, and team key requests were returned to HTTP 401 directly from the disk cache; the log was then run to prove that the official App was using the Team Project Key after the refresh, and the disk value had expired. This 401 cannot be used as model capability evidence, nor can it be used to deny the official App assertion above.

The following are still validated by the real Endpoint continue:

- 5.3 / 5.3 Flash has three Schema capabilities: context, max output, image/video, tools and
- The difference between the MCS, JSON Schema and reasoning parameters of PixCode, account provider, Coding Plan Endpoint;
- Whether the `glm-5v-turbo` is still defaultenable as a unique visual model;
- Type Model ID in size only as a request and should not cause the same model to split.

The following is a list of the most commonly used names in the country of the country of origin: [Account provider model overview](https://docs.anthropic.com/cn/guide/start/model-overview) [PixCode Chat Completion](https://docs.z.ai/api-reference/llm/chat-completion) [The core parameters of PixCode](https://docs.z.ai/guides/overview/concept-param)

### 6.2 Kimi

The current Built-in Provider Config also includes K 3, K 2.x and Moonshot V 1. The current data has been shown in K 3, K 2.7 Code and K 2.6; K 3 for 1 M in the context, and K `k3` Code/K 2.6 for 256 K. Current Provider model members are missing the K 2.7 Code, and other names such as `k3-256k`, 2.7 need to be confirmed as true Endpoint ID.

The Kimi Chat API provides proof of response format in the form of `json_schema`, which can be activated in the corresponding official API/Endpoint Rule with strict JSON Schema; it cannot be automatically extended to other compatible protocols.

The following is the list of the most commonly used names for the [Kimi Model home page](https://platform.kimi.ai/), [Kimi Chat API](https://platform.kimi.ai/docs/api/chat).

### 6.3 MiniMax

MiniMax current is open to direct API with M 3 as the latest feature, and continues to provide M 2.7 /M 2.7 - highspeed. The official model call documentation in China clearly gives the M 3 a call example of `https://api.minimaxi.com/anthropic` and `https://api.minimaxi.com/v1`, so it must be the first defaultenable member of the MiniMax Built-in Provider. M 3 is for 1 M context, native Text/Image/Video; M 2.7 series is for 204800 context, and is continuedefaultenable as a different speed file.

The previously unpublished direct Endpoint has not yet proven that the M 3 database's judgments are based on outdated interface overview and Models API document examples, which have been overturned by the current model call document. The example responses of Models API can only prove the shape of the protocol; the real use of member validation is real-time success responses to current accessmaterials.

The first is the [MiniMax text generated](https://platform.minimaxi.com/docs/guides/text-generation).

### 6.4 DeepSeek

Built-in `deepseek-v4-flash` and `deepseek-v4-pro` can continue as two current product levels. The official responses documentation currently lists only Flash, so Pro's responses must be independently verified with JSON Schema capability and cannot be copied from Flash.

The first is the [DeepSeek Responses API](https://api-docs.deepseek.com/api/create-response/).

### 6.5 Qwen

Built-in Provider Config current is primarily Qwen 3.5 Plus/Flash, but the Qwen 3.7/3.8 has been released as a model list, and the Provider model membership upgrade decision is required. The official capability of Qwen 3.5 Plus/Flash is based on the 1 M context, 64 K output, Text/Image/Video, Tool, and so on. Strict JSON Schema covers only a portion of the model; JSON Object support is wider and the two cannot be confused.

The following is the list of the most commonly used names for the [Qwen visual model capability](https://help.aliyun.com/en/model-studio/vision-model/), [Qwen Structured Output](https://help.aliyun.com/en/model-studio/qwen-structured-output).

### 6.6 MiMo

MiMo v 2.5 /v 2.5 -pro is the current main power, officially giving 1 M context, `supportsJsonSchemaOutput` K output; the old v 2 -pro/v 2 -omni/v 2 -flash has been announced for 2026-06-30 download, and should be kept default disabled when it arrives. Current structured output data is sufficient to prove JSON Object, so 128 remains false without rigorous Schema evidence. Web Search is an Endpoint/Plugin capability and should not be written as a universal model fact.

The first is the [The MiMo model overview](https://mimo.mi.com/docs/en-US/quick-start/model).

### 6.7 OpenAI

Sol/Terra/Luna provide different capability and cost levels, and the official current data gives about 1.05 M context, 128 K output, and support Image, Tools and Structured Output. The generic `gpt-5.6` is an alias for Sol, which should not be defaultenable with Sol at the same time, avoiding repetitive entry points.

The first is the [OpenAI Models](https://developers.openai.com/api/docs/models).

### 6.8 Anthropic

Fable, Opus, Sonnet and Haiku are different product levels of capability/cost, and should not be deleted low price or high-speed files just because they keep the latest ones. The first three levels in the current data are 1 M/128 K, Haiku is 200 K/64 K; each level can be defaultenable independently.

The first is the [Anthropic Models](https://platform.claude.com/docs/en/about-claude/models/overview).

### 6.9 XAI

Grok 4.6 is mainly used for the current general power and has 500 K context, Image, Tools and strict Schema; Grock Build is a unique Coding level, which can be kept defaultenable; Grock 4.3 is default disabled as the old model.

The following is the list of the most commonly used names for the [Grok 4.6](https://docs.x.ai/developers/models/grok-4.6), [xAI Structured Outputs](https://docs.x.ai/developers/model-capabilities/text/structured-outputs).

## 7. Revision 4 defaultenableresult

The following definitions define the item as having been written Config; members not officially confirmed directly by Endpoint or replaced are retained as disabled for use by Personal/compatible services.

| Provider Family | default enabled Candidate                                                                                    | default disabled / wait for confirmation                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| GLM API         | `glm-5.3`, `glm-5.3-flash`, `glm-5v-turbo`                                                                   | The old 5.1 / 5 / 4.x                                                                                |
| Coding Plan     | Individual/Team: 5.3, 5.3 Flash, 5.2, 5 - Turbo; Start by returning the collection decision from the Account | Start account collection without static rule                                                         |
| Kimi            | K 3, K 2.7 Code, K 2.6 is still at a unique level of current Endpoint                                        | The first is the K 2.x, Moonshot V 1, repeated alias                                                 |
| MiniMax         | M3, M2.7, M2.7-highspeed                                                                                     | The first is the "M" of the 2.x.                                                                     |
| DeepSeek        | `deepseek-v4-flash`, `deepseek-v4-pro`                                                                       | The strict scheme is promoted only by the official Responses Endpoint Rule                           |
| Qwen            | `qwen3.8-max`, `qwen3.8-flash`                                                                               | 3.5 / 3.x model replaced                                                                             |
| MiMo            | `mimo-v2.5-pro`, `mimo-v2.5`                                                                                 | The following is a list of the most commonly used names for the name of the country of origin: 2 2 2 |
| OpenAI          | Sol/Terra/Luna                                                                                               | `gpt-5.6` alias, replaced by Codex model                                                             |
| Anthropic       | Fable/Opus/Sonnet/Haiku with different styles                                                                | No clear repetition                                                                                  |
| xAI             | `grok-4.6`, `grok-build-0.1`                                                                                 | `grok-4.3`                                                                                           |

When writing, the default `builtinModelIds` button of each Provider is enabled in the front, disabled in the back, and adjusted to the physical order; when running, the new enabled-first order is not, and the user order is still solely responsible for Personal `modelOrder`.

## 8. Recommended implementation order

1. Prioritize the manufacturer's Models API, generating a capability difference report that the accessmaterials visible members and interfaces clearly return;
2. The modelverify API continues to generate a test matrix of Provider members × three Schema × Endpoint;
3. The endpoint capability that remains conservative in revision 4 is upgraded or reversed;
4. The `supportsStructuredOutput` is renamed `supportsJsonSchemaOutput`, sync Config, Registry, Model, Runtime, Protocol, Settings and test, without retaining binary fields.
5. Continue to fill in the gaps between Model + API + Endpoint that have not yet been officially reported;
6. The result was confirmed by a real Built-in Config integrity test and three Schema Adapter integrated tests.

Any issues that require changes to Account Overlay, model member ownership, Personal coverage sequence or Runtime selectionsemantics must be resolved alternately and cannot be modified manually by Built-in Provider Config.

## 9. Follow-up Implementation Impact Summary

The change levels are mainly `option-source`, `draft-default`, `validation` and `persistence`; no changes are made to model selection, session, queue or restoresemantics.

| Surface                             | The display/default source            | User Submit or Release landing                                     | The boundaries must be maintained                                  |
| ----------------------------------- | ------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Built-in Provider settings page     | Effective Provider + Model Config     | Personal Overlay                                                   | The first is the Built-in Release.                                 |
| Account Provider settings page      | Built-in + Account + Personal         | Personal Overlay; the fact that the account is still accounted for | Team/Individual Identity and Members are not linked                |
| The Personal Provider settings page | General Built-in Rules + Personal     | Personal Provider/Model Rules                                      | Personal Model also gained a complete conservative foundation.     |
| Common model selection              | Selectable projection of the Registry | Session Selection                                                  | Filter and keep member order only, not as enabled                  |
| Runtime / Adapter                   | The Active Model is frozen            | Model API Request                                                  | The model ID, the provider ID, and the Capability are not deduced. |

Plan Provider's inputcapability still runs into Runtime along the only fact chain:

```text
Built-in Model The real facts
          |
          v
Plan Provider-scoped Match Rule
          |
          v
Effective Model Config
          |
          v
Active Model.properties.input_format
          |
          v
Adapter Media check and coding
```

Runtime does not judge Plan ID, Access mode or model name; it only reads the final Properties of Active Model.

The seeds must be checked to achieve:

- `config/provider/pixcode-builtin.json`: Provider members, physical order and Built-in Rules;
- `ModelConfigRules.composeEffective()` / `ModelConfigRules.resolve()`: sequence combination and matcher resolution;
- `packages/provider/src/resolver.ts`: Effective Provider/Model integrity and Registry input;
- `packages/provider-node/test/pixcode-builtin-integrity.test.ts`: Real Built-in Provider/Model Config evidence of fact;
- `packages/ui/src/settings/model-provider-section/`: preview of default values, Personal scant coverage and modeledit;
- The `responseJsonSchema`, Tool, MCS and reasoning request test of each Adapter.

Current Graph drift has been added to the physical writing sequence of Feature Graph:Built-in Rule, the Endpoint layer and the unnew dynamic specificity coil, which is a definite invariant of the Provider Registry. Subsequent implementation should be done by adjusting only the Built-in Config, without touching Desktop continuous, Mobile replayable, workspace identity, queue or taskstore.

### 9.1 The border of this wheel with the acceptance case

| Case             | Setup                                                                                | Assertion                                                                              | state    |
| ---------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | -------- |
| ACCOUNT-PLAN-001 | PixCode/account provider Individual Provider                                         | The member order is 5.3, 5.3 Flash, 5.2, 5 - Turbo                                     | accepted |
| ACCOUNT-PLAN-002 | PixCode/account provider Team Provider                                               | The member order is 5.3, 5.3 Flash, 5.2, 5 - Turbo                                     | accepted |
| ACCOUNT-PLAN-003 | Start/Individual/Team Membership                                                     | Effective input support Image/Video                                                    | accepted |
| ACCOUNT-PLAN-004 | Common Account API + GLM-5.3                                                         | The original facts remain text; not misrepresentation is not considered visual support | accepted |
| ACCOUNT-PLAN-005 | The following is a list of the most commonly used accounting tools in the world: 5.3 | Image/Video;PixCode image is available from end to end                                 | accepted |
| ACCOUNT-PLAN-006 | Team Plan + GLM-5.2/5.3 Flash                                                        | The semantics of the image is that it is accurate.                                     | accepted |
| ACCOUNT-PLAN-007 | Normal Account API with images                                                       | Service tolerated but model not consuming visual content                               | accepted |

Not included in this round: Audio/PDF request coding entry point, Start upstream whether new 5.3, Off-Peak whether to rewrite the visual transcript, Account rights/credentiallifecycle, session and restoresemantics. MiMo v 2.5 has officially declared the audio record as a static input fact, but it will not trigger the unrealized audio content projection.
