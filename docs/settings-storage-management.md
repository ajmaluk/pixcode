# Storage Management Planning

> Bash outputs prioritize writing system tmp, reusing `cli/exec` when directories unavailable. This page's statistics still cover existing `.pixcode` data roots only: tmp outputs temporarily excluded from usage figures without cleanup entries; historical and degraded `cli/exec` continue entering tool outputs and temporary caches. File reading and opening entries use actual output paths unaffected by statistical scopes. Path contracts see `tmpdir-storage-paths-spec.md`.

> Status: **Implemented (2026-09-10)**. Decision records see §8, implementation landing points §11. Location: **Resource Manager windows → "Storage" tabs** (2026-09-10 decision: wholly migrated from settings pages' "Data & Statistics" into Resource Manager alongside CPU / memory; settings pages no longer have entries). Windows' own architecture see `docs/electron/resource-manager.md`.

## 1. Background and Current State

### 1.1 User Needs

After opening sections immediately begin computing PixCode's disk usage, displaying:

- How much space `.pixcode` occupies on each disk (volume);
- Each disk's data split by category (databases, logs, traces…), each category drillable into details;
- Cleanable categories (e.g. model-call traces) provide cleanup actions.

### 1.2 Historical Baggage: Data Roots Actually Number Two

Apps allow setting "data storage paths" (`setting.json.dataBaseDir`), but **only app-side `v2` follows**, agent-side data always staying in user home directories. Current facts:

| Writers                                                         | Root resolution                                                                                                                         | Follows "data storage paths"? | Code                                                                               |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------- |
| app services (host processes)                                   | `{dataBaseDir}/.pixcode`, default `~/.pixcode`                                                                                          | Yes                           | `packages/services/src/paths.ts` `getPixCodeDataRootDir()`                         |
| Migration when "data storage paths" switch                      | Copies only `.pixcode/v2`, copying not moving                                                                                           | —                             | `packages/services/src/paths.ts` `copyDataDirectory()`                             |
| Credential system keys when switching                           | After copying Main registers current keys into `{new root}/.pixcode/v2/credentials.json` system entries; failures leave paths unchanged | —                             | `packages/services/src/setting/settingService.ts` `updateDataBaseDir()`            |
| pixcode-cli (agent processes)                                   | `~/.pixcode/cli/config.json`'s `storage.dir`, default `~/.pixcode`; apps **do not issue** `PIXCODE_STORAGE_DIR`                         | No                            | `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts:184`                    |
| Model-call traces model-io                                      | Directly `homedir()/.pixcode/cli/{debug,rollout}`                                                                                       | No (hardcoded)                | `apps/pixcode-cli/packages/adapters/src/model/runner-debug.ts` `getModelIOBaseDir` |
| hooks trust stores / subagents / skills / commands              | Read `~/.pixcode/cli/config.json`'s `storage.dir`                                                                                       | No                            | `packages/services/src/hooks/hooksService.ts:153-173` etc.                         |
| Computer Use Helper, log exports' references to cli directories | `homedir()/.pixcode/...`                                                                                                                | No (hardcoded)                | `packages/desktop/src/main/exportLogs.ts:34-48`                                    |
| `v2/setting.json` itself                                        | Always written in real HOME (bootstrap files)                                                                                           | Deliberately not following    | `packages/services/src/setting/settingService.ts:36-46`                            |
| GLM providers' workspace configuration directories              | `getDataBaseDir()/.pixcode/cli/...`, coexisting with above CLI reading `~/.pixcode/cli` two calibers                                    | Yes                           | `packages/services/src/paths.ts:295-299, 355-362`                                  |
| Trace viewers reading model-io                                  | Scan both `homedir()` and `dataBaseDir`                                                                                                 | Reads both                    | `packages/services/src/pixcode-agent/modelTrajectoryFileTail.ts:16-22`             |

Credential system keys' registration order, rejection conditions, and exception boundaries see [System Credential Storage Specification](plans/2026-10-29-system-credential-storage.md#data-storage-path-switching-2026-11-12).

Conclusion: storage management must scan two roots simultaneously:

```text
R1 = ~/.pixcode                       (always exists: cli/, agents/, computer-use/, old v2 copies…)
R2 = {dataBaseDir}/.pixcode           (exists only when data storage paths set and ≠ HOME: v2/, workspace/, export-log/, feedback/…)
```

This phase only **truthfully displays** two roots without fixing splits themselves; whether CLI follows `dataBaseDir` is independent design decisions (see §8). Note existing E2E `conversation-session-configurable-data-directory.test.ts` explicitly asserts "after switching, `{custom}/.pixcode/cli` does not exist and `~/.pixcode/cli/db/db.sqlite` remains", i.e. currently intentionally retained product boundaries.

### 1.3 Real-Machine Directory Census (2026-09-10, development machines, 25 GB total)

| Path                                                                                                                                                                    | Size     | Writers / uses                                                                              | Category                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `cli/db/backup`, `cli/db/backups`, `cli/db/*.bak`, `cli/db/*.backup-*`                                                                                                  | ≈6 GB    | CLI library pre-migration backups                                                           | Backups                                                                   |
| `cli/db/db.sqlite(+wal/shm)`                                                                                                                                            | 0.77 GB  | CLI session/task libraries (in use)                                                         | Session records and databases                                             |
| `backup/*` (session-projects, before-\*-restore…)                                                                                                                       | 7.2 GB   | Script/migration backups including cli-db and v2 full copies                                | Backups                                                                   |
| `v2/dev/stdio-traffic`                                                                                                                                                  | 2.4 GB   | Development stdio protocol captures (`pixcodeStdioTapDevConfig.ts`)                         | Development diagnostic captures                                           |
| `v2/migrations`, `v2/backup`, `v2/*.bak`, `v2/setting.json.corrupt-*`, `v2/config.json.pre-*`                                                                           | ≈0.8 GB  | Pre-migration snapshots / damaged-file archives                                             | Backups                                                                   |
| `v2/acp-config`, `v2/acp-traffic-proxy`, `v2/acp-auth`                                                                                                                  | ≈0.8 GB  | Retired ACP runtime directories (exportLogs already skips retired directories)              | Development diagnostic captures / configuration                           |
| `cli/debug` (development), `cli/rollout` (production)                                                                                                                   | 1.35 GB  | Model-call traces model-io JSONL                                                            | Model-call traces                                                         |
| `cli/agents/sess_*`                                                                                                                                                     | 0.94 GB  | subagent run products                                                                       | Tool outputs and subagent products                                        |
| `cli/exec`                                                                                                                                                              | 0.65 GB  | Bash tools' persisted outputs (tmpdir closure specifications)                               | Command outputs and temporary caches                                      |
| `cli/plugins/{cache,data,marketplaces}`                                                                                                                                 | 0.62 GB  | Plugin caches and data                                                                      | Agent runtimes and plugins                                                |
| `cli/artifacts`, `cli/image-cache`                                                                                                                                      | 0.64 GB  | Tool-result archives, image caches                                                          | Tool outputs and subagent products / Command outputs and temporary caches |
| `lite/releases/*`, `bundled-agents/*.tgz`, `agents/{claude-code,opencode,codex,gemini-cli}`, `computer-use/*`                                                           | ≈2.2 GB  | CLI runtime release packages, built-in external agents, CUA Helper apps                     | Agent runtimes and plugins                                                |
| `export-log`, `export-log-stage`, `feedback`                                                                                                                            | ≈1 GB    | Log-export results / abnormal residual staging / feedback packages                          | Exports and feedback packages                                             |
| `v2/logs`, `cli/log`, `logs`, `agent/logs`, `v2/crash`                                                                                                                  | ≈0.15 GB | app logs (14-day rotation), CLI logs (7-day rotation), legacy logs, crash captures          | Logs and crash reports                                                    |
| `v2/sessions`, `v2/session-bindings`, `v2/checkpoints`, `agent/sessions` (legacy)                                                                                       | ≈0.2 GB  | Session snapshots / bindings / checkpoints (`agent/` legacy residue → Other)                | Session records and databases                                             |
| `v2/*.sqlite*` (tasks-index, automation, task-index)                                                                                                                    | ≈20 MB   | app task indexes / automation libraries (in use)                                            | Session records and databases                                             |
| `v2/*.json`, `cli/config.json`, `security`, `v2/certs`, `v2/provider`, `cli/models`, `cli/memories`, `cli/workflows`, `commands`, `skills`, `agents/*.md`, `workspace/` | Small    | Configurations, credentials, memory, default conversation workspaces (including user files) | Configurations, credentials, and workspaces                               |

Census conclusion: the real bulk is "Backups", "Development Diagnostic Captures", and "Model-Call Traces" three categories, over 80%, all cleanable.

#### 1.3.1 Verification Results for Easily Confused Directories

| Directory                          | Writers                                                                                 | Content                                                                                                                                                                                                                              | Read back?                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cli/artifacts/<sess>/`            | `apps/pixcode-cli/packages/adapters/src/storage/index.ts` `createNodeToolArtifactStore` | **Not user attachments**. Tool-result archives: overlong Bash outputs (`.txt`), Edit/Write before/after modification snapshots with structuredPatch (`.json`), screenshots (`.png`), referenced via `pixcode-artifact://<sess>/<id>` | Yes: file-change checkpoint summaries/rollbacks (`cold-file-change-summaries.ts`), later turns referencing historical media attachments (`prompt-input.ts`), UI viewing complete tool outputs                                                                                                                      |
| `cli/agents/<sess>/<agent>/`       | `apps/pixcode-cli/packages/core/src/subagent/runner.ts`                                 | subagent run products: `metadata.json`, `output.txt`, `task.output`, `transcript.jsonl` (single files up to 64 MB)                                                                                                                   | Yes: resume reconciliation, subagent session queries, post-cold-recovery SendMessage reading same-directory `metadata.json` by parent transcripts' recorded `outputFile`; pre-upgrade old Agent parts read by resume reconciliation and sub-session queries via receipt `output_file` or configuration directories |
| `cli/sessions/<sess>/workflows/`   | `script-workflow-tool-port.ts`                                                          | In-session generated workflow scripts                                                                                                                                                                                                | Within sessions                                                                                                                                                                                                                                                                                                    |
| `v2/sessions/<hash>/<taskId>.json` | `packages/services/src/paths.ts` `getLegacyTaskSessionSnapshotPath`                     | Old-format task snapshots; **still in use**: `readLegacyTaskSnapshot` fallback reads; Claude native session imports (`persistImportedClaudeTask.ts`) still write here                                                                | Yes                                                                                                                                                                                                                                                                                                                |
| `agent/sessions/`, `agent/logs/`   | Current code has no writers (2026-04/05 ACP-era residue)                                | Legacy session JSON/JSONL                                                                                                                                                                                                            | No                                                                                                                                                                                                                                                                                                                 |

## 2. Goals / Non-Goals

Goals:

- Add settings sections "Storage Management", asynchronously scanning two data roots on open, summarizing by disk (volume) split by category, showing progress during scans.
- Each category drillable into details (subdirectories / files, sizes, owning roots).
- Cleanup actions for cleanable-marked categories with confirmations and result feedback.
- Category rules are single sources of truth (services-layer catalogs), unit-test covered.

Non-goals:

- No module write-path changes; no fixing "CLI not following data storage paths" (§8 separate items).
- No automatic scheduled cleanup or quota alerts (extensible later on the same catalog).
- No cleaning paths outside `.pixcode` (e.g. `~/.claude`, system TMPDIR).
- Mobile `/remote` and Web do not show these sections initially (§6.3).

## 3. Category Catalog

Categories are services-layer static tables `storageCatalog.ts`: each rule = `{ categoryId, root?: "home" | "dataBaseDir", pattern (root-relative path matches), cleanable, protect?: [...] }`. Matching by **longest prefix first**; unmatched entries enter "Other".

| id                    | Name                                        | Matched paths (root-relative)                                                                                                                                                                                                                                                                                                                                                          | Cleanable                                                                        | Cleanup rules                                                                                                                                               |
| --------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessionStore`        | Session records and databases               | `v2/*.sqlite{,-wal,-shm}`, `cli/db/db.sqlite{,-wal,-shm}`, `v2/sessions`, `v2/session-bindings`, `v2/checkpoints` (except pending/tmp)                                                                                                                                                                                                                                                 | No                                                                               | Via task deletion / auto-archiving, not cleaned here                                                                                                        |
| `subagentTranscripts` | Subagent products                           | `cli/agents/<sess>/<agent>/transcript.jsonl`                                                                                                                                                                                                                                                                                                                                           | Yes                                                                              | Clean only session directories **not updated within the last 24 hours** (avoiding deleting in-progress subagents' records); aggregated by session directory |
| `toolOutputs`         | Tool outputs and temporary caches           | `cli/artifacts`, `cli/agents` (except transcript.jsonl), `cli/sessions`, `cli/exec`, `cli/image-cache`, `cli/pdf-cache`, `clipboard`, `git-checkpoint-index`, `editor-icon`, `tmp`, `cache`, `v2/coding-plan-cache.json`, `v2/bots-model-cache*.json`, `v2/checkpoints/**/{pending,tmp}`                                                                                               | No (2026-09-10 decision: temporarily undeletable, pending per-item confirmation) | —                                                                                                                                                           |
| `modelTrajectory`     | Model-call traces                           | `cli/debug`, `cli/rollout`                                                                                                                                                                                                                                                                                                                                                             | Yes                                                                              | Delete all `model-io-*.jsonl`; files being written failing deletion count into `failures` without blocking                                                  |
| `devTraces`           | Development diagnostic captures             | `v2/dev`, `v2/acp-traffic-proxy`, `v2/acp-stream-diagnostics`                                                                                                                                                                                                                                                                                                                          | Yes                                                                              | Delete directory contents; retain `v2/dev/pixcode-stdio-tap.json` (switch states)                                                                           |
| `logs`                | Logs and crash reports                      | `v2/logs`, `cli/log`, `logs`, `agent/logs`, `v2/crash`, `v2/perf`, `feedback/logs`, `computer-use/run/*.log`                                                                                                                                                                                                                                                                           | Yes                                                                              | Delete **non-today** log files; `v2/crash/live`, `computer-use/run/.tokens` not deleted                                                                     |
| `backups`             | Backups                                     | `backup`, `v2/backup`, `v2/migrations`, `cli/db/backup`, `cli/db/backups`, `cli/db/*.bak*`, `cli/db/*.backup-*`, `v2/*.bak`, `v2/*.backup.json`, `v2/setting.json.corrupt-*`, `v2/config.json.pre-*`, `cli/config.json.bak-*`                                                                                                                                                          | Yes (requires secondary confirmation)                                            | Delete all                                                                                                                                                  |
| `exports`             | Exports and feedback packages               | `export-log`, `export-log-stage`, `feedback`                                                                                                                                                                                                                                                                                                                                           | Yes                                                                              | Delete all                                                                                                                                                  |
| `runtimes`            | Agent runtimes and plugins                  | `agents/<runtime>/`, `bundled-agents`, `lite`, `computer-use`, `cli/plugins` (including cache, 2026-09-10 decision undeletable)                                                                                                                                                                                                                                                        | No                                                                               | Managed by installation / update flows                                                                                                                      |
| `config`              | Configurations, credentials, and workspaces | `v2/*.json`, `v2/agent-config`, `v2/bots-runtime-locks`, `v2/certs`, `v2/acp-auth`, `v2/acp-config`, `v2/provider`, `cli/config.json`, `cli/models`, `cli/memories`, `cli/workflows`, `security`, `commands`, `skills`, `agents/*.md`, `workspace`, `mailbox`, `server`, `controller`, `launcher`, `dev-signing`, `cua-helper-dev-identity`, `perf-task-manifests`, `plugin-workspace` | No                                                                               | —                                                                                                                                                           |
| `other`               | Other                                       | Unmatched paths; after enabling custom data paths the whole `~/.pixcode/v2` old copy; `agent/` (legacy residue)                                                                                                                                                                                                                                                                        | No                                                                               | Drill-down shows specific paths, easing later rule additions                                                                                                |

Constraints:

- `cleanable` rules may delete only **paths rules themselves matched**, revalidating with `path.relative(root, target)` before deletion for no boundary crossing, rejecting symlink targets.
- Protected-file allowlists (`setting.json*`, `credentials.json`, `*.sqlite`, `*.sqlite-wal`, `*.sqlite-shm`, `v2/dev/pixcode-stdio-tap.json`) never delete in any category.
- Catalogs semantically align with `exportLogs.ts`'s existing skip lists (`RETIRED_ACP_RUNTIME_ARCHIVE_PATHS`, `HIGH_VOLUME_RUNTIME_ARCHIVE_PATHS`, `NON_LOG_STATE_ARCHIVE_PATHS`); exportLogs may reference the same catalog later, unchanged this phase.

## 4. Data Model

```ts
// packages/services/src/storage/storage.ts
export type StorageRootId = "home" | "dataBaseDir";
export type StorageCategoryId =
  | "sessionStore"
  | "subagentTranscripts"
  | "toolOutputs"
  | "modelTrajectory"
  | "devTraces"
  | "logs"
  | "backups"
  | "exports"
  | "runtimes"
  | "config"
  | "other";
export type StorageCleanability = "none" | "safe" | "confirm";

export interface StorageVolume {
  /** Same physical volumes' stable keys: stat().dev; same-dev roots merge into one disk card */
  deviceId: string;
  /** Mount points from upward traversal until dev changes: paths on mac/Linux, drive letters on Windows */
  mountPoint: string;
  totalBytes: number;
  freeBytes: number;
}

export interface StorageEntryUsage {
  relativePath: string; // root-relative
  bytes: number;
  fileCount: number;
}

export interface StorageCategoryUsage {
  id: StorageCategoryId;
  bytes: number;
  fileCount: number;
  cleanability: StorageCleanability;
  entries: StorageEntryUsage[]; // drill-down details: aggregated by rule-matched first-level paths
}

export interface StorageRootUsage {
  id: StorageRootId;
  path: string;
  volume: StorageVolume | null; // null on statfs failures, showing usage only without disk capacities
  bytes: number;
  categories: StorageCategoryUsage[];
}

export interface StorageUsageSnapshot {
  jobId: string;
  status: "scanning" | "complete" | "cancelled" | "failed";
  startedAt: number;
  finishedAt?: number;
  roots: StorageRootUsage[];
  errors: Array<{ path: string; code: string }>; // EACCES/ENOENT etc., not interrupting scans
}

export interface IStorageService {
  startScan(): Promise<{ jobId: string }>;
  cancelScan(jobId: string): Promise<void>;
  getSnapshot(jobId: string): Promise<StorageUsageSnapshot | null>;
  /** Progress events: throttled ≥300ms, payloads complete post-increment snapshots */
  onScanProgress(listener: (snapshot: StorageUsageSnapshot) => void): () => void;
  clean(params: { rootId: StorageRootId; categoryId: StorageCategoryId }): Promise<{
    freedBytes: number;
    deletedCount: number;
    failures: Array<{ path: string; code: string }>;
  }>;
}
export const IStorageService = createServiceDescriptor<IStorageService>("storage");
```

Size caliber: `lstat().size` sums without following symlinks; hard links/APFS clones may double-count; UI copy notes "estimated values".

Reuse: desktop already has telemetry-only recursive size scanners (`packages/desktop/src/main/pixcodeDataSizeScanner.ts`, running in Workers without following symlinks, called by `desktopPixCodeDataSizeTelemetry.ts`). This feature sinks it to services layers extending to "catalog-category accumulation + progress callbacks + cancellation", telemetry calling the same implementation, avoiding two directory-traversal logics.

RPC wiring follows `ISettingService` existing patterns: `packages/shared/src/channels.ts` adds `ServiceChannels.Storage` → services define descriptors and implementations → host collections (`packages/desktop/src/host/remoteConnectionServiceCollection.ts`) `.register` → `packages/client/src/remoteServiceAccess.ts` adds proxies into `IServiceAccessor` → UI calls via `useServices().storageService`.

## 5. Timing and States

```text
Renderer <StorageSection>                 Host StorageService                       FS
  │ Enter sections                                      │                                      │
  ├─ startScan() ───────────────────────────────▶│ New job(jobId, AbortController)      │
  │                                              │ Resolve roots: R1=~/.pixcode                    │
  │                                              │        R2={dataBaseDir}/.pixcode (optional)  │
  │                                              │ Per root: stat dev → find mount points upward → statfs ─▶│
  │                                              │ readdir(withFileTypes) bounded concurrency(8) ────▶│
  │◀─ onScanProgress(snapshot throttled 300ms) ────────┤ Per-item lstat → catalog.classify → accumulate   │
  │   UI: "Calculating…" + accumulated figures updating live            │                                      │
  │◀─ onScanProgress(status=complete) ───────────┤                                      │
  │ Leave sections ─ cancelScan(jobId) ────────────────▶│ abort → status=cancelled              │
  │                                              │                                      │
  │ Click "Clean" → confirmation boxes (confirm types) ─ clean() ─────▶│ Resolve targets by catalog → boundary/protection validation ──▶│ rm
  │◀─ {freedBytes, failures} ────────────────────┤                                      │
  │ toast results → startScan() again                  │                                      │
```

State constraints:

- At most one in-progress job at a time; `startScan` again first cancels old jobs (users clicking "Recalculate" or reentering sections).
- Scans/cleanup execute in host processes, all async `fs/promises`; `readdirSync`/`statSync` forbidden.
- Progress events use existing service event channels (consistent with `IUsageStatsService` etc. services' event subscriptions); UI consumes snapshots only without self-accumulating.
- This feature involves local disks only, entering no task realtime chains, touching no `desktop-continuous` / `web-remote-replayable` semantics.

Performance constraints (decision Q7: real-time refresh, performance first):

- Lifecycles bind to sections: `startScan` only on entering "Storage Management", immediately `cancelScan` on switching to other sections / closing settings pages / window blur over 60s; returning restarts. No background resident scanning.
- Traversal runs in Worker threads (reusing `pixcodeDataSizeScanner.ts` Worker forms); host main event loops receive only throttled progress; Workers all `fs/promises`, `readdir({ withFileTypes: true })` reducing stat counts, directory-level bounded concurrency (default 4, configurable), yielding `setImmediate` every N entries.
- Cancellation uses `AbortSignal`, checked per directory entry; after cancellation Workers stop immediately rather than finishing then discarding.
- On entering sections with previous `complete` snapshots in memory, first show old values rescanning in background (stale-while-revalidate), avoiding figures jumping from 0 each entry.
- Progress events ≥300ms once and only on figure changes; snapshot volumes controlled: `entries` aggregate only to rule-matched first-level paths without per-file lists.
- Cleanup likewise async bounded-concurrency deletion, UI rescanning after returns; disabling other cleanup buttons during cleanup.

## 6. UI

### 6.1 Layout (referencing user-provided screenshots)

```text
┌─ Storage Management ───────────────────────────────────────────────────────────────┐
│ Total usage 25.0 GB · Last calculated 12:03  [Recalculate]                              │
│ ┌ Disk Macintosh HD ───────────┐  ┌ Categories (currently selected disk)────────────────┐ │
│ │ ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇░░░░░░░ │  │ ▤ Backups             12.9 GB  [Clean] › │ │
│ │ PixCode usage 25.0 GB / Free 6.9 GB│  │ ▤ Development diagnostic captures      3.2 GB  [Clean] › │ │
│ │ ● Backups             12.9 GB      │  │ ▤ Model-call traces      1.4 GB  [Clean] › │ │
│ │ ● Development diagnostic captures      3.2 GB      │  │ ▤ Agent runtimes and plugins 2.2 GB         › │ │
│ │ ● Model-call traces      1.4 GB      │  │ ▤ Session and task data    1.8 GB         › │ │
│ │ ● …                            │  │ ▤ Logs and crash reports    0.15 GB [Clean] › │ │
│ │ Root: ~/.pixcode (25.0 GB)      │  │ ▤ Databases            0.8 GB         › │ │
│ └────────────────────────────────┘  │ ▤ Other              …               › │ │
│ ┌ Disk /Volumes/Data ───────────┐  └──────────────────────────────────────┘ │
│ │ …(appears only when R2 on another disk)    │                                          │
│ └────────────────────────────────┘                                          │
└───────────────────────────────────────────────────────────────────────────┘
```

- Left columns one card per volume (`bg-card border-card-border rounded-xl`); progress bars colored by category, legends descending by size; card bottoms list those volumes' roots and usage. With multiple cards clicking switches right category lists; with one no selected states shown.
- Right-column category rows: icons + names + sizes + (when cleanable) "Clean" buttons + `›`. Clicking enters detail views (second-level pages within sections, breadcrumb returns, reusing plugin details' navigation): listing `entries`, each row sizes, owning roots, "Show in file manager".
- While scanning: total usage and row figures update with progress events, top-right `Loader2` spinning; nonempty `errors` caption-prompt at bottoms "Some directories could not be read".
- Cleanup confirmations: `safe` types execute directly + toast; `confirm` types pop Dialogs, bodies explaining consequences (see §3), primary buttons red destructive semantics.
- "Clean all" batches every category marked cleanable on the selected volume into one confirmation and one rescan. Sessions/databases, tool outputs, runtimes, preinstalled tools, configuration, and today's logs remain untouched; backups are included only after the destructive confirmation.
- Narrow screens (< 900px) stack left/right columns vertically; fonts all `text-ui-*`; light/dark themes, zh/en copy complete (i18n key prefix `settings.storage.*`).
- Section registration: `settingsPageConfig.ts` in `dataAndStats` groups adds `{ id: "storage", icon: HardDrive, titleId: "settings.storage.title" }`, `settingsNavigation.ts` adding ids.

### 6.2 Category Icons

Session records and databases `Database`, tool outputs `FileOutput`, traces `Route`, captures `Activity`, logs `FileText`, backups `Archive`, exports `PackageOpen`, caches `Layers`, runtimes `Blocks`, configurations `KeyRound`, other `Folder` (lucide).

### 6.3 Multi-Client

- Desktop: full features, services registered in local hosts' service collections.
- Web / mobile `/remote`: **not shown** (decision Q5), hidden via `createSettingsPageConfig({ isDesktop })`, same gating as Computer Use.

## 7. Testing

Unit tests (`packages/services/src/storage/*.test.ts`):

- Catalog: fixture trees per-path classify correctly; longest prefixes first; unknown paths → `other`; protected files never enter cleanable targets.
- Scanner: temp-directory fixtures → per-category bytes/fileCount exact; symlinks unfollowed; EACCES records into `errors` without interrupting; after `cancelScan` no progress; two roots same dev merge into one volume, different dev two volumes (mock `stat`).
- Cleaner: deletes matched paths only; out-of-boundary paths rejected; `logs` retain today's files; `confirm` types unconfirmed do not execute (service layers have no confirmation concepts; UI tests cover); failures enter `failures`.

E2E (`packages/desktop/test/e2e/settings/settings-storage-management.test.ts`, isolated HOME seed fixtures):

| Case                     | Setup                                                                                                                                   | Action                                           | Assertion                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| SM-01 scan               | Await startup migration completion, clear isolated HOME's `backup/`, then seed 4 KiB `cli/debug`, 6 KiB `backup/`, yesterday/today logs | Open Resource Manager › Storage                  | After scans complete traces 4.0 KB, backups 6.0 KB; totals include apps' normal runtime data                       |
| SM-02 drill-down         | Same as above                                                                                                                           | Click "Model-Call Traces"                        | Details list 2 files with root `~/.pixcode`; breadcrumbs return                                                    |
| SM-03 clean safe         | Same as above                                                                                                                           | Click trace rows' "Clean"                        | No confirmation boxes; toast freed sizes; files deleted; row sizes become 0                                        |
| SM-04 clean confirm      | Same as above                                                                                                                           | Click "Backups" rows' "Clean" → cancel / confirm | Cancel deletes nothing; confirm deletes                                                                            |
| SM-08 stop on leave      | Seed many small files                                                                                                                   | During scans switch to other sections then back  | After switching away hosts receive cancel (no progress events); switching back restarts showing last results first |
| SM-09 tool outputs guard | Seed one mtime 1 hour ago, one 3 days ago `cli/artifacts/sess_*`                                                                        | Clean "Tool Outputs and Subagent Products"       | Delete only 3-days-ago directories                                                                                 |
| SM-05 logs keep today    | Same as above                                                                                                                           | Clean logs                                       | Yesterday's files deleted, today's retained                                                                        |
| SM-10 clean all          | Same as above                                                                                                                           | Click "Clean all" → confirm                      | All cleanable categories are removed in one batch; today's logs and protected data remain; one rescan              |
| SM-06 two roots          | `setting.json.dataBaseDir` points to another directory seeding `v2`                                                                     | Open sections                                    | Disk cards list two roots with respective usage; same disk still one card                                          |
| SM-07 i18n/theme         | —                                                                                                                                       | Switch en + light                                | Copy and colors correct (representative samples)                                                                   |

## 8. Decision Records (2026-09-10)

| #   | Question                                                             | Decision                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Category granularity                                                 | "Databases" and old "Session and Task Data" merge into **Session Records and Databases** (uncleanable); `cli/artifacts`, `cli/agents`, `cli/sessions` independent as **Tool Outputs and Subagent Products** (confirm-cleanable, 24h protection). Verification see §1.3.1: artifacts are not user attachments but tool-result archives                    |
| 2   | Whether command outputs and temporary caches are cleanable           | Cleanable, `confirm` with consequence explanations                                                                                                                                                                                                                                                                                                       |
| 3   | Backups and migration residue                                        | Cleanable (`confirm`), category renamed **Backups**                                                                                                                                                                                                                                                                                                      |
| 4   | `~/.pixcode/v2` old copies after enabling custom paths               | Enter **Other**, no cleanup provided                                                                                                                                                                                                                                                                                                                     |
| 5   | Client scope                                                         | Desktop only                                                                                                                                                                                                                                                                                                                                             |
| 6   | Root cause of CLI not following data storage paths                   | Not fixed this time, management only (fixing still leaves residual issues)                                                                                                                                                                                                                                                                               |
| 7   | Progress                                                             | Real-time refresh; stops on switching away, recomputes on entering; async IO, performance first (see §5 performance constraints)                                                                                                                                                                                                                         |
| 8   | Whether tool outputs / caches can be deleted (2026-09-10 supplement) | Split into two categories: **Subagent Products** = `cli/agents/**/transcript.jsonl`, directly cleanable (retaining active sessions within 24h); **Tool Outputs and Temporary Caches** = original "Tool Outputs and Subagent Products" remainder + original "Command Outputs and Temporary Caches", temporarily undeletable pending per-item confirmation |

## 9. Implementation Split (Post-Decision)

1. MR-1 `feat(storage): catalog + scanner + cleaner + IStorageService` (services layer + unit tests)
2. MR-2 `feat(settings): storage management section` (host registration, UI scanning and display, i18n, E2E SM-01/02/06/07)
3. MR-3 `feat(settings): storage cleanup actions` (confirmation boxes, toast, E2E SM-03/04/05)

Each MR first runs `pnpm architecture:check --changed`, `pnpm typecheck`, `pnpm lint`.

## 10. Code Architecture Design (per `architecture-governance` skill)

Per `.agents/skills/architecture-governance/SKILL.md` and `references/ai-guidance.md`: first decision records, then managed modules' layering and contracts, finally wiring points. Before implementation run `pnpm architecture:context storage`; after run `pnpm architecture:check --changed`, zero new violations before submitting.

### 10.1 Decision Records

```text
owner:              StorageService single instances in packages/services/src/storage (new managed modules),
                    solely holding "current scan jobs, most recent completed snapshots, cleanup-in-progress flags".
                    Renderer retains projections only (current snapshots + selected disks/categories) without self-accumulating or caching second truths.
command path:       UI <StorageSection> → useStorageUsage() → IStorageService(RPC ProxyChannel)
                    → StorageService.startScan/cancelScan/clean → ScanRunnerPort(Worker) → fs
derived views:      snapshot.roots[].categories[].entries all fold via domain pure functions from Worker-reported
                    (relativePath, bytes, mtimeMs); volume grouping folds by deviceId;
                    UI legends/progress bars/details are all snapshot projections.
ordering/idempotency: jobId monotonically increasing; startScan aborts old jobs before creating new; progress events carry jobId,
                    UI discards events with jobId ≠ current; cancelScan(jobId) no-ops for non-current jobs;
                    clean() during scans first cancels current jobs; UI re-startScan after deletion completes.
delivery:           desktop-continuous only (local disks, entering no task realtime; Web/mobile unregistered).
contracts/spec/tests: this document §3/§4/§5; storage/contract.ts + contract.test.ts;
                    packages/services/src/storage/**/*.test.ts;E2E SM-01..09.
```

Rejected forms (against ai-guidance anti-patterns):

- Renderer directly `fs` disk-scanning or self-built queues ❌ — via `IStorageService` only.
- Second directory traversers ❌ — desktop main's `pixcodeDataSizeScanner.ts` traversal logic migrates into this module's adapters, telemetry Workers importing the same implementation.
- `fs` / `path.resolve(homedir)` / timers in domain ❌ — classification, folding, cleanup plans all pure functions.
- Deep imports `@pixcode/services/src/storage/app/...` ❌ — `contract.ts` only.

### 10.2 Module Layout and Layering

`architecture-policy.yaml` adds managed modules (layerOrder semantics: earlier layers cannot import later layers):

```yaml
- id: storage
  roots: [packages/services/src/storage]
  managed: true
  requires: [shared, rpc] # if checkers report deep-import on ../descriptors.js, add services to requires moving descriptor creation to contract.ts; first architecture:check results govern
  publicEntrypoints: [packages/services/src/storage/contract.ts]
  layers: { domain: domain, app: app, adapters: adapters }
  layerOrder: [domain, app, adapters]
  owner: desktop-settings
```

```text
packages/services/src/storage/
├─ module.ts                 { id:"storage", requires:["shared","rpc"], provides:["storage-service"], publicEntrypoints:["contract.ts"] }
├─ contract.ts               IStorageService + all external types (§4) + createServiceDescriptor (≤300 lines, ≤12 methods)
├─ contract.example.ts       fake ports demonstrating "enter sections → subscribe progress → cancel → clean"
├─ contract.test.ts          contract behavior assertions (events carry jobId, cancel idempotent, clean return structures)
├─ CONTRACT.md               invariants types and tests cannot express (see 10.3)
├─ domain/                   pure functions, IO forbidden
│  ├─ storageCatalog.ts      rule tables + classify(relativePath) → {categoryId, cleanability, protected}
│  ├─ usageAggregate.ts      fold(entries) → StorageRootUsage; entries aggregate to rule-matched first-level paths
│  ├─ volumeGrouping.ts      merge multiple roots into volume views by deviceId
│  └─ cleanPlan.ts           planClean(listing, categoryId, now) → paths to delete; includes 24h protection, protected-file allowlists, out-of-boundary rejection
├─ app/                      use-case orchestration, depending on domain and ports only
│  ├─ ports.ts               ScanRunnerPort / VolumeProbePort / FsCleanerPort / RootsResolverPort
│  ├─ scanJob.ts             single-job lifecycles: jobId, AbortController, 300ms throttling, state machines
│ └─ storageService.ts createStorageService(deps: ports) → IStorageService; Emitter<snapshot>
└─ adapters/                 IO implementations
   ├─ fsWalker.ts            opendir/lstat traversal (migrated from desktop main pixcodeDataSizeScanner), bounded concurrency, AbortSignal, setImmediate yields, producing (relativePath, bytes, mtimeMs)
   ├─ volumeProbe.ts         stat().dev + upward mount-point finding + statfs → StorageVolume
   ├─ fsCleaner.ts           async bounded-concurrency rm per cleanPlan results, collecting failures
   └─ scanWorkerProtocol.ts  Worker message types and isSnapshot guards (Worker entries themselves in desktop packages)
```

Worker boundaries (keeping host event loops idle):

```text
desktop/src/host/storageScanWorker.ts   (tsup adds entry "host/storageScanWorker")
   └─ import { walk } from services/storage/adapters/fsWalker
      import { classify, fold } from services/storage/domain/*     ← pure functions runnable in Workers
      postMessage(partial snapshots) every 300ms; stop on abort messages
desktop/src/host/storageScanWorkerClient.ts  implements ScanRunnerPort: new Worker(new URL(...)) + terminate on abort
desktop/src/main/pixcodeDataSizeWorker.ts      changes to importing services' fsWalker (deleting main's duplicate traversal implementations)
```

Rationale: classification and folding complete in Workers; main threads receive only aggregated snapshots without per-file cross-thread messages; in-process tests use `createInProcessScanRunner()` directly calling the same walker + domain, guaranteeing Worker and test versions share paths.

### 10.3 Invariants for CONTRACT.md

- At most one running job at a time; `startScan` implicitly cancels old jobs.
- Progress snapshots monotonic: within jobs `bytes` only increases; `status` only scanning → complete | cancelled | failed.
- `clean` deletes only catalog-explicitly-matched `cleanPlan`-validated paths; protected allowlists never delete under any category; returned `failures` are per-path without overall exceptions.
- `entries` contain no per-file lists, only to rule-matched first-level paths; snapshot volumes independent of file counts.
- Root resolution comes from injected `RootsResolverPort` (desktop passes `homedir()` and `getDataBaseDir()`); modules read no environment variables.

### 10.4 Wiring Points (Change Checklist)

| Location                                                                                          | Changes                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `architecture-policy.yaml`                                                                        | Add `storage` managed modules (10.2)                                                                                                                                                           |
| `packages/shared/src/channels.ts`                                                                 | `ServiceChannels.Storage = "storage"`                                                                                                                                                          |
| `packages/shared/src/test-ids.ts`                                                                 | `TID_SETTINGS_STORAGE_*`                                                                                                                                                                       |
| `packages/services/src/storage/**`                                                                | New modules (10.2)                                                                                                                                                                             |
| `packages/services/src/accessor.ts`                                                               | `IServiceAccessor.storageService`                                                                                                                                                              |
| `packages/services/src/node.ts`                                                                   | Export `createStorageService` and adapters factories                                                                                                                                           |
| `packages/client/src/remoteServiceAccess.ts`                                                      | `ProxyChannel.toService<IStorageService>`                                                                                                                                                      |
| `packages/desktop/src/host/index.ts`                                                              | Assemble near `createSettingService()`: roots resolver, Worker scan runner, fs cleaner, volume probe                                                                                           |
| `packages/desktop/src/host/remoteConnectionServiceCollection.ts`                                  | `.register(IStorageService, ...)` (connection-level, machine scope; not registered to workspace-level collections)                                                                             |
| `packages/desktop/src/host/storageScanWorker.ts` + `storageScanWorkerClient.ts`                   | Worker entries and ScanRunnerPort implementations                                                                                                                                              |
| `packages/desktop/tsup.config.ts`                                                                 | Host adds `"host/storageScanWorker"` entries                                                                                                                                                   |
| `packages/desktop/src/main/pixcodeDataSizeWorker.ts` / `pixcodeDataSizeScanner.ts`                | Traversal implementations migrate into services, main sides retaining Worker entries only                                                                                                      |
| `packages/ui/src/hooks/useStorageUsage.ts`                                                        | Subscribe `onScanProgress`, `startScan` on mount, `cancelScan` on unmount/60s blur, filtering by jobId                                                                                         |
| `packages/ui/src/settings/storage/`                                                               | `StorageSection.tsx`, `StorageDiskCard.tsx`, `StorageCategoryList.tsx`, `StorageCategoryDetail.tsx`, `StorageCleanConfirmDialog.tsx`, `storageCategoryPresentation.ts` (icons/copy ids/colors) |
| `packages/ui/src/settings/settingsPageConfig.ts`, `lib/settingsNavigation.ts`, `SettingsPage.tsx` | Register `storage` sections (`isDesktop` gating)                                                                                                                                               |
| `packages/ui/src/i18n/locales/{zh-CN,en-US}.ts`                                                   | `settings.storage.*`                                                                                                                                                                           |
| `packages/desktop/test/e2e/settings/settings-storage-management.test.ts`                          | §7 E2E                                                                                                                                                                                         |

### 10.5 Event and Type Landing Points

- Progress events use RPC's `onXxx: Event<T>` conventions (`packages/rpc/src/proxy-channel.ts` automatically recognizes `on`-prefixed attributes as events buffering them); contracts write `onScanProgress: Event<StorageUsageSnapshot>` without new broadcast channels.
- `IStorageService` public methods: `startScan`, `cancelScan`, `getSnapshot`, `onScanProgress`, `clean`, 5 total. "Show in file manager" reuses platforms' existing `openInFileManager` capabilities, UI calling directly with `root.path + relativePath` bypassing storage services.
- Byte formatting reuses UI's existing size-formatting tools (grep `formatBytes`/`formatFileSize` first at implementation, forbidding second implementations).

## 11. Implementation Landing Points (2026-09-10, staging)

> 2026-09-10 post-Resource-Manager-migration differences: service instances now held by **desktop main** (no longer registered as host RPC services, no ServiceDescriptor / channel), renderer calling via preload's `window.resourceManager.storage` (`StorageManagementBridge`); data types unified in `packages/shared/src/storage.ts`; UI in `packages/ui/src/resource-manager/storage/`; "Show in file manager" via `StorageRevealPath` with main validating paths inside data roots then calling `shell.showItemInFolder`. The table below is post-migration landing points.

| Layer             | Files                                                                                                                                                                                                                      | Notes                                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| policy            | `architecture-policy.yaml`                                                                                                                                                                                                 | `storage` managed modules: `requires: [shared, rpc, services]`, layerOrder `domain → app → adapters`                                                                                                                          |
| shared            | `packages/shared/src/storage.ts`, `channels.ts`, `test-ids.ts`                                                                                                                                                             | Data types and `StorageManagementBridge`; `PlatformChannels.Storage*`; `TID_RESOURCE_MANAGER_STORAGE_*`, `TID_RESOURCE_MANAGER_TAB`                                                                                           |
| services/domain   | `storage/domain/{storageCatalog,usageAggregate,cleanPlan}.ts`                                                                                                                                                              | Category rules, bounded aggregation (max 100 entries per category, rest folding to `…`), cleanup plans; volume grouping `groupStorageRootsByVolume` in shared                                                                 |
| services/app      | `storage/app/{ports,scanJob,storageService}.ts`                                                                                                                                                                            | Ports, single-job throttling and terminal states, `IStorageService` single owner                                                                                                                                              |
| services/adapters | `storage/adapters/{fsWalker,volumeProbe,fsCleaner,inProcessScanRunner,rootsResolver}.ts`                                                                                                                                   | Bounded-concurrency cancellable traversal, statfs volume probing, bounded-concurrency deletion + empty-directory reclamation, `runStorageScan` (sole scan paths shared by Worker entries and unit tests), two-root resolution |
| desktop main      | `main/resourceManagerStorage.ts`, `main/storageScanWorker.ts`, `storageScanWorkerClient.ts`, `storageScanWorkerProtocol.ts`, `tsup.config.ts`                                                                              | ipc surfaces + sole StorageService instances; Worker entries (entry `main/storageScanWorker`) and ScanRunnerPort implementations; abort 500ms grace then forced terminate; window close cancels scans                         |
| desktop preload   | `preload/resourceManager.ts`                                                                                                                                                                                               | `window.resourceManager.storage` bridges                                                                                                                                                                                      |
| ui                | `resource-manager/ResourceManagerApp.tsx` (tab), `resource-manager/storage/*` (including `useStorageUsage`), i18n `resourceManager.storage.*`                                                                              | Storage tabs, disk cards, category lists, details, confirmation boxes                                                                                                                                                         |
| tests             | `packages/services/test/storage*.test.ts`, `storage/contract.test.ts`, `packages/ui/test/resourceManagerStorage{Presentation,Usage}.test.ts`, `desktop/test/e2e/resource-manager/storage/resource-manager-storage.test.ts` | Unit tests + E2E SM-01~05                                                                                                                                                                                                     |

Differences from §4/§10:

- Services no longer use RPC: `IStorageService` is only main-held instances' interfaces (`StorageManagementApi` + `onScanProgress` + `dispose`) without descriptor / channel; `useStorageUsage` inputs are preload bridges not `useServices()`.
- "Show in file manager" uses `StorageRevealPath`, main validating via `isPathInsideStorageRoots` then calling `shell.showItemInFolder`.
- Contract types and `groupStorageRootsByVolume` sit in `packages/shared/src/storage.ts` (shared by renderer bridges, main, services, avoiding contract ↔ domain circular dependencies).
- Data-size SM-08 (stop on switching away) and SM-09 (24h protection) covered by unit tests (`useStorageUsage.test.ts`, `storageCleanPlan.test.ts`), E2E not duplicating.
- Desktop main's telemetry scanner `pixcodeDataSizeScanner.ts` has not yet switched to services' `walkStorageRoot`, left for later small MRs (behavior-equivalent replacement retaining file/time limit partial semantics).
