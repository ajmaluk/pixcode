# Desktop Server-Side Manifest Auto-Update

## Background

The old desktop let `electron-updater` read `latest*.yml` directly from the CDN. That suits static full releases but not per-device canarying, distinguishing stable / preview, or promoting preview to stable server-side. The new client first requests the PixCode server manifest endpoint, then hands the server's returned `latest.yml`-format content to `electron-updater` to download, verify, and install.

The CDN still stores installers, blockmaps, and update manifest files, but these files enter only versioned directories and CI no longer overwrites the global stable feed. The server manifest selects versions from the release API's stable / preview status and issues absolute CDN URLs pointing at versioned platform directories.

## Update Network Egress

A CA PEM file may contain a complete service chain or a "root CA + server leaf certificate". Ordinary chain building uses only configured certificates with CA issuance qualification as anchors; accompanying non-CA service certificates cannot preemptively become anchors and break a legitimate chain; the full configuration set is still used for verbatim matching of explicitly self-signed service certificates. A non-CA, non-self-signed leaf certificate cannot alone serve as a pin bypassing chain validation.

A user-explicitly configured self-signed service certificate may serve directly as a trust anchor without CA issuance usage. This path applies only when a single certificate is received, matches the configured certificate verbatim, and is validly self-signed; validity period, domain/IP, server usage, critical extensions, and key/signature strength checks must still pass. No single PKIjs failure code may be the sole condition for this compatibility path, nor may it accept unconfigured certificates or relax multi-level CA chains.

On the custom-CA validation path, every certificate's keyUsage must be a structurally valid BIT STRING using only defined bits; leaf certificates declaring usage must allow signing, and CAs declaring usage must allow certificate issuance. Checking only the leaf is insufficient, and successful parsing is not usage legality.

Name constraints apply per CA level: within one level's permittedSubtrees they form a candidate set, while across CAs all must be satisfied; any level's excludedSubtrees hit rejects. All DNS/IP SANs of every descendant certificate are checked, not only the name used for this connection. Self-issued intermediate certificates follow path-validation exceptions, but the final leaf certificate cannot skip. This supplementary validation supports ASCII DNS names and IPv4/IPv6 addresses and masks; constrained wildcard SANs, other name-type constraints, nonzero minimums, explicit maximums, and other unreliably supported forms reject rather than being silently ignored. Ordinary chains without name constraints keep original behavior.

Regression entry `node packages/desktop/scripts/auto-update-ca-constraints-smoke.mjs` checks both the policy callback and actual updater HTTPS. `--app <full-package executable>` runs the real full package in an isolated data directory with the same certificate set, without replacing the in-package policy implementation.
That entry also joins the `test:auto-update-source-security` MR automatic job, triggered by network-policy or regression-script changes; complete signed-package acceptance is still recorded separately, and source fixtures do not impersonate full packages.

2026-11-02 verification: old full package 3.17.112 could actually pass malformed CA keyUsage, widened name constraints, and an out-of-bounds second SAN. After the fix, production full signed package 3.17.113 with auto-update enabled passed the new 18 constraint scenarios and the original 34 TLS scenarios; during a real complete-ZIP download, native close and "background download" did not cancel the task, reopening read current progress, completion allowed reopening again, and only one actual download occurred without executing installation. Source window-lifecycle E2E passed separately. This used isolated synthetic certificates and a local update source and does not represent production networks, Apple notarization, or other operating-system acceptance.

Update checks, installer, and blockmap requests use `electron-updater`'s own Chromium Session.
At startup, that Session must read the settings page's `httpProxy`, `httpProxyNoProxy`, and `httpProxyCaCertPath` just like the main UI; an empty proxy connects directly without inheriting shell or system proxies.
The embedded browser retains its existing rule of following the system when the proxy is empty, and the ignore-certificate-validation toggle affects only the embedded browser.
Network settings take effect per existing startup configuration, with no separate updater network settings or automatic-retry state created.
Application-policy startup logs separately mark `default-session`, `auto-updater`, and `embedded-browser` to distinguish egress; only modes and policy toggles are recorded, never proxy addresses, accounts, or passwords.

Regression: through an isolated HTTP proxy, use the real `electron-updater` to request a test domain unreachable directly and download a file, confirming the proxy received the request and byte counts and checksums agree; check that no-proxy can connect directly to a local server and that after a stream break a user retry completes the download. This scenario promises no resumable downloads and does not represent confirmation that the original feedback had the same root cause.
After running `pnpm install --frozen-lockfile` at the repository root, run `node packages/desktop/scripts/auto-update-network-smoke.mjs`, with evidence saved in `.e2e-artifacts`.
The `esbuild` that entry uses directly is declared by the desktop package as a dev dependency and cannot rely on another package's copy hoisted to the root.
That regression entry builds in the formal main process's ESM format and keeps `electron-updater` as an external dependency, also covering CommonJS dependency loading boundaries; CJS bundling must not convert away incompatible named imports.

## Manifest Endpoint

When checking for updates, the client requests:

```text
GET /api/v1/releases/electron/manifest
```

The client passes update-selection parameters through both query and headers:

| query        | header              | Values                                                                                                                         |
| ------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `platform`   | `X-Platform`        | Release-service platform names such as `darwin-aarch64`; the server also accepts Node-style platform names such as `win32-x64` |
| `channel`    | `X-Release-Channel` | Standard channel `1`; early-access/preview channel `3`                                                                         |
| `device_mid` | `X-Device-Mid`      | The uuidv4-style device ID reused by desktop telemetry                                                                         |

When logged in, the manifest request carries `Authorization: Bearer <pixcodejwttoken>`. Before each request, the current PixCode JWT is obtained through the injected credential-reading function without caching startup login state; when logged out or the Token is empty, that header is omitted. The next check after logout or account switching uses the new credential state.
Update checks and telemetry share `@pixcode/shared`'s `toBearerAuthorization`: trim first, then check whether the Token consists entirely of visible ASCII characters (`0x21–0x7e`), generating the Bearer header when legal and returning an empty value otherwise.
This is request-header character validation and does not verify JWT signatures, expiry, or login identity.
The Token is used only for manifest requests and is never written to URLs, logs, or updater global request headers; installer and blockmap downloads do not carry it. When credential reading fails, only a fixed warn without exception body text is recorded and the manifest request continues without Authorization; login state is not cleared. Illegal Token content likewise omits the header.

Regression entry `node packages/desktop/scripts/auto-update-source-security-smoke.mjs` uses isolated Electron and a local HTTP service to check request headers when logged out, logged in, after account switching, after logout, with illegal characters, when reading throws, and after recovery, confirming download requests carry no login Token and downgrade logs contain no exception body text; the same scenario also runs with `--appimage` and `--nsis`.

The response body keeps the electron-builder-generated `latest*.yml` format, for example:

```yaml
version: 3.4.0
files:
  - url: https://cdn.example.com/zcode/electron/releases/3.4.0/macos-arm64/PixCode-3.4.0-mac-arm64.zip
    sha512: ...
    size: 123456
path: https://cdn.example.com/zcode/electron/releases/3.4.0/macos-arm64/PixCode-3.4.0-mac-arm64.zip
sha512: ...
releaseDate: "2026-07-09T00:00:00.000Z"
```

Absolute CDN URLs are recommended for download-file URLs. If the server issues relative paths, the client uses the endpoint origin as the fallback base URL; production responses should therefore not depend on the old CDN feed directory as an implicit base.

Electron release artifacts' versioned directories on OSS are fixed by platform and architecture tiers:

```text
<path-prefix>/<version>/macos-arm64/
<path-prefix>/<version>/macos-x64/
<path-prefix>/<version>/windows-x64/
<path-prefix>/<version>/windows-arm64/
<path-prefix>/<version>/linux-x64/
<path-prefix>/<version>/linux-arm64/
```

Versioned platform directories uniformly use `latest.yml` containing `releaseNotesByLocale`, with installers and `.blockmap` files uploaded alongside their platform/architecture. Remote `manifest-*.json` files remain in the `<path-prefix>/<version>/` root, and `components/...` remains in cross-version directories, avoiding unnecessary remote runtime asset URL changes. Current CI no longer generates locale or old-client generic-feed update-manifest copies.

## Release Channels

- stable: for formal users. After CI's full stage sets the release API status to `status=1`, the server manifest returns that version for stable.
- preview: for users who actively enable preview updates. After CI's canary stage sets the release API status to `status=3`, the server decides by `device_mid` canary policy whether the preview manifest returns that version.
- preview can be marked/promoted to stable server-side. After promotion, no installer re-upload is needed; the stable manifest returns the same CDN artifacts.

The client only passes channel and device_mid and implements no local canary ratios or channel-promotion judgments.

## CI Two Stages

The release pipeline splits into two explicit stages:

1. Canary stage: follows existing installer uploads, CDN prewarming, and release metadata artifacts, sending `status=3` when calling the release API. This stage does not overwrite the stable CDN feed's `latest*.yml`.
2. Full stage: after manual or rule triggering, reuses the same release metadata, sending `status=1` when calling the release API. The full stage no longer uploads the stable CDN feed; the server manifest directly returns files in the same versioned platform directories.

Installer, blockmap, and `latest*.yml` uploads and CDN prewarming execute only against versioned platform directories. stable / preview visibility is controlled by release API status and the server manifest; CI no longer expresses release state by overwriting CDN feeds.

## Client State Machine

The new interaction separates "discover update" from "download update":

```text
idle -> checking -> update-available -> download-progress -> update-downloaded
```

- `update-available`: only shows the update entry without auto-downloading. Both the menu and title-bar button show a new version. The top-left title-bar entry text uses the `font-medium text-ui-xs` badge level, the button uses a minimum rather than fixed height, and expanded width is naturally sized by localized short copy; after UI font-size adjustment text must not clip, the default font size stays a compact capsule, and the download-state icon entry remains visible.
- Clicking the update entry opens an independent update window. The independent window carries only update UI and starts no Local/Remote Host or workspaceKey Agent runtime; inside, it reuses the original update dialog content and state controller, guaranteeing that all buttons, copy, progress, and release-notes caching logic before, during, and after download strictly match the original Dialog. The main-UI entry only displays current update state and opens the independent window; only when the runtime has no desktop window IPC does it fall back to the embedded Dialog.
- Update-window content uses a three-part structure of title area, download progress, and action area, with a narrower compact width and `16px` horizontal padding; the title area uses a horizontal flex layout of `logo | title + release time`, the left reusing the `public/icon_512@2x.png` product icon from the same source as the macOS Dock, fixed at `56px` (`size-14`), with the right title and release time as a vertical information group vertically centered against the logo; the product icon retains the original image's radii, transparent whitespace, and proportions without extra cropping, scaling, borders, or shadows, and serves as a decorative image excluded from screen reading; the window shows no stable / preview channel badge, avoiding users perceiving the current update channel in the update dialog, and release time sits below the title line showing only a formatted date; update-log Markdown data may still serve other displays such as entry hover, but the window no longer expands release-notes body text, titles, collapse controls, or background cards. Window visuals use only neutral surface / border / foreground tokens without introducing success, brand, or accent backgrounds; in-window buttons are plain text, and the close entry retains the bottom "Later"; the main UI's top-left update entry keeps its original success color block, handled separately from the window's neutral visuals.
- The update window renders by explicit stage rather than deriving from multiple booleans:
  - Before download (`update-available`): shows release time without an update-channel badge; the bottom shows "Skip this version", "Later", and "Download update".
  - During download (`download-progress`): hides "Skip this version" and shows download progress, "Background download", and "Cancel download"; the progress area adds another `8px` left margin inside the dialog's main padding; the progress bar's right side preferentially shows downloaded/total size formatted as `1.0MB / 10.0MB` with 1 decimal place, showing no right-side text when byte data is missing to avoid residual percentage calibers like `0%`; the main-UI update entry shows a loading spinner without text. `download-progress.version` is a protocol-optional field, and the renderer must recognize the download state by `kind`; even if a frame lacks a version number it must keep the update entry and open dialog without unmounting components or closing the dialog. After the user clicks "Download update", the renderer must first locally enter the "download requested" downloading display; `downloadUpdate()`'s IPC return means only that main received the command, not that download state has been entered. If versionless transitional states such as `checking` / `idle` briefly arrive afterward, the renderer must reuse the previous frame's visible update model to keep the dialog until `download-progress` / `update-downloaded` closes out. If main-side download startup fails, failure convergence must return to `update-available` so the user can see and retry, never broadcasting `idle` directly to make the main entry and dialog vanish together.
  - After download (`update-downloaded` / legacy `UpdateReady` ready): shows release time without an update-channel badge; the bottom shows "Later" and "Restart to update", without "Skip this version".
- Linux `.deb`, `.rpm`, and pacman installations are system-package installs. AppImage directly replaces user-writable files without administrator authorization prompts. For Linux system packages, main executes one non-interactive `sudo -n -v` probe before `prepareAppQuit`, only for non-root users: probe success shows no extra prompt; permission-failure returns show "administrator privileges may be required", prompting users to watch the system authorization window or the terminal that launched PixCode; missing sudo, probe timeout, or other exceptions are treated as unknown, showing no prompt and not blocking updates. The probe uses async `execFile` with timeout options, receiving output through callbacks without passing the spawn-only `stdio` option. The probe reads and stores no passwords, and actual installation is still chosen by `electron-updater` between Polkit and sudo. The current Linux installer call is synchronous, and this flow provides no renderer cancel button claiming to interrupt native authorization.
- Ordinary update windows can close via the system close button before, during, and after download; during download there is also a "Background download" button. Closing only destroys the display window and releases that window's state listeners, without cancelling downloads, installing, or creating new download tasks; actually quitting the app still follows existing exit rules. Forced-update windows are unaffected by this rule.
- Download state and cancellation tokens are held solely by main's `autoUpdater`. After window close, progress, success, or failure events keep updating the same state but must not create or show windows on their own. When the user reopens from the existing main-UI update entry, the current snapshot is read; during download the same progress shows, after completion "Restart to update" shows, and after failure it returns to the existing retryable state. Repeated opening only activates the existing singleton, and interleaved close/reopen with late snapshots must not duplicate listeners or start downloads.
- The native close event precedes BrowserWindow destruction. A window that has received close immediately loses display eligibility; reopening cannot reuse it or select it as a new window's parent; the old window's closed cleanup can clean only itself and cannot clear later-created window references.
- The Web platform has no desktop update window; if a host uses the shared in-page update Dialog, "Background download" likewise only closes the display layer without issuing cancel or install commands. Phone remote control adds no update entry.

```text
User starts download -> main autoUpdater holds the sole task/cancellation token -> progress/completion/failure state
                            |
Closing the small window -> releases window listeners      |- state keeps updating, no automatic window creation
Reopening from existing entry -> new window reads current snapshot -'
```

- Renderer-side update entries and the independent window must first convert `UpdateStatePayload` into a view model through a pure state model, then render UI. The state model uniformly produces `phase`, `displayVersion`, `progressValue`, `progressLabel`, `skippableVersion`, `updateChannel`, and action-completion judgments; components only handle user operations, settings writes, and rendering. User-habit boundaries must concentrate in the state model: download state is judged by `kind` rather than `version`, windows do not auto-close during download; only ordinary idle/checking/error states may unmount the update entry; the button lock releases after a download operation enters the next state, and after cancel/skip leaves download state.
- Renderer startup has both a one-shot `getUpdateState()` snapshot and continuous `onUpdateStateChanged` events. Snapshot results may return later than events, so revisions must prevent old snapshots overwriting new events; in particular, old `idle` must not overwrite already-received `update-available` / `download-progress`, or the home-page update button disappears.
- Before download, users may click "Skip this version". Skipped versions persist per channel; higher versions on the same channel prompt again. After download starts, the dialog hides "Skip this version"; users not wanting to continue should use "Cancel download"; cancelling a download is not skipping a version.
- Only after the user clicks "Download update" is `downloadUpdate()` called, entering `download-progress` with a progress bar; the main UI's top-left update entry restores its loading style, continuously indicating the download is in progress, and the download-state spinner must be visible in both narrow-button and expanded-text states.
- During download, users may click "Cancel download". The client interrupts the current transfer through `electron-updater`'s cancellation token, clears download state, and returns to `update-available`, retaining the same version / channel / release notes so users can retry later or close the dialog; cancelling a download is not skipping a version.
- After download completes, it enters `update-downloaded`. If no check is in flight, it immediately rechecks the manifest once; with a check in flight, the 2-minute short polling takes over. After download failure it returns to `update-available` and rechecks once; failures occurring before the current check closes out recheck after close-out. Forced-update failure only reports the error without rechecking. When the user clicks "Restart to update", `quitAndInstall()` is called only when the ready package version still equals the current target; if the target is already higher, the old package is not installed.
- After the startup check, with no visible update it rechecks every 15 minutes; while `update-available` or `update-downloaded` remains displayed it rechecks every 2 minutes. Rechecking a higher version replaces the current target without switching the displayed entry to `checking`. The menu's "Check for updates" likewise re-requests in the discovered state without replaying the old target.
- If the user restarts the app after download completion without installing, the main process restores `update-downloaded` at startup hydrate from persisted pending release notes; restoration happens only when the pending version is higher than the current `app.getVersion()`, avoiding cached packages prompting "Download update" again. Only after the pending version truly equals the current app version does it sync to the renderer as post-install release notes.
- The forced-update gate may still reuse the same updater, but at `update-available` it immediately starts downloading, preserving blocking-upgrade semantics.

The old `UpdateReady` event is retained for downloaded-state synchronization compatibility; new UI mainly subscribes to continuous `UpdateStateChanged` state.

## Settings

`AppSettings` adds:

```ts
receivePreviewUpdates?: boolean;
skippedElectronUpdateVersions?: Partial<Record<"stable" | "preview", string>>;
```

- `receivePreviewUpdates` defaults to `false` and affects only desktop auto-update checks; Web and phone remote control do not read this setting.
- After the settings page toggles `receivePreviewUpdates`, the renderer immediately notifies the main process through `syncAppSettings`. If main is currently in a switchable `update-available` / `idle` / `checking` state, it clears the old channel's available version and re-requests the server manifest; for example, closing the toggle while preview `3.3.3` is prompting should refetch `channel=stable` and display stable `3.3.2`. During download or downloaded-awaiting-install, the current install flow is not interrupted.
- `skippedElectronUpdateVersions` is maintained by the main process, and the renderer only requests skipping the current version through IPC, avoiding UI directly spelling channel semantics.

## Compatibility and Migration

- If old installers still check updates from the CDN stable feed per their in-package `app-update.yml`, current CI full stages no longer automatically refresh that feed. When old-package compatibility is needed, server manifest migration policy, separate emergency release actions, or old-feed operations flows should carry it, avoiding rebinding new release state to CI static-feed overwrites.
- New installers default to the server manifest provider. Packaged update entries allow only existing official production or test HTTPS domains; other generic backend overrides do not authorize update sources and return to the official production entry. Packaged apps ignore `PIXCODE_UPDATE_FEED_URL`, `--pixcode-update-feed-url`, and internally passed custom manifest URLs; deep links or launch parameters must not change update sources. Unpackaged development builds may specify a complete manifest endpoint URL, with the client still overriding `platform` / `device_mid` / `channel` query parameters and corresponding headers. Parameters after `--` are no longer parsed as updater switches.
- Windows signed builds still read the app's valid Authenticode signature and write `app-update.yml`'s `publisherName` to activate electron-updater 6.8.10's custom signature-check entry. That field retains signature identity only as diagnostic information, not a future-update DN allowlist; the field cannot simply be deleted or the current dependency skips verification. Signature or configuration read failures fail the build.
- Windows updates use explicit Authenticode verification: after download and before handoff to the installer, Windows must return a valid signature and non-empty signer; unsigned, damaged, untrusted-certificate, and PowerShell-error cases all reject. The subprocess silences only module-initialization progress, avoiding progress CLIXML being misjudged as stderr errors; actual stderr and failure exits still reject. Old DNs are not compared, so certificate or publisher-DN updates need no user-preinstalled transition build. Before installation, the existing `preparing` state locks the target and completes checks before exiting Host/Agent.
- Windows signature queries execute with ordinary user privileges; their dedicated command avoids .NET method calls prohibited by constrained language mode, so ConstrainedLanguage environments permitting `Get-AuthenticodeSignature` can also complete queries. Path literals must double ASCII and the four typographic single quotes PowerShell recognizes (U+2018, U+2019, U+201A, U+201B), rejecting NUL, CR, and LF, avoiding apostrophes in usernames or temp directories interrupting strings or being interpreted as code. If PowerShell modules or signature queries remain prohibited by device policy, result files are missing, or parsing fails, download completion or installation continues to reject, without elevation, device-policy changes, or fallback to no-check. Independent subprocess language-mode-switching tests verify only script compatibility and do not represent acceptance of all WDAC/AppLocker policies.
- Post-update release notes, downloaded-awaiting-install state, and Windows pre-install resource-release logic continue following existing implementations.
- The Windows process-exit, shortcut, and completion-page launch boundaries from `quitAndInstall()` to NSIS are in
  `docs/desktop/windows-update-install-handoff.md`.

### Windows Update Trust Boundary and Certificate Rotation

Formal packages obtain manifests from the existing official HTTPS update entry; downloaded files must still pass manifest hash verification, then valid Authenticode signature verification. Release authorization depends on the official update service, with no independent release keys or signed manifests added; if the official manifest service is compromised, a valid Windows signature alone cannot prove a file belongs to this product. This is the security boundary this scheme explicitly accepts.

```text
Official HTTPS manifest -> file hash match -> valid Windows signature -> install
```

`publisherName`'s old DN participates in neither approval nor rejection, and the `PIXCODE_WINDOWS_UPDATE_TRUSTED_PUBLISHER_DNS` transition configuration is no longer used. Old and new certificates may have different DNs, but new installers must carry Windows-recognized valid Authenticode signatures. Old signatures with valid timestamps can keep verifying after certificate expiry; certificate revocation, untrusted chains, or OS trust policies may still cause rejection.

Acceptance must cover real old formal-package upgrades to fixed packages, valid signatures with different DNs passing, unsigned and damaged signatures rejecting, PowerShell faults rejecting, and cached pre-install checks. Different-DN verification must distinguish real-certificate run results from controlled doubles; tests cannot claim all Windows environments are covered. macOS/Linux signature and installation paths are unmodified.

## Custom CA TLS Validation Boundary

The updater's default Session custom CA adds only explicit trust roots and skips no certificate validation. Server domain/IP, complete-chain signatures, validity periods, CA/pathLen/name constraints, and server usage must verify; wrong domains, expired or not-yet-valid certificates, non-CA issuance, and wrong usage still reject. The embedded browser's relaxed certificate toggle does not affect the updater. Custom-root validation failure returns to Chromium's default result, without passing on matching in-chain fingerprints.

Local TLS regression using the actual Electron updater HTTP executor covers valid custom roots and intermediate chains, wrong domains, expired/future certificates, wrong signatures, non-CA issuance, and client-only usage. Formal full packages re-verify the same network policy, retaining proxy, bypass, and download-interruption retry regressions.

2026-10-29 local full signed macOS package (3.16.101) re-verified with the original Main startup-read proxy CA settings and in-package electron-updater HTTP executor: valid root/intermediate chains passed; wrong domains, expired, not-yet-valid, wrong signatures, client-only usage, non-CA intermediate certificates, and pathLen excess all rejected. The run used isolated HOME, temporary CAs, and loopback TLS services, with no real accounts or deployments. Engineering scripts continue covering proxy, bypass, self-signed, and interruption retries. Windows/Linux did not run this round's full-package TLS acceptance.

Chain building must advance toward trust anchors along the received finite ordered chain, without recursively revisiting cross-signed circular chains. Malformed circular chains should explicitly reject within one request, without relying on request timeouts as a substitute for validation convergence.

Supplementary full signed package 3.16.102 passed 10/10: beyond the 9 scenario classes above, circularly issued certificates rejected within a single actual updater request without triggering the test cancellation deadline. In direct policy probes, the pre-fix callback waited over 2 seconds while the post-fix returned rejection in about 11ms; that timing is a local observation, not a product performance promise.

Custom-CA trust supplementation cannot pass SHA-1/MD5 signatures or RSA public keys below 2048 bits. PKIjs must enter both afterPack completion and final bundle verification as a runtime dependency-closure root, preventing pnpm dedupe layouts from dropping packages.

Supplementary chain-building constraints: both AKI keyIdentifier and issuer/serial encodings should be supported; the latter matches the issuing certificate's issuer name and serialNumber, not the leaf's subject. Name, serial-number, or signature mismatches must still reject. RSA-PSS must parse digest and MGF1 digest parameters, rejecting omitted parameters per the SHA-1 default while SHA-256 parameters pass normally.

This round's full signed macOS package 3.16.105 actual updater passed 21/21: adding legitimate chains with keyid, issuer/serial, and differently named intermediate CAs, plus wrong issuer/serial/signature counterexamples; RSA-PSS/SHA-256 passed, while SHA-1 and MGF1/SHA-1 rejected. Source Electron regression additionally injected -202 directly, proving PSS rejection comes from the policy itself; before modification that policy accepted SHA-1. Isolated HOME and synthetic certificates, no real accounts or deployments; Windows/Linux were not re-verified.

### Custom CA Leaf-Certificate Constraints

A custom CA adds only trust anchors. Critical extensions on the validation path must be parseable and belong to extensions supported by the current chain validator, domain validation, or explicit usage validation; unknown or unsupported critical extensions always reject, while unknown non-critical extensions do not change trust. Leaf certificates not declaring keyUsage retain no such restriction; once declared, digitalSignature must be allowed to support server digital signatures in current Chromium TLS handshakes. cRLSign, keyEncipherment, or keyAgreement alone cannot serve as server-signature permission. EKU, chain signatures, validity periods, domains, key strength, and pathLen checks are retained.

Regression entry: `node packages/desktop/scripts/auto-update-network-smoke.mjs`, checking both the validation callback and real updater Session HTTPS requests, covering unknown critical/non-critical extensions, unsupported critical extensions, keyUsage presence/absence, and valid/invalid usage; finally re-verified in an isolated signed full package at the same boundary.

2026-11-02 verification: old signed full package 3.16.105 wrongly accepted unknown and unsupported critical extensions in real updater HTTPS requests; fixed candidate signed full package 3.17.110 passed all 30 scenarios. The full package covered the rejection paths above, keyUsage, valid CA chains, AKI/PSS, and existing security boundaries; source Electron regression additionally covered proxy, direct connection, and post-break retries. This conclusion is isolated macOS full-package verification, excluding Windows/Linux native-device or notarization-distribution acceptance.

Critical extensions must also carry no PKIjs `parsingError` marker; truth objects that are DER-decodable but structurally nonconformant for that extension should still reject. keyUsage must be a primitive ASN.1 BIT STRING; raw bytes of types such as INTEGER cannot be interpreted as usage bits. Regression adds structurally wrong keyUsage, nameConstraints, and certificatePolicies, all requiring rejection.

2026-11-02 supplementary boundary: confirmed PKIjs returns structurally wrong extensions as objects carrying `parsingError`. The old package's real HTTPS also wrongly accepted intermediate CAs containing such nameConstraints; signed full package 3.17.112 passed all 34 real HTTPS scenarios, including 4 structurally wrong leaf/intermediate-CA counterexamples. Corresponding source policy probes likewise rejected all wrong structures without changing legitimate-certificate compatibility scope.

## Local Debug Startup

When locally testing server-manifest auto-update, first confirm the release service's manifest endpoint is reachable, for example:

```bash
curl "http://intranet.example.invalid:3011/api/v1/releases/electron/manifest?platform=darwin-aarch64&channel=stable&device_mid=00000000-0000-4000-8000-000000000000"
```

Then start the desktop at the repository root. `PIXCODE_UPDATE_FEED_URL` must receive the complete manifest endpoint URL, with the client overriding `platform`, `channel`, and `device_mid` queries and corresponding headers at request time; `PIXCODE_AUTO_UPDATE_DEV=1` opens the update path inside dev Electron, and `PIXCODE_AUTO_UPDATE_DEV_VERSION` presses the local app version below the server version to conveniently trigger "update discovered":

```bash
PIXCODE_UPDATE_FEED_URL="http://intranet.example.invalid:3011/api/v1/releases/electron/manifest" \
PIXCODE_AUTO_UPDATE_DEV=1 \
PIXCODE_AUTO_UPDATE_DEV_VERSION=3.3.3 \
pnpm dev:desktop:prod
```

To test the preview channel, enable "Early access/preview updates" on the settings page and recheck for updates; do not hardcode channel into `PIXCODE_UPDATE_FEED_URL`, or it easily disagrees with renderer settings state.

## Verification Requirements

- Unit tests cover manifest provider request parameters, stable/preview channel selection, skipped versions, discovery without download, download after click, and forced updates still auto-downloading.
- CI configuration tests cover the canary `status=3` and full `status=1` jobs, and upload-script tests cover versioned platform/architecture directories and stable feeds no longer uploading.
- `pnpm typecheck` and `pnpm lint` must execute.
- If real installer upgrade verification cannot complete in the current environment, the submission notes list pending packaged-build upgrade verification items.

## Ordinary Update Window Close Regression

Candidate E2E: packages/desktop/test/e2e/ui-shell/updates/manual-review/pending/update-window-background-download.test.mjs, run directly with node --test. It uses real Electron windows, production update-window functions, the production updater owner, and production UI; only host startup, network download sources, and native install actions are replaced, without connecting user accounts or update services.

Acceptance includes: system close and "Background download" during download, transfers continuing after close, reopening the same progress from the existing entry, reopening after completion/failure while hidden, consecutive close/reopen, late load results after close, listener reclamation, close triggering neither cancel nor install, real app.quit following exit preparation, and PixCode Light/Dark × Chinese/English interfaces. Anything not run on native Windows/Linux must not be listed as passed. Candidate tests are not automatically promoted or added to the formal suite.
