# Plugin UI First-Frame Theme

## Background

Plugin UIs (MCP Apps, extension views) run inside a sandboxed iframe. The theme is delivered via `hostContext.theme` after the handshake, and plugins write `document.documentElement.dataset.theme` per the convention in [UI_PLUGIN.md](../../UI_PLUGIN.md).

## Problem (Fixed)

Opening an app plugin panel (PDF, presentations, etc.) under a dark theme caused a brief white flash:

- Plugin styles default to light and only switch to dark under `:root[data-theme="dark"]`.
- Before the handshake completes, the document has no `data-theme`, so initial painting uses light styles.
- Once the handshake completes, the plugin writes `data-theme="dark"` and the view switches back to dark.

Under a light theme, the default matches the target so no flash occurs.

## Rules

- When main serves a plugin document, it presets `data-theme="light" | "dark"` on the `<html>` tag using the currently active application theme (which is synced to `nativeTheme`; when following the system, this is the system appearance).
- Only the attribute is preset; no `color-scheme` or styles are injected. Plugins that do not style against `data-theme` behave identically to before.
- Only the root `<html>` tag at the start of the document is recognized: only BOM, whitespace, comments, and doctype may precede it. `<html` text inside comments or script strings is ignored. Detection runs on the raw plugin document before injecting the `window.pixcode` alias script, and also works for documents without `<head>`.
- Because documents come from third-party plugins and are processed synchronously in main, scanning the preamble and root tag must be linear-time, without backtracking-prone regexes.
- If the root tag already has `data-theme`, or the document does not start with an `<html>` tag (HTML fragments), no modification is made.
- Gen UI documents handle theming via their own runtime and are outside this rule.
- After the handshake, `hostContext.theme` remains authoritative; in-app theme switches are updated by the plugin via `onhostcontextchanged`.

## Known Boundaries

- Plugins that define `[data-theme="dark"]` styles without handling `hostContext.theme` / `onhostcontextchanged` previously always rendered light; they now render with the active app theme at open time and require reopening to pick up in-app theme changes.
- The app theme is synced to `nativeTheme` after entering the main UI. Documents served before that point use the system appearance; if the app theme differs from the system appearance, the first frame may differ and is corrected by the plugin after the handshake, matching prior behavior.

## Implications for Plugin Authors

Styling against `data-theme` yields the correct theme on the first frame without waiting for the handshake or guessing the initial theme.

## Acceptance Scenarios

1. Set the app theme to dark, open the side panel, and click the "PDF" app plugin.
2. From click until panel content appears, no light-themed frame flashes in the panel area.
3. Repeat with the app theme set to light; no dark-themed frame flashes in the panel area.
