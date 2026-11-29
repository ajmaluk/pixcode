# The old IModelProviderService call face

> The following is the list of the official languages of the Republic of Kazakhstan: 2026-08-17
>
> The following is the list of the most commonly used methods for the selection of RPC migration: 2
>
> Document identity: M 2 migration history before and after the call face evidence. The official investigation of the current state of the [`../steps/02-provider-config-and-registry-cleanup.md`](../steps/02-provider-config-and-registry-cleanup.md) was kept; the main consumers had migrated, and the old DTO, Snapshot, interface and fallback that had not yet been physically retired were tracked by.

## The Conclusion

`IModelProviderService` is not a field service that can be completely replaced. It also carries configurationsettings, model selection, accountplan, connectivity tools and Host→Worker migration bridges. The new link is used to remove the old method:

| The old method                                      | Current main use                                                              | Target belongs                                                                                                                                                                                            |
| --------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getAll` / `getAllCached`                           | Settings page, model selection, usage UI, old sync execution                  | Settings View or Selection View; no longer distinguish between trigger remotesync and cache-only read                                                                                                     |
| `save` / `delete`                                   | Setup the settings page with the API Key to write the Provider login form     | `ProviderSettingsService` wrote Personal Config                                                                                                                                                           |
| `getDisplayOrder` / `saveDisplayOrder`              | Settings page and selector order                                              | ProviderConfig / ModelConfig is self-ordered Overlay; old independent Preference is out                                                                                                                   |
| `resolveWorkspaceModelSelection`                    | Mixed Results of old Provider, Workspace Preference and configurationfile     | Deleted; Unified PixCode Agent reviews only use prepare repackaging, App Recent and Model Selection View                                                                                                  |
| `getEndpointSuggestions` / `getModelsByEndpoint`    | Endpoint recommendations for old Add Provider forms with remote modeling      | The currentsettings table has been changed to explicitly fill Provider Config; the old interface for the two non-production calls parties and the `client/configs` query implementation have been deleted |
| `getCatalogProviders`                               | Settings page read the old catalog                                            | Official Config replaces Catalog and withdraws                                                                                                                                                            |
| `testModelConnectivity`                             | Settings page explicit connectivity test                                      | Independent Connectivity Service, result not entered in Registry                                                                                                                                          |
| `refreshPresetProviders`                            | Syncremote Builtin/Preset and rewriting the old Store                         | The official config source / account access source is automatically deleted after refresh                                                                                                                 |
| `refreshCodingPlanApiKey` / `clearCodingPlanApiKey` | Login, reconnect and switch plan                                              | Account Request Auth / Account Access Service                                                                                                                                                             |
| `setProviderRuntimeHeaders`                         | Start Plan One-time security validation header and temporary header           | Deleted; single-use Header only transmitted through the request level Runtime Header response                                                                                                             |
| `getProviderRegistrySnapshot`                       | Settings Connectivity test and a few old compatible calls                     | Local boot access and model selection have been re-read Selection View; the full Snapshot retains only the remaining executable compatible, eventually withdrawing                                        |
| `applyToProvider`                                   | Sync the old selection with the complete Provider configurations to the Agent | Submission with Selection, Worker and self-build Registry                                                                                                                                                 |

The network failure fallback of the old Preset sync has been stoppedcreate Start Plan. The API Key Provider's compatible underlying is temporarily retained; the Account Provider must form an Account Overlay from account connection and rights facts, and cannot be inferred from the localmodel white list.

## New Host service page

The new Runtime reveals two independent RPC services:

```text
ProviderSettingsService
├─ getView
├─ save / delete Personal Provider
├─ save / delete Personal Model Config
└─ reorder Personal Provider / Model

ModelSelectionService
├─ getView
└─ validate(ModelSelection)
```

They share the same `ProviderRegistryService`, and they get model data through reading the latest View. The global Registry change event for the old `IModelProviderService` has been withdrawn; the renderer does not readfile,Catalog or Account Access, nor does it perform Overlay.

## Current settings pages actually contain four categories of tasks

`ModelProviderSection` and `useModelProviders` currently have four different types of work arranged in the same page and Hook. It is more secure to disassemble by function when migrating than to replace it by component file.

| Responsibilities                   | currententry point                                               | Target boundaries                                                                                                                    |
| ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Provider / Model configurationedit | `getAll`, `save`, `delete`, independent display order            | `ProviderSettingsService`                                                                                                            |
| Account and planconnection         | OAuth,Credential,Subscription,Coding Plan key refresh            | Account Access / Request Auth; not entered in Settings Config                                                                        |
| connectiontest                     | connectivity test                                                | Independent settings support service; result not entered the Registry; old Endpoint recommendations and remotemodeldiscovery deleted |
| Running time sync                  | Save and upload the full Registry Snapshot to the Open Workspace | Workers self-build registry deleted                                                                                                  |

The Config section of the settings page can be rewritten with the new View, account cards and connectivity operations continue to call the respective existing services. During migration, the accountstate cannot reversewrite Personal Provider Config, nor can it continue to use the old `save/getAll` as a fact source because of the connection test being maintained.

## Old field to new Config

The old `ModelProviderConfig` also contains configuration, catalog markup, account state and running time data. The real entry to the new Provider Config field is as follows:

| Old Field                                                                        | Newfield or belonging                                                                                           |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `id`                                                                             | The key to the `providerId`                                                                                     |
| `name`                                                                           | Select `label`; missing the `providerId` display                                                                |
| `logoUrl`                                                                        | `logoUrl`                                                                                                       |
| `apiFormat`                                                                      | `apiFormat`                                                                                                     |
| `endpoints.baseURL`                                                              | `baseURL`                                                                                                       |
| `apiKey`                                                                         | `apiKey` by API Provider                                                                                        |
| `apiKeyUrl`                                                                      | `apiKeyManagementUrl` by API Provider                                                                           |
| `headers`                                                                        | Static `headers`; current settings page does not provide edit, but the Official / Account Provider is available |
| Members of `models` and order                                                    | Provider Config's `models`                                                                                      |
| model properties/options/reasoning                                               | The official `ModelConfigRules` is the official `ModelConfig`.                                                  |
| `source`, `modified/deleted`, `systemDisabledReason`, time stamps and other data | Not entered in the new Config; expressed by the configuration layer, member result, account access or runstate  |

The old `endpoints.paths` is not moved to the new public Config. The currentsettings page has only allowed selection of one `apiFormat`; save the boundary cleanuphistory multiprotocol path and keep the full address of the user filled in in `baseURL`. The default operation path is used according to `apiFormat` when running. The new Config rescue paths will re-create the outgoing endpoint binary paths.

Current only builds backend channels, and the existing UI has not yet been updated with the new type. The settings page must be switched at the same time:

```text
Freezing old save/delete Write a letter
        |
        v
The last time the old one was executed Config -> Personal Config import
        |
        v
ProviderSettingsService Become the only writer
        |
        v
delete old UI write and independent display-order write
```

These four steps must be in the same migration sequence, so that the old write cannot continue after the new Personal file is generated.

## Consumers still need to be treated separately

`getAll/getAllCached` is currently being called by the Usage, Official Version Security Validation, Provider Family migration and Bot compatible branches. The candidate, state display and start migration for the local Bot have been removed to Selection View; the local Repo Wiki's display and preheat have also been removed from the old Snapshot. Session create/resume/set/send,V 4 draft preheated,replayable/Bot V 4 create and Automation model switching no longer derives from the old Snapshot normal runtimeModel, local V 4 model switching failure and no longer uses the old Snapshot restore; old read only reserves for uninstalled new services Entry,desktop-attached remote and explicitly compatible calling. The rest of the calls don't need the same data:

- Only the display or selection model calls read Selection View.
- Calls that require edit explicit configuration read Settings View.
- Account Service is a call that requires plan identity or credential.
- Calls that require the execution of the model are made through the Registry create Model.
- Only calls that exist for Host→Worker sync are deleted with the migration bridge.

Therefore, the UI switch cannot be implemented by flipping the new View back to the `ModelProviderConfig[]` file; that would make the old complete structure continue to be an implicit fact source, while retaining the same mixed semantics.

## Migrationsemantics by Client Agent

`RemoteServiceAccess` will create a proxy directly based on the channel name; the proxy object is present, not equivalent to the channel already registered on the opposite end. Therefore, the optional field on `IServiceAccessor` is only a typeScript compatible with the migration period installation, and cannot be negotiated with `service!== undefined` as remotecapability.

The current settings page is from the window itself Local Host read Provider Settings. The new Registry for remote Environment is not yet accessed, continue to the old Remote Service link. All Entry can be marked after registering for the new channel; if cross-version Host capability detection is required in the future, explicit protocolcapability should be added, rather than inferred from the proxy object.
