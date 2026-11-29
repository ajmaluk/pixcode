# CLI Standalone Platform CI Packaging

## Goals and Boundaries

The existing GitLab pipeline provides six independent manual CLI SEA packaging jobs: macOS, Linux, and Windows arm64/x64.
Jobs do not run by default, failures do not block desktop releases; they do not depend on desktop builds, Helpers, remote resources, or MR approve jobs.
Clicking a CLI job itself is the explicit action for this build and upload. Existing workflows decide whether pipelines are created; the CLI does not expand trigger sources.
Desktop jobs, desktop resource preparation, installer collection, signing, notarization, and release DAGs are unchanged, and this does not enter Preview child pipelines.

## Build Contract

Standalone entry `node scripts/ci-cli-sea.mjs --target <target> --shared-root <path>`.
Targets use existing SEA naming: darwin-arm64, darwin-x64, linux-arm64, linux-x64, win-arm64, win-x64.
Darwin and win targets first use `node-gyp rebuild --arch=<arch>` to rebuild `packages/pixcode-cua`'s `ax_native.node` for the target architecture (required for SEA built-in computer-use, see `apps/pixcode-cli/docs/design/v2/cua-standalone-in-process-broker.md`); then first compile root shared packages without build scripts, then build CLI packages and their complete dependency closure by dependency graph through the root pnpm workspace, finally generating ordinary pixcode.cjs and calling the existing build-sea single-platform entry.
The CLI sub-workspace Turbo graph alone must not be used, otherwise root model-option-map and other TUI runtime dependencies would be missed.
In SEA staging resources, workspace package exports/main/module src paths are mapped to compiled dist files; source package.json files are unchanged, and TS source files are not stuffed into release packages.
SEA dependencies must not be deduplicated by package name alone: same names with different source versions are placed in consumers' nested node_modules per Node resolution rules, reusing only identical visible versions. Regressions use synthetic same-name different-version cases to cover placement rules; after contracts migrated to Zod 4, the TUI runtime closure has only one Zod version.
The fixed --all build:sea must not be called. Node versions are validated by existing ci:assert-node, and CLI versions come from apps/pixcode-cli/package.json.
Existing SEA signing and verification are retained: macOS host ad-hoc signing, local-target --version smoke tests, cross-architecture targets explicitly skip execution.
After generating JS, first run build-sea.test.mjs, including TUI loading after standalone unpacking; on failure, do not generate or upload SEA.

## Upload and Concurrency

Reuse desktop CI runners, registries, dependency install functions, and shared-directory file copy methods; do not call desktop installer filtering scripts.
Shared roots use PIXCODE_CI_SHARED_ROOT (macOS), PIXCODE_CI_LINUX_CONTAINER_OUT (Linux), PIXCODE_CI_WINDOWS_SHARED_ROOT (Windows).
All denote shared pixcode directories, with targets retained as `<shared-root>/deps/pixcode-cli-<CLI version>/<existing SEA filename>`.
The new job-internal variable CLI_SEA_TARGET only selects build targets and is not passed into product runtime config.
Shared roots must already exist, avoiding quietly creating local substitute directories when mounts are lost.

```mermaid
sequenceDiagram
  participant J as Manual CLI job (same-target resource_group)
  participant B as Existing SEA build
  participant S as Shared version directory
  J->>B: Build dependencies, JS, specified-platform SEA
  B-->>J: Successful single-platform file
  J->>S: Copy to exclusive temporary directory
  J->>S: rename to replace current platform file
  J->>S: Delete this temporary directory
```

Same-platform jobs serialize across pipelines; later-executed jobs with successful uploads overwrite that platform's file. Different platforms can run in parallel, without writing shared manifests or deleting version directories.
Copy failures retain old files; rename failures error directly, without deleting old files first as fallback. When source files are empty, targets illegal, mounts unavailable, or builds fail, do not publish.
Job logs record commit, pipeline, version, target, and target path to trace overwrite sources. Original all-platform manual SMB upload commands remain unchanged; do not overwrite the same version simultaneously with CI.

## CLI Standalone Version Maintenance

The CLI uses standalone config `apps/pixcode-cli/.release-it.json`, sharing only the repository-installed release-it tool, without loading root desktop `.release-it.mjs`.
Commands execute in the `apps/pixcode-cli` working directory, using that directory's package.json version as the sole input and modification target; root versions, CLI entry subpackage versions, desktop changelogs, and runtime descriptors are unchanged.

```bash
pnpm release:cli                 # Interactively select new version
pnpm release:cli patch --ci      # Increment CLI patch only
pnpm release:cli minor --ci
pnpm release:cli 0.17.0 --ci     # Explicitly specify version
pnpm release:cli:dry patch --ci  # Preview, no disk writes
pnpm --dir apps/pixcode-cli run release patch --ci
```

Git operations, npm publish, and GitHub/GitLab releases are disabled by default, without automatic building or uploading; version changes merge through normal commits/MRs, after which users select corresponding CI jobs.
Reason: current desktop workflows take effect for all tags, and CLI bumps should not accidentally start desktop releases. The CLI does not reuse desktop changelog plugins or tag naming.
CLI package.json provides both `release` and `release:dry`, and root package.json provides `release:cli` and `release:cli:dry` forwarding entries.
Increment, explicit version, and prerelease handling all use release-it native behavior; no separate SemVer increment logic is written, and no environment variables are added.
Preview entries use `--release-version` to compute only the next version: current release-it 19.2.4's npm plugin marks `npm version` as a non-write command, so native `--dry-run` still modifies manifests; therefore do not directly use native `--dry-run`.

Verification executes real release-it in standalone temporary Git projects: patch/minor/explicit versions change only CLI package.json, CLI direct entries support major, dry-run changes no files, and HEAD/tags/root versions/changelogs remain unchanged.

## Acceptance

- Six-platform name and filename mappings, single-platform builds only; any prerequisite build failure stops continuation or upload.
- Temporary shared directory tests cover first upload, same-platform overwrite, other-platform retention, different-platform parallelism, illegal inputs, and missing/empty artifact failures.
- Validate CI jobs' manual/allow_failure/needs/resource_group and template inheritance, with original desktop CI files byte-unchanged.
- Run script unit tests, CI config static validation, architecture:check, typecheck, lint; actual runners verify each OS's mounts, SEA, and overwrite behavior.
- This round involves no APP interaction or desktop continuous / web replayable chains, and adds no UI E2E.

## Local Verification Record (2026-09-15)

- Root typecheck, lint, architecture:check, CI static checks, and this round's file format checks passed; root lint has 43 pre-existing warnings.
- Single-platform upload and CI config tests and SEA packaging regressions passed; unpacked TUI loaded successfully in standalone temporary directories.
- macOS arm64 completed real SEA blob generation, injection, ad-hoc signing, and --version (0.16.9). Due to slow Node downloads, locally the existing --node-binary parameter specified current same-version Node 24.12.0; CI still uses original download and validation flows.
- CLI package full tests: 307 of 309 passed, with two provider registry test failures; identical failures were reproduced with HEAD original CLI source in isolated temporary directories. CLI workspace lint additionally has pre-existing max-lines errors, with modification scope not expanded this round.
- Local glab is not logged into the repository's GitLab, so server-side CI lint, real runner scheduling, and publishing to shared directories were not executed; Windows/Linux actual execution, SMB rename overwrites, and cross-architecture binary runs need acceptance on corresponding runners.

## CLI Packaging Success Notifications

Each platform sends one Feishu success card via `ci-cli-sea.mjs` after SEA build and upload complete, reusing existing notification services, the `ci.build.completed` scenario, and recipient config. Card titles explicitly mark CLI, containing version, platform, branch, committer/info, horizontally arranged download buttons on the same row, and Job buttons. Download addresses are generated via `resolveIntranetDepsBaseUrl` and actual publish directories/filenames.

Order: `build -> single-platform upload success -> Feishu notification`. Build or upload failures do not send success notifications; missing notification credentials or notification service failures only log warnings, without changing build success status. Reuse `PIXCODE_FEISHU_NOTIFY_TOKEN`, `PIXCODE_FEISHU_NOTIFY_BASE_URL`, `FEISHU_RECEIVE_ID`/`FEISHU_RECEIVE_ID_TYPE`; skip notifications when `SANDBOX_RELEASE=1` or tags contain test (case-insensitive). Each manual rerun success notifies again, without adding deduplication state. Desktop notification entries and DAGs are unchanged.

Verification: mock notification services check six-platform addresses and cards, missing token/send failure/sandbox skip; orchestration tests verify upload-before-notify and no sending on failure.
