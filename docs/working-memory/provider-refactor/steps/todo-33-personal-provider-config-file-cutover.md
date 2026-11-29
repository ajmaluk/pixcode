# Todo 33: Personal Provider Config Independent file with old Store retired

> State: Finished
>
> The date of the event is 2026-08-28
>
> Source: Provider Refactor Uploaded pre-configuration storage review
>
> The following is the list of the most commonly used names for the name of the country: [`Todo 06`](./todo-06-config-storage-envelope-repository-privatization.md) [`Bugfix 05`](./bugfix-05-personal-config-worker-refresh.md)

## 1. The problem is

The current Personal Provider Config default is in the `config.json` of the Environment configurationdirectory. The file name was used simultaneously with the old PixCode/CLI integrated configuration, which caused formal Personal file, Legacy Importer input and other product configurations to conflict over physical naming. Repository also introduced `pre-provider-v1` backup and damaged restore coverage to rewrite the original format on the same file.

In addition, the `model-providers.json`, which has been retired from writing, is still used by Desktop Legacy Reader as a back-input; Remote Workspace may also be moved from the old Coding Plan API Key in the Store. The two compatible chains are no longer on the target line.

## 2: Final decision

Personal Provider Config and Personal Model Config Rules are unified save under the Environment configurationdirectory:

```text
provider_config.json
```

The content of the filecontinue using the Repository Private Version envelope:

```text
schemaVersion
providerOrder
providers
modelConfigRules
```

`provider_config.json` is the only official Personal Provider/Model Config file. `model-selection.json`, PixCode Built-in Active/LKG, Account Config, MCP/Plugin/Hook, and other `config.json`s are independent.

The feature is not yet available, so:

- The Provider v 1 intermediate format of the `config.json` was written by the unidentified or migrationcurrent development branch;
- The first is the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and the "C" and "C" and the "C" and "C" respectively. `model-providers.json`
- The code is not from the old Provider Store migration Coding Plan API Key.
- The first is the "Migration Backup".
- It does not delete, not rewrite, Legacy `config.json`, it only reads input as a single instance of the previously released configuration.

## 3. Migration and process responsibilities

### 3.1 Desktop / Web Host Environment

```text
Local Host Provider Runtime.start()
        |
        v
Locked provider_config.json
        |
        +-- It already exists --> Read the official file
        `-- It doesn't exist. --> Just read the old one. config.json
                         |
                         v
                    Conversion to scarce Personal Overlay
                         |
                         v
                    Atomic writing provider_config.json
        |
        v
Host Registry ready
        |
        v
Allowed to send Agent Runtime Env / Starting Worker
```

Each desktop window has a Local Host; multiple windows can share the same Environment configurationdirectory. The first migration must be re-checked in the targetfile lock to initialize the idempotency of multiple hosts' concurrency. The host must first complete the Provider Runtime initialization and then send the official path to the Agent.

### 3.2 Desktop Agent Worker

The desktop version of Agent Worker is only available through `PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE` read `provider_config.json`. It does not have a Legacy Importer, does not participate in migration; it continues to use the Bugfix 05 content-revision queries to track external writing while in existence.

### 3.3 Standalone CLI

Standalone Prompt CLI/TUI is the combination root of its own Environment. It only reads `~/.pixcode/v2/provider_config.json` for existing CLI users when `config.json` is missing and performs one-time import. The protocol Worker path is still only for the formal file.

## 4. Repository semantics

- The defaultgetfile name is unified to `provider_config.json`; explicitly injected test/host pathcontinue is supported;
- The first read is done in the targetfile lock, check the presence of the hash -> Legacy import -> Atom write hash;
- Legacy Reader only returns read to `ENOENT` as a source file that does not exist; IO, JSON, schema validation failure must be thrown into the Repository and cannot be converted into an empty Provider list. When readfailure is performed, downgrade and recover the existing memory along with the restore, not creating `provider_config.json`; the writecommand must fail if the same error occurs, preventing the first migrationerror from permanently being fixed as an empty configuration. Next time you read, you can try import again; no timeout compensation, second migration state or old file listening.
- Legacy readerror only contains the source path, failure stage, system error code or validation field path, and does not contain the original JSON, credential value or original resolution error. The error content must not be leaked by cause. This boundary also applies to desktop/web host, worker and mobile phone real-time message delivery semantics. `onPersonalConfigRecovery`
- The legacy source file remains unchanged and therefore deletes `backupPersonalProviderConfigBeforeMigration`, `backupFilePath` and all `.pre-provider-v1-*.bak` behavior;
- The official file `schemaVersion` migration of the future is submitted directly by atomic writing, without additional backup;
- The official file cannot be disguised as a legacy input when corrupted. Repository keeps the original file, downloads it to Personal Overlay and reporterror, and covers the user file instead of guaranteeing it's ready;
- Repository The current process `update()` is still instantly releasing `updated`; other processes only review the content of `provider_config.json`;
- The `config.json` or `model-providers.json` may not be triggered by Registry refresh.

## 5. Old chain cleanup

### 5.1 `model-providers.json`

- delete the file back to the desktop legacy reader, old store multi-version and related logs;
- The remaining Legacy Reader only expresses the Provider hash in the old PixCode `config.json` and renames it by default;
- delete only the test and auxiliary types that cover `model-providers.json`;
- The file may not be listened to, migrated, or deleted on the disk.

### 5.2 Account Coding Plan Key

- delete `legacyAccountProviderApiKeyLoader`;
- delete the `loadLegacy` parameters of the Account Credential Store/Service;
- delete Remote Workspace for the Key read of the old Provider Store;
- The current account key is read only from the credential store domain, and is not available to current OAuth/service terminals to analyze and write official credential storage.

## 6. Path covered

The amendments must be uniform:

- Desktop Local Host default Personal Config path;
- Host sends `PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE` to the local/remote Agent;
- The following is a list of the main features of the software: `~/.pixcode/v2/provider_config.json`
- Provider Config seed for Desktop E 2 E;
- Path and migration tests for Provider Node, Services, CLI, Desktop

The `config.json` is not to be renamed in batches. The following files are clearly not part of Todo:

- `~/.pixcode/cli/config.json`;
- workspace `.pixcode/config.json`;
- MCP,Plugin,Hook,Command,Skill configuration;
- `model-selection.json`;
- PixCode Built-in Active/LKG file.

## 7. Test plan

The first thing to do is to write the failures test and then to make it work:

1. Desktop/Services defaulttarget is the same directory as `provider_config.json`;
2. The standard CLI default is `~/.pixcode/v2/provider_config.json`;
3. When the target is not present, the one-time import from the old `config.json`, the old file bytes are unchanged and do not produce `.bak`;
4. The legacy importer is not called when the target is present;
5. `model-providers.json` is not read even if it exists;
6. The first time two runtime concurrency starts, it only produces a full formal file.
7. The host has completed Personal initialization before Agent Runtime Env is sent;
8. The two Repositories refer to a new file, and the formal atomic write refresh the observer during a roundabout cycle;
9. The old file changes will not trigger Personal change;
10. Account Credential Store/Service No longer read the old Provider Store when the current Key is missing;
11. Desktop Provider Settings save, restart and connectontestcontinue using the same new file;
12. MacOS, Windows, and Linux paths are combined through Node `path`, without the need for separators.

## 8. Finished the standard

- The Personal Provider `config.json` is no longer present in the default path of production;
- The production code is no longer read `model-providers.json`;
- The production code does not have the old Coding Plan Provider Key Loader or `loadLegacy` credential parameters;
- The first step is to create a personal provider config migration backup.
- Host/Worker/Standalone uses the same `provider_config.json` for the same Environment;
- Personal content-revision queries, connectiontest active refresh and Active Model freeze semantics remain unchanged;
- The targeted test, the related E 2 E, `pnpm typecheck`, `pnpm lint` and the modified file format check were passed.

## 9. Implementing the result

- `PERSONAL_PROVIDER_CONFIG_FILE_NAME` becomes the official file name shared by Host Services and Standalone CLI; Desktop E 2 switches to `provider_config.json`;
- The Repository's Legacy importer is only called when the target is missing and completes import and atomcreate within the targetfile lock; the official file is no longer considered as unversioninput, nor is it reproduced or restored `.bak`; the invalid official file remains the same and is downgraded to a memory-free overlay;
- Local Host waits for the Provider Runtime to start before sending Agent Runtime Env, and Worker only receives the official filepath and continues to use content-revision queries.
- The old Reader has been renamed `legacyPixCodeConfigProviderReader` by remaining duties, only read has released the old `config.json`; the `model-providers.json` reference in the production source code is zero;
- Delete all `legacyAccountProviderApiKeyLoader` parameters from the `loadLegacy` of the, and the old Key movements from the Remote Workspace;
- migration, path, concurrency, badfile, structural access, credential and CLI/Bootstrap routing tests are passed; roots `pnpm typecheck`, `pnpm lint` and the full `pnpm test:unit` are passed. The total result was 1487 by a file, 1 by a skip, 12675 by a test, 25 by a skip.
