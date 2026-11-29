# Todo 26: Smart Spectrum Access Mode Contract Switch with the pseudo-general protocolfield retired

> State: Finished
>
> The date of the event is 2026-08-27
>
> Priority relationship: Todo 24 has completed the cleanup of the specification of `accessId`, accountcreate time binding and request security validation pathname; this Todo replaces the three Access `api-key / account / execution-provided` in Todo 24, `planKind` and the `challenge / requestSigning / executionProtocol` general target field structure according to the subsequent product decision. Other conclusions such as Todo 24's account dynamic authentication, Account Overlay constriction, private credential isolation and end-of-service authorization continue to be valid.

## 1: Final decision

Provider Access no longer uses a set of seemingly consistent, optional field product description protocols that can only be executed by specific smart spectrum products. The official structure only retains two primary Access Types:

```ts
type ProviderAccessConfig = ApiKeyAccessConfig | ZhipuAccountAccessConfig;

interface ApiKeyAccessConfig {
  readonly type: "api-key";
  readonly apiKey?: string | null;
  readonly apiKeyManagementUrl?: string | null;
}

type ZhipuAccountMode =
  | "api-key"
  | "start-plan"
  | "individual-coding-plan"
  | "team-coding-plan"
  | "off-peak";

interface ZhipuAccountAccessConfig {
  readonly type: "account";
  readonly family?: "zai" | "account-provider" | null;
  readonly mode?: ZhipuAccountMode | null;
}
```

`mode` is a simple listing of values, without establishing a secondary object, secondary class or secondary discriminated union:

```json
{
  "type": "account",
  "family": "account-provider",
  "mode": "team-coding-plan"
}
```

Access policies for smart spectrum products are assigned by `access.type + access.mode` only; `family` continue provides access system parameters, and Provider API Config continue provides Endpoint and API protocols. The following pseudo-general options are no longer allowed:

```text
planKind
challenge
requestSigning
executionProtocol
execution-provided
```

This is not to transfer the fact of the protocol back to the Provider ID, Model ID or URL, but to make the limited, real spectrum access type the official Config distinguishing fact.

## 2. Design principles

### 2.1 Type and Mode expressing real access products

```text
access.type
├─ api-key
│  └─ Static of the normal model service API Key access
│
└─ account
   ├─ family = zai | account-provider
   └─ mode
      ├─ api-key
      ├─ start-plan
      ├─ individual-coding-plan
      ├─ team-coding-plan
      └─ off-peak
```

`account` represents the smart spectrum account and product access system, which contains the entry point for the API Key provided by the account in the fixed Family. It does not represent the dynamic account credential of Provider Config management; the specific API Key, JWT, Ticket and Team scope are still analyzed by the Account/Credential Service of the current Environment.

### 2.2 Does not create a generic Config field for a single product behavior

- The official version access security validation is for `account/start-plan` only;
- PixCode V 4 Static access is only for `account/api-key`, `individual-coding-plan` and `team-coding-plan`;
- Off-Peak queues, Ticket expiration and retry are only for `account/off-peak`;
- Normal `api-key` never automatically enters PixCode V 4 because of the Endpoint, Provider ID or Model ID;
- New real access product new `mode` listing, strict Schema branch behavior and poor test, not all Access plug-ins can select fields.

### 2.3 Config Package calls without authorization

Provider Config decides how the client gets the requestmaterials, the package model API calls and explains the product protocols. It does not prove API Key, account, plan or model permission valid, nor does it assume final authentication. Whether the currentcredential is available and whether the request is authorized is decided by the current environment's account/credential service and model service end, respectively.

### 2.4 Built-in with a static identity

The following is a list of the most commonly used smartphones in the world.

```text
PixCode Built-in Provider Config
├─ access.type
├─ access.family
└─ access.mode
        |
        v
Account Overlay
├─ Not changed Access
├─ Projected account state correspondence enabled
└─ Start Additional projection account specific builtinModelIds
        |
        v
Personal Overlay
└─ Just cover it. Source Schema Permitted user field
```

`family/mode` is not an Account Service dynamic state, nor is it a general option on the settings page. Account Connection only provides current login, currentconnection, plan, team scope and credentialstate. Personal continue is the last layer of Overlay, but it does not get permission to rewrite the Built-in `group/family/mode` as a source exclusive. The Personal Overlay of the fixed `account:*` Provider does not write `access`; the API Key for manual input is only for the normal `api-key` Provider.

## 3. Built-in Provider Accurate mapping

### 3.1 Common API Provider

The following Provider is a common settings entry point that does not use PixCode V 4:

| Provider ID            | Access                | V4              |
| ---------------------- | --------------------- | --------------- |
| `zai-api`              | `{ type: "api-key" }` | No, not at all. |
| `account-provider-api` | `{ type: "api-key" }` | No, not at all. |

They continue to maintain `group="standard-builtin"`, with the addition of Provider Process Management by the Common Core, and separate from Family Provider's Account Connection, account credential, enabled and fixed order.

### 3.2 Family API Key Provider

| Provider ID               | Access                                             | V4          |
| ------------------------- | -------------------------------------------------- | ----------- |
| `account:pixcode-api-key` | `account / family=zai / mode=api-key`              | Yes, I did. |
| `account:pixcode-api-key` | `account / family=account-provider / mode=api-key` | Yes, I did. |

They are part of the fixed Family UI. Built-in only declaration `type/family/mode`; the actual API Key is provided by the current account system, and analyzed by Account/Credential Service during the request period, without writing Personal Config,Account Overlay,Registry or Active Model.

Current unreleased implementation also makes these two `account:*` Providers a manual input API Key, and saves Key to Personal Config. This is the middle mode that Todo needs to replace directly, not the target product contract.

See [`Bugfix 09: Account API Key Ownership drift cleanup`](./bugfix-09-account-api-key-ownership-drift.md): Account API settings page, Family mode restore logic and Welcome hand-filled Key entry point, where the account provider is no longer a normal API key provider, writing the boundary while mechanically rejecting the fixed account provider's Personal `access`.

### 3.3 Coding Plan, Start and Off-Peak

| Product entry point                      | Access Mode              | Static behavior                                                                 |
| ---------------------------------------- | ------------------------ | ------------------------------------------------------------------------------- |
| account providers Start Plan             | `start-plan`             | The official version of the security validationmaterials chain; not entered V 4 |
| account providers Individual Coding Plan | `individual-coding-plan` | currentconnectionrequestauthentication; with static access to V 4               |
| account providers Team Coding Plan       | `team-coding-plan`       | current Team scope with requestauthentication; with V 4 static access           |
| account providers Idle Plan              | `off-peak`               | Running time JWT, Plan Key, Ticket and Off-Peak failure protocol; not in V 4    |

Each Provider retains both the exact Provider ID, `group`, `visibility`, Endpoint and model membership. Fixed ID continue is used for Provider identity, Model Selection and task persistence, not for Mode guess.

## 4. Config, Schema and Overlay

### 4.1 Source Schema Ownership of the property

| Source           | Access Facts that can be written                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| PixCode Built-in | Full `type`; full `family + mode` for the Smart Spectrum Provider; Key management entry point for the ordinary API Provider      |
| Account Overlay  | Not allowed to write or replace `access`                                                                                         |
| Personal         | Only the API Key Access for the Common/Personal `api-key` Provider is allowed; fixed `account:*` does not allow writing `access` |

The formal Schema must strictly reject the source overriding field. The settings page does not display the `family/mode` editor, nor does it expose the official version security validation, V 4 or Off-Peak to the advanced bul switch.

### 4.2 Smaller Config and Full Effective

The wheel does not form a second-class Mode Combination. Smaller Config can still leave the allowed leaves missing or explicitly `null`, but Effective Access must be complete:

```text
api-key
├─ type Full
└─ enabled Provider Unfilled before execution API Key

account/All of them. Mode
├─ family Full
├─ mode Full
└─ It doesn't exist. apiKey/apiKeyManagementUrl configurationfield
```

The lack of credential for account dynamics does not render the static Provider Config structure incomplete; real requests are made by Request Auth prior to the network failure.

### 4.3 Overlay rule

- In the Source of `access` that allows writing, the outer layer `access.type` is simultaneously overlayed according to the leaves of the Access Class;
- The external layer of the `access.type` of the regular/personal provider does not simultaneously replace the entire Access branch;
- `mode` is a common listing leaf, with no secondary merge or secondary substitution protocol;
- `access` of the fixed Built-in Spectrum Provider only generates any Access Overlay by Built-in declaration, Account/Personal;
- Effective Config is an independent persistence, and cannot be rewritten in reverse to Built-in, Account or Personal Source.

## 5. The only allocation when running

```text
Effective Provider Access
          |
          v
Active Model Freezing type/family/mode
          |
          v
Every time request attempt by type/mode The only way to get in Handler
```

### 5.1 Common API Key

```text
type=api-key
└─ Use of Config Static in the API Key
   └─ It's normal. TransportNot in PixCode V4
```

### 5.2 Family API Key

```text
type=account, mode=api-key
├─ From current Family Account/Credential Service Analyzing accounts provided API Key
├─ Not read Personal Provider API Key
└─ The following is a list of PixCode V4 Static access
```

### 5.3 Start, Individual and Team

```text
mode=start-plan
└─ currentcompatible Start connection + The official version of the security validationmaterials

mode=individual-coding-plan
└─ currentcompatible Individual connection + Coding Plan Key + V4 Static access

mode=team-coding-plan
└─ Current connection resolution at the same time product/org/project + Team Key + V4 Static access
```

The old Active Model only froze static `type/family/mode`, allowing account services to be executed on current compatible connections and on its own cache/refreshpolicy resolution materials at each request. It does not bindingcreate time account, team project, credential or connection version.

### 5.4 Off-Peak

```text
type=account, mode=off-peak
├─ family It's coming directly from AccessNot from provider.group The following is a list of articles related to
├─ currentcompatible Individual/Team connection
├─ This time, the injection is performed. JWT + Coding Plan Key + Ticket + Team Headers
└─ Adapter enable Off-Peak Line upTicket Expiration and continuation semantics
```

Off-Peak must be able to solve Team scope and credential from the same connection selection, and re-read or fail when account/selection changes, and cannot spell two generations of materials.

### 5.5 PixCode V4

V 4 Static access is determined only by the following model sets:

```text
account/api-key
account/individual-coding-plan
account/team-coding-plan
```

The dynamic release switch and protocol implementation of the official version request security validation remain unchanged (details are maintained only in the official version). The URL, pathname, Provider ID or Model ID cannot be restored.

## 6. Account, Credential and authorization boundaries

| State or fact                                                   | Authorized Owner                          | How do you get into Provider Config? |
| --------------------------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| Built-in `type/family/mode`                                     | PixCode Built-in Provider Config          | Yes, I did.                          |
| Current Family and current accounts                             | current Environment Account Service       | No, not at all.                      |
| currentplanconnection                                           | Account Connection Selection              | No, not at all.                      |
| Team product/org/project                                        | Account Connection Selection              | No, not at all.                      |
| Account identity and Credential Store physical key              | Credential Service Private Implementation | No, not at all.                      |
| Account `enabled` and Start model projections                   | Account Overlay                           | Yes, just corresponding to Field.    |
| Common API Key for manual input                                 | Personal Provider Config                  | Yes, only `api-key`                  |
| The following is a list of the most commonly used account keys. | Account/Credential/Request Auth           | No, not at all.                      |
| V 4 Dynamic release switch                                      | remote Runtime Config                     | No, not at all.                      |
| The final authorization result                                  | Model service end                         | No, not at all.                      |

The public Config, Registry, Active Model, Protocol and UI are not to be reintroduced into `accessId`, `accountConnectionVersion`, `bindingId` or account ID mirror. Account/Credential Service can retain the account isolation, LKG scope, physical Credential Key and single-flight private identity required; these internal keys must not cross model static configuration.

Account last-known-good can only be used within the same private account scope. The old account overlay cannot continue to provide enabled or Start model sets when the account scope has changed; the new state can wait or fail-closed when the success is not resolved.

## The results of the 6.1 implementation were published in the 2026-08-27)

- Provider Config and Runtime have been ported to `api-key | account`, while static smart spectrum access uses `family + mode`.
- Built-in, Provider Schema, Registry, Active Model, Adapter and Bootstrap have deleted the `execution-provided`, `planKind` static field, `challenge`, `requestSigning` and `executionProtocol`.
- Account Overlay only projects the `enabled` and Start account model sets; the Personal Source of the fixed `account:*` Provider strictly rejects `access`.
- Dynamic `PixCodeAccountAccess.planKind` still expresses the current account connection resolution result, not the static field of Provider Config.
- Off-Peak keeps the Provider ID, Group and Ticket/retrysemantics fixed while running; special behavior is driven by `access.type=account + mode=off-peak`.
- The adapter has been redirected to the Provider, the Provider Node, the Services, the Adapter and the Bootstrap; the Adapter has only two existing failures left unrelated to this round.

## 7. Environment boundaries

The fact that each Environment execute has independent Provider and account:

```text
Environment Built-in/LKG
        +
Environment Account Overlay
        +
Environment Personal Config
        |
        v
Environment Registry / Active Model
        |
        v
Environment Account/Credential Service
```

Desktop Local, SSH, WSL, Docker and Standalone Server are both executed by the target Environment local. The desktop does not remotely forward local provider registry or account configuration. This Todo does not change Remote Provisioning, workspace identity, desktop continuous, mobile replayable, Session/Task Queue, Snapshot or restoresemantics.

## 8. UI Surface Matrix

| User scenes                             | Source of the presentation/draft            | submit or run Owner               | The whole thing is done.                                                                                            | It must be isolated.                                                                           |
| --------------------------------------- | ------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Provider settings                       | Personal API Key Draft                      | Provider Settings Service         | `zai-api/account-provider-api` maintains a normal API Key, without V 4                                              | Not going into Family Account processes                                                        |
| PixCode/account provider Family API Key | Account Connection with credentialstate     | Account/Credential + Request Auth | Built-in Mode Fixed to `api-key`, no hand-filled key                                                                | Not writing Personal access                                                                    |
| Start login and request                 | Account Connection + Secure Validation UI   | Account/Request Auth              | Just enter security validation by pressing `mode=start-plan`                                                        | It doesn't affect the standard API Key                                                         |
| Individual/Team request                 | Account Connection                          | Request Auth + Adapter            | Mode to parse current key, with V 4 access                                                                          | Freeze your account or your team scope                                                         |
| Off-Peak create and execute             | Fixed Provider Selection + current accounts | Off-Peak Service + Adapter        | The following is the list of the most commonly used methods of calculating the value of a currency. `mode=off-peak` | The Commission is also responsible for the implementation of the Commission's recommendations. |
| Usage/Entitlement                       | Account/Subscription Service                | Usage Services                    | The state of the product is not based on Effective Access but on the state of the product.                          | No change in refresh and billing policies                                                      |

## 9. Implementing the cut

### Slice A: Official Design and Failuretest

1. The two-tiered `type + mode enum` update configuration, runtime, settings, model creation and access protocol design of the Todo;
2. The three Access Type with the Todo 24 tag and the general protocolfield structure have been replaced by the Todo;
3. update Feature Graph `accessId`, common protocol field and `request-auth` old invariant;
4. Adding a strict Schema, Source ownership, Built-in mapping and running Mode class failures test.

### Slice B:Config, Schema and Built-in

1. `ApiKeyAccessConfig` delete the common protocol field;
2. `ZhipuAccountAccessConfig` uses `family + mode enum` and deletes `planKind`;
3. delete `ExecutionProvidedAccessConfig` and `ProviderAccessProtocolInput`;
4. update Source Schema, Overlay, sequencing, Personal projection and validation of completeness;
5. migration all Built-in Provider; `zai-api/account-provider-api` ensures that you have a normal API Key and no V 4;
6. Family API Key, Individual, Team, Start and Off-Peak write accurate Mode;
7. `ZhipuAccountAccessConfig` No declaration API Key field, Personal Source does not allow `account:*` to write `access` for fixed.

### Slice C: Account and request period authentication

1. Account Resolver only handles `account`, with availability as low as `mode`; Start additional projected account model set;
2. Account Overlay no longer recognizes `execution-provided`, `planKind` or the general protocol field;
3. Request Auth to resolve the current connection by `family + mode`; `mode=api-key` to take the API Key provided by the current account, not to read Personal Config;
4. Team maintains the scope/credential consistency of the same selection with Off-Peak;
5. Account LKG Add or retain private account scope Stripe-protected, not public chain.

### Slice D: Protocol, Active Model and Adapter

1. Shared/Agent Protocol uses the same `type/family/mode` structure;
2. Active Model freezes Effective Access completely and does not create capability DTO;
3. Adapter is a static key, request author, official version security validation and off-peak handler, according to Mode selection.
4. delete `requestSigning`, `challenge`, `executionProtocol`, `execution-provided` and the consumption while running;
5. Keeping V 4 dynamic rollout and Signer protocol implementation, and not restore any URL/ID/path business judgments.

### Slice E:Services, UI and Cleanup

1. The official version security validation UI is changed to identify `account/start-plan`;
2. The Family UI only displays the Built-in Mode corresponding to the product entry point, and does not provide the Mode or API Key edit controls.
3. The existing Family login API Key form is no longer used for `account:*` persistence Personal API Key; the manual Key is only used for Personal Config on the regular `zai-api/account-provider-api` Provider;
4. Off-Peak selectioncontinue uses a fixed Provider ID, access behavior only looks at Mode;
5. Usage/Entitlement continueread Account/Subscription, without the push-back status from Access;
6. Synccurrent Design, Feature Graph, step index and Todo 24 are superseded by explanations.

## 10. Test program and acceptance case

### 10.1 Config and Source boundaries

- Two types of first-level Access Type are strictly parsed, Overlay, `null` and JSON round-trip;
- `account.mode` is a complete analysis of five enumeration values;
- The official Schema rejects `planKind/challenge/requestSigning/executionProtocol/execution-provided`;
- Account Schema rejects `access`; Personal Schema rejects to `account:*` write any `access` fixed;
- All modes of `account` reject `apiKey/apiKeyManagementUrl`;
- Effective Access is not available in the Registry when `family/mode` is missing.

### 10.2 Built-in mapping

- `zai-api/account-provider-api` is the normal `api-key` and does not enter V 4;
- The two Family API Key Providers are `account/api-key`;
- The PixCode/account provider provider provider for Start, Individual, Team, Off-Peak and Family/Mode are all declared correct.
- Built-in JSON does not contain the actual API Key and the old protocolfield.

### 10.3 Is shown in vertical direction when running

- The standard API Key uses a static key, the standard Transport;
- Family API Key is parsed from the current Account/Credential Service Key, does not read Personal Config, and only enters request security validation when the dynamic switch is turned on;
- Manual `zai-api/account-provider-api` does not call Account Request Auth, and even when the dynamic switch is turned on, it does not enter the security validation.
- Start only enters the official version access security validation chain;
- Individual/Team will parse the current compatible connection each time and enter the security validation on a dynamic switch;
- Use the scope/key of this analysis after switching the team account or project;
- Off-Peak insert JWT/Key/Ticket, enabled with both queue/expired semantics and no security validation;
- Prior network failure when currentconnection is incompatible or materials are missing;
- Registry update only affects later created models, old models static access remains unchanged but can be resolved current compatible credential.

### 10.4 State and cross environment

- The same account refresh failure can be retained in LKG; the same account refresh failure cannot be used again after account switching;
- Account Overlay and the corresponding Built-in revision atom release;
- Local, SSH/WSL/Docker and Standalone use the Provider/Account services of the target environment;
- Model Selection, common queue, Off-Peak task identity and desktop/mobile restore boundaries remain unchanged.

## 11. Mechanical Zero

The production of the public chain is completed and at least:

```text
access.planKind                              = 0
access.challenge                             = 0
access.requestSigning                        = 0
access.executionProtocol                     = 0
Access Type execution-provided               = 0
ProviderAccessProtocolInput                  = 0
ExecutionProvidedAccessConfig                = 0
Production public chain accessId                           = 0
Production public chain accountConnectionVersion            = 0
From provider.group The following is a list of articles related to Access family           = 0
by URL/path/Provider ID/Model ID The following is a list of articles related to V4 Or Mode = 0
zai-api / account-provider-api of V4 Access to the              = 0
ZhipuAccountAccessConfig.apiKey                   = 0
ZhipuAccountAccessConfig.apiKeyManagementUrl      = 0
Fixed account:* of Personal access               = 0
From Personal Config Analyzing the account API Key            = 0
```

The following are the following:

- history of the implementation of old field evidence in the documentation;
- Credential Service private account identity, physical key and LKG scope;
- dynamic switching and internal protocol state of the official versionrequest security validation;
- Off-Peak fixed Provider ID, Task ID, Ticket marker and both state machines;
- Account Connection owns the connection selection `kind`, but cannot project it back to Provider `planKind`.

The mechanical check must audit the exceptions step by step and the residues cannot be produced with a broad allowlist hide.

## 12. Non-target and invariant

The book Todo does not deal with:

-Remote Provisioning;

- Provider Release Business Integrity Release exclusion;
- Verify real accounts and official products by one person;
- The off-peak string error protocol structure;
- Model Properties, Reasoning, model selection, queue or restore reconstructing;
- Secondary Mode discriminated union; only when there is a real need for extended Mode exclusive structures is designed separately.

It must be maintained:

1. The Provider Overlay sequence is still PixCode Built-in -> Account -> Personal;
2. Account Overlay is limited to Built-in IP Providers and not to Personal-only Providers;
3. Personal is the final layer of coverage that allows the field, but cannot break through Source Schema to rewrite the Built-in exclusive status;
4. Provider Config is non-management dynamic account credential, and does not assume final authorization on the service end;
5. Active Model Static Facts cannot be changed, and request period accountmaterials allow for current compatible connection resolution.
6. `provider.group` is responsible for the display of the classification only, and `access.family` is responsible for the intellectual spectral access system only;
7. Normal `zai-api/account-provider-api` save manual Key and no V 4; Family API Key Provider uses only the Key provided by the account and access to V 4;
8. Off-Peak, fixed ID, group, hidden visibility and taskselection status continue to be maintained;
9. There is no new second set of Registry, access capability DTO, credential center or execution of a dedicated Model.

## 13. Finished definition

The following conditions are met:

1. Access Type and Smart Spectrum Mode are listed in the official Config, Schema, Registry, Protocol and Adapter;
2. Built-in Provider all migrated to the correct type and Mode, the normal PixCode/account provider API explicitly withdraws from V 4, Family API Key explicitly changes to account credential source;
3. Account Overlay, Request Auth, Official Version Security Validation, Off-Peak are all assigned by `type/mode` only;
4. The old General Protocolfield and the `execution-provided` complete production machinery to zero;
5. Account Private LKG scope to prevent cross-account duplication, but no public accountbinding re-enters the model chain;
6. The authority of the Environment-local Provider/Account and the atomic nature of the overlay remain unchanged;
7. current Design,Feature Graph,Todo 24 superseded explanation and realisation of the facts consistent;
8. Provider Node Services Shared Adapter Bootstrap UI-based testing is passed;
9. `pnpm typecheck`, `pnpm lint`, related format check, `pnpm knip` passed with mechanical residue check;
10. The affected common API keys, Family API keys, Start, Individual, Team, Off-Peak and Remote Environment regression are passed and used Conventional Commit submit.
