# External Agent Skills Import

## Goal

The "Skills" settings page supports one-click import from external Agents' local skills directories into PixCode. The first phase imports only Skills; it does not import MCP servers, plugins, commands, or model providers.

## Source scope

The import entry automatically scans the following local sources:

- Claude Code: user-level `~/.claude/skills` and workspace-level `<workspace>/.claude/skills`
- Codex CLI: user-level `~/.codex/skills` and workspace-level `<workspace>/.codex/skills`
- OpenCode: user-level `~/.config/opencode/skills` and workspace-level `<workspace>/.opencode/skills`
- OpenClaw: user-level `~/.openclaw/skills` and workspace-level `<workspace>/skills`
- Augment: user-level `~/.augment/skills` and workspace-level `<workspace>/.augment/skills`
- Continue: user-level `~/.continue/skills` and workspace-level `<workspace>/.continue/skills`
- Goose: user-level `~/.config/goose/skills` and workspace-level `<workspace>/.goose/skills`
- Qwen Code: user-level `~/.qwen/skills` and workspace-level `<workspace>/.qwen/skills`
- Qoder: user-level `~/.qoder/skills` and workspace-level `<workspace>/.qoder/skills`
- Qoder CN: user-level `~/.qoder-cn/skills` and workspace-level `<workspace>/.qoder/skills`
- Windsurf: user-level `~/.codeium/windsurf/skills` and workspace-level `<workspace>/.windsurf/skills`
- Trae: user-level `~/.trae/skills` and workspace-level `<workspace>/.trae/skills`
- Trae CN: user-level `~/.trae-cn/skills` and workspace-level `<workspace>/.trae/skills`
- Kiro CLI: user-level `~/.kiro/skills` and workspace-level `<workspace>/.kiro/skills`
- Roo Code: user-level `~/.roo/skills` and workspace-level `<workspace>/.roo/skills`
- CodeBuddy: user-level `~/.codebuddy/skills` and workspace-level `<workspace>/.codebuddy/skills`

Gemini is not supported.

## Import strategy

- Only skill directories containing `SKILL.md` are processed.
- The import target is chosen by the user in the import button's dropdown menu:
  - `Global` writes to `~/.pixcode/skills/<skill-dir>/`.
  - `Project` writes to `<workspace>/.pixcode/skills/<skill-dir>/`.
- The import method is switched by the user at the bottom of the dialog:
  - `Symlink`: creates a symbolic link in the target directory pointing to the source skill directory; this is the default option. On Windows, directory links use `junction`.
  - `Direct copy`: copies the whole skill directory to the target directory.
- If no workspace is open, the `Project` target cannot be selected.
- With no workspace open, user-level sources are still scanned and imported; workspace-level sources participate only when `workspacePath` exists.
- When a target directory with the same name already exists, or a skill with the same `name` already exists in the target PixCode skills directory, the skill is skipped and the existing PixCode skill is not overwritten.
- Symlink mode applies only to newly imported skills; if the target directory already exists as a plain copied directory, it is not automatically replaced with a symlink, and is still skipped as "target directory already exists".
- Import results are summarized per source as `importedCount` / `skippedCount` / `failedCount`.
- After the import completes, the skills list is refreshed so new skills appear immediately on the settings page.

## UI behavior

- The "Skills" settings page shows an import icon button next to the new button.
- Clicking it opens the import dialog, which by default scans and lists the importable skill sources.
- The dialog references the onboarding wizard's rounded corners, spacing, and workspace panel style, but keeps a single-column structure; the right side of the title row keeps the scope Select and the refresh button, and no title description copy is shown. The scope Select shows no extra label, only the current `Global` / `Project` value. The current view uses a two-level source tree: the first level shows the Agent and the scan path, and the second level shows the skill list under that path, collapsed by default; clicking the arrow or the source text expands it to confirm the skill details. Both scopes are always selectable, and when the current scope has no sources, an empty state is shown in the list area.
- The user can check skills individually at the second level, which shows only importable skills; skills already imported, whose target directory already exists, or whose same-named skill already exists are filtered out directly and are not shown in the import list. If a `version` exists in the `SKILL.md` frontmatter, a version badge is shown right after the skill name, and no path is shown. The first-level checkbox selects/deselects all importable skills under that source, and shows a half-checked state when partially selected.
- The top of the list provides a select-all/deselect-all checkbox control for the current scope, acting only on the importable skills within the current `Global` / `Project` scope and not affecting the other scope's selection state. When the dialog opens or a rescan happens, it stays on `Global` by default, but neither `Global` nor `Project` sources are checked by default; the user must select explicitly.
- The import button is a split button: clicking the left side processes the selected skills with the current target and import method, while the right-side dropdown menu only switches the import target and does not directly trigger an import; existing PixCode skills with the same name or the same `name` continue to be skipped and are not overwritten. The bottom dropdown menu can switch between `Direct copy` and `Symlink`, and hovering the exclamation icon next to it explains the impact of the current import method via a tooltip.
- The import-complete page de-emphasizes the top statistics numbers and shows the list of skills involved this time; each skill shows a status icon, its name, and an optional version, with no file path shown, and skipped items show the specific reason through an icon tooltip.
- An empty scan result keeps the dialog open and prompts that there are no importable skills for now, avoiding the user mistaking the button for broken.

## Compatibility and boundaries

- `settings-sync` continues to carry the import state machine; this feature adds the `skills` category and external Agent sources, but does not change onboarding's default `providers` visibility scope.
- The import dialog does not scan user-level or project-level `.agents/skills`, because the ordinary skills list already reads the `.agents` skills directories directly; import is only responsible for copying other external Agent sources into the PixCode skills directories.
- When the workspace skills list walks up from the current directory to the worktree root, each level merges and reads both `.pixcode/skills` and `.agents/skills`, consistent with the Agent runtime's default roots; `.agents/skills` must not be skipped wholesale just because the same level's `.pixcode/skills` already has skills. When the two roots hit the same realpath, only one copy is kept; same-named skills with different paths continue to be kept separately as installed items; the deprecated `.pixcode/cli/skills` and `.claude/skills` do not participate in discovery.
- The user-level skills list reads both `~/.pixcode/skills` and `~/.agents/skills`, avoiding hiding the remaining external Agent global skills from the settings page after importing one global skill; if a skill under `.agents` has already been copied to `.pixcode/skills` under the same directory name or the same `name`, the list preferentially shows the `.pixcode` copy to avoid duplication.
- The Agent runtime and the settings page must use consistent semantics for `SKILL.md` frontmatter: `description` supports YAML single-line scalars, `>` folded blocks, and `|` literal blocks. Hand-written skills commonly found in `~/.agents/skills` use `description: >` to write multi-line trigger descriptions; the indented lines must not be dropped by reading only the top-level `description: >` literal value, otherwise the settings page can show the full description while the skills list injected by the Agent is left with only `>`.
- A remote workspace uses only filesystem paths accessible to the current host process; identity isolation semantics still pass `workspaceIdentity`, and path execution still uses `workspacePath`.
- Direct copy mode does not reference the external directory, avoiding later deletion or modification by the external Agent affecting PixCode; symlink mode keeps pointing at the external directory, suiting users who want to follow the external Agent's skill changes.

## Verification

- Cover missing directories, empty directories, same-name skips, user-level imports, and workspace-level imports.
- Cover both sides being discoverable when the workspace same level has both `.pixcode/skills` and `.agents/skills`, while continuing to ignore `.pixcode/cli/skills` and `.claude/skills`.
- Cover `description: >` / `description: |` multi-line frontmatter in `.agents/skills`, ensuring the Agent runtime discovery results match the settings page.
- UI coverage for the import button, the dialog source list, and refresh after import completion.
- Must run `pnpm typecheck` and `pnpm lint`.
