# External Agent Plugins Import

## Goal

The settings page "Plugin Management" supports one-click import from external Agents' local plugins directories into PixCode. The interaction stays consistent with "Skills" and "Commands" import, but the business directories, scanning rules, target writes, and de-duplication logic are maintained independently.

## Source Scope

The import entry point automatically scans the following local sources:

- Claude Code: user-level `~/.claude/plugins` and workspace-level `<workspace>/.claude/plugins`
- Codex CLI: user-level `~/.codex/plugins` and workspace-level `<workspace>/.codex/plugins`
- OpenCode: user-level `~/.config/opencode/plugins` and workspace-level `<workspace>/.opencode/plugins`
- OpenClaw: user-level `~/.openclaw/plugins` and workspace-level `<workspace>/plugins`
- Augment: user-level `~/.augment/plugins` and workspace-level `<workspace>/.augment/plugins`
- Continue: user-level `~/.continue/plugins` and workspace-level `<workspace>/.continue/plugins`
- Goose: user-level `~/.config/goose/plugins` and workspace-level `<workspace>/.goose/plugins`
- Qwen Code: user-level `~/.qwen/plugins` and workspace-level `<workspace>/.qwen/plugins`
- Qoder: user-level `~/.qoder/plugins` and workspace-level `<workspace>/.qoder/plugins`
- Qoder CN: user-level `~/.qoder-cn/plugins` and workspace-level `<workspace>/.qoder/plugins`
- Windsurf: user-level `~/.codeium/windsurf/plugins` and workspace-level `<workspace>/.windsurf/plugins`
- Trae: user-level `~/.trae/plugins` and workspace-level `<workspace>/.trae/plugins`
- Kiro CLI: user-level `~/.kiro/plugins` and workspace-level `<workspace>/.kiro/plugins`
- Roo Code: user-level `~/.roo/plugins` and workspace-level `<workspace>/.roo/plugins`
- CodeBuddy: user-level `~/.codebuddy/plugins` and workspace-level `<workspace>/.codebuddy/plugins`

Gemini is not supported, and neither user-level nor project-level `.agents/plugins` is scanned.

## Identification Rules

- A plugin candidate is a directory containing a manifest.
- Manifest priority:
  1. `.pixcode-plugin/plugin.json`
  2. `.claude-plugin/plugin.json`
  3. `.codex-plugin/plugin.json`
- The manifest must be a JSON object with `name` a non-empty string; when `version` cannot be read it is not displayed.
- Scan depth checks only plugin directories one level below the source root, without recursively scanning resource directories inside plugins.

## Import Strategy

- The import target is chosen by the user in the import button dropdown menu:
  - `Global` writes to `~/.pixcode/plugins/<plugin-dir>/` and appends that absolute path to `plugins.dirs` in `~/.pixcode/cli/config.json`.
  - `Project` writes to `<workspace>/.pixcode/plugins/<plugin-dir>/` and appends that absolute path to `plugins.dirs` in `<workspace>/.pixcode/config.json`.
- The import method matches skills and commands:
  - `Symlink`: creates a symbolic link at the target path pointing to the source plugin directory; the default option.
  - `Copy directly`: copies the plugin directory to the target path.
- If no workspace is open, the `Project` target is not selectable.
- If a target directory with the same name already exists, or the target configuration already contains the same plugin id (`<manifest.name>@inline`), it is skipped without overwriting the existing plugin.
- After opening the dialog or rescanning, it stays on `Global` by default, but neither `Global` nor `Project` sources are checked by default; the user must select explicitly.

## UI Behavior

- The "Plugin Management" settings page shows an import icon button next to the refresh button.
- The dialog structure, scope Select, refresh button, two-level source tree, select-all/deselect-all, import-target split button, import-method dropdown menu, and completion result list all stay consistent with skills and commands import.
- The second level shows the plugin name; if the manifest contains `version`, a version badge is shown immediately after the plugin name.
- The import completion page shows the list of plugins involved this time; each item shows a status icon and the plugin name, without file paths.

## Compatibility and Boundaries

- `settings-sync` adds a `plugins` category, and the plugin source table is maintained independently rather than derived from the `skills` or `commands` source tables; resource scanning, de-duplication, and import are likewise independent.
- A remote workspace uses only filesystem paths accessible to the current host process; identity isolation semantics still pass `workspaceIdentity`, and path execution still uses `workspacePath`.
- Direct-copy mode does not reference the external directory; symlink mode keeps pointing to the external plugin directory, suiting users who want to follow external Agent plugin changes.
- The PixCode runtime reads imported inline plugins through `plugins.dirs`; the import feature does not write to the official marketplace cache.

## Verification

- Cover missing directories, empty directories, same-name skips, user-level import, workspace-level import, and both copy/symlink modes.
- Cover both `.pixcode-plugin/plugin.json` and `.claude-plugin/plugin.json` manifests.
- UI covers the import button, the dialog source list, and post-import completion refresh.
- `pnpm typecheck` and `pnpm lint` must be run.
