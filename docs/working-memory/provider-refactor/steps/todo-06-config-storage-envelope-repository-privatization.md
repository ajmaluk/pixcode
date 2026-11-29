# 06 Config storage shell Repository Privatized

> State: Finished
>
> The date of the event is 2026-08-24
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The target design: [`../design/registry/configuration.md`](../design/registry/configuration.md)
>
> The following is a list of the most commonly used names for the name of the country: [`todo-03-provider-model-ownership-and-property-totality.md`](./todo-03-provider-model-ownership-and-property-totality.md) [`todo-05-model-ref-retirement.md`](./todo-05-model-ref-retirement.md)

## 1. Tasktarget

From the public API of the Provider Domain delete `ProviderConfigDocument` and `ModelSelectionConfigDocument`, and private storage of the Node Repository is restored to the `schemaVersion`, JSON External, Parsing, Sequencing and Migration.

This Todo does not delete the file version, nor does it reduce the reliability of the persistence. configurationfile still requires strict Schema, version migration, backup, atom write, file lock, revision and watcher; the only change is that the domain layer and the caller no longer perceives these physical storage concepts.

```text
current

Settings / Config Service / Projection / Legacy Importer
                          |
                          v
         ProviderConfigDocument / ModelSelectionConfigDocument
          |- schemaVersion
          |- Domain Config
          |- toJSON()
          `- parse / migrate
                          |
                          v
                    Node Repository

target

Settings / Config Service / Projection / Legacy Importer
                          |
                          v
 ProviderConfigLayerUpdate / ModelSelection | undefined
                          |
                          v
                    Node Repository
          |- private Stored*Vn schema
          |- parse / serialize / migrate
          |- backup / atomic write / file lock
          `- revision / watcher
```

## 2. The core decision

### 2.1 `Document` is not a field concept

Provider Domain only recognizes:

- `ProviderConfigMap`;
- `ModelConfigRules`;
- `ProviderConfigLayerSnapshot`;
- `ProviderConfigLayerUpdate`;
- `ModelSelection`;
- Config Overlay, integrity validation, registry and initial model selection analysis.

`schemaVersion`, file top-level objects, JSON field layout and migration only describe how to save a file, without creating a new Config Layer, Effective Config or running state. Therefore, `@pixcode/provider` cannot export objects with `Document` semantics.

### 2.2 Does not replace `Document` with a new middle layer

The `ConfigEnvelope`, `ConfigPayload`, `ConfigState`, `SerializedConfig` or the equivalent DTO are not known publicly. The existing domain values are sufficient:

```ts
interface ProviderConfigLayerSnapshot {
  readonly revision: string;
  readonly providers: ProviderConfigMap;
  readonly models: ModelConfigRules;
}

interface ProviderConfigLayerUpdate {
  readonly providers: ProviderConfigMap;
  readonly models: ModelConfigRules;
}
```

Provider Repository continue with Snapshot/Update as the boundary. The Model Selection Repository uses the business read-write value of `ModelSelection | undefined` directly; not to create new public objects just to preserve the `.configuredDefault` packaging layer.

### 2.3 Storage structures can be named, but must be private

The `provider-node` can be structured in a similar way to the versiondeclaration:

```ts
interface StoredProviderConfigV1 {
  readonly schemaVersion: 1;
  readonly providers: unknown;
  readonly models: unknown;
}

interface StoredModelSelectionConfigV1 {
  readonly schemaVersion: 1;
  readonly configuredDefault?: unknown;
}
```

The exact field type is bound by private Zod Schema and sequencing functions. The name can be used for `Stored*Vn` or `*FileVn`, but cannot be exported from the public barrel of `@pixcode/provider-node`, nor can it be a Contract for Service, UI, Runtime or Protocol.

### 2.4 Storage reliability and integrity

Repository privatization is not the same as a direct post-trust type `JSON.parse()`. The following capabilities are reserved:

- Schema validation when strictly running;
- Current `schemaVersion` and future related version migration;
- High version rejects with a diagnosable error;
- The first file backup before personal file migration;
- Atomic write and file locks with private permission;
- Revisions based on standardized content;
- The watcher is to be re-routed and notified of changes;
- The official source and personal repository have a consistent understanding of the same formal file scheme.

These behaviors are guaranteed by the Repository/codec test that they cannot be weakened by deleting public classes.

## 3. Provider Config the target boundary

### 3.1 Domain and Repository

```text
@pixcode/provider
|- ProviderConfigMap
|- ModelConfigRules
|- ProviderConfigLayerSnapshot
|- ProviderConfigLayerUpdate
|- ProviderConfigService
`- Overlay / Resolver / Registry
             |
             | read/update
             v
@pixcode/provider-node
|- NodeOfficialProviderConfigSource
|- NodePersonalProviderConfigRepository
`- private provider-config-file-codec
   |- StoredProviderConfigVn
   |- parse / serialize
   `- migrate
```

- The official source file is returned to `ProviderConfigLayerSnapshot` after parsing;
- Personal Repository receives `ProviderConfigLayerUpdate`, builds and writes a file internally;
- revision continue is generated by the Repository based on standardized persistence content;
- Domain is not responsible for the selectionfile format, nor does it call `toJSON()` to generate a storage shell.

### The following is a list of the most commonly used names in the English language: 3.2

`projectEffectiveProvidersToPersonalConfig()` current returns to `ProviderConfigDocument`. The target is to return `ProviderConfigLayerUpdate`, expressing only the projected Personal Provider Map and Model Rules.

This Todo only corrects the return boundary, and does not recognize Effective -> Personal as the Settings normal savepath. The official Settings continues to submit users to the rare Personal Overlay that actually modified the form; the projection function only serves the explicit old configurationimport in the compatible window, which should be retired with the Legacy importer.

### 3.3 Migration type

`ProviderConfigDocumentMigration = (input: unknown) => unknown` is no longer from Domain export. Official version migration is an implementation of the Storage Schema, which should be managed by `provider-node` private codec management.

If Bootstrap needs to inject a nonversion Legacy importer during the transition period, it returns `ProviderConfigLayerUpdate | null`; the Repository is responsible for validation field values, sets currentversionfile overlay and writes. Legacy importer does not generate `schemaVersion`, nor does it recognize the formal file's sequencing class.

## 4. Model Selection target boundary

Current `model-selection-config.ts` is a mix of file storage and domain analysis, and must be disassembled:

```text
@pixcode/provider
|- ModelSelection
|- InitialModelSelectionResolution
`- resolveInitialModelSelection()

@pixcode/provider-node
|- NodeModelSelectionConfigRepository
`- private model-selection-config-file-codec
   |- StoredModelSelectionConfigVn
   |- strict schema
   `- parse / serialize / migrate
```

The Repository's public behavior is narrowed down to:

```ts
read(): Promise<ModelSelection | undefined>;
saveConfiguredDefault(selection: ModelSelection | undefined): Promise<void>;
```

If the caller does need to save after value, `saveConfiguredDefault()` can return frozen `ModelSelection | undefined`, but cannot return the storage Document. The minimum requirement for a final signature to prove the party calling is met.

`resolveInitialModelSelection()` continue to receive `configuredDefault?: ModelSelection` and Registry View; it is not related to fileversion, file loss and migration and must remain in the Domain.

## 5. Legacy is the border between the official Migration

The two categories of migration must be distinguished:

```text
Unversion of old configuration
    |
    v
Legacy ImporterTransition release facilities
    |
    v
current Domain Value
    |
    v
Repository writecurrentversionfile

Officially schemaVersion N file
    |
    v
Repository private N -> N+1 migration
    |
    v
currentversionfile
```

- Legacy importer only converted the old configuration to express the facts clearly, not guess modelcapability;
- After the mandatory upgrade window, the legacy importer, old parser, compatible constants and test entirely deleted;
- The release of the official file format is a long-term retention of the adjacent version migration;
- The unreleased middle Schema does not have a compatible history;
- Legacy and formal migration cannot be redistributed to Core, Registry, Settings or Runtime.

## 6. Current effects

The following consumers should be checked at least before implementing:

| Scope                                                               | Current leakage                         | target                                          |
| ------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------- |
| `packages/provider/src/config/document.ts`                          | Provider document, parser, migration    | delete the public storage envelope              |
| `packages/provider/src/model-selection-config.ts`                   | Mix storage and selection               | Only the selection field logic is retained      |
| `packages/provider/src/personal-config-projection.ts`               | Return to Document                      | Back to Layer Update                            |
| `packages/provider-node/src/personal-provider-config-repository.ts` | Import public document                  | Using a private codec                           |
| `packages/provider-node/src/official-provider-config-source.ts`     | Import public migration                 | Use the same private codec                      |
| `packages/provider-node/src/model-selection-config-repository.ts`   | Read/save to return the document        | Read and write Selection                        |
| `packages/provider-node/src/provider-config-runtime.ts`             | Import type of leak Document            | Importor returns to Layer Update                |
| CLI/Services Legacy importer                                        | How to build a document                 | Only generate field values                      |
| Provider/Provider Node test                                         | Use Public Document as the test subject | Division by domain and storage responsibilities |

When implemented, the full range of the `rg`, TypeScript reference and package exports can be reviewed by the above file list mechanical migration.

## 7. Test is ahead

### 7.1 Domain

1. Personal projection returns to `ProviderConfigLayerUpdate`, providers/models semantics is unchanged;
2. `resolveInitialModelSelection()` is consistent with configured default, unusable default and Registry fallback;
3. Domain test and exports no longer references `schemaVersion`, Document, parse/migrate or file JSON;
4. Config Overlay, integrity validation and Registry release behaviour remain unchanged.

### 7.2 Provider Repository

1. The current version Provider file is strictly parsed and gets the same Layer Snapshot.
2. Layer Update is correct with the revision of the providers/models after round-trip;
3. Missing version, future version, missing migration and illegal field according to existing rulereject;
4. The next version migration is executed in stages and cannot be jumped;
5. After Personal Legacy import success, backup the original file and atomwritecurrent format;
6. The original file is not modified when the importer failure, schema failure, backup failure;
7. Official uses the same official storage scheme as Personal;
8. The watcher will be notified of the same revision and the actual changes will be normal.

### 7.3 Model Selection Repository

1. `undefined` and the complete `ModelSelection` are correct round-trip;
2. Selection options maintain strict validation and freeze semantics;
3. The following is a list of the most common types of field rejection:
4. File loss, legacy import, save and restore behavior unchanged;
5. The caller no longer accesses the `.configuredDefault` Document, but directly consumes the Selection returned by the Repository.

### 7.4 Machinery to zero

- The `@pixcode/provider` will no longer export `ProviderConfigDocument*`;
- The `@pixcode/provider` will no longer export `ModelSelectionConfigDocument*`;
- `packages/provider` production code without `schemaVersion` and Config file migration;
- Service,Bootstrap,UI,Runtime does not transmit `Document`, `Envelope` or analog storage DTO;
- The JSON/version/migration test is all in `provider-node`;
- `Stored*`, `Serialized*`, `ConfigState` replacement type is not known.

## 8. Implemented in order

### Step A: Freeze current storage behavior

- The first step is to test the behavior of the Provider Config and Model Selection file in `provider-node`.
- The following are the main features of the JSON, the versionerror, the migration, the backup, the revision, the watcher and the atomic write behavior.
- confirm the Provider/Model field structure of TODO 03 and the `ModelSelection` of TODO 05 are stable, avoiding repeated modification of the storage Schema.

### Step B: Create a Repository of private codecs

- Create a private Provider Config and Model Selection codec in `provider-node`;
- To move the storage Schema, version constants, parse/serilize/migrate and error;
- The official source and personal repository codec are used to reuse the Provider Config codec.
- It is not a package barrel export codec and Stored type.

### Step C: Squeeze the Repository and the Import API

- The Personal Provider Repository maintains the Snapshot/Update boundary;
- Personal Projection and Legacy importer were changed to return Layer Update;
- The Model Selection Repository is converted to a direct return of Selection.
- Bootstrap, CLI and Services call for stopread or build Document.

### Step D: delete Domain Document

- Delete two Document classes, storage parser/migration and corresponding exports from `@pixcode/provider`;
- Keep `resolveInitialModelSelection()` in the Provider Domain with the relevant domain type;
- Move and rearrange the test, delete only the test that proves the existence of a public Document class.

### Step E: Verify and Submit

- Running the Provider, Provider Node, Services, Bootstrap and CLI related single measurements;
- Run Legacy import and restart the regression representation of the restore;
- The following is the list of the most commonly used methods for the operation of the `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check`;
- The `rg` is subject to a zero-point inspection;
- The Committee is an independent conventional committee.

## 9. Non-target and invariant

The book Todo is not responsible for:

- Modify the overlay order of Built-in -> Account Built-in -> Personal;
- Modify the `builtinModelIds` / `modelIds`, conflict or `enabled` semantics;
- Modify the Model Config Rule merge, complete validation or Active Model;
- Modify the authentication, Access Type, Provider API installation or final authorization;
- Reconfigure the Settings UI, model selector, queue, session or remotesync;
- Legacy importer is still in the compatible window of the product;
- The idea is to create a Persistence, Document or Serialization Framework.

It must be maintained that: the same persistence input generates the same domain Config, the same domain update generates a compatible formal file; when running, Settings and Registry cannot see the file envelope, nor does it need to know the configuration is from JSON, other file formats or future different Repository implementations.

## 10. Finished definition

The public vocabulary of the Provider Domain is only configuration layer, configuration rule, selection and analysis result. All versioned JSON outputs, file migration and persistence lifecycle are packaged in the Node Repository; the caller only passes the exact field values. The official configuration file and compatible behavior remain stable, but the replacement storage implementation no longer requires modification of the Provider Domain, Settings, Registry or Runtime.
