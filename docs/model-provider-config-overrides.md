# Model Provider Config Metadata Merge

## Background

The App-side model provider authority is the `provider` field in `~/.pixcode/v2/config.json`. This file may come from old-version migration, remote sync, manual user editing, or settings-page saves. Model metadata explicitly configured by the user must be retained; the local catalog is responsible only for filling in missing facts.

## Design

After reading `~/.pixcode/v2/config.json`, `packages/services/src/model-provider/modelProviderServiceStorage.ts` first converts provider configuration into internal `ModelProviderConfig`, then executes catalog metadata merge.

Merge rules are uniformly fill-only:

- When the user has configured `model.limit.context`, retain that value and do not allow catalog `contextWindow` to overwrite it.
- The App has normalized context before catalog merge: missing or invalid values use the 200K default consistent with newly added models, and the `[1m]` suffix uses 1M; catalog no longer participates in context overwriting or filling.
- When the user has configured `model.limit.output`, retain that value and do not allow catalog `maxOutputTokens` to overwrite it.
- When the user has not configured output capability, catalog may supplement `maxOutputTokens`.
- `128K` and `200K` may also be explicit user configuration; the storage format does not record numeric source, so guessing from the value alone that it is a historical fallback and replacing it is prohibited. Same-value configuration automatically written by old versions is likewise retained, avoiding migration harming user values.
- Other metadata continues to use existing conservative fill and migration rules.
- After missing metadata is filled, the existing `writeProviderStoreFile` persistence flow remains unchanged.

The current fill data source uses the repository root's `models_catalog_china_llm_pixcode_2026-06-03.json`. The `apps/pixcode-cli/api.json` / models-dev snapshot does not participate in App config catalog merge.

## Configuration Priority

```text
context: user provider config > App context normalization ([1m] / 200K default)
output:  user provider config > catalog maxOutputTokens > 32K runtime fallback
```

This priority also determines the model-level output budget used by normal requests; only when the model value is completely missing does it fall back to 32K.
The adapter no longer imposes an independent global request limit; see [Model Request Output Limit Policy](./model-request-output-tokens.md).

## Verification

- When config already has `limit.output = 131072` and catalog is 64000, both the service return value and persisted configuration remain 131072.
- When config does not provide `limit.output` and catalog provides 64000, the service may fill it and persist 64000 through the existing flow.
- When config already has `limit.context = 128000` or `200000` and catalog is 1000000, both the service return value and persisted configuration retain the user value.
- When config does not provide `limit.context` and catalog provides 1000000, the service still persists 200000 under App normalization rules; `[1m]` models still persist 1000000.
- Custom models not in the catalog retain the user's original values.
- The old `model-providers.json` migration path and fill semantics for non-output fields remain unchanged.

## Provider Logo Display Fallback for Old Configuration

When effective configuration does not explicitly set a logo (undefined), match a built-in template logo by API type and baseUrl; explicit null or an already configured logo is not overwritten. URLs only have trailing slashes removed; case, query, or other paths are not normalized. Type and processed URL must match exactly; when the same match key has different logos, abandon inference. The fallback applies only to effective display configuration and does not write back to personal configuration or inherit template authentication, request settings, or model lists; unknown addresses still have no inferred icon.
