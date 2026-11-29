# Todo 51: Provider Access consumable semantics and Off-Peak authentication crossover

> State: Finished
>
> The date of the event is 2026-08-31
>
> The pre-set relationship: Todo 47, 49, 50 have completed the core contract switch; the consumption layer drift of the Todo Review discovery, re-authentication assembly with old abstract residues, is closed.

## 1. Target

This round is no longer about changing the core structure of Provider Config, but about making all consumers truly comply with the only established fact:

```text
PixCode Built-in Provider Config
Account Provider Config
Personal Provider Config Overlay
              |
              v
Effective Provider Config
├─ enabled                         Whether to add current configuration
├─ access.type/family/mode         Static access
├─ access.entitled                 Account Product qualification
└─ Full call configuration
              |
       +------+--------------------+
       |                           |
       v                           v
Settings View                  Provider Registry
read placement/state             Just picked up. executable Provider/Model
```

The two neighbouring links were closed:

- Welcome hand-filled API Key is only for fixed Built-in API Provider save scarce Personal Overlay, no custom Provider, no copy of Built-in fact, and no secret modification of Family Connection Selection;
- Off-Peak continue using PixCode JWT, Coding Plan project Key and Off-Peak Ticket, three of the requestmaterials are already available, but only once the Provider/accountselection and Request Auth are parsed, and the Desktop Host can no longer scan Settings View to guess the current Coding Plan.

## 2. The border has been confirmed

### 2.1 `enabled`, `entitled` and `executable`

| The facts                                                                                              | The only meaning                                                                                      | Owner                       | Consumers allowed                                                                                        |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `provider.enabled`                                                                                     | Provider is added to current configuration; common Built-in is located in the main list or added menu | Built-in + Personal Overlay | Settings placement, first level of Resolver to execute the lockdown                                      |
| `access.entitled`                                                                                      | Whether currentaccount has the corresponding Account product qualification                            | Account Overlay             | Account state UI, Resolver account execute blocked                                                       |
| The following is a list of the official languages of the Republic of Kazakhstan. `provider.executable` | Provider enabled, fully qualified, configured and at least executable model                           | Resolver / Registry         | The first is the model selection, the connection test, the actual execution, the internal search.        |
| Account access descriptor                                                                              | Static access descriptions such as `type/family/mode`                                                 | Built-in Provider Config    | Display assignment, accountrequestmaterials analysis; not converted to the connection-ready Hubble value |

`enabled` is no longer used to infer that an account is connected, purchased or entitled, nor is there a deductive entitlement based on the account access descriptor. Renderer does not copy Resolver formula; when Capability is required, it directly consumes `executable` or Registry.

### 2.2 Welcome API Key is written with Personal Overlay only

```text
User selection account provider and input Key
              |
              v
Searching Built-in `account-provider-api`
              |
              v
Save rare Personal Provider Overlay
{
  access: {
    type: "api-key",
    apiKey: "..."
  }
}
              |
              v
Effective Config / Registry refresh
```

- Provider ID, group, endpoint, API Schema, built-in models and sequence continuous from Built-in; `zai-api` `account-provider-api`
- Welcome is inactivated to create `standard-personal` Provider, and does not copy the Built-in field into Personal Config;
- Welcome not to `providerFamilyConnectionSelections`. There is a clear connection mode selection to maintain the default value; API Key Overlay is the second authority for non-current connection mode;
- The Welcome existing Family domain remains unchanged from the default model behavior after login, and Todo does not redesign navigation or model selection using API Key save;
- The user's active switching connection is still handled according to the interaction's own contract, and is not confused with the Welcome's "Save" call materials.

Current General Writing Gate `savePersonalProvider` Actual save button Personal Config Overlay button of any Provider, the name can easily be misinterpreted as just save `standard-personal` Provider. The `savePersonalProviderOverlay` is a unified name for the Facade, Service, Runtime, UI helper, mock and test. The API Key facilitation function is only responsible for calling the common entry point after merging `access.apiKey`, without creating any other persistence protocol.

### 2.3 Off-Peak Three requestmaterials with a single parsing source

```text
PixCode JWT                  Current login identity
Coding Plan Project Key    current Individual/Team Model request materials of the plan
Off-Peak Ticket            This time, the timing of the access is being implemented.
          \                   |                   /
           +------------------+------------------+
                              |
                              v
                   Off-Peak Request Auth
```

The three have different responsibilities, and Ticket does not replace Coding Plan Key. This round of negotiations will keep existing service-end Header contracts without changing billing, quotas, ticket state machines or final authorization.

Current Combination Root has already used Registry Provider to parse accountmaterials for Off-Peak Server Client, Supportstate and Mock Upstream; when the Desktop Host sent it, it scanned Settings View again and used the old `provider.enabled` semantics to search for Individual/Team Provider. After the Account Provider has fixed `enabled=true`, the scan hits multiple Providers simultaneously, both repeatedly and allowing requestauthentication to resolve failures.

The target link:

```text
Provider Registry + Account Request Auth
                 |
                 v
Combine rootcreate only Off-Peak Credential Resolver
        +--------+------------------+
        |                           |
        v                           v
Server Client / Support       Host Dispatch(ticketId)
                                    |
                                    v
                           buildOffPeakRequestAuth
```

- The Off-Peak credential resolver dependencies are assembled only once in the Node/Host combination root;
- Local Host sends only `ticketId` and receives this Request Auth, does not read Settings View, does not judge plan, does not parse Provider;
- Dynamic credentialcontinue is stored in the memory of the Host/Services, without access to Renderer, RPC DTO, Provider Config, Session Selection or persistence;
- The method of not disclosing `IOffPeakTaskService` adds to reveal secrets to the Renderer/Remote client; duplicates existing host-private capability/lookup boundaries, or provides equivalent narrow private closures in the same combination root;
- Off-Peak still uses the regular Registry, Standard ModelSelection and the formal ModelFactory, and does not create a second executable Registry.

### The boundaries of 2.4 Family Connection Selection

`ProviderFamilyConnectionSelection` is an explicit settings page connection selection, not a Personal Provider Config, nor a mirror of the completeness of the API Key configuration. The current `kind: "api-key"` should still be maintained as a connection mode product interaction, and this wheel does not delete or redesign it without Welcome behavior; only fixed:

- Welcome save Key not modified selection;
- Account Overlay can read explicitly selection determines current account connection, but cannot use `enabled` as selection/entitlement;
- The executability of the Provider is still decided by the Effective Config/Registry, and selection cannot be a second Registry.

## 3. Currentconfirm issue

### 3.1 UI is still consuming the old `enabled = account connected`

The first is the cleaning up of the building.

- `connectedAccountProviderIds` is collected by Account Provider according to `provider.enabled`;
- `resolveAccountProviderAccess()` is responsible for descriptor read and connected bull judgement at the same time;
- Subscription completion, first entitlement sync, Plan state and quota/usage show the descriptor as already connected;
- Coding Plan funnel telemetry purchased according to `enabled`;
- Note, variable and test fixture still write the Account Overlay.

The principles of handling:

- Read `access.type/family/mode` when statistical description is required;
- Read `access.entitled === true` when you need to qualify for an account;
- Read `executable` /Registry when you need to perform the capability.
- delete meaning of the null/Boolean conversion mixed, not new `AccountProviderState` major DTO or second derivative state machine.

### 3.2 Off-Peak Host Repeat Provider Resolved

The desktop host and services combine to maintain a single `resolveAccountProvider`. delete Settings View scan on the Host side, retaining a parsing source based on the official Registry and Account Request Auth.

### 3.3 Personal Overlay Public interface name error

`savePersonalProvider`, the related mutation target and helper names do not express overlay semantics. The system is also capable of renaming and deleting old exports without retaining aliases, and thus avoiding confusion between the Built-in Provider Overlay and the Personal-only Provider identity in the future.

### 3.4 Old abstraction and death logic

- delete `ModelProviderFamilyModeSettings`, `resolveModelProviderFamilyMode`, `shouldShowModelProviderForFamilyMode` without production calls; formally structured selection with no parallel `oauth | apiKey` mode;
- The `loadProviderApiKey` constraint that actually only loads the Coding Plan project Key in Account Connection Resolver is named `loadCodingPlanApiKey`; the normal `api-key` Provider never passes through this interface;
- delete the dead branch of the Account Provider form API Key after refresh entitlement; the Account Provider has not filled in the Key;
- Cleanup old account API Provider, `enabled`, `accessId` and Personal Rule decided to name outdated comments/tests such as editpermission tables.

## 4. Feature Impact Brief

### 4.1 Level of Change

| Layer                | The content of this round                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| validation           | Account connected/entitled/executable judgments                                                                                      |
| commit-effect        | Welcome Submit only Personal Overlay; Settings pageconnectionselection remains independent                                           |
| persistence          | `provider_config.json` remains the only drop-off point for Personal Provider Overlay; App Settings selection not modified by Welcome |
| option-source        | Registry is the only source of the Provider/Model that can be executed                                                               |
| architecture/process | Off-Peak Host uses the only private Request Auth Source                                                                              |

### 4.2 UI Surface Matrix

| The scene                       | Exhibition/draft                      | Submit action                                                 | Authorized Owner                                   | It must be isolated.                                                 |
| ------------------------------- | ------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
| Welcome to the Key              | local API Key draft                   | `savePersonalProviderOverlay`                                 | Personal Provider Config                           | No account overlay/family selection, no copy of Built-in             |
| Provider Settings API by volume | Effective Config + Key draft          | The same overlay saveentry point                              | Personal Provider Config                           | Not entering Account Request Auth                                    |
| Provider Settings Coding Plan   | Account access/entitlement +planstate | Clear connection selection/account operation                  | App Settings + Account Overlay                     | Unsave the key, without enabled deductive entitlement                |
| connectiontest                  | Provider/Model line                   | The official model of the flush provider after the draft test | Registry/ModelFactory                              | Don't rewrite the Model Rule, don't guess the account state          |
| Off-Peak create and send        | supportstate + idle selection         | Ticket + host-private Request Auth                            | Off-Peak Service + Registry + Account Request Auth | No credential exposures, no changes to the regular Session Selection |

### 4.3 High-Risk Relationships

| Rank           | Relationships                          | The risks                                                                         |
| -------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| must-inspect   | Account Overlay -> Settings/telemetry  | `enabled=true, entitled=false` misreported connection/purchased                   |
| must-inspect   | Registry -> Off-Peak Host dispatch     | Settings scan hits multiple providers, sending out credential shortcomings        |
| must-inspect   | Welcome -> Personal Config             | Writing the wrong selection or copying the built-in would create a double-factor  |
| should-inspect | Provider Settings -> connection test   | Connected/executable Access restrictions cannot be re-mixed                       |
| invariant-only | desktop continuous / mobile replayable | This round does not change session streams, queues, snapshots or restoresemantics |
| invariant-only | remote workspace                       | Provider Registry is a private authentication source that is not new Remote       |

### 4.4 Graph Drift

The Feature Graph still describes the Account Overlay projecting top layer `enabled`, `accessId` and `enabled=true` in the only enabled selection of Provider Zones, which are inconsistent with Todo 49 / 50 and current Resolver. This Todo was created with the following changes: Account Built-in Fixed `builtinModelIds + access.entitled`, Account Overlay only projected, dynamic account credential analyzed by Request Period Services.

## 5. Implemented in order

1. The `enabled=true + entitled=false` failuretest is pre-compiled, covering Settings, Plan state, sync, telemetry and Registry;
2. Delete the UI's Account descriptor, entitlement and executable consumption, delete old enabled judgments and confuse names;
3. Completing the Off-Peak Multi-Account Provider regression test to first prove the Desktop Host current resolution failure;
4. To close off off-peak credential resolver dependencies to the only combination root, delete Desktop Settings scan;
5. renaming the `savePersonalProvider` machine to `savePersonalProviderOverlay` and allowing the Welcome/settings page API Key helper to reuse it;
6. Add Welcome: Just write API Key Overlay, select unchanged, Built-in field not copied.
7. delete Family mode, Account API Key entitlement refresh and Coding Plan Key error names;
8. updatecurrent Design,Feature Graph,Todo 49 / 50 Implement the result and code annotation; history Todo only retains the historyytrace and the mark is replaced;
9. Machine-scan the old symbols and perform the directions, volumes and interactionsverify; submit Conventional Commit after completing the Review.

## 6. Test plan

### 6.1 Provider / Services

- Account Provider `enabled=true, entitled=false`: Settings are visible, the Registry is not available;
- Account Provider `enabled=true, entitled=true` and complete: enter the Registry;
- The descriptor exists but cannot be interpreted as connected/purchased when `entitled=false` exists;
- Account Resolver only projects `builtinModelIds + access.entitled`;
- Individual/Team Coding Plan project Key continue to be parsed as the original identity and cache boundary; the normal custom API does not call the chain.

### 6.2 UI

- Unlogin, unpurchase, interface failure and explicit entitlement=false not skipping the first sync, unreportssubscriptionsuccess in advance;
- Plan state, quota/usage and funnel telemetry are no longer read as a right of interest by Account Provider `enabled`;
- Welcome save PixCode/account provider Key only update the Provider Personal Overlay corresponding to the following:
- The `providerFamilyConnectionSelections` is completely unchanged after save;
- Personal Overlay only contains user input Key/both Personal field, not replicating Built-in Endpoint,Schema,models or group;
- Provider Settings Main list/Add menu is still projected only by `enabled`.

### 6.3 Off-Peak

- Settings View allows the only Registry-entitled Provider to generate Request Auth when multiple `enabled=true` Account Providers exist simultaneously.
- Request Auth maintains the JWT, Coding Plan Key, Ticket and Team identity Header;
- Start Plan/API Key selection/No entitlement/account switchingcontinue clear failure;
- supportstate, Ticket client, Real Send and Mock Upstream use the same credential resolver;
- Desktop Host no longer import Settings View Account Provider selection logic; credential no longer enters RPC/Renderer/persistence.

### 6.4 Mechanics and regression

- `rg` / `dep:refs` proves the old `savePersonalProvider`, Family mode helpers, Account `loadProviderApiKey` and the old enabled text file zero remaining;
- Provider, Services, UI, Desktop Host and CLI routing monometry;
- Welcome,Provider Settings API Key,Account entitlement,connectiontest and Off-Peak affected E 2 E;
- `pnpm typecheck`;
- `pnpm lint`;
- `pnpm test:unit`;
- This round of file format check with `git diff --check`.

## 7. Finished the standard

- `enabled`, `entitled`, `executable` have only one meaning in the production code, test and documentation;
- The UI no longer deduces the existence of an Account connected/purchased through `enabled` or the descriptor;
- Welcome only saves the Personal Overlay of the built-in API Provider, while other connection selections remain unchanged.
- The name of the Personal Overlay public interface is clear, and no longer confuses Overlay with Personal-only Provider;
- Off-Peak still uses three requestmaterials, but only one Registry/Account Request Auth parsing implementation;
- Desktop Host does not include Account Provider-specific scans, and dynamic credential does not cross Host's private boundaries;
- Death Family mode, error Coding Plan Key, invalid entitlement refresh and the old documentation facts clear;
- The failuretest is preceded by a directed/full verification and submitted after the Review is completed.

## 8. Implemented result (2026-08-31)

The Todo has completed the following code-breaking:

- The account access helper, plan navigation, state card, and quota refresh of the Renderer and the funnel burial point unify the `access.entitled === true` as the current account with the right to participate; `enabled` no longer participates in the account connection/purchase judgement;
- The General Personal Provider write gateway is no longer alias renamed `savePersonalProviderOverlay`, from Config Service,Facade, Services to UI helper unified expression save Smaller Overlay, no longer implying create Personal-only Provider;
- The PixCode/account provider API Key continue on Welcome writes only the rare Personal Overlay of the fixed Built-in API Provider, and retains the existing Personal field; no replication of the Built-in Endpoint,Schema,model member or group, and no redrawing of connection selection;
- The credential dependence in Account Connection Resolver has been narrowed down to `loadCodingPlanApiKey`, making it clear that it is not a general provider API key;
- The desktop host has deleted the Settings View Account Provider second time. The Services combination is now rooted only through the same Registry-backed Off-Peak Request Auth builder exposed by Host-private WeakMap; the closure duplicates the official Account Request Auth with three requestmaterials, without access to RPC, Renderer, Config or persistence;
- The `ModelProviderFamilyModeSettings`, which is not a calling party, has been deleted in default mode with the old filter helper, retaining the connectionselection type still in use;
- `x-pixcode-session-type`'s `main/subagent/other` source attribution continues to be request-level and has not entered Provider/Model Config.

verifyresult:

- Provider/Services/UI-oriented test, root `typecheck`, `lint`, format check for each file of this round 41 with `git diff --check` passed;
- The old symbols are scanned by: the old `savePersonalProvider`, Family mode helpers or Account `loadProviderApiKey` are no longer present in the production code;
- Total unit `12749 passed / 25 skipped / 2 failed`; both failures are unrelated to the Provider modification of this wheel and can be independently replicated: V 4 modeltrigger display document assert, and stable identity assert of CUA permission broker;
- The full `fmt:check` is still blocked by the illegal HTML and `apps/pixcode-cli/tests/gb2312.js` readfailure in the Electron Upstream example; all modified files have been separately passed through `oxfmt --check`.
