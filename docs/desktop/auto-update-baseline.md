# Auto-update temporary Baseline (historical plan)

## Current state

New desktop packages check for updates through the server manifest API by default. When CI uploads to OSS, it writes only versioned static artifacts:

```text
<path-prefix>/<version>/macos-arm64/
<path-prefix>/<version>/macos-x64/
<path-prefix>/<version>/windows-x64/
<path-prefix>/<version>/windows-arm64/
<path-prefix>/<version>/linux-x64/
<path-prefix>/<version>/linux-arm64/
```

Inside each versioned platform/architecture directory, a unified `latest.yml` containing multilingual notes, the installer, and `.blockmap` are uploaded. electron-builder is fixed to `detectUpdateChannel: false`, generating a unified `latest.yml` including for prereleases, and the release channel is decided by the server manifest. Gray and full releases are controlled only through the release API's `status=3` / `status=1`; CI no longer overwrites stable feeds such as `/update` or `/update-insider`, and no longer supports the `PIXCODE_STABLE_UPDATE_FEED_ROOTS` release switch.

## Historical background

Legacy desktop builds depended on the electron-updater generic feed. An installed legacy package fixedly reads the generic stable feed written into its bundled `app-update.yml`; for example, the main feed for macOS arm64 is:

```text
https://${CDN_DOMAIN}/${OSS_PATH_PREFIX}/update/mac/arm64/latest-mac.yml
```

At the time, to avoid `2.0.0` legacy packages being pushed directly to `3.0.x`, `/update-insider/<platform>/<arch>/` served as a temporary baseline feed, and traffic was switched by overwriting one or more feeds at the release stage.

This mechanism has been removed from the current CI main path. If legacy packages still need compatibility, use a separate emergency release action or the legacy feed operations flow; do not rely on the current release pipeline to refresh feeds automatically.

## Current replacement plan

- New clients: use `GET /api/v1/releases/electron/manifest`; the server returns a stable or preview version based on `platform`, `device_mid`, and `channel`.
- Gray release: the CI publish stage sends `status=3`, and the server decides by `device_mid` policy whether to return the preview version.
- Full release: the CI promote stage sends `status=1`, and the server stable manifest returns the same batch of versioned CDN files.
- Legacy generic feed: retained only as a diagnostics, emergency, or historical-compatibility entry; the current CI does not upload it automatically.
