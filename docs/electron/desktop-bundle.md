# Desktop packaging parameters

`pnpm bundle:desktop` now supports specifying the target operating system and CPU architecture through parameters, driving desktop packaging for different platforms.

## Desktop stdio Agent bytecode experiment

`pnpm dev:desktop:bytecode` reuses the ordinary Dev full build, then uses the currently installed Electron
Node mode to precompile `apps/pixcode-cli/packages/cli/dist/pixcode.cjs`, generating in the same directory the
`pixcode.bytecode.cjs` loader, `pixcode.bytecode-<sha256>.jsc`, and
`pixcode.bytecode-runtime-<sha256>.cjs`. Ordinary `pnpm dev:desktop` continues running JS,
for A/B comparison under the same version and workload. To regenerate only the bytecode, run
`pnpm build:desktop-agent:bytecode` (first ensure the ordinary CLI bundle is updated).

Build/bytecode format is owned by the desktop build scripts; entry selection remains owned by the existing Agent command resolver.
The Dev launcher passes the option to the Host through `PIXCODE_DESKTOP_AGENT_BYTECODE=1`; it affects only
the in-Electron workspace CLI bundle, not explicit Agent commands, SSH/WSL native Agents,
or the production packaging flow. This variable is not a CLI product feature parameter; for the full contract see
[Agent Server spec](../../apps/pixcode-cli/docs/design/v2/pixcode-protocol-agent-server.md).

```text
Dev build → ordinary pixcode.cjs → matching Electron Node compilation → bytecode + loader
Host command resolver → Electron Node loader → original app-server --stdio
                                         └→ original session/queue/stream owner
Host storage Worker → ordinary pixcode.cjs --prepare-storage → original storage startup gate
```

The loader must validate Electron/Node/V8, platform, architecture, V8 cache identity, and bytecode digest before executing the CLI;
mismatches, missing files, or cache rejection must error and cannot silently fall back to JS. Precompilation must not execute the user CLI; the loader
prints no diagnostics to stdout and does not change argv, cwd, module relative paths, or stdio lifecycle.
The storage-preparation Worker keeps the JS entry, avoiding snapshot incompatibility across Electron process types; desktop
continuous and mobile replayable owner/recovery boundaries keep their original contracts.

This experiment uses equal-length ASCII space placeholders and disables lazy compilation and bytecode reclamation; it has not yet removed V8's source references.
It promises no heap-usage reduction and is not a source-encryption scheme; ordinary JS stays in the development directory for comparison and storage preparation.
Acceptance must cover CommonJS/dynamic import, argv/resource paths, toString of dynamically generated functions, error paths,
runtime mismatch/corruption, real stdio handshake, and EOF. Comparisons record runtime, bundle digest, startup time,
post-GC heapUsed, and RSS; the Strings category in user screenshots cannot be equated directly with source occupancy.

## Default behavior

With no parameters, the existing defaults hold: `mac` + `arm64`.

```bash
pnpm bundle:desktop
```

## Explicitly specifying the target platform

Named parameters:

```bash
pnpm bundle:desktop -- --os mac --arch x64
pnpm bundle:desktop -- --os win --arch x64
pnpm bundle:desktop -- --os linux --arch arm64
```

Positional parameters:

```bash
pnpm bundle:desktop -- win arm64
```

## Supported values

- `os`: `mac` / `win` / `linux`
- `arch`: `x64` / `arm64`

Common aliases are also compatible: `macos`, `darwin`, `windows`, `amd64`, `aarch64`.

## CI / script scenarios

If CLI parameters are inconvenient, environment variables can be used:

```bash
PIXCODE_TARGET_OS=linux PIXCODE_TARGET_ARCH=x64 pnpm bundle:desktop

Production release packaging no longer injects a configurable generic update feed. New clients use the server manifest provider at runtime; electron-builder's generic `publish.url` keeps only a local placeholder. Packaged apps resolve the update-check API through the existing endpoint and ignore `PIXCODE_UPDATE_FEED_URL` and `--pixcode-update-feed-url`; only unpackaged development mode can override the full manifest URL through these two entry points.
```

## Pre-check

To confirm only which target combination will finally execute, run a dry run first:

```bash
pnpm bundle:desktop -- --os linux --arch x64 --dry-run
```

## CI staged packaging

GitLab CI first runs resource preparation and the desktop build separately, then calls bundle to actually produce installers.
In that case the following two parameters skip repeated steps:

```bash
pnpm bundle:desktop -- --os mac --arch arm64 --skip-prepare --skip-build
```

Equivalent environment variables:

```bash
PIXCODE_SKIP_PREPARE=1 PIXCODE_SKIP_BUILD=1 pnpm bundle:desktop
```

## Production artifact safety closure

- `packages/desktop/scripts/run-production-build.mjs` must explicitly inject
  `NODE_ENV=production` for `tsup` and `vite build`.
- Before the production build starts, `out/main`, `out/host`, `out/preload`, `out/renderer`, and dev ready
  markers must be cleaned, while keeping `out/metadata`. The reason is that tsup does not automatically delete old chunks, and historical uncompressed artifacts would be
  brought back into the installer by electron-builder's `out/**/*`.
- `packages/desktop/tsup.config.ts` in production must enable
  `minify` for the three Node artifact groups `main`, `host`, and `preload`, disable `sourcemap`, and set `legalComments: "none"`, avoiding release packages retaining source comments or
  `sourceMappingURL=*.map` entries.
- `packages/desktop/electron-builder.config.js`'s `afterPack` must keep cleaning `*.map` and
  JS/CSS `sourceMappingURL` comments from the final resources. The reason is that electron-builder's `files` trimming covers only main-package files,
  while afterPack runtime dependency injection, `app.asar.unpacked`, and `extraResources` can still bring back third-party
  sourcemap trailers.
- `packages/desktop/scripts/bundle.mjs`'s `requiredRuntimeModules` (artifact mechanical validation) must be a
  subset of `packages/desktop/electron-builder.config.js`'s `REQUIRED_ASAR_RUNTIME_MODULES` (afterPack injection).
  The reason is that validation only judges whether a module is in app.asar; afterPack injection actually completes the dependency closure in the artifact;
  adding validation without injection leaves no stage responsible for completing that module's sub-dependencies, discoverable only as failure at packaging end.
  The injection list expands recursively by the `package.json` dependency closure; modules already in the artifact are skipped, and duplicate registration does not change the artifact.
- Development mode still keeps tsup sourcemaps for local main/host/preload debugging; production neither generates nor exposes sourcemaps.
