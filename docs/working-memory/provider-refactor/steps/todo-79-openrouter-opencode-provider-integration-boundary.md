# Todo 79: OpenRouter / OpenCode Provider Access to the Border with the Existing Bases

> State: Completed (Builtin template first round access)
>
> The date of the event is 2026-09-04
>
> Source: From the OpenRouter/OpenCode Zen chapter migration of Todo 22; Toodo 22 continue to support other providers such as Azure, Volcano Ark, AWS Bedrock and others.

## 1. Current is already underway

### OpenRouter Model ID

OpenRouter's model ID is saved in a structured `providerId + modelId` in a normal string. IDs containing `/` or `:free` (e.g. `vendor/model:free`) should not be demolished into Provider, slugged or rewritten. The existing OpenRouter pseudonym model E 2 E has covered the save and restore boundaries.

### OpenRouter Attribution

`packages/shared/src/openrouter-attribution.ts` has been identified by the final `baseURL` OpenRouter: the protocol must be HTTPS, the host for `openrouter.ai` or its subdomain. The following is a list of the most common causes of death in the United States.

```text
X-OpenRouter-Title: PixCode
X-OpenRouter-Categories: programming-app
```

The infrastructure covers modelrequest, connectiontest, repo Wiki/Git submitrequest and bootstrap Provider headers; it does not represent that OpenRouter has completed Built-in Template access.

### OpenCode Model ID

`packages/shared/src/opencode-model-id.ts` is not affiliated with OpenRouter. It only generates a stable running ID for the Custommodel of OpenCode Agent:

```text
<provider-slug>-<provider-hash>/<modelName>
```

It is used to avoid conflicts of model IDs between different custom providers.

## 2. OpenRouter Built-in Template First round access

The maintenance member is assigned [`Builtin Provider Maintaining the list`](../design-v2/builtin-provider-inventory.md). OpenRouter is not only accessed by a few representative models, but the entire maintenance model of the common API templates in this table: an upstream model is included in the OpenRouter Template as long as the current is provided by OpenRouter; the account provider of the same provider does not repeat the calculations. Each of the three models is at least one defaultenable, the rest is general maintenance, defaultclose. OpenRouter has not yet copied its own full-volume dynamic directory, and modelcontinue that is not included in the PixCode maintenance range is used by users through custom providers.

The list of OpenRouter models refers to the maintenance models of the upstream API Templates in this table. An actual naming example of current OpenRouter is the upstream model ID `gpt-5.6-sol` corresponding to `openai/gpt-5.6-sol`; this is just the fact that the model member and naming of OpenRouter is not the general format of all aggregation providers, nor is it configuration duplication or ID conversion when running. OpenRouter still needs to maintain a separate Model/API/Site configuration for its model members, as the assembly site may change the protocolfield, capability and parameter mapping.

OpenRouter also provides Chat Completions,Responses and Anthropic Messages entry points. According to the project unification principle, the official template is unified using the Anthropic Messages protocol, the template display name is `OpenRouter`. In the absence of clear information indicating that a maintenance model cannot use Anthropic Messages, the default assumes that the maintenance model in the list supports the entry point; this round does not create an OpenRouter template for Chat or Responses, nor does it actively disassemble due to the lack of model-level protocol instructions.

The public documentation can confirmmentry points exist, but cannot directly give a complete model of the model that can only use the Schema list: Chat Completions documents describe the model that can be used with OpenRouter, Anthropic Messages documents list PDF, tools and `output_config`, and Anthropic semantics; Models API provides the `supported_parameters` model, and other interfaces for model-query endpoints. They are not a model that can directly replace requestverify with a Schema matrix. The round therefore uses a clear product assumption: the list model is unified into the Anthropic template, and the not-for-profit documentation does not explicitly explain the non-supporting bias. The next Todo will be discussed in the future only when there is clear contradiction.

- confirm API Schema, Endpoint, authentication and recommend model members publicly;
- Keep the Model ID containing `/`, `:free` in the ModelSelection, Registry, Runtime and persistence semantics;
- confirm the reasoning, tool call, JSON Schema, web search, usage and flow response of the Anthropic entry point;
- To write Provider Site Config to OpenRouter site differences, instead of encoding the cluster site capability hard to Model baseline;
- Complete the Anthropic template and connectiontest smoke tests on a representative real request; do not decide whether to disassemble the template by modelverifyresult.

## 3. OpenCode Zen Built-in Template first round access

OpenCode is the OpenCode Zen API, not the OpenCode Agent runtime. OpenCode Zen is also included in the Builtin maintenance list and covers models that are still valid in the official model list; other brands cannot be omitted because there is already a brand's focus model. The general principle of maintaining the list of Builtin Provider is that of priority maintenance/general maintenance levels. The official form display is simultaneously available under the same Zen Base URL:

```text
Responses              gpt-5.6-sol / gpt-5.6-terra / gpt-5.6-luna / GPT Series
Anthropic Messages     claude-opus-5 / claude-sonnet-5 / qwen3.7-max I'm going to wait.
OpenAI-compatible Chat kimi-k3 / deepseek-v4-* / minimax-m3 / glm-5.2 I'm going to wait.
```

The current ProviderTemplate API configuration is single-valued. Zen models that can use Anthropic Messages are preferred to `opencode-zen-messages`; only support Responses or OpenAI-compatible Chat models are preferred to `opencode-zen-responses` or `opencode-zen-chat` respectively. When implemented, models of different Schema cannot be embedded in a fixed template, nor can each model be created in a temporary API field; if subsequent discovery must share a site bucket, then a separate type design is proposed. Maintenance members and defaultenable policies are listed by: each upstream brand entered the list has at least one defaultenable model; other official models of the same brand have general maintenance, defaultclose.

- confirm OpenCode Zen's API Schema, Endpoint, authentication and modeldirectory;
- To separate the running ID of OpenCode Agent from the `modelId` semantics of Provider Config;
- confirm reasoning, tool call, JSON Schema, usage and streamlined response contracts;
- Complete the Built-in Template, Access, Model Config and the actual requestverify.

## 4. Border and non-target

- Current only completes maintenance and border access registration, and does not disguise OpenRouter or OpenCode Zen as a completed Built-in Provider;
- Model ID is not reused in OpenRouter when OpenCode is running;
- The model capability of OpenRouter is inferred because there is no attribution header;
- This Todo does not include Google Gemini native Schema, Azure, Volcano Ark or AWS Bedrock.

## 5. Relation to the history of Todo

- Todo 22 was originally a chapter of OpenRouter/OpenCode Zen migration to this Todo; Toto 22 continue to retain the independent access plans of other Providers.
- The Builtin Config sublayer of Todo 76 is used in the following Todo:Model baseline → Model + API Schema → Provider Site → Template Model → Provider Model → Personal Provider Instance.

## 6. Based on data

- [OpenRouter Models](https://openrouter.ai/docs/guides/overview/models)
- [OpenRouter Models API](https://openrouter.ai/docs/api/api-reference/models/get-models)
- [OpenCode Zen](https://dev.opencode.ai/docs/zen)

## The first is the implementation of the 2026-09-04 record.

### The name was changed to 2026-09-15)

- At user's request, the English name in the OpenRouter template is unified to `OpenRouter`, removing the `(Anthropic)` backing; the template card and prompt are named with the same configuration name.
- The output configuration is the only edit source, and the test configuration is generated by the existing sync script; it does not change the `openrouter` template ID, Anthropic Messages protocol, URL, model and reasoning mapping.
- The personal name of the createprovider is not migrated; other template names such as OpenCode remain unchanged.
- verify:new name assert red 2 item, modified OpenRouter contract single-test 16 item passed; Pro browser narrow screen Chinese light/wide screen English dark both Veriy card and pending prompt passed. The root directory typecheck, the desktop typecheck: e 2 e, the configurationsynccheck, the lint 0 error, is passed. Browser pending does not replace full Electron/cell phone remote acceptance. 42
- The following is the history naming record of the first implementation.

- new independent `openrouter` Template, fixed using `OpenRouter (Anthropic)` and `https://openrouter.ai/api`; model ID by the actual name of the assembly site save, without depriving the provider of the frontend, and no longer using upstream Runtime configuration.
- `opencode-zen-responses`, `opencode-zen-messages`, `opencode-zen-chat` three templates, each corresponding to three protocol centers of Zen; different protocols from the same site are no longer mixed into one Provider Template.
- OpenRouter and members of the OpenCode model are registered by maintenance list, the primary members are defaultenable, the rest are general maintenance, defaultclose; each member has a separate `template-model` record and minimum complete outputlimit configuration.
- The new Builtin Integrity Test confirms the template's independent API configuration, model members and Registry Provider sequence; the relevant Provider Node test is passed, `pnpm typecheck` and `pnpm lint` are passed by 0 error).
- The access does not change the ID conversion of OpenCode Agent runtime, nor does it map the configuration capability of the pooling site as a duplicate rule for the Upstream Provider.
