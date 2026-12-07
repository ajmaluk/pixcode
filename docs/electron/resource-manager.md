# Resource Manager

> Supersedes the old "Process Monitor". This is the current fact document; the old process-tree view and `GetProcessMetrics` channel are deleted.

## Feature Overview

The desktop provides two **Resource Manager** entries, both opening the same independent singleton window: the macOS native menu bar's Help menu and the question-mark help menu at the top-right on all desktop platforms (`WorkspaceHelpMenuButton`, added 2026-09-11 — Windows/Linux have no native menu bars and the Windows self-drawn title-bar arrow menu is retired, so Windows previously had no entry). The Web end does not render that menu item (`isDesktop` is injected by the mount point; see `docs/windows-caption-help-menu.md`). The window top has four tabs: **CPU**, **Memory**, **Storage**, and **Network** (2026-09-10 ruling: storage management moved here wholesale from the settings page).

- **CPU / Memory tabs**: display PixCode's CPU or memory usage in real time with identical layouts, swapping only metric cards and list metric columns to the current tab's metric. Switching to the "Storage" or "Network" tabs stops CPU/memory 1s polling.
- **Storage tab**: disk usage of the local `.pixcode` data directory, aggregated by volume, broken down by category, drillable and cleanable. A `Clean all` action batches every cleanable category on the selected volume into one destructive confirmation and one rescan; sessions, tool outputs, configuration, credentials, runtimes, preinstalled tools, and today's logs remain protected. Product and implementation details are in `docs/settings-storage-management.md`; the "Storage Tab Data Path" below covers only wiring related to this window.

CPU / Memory tab content:

- Two metric cards on the left: **CPU** and **Memory**. Each has a dual-layer progress bar — **grey** for whole-machine total usage and **colored (brand)** for PixCode's own usage; numbers display PixCode usage and whole-machine usage.
- The right side lists processes in four groups, each showing subtotals and expandable to each process's name, PID, CPU, and memory:
  - **Base services**: Electron main, GPU, all renderers (including DevTools / WebContentsView), window-scoped Hosts (utility), Host-derived non-Agent subprocesses (terminal shells, etc.), Agent CLI processes themselves, and other Electron utilities (network service, etc.).
  - **Task processes**: Agent-derived non-plugin process trees, such as Bash, PowerShell, Node, Python, and build commands. Their usage depends on user tasks and displays independent CPU / memory subtotals; judgment is not by executable filename, and concrete task/session ownership is not inferred.
  - **Built-in plugins**: MCP subprocess trees of official-marketplace (`pixcode-plugins-official`) plugins — currently `browser-use` (`node_repl` + plugin host) and `computer-use`.
  - **Community plugins**: all remaining MCP subprocess trees — third-party marketplace plugins and user-custom MCP (`custom`).

**Network tab**: observes local Main, Host, App Renderer, and CLI HTTP(S) requests and WebSocket connections only while the Resource Manager window lives, collecting no body text. Window close cancels listening and releases records; concrete boundaries, proxy compatibility, and acceptance are in [Network Request Observation](resource-manager-network.md). Disk usage is the "Storage" tab.

## Storage Tab Data Path

This window by design connects to no RPC / MessagePort (see `preload/resourceManager.ts`), so the storage service does not go through Window Hosts; instead the **main process holds the sole `StorageService` instance** (the `@pixcode/services` storage module), with traversal in `worker_threads` (entry `main/storageScanWorker`) not blocking the main event loop; this does not conflict with "main must not start external processes for sampling", since disk scanning is only fs traversal.

```
Resource Manager Renderer            preload (window.resourceManager.storage)        Main
  │ switch to Storage tab → startScan() ──────► ipc invoke StorageStartScan ─────────────────► resourceManagerStorage.ts
  │                                                                                   │ lazily create StorageService (Worker runner)
  │◄─ subscribeScanProgress ◄──────── ipc on StorageScanProgress ◄────────────────── │ onScanProgress → webContents.send
  │ switch away / close window → cancelScan(jobId) ─► ipc invoke StorageCancelScan ────────────────► │ window closed also cancels the latest job
  │ clean({rootId,categoryId}) ─────► ipc invoke StorageClean ─────────────────────► │
  │ revealPath(abs) ────────────────► ipc invoke StorageRevealPath ────────────────► │ validate path inside data root → shell.showItemInFolder
```

- Channels: `PlatformChannels.StorageStartScan / StorageCancelScan / StorageGetSnapshot / StorageClean / StorageRevealPath` (invoke), `StorageScanProgress` (main → renderer push).
- Types: `packages/shared/src/storage.ts` (`StorageUsageSnapshot`, `StorageManagementBridge`, etc.), shared by services / main / UI.
- UI: `packages/ui/src/resource-manager/storage/*`, `useStorageUsage({ bridge, enabled: tab === "storage" })`.

## Calibers

- **CPU uniformly uses whole-machine normalized percentages**: `100%` = all logical cores of the whole machine fully occupied. The left grey bar is busy/total between two `os.cpus()` samples; PixCode usage = the sum of all process rows' CPU; process rows use the same caliber, so group subtotals and totals add directly. The old process monitor displayed macOS by Activity Monitor (single core = 100%); this version no longer follows that.
  - Electron's own processes come from `app.getAppMetrics().cpu.percentCPUUsage`: darwin / win32 are already whole-machine caliber; on linux Chromium returns single-core caliber, divided by logical core counts before snapshot entry (`normalizeElectronCpuToMachinePercent`).
  - External processes (Agent / MCP / terminals) are computed by Host-side samplers as `Δcputime / Δwall / logical core count`, with first samples lacking differential baselines and CPU recorded as 0.
- **Memory**: Electron processes use `workingSetSize`; external processes use RSS (macOS/Linux) or WorkingSet (Windows). Whole-machine total is `os.totalmem()` and whole-machine used is `total - os.freemem()` (on macOS the same caliber as `top`'s PhysMem used, including file caches).
- Shared memory between Chromium processes is double-counted, consistent with Task Manager / Activity Monitor process lists, without deduplication.
- Remote workspaces' (SSH/WSL/Docker/Server) Agents run remotely, outside local observability, and are not displayed.

### Task Process Classification (2026-11-06)

The `resource-manager` module registers existing Host sampling files and Resource Manager UI, with public metric types still in shared and UI injection interfaces declared by `contract.ts`. Host samplers are classification's sole owner. Following current OS process tables and nearest-known-ancestor recursive attribution, only
Agents' non-root, non-plugin descendants move from `base` to `task`; `groupKey/groupLabel` remain `cli`.
Shared types and Host response schemas accept `task` simultaneously; Main still merges snapshots by PID and totals all rows; the UI
groups only by category, with task rows showing names, PIDs, and current metrics without internal `cli` labels.

```text
Host → Agent root process                 → base
             ├─ Bash → Node/Python → task
             └─ MCP root → descendants       → builtin-plugin / community-plugin
OS sampling → Host classification → Main merge and totals → UI four-group subtotals
```

- Classification adjustments change no CPU normalization, RSS/WorkingSet, sampling frequency, cancellation, or cache lifecycles.
- PixCode total usage still includes task processes; the four groups are mutually exclusive with each PID counted once.
- Known roots of MCP and Host-managed built-in plugins take priority over inherited Agent attribution, with plugin descendants still belonging to their plugins.
- Scope remains local; Web/phone add no Resource Manager entries. Sampling boundaries for ordinary descendants losing traceable parent-child relationships are unchanged.
- Acceptance: Resource Manager CPU/memory pages both display four groups with independent collapsing; real background Bash artifact PIDs appear in
  `task` with memory above 0, Agent roots remain `base`, totals equal the sum of all process rows, and processes disappear from groups after exit.
  Desktop narrow/wide windows, PixCode Light/Dark, and Chinese/English follow existing grouping layouts.
- Regression entries: `resource-manager.test.ts` and existing background Bash `BGV01`; classification/plugin boundaries additionally verify with real
  OS process-tree sampling scenarios, without restoring App business unit tests.

This round's verification (2026-11-06):

- macOS desktop: two Resource Manager cases passed, with four-group display and Chinese/English, 640/1200px, and PixCode Light/Dark screenshots in
  `packages/desktop/.e2e-artifacts/desktop-e2e-20261106124135492-p16677-ea39ec4b7c7a7d20`.
- Real background Bash: targeted `BGV01` passed, including task-process readings, independent collapsing, Agent classification, totals, and exit removal;
  evidence in `packages/desktop/.e2e-artifacts/desktop-e2e-20261106124345420-p26153-139649c7017a716b`. The same directory saves real OS
  process-tree sampling scripts and results covering Bash/Node descendants, both plugin-tree classes, and Host direct subprocesses across 8 PIDs.
- Type checks, E2E type checks, Lint (existing warnings retained, no Hooks diagnostics in this round's Resource Manager files),
  architecture checks, 61 architecture engineering checks, and affected engineering checks (346 passed / 1 skipped) passed.
- Windows/Linux desktops were not actually run; phone/Web have no such feature entry. The first round's command-line filtering did not take effect, additionally executing to
  BGV04 sub-session cold recovery before aborting; that round is not recorded as a complete background Bash suite pass, closing finally on targeted BGV01 only.

## Architecture

```
Resource Manager Renderer         Main (Electron)                 Window Host (utility)                 Agent CLI
   │ 1s polling                          │                                 │                                    │
   │─ invoke GetResourceUsageSnapshot ►│                                 │                                    │
   │                                  │─ ResourceUsageSnapshotRequest ─►│  (fan-out to each live Host,          │
   │                                  │   {requestId}                   │   900ms timeout, last results on timeout)        │
   │                                  │                                 │─ async ps / /proc / CIM ────┐        │
   │                                  │                                 │◄───────────────────────────┘        │
   │                                  │                                 │─ request process/childProcesses ───►│
   │                                  │                                 │◄─ {processes:[{pid,serverName,     │
   │                                  │                                 │     mcpSource,pluginName?}]}        │
   │                                  │                                 │  attribute by Host subtree: agent / mcp roots   │
   │                                  │◄─ ResourceUsageSnapshotResult ──│                                    │
   │                                  │   {requestId, processes[]}      │                                    │
   │                                  │ + app.getAppMetrics()           │                                    │
   │                                  │ + os cpu/mem totals               │                                    │
   │                                  │ + Agent registry fallback (unsampled=0)    │
   │◄──────── ResourceUsageSnapshot ──│                                 │                                    │
```

### Read-Only Sampling Lifecycle and Regression Constraints

- The Main Resource Manager window is sampling start/stop's sole owner: enabled after CPU/memory pages mount; disabled on switching to Storage pages, window close, or renderer exit. Queries while disabled or from other windows must not send requests to Hosts.
- Each Host has at most one in-flight sampling round. Main's 900ms display-wait timeouts return only caches without appending sampling; next rounds are allowed only after completion. On disable, in-flight requests cancel by requestId, and late results must not write back caches or projections. Hosts save no sampling queues.
- `process/childProcesses` is an observation request: it queries only already-existing runtimes with storage ready, without waiting for migrations or starting processes; failures, timeouts, and cancellations affect only that query, publishing no runtime faults, reclaiming no processes, and refreshing no business idle timers. Ordinary business RPC watchdogs keep original semantics.
- Hosts propagate cancellation to process-table reads and CLI queries; cancellation terminates only auxiliary commands created by this sampling round, never observed Agents/MCPs. Late results after Linux file reads complete must also be discarded.
- Sampling covers only local processes, creates no remote connections, and changes no desktop continuous / phone replayable business-message recovery boundaries.

```text
CPU/memory pages → Main enables → single-round Host sampling → OS process table + CLI observation
Page switch/window close → Main disables → cancel(requestId) → cancel IO/queries, discard late results
CLI observation timeout → no mapping this round; Agent lifecycles and business idle timers unchanged
```

Acceptance: zero queries unopened; slow sampling does not backlog; page switches/window closes cancel in-flight work with no further queries; reopening receives no old results; business requests remain executable after observation timeouts; observation success or suspension extends no mcp-status idle lifetimes.

### Why This Layering

- **The main process must not start external processes for sampling** (historical bug: synchronous `ps` / PowerShell once froze the whole App; async `execFile`'s CreateProcess stage likewise blocks main). External processes' CPU/memory therefore sample asynchronously inside **Window Hosts (utility processes)**, only when Resource Manager windows issue requests; after window close, Hosts have no periodic overhead.
- **Only the CLI knows plugin attribution**: MCP subprocesses are launched by Agent CLIs, with `PIXCODE_PLUGIN_ID` / server names / `source.kind` all in CLI memory; the existing `process/mcpTelemetry` channel deliberately carries no pids for telemetry desensitization. A pure in-memory, I/O-free protocol request `process/childProcesses` is therefore added for Hosts to map pids to plugins.
- **Hosts perform process-tree attribution**: Hosts are Agents' parent processes, and one `ps -axo pid=,ppid=,rss=,cputime=,comm=` (darwin) / `/proc/*/stat` + `/proc/<pid>/status` scan (linux) / `Get-CimInstance Win32_Process` (win32) covers all Host descendants. Each descendant attributes by "nearest known ancestor": MCP root pids → corresponding plugins; Agent root pids → base-service `cli`, with their non-plugin descendants → task processes `task`; unattributed → base-service `host` subprocesses.
- **Main only merges**: `app.getAppMetrics()` (Electron processes) + system totals + Host reports; Agents known in the registry but not yet Host-reported still appear in lists (`sampled=false`, metrics 0), guaranteeing topology visibility that E2E also depends on.

### Data Types (`packages/shared/src/protocol.ts`)

```ts
type ResourceUsageCategory = "base" | "task" | "builtin-plugin" | "community-plugin";

interface ResourceUsageProcess {
  pid: number;
  name: string; // pixcode-main / pixcode-renderer-main / pixcode-agent-<provider>-<ws> / MCP server name / command name
  category: ResourceUsageCategory;
  groupKey: string; // base: main|gpu|renderer|host|cli|utility; plugins: plugin name or MCP server name
  groupLabel: string; // group display name (plugin name / server name)
  cpuPercent: number; // whole-machine normalized
  memoryBytes: number;
  sampled: boolean; // false = topology known only, metrics not yet sampled
}

interface ResourceUsageSnapshot {
  sampledAt: number;
  logicalCpuCount: number;
  system: { cpuPercent: number; memoryTotalBytes: number; memoryUsedBytes: number };
  app: { cpuPercent: number; memoryBytes: number }; // = sum of processes
  processes: ResourceUsageProcess[];
}
```

### Protocol Additions (`packages/shared/src/pixcode-protocol/index.ts`)

- `pixcodeProtocolMethods.processChildProcesses = "process/childProcesses"`, params `{}`.
- Result `pixcodeProcessChildProcessesResultSchema`: `{ processes: Array<{ pid, serverName, mcpSource: "builtin"|"plugin"|"custom", pluginName?: string }> }`.
- CLI implementation: `McpTelemetryTracker.listProcesses()` directly reads registered connections' `process.pid`, `serverName`, and `mcpSource`; `pluginName` resolves from `plugin:<name>:<key>` namespaces or official plugins' `hostMcpServerNames` (`node_repl` → `browser-use`). No I/O is performed.

### main ↔ host Messages

- main → host `HostMessageTypes.ResourceUsageSnapshotRequest { requestId }`.
- host → main `HostResponseTypes.ResourceUsageSnapshotResult { requestId, sampledAt, processes: HostResourceUsageProcess[] }`, where `HostResourceUsageProcess = { pid, name, category, groupKey, groupLabel, cpuPercent, memoryBytes }`.
- Validation lives in `packages/shared/src/validation.ts`'s `hostIncomingMessageSchema` / `hostResponseMessageSchema`.

### Host-Side Sampling (`packages/services/src/process/processResourceSampler.ts`)

- `readProcessResourceTable()`: asynchronously reads whole-machine process tables per platform as `{ pid, ppid, rssKb, cpuTimeMs, command }`, timing out at 3s (win32 5s) and returning `undefined` on failure (skipping the round without throwing).
- `createProcessResourceSampler()`: saves each pid's previous-round `cpuTimeMs` and timestamps, outputting whole-machine-caliber `cpuPercent`; baselines auto-evict after pids disappear.
- `attributeHostProcessTree()` (pure function): inputs process tables, Host pids, Agent lists (pid/workspacePath/provider), and each Agent's MCP subprocess mappings, outputting `HostResourceUsageProcess[]`.

The Host entry `packages/desktop/src/host/hostResourceUsage.ts` chains those three with `IPixCodeAgentService.collectLocalRuntimeChildProcesses()`, replying with results on requests.

## Architecture Governance Decision Record

Recorded per `.agents/skills/architecture-governance` requirements (written after implementation, as process catch-up):

```text
owner:            main-process resourceManagerWindow (Host / Agent pid registry + snapshot merging);
                  external-process metrics' transient facts held by Window Host samplers (cputime differential baselines);
                  MCP subprocess ↔ plugin mappings held only by CLI McpTelemetryTracker
command path:     renderer invoke GetResourceUsageSnapshot → main buildResourceUsageSnapshot
                  → HostMessageTypes.ResourceUsageSnapshotRequest → host createHostResourceUsageResponder
                  → CLI process/childProcesses (pure in-memory)
derived views:    ResourceUsageSnapshot (main merging Electron metrics + system totals + Host reports);
                  UI groupResourceUsage only groups/sorts/formats, holding no metric state;
                  main's lastHostResults is a timeout-fallback cache, not a second fact source
ordering:         at most one in-flight sampling round per Host; Main timeouts return caches reusing original requestIds, Hosts do not queue;
                  active requests' late replies may update caches, cancelled replies are discarded; pid reuse rebuilds baselines on command changes / cputime regressions
idempotency:      requests are side-effect-free and arbitrarily replayable; Hosts maintain no timers, with zero overhead after window close
delivery:         desktop-only (independent BrowserWindow + dedicated preload); no conversation continuous / replayable paths connected
reuse decision:   services/process/processTreeSnapshot.ts not reused (synchronous spawnSync designed for app quit, different columns)
                  nor CLI mcp/process-memory.ts (5-minute memory telemetry, Windows tasklist only) — sampling needs async, cputime,
                  and Host execution, three distinct responsibilities; PowerShell CIM command formats resemble processTreeSnapshot's as known duplication
contracts/spec:   packages/shared protocol.ts / channels.ts / validation.ts / pixcode-protocol; this document;
                  desktop, services, ui, CLI four unit-test groups + e2e resource-manager.test.ts
```

## File List

| File                                                                                                    | Responsibility                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `desktop/src/main/resourceManagerWindow.ts`                                                             | Singleton window, Host / Agent process registry, `buildResourceUsageSnapshot()`, system CPU differentials           |
| `desktop/src/main/resourceManagerHostSampling.ts`                                                       | main → Host sampling fan-out: requestId correlation, 900ms timeouts, previous-round result fallback                 |
| `desktop/src/main/resourceManagerProcessNames.ts`                                                       | Display names for non-BrowserWindow renderers (WebContentsView / DevTools / webview)                                |
| `desktop/src/main/desktopHostProcess.ts`                                                                | Forwards `ResourceUsageSnapshotResult`; `requestHostResourceUsage()` fan-out                                        |
| `desktop/src/host/hostResourceUsage.ts`                                                                 | Host-side sampling + attribution + replies                                                                          |
| `desktop/src/preload/resourceManager.ts`                                                                | Exposes `window.resourceManager.getSnapshot()` and `window.resourceManager.storage` (StorageManagementBridge)       |
| `desktop/src/main/resourceManagerStorage.ts`                                                            | Storage tab IPC surface: holds StorageService, progress pushes, window-close cancellation, path-location validation |
| `desktop/src/main/storageScanWorker.ts` / `storageScanWorkerClient.ts` / `storageScanWorkerProtocol.ts` | Scan Worker entries and ScanRunnerPort implementations                                                              |
| `ui/src/resource-manager/storage/*`                                                                     | Storage tab UI (disk cards, category lists, details, cleanup confirmation) and `useStorageUsage`                    |
| `desktop/src/renderer/resource-manager.html` / `src/resource-manager.tsx`                               | Independent renderer entries mounting `@pixcode/ui`'s `ResourceManagerApp`                                          |
| `ui/src/resource-manager/ResourceManagerApp.tsx`                                                        | Window UI (metric cards + grouped lists), components inside `packages/ui` for Tailwind scanning inclusion           |
| `ui/src/resource-manager/resourceUsageView.ts`                                                          | Grouping aggregation and formatting pure functions                                                                  |
| `services/src/process/processResourceSampler.ts`                                                        | Cross-platform process-table reads, CPU differentials, process-tree attribution                                     |
| `services/src/pixcode-agent/pixcodeAgentService.ts`                                                     | `collectLocalRuntimeChildProcesses()`                                                                               |
| `shared/src/protocol.ts` / `channels.ts` / `validation.ts` / `pixcode-protocol/index.ts`                | Types, IPC channels, host message schemas, CLI protocols                                                            |
| `apps/pixcode-cli/.../mcp/telemetry.ts` / `pixcode-protocol/server.ts`                                  | `listProcesses()` and `process/childProcesses` handling                                                             |

## UI Details

- Top tabs use `Tabs variant="line"` (the same capsule triggers as settings-page plugin tabs), test ids `resource-manager-tab-{cpu|memory|storage}`; CPU by default.
- Windows are 900×600 with system default title bars; themes and font sizes follow main windows' `localStorage` (`pixcode-theme` / UI font size), with languages using `PixCodeIntlProvider` local preferences.
- Metric cards: `bg-card border-card-border rounded-xl`; progress-bar bases `bg-surface-hover`, whole-machine segments `bg-foreground-subtlest/40` (grey), PixCode segments `bg-brand` (colored).
- Grouping: four groups in fixed order (base services / task processes / built-in plugins / community plugins), group headers showing process counts, CPU subtotals, and memory subtotals; empty groups display "No processes yet". All four groups expand by default and collapse independently; expansion state lives only in components.
- List rows: names (`font-medium`, `title` as complete names), PIDs (`font-mono`), CPU, memory; unsampled rows display `—` for CPU/memory.
- Refresh frequency 1s; requests are serial (no stacking before previous rounds return).
- Without `window.resourceManager` bridges, "Resource Manager interface unavailable" displays.

## Tests

- Unit tests: `desktop/test/resourceManagerWindow.test.ts` (snapshot merging, Agent fallback, linux CPU normalization, system CPU differentials), `services/test/processResourceSampler.test.ts` (three-platform parsing, CPU differentials, tree attribution), `ui/test/resourceUsageView.test.ts` (grouping aggregation/formatting), CLI `mcp-telemetry.test.ts` (`listProcesses`).
- E2E: `desktop/test/e2e/resource-manager/storage/resource-manager-storage.test.ts` — Storage tab scanning / drill-down / safe and confirm cleanup / log retention for the current day (SM-01~05).
- E2E: `desktop/test/e2e/resource-manager/processes/resource-manager.test.ts` — menu window opening, default CPU tab four-group visibility, memory-tab metric-card switching, `pixcode-main` and `pixcode-agent-*` rows appearing, Agent rows with `memoryBytes > 0` after Host sampling. Existing E2E helpers depending on the process monitor now read `window.resourceManager.getSnapshot().processes`.
