# Desktop CI Artifact Layout

## Background

Desktop CI first writes Electron installation packages to a shared directory, which later upload / publish jobs read. In the old structure, macOS artifacts were written to the release root directory, while Windows and Linux wrote both the root directory and architecture subdirectories, causing the root directory to mix installation packages, update manifests, remote runtime manifests, and components from multiple platforms. Parallel builds were also more prone to `latest*.yml` overwrites or manual acceptance picking the wrong directory.

## Target Structure

`TARGET_OUTPUT_DIR` is still uniformly determined by workflow; for example, MR to `staging` uses `@electron/dev/$CI_MERGE_REQUEST_SOURCE_BRANCH_NAME/`. Desktop installation packages, blockmaps, update manifests, and platform-local `manifest.json` are written only to platform architecture directories; the release root directory retains only remote assets:

```text
<shared-root>/<TARGET_OUTPUT_DIR>/
  macos-arm64/
  macos-x64/
  windows-x64/
  windows-arm64/
  linux-x64/
  linux-arm64/
  source-server-release.json
  pixcode-server-linux-x64.tar.gz
  pixcode-server-linux-arm64.tar.gz
  pixcode-server-darwin-x64.tar.gz
  pixcode-server-darwin-arm64.tar.gz
```

Each `<platform>-<arch>/` subdirectory contains only that platform architecture's installation packages, blockmaps, `latest*.yml`, and that directory's own `manifest.json`. Source Server descriptor/archives remain in the release root directory for `release:upload:macos:arm64` to upload alongside.

## Read Rules

- `release:upload:macos:*` reads the corresponding `macos-* /` subdirectory.
- `release:upload:macos:arm64` additionally reads remote assets in the release root directory through `EXTRA_UPLOAD_SOURCE_DIR`.
- `release:upload:windows:*` reads the corresponding `windows-* /` subdirectory.
- `release:upload:linux:*` reads the corresponding `linux-* /` subdirectory.
- `release:preload:cdn` simultaneously depends on macOS, Windows, and Linux x64/arm64 upload results, ensuring platform/architecture directories have completed CDN prewarming before server manifest publication.
- `release:publish:gray` and `release:publish:stable` consume only `release-meta-*.json` produced by the upload stage and no longer reread the shared directory or upload stable feeds.

## Verification Points

- Each platform build job can write installation packages, blockmaps, `latest*.yml`, and `manifest.json` only to the corresponding platform architecture directory.
- When reusing a shared directory, build jobs must clean historical installation-package copies in the root directory but cannot delete this round's Source Server descriptor/archives.
- Upload jobs' `SOURCE_DIR` must point to the platform architecture subdirectory.
- Remote assets upload reads only `source-server-release.json` and `pixcode-server-*.tar.gz` under the release root directory.
