# Desktop development-mode automatic update verification

## Purpose

Development mode does not initialize automatic updates by default, so day-to-day integration work does not accidentally trigger download, install, and restart flows. When the automatic-update interaction needs verification, development-mode automatic updates can be enabled explicitly so the dev app requests the test environment's server manifest API directly.

The test environment already provides:

```text
GET /api/v1/releases/electron/manifest
```

Local verification therefore no longer depends on a mock manifest server.

## How to start

```bash
PIXCODE_AUTO_UPDATE_DEV=1 \
PIXCODE_AUTO_UPDATE_DEV_VERSION=3.3.1 \
pnpm dev:desktop:test
```

- `pnpm dev:desktop:test` injects `PIXCODE_ENV=test`, and the manifest provider requests the test environment endpoint.
- `PIXCODE_AUTO_UPDATE_DEV=1` explicitly enables automatic updates only in development mode; when unset, development mode still does not check for updates.
- `PIXCODE_AUTO_UPDATE_DEV_VERSION` simulates the current client version; for example, with the current version compared as `3.3.1`, when the test environment's stable returns `3.3.2` and preview returns `3.3.3`, channel switching can be verified.

## Behavior boundaries

- Production builds do not read these development-mode switches; they still check for updates per the packaged configuration and the server manifest provider.
- Custom update sources only accept unpackaged development-mode configuration; switches after `--` are always ignored. The update-source security regression runs `node packages/desktop/scripts/auto-update-source-security-smoke.mjs`, using an isolated Electron profile and a local HTTP service, and only checks the manifest without downloading installers.
- This security fixture explicitly enables the updater's `forceDevUpdateConfig`, so ordinary Linux Electron can request the manifest even without `APPIMAGE`; it still preserves each scenario's `app.isPackaged` value and does not change the product's packaged-state judgment. Adding `--appimage` forces selection of the real `AppImageUpdater` in the current Electron host, covering its activation and request paths; this is not equivalent to real Linux installation or AppImage file-replacement acceptance.
- `pnpm --filter @pixcode/desktop test:auto-update-source-security-smoke` runs all scenarios for the default updater and AppImageUpdater in sequence. CI's `test:auto-update-source-security` uses the existing macOS E2E runner: MRs that change the updater, manifest provider, deep-link parsing, shared endpoint, or its export entry run it automatically, and scheduled pipelines run it too; release-target MRs and schedules use a standalone CI configuration containing only this security check, without starting packaging, publishing, or business E2E; failures block, and run evidence is kept for 7 days. This check does not use the retired app business unit tests and needs neither a full business build nor a real account.
- Development mode sets electron-updater's `forceDevUpdateConfig` and reads `packages/desktop/dev-app-update.yml` as a local cache initialization placeholder; the real download URL still comes from the test environment manifest response.
- In development mode, clicking "Restart to update" only restarts the current dev app, to verify the UI state loop; it does not try to make the unpackaged app take over the real installer.
