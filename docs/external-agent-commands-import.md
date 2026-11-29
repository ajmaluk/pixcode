# External Agent Commands Import

## Goal

The "Commands" settings page supports one-click import from external Agents' local commands directories into PixCode. The interaction is consistent with "Skills" import and handles only command files; it does not import skills, MCP servers, or plugins.

## Source Scope

The import entry automatically scans the following local sources:

- Claude Code: user-level `~/.claude/commands` and workspace-level `<workspace>/.claude/commands`
- Codex CLI: user-level `~/.codex/commands` and workspace-level `<workspace>/.codex/commands`
- OpenCode: user-level `~/.config/opencode/commands` and workspace-level `<workspace>/.opencode/commands`
- OpenClaw: user-level `~/.openclaw/commands` and workspace-level `<workspace>/commands`
- Augment: user-level `~/.augment/commands` and workspace-level `<workspace>/.augment/commands`
- Continue: user-level `~/.continue/commands` and workspace-level `<workspace>/.continue/commands`
- Goose: user-level `~/.config/goose/commands` and workspace-level `<workspace>/.goose/commands`
- Qwen Code: user-level `~/.qwen/commands` and workspace-level `<workspace>/.qwen/commands`
- Qoder: user-level `~/.qoder/commands` and workspace-level `<workspace>/.qoder/commands`
- Qoder CN: user-level `~/.qoder-cn/commands` and workspace-level `<workspace>/.qoder/commands`
- Windsurf: user-level `~/.codeium/windsurf/commands` and workspace-level `<workspace>/.windsurf/commands`
- Trae: user-level `~/.trae/commands` and workspace-level `<workspace>/.trae/commands`
- Kiro CLI: user-level `~/.kiro/commands` and workspace-level `<workspace>/.kiro/commands`
- Roo Code: user-level `~/.roo/commands` and workspace-level `<workspace>/.roo/commands`
- CodeBuddy: user-level `~/.codebuddy/commands` and workspace-level `<workspace>/.codebuddy/commands`

Gemini is not supported, and user-level or project-level `.agents/commands` is not scanned, because the command list already reads the `.agents` commands directory directly.

## Import Policy

- Handle only `.md` command files; skip hidden directories and hidden files.
- The import target is selected by the user in the import button dropdown menu:
  - `Global` writes to `~/.pixcode/commands/`.
  - `Project` writes to `<workspace>/.pixcode/commands/`.
- During import, preserve the command file's hierarchy relative to the source root; for example, `review/code.md` is still imported as `review/code.md`.
- The import method is consistent with skills:
  - `Symlink`: create a symbolic link at the target path pointing to the source command file; this is the default option.
  - `Direct copy`: copy the command file to the target path.
- If no workspace is open, the `Project` target is not selectable.
- If a target file with the same name already exists, or the target PixCode commands already contain the same slash command name, skip it and do not overwrite the existing PixCode command.
- After opening the dialog or rescanning, the default remains `Global`, but neither `Global` nor `Project` sources are checked by default; the user must select them explicitly.

## UI Behavior

- The "Commands" settings page shows an import icon button next to the new button.
- The dialog structure, scope Select, refresh button, two-level source tree, select all/deselect all, import target split button, import method dropdown menu, and completion result list are all consistent with skills import.
- The second level shows the command name, derived from the command file's relative path converted to a slash command, such as `/review/code`.
- The import completion page shows the list of commands involved in this import; each item shows a status icon and command name, without showing the file path.

## Compatibility and Boundaries

- `settings-sync` adds a `commands` category; the command source table is maintained independently and is not derived from the `skills` source table; resource scanning, deduplication, and import are also independent from skills.
- A remote workspace uses only filesystem paths accessible to the current host process; identity isolation semantics still pass `workspaceIdentity`, while path execution still uses `workspacePath`.
- Direct copy mode does not reference external directories; symlink mode continues to point to external command files and is suitable for users who want to follow external Agent command changes.

## Verification

- Cover missing directories, empty directories, same-name skipping, user-level import, workspace-level import, and both copy/symlink modes.
- UI coverage includes the import button, dialog source list, and refresh after import completion.
- `pnpm typecheck` and `pnpm lint` must be run.
