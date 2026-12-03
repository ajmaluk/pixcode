# Plugin Capability Settings Page

## Goal

The settings page keeps only one entry named `plugin`, with the formal section id `plugin`, and `PluginsSection.tsx` centrally manages configured Plugins, MCPs, and Skills; MCP, skills, commands, and Hooks are independent sections reusing the same capability shell, as detailed in "Independent settings-page convergence". The old `customize` id is completely removed and takes no part in types, parsing, or migration; historical `plugins`, `mcp`, and `skills` navigation values are used only for compatibility migration. The plugin store is a Workspace main page at the same level as automations, rendered by `PluginStorePage.tsx`, and does not belong to the settings page.

## Information architecture

The settings sidebar's Agent capabilities are fixed in the order `Memory → Subagents → Plugin → MCP → Skills → Commands → Hooks`; the plugin entry uses the `Blocks` icon and the MCP entry uses the `Cable` icon. Direct servers in the MCP list still use `Server`, distinguishing navigation capabilities from concrete service instances.

```text
Plugin (settings-page navigation)
└─ Plugin (page title)
   ├─ Scope: User / Workspace 1 / Workspace 2 / ...
   ├─ Plugins: plugins installed in the current Scope
   ├─ MCPs: MCPs in the current Scope and pending states
   └─ Skills: Skills in the current Scope, grouped by their own and plugin sources
```

The top Scope and capability Tab are two independent states: switching Scope keeps the current Tab, and switching Tab keeps the current Scope. On first entry, User and Plugins are selected by default. Scope is a strict data boundary shared by the three Tabs and does not show inherited items from other Scopes.

The left of the top control row arranges Scope and the capability Tabs, and the right provides the current Tab's search box. When the search box has content, the right side uses an `X` icon button to clear the current Tab's search instead of the browser's native text clear control; the button reuses Button's `icon-sm` size with `rounded-full`, and the icon is `size-3.5`. Plugins searches plugin names and sources, MCPs searches server names and configuration content, and Skills searches names and descriptions; all three Tabs' searches are case-insensitive. Each Tab independently retains its search term; when Scope switches, the current Tab's search term continues filtering the new Scope. When Plugin uses the top search box it does not repeat MCPs/Skills' original internal search boxes, while the independent MCP and Skills settings pages keep their original search interactions.

## Scope semantics

- `User` shows user-installed Plugins, Built-in Plugins, the user's standalone MCP/Skills, and the MCP/Skills contributed by those Plugins. In the Plugins Tab, Built-in sits below the Installed group and is counted separately; Built-in is not counted in the Installed count.
- Workspace shows the Plugins installed in that Workspace, that Workspace's standalone MCP/Skills, and the MCP/Skills contributed by those Workspace Plugins.
- The Scope menu shows only currently connectable Workspaces: a local directory that is unavailable is hidden; a remote identity/target without a corresponding `remoteSessionId` is treated as not connected and hidden. An available local Workspace uses `Folder` and a connected remote Workspace uses `Cloud`; the trigger button and menu items must use the same icon semantics. When the current selection becomes invalid, the settings page falls back to User scope.
- The ownership of Plugin-contributed resources follows the owning Plugin's installation scope; `Skill.scope=plugin` or a Plugin MCP source itself cannot bypass Scope.
- Built-in is determined by the absence of a marketplace installation record together with runtime `source=official`, and belongs to User Scope; when an installation record exists, the recorded user/workspace scope must take precedence, and a plugin must not be misjudged as Built-in merely for using the official cache.
- The host runtime plugin `node-repl-host@pixcode-plugins-official` is not shown to users: it is the node_repl host shared by Browser Use and Computer Use, has no skill and no listing, and cannot be enabled or disabled by users. The Agent uniformly excludes it from the `plugins/list` and `plugins/overview` (availablePlugins / installedPlugins / restorableBuiltins) projections, judged by `@pixcode/shared`'s `isUserFacingPlugin`; Plugins, MCPs, and the plugin store no longer filter it themselves. The CLI is also a user-facing surface: `pixcode plugins list` omits it, `disable --all` skips it, and explicit `enable`/`disable`/`uninstall` reject it as managed by PixCode. The host `node_repl` MCP it provides is likewise not shown on the MCPs page: the Agent no longer projects `hostMcpServerNames` in `plugins/list`, and the settings page no longer reads that field, so no `node_repl` row appears under the Browser Use / Computer Use groups and the MCP count excludes it. The protocol schema still retains that optional field only for compatibility with older Agents' strict parsing, and the App ignores its content. The Agent's internal plugin loading, seed, node_repl registration, and the resource manager's process ownership (`resolveOfficialPluginNameByHostMcpServerName`) are unaffected.
- Plugins group titles use base primary text and counts use sm secondary text, avoiding counts competing with group names for visual hierarchy.
- The Plugins list icon container uses `bg-background`, distinguishing it from the list's `bg-surface` level.
- Clicking a Plugin list item enters an inline detail page reusing the plugin store's `PluginStoreDetailView` (introduction, Hero, example prompts, capability list, and information area) instead of opening a simplified management dialog; the installed state's enable/disable, update, uninstall, and advanced configuration continue reusing the same actions. Entering the detail hides Scope/Tabs/Search, and the settings-page breadcrumb returns to the list.
- The plugin-store entry in the Installed title row shows as `New`, using Button's default variant, default size, and `rounded-lg`.
- The top Plugins, MCP, and Skills Tabs display as `Name count`; count uses sm secondary text and updates with the current Scope, search term, and list filtering results. The three content panels preload through `forceMount` while `data-[state=inactive]:hidden` ensures only the active one is visible, so all counts load without clicking a Tab and content is never shown side by side.
- The top Tabs' count uses `text-foreground-subtle` on the active item and the weaker `text-foreground-subtlest` on inactive items; name and count share the same selected state while keeping their text hierarchy.
- The MCPs list reuses the Plugins list hierarchy: a borderless `bg-surface` container, `bg-hover` row hover, `bg-background` rounded icon containers, and independent `bg-border/50` separator elements; MCP status, source marking, authorization, and switch interactions are unchanged.
- MCP, Skills, and Commands uniformly adopt the information architecture of "direct Installed + one group per Plugin". Direct configurations go only into Installed; Plugin MCPs are grouped by stable `pluginId`, with titles using the normalized Plugin display name and the filtered count. Plugins with the same name but different ids are not merged.
- The global Needs Attention and flat Plugins groups are deleted. States such as authorization, connection failure, and disabled do not change resource ownership; rows needing attention are sorted before normal rows only within their own group.
- After a Plugin MCP name, User/Workspace, marketplace, or `Plugin` Badges are not repeated; the group title already expresses the source. MCP-specific status, authorization buttons, tool counts, and diagnostic information are retained.
- A plugin-contributed MCP row starts with the owning plugin's store icon, associated with the listing through pluginId and reusing `PluginStoreAvatar`; when there is no icon or loading fails, that component's unified fallback is used. Direct MCPs use the Cable icon.
- Plugin's Plugins and MCPs group titles uniformly use `h-7 items-center`, keeping the Installed, Built-in, Needs Attention, and Plugins title heights consistent.
- Plugin MCPs does not show the "Manage MCP server configurations used by PixCode Agent." page description; the Import and New actions sit to the right of the Installed group title, both referencing Plugins' New button with default size and `rounded-lg`. The ordinary MCP settings page still keeps its description and original top Import/Create action area, and remote sync actions do not move with it.
- When the current Scope genuinely has no direct installed items, Plugins Installed shows a Browse plugins guide and MCPs Installed shows New MCP server and Import guides; when Built-in or plugin-contributed resources exist, the Installed empty guide is still kept. When a search term exists, each Tab shows only groups with matches: when direct Installed is 0 it is hidden together with its title, count, and New/Import actions; Built-in, Needs Attention, and each plugin-source group follow the same rule. When no group has results, only a unified transparent dashed "no matching results" feedback is shown, avoiding mistaking an empty search result for not installed.
- The "not yet installed" guide container shared by Plugins, MCPs, and Skills, and Plugin's no-match/unavailable empty states, all use a transparent background and `border-border` dashed border, not to be confused with a normal `bg-surface` list; action buttons inside the container uniformly use `size="lg"`. The Plugin loading state reuses the same container hierarchy and whitespace.
- Plugin Skills keeps the source structure of "direct skills in the current Scope + one group per plugin". The direct-skill group is uniformly named `Installed`, with Scope expressed only by the top selector; User, Workspace, or Plugin labels are no longer repeated after skill names. Group titles, list containers, explicit separators, icon backgrounds, and row hover align with MCPs, and the title's right side places only Import and New, with no manual refresh; after data changes such as import, creation, sync, or enable/disable, the list refreshes automatically. Skills provides no enabled-state filter menu, and the list always includes both enabled and disabled skills in the current Scope. When the current Scope has no direct skills, a create-or-import guide is shown while plugin skills continue to display grouped by plugin; an empty result caused by search does not show the installation guide.
- Plugin Skills' direct skills use the WandSparkles default icon; plugin skills show the plugin icon through the corresponding plugin's marketplace listing, falling back to the default icon when no matching plugin is found.
- Plugin Skills' plugin group titles reuse `formatCanonicalPluginName` for name conversion, staying consistent with the plugin display names in Plugins and MCPs; among them the `mcp`, `aws`, and `pixcode` tokens are fixed to display as `MCP`, `AWS`, and `PixCode`, while internal group keys still use the original normalized name.
- MCP authorization actions uniformly use the link-variant button `<ExternalLink size-4> Authenticate`, explicitly using `text-sky-500 dark:text-sky-400` and the corresponding hover colors; they must not use `text-brand`, which would turn black/white in the PixCode theme. Direct MCPs and plugin MCPs stay consistent.
- A direct MCP's default icon is always Cable, and a plugin MCP uses the corresponding plugin icon. Both kinds of MCP status dots are uniformly overlaid at the icon container's bottom-right corner and no longer occupy name-row space; the parent container is fixed at `size-4 bg-background` with centered content, and the static dot uses `size-2.5`, ensuring the outer size does not jump when switching to the connecting spinner state. Status colors and reason Tooltips are unchanged.
- Entering an MCP create or edit subpage hides Plugin's Scope, Tabs, and Search toolbar and removes the list state's top spacing; saving, deleting, or cancelling back to the list restores the toolbar.
- The MCP create/edit form reuses the top's full Scope menu (User and all Workspaces in the current window) instead of a simplified Select with only User/Workspace. The create form snapshots the parent's current Scope when opened; the edit form shows the resource's actual ownership and locks it, avoiding an implicit configuration migration from a single edit. Switching Scope inside the create form changes only this save's target and does not modify the parent Scope; after the form closes the parent still shows the selection from before the form opened.
- The MCP form's Form/JSON mode switch reuses the segmented settings Tabs from automation detail Settings/History: a `bg-surface` rounded shell and `bg-background` rounded active item; both places are maintained by the same generic component and visual classes are not duplicated.
- Before a new MCP is saved, the concrete workspace target must first be resolved by the form Scope, and loading of the MCP configuration for the corresponding `workspacePath + workspaceIdentity` must complete; User uses the currently available host's user directory, and Workspace writes to the selected Workspace's `.pixcode/config.json`. During a target switch, the previous workspace's path or remote directory service must not be used.
- Workspace does not mix in User resources; User does not mix in any Workspace resources; different Workspaces also do not share resource projections.
- The Workspace list comes from the workspace tabs already open in the current window, keeping tab order and deduplicating by workspace identity.
- Workspace displays the tab label; the identity key must use `workspaceIdentity?.trim() || workspacePath`.
- User in the Scope menu uses the `Monitor` icon, expressing local user-level configuration; when a username exists, the `User` label is shown only after the username in the dropdown menu. After User is selected, the top trigger shows only Monitor and the username without repeating the label. When there is no username, only the localized User text is shown. Workspace continues using the Folder icon and does not show a User label.
- Service calls continue passing the actual `workspacePath`; a remote workspace also passes `workspaceIdentity`, `remoteSessionId`, and `remoteTarget`.
- After the currently selected workspace is closed, fall back to User; when the host User depends on is unavailable, show an unavailable empty state and do not start a new runtime.

## Plugins Tab

- The title is `Installed N`, showing only plugins installed in the current Scope.
- Rows show the icon, plugin name, and source.
- `New` enters the plugin-store entry; the manage button in the plugin store's Installed area also returns to this Tab.
- Clicking an ordinary row enters the reused full plugin detail; list rows directly provide enable/disable, update, and uninstall capabilities without creating a second installation state.

## MCPs Tab

- Items needing authentication, with missing configuration, or with connection abnormalities stay within their direct or Plugin group and are shown first within the group.
- Plugin-contributed MCPs express their source through the specific Plugin group; authenticatable items provide the `Authenticate` primary action.
- Provide the fixed `New MCP Server / Add a Custom MCP Server` entry to create an MCP in the current Scope.
- Direct MCPs sit in Installed and Plugin MCPs are grouped by specific Plugin display name; the three pages reuse the same group-title, list-container, spacing, and explicit separator components.

## Skills Tab

- Filter strictly by Scope first, then group by source. Skills owned by the current Scope itself sit in the `User` or workspace group; plugin-contributed Skills are grouped by specific plugin display name.
- Group titles show counts; each row shows the icon, name, description, and more actions.
- `New` acts only on the current writable Scope and does not write files into plugin-contributed groups.

## State and timing

```text
scope/tab change
      │
      ▼
resolve workspace target ──failure──> unavailable empty state
      │
      ▼
request with path + identity
      │
      ├─ target key unchanged ──> commit result
      └─ target key changed   ──> discard stale result

parent scope ── open new ──> form scope snapshot
server owner ── open edit ─> locked form scope
form scope change ────────> resolve form-only target
save ────────────────────> await target config -> persist
cancel/save ─────────────> restore unchanged parent scope
```

Desktop keeps the `desktop-continuous` pipeline; mobile remote control keeps the `web-remote-replayable` pipeline. Plugin only consumes existing shared-host services, creates no new local/remote host, and does not change snapshot, queue, owner, or reconnect-recovery semantics.

## Responsiveness and accessibility

- On desktop the top row shows Scope and Tabs together; on narrow screens wrapping is allowed and Tabs can scroll horizontally.
- The Scope menu is constrained to the visible width on narrow screens, and long workspace names are truncated while keeping the full accessible name.
- All triggers support keyboard operation and visible focus; icon buttons must provide a localized accessible label.
- Use semantic colors, `text-ui-*` font sizes, and existing base components such as Button, Tabs, and DropdownMenu, compatible with light, dark, and PixCode themes.

## Acceptance

1. The settings page shows only one "Plugin" capability-management entry and does not show a Plugin or old plugin-store entry.
2. Plugin settings content shows User + Plugins by default; "Plugin" in the Workspace Sidebar opens the independent plugin-store main page.
3. The Scope menu lists User and all open workspaces, isolated by workspace identity.
4. The three Tabs' selections persist after a Scope switch, and lists show only the target Scope's data; plugin-contributed MCP/Skills must be associated with a Plugin installation record in the current Scope.
5. The top search box uses the corresponding placeholder and filtering rules per Tab; the three Tabs' search terms are independent of each other, and after a Scope switch filtering continues against the current Scope.
6. Both desktop and mobile Web are operable; no runtime is added and the remote replayable boundary is not broken.
7. After the parent selects User or any Workspace and opens New, the form shows the same Scope; the new form can select from the full Scope list, switching does not change the parent selection, and saving writes to the target selected in the form. The edit form shows the MCP's actual ownership and cannot migrate it.

## Independent settings-page convergence

- The settings sidebar registers seven formal sections under Agent capabilities: `memory`, `subagents`, `plugin`, `mcp`, `skill`, `commands`, and `hooks`, as registered in `settingsPageConfig.ts`; among them `plugin`, `mcp`, and `skill` share the same capability-management shell. The Plugin page keeps its Plugins, MCPs, and Skills Tabs; the independent MCP and Skill sections go directly to the same MCP/Skill lists and do not duplicate list, Scope, search, or CRUD implementations.
- Entries reusing the same shell share the Scope state model: User/Workspace filtering, plugin-contributed resource ownership, and remote workspace identity passing must stay consistent. The independent MCP/Skill pages hide the switchable capability Tabs but keep a vertical separator to the right of Scope and read-only `MCPs N` / `Skills N` count text, with search and the corresponding list continuing on the right; counts update with the current Scope and search results.
- The old `customize` is no longer retained; encountering that value cleans it up as an illegal settings section and falls back; historical `plugins` migrates to `plugin`, historical `skills` migrates to `skill`, and `mcp` serves directly as a formal entry.
- `McpSettingsSection` and `SkillsSection` keep only the Plugin-embedded mode; the independent-page-specific title description, internal search, old grouped list, Scope labels, and header action layout are deleted.
- MCP/Skills loading, editing, importing, creating, enabling/disabling, deleting, authentication, diagnostics, and remote sync capabilities are unchanged; they still execute through the actual `workspacePath` and are isolated through `workspaceIdentity?.trim() || workspacePath`.
- This convergence changes only the settings navigation and presentation component contracts; it does not modify MCP/Skills services, protocols, or persistence formats, and does not change the desktop continuous or mobile replayable pipelines.
- The manage button in the plugin store's Installed area goes directly to the Plugins Tab of "Plugin" in settings; the plugin store no longer maintains an independent "manage installed" second-level page, avoiding two coexisting installed lists, filters, and detail entries.

# Commands capability integration

- Plugin management exposes three capability tabs: Plugins, MCPs, and Skills. Commands is not a Plugin-page tab.
- Commands remains an independent Settings entry and continues to reuse the shared scoped capability shell. Plugin-provided commands remain visible there in plugin groups.
- The parent User/Workspace scope controls both visible commands and the default destination for newly created commands. User scope includes direct user commands and commands from user-scoped plugins; Workspace scope includes direct project commands and commands from workspace-scoped plugins.
- New/Edit Command reuses the same `PluginScopeMenu` as the parent capability header. New inherits the parent scope and may select another available scope; Edit shows the command's persisted scope and disables scope migration. The form menu aligns to the end.
- Commands use the same header, search, loading, empty-search, empty-install, grouped-list, background, separator, icon, and action sizing conventions as Skills.
- Direct commands appear under Installed. Plugin commands are grouped by their canonical plugin display name and use the corresponding plugin icon when available.

## 2026-09-16 Plugin localization and add entries

The Plugins management list and enable/disable feedback associate store listings by full pluginId, and names and descriptions use the same localized resolution as the store; missing translations fall back to the original text. Same-named plugins from different marketplaces do not share metadata. Plugins search matches current-language names/descriptions as well as original names, IDs, and marketplaces, case-insensitively; it shares with the store the full-pinyin and initials matching for Chinese names (for example feishu, fs), which is also supported in the English UI; see the [search conventions](plugin-creator.md#plugin-search).

The User view's former New button becomes an "Add" menu offering "Create plugin" and "Add plugin marketplace"; creating only pre-fills a reference to the official plugin-creator Skill, and adding a marketplace goes through the store's unified dialog. The Workspace configuration view keeps having no marketplace entry. For the contract and acceptance, see [Plugin creation entry](plugin-creator.md).
