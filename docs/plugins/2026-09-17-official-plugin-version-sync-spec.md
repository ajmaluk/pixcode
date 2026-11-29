# Official Plugin Version Sync Spec: node-repl-host / Browser Use 0.5.0 & Computer Use 0.6.0

> Date: 2026-09-17
> Status: Implemented and verified
> Related change: Computer Use rebuilt on the `node_repl` SDK; `node_repl` host extracted from Browser Use into standalone official plugin `@pixcode/node-repl-host`.

This specification covers three packages together because their version source-of-truth lists **changed structurally**: of Browser Use's original five sources of truth, the fifth (`NODE_REPL_SERVER_VERSION`) moved with the extracted host into `node-repl-host`'s own record. The previous per-release `docs/browser-use/*-browser-use-plugin-version-*-spec.md` specs described a single plugin and could not express post-extraction ownership.

## 1. Version Decisions

| Package                                       | Old Version | New Version | Rationale                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ----------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@pixcode/browser-use-plugin`                 | 0.4.2       | 0.5.0       | Release unit contents changed: the `node_repl` MCP server is no longer carried by this plugin (`dist/mcp/server.js` removed from seed manifest), leaving only skill, client runtime, and docs. This is a packaging change rather than a bugfix, so bump minor. |
| `@pixcode/node-repl-host`                     | 0.4.2       | 0.5.0       | Host contract changed: extracted from Browser Use into a standalone seed unit, with tool surfaces updated alongside Computer Use's `node_repl` SDK rebuild. On extraction it inherited Browser Use's `0.4.2`, and now steps to `0.5.0` together.               |
| `pixcode-cua` / `@pixcode/pixcode-cua-plugin` | 0.5.14      | 0.6.0       | Breaking producer rebuild (`feat(cua)!`: breaking refactor of tool surface, background input, and observation surface); a patch bump would not distinguish old vs new producers downstream.                                                                    |

The matching version numbers between `node-repl-host` and Browser Use are **a historical coincidence**, not coupling: each bumps independently, as documented inline on `NODE_REPL_SERVER_VERSION`.

## 2. Version Sources of Truth

### 2.1 Browser Use (4 places, manually maintained)

1. `apps/pixcode-cli/packages/browser-use-plugin/package.json`
2. `apps/pixcode-cli/packages/browser-use-plugin/.pixcode-plugin/plugin.json`
3. `browser-use` entry in Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`
4. `browser-use` entry in SEA `officialSeaPlugins`

The former fifth place (`NODE_REPL_SERVER_VERSION`) no longer belongs to this plugin — it moved with the host to `node-repl-host`.

### 2.2 node-repl-host (5 places, manually maintained)

1. `apps/pixcode-cli/packages/node-repl-host/package.json`
2. `apps/pixcode-cli/packages/node-repl-host/.pixcode-plugin/plugin.json`
3. `node-repl-host` entry in Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`
4. `node-repl-host` entry in SEA `officialSeaPlugins`
5. `NODE_REPL_SERVER_VERSION` in `src/tool-contract.ts` (i.e. MCP `serverInfo.version`)

`dist-types/` is a `tsc` declaration output and is not committed to git (matching `browser-use-plugin`). Package `exports` point directly to `src/*.ts`, so no consumer reads `dist-types/`; keeping it in git caused dirty diffs on every `src` edit and risked drifting behind `src`.

`node-repl-host` is not a user-facing plugin: it has no skill, no marketplace listing, and no icon, but must always be embedded with releases because both Browser Use and Computer Use depend on it as their host.

### 2.3 Computer Use (machine-derived, **do not edit manually**)

The version source of truth for CUA is `version` in workspace package `packages/pixcode-cua/package.json` (since 2026-09 CUA merged into the monorepo; git SHA pinning, `bump-pixcode-cua-producer.mjs`, and `upstream.json` were removed — see `docs/cua/pixcode-cua-monorepo-migration.md`). The following locations are written by `check-version-coherence.mjs` and manual edits will be flagged as drift by `--check`:

- Producer `plugin/.pixcode-plugin/plugin.json`
- Wrapper `package.json` and `.pixcode-plugin/plugin.json`
- `computer-use` entry in Bootstrap `OFFICIAL_PLUGIN_DEFINITIONS`
- `workspace:*` dependency declarations on `@pixcode/pixcode-cua` across consumers (`desktop` / `services` / `node-repl-host` / `core` / `adapters` / `wrapper`)

`dist/` is not committed to git: the version is injected into bundles via esbuild define `__PIXCODE_CUA_VERSION__`, so after bumping the version you must re-run `pnpm build:cua` (run by root `prepare` and CI install), otherwise local `dist` retains the old version.

## 3. Release and Cache Pipeline

```text
browser-use:     package / manifest / Bootstrap / SEA              = 0.5.0
node-repl-host:  package / manifest / Bootstrap / SEA / serverInfo = 0.5.0
computer-use:    workspace package -> wrapper / Bootstrap           = 0.6.0
                         |
                         v
 filesystem / SEA / Desktop / remote official assets
                         |
                         v
 seed temp -> atomic promote -> <plugin>/<version>
                         |
                         v
 New runtime takes effect with its version identity
```

Official cache directory names include the version, so bumps seed into a new directory; older directories may remain as historical cache, while official discovery must point only to the new version.

## 4. Compatibility Boundaries

- No protocol or `ToolResultPayload` shape changes; only version identities and their sync points changed.
- Historical version specs (`0.4.1`, `0.4.2`, etc.) continue to record their historical versions and are **not rewritten to the new versions**.
- The Browser Use SEA entry comment previously hardcoded the version number; it was updated to version-neutral wording to remove an unnecessary drift point (the `document-skills` entry comment in the same file was already version-neutral).

## 5. Mechanical Drift Checks

| Check                                                                                               | Coverage                                                                                                                  |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `plugins.test.ts` "keeps every bundled plugin package, manifest, and seed version aligned"          | Compares package / manifest / Bootstrap definition per official plugin                                                    |
| `build-sea.test.mjs` "keeps SEA official plugin versions aligned with package and plugin manifests" | Compares package / manifest / SEA list per SEA entry                                                                      |
| `node-repl-host/test/mcp-server.test.ts`                                                            | Pins `serverInfo.version` == package `package.json.version`                                                               |
| `check-version-coherence.mjs --check`                                                               | Pins the full CUA chain (workspace producer / producer manifest / wrapper / official definition / consumer `workspace:*`) |

## 6. Verification

Recorded in the corresponding commit verification: producer typecheck / lint / unit tests; consumer `pnpm typecheck`, `pnpm lint`, `pnpm architecture:check --changed`, affected unit tests, and CLI sub-workspace unit tests.
