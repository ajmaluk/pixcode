# Desktop storage profile rollback

## Decision

Roll back the Desktop storage profile isolation introduced by `2a9e692862` and adjusted by `8e3a2ded32`, together with the Local Host → Agent CLI path override added for that isolation by `59548dc60a`.

After the rollback, the following historical semantics are restored:

- The default user data directory for Desktop, Host, and the bundled Agent is uniformly `~/.pixcode`.
- Directories such as `.pixcode-dev` and `.pixcode-beta` are no longer selected based on source development, Stable, or Preview.
- The settings page's `dataBaseDir` is still passed to the Host only through the existing `PIXCODE_DATA_BASE_DIR`, for App data migration.
- The Host injects no `PIXCODE_STORAGE_PROFILE`, `PIXCODE_STORAGE_DIR`, or `PIXCODE_HOME` into child processes.
- The user's session, plugins, agents, commands, skills, logs, and rollouts continue to use the existing `~/.pixcode` data, avoiding the appearance of historical data loss after upgrade.
- `.pixcode/*` paths inside a workspace remain unchanged.

## Root cause

The storage profile injected the App's custom data root into the Host as an exact `PIXCODE_STORAGE_DIR`, and that environment was then inherited by CLI resource scanning and Agent child processes. The user's existing resources remained in `~/.pixcode`, so at runtime the session, plugins, subagents, and commands were simultaneously missing. 3.7.2 overrode the CLI root only at the Agent spawn boundary, causing Host/UI and Agent to read two different directory sets and failing to fully restore historical data.

The rollback implementation must also clean up all imports of the deleted storage profile modules and make the retained E2E path helper explicitly return `.pixcode` under the isolated HOME. Restoring only the call sites while leaving a static reference to `pixcode-storage-root` makes the bundled Agent CLI fail at the TypeScript build stage; deleting the E2E helper's legacy exports while retaining callers makes the repository typecheck fail.

## Acceptance

| Case                 | Condition                                                        | Expectation                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| STORAGE-ROLLBACK-001 | Host starts in any Desktop runtime form                          | No storage profile, exact storage root, or `PIXCODE_HOME` is injected                                                                                  |
| STORAGE-ROLLBACK-002 | The user configures an App custom `dataBaseDir`                  | App data migrates per the existing logic; CLI user resources are still read from `~/.pixcode`                                                          |
| STORAGE-ROLLBACK-003 | Stable/Preview/source development access the same user resources | session, plugins, agents, commands, and skills all use `~/.pixcode`                                                                                    |
| STORAGE-ROLLBACK-004 | A workspace containing `.pixcode` configuration is opened        | Project-level agents, commands, and skills paths are unchanged                                                                                         |
| STORAGE-ROLLBACK-005 | The bundled Agent CLI is built and the repository typecheck runs | Adapters no longer reference the deleted storage profile modules; the E2E helper fixedly resolves `.pixcode` under the isolated HOME; both checks pass |
