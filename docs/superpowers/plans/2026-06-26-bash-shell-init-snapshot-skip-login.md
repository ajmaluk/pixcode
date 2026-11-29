# Bash Shell Init Snapshot And Skip Login Plan

**Goal:** Implement shell init snapshot strategy: use login shell to generate a real `.sh` snapshot for the first Bash toolcall, and skip `-l` after subsequent source snapshots.

**Scope:** Only affects the Bash tool runtime. provider-visible content, tool exposure, tool description, Explore/Main/Plan system prompt will not change due to this plan.

## Snapshot life cycle semantics

- The creation command is `shellPath -c -l <snapshot creation script>`.
- Create env explicitly containing resolved shell: `SHELL=shellPath`, `GIT_EDITOR=true`.
- After successful creation, only this snapshot path in the current process will be returned, and `unlink(snapshotPath)` will be registered when the cleanup callback ends.
- Check whether the snapshot path is still accessible before executing subsequent Bash commands; if it is accessible, source snapshot and use `["-c", command]`; if it is not accessible, fallback to `["-c", "-l", command]`.
- cold resume / new process does not restore the snapshot path from disk, nor scan old snapshots.
- retention cleanup only cleans top-level `.sh` files in `shell-snapshots/` that are older than the default 30-day cutoff.

## PixCode Target

- POSIX and Git Bash support shell init snapshot; CMD and legacy shell maintain original behavior.
- The snapshot file is located in `shell-snapshots/snapshot-${shell}-${timestamp}-${random}.sh` in PixCode storage.
- The snapshot creation script uses the host path to write files; Git Bash only converts the path during subsequent source snapshots.
- The manager creates a promise for the same adapter/root/shell/dialect cache; if the cache fails, it will be `undefined`, and the login shell fallback will continue.
- The snapshot created successfully by the current process is cleanup in `NodeExecutionAdapter.close()`.
- Execute retention cleanup when the adapter is constructed to clean the top-level stale `.sh`.
- PixCode startup script is still an independent internal `.sh`, and the execution sequence is: source shell init snapshot -> source PixCode startup script -> user command -> cwd capture trailer.
- Do not enable find/grep/rg alias injection; subsequent bundled search will open a separate task for processing.

## Implementation Checklist

- [x] `shell-init-snapshot.ts`
  - [x] Create a top-level random snapshot path.
  - [x] `getOrCreate()` only returns ready snapshot or `undefined`.
  - [x] creation script overrides rc source, function/option/alias export, PATH export.
  - [x] Git Bash source path using `windowsPathToGitBashPath()`.
  - [x] Current process cleanup and 30 day retention cleanup.
- [x] `index.ts`
  - [x] Asynchronously create/revalidate snapshot before spawning.
  - [x] Source snapshot when snapshot is ready and skip `-l`.
  - [x] snapshot creation env uses resolved shell overlay.
  - [x] cancellation/close during snapshot creation does not continue spawn user command.
- [x] `bash-startup-script.ts`
  - [x] Support inserting optional leading source before PixCode startup script.
- [x] Tests
  - [x] creation script single test covers bash/zsh/no-rc/Git Bash path.
  - [x] cleanup single test covers process cleanup and top-level retention.
  - [x] exec integration tests cover skip-login, missing snapshot fallback, creation failure fallback, resolved shell env, cancel/close, cwd capture.
- [x] Docs
  - [x] Update `docs/runtime-tools/bash-effective-shell-snapshot.md`.

## Validation Commands

```bash
pnpm --dir apps/pixcode-cli --filter @pixcode/adapters exec vitest run \
  tests/shell-init-snapshot.test.ts \
  tests/shell-init-snapshot-cleanup.test.ts \
  tests/bash-startup-script.test.ts \
  tests/exec.test.ts

pnpm --dir apps/pixcode-cli --filter @pixcode/adapters typecheck

git diff --check
```

Full workspace gates remain:

```bash
pnpm lint
pnpm typecheck
```

## Boundary

- No additional branding env is written; only shell snapshot runtime semantics are implemented.
- Does not implement `rg`/`find`/`grep` alias injection; this capability relies on bundled search assets and is designed separately.
- The cleanup sweep is triggered in the adapter lifecycle and does not introduce the global cleanup orchestrator.
