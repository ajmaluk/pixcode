# Post-Update Release Notes

The release notes are edited by infra directly through the API in the `latest.yml` in the runner shared directory, retaining the electron-updater-compatible `releaseName` / `releaseNotes`. PixCode CI no longer generates per-version `changelogs/vX.Y.Z*.md`, does not read the root `CHANGELOG.md` to inject notes, and does not generate a separate `latest-en.yml`; after approve releases the build, the manifest in the shared directory is validated first and uploaded only after validation passes.

After the auto-update download completes, the main process persists the current version notes to `pendingPostUpdateReleaseNotes` and broadcasts the same payload to the renderer with the `update-downloaded` state. When the user hovers the update button at the top left, the Markdown shown is chosen from `releaseNotesByLocale` by the current UI language; if a legacy feed has no multilingual field, it falls back to the default `releaseNotes`. If the user restarts the app before installing and the pending version is still higher than the current app version, the main process restores the awaiting-install state from this payload, but does not send it to the renderer early as post-install notes for acknowledgement.

If the user did not install through this auto-update path (for example, a skip-level upgrade from the website installer), the disk may still hold a pending notice for a **lower version**; at startup, if semver judges that version to be lower than the current `app.getVersion()`, the pending notice is discarded so stale release notes do not pop up.

When the current Root receives post-install pending notes, it acknowledges them silently to avoid a dialog interrupting the user. Markdown rendering reuses the existing message rendering capability.
