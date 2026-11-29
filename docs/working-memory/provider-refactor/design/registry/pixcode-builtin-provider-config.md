# PixCode Built-in Provider Config Design and maintenance

> State: Current Effective Design
>
> This article provides for the long-term maintenance of `config/provider/pixcode-builtin.json`. The field contracts, overlay and Registry complete semantics are assigned [`configuration.md`](./configuration.md), [`provider-and-model-configuration-overview.md`](./provider-and-model-configuration-overview.md) respectively.

The official environment source file is along `pixcode-builtin.json`, while the test environment uses the same directory as `pixcode-builtin.test.json`. Both follow the same maintenance specifications, packing according to `PIXCODE_ENV`; selection and cache are compatible with [The two-dimensional environment](../../../../builtin-provider-config-build-environments.md).

## 1. Target and boundary

PixCode Built-in Release Atomic releases are of two types:

```text
PixCode Built-in Release
├─ Account Provider Config Map
├─ Provider Template Map
│  └─ Template Data is missing + Provider Config Overlay
└─ Model Config Rules
```

Account Provider Config Map declaration PixCode maintained account provider identity and call configuration. Provider Template Map provides a create baseline for ordinary API Providers; each template uses a multi-language `nameMap` and reusable Provider Config Overlay with domain-saving, without entering the Registry. Model Config Rules declaration model facts, API/Endpoint request capability, Option Specs, per-option raw-body map and Provider/Model product facts.

This article is about the release author's writing specification and review mind model, not new:

- Rule `priority`, `specificity` or the ranking field;
- Runtime Rule rearrangement or second Resolver;
- A branch of business code written using modelId, Provider ID or URL;
- evidence, provenance or confidence field within the configuration;
- Provider/Model Members, Account rights or Personal Intent New fact source

The capability fact maintains that it must also distinguish between a non-channel and a non-supported:

- The new model provides a conservative default value when there is no credible evidence;
- When the release modelcapability has been reduced from `true` to `false`, there must be a clear denial of the current official data, a reproducible request result from the target endpoint, or a clear decision by the service release;
- Searchresult absence, study report not recorded, old documentation not mentioned, and cannot be used as evidence of a capability downgrade alone;
- When multiple endpoint/product formats exist in the same model, the conclusion can only be written to the Model, API or Endpoint layer that the evidence actually covers, and cannot be pushed out of one product page to all lines.

This asymmetric rule is intentional: an unknown model with a conservative default value can avoid misplacement; a capability that has been declared and put into use cannot be silently closed due to a single refresh omission.

## 2. Two types of rule

The system has only two Model Config Rules:

```ts
type ModelConfigRule =
  | {
      type: "match";
      providerMatch?: string;
      modelMatch: string;
      apiMatch?: string;
      baseURLMatch?: string;
      config: ModelConfig;
    }
  | {
      type: "provider-model";
      providerId: string;
      modelId: string;
      config: ModelConfig;
    };
```

The term is united as follows:

| Rule type        | The term                  | Meaning                                                                  |
| ---------------- | ------------------------- | ------------------------------------------------------------------------ |
| `match`          | Match Rule                | Using matcher, a group of people in their lives can analyze the context. |
| `provider-model` | Provider-Model Exact Rule | The exact shot of a `providerId + modelId` combination                   |

Built-in and Personal can include both types. `Built-in`, `Personal` only represents Source owners, and does not generate a third Rule type. Built-in Exact Rule maintained by Release; Personal Exact Rule followed by settings page modellifecycle maintained.

## 3. Built-in Rule in the physical writing order

Built-in Rules Applied in array order, the later configuration items are covered on the front. The following levels are just the writing order and the mind model of the releasefile, not the code prioritization:

```text
1. Complete Baseline Match Rule
   └─ modelMatch=.*
   └─ For the Unknown Personal Model It provides a complete, conservative default configuration.
            |
            v
2. Model Match Rule
   └─ modelMatch
   └─ with API Schema and Endpoint Unrelated Model Facts
            |
            v
3. Model + API Match Rule
   └─ modelMatch + apiMatch
   └─ Requestcapability under the Open ProtocolOption Spec and parameter mapping
            |
            v
4. Model + API + Endpoint Match Rule
   └─ modelMatch + apiMatch + baseURLMatch
   └─ Specify official or compatible Endpoint The difference between the two is confirmed.
            |
            v
5. Provider-scoped Match Rule
   └─ providerMatch + modelMatch
   └─ The following are the Provider All current/Service capability of future members
            |
            v
6. Provider-Model Exact Rule
   └─ providerId + modelId
   └─ default enabled and cannot be Endpoint The narrow product facts expressed
```

2 Layer 4 of the same model family is continuously placed to avoid the fact that the same model is maintained in different regions of the file. Provider-scoped service facts established across models are placed after model facts, before Exact Rules. The 1 layer only appears once. The `values` of the Reasoning Option Spec must be written from low to high intensity of reasoning; the first is the minimum open level used for auxiliary call calls, and the last is the highest open level used for ordinary default selection. The model cannot be counterfeited with `off` or `nothink` for the unified name.

Resolver continue as it was built-in arrays. Effective Rules continue is a combination of the boundaries of existing areas:

```text
Built-in RulesKeeping the physical order
              +
Personal provider-model RulesKeeping the internal order
              +
Personal Provider-Model Exact RulesKeeping the internal order
```

`ModelConfigRules.composeEffective()` cannot be modified or dynamic specificity ordered to achieve the above author specification.

## 4. The fact that each layer is responsible

### 4.1 Complete Baseline

The General Baseline ensures that any legitimate Personal Model is fully configured. The default value must be maintained:

- The input-output format only enables explicitly generic text;
- Unproven media, tools, JSON Schema output, native search and MCS for `false`;
- Provide complete context, max output and other required sheets;
- `enabled=true`, a user-created model that explicitly joins Personal members.

The general baseline cannot be disguised as the true capability of a particular model.

### 4.2 Model Match

Model Match Rule only expresses the fact that it does not change with the API Schema or Endpoint, such as:

- The context window and the model maximum output hard limit;
- The text/image/video/audio/PDF input facts;
- The text output facts;
- The model-level tool capability can be reliably expressed by all target schemes.

The model name matches the full Model ID to ASCII size non-sensitive matching, but does not change the Model ID in the photo real request.

### 4.3 Model + API Match

This layer expresses the differences in the protocol publicly, such as:

- The reasoning level is the total value of the option from low to high.
- The following shall be added to the list of the following: `optionSpecs.reasoningLevel.map` `optionSpecs.maxOutputTokens.map`
- The `responseJsonSchema` can be encoded by the Schema;
- whether the tool-, MCS-, max output parameters can be executed under the Schema;
- The narrow fact that `requiresMfjsToolSchema` is actually a request code.

The three-schema-covered plug-in indicates that each maintenance model has a clear, auditable analytical result for all three Schemas; does not mean that the manufacturer's official Endpoint must support all three Schemas, nor does it require that the entire model be copied to three. In the absence of official protocol, using conservative results, third-party compatible Endpoints can be promoted to the next level.

### 4.4 Model + API + Endpoint Match

The endpoint specification is used as a priority:

```text
modelMatch + apiMatch + baseURLMatch
```

It expresses the same model and Schema difference in a real service line. `baseURLMatch` makes a complete regular match for the standardized URL: Host size, default port and tail slider have been standardized, and Path,Query and Fragment still have semantics.

The fact that this is appropriate for this layer includes:

- JSON Schema, MCS or reasoning parameters that actually support official compatible Endpoint;
- The endpoint provides only native Web Search;
- The same publicly verified limitations on Schema implementation on different service endings.

It is not responsible for the rights of the Provider's members, accounts, defaultenable or accessmaterials. When a Personal Provider points to the same Endpoint, it should naturally obtain the same Endpoint.

### 4.5 Provider-scoped Match Rule

When a Provider's service chain provides the same capability to all its current and future model members and that capability cannot be expressed independently by an API Schema or Endpoint, it uses:

```text
providerMatch + modelMatch
```

It is still a regular Match Rule, and does not produce a new Rule type. For example, Start Plan, Individual Coding Plan and Team Coding Plan use visual models to convert images/video into text before the model API, so all model members of these Plan Providers can declare:

```ts
properties.input_format.support_image = true;
properties.input_format.support_video = true;
```

The multi-mode input here refers only to the confirmed Image/Video visual input, not to the deductions of Audio or PDF. The Rule must match Plan Provider exactly, and cannot be hit by the normal API Provider created by the `zai-api`/`account-provider-api` Template; the latter continues to use the native capability of the model API. The system does not have the `account/mode=api-key` account API Provider.

The Provider-scoped Rule applies only to the fact that services are actually established for all members. The only difference between the model and the endpoint is that the model/API/endpoint or exact rule is not spread by `modelMatch=.*`.

### 4.6 Provider-Model Exact Rule

Each `builtinModelIds` member must have only one Exact Rule to make clear the declaration default `enabled`, to avoid the new member accidentally entering the user candidate due to the general baseline `enabled=true`. Other fields in the Exact Rule should remain rare, except for this enabled matrix, and are primarily responsible for:

- The default `enabled` of the model is under a Built-in Provider;
- The fact that the Provider product directory cannot be accurately expressed by `model + api + baseURL`.

In order to make it easier to write, the fact that it can be replicated by Endpoint Match is copied into multiple Exact Rules.

## 5. JSON Schema outputfield

The targetfield name is fixed to:

```ts
properties.supportsJsonSchemaOutput: boolean;
```

It only indicates that the current Effective Model can accept the `ModelRequest.responseJsonSchema` provided by the application and is encoded by the target Adapter/Schema as a JSON Schema constraining output. It does not represent the normal JSON, JSON Object Mode or prompt word for returning JSON.

The evidence only proves that the field must be maintained when `response_format={type:"json_object"}` is `false`. The `true` can only be set when the target Schema/Endpoint is able to accept the JSON Schema. The UI script uses the JSON Schema structured output string.

`supportsJsonSchemaOutput` in the current implementation is a default name for the migration; when migrating Config, Registry, Model, Runtime, Adapter, Protocol, Settings and test must be renamed once, without retaining binary fields or Runtime alias.

## 6. Evidence and conservative inference

Each non-obvious fact is classified as one of three categories in the release review materials, but the classification is not written into the run Config:

| Classification           | Meaning                                                                                                    | Configuration range                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Official confirmation    | Current model/API documentation of the manufacturer                                                        | Model, Schema or Endpoint                                    |
| Product Confirm          | PixCode Product Services, Account Interface or Internal Formal Agreement Clear Declaration                 | Built-in Provider products are a reality                     |
| The protocol is inferred | There is no official endpoint proof of the conservative overall result for third-party compatible services | Uncertain Capability for `false`, allowing Personal coverage |

### 6.1 Models API is a release proof, not a new running configuration layer.

Some manufacturers offer modeldiscovery interfaces alongside Endpoint:

```text
Base URL + API Schema + currentaccessmaterials
                    |
                    v
         Provider Models API
                    |
                    +--> The current accessmaterials are visible Model ID
                    `--> Selected context / output / capability The data
```

The query object here is not the Base URL of the account, but `Endpoint + API Schema + currentaccessmaterials`. The same endpoint may return to different members under different accounts, regions, plans, or API keys. The path and certification of the Models API are also decided jointly by the protocol and manufacturer and cannot be mechanically spelled `/models` after any `baseURL`.

The result is used by the releaseers according to the following boundaries:

- Model ID in real-time success responses is a strong proof of validation that accessmaterialscurrent is visible to members; the sample response in the documentation only proves the response shape and cannot replace the real-time directory;
- Fields such as context, max output, inputcapability, thinking or structured output that respond explicitly can be used as official proof of the corresponding Model/API/Endpoint Rule;
- The basic Models response of OpenAI-compatible typically only contains ID, owner and time, and cannot be inferred from this media, reasoning or Option Specs;
- The Anthropic Models API current can return a richer capability with token limits, but a third-party Anthropic-compatible Endpoint may only implement a subset of these;
- Account or Plan's account-specific model set remains in Account Overlay; the General Models API does not cover the product rights interface.

Models API is only entered into releaseverify, difference report or user-activated import process. It does not directly cover PixCode Built-in, Account or Personal Config during application startup or normal request, does not form a fourth layer Config, nor does it allow instantaneous network failure to change the Registry.

The search engine or toolkit is not large enough to be spread across Schema, Endpoint. The conservative rule of three Schema can be replaced when official data is missing, but cannot be opened with the same family, similar name or marketing term high risk capability.

Capability proof must also distinguish between the input input of the pump service and the input input of the pump model consumption. The request carries unknown fields, images or other content without a report, which may be tolerated or ignored by the server, and cannot be assigned a corresponding capability as `true`. Media capability requires at least an official declaration, a service agreement for a PixCode product, or proof that the content actually participates in a protocol-level test of the model response.

The model may be provided by a third party compatible service, but the model is not listed; it can be used as a default member of the corresponding official Built-in Provider only by the official documentation, the Real-Time Models API or the product fact-confirm. This provides a default value for Personal Provider and does not disguise the compatibility inference as an official product commitment.

## 7. Model member, defaultenable with initial order

The `builtinModelIds` of each Built-in Provider contains a complete product directory reserved for user configuration. The defaultenable is expressed by the Provider's Exact Rules.

The releasefile is also subject to:

```text
builtinModelIds
├─ enabled=true The current dominant or unique model
└─ enabled=false The model is rebranded or replaced by the old model.
```

This is just the Built-in initial member order. The system does not add enabled-first dynamic ordering, nor rewrite Personal `modelOrder`. Account Overlay is projected in the Built-in order when returning the model subset; the user generates the complete `modelOrder` and continues with the existing member ordering algorithm.

The defaultenable review at least answers:

1. The current model is the current dominant model.
2. Whether it offers speeds, prices, visibility, context-extraordinary or coding capabilities that other already enabled models do not;
3. It's just another model alias.
4. Whether it has been discontinued, offline or explicitly replaced;
5. The current Built-in Endpoint does not provide the Model ID.

## 8. Releasecheck

Every time you maintain a Built-in Release, verify at least:

- Provider Map and Rules remain as an atomic release;
- Each `builtinModelIds` member can analyze the complete Model Config;
- Each maintenance model has a clear parsing result under three API Schemas;
- Endpoint differences prioritize using `baseURLMatch`, and the Exact Rule keeps the boundaries of product fact;
- Provider-scoped Match Rule only expresses the service capability established for all current/future members;
- Built-in Rule Physical order is at the level of this text and does not depend on dynamic priorities;
- The `enabled` in Exact Rule is in the same order as the original member of the same Provider;
- Retired/alias model default disabled while retaining;
- Personal Exact Rule is still backed up;
- Re-judging the fact that Runtime, Adapter and UI are not specific model ID/Provider ID;
- The Capability does not have official, product or replicable Endpoint proof.

The releasecheck can be used to verify the fact of model ID configuration; the production business code must be branched to this branch.
