# QSpace Open With Support

Date: 2026-07-07

## Background

PixCode The Open With menu does not list directly macOS System Open With List, instead maintaining a cross-platform external App candidate for approval by the desktop Main process `platform.getInstalledEditors()` Exposure to UI. macOS The installed QSpace / QSpace Pro is not in the list of candidates and therefore does not appear in the workspace header, file tree, message file link and preview open menu.

## Scope

- Yes. macOS Add QSpace and QSpacePro to the external App candidate.
- QSpace / QSpace Pro as a third-party file manager category App, as in Finder, in the open-order sorting.
- Open action to continue existing `platform.openInEditor(editorId, path)` protocol, no new protocol field.

## Non-target

- No change. macOS The system default file manager does not replace the existing text and default semantic " Open in Finder".
- Adding an App to the web, remote control or remote workspace; The remote file tree is still unable to hand over the remote path to the machine QSpace.
- No change. `desktop-continuous` and `web-remote-replayable` It's... realtime/session Semantics.

## Achieving constraints

- `QSpace.app` Default path is `/Applications/QSpace.app`,`QSpace Pro.app` Default path is `/Applications/QSpace Pro.app`, open the existing ones macOS `open -a <appPath> <path>` Downlink.
- Continue to reuse the icon `getAppIconDataUrl()`, from an appbook `Info.plist` and `.icns` Resource resolution.
- If the user does not install the corresponding QSpace version, `existsSync` This item will not be shown after filtering; Two separate portals will be displayed when both versions are installed.
