# Manual Restart After a Desktop Crash

## Scope and Decision

The user confirmed a lightweight recovery approach: when the main business window's renderer process crashes, or a root-level React error page appears, provide "Restart app". No daemon is added, and there is no promise to recover unsaved content or continue running tasks. Main-process native crashes, being killed by the system, and machine restarts are out of scope.

The change belongs to presentation / commit-effect / recovery. The main process is the sole owner of the restart action and the native dialog. Existing ordinary exit, menu restart, update installation, local error boundaries, and built-in web page recovery keep their original contracts.

## Entry Points and Impact

| Scenario                                   | Entry point and display owner | Validation                                                                                       | Commit action / authority                                             | Mode and isolation                                                                    |
| ------------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Main-window renderer terminates abnormally | Main native dialog            | Exclude normal exit, zero-exit-code killed, and app-quitting states; at most one dialog app-wide | Main `restartAppAfterCrash`                                           | Listens only to business windows, not web guests, file explorer, or recording windows |
| React root-level exception                 | `AppErrorBoundary`            | Only hosts injected with `onRestart` show the button                                             | Desktop platform → existing desktop command IPC → `RestartAfterCrash` | Does not depend on Providers inside Root; all Desktop root boundaries are injected    |
| Web / phone error page                     | Same root boundary            | No restart capability injected                                                                   | Existing retry / page refresh                                         | Cannot restart the connected desktop Host                                             |

The shared restart command executes `app.relaunch()` once, then `app.exit(0)`. It does not wait for the renderer, Host cleanup barriers, or exit confirmation. After the old process exits, Electron starts a new instance with the original startup arguments and existing cold-start recovery. Abnormal exit may lose content not yet written to disk; the prompt states this clearly. It does not delete configuration, credentials, or history, and adds no recovery state file.

```text
Main window render-process-gone → Main excludes quitting / merges dialogs → Restart / Later
React root boundary → user clicks restart → desktopPlatform → desktop command IPC ─┤
                                                                                     ↓
                                        Main restart dedup → relaunch → exit → new instance cold start
Web / phone root boundary → original page refresh
```

The native dialog uses the current UI language when shown; the system handles theme and platform appearance. If the window is closed or the app starts quitting while the dialog waits, the old response no longer triggers a restart. Multiple crashes do not queue dialogs or auto-restart. The root error page button follows the existing Button, theme tokens, and independent language resolution.

## Impact Check

- must-inspect: `main/index.ts:createWindowInstance`, `desktopCommandHandlers.ts`, `desktopCommandIpc.ts`, `shared/src/platform.ts`, `renderer/src/main.tsx`, `ui/src/ErrorBoundary.tsx`. Scan depth is entry point → main-process commit, two layers; this workspace has no codegraph index, so source confirmation is used.
- should-inspect: exit cleanup and `before-quit`, confirming emergency restart is not blocked by a broken renderer; original crash archiving keeps working.
- invariant-only: guest recovery, Web/phone refresh, ordinary exit, and updates; task/session owner, workspace identity, and continuous/replayable protocols do not change.
- evidence-only: the real Electron and browser acceptance below. No new App business unit tests were added.
- The graph previously had no such capability; a lightweight crash-recovery entry point and Main owner were added. No unresolved product questions.

## Cases and Coverage Matrix

| ID   | Setup / action                                                        | Must assert                                                                                                                                                                      | Status          |
| ---- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| CR01 | Actually `forcefullyCrashRenderer()` an isolated Electron main window | Crash log, one native recovery dialog, clicking restart enters relaunch → exit; cancel does not exit                                                                             | covered (D + N) |
| CR02 | Normal exit, zero-exit-code killed, auxiliary window actually crashes | No app restart dialog appears                                                                                                                                                    | covered (D)     |
| CR03 | A real React subtree throws and the desktop root boundary shows       | Original retry/refresh is visible; the restart button calls the injected capability; accessible in Chinese, English, Japanese, Russian, and Korean, and in light and dark themes | covered (B)     |
| CR04 | The same error page at Web/phone width                                | No restart-desktop button; refresh still reloads the current page                                                                                                                | covered (B)     |
| CR05 | Desktop root boundary enters the error page and the button is clicked | Real preload / IPC reaches Main; the ordinary exit barrier is skipped                                                                                                            | covered (D)     |
| CR06 | The restart command actually executes in isolated Electron            | Old PID exits, new PID loads; starts only once                                                                                                                                   | covered (N)     |

Dimensions keep only the fault entry point, exit state, confirmation action, platform capability, language, and theme. Main process already dead, lossless continuation of running tasks, remote-control auto-recovery, and the full platform matrix are pruned: they respectively need a daemon or independent business recovery design and are not part of the confirmed requirement.

Candidate E2E stays in `ui-shell/recovery/manual-review/pending/`, and browser acceptance stays in UI browser pending; no model requests or Provider fixtures are needed. Without manual review, it is not promoted or added to the Docker preset. After running, update the evidence in this table; untested platforms do not count as passing.

## Verification Record

- D: `packages/desktop/.e2e-artifacts/desktop-e2e-20261112065919390-p36483-4c8fad1c74682bfb`, candidate desktop E2E 1/1 passed. Real main-window and auxiliary-window process crashes; the native dialog boundary auto-selected "Later". The error page's real button reached Main through preload / IPC, `relaunch/exit` was truncated, and call order plus single execution on repeated clicks were asserted; this truncation is not passed off as a complete App restart.
- B: `packages/desktop/.e2e-artifacts/crash-restart-browser`, browser acceptance 12/12 passed; a real React child component threw, covering five languages, light and dark themes, and phone-width Web refresh. Screenshots were checked.
- N: `packages/desktop/.e2e-artifacts/crash-relaunch-native/result.json`. The recovery function extracted from the current source ran in an isolated Electron entry; after a real renderer crash it auto-selected restart; old PID 85585 exited and new PID 85617 completed window loading. A handler intercepting ordinary exit was deliberately registered, and emergency restart still completed. This probe verifies Electron process replacement, not complete release-package recovery acceptance.
- Measured Electron 44.7.0 locally reports `forcefullyCrashRenderer()` as `killed / exitCode=2`, so only zero-exit-code killed is ignored; non-zero exit codes still offer recovery.
- Root type check, desktop E2E type check, Lint, and architecture checks passed. Lint retains 671 existing warnings, with no diagnostics in the files changed this time. Affected engineering checks: 51 files passed, 359 passed and 1 skipped; format and diff checks passed.
- The first default capture lacked model service configuration and ran no tests; after switching to `E2E_PROVIDER_HTTP_MODE=replay`, no model requests were needed. Later, ChromeDriver was found to retain the crashed target after the renderer had reloaded, so the second half of acceptance operated the real DOM through the Main debug channel; the product adds no test branch.
- This round was macOS Electron development build and browser acceptance. Windows/Linux desktop, real phones, release installers, automatic clicking of real system dialog buttons, and lossless recovery of running tasks were not verified; guests were not separately injected, and this time listeners were registered only for business windows.

Re-run the candidate cases:

```sh
PIXCODE_E2E_MANUAL_REVIEW=1 E2E_PROVIDER_HTTP_MODE=replay \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json \
pnpm --filter @pixcode/desktop test:e2e -- --spec './test/e2e/ui-shell/recovery/manual-review/pending/desktop-crash-restart.test.ts'
node --test packages/ui/test/browser/manual-review/pending/crash-restart.test.mjs
```
