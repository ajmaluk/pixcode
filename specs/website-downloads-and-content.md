# Website downloads, checksums, and public catalog

Status: implemented with this change.

## Product rules

- Download controls must download an installer directly. They must never navigate to the
  GitHub releases list, a release page, or an intermediate landing page.
- Every download URL is versioned and built from the root `package.json` version:
  `https://github.com/ajmaluk/pixcode/releases/download/v<version>/PixCode-<version>-<platform>.<ext>`.
  The site build reads the version once and injects it as `__PIXCODE_RELEASE_VERSION__`;
  business code must not hard-code a release version.
- The site exposes the assets that the release workflow publishes:
  - macOS: `mac-arm64.dmg`, `mac-x64.dmg`
  - Windows: `win-x64.exe`, `win-arm64.exe`
  - Linux x64: `linux-x86_64.AppImage`, `linux-amd64.deb`, `linux-x86_64.rpm`
- A `SHA256SUMS.txt` file is published next to the installers in every release. The site links
  to it and documents platform-specific verification commands.
- The public plugin catalog reflects the app's user-facing catalog: 19 built-in plugins.
  `node-repl-host` is an internal runtime seed and must not be counted or listed.
- macOS, Windows, and Linux install notes must match the unsigned-build behavior:
  - macOS: right-click PixCode -> Open; if blocked, System Settings -> Privacy & Security ->
    Open Anyway. No paid signing is required.
  - Windows: SmartScreen -> More info -> Run anyway; PixCode is not code-signed yet.
  - Linux: `chmod +x PixCode-*.AppImage`; install deb/rpm through the package manager or
    software center. Verification via SHA-256 is documented.
- Optional trust upgrades are documentation only until credentials exist: a GPG signature on
  the checksum file proves the files match the release but does not remove Gatekeeper or
  SmartScreen warnings. SignPath or Microsoft Trusted Signing require external enrollment.

## Owners and interfaces

| State | Owner | Rule |
| --- | --- | --- |
| Release version | root `package.json` | Injected into the site by `site/vite.config.ts`. |
| Download asset names | `site/src/data/site.ts` | All CTA hrefs derive from `releaseAssetUrl()`. |
| Checksum link | `site/src/data/site.ts` | `CHECKSUMS_URL` points at the same release directory. |
| Public catalog | `site/src/data/plugins.ts` | Exactly the user-facing plugins; internal seeds excluded. |
| Release assets/checksums | Release workflow | Builds all six targets, generates `SHA256SUMS.txt`, uploads both. |

## Acceptance

1. `/downloads` and the hero dropdown contain direct `releases/download/v<version>/...`
   links for every supported asset; no download control points at the releases page.
2. The site build fails if any required direct asset link or `SHA256SUMS.txt` link is missing.
3. All generated asset URLs return HTTP 200/206 and serve `Content-Disposition: attachment`
   for the published release.
4. The download page renders SHA-256 verification commands and the unsigned-build notes.
5. The site reports 19 built-in plugins everywhere and has no link to the removed public
   Node REPL plugin page.
6. `/downloads` and `/plugins` have no horizontal overflow at 1440, 1024, 768, 390, and
   320 CSS px, and the mobile drawer and download menu remain operable.
