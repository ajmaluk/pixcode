# 11 Provider Runtime combined border cleanup

> State: Draft
>
> The date of the event is 2026-08-25
>
> The following is the list of the most popular websites in the world: [`../provider-implementation-architecture-conformance-review.md`](../provider-implementation-architecture-conformance-review.md)
>
> The following is a list of the most commonly used names in the country of the country of origin: [`../design/registry/runtime.md`](../design/registry/runtime.md) [`../design/environment/environment.md`](../design/environment/environment.md) [`../design/registry/configuration.md`](../design/registry/configuration.md)
>
> The following is the list of the most commonly used names for the name of the country: [`06`](./todo-06-config-storage-envelope-repository-privatization.md) [`08`](./todo-08-legacy-model-catalog-retirement.md) [`10`](./todo-10-pixcode-builtin-provider-config-naming-cutover.md)

## 0. The draft boundaries

This article only saves the combined border review result for the Provider new implementation of 2026-08-25. Current discussion is not complete, the target structure, public API, naming and deleting scope** has not been decided**. Before the state changed the bill to the executive order:

- The production code shall not be modified accordingly;
- The candidate structure should not be written as an official design;
- Do not delete the existing Runtime Mantra or change the process lifecycle;
- The example name in this article shall not be used as a stable contract.

The work is a foregone conclusion. Restore The discussion should begin with the pending question of Section 8, rather than the direct execution of the candidate direction of Section 6.

## 1. The issue of censorship

This round does not review the M 4, nor does it continue to clean up the old model abstract. It only answers one new implementation question: current Config, Registry, Settings Facade and the installation of the execution process, whether the abstract boundaries have not been fully implemented to form multilayered repetitive Runtime outfits, obscure resource ownership and distorted bridge codes.

The main subjects are:

1. `NodeProviderConfigRuntime`;
2. `NodeProviderRegistryRuntime`;
3. Services `ProviderConfigRuntime`;
4. Services `ProviderRuntime`;
5. The real combination of the two sets of processes that host and agent run.

## 2. The status has been confirmed by code

### 2.1 Four-level Runtime Linen

| current object                   | Content actually owned or assembled                                                                     | Current call status                                                                       | Examining the Facts                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NodeProviderConfigRuntime`      | PixCode Built-in file Source,Personal Repository, `ProviderConfigService`,watcher/dispose               | used in its upper two layers; `createNodeProviderConfigRuntime()` without production call | The main source is the Node IO resource set; `start()` only calls `configService.read()`, with no independent running state.                                                           |
| `NodeProviderRegistryRuntime`    | The following configuration runtime, `ProviderRegistryService`, account source options                  | Production by Agent's process root use; factory no production calls                       | It also packs a layer of Registry lifecycle and integrates a second Empty Account fallback.                                                                                            |
| Services `ProviderConfigRuntime` | Node Config Runtime, Personal Paths, Legacy Personal importer                                           | Root use of host product mix                                                              | file comment has specified that it is a plug-in compatible assembly layer; legacy read boundaries may be left with only path resolution after the actual retirement of long-term tasks |
| Services `ProviderRuntime`       | Config, Registry, Settings/Selection Facade, RPC service adapter, ready promise, Account Source dispose | Host product combination root use; General Factory mainly used by Test                    | Host behavior is a real need, but the name and public surface describe the exclusive installation of the Host as the general Runtime.                                                  |

These objects are not all error codes. Node file Source, Personal Repository, Registry, Facade, Account Source and watcher all have real responsibilities. The problem is that they are packaged in multiple Runtime packages, resulting in `start`, `dispose`, empty Source and repeatedly expressed ownership at different levels.

### 2.2 Is a combination of two real processes

The current system is not just a set of Provider Runtimes, but has two different processes that install entry points:

```text
                         The same as the static Config The facts
                                   |
                   +---------------+---------------+
                   |                               |
                   v                               v
            Host Roots of the process combination                 Agent Roots of the process combination
                   |                               |
       Account Service / Source          Account Snapshot / Source
                   |                               |
                   v                               v
          Host-local Registry              Worker-local Registry
          |              |                         |
          v              v                         v
   Provider Settings  Model Selection          ModelFactory / Core
       RPC Facade       RPC Facade                Model execution
```

Registry within the respective maintenance process is both designed and not a repeat that needs to be eliminated:

- Host Registry service Provider settings, Personal write previews and user model candidates;
- The Agent Registry service `ModelFactory` and model execution;
- Both sides read the same static Config facts but have their own memory index and lifecycle;
- The host does not send a variable Registry snapshot to the Agent sync standard Model Selection and Account Config snapshot/revision.

### Specific responsibilities of the 2.3 Host combination root

Host current is installed in `packages/services/src/node.ts` in the following order:

```text
createProviderConfigRuntime
        |
        v
createAccountProviderConfigSource(configService, settings, account services)
        |
        v
createProviderRuntimeFromConfigRuntime
        |
        +--> ProviderRegistryService
        +--> ProviderSettingsFacade / RPC service
        +--> ModelSelectionFacade / RPC service
        `--> Account refresh/dispose ownership
```

The real characteristic of the book is:

- The Windows-scoped Local Host/Service Collection is a long-term subscription.
- Config Service must be created first, as the Account Source itself relies on the same Config;
- Settings can be modified to Personal Config and read Author Effective Preview;
- RPC channels may be pre-sync registered, so multiple first-time calls will need to share the same Registry ready promise;
- Connectivity test is performed by Agent, but the settings and selection authority view is still hosted;
- The following steps are recommended for the use of the desktop continuous, mobile replayable, remote workspace or taskqueuesemantics.

### 2.4 Agent specific roles of the process combination roots

The following is a list of the current agents in the `startProcessProviderRegistryRuntime()` service protocol worker, prompt CLI and TUI:

```text
resolveNodeProviderRuntimePaths
        |
        +--> NodeProviderRegistryRuntime
        |      |- Config Runtime
        |      `- Process-local Registry
        |
        +--> MutableAccountProviderConfigSource
        +--> Model Selection Config Repository
        +--> Standalone credential subscriptionJust Prompt/TUI)
        `--> request-auth/runtime-header portThe entry point required
```

The real characteristic of the book is:

- Protocol Worker receives a snapshot of Account Config from the Host protocol;
- Standalone Prompt/TUI is derived from the local Credential Store Account Config, and monitors credential changes.
- The Worker only needs to read Config/Registry, and does not provide the Provider Settings write.
- Registry must be completed before explicitly launching with App/ModelFactory, without the lazy ready barrier of Host RPC;
- Prompt has a lifecycle by command; TUI shares process resources between `/new`, resume, fork; Protocol Worker survives the process.

### 2.5 Has been discovered to have specific lifecycle problems

`startProcessProviderRegistryRuntime()` returns two layers of releaseable objects:

```text
outer result.dispose()
|- cancel Credential Store subscription
|- dispose Model Selection Repository
`- runtime.dispose()
   |- dispose Registry
   `- dispose Config watchers/repositories

outer result.runtime.dispose()
`- Only the innermost layer Registry/Config cleanup
```

The Prompt and TUI call the outer layer `dispose()`; the Protocol entry point current calls `providerRegistryRuntime?.runtime.dispose()`. The protocol cleaning will therefore bypass the Model Selection Repository that is owned by the outside world. If any Standalone entry point with a Credential subscription calls the internal layer dispose, it will also leak the subscription. This is a specific bug candidate exposed by the nested owner, not just a name preference.

The functional flaw does not wait for the architectural ruling of this article, which is released separately by [`Todo 11A`](./todo-11a-provider-runtime-disposal-functional-fix.md) Restore Semantics; this articlecontinue only discusses the boundaries of the combination, without the need to re-implement the candidate reconstruction with the repair hand.

## 3. Current reasonable boundaries

In any final decision, the following facts should not be mistakenly removed:

1. Host and Agent each have an internal registry of the process;
2. The watcher, lock, and write and dispose of the atoms of Node file Source, Personal Repository, is the true IO responsibility;
3. Account Source and static Config Source are different sources of facts;
4. Provider Settings mutation target and RPC facade adapter are real ports and should not allow the Renderer to directly operate the Repository;
5. Workers rely on Registry read only, host settings rely on Personal mutation; neither side requires the same open capability;
6. Account Snapshot, Model Selection and Request Auth continue to run the existing standard boundaries;
7. It is not possible to create a full-fledged runtime that contains a large number of optional parameters and is compatible with Host/Worker/Prompt/TUI.

## 4. Node Config Resource boundary candidate

The previous round of discussion suggested that `NodeProviderConfigRuntime` was essentially closer to a set of shared Node Config resources than to a new area of Runtime. This is a** candidate understanding, not a decided naming or API\*\***.

### 4.1 Candidate contains content

- Node PixCode Built-in only reads files Source: strictly analyze, content revision, watch/change event, dispose;
- Node Personal Repository: read/update, file lock, atomic private writing, revision, watch to load, discard;
- `ProviderConfigService`: Combine PixCode Built-in with Personal in two layers, providing layered read and Personal mutation;
- The only symmetry of the above resources is dispose;
- Repository Private schema/migration; Legacy importer is only temporarily available for the compatible duration.

### 4.2 Candidate does not contain content

- Account Provider Source;
- Effective Provider Registry;
- Provider Settings/Model Selection Facade;
- Account credentials, Request Auth or runtime headers;
- Model Selection Config Repository;
- `ModelFactory`, Active Model, Adapter;
- RPC service;
- Host/CLI lacks path decision making and packaging logics.

If this layer is retained, its minimum output can be only:

```ts
{
  configService,
  dispose,
}
```

Whether the class, factory, public export is required or even whether the word `Runtime` is still used is all to be decided.

## 5. Candidate differences of two combined roots

The following table explains why two entry points cannot be hard-closed into a one-to-one runtime; it is not the same as the final API design.

| Dimension               | Host combined root                                                     | Agent to execute the process combination root                                |
| ----------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Major consumers         | Provider Settings, Model Selection RPC                                 | ModelFactory, Core, Adapter                                                  |
| Config capability       | read + Personal mutation                                               | Read only to execute consumers                                               |
| Account source          | Settings/OAuth/Entitlement driven account service                      | Protocol snapshot or Standalone Credential Store                             |
| Starting time           | RPC is available for registration and first access share ready barrier | Create App for the first time `await` Registry start                         |
| Model Selection         | Provide candidate view and user validation                             | read configured default, for execution of create Model                       |
| settingscapability      | Yes, I did.                                                            | No, not at all.                                                              |
| Credential subscription | Host account services management                                       | Standalone Prompt/TUI is available; Protocol Worker has no local derivatives |
| lifecycle               | Follow the Local Host / Service Collection                             | Prompt, single command, TUI, long process, protocol worker process           |
| External results        | Services/RPC registered subject                                        | Registry, Selection repo, auth port required by entry point                  |
| Principles of release   | Host External Owner releases all create resources at once              | Process root, the outermost layer of the owner, releases all the resources   |

## 6. Candidate closing direction ((not decided))

Candidate B is the cleaner direction for the previous round of review: retaining shared Node Config resources, and the host and agent directly installing the remaining capabilities in their respective real-combination roots.

```text
                   Node Config resources
                   |- Built-in Source
                   |- Personal Repository
                   |- ProviderConfigService
                   `- dispose
                            |
                +-----------+-----------+
                |                       |
                v                       v
       Host composition root   Execution process root
       |- Account Source       |- Account Source
       |- Registry             |- Registry
       |- Settings Facade      |- Selection Repository
       |- Selection Facade     |- optional auth resources
       `- one dispose          `- one dispose
```

The following cleansing measures may be implemented, but are not currently in place:

- delete Services `ProviderConfigRuntime`, which is explicitly determined by the Host Personal path and temporary importer;
- delete `NodeProviderRegistryRuntime`, directly installed by the Registry from the Agent process root;
- Shortening Services `ProviderRuntime` to the exclusive Host portfolio owner, rather than the general Runtime framework;
- Account Source becomes explicitly dependent on the root of the combination, not the inner layer of the filecreate Empty fallback;
- Equalize the root return value of each combination, allowing only the outermost owner to expose `dispose()`;
- delete factory without production calls and wide entry points that exist only for test;
- Worker only reads Config for interface consumption via `ProviderSource<ProviderConfigSnapshot>`, even if the same object has a Personal mutation.

Example names such as `createNodeProviderConfigResources`, `createHostProviderServices`, `startProcessProviderEnvironment` are only for discussion, not naming decisions.

## 7. Alternative options

### Plan A: Keep the current four layers and fix lifecycle bugs only

- The benefits: minimal change, minimum risk;
- The disadvantages: repeated Runtime, empty fallback, blurred owner and wide public API continue existence;
- Applicable premise: The team believes that the benefits of these covers are greater than the long-term cost of understanding.

### Schedule B: Shared Node Config resources + two explicit combination roots

- Advantages: boundaries aligned with real process responsibilities; single dispose owner; reduced non-behaviour wrapper;
- The disadvantages: you need a syncmigration host, protocol, prompt, TUI and test helper;
- Risk: If the cleanup mistakes the removal of the two-sided Registry or the inclusion of the Host write capability in the Worker, it will deviate from the existing design.

### Plan C: Create a unified Provider Runtime

- The advantage: the least surface entry point;
- Disadvantages: requires a large amount of optional dependency and mode switching to mask the different bootings of the Host/Worker, write capability and account sources;
- Current review tendencies: Not recommended, but left to the formal decision, not declared in the draft.

## 8. Judgment to be rendered on a case by case basis

Restore Confirm items needed when discussing:

1. is to deny that the pinnable node configuration is an IO resource set, not the boundary of the domain runtime pinnacle;
2. The resource set uses class,factory or only a private helper for the combination root, whether it is publicly exported;
3. Whether to delete `NodeProviderRegistryRuntime` and allow Agent process root to install Registry directly;
4. the legacy personal importer's compatibilitybleread is deleted after the actual withdrawal of Services `ProviderConfigRuntime`;
5. Services `ProviderRuntime` is either reserved and explicitly changed to Host exclusive or fully embedded into the Host composition root;
6. Whether Account Source must be explicitly provided by each combination root; whether no accountentry point explicitly create empty Source;
7. Whether the uniform rule that only the outermost owner exposes the dispose of the nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested nested
8. The host ready barrier and the worker eager start are kept separately and are no longer abstracted into the same set of start states.
9. The Todo 11 and the completed Todo 06 / 08 / 10 are still in existence and can be independently implemented;
10. The final name, public exports and collective responsibility are expressed.

The following issues cannot be entered in the file pending execution until they are confirmed.

## The first is the "Impact Brief" (Draft) 9

### The impact of 9.1

| Grade          | Relationships                               | Why?                                                                                        |
| -------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| must-inspect   | `provider-node` Config/Registry runtime     | Candidate deleted or narrowed direct object                                                 |
| must-inspect   | Services Host composition                   | Account Source, Settings/Selection Facade, ready/dispose owner                              |
| must-inspect   | Bootstrap process runtime                   | The protocol/Prompt/TUI Registry, Selection repo, and credential subscription               |
| must-inspect   | Protocol shutdown                           | Bug candidate that has already been bypassed by external disposal                           |
| should-inspect | Provider Node/Services/Bootstrap tests      | Currenttest is heavily dependent on the width of the runtime factory.                       |
| invariant-only | Provider Domain Resolver/Registry semantics | No changes to the Overlay, Integrity or Candidate rule                                      |
| invariant-only | UI and cross-state                          | Do not change settings interaction, selectionstate, continuous/replayable, remote workspace |

This round does not have the codegraph querycapability to call. The current evidence comes from target source readings, precise `rg` call point scans and export reference checks; reliance on maps and affected testdiscovery are still required before being officially implemented.

### 9.2 State owner

| State/ Resources                              | current owner                                | The target of the candidate                                                   |
| --------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------- |
| Built-in Source / Personal Repository watcher | Node Config Runtime                          | Node Config Resource Owner                                                    |
| Personal Config mutation                      | ProviderConfigService                        | It's not changing.                                                            |
| Host Account Source                           | Host Services composition                    | Unchanged but explicitly handed over to the host owner                        |
| Agent Account Source                          | Process runtime                              | Unchanged, but explicitly handed over to Process Owner                        |
| Host Registry ready promise                   | Services `ProviderRuntime`                   | Continue by Host exclusive owner management                                   |
| Agent Registry startup                        | `NodeProviderRegistryRuntime` + process root | Candidates by process root                                                    |
| Model Selection Repository                    | process root outer result                    | Continue by process root management                                           |
| Credential subscription                       | process root outer result                    | Continue by process root management                                           |
| All the resources released                    | The first is the `dispose()`.                | The candidate is changed to the unique outer dispose of each combination root |

### 9.3 Must remain invariant

1. The host/agent registry is still in existence and does not share the variable registry with each other.
2. Host Settings only writes Personal Config, while Effective Preview is still calculated by the server authority.
3. The agent model is still executed through Registry -> ModelFactory -> Model;
4. Account Config snapshot/revision and Model Selection protocol are unchanged;
5. Config watcher update, revision, file lock, atom write and importer both behavior is lost due to unchanged packaging;
6. When the start failure and the partial createfailure occur, all the created resources are released as owner symmetries.
7. dispose of idempotency and cannot bypass the outer owner through nested objects;
8. Do not change the desktop continuous, mobile replayable, remote workspace, queue or restorestate;
9. No second set of Config, Registry, Account or Model facts is introduced;
10. The company does not change Account, Access, Request Auth or model product semantics using a combination of cleanup.

## 10. Candidate acceptance case ((not accepted)

The following Case IDs are reserved for next discussion only; they do not constitute test commitments before Todo enters the execution window.

| Case ID | Setup                                            | Action                                        | Candidate assert                                                                                             |
| ------- | ------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| PRC-01  | Host needs both Settings and Selection           | concurrency calls for the first time two RPCs | Just launch Registry once and share ready results                                                            |
| PRC-02  | Host Config and Account Source are installed     | save Personal Config                          | Authorized Effective Preview/Registry update, Account Source is still using the same Config Service          |
| PRC-03  | Protocol Worker has received an account snapshot | Create App and execute the model              | Worker-local Registry is not dependent on Host Registry objects when the app is started before it is started |
| PRC-04  | Standalone TUI is launched                       | `/new`, resume, fork                          | Create resources without repeating the same process Registry/watchers                                        |
| PRC-05  | Prompt/Protocol/TUI withdrawing separately       | Calling out each other                        | Registry, Config watcher, Selection repo, Credential subscription all closed                                 |
| PRC-06  | Starting Failure at Every Step                   | Watching the Cleanup                          | All resources created have been released, and the original error is not covered by the cleanuperror          |
| PRC-07  | Config or Account Source update                  | Refresh Host and Agent                        | The local registry on both sides finally reads the same fact, without passing the registry snapshot.         |
| PRC-08  | Desktop/mobile/remote representing path          | Settings, selection, execution                | UI state, queue, replayable and workspace identity semantics are the same.                                   |

## 11. Not a target

- The following information is provided by the following: 4
- The following is a list of the most common types of data processing software:
- The user does not change the Provider/Model Overlay, member ownership, enabled, visibility or conflict semantics;
- Do not change Account Connection, Access ID, credential analysis or service end authentication;
- Do not reconfigure the Provider Settings UI, Model Selector or cross-process protocol;
- The following is a list of the most common types of web hosting services:
- The new media is not creating new media.
- It is not used for Telemetry, Queue, Recovery or Remote Provisioning.

## 12. The entry ban from the draft to the execution

The state can only be converted to a pending execution string if the following conditions are met:

1. Section 8 completes the arbitration by man-made decision;
2. The final conclusion of the written formal design and feature graph;
3. The real calling surface is based on charts, `rg` and TypeScript export checkrefresh;
4. Ensure that objects are retained/deleted, ultimately named, bundled public API and the only dispose owner;
5. Transform the 10 section into an accepted test plan and write the failuretest first;
6. Specify the boot failure of Host, Protocol, Prompt, TUI and release the regression range;
7. confirm will not change the boundaries between desktop continuous, mobile replayable and remote workspace state.
