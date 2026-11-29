# Model Provider Catalog Metadata

> Historical document: the scheme described here was first replaced by the OpenCode config transition scheme and then by the Provider Refactor. The current authoritative design is in `docs/working-memory/provider-refactor/design/`; `docs/model-provider-opencode-config.md` is likewise retained only as a historical migration record. This document describes the already-superseded `models_catalog_china_llm_pixcode_2026-06-03.json` and `model-providers.v2.json` scheme and is kept only as historical background.

## Scope

This feature brings the development-stage China LLM catalog, provider display ordering, and single-model runtime metadata into the formal provider configuration path. It currently covers only app/host/agent synchronization for local desktop projects; SSH remote and mobile `/remote` keep the existing shared-host attachment boundary, with no new independent runtime.

## Catalog Source

`modelProviderService.getCatalogProviders(sourceId)` uniformly returns the in-app catalog model:

- `models-dev`: converts the models.dev schema into the unified catalog.
- `china-llm-pixcode-dev`: reads `models_catalog_china_llm_pixcode_2026-06-03.json` at the repository root.

In the China LLM catalog, `endpoints.baseURL + endpoints.paths[kind]` denotes the complete request address. Before writing to the agent registry it is normalized into the API base URL the runtime SDK needs, avoiding duplicate paths when the OpenAI compatible SDK appends `/chat/completions` again.

## Historical Provider Store

In the historical scheme, user provider configuration was persisted as an independent v2 file, `model-providers.v2.json`:

```json
{
  "schemaVersion": "pixcode.model-providers.v2",
  "providers": []
}
```

`models` supports an array of model objects, with a model's `kinds`, `modalities`, `contextWindow`, `maxOutputTokens`, `reasoning`, and id stored in the same object. The old `model-providers.json` bare array and legacy metadata map are migrated into model objects on read and written to `model-providers.v2.json`; the old file is left unchanged so users who roll back to an old version can still read their original configuration. If it is detected that the old implementation already wrote the v2 store into `model-providers.json` and a `model-providers.v1.backup.json` exists, the old file is restored for old versions to read while the new version continues using the v2 store.

Display order is stored independently in `model-provider-display-order.json`. Ordering affects only settings-page navigation and chat-page provider grouping display; it does not change provider source, identity, or runtime registry keys.

## Settings Editing

The provider settings page supports editing:

- Provider name, enabled state, Base URL, API format, and API Key.
- The API format dropdown shows only formats jointly supported by the current provider endpoint and model metadata; purely custom providers can still choose from the full set of system-supported formats.
- The model list shows only compact model rows by default; the model ID stays inline-editable, and the edit button at the right of a model row opens a dialog to edit runtime metadata. The vision capability and context-window capacity tags inside the model ID use the same thin-bordered round pill size, spacing, and font size; capacity values use the UI font with tabular numerals enabled, without switching the whole segment to a monospace font.
- The model list always shows all models. At the right of the model ID, a fixed three-column tag layout shows supported API formats in the order Anthropic, OpenAI Compatible, OpenAI Responses; the currently selected API format tag is highlighted, other supported formats are de-emphasized, and unsupported formats keep an empty column so multiple rows align vertically. When the current format cannot be tested, the connectivity test button remains visible but disabled, without blocking editing, deletion, or maintenance of model metadata for other formats.
- The dialog edits the context window and the model `reasoning` metadata JSON; that JSON must conform to the `ModelProviderReasoningSpec` schema and participates in chat-page thought level generation after saving.
- `displayName` can still be retained by the catalog/store and participate in runtime projection, but the settings page offers no direct editing entry; `maxOutputTokens` is edited in the model dialog's "Advanced" area.
- Adding and deleting models.

## Runtime Sync

After the settings page adds, edits, disables, enables, or deletes a provider, the UI:

1. Saves the host-side provider configuration.
2. Syncs to agents of open workspaces through `workspace/updateProviderRegistry`.
3. Refreshes the current chat page's `configOptions` using the returned workspace state.

The chat-page model dropdown preferentially reads `settings.model.available/current` returned by the agent, so updating only the local JSON is not enough for the current session to see the new provider immediately. Runtime sync retains the `workspaceIdentity` fallback rule: identity isolation uses `workspaceIdentity?.trim() || workspacePath`, while path execution still uses `workspacePath`.

## Reasoning Metadata

`reasoning.levels[level][kind]` in the Catalog is a provider options patch. When converting to the PixCode Protocol, the public kind `openai-compatible` is mapped to the runtime provider options namespace `openaiCompatible`, generating the chat page's selectable thought levels.

Models without explicit levels/patches do not fabricate reasoning options; the chat page shows only the selectable values the agent registry actually declares.
