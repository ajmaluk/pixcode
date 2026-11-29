# Todo 48: Account API with the hand-filled API Key

> State: Study completed/judgment record; not implemented as an independent Todo
>
> The date of the event is 2026-08-31
>
> Source: The account provider settings page after the closure of the Todo 26 and the Welcome API Key link Review

## 1. The problem is

The Provider reconfigured `account:pixcode-api-key` and `account:pixcode-api-key` as `account / mode=api-key`, and assumed that the current loginaccount would automatically provide the API Key as required during the request period.

The latest `origin/staging`'s longitudinal tracking proves that this is not the original product behavior. The `API Key` connection method for staging is to fill in the Key by the user; the code in the login mode create/replicate the Project Key only serves Coding Plan credentialrefresh, and does not constitute a separate API Provider for account size. The current branch also has a `zai-api` / `account-provider-api` normal key provider, so the same Endpoint, model member and API Schema are replicated twice.

```text
User hand filled API Key
   |
   v
Built-in API Provider + Personal Key
   |
   v
Officially Model                                  staging of API Key The Chain

currentloginaccount
   |
   +--> Start / Individual / Team / Off-Peak
   |
   `--> Coding Plan Project required Key The create/The copy   staging The chain of accounts
```

The error is not that the Account API page leaks the hidden input box, but that the account API provider that does not exist on the product base itself has entered the official Config, Resolver, Runtime and UI.

## 2. The border has been confirmed

### The 2.1 staging manual key is a Built-in Provider preset

The most recent `origin/staging@5ebc182b61` link:

```text
Welcome selection account providers and input Key
        |
        v
builtin:pixcode / builtin:account-providerExisted before launch
        |
        +--> Only updated apiKey,enabled,updatedAt
        +--> Endpoint / API Schema / models Keep it up Built-in preset
        +--> Family mode Written by apiKey
        `--> The default model selection is Provider The first model of
        |
        v
Registry In the apiKey mode The exact selection should be Built-in Provider
        |
        v
Runtime Direct use Provider Save the inside apiKey
```

It will not dynamically create a custom provider, nor copy Endpoint, Schema and Modellist when submitted. Execute semantics almost like a plug-in to create a custom Provider that has already filled in Endpoint/Schema/models, and then let the user fill in only Keychain, but the product identity remains fixed Built-in Provider, and participate in Family connection selection.

### 2.2 Automatically create/copy API Key for real use

The `OAuthPresetProviderRepoProviderResolvers.resolveProviderApiKey()` staging does get the real key through a chain of personal accounts:

```text
OAuth / Business access token
        |
        v
getCustomerInfo
        |
        v
Individual organization / project
        |
        v
Search or create pixcode-api-key
        |
        v
copy secret
```

The real key. However, the call-in `loadSinglePresetProvider(..., shouldResolveApiKey)` create is `builtin:pixcode-coding-plan` / `builtin:account-provider-coding-plan`, and only the explicit `refreshCodingPlanApiKey()` opens the branch. The Built-in sync of the normal `builtin:pixcode` / `builtin:account-provider` specifies the write empty Key, waiting for the user to fill it.

Team Coding Plan no longer uses the identity chain of the above-mentioned self-discovery individual organization/project. It uses the `organizationId/projectId` team project key, which the user has already selected and validated. Individual and Team can share the underlying project key API, but the identity source, cache key and credential owner must be kept separate.

Therefore, the underlying capability of the automatic key-taking function is that the input point function of the API product is two things. The former exists, the latter is staging without evidence.

### The 2.3 targetaccess boundary

- `api-key`: User hands fill in Key, Key save to Personal Provider Config;
- `account`: Only used for Start, Individual, Team, Off-Peak accounts that actually rely on account, plan or request period accountmaterials;
- Delete `account / mode=api-key` from the official contract;
- `account:pixcode-api-key` / `account:pixcode-api-key` delete and no longer repeat with the regular API Provider;
- `zai-api` / `account-provider-api` as the only manual API Provider for each Family; its fixed Endpoint, API Schema and Built-in model members come from PixCode Built-in, Personal save only Key and allowed Overlay;
- `zai-api` / `account-provider-api` uses `zai-family` / `account-provider-family` respectively, which occupies the API slot for the family of pumps, and no longer enters the normal pump add-on pump candidate;
- The built-in `enabled=true` of the two Family-weighted API Providers represents a fixed addition to the Family configuration. Keeping the key visible but configuration incomplete, unenforceable, and not pretending to be complete by automatically writing `enabled=false`;
- The `kind=api-key` in Family connection selection refers to the above-mentioned ordinary API Provider, not to Account Overlay or Account Request Auth;
- The automatic project key parsing capability of Coding Plan is retained in the Coding Plan requestcredential chain and cannot be used to prove an Account API Provider does not exist.
- Account Provider's plan credentials are projected to `access.entitled` only, and no longer use the Provider's top tier `enabled`.

### 2.4 UI is displayed directly as a discretionary by Effective Access

The Provider settings page directly reads the `access` differential combination of Effective Provider Config without adding `hideApiKeySection`, `readOnlyEndpoints` or Family page special buffer values as a second set of access type facts:

```text
Effective Provider Config.access
        |
        +-- type = api-key
        |      `--> Show and save manuals API Key
        |
        +-- type = account
        |      `--> Show account connection, plan, quota and automatic credential state
        |
        `-- Other access type
               `--> The following access The official contract show
```

A real account provider does not display, read, or save a manual API key. While the API for the Family is displayed alongside the Account plan, the details are naturally obtained from the `access.type=api-key` API Key form, not disguised as Account Access.

### 2.5 Product documentation

The internal `kind: "api-key"` in Family connection selection can be retained, but the user interface is unified displayed as a hashing API. It explicitly states that the user uses the standard modeling API to enter the details and then fills in the key.

### 2.6 Write boundaries

Provider Config Service is a fixed `account` Built-in Provider for Personal `access` before the written Personal Overlay is mechanically rejected. The default configuration cannot be allowed to write the disk first, and then reject the entire file by Personal Source Schema until the next read.

## 3. The scope of implementation has been decided

The following content is implemented uniquely by [`todo-49-manual-api-key-and-coding-plan-credential-boundary-cutover.md`](./todo-49-manual-api-key-and-coding-plan-credential-boundary-cutover.md); this file only retains research evidence and product judgments, avoiding the two Todo being mutually drifting execution lists.

1. From the Built-in, ID Constant, Account Resolver, Request Auth, Protocol, UI and testdelete to the two fictitious Account API Providers;
2. `zai-api` / `account-provider-api` migrated to the corresponding Family group, Family's API Key connection references them; details are displayed by `access.type=api-key` in the manual form, and the common string adds the provider string no longer lists them;
3. Welcome to the Key update, which is the Personal Overlay of the Built-in API Provider, and not the Account Access.
4. delete `restoreFamilyApiKeyProviderForApiKeyMode` and repeat the API Key persistence/helper;
5. Account Resolver no longer processes `mode=api-key`; the Coding Plan automatically preserves the project key and renames it to its actual function;
6. Config Service continuereject the Personal `access` of the actual Account Provider;
7. Family API Key user script is converted to a block-sized API block;
8. Update Provider Settings Design, Access Protocol Design, Feature Graph and Todo 26, and remove the error from the Account API conclusions.

## 4. Verify

- Family Tapes display and save the manual Key to the API Tapes page;
- Regular Built-in API Providers and Custom API Providers continue to use the `api-key` chain;
- UI branches read only Effective `access.type`, and there is no pagebuilding parameter to control the same fact;
- Fixed Account Provider write Personal `access` must fail;
- Welcome hand-filled Key using the corresponding Built-in API Provider, not createcustom Provider, not accessed Account Request Auth;
- There are no two endpoints/models in the same Family in the Registry, and only the API Provider is duplicated by the error Access assumption.
- `rg` and `dep:refs` prove the old Family Key restore helper and Account Key persistence zero residues;
- Complement the UI, Provider, Services single-checks with the relevant E 2 E; perform typecheck, lint, formatcheck and `git diff --check`.

## 5. Finished the standard

- There is no Account API Provider that is not based on a staging product;
- The Key is only for the Built-in/Personal `api-key` Provider and retains the Family-Crypt API entry point.
- Coding Plan Auto Project Key is completely separated from the credential source, save location and UI form of the manual fill-in Key;
- No new Family specifically displays the Bul value or the second set of Access differentials;
- After the implementation of the cleanup, test and design sync, submit Conventional Commit.
