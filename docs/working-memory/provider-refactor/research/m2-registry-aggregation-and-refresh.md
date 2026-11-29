# M 2: Registry polymer and refresh links

> State: History current status research; conclusions have been reached in the target design and implementation of M 2
>
> The date of the event is 2026-08-13
>
> Use: save M 2 Implementation, boundary and pending issues at the start; current and current versions of the remain in the context

> Current M 2 state see [`../steps/02-provider-config-and-registry.md`](../steps/02-provider-config-and-registry.md), for the remainder of the old link see [`../steps/02-provider-config-and-registry-cleanup.md`](../steps/02-provider-config-and-registry-cleanup.md). The nomination, outcome and aggregation of candidates in this article are used only to explain the research process.

M 2 is about how the Model actually arose from the current Provider. Registry is a combination of three things: how to query multiple Provider Source, whether to save the result of a merger, and how to get the changes to the consumer. This article will break them down.

## The results of the study are:

The target design has drawn the following conclusions:

```text
Config / Account Sources
          |
          | change
          v
Registry The construction is unchangeable View with lightweight index
          |
          +-- query returns current View
          `-- Events to inform consumers read again
```

Each process has its own Registry instance; Host and Worker share implementation, not shared memory objects. The event expression of the old View is invalid, and the complete data continuum is provided by the query interface. The corresponding design is [`../design/registry/runtime.md`](../design/registry/runtime.md).

The M 2 implementation is still pending, as is the combination of Active Failure Source, File Watcher and Freshness Check, the policy for individual Source refresh failure, and the current Host → Worker full Snapshot exit.

`Builtin Provider Source` and `Temporary Provider` in this article are the code names for the investigation at the time. Current designs use Official Config + AccountProviderAccess and execution-scoped Provider to describe its target boundaries respectively.

## The border has been confirmed

In the same environment, the processes that require Provider capability each hold Registry instances. Host, Core Worker, Prompt CLI and TUI implement the same Registry set but do not share internal objects in the process.

```text
The same Environment of Provider Facts
               |
       +-------+--------+
       |                |
       v                v
 Host Registry     Worker Registry
       |                |
       v                v
 See the selection model       The analysis Selectioncreate Model

Prompt CLI / TUI
└─ The same set directly used in its own process Registry The implementation
```

Host is responsible for model viewing and selection. Submission carries `ModelSelection`, Core Worker creates real-life models based on their own Environment Provider Facts. The full Registry Snapshot is a current migration period link that the target state no longer relies on.

Provider Config is just one source for Provider Facts. Builtin Provider, Temporary Provider and Remote Environment have their own state and lifecycle, and cannot push back the implementation of the entire Registry from the refresh mode of local configuration.

This phase does not address the issue of whether the Model contains caches for HTTP Clients, connection pools, Provider SDK objects, etc. M 2 first defines the boundaries of source, aggregation, query and refresh.

## Query and notification are two questions

Registry can be accessed directly when a query is made.

```text
registry.listModels()
        |
        +--> Local Provider Source
        +--> Builtin Provider Source
        +--> Other Source
        |
        v
     mergeresult
```

This implementation does not necessarily require saving a complete assembly copy, but it may still require changes to be notified. This is because customers in the Host, such as model selection, model availability access, need to know that data is outdated while they are open. Otherwise, it can only be retrieved at each interaction, or refresh by each page.

The most accurate responsibilities are therefore:

```text
query interface
└─ Current when returning calls Provider / Model View

Changing events
└─ Tell long-term consumers: Old views are out of date, please read again
```

The first step is to show the internal events of the process, not to broadcast the entire Registry to other processes, nor to sync the entire Registry with each other.

## The method of polishing compared in the study

### When query is aggregated

Registry does not save the result of the merger, every query accesses the Source and merges. Its object relationship is the simplest, but each query must repeat conflict selection, sequencing, and Descriptor calculations; if multiple Source changes later in the query, the same query may see inconsistent time points.

### The view of the materialization of aggregates

Registry save is an unchanging current view. Source is a new view, which is repeatedly replaced by an old view.

```text
Source A contribution ----\
                           +--> Registry View v2
Source B contribution ----/            |
                                       v
                            list / lookup / descriptor
```

The query is cheap and consistent in view, but the Registry needs to handle refresh, concurrency and failures. A template does not have to be a deep copy of all Provider, Model or Running resources; it can only save Source's unchanging contributions and a lightweight queryindex.

### Share source state weighted index

The current version of the registry maintains the current contributions of each Source, while the aggregate layer maintains only the lightweight index required for search, grouping, sorting and conflict selection. Source is responsible for obtaining and refreshing the facts, and the Registry does not take over the internal state of Source.

```text
Local Source   -> Local contribution ----\
                                         +--> lookup / grouped descriptors
Builtin Source -> Builtin contribution --/
```

This comparison has led to the design of the current index index + view index index. Source still has its own access and refresh mechanism; Registry Logistics is a static view of queries, without taking over the Source network, file or account state.

## How did the code work before migration?

This record is an old implementation of the M 2, and it is preserved to illustrate the reasons for migration. The old Desktop Host used to have a set of caches snapshots that failed and notified the implementation of the caches:

```text
Provider Store / Family Settings / Runtime Headers / Plan state
                              |
                              v
                 ModelProviderService
                 ├─ cache Registry Snapshot
                 ├─ save/delete Wait, the cache is down.
                 └─ Rebuilt Snapshot The following is the full event.
```

The code was previously located at `packages/services/src/model-provider/modelProviderService.ts`. `getProviderRegistrySnapshot()` cache `PixCodeProviderRegistrySnapshot`; save or delete Provider, Plan state and runtime Header changes, `emitProviderRegistryChanged()` disables the cache, reads and carries the full Snapshot in the event.

The following links link to Host to Core Worker before migration:

```text
ModelProviderService.onDidChangeProviderRegistry
                    |
                    v
PixCodeAgentService
├─ For each active workspace Line up
├─ Use revision / generatedAt Re- and anti-aging snapshot coverage
└─ workspace/updateProviderRegistry
                    |
                    v
Core Worker Workspace Catalog
├─ Cleaned and Rebuilt Provider Map
├─ updateexisting Session The project
└─ release workspace state / session settings Changes
```

`packages/services/src/pixcode-agent/pixcodeAgentService.ts` used to subscribe to Host side events and push snapshots; `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts` used snapshots in Worker. This is a cross-process full snapshot replication chain that has withdrawn from the local production path in this round of M 2 migration; the desktop-attached remote's compatible exit link alternate record cannot be pushed around restorelocal.

Before migration, Renderer was not a unified subscription to a Registry View:

- `useModelProviders` maintains another module-level Provider Config snapshot, with `getAllCached()`, `getAll()`, optimised save and explicit refreshupdatesettings pages and chats.
- Draft modelavability is restricted to subscription `onDidChangeProviderRegistry`, with event snapshots taken directly upon arrival; actively read snapshots when first uploaded.
- Repo Wiki subscribed to the same event, but the event was only used as a default signal and was subsequently renamed `getAllCached()`.
- The subscription at the root of the app is mainly used to mark remote workspaces as a file that needs to be re-synced to the Provider Registry file.

So the old system has a Provider Config UI Snapshot, a Host Registry Snapshot, a Worker Workspace Catalog, and a variety of refresh modes. The problem is not the notification mechanism itself; the real problem is that the source, semantics and cross-process responsibilities of these views are not intertwined. The current version has deleted the old `IModelProviderService.onDidChangeProviderRegistry`, retaining the new Registry Service's own View change notification, and the old Service's default cache for compatible connectivity testing.

## Notice semantics that has entered target design

For consumers who survive the same process for a long time, the first pull + change notification + pull-back is clearer:

```text
Consumer start-up
    |
    +--> registry.list...() Get a current view
    |
    `--> subscription registry.onDidChange
                       |
                       v
                 Received a notice of default
                       |
                       `--> Re-readcurrent view
```

The event can only carry revision, cause or effect, and the full data is provided by the query interface. This way, notification and data read will not form two sources of authority. Whether a more detailed graph event is needed, wait for settings pages, model selection tools and read usage on the execution side to be sorted and then decide.

Core Worker also needs to ensure that the Registry they use reflects the latest Provider Facts when creating a new Model. This requirement is not the same as a user interface subscription: a specific Source can actively refresh, listen to external changes, or check for freshness before a query. The Registry caller should not know the details of the file watcher, mtime or a Plan request.

## M 2 is still a problem to be solved

1. Local Provider Source is a unified way to handle Service write, external file modification and concurrencyrefresh.
2. The result of a single Source refresh failure is either to retain a previous Success View or to release the result after removing the source of the failure.
3. Registry Failure event whether to carry revision, cause or effect; Full View does not include event.
4. Current Host pushes the full Snapshot link to Worker in the order in which it exits, while maintaining internal CLI/TUI capability.

The caching method of Model objects in the Registry and the ownership of the resources run by the Provider are not subject to the decision of this study, see [`../design/registry/model-creation.md`](../design/registry/model-creation.md).
