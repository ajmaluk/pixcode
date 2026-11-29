# CI Cache Strategy: Workspace Persistence Replaces GitLab Cache

> Spec-first document. This document defines the sole legal strategy for Node dependency caches such as `.pnpm-store` / `.npm-cache` in CI,
> and the validation rules of the anti-regression guard. This document must be updated first before modifying the cache strategy.

## 1. Background and problem

Measured (pipeline #260842, MR !1954, 2026-08-13), multiple jobs' time was consumed by GitLab cache archiving/extraction:

| Job                         | Total time  | restore_cache | archive_cache | Share |
| --------------------------- | ----------- | ------------- | ------------- | ----- |
| `build:desktop:app`         | 670s        | 173s          | 474s          | 97%   |
| `build:remote:assets`       | 939s        | 271s          | 611s          | 94%   |
| `build:linux:arm64` / `x64` | 340s / 356s | 26s           | 89s           | ~34%  |

Root-cause chain:

1. **No shared cache server**. The job logs explicitly output `No URL provided, cache will not be uploaded to shared cache server`;
   the cache zip exists only on the runner's local disk and never reaches another machine.
2. **Shell runner workspaces are reused across jobs**. `GIT_CLEAN_FLAGS` already excludes `.pnpm-store/` and `.npm-cache/`;
   these directories naturally survive between jobs, and the cache's "extract and overwrite" is completely identical to the workspace content — a purely useless action.
3. **Store bloat amplifies the cost**. `.pnpm-store` accumulated to 738,472 files (the pnpm store only grows and never shrinks;
   a single runner workspace has installed the union of lockfile dependencies from all branches; `pnpm store prune` is deliberately disabled because of reflink conflicts with parallel jobs (`ERR_PNPM_ENOENT`), see the maintain-node-cache comment in `.gitlab/ci/10-scripts.yml`),
   and the single archiving cost deteriorated from the template comment's estimated 40~60s to 474s/611s.

The repository already has a verified counterexample: the Windows packaging job (pull-only, no local cache hit) took only 25s for pnpm install,
and the macOS packaging job only 7.3s; `ELECTRON_CACHE` (GB-scale) never goes through GitLab cache and relies purely on `GIT_CLEAN_FLAGS`
workspace persistence. **"Workspace persistence" is a pattern already verified feasible by the Windows/macOS/Electron chains.**

## 2. Decision

```
[Deprecated]                                [Sole legal approach]
GitLab cache packaging Node dependencies    GIT_CLEAN_FLAGS exclusion + workspace reuse
  job end: enumerate+compress 730k files    job end: no action (0s)
  job start: extract over identical content job start: direct workspace hit (0s)
```

- **Node dependency caches (`.pnpm-store` / `.npm-cache` / `.next/cache`) must never declare GitLab cache.**
  Workspace persistence (the `GIT_CLEAN_FLAGS` exclusions) is the sole source of truth.
- **`packages/desktop/mock-cdn/` (remote assets binaries) likewise switches to workspace persistence**,
  with invalidation management relying on the old release cleanup logic already in the `build:remote:assets` script,
  and the `remote-assets-cache-key.txt` key aggregation mechanism that previously served it is deprecated and deleted.
- Cold start (new runner / workspace cleared) accepts one full `pnpm install`:
  measured 25s (Windows, npmmirror mirror) ~ 121s (macOS full), negligible compared with the archiving waste.
- `.ci:maintain-node-cache` (24h `npm cache verify` + bad store isolation rebuild retry) is retained,
  responsible for workspace store health and disk governance.

## 3. Change list

| File                                     | Change                                                                                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.gitlab/ci/00-workflow.yml`             | Delete the `.ci:npm-cache` / `.ci:npm-cache:pull` templates; append `-e packages/desktop/mock-cdn/` to `GIT_CLEAN_FLAGS`                                                         |
| `.gitlab/ci/30-build.yml`                | Delete all cache references from `build:desktop:app`, `.build:linux:template`, `build:remote:assets` (two caches), and the macos/cua-helper/web-remote-control/windows templates |
| `.gitlab/ci/remote-assets-cache-key.txt` | Delete (cache key aggregation mechanism deprecated)                                                                                                                              |
| `scripts/ci/ci-lint-pipeline.mjs`        | Add the guard (rules in §4)                                                                                                                                                      |
| `scripts/test/ci-lint-pipeline.test.mjs` | Guard unit tests (node:test)                                                                                                                                                     |
| `docs/desktop-ci-cd.md`                  | Sync the 00-workflow.yml description (remove the "npm/pnpm cache templates")                                                                                                     |

## 4. Anti-regression guard rules

`node scripts/ci/ci-lint-pipeline.mjs` scans `.gitlab-ci.yml` and `.gitlab/ci/*.yml`, with rules:

- **R1**: The paths of any `cache:` declaration (block style, `paths:` list, flow list, `!reference` reference)
  must not contain `.pnpm-store` / `.npm-cache` / `.next/cache`.
- **R2**: No `!reference` reference to `.ci:npm-cache` / `.ci:npm-cache:pull` may appear (the templates are deleted; appearance means a bad reference).
- **R3**: For each entry containing a top-level `workflow:`, the `GIT_CLEAN_FLAGS` after merging unconditional local includes must contain the exclusions
  `node_modules/`, `.pnpm-store/`, `.npm-cache/`, `.tmp/`, `.electron-cache/`, `.electron-builder-cache/`, and `packages/desktop/mock-cdn/`.
  The entry's own variables take priority over includes; conditional includes do not count as necessarily inherited cache protection, avoiding protection lapsing with the condition.
- The ordinary pipeline and the independent security pipeline for release MR / schedule jointly include `.gitlab/ci/05-workspace-variables.yml`,
  reusing Node version, dependency and Electron cache locations, registry, clean exclusions, and submodule strategy; product release variables remain maintained by the ordinary entry.
- Both ordinary build and security jobs first install dependencies, then run the cache guard; the `yaml` used by the guard must be explicitly declared by the root project and cannot rely on workspace cache or subpackage hoisting results.
  Cold-start regression must verify executability after installation in a temporary directory without `node_modules`. Verification, beyond configuration tests, must also inspect the actual `get_sources` logs,
  confirming that the persistent directories above are not deleted when reusing a runner.

If GitLab cache ever needs to be restored for a directory in the future, the judgment criteria (all must be met, and this document and the guard must be updated first) are:

1. The directory would be cleaned away by `get_sources`' git clean (workspace persistence cannot work); and
2. The cost of reacquisition is significantly higher than the archiving/extraction cost; and
3. A shared cache server is configured (otherwise the cache only ever stays local and archiving is necessarily wasted effort).

## 5. Store bloat governance (disk layer)

After the strategy switch, bloat degrades from "wasting 20 minutes per pipeline" to "slow disk growth". Governance options:

- **A (recommended)**: A nightly off-peak schedule pipeline, where a single job exclusively occupying the runner runs `rm -rf .pnpm-store` to rebuild
  (single-job exclusivity means no reflink concurrency conflict; the cost is a full install of ~2min for the next day's first job).
- **B**: Accept the status quo and clean manually when the runner disk watermark alarms.

## 6. Expected effect

| Job                         | Before        | After                                                      |
| --------------------------- | ------------- | ---------------------------------------------------------- |
| `build:desktop:app`         | 11m10s        | ~25s                                                       |
| `build:remote:assets`       | 15m39s        | ~60s                                                       |
| `build:linux:arm64` / `x64` | 5m41s / 5m57s | ~4m05s / ~4m20s                                            |
| Overall pipeline (MR)       | ~34min        | ~23min (critical path is `build:windows:arm64` at 22.5min) |
