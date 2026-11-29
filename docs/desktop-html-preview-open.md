# Opening Local HTML Previews Externally

## Goal

The "Open in browser" action on a desktop local HTML preview card must hand the file path directly to the operating system's default application, and when opening fails it must give the user feedback and write to the main process log. Ordinary `http`/`https` external links continue to open as system browser URLs, and Web and remote workspaces keep their existing behavior. The built-in browser toolbar's "Open in default browser" follows the same constraint for local pages.

## Behavior Constraints

- The local desktop HTML card retains the absolute file path, and the menu action calls the path-opening interface instead of passing a `file://` URL to `shell.openExternal`.
- The main process `openExternal` IPC uniformly routes `file:` URLs: after `fileURLToPath` decodes them (including percent-encoding for Chinese characters and spaces, and stripping hash/query), it calls `shell.openPath`; this covers entry points such as the built-in browser toolbar that obtain a percent-encoded file URL from `webview.getURL()`. When conversion fails, it logs to the main process and does not fall back to `shell.openExternal`.
- The path-opening result is returned as `{ success, error? }`; when `success=false`, the UI shows a localized toast.
- The main process records local file open success or failure, the path, and error information, making it easier to locate Windows ShellExecute errors from exported logs.
- Ordinary external URLs still go through `shell.openExternal`, but rejected Promises must be caught and recorded to avoid other entry points continuing to fail silently.

## Acceptance

1. Windows absolute paths, and paths with Chinese characters and spaces, call `shell.openPath`, return an empty error on success, and do not trigger `shell.openExternal`.
2. When `shell.openPath` returns an error or throws an exception, the main process log contains the error and the HTML card shows a failure toast.
3. `http`/`https` external links and remote HTML cards do not change their original opening path.
4. After the built-in browser opens a local HTML file whose path contains Chinese characters and spaces, the menu item "Open in default browser" opens the decoded local path through `shell.openPath` and does not trigger `shell.openExternal` (ZCT-202610-8F404D97).
