# Subagent Configuration Refresh by Parent Context

## Contract and Single Source of Truth

Each Host's (local or remote) subagents service holds a file-parsing cache and in-memory snapshots for each workspace.
User documents/state are shared within a Host, and projects are isolated by `workspaceIdentity?.trim() || workspacePath`.
Local and remote workspaces (SSH, WSL, Docker) all follow the Host holding that CLI stdio: the local Host observes
local files and the remote Host observes remote files (see "Remote workspace"). Other storage.dir uses and standalone CLI sources are unchanged.

Session initialization and the start of each ordinary parent turn each read once through `subagents/readRuntimeConfig`.
That round's listing, Agent, SendMessage, and plugin-reference share fixed definitions; later model requests,
retries, compact, Guide, and running children do not refresh. Terminal resume preserves identity history and looks up this round's original
agentType; a missing profile/history fails explicitly, without creating an empty session or substituting a default profile.

IDE in-memory edits do not trigger updates; Settings, autosave, and external disk writes update through the same native watcher.
"Publish" means only replacing the in-memory snapshot: during background reads the old complete snapshot continues to be returned; after completion, new parent rounds
consume the new snapshot. Different Hosts observe disk independently, with no broadcast, CLI push, or all-Host acknowledgment barrier.

```mermaid
sequenceDiagram
    participant D as Settings / external file writes
    participant H as each Host watcher
    participant S as Host snapshot
    participant P as CLI parent turn
    D->>H: Native file event
    H->>H: Write stabilization, path merging, read only changed files
    H->>S: Replace configuration on success; replace with fallback state on read failure
    P->>S: RPC at initialization / new parent turn
    S-->>P: Complete in-memory copy
    P->>P: Merge inline / built-in / loaded plugins, fixed for this round
```

### Remote workspace (2026-10-18)

SSH, WSL, and Docker remotes are hosted by R3 Source Server Core (`standalone-server`). Core uses the same
subagents service, cache, and watching as the local Host: snapshots are prepared before Agent spawn, and CLI parent-round RPCs round-trip only over stdio inside the remote machine,
without passing through the desktop. Pushes and the remote "User" settings page both write remote disk and are published by the remote watcher; existing
tasks and new-task pages opened before a push take effect in the next parent round, consistent with local behavior.

The CLI is started by the Host on the same machine and reads the same files, so whether it is connected depends only on whether that Host holds a snapshot;
workspace identity does not participate in the judgment (Core workspaces all have `remote:*` identities). Neither Host preference responses nor CLI connection
exclude remotes by identity any longer. The old direct-connect mode (`desktop-attached-remote`, serving only unupgraded old Desktop) is unchanged.

```text
Before fix  Push / remote settings write -> remote disk -> Core watcher -> Core snapshot (unread)
        Core preference response disables the switch by remote identity; CLI also does not connect by identity
        CLI session creation -> reads disk itself -> fixed until session end (existing tasks cannot see new configuration)
After fix  Push / remote settings write -> remote disk -> Core watcher -> Core snapshot
        CLI session creation / each parent round -> subagents/readRuntimeConfig (stdio inside remote machine) -> this round's definitions
```

Limitations:

- `.pixcode/agents` under a session's extra directories does not enter the Host snapshot, consistently for local and remote; remotes previously had the CLI read
  these directories itself, and after switching to Host snapshots they are no longer read.
- In directories that receive no native file events (for example network file systems), existing and new tasks both keep using the old snapshot; after an Agent restart
  (session reload) everything is fully re-read. Remotes previously re-read disk for every new task.
- Linux native watching is verified by DSYNC-17 and same-image cache probes (directory already existing and first creation); real cross-machine SSH and WSL have not run.

## Watching, Parsing, and I/O

### Startup Preparation and Background Refresh

Startup preparation waits only for the first load of the newly created scope in this round; while an already-loaded shared user/state scope is refreshing in the background,
a new workspace can compose its first snapshot from each scope's last complete load result without waiting for the shared scope to become idle.
Existing workspaces continue using the originally published snapshot during background refresh and do not publish partial read results from a batch.
The existing complete snapshot here means `ready`. A built-in fallback produced by a first timeout does not block recovery: once project loading completes and the shared
scope already has a complete usable result, it may publish even while shared refresh is still in progress; if any scope still fails, fallback continues.

The wait cap for first loading (including explicit reload) is 5000ms, continuing as soon as it completes rather than waiting a fixed time. On expiry, existing
workspace snapshots are retained; when there is still no complete result, only that workspace temporarily uses `built-in-fallback`, preserving inline.
Early reads of prepared workspaces that have not yet published a first snapshot use the same bounded wait. This cap constrains only cache-load
waiting, not disk path resolution, migration, or the total time limit for whole-process startup.

Wait expiry does not mark a scope read as failed, cancel background loading, or clear pending paths. The background remains scope-managed,
completing loading after stabilization and publishing independently; no extra file event is needed to wake it. A first load completing after the startup wait must still publish.
Only new parent rounds consume new results; already-started parent rounds and running children are unchanged. Real read failures follow the fallback rules below;
destroyed/replaced scopes follow cancellation and late-result isolation, without adding retry timers or new caches.

```mermaid
sequenceDiagram
    participant P as CLI startup preparation
    participant C as Host configuration cache
    participant L as scope background load
    P->>C: prepare(workspace)
    C->>L: Wait for this newly created scope, up to 5 seconds
    C-->>P: Complete result / existing snapshot / temporary built-in fallback
    Note over L: Continue loading after expiry, retaining file events
    L->>C: Complete load finished, publish snapshot
    P->>C: Next parent round reads in-memory snapshot
```

### File Watching and Parsing

Use chokidar 4.0.3 native events (usePolling:false), with the effective scope being direct files in the agents root directory
(depth:0 relative to the root), accepting case-insensitive .md/.markdown. When the directory exists, watch directly
the original configuration path at preparation time and let the file system handle directory case; do not maintain alias mappings or lowercase uniformly. When the directory is missing,
temporarily watch direct directory changes in the nearest existing parent directory; events trigger rechecking the original configuration path and switching toward the target.
All watching is fixed at depth:0; no longer recursively enumerate from ancestors and then filter by string prefix. State likewise receives only target-file
events and supports atomic replacement. Preserve followSymlinks:true and drive-letter/POSIX root paths, with no resident polling or backend fallback.
Each scope serially switches one active Chokidar watcher, and late events from old instances are invalid; after watching is ready, reconfirm the directory,
covering changes between checking and binding. Directory deletion/replacement forces rebinding even if the original path has already been recreated. Unrelated directory changes perform only
necessary path checks; when the watch location is unchanged they do not rebind or read configuration. Switching and destruction cancel old loads and prohibit late publishing.
Unrelated parent-directory checks do not reset an existing batch's merge timer, avoiding other file activity continually postponing configuration updates.
The native library may first emit child-file unlink and later directory unlinkDir; before a deletion batch publishes, check the directory location only once,
ensuring a deleted directory switches back to parent watching first. Otherwise recreating immediately after an empty snapshot publishes could make the directory-deletion notification disappear and leave an old watcher.
Moving away an entire empty directory may produce only raw events on macOS and not even root-watch raw events on Windows. Each scope therefore
carries a cancellable native parent-directory structure subscription that switches/closes together with Chokidar; it does not enumerate parent-directory contents or merge the
parent directory into Chokidar's file index, avoiding actual AGENTS being misreported as deletion of logical agents.
Checks query only the watch root's state and compare the directory identity at binding time to recognize rapid same-path replacement, without querying file identity,
maintaining path mappings, or triggering unrelated configuration reads. When a configuration path is occupied by a regular file, preserve read-failure semantics and watch
that path so it can rebind after deletion/recovery.
Write-stability threshold 1000ms, check interval 500ms, event merging 300ms, checking only files that are changing.
Chokidar ready does not guarantee first-enumerated files are stable: when a directory first appears/is rebuilt, after supplemental scanning enumerates candidates, perform
bounded asynchronous state checks and read only after size, modification time, and replacement identity remain unchanged for a continuous 1000ms. Disappearance is treated as deletion,
and other errors follow scope-failure fallback. Files added during scanning are taken over by the watcher, without rescanning everything to find them.
Wait completion, cancellation, and failure all release temporary checks; no synchronous I/O is added. Cold starts/explicit reloads of existing directories preserve the original
loading semantics, and ordinary updates still use Chokidar. Stability means only that a quiet period was observed and provides no multi-file transaction guarantee.
Load after first establishing watching and handle events during loading; missing-directory creation and directory deletion/rebuild can both recover. Watch exceptions
record warnings, explicit reload rebuilds watching, and destruction closes watching and rejects late publishing.
Initial loading, explicit reload, directory-rebuild supplemental scans, and Settings lists for user/project custom profiles all process only
direct .md/.markdown files in the agents root, consistent with depth:0 watching; the standalone CLI uses the same scope.
Legacy-format migration checks for user Markdown also process only direct root files and no longer recursively scan historical CLI installation directories;
migration and loading use the same directory scope, avoiding workspace cold starts waiting on unrelated subdirectory traversal and per-file checks.
Deep files do not participate in custom agent lists or runtime definitions; existing deep profiles must move to the root to be usable,
without automatically moving or deleting files. Plugin agents preserve their original recursive discovery rules and are unaffected by this scope convergence.
Regression covers user/project initialization, hot update, rescan, directory rebuild, runtime scans not reading deep files, and plugin recursive discovery;
Desktop reuses SHR22, asserting that neither Host's initialization nor later parent-round provider requests contain deep definitions.

The pure Markdown parser and profile types/schema live in shared, reused by Host and standalone CLI with the same implementation.
The Host does not import Core; parsed fields/diagnostics/project permission restrictions are unchanged, and Settings AgentSummary is not used in place of complete
profiles. Diagnostics are recorded at file load and not repeatedly per parent round. The CLI only composes in memory and no longer parses Markdown.
State updates use the fixed path parsed at preparation and do not re-read CLI config; changing storage.dir still requires explicit reload.

| Change                                                                     | Configuration I/O                                                                   |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Add/update A                                                               | Read and parse only A                                                               |
| Delete A                                                                   | Delete the cache entry, do not read other Markdown                                  |
| Rename A->B                                                                | Delete the old path and read the new path; read state only when it actually changes |
| state                                                                      | Read only state, compute enable/disable/override in memory                          |
| Initialization, explicit reload, directory rebuild, scope-failure recovery | Scan the affected scope                                                             |
| Parent-round RPC / spawn / resume / unrelated workspace                    | No configuration-file reads, no repeated parsing                                    |

Cache by file path, preserving same-name files and original ordering/overrides; state changes need no document re-reads. Each scope merges pending
paths, events during reads are not lost, and internal generations prevent old results from overwriting. After a complete batch finishes, replace the snapshot without
modifying already-returned snapshots. Do not add hashing, delta RPC, or a general incremental framework. Native events still require necessary file-state queries.

## Failure, Protocol, and Saving

RPC responses strictly distinguish `{ kind: "ready", profiles, builtInModelSelectionOverrides,
pluginAgentModelSelectionOverrides }` from `{ kind: "built-in-fallback" }`, without passing raw Markdown.
File-parsing diagnostics follow filtering rules; a scope read failure makes workspaces depending on that scope fall back to built-in agents,
preserving explicit inline without mixing in old custom/plugin/disk overrides; the next file event or explicit reload recovers, with no retry at RPC
read time. User/state faults affect all dependent workspaces, while project faults affect only that project.
RPC disconnect/cancellation/not-ready/destruction still throw: input is preserved and the parent round sends no model request; these cannot convert to built-in fallback.

Settings saving performs only existing serial persistence, removing changedPaths, dedicated events, and broadcast bindings, without waiting for the watcher.
Multi-file saving is not a transaction; partial disk-write failures still take effect according to disk facts, without promising that a failed save never takes effect.
Plugin templates do not hot-update; existing overrides and canonical-name/alias rules are preserved, without rebuilding plugins/MCP. Mobile shares the original Host,
without changing desktop continuous / mobile replayable boundaries.

## Coverage Mapping and Verification

After merging staging, Desktop E2E follows the formal CLI resolver and storage startup preparation; configuration-fault proxies are instead preloaded on the test side through
`NODE_OPTIONS --import`, wrapping only app-server stdio and removing its own preload for child CLIs to avoid recursion.
Do not bypass storagePreparationEntry / supportsStorageStartup through custom commands, and do not modify the production startup contract.
Isolated-profile career onboarding is skipped through the existing UI helper, after which the workspace and model are prepared; production onboarding state is unchanged.
Dual-Host plugin model overrides use case-local plugin fixtures, avoiding binding to renamed, split, or default-model-changed built-in plugins.
Agent descriptions retain dynamic workflow rollout hints, while directory and concurrency hints continue to be provided by listing attachments.

2026-09-18 directory-watch fix: reuse SHR22 reproduction assertions and add acceptance for watch-location switching, directory changes before/after ready,
continuous writes/transient files, directory rebuild again/destruction cancellation, late events, and I/O isolation. Desktop reuses cross-Host
scenarios to add directory first creation/rebuild, preserving six pending groups' provider, history, trajectory, and cache-prefix assertions.
Final fix verification: macOS 114 passed / 1 skipped; SSH Windows 112 passed / 3 skipped,
with SHA-256 consistency across 22 synchronized source/test files; case-sensitive temporary volume 35 passed / 8 skipped. Skips were all
file-system capability or POSIX permission branches not applicable. Supplemental assertions for cache resources/watch errors were separately retested at 17 passed.
Six Desktop pending groups were 11 passed / 0 failed / 0 skipped: SHR22's two Hosts/CLIs' existing
sessions consumed new configuration after updates in differently cased directories and after project-directory first creation/rebuild, with parent/child history and cache-prefix
assertions preserved. Bootstrap/Core related regression totaled 30 passed. Architecture, typecheck, E2E typecheck, and fixture
validation passed; lint was 42 warnings / 0 errors. This round's code/fixture/spec formatting passed, while whole-repository format checks
remain blocked by unchanged Electron documentation HTML syntax errors and pre-existing formatting differences. Windows Desktop UI did not run.
Production changes are limited to scopes and internal loading entry points, without new test entry points or dependencies; still pending and uncommitted.
[Complete fix verification record](../packages/desktop/.e2e-artifacts/desktop-e2e-20260918124539197-p63724-d4568330d04f0b5d/directory-watch-validation/README.md)
preserves PIDs, actual provider requests, parent/child trajectories, file digests, and red/green logs; replay cache markers do not represent online hit rates.
The red-light record below is retained and does not represent the post-fix state.

2026-09-18 path-boundary reproduction (tests only, no watch refactor implemented): accept SHR22. In a case-insensitive
file system, when configuration path `agents` and actual directory `AGENTS` point to the same directory, both Hosts should
consume saved updates, deletions, and renames; user scope and project scope are verified separately. Desktop reuses the cross-host
pending case: first let two new Hosts load the old profile, then save through Settings, accepting the new prompt through both sides' next parent rounds'
real provider requests while preserving PIDs, disk contents, and parent/child trajectories. After publish-wait timeout, requests are still
collected for attribution, while final assertions still require the new configuration and do not treat the old configuration or timeout as passing.

Directory first creation, deletion/rebuild, and symlinks follow the original contract, adding case-change combinations and filename-only case renames.
Coexisting `agents`/`AGENTS` in a case-sensitive file system must be isolated. Tests select scenarios by actual file-system capability,
not by operating-system guessing alone; skipped capability branches must be explicitly explained in the verification record. Chokidar's
direct-directory watch probe is used only for scheme analysis, does not replace production service regression, and does not fix parent/mapping implementation.

SHR22 reproduction results: macOS 8 failed / 24 passed / 1 skipped, SSH Windows
8 failed / 22 passed / 3 skipped; failures were all the above differently cased directory updates, deletions, renames, first
creations, and rebuilds. Original normal-path regression passed. Temporary HFSX case-sensitive volume was 25 passed / 8 skipped,
with `agents`/`AGENTS` isolation passing; inapplicable combinations were skipped by file-system capability, and Windows additionally skipped the original
two POSIX permission tests. Desktop cross-host final run was 1 passing / 1 failing: original
SHR16/SHR18-SHR21 passed, while new SHR22 failed on the two independent Hosts' new-prompt assertions although disk
already had the new content. Both sides' parent/child trajectories, history prefixes, and cache-marker assertions passed, without representing online cache hit rates.
Production code remains unchanged and uncommitted. Windows Desktop did not run. Detailed commands, PIDs, requests, and validation logs are in the
[Path reproduction record](../packages/desktop/.e2e-artifacts/desktop-e2e-20260918095507282-p34362-d7288e0c52e18805/path-repro-validation/README.md).

Retain six manual-review/pending E2E groups and the following business assertions, without CI admission:

| Scenario           | Retained or migrated evidence                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SHR01-SHR03        | runtime-refresh: new parent rounds, failed-child recovery, same-round old configuration, and compact                                                                                                                             |
| SHR04-SHR08        | catalog-refresh: add/delete/rename enable-disable, same-name updates, user/MCS, parent trajectories and cache prefixes                                                                                                           |
| SHR09              | profile-fields: reasoning/prompt/tools single-field spawn/resume                                                                                                                                                                 |
| SHR10-SHR13, SHR15 | context-boundaries: running child, same-round resume, RPC faults, retry/cancellation, child trajectories                                                                                                                         |
| SHR14, SHR17       | multi-workspace: real multiple CLIs, project isolation, faults not blocking saves                                                                                                                                                |
| SHR16, SHR18-SHR21 | cross-host: bidirectional saves and external edits, each side's next round, state overrides, I/O-failure fallback/event recovery, background late results, Host shutdown                                                         |
| SHR22              | cross-host: after differently cased user-directory updates and project-directory first creation/rebuild, two existing sessions consume new configuration next round; real watcher unit tests add add/delete/rename and lifecycle |

Broadcast send failures/illegal payloads/echoes are no longer product branches, so corresponding tests and fixtures are deleted; delayed/duplicate/unrelated
events instead become file-event and I/O-boundary verification. Cache unit tests add first creation, atomic replacement, rebuild, concurrent reads, updates during reads,
destruction, per-file read/parse counts, and zero file I/O in new parent rounds. The shared parser retains original field and diagnostic regression.
Test control exists only in test files/temporary file systems/existing transport boundaries, without adding production hooks, markers, or dependencies.
Startup-wait regression covers shared refresh not blocking new workspaces, the 5-second boundary for first loads/explicit reloads, concurrent first
reads, event-free publishing after expiry, and destruction/replacement isolation; real watcher verification shows serial preparation and state saving can complete during continuous writes,
and after writes stop, existing and new workspaces recover automatically while retaining returned snapshots.
E2E log observation matches paths in each Host's JSON serialization format, covering POSIX, Windows drive-letter, and UNC paths;
log waiting and preload observers share that escaping convention, avoiding backslashes causing completed updates to be misreported as timeouts.
Markdown migration regression checks that file modes actually set by the operating system remain unchanged before and after migration; POSIX platforms still
precisely validate specified permissions, while Windows does not apply POSIX modes it cannot express.

Run affected unit tests, six Desktop groups, fixture validation, architecture, typecheck, lint, and fmt.
The native watcher requires Windows verification and must not be claimed passing if unexecuted. Preserve PIDs, provider captures, and parent/child
model-io/trajectories/logs; replay prefix checks do not represent online cache hit rates.

2026-09-18 migration verification: 117 affected unit tests passed; six pending Desktop groups had passing records across 10 scenarios.
The unified batch passed 9/10, with cross-Host test waiting misrecognizing an old read as complete; after correcting only test observation, a separate rerun passed 1/1,
retaining the first failure report. Fixture, architecture, typecheck, E2E typecheck, and changed-file format checks passed; lint
was 0 errors and 42 existing warnings. Whole-repository format checks were blocked by four unchanged Electron example HTML syntax errors.
Real remote workspace/mobile E2E did not run.
Complete logs, PIDs, provider requests, and trajectories are in the
[Verification record for this round](../packages/desktop/.e2e-artifacts/desktop-e2e-20260917171528453-p97510-a3502ef3eb2643c7/verification/README.md).

Same-day supplemental Windows x64 / Node 24.14.0 verification: 10 native-watch tests, 9 incremental-cache tests, 30 service-layer tests,
33 shared field/migration tests, and 21 Core profile parser tests passed; two old migration tests' POSIX mode exact assertions
failed (`0o640/0o400` are `0o666/0o444` on Windows), and two existing chmod fault scenarios were skipped by platform.
Event consumption by two independent services sharing a real directory was verified; Windows Desktop multi-Host/CLI E2E did not run, and
complete dependency installation was interrupted by package-download timeout. Current source was executed with isolated test dependencies, without treating that result as complete Desktop
dependency/build verification; production logic was unchanged and assertions were not relaxed. See the
[Windows verification record](../packages/desktop/.e2e-artifacts/desktop-e2e-20260917171528453-p97510-a3502ef3eb2643c7/verification/windows/README.md).

Same-day retest after test-side fixes: Windows had 123 related unit tests passing and 2 original POSIX chmod fault cases
skipped, plus 1 drive-root first-creation integration verification passing. Two log-path escapes and migration permission assertions were corrected,
production code was unchanged, and this round did not run complete Desktop E2E. See the
[Test-fix verification record](../packages/desktop/.e2e-artifacts/subagent-log-path-fix-20260918/README.md).

### Dynamic Directory and Prefix Acceptance Supplement

Accept SHR04-SHR08, using real Settings operations, the same running parent session, and actual provider requests for acceptance.
Continuity scenarios use a sufficiently large context window and prohibit compact; SHR01-SHR03's original compact scenarios are retained separately.

| Scenario                    | Actions and required assertions                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SHR04 dynamic add           | After the parent session completes one round, create A; the next round's listing appends A, and Agent A's provider request uses the selected profile                                                                                                                                                                                                                                         |
| SHR05 rename                | Rename A to B; the next round's listing deletes A and adds B; old-name spawn and old-instance SendMessage fail explicitly with no new child; B can execute                                                                                                                                                                                                                                   |
| SHR06 delete/enable-disable | After disabling B, spawn/resume fail; after re-enabling, usability recovers; after deleting B, verify again that listing deletes it and spawn/resume fail; failure paths must not create a child/session                                                                                                                                                                                     |
| SHR07 same-name update      | Update B's model, reasoning, prompt, description, and tool constraints; the next round's provider uses the new values and new tool set; original history listing retains the old body without appending a same-name notice                                                                                                                                                                   |
| SHR08 trajectory continuity | MCS and user reminder projections each run through the above operations; original model-io is retained before cleanup and exported by prompt-trajectory; each parent session has exactly one segment covering all main requests; per-request checks verify system/tools unchanged, history append-only, tool_use/result pairing, cache breakpoints, and the prefixes they cover remain as-is |

```text
Same parent session: first round -> add A -> execute A -> rename A to B -> old name/old instance fail
              -> execute B -> same-name configuration update -> execute new configuration -> disable/fail -> enable/execute -> delete/fail
Provider history: original prefix always retained --------------------------------> append only at tail
```

The trajectory tool ignoring cache_control continuity judgments cannot replace cache checks; wire requests separately assert cache markers and
protected content. Synthetic replay usage is only for protocol replay and cannot claim real provider cache hits.
A child changing model/system prompt is an explicit configuration change; identity/history continue to be preserved, without requiring the new configuration's complete prefix
to equal the old configuration. Tests introduce no business state and do not change desktop-continuous / web-remote-replayable boundaries.

SHR08 discovered and added to regression: Core correctly marks the last tool message, but when AI SDK merges consecutive tool
messages it retains only the first message's providerOptions, causing the cache marker at a batch tail to be lost.
The adapter maps that marker to the corresponding tool-result part's providerOptions, preserving the original breakpoint position;
it does not change Core history, tool-result bodies, or provider protocol. Wire unit tests cover single/multiple results, error results,
cache positions in batch middles/tails, and TTL, while Desktop's two projections continue forcing per-request assertions.

### Single-Field Updates and SendMessage State Boundaries

Accept SHR09: model/provider remain unchanged while only reasoning, prompt, and tools change separately. After each save,
the next parent round's spawn and a completed child's SendMessage resume both use the new field, with other fields retaining original values.
Resume preserves agentId, childSessionId, and complete history; reasoning-only changes reuse model-change records,
while prompt/tools-only changes add no model divider. Desktop saves from the real Settings form and accepts through provider requests
and read-only persistence assertions; Core cases construct the three fields independently to avoid multiple changes masking each other.

Accept SHR10: SendMessage configuration depends on target state, not merely on the call name.

```text
Parent T1 snapshot v1 -> child A running (v1)
Save v2 -> parent T2 snapshot v2
  +-- SendMessage -> A still running: deliver only the message; later child requests remain v1
  +-- spawn B: use v2
  `- A ended -> SendMessage resume A: preserve identity/history, use parent T2's v2
Save v3 again inside parent T2 -> that round's terminal resume still uses v2; only parent T3 can use v3
```

Test isolation: timing, model responses, and faults may be controlled only with test files, provider fixtures, and existing port injection.
Do not add test-environment judgments, marker branches, wait hooks, test RPCs, or test-only public interfaces to production src.
Test-side control must not introduce production test entry points or dependencies.
