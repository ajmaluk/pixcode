# Todo 49: Hand-filled API and Coding Plan credential boundary switching

> State: Finished
>
> The date of the event is 2026-08-31
>
> The first is the "Fireflowers" and the second is the "Fireflowers". [`todo-48-account-api-and-manual-api-key-boundary-cleanup.md`](./todo-48-account-api-and-manual-api-key-boundary-cleanup.md)

## 1. Target

Revocation of the Provider rebuild without staging of the product-based Account API Provider, restore staging of existing product semantics:

```text
Family By weight API
└─ zai-api / account-provider-api
   ├─ access.type = api-key
   ├─ group = zai-family / account-provider-family
   ├─ Built-in enabled = trueFixed Addition Family configuration
   ├─ User hand filled API Key
   ├─ Built-in Provided Endpoint / API Schema / models
   └─ Personal save Key and permitted Overlay

Account Provider
├─ Start Plan
├─ Individual Coding Plan
├─ Team Coding Plan
└─ Off-Peak
```

The coding plan reserves the capabilitycontinue of the project key to automatically obtain the model request, but it is only the internal requestauthentication of the coding plan and cannot be interpreted as the API of the hashing account.

## 2. The only credential chain

### 2.1 API by weight

```text
User hand filled Key
      |
      v
Personal Provider Config
      |
      v
Effective access.type = api-key
      |
      v
ModelFactory / Adapter The direct use of Key
```

- The Provider identity is fixed as `zai-api` / `account-provider-api`;
- The two are fixed to the API slot for the `zai-family`/`account-provider-family` pumps, respectively, without entering the normal pump add-on provider pump candidate;
- Built-in `enabled=true`, does not provide the Provider activation button to the user; lack of Key only means the configuration is incomplete, not executable;
- The first is the creation of a custom provider.
- Do not copy Built-in Endpoint,Schema or model members to Personal Config;
- Family connectionselection can continue to use `kind: "api-key"`, but must refer to the above common API Provider;
- Do not enter the Account Overlay, Account Request Auth or Coding Plan entitlement chain.

### 2.2 Coding Plan

```text
currentloginaccount
      |
      +--> Individual Coding Plan
      |       `--> According to the individual organization/project Search or createproject Key
      |
      +--> Team Coding Plan
      |       `--> Selected organization/project Get team project Key
      |
      +--> Start Plan
      |       `--> Use of Start Plan JWT
      |
      `--> Off-Peak
              `--> Currently compatible Coding Plan Requestmaterials for connection
```

- The user does not fill in the Coding Plan project key;
- The automatically acquired Key does not enter the Personal Provider Config;
- Individual continue from current accounts discovery to personal organization/project, and then find or create personal project key;
- Team continue to get the Team Project Key using the `organizationId/projectId`, which has already been selected and validated;
- Both routes can share the underlying project key API, but cannot share the identity of the discovery, cache key or credential owner.
- The Resolver is named on a true duty basis to avoid that `AccountProviderApiKeyResolver` is misused again by the normal `api-key` Provider;
- The `account` Mode is used to allocate without adding a policy object or a new general Access abstract.

## 3. Config and Registry changes

1. The following is a list of the most commonly used tools in the world:
   - `account:pixcode-api-key`;
   - `account:pixcode-api-key`.
2. `ZhipuAccountMode` delete `api-key` from `account`; only retains the real account product Mode.
3. Keep `zai-api` / `account-provider-api`, change their group from `standard-builtin` to `zai-family` / `account-provider-family`, and make them the only API Provider of their respective Family.
4. Two Family-weighted API Providers are fixed to `enabled=true` in the Built-in. Built-in continue has fixed Endpoint, API Schema, model members and default sequences; Personal only saves Key and allowed sparse coverage, does not save Family Provider sequences, nor expresses Key absence with `enabled=false`.
5. Family `kind=api-key` selection is resolved to the normal API Provider; Account Resolver no longer lists or projects API Key Mode.
6. The same Family may no longer have the same endpoint, schema, or model in the Registry, but only as a result of the different Access types.
7. Personal Source continue prohibits the actual `account` Provider from covering `access`; normal `api-key` Providers usually allow save Key.

### 3.1 Unified Settings and Registry semantics

Three-Class Providers do not build three sets of user-enabled UI. Provider `enabled` only expresses whether or not it is included in current configuration; Account plan eligibility is expressed by `access.entitled`. After both enters the same Effective Provider Config, the consumption is combined by Settings and Registry:

```text
Effective Provider Config
├─ enabled
├─ visibility
└─ access.entitledJust account)
        |
        +--> Settings: enabled Decided to Built-in Located in the main list or added to the menu
        |
        `--> Registry: enabled + access entitlement + complete + model enabled
```

- The Built-in `enabled=false` of the normal Built-in, when added by Personal Overlay, is clearly written `enabled=true`; the Family weighted API and the Account Provider's Built-in `enabled=true`, fixed to Family;
- The absence of an API Key or other configurationmaterials that do not transcribe `enabled`;
- Account Overlay will not be changed to Provider top layer `enabled`, only update `access.entitled`;
- Provider settings page does not provide a general manual shutdown button. The user fills in the corresponding accessmaterials and the same Resolver naturally allows the Provider to enter the Registry.

## 4. Services and Runtime changes

1. Account Provider Connection Resolver delete `mode=api-key` availability, account identity check and dynamic Key loading branch.
2. Account Request Auth delete `planKind=api-key` branches, only dealing with dynamic materials for Start, Individual, Team and Off-Peak.
3. The API Key Resolver is currently being narrowed down to the Coding Plan task:
   - Individual uses the personal project key;
   - Team continue using the selected team project key;
   - The standard mass-to-mass API never calls it.
4. The key is entered in the `zai-api` / `account-provider-api` Personal Overlay only when you fill in the Welcome and Provider Settings save.
5. delete the old helper, save branch and vice versa test enabled by hand-filing Keyrestore Account Provider.
6. Do not change the Start JWT, Team scope, Off-Peak execution, official version request security validation or end-of-service authorizationsemantics. After the `account/mode=api-key`, the V 4 behavior of the `zai-api` real request must remain the same; it must not be silently deleted because of the deleteerror Provider identity, nor can the V 4 be spread to other normal `api-key` Providers. The boundary is first fixed by the existing Adapter behavior and requesttest when implemented, and static access is then migrated to the correct Family-sized API identity. `account-provider-api`

## 5. UI changes

The Provider settings page reads Effective Provider Config's `access.type` decides the accessconfiguration interface:

```text
access.type = api-key
└─ The exhibition API Key The main features of the system are: Provider modelconfiguration

access.type = account
└─ Show account connection, plan, quota and product status
```

- The pagebuilding parameters of Access that are not new to express `hideApiKeySection`, `readOnlyEndpoints`, etc.
- The `kind=api-key` user documentation in the Family menu is unified into the API of the pump-mass;
- Selection Selection API is displayed by filling the Key interface with the hand after the selection.
- `zai-api` / `account-provider-api` does not appear in the menu of the add-on provider;
- Account Individual/Team page continuehide Endpoint,API Schema and accountcredential, but modelist and model configuration remain editable;
- The API Key entry point and settings pages of Welcome use the same Provider identity and save native language.

The editpermission of Model Config is not determined by the Personal Model Config Rule. Rule is merely a rare persistence result after user modification: all Built-in/Personal Model pages that allow editing are covered by the same Personal Rule save; whether a model member can be renamed or deleted is determined by the member source, and Builtin Model ID is read only and cannot be deleted.

## 6. Cleanup scope

- `account:pixcode-api-key` / `account:pixcode-api-key` is a constant, Fixture, migration instance and test.
- `account / mode=api-key` Schema, Protocol, Resolver, Runtime and Design description;
- Key persistence is filled in by the Account Provider;
- The `restoreFamilyApiKeyProviderForApiKeyMode` and its call parties;
- Key guesses the conditions for displaying the Key in the UI according to the Family/Provider ID;
- The coding plan project key is mistakenly called the account API key class name, comment and log.
- The following is a list of all the different types of data that are available in the database: 26

## 7. Test plan

### Config / Provider

- The built-in only includes two Family Massage Providers `zai-api` / `account-provider-api`;
- Both use the corresponding Family group, built-in `enabled=true`, and not into `addableProviders`;
- `ZhipuAccountMode` reject `api-key`;
- The standard API Provider Personal Key Overlay, JSON round-trip and full validation;
- Account Personal `access` The right to veto the Vietnamese government is still being rejected;
- The same Family does not exist as a repeat-weighted Provider.

### Services / Runtime

- Family `kind=api-key` is a precise selection common API Provider;
- The key is entered in the Active Model without the Account Request Auth.
- Individual Coding Plan automatically obtains the individual project key;
- Team Coding Plan uses the selected team's project key;
- Start using JWT;Off-Peak using current compatible planmaterials;
- Unlogin does not affect the configured hand-filled volume Provider; hand-filled Key cannot be counterfeit Coding Plan can be used for state.

### UI / E2E

- Welcome input PixCode/account provider Key after entering the respective Built-in API Provider;
- The Family Mode API is a key that can be used to save the model and send the request.
- The Key for the Open Time Provider is still visible and enabled, but does not enter the Registry; the Open Key does not automatically disable the Provider;
- Individual/Team/Start does not display the key;
- Family switches do not copy Key, repeat Provider or contaminate Account Selection;
- Desktop, Web and mobile remote control model candidates are identical and selection identical.

### The mechanical verification

- `rg` / `dep:refs` is proven to have deleted Provider ID, Mode and zero remnants of the old helper;
- Providers, Services, UI and other services;
- The following is a list of the most commonly used methods for calculating the number of times the number of users is affected: 2
- `pnpm typecheck`;
- `pnpm lint`;
- The format check with `git diff --check`.

## 8. Finished the standard

- Family has no longer shared error Access semantics with the API and Account planaccess;
- The key, coding plan project key, team project key and start jwt are each filled with a single owner and a single request chain.
- Config, Registry, Runtime, UI and documents do not have the Account API Provider illusion;
- `zai-api` / `account-provider-api` is fixed to Family and not in the normal Add Provider process;
- No access DTOs, page permissions matrix or credential centers for repairing the new second set of Access;
- Test, Review and submit Conventional Commit after the mechanical cleaning is completed.

## 9. Implement results and verify

- `account:pixcode-api-key`, `account:pixcode-api-key` and `account / mode=api-key` have been deleted from Built-in, Schema, Protocol, Resolver, UI, Fixture and modelrule.
- `zai-api`, `account-provider-api` became the only API configuration for two Family's hashing parameters; both were fixed at the Family settings entry point, using `access.type=api-key` and Personal API Key, and no longer entered the normal hashing add-on provider hashing directory.
- Account Start, Individual, Team, Off-Peak only runs account accessmaterials; the Account page uses the Unified Personal Model Rule according to the Effective `access.type=account` hide Endpoint, API Schema and Key, model configuration.
- The Welcome API Key is shared with the settings page using the real Family API Provider identity; automatic access to the Coding Plan project Key is still only part of the Coding Plan request period credential chain.
- Built-in integrity, Access Schema, Account/hand-filled Key Runtime, login and settings page routing tests; mechanical scanconfirm the fictional Provider ID, old Mode and restore helper with zero residues in the production code.
