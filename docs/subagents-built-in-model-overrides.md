# Subagent Model and Reasoning Effort Overrides

> Current ruling (2026-09-08, Todo88/96/97): when actively selecting a model, fill in that model's highest level; historical missing levels get no default backfilled. Candidates and capabilities come only from the target Environment's Selection View, without dual-source backfilling from App metadata/catalog. The historical acceptance below concerning early "default levels" and "catalog reconciliation" follows this note and the current coverage matrix and cannot be used to restore old abstractions.

## Goals

### Todo103 G04-A: Staging availability behavior migration

- Retain `5161e0914f`'s user behavior: when the original model no longer exists among explicitly ready candidates, the custom edit trigger shows "Select model";
  the list badge may still show the original model name, the original draft/Markdown is not cleared, the historical model is not added back to candidates, saving is disabled, and reasoning hides.
- Loading/error/unavailable does not equal model invalidation; it is not used to rewrite the original intent or claim the new list is ready.
- Candidate updates follow `useModelSelectionServiceView`'s first read and notifications; `useModelProviders`,
  Family selected-key, App metadata/catalog dual sources, or extra Registry delivery on page entry are not reintroduced.
- Even when Start and Individual share an endpoint and have same-named models, they are isolated by Provider ID; Start's dynamic list cannot flow into
  Individual/API Key, and Individual's same-named model cannot swallow the Start model. This is guaranteed and regression-verified by the existing Account Overlay / Resolver.
- Acceptance: SU missing-model trigger and original-selection retention, shared-hook updates and re-entry, and Resolver same-address member isolation;
  SE-03 deletes a member in a real window and then checks the trigger, dropdown, disabled saving, and unchanged file bytes.
- The old "Custom editing still shows the original model name" below is superseded by this section; historical metadata/catalog reconciliation notes do not serve as this round's wiring basis.

Settings allows users to configure persistent models and reasoning effort for the built-in `general-purpose`, `Explore`, custom subagents, and plugin-bundled subagents. A local integrated session reads Host configuration at the start of a new parent context and fixes this round's definitions, and `Agent` and terminal `SendMessage` use those definitions. The standalone CLI and remote workspaces keep their startup configuration sources. For details, see the [configuration refresh contract](./subagent-runtime-refresh.md).

## Non-goals

### Todo103 G04-B: Current architecture integration contract for plugin overrides

The behavior from source `dbb3ec0ce8` is retained, accepted in three parts: B1 override storage/loading, B2 official plugin discovery, and B3 shared UI and store refresh.

```text
Plugin Markdown default Selection (read-only)
                        |
User agents-state.json plugin override -- overrides the whole Selection by stable agentId
                        |
             Canonical-name profile + bare-name alias
                        |
           Todo99 explicit valid selection resolution
                        |
               Fix this child's Model
```

- The new write field `pluginAgentModelSelectionOverrides`: stable agentId → complete ModelSelection.
  The agentId remains `plugin:<name>@<marketplace>:<lowercase agent bare name>`, without a version.
- Service/RPC saves once with `{agentId, modelSelection?}`, sharing the same state write queue and atomic write entry,
  without splitting model/thoughtLevel into two saves and without depending on the current connection or candidate list to decide persisted content.
- Clearing an override deletes the whole Selection; specifying a new model without a level cannot inherit the plugin's original model's level.
  With no override, the plugin's original Selection is returned; a running fixed model is not changed; a local new parent context reapplies the latest override.
- The staging source's plugin dual maps are converted once only at the existing `migrateSubagentStateFile` storage import boundary,
  using the already-existing offline Provider mapping; the formal reader reads only the structured map. When the new map exists (including empty/corrupt), the old maps are not read back.
  This is not compatibility with this branch's unpublished erroneous Markdown intermediate format and adds no other migration or account query flow.
- Bootstrap reuses the already-awaited user state load result to inject the plugin loader, adding no synchronous disk reads.
  Canonical names and aliases apply overrides before the same expansion; residual overrides for nonexistent/renamed plugins do not affect other agents.
- Built-ins and plugins share the in-row model control, with active model selection still taking the highest level; a save failure rolls back the draft, while a refresh failure after a successful save does not roll back.
  Plugins do not open prompt/tools editing, deletion, or single enable/disable and do not write project/plugin Markdown. The same responsive control is used on desktop/narrow screens.
- Official cache backfill discovery obeys installation-record priority, explicit disable/suppression priority, and valid manifest version selection, and cannot resurrect uninstalled plugins through backfill discovery.
- Store automatic refresh is separately verified by that source's throttling/concurrency deduplication behavior; installation, source, state, and presentation caches are not mixed into one state.
- B1 acceptance: shared migration new/old authority, Host complete-combination save/clear/concurrency, identical Agent canonical-name and alias overrides,
  model-only not reusing the old level, isolation between different plugins, and unchanged plugin files; B3 finally uses real Settings and cold start to execute the closed loop.
- B2 wiring: default-enabled IDs move to the shared marketplace contract, reused by the three resource entries; this includes the currently explicitly default-enabled
  computer-use (missing from the upstream four-item list), mechanically compared with CLI definitions. Directory scanning goes in a Node-only shared entry,
  without adding Subagents/Skills/Commands imports of Plugins-domain concrete implementations; other resource discovery mechanisms are not refactored.
- B2 acceptance: default built-ins without installation records are visible; non-default/explicitly disabled/suppressed ones are invisible; the newer of old/new valid versions is chosen,
  name-mismatched manifests fall back, and temporary/backup directories do not participate; installation records take priority and disabled records are not resurrected by cache fallback.
- Settings' `settingsUserOnly` still lists only user/built-in manageable items without reading project files; but `pluginAgents`
  must return a read-only resource projection of local plugins, otherwise the shared override control is never reachable on the user page.
  This does not add plugin aliases to the user edit list or extend automatic migration directories.
- Cold-start plugin seed may lag the first file-list read. Reuse the settings page's existing plugin inventory initialization,
  with the user page selecting an available local workspace as the call context with explicit user scope; after initialization completes, refresh the resource list.
  The first user/built-in list does not wait for plugin initialization, and failure does not clear the list; page switches/unmounts discard late callbacks, without relying on delays or polling.

- Editing a built-in agent's name, description, system prompt, tools, permissions, or deletion state is not allowed.
- Disabling a built-in agent is not allowed.
- No workspace-level built-in override is added.
- The workspace subagent edit scope is unchanged; plugin subagents open only model and reasoning effort overrides, not name, description, prompt, tools, deletion, or single enable/disable.
- No `Agent` tool invocation-level model or reasoning effort override is added.
- Running parent contexts and children keep their original configuration, taking effect at the next parent context after saving.
- The message-flow boundaries of desktop continuous and mobile `/remote` replayable are unchanged.

## Default behavior

- Without an override, `general-purpose` inherits the parent session's main model.
- Without an override, `Explore` inherits the parent session's main model, like `general-purpose`.
- Clearing an override restores the above default behavior.
- When an explicit model has no `thoughtLevel` configured, the target model's default reasoning level in the current catalog is used.
- When no model is explicitly configured, `thoughtLevel` is not applied separately, and the parent runtime's provider options continue to be inherited.

## Storage format

Custom subagents save an optional `thoughtLevel` in Markdown frontmatter:

```yaml
model: custom:custom-openai:gpt-5.4
thoughtLevel: high
```

Builtin subagents save a complete structured Model Selection in the existing state file:

```json
{
  "disabledAgentIds": [],
  "builtInModelSelectionOverrides": {
    "general-purpose": {
      "providerId": "custom-openai",
      "modelId": "gpt-5.4",
      "options": { "reasoningLevel": "high" }
    },
    "Explore": {
      "providerId": "custom-openai",
      "modelId": "glm-5.2",
      "options": { "reasoningLevel": "max" }
    }
  }
}
```

An absent key means there is no corresponding override. A Builtin's model and reasoning level must be written together through one service call; clearing the model deletes the whole Selection. The published old dual maps are imported and persisted only at the shared Node migration entry, and the formal reader reads only the new map; an empty or corrupt new map must not read back the old maps.

State files are stored per device: a remote device reads `v2/agents-state.json` under the remote storage root, independent of the local machine. Local Builtin overrides can be pushed to the remote through data sync (pushing only items with overrides, without clearing remote overrides), under the rules in [Data sync](remote/data-sync.md) "Subagents". Plugin subagent overrides are not synced.

### Todo97: In-place migration of user Markdown

```text
Old model value in the user directory -> offline Provider replacement -> persisted to the original file
                                               |
Project/plugin original files (not migrated) -----------------------+-> formal codec -> internal ModelSelection
```

- Host and standalone Agent initialization reuse `migrateUserSubagentMarkdown`, checking only `.md` / `.markdown` files directly under the `agents/` root of their respective data directories, consistent with the custom Agent loading scope; subdirectories are not traversed, including historical CLI install directories. Projects and plugins are not automatically written, and symlinks and read-only files are not rewritten.
- Only the frontmatter's old Provider value is replaced, retaining the model, level, comments, body, unknown fields, line breaks, and file permissions; the whole serializer is not called for automatic migration.
- Formal Markdown reads and writes only the string `model` and `thoughtLevel` and is not compatible with the unpublished `modelSelection` intermediate field. IDs containing separators use the existing custom encoding to guarantee round-trips.
- The ordinary reader no longer temporarily maps out-of-scope old Providers to new accounts; it retains explicit identity and follows execution validation. No new automatic account-switching protocol or parent-model fallback is added.
- Regression acceptance: CLI first load and reload migrate only user-root files; old-format files in user subdirectories are not read, rewritten, or loaded, and project and plugin files remain as-is.
- For details, see the [Global Selection audit](working-memory/provider-refactor/research/todo97-selection-storage-audit.md); the Wiki's read-time write conflict remains pending adjudication and is not counted as complete.

## Runtime semantics

```ts
type BuiltInSubagentName = "general-purpose" | "Explore";
type BuiltInSubagentModelSelectionOverrides = Partial<Record<BuiltInSubagentName, ModelSelection>>;
```

Bootstrap reads state at startup; the local integration entry updates built-in profiles' model / thought level overrides from Host in-memory state at a new parent context. Overrides explicitly passed in startup configuration take precedence over disk configuration; if startup configuration replaces an agent's model without providing a thought level, that agent does not inherit the old model's thought level from disk.

The `Agent` tool's provider-visible input provides no `model` or `thoughtLevel` parameters, and no invocation-level override exists. An ordinary session's child runtime reads the finally resolved `AgentProfile`:

- When the profile configures no model, it inherits the parent session's main model and provider options.
- When the profile configures a concrete model without a thought level, provider options are generated at that target model's catalog default level.
- When the profile also configures a thought level, that level must first be confirmed to belong to the target model, then the main runtime's reasoning resolver is reused to generate provider options; illegal values are rejected directly and cannot fall back to a default or neighboring level.

When an idle task provides `turnExecutionModel` for this round's foreground child, that snapshot overrides the profile's model, thought level, provider options, and model limits; at that point the profile thought level is not validated or applied. The snapshot takes effect only in the current turn and is not persisted, and later ordinary calls restore the profile semantics above; background children continue to be rejected by the idle-task boundary.

The old `Agent.model` field already persisted in historical messages undergoes no data migration; at later execution it is discarded as an unknown field and cannot override the current profile.

Custom / workspace profiles' existing loading, naming priority, and model fields are unchanged. Plugin profiles' naming priority is unchanged; at bootstrap, loading plugin agents reads the same state file and injects model / thought level overrides by id into both the canonical-name profile and the bare-name alias profile, retaining the md-declared model on a miss.

## Plugin subagent discovery scope

Settings and runtime must see the same batch of plugin subagents. The runtime loads both marketplace-installed plugins and built-in official plugins through plugin resolve; services' `discoverPluginAgents` formerly read only `installed_plugins.json`, causing built-in official plugins (such as `document-skills`' `judge`) to be invisible in Settings. After the fix, services additionally scan `<cli storage>/plugins/cache/pixcode-plugins-official/<name>/<version>/`:

```text
installed_plugins.json records ──────────────┐
                                          ├─> Deduplicate by pluginId (installation records first)
cache/pixcode-plugins-official/<name>/<ver> ┘        │
   Version directories take the first usable directory in numeric-aware descending order            ▼
   Skip .backup / .seed-lock / .tmp- directories     Enable determination:
                                              enabledPlugins[pluginId]
                                              ?? Default-enabled set (shared with skills/commands)
                                              and not in suppressedBuiltins
```

An official plugin's `pluginId` is `<manifest.name>@pixcode-plugins-official`, consistent with the CLI `PluginMetadata.id`, so override keys align on both sides.

## Explore tool surface

`Explore`'s allowed tools must be judged by the final effective child model for the embedded-search branch. Without an override, the tool surface cannot continue to be computed from the old `lite` default.

## UI semantics

In the Settings Subagents list:

```text
Subagent Settings
                                      |
                                      v
Target Environment ModelSelectionService.getView()
                                      |
       +--> provider/model candidates
       `--> reasoning option specs
```

The Subagent settings page reads only the target Environment's Model Selection View. A remote Workspace reads the remote View directly and
a local Workspace reads the local View; the page does not compare the App snapshot with the workspace catalog and does not trigger Registry delivery.

- Built-in agents and plugin agents show model controls; both share the same control and save-on-change semantics. A plugin agent's default-item copy likewise expresses "Inherit default", meaning it falls back to the plugin md-declared model, and inherits the parent session's main model when the md declares none.
- When a built-in or custom agent's explicit model supports reasoning, the main input box's `ThoughtLevelCycleControl` is reused to the right of the model control.
- The effort loading gate aligns with Draft: the target model's Option Spec in the Selection View is the sole capability source; the page does not read Session `configOptionsStatus` and does not complete it from another Environment's metadata.
- Provider/Model identity uses `providerId + modelId`; display-state variants create no second model identity.
- When the target Environment is not yet ready, loading shows; a read failure shows an error and allows explicit retry, without using an old Registry Snapshot or the local View as a remote fallback.
- The effort control shows loading only while the catalog will still arrive (first read in progress, waiting for a remote connection). On read failure or when the target has no model catalog (a remote device's "User"), the catalog does not become ready on its own: it shows "Reasoning level temporarily unavailable" without spinning; stored model / `thoughtLevel` values keep their original values, are not judged illegal, and do not block saving.
- A missing reasoning Option Spec or empty levels mean the current model has no selectable reasoning levels; non-empty levels are that model's legal set.
- When the user selects a different model, the in-memory explicit `thoughtLevel` is cleared synchronously; reselecting the same model is a no-op.
- When a concrete model has no explicit `thoughtLevel` configured yet, the control may display the catalog default level, but the displayed value does not equal a persisted override. The Select's real selected value is always the current effective level, keeping keyboard focus and accessible selected state consistent; explicit state is maintained independently. Saving without the user operating the effort control continues retaining `thoughtLevel: undefined`; when the user reconfirms the current effective level or selects another legal level, the selection must be written into the draft and persisted.
- `inherit` or models not supporting reasoning show no effort control.
- When the Selection View explicitly gives non-empty levels, a writable control renders; with an empty array or missing Option Spec the control hides, without backfilling from an old catalog or App-local metadata.
- When a historical effort does not belong to the current model, the original value and an error show and custom saving is blocked, without automatic mapping to the first level; a builtin can be corrected by selecting a legal level or switching models.
- After a saved concrete model is deleted from the current candidates, opening the menu shows only current candidates without adding the historical model back; because the target model's capability is now unavailable, the effort control hides. The Builtin trigger shows a "Select model" prompt; the Custom list badge retains the original model name, and the edit form trigger shows a "Select model" prompt. The Custom form continues retaining the original model / `thoughtLevel` as unsubmitted state and blocks saving until the user reselects an available model; merely opening the edit page cannot rewrite the original Markdown. This rule changes only the model trigger's presentation, not candidate sources, validation, saving, or runtime semantics.
- Built-in agents and plugin agents show no edit, delete, enabled switch, prompt editor, or tools editor; plugin rows are not clickable into a form.
- `general-purpose`'s default-item copy expresses "Inherit default".
- `Explore`'s default-item copy expresses "Inherit default".
- Builtin / plugin model / effort save atomically through one call, disabling both controls during the write; a write failure restores the previous combination and shows a toast. Write success is the commit point, and a later list-refresh failure cannot roll back the persisted combination.
- Custom saving directly overwrites the Markdown with the current `{ model, thoughtLevel }`; when `thoughtLevel` is `undefined`, the old field is deleted.

## E2E criteria

Tests must not use `workspace/updateProviderRegistry` as a Subagent configuration reconciliation step.

Desktop E2E verifies real-window editing and cold-start effectiveness:

1. Modify a builtin model / effort in Settings and check the complete combination in `agents-state.json`.
2. Modify a custom model / effort in Settings and save, checking the Markdown frontmatter; after switching models, confirm the old effort is deleted.
3. Inject an illegal historical effort, confirm an error shows and saving is blocked, and that selecting a legal level corrects it.
4. After cold start, trigger a child request through the `Agent` tool and confirm the provider-visible model and reasoning parameters come from the profile configuration, with the parent request unaffected.
5. An `Explore` child request exposes no write tools.
6. Even if the provider returns a historical version's `Agent.model` parameter, it cannot override the current profile model.
7. For `claude-opus-4-8`, whose reasoning App metadata does not declare, both the main input box and builtin/custom Subagents must display the runtime catalog's `low/medium/high/xhigh`, verified through raw provider requests and model-io for parent/child effort isolation.
8. When Settings selects only a reasoning model without operating the effort control, check that builtin state adds no thought-level key and custom Markdown frontmatter adds no `thoughtLevel`; simultaneously confirm the control still displays the target model's catalog default level.
9. After Custom saves model A with an effort, delete A from model provider settings, then reopen that Subagent's edit page; check that the model control shows a "Select model" prompt, the dropdown excludes A, the effort control hides, saving is unavailable, and the original Markdown was not automatically rewritten.
10. After account provider login, while the workspace catalog still lacks the Coding Plan, first confirm effort can display immediately from App metadata, then independently wait for background reconciliation to write the target model and `high` / `max` into the runtime catalog.
11. After the user claims the Start Plan and enters Subagents, the model group first shows Start; after the user switches back to Individual in model provider settings and re-enters Subagents, the model group must show Individual candidates. UI unit tests additionally verify the same connection-key pipeline switching to Team.

Settings CRUD uses an independent E2E without provider requests to verify save artifacts, not chained into the same case as the child runtime scenarios above:

| Scope / type              | Create                               | Edit                       | Post-save acceptance artifact                                                                       |
| ------------------------- | ------------------------------------ | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Builtin `general-purpose` | Not supported by the product, pruned | Covered                    | The atomic model / effort combination in `agents-state.json`                                        |
| Builtin `Explore`         | Not supported by the product, pruned | Covered                    | The atomic model / effort combination in `agents-state.json`                                        |
| Custom user               | Covered                              | Covered (including rename) | The complete frontmatter, body, and old-path deletion of `<user-data>/agents/<name>.md`             |
| Custom workspace          | Covered                              | Covered (including rename) | The complete frontmatter, body, and old-path deletion of `<workspace>/.pixcode/agents/<name>.md`    |
| Plugin                    | Not supported by the product, pruned | Covered                    | The atomic model / effort combination by agent id in `pluginAgent*Overrides` in `agents-state.json` |

This E2E consumes only existing model/capability projections to drive controls; it sends no prompt, does not restart to verify children, and does not modify the CLI or model resolver. Custom user and workspace share the form and service serializer but verify the two actual on-disk directories separately.

"Displaying only the default level without operating effort" uses an independent case, avoiding masking by a later explicit effort selection in the same flow; that case simultaneously checks the final file artifacts of builtin `agents-state.json` and custom Markdown.

Settings saving and override clearing are covered by UI/service unit tests. SHR01-SHR03's real Desktop E2E verifies an existing session's next-round spawn, failed-child recovery, and same-round retention of the old configuration; see [Configuration refresh acceptance](./subagent-runtime-refresh.md).

## Acceptance

- Built-in agents in Settings have model controls.
- Built-in agents in Settings still have no edit, delete, or disable entries.
- Subagents of built-in official plugins (such as `document-skills:judge`) and marketplace plugins in Settings are all visible with model controls; plugin agents still have no edit, delete, or disable entries.
- After saving a plugin agent override, list/state echoes the override model by agent id; after cold start, child requests use the override model.
- After saving a `general-purpose` override, list/state echoes the override model.
- After saving an `Explore` override, list/state echoes the override model.
- Builtin/custom can save, echo, and clear reasoning effort.
- Without explicit effort, Builtin/custom explicitly selecting the currently displayed catalog default level can also write state / Markdown respectively; merely displaying the default without operating the control still adds no override.
- A model switch immediately clears the form's explicit effort; a provider catalog refresh does not clear it.
- Different models show only their own supported levels; when reasoning is unsupported the control hides.
- An unknown catalog and explicitly no levels cannot be conflated; loading/old payloads do not clear or misjudge historical effort.
- Illegal historical levels do not silently fall back or get saved.
- Clearing an override restores the default model.
- Runtime child requests use the override model and that model's corresponding provider options.
- Provider-visible `Agent` input contains no `model`, and a historical version additionally passing that field does not change the child model.
- `Explore` child tools are consistent with the override model's capabilities.
