# Onboarding Migration Wizard External Agent Import Steps

## Background

The settings page already has the basic capability to import Skills, MCP servers, plugins, and commands from external Agents. Plugin import currently still needs Agent-side support and its entry is temporarily hidden; the first-launch onboarding data migration wizard first needs to cover the available Skills, MCP server, and command imports.

## Goal

- Add three available external import steps before the formal migration in the onboarding migration wizard:
  - Skills
  - MCP servers
  - Commands
- The plugin import step is temporarily hidden because it needs to be opened after Agent-side support is complete.
- The proxy settings step is temporarily hidden; Agent proxy configuration is not migrated in the onboarding data migration wizard.
- Each step reuses the settings page import dialog's scanning, scope switching, refresh, source expansion, per-item selection, select all/deselect all, import target, and import method interactions.
- The MCP server step reuses the settings page MCP import logic, only merges configuration, and does not show symlink/copy mode.
- When entering the final migration step, the selected content from the three available import steps is imported together.

## Behavior

- The three available import steps scan on demand: when the user enters the corresponding step, the current category is scanned, avoiding triggering all external directory reads at once on the first screen.
- The user can select no external import items and continue to the next step.
- "Start migration" is available when at least a session or any external import item is selected.
- External import results continue to reuse the settings-sync result statistics, and the completion page uniformly displays the numbers of successful, skipped, and failed imports.

## Compatibility

- Desktop and Web share UI state; the actually scannable content is decided by the settings-sync service.
- The Project target still depends on the current workspacePath; when there is no workspace, the Project target is disabled.
- No Gemini-related sources are introduced.
