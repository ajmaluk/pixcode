# PixCode Computer Use External Installation Loop

## Background

The PixCode Computer Use Helper must run as an independent `.app` to become an independent macOS TCC responsible process. The release package carries the signed Helper in `PixCode.app/Contents/Resources/cua-helper/`; at runtime it is first validated and copied to a stable user-level path, then launched through LaunchServices. It is not an Electron child process and does not use `Contents/Library/Helpers`.

The product install location is fixed as:

```text
${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/PixCode Computer Use.app
```

The internal `PixCode Preview` shares tasks, configuration, and credentials in `PIXCODE_HOME` with the production version, but uses an independent Helper version directory, avoiding two different App versions overwriting each other or triggering downgrade protection when using CUA in turn:

```text
${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/preview/PixCode Computer Use.app
```

That path is injected by the desktop Host with `PIXCODE_CUA_HELPER_INSTALL_VARIANT=preview`, changing only the CUA runtime component location, not the business data root. Both Helper bundles keep the signing identity `dev.pixcode.cua-helper`, so the macOS Accessibility / Screen Recording authorization subject still displays as the same `PixCode Computer Use`.

## Installation Source

The production product has only one installation source: `Contents/Resources/cua-helper/PixCode Computer Use.app` inside the current PixCode.app. When missing, invalid, or unreadable, it fails closed directly; product code does not attempt network downloads and has no download fallback. Therefore build and signing gates must ensure this arm64 Helper ships with the main App.

The following overrides belong only to explicit local development mode and must not serve as product distribution configuration:

- `PIXCODE_CUA_HELPER_DOWNLOAD_URL`: complete zip URL.
- `PIXCODE_CUA_HELPER_DOWNLOAD_BASE_URL`: version-directory base URL.
- `PIXCODE_CUA_HELPER_VERSION`: expected Helper version of the local download package.
- `PIXCODE_CUA_HELPER_TEAM_ID`: expected signing TeamIdentifier. **When unconfigured, it defaults to anchoring the official PixCode team `8A5X4JJ39T` (equivalent to certificate pinning), not "any non-ad-hoc team"**; this variable is only for explicit override during development or team changes.
- `PIXCODE_CUA_HELPER_ALLOW_UNSIGNED_LOCAL=1`: only for local development debugging. This mode does not download and does not pass release signing/Gatekeeper acceptance; when the source is a bundled Helper explicitly provided by the current checkout, even with the same version number, it must compare artifact content and atomically refresh the install when changed, prohibiting silent reuse of an old Helper.
- `PIXCODE_CUA_PRODUCT_HELPER=0|false|off` (macOS/Windows): explicitly disables the default-enabled product Helper resolver; when disabled, no host is created, no Helper starts, and no TCC prompt appears. When unset or explicitly `1|true|on`, desktop-local starts the external Helper on demand and injects the random socket/token only to the trusted shared `node_repl` host.

## Validation

Before replacing an existing Helper, the installer must validate in a staging directory. The product-embedded source binds by build ID, signature, bundle id, architecture, and Gatekeeper, without relying on the runtime version constant once misparsed as `0.0.0`; local download sources still check version:

- `Info.plist` `CFBundleIdentifier` must be `dev.pixcode.cua-helper`.
- For local download sources, `CFBundleShortVersionString` or `CFBundleVersion` must equal the expected version.
- `Contents/MacOS/<CFBundleExecutable>` must contain the current target arch.
- `codesign --verify --deep --strict` must pass.
- `codesign -dv --verbose=4` must read a non-ad-hoc `TeamIdentifier` equal to the expected team (default `8A5X4JJ39T`, overridable with `PIXCODE_CUA_HELPER_TEAM_ID`). Under release validation, an empty `expectedTeamIdentifier` is rejected directly (fail-closed); packages without an anchored team are not accepted.
- `spctl -a -vv -t exec` must pass, verifying Gatekeeper/notarization results.

On validation failure, the Helper must not start and the socket/token must not be injected to the shared `node_repl` host.

## Local Dev Mode

> The Helper and the model-side SDK/node_repl bridge are two independent asset classes. When the Helper shows ready but tools remain unavailable, also check the Dev build, plugin cache, and session MCP registration chain in [`cua-dev-mcp-runtime-assets.md`](./cua-dev-mcp-runtime-assets.md).

`PIXCODE_CUA_HELPER_ALLOW_UNSIGNED_LOCAL=1` addresses iteration testing on development machines without a Developer ID signing identity. The product Helper resolver is enabled by default and needs no extra enabling variable; only `PIXCODE_CUA_PRODUCT_HELPER=0|false|off` disables it. This mode retains bundle id, version, architecture, and Mach-O structure validation, but allows ad-hoc/unsigned signatures and skips Gatekeeper/notarization; after passing, it still launches the external Helper through LaunchServices on the product path and injects the random socket/token to the trusted shared `node_repl` host.

After explicitly enabling the unsigned-local mode above, unpackaged macOS desktop prefers a non-empty `PIXCODE_CUA_BUNDLED_HELPER_APP_PATH` as the local bundled source; when unset, empty, or whitespace-only, it falls back to `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/dev/PixCode Computer Use Dev.app`. Missing paths or validation failures fail closed and never fall back to downloading. Production packaged desktop ignores this development override and always uses `PixCode.app/Contents/Resources/cua-helper/PixCode Computer Use.app`, so the shell cannot rewrite the production source.

The standard `pnpm dev:desktop` startup script must inject both the current checkout's bundled Helper path and `PIXCODE_CUA_HELPER_ALLOW_UNSIGNED_LOCAL=1`. Both are indispensable: with only the path, the Host does not enter the local-development trust and same-version content-refresh branch, easily continuing to start a Helper in `~/.pixcode` with the same version number but an outdated native ABI.

```text
dev startup
  -> Inject checkout Helper path + unsigned-local marker
  -> Validate and compare installed Helper with checkout artifacts
  -> Atomically refresh if content differs
  -> LaunchServices starts Helper, wait for broker ready
```

This mode does not auto-download the Helper, avoiding silently replacing missing local artifacts with remote signed artifacts and avoiding mistakenly overwriting signed artifacts with development artifacts. It can prove only that the local App/Helper/socket/token flow runs; it cannot prove stable TCC identity or release deliverability.

When jointly verifying unpublished pixcode-cua source, first run `pnpm build` in the producer repository, then pass the same absolute directory to both build chains:

```bash
PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR=/absolute/path/to/pixcode-cua \
  pnpm build:cua-helper -- --version <version>
PIXCODE_CUA_RUNTIME_PACKAGE_DIR=/absolute/path/to/pixcode-cua \
  pnpm --filter @pixcode/cli build
```

The two variables override only this build's inputs and do not modify the lockfile. When unset, the repository's pinned dependencies continue to be used; the Helper must not be overridden alone while the plugin inlines an old frontend, or cross-version behavior will be misjudged as a Helper regression.

## Installation and Atomic Replacement

The product copies the in-App Helper to staging under the same install root; explicit local development downloads first download and extract to staging. After both pass validation, they use the same promotion:

1. Rename the existing Helper to a same-directory backup.
2. Rename the staging Helper to the final path.
3. Roll back the backup on promotion failure.
4. On success, delete the backup and temporary directories and write `.pixcode-cua-helper-meta.json`.

This flow avoids cross-volume `rename` and ensures unvalidated Helpers never reach the product path.

## Hardened Runtime Entitlements (Minimal Set)

The Helper is an independent TCC authorization subject (Accessibility / Screen Recording / input), not an ordinary Electron renderer, so entitlements must be minimal. The approved set is **exactly** (`packages/desktop/build/entitlements.helper.plist`, asserted by the release gate in `packages/desktop/test/runtime-asset-scripts.test.ts`; any addition fails):

- `com.apple.security.cs.allow-jit` — Node SEA's embedded V8 needs `MAP_JIT` for JIT under hardened runtime (W^X).
- `com.apple.security.cs.allow-unsigned-executable-memory` — V8 JIT still needs writable-executable memory under some macOS/Node combinations; retain only when `allow-jit` alone is insufficient for SEA to JIT normally. **Risk acceptance boundary**: this entitlement weakens W^X protection, so combined with "launch env sanitization (`sanitizeHelperLaunchEnv` strips `DYLD_*`/`LD_*`/`NODE_OPTIONS`, shared by both LaunchServices paths)" and "removing `allow-dyld-environment-variables`", it ensures no external injection channel can exploit it. **Verification/convergence command** (on the signed release Helper): `codesign -d --entitlements :- "PixCode Computer Use.app"`; if SEA still JITs normally in a clean environment after removing this entitlement (starts + executes one broker request without crashing), remove it further (follow-up: verify on the release runner).

**Removed**: `com.apple.security.cs.disable-library-validation` (R14) — the Helper loads only `ax_macos.node` signed by the same Team as the package (default `8A5X4JJ39T`), so library validation need not be relaxed; `com.apple.security.cs.allow-dyld-environment-variables` (R10) — prevents `DYLD_*` injection into this high-privilege subject. The main App's (`entitlements.mac.plist`) broader configuration **must not** be carried over directly to the Helper.
