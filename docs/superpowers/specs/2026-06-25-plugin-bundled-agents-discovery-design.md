# Plugin Agent Discovery plugin-bundled asgentsdiscovery) - Design

Date: 2026-06-25 Branch: feature-harness-improve

## 2026-07-18 Runtime name and UI Resource Projection Boundary

Follow-on realization has enabled the enabled plugin to enter the run-time list. A plugin angent file always corresponds to a normative resource, the name of which is `<plugin-name>:<agent-name>`; It is also available on run-time when the nudity name is between the inside, the user, the workspace and other plugins `<agent-name>` Compatible aliases.

These two names are the call points for the same document, not the two installation resources, and therefore the list contract must be distinguished:

- `AgentsListResult.agents` is a run-time call projection that contains both the normative name and the only nudity alias.
- `AgentsListResult.pluginAgents` is the plugin resource projection, and each angent file returns only one of the standard names.
- Settings > Subagents must be used `pluginAgents` Display plugin resources; You can't. `agents` in which the aliases are running again as a plugin resource line.
- Plugin Details Continue `pluginAgents` Press Truth `path` Attribution component.

The boundary retains the compatibility of nudity of the name call and fixes the identity leak "a plugin is installed anent and two are shown on the set page". This section covers "Do not enter running time" and "in the original design below. `agents` The semantic remains the same".

## 2026-09-09 Todo103: Official cache and plugin overlay

- Complements the official cache found without installed records, following the installation record priority, the visible disable/offload inhibition priority, and the valid manifest version selection.
- Defaultly enable IDs to put shared market contracts together, Node-only Directory scans for shared Node portals; The "third copy of each" below is the historical option, and will no longer be the basis for additional cross-domain specifics.
- Plugin entry allows the stable ID to save the user model/debate overlay, the code name and nudity to load the same cover, without rewriting the plugin file. Storage, offline migration, cold start and effective semantic selection for `docs/subagents-built-in-model-overrides.md` G04-B Yes.

## Background and issues

Plugin package after plugin installation (in the form of a catalogue installed) `<storageRoot>/cache/<marketplace>/<plugin>/<version>/`) may contain both `commands/`,`hooks/`,`skills/`,`agents/` A catalogue of equivalent components.

commit `41bb6b7af`(`fix(plugins): include installed marketplace resources`♪ I've already let `skillsService` and `commandsService` ** In-scan** per plugin package installed `skills/`,`commands/` subdirectories, and displayed in the plugin management interface by the attached plugin.

But **`agents/` The directory is not scanned by any code**. Results:

- `subagentsService.list()` Returned `AgentsListResult.pluginAgents` Fields are coded as ** hard `[]`**(`subagentsService.ts:338`).
- Plugin management interface "Agendas" groups are always empty, even if the plugin package contains anent.

Objective: Jean `subagentsService.list()` Scanning plugins installed `agents/` Directory, Filling Instruction `pluginAgents` Resource projection and the generation of non-conflicting call names for running.

## Scope (matched with user)

- ** Do**: Discovery + Plugin Management Interface Display + Normal/Only nudity Run-time Projection.
- ** Not done**: non-physical copy to `~/.pixcode/agents`• Use of in situ scanning, when unloaded, disappears, with no name/old copy problem.

## Key structural facts (exploration findings)

- **UI is ready** without change:
  - `PluginsSection.tsx:114` Read `agentsResult.value.pluginAgents`.
  - `pluginManagedResourceGroups.ts:74-78` Pressed `agent.source === "plugin"` and `agent.path` It's coming down. `plugin.rootPath` The following is a list of the names of the names of the names of the names of the names of the entries.
  - `InstalledPluginManagement.tsx:46,54` Colour with i18nkey (angent) already available for grouping `settings.plugins.detail.component.agent` = "Agents", zh/en All of them.
- ** The contract is in place** without change:
  - `AgentSummary.source` Type already is `"user" | "plugin"`(`packages/shared/src/subagents-types.ts:3`).
  - `AgentsListResult.pluginAgents` Field Exists (same file) `:28`).
- **Single gap**: no one scanned the plugin package `agents/` Directory and Fill `pluginAgents`.
- ** Project style is "replicate" **: `skillsService` and `commandsService` Copyed one identical plugin and found the same. Helper()`PluginRootCandidate`,`readPluginConfigFromConfig`,`resolvePluginStorageRoot`,`scanOfficialPluginCacheRoots`,`readPluginManifest`/`findPluginManifestPath`,`parsePathList`,`resolveInside`,`DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS`,`PIXCODE_*_MARKETPLACE` Constant),** only `readInstalledPluginRoots`(`packages/services/src/plugins/installedPluginRoots.ts`) is shared module**. Agent Follow this: `subagentsService.ts` Copy the same discovery logic from the component directory `skills`/`commands` Replace `agents`.
- `subagentsService.ts` There are reusable angent parsing words: `collectAgentMarkdownPaths(rootPath)`(Support) `<name>.md`,`<name>/agent.md`,`<name>/index.md` Three Layouts) with `readAgentFrontmatter(content)`(Dissolved) name/description/color/model/tools/systemPromptCompatibility CRLF With Chinese colons.

## Programme

Change only one source file + test.

### 1. `packages/services/src/subagents/subagentsService.ts`

**(a) Copying plugin found helper** `skillsService.ts` / `commandsService.ts` Private realization:

- `readCliConfigFile()`,`readPluginConfigFromConfig(config)` — Reading CLI Plugin Configuration in Configure (`enabled`,`dirs`,`storageDir`,`enabledPlugins`).
- `resolvePluginStorageRoot(storageDir)`,`resolveConfigPath(path)` — Parsing plugin storage root.
- `scanOfficialPluginCacheRoots(pluginStorageRoot)` \_Scan under official marktplace Cache `<plugin>/<version>` Table of contents.
- `readPluginManifest(rootPath)` / `findPluginManifestPath(rootPath)` — Compatibility `.pixcode-plugin/plugin.json`,`.claude-plugin/plugin.json`,`.codex-plugin/plugin.json` Three manifest, retreating at the same priority level; Manifest needs to read `name` and `agents` field.
- `parsePathList(value)`,`resolveInside(rootPath, rawPath)` — parsing the most `agents` Fields are path lists and prevent directory escape (absolute path or `..` Cross-border returns `null`).
- `DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS`,`PIXCODE_OFFICIAL_PLUGIN_MARKETPLACE`,`PIXCODE_INLINE_PLUGIN_MARKETPLACE` constant.
- Reuse existing shared modules `readInstalledPluginRoots(pluginStorageRoot)`(Reading) `installed_plugins.json`).

> Achieving attention: These helper are in skills/commands Two already exist, and this time the third to subagents are reproduced in the established style of the project, without the appropriate extraction of the public module (avoiding unconnected re-engineering). `PluginManifestSummary` The shape in this document is `{ name: string; agents?: unknown }`.

** (b) Add `resolvePluginAgentRoots({ manifest, rootPath })`** (Alignment) `resolvePluginSkillRoots`):

- Take it. `manifest.agents` I'm sorry. `parsePathList` + `resolveInside` Resolves the list of root directories.
- If not stated `agents` Fields`manifest.agents === undefined`) and the default directory `<rootPath>/agents` Exists, back to the default directory (with skills) `<rootPath>/skills` # Back to the same thing #

** (c) Add `discoverPluginAgents()`** (Alignment) `resolvePluginSkillRootDescriptors`):

1. (a) Read plugin configuration; `enabled === false` Go straight back. `[]`.
2. For assembly candidate plugin root: inline()`config.dirs`+Official Cache()`scanOfficialPluginCacheRoots`) + Installed (`readInstalledPluginRoots`).
3. Read every candidate, press `<name>@<marketplace>` (b) Heavy weight; Press `config.enabledPlugins[pluginId] ?? (defaultEnabled || DEFAULT_ENABLED_OFFICIAL_PLUGIN_IDS.has(pluginId))` Determines to be enabled, skipping is not enabled.
4. For each agent root directory of the enabled plugin, reuse `collectAgentMarkdownPaths` + `readAgentFrontmatter` Parsing `AgentSummary`:
   - `source: "plugin"`
   - `scope: "user"`
   - `path`: authentic absolute path of anent markdown (UI is attributed to the plugin accordingly) rootPath,** must be the true path under the plugin**)
   - `id`: `plugin:<Plug-in name>:<agentname>`(with user angent) `user:<name>` Distinguishing, avoiding id crashes)
   - `name` / `description` / `systemPrompt` / `color` / `model` / `tools`\_Other Organiser
   - `enabled: true`
5. Ignores this article when a single agent reads failed (the error of aligning the user angent).

** (d) Modification `list()`**:

- Existing `discoverUserAgents(...)` Called after `discoverPluginAgents()`.
- Regular name always enters `agents` and `pluginAgents`; Naked names only enter when there is no conflict `agents`.
- `pluginAgents` Returns only the normative resources of a single document and cannot contain a nudity name for running.
- Users, workspaces and built-in angents will be given preference for nud names; Keeps the plugin code name and output diagnostics in case of conflict.
- Settings > Subagents not plugins `agents` and norms `pluginAgents`, avoid repetition of aliases.

### 2. `packages/services/test/subagentsService.test.ts`

References `packages/services/test/skillsService.test.ts` , and then select the text(s) of the text(s). HOME Write. `installed_plugins.json` Write. `.pixcode-plugin/plugin.json` or `.claude-plugin/plugin.json`):

- **Agent**: make a belt found to have a plugin installed `agents/foo.md` Installed Plugin (with frontmatter) + `installed_plugins.json` I'm sure. `list().pluginAgents` Including ant, and `source === "plugin"`,`path` Point to this document, `name`/`description` From front matter.
- **Resource/Run-time projection separation**: asserted `list().agents` It also contains the norm name and the only nudity name, and `list().pluginAgents` Only one normative name is included for the same document.
- ** Set pages do not repeat**: Settings > Subagents render only one line of standard plugin resources when service returns the above two projection.
- ** Unenabled plugin not produced**: plugin in `enabledPlugins` Medium `false` I don't think so.`pluginAgents` Does not contain ant.
- **manifest statement path**: manifest writing `"agents": "custom-agents"` The claim that the scan is... `custom-agents/` Not Default `agents/`.
- ** user agent priority**: user directory and plugin have a common name angent, claiming that the name in the result is from the user(s)`source === "user"`), the same name of the plugin was skipped.
- ** Default directory retreat**: non-declared `agents` Field but exists `agents/` The directory can be found.

## Error Handling

- Configure Missing / `installed_plugins.json` Not available/ unread: reuse existing helper `try/catch` Back off, back off, no throw.
- Single anent markdown reading or parsing failed: ignores the article without affecting other angents.
- From the directory escape `agents` Path crossing: `resolveInside` Back `null`, the path was discarded.

## Nothing. YAGNI)

- Do not change the angent file format or subagent execution protocol.
- No change i18n, no extension `AgentSummary` / `AgentsListResult` The contract.
- No Physical Copy to `~/.pixcode/agents`.
- Do not find plug-in helper as a public module (maintenance with skills/commands The same "replicate" style.

## Authentication

Run before changes are completed `npm run lint` and `npm test`(at least override) `packages/services` . The subagents test.
