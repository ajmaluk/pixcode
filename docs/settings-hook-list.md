# Settings Hook list

Hooks keep an independent settings entry and are not merged into the plugins page. The page reuses the Scope, search, group titles, list container, and empty-state information architecture of Plugins, MCPs, Skills, and Commands.

## Scope and Sources

- The top is `<Scope> | Hooks {count}`, with a search box on the right.
- Scope uses shared `PluginScopeMenu`: User displays user configuration and user plugin Hooks; Workspace displays current workspace configuration, compatible sources, and Hooks provided by plugins installed in that workspace.
- `workspaceIdentity?.trim() || workspacePath` is used for workspace state isolation; `workspacePath` is used only for read/write paths.
- Read/write targets are determined only by the selected Scope entry (`resolveHookScopeTarget`): when a local project is selected, identity is empty and the local service is used, without borrowing the active chat workspace's remote identity; when User has no project selected, it follows the current workspace route.
- Workspace Hooks can be managed but, under the security contract in `docs/hooks-runtime-contract.md`, do not enter the Agent runtime.
- New forms inherit the parent Scope; edit forms display the persisted Scope and cannot migrate. Scope is at the top-right of the form card, uses the horizontal `Scope + PluginScopeMenu` structure aligned right, and is consistent with MCP and Command forms.

## Groups

`New` is to the right of the `Installed` group title; the title row reuses Commands' `flex flex-wrap items-center justify-between gap-3` layout and does not use a fixed height. After search, only groups containing visible rows are displayed, without retaining empty titles such as `Installed 0`; when not searching and Installed is empty, that group is retained as the new-entry point.

1. `Installed`: Hooks directly managed by PixCode under the current Scope.
2. Each plugin has an independent group: the title uses the plugin's normalized name, rows are read-only, and enable/disable is still managed by plugin settings.
3. `Legacy`: `.agents` / `.claude` compatible sources, providing an Import action.

`Installed` and `Legacy` are UI group names and must be internationalized through `settings.hooks.group.*`; plugin group titles come from plugin names and are not translated. Hook Event is a configuration protocol identifier and also keeps its original value.

When plugin Scope metadata is unknown, the Hook is retained in both User and Workspace and displays "Scope unknown", avoiding fabricated sources or silent loss.

## Hook item

- The main title is the Hook Event (for example `PreToolUse`), no longer using matcher as the title.
- The second line displays a command or script summary, truncated to one line, using `font-mono text-ui-sm text-foreground-subtle`.
- Direct configuration and Legacy use the same default `Anchor` icon as the settings menu; plugin Hooks use the corresponding plugin icon, and when the plugin icon is unavailable they likewise fall back to `Anchor`.
- Direct configuration shows a switch on the right, and clicking the whole row enters editing; Legacy shows Import; plugin Hooks are read-only and do not show a switch.
- Scope and plugin name are not repeated in the row; details such as matcher and runner remain in edit or read-only detail semantics.
- The list uses `rounded-xl bg-surface`, and row dividers are independent `h-px bg-border/50` elements.
- No content, loading, and no search results uniformly use a transparent-background dashed container.

After modifying a Hook, unused deferred draft sessions are still closed; already running or historical sessions continue using snapshots captured at startup.
