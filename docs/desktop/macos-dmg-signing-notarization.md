# macOS DMG Signing And Notarization

## Background

The macOS release DMG is the final distribution artifact users download from a browser and hand directly to Gatekeeper for evaluation. Version 3.1.2 once had a DMG that passed `notarytool` and executed `stapler staple`, yet the DMG itself carried no Developer ID signature; download files with Chrome quarantine were judged `source=no usable signature` by `spctl -t open/install`, causing installation failures for some users.

## Goals

- `PixCode.app` continues to be signed by electron-builder with Developer ID Application.
- The final DMG must separately execute Developer ID `codesign` before submission to Apple notarization.
- After DMG notarization completes and `.unnotarized` is removed, it must pass `codesign`, `stapler validate`, and `spctl -t open` acceptance.
- The final `PixCode.app`, its in-package Helper, and the installed user-level Helper must each pass `codesign --verify --deep --strict` and `spctl -a -vv -t exec` acceptance; both Helpers must additionally pass local `xcrun stapler validate`, confirming staples still correspond to the final bundles after signatures are not re-overwritten.
- Formal tag releases prohibit uploading `.unnotarized.dmg`; test, sandbox, and MR paths may retain unnotarized artifacts for troubleshooting but they must not enter formal releases.

## CI Flow

1. `build:macos:*` imports the Developer ID Application p12 into a temporary keychain.
2. `electron-builder` packages and signs `PixCode.app`, producing `PixCode-<version>-mac-<arch>.dmg`.
3. `ci-collect-artifacts` collects the DMG as `*.unnotarized.dmg`.
4. `scripts/notarize-macos.sh` performs DMG signing, notarization, staple, renaming, and acceptance on `*.unnotarized.dmg`.
5. In strict releases, `scripts/notarize-macos.sh` also locates the packaged `PixCode.app` through `PIXCODE_MACOS_RELEASE_APP_PATH` or `PIXCODE_DESKTOP_DIST_DIR` and reuses `scripts/doctor-macos-release-app.sh` to accept the main app; missing app paths fail closed. The CUA/Helper release gate additionally sets `PIXCODE_CUA_REQUIRE_HELPER=1` and explicitly accepts `Contents/Resources/cua-helper/PixCode Computer Use.app` inside the final app; missing Helpers fail closed.
6. `scripts/upload-oss.sh` in formal releases accepts only `*.dmg` files that completed the flow above.

### DMG Notarization Upload Endpoint

When `scripts/notarize-macos.sh` submits arm64 and x64 DMGs, it must explicitly pass
`--no-s3-acceleration`, using the ordinary S3 upload endpoint. The S3 acceleration endpoint may hit
`HTTPClientError.connectTimeout` or `deadlineExceeded` during multipart uploads; obtaining a Submission ID does not mean the file finished uploading.

Endpoint selection does not change Apple credentials, `--wait`, finite retries, or failure-exit rules. Only after notarization succeeds do staple, renaming, and release acceptance continue. Engineering regression executes the actual Bash script, checking submission parameters for both architectures and every retry.

### Temporary Keychain Search-List Constraints

Shell runners under the same macOS user share the user-level search list. Each job's keychain file is independent,
but list reading, sanitization, and additions/removals must complete inside the existing shared lock, without overwriting the list from job-start snapshots.

- `security list-keychains -d user` output carries indentation and outer double quotes; first strip leading and trailing whitespace per line, then strip one layer of outer quotes,
  retaining spaces inside paths. Keep only existing absolute file paths, deduplicating by full path while preserving original order.
- If the user's `login.keychain-db` file exists but is missing from the list, append it to the list's end, restoring the default item polluted by old scripts.
  This does not substitute for certificate-chain and private-key access checks.
- Additions must be idempotent; cleanup removes only the current job's path, retaining other jobs' valid entries; with no remaining entries, explicitly write an empty list. List-read failures prohibit write-back,
  releasing the lock and reporting failure without treating read failure as an empty list.
- Regression tests use Bash to execute the actual CI functions, with simulated commands providing indented lists and read/write failures, prohibiting real keychain access.
  They cover pollution recovery, spaced paths, deduplication, interleaved additions/removals, and lock release; real runners must additionally verify arm64/x64 concurrent signing.

```text
Acquire shared lock -> read current list -> parse and sanitize -> add/remove own entries -> write back -> release lock
                         `- read failure -> no write-back -> release lock and fail
```

This constraint protects only scripts honoring the same lock protocol. Old-branch scripts may still overwrite the list, requiring script updates or runner-user isolation.
Temporary keychains are not auto-deleted by directory age, avoiding accidental deletion of resources for jobs still building.

## Computer Use Helper Independent Signing and Architecture Constraints

Although `PixCode Computer Use.app` ships with the main app and is copied to the user directory at runtime, it remains an independent TCC responsible party (bundle id
`dev.pixcode.cua-helper`) and must be signed **separately** from the main app to obtain its own Accessibility /
Screen Recording authorization entries in the system. Related constraints:

- **The Helper ships with PixCode.app but runs as an independent bundle.** Its release-package source is fixed at
  `PixCode.app/Contents/Resources/cua-helper/PixCode Computer Use.app`; after verification, the product installer copies it to
  `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/PixCode Computer Use.app`. Network downloads, `/Applications`,
  `~/Applications`, and `PixCode.app/Contents/Library/Helpers` are not accepted as product fallbacks; missing sources must fail closed.
- **The Helper is an independent bundle but reuses PixCode's release identity.** The independent Helper release path must sign with
  `build/entitlements.helper.plist` + hardened runtime as `dev.pixcode.cua-helper`; the signing identity still uses the same Developer ID Application team/identity as
  `PixCode.app`, requiring no extra certificates or Apple account cost. `PixCode.app` and `PixCode Computer Use.app` in the same
  release payload must follow the same notarization/staple acceptance path;
  after acceptance passes, the Helper may be copied as an independent `.app` by installers/scripts to
  `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/`. PixCode.app only handles discovery, LaunchServices launching, health checks,
  and injecting random sockets/tokens into MCP subprocesses.
- **The helper main executable must be a SEA Mach-O.** `scripts/build-cua-helper-app.mjs` uses Node SEA to inject the helper entry
  into a copied Node executable (replacing the old shell wrapper), which must already be Mach-O before signing/notarization.
- **The plain-node ABI `ax_native.node` must be prebuilt.** The SEA helper runtime loads the pinned `@pixcode/pixcode-cua/build/Release/ax_native.node` with embedded Node (not Electron), requiring the **plain-node ABI** (node-gyp rebuild,
  not `@electron/rebuild`'s Electron ABI). `@pixcode/pixcode-cua` is already in `pnpm-workspace.yaml`'s
  `allowBuilds`; independent Helper builds/acceptance must explicitly check that unified addon exists and loads.
- **Cross-architecture (x64 packaged on Apple Silicon runners).** The packaging process's `process.execPath` on Apple Silicon runners
  is arm64 Node; if x64 jobs do not separately specify Node, the SEA helper gets built as arm64. `build-cua-helper-app.mjs`'s
  `assertHelperSeaBaseNodeArch` fails closed before SEA assembly and prompts: set `PIXCODE_CUA_HELPER_NODE_PATH` for x64 jobs
  to a SEA-capable Node compiled for the target architecture, and compile the pinned producer's `build/Release/ax_native.node` for the target architecture (target `--arch=x64`). Native arm64 jobs need no extra settings.

## Local Helper Debugging Without Developer ID

When a dev machine has no Developer ID / notarization credentials, the real PixCode App can still run
Helper-owned CUA paths, but they must be explicitly marked local dev and never treated as release evidence:

1. Locally build `PixCode Computer Use Dev.app` and install it to
   `${PIXCODE_HOME:-$HOME/.pixcode}/computer-use/dev/PixCode Computer Use Dev.app`.
2. Launch the PixCode App from a terminal, setting only in that process's environment:
   `PIXCODE_CUA_HELPER_ALLOW_UNSIGNED_LOCAL=1`. The product Helper resolver is enabled by default in formal and local/dist builds;
   only explicitly setting `PIXCODE_CUA_PRODUCT_HELPER=0|false|off` disables it.
   The desktop injects that deterministic local path as the bundled source into the utility host; missing paths fail directly
   without falling back to network downloads.
3. PixCode.app still launches the external Helper through LaunchServices `open -n -g <Helper.app> --args --socket <path> --token-file <path> --launcher-pid <pid>`,
   so the macOS TCC authorization subject remains the Helper itself. The product path **accepts only the launcher's freshly signed one-time
   `--token-file`** (`helperMain` rejects product brokers without token-files) and requires `--launcher-pid` for peer process-tree
   validation; `--token` is only for explicit local dev fallback and should not serve as a product acceptance path.

This mode relaxes only Developer ID TeamIdentifier and Gatekeeper/notarization checks; bundle id,
version, architecture, and Mach-O structure must still match. Missing or structurally mismatched Helpers are not downloaded or replaced with formal Helpers
but fail closed. ad-hoc/unsigned Helpers have unstable TCC identities and may need re-authorization after rebuilds;
formal acceptance must still use signed, notarized, stapled Helpers.

## Acceptance Commands

```bash
codesign --verify PixCode-<version>-mac-<arch>.dmg
xcrun stapler validate PixCode-<version>-mac-<arch>.dmg
spctl -a -t open --context context:primary-signature PixCode-<version>-mac-<arch>.dmg
```

Final post-install acceptance of the main app and external Computer Use Helper:

```bash
pnpm run doctor:macos-release -- "/Applications/PixCode.app"
PIXCODE_CUA_REQUIRE_HELPER=1 pnpm run doctor:macos-release -- "/Applications/PixCode.app"
```

That command executes in order:

```bash
codesign --verify --deep --strict "/Applications/PixCode.app"
spctl -a -vv -t exec "/Applications/PixCode.app"
codesign --verify --deep --strict "$HOME/.pixcode/computer-use/PixCode Computer Use.app"
spctl -a -vv -t exec "$HOME/.pixcode/computer-use/PixCode Computer Use.app"
xcrun stapler validate "/Applications/PixCode.app/Contents/Resources/cua-helper/PixCode Computer Use.app"
xcrun stapler validate "$HOME/.pixcode/computer-use/PixCode Computer Use.app"
```

0.5.5 legacy: after upgrade, the old `PixCode CUA Helper.app` directory may still exist, but it is not the current installation's acceptance target;
do not run `codesign` / `spctl` on old paths and treat results as this version's Helper release evidence.

The script captures the above commands' output on success paths and prints raw diagnostics only on failure, avoiding `codesign` / `spctl`
verbose internal attribute details polluting formal packaging logs.
