# Desktop development build watcher scope

## Background

Before launching Electron, `pnpm dev:desktop` runs Vite and tsup watch in parallel. The Desktop package directory also contains generated artifacts such as the E2E cache, remote mock CDN, built-in Agent, and local CUA Helper; these are not TypeScript development sources, yet the default `tsup --watch` (watch path `.`) scans them.

When those generated directories are large, the main/host build markers do not appear for a long time and `dev.mjs` can only keep outputting `Waiting for build artifacts`. That log line is a waiting state, not an Electron error itself.

## Goal

The desktop development watch listens only to sources and dependencies that trigger main/host/preload/scheduler rebuilds and excludes generated directories that do not participate in development-build incremental updates, shortening first startup and watcher establishment time. The watch root must also be narrowed at the same time; setting only `--ignore-watch` still makes tsup run a full glob over `.` first and cannot solve the first-scan cost.

The startup path remains unchanged:

```text
dev:runtime
  +--> vite dev
  +--> tsup --watch + generated-directory blacklist
  `--> dev.mjs
          `--> launches Electron after waiting for the main/host/preload markers
```

## Blacklist

The following paths are relative to `packages/desktop` and serve only local development watcher exclusion; they do not change build, packaging, or runtime asset preparation:

- `mock-cdn/**`
- `bundled-agents/**`
- `.e2e-cache/**`
- `.e2e-artifacts/**`
- `.e2e-home-*/**` (E2E isolated homes)
- `dist-cua-helper/**`

These directories may continue to be written by E2E, Helper, or runtime asset flows; writes do not trigger a Desktop bundle rebuild. `out`, `.git`, and `node_modules` continue to use tsup's default exclusion rules.

The watch root explicitly covers `packages/desktop/src` and the `src` directories of `services`, `server`, `shared`, `rpc`, `client`, `provider`, and `provider-node`, keeping workspace source changes able to trigger rebuilds.

## Constraints

1. `dev:runtime` and `dev:local-cli` use the same watch root and blacklist, avoiding behavioral drift between the standard desktop and remote local-cli startup paths.
2. Only chokidar's listening scope changes; tsup entries, output directories, ready markers, and the Electron startup gate do not change.
3. The blacklist must use glob form and be quoted in the shell, so `*` is not expanded early by the host shell.
4. After the change, workspace source changes must still trigger builds; if dependency sources are later moved outside the default watch scope, the corresponding source paths must be added explicitly and this spec updated.

## Acceptance

- Both Desktop watch entries in the package scripts contain the complete blacklist.
- The related static tests pass.
- The `tsup --watch` log shows every blacklist path appearing in `Ignoring changes`.
- In a checkout containing large generated directories, the watcher no longer blocks the ready markers because of scanning those directories.
- `pnpm typecheck`, `pnpm lint`, and the affected unit tests pass.
