# Update Button Release Notes Hover

## Background

After the desktop app finishes downloading an automatic update, the update button in the top-left corner only shows the "install update" entry point. The release pipeline already injects the single-version changelog into the update feed's `releaseNotes`, but the renderer currently does not show that content when the button is hovered.

## Goals

- When the update button is hovered, show the release notes for the version currently downloading or ready to install.
- The displayed content follows the UI language: `zh-CN` prefers the Chinese changelog, `en-US` prefers the English changelog.
- Do not change the main automatic check, download, and install flow.
- Do not add network requests on hover, so update feed/CDN state does not affect UI responsiveness.

## Design

When CI collects desktop artifacts, it continues to keep the electron-updater-compatible `releaseName` / `releaseNotes` fields and also appends `releaseNotesByLocale` to the update YAML. That field contains the title and Markdown for `zh-CN` and `en-US`, so new-version clients can read it directly from the `update-downloaded` event payload.

The main process normalizes the multilingual release notes into `PostUpdateReleaseNotesPayload.releaseNotesByLocale` as soon as `update-available` fires, and broadcasts it with the `update-available` / `download-progress` states to the renderer; after the download completes it continues to be broadcast with the `update-downloaded` state and persisted for the post-install dialog. The old `onUpdateReady(version)` event is kept only for compatibility; the button's detailed content is governed by `UpdateStatePayload.releaseNotes`.

The main process treats the manifest currently read by electron-updater as the `zh-CN` content; when English notes need to be filled in, it fetches again through the same server manifest API and merges the result as the `en-US` content. The supplementary request reuses the current `platform` / `device_mid` / `channel` query parameters and the `X-Platform` / `X-Release-Channel` / `X-Device-Mid` headers. This supplementary read only affects the release notes payload; it does not participate in version determination, download URL resolution, or installer verification, so the main automatic-update flow is unchanged.

The UI layer reuses the existing tooltip and Markdown rendering capabilities: with no release notes it keeps the original short tooltip; with release notes, hovering the downloading button or the update button shows a compact overlay whose title is fixed as `v{version} Change log` / `v{version} Release Notes` in the current language, with only the feed `releaseDate` formatted in the current language below the title (no extra "Update date" or "Release date" prefix), and the body renders the corresponding Markdown. If the current language has no matching content, it falls back to the payload's default Markdown. The button's visible short label, aria label, confirmation dialog, and downloading hint all go through i18n.

## Verification

- YAML injection tests cover `releaseNotesByLocale`.
- Automatic-update main-process tests cover `update-available`, `download-progress`, and `update-downloaded` states carrying release notes.
- UI unit tests cover the hover tooltip selecting Chinese/English Markdown by current locale.
- Main-process tests cover the default feed and the English sibling feed being merged and broadcast to the renderer with the state.
