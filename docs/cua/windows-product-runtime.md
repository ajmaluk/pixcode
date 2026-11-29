# Windows CUA Product Runtime Specification

## Goal

Without depending on a local `pixcode-cua` source directory and without controlling SSH/WSL/Docker/remote workspaces, allow PixCode installers for Windows x64/arm64 to start the local Computer Use Helper on demand, reusing the existing `@pixcode/protocol`, CUA broker, official `pixcode-cua` plugin, and desktop local host lifecycle.

Source development may still use `PIXCODE_CUA_DEV_ROOT` to override product resources; product installers by default read only their own `resources/tools/cua-helper`, do not search adjacent directories, do not download a Helper, and do not fall back to the macOS implementation.

## Design Conclusions

Windows follows the macOS-proven boundary "the Agent connects only to the broker; the Helper independently holds automation capability", but does not copy macOS's form of publishing a separate `.app`/SEA for TCC authorization. Windows has no corresponding TCC authorization-subject requirement, so the Helper is started by the Electron Node runtime inside the installer, with the native `ax_native.node` published as an installation resource.

`@pixcode/pixcode-cua` is the sole package identity for Helper JavaScript, native source, addon, and version validation; no helper-runtime alias may be declared again for the same Git commit. macOS/Windows CI must rebuild the target-architecture addon from the canonical package and fail closed when `binding.gyp` or the corresponding platform source is missing.

```text
Build time

Fixed-commit @pixcode/pixcode-cua (or explicit build-time PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR)
  ├─ package.json:pixcodeCuaRuntime.windows.entry
  ├─ package.json:pixcodeCuaRuntime.windows.nativeAddon
  └─ External runtime dependencies express / sharp
                 |
                 v
prepare:windows-cua-helper
  ├─ Validate package identity, target win32 architecture, and PE machine
  ├─ Copy minimal runtime files
  └─ Generate runtime-manifest.json with SHA-256
                 |
                 v
bundled-tools/win32-{x64|arm64}/cua-helper
                 |
                 v
electron-builder extraResources + Windows signExts(.node/.dll)
  ├─ Sign .node/.dll in the final directory during copy
  ├─ afterPack validates win32/arch against the configured target using the actual context
  ├─ Refresh manifest.sha256 using only the final signed bytes
  └─ Then strictly validate manifest / PE / hash / dependency closure / realpath containment
                 |
                 v
<install directory>/resources/tools/cua-helper
```

```text
Runtime (desktop-local only)

Official CUA plugin enabled
  -> host lazily resolves the Windows runtime
     -> If PIXCODE_CUA_DEV_ROOT is non-empty: strictly use the explicit source root
     -> Otherwise: strictly use process.resourcesPath/tools/cua-helper
        -> Validate manifest / win32 / arch / Electron version / file hashes
           -> Electron.exe + ELECTRON_RUN_AS_NODE=1 forks windows-helper.js
              -> Helper loads ax_native.node
                 -> named pipe broker ready + health PID recheck
                    -> Agent obtains socket/token/pluginAuthority
```

`desktop-attached-remote`, `standalone-server`, and hosts carrying a remote workspace identity continue not to create a default Helper. This change adds no runtime, local host, or SSH/WSL/Docker session, and does not change the phone `/remote` replayable, owner, queue, snapshot, or workspace identity semantics.

## Published Resource Contract

The producer must expose a strict, versionable Windows runtime contract in `package.json`:

```json
{
  "pixcodeCuaRuntime": {
    "schema": 1,
    "windows": {
      "entry": "dist/windows-helper.js",
      "nativeAddon": "build/Release/ax_native.node"
    }
  }
}
```

Unknown fields are not allowed in the contract object or the Windows sub-object; both artifacts must be canonical `/`-separated relative paths, must differ, and must not contain backslashes, absolute paths, empty segments, `.`, `..`, ADS colons, or NUL. The consumer must no longer pin the producer version number or artifact directory.

The product directory is fixed as `resources/tools/cua-helper` and contains at least:

- `runtime-manifest.json`
- `package.json` (declaring `"type": "module"`; version consistent with the manifest's `packageVersion`)
- The Helper file pointed to by the contract `entry`
- The native module pointed to by the contract `nativeAddon`
- `node_modules/express` and its runtime dependency closure
- `node_modules/sharp` and the target-platform `@img/*` prebuilt packages

The `package.json` module declaration is a hard requirement (ZCT-2093176018262081536): the entry is ESM containing bare `import`; if the runtime root has no nearest package.json, Node can only fall back to detect-module syntax probing; any stray package.json with `"type"` on the install-drive chain disables probing, making the Helper fail with `SyntaxError` exit 1 and presenting as `broker_unavailable`. Staging is responsible for generating this file, and the afterPack verifier is responsible for validating its existence, type, and version consistency.

The manifest schema version is `1`, with fixed fields:

```json
{
  "schemaVersion": 1,
  "packageName": "@pixcode/pixcode-cua",
  "packageVersion": "0.5.2",
  "platform": "win32",
  "arch": "x64",
  "electronVersion": "41.0.3",
  "entry": "dist/windows-helper.js",
  "addon": "build/Release/ax_native.node",
  "sha256": {
    "entry": "<lowercase hex>",
    "addon": "<lowercase hex>"
  }
}
```

The paths and versions above are illustrative only. Staging must write the current producer's contract paths verbatim into `entry`/`addon` and the current package version verbatim into `packageVersion` as provenance tracing; at runtime it need only be a non-empty string and is not compared against version constants inside PixCode. Actual release-version selection remains managed by the lockfile's exact commit.

`arch` allows `x64` or `arm64`. Build time must check the `.node` PE machine: `0x8664` corresponds to x64 and `0xaa64` to arm64. On target mismatch the build fails immediately; host x64 artifacts must never be mis-installed into an arm64 package.

Published dependencies must be pinned to an exact `pixcode-cua` commit fetchable from the remote; floating branch references, adjacent-directory guessing, or install-time ad-hoc compilation are not allowed. `PIXCODE_CUA_DEV_ROOT` serves only as an explicit local-development override.

## Runtime Admission and Failure Semantics

1. When the platform is not `win32`, the Windows resolver returns the stable `unsupported-platform`.
2. When `PIXCODE_CUA_DEV_ROOT` is non-empty it must be an absolute path, and package/entry/addon validation continues; on misconfiguration fail closed without falling back to product resources.
3. When no development override is set, an absolute `resourcesPath` must exist, and the product root is fixed-derived as `tools/cua-helper`.
4. Product mode must validate manifest schema, packageName, platform, arch, Electron version, entry/addon relative paths, and SHA-256.
5. Diagnostics report only stable reasons and relative artifacts, without outputting unrelated environment variables, tokens, or file contents.
6. The Helper still starts lazily; when the feature is off or the official plugin is not enabled, it does not start, probe, or spawn subprocesses.
7. start/stop/restart/health, ready PID, health PID, named-pipe token, and termination-blocking semantics follow the existing Windows Helper host; productization adds no second lifecycle.

Source admission and staging cannot check lexical paths only. The source root must be a non-symlink directory; `package.json`, entry, and addon must be non-symlink regular files, and each one's `realpath` must be physically contained within the source root's `realpath`. Thus even if an intermediate directory is replaced by a junction/reparse point, files outside the repository cannot be brought into the development runtime or installer.

## Signing and Installation Boundaries

- Windows release builds continue to be signed uniformly by the repository's vsigntool hook.
- `electron-builder.win.signExts` must include `.node` and `.dll`, so the CUA addon, Sharp addon/libvips, and other installer native dependencies enter the same signing moment.
- Local certificate-less builds may generate unsigned test packages but cannot claim completed release-signing verification.
- electron-builder 26 signs `.node`/`.dll` through the Windows transformer while copying `extraResources`, and signing changes file bytes. `afterPack` must first validate the manifest's fixed fields, paths, PE architecture, dependency closure, and physical containment, refresh only the entry/addon SHA-256 in the final directory, then run one strict validation including hashes; it must not keep using the staging-stage unsigned-byte hashes.
- Windows `afterPack` must obtain the actual os/arch from the electron-builder context and require strict equality with the configured target; on `--win` cross-builds or environment-variable mismatch it must fail, not return skipped or accept under the wrong architecture.
- Update packages reuse the desktop app's existing update channel; the Helper establishes no independent download/update state.

```text
staging manifest (unsigned-byte hashes)
  -> extraResources copy
     -> Windows transformer signs .node/.dll
        -> afterPack validates actual win32/arch
           -> Validate fixed contract + PE + dependency closure + realpath containment
              -> Refresh final-byte hashes
                 -> Strictly revalidate the final manifest
                    -> Subsequent EXE/app.asar signing (no longer changes resources/tools/cua-helper)
```

## Acceptance

Automation covers at least:

- Both resolution paths: source override and packaged runtime;
- A misconfigured source override does not fall back;
- Any manifest schema/platform/arch/Electron/hash mismatch fails closed;
- The Windows feature can still create a lazy product host without `PIXCODE_CUA_DEV_ROOT`;
- Non-desktop-local and remote workspace identities continue to be refused creation;
- Staging x64/arm64 PE machine validation;
- source/staging reject physical escapes caused by symlinks and junctions/reparse points;
- electron-builder includes Helper resources, `.node`/`.dll` signing extensions, context target assertions, and post-signing hash refresh with strict afterPack revalidation;
- Load the staged `ax_native.node` directly with Electron 41;
- Start the Helper from the staged/packaged product root, complete ready/health, and after exit confirm the named pipe is unconnectable with no leftover Helper subprocesses;
- The existing Windows 30-tool source/live smoke does not regress.

Repository-level gates remain `pnpm typecheck` and `pnpm lint`. Pre-existing `test:engineering:affected` failures on the current branch unrelated to CUA must be listed separately and must not be disguised as CUA regressions.

## Local Product Acceptance Record (2026-07-29)

Windows `--dir` acceptance must explicitly load the repository's non-default config filename; running bare `electron-builder --win --x64 --dir` does not load `electron-builder.config.js` and wrongly reports the desktop `package.json` as missing version before `extraMetadata.version` injection. The correct command is:

```powershell
Remove-Item Env:PIXCODE_CUA_DEV_ROOT -ErrorAction SilentlyContinue
$env:PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR='D:\path\to\pixcode-cua'
$env:PIXCODE_SKIP_REMOTE_ASSETS='1'
$env:PIXCODE_TARGET_OS='win32'
$env:PIXCODE_TARGET_ARCH='x64'
pnpm --filter @pixcode/desktop build
pnpm --filter @pixcode/desktop exec electron-builder `
  --config electron-builder.config.js --win --x64 --dir
Remove-Item Env:PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR
```

This machine completed `@pixcode/pixcode-cua` staging by explicitly selecting the local producer via `PIXCODE_CUA_HELPER_RUNTIME_PACKAGE_DIR`; the workspace/lockfile still holds the remotely fetchable exact pinned dependency, target win32/x64, addon PE machine `0x8664`. The artifact resources directory is `<workspace>\packages\desktop\dist\win-unpacked\resources`, and the manifest is `resources\tools\cua-helper\runtime-manifest.json`. After a GitHub download interruption, the cached `electron-v41.0.3-win32-x64.zip`, verified against Electron's official `checksums.json`, was reused; the zip SHA-256 is `93346b31dfcd779c4c4cdfdfb2e3f9642e7a9888e388a8971ff3e95dbf948887`.

The local command executor's 20-minute limit happened to interrupt while `rcedit` was modifying the branded `PixCode Preview.exe`; the leftover exe's version is still Electron `41.0.3` and its hash differs from the cache's original `electron.exe`; Windows Application Control therefore refuses to start it. That command has no credible final exit code and cannot be recorded as a successful branded unpacked build. Running the same `verifyPackagedWindowsCuaHelper` as afterPack independently verified the final resources' manifest, entry/addon hashes, PE, express/Sharp dependency closure, and physical containment, returning `verified`.

To verify only the packaged resources and target ABI, the original Electron `41.0.3` x64 was extracted from the exact zip above (exe SHA-256 `c3ff0b19217c3f3521bd392899cffa65b0f0c0aae500ee0291e85490a52327d4`) and run alongside the unpacked Electron resources; its version is Electron `41.0.3`, embedded Node `24.14.0`, N-API `10`. The product integration test uses that executable to override only the resolver's `command`, with the remaining root/entry/addon/node_modules all from the packaged resources above. The owned Helper PID in the final specialized gate record is `39992`; ready, health, and `broker_info` PIDs agree completely; after `stop()`, new named-pipe connections are refused within 500 ms, the exact PID exits, and the token appears in neither argv nor captured logs.

Live smokes of the same packaged entry/addon/node_modules all exit `0`:

- pointer: move, zero wheel, position observation/restore, hold interruption, and Helper clean exit all pass;
- clipboard: text read, marker write/read-back, original-text restore recheck, and Helper clean exit all pass;
- screen: display/window WGC, occlusion equivalence, `capture_app`, `state_image`, minimized fixed failure, cursor restore, and Helper/fixture clean exit all pass;
- canonical tool surface: 30-tool coverage is valid; 28 non-clipboard observation/display/pointer/keyboard/semantic/focus/runtime tools pass; the two clipboard items are covered by the companion smoke.

This machine has no release certificate, so the ABI/resources acceptance above cannot be extrapolated into final branded/signed executable acceptance. CI/signing-machine builds must still run the full `rcedit -> .node/.dll/exe signing -> afterPack` and execute the branded exe lifecycle test again; Windows Application Control must not be disabled for local acceptance.

## Explicitly Not Doing

- Do not control or add SSH, WSL, Docker, remote workspaces, or phone `/remote` runtimes.
- Do not build an independent Helper downloader, installer, or auto-updater for Windows.
- Do not add Windows administrator elevation; high-integrity targets continue to fail closed.
- This phase does not promise precise HDR/ICC color management; ordinary WGC desktop-capture correctness follows the source-phase conclusions.
