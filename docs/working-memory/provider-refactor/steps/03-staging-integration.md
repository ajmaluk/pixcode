# M 3.0: staging integration with Provider configuration ownership

> state: Completed local merge implementation withverify; follow this merge commit submit
>
> Recently updated: 2026-08-22
>
> The main channel is `origin/staging@bcb119437370b74b6460b89975afae2ef5cdea33`.

## 1. Target

M 3 requires two things to be done at the same time:

1. The product capability of the product is to absorb staging, including Video Input, model input type settings, `ox-alpha` reasoning, etc.
2. The fact that the staging and the old code are still carried out by remote configuration, Catalog, Workspace Snapshot or hardcode of the specific model name, and the fact that the new system of Provider Config and Model Config Rules is integrated into the new system.

This article is the source of the design facts for this staging integration. The earlier implementation of logs was only recorded at the time, and does not cover new rulings already confirmed in this article.

The round is only local merge and submit at the user's discretion, without pushing or rewriting any remote branches.

## 2. The core boundary

The common goal of all configurations is to help PixCode encapsulate the correct model API call: selection Provider, determine Endpoint and API types, determine model members, analyze model capabilities and options, and form final requests.

The configuration system does not rule out the possibility of credential errors: ordinary API providers can save static API keys directly in Personal Provider Config. The Config type Provider does not manage an account credential, only expressing the account connection identifier and the account model member; the actual account credential is analyzed and injected by the Services during the request period, with the model service responsible for final authentication and authorization decisions.

The following are the main differences:

```text
Model calls for configuration
├─ Provider IdentityEndpoint,API Type and Model Members
├─ The new model is designed to be a model of the future. reasoning Map of the world
├─ It's normal. API Provider The static API KeyAllow
└─ Account connection ID

Accountaccess execution
├─ Analyze account credential based on account connection identification
├─ The request period for credential injection
└─ The final decision by Model Services is whether the account can access Stargetmodel.
```

Account configuration is not a client security border. Personal configuration allows the user to make final coverage; whether the configuration is actually available after the coverage is still determined by the response of the server.

## 3. Domain wording

The design layer only retains business-containing configuration sources and derivative results, without introducing additional configuration documentation concepts. The sequentialized version, file outline and read-write format are implemented in detail, not in the domain model.

### 3.1 Provider configuration

| Name                             | Recommended code names    | Meaning                                                                                                 |
| -------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------- |
| PixCode Built-in Provider Config | `pixcodeBuiltinProviders` | PixCode with the Provider static default value and account Provider declaration provided by the product |
| Account Provider Config          | `accountProviders`        | Add or restrict the account status of the Built-in account provider                                     |
| Personal Provider Config         | `personalProviders`       | User custom Provider, and final coverage of existing Providers                                          |
| Effective Provider Config        | `effectiveProviders`      | The final Provider set after the three-layer Provider configuration is superimposed                     |

`officialProviders` in current implementation corresponds to `pixcodeBuiltinProviders` in targetemantics. Whether the mechanical renaming is completed within the M 3 is determined by the implementation phase, but the new design and test use the wording in this text uniquely.

### 3.2 Model configuration

| Name                                | Recommended code names     | Meaning                                                                            |
| ----------------------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| PixCode Built-in Model Config Rules | `pixcodeBuiltinModelRules` | PixCode with model static facts and default behavior rules provided by the product |
| Personal Model Config Rules         | `personalModelRules`       | Additional coverage of user model facts and behaviour                              |
| Effective Model Config Rules        | `effectiveModelRules`      | The final rule sequence after the two sets of rules are spelled in order           |
| Effective Model Config              | `effectiveModelConfig`     | Model configuration for a final Provider/Model/API type that is resolved           |

The `models[]` of Provider Config answers the question of which models the Provider has and shows the order of the configuration; the Model Config Rules answer the question of how to call these models, what capabilities and limitations they have. Model Config Rules is not responsible for adding or removing models from the Provider.

## 4. How to merge two-way configurations

```text
Provider configurationpath                              Model rulepath

PixCode Built-in Provider Config                PixCode Built-in Model Config Rules[]
              |                                            |
              v                                            |
     overlay Account Provider Config                       +
              |                                            |
              v                                            v
    overlay Personal Provider Config             Personal Model Config Rules[]
              |                                            |
              v                                            v
     Effective Provider Config                 Effective Model Config Rules[]
              |                                            |
              +----------------------+---------------------+
                                     |
                                     | Yes, I did. final provider.models[] Each of them model
                                     | Use of final providerId / modelId / api.type
                                     v
                          Effective Model Config
                                     |
                                     v
                              Provider Registry
                                     |
                                     v
                            The final model is encapsulated API Calling
```

The only real meaningful derivative concepts are the Effective Provider Config, the Effective Model Config Rules and the Effective Model Config. The intermediate mode, such as loadingsnapshot, previous success value, and cache analysis, continues as the implementation of the details, not upgrades to the domain concept.

## 5. Provider covers rule

The final order is fixed as follows:

```ts
effectiveProviders = pixcodeBuiltinProviders.overlay(accountProviders).overlay(personalProviders);
```

Priorities are:

```text
Personal > Account > PixCode Built-in
```

### Limitations of responsibilities for 5.1 Account

Account Provider Config only deals with PixCode Built-in Provider Config.

- The account connection ID can be added;
- The `models[]` of the Provider can be covered when the account interface does return the model set;
- The model does not provide static capability for model context, modalities, reasoning, max output, etc.
- Not read, restrict or rewrite Personal's newly created custom provider;
- The company is not saving or managing accounts credential.

Therefore, the input of the Account Provider Service must be the PixCode Built-in Provider Config, rather than the Provider set that has been superimposed on Personal.

### Why 5.2 Personal finally came into effect

Personal Provider Config is the final expression of a user's local call packaging. It can either build a new standard API Provider or cover an existing Provider's Endpoint, API type, model member or static API Key.

The Account layer provides account status facts, but does not require client authorization. Even if Personal eventually covers the model set that returns the account, the server will still do the final authentication and authorization for the actual request.

### The semantics of coverage of 5.3 `models[]`

`models[]` is a Provider member list that uses full list coverage, without implicit crossovers:

```text
Built-in Provider.models
└─ Static/default model member

Account Provider.modelsWhen there is
└─ The current account interface returns dynamic model members, the entire list covers Built-in

Personal Provider.modelsWhen there is
└─ The user's final declaration model members, the full list covers Account/Built-in
```

`allowedModelIds` is not added as a second set of Registry semantics, nor does the client interpret Account models as authorization whitelisting.

## 6. Model Config Rules merges and resolves

The two sets of Model Config Rules are array spellings, and the Personal rule follows:

```ts
effectiveModelRules = new ModelConfigRules([
  ...pixcodeBuiltinModelRules.rules(),
  ...personalModelRules.rules(),
]);
```

rule matches in order; the field in the later order covers the field that the previous rule has given the same name. The object must be from the Effective Provider Config:

```text
effectiveModelRules.resolve(
  effectiveProvider.id,
  modelId,
  effectiveProvider.api.type,
)
```

This ensures that Personal's final coverage of the Provider API type will also be accessed by the corresponding modelrule branch. You can't first parse the modelrule with the Built-in Provider and then overlay the Account or Personal Provider.

The static facts of the model include but are not limited to:

- context window, max output tokens;
- The first step is to create a new image, video, PDF, etc.
- The reasoning is available at level, default level;
- The reasoning parameters are mapped under the API Schema;
- Registry data such as model ordering or prioritization.

This round does not include Account Model Config Rules. The account interface only affects the Provider connection mode and model members, not the model static capability.

## 7. Account interface and Start Plan

The actual difference between the current account availability interface is as follows:

| Type of account             | Availability Source              | whether to return the dynamic model ID |
| --------------------------- | -------------------------------- | -------------------------------------- |
| Z.AI Start Plan             | `/billing/balance`               | Yes, I did.                            |
| account provider Start Plan | `/billing/balance`               | Yes, I did.                            |
| Coding Plan                 | `/subscription/list`             | No, only return to available state     |
| Team Plan                   | Customer/Project/Quota interface | No, only return to available state     |

Start Plan extracts `capabilities` from the balance barrel, takes the size of the unrelated write off and forms the Account Provider `models[]`. The return interface is the current model set of the account, and the start plan cannot be written as a deadline using only one model. `model:<id>`

Current old compatible when the balance barrel does not have `model:` capability, `show_name` is used as a model ID. `show_name` is more like a display field, but the wheel is still compatible, not expanding it to a new model status rule, before the service-side contract is clarified.

Since Coding Plan and Team Plan do not return to the dynamic model set, the `models[]` of these Built-in Providers cannot be emptied. Start Plan also retains Built-in default members to ensure that availability still has a clear product default value when the model ID is not returned for a while; the Account `models[]` is covered by a full list when it is available.

## 8. `/client/configs` closure of ownership

`/api/v1/client/configs` is a general-purpose remote product configuration center, not a certification service. The authentication interface may be associated with its collaboration, but the Provider/Model static factcontinue cannot therefore be considered as an account authentication result.

### The following is the list of the countries of the European Union: `builtinProviders` `providers` 8.1

Both express the same type of Provider configuration authority, but are different between protocol generations:

- `builtinProviders`: a newer standardized structure, mainly containing Provider elements and model IDs;
- `providers`: Old single-body compatible structure that blends Provider and model configuration;
- Current staging is used as a default in `builtinProviders` non-free time. `providers`

Instead of keeping the two entry points long term, the target migrates the still-valid static facts to PixCode Built-in Provider Config and PixCode Built-in Model Config Rules, and then deleteremote Provider sync and old protocol fallback.

### 8.2 Fieldmigration ruling

| remoteconfiguration                          | Current role                                                | M 3 target                                                                              |
| -------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `builtinProviders`                           | Provider ID, name, model member, endpoint, API Schema       | The following is a list of the most commonly used names for the name of the company:    |
| `providers`                                  | Provider + Model mixed configuration under the old protocol | Delete compatible entry point after moving to existing system                           |
| `builtinModels`                              | context, max output, modalities, reasoning, priority        | The following is a list of the most common types of config rules.                       |
| `magic_name`                                 | Matching reasoning policy by model name                     | Deleteremote matcher; the valid behavior is written into the general Model Config Rules |
| `offPeak.allowed_models`                     | The list of top-rated task models                           | No longer as model fact authority; static members enter the Built-in Provider Config    |
| `modelContextBudget.strategy`                | The budget for the next year is expected to be phased out.  | The wheel is not moving, it has nothing to do with model configuration.                 |
| Goods, plans, discounts                      | SKU, exhibition and commercial configuration                | Continue is an independent remote product configuration management                      |
| Security validation switches and forceUpdate | Wind control and release policy                             | continueremotemanagement                                                                |
| Computer use, switch functions               | Gradual rollout of products                                 | continueremotemanagement                                                                |

The `apiKey` field in the old remote provider type does not require a different migration design: the real access mode is already responsible for the existing access system; delete the legacy field when deleting the old protocol.

## 9. Delete the specific model hardcode

This is not just about `ox-alpha`. All the old code in the model ID and the reasoning level, default value or request parameter code should be removed.

The target structure is:

```text
Static behavior of the specific model
└─ PixCode Built-in / Personal Model Config Rules
             |
             v
      Effective Model Config
             |
             v
General API Adapter Sequencing requests by configuration
```

The adapter can retain protocol-level mapping, such as:

- The `output_config.effort` of Anthropic Messages, adaptive thinking;
- The reasoning parameters for OpenAI Chat Completions / Responses;
- Different API Schema differ in the sequencing of the same general option.

The Adapter does not have a specific model of the product policy which should be used for the reasoning of the intensity of the adapter.

Wire is a common term in network engineering for the HTTP request body that is ultimately sent to the model service online; there is no special `wire()` domain function in the Provider reasoning link. `*-wire.test.ts` has been shown to maintain staging after the configuration is done with the General Adapter by intercepting the final request body.

`ox-alpha` current needs to be maintained by:

```text
reasoning levels = low / high / max
default = max
openai-chat-completions -> reasoningEffort
anthropic-messages      -> adaptive thinking + effort
openai-responses        -> Exclusive not currently enabled reasoning
```

These behaviors write PixCode Built-in Model Config Rules; delete model-identifiable helper, remote regex matcher, default policy instances and catalog instances. The rule itself can be used in the general model match expression, which is a declaration matching condition, not a model specification in business code.

## 10. The boundaries of the time-to-task

The latest target of the time-to-time task is to separate the time-to-time accessmaterials of the time-to-time static reality model from the time-to-time access materials:

```text
PixCode Built-in Provider Config + PixCode Built-in Model Config Rules
└─ builtin:offpeak-idle-plan The static Provider / Model The facts

Execution context
└─ The need for a single cycle of welding Request Auth / ticket / attribution Wait for the request.
```

`builtin:offpeak-idle-plan` is the complete Built-in Provider of `visibility: "hidden"`. It enters the same Registry, but is hidden by Settings and Model Selection Facade; internal shutdown capability is specified by `providerId/modelId` create ordinary Model. It does not change the Session Permanent Model. `enable_offpeak_task` can continue as a remote product's gradual rollout; `allowed_models` no longer carries the fact that it is a Registry model.

Provider Config must declare the complete `api.type`, produce Endpoint, model members and static model facts, and inject dynamic authentication with `access.type = "request-auth"` to express the request period. When Request Auth is missing, the Model detects a failure before the network request. `visibility` does not represent receipt, permission or complete exemption.

The staging will incorporate static Provider/Model information into existing configuration systems, but without handwriting the entire set of taskstate machines, or processing `modelContextBudget.strategy`.

## 11. Staging Product capability

### 11.1 Video Input

The staging of video attachments is known as: upload, persistence, restore, tool result, projection, request conversion, budget, de-sensitivity and error processing. The model supports Video, only reads the model properties in Effective Model Config, and is no longer backed up by the old Catalog, Workspace Snapshot or Runtime fallback.

### 11.2 Model input type settings

Text: Fixed, Image/Video convertible, Output Text fixed, context/max output default value and theme, internationalization, keyboard and accessibility intent. The following is a list of the settings saved to Personal Model Config Rules.

The first is the `modalitiesConfigured`. The rulefield triad has been able to express:

```text
undefined -> Personal There is no comment on the capability
false     -> Personal Clearly close
true      -> Personal Clearly open
```

The unseen PDF and Audio capabilities cannot be silently rewritten by Pagesave. Audio entered the full Model Property contract, but this round did not include newtachmententry points, content block projections or Provider coding; see [`../design/model/input-output-format.md`](../design/model/input-output-format.md) for details.

### 11.3 Productive Lifecycle

The Provider or Model settings save Registry revision after update, but not actively modify the Active Model already created. Next time you create Model, read the new configuration. Video, reasoning, endpoint, API Key and other modeloptions follow the same lifecycle.

### 11.4 Local / Remote

```text
Local Environment  -> Use local Config / Registry
Remote Environment -> Using remote environment of your own Config / Registry
```

Media attachments and submissions can be remotely controlled by the protocol, but Desktop does not release local Provider Config, account credential or Registry Snapshot when remote execution is actually done.

## 12. The result of the integration

| Regional                           | M 3 result                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Provider overlay                   | Fixed to `built-in -> account -> personal`                                                      |
| Account Provider Service input     | Just read PixCode Built-in Provider Config, not Personal                                        |
| Model rules                        | PixCode Built-in and Personal are both packaged with Personal, and Personal is followed by      |
| Objects of analysis of Model rules | The final `providerId / modelId / api.type` with Effective Provider                             |
| `/client/configs`                  | delete Provider / Model Static Facts, old protocol fallback and `magic_name`                    |
| reasoning                          | The specific model policy enters Built-in Rules; Adapter only retains protocol-level sequencing |
| OffPeak                            | hidden Built-in Provider Go to the Registry; Request Auth                                       |
| Video                              | Effective Model Config; media processing, persistence and request conversion, staging behavior  |
| modelsettings                      | Text fixed, Image/Video editable, save for Personal Model Config Rules                          |

If the earlier document is still record account, the last coverage, remote fact sync or specific model hardcode, can only be implemented as a history record, not as a currentsemantics basis.

## 13. Scope of impact and invariant

This change is `option-source + validation + persistence + commit-effect` and does not directly change the conversation protocol, queue or replay semantics.

| Grade          | The impact                                                       | Why?                                                          |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------- |
| must-inspect   | `packages/provider` resolver, Account Provider Service, Registry | Configuration coverage and ultimate fact owner                |
| must-inspect   | `/client/configs` Provider / Model sync                          | The old remote fact source needs to be removed                |
| must-inspect   | CLI ModelFactory, reasoning policy, API adapters                 | Model Rules must generate the same final request              |
| must-inspect   | OffPeak execution-scoped model source                            | Static configuration and single-cycle accessmaterials         |
| should-inspect | Provider Settings, model selection candidate                     | The registry is used by all but different savemantics.        |
| should-inspect | Start/Coding/Team Plan availability                              | Start Plan only returns the dynamic model ID                  |
| conditional    | Video / modality settings                                        | Staging New capability to Effective Model Config              |
| invariant-only | desktop continuous / mobile replayable                           | Provider shutdowns cannot change messengerestoresemantics     |
| invariant-only | local / remote workspace                                         | Remoteenvironmentcontinue has its own executive configuration |

It must be maintained:

1. The Personal Provider Config is finally in effect;
2. Account only binds the Built-in account Provider, not the Personal custom Provider;
3. Personal Model Config Rules after PixCode Built-in Rules;
4. Model Rules resolve the final API type of Effective Provider Config;
5. `models[]` is a full list of Provider members that is not converted into an authorization crossover;
6. Normal API Providers can still save static API Keys; account type Provider Config does not manageaccountcredential;
7. The end of the service is always the ultimate authentication and authorization authority;
8. Active Model that has been created is not updated by settings;
9. The desktop does not send local providers/credential snapshots to the remote environment;
10. Do not restore the old Provider Store, Catalog, Workspace Snapshot or Runtime fallback as the model fact source.

## 14. Implemented in order

M 3 is executed in the following order:

1. The first thing to do is to write the decision as a Provider resolver, Account Service, Model Rules and wire layer test.
2. The way in which staging integration is implemented by the user, while staging products are maintained outside the Provider's domain;
3. Translate the staging of the Provider/Model static facts into Built-in Config and Model Rules;
4. Access the Video with the input/output format UI, but not restore the old Store, Catalog or Snapshot;
5. delete `/client/configs`'s Provider/Model sync, old protocol fallback and specific model hardcode;
6. The static fact source of the OffPeak is closed; the full Provider accesses the Registry, accessmaterials are injected upon request;
7. Confirm with reference audit that the old entry point and model specification have been withdrawn;
8. Update is still using the old-level order architecture documentation.

## 15. Accepted

The following is a list of the most common types of data breaches in the United States.

- The Provider overlay order is Built-in -> Account -> Personal;
- Account Service does not read Personal Providers;
- Model Rules is a PixCode Built-in + Personal array spell, and works as an Effective Provider.
- The Start Plan dynamic model set correctly covers the Built-in default set, while the Coding/Team Plan retains Built-in models;
- The API Key and the account credential follow the correct configuration/parsing path respectively.
- `/client/configs` is no longer issuing the Provider/Model Registry static fact;
- All specific model reasoning hardcodes have been deleted;
- The final HTTP request behavior of `ox-alpha` and other supported models is not reversible;
- The fact that the OffPeak static model is built-in/Rules, and that single-cycle accessmaterials are not persistence as normal Provider;
- The capability for video, image, and more is from Effective Model Config.
- Current Active Model, Local/Remote ownership and desktop/mobile messagesemantics remain unchanged;
- Typecheck, Lint, Provider/Registry/Account/Adapter wire/OffPeak/Settings Tests are passed.

The round of integration topology has been decided to merge locally; the way remote branches are handled is still decided by the user separately, not by the submission.

## 16. Implementing the record

This round was completed using the `origin/staging@bcb119437370b74b6460b89975afae2ef5cdea33` local merge baseline:

- Provider resolver and Account Provider Service are closed under Built-in -> Account -> Personal;
- The reasoning behavior of `ox-alpha`, `GLM-x-preview-f`, `x-preview-f-free` is entered into Built-in Rules;
- The default policy is no longer a model name for the static fact that the Registry is synthesized;
- `/client/configs`'s Provider/Model fact parsing, sync with remote matcher has been deleted;
- `builtin:offpeak-idle-plan` current provides static members with unreleased `executionOnly` intermediate implementation; M 4 changes it to the general `visibility: "hidden"`, complete Endpoint with `request-auth`, without retaining the intermediate field;
- Video, Image and reasoning consume only Effective Model Config;
- Video, model model editing and other changes to the Provider's out-of-domain products are retained.

### 16.1 Verifyresult

| Verify scope                                                  | result                                                                                                                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`                                              | The                                                                                                                                                                                                           |
| `pnpm --dir apps/pixcode-cli -r --if-present typecheck`       | CLI workspace package with typecheck script all passed                                                                                                                                                        |
| `pnpm lint`                                                   | By: 0 error, 39 article staging                                                                                                                                                                               |
| Provider / Account / Registry / OffPeak / Settings            | 9 file, 117 test passed                                                                                                                                                                                       |
| CLI Video / reasoning / Registry Focused single measurements  | 13 file, 185 test passed                                                                                                                                                                                      |
| Provider settings Conflict Closure Focused Single Measurement | 5 file, 93 test passed                                                                                                                                                                                        |
| `pnpm test:unit`                                              | 12,296 passed through ⁇ 25 skipped ⁇ 30 failure; failure only located in 7 Windows packing ⁇ MacOS certificate and CUA native environmenttestfile, with no interaction with this wheel changes Provider/Model |
| 78 with a modified/newfile `oxfmt --check`                    | The                                                                                                                                                                                                           |
| `git diff --check`                                            | The                                                                                                                                                                                                           |

Warehouse-level `pnpm fmt:check` will still be blocked by the existing binary `apps/pixcode-cli/tests/gb2312.js` and Electron HTML fixture used to solve test failures, so this round is blocked as a change of format check for the actual modification/newfile, without rewriting these unrelated fixtures.

This round generates only local merge commit, no push, no remote branch.
