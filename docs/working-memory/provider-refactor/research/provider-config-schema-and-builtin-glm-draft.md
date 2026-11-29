# Provider Config Schema and Builtin GLM Draft

> state:configuration structure entered Design; this article retains GLM API facts and pre-release verification items
>
> The date of recording: 2026-08-18
>
> The following is the list of the most commonly used names for the name of the company: 5.2 5.3 5

This draft saves the structure of the discussion round, as well as the parts that still need to be continued verified using code and online behavior. It is used to avoid further discussion of the context being lost; implementation and evaluation are still accepted as a formal conclusion in Design.

## 1. Current convergence

The static facts of the Provider Registry are composed of three layers of the same form of Provider Config Overlay:

```text
Official Provider Config
        +
Personal Provider Config
        +
Account Access Overlay
        |
        v
Effective Provider Config
        |
        +---- Model Config Rules
        |
        v
Provider Registry
        |
        | ModelSelection
        v
Model
```

The three levels are responsible for:

- Provider, model member, model public nature and protocol configuration of official save product management.
- Provider of personal save usercreate, and explicit coverage of Official Provider.
- Account Access is available as an Account Provider, model subset and access status, depending on current account, plan and connection state, release current.

Official and Personal Persistence. Account Access is a memory overlay when running. Login Token, Runtime API Key, One-time Security Validation Header, and other requestauthentication materials do not enter these three layers, nor do they enter the Registry.

Provider configuration and model configuration are two complementary sets of data:

```text
Provider Config
└─ How to connect, how to get access, what is included modelId

Model Config Rules
└─ modelId The answer Properties,Option Specs and protocol behavior
```

## 2. Draft of the Provider Config Schema

This round breaks down the Provider's Access Qualification and Request Protocol into two positive cross-dimensions. They are grouped together in the same ProviderConfig, but each uses a Schema with a distinct field.

```ts
type ProviderConfigMap = ConfigOverlayMap<ProviderId, ProviderConfig>;

class ProviderConfig extends ConfigOverlay {
  label?: string | null;
  logoUrl?: string | null;
  access?: ProviderAccessConfig | null;
  api?: ProviderApiConfig | null;
  models?: readonly ModelId[] | null;
  enabled?: boolean | null;
}
```

The key to the external ProviderConfigMap is the providerId, so the value does not duplicate the save providerId. All fields remain optional, allowing the same type to both express a rare layer of overlay and the result of the completed coverage. The missing field represents the value of the previous layer along this layer; the null represents the clear clearance of the field by this layer.

### 2.1 Access

Access describes where the app is being used to qualify for this call.

```ts
type ProviderAccessConfig = ApiKeyAccessConfig | ZhipuAccountAccessConfig;

class ApiKeyAccessConfig extends ConfigOverlay {
  readonly type = "api-key";
  apiKey?: string | null;
  apiKeyManagementUrl?: string | null;
}

class ZhipuAccountAccessConfig extends ConfigOverlay {
  readonly type = "account";
  accessId?: string | null;
}
```

The current official range is api-key and account. Access methods such as OAuth from other providers in the future will expand new Access branches as specific needs arise.

apiKeyManagementUrl is a product information jump from the settingspage to the manufacturer's Key management page. It is explicitly provided by Provider Config, not based on the base URL.

The Zhipu Account accessId identifies a specific account connection, not just a Plan type. The same account refresh Token, Runtime Key or Header remains stable; changes must be made when the account is changed. After Model create, the fixed accessId;requestauthentication service can refresh the connection's credential, but does not silently switch the running Model to another account or another individual/team connection.

### 2.2 API

API describes where the request is sent and which public protocol is followed.

```ts
type ProviderApiType = "anthropic-messages" | "openai-responses" | "openai-chat-completions";

class ProviderApiConfig extends ConfigOverlay {
  type?: ProviderApiType | null;
  baseURL?: string | null;
  headers?: Record<string, string> | null;
}
```

Config is used by `api.type`. The type of adapter is to execute implementation details, and the model builds the chain according to API configuration selection, without entering user configuration.

Current only retains the Provider-level static Header. Model-level Header does not enter into a new configuration agreement with any model.options. OpenAI-compatible streaming request include_usage is fixed by the Adapter open and not exposed to configuration items.

### 2.3 Is complete

Each layer of overlay can be sparse. Once the coverage is complete, the Registry will only receive the Provider that can form a complete connection:

```text
All of them. Provider
├─ access.type
├─ api.type
├─ api.baseURL
└─ models

api-key access
└─ apiKey

account access
└─ accessId
```

Completeness is checked by Config Class. settings Facade uses the same checkresult to display the field to be filled out; Registry filtering has not completed the configuration and no longer copies a set of judgments separately.

## 3. Model Config Rules

Model configuration is a set of orderly rules. Each rule contains matching conditions and a rare ModelConfig. The backstroke rulecontinues to cover the front.

```ts
interface ModelConfigRule {
  providerMatch?: string;
  modelMatch: string;
  apiMatch?: string;
  config: ModelConfig;
}

class ModelConfig extends ConfigOverlay {
  properties?: ModelPropertiesConfig | null;
  optionSpecs?: ModelOptionSpecsConfig | null;
  apiAdapter?: ModelApiAdapterConfig | null;
}
```

ProviderMatch, modelMatch and apiMatch use the same pattern matching semantics. rule is executed in the order in which the following hit is executed, continuous overlay the previous result.

The general field and protocolfield of a model are contributed by different rules:

```text
modelMatch = GLM-5.3
└─ Properties + Option Specs

modelMatch = GLM-5.3, apiMatch = anthropic-messages
└─ Anthropic reasoning mapping

modelMatch = GLM-5.3, apiMatch = openai-chat-completions
└─ OpenAI Chat reasoning mapping + preserved thinking replay
```

### 3.1 Properties

Current Public Properties include at least:

```ts
class ModelPropertiesConfig extends ConfigOverlay {
  contextWindow?: number | null;
  supportsImages?: boolean | null;
  supportsPdf?: boolean | null;
  supportsVideo?: boolean | null;
  supportsToolCall?: boolean | null;
  supportsJsonSchemaOutput?: boolean | null;
  supportsNativeWebSearch?: boolean | null;
  supportsMidConversationSystem?: boolean | null;
}
```

supportsNativeWebSearch can be affected by the Provider Endpoint capability, so the general modelrule can give a conservation value, and the Builtin Provider's exact rule can contribute a final value. Supports MidConversationSystem for the current three GLM models as true record.

### 3.2 Option Specs and Options

Option Specs declaration users can select general options and missing values. Options save the actual selection of a Model example.

```ts
class ModelOptionSpecsConfig extends ConfigOverlay {
  reasoningLevel?: EnumOptionSpec | null;
  maxOutputTokens?: LimitOptionSpec | null;
}

interface ModelOptions {
  reasoningLevel?: string;
  maxOutputTokens?: number;
}
```

The reasoning level is the user option. Provider Dialogues, PreserveThinking and reasoningContentField are not part of ModelOptions.

### 3.3 API Adapter Config

API Adapter Config savecurrentmodel is fixed adaptation behavior under a public API.

```ts
class ModelApiAdapterConfig extends ConfigOverlay {
  reasoningMapping?: ReasoningMapping | null;
  preserveThinking?: boolean | null;
  reasoningContentField?: string | null;
}

type ReasoningMapping = Record<string, ReasoningParameters>;
type ReasoningParameters = Record<string, unknown>;
```

reasoningMapping uses the general reasoning level to map the parameters required by the protocol. The content field for preserveThinking and reasoning appears only in protocols that actually have this semantics.

```text
Model.options.reasoningLevel
        |
        v
ModelApiAdapterConfig.reasoningMapping
        |
        v
Select the protocol parameters for this request
        |
        v
Adapter The final request was made
```

The dialect of OpenAI Chat Compatible is the most complex, so reasoningMapping and reasoning replay play a key role in this protocol. Anthropic Messages and OpenAI Responses should prioritize the fixed semantics of their respective open protocols.

## 4. Provider type example

The following JSON only expresses the target structure. The field content is from current discussion with existing code, and is not yet a direct release of the final Official Config.

### 4.1 Common API Key Provider

Official can provide a manufacturer entry point that has not yet been connected, Personal adds an API Key; users can also create Provider entirely in Personal.

```json
{
  "builtin:pixcode": {
    "label": "Z.AI",
    "access": {
      "type": "api-key",
      "apiKeyManagementUrl": "https://z.ai/manage-apikey/apikey-list"
    },
    "api": {
      "type": "anthropic-messages",
      "baseURL": "https://api.z.ai/api/anthropic"
    },
    "models": ["GLM-5.3", "GLM-5.2", "GLM-5-Turbo"],
    "enabled": true
  }
}
```

Personal Overlay:

```json
{
  "builtin:pixcode": {
    "access": {
      "type": "api-key",
      "apiKey": "<user-api-key>"
    }
  }
}
```

The account provider API Key Provider uses the same structure, the current Anthropic Endpoint is https://api.anthropic.com/api/anthropic..

### 4.2 Start Plan

The official configuration of Start Plan save static connection:

```json
{
  "builtin:pixcode-start-plan": {
    "label": "Z.AI Start Plan",
    "access": {
      "type": "account"
    },
    "api": {
      "type": "anthropic-messages",
      "baseURL": "https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic"
    },
    "models": ["GLM-5.3", "GLM-5.2", "GLM-5-Turbo"],
    "enabled": true
  }
}
```

Account Access generates an analogue overlay based on login and planresult:

```json
{
  "builtin:pixcode-start-plan": {
    "access": {
      "type": "account",
      "accessId": "account:<account-id>:start-plan:builtin:pixcode-start-plan"
    },
    "models": ["GLM-5.2", "GLM-5-Turbo"]
  }
}
```

The models here are a subset of the current accounts that are licensed for use. The PixCode JWT and one-time security validation header used for requesting are obtained from the request authentication service.

Start Plan is a program that provides a set of services to the account provider. It currently shares pixcode-plan requestsemantics with Z.AI Start Plan; the final endpoint and model set needs to be reconfigured with remote Official Config.

### 4.3 Personal Coding Plan

Coding Plan continue using account access:

```json
{
  "builtin:pixcode-coding-plan": {
    "label": "Z.AI Coding Plan",
    "access": {
      "type": "account"
    },
    "api": {
      "type": "anthropic-messages",
      "baseURL": "https://api.z.ai/api/anthropic"
    },
    "models": ["GLM-5.3", "GLM-5.2", "GLM-5-Turbo"],
    "enabled": true
  },
  "builtin:account-provider-coding-plan": {
    "label": "account provider Coding Plan",
    "access": {
      "type": "account"
    },
    "api": {
      "type": "anthropic-messages",
      "baseURL": "https://api.anthropic.com/api/anthropic"
    },
    "models": ["GLM-5.3", "GLM-5.2", "GLM-5-Turbo"],
    "enabled": true
  }
}
```

Account Access decides the Coding Plan Provider for the actual release in the current Family and adds accessId and model subset. The requestauthentication service uses accessId to access the current valid Runtime API Key.

### 4.4 Team Plan

Team Plan current can be used with Coding Plan providerId. Account Access uses different accessId as a fixed organization, project, and connection:

```text
personal coding plan
└─ account:<account-id>:coding-plan:builtin:pixcode-coding-plan

team plan
└─ account:<account-id>:team-plan:builtin:pixcode-coding-plan:<product>:<org>:<project>
```

Provider Config and Model Config do not copy Team Secret. The requestauthentication service is based on accessId to obtain the corresponding Project Runtime Key. In the future, if the product decides to release both Personal and Team connections simultaneously, ModelSelection will be a separate design, with the 2 maintaining the current effective connection for each Provider Family.

### 4.5 Temporary Provider

Execution-scoped scenarios such as time-task can be added to a temporary Provider Config in Submission. It does not write Official, Personal or Registry:

```text
Submission
├─ ModelSelection
└─ Additional Provider Config
        |
        v
The temporary scope of the analysis
        |
        v
Model
```

Provisional Provider uses the same ProviderConfig, Model Config and Model build chain. After the task is completed, the temporary resolution range is released naturally, without the need to modify or restore the permanent model selection of the Session.

## 5. GLM model public configuration

The following are the public facts of the GLM that are temporarily on display:

| model       |   Context | Max Output | Image/PDF/Video       | Tool Call | Structured Output | MCS  |
| ----------- | --------: | ---------: | --------------------- | --------- | ----------------- | ---- |
| GLM-5.3     | 1,000,000 |    128,000 | false / false / false | true      | true              | true |
| GLM-5.2     | 1,000,000 |    131,072 | false / false / false | true      | true              | true |
| GLM-5-Turbo |   204,800 |    131,072 | false / false / false | true      | true              | true |

These values are recorded current codes and observed values in discussion. Before the official Official Config release, the Provider configuration and actual model services are also required to verify the size of the writing, context and output values online.

Properties and Option Specs can be expressed using the general rule:

```json
[
  {
    "modelMatch": "GLM-5\\.3",
    "config": {
      "properties": {
        "contextWindow": 1000000,
        "supportsImages": false,
        "supportsPdf": false,
        "supportsVideo": false,
        "supportsToolCall": true,
        "supportsJsonSchemaOutput": true,
        "supportsNativeWebSearch": false,
        "supportsMidConversationSystem": true
      },
      "optionSpecs": {
        "reasoningLevel": {
          "type": "enum",
          "values": ["low", "high", "max"],
          "default": "max"
        },
        "maxOutputTokens": {
          "type": "limit",
          "default": 128000,
          "max": 128000
        }
      }
    }
  },
  {
    "modelMatch": "GLM-5\\.2",
    "config": {
      "properties": {
        "contextWindow": 1000000,
        "supportsImages": false,
        "supportsPdf": false,
        "supportsVideo": false,
        "supportsToolCall": true,
        "supportsJsonSchemaOutput": true,
        "supportsNativeWebSearch": false,
        "supportsMidConversationSystem": true
      },
      "optionSpecs": {
        "reasoningLevel": {
          "type": "enum",
          "values": ["nothink", "high", "max"],
          "default": "max"
        },
        "maxOutputTokens": {
          "type": "limit",
          "default": 131072,
          "max": 131072
        }
      }
    }
  },
  {
    "modelMatch": "GLM-5-Turbo",
    "config": {
      "properties": {
        "contextWindow": 204800,
        "supportsImages": false,
        "supportsPdf": false,
        "supportsVideo": false,
        "supportsToolCall": true,
        "supportsJsonSchemaOutput": true,
        "supportsNativeWebSearch": false,
        "supportsMidConversationSystem": true
      },
      "optionSpecs": {
        "reasoningLevel": {
          "type": "enum",
          "values": ["enabled", "disabled"],
          "default": "enabled"
        },
        "maxOutputTokens": {
          "type": "limit",
          "default": 65536,
          "max": 131072
        }
      }
    }
  }
]
```

The Builtin precision rules of Z.AI, account provider and pixcode-plan can cover support for Native WebSearch as true. This field expresses the executable nature of the final Provider + Model combination.

## The Anthropic Messages configuration of 6.GLM is also available.

### 6.1 GLM-5.3

GLM-5.3 uses the Anthropic standard adaptive thinking + effort, without sending a budget:

```json
{
  "modelMatch": "GLM-5\\.3",
  "apiMatch": "anthropic-messages",
  "config": {
    "apiAdapter": {
      "reasoningMapping": {
        "low": {
          "thinking": { "type": "adaptive" },
          "effort": "low"
        },
        "high": {
          "thinking": { "type": "adaptive" },
          "effort": "high"
        },
        "max": {
          "thinking": { "type": "adaptive" },
          "effort": "max"
        }
      }
    }
  }
}
```

### 6.2 GLM-5.2

GLM-5.2's nothink is explicitly close thinking; other levels use adaptive + effort:

```json
{
  "modelMatch": "GLM-5\\.2",
  "apiMatch": "anthropic-messages",
  "config": {
    "apiAdapter": {
      "reasoningMapping": {
        "nothink": {
          "thinking": { "type": "disabled" }
        },
        "high": {
          "thinking": { "type": "adaptive" },
          "effort": "high"
        },
        "max": {
          "thinking": { "type": "adaptive" },
          "effort": "max"
        }
      }
    }
  }
}
```

### 6.3 GLM-5-Turbo

Turbo temporarily retains current fixed-budget compatible behavior. 1024 is the minimum budget compatible from existing Anthropic fixed thinking, and does not represent the new general policy:

```json
{
  "modelMatch": "GLM-5-Turbo",
  "apiMatch": "anthropic-messages",
  "config": {
    "apiAdapter": {
      "reasoningMapping": {
        "enabled": {
          "thinking": {
            "type": "enabled",
            "budgetTokens": 1024
          }
        },
        "disabled": {
          "thinking": { "type": "disabled" }
        }
      }
    }
  }
}
```

The engine does not automatically convert Turbo to adaptive + effort, nor does it promote the 1024 to 5.2 or 5.3.

## OpenAI Chat configuration of 7.GLM

OpenAI Chat Compatible allows vendors to expand the request and response fields. GLM's thinking, reasoning effort and preserved thinking are thus explicitly described by `apiAdapter`.

The model rule for GLM-5.3 is:

```json
{
  "modelMatch": "GLM-5\\.3",
  "apiMatch": "openai-chat-completions",
  "config": {
    "apiAdapter": {
      "reasoningMapping": {
        "low": {
          "thinking": { "type": "enabled" },
          "reasoningEffort": "low"
        },
        "high": {
          "thinking": { "type": "enabled" },
          "reasoningEffort": "high"
        },
        "max": {
          "thinking": { "type": "enabled" },
          "reasoningEffort": "max"
        }
      },
      "preserveThinking": true,
      "reasoningContentField": "reasoning_content"
    }
  }
}
```

GLM-5.2 also uses a fixed replay configuration, and nothink level will disable thinking.type. Turbo continue maintains the existing enable/disable dialect, and the official parameters table also requires a combination of online behavior re-verification.

PreserveThinking is a fixed protocol configuration. It does not appear in Composer, nor is it arbitrarily modified by Binding:

```text
preserveThinking = true
        |
        +---- requestwrite clear_thinking = false
        |
        +---- Reply to read reasoning_content
        |
        +---- Tool Loop Requested to be returned as originally requested reasoning_content
```

Only configuration clear_thinking=false without full playback would result in a subsequent Tool Call request lacking the model requirements in the context of reasoning. Current implementation is only available for part of the DeepSeek/MiMo model as enabled reasoning_content compatible; target implementation should be driven by Model API Adapter Config, leaving the model name hardcoded.

## 8. OpenAI Responses

The OpenAI Responses protocol should follow the official reasoning item and effort semantics. The exact support range for GLM-5.2, GLM-5.3 and Turbo on Z.AI/account provider Responses Endpoint has not been verified online, so this draft does not fill a speculative reasoning mapping.

If a GLM Responses Endpoint is fully compliant with the official protocol, the corresponding rule only needs to save its official effort mapping; preserveThinking and reasoningContentField should not be copied to the Responses configuration.

## 9. Account Access and the boundaries of requestauthentication

There are three different types of dynamic materials for Account Providers:

```text
Start Plan
├─ accessId The current account Start Plan connection
├─ Request Auth The results PixCode JWT
└─ Each of them attempt One-time security validation on request Header

Personal Coding Plan
├─ accessId Personal connection to a fixed current account
└─ Request Auth Get current Runtime API Key

Team Plan
├─ accessId Fixed account / organization / project
└─ Request Auth Get current Project Runtime API Key
```

Registry only saves Effective Provider Config and final model configuration. When you create a model, select the providerId, modelId, accessId, API and Options. Each request is granted the same connection credential as the update; credential refresh does not change Model identity. Request Auth also verifies the accreditation of the credential's account with accessId, and cannot combine the old Model with the new account credential that has been switched.

## 10. Relationship with existing code

The current implementation is still a scattered reality:

- Builtin Provider ID is available at packages/shared/src/model-provider-types.ts.
- Start Plan and Coding Plan endpoint fallback in packages/services/src/model-provider
- GLM reasoning level and model-name judgement are distributed across shared services and CLI Adapter.
- The reasoning_content replay is still driven by the model name list of apps/pixcode-cli/packages/adapters/src/model/reasoning-content-compat.ts.
- The compatible boundaries of Anthropic fixed budget are found in apps/pixcode-cli/packages/adapters/src/model/reasoning-policy.ts.
- Native Web Search and Mid-conversation System are still partially inferred from the Provider API, base URL and modelId.

The first step in migrating is to determine whether any old facts are actually involved in current production practices. The actual facts are entered into the Official Config or Adapter fixed protocol logic; the non-effective models.dev/bundled catalog field is not mechanical transportation.

## 11. Release Official Config is still to be confirmed

The following questions remain the boundaries of the draft:

1. GLM-5.3, GLM-5.2 and Turbo are the final sizes of the type, context, max output and default output values in the Official Config.
2. The final endpoint of the account provider Start Plan, the model set and the relationship with Z.AI Start Plan.
3. preserveThinking is either true for all GLM OpenAI Chat Providers or ruleenable by a particular Builtin Provider.
4. GLM OpenAI Responses' real model coverage and precise reasoning parameters.
5. The official Schema of future non-intellectual OAuth Access and whether the same account access identity model is used.

These issues will not overturn the main sub-layer that has entered the Design: Provider Config aggregate access with api, Model Config aggregate properties, optionSpecs with apiAdapter, Account Access uses homogeneous Overlay, dynamic requestauthentication remains in service during the request period.
