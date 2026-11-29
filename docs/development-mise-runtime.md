# mise Development Runtime

## Background

Both the repository root and `apps/pixcode-cli` depend on Node / pnpm version consistency. Previously, the root only marked `engines.node` as `>=24.0.0` in `package.json`, while the Agent subproject fixed Node `24.14.0` and pnpm `10.33.2` through `.node-version` and `packageManager`. On a new machine or new worktree, it is easy to install the wrong runtime first and expose problems later in Electron, Vite, or Agent build stages.

## Goals

- After entering the repository, the development runtime can be prepared through `mise install`.
- `mise run dev` starts the desktop test environment by default for local development.
- `mise run dev` uses an independent data root directory, avoiding sharing account credentials, settings, and task indexes with the formal installation package.
- Common Web, desktop production environment, remote-control debugging, and verification commands have stable aliases.
- Existing pnpm scripts' real execution logic is unchanged; mise only handles version and entry orchestration.
- mise is an optional development entry, and Git pre-push does not require mise to be installed; pushes use Node / pnpm in the current environment. See [Pre-push Hook](testing/pre-push-hook.md#Development environment and version management tool).

## Conventions

- Node is fixed to `24.14.0`, consistent with `apps/pixcode-cli/.node-version`.
- pnpm is fixed to `10.33.2`, consistent with `packageManager` in `apps/pixcode-cli/package.json`.
- The Electron installation stage downloads through `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`, avoiding direct GitHub release timeouts during first dependency installation.
- Task entries still call existing scripts in the root `package.json`, avoiding divergence in desktop / web / agent startup semantics.
- The `dev` task calls `pnpm dev:desktop:test` and injects `PIXCODE_DATA_BASE_DIR=$HOME/.pixcode-dev-home`; actual application data lands in `$HOME/.pixcode-dev-home/.pixcode/`.
- The Dev data directory does not automatically copy credentials, settings, task history, or plugin state from the formal environment; first startup requires logging in and configuring again.
- `pnpm dev:desktop:test` itself still keeps its original data-directory semantics; isolation belongs only to the `mise run dev` entry.
- Production-environment desktop startup uses `dev-desktop-prod` and does not inherit the `dev` task's data-directory variable.
- If a custom `dataBaseDir` was configured in `$HOME/.pixcode/v2/setting.json`, it will override this variable through `applyEarlyDataBaseDirBootstrap()` (`setDataBaseDir()` has higher priority than env); when isolation is needed, clear that field first.
- Data-directory isolation does not change the OAuth callback protocol. The formal package and Dev still use `pixcode://`; therefore, when logging in to Dev, first quit other PixCode instances to avoid callbacks being received by the wrong process.

## Relationship to the 3996dcbdb3 Rollback

`3996dcbdb3` (revert of the storage-profile series) removed source Desktop's ability to automatically select `$HOME/.pixcode-dev/` based on `app.isPackaged=false`, and also removed this entry's isolation. Storage profile no longer participates; injecting `PIXCODE_DATA_BASE_DIR` through the mise entry is the sole isolation method; `$HOME/.pixcode-dev/` is a deprecated directory and is no longer used by any startup path.

## Verification

- `mise install`
- `mise run bootstrap`
- `mise run dev`
- `mise run typecheck`
- `mise run lint`
