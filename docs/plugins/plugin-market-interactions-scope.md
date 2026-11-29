# Plugin Market Interactions Adjustment: Implementation Scope

## 2026-10-22 List Styling & Toggle Entry

Uninstalled marketplace entries show an install button; installed entries keep an enable/disable switch at the end of the row. Hovering or keyboard focus shows a more-actions menu to the left of the switch; the menu contains only Uninstall, and touch devices always show the menu. Enable/disable reuses the existing configuration write and refresh flow, and uninstall still requires confirmation. The detail page keeps Enable/Disable and Uninstall in its more-actions menu and adds no separate switch.

The management list reuses the marketplace card, keeping the 40px icon, two-line title and description, and the same row height, in a single column, retaining the "Installed" and "Built-in" groups. Per-row configuration-source labels such as User default are removed; configuration scope selection and inheritance behavior are unchanged. The "Plugin Management" button at the top right of the marketplace uses normal font weight as a primary button; to the left of the management title is a return to the marketplace, and the add entry on the left is "Browse Plugin Marketplace", replacing the former top-right "Browse All Plugins".

This round does not change marketplace source refresh performance, capability hot-loading for old sessions, or plugin icons.

## Baseline & Prototype

- Implementation baseline: staging `6295a71ff38a242af5704061fea6b3947ce7241b`.
- Interaction reference: `feat/side-pane-plugins-and-file-manager`, commit `eb137c6fae42e727f139a7568a67df782446b345`.
- Product basis: "Plugin Marketplace & Side Pane Interaction Adjustments", revised 2026-10-09, sections 4–7.
- This document records the confirmed scope and implementation constraints; execution evidence is in the verification matrix.

## 2026-10-11 Scope Revision

For the 2026-10-16 extension, see [MCP UI Apps in Draft Sessions](./draft-mcp-ui-session-spec.md): after a local desktop draft finishes prewarming, plugins can be opened; the main navigation also provides "Open UI" and enters the existing root draft. A ready Provider is still required.

The user explicitly required that "plugin management must still support management by project". This requirement takes precedence over the PRD's description of removing the project-management dimension.

- Plugin management retains global / specific-project switching. Global installation and per-project management hold at the same time.
- Global settings provide the default enabled state and configuration; a project can override the enabled state and configuration, and can restore inheritance from the global settings.
- Pausing/enabling inside a project modifies only the current project, not global or other projects; the interface clearly shows the operation scope and configuration source.
- Uninstall remains deletion of the global installation; confirmation explains the impact on other projects, and pausing in a project must not be expressed as uninstalling.
- Pause/enable on marketplace cards (list, detail, Side Pane) always modifies the User global default, and cards show the User-layer state; project overrides are viewed, modified, and restored to inheritance only in "Plugin Management". Marketplace "Open" is handled by User state: when User is not enabled, the button is "Enable", which writes User enablement first and then opens (the same layer as the switch; User is written even when the project override is enabled); when User is already enabled, it opens directly without writing configuration. If the current project's override is disabled and there is no interface to open, it prompts that the plugin is disabled in the current project and provides an entry into plugin management (the current project view), without rewriting the project override. The effective state is queried only after opening fails, to choose the prompt wording; no configuration is written after the query, avoiding a late result overwriting the user's subsequent enable/disable operations. Reason: a conversation with "no project specified" uses a new draft directory each time, so writing a project override would affect only the current draft and a new conversation would still inherit global (revised 2026-11-13).
- Plugin management is embedded inside the marketplace and reuses the existing plugin list and configuration capabilities; the marketplace does not expand separate MCP / Skill settings tabs. The first visit defaults to global, and round trips preserve the selected project and browsing conditions.

Decision order for marketplace "Open" (configuration writes happen only before the panel query and are managed by the plugin enable/disable state, with the button busy during this period):

```mermaid
flowchart LR
  A["Click Enable / Open"] --> B{"User enabled?"}
  B -- No --> C["Write User enablement"] --> D["Query current project panel"]
  B -- Yes --> D
  D -- Panel exists --> E["Open panel"]
  D -- No panel --> F{"Check effective state: project override disabled?"}
  F -- Yes --> G["Prompt disabled in current project + Plugin Management entry (project view)"]
  F -- No --> H["Prompt no available plugin interface"]
```

## Community Plugins: Intake, Publishing & Display

The community segment uses real catalog data; the empty state shows only when there are no community entries. Classification is completed at plugin intake and runs through catalog publishing, CLI queries, and client display.

### Classification Semantics

- The official marketplace is a distribution channel and continues to use `pixcode-plugins-official`, which carries both official and community plugins.
- Official / community indicates plugin maintenance ownership. Plugins maintained by external teams, partners, and the community belong to community; officially maintained plugins that use third-party services remain official, and ownership must not be judged automatically from a service brand or author string.
- `category` continues to indicate purpose classification, such as development tools or productivity; UI capability is a separate dimension and does not occupy the purpose-classification or maintenance-ownership fields.
- The personal segment continues to indicate marketplaces and local sources added by the user. A personal source declaring itself official or community does not enter PixCode's public / community segments.

### Plugin Repository Changes

1. In `pixcode-plugins`, officially maintained plugins stay in `plugins/<name>`, and new external plugins are taken into `external_plugins/<name>`. Directory ownership is the sole source of truth for intake classification; no second hand-maintained classification list is kept.
2. External submissions adding a plugin must use the external directory; fixes to existing official plugins do not change plugin ownership. Update the contribution guide, submission templates, and the existing external-PR intake validation to check the directory, registration entry, and purpose category at intake.
3. The validator, packager, incremental publishing, and related tests cover both plugin root directories and continue to reject path traversal, symlinks, and unregistered directories. The existing review and publishing path is retained.
4. The publisher generates each entry's `publisherType: "official" | "community"` from directory ownership, then converts `source` to a CDN ZIP address. Clients consume the published field and do not depend on rewritten source directory paths.
5. Historical entries are checked item by item by maintenance source, and plugins confirmed as externally maintained move into the external directory. Plugin names, marketplace IDs, versions, and artifact paths are preserved; plugin versions are bumped under the existing rules only when content changes. Directory migration verifies that ZIP contents and sha256 are unchanged, avoiding breakage of existing installs, updates, and project configurations.

### Client Changes

- Thread the optional `publisherType` field through the existing Store Listing types, runtime schema, catalog parsing, and plugin queries, without changing the install semantics of `source`.
- Public = officially maintained plugins in the official marketplace; community = community-maintained plugins in the official marketplace; personal = sources added by the user.
- Category queries, featured selections, the UI plugin zone, and search first constrain to the current segment, avoiding duplicate display of the same entry across segments.
- The UI plugin zone groups by an entry's `ui` component type; recoverable entries for uninstalled built-in UI plugins (Word, PDF, PPT, spreadsheets) have no runtime information, and their component type is delivered with the built-in definitions through the official catalog and recoverable list, so they remain in the zone rather than falling into category groups.
- Old-catalog compatibility: when the official marketplace lacks the ownership field, the original public display is temporarily retained; built-in plugins explicitly belong to official. Newly published catalogs must generate complete fields, and historical entries enter the correct segment after the catalog refresh once checked.
- User install directories, plugin IDs, and global / project configurations are not migrated, and plugin ownership is not treated as an execution permission or trust level.

```mermaid
flowchart LR
  A[External plugin submission] --> B[Intake into external_plugins with purpose category]
  B --> C[Existing review & static validation]
  C --> D[Published catalog: publisherType is community]
  D --> E[CLI parsing & shared protocol]
  E --> F[Marketplace community segment & its search]
```

## Market Adjustments & Verification

| Adjustment          | Verification requirement                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sources & search    | Public by default; public, community, and personal are always switchable; search is constrained to the current source, retaining the existing Chinese pinyin matching capability.                                                                                                                                                                               |
| Community entry     | Real community plugins are shown by catalog maintenance ownership; with no entries it shows "No community plugins yet", and a load failure is not disguised as an empty state.                                                                                                                                                                                  |
| Plugin management   | A unified "Plugin Management" entry at the top; global / project management switching, project-level enable/disable, and configuration overrides are retained; returning to "Browse All Plugins" is possible.                                                                                                                                                   |
| Management actions  | The more-actions menu contains only Pause/Enable and Uninstall; existing upgrade capability remains a separate operation; uninstall confirmation and failure feedback are retained.                                                                                                                                                                             |
| Install             | Reuses existing user-level install, built-in recovery, and post-install skill refresh, without building a separate install state.                                                                                                                                                                                                                               |
| UI plugin cards     | The whole row enters the detail page; both the main navigation and the session right-side marketplace provide "Open", showing "Enable" when User is not enabled and enabling User before opening; when the current project override being disabled prevents opening, it prompts and guides to plugin management; uninstalled plugins can be installed directly. |
| App plugin grouping | Shares in-group expand/collapse with other categories, all expanded by default; more than 6 can collapse to the first 6 without entering a separate list. Search and clearing search preserve each source's manual selection.                                                                                                                                   |
| UI plugin details   | Reuses the ordinary detail layout, showing zoomable effect images, interface capabilities, and information.                                                                                                                                                                                                                                                     |
| Marketplace reuse   | The main area and Side Pane entries reuse the same component, switching among browse / detail / management inside the marketplace; entries can suppress the settings-page breadcrumb.                                                                                                                                                                           |

The file manager and general tab multi-open/sorting/recently-closed features are not part of this marketplace implementation scope.

## Verified Differences

1. The prototype's `useUiPluginInstall.ts` uses localStorage to simulate enabling, pausing, and removal; `DEMO_PLUGINS` and demo pages are not installable real plugin packages. That state must not be reported as a real install success.
2. The current `PluginStorePage.handleInstall` already installs with `user` scope. The management page's workspace/user also carries configuration-override and restore-inheritance semantics, so deleting install-scope grouping must not be equated with deleting project configuration capability.
3. The prototype marketplace also depends on the Side Pane's demo page callbacks. Porting it directly would bring in file navigation, demo resources, and tab rework together.
4. Existing plugin updates, orphan installs, built-in recovery, marketplace refresh errors, and uninstall confirmation must remain available.

## Confirmed UI Integration Boundaries

The repository already has real Plugin UI panels, `plugins/listUiSurfaces`, and the sandbox runtime path. This change reuses the existing capabilities and adds catalog UI-capability marking and marketplace open entries; when there are multiple surfaces, a selection is provided. The standalone recommendation list contains only verified real plugins, uses the empty state when there are no valid entries, and does not import prototype demo state.

The publisher generates the `ui` capability in catalog `componentTypes` from a manifest's valid `ui.surfaces`; the CLI projects catalog capabilities onto uninstalled entries, projects actual resolution results onto installed entries, and retains surface summaries in the plugin detail protocol. Disabling does not remove capability classification, and runtime entries still allow only surfaces enabled in the current project. Ownership, purpose, and UI capability are independent of one another.

Cards, detail pages, and management-page rows in the main navigation and session right-side marketplace all provide "Open / Enable". After the main navigation selects a surface, it enters the existing root draft; the right-side marketplace uses the owning pane's effective session. On local desktop, once the Provider is ready, UI can open before the first turn; ordinary resources and tools create no chat turn, and first-send promotion retains the same session and page. Mobile, Web, and remote can browse, install, and manage, and opening UI still prompts that it is not yet supported. Hot-loading old formal sessions is out of scope for this change.

Query views are isolated by host, workspace identity, and configuration scope, reusing the existing management store's read/write logic. After a successful change, affected views and the UI surface list are refreshed and late responses for old targets are discarded, avoiding state leakage across the main area, Side Pane, and project switching.

Global-settings projections and marketplace standalone projections share non-blocking change notifications; a secondary view's query failing or never returning does not affect the completion state of a successful write. Notifications record the host, workspace, and write scope at operation start: user-level changes refresh projects on the same host, project-level changes refresh only that project's effective configuration; remote sync does not require opening global settings first. In-flight queries for the same service, identity, and configuration scope share results; a query started before a change cannot satisfy a post-change refresh. Source user settings and that Source's project projections use a unified host judgement, and each view separately checks whether its target is still valid and retains its own operation errors. UI surface subscriptions reuse the same host and project scope and do not refresh unrelated workspaces; remote sync first completes the necessary capability refresh, then notifies derived views. Install and built-in recovery invalidate drafts and refresh skills only after success, and diagnostic failures must also be shown as errors. The main-navigation marketplace opens UI through the existing root draft, and the management page's "Browse All Plugins" still switches inside the marketplace.

```mermaid
flowchart LR
  W[CLI write succeeds] --> R[Current view refreshes]
  R --> N[Publish in-scope invalidation signal]
  N --> D[End operation & release busy state]
  N -.Background refresh.-> V[Related settings & UI surface projections]
  V --> E[Each handles its result or error]
  S[Remote sync succeeds] --> C[Refresh drafts & skills, commands, MCP]
  C --> N
```

Installed UI cards and management-page rows enter the detail page with the whole row and no longer provide a separate "Details" button; viewing details triggers neither enabling nor opening and is available on desktop, Web, and remote. The default recommendation list remains independent of the install manifest, and the empty state retains the "View all plugins" entry. The recommendation list shows installed plugins first (paused still counts as installed), preserving the configured recommendation order within groups; it re-sorts after install-state refresh and adds no recommendations beyond the install manifest. Entries in the official marketplace with `publisherType: community` show a localized "Community" label before the description, and personal sources' self-declarations do not receive that label; a missing ownership field follows the public classification.

## State Ownership

```mermaid
flowchart LR
  A[Marketplace or management entry] --> B[Existing plugin management commands]
  B --> C[User-level install & default configuration]
  B --> P[Current project enablement & configuration overrides]
  C --> D[Project effective configuration: override or inherit]
  P --> D
  D --> E[Capabilities available to current project sessions]
  E --> F[Existing Plugin UI session views]
```

Closing a view does not uninstall a plugin. Install state is not independently managed by components or localStorage. This marketplace layout does not change the message-delivery boundaries of desktop continuous or mobile replayable.

## Implementation Verification

- First update tests for source isolation, the community empty state, management round trips, and menu behavior, then change the implementation.
- The plugin repository covers external-directory intake, directory/entry consistency, required purpose categories, illegal-path rejection, published ownership-field retention, and artifact and install-identifier stability after historical directory migration.
- The client covers mutual exclusivity of the official / community / personal segments, different maintenance ownership under the same purpose category, personal-marketplace self-declarations not crossing boundaries, old-catalog compatibility, and reclassification after catalog refresh.
- Maintain the existing plugin lifecycle E2E: install, management, pause/enable, update, uninstall, and failure scenarios.
- Verify that project A's pausing and configuration do not affect project B or global defaults; after restoring inheritance, the global configuration is used; project switching does not leak state; global uninstall clearly prompts its impact scope.
- Verify desktop and mobile widths, PixCode Light/Dark, and Chinese and English; retain keyboard focus and accessible names.
- Run architecture checks, typecheck, lint, related unit tests, and interaction E2E. Record unexecuted items truthfully.

## Implementation Order & Current Status

First deliver the client's compatible reading of the optional ownership field, then deliver the plugin repository's intake classification, historical migration, and publishing fields, with tests and commits left separately on each side. The plugin repository uses a separate isolated worktree, preserving the original checkout's existing changes. Update the client's domain glossary and the plugin repository's contribution / distribution documentation in sync.

Intake classification, publishing metadata, the client's three segments and UI-capability recognition, in-marketplace management, and the Side Pane entry are implemented. Both the client and the plugin repository use independent worktrees, and baselines passed freshness checks. Real desktop install, the UI sandbox, project isolation, restore-inheritance, and uninstall passed Electron E2E; the browser matrix covers wide and narrow viewports, Chinese and English, and light and dark themes. Historical external-directory migration preserved install IDs and 27 ZIP artifacts unchanged. The catalog is not yet published and the default UI recommendation list is empty; real mobile remote control and Windows/Linux Electron are not yet verified. The full execution record is in the [Verification Matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md).

## Impact Review

This round is a presentation, option-source, validation, commit-effect, and catalog-publishing persistence change. It does not change conversation recovery, queues, or message delivery. The worktree has no code-graph index, so the review was done against actual imports, callers, and protocol fields; no Codegraph deep scan is claimed.

| Entry                                             | Shared implementation & display state                                                                                     | Authority & commit path                                                  | Isolation that must hold                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace main marketplace, Side Pane marketplace | PluginStorePage / ListView / Card; each view's queries, search, and source are independent                                | IPluginManagementService → CLI install directory and configuration files | Workspace identity and host; enable/disable reads and writes only User configuration, refreshing projections after a successful write |
| In-marketplace management, settings management    | PluginsSection; global on first visit, with project selection and configuration restoration reusing existing capabilities | setPluginEnabled / configurePlugin / resetPluginConfig                   | Project overrides do not modify global; uninstall is explicitly a user-level global action                                            |
| UI cards, details, recommendation entries         | Effective manifest capabilities; the recommendation list is independent; opening reuses the plugin sandbox                | listUiSurfaces → the original session's UI runtime                       | Only local desktop opens; late responses from old sessions / uninstalled views do not open new targets                                |
| External intake, published catalog                | External directory and required purpose category; publishing generates ownership and capabilities                         | Plugin repository validate / sync_external_prs / build_dist              | Source ownership is separate from purpose and UI capability; migration does not change install IDs or ZIP contents                    |

Adjacent capabilities that must be checked are post-install skill refresh, ordinary plugin trial use, built-in recovery, orphan-plugin update gating, deep-link navigation, and tab titles / search. Session frozen capability, desktop continuous, mobile replayable, and the original sandbox permissions are retained as invariants. Personal sources cannot enter the public or community segments through self-reported ownership.

Static-graph drift: existing category-sorting nodes still have old mode names and installed-entry descriptions; this round registers the marketplace and UI-capability relationships, and old mode naming is out of scope for this round. Existing interface state is projected from CLI configuration and the catalog, and components do not store install state separately.

Case handover: source and interaction unit tests, Side Pane browser regressions, PLM-LC-001/002, and the new PLM-UI-001; the latter covers real install, MCP resources and the sandbox, project isolation, restore-inheritance, and uninstall. Full execution results follow the verification matrix, and pending cases are not promoted automatically.

Two upstream CLI legacy large files already exceeded 800 lines; this round only adds catalog fields and capability projection, so per CLI rules the exact paths are registered as line-count warnings while other checks remain strict.

## Side Pane Server-Driven Recommendations

Default UI recommendations are delivered by `data.configs.uiPluginRecommendations` from `GET /api/v1/client/configs`, replacing the client's static list. The `configs` in Nacos `client_config.yaml` gain the following entry:

```yaml
- key: uiPluginRecommendations
  value:
    - pluginId: example@pixcode-plugins-official
      surfaceId: panel
```

The list controls exposure only; it does not automatically install or enable plugins and provides no resource addresses. The Side Pane launch page and plus menu associate with the marketplace catalog by full `pluginId`, with recommendation identity being `pluginId` and `surfaceId`, displayed in configuration order and deduplicated. Uninstalled and disabled entries are still shown; unknown plugins or different sources are not shown. Button behavior is in the next section. While the configuration and the full marketplace catalog load, a skeleton placeholder is shown and "none yet" is not shown early. After both complete, a missing, empty, or malformed list shows the empty state; a request failure ends loading without using hardcoded recommendations. A local draft that has finished prewarming provides the entry; Web, mobile, and remote retain the original open-capability notice.

```mermaid
flowchart LR
  N[Nacos configuration] --> A[client/configs]
  A --> C[Host ClientConfigService cache & request coalescing]
  C --> H[Recommendation hook display projection]
  W[Full marketplace catalog] --> I[Associate display info by full plugin ID]
  H --> I
  I --> S[Side Pane launch page & plus menu]
```

The cache's sole owner is the existing `ClientConfigService`, following its server-delivered refresh interval (one hour by default), with no added polling or standalone cache. It is read when the entry mounts; after a service switch or unmount, old request results are discarded. Configuration changes display after the next effective read, and a restart can clear the process cache. Recommendation reads do not change the ownership of sessions, queues, or the UI runtime.

Verification: configuration parsing isolates bad fields; duplicate and unknown entries are not exposed; late requests do not display across services; after the browser really requests the configuration, the launch page and menu agree, and mouse and keyboard opening preserve the original session parameters; missing, empty-list, and request-failure cases hide recommendations. Wide and narrow viewports, both themes, and Chinese and English are covered.

### Install & Enable in the Recommendation Area

Recommendation exposure now matches the server list against the full marketplace catalog and no longer intersects with the available-panel list. Uninstalled and not-yet-enabled official plugins are also shown; names and descriptions come from the marketplace catalog, with installed panel titles taking precedence. The list displays in configuration order, deduplicated by full plugin ID and panel ID; entries absent from the catalog are not shown.

- Not installed: shows "Install" and reuses user-level install; recoverable built-in plugins reuse the recovery operation.
- Installed but not enabled in the current project: shows "Enable" and writes the current workspace override.
- Installed and enabled: shows "Open"; on click it re-queries the real panel and must not construct a resource address from the configuration.
- Successful install or enable only refreshes state and does not open automatically; the user clicks again to open. Failures preserve the original state with a prompt and allow retry.
- The recommendation area and the marketplace share per-plugin operation state: while A is installing or recovering, B can still submit an install and enabled C can still be clicked to open; only duplicate operations on the same plugin are prohibited, and multiple surfaces of the same plugin share progress.
- Busy state reads the existing plugin management store; no global operation lock is built in the recommendation hook. Queued installs retain the marketplace's "Installing" display; installs of different plugins still execute serially in submission order, and cancel-install is not provided in this phase.
- During install, any plugin detail can be opened (including the plugin being installed); the component area reads `plugins/describe` without waiting for install completion.
- During install, a new right-side tab loads the recommendation area from `plugins/list` and `plugins/overview` without waiting for install completion and without staying on a skeleton screen.
- Card "Update" and detail "Restore user defaults" likewise judge busy state per plugin, disabling only the plugin whose own operation is in progress; a plugin saving configuration is also treated as busy.
- After switching workspaces, services, or sessions, an old operation cannot trigger actions or error prompts on the new target, nor clear the new target's busy state.
- Displayed after the local draft finishes prewarming. Mobile/Web/remote can install or enable, while opening still follows the original platform capability limits.

```mermaid
stateDiagram-v2
  NotInstalled --> Installing: Click install
  Installing --> NotInstalled: Failure
  Installing --> Installed: Success & refresh
  Installed --> Enabling: Click enable when not enabled
  Enabling --> Installed: Failure
  Enabling --> Openable: Success & refresh
  Installed --> Openable: Already enabled
  Openable --> Panel: Click open again & query real panel
```

Added verification: uninstalled/disabled entries are still exposed; install user and enable workspace parameters; success does not auto-open; failures can be retried; rapid repeated clicks write only once; after a target switch, old results do not open or prompt.
