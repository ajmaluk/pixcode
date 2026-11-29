# 18 PixCode Built-in Config remotesync with the LKG base

> State: Finished
>
> The date of the event is 2026-08-25
>
> Source discussion: PixCode Built-in Provider/Model configuration release after the Provider Refactor is completed
>
> The following is the list of the most commonly used functions: [`10`](./todo-10-pixcode-builtin-provider-config-naming-cutover.md), [`13`](./todo-13-target-host-model-selection-authority.md), [`15`](./todo-15-provider-release-validation.md), [`17`](./todo-17-provider-registry-settings-authority-boundary-closure.md), [`19`](./todo-19-pixcode-builtin-release-integrity-validation.md)
>
> The following is a list of the most commonly used names for the [`configuration.md`](../design/registry/configuration.md), [`registry.md`](../design/registry/registry.md), [`runtime.md`](../design/registry/runtime.md), [`environment.md`](../design/environment/environment.md).

## 0. Task positioning

PixCode Built-in Provider Config and PixCode Built-in Model Config Rules are currently only read from the `config/provider/pixcode-builtin.json` release of the warehouse and installation packages. This Todo adds `/api/v1/client/configs` to the same Built-in fact remote priority release channel, and confirms the latest available remote configuration for each Environment save (Last Known Good, LKG).

Todo only makes the smallest changes needed to complete the target, and does not unify the existing Client Config infrastructure:

- The following is a list of the countries of the European Union: `ClientConfigService`
- `account providerCodingPlanSubscriptionProvider` requests, TTLs or caches that are not modified; `/client/configs`
- The following is a list of the most commonly used commands for the use of the command line:
- Not changing the existing configuration ownership of Coding Plan, official version security validation, Off-Peak or `modelContextBudget.strategy`;
- Allow a separate `/client/configs` request to be added to the Built-in Config at this stage; public Client Config closes the task separately.

This Todo only changes the Source and release timing of PixCode Built-in Config, without changing the main chain in the Provider domain:

```text
PixCode Built-in Provider Config
              |
              v
    Account Provider Config
              |
              v
   Personal Provider Config
              |
              v
 Effective Provider Config

PixCode Built-in Model Config Rules
              +
 Personal Model Config Rules
              |
              v
Effective Model Config Rules
              |
              v
        Registry / ModelFactory
```

Remote, LKG and package configuration are the three candidates for the same PixCode Built-in Source, not the new Overlay layer.

## 1. The verdict has been confirmed

### 1.1 `/client/configs` uses two layers of atomic structure

The server end adds a tier field below `data.configs`:

```ts
interface PixCodeBuiltinConfigContent {
  /** existing PixCode Built-in Provider Config The Purity of Content */
  readonly providers: Record<string, ProviderConfigObject>;
  /** existing PixCode Built-in Model Config Rules The Purity of Content */
  readonly modelConfigRules: readonly ModelConfigRuleObject[];
}

interface PixCodeBuiltinRelease {
  readonly schemaVersion: number;
  /** Each release has a single tone increase; the content rolls back to a larger one. revision. */
  readonly revision: number;
  readonly config: PixCodeBuiltinConfigContent;
}

interface ClientConfigFields {
  readonly pixcodeBuiltin?: PixCodeBuiltinRelease;
}
```

The structure retains only two layers: the internal layer `config` is pure content of existing Provider Config and Model Config Rules, and does not carry `schemaVersion`, `revision`, `fetchedFor` orcachestate; the outer layer Release is unified in format version and release order.

The message was:

```json
{
  "code": 0,
  "data": {
    "configs": {
      "pixcodeBuiltin": {
        "schemaVersion": 1,
        "revision": 42,
        "config": {
          "providers": {},
          "modelConfigRules": []
        }
      }
    }
  }
}
```

`config.providers` and `config.modelConfigRules` must appear, be shared, and be used together as a single release. The client does not support two separate tiered fields, and does not allow the remote provider to be mixed with local model rules or local provider with remote model rules.

`pixcodeBuiltin` is an atomic grouping of the Client Config's transmission boundaries, not a new Provider domain object or overlay layer. The `ProviderConfigMap + ModelConfigRules` is projected as the `ProviderConfigLayerSnapshot` required for the existing.

Built-in in the warehouse/installation package also continues to be maintained as a complete JSON. Provider classification and Model Rule classification are expressed in the single-filedeclaration sequence specified by [`configuration.md`](../design/registry/configuration.md); this Todo does not break it down into multiple source files, nor does it add a configuration generating/assembling flowline. Remote, Environment Active Cache and Bundled always use the same two-layer Release form as above.

### 1.2 Remote configuration is a complete replacement, not a patch for the relatively bundled

remote `config.providers` is a complete ordered set of current PixCode Built-in Provider, while `config.modelConfigRules` is a complete, ordered set of current Built-in Rule. When the service deletes Provider, model member or Rule, the client must delete the same in the new snapshot and cannot continue to replenish from Bundled Config.

```text
Bundled Release ─────┐
Active Cache Release ┼─> Selection a compatible candidate ─> PixCode Built-in Source
Remote Release ──────┘
```

The Model Config Rule continue allows for scarcity; Personal Rules remain in the row after Built-in Rules, without remotesync changing the order. The business integrity release access for Built-in Release is not part of the first version of clientsync; the old Todo 19 has been discontinued and will need to be replaced if a release access task is needed in the future.

### 1.3 Bundled, LKG and Remote responsibilities

The three types of physical inputs are:

| input                    | Meaning                                                                                           | lifecycle              | Whether to change the writing when running |
| ------------------------ | ------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------ |
| Bundled Config           | Current compatible baseline packages                                                              | App releaseversion     | No, not at all.                            |
| Environment Active Cache | Current Environment has accepted and is using Built-in; while LKG is taking on the responsibility | Cross-process reset    | Yes, the atomic replacement.               |
| Remote Config            | `/client/configs.data.configs.pixcodeBuiltin` current response                                    | The only remoterefresh | Not as a direct persistencefile            |

`config/provider/pixcode-builtin.json` in the warehouse may not be changed in operation or the installation package read only assets. The remotesuccessresult is that the environment can be written as `active.json` only when the atom is replaced. The file is both a Source of the shared-read activity of Host/Worker and an LKG at restart; no longer maintains a second LKG file.

Warehouse/installation package configurationcontinue syncupdate at each Built-in configurationrelease, ensuring that newly installed and non-valid LKG clients have a reasonable baseline; this is part of the release process, not the same as client rewrite source code warehouse.

### 1.4 LKG only states Last Known Good, and does not guarantee natural updates.

LKG (Last Known Good) refers to the recent success of the remote release of the current environment. It is still possible:

- The new package is older than Bundled Config;
- It is a free app.
- Schema that is no longer supported by currentclient;
- The file is corrupted and cannot be analyzed.
- Error cachepath from different platforms on the same machine or Environment.

The LKG can therefore be unconditionally bundled when it is launched. Active Cache is only eligible if it meets the following criteria:

1. Release The sidebar is readable;
2. `schemaVersion` is the current clients support version;
3. Provider Config and Model Config Rules can be resolved by the current formal Parser;
4. `Active.revision >= Bundled.revision`.

```text
Bundled valid ────────┐
                      +--> compatibility gate --> max revision --> startup snapshot
LKG readable/valid ───┘

LKG incompatible / older
└─ ignore LKG, use Bundled

Bundled and LKG both invalid
└─ fail Provider Runtime startup; do not create empty/fake fallback
```

The first version separated the Cache via the `<platform>/<appVersion>/<endpointKey>/active.json` physical path, did not rewrite JSON with `fetchedFor`, nor did it reuse JSON across versions because JSON was parseable. If subsequent cross-patch versions are to be reused, a clear compatible range must be established, not deduced by Todo.

### 1.5 `revision` must be sequentially sorted and generated by the same release process

The normal content hash or HTTP ETag can only be judged the same/different, not who updates LKG and Bundled. This Todo requires `pixcodeBuiltin.revision` to use the service end monomodally incremental integers and syncwrite the Bundled Config generated with the subsequent release.

The content must also be revised again:

```text
revision 40 -> content A
revision 41 -> content B
revision 42 -> rollback to content A
```

The client is based on revision, which is not a comparison of the actual file time, nor does it rank the hash as a sorted version. Source is still available to overwrite the same content as the standard content hash in the process, but it does not replace release revision.

### 1.6 Is only responsible for the remotesync of the Environment combination root.

Each Environment execute has its own built-in configuration and LKG:

```text
Local Environment Host
├─ fetch /client/configs
├─ Local LKG
├─ Local Registry
└─ Local Core Workers read/watch the selected local file

SSH / Server Environment Host
├─ fetch /client/configs
├─ Remote LKG
├─ Remote Registry
└─ Remote Core Workers read/watch the selected remote file
```

The desktop controls the Remote Host's Settings/Selection Facade only when working in the Workspace. Desktop does not push the local `pixcodeBuiltin`, LKG, Registry Snapshot or Provider/Model static facts to remote.

Core Worker is an independent request `/client/configs`. Host pre-selection starts the candidate and provides the same readable Built-in filepath to Worker; after remotesuccessupdate, Atom updates the Environment activity file, which is refreshed by the existing Source watcher of Host and Worker. This avoids repeated requests and multiple revisions in the same environment for each Workspace.

### 1.7 Remoteupdate only affects the later Model created

```text
Remote Built-in refresh
        |
        v
Source change -> Account refresh -> Registry rebuild -> Facade update
                                                |
                                                v
                                  later ModelFactory.create()

already-created Active Model
└─ remains frozen for its execution
```

Remoterefresh can change the new Settings View, Selection View, Provider Members and later created Model, but cannot change the Endpoint, API Type, Properties, Option Specs or Reasoning Mapping of the Active Model already created.

### 1.8 This round clearly does not unify Client Config

Current `/client/configs` is still read by multiple different lifecycle links:

- The product, plan, official version security validation, off-peak, context budget, etc. within the `account providerCodingPlanSubscriptionProvider`;
- Computer Use of Desktop Main and the gradual rollout of Desktop Context Prompt;
- The Force Update gate is the first step in the process of launching the desktop.

This Todo does not re-arrange these owners, establish public `IClientConfigService`, or extend the scope of conversion to eliminate repeated requests. Built-in sync implementation can be replicated with existing `ApiClient`, Endpoint and Platform Parameters tools, but cannot rely on Coding Plan Provider, nor can Provider Config Source rely on Subscription Service reversally.

The minimum new relationship allowed is:

```text
Environment composition root existing ApiClient
              |
              v
PixCode Built-in remote fetch/synchronizer
              |
              v
Built-in active Source fileThe same time LKG)
```

This network read can be migrated to public Transport/Service when the Client Config is subsequently unified; no change in the environment ownership, `pixcodeBuiltin` contract and Active Cache selection boundaries of Todo's already confirmed environment cannot be made.

### 1.9 Environment level drop-off disc refresh deactivation

`inFlight` cannot prevent multiple Desktop Host, CLI or Server Entry requests from repeating the same Environment in the process. Each Environment maintains `refresh-control.json` next to Active Cache, which is separated by Endpoint, to coordinate refresh with file locks and expired leases:

```text
Many Entry requestrefresh
        |
        v
Lock and Dam refresh-control.json
        |
        +--> nextEligibleAt Not available or already in effect leaseJumping the net
        |
        `--> write short term lease After release
                    |
                    v
                 requestremote
                    |
                    v
              Re-lock and compare revision
                    |
          Success: Atomic replacement active.jsonRecord next time
          Failure: Reserved active.jsonrecord increase and retreat
```

No file locks during network requests; lease expiration is available after the process crashes. Successrefresh uses an hour-scale interval, and failure uses a limited incremental withdrawal. The explicit refresh can bypass the `nextEligibleAt`, but cannot bypass the lease that is still valid. Endpoint changes must change the `endpointKey` in the control file so that the new Endpoint is not blocked by the old TTL.

## 2. Failure and refreshsemantics

### 2.1 Is started

```text
read Bundled + read LKG
          |
          v
choose compatible max revision
          |
          v
publish immediately
          |
          v
start remote refresh in background
```

The remote network request does not block the Provider Runtime using the local valid candidate to complete the first ready. If local has no valid candidate, start failure; do not release the Registry empty while waiting for the network, and do not create a semi-complete Provider.

### 2.2 Remote response classification

| The situation                                     | Treatment                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| HTTP/timeout/JSON/Envelope failure                | Keep current Snapshot with LKG, recording error diagnosis                                  |
| `configs.pixcodeBuiltin` is missing               | Keep current Snapshot while the service end is not yet down                                |
| Schema is not supported                           | Reject response, keep current Snapshot and LKG                                             |
| Provider/Rule: strictly resolve failure           | Reject the whole response, not local applications                                          |
| revision less than current effective revision     | The report also highlights the importance of the new approach to the fight against racism. |
| revision is current and consistent                | I'm not going to write anything down, I'm not going to tell you.                           |
| revision is similar to current but different      | Release protocolerror, rejection and recorderror                                           |
| revision higher and compatible resolution success | Atom replaces Active Cache and releases change                                             |

### 2.3 Write and release order

```text
remote payload
      |
      v
strict envelope/domain parse
      |
      v
atomic replace active.json
      |
      v
publish Source changed
```

If persistencefailure occurs, the remote update will not be entered into the Host Memory Registry. This way, the host, the worker that was launched and the restore that was restarted will not see the difference. write must use Environment to write paths, file locks and atom substitutions that are clear, independent of source paths, wide environment variables, or shared caches across the Environment.

## 3. Scope of implementation

### Step 0: First updated official design

- In Environment Design, the long-term blueprint for Management Service is the entry point for this round `/client/configs.pixcodeBuiltin`;
- In Configuration/Runtime Design, it is stated that Bundled/LKG/Remote is a candidate for the same Built-in Source;
- Write that the root of the Environment combination is the sync owner, and that the Core Worker only reads the activity file;
- Write the current unconsolidated Client Config Service.

### Step 1: Defining two layers of Release Schema and cachepath

- The `configs.pixcodeBuiltin` is a strictly operational Schema.
- Add the monophonic additions `revision` and `schemaVersion`;
- The internal `config` only saves the content of existing Provider Config and Model Config Rules;
- Bundled, Remote uses the same two-layer Release structure as Active Cache;
- The cache-compatible range is expressed in the `<platform>/<appVersion>/<endpointKey>/active.json` path, not by adding `fetchedFor` to JSON;
- Provider Domain is not required to introduce a Remote Config Document type.

### Step 2: Create a local candidate selection with an atomic repository

- Read and Compatible Parsing Bundled and Active Cache respectively;
- Start candidates in compatibility with revision selection;
- Bundled is used naturally when Active Cache is missing, damaged, outdated or incompatible;
- `active.json` simultaneously undertakes the activity Source with LKG, only doing one replacement of the locked atom;
- Do not write warehouse/install package file.

### Step 3: Add the smallest remotesync

- In the Environment combination root, use the existing `ApiClient` request `/client/configs`;
- Use the Endpoint, App Version and platform parameters of the current environment;
- The `pixcodeBuiltin` atom is performed by performing a strict Envelope resolution compatible with existing Provider/Model Config Parser;
- Use the `refresh-control.json` drop-off disk, expired lease, requesttimeout and incremental withdrawal to be weighted to the Environment level;
- When multiple hosts share the same Environment path, re-comparison revision in the file lock to prevent delayed request obsolescence.
- No changes to other Client Config consumers.

### Step 4: Access the host/worker source path

- Local Host and Remote Host use the Built-in file for Environment-related activities;
- The Core Worker continue to get the same path and use the existing Source/watcher file.
- Environment Entry has the same sync owner as the desktop local host, and the Prompt CLI, TUI, standalone server, etc.
- Desktop attached remote uses only Remote Host Facade, not a local push path.

### Step 5: Refresh and lifecycle

- The local valid candidate completes the first ready background refresh once;
- The following refresh frequencies are preceded by hourly TTL and provide a clear refresh entry point;
- Network restore can triggerretry, but failure does not clear the current snapshot;
- Disposing of a delayed request for disc or release change after disposal;
- Configuration changes touch discovery with Account Source and Registry refresh, without creating a second Registry sync.

### Step 6: cleanup and verify

- delete path hard code that exists only because of the old single-file Source assumption;
- Do not delete or reconstruct other `/client/configs` links;
- Updatereleasebuild, ensuring Bundled and Remote Release revision come from the same configurationrelease process;
- Adding the Todo unit, integration and target environment verify.

## 4. Test plan

### 4.1 Schema and atomicity

- The `pixcodeBuiltin` is a complete object with a strict analysis.
- Complete rejection when `config.providers`, `config.modelConfigRules`, `schemaVersion` or `revision` is missing;
- The unknown old `builtinProviders/builtinModels` does not enter the official Source;
- Rule Rule, Provider API/Access, Model Properties and Reasoning Mapping using the current formal Schema;
- The additional Built-in Business Integrity Rules set discussed in Todo 19 has been discontinued without adding to the client.

### 4.2 Bundled/LKG selection

- The first is the LKG, which is bundled with the LKG.
- The LKG is valid and updated;
- LKG revision used Bundled in older times;
- The old appVersion, error platform, is separated by cachepath; the unknown Schema, the Cache that damaged JSON or Domain Parser failure, is ignored;
- When bundled and LKG are invalid, clearly failure;
- After the app upgrade, no longer use the old version of LKG.

### 4.3 Remoterefresh

- The higher revision success resolution, the atom replaces `active.json` and releases only one change;
- The revision is the same as the content;
- Reject the same content as the revision;
- Lower revision, late to obsolete requests do not cover current configuration;
- HTTP, timeout, JSON, Envelope, Schema, Domain Parser and disk failure all keep the current Snapshot/Active Cache;
- The first time I saw the video was in the middle of the night.
- Multiple Host/Entry refresh at the same time, with only one end receiving a landing disk lease and request service;
- Lease owner can be taken over after a breakdown; Endpoint changes are not blocked by the old TTL;
- The failure of the limited incremental withdrawal, and the obvious refresh, still does not bypass the effective lease.

### 4.4 Environment and execution

- Local Host is a built-in revision of the same activity as its Core Worker read;
- Remote Host and Remote Worker use their own LKG for Remote Environment;
- Desktop attached remote does not use Desktop local Built-in;
- The following workspace worker requests `/client/configs`:
- The settings/selection view update is built-in update;
- Account Provider renews the restrictions according to the new Built-in;
- The Active Model has been created unchanged, and the Model later created with a new revision;
- Personal Provider/Model Config is not rewritten by Remoteupdate, continue as the final overlay.

### 4.5 Regression

- Coding Plan Commodities, plans, official version security validation, Off-Peak and Context Budget, the original client configuration is unchanged;
- Desktop Computer Use, Desktop Context Prompt and the Force Update request chain remain the same.
- The Session/Task data chain, which is desktop continuous and Web Remote replayable, is unaffected.
- Provider settings, model selection, Connectivity, Automation, Subagent, Repo Wiki and Off-Peak are still used by the target host facade.
- `pnpm typecheck`, `pnpm lint`, affected unit measurement and related Desktop/Remote E 2 E passed.

## 5. Finished definition

- `/client/configs.data.configs.pixcodeBuiltin` is the only remote built-in transmission field;
- The Provider and Model Rules are atomic release, atomic validation, atomic application;
- Bundled with Active Cache in accordance with compatibility and revision correct selection;
- `active.json` is simultaneously responsible for the activity Source and LKG, write does not modify the warehouse or installation pack assets;
- Each Environment combines its own root, cache and release, and Core Worker is an independent request.
- Remote Workspace does not accept desktop local built-in push;
- Remote failure, obsolescence, damage and incompatible configuration will not damage the current Registry;
- configurationrefresh only affects the later created Model;
- Other Client Config consumers were not rebuilt by hand;
- Design, test, type check and Lint sync are completed using Conventional Commit submit.

## 6. Not exactly.

- Not to create a single instance of a global or cross-process Client Config;
- The client config request for `account providerCodingPlanSubscriptionProvider`, Desktop Main and Force Update is not unified;
- The `/client/configs` is not persistence complete, only the `pixcodeBuiltin` after persistenceverify;
- The remote, LKG, bundled, and the overlay are not modeled as three-layer Provider Overlay.
- Remote Provider Config is not allowed to mix with Bundled Model Rules;
- Do not restore the old `builtinProviders`, `builtinModels`, Catalog, Preset or specific model hardcode;
- Not modifying Account Access, Personal Config, credential, request authentication or end-of-service authorizationsemantics;
- No changes to the model selection, queue, restore, Continuous/Replayable or Session lifecycle.

## 7. Implementing the record

The 2026-08-25 has been completed as follows:

- `@pixcode/provider-node` adds a strict two-tiered Release Schema, bundled/Active candidate selection, Atom Active Source, cross-process refresh control file and Remote Synchronizer;
- The official `config/provider/pixcode-builtin.json` has been moved to the two-layer Release of `revision=1`;
- Services Environment combines roots with current Endpoint, App Version, platform parameters and existing `ApiClient` backgrounds; local/remote host inserts Active path to Worker; `/api/v1/client/configs`
- Standalone Server Repeat Services owner; independent Prompt CLI/TUI is responsible for its own Active/LKG and back-end refresh, and Host does not repeat refresh when explicitly injecting path;
- Settings Clear refresh will trigger the Built-in Remote, Account Source and Registry's existing refresh chains;
- No modification of other Client Config consumers, no additional validation of the integrity of the Releaseer business.

Core automation includes rigorous analytics, candidate selection, same revision, conflict, remote new old revision, atomic update, cross-process lease, endpoint change, dispose, late to response, services combination root, remote host owner, worker active path and CLI/SEA entry point.
