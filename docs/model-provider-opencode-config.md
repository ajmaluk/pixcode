# Model Provider OpenCode Config

## Status

> Historical implementation note, superseded by the Provider Refactor Config/Registry/ModelFactory design. The
> `config.json`, Runtime Model, and Registry Snapshot distribution in this document are only for understanding pre-migration code, not current facts.
> See `docs/working-memory/provider-refactor/design/` for the current design.

That historical design once replaced the `pixcode.model-providers.v1` catalog and `model-providers.v2.json` store, and was subsequently replaced by
the current `.pixcode/v2/provider_config.json`, PixCode Built-in Release, and per-Environment own Registry design.

## File Boundaries

| File                                               | Semantics                                                                                                                  |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `~/.pixcode/v2/config.json`                        | Authoritative source for app model providers, containing the `provider` field (see Provider Schema).                       |
| `~/.pixcode/v2/model-providers.json`               | One-time migration source; only valid legacy content is read, and the original file is retained unchanged after migration. |
| `~/.pixcode/v2/model-providers.v2.json`            | Completely ignored; not read, not deleted, not migrated.                                                                   |
| `~/.pixcode/cli/config.json`                       | Config file used by the standalone CLI; does not participate in app provider migration.                                    |
| `models_catalog_china_llm_pixcode_2026-06-03.json` | Model metadata completion source when migrating legacy `model-providers.json`.                                             |

When `config.json` already exists and contains a valid `provider`, do not overwrite the user's new config with legacy files.

## Provider Schema

The Provider structure is compatible with the opencode config provider shape and aligns toward the agent's provider definitions.
When PixCode writes back, it no longer writes a top-level `$schema`, nor the `pixcode` extension object, provider top-level
`api`, `npm`, `endpoints`, and other internally derived fields. Request addresses are written only in `options.baseURL`.

Provider transport type uses `kind`:

```jsonc
{
  "provider": {
    "deepseek": {
      "name": "DeepSeek",
      "kind": "openai-compatible",
      "options": {
        "apiKey": "sk-...",
        "baseURL": "https://api.deepseek.com/v1",
      },
      "models": {},
    },
  },
}
```

Migration compatibility rules:

- When reading legacy files, a top-level `$schema` is still accepted and removed on write-back.
- When reading legacy files, provider top-level `api` is still accepted, only as the default source for `options.baseURL`.
- When reading legacy files, `npm` is still accepted and converted to a `kind` without the `@ai-sdk/` prefix.
- When reading legacy files, provider/model `pixcode` extension objects are still accepted.
- When `config.json` already has `kind` or `options.baseURL`, runtime follows the new structure fields;
  residual `endpoints`, `apiFormat`, `defaultKind`, `pixcode` serve only as migration input when new fields are missing.
- On write-back, uniformly remove provider top-level `api`, `npm`, `endpoints`, `apiFormat`, `defaultKind`,
  `providerMappings`, `createdAt`, `updatedAt`, provider/model `pixcode` extension objects, and
  legacy `pixcode*` prefix keys in `providerMappings`.
- Fields needed internally by the app such as `endpoints`, `apiFormat`, `defaultKind` are derived when storage reads in from
  `kind + options.baseURL`.
- Settings page Base URL input and `options.baseURL` read/write must preserve path segments configured by the user; do not automatically delete `/v1`,
  `/responses`, `/chat/completions`, and other suffixes because `kind` is `openai` / `openai-compatible` / `anthropic`. Historical catalog / legacy endpoints may continue
  compatible normalization of "complete operation URL -> runtime base URL" during migration, but must not apply to current user input.
- PixCode's own built-in/plan providers currently uniformly use the `anthropic` runtime, no longer using model-level
  `kinds` to express multi-protocol capability under a single provider.

## Model Schema

Models continue to retain the following main fields:

- `name`
- `reasoning`
- `limit`
- `modalities`
- `options`
- `headers`

`reasoning` faces the UI, settings page, and PixCode Protocol, indicating whether the model supports thinking and displayable reasoning strength
tiers. The App only saves and distributes tier values, e.g., `high`, `max`; which fields in provider requests these values correspond to is maintained by
pixcode-cli, and the app no longer saves provider-specific `model.variants` in `config.json`.

```jsonc
{
  "deepseek-v4-pro": {
    "name": "DeepSeek V4 Pro",
    "reasoning": {
      "enabled": true,
      "variants": ["high", "max"],
      "defaultVariant": "max",
    },
    "limit": {
      "context": 1000000,
      "output": 384000,
    },
    "modalities": {
      "input": ["text"],
      "output": ["text"],
    },
  },
}
```

## Request Parameter Merging

The app side only projects provider, model, context/output limit, current thought level, and current model available
reasoning variants. Mapping of reasoning strength to provider options in a single model request is completed inside pixcode-cli,
not distributed from app config.

```text
provider.options
  -> model.options
  -> pixcode-cli generates provider request fields from selected reasoning level
```

`reasoning.variants` is the sole app-side source of the reasoning tier list. Historical `model.variants` is only accepted by the schema as legacy
config residue; after reading it does not generate app-internal provider patches, and is cleaned on write-back.

When reading `config.json.provider[].models[]`, `model.limit.context` and `model.limit.output`
are the standard sources. For compatibility with early test configs and historical residue, the read boundary also accepts top-level
`model.contextWindow` / `model.maxOutputTokens` as fallback; once re-persisted, still uniformly write back to
`model.limit.context` / `model.limit.output`, without continuing to spread top-level fields.

## Migration

Migration reads only from `~/.pixcode/v2/model-providers.json`. Two historical forms are supported:

1. Legacy bare array `ModelProviderConfig[]`.
2. Historically miswritten `{ schemaVersion, providers }` in the legacy file.

Migration rules:

- `id` -> `provider` map key.
- `name` -> `provider[id].name`.
- Default runtime protocol -> `provider[id].kind`, with values `anthropic`, `openai`, or `openai-compatible`.
- `apiKey` -> `provider[id].options.apiKey`.
- Default endpoint runtime base URL -> `provider[id].options.baseURL`.
- `headers` -> `provider[id].headers`.
- `models[]` -> `provider[id].models`.
- `contextWindow` -> `model.limit.context`.
- `maxOutputTokens` -> `model.limit.output`.
- `modalities` -> `model.modalities`.
- Legacy `reasoning.levels[level][kind]` -> `model.reasoning.variants`; provider-specific patches
  are no longer written to `config.json`.

When a model ID ends with `[1m]`, the App force-converges
`contextWindow` / `model.limit.context` to `1000000` during storage normalization, settings page save, and PixCode Protocol projection stages. This lets the settings page, desktop
continuous chain, mobile remote-control replayable recovery chain, and agent context meter use the same 1M denominator,
without being overwritten by 128k saved in legacy configs or smaller values manually entered by users.

Models in legacy `model-providers.json` often have only string ids, without `contextWindow`,
`maxOutputTokens`, `modalities`, `reasoning`, and other model facts. During migration, the local
`models_catalog_china_llm_pixcode_2026-06-03.json` completes missing metadata by model id;
for example `deepseek-v4-pro` obtains `contextWindow: 1000000` from the catalog, avoiding falling to the legacy
128k fallback value. `model-providers.v2.json` does not participate in reading or migration.

After successful migration, atomically write `~/.pixcode/v2/config.json` without modifying legacy files.

## App and Agent Boundaries

The App settings page reads/writes `~/.pixcode/v2/config.json` and projects:

- UI-compatible DTOs for settings page and chat page display.
- `PixCodeProviderRegistrySnapshot` for app services to resolve the currently selected model within this process.

The Agent's `--stdio` mode does not read app config files. It only consumes runtime
model config distributed by the app through the protocol: current provider, current model, context/output limit, current thought level, current model
available reasoning variants. Reasoning provider options needed to generate requests are maintained by pixcode-cli from tier values.
UI provider/model lists follow the app-side `modelProviderService` and do not depend on agent snapshots
returning complete catalogs.

The remote-control chain continues to obey shared-host attachment boundaries: mobile `/remote` does not start a separate
agent runtime for provider configuration, nor read the remote machine's own provider configuration.

## Verification

Must cover:

- When only `model-providers.json` exists, migration to `config.json.provider` succeeds.
- Written config does not contain a top-level `$schema`.
- Written providers use `kind` and do not contain provider top-level `api`, `npm`, `endpoints`,
  `apiFormat`, `defaultKind`, `providerMappings`, `createdAt`, `updatedAt`, and `pixcode`
  extension objects.
- Legacy string models complete `contextWindow` and other metadata from the local catalog during migration.
- When only `model-providers.v2.json` exists, no migration occurs, with results equivalent to having no legacy provider config.
- When `config.json.provider` already exists, it is not overwritten by legacy config, but is cleaned into the new schema.
- After saving a provider on the settings page, only `config.json` is modified.
- Agent `--stdio` initialization and `session/send` do not receive complete provider registries, only current model runtime config.
- UI model selection lists come from app provider data sources; agent snapshots only need to provide current model state.
- The standalone CLI remains affected only by `~/.pixcode/cli/config.json`.
