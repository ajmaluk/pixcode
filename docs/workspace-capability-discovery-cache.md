# Workspace External Capability Discovery Cache

> Status: 2026-10-26 implemented plugin seed/discovery async main chains; process preparation owners and startup prewarming implemented; plugin parsing-material caches implemented. The complete capability cache below remains design drafts; candidate tests are not counted as covered. Scope: within the same Agent process, reuse of external-configuration discovery, reading, and parsing results by new/cold-restored sessions. Change layers: option-source, persistence (in-memory caches only), recovery. Runtime execution states and message-delivery protocols retain original ownership.

## Implementation Boundaries This Time (2026-10-26)

This time implements plugin paths first in three independent commits. The complete L1/L2, watcher, and LRU frameworks below remain later designs, not dependencies this time.

1. **Asynchronization**: seed file reads/writes, cross-process lock waits, Windows file retries, plugin discovery, and all callers become async. Retain discovery order, diagnostics, complete Catalogs publishing first, all plugins sharing lock deadlines, per-plugin failure results, old-cache degradation, and CUA forbidding old-cache fallback. Locks release only after actions settle. Generated commands write only on content changes.
2. **Prewarming and lifecycle**: after existing Agent processes start and workspace configuration is ready, prepare plugins in the background; create no sessions for prewarming and cross no execution readiness. Preparation states are created and injected by process entries, serialized by normalized storageRoot; sources read after enqueue and validate before leaving, rebuilding at most three times on source changes. Failures retryable; nothing publishes after close. Different processes have separate owners without cross-local/remote identity sharing.
3. **Material reuse**: cache only plugins' raw parsing materials, asynchronously validating sources each time and rereading bodies only on changes. Each time still project new results by current configuration; share no mutable PluginLoadOutcome and cache no enabled, suppression, credentials, trust, or MCP connections. Consecutive new Runtimes can also reuse; single-flight is not proof of consecutive hits.

```mermaid
sequenceDiagram
    participant P as Agent Process Owner
    participant F as Plugin Files
    participant S as New or Cold-Restored Runtime
    P->>F: Start background preparation (async)
    S->>P: Obtain current configuration's plugin materials
    P->>F: Validate changes; rebuild when missing or changed
    F-->>P: Complete materials and this run's failure results
    P-->>S: Independently project and freeze
    Note over S: Running Runtimes retain original snapshots
```

Acceptance separately records event-loop responsiveness, plugin-dependency waits, existing transports' request-scheduling limits, and consecutive calls' read/parse counts. Controlled Promises decide concurrency order; real temp directories validate locks and file operations; fixed sleeps never infer task completion. First loads and continuous external rewrites promise no zero waits; development file-metadata validation is not arbitrary content-change detection.

The second commit's preparation states are created by protocol-process entries, background-prewarmed with original active-workspace Agent starts, and lent to Apps and query entries. They retain only successfully prepared source descriptions and target metadata; each time still checks source, Catalog, marker, manifest, required entries, and host command identities. Partial failures are not successes; when any plugin continuously degrades, later queries still retry whole preparation flows, conservatively retaining self-healing. Installation or configuration writes invalidate preparation descriptions; closing revokes in-flight results releasing states. Source changes or invalidation interleaving preparation still rebuild at most three times within storageRoot admission, then return `PIXCODE_PLUGIN_SOURCES_CHANGED`; no sleep waits for stability.

On preparation hits, use first target metadata as pre-return recheck baselines, skipping intermediate duplicate reads. After judging hits, do not replace baselines with newly read target states, or external rewrites may be recorded as successes; source and target final rechecks still execute within admission. `createSession` and `workspace/readPresentation` await complete plugin results within startup budgets below; Windows file-occupation retries and lock waits yield event loops, ordinary protocol requests' existing serial order unchanged, and heartbeat runnability does not imply all requests can concur.

The third commit holds in-process parsing materials and directory entries in existing `NodePluginAdapter`, lending via `PluginPort` to callers. Each query checks canonical paths, dev/ino, sizes, mtime, ctime, and mode; directory changes re-enumerate, body changes reread and reparse. Manifests, MCP/Hook JSON, component Markdown, and generated-command sources reuse raw materials; configuration projections, interpolation, and diagnostics rebuild each time returning defensive copies. Filesystem seed version-update rules see the next section; SEA sources retain embedded resource lists and SHA validation.

Materials isolate by workspace identity, path, remote attachment, storageRoot, and content type; single owners retain at most 512 items, roughly 4 MiB source materials, reading normally beyond limits. No LRU, watcher, or TTL. Remote attachments unknown at startup do not reuse prewarmed parsing results across scopes; those scopes' first queries may cold-read, then consecutive Runtimes reuse. Independent CLI without injected process owners creates and releases adapters per query. Concurrent identical materials share one read; consumer cancellation terminates no other consumers, owner close forbidding late publication. Stable consecutive queries prove reuse by disk-read and parse counts, rebuilding at most three times on invalidation/source changes.

### Discovery Query-Internal Deduplication and Bounded Concurrency (2026-10-29)

Within the same query, Skill scans with identical roots and symlink policies share one result, including concurrent requests. Empty-directory diagnostics, skill counts, and component details consume the same raw file lists, separately retaining existing path deduplication and display-name deduplication rules; next queries rescan and check metadata. Plugin scans still forbid following symlinks; user skill roots' original policies unchanged.

When material readers confirm files nonexistent, directly return corresponding ENOENT/ENOTDIR errors without another inevitably failing body read. Missing paths are also this query's dependencies, rechecked before return; later file creation causes rebuilds or next-query discovery. Permission and parse errors cannot cache as missing.

Component Markdown reads concurrently at most four per batch, results consumed in original path order retaining component order, same-name priority, and diagnostic semantics. Physical material reads are limited by existing PluginMaterialCache owners to at most four ways covering same owners' concurrent queries; waiting old revisions or cancelled owners must not start new IO. Original metadata-recheck batch sizes do not expand; invalidation/cancellation/read anomalies must release read slots.

This time does not delay building session plugin reference catalogs, introduce persistent indexes, or skip editable discovery-material checks by plugin version.

### Filesystem Seeds Update by Version (2026-10-29)

Filesystem-source official plugins use `OfficialPluginDefinition.version` as resource versions. Publishing plugin content or runtime-dependency changes must synchronously raise plugin package, manifest, official definition, and applicable packaging-list versions; no longer detect same-version content changes via startup full-file SHA. Development directories use the same rule: same-version source-body edits trigger no reseeding, requiring version raises or corresponding cache removal then rebuilds; explicitly invalidating process preparation states only rechecks this rule set.

Source preparation only locates plugin roots and checks manifests and required entries, enumerating no whole directories, reading no bodies for digests, retaining no source-digest caches. Target markers' `pluginVersion` identical with manifests/required entries usable reuses targets; compatible with old markers' hash fields, filesystem sources no longer compare them. Versions differing, markers missing, or targets unusable still recheck within original seed locks, then enumerate source files reading each once, copy, set permissions, then check candidate directories' manifests and required entries, writing hashless markers after success. Source-file reads and enumeration remain cancellable; directory replacement/rollback does not interrupt for caller timeouts.

Build identities are version-rule exceptions: plugin products inject per-build differing values at build time while source version numbers stay unchanged (node-repl-host's `dist/mcp/server.js` embeds CUA Helper build ids, differing per CI pipeline). Such plugins declare `buildIdentityPath` in definitions, build scripts writing small files (node-repl-host `dist/build-identity.json`). Source preparation reads only those files, markers recording contents as `buildIdentity`; differing contents or old markers lacking fields treat as version differences rebuilding. Missing files compare as "no build identity" without blocking seeds. Undeclared plugins retain pure version rules. CUA wrappers' (computer-use) source changes are owned by development-time producer-version raises.

Host command changes still refresh runtime manifests by original rules; Catalogs, per-plugin failure degradation, CUA forbidding old-version fallback, and process-level three-second budgets retain original contracts. This time deletes no seed write locks nor introduces installation records, persistent discovery caches, or new resource lists. SEA continues comparing hashes by embedded lists and verifying copied bytes.

```mermaid
flowchart LR
    A[Locate sources and check required entries] --> B[Compare marker versions and target usability in locks]
    B -->|Same version and usable| C[Reuse caches and check host startup information]
    B -->|Version differs or caches missing| D[Enumerate and copy files]
    D --> E[Write version markers and commit directories]
    C --> F[discovery]
    E --> F
```

Regression requirements: new owners reusing same-version caches have zero source-body reads and recursive enumerations; same-version source edits and old hash markers trigger no rewrites; version changes, build-identity changes, or target misses rebuild; existing failure recovery, cancellation, and SEA validation remain effective.

This time covers plugin discovery and seed only. Runtime later Skill body loading, plugin Agent template loading, and user-configuration discovery remain original modules; complete capability caches remain drafts below; cannot claim whole Runtime creation has no disk IO or sync calls. First loads, continuous changes, and over-budget materials still wait. Discovery materials' metadata validation cannot detect all metadata-retaining external rewrites; explicit invalidation forces rereading those materials; seeds still follow version rules.

## 1. Goals and Current State

### Plugin Startup Timeout Degradation (2026-10-28)

From 2026-10-30 protocol processes disable it. User confirmed: protocol processes first remove the 3-second startup budget. Protocol processes creating plugin preparation owners pass no budget; seed and discovery wait to completion; seed lock waits remain constrained by existing 15-second shared budgets, timeouts degrading per plugin falling back to usable old caches. Protocol processes no longer emit `startup/pluginsDegraded`. Disable reason: Windows measured cold-start seeding 16 official plugins roughly 3.0–3.1 seconds (pdf single plugin roughly 1 second); first starts after each plugin version upgrade inevitably time out, degradation locking to process restart leaving plugins unavailable long. Budget module `plugin-startup-budget` and App-side degradation-prompt listening retain as unenabled capabilities; below is enabled-time contracts; before re-enabling first move seed out of budgets or separately confirm budget scope.

Users confirmed: plugin directory access timeouts at startup may continue starting, but those processes load no plugin skills, commands, plugin MCP, or Hooks; explicitly prompt degradation, retrying next process start. Modify no enable configuration, uninstall suppression states, or disk installation records, and scan no old caches as timeout fallback. Built-in plugin restoration first completes preparation then commits suppression configuration; cancelled or preparation-failed cannot change configuration first then error.

Management protocols `plugins/list` and `plugins/overview` do not project startup-degraded empty capability results as disk missing. Already degraded or degrading mid-query returns owners' timeout errors via existing query-failure channels; management UI retains last successful snapshots, first loads showing query errors. Session capability assembly continues using empty results without new scans or lifting degradation. Post-cancellation candidate seed-directory cleanup uses no business cancellation signals, following bounded file retries; old targets and markers remain unchanged when cancelled before commit, cleanup failures not overwriting original seed errors.

Process preparation owners provide one shared 3-second soft budget for seed and discovery concurrent calls; calls awaiting admission also count. One in-flight batch fully completing lifts timing, later access opening new batches; any batch timeout locks those processes degraded, invalidate not lifting degradation. Protocol-process prewarming, startup, and facade entries use the same owners; independent management commands without injected process owners retain original contracts.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> preparing: first plugin requests, start shared budgets
    preparing --> preparing: concurrent requests follow deadlines
    preparing --> idle: all complete passing validation
    preparing --> degraded: over 3 seconds
    degraded --> degraded: new sessions or queries directly return empty plugin results
    degraded --> [*]: processes exit, next starts prepare again
```

Timeouts limit plugin waits only without promising whole apps start in three seconds. Callers do not await in-flight file operations closing; abort signals forbid further scan, copy, and retry scheduling and reject late discovery results. Once entering directory-replacement transactions must first complete replacement or rollback then release locks, never leaving moved-away target directories from aborts. OS-started IO, synchronous digest computation, and event-loop scheduling have no hard real-time guarantees. Existing Runtimes' capability snapshots do not hot-switch.

Impact layers are option-source, validation, and presentation. Sole state owners are protocol-process-injected plugin preparation objects, with no new persistent states. Entries to check are `resolveStartupPlugins`, `resolvePixCodePlugins`, `workspace/readPresentation`, and process prewarming; desktop and mobile share protocol facts displaying prompts by original workspace identities; independent workspace processes share no degraded. Stores' explicit management writes are outside startup-degradation authorization and rewrite no user configuration.

Acceptance uses accepted scenarios below; before tests execute do not mark covered:

| Scenario                                                   | Observable results                                                              | Verification layer                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------- |
| Seed or discovery hangs, concurrent new/query              | Same deadlines return empty plugin results; base sessions continue              | CLI controlled Promises, fake clocks          |
| Post-timeout late success, failure, or explicit invalidate | Publish no old results, restore no scans, no unhandled rejections               | CLI                                           |
| Preparation completes within budgets                       | Retain complete results, normal later validation                                | CLI                                           |
| Timeouts during replacement/rollback                       | Callers degrade first, disk transactions safely close, locks not released early | CLI real temp directories and fault injection |
| Post-timeout opening desktop or mobile sessions            | Show localized prompts that plugins did not load this time, input still usable  | E2E candidate PB01                            |
| Next process starts                                        | Use new owners, retry loading                                                   | CLI; E2E candidate PB01                       |

Do not enumerate provider/model and plugin-type full permutations: degradation occurs before model calls, uniformly returning empty results for all plugin sources. Old-protocol compatibility, workspace isolation, existing Runtime snapshots, and CUA not falling back to old versions remain invariants. No new complete disk snapshot caches, watchers, or background automatic retries. UI verification separately records desktop/mobile, theme, and language evidence.

Goals: after same-workspace Session A loads capabilities, Session B no longer rereads unchanged Skill, plugin manifests, plugin Agent Markdown, and configuration bodies nor reparses them. Necessary file-metadata validation remains allowed; hits promise no zero filesystem operations.

Current `createPixCodeApp()` each App creation calls `createConfig()`, `resolveStartupPlugins()`, `loadPluginAgentTemplates()`, creating independent `NodeSkillAdapter`. `ensureContextInitialized()` stores discovery results in those Runtimes; this cannot provide parsing caches to other Runtimes.

Existing capabilities should reuse without new owners:

| Existing facts                                           | Current owners                                      | This design's handling                                                                |
| -------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| User/project Subagent parsing snapshots                  | Local Host `createSubagentRuntimeConfigCache`       | Retain; local initialization and new parent turns continue reading Host snapshots     |
| Skill/plugin reference catalogs                          | `AgentRuntime`／session App                         | Retain frozen catalogs; new Runtimes build new snapshots from shared materials        |
| MCP live connections and tool lists                      | Existing MCP adapters/connection pools              | Retain default session isolation and explicit workspace isolation                     |
| Plugin installation files, configuration files, Markdown | Filesystem and existing configuration write entries | Remain authoritative sources; caches are no new persistence sources                   |
| Provider Registry, accounts, credentials, Hook trust     | Respective existing owners                          | Continue reading when obtaining execution facts, not restoring from capability caches |

Related fact documents: [Skill Catalog Lifecycle](ui/conversation-skill-catalog-lifecycle.md), [Subagent Refresh by Parent Context](subagent-runtime-refresh.md), [Workspace Plugins](plugins/workspace-level-plugin-architecture.md), [Cold Restoration](v4-refactor/17-cold-resume-runtime-activation.md).

## 2. Recommended Boundaries

1. Phase one has in-process caches only. Agent restarts rebuild; disk `plugins/cache` continues expressing installed resources only, not parsing caches.
2. Cache hits and misses must generate equal capabilities, priorities, namespaces, diagnostics, and disable rules. Optimize duplicate work without expanding executable capabilities.
3. New, cold-restored, and forked Apps may reuse shared parsing materials; initialized sessions continue holding their immutable catalogs without hot updates.
4. Custom Subagents retain existing independent "initialization/new parent turns read Host, fixed within turns" rules and cannot unify-freeze to session lifecycles. Plugin Agents cache raw templates only, model overrides remerged per parent context by existing rules.
5. This design changes no `SessionStart` execution timing nor caches Hook outputs, execution results, or "already run" flags. Whether browsing history triggers execution belongs to another lifecycle decision.
6. Change no MCP tool-declaration waits, live readiness, permissions, sampling, elicitation, or App ownership. Planned [MCP tool catalog cache](mcp-async-tool-catalog-cache.md) is independent optimization, not implemented dependencies.

## 3. Single Owner and Two-Level Cache

Bootstrap creates one `CapabilityDiscoveryService` at `app-server` startup, dependency-injected for Apps; independent CLI creates the same implementation in its processes. Resources must not sit in module-global singletons, avoiding tests, embedded calls, and different configuration sources cross-using.

Adapters own file I/O, parsing caches, watchers, generations, and concurrency scheduling; bootstrap owns configuration-layer merging, dependency assembly, and each activation's final projections; core consumes strictly typed immutable results only without importing adapter concrete implementations. Names are proposed contracts, not existing APIs.

Plugin seed, offline configuration migration, installation transactions, and other side-effecting preparations remain original owners; only successfully published resource revisions enter caches. Do not directly memoize whole `createConfig()` or `createPixCodeApp()`, skipping migration, storage opening, and session assembly together.

```mermaid
flowchart TB
    F[Configuration files, plugin installation resources, Skill / Agent Markdown] --> S[Agent Process CapabilityDiscoveryService]
    S --> L1[L1 cache parsing materials by source]
    L1 --> L2[L2 cache capability catalogs by effective configuration]
    L2 --> A[Session A frozen catalogs]
    L2 --> B[Session B frozen catalogs]
    H[Host custom Subagent caches] --> T[Per-parent-turn fixed definitions]
    A --> T
    B --> T
    P[Existing MCP connection pools] --> M[Session MCP leases / live readiness]
```

| Level                 | Stored content                                                                                                                                       | Not stored                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| L1 source parsing     | Config AST/validation results, manifests and component declarations, Skill metadata, plugin Agent templates, source diagnostics and dependency lists | Clients, process handles, session history, model objects, Hook execution, credential-service query results                                  |
| L2 effective catalogs | Configuration-merged plugin identities, Skill catalogs, plugin Agent template indexes, MCP/Hook configuration declaration templates                  | Interpolated session-specific paths, broker tokens, current OAuth headers, trust approvals, final model availability, tool execution states |
| Session/parent turn   | This activation/parent context's finally accepted snapshots and existing runtime states                                                              | Other sessions' writable references, shared accepted input queues                                                                           |

L1 sensitive fields from configuration files still treat as configuration-sensitive data: in-memory use only, no persistence, logs, or debug dumps. Environment variables and credential references retain declaration forms where possible, resolving at existing execution-assembly boundaries.

Local custom Subagents build no updatable parsing caches again in CLI; CLI holds only that turn's Host-returned copies. Independent CLI/remote without Host ports may connect existing file-loading paths to L1 without gaining local Hosts' per-parent-turn refresh semantics.

## 4. Keys and Source Identities

Cannot build shared keys with `sessionId` nor cwd only. Define:

```text
workspaceKey = workspaceIdentity?.trim() || workspacePath
scope = ownerInstanceEpoch + workspaceKey + remoteSessionId (when remote logical attachments exist)

L1 key = scope + sourceKind + logicalPath + canonicalPath
       + parserVersion + discoveryPolicy + sourceRevision

L2 key = scope + effectiveDiscoveryFingerprint + dependencyRevisionVector
```

`ownerInstanceEpoch` is in-process isolation identifiers rebuilt on restart. Remote requests must first validate `workspaceIdentity`, `remoteSessionId`, and existing Host bindings, then select target Agent owners; missing remote identities must not degrade to local same-path caches. Cross-window or different Agent processes share no caches.

`effectiveDiscoveryFingerprint` must cover:

- User/project configuration sources, storage roots, priority-ordered capability roots; each root's source, scope, namespace, and symlink policies.
- Plugin installation-list revisions, enabled/disabled/suppressed states, version/installation-content revisions, related options.
- Skill disable paths, feature switches, built-in resource versions, discovery-affecting CLI/session overrides.
- Path-resolution-affecting environment inputs; if loading results actually depend on accounts or identities, include those sources' opaque revisions. Cannot omit later dependencies merely because current implementations happen not to use them.

Equivalent objects use deterministic serialization; arrays retain product-specified priority order without arbitrary dedup sorting. Hash collisions are not directly equivalence; entries simultaneously save internal canonical descriptors for validation. Sensitive-material keys output no logs.

L1 phase one isolates by scope, prioritizing same-workspace multi-session; no cross-workspace reuse of user/plugin ASTs, avoiding scope expansion before source permissions and namespaces validate. Hosts' existing user Subagent sharing remains as-is.

## 5. Acquisition, Freezing, and Shared Loading

Recommended internal contracts:

```ts
interface CapabilityDiscoveryService {
  acquire(
    input: DiscoveryInput,
    options: {
      freshness: "validate-sources" | "force-reload";
      signal?: AbortSignal;
    },
  ): Promise<Readonly<CapabilityDiscoverySnapshot>>;
  invalidate(input: DiscoveryInvalidation): void;
  dispose(): Promise<void>;
}
```

`DiscoveryInput` accepts validated scopes, discovery configurations, and source revisions only; receives no UI-arbitrary global cache keys. Snapshots include `snapshotId`, dependency revisions, immutable materials, and diagnostics without session-mutable fields.

```mermaid
sequenceDiagram
    participant A as Session A activation
    participant B as Session B activation
    participant C as Shared Service
    participant F as Filesystem
    A->>C: acquire(scope, effectiveConfig)
    C->>F: Validate sources and directory dependencies
    B->>C: acquire(same inputs)
    Note over C: Concurrent validation and same-generation loading merge
    C->>F: Read only changed or missing parsing materials
    C->>C: Deterministically merge, confirm generations unchanged
    C-->>A: immutable snapshot R1
    C-->>B: immutable snapshot R1
    Note over A,B: Each completes Hook/MCP/permission/model execution assembly
```

- Each identical key+generation has one shared Promise. Register flights first, then start I/O; after awaiting concurrency permits recheck caches and revisions.
- Cache hits still first complete source-freshness validation; existing directory entries never skip added/deleted file checks. Concurrent activations share in-progress validation; later activations substitute no short TTLs for validation.
- Consumer cancellation cancels only their waits without aborting other waiters' loads. Phase one even with all waiters leaving allows bounded loads completing for later use; owner dispose must cancel all I/O forbidding late publication.
- Shared results read-only. Existing code rewriting fields like `PluginLoadOutcome.skillRoots` must derive new objects or copy at session-assembly boundaries, never handing mutable references to multiple Apps. Wire returns defensive copies.
- Cache eviction deletes only service-held references; initialized session snapshots unaffected. Runtime reclamation does not clear same-process shared caches.
- Skill caches fix catalog metadata only; explicit `Skill` tool body reads, dynamic lookup, truncation, and error semantics follow existing rules without permanently freezing bodies incidentally.

## 6. Source Validation and Invalidation

Each L1 material must have explicit dependency lists: read files, scanned directories, candidate but nonexistent paths, symlinks and targets, configuration-ancestor candidates, plugin installation records, built-in resource revisions. Otherwise added files and directory rebuilds cannot invalidate old empty results.

### 6.1 Freshness Rules

Phase one each activation asynchronously metadata-validates mutable sources: directory member lists and file `dev/ino/size/mtime/ctime` available fingerprints at platform-supported highest precision. Retain current discovery depths and ancestor boundaries without introducing new capabilities via expanded recursive scans. Changed items only read bodies, validate, parse; unreliable fingerprints treat as changes.

Validate file fingerprints before/after first reads; validate dependency revisions before/after scans/builds. Detected changes discard candidates retaking. Metadata-unrecognizable in-place replacements supplement via file-event forced dirty/explicit force reload; this is no filesystem-transaction guarantee for arbitrary concurrent external writes. Tests cover same-length writes, atomic replacements, mtime-retaining writes.

Built-in seeds (including corresponding development sources) prepare by version rules above; discovery for inline or user-editable marketplace installation directories still cannot skip material metadata validation by version numbers alone.

Watchers are early-invalidation and invalid-build-reduction mechanisms, not sole correctness sources. Events may merge, but first valid events immediately increment generations marking dirty, then asynchronously refresh; debounce merges I/O only without deciding snapshot expiry.

### 6.2 Invalidation Matrix

| Event                                                                        | Invalidation scope                                                                                               | Running Sessions                                                                          |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Skill add/modify/delete, root changes                                        | Affected L1; dependent L2                                                                                        | Retain frozen catalogs; new Runtimes retake                                               |
| Plugin install/upgrade/uninstall/suppressed/enable-disable/options           | Installation indexes, corresponding templates and L2; plugin-associated Skill/Agent/MCP/Hook invalidate together | Follow existing plugin lifecycles without cache-forced refreshes                          |
| user/project config changes                                                  | L2 depending on those configurations; rebuild dependencies when discovery roots change                           | Original runtime setting-effectiveness rules retained                                     |
| Host custom Subagent changes                                                 | Existing Host watchers; CLI copies no owners                                                                     | Next parent contexts read; current turns/children unchanged                               |
| Trust revoke, account/credential switches                                    | Existing live validation handles immediately; discovery-result revisions invalidate simultaneously               | Old caches cannot substitute existing execution validation                                |
| Watcher loss/directory deletion-rebuild/remote connection generation changes | Sources unhealthy; revoke old entries' hit eligibility, rebuild listening and validation                         | Modify no existing snapshots; errors follow original runtime logic                        |
| Explicit refreshes                                                           | Force reload bypassing corresponding scopes' L1/L2 without reusing old flights                                   | Settings/workspace queries take current values; session queries still take those sessions |
| Runtime eviction/ordinary UI unsubscribe                                     | Do not invalidate process caches                                                                                 | Release those Runtimes' own references                                                    |
| Agent shutdown                                                               | Cancel flights, close watchers, clear caches                                                                     | Closed out by existing runtime lifecycles                                                 |

CLI existing plugin/configuration write entries synchronously invalidate after successful writes, then complete responses. Host configuration writes add no cross-Host ACK barriers: new activations' source validation and existing watchers discover changes. Retain Subagents' existing "each Host observes independently" contracts; build no new configuration-broadcast protocols.

Workspace sessionless directory queries and Settings explicit refreshes continue current authoritative read paths; phase one does not change those entries to directly return L2. Later integrations must retain current directory semantics and force reload. Draft prewarm invalidation follows existing management entries; new snapshots cannot replace promoted formal Runtimes in place.

### 6.3 Late Results and Errors

```text
generation 7 starts reading
    → files change: generation 8, old entries dirty
    → generation 7 completes: neither writes caches nor returns to incomplete-acquire new Runtimes
    → acquire retakes generation 8
```

Publication conditions simultaneously check owner epochs, entry tokens, complete dependency revision vectors; avoiding LRU deletion-rebuild ABA. Invalidation affects cache write-back and in-progress waiters, not merely preventing old results entering caches while still returning to Session B.

Continuous modifications preventing stable materials rebuild at most 3 times for source changes; then return recognizable `sources_changed_during_load`, retrying via existing initialization retry entries without sleep waits. Ordinary I/O errors return by current loaders' diagnostic/failure rules, failed Promises removing immediately; never long-cache empty directories or silently use old successful results as current values.

Deterministic parse errors may cache diagnostics with source fingerprints; missing optional directories may cache empty results but parent directories/candidate paths must enter dependencies. I/O-fault degraded results enter no reusable L2; next activations can recover.

## 7. Concurrency and Memory Budgets

Recommended initial internal constants, adjustable with actual fixtures, not direct user settings:

| Item                                              | Initial recommendation   | Constraints                                                                                                          |
| ------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Simultaneously build different effective catalogs | 4                        | Same keys merge; wait queues cancellable                                                                             |
| Root scans                                        | 8                        | Whole owners share semaphores; each session cannot open 8 separately                                                 |
| File read/parse tasks                             | 32                       | Owner global limits, not 32 per root; CPU parsing also batches yielding event loops                                  |
| Completed L2/L1 entries                           | 64/512                   | LRU; simultaneously byte-budget constrained                                                                          |
| Cache-retained data                               | 32 MiB estimated budgets | Exclude sessions' own retained snapshots, metrics recorded separately; single over-limit items may return unretained |
| Queued different acquire keys                     | 64                       | Overlimits return structured busy retryable at existing retry entries; no infinite queues                            |

Read only small text segments and needed metadata without caching complete Skill bodies, Hook stdout, images, or other assets. Removing unreferenced source indexes simultaneously releases watchers, reverse dependencies, revision bookkeeping; in-flight sources cannot clean early. Budget-limit eviction changes no capability results.

Changing current synchronous file discovery to adapter-internal async I/O is implementation prerequisites; wrapping synchronous `readdirSync/readFileSync` outside `Promise.all()` cannot improve CLI event-loop blocking. After concurrency completes merge by original roots priority and stable path order, retaining same-name/same-path rules and diagnostic order.

## 8. MCP, Hook, and Multi-Client Boundaries

- MCP caches cover configuration-declaration-template discovery and parsing only. Runtime cwd, environments, broker data, auth headers generate at original assembly boundaries, then hand to existing pools' complete configuration keys; default `session` isolation never automatically changes to `workspace`.
- Existing workspace MCP pool entries reuse normally. Cache hits ≠ connected; skip no live tool schemas, permissions, sampling/elicitation routing, MCP App session ownership validation.
- Hooks cache declarations only; trust checks and execution remain original owners. One session executing does not let other sessions skip.
- Custom Subagent Host snapshots, plugin templates, user model overrides, current Provider Registry retain separate sources. Parent turns first read complete Host snapshots, then merge frozen plugin templates and current overrides; final profiles are no cross-parent-turn permanent caches.
- Desktop fixed `desktop-continuous`; mobile fixed `web-remote-replayable`. Both access the same existing Host/Agent; caches sit in no renderer, relay, or desktop main, generate no new runtimes, hold no projection, seq, queue, or owner leases.
- `workspacePath` for file execution; isolation uses workspaceKey. Remote requests pass through `workspaceIdentity`/`remoteSessionId`; disconnect-reconnect replays no configuration side effects. Windows paths, case, symlink resolution reuse existing path tools.
- History-first is independent of this cache: history reads need no acquire; runtime initialization may use caches, but hits cannot directly mark execution readiness complete. Initialization failures still retain history.

## 9. Impact Brief

### Feature Summary and UI Surface Matrix

Mode planning; forms designs and candidate verification only. No new UI, schema persistence, or user settings; modify no model selection, queues, Hook event contracts.

| User scenarios/entries               | Shared implementations                   | Display/drafts and default sources                                  | Validation and submission                          | Authoritative owners/landing points           | Mode/isolation                                        |
| ------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------- |
| Open historical `SessionPane`        | activation → `createPixCodeApp`          | History projections; drafts still in renderer                       | Original runtime readiness; original send commands | CLI Runtimes, persisted transcripts           | Desktop continuous/mobile replayable unchanged        |
| `/`, `$` Skill Picker                | `useSkills` → `getSkillReferenceCatalog` | With sessions take frozen catalogs, without take current workspaces | Original queries and canonical mentions            | Runtimes or filesystem; save no new UI caches | Old scope requests must not backfill new scopes       |
| `@` plugin Pickers                   | plugin reference catalog                 | Current sessions' frozen identities                                 | Original reference validation and input submission | session App catalog／transcript               | Expand no plugin enable states                        |
| Skill/plugin settings pages          | Skills／Plugins service                  | Disk current states and page drafts                                 | Original install/enable-disable/refresh entries    | Files and installation records                | Settings-page refreshes hot-update no formal sessions |
| Subagent settings/parent-turn starts | Host runtime config, plugin templates    | Form drafts; parent turns' latest Host snapshots                    | Original save/model availability/launch            | Markdown, state, parent-turn definitions      | Current child models unchanged                        |
| MCP settings/tool execution          | MCP config, existing connection pools    | Live states; no cache-connected states                              | Original connect/auth/permission/call              | Live adapters/original configuration files    | Retain session isolation and trusted routes           |

### Shared And Divergent Behavior

Shared are adapter parsing and deterministic catalog merging. UIs continue owning original drafts, domains original validation and submission; user/project configurations still decide defaults and overrides. Persistence unchanged; restoration only changes Runtimes' material sources. Skill/plugins fix per session, Subagents per parent context, MCP states real-time, never unified into one refresh rule.

### Feature Relationships, State Owners And Commit Sinks

| Level          | Source → semantic edge → target                                         | Reason/evidence                                                                     |
| -------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| must-inspect   | bootstrap → assemble → discovery service                                | `createPixCodeApp`, `resolveStartupPlugins`, `NodeSkillAdapter`                     |
| must-inspect   | cache snapshots → freeze materials → Runtime catalogs                   | `ensureContextInitialized`, `getSkillReferenceCatalog`, `getPluginReferenceCatalog` |
| must-inspect   | Host Subagents → provide definitions → new parent contexts              | `createSubagentRuntimeConfigCache`, `subagent-runtime-refresh.md`                   |
| should-inspect | Settings/installation write entries → change sources → cache validation | `createSkillsService`, workspace plugin configurations and installation records     |
| conditional    | remote attachments → select owners → scope                              | Remote identities bind current logical sessions                                     |
| invariant-only | Cached MCP declarations → assemble → pools/live clients                 | `createMcpConnectionPool`, sharing no unauthorized live states                      |
| invariant-only | caches → do not own → CommandInbox/projections                          | Three remote current-fact documents and conversation protocols                      |
| evidence-only  | Existing unit tests → validation baselines → new tests                  | Tests listed next prove existing semantics only, not caches implemented             |

L1/L2 owners are new adapter services; authoritative inputs come from file/configuration owners; sole cache mutations are acquire publication, invalidate, dispose. Sessions installing snapshots are no longer reverse-written by caches. Host Subagent caches and MCP pools migrate no owners.

### Codegraph Evidence

Used codegraph with direct callers and one-hop owners as primary scope (analysis target depth 2). Tools provided no strict depth parameters, so no complete two-level reachability enumeration claimed; static same-name relations navigate only, conclusions following this round's source and fact documents.

| Seed                               | Direct callers/key chains                        | Existing test evidence                                                          |
| ---------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `resolveStartupPlugins`            | `createPixCodeApp`, protocol MCP lists           | bootstrap `plugins.test.ts`, `visualize-skill-gate.test.ts`                     |
| `createPixCodeApp`                 | Protocol entrypoints, independent/embedded calls | bootstrap `mcp-project-config.test.ts`, `provider-registry-app-runtime.test.ts` |
| `getSkillReferenceCatalog`         | protocol server, UI `useSkills`                  | bootstrap `skill-reference-catalog.test.ts`                                     |
| `getPluginReferenceCatalog`        | protocol server, MCP App notification            | bootstrap `plugin-reference-protocol.test.ts`                                   |
| `createSubagentRuntimeConfigCache` | `createSubagentsService` → service collection    | services `subagentRuntimeConfig.test.ts`,watcher tests                          |
| `createMcpConnectionPool`          | MCP adapter factory → protocol entrypoint        | adapters `mcp-connection-pool.test.ts`, appConnections tests                    |

### Graph Drift Candidates and Graph Delta

- New cache owners do not yet exist; propose adding `capability.workspace-capability-discovery-cache`, `state.capability-discovery-cache`, bootstrap injection services, then connecting existing `state.session-skill-catalog`, `state.plugin-reference-session-catalog`.
- Existing `capability.subagents` should supplement per-parent-context refresh and Host cache document relations; graph-drift-candidates pending verification.
- Graph tool catalog cache nodes may describe planning; cannot infer existing runtime wiring.
- This round records proposed deltas only; formal semantic graphs, conversation catalogs, coverage matrices have adjacent work, and this design is unapproved for implementation, so proposed nodes or candidate cases are not registered as existing behavior.

## 10. Decisions and Verification Handover

### Clarification Log, Boundary Decisions, Unresolved Questions

| Decision                                                                         | Source/status                                   | Meaning                                                             |
| -------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------- |
| Design same-workspace multi-session caches                                       | Users explicitly requested                      | Design authorization excluding runtime-code implementation          |
| Session catalogs frozen, Subagents update per parent turn, MCP default isolation | Existing contracts, accepted                    | Caches must retain                                                  |
| In-process two-level caches, metadata validation, global concurrency limits      | This document recommends, pending design review | Specific values adjustable with benchmarks                          |
| Disk persistence/cross-process sharing/MCP tool advertisement caches             | Pruned this phase                               | Independent protocol and invalidation costs, not this phase's goals |

No unanswered questions block producing this design. Requiring "Agent process restarts no longer discover" or "cache hits perform no filesystem operations" must separately modify phase-one scope and freshness contracts, never silently relaxing in implementation.

### Domain Scope, Concept Map, and Dimensions

Primary domains are capability discovery, session lifecycles, configuration authority/persistence, multi-client identity. Key concepts are source revisions, effective configurations, frozen snapshots, live execution facts, corresponding to sources, caches, Runtimes, existing execution owners respectively.

| Dimension              | Representative values                                                         | High-risk intersections        |
| ---------------------- | ----------------------------------------------------------------------------- | ------------------------------ |
| Lifecycles             | First miss, same-process hit, Runtime eviction, process restart               | eviction × frozen snapshot     |
| Contention             | Same key, different keys, cancellation, loading during invalidation, dispose  | invalidation × late completion |
| Configuration          | Equivalent/different overrides, enable-disable, plugin updates, trust changes | config identity × reuse        |
| Files                  | Add, modify, delete, rename, symlink, permission errors, watcher loss         | source health × freshness      |
| Execution environments | Local, SSH/WSL/Docker, same path different identities                         | remote scope × cache key       |
| Clients                | Desktop continuous, mobile replayable, dual-client simultaneous access        | delivery × single owner        |

### Candidate Combinations and Accepted Cases

C01–C13 below are recommended implementation cases, status `undefined` (awaiting this design's review, not unknown product semantics); existing freezing/isolation invariants are accepted, but their new cache evidence is planned. No new unit tests/E2E executed; do not claim covered.

| ID  | Setup → Action                                                                        | Guards/effects to assert                                                                                           | Evidence layers/E2E status                           |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| C01 | Fixed workspace, A completes → cold-build B                                           | Unchanged-file body reads and parses zero; metadata validation allowed; results same as uncached paths             | adapter + bootstrap, planned                         |
| C02 | Empty caches, create 10 sessions simultaneously                                       | Each source/generation parses at most once; stable ordering; global concurrency peaks in bounds                    | controlled Promise + I/O counters, planned           |
| C03 | A/B share flights → cancel A                                                          | B succeeds; A receives no results; after dispose all late results unpublished                                      | adapter, planned                                     |
| C04 | Pause old reads → modify files/configurations → release                               | Old generations neither write back nor hand to new Runtimes; no ABA hits                                           | adapter + bootstrap, planned                         |
| C05 | Hot A → install/disable Skill or plugins → new B                                      | A catalogs fixed; B latest; Settings current; draft prewarm follows existing invalidation                          | Desktop UI + Agent snapshots/files, planned          |
| C06 | Same workspace different roots/options/overrides; different identities same path      | No false hits; same-name different sources and symlink policies retained                                           | adapter/protocol, planned                            |
| C07 | Host custom Agents and plugin templates → change model overrides → new parent turns   | Reuse template parsing; new turns use new overrides; old turns/children unchanged                                  | services + core + provider fixture, planned          |
| C08 | First files EACCES/nonexistent → repair/create                                        | Cache no failure empty results; added roots discovered; next acquires recover                                      | real temp filesystem, planned                        |
| C09 | Watcher loss, root atomic replacements, same-length rewrites retaining mtime          | Validation discovers dependency changes or forced rereads, reusing no untrusted caches                             | macOS/Windows/Linux fixture, planned                 |
| C10 | Runtime eviction, cache LRU, oversized entries, process restart                       | Eviction affects no accepted snapshots; oversized items usable unretained; process restarts miss                   | adapter + process harness, planned                   |
| C11 | Two sessions same MCP configurations, session/workspace isolation respectively        | Session isolation does not merge; workspace may reuse by existing rules; cache hits fabricate no connected         | MCP pool + auth/elicitation/App regressions, planned |
| C12 | Desktop/mobile simultaneous cold subscriptions, same-path different remote identities | Same owners may share materials; cross-identity no sharing; continuous/replayable restoration boundaries unchanged | protocol + remote fixture, planned                   |
| C13 | Cache loading slow/failing running with history-first simultaneously                  | History still readable; readiness not early; retries single-flight; manufacture no new input queues                | gateway + Desktop E2E, planned                       |

Pruning: themes/languages/all models no full permutations, because no UI or model-selection changes, reusing one narrow-screen/dual-client entry representative; enumerate no all MCP tools, selecting ordinary tools, auth, elicitation, sampling/App routing high-risk representatives only. Hook timing adjustments and disk caches are independent features; this phase asserts only Hooks neither under-execute nor duplicate-execute for hit/miss.

### Matrix Backfill and E2E Handoff

Before designs confirm entering implementation, backfill C05/C12/C13 into conversation case catalogs and coverage matrices; C07 into Subagent refresh verification matrices; new cache core cases into adapter/bootstrap tests. Reuse existing S08, MCP pool, Subagent watcher, cold resume tests without overwriting or replacing adjacent history-first case numbers.

E2E first enters manual-review/pending. Fixtures use temp directories, controlled plugin/Skill files, fixed provider replays; latch/Promise controls load/invalidate order without sleep-guessing event completion. Docker first runs isolated single cases, after validation joins conversation/plugins presets. Without real mobile/SSH/WSL/Docker connections explicitly retain pending items.

## 11. Metrics, Implementation Order, and Rollback

Each activation aggregates one `capability.discovery.completed`: hit/miss/shared-flight, validate/read/parse/merge stage durations, body-read counts, parse counts, candidate rebuild counts, entry counts/estimated bytes/concurrency peaks. Fields contain no file contents, sensitive keys, or credentials. High-frequency lookups use debug only; invalidation counts aggregate without per-file production info.

Benchmarks simultaneously cover fresh-process first sessions, same-process second sessions, 10 concurrent sessions, file changes, post-Runtime-eviction rebuilds. Record runtime-ready and history-first-frame durations separately, additionally first-turn MCP waits and Hook times, never counting them as configuration-cache benefits. First accept by C01/C02 workload assertions, then compare same-machine repeated p50/p95 and event-loop delays; promise no specific milliseconds in advance.

Implementation order:

1. Build stage timing and controllable loader tests; change shared discovery paths to true async I/O retaining order and capability contracts.
2. Introduce L1, source validation, shared loading, generations, capacity management in existing adapters; first cover configuration/plugins/Skill/plugin Agents retaining original public call paths.
3. Bootstrap injects process owners connecting L2 and session immutable assembly; connect write-entry invalidation completing old/new result equivalence tests.
4. Run C01–C13 and related regressions measuring on actual-built dev/production CLI starts; report first screens and initialization separately.

Build no new cache-switch UI. Development verification may inject cacheless implementations for equivalence comparisons; production rollback withdraws bootstrap cache assembly continuing the same async loaders. Two paths must maintain no different discovery rules.

Verification gates: before implementation run architecture checks taking related module contexts; code implementation writes tests first per spec. After implementation execute root typecheck/lint, CLI typecheck/lint, affected adapter/core/bootstrap/services tests, interaction-involved E2E. This round submits design documents only; check results record in delivery notes without treating design checks as implementation acceptance.
