# CLI `pixcode plugins` Subcommands

> Status: Phase 1 MR1 (subcommand surface). Phase 2 MR2 will add `--plugin-dir` session-level plugin loading.

## Background and Goals

External tooling needs to automate plugin evaluation in headless mode inside Docker containers (built-in plugins plus the full PixCode official marketplace, with real models). Evaluation orchestration, task design, scoring, and credential injection all live outside; the CLI core only needs to guarantee that "the image can install the full plugin set, each run can select plugins, and results can be read in structured form". The stream-json event surface and the headless permission mode (yolo by default) are already sufficient; this change only adds the `pixcode plugins` subcommand tree. The commands support plugin installation, enabling/disabling, updating, and querying, and acceptance scripts use the public command contract.

## Command Surface

| Subcommand                                                                   | Behavior                                                                                                                         | Landing point                                                                                     |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `list [--json] [--available]`                                                | Lists loaded plugins (built-in + installed); `--available` appends the marketplace catalog                                       | `listPixCodePlugins` / `getPixCodePluginsOverview`                                                |
| `install <plugin>[@marketplace] [-s <scope>]`                                | A bare name installs only on a unique match across all marketplaces; multiple same-name matches error and require `@marketplace` | `installPixCodeMarketplacePlugin`                                                                 |
| `uninstall <plugin> [-s <scope>] [--keep-data] [--force]`                    | `--keep-data` deletes only the install cache and keeps `data/<plugin-id>`; in a non-TTY without `--force`, execution is refused  | `uninstallPixCodeMarketplacePlugin` (new `keepData`)                                              |
| `enable <plugin> [-s <scope>]` / `disable [plugin] [-a\|--all] [-s <scope>]` | `--all` disables currently enabled plugins one by one; `--all` cannot be combined with a plugin name or `--scope`                | `setPixCodePluginEnabled`                                                                         |
| `update <plugin> [-s <scope>]`                                               | First refreshes the owning marketplace catalog, then reinstalls from the same entry; preserves installedAt and user toggles      | New `updatePixCodeMarketplacePlugin`                                                              |
| `validate <path>`                                                            | Read-only validation of a local plugin directory / plugin.json / marketplace directory / marketplace.json                        | New `validatePixCodePluginPath` → adapters `validateLocalPluginPath`                              |
| `marketplace add <source> [--scope] [--sparse <path>]`                       | `--sparse` is repeatable and only takes effect for git/github sources (reuses the existing `sparsePaths`)                        | `addPixCodePluginMarketplace` (new `sparsePaths`)                                                 |
| `marketplace list [--json]` / `remove <name>` / `update [name]`              | Lists, removes, and refreshes known marketplaces                                                                                 | `getPixCodePluginsOverview` / `removePixCodePluginMarketplace` / `updatePixCodePluginMarketplace` |
| Alias `pixcode plugin ...`                                                   | Singular alias; behavior is identical to `pixcode plugins`                                                                       | `run.ts`                                                                                          |

## JSON Output Contract

Field names follow PixCode's existing naming; the structure is as follows:

- `list --json` outputs an **array** by default (no longer wrapped in `{cwd, diagnostics, plugins}`); each entry gains a `diagnostics` array containing only diagnostics whose `pluginId` belongs to that entry.
- `list --available --json` outputs `{ installed, available, diagnostics }`.
- The JSON of `install` / `update` / `validate` / `marketplace update` all carry `ok` and `diagnostics`; any `severity: "error"` diagnostic means `ok: false` and exit code 1.

## Parameters and Behavior Notes

| Item                                       | PixCode behavior                                                                          | Reason                                                           |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| scope values                               | `user` / `project` (project maps to the internal `workspace`); `local` errors immediately | PixCode has no local settings layer                              |
| `uninstall --force`                        | A non-interactive terminal without `--force` refuses to uninstall                         | PixCode's existing safety valve, retained                        |
| `marketplace add --scope` / `uninstall -s` | Only spelling is validated; behavior does not change                                      | Known marketplaces / install records are all Host User inventory |
| `marketplace add --sparse`                 | Variadic values are not supported; repeat `--sparse a --sparse b`                         | The global parser is strict `parseArgs`                          |
| `list --json` entry fields                 | PixCode's existing fields + `diagnostics`                                                 | Does not break existing consumers                                |

## Implementation Notes

- Subcommand flags (`--available`, `-s/--scope`, `-a/--all`, `--keep-data`, `--sparse`) are registered in the strict global parser in `run.ts`, collected into `PluginsCommandFlags`, and passed through without affecting other commands.
- `plugins-command.ts` uses the `BOOTSTRAP_EXPORTS` table to map CLI dependency names to bootstrap export names: tests inject fake implementations by dependency name, and production lazily loads bootstrap by export name.
- `update` adds no new adapter capability: `cacheMarketplacePlugin` overwrites an existing record in place and preserves `installedAt`, and `enablePluginsByDefaultInFileConfig` only fills in defaults for ids that were not explicitly declared, so an update never flips user toggles.

## Typical External Evaluation Usage

```bash
# Image build stage: install the full official marketplace
pixcode plugins marketplace update
pixcode plugins list --available --json | jq -r '.available[] | select(.installed==false) | .id' \
  | xargs -n1 pixcode plugins install

# Each task container: enable only the plugin under evaluation
pixcode plugins disable --all
pixcode plugins enable <plugin-id>
pixcode --prompt "<task>" --output-format stream-json
```

## Verification

- Unit tests: `apps/pixcode-cli/packages/cli/tests/plugins-command.test.ts` (subcommand routing, scope mapping, `--all` mutual exclusion, `--keep-data` pass-through, JSON shape, `plugin` alias and flag collection).
- Real smoke test (2026-09-14, isolated `HOME`/`PIXCODE_DATA_BASE_DIR`/`PIXCODE_STORAGE_DIR`, ZAPI GLM-5.3-Highspeed): `marketplace list` → `marketplace update pixcode-plugins-official` (8 → 27 entries) → `list --available --json` → `install lark-cli` → `plugin disable --all` → `enable lark-cli` → `update lark-cli` (already up to date) → `--prompt` asks to load lark-cli's setup skill, and stream-json shows `tool.updated` with `toolName: "Skill"` and `skill: "lark-cli:setup"`, and the turn completes normally → after `uninstall lark-cli --keep-data --force`, `data/lark-cli@…` is retained and the cache record is removed → `validate` returns 0 / 0 / 1 respectively for a bundled plugin directory, a plugin.json file, and a nonexistent path.
- Smoke-test pitfall: the headless default model only reads `config.defaultModelSelection` in `~/.pixcode/v2/provider_config.json`, and it must include `options.reasoningLevel`; otherwise it silently falls back to the first provider's first model.
