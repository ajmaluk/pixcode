# M 2 new code review

> State: A snapshot of the review before the online launch
>
> The date of the event is 2026-08-20
>
> The first assessment base line: `origin/staging` `7c49a63ee381`, M 2 branch `8fd68b123417`
>
> currentstate: The initial review identified settings table DTO and the public Adapter Factory binary have been deleted; current facts are specified in the M 2 Cleanup and subsequent Implementation Log
>
> The first phase of the project is planned to be completed in the next two years. [`02-provider-config-and-registry.md`](./02-provider-config-and-registry.md)
>
> The result of the retirement: [`02-provider-config-and-registry-cleanup.md`](./02-provider-config-and-registry-cleanup.md)

## The Conclusion

M 2 has basically completed the actual source switching of the Provider. Official,Personal and Account Config form the only Registry input; the old Provider Store,Catalog/Preset branch and Workspace Provider Snapshot do not continue to participate in the regular long-term Provider stable analysis.

At the initial review, the new production code line `1.4k–1.9k` was the transitional line for the run-time, while the line `0.7k–0.9k` was responsible for the one-time old configuration and credentialmigration. This number is used to explain the problem of initial review discovery, and no longer represents the current branch size; the settings table DTO, the commonly executed Runtime Config installation, and some old Services storage have been deleted in subsequent closures.

The two types of nature that need to be distinguished are:

```text
One-off migration
└─ Read old facts, write new format, then exit the running link

The border crossing period
└─ New or old type or execution mechanism is still plugged in at the same time
```

The former affects code volume and maintenance costs, but does not constitute a stable binary source of facts. The latter reflects the settings UI, temporary model and Adapter boundaries, which still have a follow-up shutdown.

## Changing scale

The following figures are from `git diff origin/staging...HEAD`. statistics excludes `pnpm-lock.yaml`; file classification is calculated by production source, test and Markdown documentation, and the total number of classification lines may differ from the total number of Git due to renaming and a small number of non-Markdown configuration files.

| Content                               |    new | delete |
| ------------------------------------- | -----: | -----: |
| The whole difference                  | 42,805 | 54,206 |
| Remove the lockfile                   | 42,754 | 54,205 |
| Source code and running configuration | 17,275 | 24,915 |
| test                                  | 15,441 | 28,237 |
| Markdown documentation                | 10,036 |  1,053 |

In the new production content, `@pixcode/provider`, `@pixcode/provider-node` and `6,436` are combined with Official Config, where the pure domain is implemented with Node Source/Repository as `4,120` and the Official Config as `2,316`. This section constitutes the most concentrated new design frame of the M 2.

## The links to the facts have been cut off

The following is a link to the current long-term provider:

```text
Official Config
      +
Personal Config
      +
Account Config
      |
      v
Process Provider Registry
      |
      +-- Settings / Selection View
      +-- Selection validation
      +-- Model create
      └-- Request executed
```

The output protocol Entry, Prompt CLI and TUI both start the process-level Registry and input it into `createPixCodeApp()`. When enable Registry, the old modelist clearly does not participate in the model candidate, and the old `modelCatalog` is only used as the first migration input. The old `ModelProviderService`, OAuth Preset Repo, Catalog Sources and Workspace Provider Catalog have been deleted.

The current major problem is not that the old Provider Store is still in the background, but that the new ones need to go through some old interface forms to reach consumers who have not yet migrated.

## The border crossing period

### Settings page Old form DTO has been removed

The first review of the discovery settings page is still in the old form DTO:

```text
ProviderSettingsView
        |
        v
Old ModelProviderConfig Form DTO
        |
        v
Edit by user
        |
        v
ProviderConfigObject / ModelConfigObject
```

The subsequent termination has deleted `providerSettingsLegacyProjection` and the corresponding reverse conversion. The Renderer form is now directly loaded with `ProviderConfigObject` and `ModelConfigObject`, saved, and then written Personal Config by the Provider Settings Facade and awaited Registry refresh. editdraft is still a private state of Renderer, but no longer uses the old endpoint, kind, modalities or reasoning patch DTO.

### Core without Registry Installation Branch is out

Finally, `providerRegistry` was converted into `createPixCodeApp`'s mandatory dependence and migrated to Bootstrap test, Compact/Memory E, 2 E and Prompt Trajectory. The old `RuntimeModelConfig / ModelCatalog` is no longer a provider of the naked App Factory; the test needs a custom model to open the createtest Registry, the protocol Entry continue to use the Registry process.

This section deletes the code-level binary tracks that were originally reviewed in this section. `RuntimeModelConfig` is still used for temporary Provider input and Core transition fields for current turn, and is no longer the App startup source for regular long-term Providers.

### Turn Temporary modelcontinue with Runtime Overlay

This section is about the `200–300` line, and is mainly located in:

- `apps/pixcode-cli/packages/bootstrap/src/app/turn-execution-model-source.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/turn-model-overlay.ts`
- `apps/pixcode-cli/packages/bootstrap/src/app/runtime-model-factory.ts`

The new Registry has already provided the normal Provider. Temporary inputs such as the time-to-work function are still being converted to `ExecutionScopedModelSource` via the old Turn Overlay:

```text
The normal long term Provider -> Process Registry

Turn Temporary Provider -> Runtime Overlay -> ExecutionScopedModelSource
```

This boundary is restricted to Turn scope and does not write Registry or Workspace Preferences. Workspace/Session Provider Overlay has been deleted. After the subsequent execution-scoped Provider design is completed, the old Runtime Model Config and Catalog conversion can be deleted.

### New Registry compiled to run Registry in existing AI SDK

`provider-registry-model-runtime.ts` newly renamed `448`, compiles the Provider Registry into the existing `AiSdkModelRegistryConfig`, and creates M 1 `Model` through the existing `AiSdkModelAdapter`.

```text
Provider Registry
        |
        v
AI SDK Runtime Registry
        |
        v
AiSdkModelAdapter
```

This is a layer of running projection, not a second source of fact: whether the model exists, Properties, Option Specs and Selection are all decided by the new Registry. It still exposes that another set of adapters is retained inside the adapter, and the Provider says that the reasoning parameters need to be converted to the old `providerOptions` shape here as well.

This layer can follow the Adapter/Reasoning theme continuum without blocking the Config and Registry upload of the M 2. If the transition code is defined as all future implementations that need to be replaced, it should be included; if only double-factor sources are audited, it does not constitute a failure item.

### Account identity narrow compatible

The old accountless domain `accessId` and the old Coding Plan Key retain a small amount of parsing and first import logic, about `50–100` lines. The new Account Source only generates the scoped accessId with account identity; the request period compatible is only used to identify the old Model/Session that existed during the migration period.

The exit condition is the end of the old Session and the old Credential Store's compatible window. The new code must no longer generate an Account Access ID without account scope.

## Code for one-time migration

The single-migration `0.7k–0.9k` line is mainly concentrated in:

- `legacy-cli-personal-provider-config-importer.ts`;
- `legacyPersonalProviderConfigImporter.ts`;
- `legacyAccountProviderApiKeyLoader.ts`;
- The boundary between Personal Config and the Model Selection Repository is `importLegacy`.

They follow the same lifecycle:

```text
New configuration is not available or the version is outdated
        |
        v
Read old physical format
        |
        v
Created and validated version Config
        |
        v
Backup, atomic write
        |
        v
Read it later. Config
```

The code contains the old Catalog, the old Provider Model, the old reasoning patch and the compatible default values, which are more complex but not called back by Registry's stable path. After the migrationwindow is over, the module should be deleted as a whole, to avoid evolving into a long-term format compatible layer.

## Complex but targeted code

Account Provider's connection analysis, Personal/Team Key, Request Period Authentication, and Account Source code are as complex as the account, but the complexity comes from the account, rights, and dynamic credential itself. They have been grouped into:

```text
Account and rights facts -> Account Config
requestcredential       -> Request Auth Service
Static Provider  -> Registry
```

As long as these modules do not re-generate the Provider static fact and do not replenish the Registry from the old Provider Store, they should not be classified as compatible debts solely because of the complexity of the code.

## Follow-up of the closure

The core access restrictions that must be maintained before the top-up are: the normal production entry point must be fitted with a new Registry, the old Store can only be used for one-time migration, and the Turn Overlay cannot be extended to a stable Provider.

The following is the order of the closing of the recommendations after the top:

1. In the execution-scoped Provider phase, replace the `turnRuntimeModel` with the old Overlay.
2. Continue to include AI SDK Runtime Registry projections during the Adapter/Reasoning phase to avoid re-understanding `providerOptions` at the business level.
3. After the end of the compatiblewindow, delete the old Personal Config, Account Key and the domainless accessId migration code.

The Registry dependence of the production `createPixCodeApp()` has become a mandatory mechanical constraint, and the test Harness must also be explicitly installed Registry; it is no longer a subsequent issue. M 2 current can be accessed at the end of the line, but cannot be mistaken for the fact that the source of the current has been unified and all old types and execution mechanisms have been deleted. The former is already in place; the latter still needs to take some of the clear, measurable steps out of the way.
