# Linux Arch pacman package

## Goal

Build an additional Arch Linux native installer `.pkg.tar.zst` for Linux x64/arm64, reusing the existing Electron Builder app content; AppImage remains the primary Linux automatic-update artifact, and deb/rpm are unchanged.

## Boundaries

- This phase does not publish a PKGBUILD/AUR source recipe; `.pkg.tar.zst` is generated directly by Electron Builder.
- It does not change the app runtime, protocols, Agent, remote control, or automatic-update protocol.
- The pacman package is a download/install distribution artifact, not the primary update artifact in `latest.yml`.

## Build and release path

```text
Linux x64/arm64 CI
        |
        v
electron-builder
  |       |       |       |
AppImage deb     rpm     pacman (.pkg.tar.zst)
  |       |       |       |
  +-------+-------+-------+--> artifact collect -> upload -> release validation
        |
        +--> latest.yml primary path remains AppImage
```

## Package contract

- The filename follows the existing naming: `PixCode-<version>-linux-<arch>.pkg.tar.zst`.
- The package name uses the same flavor-isolated name as deb/rpm, avoiding Preview/Production overwriting each other.
- pacman dependencies are generated from the Arch official-repository runtime dependency list in the configuration (gtk3, nss, libxss, libxtst, libnotify, alsa-lib, mesa, xdg-utils); install, launch, and uninstall smoke tests are planned on Arch x64/arm64.
- `.pkg.tar.zst` enters the CI artifact manifest, OSS upload, and release metadata, but does not replace the AppImage update path.

## Client automatic-update contract (revised 2026-09-16)

ZCT-2100231841920471040: when 3.12.1 in Ubuntu deb install form downloaded 3.12.2, the old filter deleted the deb and left only the AppImage; DebUpdater could not find the file and threw when reading `fileInfo.info`. The old convention "Linux only supports automatic updates via AppImage" was wrong and is now replaced.

- macOS, Windows, and every Linux install form follow electron-updater's download, verification, and install flow; Linux no longer uniformly deletes deb/rpm/pacman.
- The current updater instance is the sole source of truth for install type; ManifestUpdateProvider only selects same-type artifacts for the Linux updater, without reading package-type separately or maintaining a second platform state. AppImageUpdater maps to `.AppImage`, DebUpdater to `.deb`, RpmUpdater to `.rpm`, and PacmanUpdater to `.pkg.tar.zst` (compatible with `.pacman`).
- When the manifest lacks the current install type, it fails explicitly at the parsing boundary; the updater's fallback must not mis-select another format. A missing package means the release is incomplete, not that the install method does not support updates.
- URLs are judged by pathname suffix, supporting absolute/relative addresses, query parameters, and case differences; the real download URL and checksum are preserved.
- PacmanUpdater still generates its cache path with the old `.pacman` suffix, and `.pkg.tar.zst`'s `info.url` uses the actual filename, avoiding splicing the full URL into the cache path; the network download URL is unchanged.
- macOS/Windows keep the original manifest parsing semantics, with the downloader selecting zip/exe; update channels, download timing, permissions, install commands, UI, and the mobile remote-control path are unchanged.

```text
Complete server manifest -> current updater instance decides install type -> same-type file -> download/verify -> original platform installer
                                             └─ same-type package missing: fail explicitly, no cross-format fallback
```

Acceptance: tests must run the Linux install-type matrix on any development machine, covering mixed manifests, single-type manifests, missing types, absolute/relative URLs, query, checksums, and the Pacman cache path; macOS/Windows original parsing behavior regresses. Field logs and failing tests precede the fix; asserting only the filter itself is prohibited. Real privileged installation still needs smoke verification with the corresponding system's distribution package.

## Risks and acceptance

- Artifact collection, shared-directory cleanup, OSS glob, and release validation must recognize the compound suffix `.pkg.tar.zst`.
- Source code, source maps, secrets, or CI credentials must not be added to the package; the existing app.asar trimming strategy is retained.
- The pacman package's architecture, dependencies, desktop entry, `pixcode://` protocol registration, and package identity when coexisting with deb/rpm need verification.
