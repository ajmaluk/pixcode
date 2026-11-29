# Claude Plugin Compatibility

## Goal

PixCode should load a bounded subset of Claude Code format plugins while keeping
PixCode's runtime boundaries. The plugin ecosystem remains file-compatible with
Claude Code where possible, but PixCode P0 only projects plugin-provided skills,
custom commands, MCP servers, hooks and agents into existing PixCode capability
domains. Hooks from every enabled plugin, including third-party Marketplace
plugins, are injected into the runtime. Per-plugin trust is not implemented yet;
the decision lives in `canRunPluginHooks` of the adapters plugin loader.

This feature started as first-party packaged capabilities such as the iOS
Simulator and Android Emulator plugins. Claude Code Marketplace compatibility
extends the installation and discovery model, but it is still not a new arbitrary
extension runtime. High-risk Claude plugin features are recognized and diagnosed
before PixCode grows a matching runtime.

See also `docs/claude-code-marketplace-plugin-compat.md` for the Marketplace
implementation plan and phased V1a/V1b/V1c scope.

Official plugins are built as workspace packages, including
`packages/browser-use-plugin`, `packages/ios-simulator-plugin`,
`packages/android-emulator-plugin`, and content-only packages such as
`packages/document-skills-plugin`, `packages/skill-creator-plugin`,
`packages/pixcode-guide-plugin`, and `packages/restore-legacy-sessions-plugin`,
but runtime plugin loading does not execute from those workspace paths and does
not import plugin code into the PixCode app bundle. PixCode seeds first-party plugin
files into the official plugin cache under
`~/.pixcode/cli/plugins/cache/pixcode-plugins-official/...` and executes plugin MCP
servers from that cache. Users only enable or disable each capability.

The Android Emulator plugin P0 supports macOS and Windows only. Linux hosts are
intentionally unsupported for now; `android_preflight` must report the host OS as
unsupported instead of attempting a partial setup or emulator launch.

The Android Emulator plugin treats USB devices and emulators as Android targets.
Install, launch, screenshot, log, and UI automation tools accept a `serial` for
either target kind. `android_start_emulator` is emulator-only: it starts a new
GUI Android Emulator for the selected AVD and returns the new serial. It must not
silently reuse an existing target; follow-up operations reuse an existing USB
device or emulator by passing its `serial` directly to build, install, launch,
screenshot, log, or UI automation tools. Target tools without `serial` may pick a
ready Android target, then start a GUI Android Emulator only when no target is
ready. P0 does not expose a user-configurable UI backend; UI automation uses
Android SDK `adb` and UI Automator commands.

## Marketplace classification

The catalog's optional `publisherType` (`official` or `community`) describes who
maintains a plugin within the PixCode marketplace. It does not grant trust or
change installation identity, paths, or user/workspace configuration. Personal
marketplaces remain personal regardless of their self-declared publisher type.

Catalog `componentTypes` may advertise `ui` before installation. Installed UI
capability comes from validated manifest `ui.surfaces`, including when disabled;
`plugins/listUiSurfaces` continues to return only enabled entries. Store listing
`category` remains the independent usage category. See the market interaction
spec in the root `docs/plugins/` directory for presentation and scope semantics.

### Extension summary

Contract: root `docs/plugins/plugin-publishing.md` §4.2–4.3. The CLI passes the
data through and never judges compatibility; only the App knows its plugin API
version.

- Catalog `componentTypes` may advertise `extension`. The CLI passes it through
  to `availablePlugins[].componentTypes` exactly like `ui`. Like `ui`, it is
  only a catalog claim; installed capability comes from the installed manifest.
- A catalog entry may carry `extensionSummary: { engines: { pixcode }, grants }`.
  The CLI reads it from the raw entry on every overview (old manifest caches
  need no migration). It keeps the entry only when `engines.pixcode` is a
  non-empty string, keeps only string `grants` (default `[]`), and drops every
  other key. It does not validate the range syntax.
- Manifest synthesis for entries without `plugin.json`
  (`createManifestFromMarketplaceEntry`) removes `extensionSummary`, the same
  as the other Store Listing keys. A partial `extension` key must never become
  manifest content.
- Version skew: `pixcodePluginStoreListingSchema` and the overview result are
  `.strict()`, and the calling services may be older or newer than the CLI.
  - `runtime/capabilities` declares `pluginExtensionSummary: true`.
  - `plugins/overview` accepts `includeExtensionSummary?: boolean`. Services
    send it only after they see the capability, because old CLIs reject the
    unknown key.
  - Only when the request has `includeExtensionSummary: true` does the CLI put
    the summary into `availablePlugins[].listing.extensionSummary` and
    `installedPlugins[].listing.extensionSummary`. For an installed plugin it
    is the summary of the latest catalog entry. Install, uninstall, update and
    `plugins/resolveSuggestedReference` results never carry it.

Tests: adapters (`parseEntryExtensionSummary`, manifest synthesis strips the
key), bootstrap (`componentTypes` passthrough, overview with and without the
flag, capability bit).

## Storage Layout

PixCode stores plugin state under the CLI storage root:

```text
~/.pixcode/cli/plugins/
  installed_plugins.json
  marketplaces/
    pixcode-plugins-official/
      marketplace.json
  cache/
    pixcode-plugins-official/
      android-emulator/
        0.1.0/
          .pixcode-plugin/plugin.json
          .claude-plugin/plugin.json
          .mcp.json
          skills/
          commands/
      ios-simulator/
        0.1.0/
          .pixcode-plugin/plugin.json
          .claude-plugin/plugin.json
          .mcp.json
          skills/
          commands/
      browser-use/
        0.3.0/
          .pixcode-plugin/plugin.json
          skills/
          docs/
      document-skills/
        0.1.4/
          .pixcode-plugin/plugin.json
          agents/
          skills/
      skill-creator/
        0.1.0/
          .pixcode-plugin/plugin.json
          skills/
      restore-legacy-sessions/
        0.1.0/
          .pixcode-plugin/plugin.json
          skills/
          commands/
  data/
    android-emulator@pixcode-plugins-official/
    ios-simulator@pixcode-plugins-official/
    restore-legacy-sessions@pixcode-plugins-official/
```

`cache` contains plugin code and static assets. It is version-scoped and can be
replaced when a plugin is updated. `data` is a persistent per-plugin directory
for MCP servers and tools. Plugin data survives cache replacement and is removed
only when the final installation is removed.

`plugins/list` reports this directory as the optional `dataPath` of each plugin
(the same `PluginMetadata.dataPath` that MCP servers and hooks receive as
`${PIXCODE_PLUGIN_DATA}`). The App passes it to the plugin's extension as
`ctx.extension.dataPath` (docs/plugins/extension-host.md §18.1 H6) and never
derives the path itself. The CLI does not create the directory when listing;
the extension host creates it before activation.

## Uninstall And Teardown

Uninstalling a plugin is a thorough teardown so that a later reinstall starts
clean. Removing a plugin by id (`<name>@<marketplace>`) tears down every piece of
durable state PixCode created for it:

1. The plugin record in `installed_plugins.json`.
2. The version-scoped cache directory at the record's `installPath`
   (`cache/<marketplace>/<name>/<version>/`).
3. The persistent per-plugin data directory `data/<sanitized-plugin-id>/`,
   including any `generated-commands/` PixCode materialized for the plugin. This is
   the "final installation is removed" case from the storage layout: data is kept
   across cache replacement on update, but uninstall deletes it.
4. The plugin's user config entries `plugins.enabledPlugins[id]` and
   `plugins.options[id]` in the user `config.json`, and the plugin's entries in
   `plugin-secrets.json` (see Sensitive Option Storage). After uninstall there is
   no stale enable flag, saved option or secret left behind.

Teardown is centralized so all entry points behave identically. The filesystem
deletions (record, cache, data) belong to the plugins adapter; the config-entry
deletion belongs to the config adapter. `bootstrap` orchestrates the two adapters
for one uninstall. No layer above the adapters touches the filesystem directly.

Component registration (skills, commands, hooks, MCP servers) is recomputed from
`installed_plugins.json` on every discovery pass, so removing the record plus its
directories de-registers the plugin's capabilities on the next session start.
There is no separate unregister step.

Uninstall is idempotent: removing a plugin id that is not installed is a no-op
that reports nothing was removed, rather than an error.

The built-in marketplace name is `pixcode-plugins-official`.

Explicit installation requires the requested plugin entry in the local catalog.
If the manifest or requested entry is missing, the installer loads the registered
marketplace source once before resolving dependencies. A bundled-only official
manifest therefore loads the CDN partition on demand. Existing entries use the
cached catalog. Fetch failure preserves the previous catalog and installed records,
and propagates the source error. The install operation owns cancellation and the
existing plugin storage lock covers this preparation and the subsequent install.

External Claude Marketplace sources use `.claude-plugin/marketplace.json` as
their canonical manifest location. PixCode may normalize the fetched marketplace
manifest into `~/.pixcode/cli/plugins/marketplaces/{marketplace}/marketplace.json`
for local bookkeeping, but add/update must read `.claude-plugin/marketplace.json`
first and only use a root `marketplace.json` fallback for local legacy data.

Startup must seed bundled official plugins before plugin discovery:

Since 2026-10-30, Protocol Agent processes do not enable the plugin startup
budget: seed and discovery run to completion, seed lock waits keep their shared
15-second budget, and the process never emits `startup/pluginsDegraded`. A cold
seed of the bundled official plugins measured about 3.0-3.1 seconds on Windows,
so a 3-second budget that includes seed degraded every first start after a
plugin version bump. The budget remains an opt-in owner option; the rest of this
section is its contract when an owner enables it. Re-enabling it in the
Protocol Agent requires moving seed out of the budget or another confirmed scope.

When enabled, the owner gives seed and discovery one shared soft budget per
in-flight batch, including admission waits. If any batch times out, the
process returns an empty plugin outcome with `plugin_startup_timeout` and stops
starting plugin scans until restart. It does not change enabled/suppressed
configuration or installed records, or scan an old cache for this fallback.
Restoring a bundled plugin after cancellation fails before changing suppression.
Existing Runtime snapshots retain their capabilities; new Runtime creation can
continue without plugin skills, commands, MCP servers or hooks.

The owner aborts further work, observes late results, and emits
`startup/pluginsDegraded` for a workspace-scoped UI warning. A directory
publication already in progress must finish or roll back before its lock is
released. The budget cannot cancel an in-flight kernel operation or guarantee
the entire App starts within the budget. Standalone management commands
without this process owner retain their existing contract.

### Android tool lookup security (0.1.1)

The Android plugin keeps the project as its MCP working directory, but that
directory is never a source of SDK tools, Java, or the Windows command interpreter.
SDK installation paths take precedence over PATH. Lookup does not execute
`where` or `which`: it enumerates absolute PATH directories, skips empty and
relative entries, and rejects both lexical paths and real paths inside the
project (including symbolic links and Windows junctions). Candidates must be
regular executable files; SDK/JDK roots must be external directories. Child
PATH entries use the same directory checks. Missing tools report an unavailable
dependency rather than falling back to a bare command name.

Java runs only through the validated JDK's absolute `bin/java` path.
Java-based SDK scripts and system Gradle also require a valid JDK before lookup,
so their own Java fallback cannot reintroduce workspace execution. Windows
batch files use the validated system directory's absolute `System32/cmd.exe`.
An explicitly requested build may still run the project's Gradle wrapper;
project scripts and host dependency discovery remain separate operations.

```text
SDK candidates → absolute PATH entries → external real path → execute
                                             ↓ invalid
                                       skip / report missing
0.1.1 bundle → versioned cache → new MCP process
                    ↓ seed failure
          Android unavailable; no older-version fallback
```

Package, manifest, Bootstrap, SEA, and MCP server versions move together to
0.1.1. Android follows the existing fail-closed cache fallback branch: a failed
update must not reactivate 0.1.0. Existing MCP processes need restarting to use
the fix. iOS behavior is outside this change.

Regression evidence covers workspace fake tools, SDK priority, relative/empty
PATH entries, external links into the workspace, SDK/JDK rejection, missing
Java, Windows interpreter selection, explicit Gradle wrapper execution, and
failed cache promotion with an older Android version present. Tests use harmless
marker files to detect execution. Native Windows validation is recorded separately
from portable path tests.

### Android Shell admission follow-up (0.1.3)

The 0.1.1 resolver still protects Android MCP tool lookup. Version 0.1.2 added a
Bash-wide direct-adb ban and mandatory MCP guidance; this also blocked legitimate
SDK executables. Version 0.1.3 removes the mandatory-MCP guidance and updates all
bundle/cache version markers so existing installations receive it. Bash now
rejects only workspace-controlled literal adb paths and pins allowed calls to
safely resolved external absolute paths. MCP device listing remains an option;
missing plugins do not disable installed SDK adb.

The enforcement and its static-parser/environment limits are defined in the
[Bash spec](tool/04-bash.md#bash-tool). Project builds and
scripts remain permitted under existing permissions. This change does not
inspect script bodies or confine their descendants, and does not change iOS.

The normal seeding layout is:

```text
packages/android-emulator-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/android-emulator/0.1.1/
packages/ios-simulator-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/ios-simulator/0.1.0/
packages/browser-use-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/browser-use/0.3.0/
packages/document-skills-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/document-skills/0.1.4/
packages/restore-legacy-sessions-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/restore-legacy-sessions/0.1.0/
packages/skill-creator-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/skill-creator/0.1.0/
packages/pixcode-guide-plugin/
  -> ~/.pixcode/cli/plugins/cache/pixcode-plugins-official/pixcode-guide/0.3.0/
```

`packages/bundled-skills/` is deliberately absent from this list: it is the CLI's
built-in skill pack, not a plugin (see `skill.md`, "bundled skill pack"). It is
never seeded into the official plugin cache, never listed in the marketplace
partition, and cannot be disabled or uninstalled.

Discovery shares Skill file scans within one query, keyed by root and symbolic
link policy. Counts and component names retain their separate deduplication
rules. Missing materials preserve ENOENT/ENOTDIR without another read, and are
still revalidated before returning. Markdown reads run in batches of at most
four; the material-cache owner also caps active reads across queries at four.
Results keep their original order, and invalidation/disposal prevents queued
stale reads from starting. This does not defer session reference-catalog data.

Discovery's path check is uniformly held by the material reader of this query. Concurrency check for the same path
When sharing results, the Skill scan reuses the file types already fetched by the reader; the symlink rejection rules remain unchanged.
The plug-in root directory list and the read subdirectory list can exclude missing standard entries. The missing conclusion depends on the corresponding parent directory.
Independent checks are no longer initiated for each missing subpath. Use this optimization only when name matching rules are determined; upper and lower case are equivalent
The name retains the actual path check, and if the directory enumeration fails, it returns to the original check, and permission errors are not regarded as missing.
The actual file and parent directory are still reviewed before returning; new entries in the directory, file changes, or directory replacement will invalidate this result.
Use the existing bounded rerun. Missing conclusions are not retained independently across queries, and no persistent cache or watcher is added.

Filesystem releases compare the installed seed marker's `pluginVersion` with
the official plugin definition and check the cached manifest and required entry
paths. A matching usable version is reused without enumerating or hashing the
source tree, including after a process restart. Resource changes must bump the
plugin package, manifest, official definition and applicable packaging versions.
Same-version edits are not detected automatically, including in development;
remove the corresponding cache or bump the version to rebuild it. Invalidating
the process preparation state only rechecks this contract. Old marker hashes are
ignored for filesystem sources; new filesystem markers omit the hash.
Source files are enumerated only when rebuilding, then each file is read once
for copying. Validate the staged manifest and required paths before publication.

A definition may declare `buildIdentityPath` when its build output embeds a
per-build value that does not change the plugin version. node-repl-host uses
`dist/build-identity.json`, written by its build script, because
`dist/mcp/server.js` embeds the CUA Helper build id. Source preparation reads
only that small file and stores its contents in the marker as `buildIdentity`.
A different value, or a legacy marker without the field, rebuilds the cache like
a version change. A missing source file compares as no identity and does not
block seeding.

SEA releases embed the same files as SEA assets and extract them to the same
official cache path on first startup or when the embedded plugin hash changes.
The MCP command must point at the seeded cache directory, not the source
workspace and not a module compiled into the PixCode SEA main bundle.

Seeding replaces one plugin version directory only while it holds the seed lock
for that version. It writes the new tree to a unique `<version>.tmp-*` sibling.
It moves the old target to a unique `<version>.backup-*` sibling, then renames
the temporary tree to the target, so a failed promotion can restore the old
target. A directory rename can return `EXDEV` inside one parent directory when
the old target is in a lower layer of an overlay filesystem (for example, a
container image that already contains the plugin cache). In that case, seeding
deletes the seed marker of the old target first, deletes the old target, and
then promotes the temporary tree. Because the marker goes first, an interrupted
deletion cannot leave a partial tree that looks current; the next startup seeds
it again.

A seed failure that PixCode cannot complete degrades only the affected plugin:
transient errors after the retry budget, a seed lock timeout, `ENOENT` after a
concurrent writer already promoted a current tree, and `EXDEV`. PixCode logs
`Official plugin cache operation degraded`, keeps a usable older cache when one
exists, and does not fail session startup or session resume. `EXDEV` is not
retried, because it does not go away on retry.

For bundled official plugins only, PixCode rewrites the seeded
`.pixcode-plugin/plugin.json` MCP server command at seed time. The rewritten
command launches the current PixCode executable through the hidden
`__pixcode-plugin-host` entrypoint and asks it to import the cached MCP server file
and call its exported `main()` function. In a SEA build this means the official
plugin MCP servers run on the SEA-embedded Node.js runtime, but each server
module is still loaded from
`~/.pixcode/cli/plugins/cache/pixcode-plugins-official/...`.

The CLI main entry dispatches `__pixcode-plugin-host` before importing the Agent
command runner or provider initialization. It retains environment sanitization,
SEA runtime tool preparation, product broker authorization, argument forwarding,
and the existing success/failure shutdown policy. Hosted server arguments are
not interpreted as Agent/provider options. Desktop Electron Node, ordinary Node
CLI and SEA use this same branch; no separate plugin execution engine is added.

This runtime host is not automatically projected to third-party plugins. Inline
and external plugins keep their manifest-provided `command` and `args`; if a
third-party plugin explicitly opts into the hidden host, it is treated like any
other local command in the existing plugin trust model.

## Plugin Identity

A plugin id is:

```text
<plugin-name>@<marketplace>
```

Session/local development plugin directories use the marketplace `inline`, for
example `ios-simulator@inline`. Official bundled plugins use
`pixcode-plugins-official`.

The bundled official capabilities use these ids:

```text
android-emulator@pixcode-plugins-official
browser-use@pixcode-plugins-official
document-skills@pixcode-plugins-official
ios-simulator@pixcode-plugins-official
restore-legacy-sessions@pixcode-plugins-official
skill-creator@pixcode-plugins-official
pixcode-guide@pixcode-plugins-official
```

P0 enablement is config-driven:

```json
{
  "plugins": {
    "enabled": true,
    "dirs": ["/absolute/path/to/plugin"],
    "enabledPlugins": {
      "android-emulator@pixcode-plugins-official": true,
      "ios-simulator@pixcode-plugins-official": true,
      "restore-legacy-sessions@pixcode-plugins-official": true
    },
    "options": {
      "android-emulator@pixcode-plugins-official": {
        "default_avd": "medium_phone",
        "api_level": "35"
      },
      "ios-simulator@pixcode-plugins-official": {
        "default_device": "iPhone 16"
      }
    }
  }
}
```

`dirs` are explicit local plugin roots and default to enabled for the current
configuration unless `enabledPlugins[id]` is `false`. Official cache plugins
default to disabled unless `enabledPlugins[id]` is `true`.

The visualize built-in is turned off by default and the old enabled value is turned off once when the plugin configuration is loaded for the first time.
The migration completion flag is saved in the same configuration file as the switch; it will not be reset after the user turns it on again.
Read-only configuration or lock failure only outputs an alarm. This load is closed according to this layer and continues to be merged. It cannot block plug-in query or session assembly.
User level and project level are migrated separately. For details, see [Visualize loading boundary](../../../../../docs/specs/visualize-cli-loading.md).

## Manifest Discovery

For a plugin root, PixCode reads the first manifest that exists:

1. `.pixcode-plugin/plugin.json`
2. `.claude-plugin/plugin.json`

`.pixcode-plugin/plugin.json` intentionally uses the same field names as Claude
Code. P0 supports these fields:

- `name`
- `version`
- `description`
- `author`
- `license`
- `skills`
- `commands`
- `mcpServers`
- `userConfig`

The selected manifest may contain MCP configuration directly in `mcpServers`.
This is the preferred override point when `.pixcode-plugin/plugin.json` needs
PixCode-specific runtime wiring while `.claude-plugin/plugin.json` and `.mcp.json`
remain Claude-compatible.

Compatibility levels:

- `run`: projected into an existing PixCode runtime capability.
- `install-time only`: used while installing or resolving plugin state, not as a
  runtime component.
- `diagnostic only`: recognized and reported, but not executed.
- `unsupported`: recognized when possible and reported as unsupported.

Unsupported or diagnostic-only fields are ignored with diagnostics:

- `outputStyles`
- `lspServers`
- `channels`
- `settings`
- marketplace-only metadata not needed at runtime

`agents` declarations without a discovered source file, such as object metadata
or a single-file path, do not produce runtime profiles; directory support is
defined under [Agents](#agents).

`dependencies` is install-time only for Marketplace-installed plugins. It must
not be reported through the legacy `plugin_unsupported_component` warning once
the dependency resolver is enabled.

`marketplace` and `source` are separate model dimensions. `marketplace` is part
of plugin identity (`<plugin-name>@<marketplace>`). `source` describes the local
loading source (`official`, `inline`, `cache`, or a future more specific cache
source). Do not add a `marketplace` value to `PluginSource`.

Marketplace source compatibility:

- `url`, `github`, `git`, `file`, `directory`, and `settings` are recognized.
- `github` and `git` support `ref` and `path`; the default path is
  `.claude-plugin/marketplace.json`.
- `npm`, `hostPattern`, and `pathPattern` are recognized but diagnostic-only in
  P0.

Plugin entry source compatibility:

- Relative paths (`"./plugin"`) and local directory sources are installable.
- `github`, `git`, `url`, and `git-subdir` sources are installable by cloning.
  They support `ref`, `sha`, `commit` as a `sha` fallback, and entry
  `path`/subdirectory installation because the official Claude marketplace uses
  all of those shapes.
- `npm` and `pip` are recognized and diagnosed until their installer paths are
  implemented.

Marketplace source validation is intentionally lighter than plugin validation.
It parses the marketplace manifest, validates entry shape and dependencies, and
deep-scans plugin roots that are already present in the marketplace source
directory. It must not clone every remote entry while validating a marketplace
source: the official Claude marketplace contains hundreds of entries that point
at external git repositories. Remote entry roots are fetched and deep-scanned
only during install or single-plugin validate, with marketplace source validate
returning a deferred diagnostic for those entries.

## Components

### Skills

`manifest.skills` may be a relative path or an array of relative paths. Paths
resolve inside the plugin root and become `SkillRoot` entries with
`source: "plugin"`. The existing `Skill` tool is still responsible for loading
the full `SKILL.md` body on demand.

When explicitly declaring `skills`, only the declaration path is used and the default `skills/` is not supplemented; an empty array means not to load
Skill. Only if the field is not declared, the existing default `skills/` is used. The rules for other components such as commands remain unchanged.

If each plug-in skill entry has its own loadable `SKILL.md`, only the skill will be loaded and subdirectories will not be enumerated;
Otherwise check one layer of subdirectories by skill set. Both directory layouts are supported for strings and arrays. Need to load single skill
When adding other skills under the entrance, its path must be declared separately. Path out of bounds, symbolic link rejection, and missing declaration diagnostics
Continues to take effect; counting, component details and runtime loading use the same rules, and user-level and item-level skill scanning remains unchanged.

```text
With declaration → only declare path; without declaration → default skills/
The entry itself has SKILL.md → only loads itself
The entry itself does not have SKILL.md → scan one layer of subdirectories
```

### Commands

`manifest.commands` may be a relative path or an array of relative paths. Paths
resolve inside the plugin root and become `CustomCommandRoot` entries with
`source: "plugin"`.

Claude command filenames may include `_`, `-`, `:` and nested directory
segments. PixCode keeps those names stable, for example
`commands/clean_gone.md` becomes `/clean_gone`.

P0 also supports a `skills` frontmatter field in markdown commands. When a
custom command declares `skills: ios-dev` or `skills: android-dev`, prompt
expansion tells the model to load that skill before performing the command.

### Agents

PixCode enumeration defaults to `agents/*.md` and manifest `agents` string or array declaration within the plugin root directory.
The component name is preferably frontmatter `name`, and if missing, the file name is used; the actual source file `path` is saved when the result is found.
The loader only reads the path and does not reassemble the filename from the name or guess the file for missing descriptive components of the path.
File read failures retain the `agent_read_failed` diagnostic and do not look for replacement files.

Profiles in enabled plugins are loaded into the subagent runtime with `<plugin-name>:<agent-name>`; when there are no name conflicts
Also provides naked name aliases. Components are still deduplicated by name: manifest object declarations come before files, default directories come before additional directories,
Duplicately declared directories are scanned only once; the first discovered entry retains its origin. The object declaration only provides a description, when there is no source file path
Not loading. The directory continues to be verified using the path within the plug-in root; the component name is not entered as a path. The source path is only used internally by the CLI,
External component details still only project names and descriptions.

The frontmatter `permissionMode` of the plug-in profile can only tighten the sub-session permissions. The official and third-party plug-ins have the same rules:
The child session takes the stricter one between the parent session mode and the declaration mode (from strict to lenient: plan, build, edit, guarded, yolo).
`bypassPermissions` and `dontAsk` therefore will not take effect; `auto` has not been implemented yet and will not participate in the comparison and will be treated as inheritance.
The loader retains the declaration value and marks the profile with `permissionModeRestrictOnly`, which is compared by core when deriving child sessions.
For rules and threat boundaries, see [Project Configuration Trust Boundary](../../../../../docs/security/deep-link-project-trust-boundary.md).

### MCP

PixCode loads MCP server config from both:

1. plugin `.mcp.json`
2. `manifest.mcpServers`

`manifest.mcpServers` may be either an inline object or a relative path to an
MCP config file. It is valid inside `.pixcode-plugin/plugin.json`, for example:

```json
{
  "name": "ios-simulator",
  "mcpServers": {
    "ios-simulator": {
      "command": "node",
      "args": ["${PIXCODE_PLUGIN_ROOT}/dist/mcp/server.js"],
      "cwd": "${PIXCODE_PROJECT_DIR}"
    }
  }
}
```

Manifest `mcpServers` wins on server-name collisions. That means a plugin can
keep a Claude-compatible `.mcp.json` for Claude Code and put a PixCode-specific
MCP command in `.pixcode-plugin/plugin.json`.

A `.mcp.json` file may use Claude's wrapper shape:

```json
{
  "mcpServers": {
    "ios-simulator": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/dist/mcp/server.js"]
    }
  }
}
```

A plugin MCP server runs once per session by default. Official plugins
(`pixcode-plugins-official`) may declare `"isolation": "workspace"` to share one
process among all sessions of a workspace; such a server must keep its own state
apart per session using the host's `_meta.session_id` (the document viewer
plugins do, see `docs/plugins/2026-10-15-office-viewer-builtin-panels-spec.md`
§8 in the repository root). PixCode ignores `isolation` on other plugins.

If a server has `command` but no `type`, PixCode infers `type: "stdio"`.
Server names are normalized for model-visible tool names by replacing
non-identifier characters with underscores. A server named `ios-simulator`
therefore exposes tools such as `mcp__ios_simulator__ios_preflight`; a server
named `android-emulator` exposes tools such as
`mcp__android_emulator__android_preflight`.

## Variable Expansion

### External user configuration compatibility

The plugin loader normalizes external `userConfig` entries before they reach runtime
or protocol metadata. Unknown extension fields (for example `options`) are stripped
from the in-memory projection; source and installed manifest files are not rewritten.
Supported fields retain the shared protocol's type validation, including `sensitive`.
An invalid known field rejects only that plugin and emits `plugin_manifest_invalid`
with its plugin ID. Other plugins remain discoverable. App/Agent response schemas
remain strict.

Plugin component config may reference:

```text
${CLAUDE_PLUGIN_ROOT}
${CLAUDE_PLUGIN_DATA}
${CLAUDE_PROJECT_DIR}
${PIXCODE_PLUGIN_ROOT}
${PIXCODE_PLUGIN_DATA}
${PIXCODE_PROJECT_DIR}
${user_config.KEY}
${GITHUB_TOKEN}
${TOKEN_PLAN_API_TOKEN}
${PIXCODE_SOME_ENV}
```

Claude and PixCode variable names are synonyms. MCP secret sinks (`stdio.env`,
HTTP/SSE `headers`, and OAuth `clientSecret`) expand conventional process
environment variable names such as `GITHUB_TOKEN` and `TOKEN_PLAN_API_TOKEN`.
Missing referenced values disable only the affected MCP server and produce a
`plugin_variable_missing` diagnostic instead of forwarding the unresolved
placeholder.

Arbitrary process environment variables are intentionally not expanded in
model-visible or process-list-visible fields such as `command`, `args`, `cwd`,
`url`, OAuth `clientId`, or OAuth `scope`. Existing `PIXCODE_*` runtime wiring
variables remain available in those fields for backward compatibility.

`userConfig` defaults are used when no explicit trusted plugin option exists. Repository
`plugins.options` values are ignored; explicit workspace settings come from the host user's
private options file. Sensitive
`userConfig` values follow the same sink boundary: options marked `sensitive`
may only be expanded in MCP secret sinks.

## Sensitive Option Storage

> Status: Implemented (extended process P2d, user decision). See the general design
> [Extension Process](../../../../../docs/plugins/extension-host.md) §14, §16.7.
> Code: `adapters/src/config/plugin-secrets.adapter.ts` (file I/O and schema),
> `bootstrap/src/plugin-secrets.ts` (overlay, save, cleanup rules).

### Current situation and problems

Sensitive values ​​(`userConfig[key].sensitive === true`) are written in plain text together with ordinary values.
In `plugins.options[id]`: the user layer is `~/.pixcode/cli/config.json`, and the workspace layer is
`<workspace>/.pixcode/config.json` (of `bootstrap/src/plugins.ts`
`resolvePluginConfigPath`).

- The workspace configuration can be entered into Git, and the token will be submitted.
- User configuration is often copied, pasted, and synchronized, and the token will be taken out together.
- `plugins/list` has filtered sensitive values ​​during projection (`bootstrap/src/pixcode-protocol/plugins.ts`),
  But the file itself is still clear text.

### design

Sensitive values ​​are stored in the same private file as all workspace options. The normal value of user scope is still written in user `config.json`.
`plugins.options` in project `config.json` do not participate in runtime merging: plugins can expand these values ​​into executable paths,
Parameters, environment variables or request addresses, and the identity of installed plug-ins cannot turn warehouse input into user authorization.

- Path: `<cli storage root>/plugin-secrets.json`, which is the default
  `~/.pixcode/cli/plugin-secrets.json`. The remote workspace's CLI is on the remote host and uses its own file.
  The file is always at the same level as the plug-in storage directory `plugins/`: when the caller overwrites the plug-in storage directory (testing, embedding),
  The file is then placed in the parent directory of the overwritten directory.
- Write: `atomicWritePrivateTextFile` (0600), read and write in `withFileLock`.
  There are no POSIX permission bits on Windows, the file remains in the user directory, and permissions inherit the ACL of the user directory.
- Shape (zod schema validation):

```json
{
  "version": 1,
  "user": { "<pluginId>": { "<key>": "<value>" } },
  "workspaces": {
    "<workspace root>": { "<pluginId>": { "<key>": "<value>" } }
  }
}
```

- `<workspace root>` is the absolute path to the directory where the workspace configuration is located, that is, the baseDir of the project configuration file
  (`<dir>/.pixcode/config.json` and `<dir>/pixcode.json` are both `<dir>`). compare rules with
  Same as `normalizePluginConfigPathForComparison`; key stores normalized path when writing.
- The reading layer has a one-to-one correspondence with `config.json`: the user layer is read along with the user configuration (it is not read when the user configuration is skipped);
  Each discovered project configuration file is a workspace layer and uses its baseDir to find entries in private files.
  The configure of workspace scope will always write `<workspace>/.pixcode/config.json` (leave at least one empty
  `options[id]`), so the saved workspace private options must have a discoverable layer; empty entries are only used as discovery anchors.
  No value is provided to the runtime.

rule:

| Operation | Sensitive keys | Normal keys |
| ------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------- |
| configure (write value) | Write into the private file corresponding to the scope; only migrate the old plaintext sensitive value configured by user | user writes user `config.json`; workspace writes private file |
| configure(`clearOptionKeys`) | Delete both private files and `config.json` | Same as left |
| Read (runtime and projection) | User private values ​​take precedence over old user configuration values; workspace only reads private values. scope priority remains unchanged | user reads user configuration; workspace only reads private values ​​|
| reset | user deletes the plug-in configuration; workspace only restores start-stop inheritance, leaving the options | unchanged |
| uninstall | Delete `user` and all entries for this plugin under `workspaces` | No change |

- **Do not migrate on startup**. The old plaintext value configured by the user can continue to be read; the sensitive key will be migrated the next time the user saves the settings of this plug-in.
  Private files. Old values ​​for the project configuration are ignored and are not moved in when saving other keys; they must be re-entered by the user and saved.
  When saving the workspace, clear all old plaintext options of the plug-in to prevent old warehouse values ​​from being mistakenly considered to be still valid.
- Whether the key is sensitive depends on the `userConfig` of the current list. After the manifest changes a key to sensitive, the old plaintext value configured by the user is still readable.
  Migrate on next save.
- "Save next time" migration of old values ​​only refers to any non-`dryRun` configure of this plug-in in user scope: user
  All old plaintext keys in `config.json` that are sensitive according to the current list are migrated, including keys not included in this request. reason:
  The UI does not return sensitive values, and there is no existing secret in the request that only saves ordinary keys; if it only moves the keys in the request, the old plaintext will be
  Always stay in the file. The keys in `clearOptionKeys` are not moved, just delete them in both places.
- Writing order: write private files first, then change `config.json`. When the second step fails, there are values ​​in both places, and the private file shall prevail when reading.
  Save it and delete it next time; there won't be an intermediate state that doesn't exist in both places.
- Projection: `optionSources` of `plugins/list` also lists keys in private files (scope tag remains the same), settings page
  The scope tag and "clear" button are therefore not affected by the migration; `configuredOptions` still filters sensitive values.
- Start parsing shared private option merge rules with MCP dynamic reloading. The dynamic loader monitors the creation, update and deletion of the same private file,
  Only overlay user/project values ​​according to the loaded configuration layer; valid values ​​from the settings page cannot be left in the display layer. Clear private overrides when corrupted,
  No reuse of old execution parameters, no fallback to warehouse options.
- Private file is damaged (JSON or schema does not match): `backupCorruptFile` is treated as an empty file after backup and issues diagnosis
  `plugin_secrets_unreadable` (`severity: error`, with file path and no value). affected
  MCP server reports `plugin_variable_missing` according to existing rules. Other read errors (such as permissions) on the read path
  Also press null and issue the same diagnosis, but without backing up; throw upwards on the writing path, and do not overwrite files that cannot be read.
  Corrupted files are replaced with valid content on the next write (the backup remains).
- Only the plug-in id and key name appear in logs, diagnostics, and error messages, but no value appears.

### App reads extended settings

The `settings` capability of the extension process needs to obtain the sensitive value of this plug-in (user decision: only give this plug-in).
`plugins/list` continues to filter sensitive values ​​and adds a read-only method:

- `plugins/readUserOptions`, parameter `{ pluginId }`, return `{ values: Record<string, string | number | boolean> }`.
- Values ​​are valid values ​​for the user layer: manifest default values, overlaid with user layer options (including sensitive values). Without workspace layer:
  Extensions are only enabled at user level (extension process spec §13).
- The plugin is not installed and returns `-32602` (invalid params), `data.code` is `plugin_not_found`; the old CLI returns
  method-not-found, the App treats it as "not supported", and the extension only gets the non-sensitive value.
- "Installed" means that the plug-in appears in the plug-in discovery results of the user view (inline, official, and cache are all counted).
  Installed but disabled plugins return values ​​as usual. The parameters are only `pluginId` (strict), without workspace:
  The extension is global and the user layer has nothing to do with the workspace.
- Only for App, no tools visible to the model, nor debug logs.
- The App side is only held in the Window Host process: not hung on `IPixCodeAgentService` (the entire channel of this service is exposed to
  Desktop Renderer and mobile phone remote control), by `getPluginUserOptionsReader(services)` of `packages/services/src/node.ts`
  Take it out and hand it to the extension gateway as a dependency; the gateway only hands it the value of the caller's own plug-in. This reader cannot be tuned to any RPC channel.
- Processed as received, not queued behind the serial request queue (same group as `plugins/list`).

### Test (write the test first and then implement it)

1. Configure sensitive key: The value is in a private file, the file permission is 0600 (non-Windows), and there is no such key in `config.json`.
2. Old plain text: Sensitive values ​​existing in `config.json` can be read at runtime; move them into the private file after the next configure and retrieve them from
   `config.json` deleted.
3. Runtime expansion: `${user_config.KEY}` reads the value of the private file in the MCP secret sink; non-sink fields
   Still refused.
4. workspace scope: Sensitive values ​​are stored in private files according to the workspace root, `<workspace>/.pixcode/config.json`
   There is none; nested workspaces still prioritize the innermost one.
5. `plugins/list` still filters sensitive values; `plugins/readUserOptions` returns valid user layer values ​​containing sensitive values.
6. Uninstall and reset clear the corresponding entries in the private file.
7. Private file corruption: backup, processing as empty, issuing diagnostics without value.

## Composer Mention Items

> Status: Implemented (Extended Process P2c). See the general design
> [Extension Process](../../../../../docs/plugins/extension-host.md) §16.6.
> Code: `bootstrap/src/pixcode-protocol/plugin-mention-items.ts`; line format in
> `packages/shared/src/pixcode-protocol/plugin-host-queries/contract.ts`.

The `tool` target of the manifest `slots["composer.mention"]` is executed by the CLI. Window Host reads the list and verifies the entries,
The CLI is only responsible for debugging tools and verifying results in the session. The CLI does not parse `slots`.

- Method: `plugins/mentionItems`, parameters `{ sessionId, pluginId, tool, query }` (strict),
  Return `{ items }`. `tool` is the original tool name on the plug-in MCP server (not visible to the model
  `mcp__…` name). `query` can be an empty string, up to 1000 characters.
- Execute only on in-memory sessions: no sessions are started, no sessions are restored, and no new MCP connections are created. Session is not in memory →
  `-32004` (`pixcodeProtocolErrorCodes.sessionUnavailable`). Warm-up session for the draft app.
- The plug-in identity is taken from the plugin catalog (`getPluginReferenceCatalog()`) frozen when the session is created. The plug-in is not there
  catalog, not enabled, or conflicting with the plug-in of the same name (`conflictingPluginIds` is not empty) →
  `plugin_mention_plugin_unavailable`.
- Find tools: Check the session tools/list according to the MCP server name (sorted) of the plug-in in the catalog, and take the first one with
  `tool`’s server. None → `plugin_mention_tool_not_found`. Tool visibility does not include `app`
  (Tools for models only) → `plugin_mention_tool_not_app_visible`.
- Call: Take the same path as `mcp/uiCallTool` on the MCP App page - session facade
  `callMcpToolForUi(server, tool, { query })`: tool schema verification → PreToolUse hook → permission rules /
  approve(`ToolExecutor.authorizeAppTool`) → connect generation revalidation → session for existing MCP port
  `callTool` (`runtimeScope: "main"`, trace with session). Do not open another host call path that bypasses approval.
  The parameter is fixed to `{ query }`; if the server is not connected yet, it will be treated as a call failure. The timeout follows the MCP setting of the server.
  CLI does not add anything else. No transcript row is generated.
- Approval: MCP tools are always `needsApproval`. When this tool is called for the first time in a session, approval may pop up in the session.
  The request waits until the user responds (no additional timeout is set); after the user selects "Always Allow", subsequent calls in the same session will not ask again.
  deny rules, user denial, hook denial (authorization chain throws `permission_denied`, or `permission_escalation`)→
  `plugin_mention_tool_denied`. Each query will run the PreToolUse hook.
- Result: `isError: true` or the call throws another error → `plugin_mention_tool_failed`.
  `structuredContent.items` is verified according to strict schema and does not match → `plugin_mention_result_invalid`:

| Fields | Rules |
| ------------- | ------------------------- |
| `items` | Array, up to 50 items |
| `id` | required, 1–200 characters |
| `label` | required, 1–120 characters |
| `description` | Optional, up to 500 characters |
| `icon` | Optional, 1–100 characters |
| `insertText` | Required, 1–4000 characters |
| Other fields | Deny (entry object is strict) |

- Error form: `ProtocolRequestError`, `data.code` is the stable code above. Reference error
  (`plugin_unavailable`, `tool_not_found`, `tool_not_app_visible`) Use `-32602`; execution class error
  (`tool_denied`, `tool_failed`, `result_invalid`) Use `-32000`. The error message only contains the plug-in id, server name,
  Tool name and schema path, excluding query, rejection reason and content returned by the tool.
- No cancellation by design. Each time the App queries an incremented `seq`, only the latest result will be used; expired requests will be completed as usual.
  (Requests awaiting approval will also wait as usual, and will be returned according to the result after response).
- Processed as received, not queued behind the serial request queue (same group as `plugins/list`).
- Log: Each time a `debug` is called (plugin id, tool name, server name, time taken, number of items or error code), query is not recorded
  with results. Reason: Key level frequency, follow the root rule and use `debug`.
- The old CLI returns method-not-found and the App does not display this group.

Test (write the test first and then implement it):

1. The session is not in memory → `-32004`, no tools are adjusted.
2. The plug-in is not in the catalog, is not enabled, and has a name conflict → `plugin_mention_plugin_unavailable`.
3. The tool does not exist → `plugin_mention_tool_not_found`; the tool is only given to the model →
   `plugin_mention_tool_not_app_visible`; Do not call the tool in either case.
4. Normal: Called with `{ query }` on the plug-in's own server, the verified `items` will be returned.
5. `isError`, call throw error → `plugin_mention_tool_failed`.
6. More than 50 items, `insertText` is too long, unknown field, missing `structuredContent` →
   `plugin_mention_result_invalid`, the error does not contain the content returned by the tool.
7. Authorization chain denied → `plugin_mention_tool_denied`, the error does not contain the reason for rejection.
8. The request will not be returned while waiting for approval; it will be returned according to the result after approval.
9. facade `callMcpToolForUi`: Run the authorization chain first and then adjust the tool with the approved input; if the authorization chain is rejected, the tool will not be adjusted.

## Trust And Side Effects

Plugin loading itself only reads local files. Starting an MCP server remains a
side effect and goes through the existing MCP trust and permission system.

P0 policy:

- Explicit local plugin dirs are trusted for the current configuration.
- Official cache plugins are loaded only when enabled in config.
- Only bundled official cache plugins are automatically rewritten to the
  internal PixCode/SEA plugin host.
- Project-discovered plugin dirs (`plugins.dirs` in project config) are pending
  until the user trusts each one in Settings; see
  `docs/plugins/workspace-plugin-dir-trust.md` in the repository root.
- Hook files from every enabled cache plugin, including non-official
  third-party Marketplace plugins, are injected into the runtime. Per-plugin
  trust is not implemented; see `canRunPluginHooks`.

## CLI Surface

P0 CLI commands:

```text
pixcode plugins list
pixcode plugins enable <plugin-id-or-name>
pixcode plugins disable <plugin-id-or-name>
pixcode plugins uninstall <plugin-id-or-name> [--force]
```

If a bare name matches exactly one discovered plugin, enable/disable/uninstall
resolves it to that plugin id. Ambiguous names require the full
`<name>@<marketplace>` id.

`uninstall` performs a thorough teardown (see "Uninstall And Teardown"). It is
destructive, so it confirms before acting:

- On an interactive TTY without `--force`, it prints the plugin id and prompts
  `Uninstall <plugin-id>? [y/N]`. Only an affirmative answer proceeds.
- When stdin is not a TTY (pipes, CI) and `--force` is absent, it refuses with a
  non-zero exit and a message telling the caller to pass `--force`. It never
  uninstalls silently in a non-interactive context.
- `--force` skips the prompt in every context, which is the scriptable path.

Uninstall removes only the explicitly named plugin. It does not cascade into
dependency plugins that were installed as part of that plugin's dependency
closure; an orphaned dependency stays installed until it is uninstalled by id.

## TUI Surface

The TUI exposes plugin enablement through the local slash command `/plugins`.
Submitting `/plugins` or `/plugins list` opens a composer selection panel with
one row per discovered plugin. Rows show the current enabled state, plugin id,
source, version, and projected skill/command/MCP counts.

Pressing Enter on a row toggles that plugin by dispatching either
`/plugins enable <plugin-id>` or `/plugins disable <plugin-id>`. The handler
writes only `plugins.enabledPlugins` in the user config and returns a refreshed
selection panel. The current session does not hot-reload plugin-provided skills,
commands, or MCP servers; the changed capability set is picked up by the next
session startup.

`/plugins uninstall <plugin-id-or-name>` performs the same thorough teardown as
the CLI. Because the slash handler is stateless and cannot run an interactive
prompt, it gates the destructive action on an explicit `--force` token:
`/plugins uninstall <plugin> --force`. Without `--force` it returns a
confirmation message describing what will be removed and does not mutate
anything. The marketplace-installed list in the settings UI exposes the same
operation through an Uninstall control with a confirmation dialog.

## Implementation Notes

- `contracts` defines plugin metadata, diagnostics, config, and resolver output.
- `adapters` owns filesystem discovery, manifest parsing, path validation,
  variable expansion, and plugin data directory creation.
- `bootstrap` resolves plugins once per app/session startup and merges component
  roots into existing skill, command, and MCP configuration. It also exposes a
  plugin management facade for local CLI/TUI commands to list plugins and update
  user-configured enablement.
- Official plugin seeding is data-driven from the bundled plugin definition
  list. Adding another official plugin requires a workspace package with a
  `.pixcode-plugin/plugin.json`, SEA asset inclusion through the same official
  plugin manifest, Electron/remote asset staging entries, and service-side
  default-enabled mirrors when the plugin is content-only and default-enabled.
  Runtime-backed plugins must also include a Node-built `dist/mcp/server.js`.
  Content-only plugins may omit the MCP runtime. `browser-use` is runtime-backed and must keep
  `dist/mcp/server.js`, `scripts/browser-client.mjs`, both shipped skills, and effective docs in all official
  plugin asset allowlists. Filesystem/SEA seed, Desktop prepare, and production/development remote deployment
  treat these as required assets rather than optional copied files, so an incomplete Browser Use package is
  rejected or redeployed before a session can load it.
- `core` does not import plugin loader code and continues to see normal skills,
  custom commands, and MCP tools.

## Tests

Minimum P0 coverage:

- Prefers `.pixcode-plugin/plugin.json` over `.claude-plugin/plugin.json`.
- Loads local plugin `skills`, `commands`, and `.mcp.json`.
- Infers stdio MCP type when `command` is present.
- Expands Claude and PixCode plugin variables.
- Expands arbitrary process environment variables only in MCP secret sinks.
- Keeps arbitrary process environment placeholders unresolved in command,
  argument, working-directory, URL, and non-secret OAuth fields.
- Uses `userConfig` defaults and explicit config options.
- Disables only the affected MCP server when variable expansion fails.
- Ignores hooks with diagnostics.
- Seeds iOS Simulator and Android Emulator as disabled official plugins, then
  projects their skills, commands, MCP servers, user config defaults, and hidden
  plugin host command only after each id is enabled.
- Seeds default-enabled official plugins into CLI SEA, Electron desktop bundle, and remote agent resource layouts.
  Browser Use is runtime-backed and must include and validate `dist/mcp/server.js`,
  `scripts/browser-client.mjs`, `docs/`, and both `skills/`; Document Skills, Skill Creator, and PixCode Guide
  remain content-only.
- CLI list/enable/disable preserves unrelated config.
- CLI uninstall removes the installed record, cache directory, per-plugin data
  directory, and the plugin's `enabledPlugins`/`options` config entries while
  preserving unrelated config; it refuses without `--force` on a non-TTY and is a
  no-op for an unknown plugin id.
- TUI `/plugins` opens a selection panel and toggles plugin enablement.
- TUI `/plugins uninstall` requires `--force` and otherwise returns a
  confirmation message without mutating state.

## Plugin Creator local development marketplace

The bundled plugin-creator follows the local development lifecycle in [the creator spec](../../../../../docs/plugin-creator.md#plugin-creator-icon). It prepares source files and a dev marketplace catalog in the selected workspace, then guides the user to add the market, install/update the plugin and try it through the existing UI. A global CLI or Node installation is not a prerequisite. Registration and installation remain owned by the existing plugin services and Host User inventory; project scope is not a separate installation namespace. No new plugin tool, protocol or installation registry is introduced.
