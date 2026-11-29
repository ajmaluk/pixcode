# Claude Code Marketplace Plugin Compatibility Implementation Specification

## Goals

PixCode needs to make a best effort to be compatible with Claude Code Marketplace plugins, but cannot bring Claude's
high-privilege runtime semantics directly into the current PixCode runtime. The first phase implements marketplace
lifecycle, installation state, enablement state, compatibility diagnostics, and low-risk resource projection; capabilities lacking a security model or runtime foundation
must be identifiable, displayable, and diagnosable, but cannot run silently.

## Phased Scope

### V1a: Installation Closed Loop

- Support marketplace `add/list/update/remove`.
- Support plugin `install/uninstall/update`.
- Register the default Claude official marketplace source: `claude-plugins-official` points to
  `anthropics/claude-plugins-official`. The default marketplace provides only a catalog source and does not automatically install
  or enable any Claude plugin.
- Add `installed_plugins.json` to store installation state; continue using the existing `plugins.enabledPlugins`
  to store enablement state.
- Discovery reads installed cache roots and retains existing `plugins.dirs` inline plugins.
- Be compatible with the Claude Marketplace default structure: preferentially read `.claude-plugin/marketplace.json`,
  while retaining the root `marketplace.json` as a PixCode/legacy-data fallback.
- Output compatibility diagnostics, including unsupported / diagnostic-only capabilities; disabled
  plugins must also be able to show these diagnostics on the management page, not only discover them after being enabled.

### V1b: Low-Risk Runtime Projection

- Run `skills`, commands root, `mcpServers`, and non-sensitive `userConfig`
  defaults. Hooks of enabled plugins are all injected into the runtime, including third-party marketplace plugins;
  V1 originally planned diagnostics only for third parties, opened up from 2026-07-01, and per-plugin trust is not yet implemented (see "Security Boundaries").
- Support Claude/PixCode template variable aliases.
- MCP server keys use a plugin namespace, avoiding overwrites when multiple plugins declare a server with the same name.
- Sensitive `userConfig` may enter only MCP env / credential / runtime secret paths
  and cannot enter model-visible command, skill, or markdown content.

### V1c: Enhanced Compatibility

- Support a dependency resolver: resolve closure, missing dependencies, and cycles at install time.
- Block cross-marketplace dependencies by default; allow them only with an explicit allowlist.
- Support Claude commands object mapping and inline `content`; generated files must be located
  inside the plugin cache/data root.
- The UI adds a configure userConfig entry.

### V2

- Full plugin agents runtime.
- LSP, outputStyles, channels, MCPB/DXT, enterprise policy, seed marketplace,
  GCS mirror, auto-update daemon.

## Domain Model

`marketplace` and `source` are two different axes and cannot be conflated:

- `marketplace` indicates the marketplace to which a plugin identity belongs, for example `pixcode-plugins-official`,
  `claude-plugins-official`, `inline`, or a custom marketplace id.
- `source` indicates the current local loading location/source, for example `official`, `inline`, or `cache`.

Therefore V1 does not add `"marketplace"` to `PluginSource`. If it later becomes necessary to distinguish
"a cache artifact the user installed from a marketplace", a semantically clear value should be added, for example
`"installed"` or `"managed-cache"`, rather than reusing the marketplace concept.

A plugin id remains:

```text
<plugin-name>@<marketplace>
```

Local inline plugins use marketplace `inline`. Claude Marketplace plugins use their
marketplace id, for example `claude-plugins-official`.

## Storage Layout

```text
~/.pixcode/cli/plugins/
  known_marketplaces.json
  installed_plugins.json
  marketplaces/
    {marketplace}/marketplace.json
  cache/
    {marketplace}/{plugin}/{version}/
      .pixcode-plugin/plugin.json
      .claude-plugin/plugin.json
      .mcp.json
      skills/
      commands/
  data/
    {pluginId}/
```

`cache` is a replaceable installation artifact, and `data` is persistent plugin data. Uninstalling a plugin removes the installation
artifact by default and does not delete `data`; only an explicit purge deletes `data`.

PixCode's own `pixcode-plugins-official` is the sole official marketplace: built-in directory shards seeded with the installation package and
directory shards delivered by the official CDN source are merged by plugin name into the same marketplace manifest, and on conflict
the CDN marketplace entry takes priority. Claude's official `claude-plugins-official` has only a built-in marketplace source,
and its catalog is refreshed on demand on first display, install, or validation; refresh failure must return a diagnostic and keep the plugin management page usable,
and must not block management of installed plugins because the network is unreachable.

### Weak Dependency on the Claude Official Marketplace

`claude-plugins-official` is an optional catalog source and must not become a hard dependency for plugin management or other marketplace operations:

- Each Claude marketplace catalog refresh uses an independent 30-second total timeout and terminates the underlying
  HTTP/Archive request through `AbortSignal`; after timeout it immediately returns `plugin_archive_fetch_failed` (or the corresponding source diagnostic).
- A full refresh still executes known marketplaces one by one, but a Claude timeout/failure only records
  `lastRefreshFailure` and retains the last successful snapshot; other marketplaces continue refreshing and cannot abort early because Claude failed.
- Paths that lazily load the Claude catalog, such as settings-page first load, marketplace details, and validation, are likewise protected by the 30-second budget;
  when a local manifest already exists, offline reading continues, and overview reading does not force networking.
- All HTTP requests for marketplace catalogs, Claude icons, and GitHub Archives must go through the unified
  Web HTTP egress adapter, obey `PIXCODE_HTTP_PROXY` / `PIXCODE_NO_PROXY`, and after the Agent seals
  the user shell fall back to the captured system proxy; these paths are prohibited from directly calling native `fetch` without proxy configuration.
- This budget constrains only the Claude **marketplace catalog**. A third-party plugin source the user actually installs still executes by its own
  source type, and a catalog timeout must not be mistaken for a plugin installation timeout.

State chain:

```text
Claude catalog request
  ├─ completes within 30s ──> update manifest / lastUpdated
  └─ timeout or failure ──> abort underlying request -> retain old snapshot + lastRefreshFailure
                                      └─> other marketplaces continue
```

When registering a marketplace, the canonical manifest location of the source repository/directory is
`.claude-plugin/marketplace.json`; the PixCode local cache may continue writing the normalized manifest
to `marketplaces/{marketplace}/marketplace.json`, but when reading an external source it cannot recognize only the root
`marketplace.json`.

## Marketplace Source Compatibility

V1 must recognize the Claude Marketplace source schema and handle it by support level:

| source                        | V1 behavior                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `url`                         | Support directly reading marketplace JSON; retain headers but V1 does not send sensitive headers                                                                         |
| `github`                      | Support repo/ref/path; public GitHub HTTPS preferentially downloads an Archive and works without system Git; default path is `.claude-plugin/marketplace.json`           |
| `git`                         | Support url/ref/path; normalizable public GitHub HTTPS preferentially downloads an Archive, other sources use system Git; read `.claude-plugin/marketplace.json` or path |
| `file`                        | Support pointing to a marketplace JSON file                                                                                                                              |
| `directory`                   | Support `.claude-plugin/marketplace.json` inside the directory and the root `marketplace.json` fallback                                                                  |
| `settings`                    | Can parse and normalize into a synthetic marketplace                                                                                                                     |
| `npm`                         | Recognize and return an unsupported diagnostic; do not execute install                                                                                                   |
| `hostPattern` / `pathPattern` | Used only in enterprise policy scenarios; V1 recognizes them as an unsupported diagnostic                                                                                |

The default marketplace seed is written only when `known_marketplaces.json` lacks a marketplace with the same name. If the user already has
a marketplace record with the same name, the user record must be retained and its source, `addedAt`, or
`lastUpdated` cannot be overwritten. After the default marketplace is removed, the next read of the marketplace list restores it again; permanently hiding
the default marketplace is not part of V1.

The V1 support scope for plugin entry `source`:

| plugin source                                             | V1 behavior                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"./relative"`                                            | Supported, resolved from the marketplace root                                                                                                                                                                                                                                      |
| `{source:"directory"}`                                    | Support a local directory                                                                                                                                                                                                                                                          |
| `{source:"github"}` / `{source:"git"}` / `{source:"url"}` | Support ref/sha; `commit` serves as a `sha` fallback; public GitHub HTTPS preferentially downloads an Archive by `sha/commit > ref > HEAD` and can install without system Git; when an entry carries `path`, install only the subdirectory. Other URLs retain legacy Git semantics |
| `{source:"url", type:"git"}`                              | Explicit Git source; public GitHub HTTPS can still be materialized by Archive, while private/SSH/non-GitHub uses system Git                                                                                                                                                        |
| `{source:"url", type:"zip"}`                              | Support CDN zip download, `sha256` verification, and safe extraction, then install into the existing cache directory; a remote CDN must use HTTPS, and a local fixture may use loopback HTTP                                                                                       |
| `{source:"git-subdir"}`                                   | Support ref/sha; `commit` serves as a `sha` fallback; public GitHub HTTPS installs the specified subdirectory through an Archive, and other sources use system Git                                                                                                                 |
| `{source:"npm"}` / `{source:"pip"}`                       | Recognize and return an unsupported diagnostic; do not execute a package manager                                                                                                                                                                                                   |

## Manifest Compatibility Matrix

| Field                                                     | V1 behavior                                                                                                            |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `name` / `version` / `description` / `author` / `license` | Read and display                                                                                                       |
| `skills`                                                  | Run in V1b                                                                                                             |
| `commands`                                                | V1b supports directories; V1c supports object mapping / inline content                                                 |
| `hooks`                                                   | Parse, diagnose, and run; enabled plugins (including third-party marketplace) all run, with no per-plugin trust yet    |
| `mcpServers`                                              | Run in V1b; server keys are forced into a namespace                                                                    |
| `userConfig`                                              | V1b supports defaults and required; before sensitive values connect to credentials, plaintext configure is prohibited  |
| `dependencies`                                            | V1c install-time resolver; load-time no longer reports unsupported                                                     |
| `agents`                                                  | Agents of enabled plugins register as subagent profiles; `permissionMode` can only tighten (see "Security Boundaries") |
| `lspServers` / `outputStyles` / `channels` / `settings`   | diagnostic-only                                                                                                        |
| `npm` / `pip` / `hostPattern` / `pathPattern` source      | V1 recognizes them but returns an unsupported diagnostic                                                               |

Manifest parsing must retain these fields' original information or explicitly declare them `unknown`; otherwise visible diagnostics for
diagnostic-only capabilities are impossible.

## Protocol Interfaces

New methods must provide a Zod runtime
schema in `packages/shared/src/pixcode-protocol/index.ts` and reuse the same protocol boundary across desktop / web / mobile.

- `plugins/overview`
- `plugins/marketplace/list`
- `plugins/marketplace/add`
- `plugins/marketplace/remove`
- `plugins/marketplace/update`
- `plugins/install`
- `plugins/uninstall`
- `plugins/update`
- `plugins/configure`
- `plugins/validate`

`plugins/describe` is the plugin detail page's read-only component enumeration interface, used to return a single plugin's
skills, commands, agents, hooks, and MCP server names and optional descriptions. It does not start MCP, does not execute
hooks, and does not resolve runtime variables. An installed plugin must preferentially read the local cache/installation directory; only an uninstalled candidate may
resolve a marketplace source on demand.

Scheduling constraint: plugin read requests `plugins/describe`, `plugins/list`, and `plugins/overview` do not enter the Agent
connection's serial request queue and do not wait for previously queued requests to start; they are processed immediately on receipt, so the detail page and the new right-side tab's
recommendation area do not queue behind long installations and updates. describe enters the plugin storage lock only when a marketplace manifest is missing and needs to be fetched and written.
list/overview are synchronous handlers that do not yield the event loop during execution; built-in plugin seed
writes to disk only when content changes and has a cross-process seed lock, so it does not interleave with an installation's read-modify-write across awaits. Write operations such as install, update,
setEnabled, and configure remain serial: setEnabled and configure hold no storage lock and rely on the serial queue to stagger them from installation
configuration writes.

```mermaid
sequenceDiagram
  participant UI
  participant Q as Serial queue
  participant L as storage lock
  participant D as Read-request branch
  UI->>Q: plugins/install A (downloading)
  Q->>L: Hold lock
  UI->>Q: plugins/install B
  Note over Q: B waits for A to complete
  UI->>D: plugins/describe, list, overview (process immediately)
  D-->>UI: Components and list (do not wait for installation)
  L-->>Q: Release after A completes
  Q->>L: B holds lock
```

Bugfix constraint: the MCP and hook enumeration basis of `plugins/describe` must align with the real plugin loader
and cannot read only inline fields in `plugin.json`. MCP server names need to come from the merged result of the plugin root `.mcp.json` and
`manifest.mcpServers`; Hook event names need to come from the merged result of `hooks/hooks.json` and
`manifest.hooks`. Otherwise, a Claude Marketplace plugin declaring capabilities through convention files (for example
`airtable` declaring MCP through `.mcp.json`) would omit components in marketplace details, while installed details, because
`plugins/list` uses loader metadata, can display them, causing inconsistent component counts on the two sides.

Discovered plugins returned by `plugins/list` and `plugins/overview` must include serializable
`hookDetails` details. Each detail expands by a single hook execution item and contains at least:

- `event`: the Claude/PixCode Hook event name, for example `PreToolUse`, `PostToolUse`, or `Stop`.
- `matcher`: an optional matcher string; when undeclared it means the default matcher under that event.
- `type`: `command` or `process`.
- `command` / `args`: the execution command and arguments.
- `timeoutMs` / `timeout`, `async`, `shell`, `statusMessage`: runtime parameters in the original hook configuration that
  PixCode already recognizes.
- `sourcePath`: whether the detail comes from `.claude-plugin/plugin.json`, `.pixcode-plugin/plugin.json`,
  or `hooks/hooks.json`.
- `runnable`: whether the current runtime will inject that hook for execution. Currently all plugins are `true`,
  including third-party marketplace; after per-plugin trust is implemented it is withdrawn in `canRunPluginHooks`.

Hook detail display cannot change security boundaries: parsing and display may occur while a plugin is not enabled, but an untrusted Hook cannot
be injected into the runtime because it is visible on a detail page.

`plugins/validate` is a read-only dry-run: it writes no installation state, enables no plugin, starts no MCP, and executes no
hooks/commands. It cannot return only a static compatibility matrix, otherwise the UI would wrongly claim a plugin is compatible.

Validate scan depth is distinguished by target type:

- Marketplace source validate scans the marketplace manifest, entry shape, dependency
  closure, and local plugin roots that exist together with the marketplace repository. For an aggregate directory such as the official Claude
  Marketplace, entries may point to hundreds of external git repositories; source validate
  does not clone those remote plugins one by one, but returns a `plugin_validation_deferred` diagnostic prompting that
  install or single-plugin validate will fetch and deep-scan on demand.
- Marketplace entry / installed plugin validate must deep-scan the target plugin root and return
  manifest, path, compatibility, userConfig, and MCP namespace/variable diagnostics.

This layering ensures the UI's "probe before adding a marketplace" does not hang because of the official marketplace's 236 external sources,
while the installation closed loop still performs complete compatibility diagnostics before actually using a plugin.

## Security Boundaries

- Agents of enabled plugins load as subagent profiles, and tools still go through the tool allowlist and permission broker.
  Frontmatter `permissionMode` can only tighten child-session permissions, under the same rule for official and third-party plugins; see
  [Project configuration trust boundary](./security/deep-link-project-trust-boundary.md).
- Sensitive `userConfig` is not allowed to be substituted into model-visible text.
- Before sensitive `userConfig` connects to a credential store, it is not allowed to be written in plaintext into ordinary config through `plugins/configure`.
- Hooks of enabled plugins (including third-party marketplace) are currently all injected into the runtime, with no per-plugin trust yet;
  the decision converges in `canRunPluginHooks` in adapters plugin loading.
- The dependency resolver blocks cross-marketplace dependencies by default.
- Inline command generation paths must be constrained inside the cache/data root through `resolveInside`.
- Web/mobile remote reads and writes plugin state only through the shared-host/agent protocol and does not sink PixCode session/task/plugin runtime state into the relay
  or main process.
- Git-less materialization of public GitHub sources, system Git fallback, and atomic cache activation follow
  [Public GitHub plugin source Git-less installation specification](./plugin-github-archive-source.md). Discovery of installed plugins
  reads only the local cache, and marketplace refresh failure must not affect operation of existing plugins.

## Acceptance

- Unit tests cover marketplace storage, installed state migration, the manifest compatibility matrix,
  MCP namespace, sensitive userConfig, and dependency diagnostics.
- Protocol schemas cover success/failure parse.
- The UI covers basic marketplace / installed / diagnostics management.
- Run `pnpm typecheck` and `pnpm lint`.
- After local dev startup, use CDP to verify the plugin management page has no console errors and basic interactions are usable.
- Select current top Claude Marketplace plugins for installation/diagnostics/low-risk resource loading compatibility tests;
  high-risk capabilities must show diagnostic-only rather than silently failing or executing.

## Official Claude Marketplace Verification Record

On 2026-06-24, 5 real plugins from `claude-plugins-official` were selected for temporary storage
installation and runtime projection verification:

| Plugin                 | Covered capability      | Verification conclusion                                                                                                                                                                          |
| ---------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `commit-commands`      | commands                | Discovered `/commit`, `/commit-push-pr`, `/clean_gone`                                                                                                                                           |
| `claude-md-management` | commands, skills        | Discovered `/revise-claude-md` and 1 skill                                                                                                                                                       |
| `hookify`              | commands, skills, hooks | Discovered `/hookify`, `/configure`, `/help`, `/list`, and injected `PreToolUse` / `PostToolUse` / `Stop` / `UserPromptSubmit` hooks; `pretooluse.py` executed successfully with real JSON stdin |
| `context7`             | MCP stdio               | Runtime projected `plugin:context7:context7`; after MCP SDK connection, `listTools` returned `query-docs`, `resolve-library-id`                                                                  |
| `playwright`           | MCP stdio               | Runtime projected `plugin:playwright:playwright`; after MCP SDK connection, `listTools` returned 23 browser tools                                                                                |

Found and fixed during verification:

- Claude official command filenames may contain `_`, for example `clean_gone.md`. The custom command
  name pattern is now compatible with `_`.
- Official/third-party marketplace entries may use `commit` to indicate a git pin. The installer
  treats `commit` as a `sha` fallback but still preferentially uses the official schema's `sha`.
- Hooks in `claude-plugins-official` installation artifacts need to be runnable; third-party marketplace
  hooks currently run as well (see "Security Boundaries").
