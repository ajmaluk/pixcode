# M 2 Merge Request Static Review

> state: The pre-input problem is already closed; the corrected item is available in form state, font and log implementation
>
> The date of the event is 2026-08-20
>
> Review baseline: Initial problem discovery at `origin/staging` `cf009a3b199c`; final state is set to M 2 Cleanup and Implementation Log
>
> The first phase of the project is planned to be completed in the next two years. [`02-provider-config-and-registry.md`](./02-provider-config-and-registry.md)

This article records M 2 Merge Request the discovery problem in the full quantity static review, the corrections that have been confirmed, and the boundaries that are still to be discussed further. It does not change the Design; issues involving new product semantics or architectural boundaries still need to be discussed on a case-by-case basis.

The initial problem came from full-volume static review, and subsequent corrections supplemented the corresponding failure test and the oriented regression. Finally, the full amount of validation and baseline failure evidence record in the implementation of log 251.

## Current judgments

| Number of the number | The Problem                                                                 | Current understanding                                                                                                                                                                  | state                            |
| -------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| R1                   | Settings page shared the old `ModelProviderConfig` binary conversion        | Renderer edit mode has been changed to the official Config Source View; the old Store field with reverse conversion with the exit settings page                                        | Closed                           |
| R2                   | New Custom Provider Requirements for Settings View                          | When newly created, allow missing view inheritance and continue to use View directly from the full file Draft save; editexisting Provider                                              | Repaired                         |
| R3                   | Account Access may be accessed by Personal Config                           | Personal Projection ignores the dynamic `accessId` that is inserted into the Account Overlay, continuing to maintain the three-tiered boundary of the Official, Personal, and Account. | Repaired                         |
| R4                   | `reasoningMapping` Differences and Conflict in Overlay Semantics as a whole | When mapping changes save the whole field, which is consistent with the general coverage rule of the common value field                                                                | Repaired                         |
| R5                   | Requestestauthentication refresh to the Registry                            | Fixed Provider static execution of the snapshot when Model create; requestauthentication only covers the API Key and Header of the snapshot                                            | Repaired                         |
| R6                   | Login and re-login may be using the old Coding Plan Key                     | Key to capture account identity and delete account scope prior to OAuth cleanup; re-login compulsory based on new Token refresh Key                                                    | Repaired                         |
| R7                   | Settingssave may cover the Concurrency Personal Config changes              | Effective save has moved the atom `update()` to the Repository, and the target provider is modified only within the lock to match the exact modelrule.                                 | Repaired                         |
| R8                   | Account refresh failure may leave unspent pending reason                    | The failure wheel will automatically continue to arrive during consumption after release in-flight; the previous success snapshot remains unchanged.                                   | Repaired                         |
| R9                   | Connectivity tests still call the old Probe parameters                      | Production of the test connection; the test has migrated to the official Provider/Model Config request form                                                                            | Repaired                         |
| R10                  | Remote Workspace has blended remote modeling and local account services     | Remote Host/Worker has removed its own Config, Credential, Account Source and Registry; Desktop no longer releases Provider/Secret                                                     | Provisioning Sync belongs to M 7 |

## Settingsedit links

settingspage completes an editsession through Renderer in private editing mode. Edit mode directly uses the field structure of the official Config:

```text
ProviderSettingsView
        |
        v
ProviderSettingsFormProvider
├─ providerId + Registry Project state
├─ config: ProviderConfigObject
└─ models: { modelId, config: ModelConfigObject }[]
        |
        | Edit by user
        v
ProviderConfigObject / ModelConfigObject
        |
        v
Relative to Official Config Projections Personal Config
```

The code is focused on:

- `packages/ui/src/lib/providerSettingsFormProjection.ts`;
- `packages/ui/src/lib/providerPersonalSave.ts`;
- `packages/ui/src/hooks/useModelProviders.ts`.

Edit mode only expresses the interaction state of the current settings page, not as a physical storage, registry or model execution contract. The field structure is the same as the official Config, and renderer no longer maintains old Store semantics such as endpoints, kind, modalities, ProviderOptionsPatch. After the complete Effective Config, the Facade/Repository is still responsible for the relative scarcity of Personal Overlay for Official Config.

The newly created Provider's instant blocking has been independently fixed. The new `providerId` has not entered the Registry yet, so there is no corresponding element in the current Settings View; save and connectiontest construct Effective Config directly from the complete Provider/Model Draft of the newly created form. When edit is already available in Provider, the renderer copies the entire Effective Config from Settings View, the user-visible controls only modify the corresponding field, and the unexposed field is therefore retained as before. The Personal projection of Account Dynamic Access has also been isolated at the field level.

If you need to differentiate between inheritance and explicit personal values in the controls in the future, edit status upgrade to Personal Draft:

```text
ProviderSettingsView
├─ effectiveConfigThe final result
├─ personalConfigUser manifest Overlay
└─ inherited/defaultInput controls inheritance tips
        |
        v
Personal Provider Draft
        |
        v
Targeting Provider of Personal Config write
```

This is a follow-up enhancement to settings interaction, without affecting the deleted old field binary track. Currentedit mode does not read physical configuration, does not build Registry, does not determine model selectivity, nor does it create Model.

## Model Config projected

Currently, the settings page is direct edit only Model ID, Context Window and Max Output Tokens, with no new Reasoning Mapping edit control. The edit mode retains the full `ModelConfigObject`, so users do not need to convert Reasoning Mapping to the old Patch and restore it when modifying other fields:

```text
ModelConfigObject.reasoningMapping
        |
        | Other field originals edit
        v
ModelConfigObject.reasoningMapping
```

`ModelConfig.overlay()` covers `reasoningMapping` as a normal value as a whole. Personal Config projectioncontinue follows the same rule:Mapping does not write Personal field when there is no change; save full Mapping when there is change.

## The border between Model and Requestauthentication

Account Request Auth Service is responsible for the request period API Key and Header. Static Review Discovery, the adapter was once again called the full `ModelRequestAuth` of the current AI SDK Registry after getting `resolve()`:

```text
Binding Model
        |
        | Refreshauthentication before request
        v
Account Request Auth Service
        |
        v
ModelRequestAuth
        |
        v
current Registry Full resolve(providerId, modelId)
```

This will allow the same Loop to be retrieved after the Registry update with Endpoint, API Format, Provider Factory, Headers or Provider Options. After repairs, `bindModel()` captures Provider static execution configuration and Model capability when Model create; request attempt merges dynamic API Key/Header only in this snapshot, and then creates the SDK Model. The Registry's subsequent hot-updates only affect the later models created.

The physical network routing, proxy and signature infrastructure are still part of the dynamic request facility of the Adapter; they can be updated on their own lifecycle, but do not change the Model-defined Provider identity, protocol, Endpoint, Provider Options or static Header. The test covers the Registry hot replacement of the old Model continue using the original Provider Factory and static Header, while receiving the latest requestauthenticationmaterials.

## Account Credential lifecycle

The new Personal Coding Plan Key uses an Access ID with an account identity:

```text
coding-plan:<provider>:account:<accountIdentity>
```

The old log-in process deletes only the scope of the non-account:

```text
coding-plan:<provider>
```

OAuth Session was also deleted before Logout Handler was executed, so Handler could not obtain account withdrawal status. After the repair, the OAuth Service reads the current Profile ID before the cleanup master session and passes it along with the Provider ID to the Logout Handler. The handler deletes the exact account domain Key while continuuecleanup in the compatible window does not have the old Key. Obvious logout, unlink, expired JWT failures and logout-all are all along this identity chain; when credential damage restorers cannot reliably obtain identity, they are still at least cleanup of the old Key and are provided by the Account Source Downline Provider.

The correctness of the new login has been independently fixed: the actual `oauth-login-entitlement` that is released after the renderer login is completed will now trigger the `forceCredentialRefresh`, and the same account will log in again and skip the old cache, using the new OAuth Token to recover and cover the Coding Plan Key. History `oauth-callback` refresh is still compatible.

The mandatory refresh of the new login and the accurate deletion of the log-in combined to close the old Coding Plan Key reuse window. In the longer term, it is possible to express `forceRefreshCredentials` with structured refresh parameters, withdrawing from the explanation of the reason string; this is due to the integrity of the interface and no longer affects the correctness of the current credentiallifecycle.

## Personal Config concurrencywrite

`PersonalProviderConfigRepository.update()` has provided read-modify-write across process file locks and locks. The problem arises in ordinary settings save, when the old Registry snapshot is calculated as a complete Personal Config, and the latest content is ignored by `replacePersonalConfig()`.

Normal save now retains the existing lock and completes the targetupdate inside the lock:

```text
Get the file lock
        |
        v
Read the latest Personal Config
        |
        v
Just change the target providerId And the exact model corresponds
        |
        v
Atomic rewrite and release the lock
```

`ProviderSettingsFacade` delivers Effective Provider and accurate model configuration to `ProviderConfigService`; Service reads the latest Personal Config from Repository `update()`; calculates the relative projections of Official and replaces only target `providerId` and its precise model rule. Pattern rule and other Providers' current currency update remain unchanged. Full-volume replacement is only for version migration and explicit full-volume import.

## Account refresh timing

Currentrefresh cycles are thrown out and out during a parsing failure. If the new refreshevent arrives during the parsing wait, it will remain in the `pendingReasons`, but the `finishRefresh()` will only be marked blank in-flight and will not start the next round:

```text
refresh A In the process
        |
        +-- New event B The entrance pending
        |
        v
A Failure and exit the cycle
        |
        v
B No executioners
```

Implementation will now be check pending after the end of the current in-flight; if there is still an event, the next round will be automatically started. The call A still receives the failure, and the previous successful snapshotcontinue is retained. The special test covers the full timeline of the blockages of the refresh A, the event B, the arrival of the A failure, the continuerelease of the new snapshot.

## Connectivity

Provider Connectivity is still the actual product capability. The settings page model provides testconnectionentry points, and `IProviderSettingsService.testModelConnectivity()` calls for new Config and Account Request Auth links.

The `packages/services/test/modelProviderConnectivityProbe.test.ts` has three direct calls, which are still transmitted to the old `endpoints/model/provider`, while the Probe production has received the `baseURL/modelId/modelConfig/providerId`. These tests have now migrated to the official input, continuing to cover the request URL, header, reasoning mapping and protocolrequest objects. Connectivity Product capability and production realization have not changed in this round.

## The border at the end of the review phase

The correctness of the execution of the discovery review and the blocking of the connection have been closed. The settings page has since been deleted using the official Config/View, and the old form DTO inside the Renderer has also been deleted, see section 281 of the Implementation Log.

The remaining work is only for the independent product capability of M 7: Provisioning Sync and Remote Settings operations from local to remote. The remote Registry's de facto authority is kept remote; this capability will not restore the Host Snapshot or change the Provider de facto link to the M 2.
