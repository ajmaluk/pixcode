# Bot State/Cache V2 Migration design

## Background

Bot is currently in use `bot-state.json` Save running state and draft selection, use `bots-model-cache.json` Maintain model supplier caches. Model supplier configuration has been relocated to `config.json` After that, Bot could still be old state/cache Read history provider id or old model snapshot, resulting in `/model` You can see the old when you show the current model. `providerId/modelId`, however, the selection of the supplier was prompted by the fact that no model supplier was found.

`model-providers.json` Present `config.json` The logic of migration. Bot's. state/cache The programr configuration migration should not be re-established, but should be reused `modelProviderService.getAll()` Gets the authoritative programr data after migration, and upgrades Bot's own running state and cache to a new file.

## Objective

- Add `bot-state.v2.json` and `bots-model-cache.v2.json`.
- A new version of Bot gives priority to reading and writing v2 files.
- Read old only when v2 files do not exist `bot-state.json` and `bots-model-cache.json` as migration input.
- The old document will not be modified or deleted after migration, and the old version will continue to work according to the old logic.
- Bot provider/model Quick! `config.json` The migrationd provider data is the same.
- Avoids to continue keeping draft Model that cannot be parsed in the new provider structure.

## Non-target

- Do not merge the Bot run state `config.json`.
- Do not change old `bot-state.json`,`bots-model-cache.json` or `model-providers.json` is the logic of writing.
- Do not change the semantics of the Bot command, the authorized model, the workspace selection rules or the third-party platform adaptor protocol.
- Do Not Move or Exposure API key; Bot Model Cache still saves only non-sensitive fields that can be used to select displays.

## Documents and Versions

`bot-state.v2.json` The top structure consists of:

- `version: 2`
- `migratedAt`
- `source?: { stateUpdatedAt?: number }`
- `bots` v2 pattern of existing bot state

`bots-model-cache.v2.json` The top structure consists of:

- `version: 2`
- `updatedAt`
- `migratedAt?`
- `source?: { cacheUpdatedAt?: number }`
- `providers`: From `modelProviderService.getAll()` De-sensitization. provider/model Photos
- `modelIdRemaps?`: Only save the migration to prove that the only old model can reach the new model map, to facilitate the state migration reuse

The v2 cape list is not a direct copy of the old cape. The old carche is used only as a support input to understand whether the old draft Model or the old cache item can also be mapped to the new provider.

## Migration process

Bot service loads sequentially when initialised:

1. If v2 state/cache Both exist and schema is valid, using v2 files directly.
2. If any v2 file does not exist, read the corresponding old file as a read-only migration input.
3. Call `modelProviderService.getAll()` Gets the current authoritative provider list. Call continued to be called `model-providers.json -> config.json` There is a logic of migration.
4. Generate `bots-model-cache.v2.json`:
   - From the list of current authorities;
   - Filter sensitive fields;
   - (b) Recording the time of the migration;
   - Yes, old. provider/model Generates the only verifiable map.
5. Generate `bot-state.v2.json`:
   - Keep workspace, active task, pending missions, platforms offset, reply Mode, Mode, thoughtLevel non-provider fields;
   - Yeah. `draftOptions.model` Implementation provider/model Verification and migration;
   - Clears the draft model when matching failed or there is a ambiguity, and returns Bot to the security of the unselected model.
6. Follow-up on a read-and-write-only v2 file, no longer old state/cache.

## Model migration rules

When moving draft Model, treat it in conservative order:

1. If it's old, `providerId` Exists in the authoritative provider list, and `modelId` Still belongs to the provider, directly retained.
2. If... `providerId` No, but the old carche can provide the program name, and `(provider name, modelId)` Only one provider is matched in the authoritative provider list and moved to that provider id.
3. If the old value only contains modelId, and should modelId Only once in the authoritative provider list can you move to that provider.
4. Other cases are considered to be unsafe and cleared and recorded once `warn` Log.

There's no blurry matching here, no speculation on a similar name, nor is it because... modelId The same but multiple provider hits and randomly selects.

## Compatibility and Rollback

- The old version could continue to use the old version after the new version of the v2 document; As the new version will not modify the old document, it will not undermine the old version's reading.
- If the user rolls back to the old version, the old version does not see the v2 file and will continue to read the old one. state/cache.
- If the v2 file is corrupted, the new version can regenerate the v2 file from the old file and the current provider configuration; If old files are damaged, press empty state/cache Start.
- Remove the v2 file triggers a removement, but does not restore the old file that is no longer valid provider/model.

## Log

The migration only records low frequency life cycle logs:

- `info`: v2 files are missing and move and move complete.
- `warn`: Old state/cache Read failed, v2 schema invalid, draft mode cannot safely migrate.
- `error`: v2 file writing failed and Bot cannot continue loading state.

Log service level `createServiceLogger(scope)`, No Record API Key or complete protocol.

## Authentication

Add Bot service storage/movation single survey coverage:

- V2 files are preferred to v2 when they exist, without reading old files as authoritative data.
- V2 From Old When File Does Not Exist state/cache Moves, and only v2 files are written.
- providerId/modelId Keep draft Model while still in force.
- providerId Change but name + modelId Moves draft mode on the only match.
- Clears the path when multiple provider matches or cannot match.
- Model Cache projector from `modelProviderService.getAll()` Not the old cache straight copy.
- Migration output does not contain programvider API key.

Implementation upon completion:

- Related Bot migration single measure
- `pnpm typecheck`
- `pnpm lint`
