# Todo 145 Kickoff Review and Impact Area

Subsequent implementation and verification are in the [implementation review](./database-startup-implementation-review.md); this document retains the review trail from kickoff, and the "to be implemented" items below are historical state.

Date: 2026-09-14. Conclusion: product goals, exclusion scope, and acceptance dimensions are sufficient to enter implementation phase A; this is not implementation completion or release passage.
Execution entry: [Todo 145](../working-memory/provider-refactor/steps/todo-145-global-database-startup-loading.md). This round only reviews and organizes documentation, modifying no product code and continuing no performance testing.

## Feature Summary

| Field                         | Content                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent / Capability | Uniformly prepare local databases before the main UI, accurate failure prompts, low-overhead disk observation, and ARMS diagnostics                      |
| Change layer / Operating mode | presentation, validation, commit-effect, persistence, recovery; planning                                                                                 |
| Primary seeds                 | renderer main/Root, Host InitLocal, createLocalServices, TaskIndexRepo, Agent storage bootstrap/runner, ARMS reporter                                    |
| Out of scope                  | SQL/ledger/checksum changes, batch processing, whole-database backup, full remote pre-connection, generic telemetry platform, 20 GB performance promises |

## UI Surface Matrix

| Scenario/entry              | Shared implementation                                               | Display state/default source                                | Validation and actions                                                                  | Authority and landing point              | Mode isolation                                                                         |
| --------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Desktop renderer cold start | Independent startup shell to be implemented; basic loading reusable | Host snapshot; theme/language follow existing local sources | Mount Root only when required databases + required services are ready; retry on failure | Host attempt; SQLite transactions/ledger | Effective with no workspace; does not depend on account network                        |
| Workspace/chat Root         | Original hook integration to be withdrawn                           | Normal tab restoration after startup completes              | Retain server-side admission; do not restart global preparation on tab switches         | Original workspace/Agent owner           | identity/path not mixed; active-first recovery rules retained                          |
| Remote workspace            | Existing connection shell and remote startup capability             | Service source for the corresponding remoteSessionId        | Read migration state only after connection ready; failures can still reconnect          | Corresponding remote database            | Does not wait for other historical SSH/WSL/Docker; old Agents compatible by capability |
| Phone /remote               | Startup-state projection of shared-host attachment                  | Same Host snapshot, not an independent runtime              | Observe, reconnect; startup-failure recovery follows the desktop owner                  | Same backend ledger                      | replayable does not spread to desktop continuous; Main/relay only forward              |
| Web server/standalone CLI   | Injected reporter and original storage entries                      | Each one's configuration and actual database                | Keep their startup admission; no Electron SDK dependency                                | Each runtime environment                 | The desktop shell is not a backend data-safety prerequisite                            |

## Shared And Divergent Behavior

| Concern                    | Shared                                                     | Differences and reasons                                                                                                     |
| -------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| UI/component               | Basic loading/i18n reusable                                | Global startup page rewritten; remote connection errors cannot be forced into local migration errors                        |
| Option source / Default    | Database paths resolve along actual configuration          | No Provider/model candidates or default-value changes introduced; different databases prepare independently                 |
| Validation / Commit effect | Prepare first, then business; unified safe errors          | Desktop owns the retry owner; phones observe; SQL locks are decided by SQLite                                               |
| Persistence/recovery       | Freeze original SQL, ledgers, single-database transactions | Two databases do not roll back across databases; telemetry terminal-state backfill does not become a migration-state source |

## Feature Relationships

| Rank           | From → semantic edge → To                                          | Reason and source basis                                                                                                                                     |
| -------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | renderer ServicePort → mount Root → hooks                          | `renderer/src/main.tsx` currently mounts Root on receiving the business port; the startup page must exist independently earlier                             |
| must-inspect   | Host InitLocal → createLocalServices → background sync             | `host/index.ts` and `services/src/node.ts` start background work during assembly; moving only the UI is insufficient                                        |
| must-inspect   | TaskIndex/Automation/OffPeak Repo → ensureReady → same tasks-index | All three Repos open SQLite; TaskIndex has post-migration fixes, and a complete ledger does not equal initialization ending                                 |
| must-inspect   | Agent bootstrap → original SQL runner → COMMIT/error               | `app/session-store.ts`, `migration-runner.ts`; original causes are retained but classification is coarse, and finally must not overwrite the original error |
| must-inspect   | Original error → schema → UI/ARMS                                  | `errors.ts`, shared `pixcodeStorageStartupStateSchema`, and `DatabaseStartupLoading` need synchronized classification                                       |
| must-inspect   | Main telemetry → SDK reporter → HTTP receipt                       | The installed SDK's sendCustom returns void and the request does not check HTTP status at that layer; a send call is not ingestion proof                    |
| should-inspect | Environment prewarm/update exit → Host lifecycle                   | `desktopWindowLifecycle.ts`'s 4.5-second environment budget must not be misapplied to long migrations; exit/install continue releasing resources            |
| conditional    | remote connection / mobile attachment → corresponding runtime      | Unconnected proxies should not trigger DB failures; no extra Host/Agent may be created                                                                      |
| invariant-only | CommandInbox / owner lease / replay profile                        | Startup changes do not alter accepted-input, stream, or snapshot recovery semantics                                                                         |
| evidence-only  | Old lock/crash/original-SQL regressions and pending E2E            | Reusable test foundation; old loading passage conclusions cannot be carried over                                                                            |

## State Owners And Commit Sinks

| State                             | Display/mirror                       | Authoritative owner             | Commit and persistence                                                    |
| --------------------------------- | ------------------------------------ | ------------------------------- | ------------------------------------------------------------------------- |
| Migrated items                    | Host/UI progress                     | SQLite ledger                   | Original transaction COMMIT                                               |
| This preparation                  | UI snapshot, Main telemetry mirror   | Host coordinator                | In-memory attempt; migrations must not resume from telemetry files        |
| Error and recovery state          | UI/ARMS same-source classification   | Failing-stage executor and Host | Original cause for local diagnostics; safe codes cross processes          |
| Disk observation                  | Host aggregation, Main small summary | OS statfs return values         | Only peak/min/coverage summaries; not physical exclusive cost             |
| Telemetry pending terminal states | Main reporter                        | Send confirmation/receiving end | Bounded memory and at most 64 KiB/7-day backfill; cannot affect app ready |

## Must-Preserve Invariants

Original SQL/checksums/ledgers unchanged; prepared database paths equal business database paths; single-database atomic commits; ready only after Host required fixes complete;
new users without workspaces do not bypass; failures create no empty databases; unknown errors do not masquerade as FULL/OOM; telemetry does not block preparation;
multi-window/standalone CLI use SQLite mutual exclusion; remote identity, shared-host, and continuous/replayable are unchanged.
Proof entries are Todo 145 GLOBALDB-01–26, all awaiting new-implementation verification.

## Codegraph Evidence

No codegraph exists among currently callable tools, and **no codegraph automatic impact scan was executed**. This round substitutes semantic-graph declarations and precise source reading, without claiming completed depth-2/3 static call-graph proof.

| Seed                                          | Direct links checked                                                  | Depth/explanation                                   |
| --------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| createWindow / spawnHostProcess               | dom-ready, environment budget, ServicePort, existing Host reattach    | Manual local links; not full-index results          |
| renderer Root / useStorageStartup             | Mounting after business port, preparation triggered only by workspace | Old integration conflicts with the new product goal |
| Repo ensureReady / runTasksDatabaseMigrations | mkdir → DatabaseSync → WAL/migrations → post-fixes                    | Multiple entries to the same database must unify    |
| openStartupSessionStore                       | getSessionDbPath → openStartup → migration progress                   | Real config paths must run through the new entry    |
| ARMS custom/reporter                          | Final payload capture → void sendCustom → fetch                       | Original send capture cannot prove network delivery |

## Graph Drift Candidates / Graph Delta

Confirmed product semantics: global database preparation precedes business Root/workspace recovery, and Host initialization is in this scope; the graph still mainly describes active-workspace startup.
This round adds aliases, the current TODO/review documents, and existing Host/renderer/Repo/error/telemetry code seeds to the existing startup capability, retaining node IDs without writing the not-yet-implemented coordinator as current code.
Other unrelated graph drift is not fixed; full-graph and seed check results are noted in this round's verification record, and old dangling edges do not count as new.

## Unresolved Questions / Technical Landing Prerequisites

No product-scope questions need renewed user confirmation. The following are design tasks phase A must complete within the authorized scope and cannot be skipped by changing UI directly:

| Task                                           | Choice boundaries                                                                                                          | Completion evidence                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Host SQLite execution and post-fixes           | Prefer a Host-owned Worker; reuse migration results, with Repo reopening not repeating heavy initialization                | Concrete lifecycle/dependency graph and idempotency test entries    |
| Session-database preparation without workspace | Agent's original storage entry; actual configuration consistent with the subsequent runtime, no fake workspace constructed | Configuration priority, command/protocol, connection-close contract |
| Startup channel and retries                    | Observable before business-service publication; snapshot + subscription, old attempts invalidated                          | Protocol/schema and timing test design                              |
| Telemetry receipt confirmation and backfill    | Minimal SDK fix or supported exit, no temporary bypass                                                                     | Packaged version/patch audit, HTTP receipt contract, failure tests  |
| Required physical-database list                | tasks-index and session confirmed; check other required storage                                                            | Per-item path/consumer/readiness condition/exclusion reason         |

If source audit proves these product boundaries must change, communicate with concrete reasons; routine technical choices do not re-request authorization.

## Clarification Log / Boundary Decisions

| User decision                                                   | Fixed boundaries                                                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Do not change migration scripts                                 | No optimization/batch/checksum branches                                                                     |
| Loading before the main UI, including Host                      | Redo startup orchestration; remove the old workspace UI                                                     |
| Low burden, only meaningful peaks                               | 2-second single in-flight statfs, aggregating only maximum observed space decline, without claiming zero IO |
| Failures must be diagnosable, with disk-insufficiency reminders | Explicit FULL/ENOSPC/EDQUOT mapping; safe prompts and ARMS same-source; limited reliable backfill           |

## Domain Scope / Dimensions / High-Risk Cross-Products

Four main domains: startup process boundaries, persistent migration, cross-end display/recovery, and telemetry. The formal enumerator currently focuses on conversation turns and does not directly prove this startup flow; this round uses table-driven scenarios without running formal proof tools.
Dimensions: new/old/partial/migrated databases × checking/waiting/migrating/committing/post-init/service-ready × local/remote/phone × failure categories × whether causes are confirmable × same/different physical databases × sampling/network availability.
High-risk combinations: Host committed + session failure; COMMIT failure + cleanup failing again; FULL + sampling still showing headroom; Worker/Host crash + old snapshots; multi-window + same database; APFS multi-volume + duplicate counting; offline + disk full + backfill failure.

## Candidate Combinations / Pruning Decisions

| Decision                                                                                        | Status                      | Reason/coverage                                                                                    |
| ----------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------- |
| Todo GLOBALDB-01–26                                                                             | accepted                    | The user has fixed goals and boundaries; detailed setup/action/assertion are in the TODO scenarios |
| Old workspace-triggered global loading, generic IOERR prompting disk-full                       | bug-candidate               | New startup and error contracts disallow them; 02/03/24                                            |
| Entering normal business before migrations finish, timeout auto-skip, deleting ledgers to retry | pruned                      | Atomicity and admission invariants                                                                 |
| Preparing all historical remotes together, phones starting separate Agents                      | pruned                      | Remote connection and shared-host boundaries; 15/16                                                |
| Full permutations of all OS × all errors × all themes                                           | pruned                      | Error unit tests + representative UI/platform cases, avoiding duplicate combinations               |
| 20 GB performance, precise instantaneous disk peaks, permanent offline guaranteed delivery      | ignored/explicitly excluded | No measurement authorization yet or impossible to guarantee; no fabricated passes                  |

## Accepted Cases / Planning Handoff / Matrix Backfill

| Deliverable                                               | Landing point                                                                              | Status                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Current product requirements, error mapping, 26 scenarios | Todo 145                                                                                   | Documentation complete, tests not executed                                |
| Implementation spec                                       | database-migration-startup-gate-plan.md                                                    | Phase A rewrite; old version retained only as historical reference        |
| case catalog / coverage matrix                            | conversation-session-case-catalog.md / testing/conversation-session-e2e-coverage-matrix.md | This round adds GLOBALDB planned entries; old DBSTART retained as history |
| Decisions and impact area                                 | This document                                                                              | Manual source review complete, codegraph unavailable                      |
| E2E handoff                                               | e2e-case-lifecycle                                                                         | planned; spec first, then tests, then code                                |

E2E uses isolated HOME/data directories, frozen old databases, and stage latch/lock owner/COMMIT barriers; timing is not guessed with sleep.
Insufficient space verifies classification with real SQLite capacity limits and error injection, without filling the user's disk; no model requests, with necessary business verification following case-local replay.
A runnable desktop environment (Electron previously crashed before cases), Windows/macOS packaged Worker/subprocess, and phone and remote verification remain to be added. They are release gates and do not block phase A design and unit-test implementation first.

## This Round's Documentation Verification

`pnpm typecheck`, `pnpm lint`, and `git diff --check` passed. Graph YAML parses, node IDs are unique, and the startup capability's document/file/symbol text-seed checks passed; the existing 4 dangling edges did not increase. Symbol-text existence does not equal codegraph indexing or complete call analysis; with no automatic codegraph tool, manual-review limits are retained.
This round changed no product code and ran no migrations, disk performance, or UI E2E; the 26 planned scenarios are not marked as test-passed.
