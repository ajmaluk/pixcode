# 07 Account Connection selection with Access

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The target design is [`../design/registry/configuration.md`](../design/registry/configuration.md), [`../design/registry/runtime.md`](../design/registry/runtime.md), [`../design/registry/model-creation.md`](../design/registry/model-creation.md)
>
> Pre-set: [`todo-03-provider-model-ownership-and-property-totality.md`](./todo-03-provider-model-ownership-and-property-totality.md) first establishes the only Registry-complete type boundary; this task is intended to enhance the structured Access and integrity of `account`.

## 0. Actual delivery

- Settings has saved only `providerFamilyConnectionSelections`; the old mode/selected-key binary states have withdrawn from the official production chain;
- Start,Individual,Team is fixed by the Built-in Provider's own declaration `family + planKind`, Account Resolver generates a complete Account Overlay by structured selection, without maintaining the Provider ID to the plan's run time control panel;
- The full Access of the enabled Account Provider is fixed to the Registry/Active Model, requestauthentication consumes only the structure, while `accessId` remains opaque to the consumer;
- Off-Peak and Official MCP have consumed full Account Access, no longer parsing connection keys or comparing scoped/unscoped IDs;
- Account accessId, credential cache, account switching failure and Team scope are handled by the same Credential/Auth chain;
- The old Settings field and the old string key only existed in test/one-time migration input, not in current AppSettings, Protocols, Registry or Request Auth.

## 1. Tasktarget

To combine the user connection selection, the fact of the user connection, the account connection, the account built-in provider config and the request period authentication of the provider family into a structured link, delete the hidden protocol that resolves the string `selectedConnectionKey` and `accessId`.

```text
current

AppSettings
├─ modelProviderFamilyModes[family]
└─ modelProviderFamilySelectedKeys[family]
          |
          | preset:/coding-plan:/team-plan: Strings
          +--------------------+----------------------+------------------+
          |                    |                      |                  |
          v                    v                      v                  v
Account Resolver       Settings / Usage       Off-Peak / MCP       Task / Session
          |                    |                      |                  |
          `-------- Each of them parse / match / rebase / startsWith -----------'
                               |
                               v
                  scoped accessId Re-encrypted account identity

target

AppSettings.providerFamilyConnectionSelections
          |
          | Structured user selection intent
          v
Account Connection Resolver
├─ current accountInternal facts
├─ entitlement / availability
└─ selected structured connection
          |
          v
Account Connection Result
├─ status
├─ resolved access { family, planKind, Team scope?, opaque accessId }
└─ models?
          |
          v
Account Built-in Provider Config
          |
          +--> Registry / Model Fixed Account Access
          +--> Request Auth
          +--> Off-Peak
          `--> Official MCP
```

This task is not renamed to `selectedConnectionKey`, nor is it focused on the current string parser to another helper. The goal is to allow Settings to save structured selection intent only, allow Account Connection Resolver to be the sole interpreter, and allow the executing consumer to directly read the completed Account Access in the Provider Config.

Todo 03 does not implement structured account Access for this task in advance, nor does it create temporary Account Access DTO. The `RegistryProviderConfig` of Todo 03 was constricted according to the existing Access Schema; when this task modified `ZhipuAccountAccessConfig`, the sync expanded to the same `CompleteProviderAccessConfig`, `requireComplete` and complete sequencing contract.

## 2. The verdict has been confirmed

### 2.1 User selection using a structured single field

The settings state that must be maintained by the two atoms are:

- `modelProviderFamilyModes`;
- `modelProviderFamilySelectedKeys`.

The following is the list of the countries of the world:

```ts
type ProviderFamilyConnectionSelection =
  | { kind: "api-key"; providerId: string }
  | { kind: "start-plan" }
  | { kind: "individual-coding-plan" }
  | {
      kind: "team-coding-plan";
      productId: string;
      organizationId: string;
      projectId: string;
    };

interface AppSettings {
  providerFamilyConnectionSelections?: Partial<
    Record<ProviderFamilyDomain, ProviderFamilyConnectionSelection>
  >;
}
```

`kind` already contains API Key/OAuth with specific plan formats, and no longer maintains independent mode. `providerFamilyDomain` continue expresses the currently active Provider Family, not deleted or merged in this task.

Account Plan selection does not save Built-in Provider ID, nor does it infer from Built-in Provider ID plans. The external Family, `kind` and Team Scope are structured inputs for Account Connection Resolver to find the connection; API Key selection retains the Provider ID of the actual user selection. Currentloginaccount is analyzed by the Account Connection Service internally, not in Settings or Provider Config.

### 2.2 Start, Individual and Team are independent Built-in Providers

The same Family's Start Plan, Individual Coding Plan, Team Coding Plan are defined as separate PixCode Built-in Provider. `access.family` and `access.planKind` of each Provider are fixed, allowing no Coding Plan Provider to deform between Individual and Team while running.

The normal Settings process is only selection one in the same Family's interconnection of accounts; the Account Built-in Overlay is only aligned with the Provider for `family + planKind` and set to enabled and the rest of the Account Provider to disabled. Resolver scan Access of Built-in Provider self-declaration, not maintaining Start/Individual/Team Built-in Provider ID checklist.

Individual and Team can declare the same model ID; Registry identity remains `providerId + modelId`. The normal selection process is only one Provider enabled, so Selection only appears on the current connection model. The user manual follows the usual Config semantics when using Personal Config enable multiple Providers, without adding source permission validation.

The target Built-in identity uses a clear name, not reserving the formal semantics of a coding plan provider that represents two types of plan providers:

```text
builtin:pixcode-start-plan
builtin:pixcode-individual-coding-plan
builtin:pixcode-team-coding-plan

builtin:account-provider-start-plan
builtin:account-provider-individual-coding-plan
builtin:account-provider-team-coding-plan
```

The old `builtin:*-coding-plan` was only available on a one-time Settings/Personal/Selection importer. The migration machine can map the Individual or Team to the corresponding new Provider from the structured selection of the same migration; the non-judgmental manual configuration produces a clear diagnosis, not duplicating to two Providers, nor long-term maintenance of running alias. Compulsorily delete importer and old ID constants after the end of the upgrade window.

### 2.3 Account Connection is the authentication of the connection

Account Connection Resolver readcurrent Family, structured selection, login account identity, rights, Credential Port and Plan API, output results by Provider:

```ts
type AccountProviderConnectionResult =
  | {
      providerId: string;
      status: "available";
      access: CompleteZhipuAccountAccessConfig;
      models?: readonly string[];
    }
  | {
      providerId: string;
      status: "unavailable";
    };
```

Renderer, Usage, Off-Peak, Official MCP, Task and Session are no longer interpreting the Settings string.

### 2.4 Provider Config Fixed Structured Account Access

The following is the list of the most commonly used methods for accessing the `account` Access target structure:

```ts
type ZhipuAccountAccessConfig =
  | {
      type: "account";
      accessId?: string | null;
      family: "pixcode" | "account-provider";
      planKind: "start-plan" | "individual-coding-plan";
    }
  | {
      type: "account";
      accessId?: string | null;
      planKind: "team-coding-plan";
      family: "pixcode" | "account-provider";
      productId?: string | null;
      organizationId?: string | null;
      projectId?: string | null;
    };
```

PixCode Built-in Provider Config Predeclaration fixed `family + planKind`; the specific Scope of the Team and the `accessId` of all Plan can be omitted. Account Connection Resolver uses these fields with Settings selection, current account and rights to find connection; Account Built-in Provider Config replaces the entire Access for the same Plan as a whole. The `accessId` of the enabled Account Provider is not empty, and the Team also requires full Scope.

Account Built-in Provider Config is the immutable snapshot required to execute the Provider/Model. `accessId` is a stable, non-sensitive connection identity, but consumers must consider it as an opaque value that cannot be identified as Plan, Family, Team Scope or account. The current account identity is only used by the Account Connection Service to generate, search for and disable `accessId`; the old `accessId` cannot be credentialised after the account is switched and does not copy `accountIdentity` into the Provider Config.

This task can temporarily maintain the existing accessId byte format and Credential Store key to avoid unnecessary credentialmigration; maintaining the existing format does not constitute a continuum for the parsing of the format. After the compatible window is over, only the old format migration code that is actually still needed within the Account Source/Importer can be kept until the Unified Retirement Point.

### 2.5 UI editable is not Schema permission

The settings page may not display Account Access, or the Built-in field may be read-only, but Config Schema does not prohibit users from manually writing these fields. Personal continue using the general overlay:

```text
UI Not provided Account Access edit
        !=
Personal Schema Prohibited expression Account Access
```

Schema and Registry only check the structure, discriminant and Effective Config integrity, not check `accessId` or account Access field whether it is generated by Account Built-in Source. When a user's manual write structure is complete but the connection is not operational, the Source permission system is not added due to Request Auth or service end authentication failure.

### 2.6 Off-Peak and Official MCP are part of this task

Off-Peak and Official MCP current both re-read Settings and resolve `selectedConnectionKey`. This task is responsible for migrating the two to Account Connection / Effective Account Access, not leaving M 4 or other tasks.

Off-Peak current also has a clear bug candidate: the account provider's `accessId` with account scope, while `selectedConnectionKey` without, the code directly comparing the two would render the valid connection unusable. This comparison is done by deleting the target without increasing the scope of the target and then comparing the compatible helper.

## 3. Current facts and effects

Current accurate text scandisplay, `modelProviderFamilySelectedKeys` or `selectedConnectionKey` appears at least in a 37 non-single test file: UI 18, Services 11, Shared 5, Desktop 3.

| Scope                      | Current responsibilities                                 | target                                                                  |
| -------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| AppSettings / Schema       | persistence mode with string key                         | Single structured selection                                             |
| Provider Settings          | Navigate, switch, restore and pending state              | edit structured selection                                               |
| Account Resolver           | Resolve the Plan/Team key and generate the accessId      | Find the connection and generate the accessId by using the Access field |
| Request Auth               | From the accessId, identify Plan, account and Team Scope | Consume full account access                                             |
| Usage / Entitlement        | Context from selected key                                | Consumers Account Connection View                                       |
| Session / Task / Repo Wiki | Selected keys are passed through the layer               | Delete the transmission using Registry/Account Service                  |
| Off-Peak                   | Analyze Settings and compare two IDs                     | Consumers' current account access                                       |
| Official MCP               | Re-analysis of Plan and Team Scope                       | Consumers' current account access                                       |
| Desktop remote host        | Temporary build selected key map                         | Directly transmit structured Account Access                             |

### 3.1 UI Surface Matrix

| User scenes                         | UI entry point            | Draft/Exhibit owner     | Submit the drop-off point | This task changes                     | The border is isolated                             |
| ----------------------------------- | ------------------------- | ----------------------- | ------------------------- | ------------------------------------- | -------------------------------------------------- |
| Switch to API Key/planconnection    | Provider Settings         | local pending selection | AppSettings               | Submit structured selection           | Do not change the Personal Provider Config         |
| See currentconnection and plan      | Provider Settings / Usage | Account Connection View | No or Usage request       | Not solving access id/key             | Dynamic Quota Not entered the Registry             |
| selectionmodel                      | Composer model control    | Composer Draft          | Session/Task command      | Candidates are from the Registry only | Not switching connections in the model selector    |
| create the time-to-task             | Off-Peak entry            | Off-Peak support view   | Off-Peak service          | Host Consumption Account Access       | Don't send credentials to the Renderer             |
| Restoreconnection after OAuth login | Root callback             | AppSettings             | Setting Service           | Writing structured selection          | Settings mount failed to rearrange valid selection |

Automation,Subagent and Repo Wiki share only Registry model candidates, and do not have Account Connection selection. The code that currently passes the selected keys to these paths is a delete bridge, not a representation of product semantics.

### 3.2 State owner and submit point

| State/ Facts                                    | Authorized Owner                  | persistence/cache                | Consumers                     |
| ----------------------------------------------- | --------------------------------- | -------------------------------- | ----------------------------- |
| Current connection selection intent of the user | AppSettings structured selection  | `setting.json`                   | Account Resolver, Settings UI |
| Identity and rights of currentaccount           | OAuth/Account/Plan services       | Each has a cache.                | Account Resolver              |
| Current Available Account Connection            | Account Provider Service          | last-known-good Account Source   | Registry, Account Views       |
| Provider to execute Account Access              | Effective Provider Config / Model | Registry revision / Active Model | Request Auth                  |
| API Key/JWT/Team Secret                         | Credential / Request Auth service | There is a Credential Store      | One-time request attempt      |
| Off-Peak Ticket/Auth                            | Off-Peak execution context        | current sending memory           | idle Model request-auth       |

## 4. Impact Brief

| field            | The Conclusion                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Developer intent | delete accountconnection string protocol with cross-layer transmission, unified selection, Provider Access and requestauthentication |
| Capability       | Provider Registry, Plan Entitlements, Provider Settings, Off-Peak, Official MCP                                                      |
| Change layer     | `persistence`, `option-source`, `validation`, `commit-effect`                                                                        |
| Operating mode   | implementation-handoff                                                                                                               |
| Primary seeds    | `AccountProviderConnectionResolver`, `AppSettings`, `resolveOffPeakCredentials`, `resolveOfficialMcpCredentials`                     |
| Out of scope     | The following are the steps to be taken to ensure that the system is fully functional:                                               |

| Grade          | Relationships                                           | Why?                                                                                      |
| -------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| must-inspect   | AppSettings -> Provider Settings -> Account Resolver    | The persistence/commit main chain of selection                                            |
| must-inspect   | Account Resolver -> Account Built-in Config -> Registry | The only projection chain of structured connections                                       |
| must-inspect   | Active Model -> Request Auth                            | The old model can't follow the new account when the account is switched                   |
| must-inspect   | Account Access -> Off-Peak / Official MCP               | current Repeat parsing strings and ID comparison breaks when clicking                     |
| should-inspect | Usage / Entitlement / Sidebar                           | Current from selected key/accessId                                                        |
| conditional    | Local/Remote Host Account Source                        | Remote Environment must use its own Account Source                                        |
| invariant-only | desktop continuous / mobile replayable                  | This task does not change task/session/stream restoresemantics                            |
| evidence-only  | existing connection-key helper tests                    | The only proof of the old protocol behavior is that the old abstract should be preserved. |

The functional graph has already recorded Account Connection source authority, Provider executes snapshot and UI/Schema decryptioninvariant. CurrentEnvironment does not have a codegraph tool available, and the effect uses semantics charts and precise `rg` call point checks; the implementation still requires `dep:refs`, TypeScript and test add-on symbol-level proofs.

## 5. Scope and order of implementation

### Step A: Test freeze and structured selection

- Write a failures test for API Key, Start, Individual, Team project selection and restore to restart.
- Structured selection with strict Schema in Shared;
- AppSettings is changed to a single `providerFamilyConnectionSelections`;
- Provider Settings pending state, save, OAuth reset restore and default initialize a submit complete selection;
- The `providerFamilyDomain` remained independent.

### Step B: Account Connection with Provider Access

- Define Start, Individual, Team Built-in Provider for each Family; delete Individual/Team shared Provider;
- Each Provider has a fixed declaration `access.family + access.planKind`, Team Effective Access with full Scope.
- Account Resolver looks for connections by structured Access and selection, without maintaining a Built-in Provider ID checklist;
- `AccountProviderConnectionResult.available` returned the complete `ZhipuAccountAccessConfig`;
- The account connection service uses the current account to generate and disable opaque accessId, without projecting accountIdentity into Config.
- Account Built-in Config selects the entire project of the Provider as complete Access, builtinModelIds and enabled=true; other Account Provider projects enabled=false within the same interdependent range;
- The full result of the atom release when Account Resolver success; the full version of the Snapshot is kept by the Service when it is externally dependent on failure, not as a local LKG;
- delete the half-set of the Provider `unknown + previousProviders` restore branch, without the new Family/Provider fault isolation protocol;
- `validateComplete` / `requireComplete` validation structure integrity, no validationfield source or real rights benefit;
- ModelFactory/Model is a fixed account access.

### Step C: Request Auth closes with consumers

- Request Auth is a selectionauthentication process for the `family + planKind`, which is used to obtain the corresponding dynamic materials using the opaque accessId.
- Team Key/Header uses the explicit Scope in Access, not the accessId;
- delete the hard-coded mapping of Family/Plan to the Built-in Provider ID in Request Auth and Account Resolver;
- Usage,Entitlement,Reset,Sidebar and Provider Settings using Account Connection View;
- Host no longer judges whether an official version security validation is required by `start-plan:`'s foreseeable; Request Auth expresses through existing type-interaction/error boundaries;
- Keep the Credential Store current key constructed with a full accessId unless the test proves migration is necessary.

### Step D: Delete the cross-layer selection

- delete the selected keys in the PixCodeTask,PixCodeSession,Agent,workspace prepare,Repo Wiki,thought catalog;
- Runtime only enables Access to be executed through the Provider/Model in the Registry;
- Renderer only changes selection in Provider Settings, without inserting it into ModelSelection or Session state;
- Remote Workspace continue is generated by the Account Source of the target environment.

### Step E: Off-Peak with the Official MCP

- Off-Peak to obtain current valid Individual/Team Account Access; Start/API Key continue by product ruleereject;
- Direct comparison of the delete scoped accessId with the unscoped selected key;
- `OffPeakCredentialSnapshot`, `OffPeakCodingPlanSupport` delete `selectedConnectionKey`;
- The Official MCP uses the same Account Access to judge the Individual/Team scope;
- The credential analysis continues to perform consistency checks, but compares Account Source revision/structured connection, without spelling the two generations of credential;
- Renderer does not accept JWT, API Key, Team Secret or any other dynamic credential.

### Step F: Migration and Mechanical delete

- Repository read Once-in-a-lifetime mode/key -> structured selection migration when running old AppSettings;
- Only migration can clearly identify `preset:`, `coding-plan:` and the complete `team-plan:`; damage value is not guessed;
- The old General `builtin:*-coding-plan` Provider ID is structured as Individual or Team ID according to the same selection migration;
- migration Settings,Personal Provider key and persistence ModelSelection that still needs to be restored; manual configuration report diagnosis, not duplicate to two new Providers;
- Old fields are written in binary and are not long-term binaries in the official business code.
- Compulsory deletion of the upgradecompatiblewindow function, old schema field and parser/matcher tests after the end of the upgradecompatiblewindow;
- delete connection-key create/parse/matches/rebase helper and legacy accessId parser without a calling party.

## 6. Test is ahead

### 6.1 Settings and migration

1. API Key, Start, Individual, Team selection, strict round-trip;
2. mode with selected key atom migration as a structured value;
3. Team migration maintains product/organization/project;
4. The key is not used to determine the plan or team scope.
5. OAuth re-routed only updatetarget Family, other Family selection remains unchanged;
6. Settings mount does not cover the already valid save selection;
7. The user switches the connection once they write, and there is no mode/key half-updatestate.
8. The old General Coding Plan Provider ID is based on the explicit selection migration to Individual or Team; discrete input is not guessed or double-written.

### 6.2 Account Provider and Registry

1. Start, Individual, Team, and each other are separate Built-in Providers, and Plan types are not running;
2. The team also produces a complete product/organization/project.
3. Resolver can look up accessId based on structured family/planKind/Team Scope without Built-in Provider ID controls.
4. Normally, only Individual Provider is enabled when selection is Individual, and only Team Provider is enabled when selection is Team;
5. Token/Runtime Key refresh does not change Account Access; switching to an account or Team project creates new Access;
6. Total release at account refreshsuccess, and the entire Snapshot version remains unchanged at any external failure;
7. Personal can cover access as a whole without validating the source credentials;
8. When the manual fake access structure is complete, it is configured to fail due to Config integrity, Request Auth or service end failure.
9. Account Provider enabled AccessID is missing, or Team cannot access Registry when Scope is missing.

### 6.3 Request Auth, Off-Peak and MCP

1. Start, Individual, Team Request Auth does not resolve the accessId string;
2. The old access id cannot obtain the new account credential after the account is switched and the previous network failure;
3. The specific Scope in Access is used by Team Header/Key;
4. Off-Peak's scoped Account Access is properly parsed, with `connection_unavailable` no longer triggererror;
5. When selection switching occurs during credential parsing, complete round retry, without mixing two generations of credentials;
6. The Individual/Team scope of the Official MCP is consistent with Account Access;
7. Start/API Key does not change access to existing Off-Peak/MCP products;
8. Renderer is available support/outcome does not include Secret.

### 6.4 Multipurpose and Regression

1. The desktop, web, and mobile settings pages use the same Setting Service for the same selection;
2. Local/Remote Environment generates account built-in Config by itself;
3. Composer,Automation,Subagent,Repo Wiki candidates are still from the Registry, and their Draft/commit sink remains the same.
4. The following is a list of the most commonly used methods for calculating the number of times a computer can be used:
5. Active Model has been created and can't be followed silently.

The case ID is stable:

| Case ID | Setup                                        | Action                                                                                             | Assertions                                                                                            |
| ------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| AC-01   | save Team selection                          | Restarting Settings                                                                                | Restore the original, no strings parse                                                                |
| AC-02   | Account A create Model                       | Request the old model after switching account B                                                    | The first is that the network does not match the previous identity and does not use the B credential. |
| AC-03   | Team project P1 Active                       | Change the P 2                                                                                     | The old model retains the P 1, while the new model uses the P 2.                                      |
| AC-04   | Personal Handwriting fake account access     | Create and request Model                                                                           | Schema not source rejection; Request Auth clear failure                                               |
| AC-05   | Effective scoped Account Access              | create Off-Peak ticket                                                                             | The second is the uncoped key, which is the uncoped key.                                              |
| AC-06   | Switching connections in credential analysis | The following is a list of the most commonly used methods for calculating the value of a data set. | The two generations of JWT/API Key/scope are not mixed.                                               |
| AC-07   | Remote Environment                           | sync/refresh Provider                                                                              | Using remote account source, not readlocal selection                                                  |
| AC-08   | Individual and Team Provider exist           | Switching structured connection selection                                                          | Only matched Provider enabled, model candidates only appear currentconnection                         |

## 7. Not a target

- Do not overwrite the plan SKU, purchase, discount, quota or service end authorization product logic;
- Do not include dynamic API Key, JWT, Team Secret, one-time security validation Header or Ticket in Provider Config;
- The Commission has not established a single Credential Center;
- The model selection, session selection, app recent or active model lifecycle is not changed.
- The company does not change the capability of remote provisioning, remote settings or login products.
- Do not change queue, continuous/replayable, snapshot or workspace identity;
- This task does not change the existing accessId byte format or Credential Store key;
- The user manual configuration does not include Source permission or a special validation that prohibits the writing of an account access ID.
- Not to be confused with the Badge, Label, Plan documentation in Account Access.

## 8. Completed conditions

The machine is zero:

```text
AppSettings.modelProviderFamilyModes                                   = 0
AppSettings.modelProviderFamilySelectedKeys                            = 0
Production sector/The protocol selectedConnectionKey                                = 0
Task/Session/Repo Wiki/workspace prepare of family selected keys Transmitted   = 0
Business code create/parse/matches Team/Coding/Preset connection key         = 0
UI/Host/Off-Peak/MCP From accessId The answer Plan/Family/Team/account identity = 0
Account Resolver / Request Auth of Built-in Provider ID Plan mapping          = 0
Officially Config/Registry The old general builtin:*-coding-plan Provider ID          = 0
provider.accessId !== selection.selectedConnectionKey                  = 0
OffPeak support/snapshot selectedConnectionKey                         = 0
enabled account The lack of completeness family/planKind/accessId/Team Scope      = 0
```

The local `key`, which is used only for React option identity within the General Select component, is not in the zero range; it is prohibited to use string keys as an account connection protocol across Settings, Services, Protocols, Runtime.

The following is the list of the most common types of sexual harassment:

- The user connection selection is a structured persistence state only;
- Account Connection Resolver is the only explanation of the selection intent to account connection facts;
- Account Built-in Provider Config is the only static snapshot required to execute Account Access.
- Start,Individual,Team is a fixed type of independent Built-in Provider, with normal processes enabling currentselection only.
- Request Auth,Off-Peak and Official MCP consume the same structured Account Access;
- AccessID is considered opaque identity by all consumers;
- UI editability does not change the ability to express Personal Schema;
- The account/connection switch does not allow the Model that has been created to be silently changed to another set of credentials;
- No new or old dual-write, dual-reading or long-term compatibility DTOs.

## 9. Verify and submit

At least execute:

```bash
pnpm test:unit:affected
pnpm typecheck
pnpm lint
pnpm fmt:check
pnpm knip
```

The `pnpm dep:refs`, TypeScript and `rg` are used to decode the re-engineering of the 2. UI modification to execute Provider Settings, OAuth Reconnection, Team project switching and Off-Peak entry point Desktop E E and check mobile web response behavior. If remoteenvironment cannot be verified in full, the submit statement must list the impact and proof of the Local/Remote Account Source.

After the update is complete, the Todo state is delivered to the actual record, and the record is still at the sole importer boundary of the mandatory upgradewindow, and submitted independently of the Conventional Commit.
