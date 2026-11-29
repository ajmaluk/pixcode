# Global Database Startup: Implementation Review

Date: 2026-09-14. Branch: `codex/fix-database-migration-startup`.
Scope and recovery rules are in the [spec](./database-migration-startup-gate-plan.md); the execution checklist is [Todo 145](../working-memory/provider-refactor/steps/todo-145-global-database-startup-loading.md).

## Implemented

- Host single-attempt coordinator; independent Main/preload control and snapshot channels; the Renderer displays real stages, elapsed time, errors, copy-diagnostics, export-logs, and exit outside the business Root. No automatic migration retries.
- A Host-owned Worker serially prepares tasks-index's original migrations/original Repo post-fixes, then prepares the session database through the companion CLI bundle's storage-only entry. Both exit with the Host; no full Provider/MCP/business Agent starts.
- Ready is published only after service assembly succeeds; the Main scheduler starts delayed, and attachment requests queue during preparation. New business Repo connections still verify the real ledger and cannot trust only in-process prepared paths.
- Original SQL, migration IDs, checksum inputs, and single-database transaction boundaries are retained; original exceptions are not overwritten by a second rollback/close exception.
- The Host's async statfs runs every 2 seconds with at most one query in flight, aggregating observed available-space decline peaks; failures reuse the cache, missing baselines do not report 0, and scopes are not summed.
- ARMS stage/terminal durations, safe errors, and disk summaries; HTTP returns are checked along the SDK reporter's original request, with at most 3 retries on explicit failure and no copying of still-in-flight requests after 15 seconds unconfirmed.

## Corrections from This Review

1. An independent CLI subprocess could linger after abnormal Host exit, so it changed to a Host-owned Worker; the real bundle verifies virtual stdio and relative sessionDbPath.
2. The Main startup relay import must sit after the early data directory, Chromium configuration, and ARMS bootstrap, avoiding reads of old paths.
3. Service-assembly failure prohibits recreating services in place and prompts exit-and-reopen; database failure can still be manually retried and reads the actual ledger.
4. Host exit with no first state yet also generates a failure snapshot; reload replenishes the snapshot, and old sequence numbers and concurrent/old-attempt retries are rejected.
5. After the Worker finishes, it closes the SQLite connection before publishing completion; preparation-result handoff still verifies the ledger, so swapping in an empty file cannot fake ready.
6. Node SQLite loads in the Worker bundle through the existing createRequire approach, avoiding the builder rewriting it to a nonexistent npm sqlite.

## Verification Record

- Root `pnpm typecheck`, `pnpm lint`, and `pnpm architecture:check --changed` passed; Lint had warnings but no errors, and architecture had no new violations.
- The CLI sub-workspace's `pnpm typecheck` did not start because this environment lacks turbo; tsc sequential checks of adapters, bootstrap, and cli were used instead and passed.
- tsup (including the tasks-database Worker), CLI `build.mjs --desktop-agent`, and Vite renderer builds passed.
- The original migration diff/rollback/lock/crash/Reader suite passed 7 files and 56 cases; the subsequent first-cause-preservation increment passed 3 files and 12 cases.
- Final full run: 1710 files passed, 2 files failed, 2 skipped; 14996 cases passed, 2 failed, 26 skipped. The two failures were an unmodified provider-node file-watching assertion and a CUA socket timing assertion; rerunning those 2 files separately passed all 38 cases, and they also passed in the first full round; the occasional-failure record is retained without claiming the full command was all green. All newly added startup cases in this round passed. Three old mock/return-value adaptation issues from the first round were fixed and regressed.
- Node directly ran the final tasks Worker and CLI bundle Worker: the tasks ledger had 3 items; the session relative path landed in the passed real cwd, the completion frame came after close, and both exited 0. The probe operated only on isolated temporary directories.
- Additional main/preload/renderer subproject tsc still fails: rootDir/shared imports, browser types, Window.pixcode, and CSS declaration errors exist; it is not counted as passing. The new coordination/sampling/telemetry files produced no diagnostics in that check.

Test entries: desktop's databaseStartup / databaseStartupDisk / databaseStartupRelay / databaseStartupTelemetry / hostDatabaseStartup / storagePreparationProtocol / storagePreparationWorker / startupTelemetryDelivery; services' tasksStartupPreparation / pixcodeStorageStartupGate; UI's globalDatabaseStartupLoading.

## Release Acceptance Not Yet Passed

- Electron GUI: even an isolated minimal BrowserWindow exited 133 (Trace/breakpoint trap) before window creation; WDIO returned `session not created: Chrome instance exited`. New cases stay manual-review/pending without claiming the GUI passed. Log `/tmp/pixcode-global-startup-e2e.log`; report `packages/desktop/.e2e-artifacts/desktop-e2e-20260914-144856-843/summary.md`.
- Windows/macOS packaged Worker, theme/window interaction, phone shared-host, and remote real regressions have not executed; Node Worker tests cannot substitute for these platform results. Phones during preparation continue existing connection states, with no new phone database-stage page added.
- ARMS actual backend ingestion was not verified by sending production events; HTTP receipt confirmation does not equal backend queryability. There is no cross-restart outbox / periodic checkpoint; whole-app force-kill, offline, or SDK disablement may lose terminal states.
- No 20 GB performance promise is made, and original migration peak resource requirements are not reduced; no tests ran against real user databases.
- The codegraph tool is unavailable: no automatic impact scan ran, using controlled context and manual source review instead; no full static call-graph proof is claimed.

Logs remain on this machine at `/tmp/pixcode-global-startup-*`; this file records reviewable conclusions, and temporary logs are not committed. The GUI and target-platform acceptance above must be completed before merge/release.

## Commit Status

Code and documentation remain in the workspace. The repository requires interaction-change E2E to pass before committing; this GUI environment is blocked, so no commit has been created or update pushed. No verification hook was bypassed and no pending case was marked passed.

## 2026-09-15 Fixes for Two Review Issues

1. Fixed old-Host ready replay: the startup ID Main assigns to the Host enters InitLocal, the Host snapshot, and the local ServicePort together; the Renderer passes only when both are the same generation. Binding a new Host revokes old listeners; after exit, old snapshots become disconnected failures, and late old-generation messages do not update the window. Reloading a live Host still reuses the same ID.
2. Fixed historical-project anomalies expanding into global failures: ordinary Agents and the preparation entry share an async cwd selection function. ENOENT, ENOTDIR, EACCES, ordinary files, and similar cases follow existing fallback-directory rules; with no usable fallback directory, or when a custom command.cwd does not meet fallback conditions, the original path is retained. Real database errors still fail, with no SQL/checksum changes and no empty-database fallback.
3. Async cwd preflight sits before the final admission/destruction/generation checks, avoiding Agent derivation after exit during directory probing. Only the desktop local startup port gains an ID; phone scoped attachment, remote workspaceIdentity, and continuous/replayable semantics are unchanged.

Verification: new regressions ran first and the old implementation failed; after the fix, port-arrival-order and cross-generation cases were strengthened separately, and finally 8 files and 87 items all passed (`/tmp/pixcode-startup-fixes-verified-tests.log`). Root typecheck, desktop typecheck:e2e, lint (45 warnings / 0 errors), architecture (0 violations), tsup, and Vite builds passed. Additional Main/preload/renderer tsc still has the prior baseline issues (compared against the September 14 log) and is not counted as passing; the new ID/admission/cwd files produced no diagnostics.

New GLOBALDB-27/28 E2E entered the original pending spec. Actual WDIO execution failed before the cases: `session not created: Chrome instance exited`; a minimal Electron BrowserWindow loading no project likewise exited with SIGTRAP. Report: `packages/desktop/.e2e-artifacts/desktop-e2e-20260915-030844-230/summary.md`; logs `/tmp/pixcode-startup-fixes-e2e.log` and `/tmp/pixcode-startup-fixes-minimal-electron.log`. Environment failure is not marked as GUI acceptance passing.

This round continued honoring the requirement to commit only after interaction E2E passes; fixes remain in the workspace, uncommitted/unpushed.

## 2026-09-15 Second Review and Delivery

- After read-only review, 35 items across 12 related test files passed, log `/tmp/pixcode-startup-second-review-tests.log`.
- An isolated event probe confirmed two unhandled boundaries: before Host binding, the exit button has no listener receiving it; closing the window during migration removes the Host terminal-state telemetry listener, missing reports of this interruption and the cached disk summary. An actual fork creation failure has not been reproduced, so the button-receipt probe cannot be treated as process-creation-fault evidence. The early normal-startup window before Host creation likewise has no exit recipient.
- On 2026-09-15 the user explicitly asked to commit and push the current code and provide an MR link; this delivery proceeds under that authorization, retaining the boundary issues above without expanding implementation scope. The earlier "uncommitted/unpushed" record describes the state at that time; after this delivery, Git and the MR govern.
- The MR stays Draft; Electron GUI environment blocking, target-system packaging and phone remote-control real tests, and ARMS backend ingestion verification remain incomplete and are not marked passed. Commit and push hooks run normally without bypassing checks.

## 2026-09-15 Todo 146: Silent Startup by Real Migration Need

Execution details and verification records are in [Todo 146](../working-memory/provider-refactor/steps/todo-146-silent-database-startup.md). The execution side read-only prechecks the ledger and reports kind / executedCount / committedCount; the Host aggregates by database and clears on this retry; the Renderer derives display from facts, and stage names do not directly trigger upgrade text.

- With no pending items (or not yet confirmed), only the Logo is retained throughout; no body timer mounts, and entering original maintenance/service assembly shows no text. Errors still prompt with existing manual recovery entries.
- After need is confirmed, initialization/upgrade prompts persist; intermediate-database commits and maintenance do not announce global saving/completion; the final database's real commit may show saving, and final readiness/service assembly shows startup completion. Stages that are too fast are naturally skipped, with no artificial delay or percentages.
- A single Host preparation reuses the successfully closed real session-database path; retries/new Hosts do not reuse it; the constraint that old-Host ready and ports must be same-generation is retained.
- ARMS adds migration-need kind and executed/committed counts, with failures retaining known facts; no sampling or periodic network tasks are added. No migration does not equal zero IO or no lock waiting.
- Frozen SQL, checksum inputs, migration IDs, and single-database transaction boundaries are unchanged. Code review and runtime tests are complete; the GUI environment still fails before entering cases, and target-platform, GUI, and phone-link verification continue before release.
