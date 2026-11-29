# Workspace-level Plugin Architecture

> Status: Accepted architecture; V1 implementation and local pending E2E evidence recorded; mobile remains focused integration only and formal admission is pending
> Date: 2026-08-19
> Decision: Adopt the two-level User/Workspace configuration form; do not implement a Local scope, and adopt PixCode's confirmed open Plugin security policy
> Target: Desktop local, SSH/WSL/Docker workspace Agent Host, mobile `/remote` shared-host attachment

## 1. Final decision

Workspace-level Plugin supports project enable/disable and project options explicitly saved by the user. Repository files decide only enable/disable; runtime options are decided by user configuration and Host-private project configuration. Only two scope levels are supported:

```text
User       ~/.pixcode/cli/config.json + user entries in plugin-secrets.json
Workspace  <workspace>/.pixcode/config.json (enable/disable) + workspaces entries in plugin-secrets.json (options)
```

The following are not implemented:

- `<workspace>/.pixcode/config.local.json`;
- a Host-external `plugins/assignments/workspaces/<hash>.json`;
- Workspace-independent package/cache/data;
- automatically installing Plugins when a project is opened;
- hot-swapping Hook, plugin Agent, and plugin reference catalogs in a resident App (MCP and Skill already follow configuration);
- a separate approval for Plugin MCP;
- a Workspace trust gate for installed (User/Marketplace) Plugins. Project `plugins.dirs` directory plugins instead have per-plugin manual trust; see [Manual Trust for Project Directory Plugins](./workspace-plugin-dir-trust.md).

Workspace enable/disable configuration can be tracked by Git. Repository `plugins.options` are always ignored, preventing control of interpreters, commands, or network addresses through installed plugins. All workspace options are written to the existing private storage only after the user explicitly saves them; old repository values are not migrated automatically. UI, logs, diagnostics, provider capture, and mobile replayable artifacts must still be redacted.

Plugin Marketplace is not part of configuration scope: the marketplace is responsible only for the target Host's User package lifecycle; it shows no User/Workspace selector and does not directly edit Plugin enabled/options. Install, update, uninstall, and Marketplace cache all belong to the Host User inventory; new installs are enabled by default in User config. User and Workspace enabled/options are edited uniformly in the "Installed" configuration view under Settings > Plugins.

## 2. Scope and precedence

### 2.1 Enabled state

```text
workspace.plugins.enabledPlugins[pluginId]
        ?? user.plugins.enabledPlugins[pluginId]
        ?? plugin manifest defaultEnabled
```

A missing key means inherit; an explicit `false` is a valid override, and an implementation that treats "missing equals false" must not be used in its place.

### 2.2 Options

Options are deep-merged by Plugin ID and option key:

```ts
effectiveOptions[pluginId] = {
  ...user.plugins.options[pluginId],
  ...privateWorkspaceOptions[pluginId],
};
```

Repository configuration example (options are saved to the private file through the settings page or CLI):

```json
{
  "plugins": {
    "enabledPlugins": {
      "formatter@team-market": true
    }
  }
}
```

Private Workspace configuration overrides only fields the user saved; all other fields continue to inherit User configuration. For storage and clearing rules, see the [Plugin Compatibility Spec](../../apps/pixcode-cli/docs/design/v2/plugin-compat.md#claude-plugin-compatibility).

## 3. Persistence ownership

### 3.1 Workspace config

Authoritative file:

```text
<workspace>/.pixcode/config.json
```

Supported Plugin configuration includes:

- `plugins.enabledPlugins`: which Plugins the project enables/disables;
- `plugins.options`: ignored in repository files; ordinary options, credentials, and secrets are all saved by the user's private file keyed by workspace root;
- `plugins.dirs`: this field in project configuration produces only pending-trust candidates (relative paths resolve against the project directory containing the configuration file) and does not enter executable configuration. After the user trusts them one by one in the settings page's "Project" view, the plugins load in new sessions; see [Manual Trust for Project Directory Plugins](./workspace-plugin-dir-trust.md) for the rules.

The project directory itself does not constitute user authorization. Directory plugins declared by a repository are pending trust by default and cannot bypass user confirmation to register Hook, MCP, and other capabilities directly. Startup does not rewrite existing project files; trust records are written only to local user-domain storage, and project options are explicitly saved by the user to the private file.

Workspace configuration does not store package bytes, install completion state, Marketplace cache, Plugin data, or Host user-level install records. Empty input for a sensitive option means keep the current value; when the user explicitly clears, only the specified option key in the current scope is deleted, without resetting that Plugin's enablement or other options.

### 3.2 User/Host state

```text
~/.pixcode/cli/config.json
  plugins.enabledPlugins
  plugins.options
  plugins.suppressedBuiltins
  user-level plugins.dirs

~/.pixcode/cli/plugin-secrets.json
  user (sensitive options)
  workspaces[workspace root] (all project options)

~/.pixcode/cli/plugins/
  known_marketplaces.json
  installed_plugins.json
  marketplaces/
  cache/{marketplace}/{plugin}/{version}/
  data/{pluginId}/
```

Plugin packages, install, update, uninstall, cache, and data remain User/Host state on the target Agent Host. When Workspace configuration references a missing package, only the declaration is kept and `missing` is shown; nothing is downloaded or installed automatically.

## 4. Runtime loading

The settings page does not load Plugins directly. The Agent reads and resolves them when creating the App/Session corresponding to a Workspace:

```text
Open Workspace / create new Session
          |
          v
Determine workspacePath, workspaceIdentity, remoteTarget
          |
          v
Read User config
          |
          v
Read <workspace>/.pixcode/config.json
          |
          v
Strip repository options; read Host-private workspace options
          |
          v
Merge effective enabled/options by Plugin ID/key
          |
          v
Discover installed/builtin/User-directory Plugin packages on the target Host
          |
          +-------------------+
          |                   |
       package exists      package missing
          |                   |
          v                   v
Validate manifest/schema   overview=missing
          |
          v
Register Hook/Skill/Command/Agent/MCP directly
          |
          v
Create the current Session runtime
```

A Plugin's Hook, Skill, Command, Agent, and MCP use the same effective Plugin registry. The runtime does not need to know whether configuration came from User or Workspace; scope affects only configuration reading, write-back, and source display.

### 4.1 Session activation boundary

```text
Save configuration
   |
   +-- configuration file updates immediately
   +-- Settings overview refreshes immediately
   +-- current resident App: MCP and Skill follow the new configuration on the next ordinary model request
   |                      Command re-resolves on every call
   |                      Hook, plugin Agent, and plugin reference catalogs keep the catalog from creation time
   +-- new Sessions use the latest effective config
   +-- cold resume uses the latest effective config
```

V1 does not force-restart running tasks when Settings are saved. For MCP's follow rules, see [MCP Dynamic Catalog](../mcp-async-tool-catalog-cache.md#configuration); for Skill, see [Skill Live Catalog](../skills-live-catalog.md); other components are not hot-swapped.

### 4.2 Plugin MCP

Plugin MCP enters the runtime directly after Plugin registry registration:

- no Workspace trust is required;
- no Plugin MCP approval is required;
- manifest, configuration, path, and protocol schema validation still apply;
- `${user_config.KEY}` may expand in sensitive sinks such as env/header/clientSecret;
- sensitive values must not expand into non-sensitive fields such as command, args, or URL;
- runtime errors return only redacted diagnostic information.

This is an exception for the Plugin domain only; it does not change the existing security contracts for non-Plugin configuration such as top-level project MCP, Hook, and Agent.

## 5. Settings control plane

The settings page reuses the scope interaction of Skill/Command/Hook:

```text
Settings > Plugins

Scope: [User | Workspace]
Workspace: [local workspace / remote workspace]
```

After Workspace is selected, all reads and write-backs bind to the selected Workspace target.

Plugin Marketplace is a separate main view, and its browse page provides no scope selector; in-page "Plugin Management" retains the User / Workspace configuration scope.

```text
Settings / Sidebar
        | open marketplace
        v
Plugin Marketplace
  | install/update/uninstall package in Host User inventory
  | new install defaults User enabled=true
  | manage -> [User | Workspace] -> browse all
        | primary navigation back
        v
Chat
```

Primary navigation returns to chat; in-marketplace management and details return to marketplace browsing. Marketplace sources come only from User/Host configuration; Workspace does not support Marketplace declaration, addition, or refresh. Package installs write to Host User, while project enable/disable and configuration are still decided by the scope explicitly selected on the management page. For the full interaction, see [Market Interactions Scope](plugin-market-interactions-scope.md).

Plugin details distinguish three kinds of state:

```text
Package: Installed v1.2.0 / Missing
Enabled: On / Off / Inherited
Source: User / Workspace
```

### 5.1 Enable/disable

```text
User scope:
  patch ~/.pixcode/cli/config.json#plugins.enabledPlugins[id]

Workspace scope:
  patch <workspace>/.pixcode/config.json#plugins.enabledPlugins[id]
```

The Workspace page provides "Restore User configuration", which deletes the key in Workspace rather than writing a third sentinel.

### 5.1.1 Scope list semantics

The settings page's User / Workspace lists are configuration views, not mutually exclusive resource ownership:

```text
Host available Plugin set
  = Host installed inventory
  + builtin Plugins
  + scope-specific Plugin roots/declarations

User view
  = User + manifest default projection

Workspace view
  = User + Workspace merged effective projection
```

The same Host-installed Plugin can appear on both the User and Workspace pages. The User page edits User enabled/options; the Workspace page shows that Workspace's effective state and source:

- Workspace has an explicit key: source is Workspace;
- Workspace has no key and User has an explicit key: source is User inheritance;
- neither layer has a key: source is manifest default.

A Workspace toggle writes an explicit `true`/`false` in the current Workspace; "Restore inheritance" deletes only the Workspace override. Workspace options show effective values and sources, but write-back modifies only Workspace. The User page must read the User/default projection without project overrides and must not treat a Workspace override as a User value.

MCP, Skill, Command, and Hook contributed by a Plugin are shown by the selected target's actual effective enablement: capabilities that take effect through User inheritance must appear in the Workspace view, and a disabled Plugin's capabilities must not appear merely because its package exists.

`installed_plugins.json` is always the Host User inventory. Its legacy `scope` has no `workspacePath` / `workspaceIdentity` and takes no part in Workspace isolation or configuration-source judgement.

### 5.2 Options

The options form writes to the currently selected scope. All Workspace options and User sensitive values are written to the Host user's private file; User ordinary values still go to user configuration. `sensitive: true` uses masked input, and saving adds no extra trust or approval.

### 5.3 Package actions

Install, update, uninstall, and configuration writes remain independent:

```text
Workspace enable succeeds + package missing
  -> the project keeps the enabled declaration, state is missing

Marketplace install succeeds
  -> package writes to Host User inventory
  -> User enabledPlugins defaults to true
  -> Workspace config is not modified by Marketplace
```

No cross-file pseudo-atomic transaction is made, and a failure on one side does not roll back a legitimate user operation that already succeeded on the other.

## 6. Remote and mobile boundaries

```text
Renderer
   |
   v
one window-scoped Local Host
   |
   +--> local workspace service
   |
   +--> RemoteConnectionRegistry
          |
          +--> SSH / WSL / Docker / Server Agent Host
```

File reads and writes use execution semantics:

```text
<target workspacePath>/.pixcode/config.json
```

Cache, Session, asynchronous requests, and state isolation use:

```ts
workspaceKey = workspaceIdentity?.trim() || workspacePath;
```

A Remote workspace must carry `workspaceIdentity` and `remoteSessionId`. The wrong Plugin state must not be reused merely because two targets share a `workspacePath`.

Mobile `/remote` only attaches to the existing shared Host; it creates no independent Plugin runtime, configuration copy, or install state. Desktop keeps `desktop-continuous` and mobile keeps `web-remote-replayable`; Plugin configuration cannot change either delivery semantic.

## 7. Service and protocol contract

The UI does not write files directly; it keeps:

```text
UI -> PluginManagementStore -> IPluginManagementService
   -> PixCode Protocol -> Agent config loader/runtime
```

Interfaces explicitly carry scope and Workspace context:

```ts
type PluginScope = "user" | "workspace";

configurePlugin({
  pluginId,
  options,
  scope,
  workspacePath,
  workspaceIdentity,
});
```

`setPluginEnabled`, Marketplace mutations, and overview/list must obey the same target resolution. The overview needs to return final values and sources:

```ts
{
  effectiveEnabled: true,
  enabledSource: "workspace",
  effectiveOptions: { GITHUB_HOST: "github.example.com" },
  optionSources: { GITHUB_HOST: "workspace" },
  package: { installed: true, version: "1.2.0" },
}
```

Settings overview/list requests gain an optional `configScope`:

```ts
type PluginConfigScopeView = "user" | "workspace";
```

- `user`: ignore project Plugin config and return the User + manifest default projection;
- `workspace`: return the User + Workspace merged effective projection;
- omitted: keep the existing effective behavior, compatible with old callers.

When a Plugin declared in configuration has no discoverable package on the target Host, `plugins/list` still returns that configuration row, marked with the optional `packageStatus: "missing"`; omission means the package is available. Missing rows do not enter the installed inventory and do not project MCP/Skill/Command or other capabilities, but they still allow writing an enabled override, restoring inheritance, and jumping to the Marketplace for an explicit install.

UI asynchronous results and caches must bind simultaneously to `(workspaceIdentity?.trim() || workspacePath, configScope)`.

## 8. E2E contract

Each feature must have independent setup, action, assertion, and evidence; coverage must not be claimed incidentally through one long path. Formal cases are in:

- [Plugin Management Lifecycle Case Catalog](../plugin-management-lifecycle-case-catalog.md)
- [Plugin Management Lifecycle E2E Coverage Matrix](../testing/plugin-management-lifecycle-e2e-coverage-matrix.md)

Workspace-level E2E features are grouped as follows:

| Feature                                          | E2E case  | Must prove                                                                                                                                                                                                         |
| ------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User/Workspace scope UI                          | `WPL-001` | The two-level configuration views share Host candidates; User is not polluted by project overrides; Workspace inheritance/override and A/B isolation hold                                                          |
| Enabled-state precedence                         | `WPL-002` | Workspace explicit true/false overrides User; a missing key inherits                                                                                                                                               |
| Options deep merge                               | `WPL-003` | Repository options are ignored; after explicit saving to private storage, merging is by Plugin/key and uncovered User options remain; clearing falls back with project isolation                                   |
| sensitive/secret                                 | `WPL-004` | Workspace can save and run; UI/log/provider/mobile artifacts do not leak original values                                                                                                                           |
| All Plugin components reach the runtime directly | `WPL-005` | Hook/Skill/Command/Agent/MCP enter a new Session with no trust/approval                                                                                                                                            |
| Missing-package behavior                         | `WPL-006` | Only `missing` is shown, with no automatic install; runnable only after an explicit install                                                                                                                        |
| Configuration and package lifecycle separation   | `WPL-007` | enable/disable and install/uninstall do not wrongly roll each other back                                                                                                                                           |
| resident/cold resume                             | `WPL-008` | A resident App's plugin reference catalogs are frozen (MCP and Skill follow configuration); new Sessions/cold resume read the new configuration                                                                    |
| Global Marketplace install                       | `WPL-009` | Only the User Marketplace can be added/refreshed; a declaration alone triggers no download; marketplace installs and marketplace-card enable/disable write User inventory/config, not Workspace enabled/options    |
| Remote target isolation                          | `WPL-010` | Same path with different identities does not leak configuration or runtime                                                                                                                                         |
| Remote missing/explicit install                  | `WPL-011` | Connecting does not copy local packages; explicit Sync (the Header "Sync plugins" opens the data-sync dialog) materializes only the remote Host                                                                    |
| Mobile shared-host                               | `WPL-012` | `/remote` uses the existing Host and does not copy the Plugin runtime/store                                                                                                                                        |
| builtin Workspace disable                        | `WPL-013` | Only enabledPlugins changes; builtin assets/user data are not deleted                                                                                                                                              |
| project Plugin root/MCP                          | `WPL-014` | Project `plugins.dirs` plugins show as pending trust on the settings page and register no MCP tools with the model; after trust, new sessions can use them                                                         |
| Marketplace/installed roundtrip                  | `WPL-015` | From User installed into the global marketplace; the browse page has no scope/config; installs write User; primary navigation returns to chat, then re-entering management switches to Workspace for configuration |

E2E evidence is layered:

```text
UI scope/source state
  + persisted User/Workspace config snapshot
  + Agent protocol/effective overview
  + new Session runtime evidence
  + package/cache/remote target evidence
  + no-secret and no-trust/approval evidence
```

The current evidence state is not "all complete": `WPL-001` through `WPL-011`, `WPL-013`, `WPL-014`, and `WPL-015` have independent pending specs and obtained targeted/replay passes on local macOS. On 2026-08-31, remote verification was completed with an isolated SSH target: `WPL-010` run `desktop-e2e-20260831-060023-004` proves that configuration, catalog, and runtime do not leak between the same path with different workspace identities; `WPL-011` run `desktop-e2e-20260831-054511-469` proves that connecting does not copy local packages, and only after explicit Sync do they materialize on the remote Host and enter a new Session runtime. `WPL-012` has only shared-host focused integration tests and source evidence of explicit external bridge field projection, not mobile end-to-end E2E. All pending cases still lack manual review, promotion, Docker admission, and three-platform CI. `WPL-005` currently proves direct runtime entry only with representative Skill+MCP fixtures; per-component closure for Command, Agent, and Hook remains to be added.

## 9. Implementation slices

### Slice A: config foundation

- User/Workspace config contract;
- Workspace config discovery;
- `enabledPlugins` and `options` deep merge;
- opening sensitive-option persistence and output redaction;
- boundaries among User Marketplace sources, Host inventory, and the Workspace configuration view.

### Slice B: runtime resolution

- startup, `mcp/list`, and Settings overview use the same effective resolver;
- installed/builtin/Workspace Plugin candidate discovery;
- same-source registration of Hook/Skill/Command/Agent/MCP;
- resident freeze boundaries (except MCP and Skill), new Session, and cold-resume regressions.

### Slice C: Settings control plane

- User/Workspace config selector;
- Marketplace scope-free package lifecycle;
- Marketplace returnScopeKey returning to the source installed list;
- enable/disable/reset inheritance;
- sensitive-options masking and saving;
- missing package/install CTA;
- independent package/config error states;
- remote target stale-result guard.

### Slice D: remote/mobile and rollout

- RemoteConnectionRegistry target routing;
- remote Host package/config evidence;
- mobile shared-host focused integration evidence;
- macOS/Linux/Windows targeted E2E.

## 10. Acceptance gates

1. The Plugin page has a User/Workspace selector behaving consistently with Skill/Command scope.
2. Workspace enable/disable writes to `<workspace>/.pixcode/config.json`; all project options write to the Host user's private file, creating no Local file.
3. Workspace `enabledPlugins` takes effect for new Sessions, and a missing package is not installed automatically.
4. Workspace options override User by option key; ordinary, credential, and secret options can all take effect.
5. Sensitive values may persist, but UI, logs, diagnostics, provider capture, and mobile replay do not leak them.
6. Plugin Hook/Skill/Command/Agent/MCP enter a new runtime with no Workspace trust and no separate MCP approval.
7. The package lifecycle does not modify project declarations; a configuration failure does not wrongly roll back a successful package operation.
8. Remote reads files by target workspacePath and isolates state by workspaceIdentity.
9. Mobile reuses the shared Host and creates no independent Plugin runtime/store.
10. A resident App's Hook, plugin Agent, and plugin reference catalogs do not hot-change, while MCP and Skill follow configuration; new Sessions/cold resume use the latest configuration.
11. WPL cases with current targeted passes have independent E2E setup/action/assertion/evidence; pending, review, fixture, Docker, and multi-platform gates remain later promotion conditions.
12. Only when `WPL-001` through `WPL-015` all complete their corresponding implementation, independent E2E, manual review, and platform gates may full feature completion be claimed; this V1 commit makes no such claim.
13. The current commit itself must pass `pnpm typecheck`, `pnpm lint`, E2E typecheck, and the targeted E2E of implemented WPL cases.
14. The Marketplace browse page shows no scope or options controls; installs always write Host User inventory/User enablement; the management page retains project scope, and primary navigation returns to chat.

## 11. Out of scope

- a Workspace-external assignment store;
- Local scope and `config.local.json`;
- Workspace-independent package/cache/data;
- automatically installing packages when opening a repo;
- hot-swapping Hook, plugin Agent, and plugin reference catalogs in a resident App;
- multiple versions of the same Plugin ID coexisting on the same Host;
- editing User/Workspace enabled/options inside the Marketplace;
- relay/main holding Plugin business state;
- guessing remote identity from workspacePath;
- changing non-Plugin project hooks/MCP/subagent trust/approval contracts.

## 12. Security posture

```text
clone/open repository
        |
        v
Workspace Plugin config loads without Workspace trust
        |
        +--> Hook/Skill/Command/Agent/MCP enter a new App
        +--> repository options/credentials/secrets are stripped
        +--> Plugin MCP starts without separate approval

Settings / CLI explicit workspace configure
        +--> Host private options keyed by workspace root
        +--> trusted effective options enter Plugin runtime
```

Installed plugins still enter the runtime under the existing enable/disable policy, but plugin identity does not grant trust to repository options. A tracked `.pixcode/config.json` cannot change plugin runtime parameters; explicitly configured project values stay in the user directory. Even if a plugin probes or starts an interpreter at module top level, it can consume only trusted configuration values.

| Boundary                          | Decision                                                                                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace Plugin enable           | Enters new App resolution under the existing enable/disable rules                                                                                                                                |
| Workspace Plugin dirs, options    | Directory plugins are pending trust and load in new sessions after the user trusts them one by one; repository options are ignored, and project options are explicitly saved to the private file |
| Plugin Hook/Skill/Command/Agent   | Activate with the enabled Plugin                                                                                                                                                                 |
| Plugin MCP                        | Enters the runtime directly, with no separate approval                                                                                                                                           |
| Top-level project hooks/MCP/Agent | Existing security contracts are retained                                                                                                                                                         |
| sensitive value persistence       | Both User/Workspace save to the user's private file; Workspace ordinary values likewise                                                                                                          |
| sensitive value output            | UI/log/diagnostic/provider/mobile artifacts must be redacted                                                                                                                                     |

## 13. Evidence and source boundary

Current implementation and verification boundaries include:

- project configuration loads through the existing `.pixcode/config.json` discovery chain;
- Plugin startup, `mcp/list`, and Settings overview must unify on the same effective resolver;
- Plugin package/installed records are currently at the target Host's user level;
- `workspaceKey = workspaceIdentity?.trim() || workspacePath` is the state-isolation contract;
- the User/Workspace persistence block on `sensitive` options has been removed, and output still follows the redaction contract;
- Marketplace sources are stored only at the User/Host layer; Workspace config does not declare, add, or refresh Marketplaces, and only an explicit User Marketplace refresh/install materializes the target Host's cache/package state;
- local, dual-SSH remote, and lifecycle pending E2E have local evidence; mobile currently proves only that shared-host attachment does not copy Plugin state, and real-phone `/remote` E2E is not yet complete.

Implementation must not change only the Settings UI; it must also change the config loader, Plugin discovery, Session startup, protocol/service contract, and E2E fixture/coverage.
