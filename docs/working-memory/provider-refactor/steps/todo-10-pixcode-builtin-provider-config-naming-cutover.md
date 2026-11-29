# 10 PixCode Built-in Provider Config Name switching

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The following is a list of the most commonly used names in the United States. [`todo-00-model-abstraction-unification-roadmap.md`](./todo-00-model-abstraction-unification-roadmap.md)

## 1. Tasktarget

The implementation and physical naming of the PixCode built-in configuration areas still using `official` in the Provider Refactor, switching to `pixcodeBuiltin` / `pixcode-builtin` once. Once the switch is complete, the PixCode Provider/Model configuration is only given one precise name: **PixCode Built-in Provider/Model Config**.

Current branch Provider Refactor is not yet online and there is no current release of Provider Config protocol, environment variable or physical file that requires continueread. This Todo is therefore an atomic renaming, not a compatiblemigration: no alias, deprecated export, dual fields, dual readings, old environment variables fallback, old path fallback or importer.

```text
current name chain

config/provider/official.json
        |
        v
OfficialProviderConfigSource
        |
        v
officialProviders / officialModels
        |
        v
ProviderConfigService / Resolver / Facade
        |
        +--> Desktop Host init: officialProviderConfigFilePath
        `--> CLI env / SEA: PIXCODE_OFFICIAL_PROVIDER_CONFIG_FILE

Target naming chains

config/provider/pixcode-builtin.json
        |
        v
PixCodeBuiltinProviderConfigSource
        |
        v
pixcodeBuiltinProviders / pixcodeBuiltinModelRules
        |
        v
ProviderConfigService / Resolver / Facade
        |
        +--> Desktop Host init: pixcodeBuiltinProviderConfigFilePath
        `--> CLI env / SEA: PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE
```

This Todo changes only the name, without changing the order of the overlay, the model members, the integrity of the access, the registry, the settings page behavior or the model call behavior.

## 2. The verdict has been confirmed

### The term 2.1 is used in the field of.

```text
PixCode Built-in Provider Config
        |
        v
overlay Account Built-in Provider Config
        |
        v
Effective Built-in Provider Config
        |
        v
overlay Personal Provider Config
        |
        v
Effective Provider Config

PixCode Built-in Model Config Rules
        +
Personal Model Config Rules
        |
        v
Effective Model Config Rules
```

`official` is no longer a field synonym for this configuration chain. The term built-in is used in documents, public types, internal APIs, local variables, test descriptions, and error information.

### 2.2 Code and physical name

| Current name                                 | Target name                                         |
| -------------------------------------------- | --------------------------------------------------- |
| `officialProviders`                          | `pixcodeBuiltinProviders`                           |
| `officialModels`                             | `pixcodeBuiltinModelRules`                          |
| `officialSource`                             | `pixcodeBuiltinSource`                              |
| `OfficialProviderConfigSource`               | `PixCodeBuiltinProviderConfigSource`                |
| `createOfficialProviderConfigSource`         | `createPixCodeBuiltinProviderConfigSource`          |
| `materializeOfficialProviderConfig`          | `materializePixCodeBuiltinProviderConfig`           |
| `resolveOfficialProviderConfigFilePath`      | `resolvePixCodeBuiltinProviderConfigFilePath`       |
| `officialProviderConfigFilePath`             | `pixcodeBuiltinProviderConfigFilePath`              |
| `isOfficial`                                 | `isPixCodeBuiltin`                                  |
| `official-provider-config-source.ts`         | `pixcode-builtin-provider-config-source.ts`         |
| `official-provider-config-materializer.ts`   | `pixcode-builtin-provider-config-materializer.ts`   |
| `config/provider/official.json`              | `config/provider/pixcode-builtin.json`              |
| `PIXCODE_OFFICIAL_PROVIDER_CONFIG_FILE`      | `PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE`              |
| SEA `pixcode-provider/official.json`         | SEA `pixcode-provider/pixcode-builtin.json`         |
| The file `official-<hash>.json` is generated | The file `pixcode-builtin-<hash>.json` is generated |

When implemented, if the discovery is the same as the other `official*` symbols on the same chain of facts, it is renamed directly according to the same rule. `pixcodeBuiltin` is used to express the built-in layer of the PixCode product; it cannot be simplified into the unsourced `builtin` that is confused with the Account Built-in.

### 2.3 Is zero compatible

The following practices are prohibited:

- export old class names or old field names as alias;
- simultaneously accept `officialProviderConfigFilePath` and `pixcodeBuiltinProviderConfigFilePath`;
- Read the new environment variables at the same time;
- When the new path does not exist, return to `official.json`;
- SEA is also contracting new and old asset keys;
- The name of the new migration/importer is used for the old name;
- Testcontinue uses the old helper and then converts the production boundary.

The appearance of the old name indicates that the switch is not complete, not a protected compatible scenario.

### 2.4 Excluded

`Official MCP`, Official Plugin/Marketplace, Official CUA, `official` in the official web or product documentation has independent, correct business meaning, is not part of the Provider Config naming chain and cannot be replaced mechanically.

## 3. Current facts and effects

The 2026-08-24's directional scan hits the 40 file in the production code, with the releaseconfiguration file and design/program documentation:

| Regional                        | Number of files in life | Primary Responsibilities                                                  |
| ------------------------------- | ----------------------: | ------------------------------------------------------------------------- |
| `packages/provider`             |                      11 | The first is the "Snapshot", "Resolver", "Service", "Facade", and "Test". |
| `packages/provider-node`        |                       5 | Source, watcher, materializer and runtime                                 |
| `packages/services`             |                       7 | Service composition, Desktop/Host input                                   |
| `packages/shared`               |                       2 | Host init strict protocolfield                                            |
| `packages/desktop`              |                       9 | Main/Host message path development and packaging                          |
| `apps/pixcode-cli`              |                       6 | Environment variables, SEA assets, runtime, decryption and build scripts  |
| `config/provider/official.json` |                       1 | current physical releasefile                                              |

The target scan command:

```bash
rg -n \
  'officialProviders|officialModels|officialSource|OfficialProviderConfig|officialProviderConfigFilePath|PIXCODE_OFFICIAL_PROVIDER_CONFIG_FILE|config/provider/official\.json|pixcode-provider/official\.json' \
  packages/provider packages/provider-node packages/services packages/shared packages/desktop apps/pixcode-cli config
```

This round of environment has no codegraph querytool; the impact is cross-verify with the `capability.provider-registry` of the Feature Graph, the above precise scan, `dep:refs`, TypeScript and buildtest, and cannot rely solely on text replacement.

## 4. Impact Brief

### 4.1 Function and Level of Change

| field            | The Conclusion                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| Developer intent | deleteerror Provider Config `official` terminology, creating a unique built-in name                               |
| Capability       | Provider Registry / Config Source / Desktop and CLI start installation                                            |
| Change layer     | `persistence contract`, `commit-effect`, `validation`, build/package asset                                        |
| Operating mode   | A single atomic switch                                                                                            |
| Primary seeds    | `ProviderConfigSnapshot`, `OfficialProviderConfigSource`, Host init schema, CLI runtime env                       |
| Out of scope     | Provider behavior, Access, model selection, settings interaction, Queue/Recovery, other official product concepts |

### 4.2 State owners and cross-process links

```text
Repository releasefile
config/provider/pixcode-builtin.json
        |
        +--> Desktop dev/package resolver
        |          |
        |          v
        |    Main -> Host init schema -> Services -> Provider Source
        |
        `--> CLI build / SEA asset
                   |
                   v
            runtime env/path resolver
                   |
                   v
             Provider Source

Personal Repository,Account Source,Registry Overlay and Active Model It's not changing.
```

| State/ Facts                     | Authorized Owner                        | The result of the book                                   |
| -------------------------------- | --------------------------------------- | -------------------------------------------------------- |
| PixCode Built-in release content | `config/provider/pixcode-builtin.json`  | The content is unchanged, only the physical name changed |
| Node Source snapshot/revision    | `PixCodeBuiltinProviderConfigSource`    | Watch/reload behaviour is unchanged                      |
| Desktop Host to start parameters | Shared strict schema                    | The atom is transformed into a new field, unambiguous    |
| CLI obvious path                 | `PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE`  | Just recognize the new variables                         |
| SEA's built-in assets            | `pixcode-provider/pixcode-builtin.json` | Just pack/read the new key                               |
| Provider Config Snapshot         | Provider Domain                         | Field name change, analytics results are unchanged       |
| Settings Built-in tags           | Settings Facade View                    | The display behavior is unchanged. `isPixCodeBuiltin`    |

### 4.3 UI Surface Matrix

| User scenes                                                                 | entry point          | The changes in the Todo book are visible. | must remain invariant                                      |
| --------------------------------------------------------------------------- | -------------------- | ----------------------------------------- | ---------------------------------------------------------- |
| Provider settings                                                           | Provider Settings    | No; only read tags inside                 | Built-in Display, Personal editcapability is unchanged     |
| Common model selection                                                      | Model selector       | No, not at all.                           | Selection status is unchanged                              |
| Off-Peak/Inner model                                                        | scoped Registry View | No, not at all.                           | Hidden Provider and Precision Createsemantics are the same |
| The following is a list of the most commonly used methods of communication: | The client           | No, not at all.                           | Continuous/replayable, remote workspace and queue          |

This Todo does not require new UI E 2 E; Provider Facade/Protocol single testing with Desktop/CLI startup; buildtest enough to cover the naming chain. The existing representative UI regression is used only to prove that the behavior has not changed.

## 5. Implemented in order

### A. Pre-written failure tests and machinery restrictions

1. The target name is the Source, Materializer, Snapshot, Resolver, Facade, Host init, CLI runtime env and SEA asset test.
2. Add the old environment variable/old path not to be read by the negative test of the old path;
3. Set the exact `rg` to zero command in the 7 section of this Todo.

The test and production code switch atoms in the same submit, so the test can't temporarily compile the middle submit points in the renamed submit, but the final submit must restore the full green light; not maintain the middle mode via alias.

### B. Provider Domain and Node Source

1. Rename `ProviderConfigSnapshot`, Resolver input, Service dependency/field/event reason and Facade input;
2. Name the Model rulefield explicitly as `pixcodeBuiltinModelRules`, avoiding that `Models` expresses members simultaneously with Rule;
3. Rename Node Source, watcher, materializer, runtime dependency, file name and all exports/imports;
4. The error information and test headings are unified using `PixCode Built-in Provider Config`.

### C. Services, Shared Protocol and Desktop

1. Change the Services Combination Parameters and Local Host Initialization Field to `pixcodeBuiltinProviderConfigFilePath`;
2. Directly modify the strictly running schema of `packages/shared`, not accepting the old field;
3. Sync Desktop main/host message, development path, bundle/package path and test fixture;
4. Verifylocal Desktop and the same window Host do not change the boot chain; no changes to the remote workspace, mobile attachment or business protocol.

### D. CLI, SEA, build and physical files

1. The explicit environment variable is changed to `PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE`;
2. The SEA asset key is changed to `pixcode-provider/pixcode-builtin.json`;
3. The name of the content-addressed materializer file will be changed to `pixcode-builtin-<hash>.json` when it is unpacked;
4. The atomic name of `config/provider/official.json` is `config/provider/pixcode-builtin.json`;
5. update build/package scripts, manifest, test and document reference; old files and old assets do not retain copies.

### E. Settings Projects and documents to zero

1. Changing the Provider Settings View to `isOfficial`; `isPixCodeBuiltin`
2. update Renderer/Protocol consumer and test, without changing visibility with editrule;
3. To change the term Provider Config in existing Design, Feature Graph, Implement Todo and current development documents to Built-in;
4. The history implementation log can be used to display the old name in a specific history citation if the original evidence must be preserved; it cannot continue as a current API or target design language.

## 6. Stable acceptance case

| Case ID | Setup                                                                  | Action                                       | Assertions                                                                                              |
| ------- | ---------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| ZBN-01  | New release file is available                                          | Node Source to start and listen to updates   | The correct analysis, revision/watch behavior is unchanged                                              |
| ZBN-02  | The same built-in content                                              | The two-fold materialize.                    | The content is consistent with atomic writing semantics using the stable `pixcode-builtin-<hash>.json`. |
| ZBN-03  | Desktop dev/package                                                    | create Local Host                            | Just find configuration and build Registry with the new Host init field                                 |
| ZBN-04  | CLI reveals a significantly new environment variable                   | Runtime is started                           | Read new path and generate the same Provider/Model View                                                 |
| ZBN-05  | SEA binary                                                             | No obvious filepath to start                 | Unpack and install Built-in Config only from the new asset key                                          |
| ZBN-06  | Only settings of old environment variables or only providing old paths | Runtime is started                           | Unread old entry point, official error failure for missing configuration                                |
| ZBN-07  | Provider Settings View                                                 | Read Built-in and Personal Provider          | `isPixCodeBuiltin` is correct, UI behavior and saveresult unchanged                                     |
| ZBN-08  | The same Built-in/Account/Personal input                               | Switch to forward and back analyze snapshots | Overlay sequence, Effective Config and Registry candidate equations                                     |

## 7: Closed the door

### 7.1 Machinery to zero

The name of the official Provider Config link must be zero:

```text
officialProviders
officialModels
officialSource
OfficialProviderConfigSource
createOfficialProviderConfigSource
materializeOfficialProviderConfig
resolveOfficialProviderConfigFilePath
officialProviderConfigFilePath
PIXCODE_OFFICIAL_PROVIDER_CONFIG_FILE
config/provider/official.json
pixcode-provider/official.json
isOfficialJust Provider Settings Built-in The following is a list of the topics covered:
```

When accepting, use a limited directory and semantics filter to avoid misreading Official MCP, Plugin, CUA or ordinary product text. `dep:refs` check that exports are not left over from the barrel.

### 7.2 Automaticallyverify

- Provider/Provider Node/Services/Shared/Desktop/CLI affected by the single measurement;
- The software is designed to provide a high-level solution for the development of the desktop dev and package path analysis.
- CLI common file, explicit env and SEA asset test;
- `pnpm typecheck`;
- `pnpm lint`;
- `pnpm fmt:check`;
- The first is the `pnpm test:unit:affected`.

### 7.3 Conditions of delivery

1. The new name does not have a parallel entry point;
2. The old physical file, the old environment variable and the old SEA asset are completely out of the system;
3. Provider Config analyzes output and product behavior unchanged;
4. Design,Feature Graph,Step Index and Review Conclusions all point to the Todo;
5. The test and documentation are implemented using Conventional Commit submit.

## 8. Not a target

- Do not reconstruct Config content, Overlay, Registry or ModelFactory;
- Do not change Account/Personal Config,Access or requestauthentication;
- Not changing the Provider/Model enabled, visibility, member and conflict semantics;
- The user can also use the following:
- Do not change the logic of desktop continuous, mobile replayable, remote workspace, queue or restore;
- `official` business concept that is not connected to Provider Config;
- The original name was not released, but was designed to be compatible with Migration.

## 9. Achieving the result

- Domain,Node Source,Services,Shared Host init,Desktop,Server,CLI and SEA have been unified using `pixcodeBuiltin` / `pixcode-builtin`;
- The physical releasefile, runtime materializationfile, environment variable and SEA asset have been changed to the final name once;
- The source tag for Provider Settings has been changed to `isPixCodeBuiltin`, without retaining the old field;
- Old environment variables exist only in negative tests, and the production code does not read old variables, old paths or old assets;
- Provider, Provider Node, Desktop, Server, CLI routing test and full storage TypeScript check are passed.
