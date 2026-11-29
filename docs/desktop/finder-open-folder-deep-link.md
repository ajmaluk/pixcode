# Desktop Open Folder From System Context Menu

## Background

The system file manager's folder context menu needs an entry point that hands the user's currently selected local folder to PixCode. This entry point means the same as `Open folder` in the empty-state menu above the main input box: it skips the directory picker dialog and opens the specified directory directly as a workspace.

## Project Ownership (2026-10-22 fix)

- When the desktop explicitly opens a local directory, it reuses an undeleted local project that contains that root; if none exists, it creates a single-root project named after the directory.
- When multiple projects contain the same root, prefer the project whose primary directory is that directory, then choose stably by project position and ID. Do not modify an existing project's name, roots, primary directory, or order, and do not restore deleted projects.
- The Host finds or creates within the same write transaction through `saveProject({ roots: [path], reuseExistingRoot: true })`; this option is only for opening a local single directory without an ID and does not change ordinary project saving behavior. Follow the Host's directory normalize rules.
- Cold start, runtime IPC, and cross-window activation all obtain the project ID first, then hand the specified directory and explicit project ownership to the draft; ownership is not decided by the old draft cache. The directory remains the one the user selected.
- The UI continues to use navigation sequence numbers to reject late results; on failure it keeps the original session and shows an error. Ordinary startup recovery, renderer reload, explicit tasks, Web, phone, and remote workspaces keep their existing rules.

```text
System directory entry → Host validates directory → write transaction: find project / create project
                                                          ↓
                                             projectId → activate directory → project draft
```

Regression cases: OFP01 cold-start creation; OFP02 runtime creation and reuse on repeated open; OFP03 existing-project reuse overriding old draft ownership; OFP04 repeated-open deduplication, deleted/cross-Host exclusion, and failure/late navigation. The Electron candidate is at `packages/desktop/test/e2e/conversation-session/projects/manual-review/pending/conversation-session-system-open-folder-project.test.ts`; storage and hook unit tests cover the boundaries. The system context-menu entry does not apply to the phone; phone initialization keeps its original regression.

## Scope

- The trigger point is the macOS Finder folder context-menu service; no new UI is added inside the PixCode App.
- The Finder service display name follows the PixCode app language: `zh-CN` shows the localized name meaning "Open in PixCode", and `en-US` shows `Open in PixCode`.
- Only a single folder is supported. With multi-select, the system service script should pass only the first directory.
- Only local absolute directory paths are supported; remote workspaces, phone `/remote`, and the current directory of blank file-manager space are not supported.
- The macOS side accepts `pixcode://workspace/open?path=<encoded-absolute-directory>`.
- The Windows side accepts `--open-workspace <absolute-directory>` or `--open-workspace=<absolute-directory>`.

## macOS Data Flow

1. PixCode Desktop installs or updates `~/Library/Services/Open in PixCode.workflow` at macOS startup and when the app language changes; the workflow filename stays stable to avoid multiple Finder services remaining after upgrades, and the service menu display name is written in the current app language.
2. The Finder Quick Action / Service receives a single folder path.
3. The service script applies `encodeURIComponent` to the absolute path and calls `/usr/bin/open "pixcode://workspace/open?path=..."`.
4. The Electron main process parses the deep link and validates the scheme, host, path, and directory existence.
5. The main process sends the directory path to the renderer through the `OpenWorkspacePath` IPC; on cold start it caches first and delivers after the renderer is ready.
6. The renderer reuses `handleSelectProject(path)`, keeping the existing tab deduplication, cross-window activation, and recentProjects update logic.

The installed workflow must be compatible with both user-directory workflow and system workflow bundle structures: `Contents/document.wflow` and `Contents/Resources/document.wflow` both receive the same content. `workflowMetaData` uses the same `serviceApplicationBundleID` as the built-in system workflow and marks the input type as `com.apple.Automator.fileSystemObject.folder`.

## Windows Data Flow

1. PixCode Desktop installs or updates the current user's Explorer context-menu registry entries at Windows startup.
2. The registry writes `HKCU\Software\Classes\Directory\shell\PixCode.OpenInPixCode`, with menu text `Open in PixCode` and an icon pointing to the current PixCode executable.
3. The registry writes `HKCU\Software\Classes\Directory\shell\PixCode.OpenInPixCode\command`, with the command `"<PixCode.exe>" --open-workspace "%1"`.
4. It also writes `HKCU\Software\Classes\Drive\shell\PixCode.OpenInPixCode`, supporting right-click opening of drive roots.
5. After Explorer triggers it, a second PixCode process starts; Electron single-instance parses `openWorkspacePath` from `additionalData` or argv.
6. The main process reuses local directory validation and the `OpenWorkspacePath` IPC; on cold start it caches first and delivers after the renderer is ready.
7. The renderer reuses `handleSelectProject(path)`, keeping the existing tab deduplication, cross-window activation, and recentProjects update logic.

Windows does not use `pixcode://workspace/open` as the Explorer menu command, because the registry command can pass `%1` directly as argv, avoiding spaces, `&`, `#`, and `%` in paths entering the URL encode/decode path. The registry writes to HKCU and needs no administrator permission; the Windows 11 top-level modern menu COM extension is not implemented for now, and the menu item appears in the system's default traditional shell menu.

## Boundaries

- Multi-select: only the first directory is handled; the rest are ignored.
- Selected file: the system menu configuration should be limited to folders; the App side rejects non-directory paths.
- macOS paths containing spaces, non-ASCII characters, `&`, `?`, `#`: the service script must encode them; the App side decodes through the URL query.
- Windows paths containing spaces, non-ASCII characters, `&`, `?`, `#`: Explorer passes argv through `"%1"`; the App side does not URL-decode.
- Windows path is a drive root: passed through the `Drive\shell` registry entry, for example `C:\`.
- Windows path comes from UNC or a nonexistent directory: App-side validation fails and the path is rejected; this feature promises only local absolute directories.
- App not started: after deep-link cold start, directory opening continues when the renderer is ready.
- App already has a window: send to the currently focused window or the first available window, then let the UI's `activateOrSetWorkspace` handle cross-window deduplication.
- `allowOpenWorkspace=false`: the renderer side refuses to execute, preventing the system service from bypassing current mode constraints.

## Finder Service Script Reference

The App writes this workflow automatically; the script below is the actual logic of the `Run Shell Script` action, provided for troubleshooting comparison.

```bash
first=""
for item in "$@"; do
  if [ -d "$item" ]; then
    first="$item"
    break
  fi
done

if [ -n "$first" ]; then
  encoded=$(/usr/bin/osascript -l JavaScript -e 'function run(argv) { return encodeURIComponent(argv[0]); }' "$first")
  /usr/bin/open "pixcode://workspace/open?path=${encoded}"
fi
```
