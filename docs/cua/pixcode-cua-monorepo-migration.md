# pixcode-cua merged into the PixCode monorepo

## Goal

`@pixcode/pixcode-cua` (the CUA producer: MCP server, Helper runtime, `ax_native.node`, node_repl SDK, official Skill) moves from the standalone repository `git.example.invalid/codegeex/pixcode-cua` into PixCode's `packages/pixcode-cua/`, becoming an ordinary workspace package:

- Consumers uniformly use `workspace:*`; there is no longer a git SHA pin, and private-repository credentials such as `PIXCODE_CUA_GIT_TOKEN` are no longer needed.
- `dist/` is not committed to git; it is produced by `pnpm build:cua`; the root `prepare` and CI build automatically after install.
- CUA unit tests, evals, and real-device e2e join PixCode CI; PixCode desktop packaging uses the in-workspace build artifacts directly.
- Licensing follows PixCode (Apache-2.0), and toolchains such as TypeScript align with the root repository.

Import baseline: `pixcode-cua@4a3c507dd16f3ed840e87bc92e709ce339e6a4f3` (v0.6.4), landed as one squash snapshot commit whose trailer `Imported-From` records the source.

## Directory layout

```
packages/pixcode-cua/
  src/            TypeScript sources (MCP server, broker, Helper, SDK); src/native/ holds the ax_native N-API sources
  binding.gyp     ax_native.node build description
  test/           vitest unit tests (the root vitest cua project)
  tests/          python unittest, parity fixtures (only <1MB samples kept)
  evals/          pixcode-gui-eval (standalone lockfile, not in the workspace)
  scripts/        build / native / live smoke / real-device e2e gate
  plugin/         the single source of truth for the official Skill (SKILL.md) and plugin.json
docs/cua/producer/ externally valid CUA producer documentation
```

## Content not moved with the migration

| Content                                                                                                      | Reason                                                                                  |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `dist/`                                                                                                      | Becomes a build artifact                                                                |
| Standalone-repository CI (`.gitlab-ci*`, lore trailer, merge gate, AI review, dist freshness, package smoke) | Replaced by PixCode CI and MR rules                                                     |
| remote smoke (Linux/Windows remote act-verify, frame-pixel remote gate)                                      | Depends on private remote machines; not reproducible verification inside the repository |
| Large parity fixtures (11 sample groups ≥1MB and their derivatives)                                          | Repository size; oracle sync trimmed, remaining samples still cover all encoding paths  |
| Internal process documents (test evidence, plans, known issues, CI process)                                  | Only valid for the original repository's maintenance process                            |
| Original MIT LICENSE, standalone lockfile                                                                    | Licensing and dependency lock follow PixCode                                            |

## Versions and pins

- The single source of truth for the CUA version: `version` in `packages/pixcode-cua/package.json`. It is still inlined into `SERVER_VERSION` at build time.
- The pin toolchain is deleted: `bump-pixcode-cua-producer.mjs`, `check-cua-baseline.mjs`, `sync-skill-from-pixcode-cua.mjs`, `upstream.json`.
- `check-version-coherence.mjs` reads the workspace package's `package.json` and `plugin/` directly; the plugin-side Skill is synced from `packages/pixcode-cua/plugin/`, and the 14 KiB budget guard is kept.
- The Windows Helper artifact name `@pixcode/pixcode-cua-helper-runtime` is kept as a release-artifact name and is no longer an npm dependency alias.

## Build path

```
pnpm install
  └─ pixcode-cua install hook: node-gyp builds ax_native.node (best-effort on non-macOS/failure)
  └─ root prepare: husky && pnpm build:cua
        └─ tsc -b tsconfig.build.json && node scripts/build.mjs  → packages/pixcode-cua/dist
Consumers (desktop / services / cli adapters / core / node-repl-host / pixcode-cua-plugin)
  └─ resolve @pixcode/pixcode-cua → dist/** through the workspace symlink
```

`typecheck`, CUA standalone tests, `dev:desktop`, `build:cua-helper`, and the steps after CI install all depend on `dist` already existing.

The eval dependency regression test also checks that CI install precedes evaluator execution, and that the root `prepare` calls `build:cua` pointing at the workspace producer. CI no longer runs `pnpm build:cua` separately again, and tests must not keep requiring that removed command.

In-package lint uses its own `packages/pixcode-cua/.oxlintrc.json` (oxlint default rules, consistent with the original repository) and does not inherit the root configuration's `max-lines`; the root `pnpm lint` skips this package through `ignorePatterns`.

## CI

| job                    | Trigger                                                                                                    | Content                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `cua:unit:macos`       | MR changes `packages/pixcode-cua/**` (released through `approve:merge-request`) or web/api manual pipeline | install (root prepare builds dist) → typecheck + oxlint → vitest cua project |
| `cua:eval:macos`       | Same as above                                                                                              | pixcode-gui-eval definition validation and node tests, all python unittests  |
| `cua:real-e2e:macos`   | Manually triggered under MR / web / api; failure does not block                                            | Starts the product broker and runs the CUA e2e gate on a real device         |
| Helper build/packaging | Existing rules                                                                                             | Producer SHA from `CI_COMMIT_SHA`, version from the workspace package        |

Docker / Jenkins no longer rewrite git URLs or inject pixcode-cua credentials (Jenkins `pixcode-cua.gitlab-read` can be reclaimed):

- web-share: neither runtime nor build involves CUA; the image contains no git and does not copy `packages/pixcode-cua`.
- web-remote-control v4: puts `packages/pixcode-cua` into the build context; after `pnpm install --ignore-scripts`, runs `pnpm build:cua` first, then builds the Web app.

Both images install with `--ignore-scripts`, naturally skipping native compilation.

## Verification

- After `pnpm install`, `packages/pixcode-cua/dist` and `ax_native.node` exist.
- `pnpm typecheck`, `pnpm lint`, `pnpm test:unit` (including the cua project), and `pnpm verify:pre-push` pass.
- `pnpm build:cua-helper` can produce the Helper.
- `PIXCODE_CUA_DEV_MODE=1 pnpm dev:desktop` can bring up the Helper and complete a real CUA call.
